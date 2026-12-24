using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt.Bodycam;
using UnityEngine;
using UnityEngine.Events;

namespace ARPartyHorror.Haunt.Tutorial
{
    public enum TutorialPhase { Idle, CommitteeBriefing, RoomCalibration, CollectionAndPranks, TelemetrySync, TutorialComplete }

    [Serializable] public sealed class TutorialPhaseEvent : UnityEvent<TutorialPhase> { }
    [Serializable] public sealed class TutorialTextEvent : UnityEvent<string> { }
    [Serializable] public sealed class TutorialPrankEvent : UnityEvent<CommitteePrankSO> { }
    [Serializable] public sealed class TutorialItemEvent : UnityEvent<TutorialItem> { }

    /// <summary>
    /// The intro: MOM Inc.'s Executive Haunt Committee has the player scan the room and fetch three items while it plays pranks and
    /// notes the reactions. Runs without a PC and never during a round. All AR goes through <see cref="IARRoomProvider"/>.
    /// </summary>
    public sealed class TutorialStateMachine : MonoBehaviour
    {
        public const string DonePref = "haunt.onboarding.done";
        public const int ScanSectors = 12, SectorsNeeded = 9;
        /// <summary>Plain walls may never be found: after this long the Committee makes do.</summary>
        public const float ScanPatienceSeconds = 15f, ScanLeastSeconds = 4f;
        public const float FilingSeconds = 5.5f, SignOffSeconds = 6f, CommentSeconds = 7f;
        public const float LensDipAt = 1.3f, LensRevealAt = 1.6f;
        /// <summary>Silence between the Committee's last word and a prank that waits for the player to stand still.</summary>
        public const float HushSeconds = 1.5f;

        private static readonly (string title, string slug, float fromDoor)[] Items =
        {
            ("Compliance Clipboard", "whistleblower-file", 60f),
            ("Containment Tag", "security-badge", 170f),   // behind the player when they watch the doorway
            ("Incident Tape", "duct-tape", -80f),
        };

        [Header("Hooks")]
        public TutorialPhaseEvent onPhaseChanged = new TutorialPhaseEvent();
        [Tooltip("The spoken line's id: Resources/Tutorial/voice/<id>.")] public TutorialTextEvent onLine = new TutorialTextEvent();
        public TutorialTextEvent onComment = new TutorialTextEvent();
        public TutorialPrankEvent onPrankStarted = new TutorialPrankEvent();
        public TutorialItemEvent onItemCollected = new TutorialItemEvent();
        [Tooltip("The finished profile as JSON.")] public TutorialTextEvent onProfileReady = new TutorialTextEvent();
        [Tooltip("The camera is free again and the game may go on.")] public UnityEvent onFinished = new UnityEvent();

        private readonly RoomScan scan = new RoomScan();
        private readonly bool[] looked = new bool[ScanSectors];
        private readonly List<TutorialItem> items = new List<TutorialItem>();
        private readonly List<CommitteePrankSO> armed = new List<CommitteePrankSO>();
        private readonly List<PrankReaction> reactions = new List<PrankReaction>();
        private readonly ReactionMeter meter = new ReactionMeter();
        private readonly Queue<AudioClip> speech = new Queue<AudioClip>();

        private IARRoomProvider provider;
        private CommitteePrankSO[] pranks = new CommitteePrankSO[0];
        private Camera cam;
        private Vector3 scannedFrom;
        private float age, nextLook, armedFor, hush, prankAge, prankSeen, commentAge = 99f, darkness;
        private bool darknessKept, figureShown, figureDone, measuring;
        private GameObject figure, effect;
        private AudioSource sound, voice;
        private Vector3 prankAt;

        public TutorialPhase Phase { get; private set; }
        public bool Running => Phase != TutorialPhase.Idle;
        public IARRoomProvider Provider => provider;
        public int Collected { get; private set; }
        public int ItemCount => Items.Length;
        public IReadOnlyList<TutorialItem> Placed => items;
        /// <summary>The item to fetch now; null while the Committee makes the player wait.</summary>
        public TutorialItem Wanted => Phase == TutorialPhase.CollectionAndPranks && Collected < items.Count && !Holding ? items[Collected] : null;
        public RoomAnchor Anchor { get; private set; }
        public CommitteePrankSO Prank { get; private set; }
        public bool FigureShowing => figure != null && figure.activeSelf || effect != null;
        public Vector3 PrankPlace => prankAt;
        /// <summary>Seconds into the fake lens calibration, or -1.</summary>
        public float LensAge => Prank != null && Prank.lensFakeout ? prankAge : -1f;
        public string Instruction { get; private set; } = "";
        public string Comment { get; private set; } = "";
        public bool CommentShowing => commentAge < CommentSeconds;
        public float ScanProgress { get; private set; }
        public HIVEBaselineProfile Profile { get; private set; }
        /// <summary>Kid mode: items and jokes, no pranks.</summary>
        public bool Kid { get; set; }
        /// <summary>The phone itself is making noise, so its microphone proves nothing.</summary>
        public bool Speaking => sound != null && sound.isPlaying || voice != null && voice.isPlaying;

        private static bool Blocks(CommitteePrankSO prank) => prank != null && prank.triggerType == PrankTrigger.OnItemCollect;
        private bool Holding => Blocks(Prank) || armed.Exists(Blocks);

        public void Setup(IARRoomProvider room, CommitteePrankSO[] committee)
        {
            provider = room;
            pranks = committee ?? new CommitteePrankSO[0];
        }

        public void Open()
        {
            if (Running || provider == null) return;
            Clear();
            darkness = BodycamDarknessSettings.DarknessStrength;
            darknessKept = true;
            BodycamDarknessSettings.DarknessStrength = 0.2f;   // head office is well lit; every prank takes some light away
            Enter(TutorialPhase.CommitteeBriefing);
            Say("briefing", "Welcome, Recruit. First the Committee will verify your workspace. Then you will retrieve three items. This is routine.");
        }

        /// <summary>The player agreed to begin.</summary>
        public void Accept()
        {
            if (Phase == TutorialPhase.CommitteeBriefing) StartScan();
        }

        /// <summary>The player declined, or left halfway. It is not offered again by itself.</summary>
        public void Waive()
        {
            if (!Running) return;
            MarkDone();
            Finish();
        }

        /// <summary>A round began or everything was stopped: out of the way at once, offered again next time.</summary>
        public void Abort() { if (Running) Finish(); }

        private void OnDisable() { Abort(); }

        private void OnDestroy()
        {
            RoomHauntEffects.Release(figure);
            RoomHauntEffects.Release(effect);
            if (sound != null) RoomHauntEffects.Release(sound.gameObject);
        }

        /// <summary>One frame. Public so tests can drive it without a phone.</summary>
        public void Advance(float dt, Heard heard = Heard.Nothing, float level = -1f)
        {
            if (!Running) return;
            commentAge += dt;
            PumpSpeech();
            if (Phase == TutorialPhase.CommitteeBriefing) return;
            if (Phase == TutorialPhase.TelemetrySync || Phase == TutorialPhase.TutorialComplete)
            {
                age += dt;
                if (Phase == TutorialPhase.TelemetrySync && age > FilingSeconds) SignOff();
                else if (Phase == TutorialPhase.TutorialComplete && age > SignOffSeconds) Finish();
                return;
            }

            provider.Keep();
            Camera now = provider.Camera;
            if (now != cam)
            {
                // Another camera is another world: nothing placed in the old one can be found again.
                cam = now;
                if (Phase == TutorialPhase.CollectionAndPranks || age > 0f) StartScan();
            }
            if (cam == null || !provider.Tracking) return;
            age += dt;
            Vector3 eye = cam.transform.position, forward = cam.transform.forward;
            meter.Follow(dt, forward);
            if (Phase == TutorialPhase.RoomCalibration) AdvanceScan(eye, forward);
            else AdvanceCollection(dt, eye, forward, heard, level);
        }

        // ------------------------------------------------------------------ scan

        private void StartScan()
        {
            Clear();
            Enter(TutorialPhase.RoomCalibration);
            Say("scan", "Turn slowly, all the way around. Show the Committee your walls, your floor and one doorway. This is for workspace safety.\nTake a few steps as you turn: walls show up when you move.");
        }

        private void AdvanceScan(Vector3 eye, Vector3 forward)
        {
            if (RoomHauntLogic.TryHeading(forward, out float heading)) looked[(int)(heading / 360f * ScanSectors) % ScanSectors] = true;
            int seen = 0;
            foreach (bool one in looked) if (one) seen++;
            ScanProgress = Mathf.Clamp01(seen / (float)SectorsNeeded);
            if (seen < SectorsNeeded || age < ScanLeastSeconds) return;
            provider.Scan(scan);
            RoomAnchor anchor = TutorialRoom.FindAnchor(scan, eye, forward);
            bool mapped = scan.hasFloor && scan.walls.Count > 0 && anchor.kind != AnchorKind.Assigned;
            if (!mapped && age < ScanPatienceSeconds) return;

            Anchor = anchor;
            Vector3 door = anchor.feet - eye;
            foreach (var item in Items)
            {
                Vector3 way = Quaternion.Euler(0f, item.fromDoor, 0f) * new Vector3(door.x, 0f, door.z);
                // The clipboard lies on a real table when there is one.
                Vector3 feet = items.Count == 0 && TutorialRoom.TryTable(scan, eye, out Vector3 table)
                    ? table + Vector3.up * (TutorialItem.Size * 0.6f - TutorialItem.Height) : TutorialRoom.Spot(scan, eye, way, 1.8f);
                items.Add(TutorialItem.Create(item.title, item.slug, feet));
                provider.Pin(items[items.Count - 1].transform);
            }
            scannedFrom = eye;
            Enter(TutorialPhase.CollectionAndPranks);
            if (anchor.kind == AnchorKind.Doorway) Note("scan-doorway", "Workspace verified. One doorway on file. Do not worry about the doorway.");
            else if (anchor.kind == AnchorKind.Corner) Note("scan-corner", "Workspace verified. No doorway found. A corner has been designated instead.");
            else Note("scan-assigned", "Your room declined to provide a doorway. One has been assigned to it.");
            Say("item-1", "Retrieve the Compliance Clipboard.");
        }

        // ------------------------------------------------------------------ items and pranks

        private void AdvanceCollection(float dt, Vector3 eye, Vector3 forward, Heard heard, float level)
        {
            armedFor += dt;
            if (age >= nextLook)
            {
                nextLook = age + 0.5f;
                provider.Scan(scan);   // walls are often found only when the player looks at what is in front of them
                for (int i = Collected; i < items.Count; i++) items[i].KeepIn(scan, scannedFrom);
            }
            hush = Speaking || speech.Count > 0 ? 0f : hush + dt;
            for (int i = Collected; i < items.Count; i++)
            {
                items[i].gameObject.SetActive(LensAge < LensDipAt);   // nothing may stand in front of what the lens shows
                items[i].Show(eye, items[i] == Wanted);
            }
            if (Prank != null) { AdvancePrank(dt, eye, forward, heard, level); return; }

            foreach (CommitteePrankSO prank in armed)
            {
                if (armedFor < prank.delay) continue;
                if (prank.triggerType == PrankTrigger.OnItemCollect && hush >= HushSeconds ||
                    prank.triggerType == PrankTrigger.OnGazeAway && TutorialRoom.Off(eye, forward, Place(prank, eye, forward)) > 90f ||
                    prank.triggerType == PrankTrigger.OnProximity && items[Collected].Metres(eye) < 1.4f)
                {
                    Fire(prank, eye, forward);
                    return;
                }
            }
            if (Wanted != null && Wanted.WalkedInto(eye)) Take(eye, forward);
        }

        /// <summary>The player tapped the room.</summary>
        public void Tap(Ray tap)
        {
            if (Phase != TutorialPhase.CollectionAndPranks || cam == null || !provider.Tracking || Prank != null) return;
            for (int i = Collected; i < items.Count; i++)
            {
                if (!items[i].TappedBy(tap)) continue;
                if (items[i] == Wanted) Take(cam.transform.position, cam.transform.forward);
                else Note("not-authorized", "That item is not yet authorized.");
                return;
            }
        }

        private void Take(Vector3 eye, Vector3 forward)
        {
            // Reaching for it from afar is an approach too.
            CommitteePrankSO due = armed.Find(p => p.triggerType == PrankTrigger.OnProximity);
            if (due != null) { Fire(due, eye, forward); return; }
            TutorialItem item = Wanted;
            item.Collect();
            onItemCollected.Invoke(item);
            Collected++;
            armedFor = hush = 0f;
            armed.Clear();
            if (!Kid && Collected < items.Count)
                foreach (CommitteePrankSO prank in pranks)
                    if (prank.itemsCollected == Collected) armed.Add(prank);
            if (Collected == items.Count) File();
            else if (Collected == 1) Say("item-2", "Clipboard received.\nIt was already signed. By you.\nNext, retrieve the Containment Tag.");
            else if (Holding) Say("standby", "Tag received. It is still warm.\nHold for the final item.");
            else AskForLast();
        }

        private void AskForLast() => Say("item-3", "Final item. Retrieve the Incident Tape.");

        private Vector3 Place(CommitteePrankSO prank, Vector3 eye, Vector3 forward)
        {
            if (prank.anchorTarget == PrankAnchor.Doorway) return Anchor.feet;
            Vector3 way = new Vector3(forward.x, 0f, forward.z);
            if (way.sqrMagnitude < 0.01f) way = Vector3.forward;   // phone held flat
            way.Normalize();
            if (prank.anchorTarget == PrankAnchor.InView) way *= Mathf.Max(1.3f, TutorialRoom.Reach(scan, eye, way, 1.7f));   // straight ahead, or it is off the screen
            else way *= -1.5f;
            return WallGuard.Pull(scan.walls, eye, new Vector3(eye.x + way.x, TutorialRoom.Floor(scan, eye), eye.z + way.z), 0.3f);
        }

        private void Fire(CommitteePrankSO prank, Vector3 eye, Vector3 forward)
        {
            armed.Remove(prank);
            Prank = prank;
            prankAge = prankSeen = 0f;
            figureShown = figureDone = measuring = false;
            prankAt = Place(prank, eye, forward);
            speech.Clear();
            if (voice != null) voice.Stop();   // cut off in mid-sentence
            commentAge = CommentSeconds;
            BodycamDarknessSettings.DarknessStrength = Mathf.Lerp(0.2f, darkness, (reactions.Count + 1f) / Mathf.Max(1, pranks.Length));
            onPrankStarted.Invoke(prank);
        }

        private void AdvancePrank(float dt, Vector3 eye, Vector3 forward, Heard heard, float level)
        {
            prankAge += dt;
            float start = Prank.lensFakeout ? LensRevealAt : 0f;
            if (prankAge < start) return;
            if (!measuring)
            {
                measuring = true;
                if (Prank.anchorTarget == PrankAnchor.InView) prankAt = Place(Prank, eye, forward);   // where the phone points by now
                meter.Begin(Prank.prankId, CamazotzMicrophone.Allowed);
                PlaySound(Prank.audioClip, prankAt + Vector3.up * 1.4f);
                ShowFigure(eye, forward);
            }
            float off = TutorialRoom.Off(eye, forward, prankAt);
            meter.Step(dt, off, heard, level);
            if (figureShown && !figureDone)
            {
                if (off < 35f) prankSeen += dt;
                if (prankSeen >= Prank.figureSeconds) HideFigure();
            }
            bool over = prankAge - start >= Prank.windowSeconds;
            // Seen and gone: a moment to react, then the verdict.
            over |= figureDone && prankAge - start >= Prank.figureSeconds + 2f;
            // Never keeps the player waiting at the item they were sent for.
            over |= Prank.triggerType == PrankTrigger.OnGazeAway && Wanted != null && Wanted.WalkedInto(eye);
            if (!over) return;

            HideFigure();
            CommitteePrankSO done = Prank;
            Prank = null;
            PrankReaction result = meter.Result;
            reactions.Add(result);
            bool startled = result.startled && !string.IsNullOrEmpty(done.startledComment);
            Note(done.prankId + (startled ? "-startled" : "-calm"), startled ? done.startledComment : done.committeeComment);
            if (Blocks(done) && !Holding && Collected == items.Count - 1) AskForLast();
        }

        private void ShowFigure(Vector3 eye, Vector3 forward)
        {
            if (Prank.vfxPrefab != null)
            {
                Vector3 look = eye - prankAt;
                look.y = 0f;
                effect = Instantiate(Prank.vfxPrefab, prankAt, look.sqrMagnitude > 0.01f ? Quaternion.LookRotation(look) : Quaternion.identity);
                figureShown = true;
                return;
            }
            if (string.IsNullOrEmpty(Prank.figureKey)) return;
            if (figure == null) figure = new GameObject("Tutorial figure");
            figure.SetActive(true);
            MonsterBody body = MonsterBody.Ensure(figure, Prank.figureKey);
            if (body == null) { figure.SetActive(false); return; }
            body.Stand(prankAt, eye, forward);
            body.Advance(1f);   // there at once, not forming out of the air
            figureShown = true;
        }

        private void HideFigure()
        {
            figureDone = true;
            if (figure != null) figure.SetActive(false);
            RoomHauntEffects.Release(effect);
            effect = null;
        }

        // ------------------------------------------------------------------ filing and sign-off

        private void File()
        {
            Enter(TutorialPhase.TelemetrySync);
            Say("filing", "Tape received. Most of it has been used.\nFiling your reactions.");
            Profile = HIVEBaselineProfile.From(reactions, CamazotzMicrophone.Allowed, DateTime.UtcNow);
            onProfileReady.Invoke(Profile.ToJson());
        }

        private void SignOff()
        {
            MarkDone();
            Enter(TutorialPhase.TutorialComplete);
            Say("complete", "Onboarding complete.\nGood luck with the actual shift.");
        }

        private static void MarkDone()
        {
            PlayerPrefs.SetInt(DonePref, 1);
            PlayerPrefs.Save();
        }

        private void Finish()
        {
            Clear();
            if (darknessKept) BodycamDarknessSettings.DarknessStrength = darkness;
            darknessKept = false;
            Phase = TutorialPhase.Idle;
            cam = null;
            provider.Release();
            onPhaseChanged.Invoke(Phase);
            onFinished.Invoke();
        }

        private void Clear()
        {
            foreach (TutorialItem item in items) if (item != null) RoomHauntEffects.Release(item.gameObject);
            items.Clear();
            armed.Clear();
            reactions.Clear();
            speech.Clear();
            Array.Clear(looked, 0, looked.Length);
            HideFigure();
            Prank = null;
            Collected = 0;
            ScanProgress = 0f;
            Instruction = Comment = "";
            commentAge = 99f;
            if (voice != null) voice.Stop();
            if (sound != null) sound.Stop();
        }

        private void Enter(TutorialPhase next)
        {
            Phase = next;
            age = nextLook = 0f;
            onPhaseChanged.Invoke(next);
        }

        // ------------------------------------------------------------------ words and sound

        /// <summary>The standing instruction.</summary>
        private void Say(string id, string words)
        {
            Instruction = words;
            Speak(id);
        }

        /// <summary>A passing remark over the instruction.</summary>
        private void Note(string id, string words)
        {
            if (Comment == words && CommentShowing) return;
            Comment = words;
            commentAge = 0f;
            onComment.Invoke(words);
            Speak(id);
        }

        private void Speak(string id)
        {
            onLine.Invoke(id);
            AudioClip clip = Application.isPlaying ? Resources.Load<AudioClip>("Tutorial/voice/" + id) : null;
            if (clip != null) speech.Enqueue(clip);
        }

        private void PumpSpeech()
        {
            if (speech.Count == 0) return;
            if (voice == null)
            {
                voice = gameObject.AddComponent<AudioSource>();
                voice.playOnAwake = false;
            }
            if (voice.isPlaying) return;
            voice.clip = speech.Dequeue();
            voice.Play();
        }

        private void PlaySound(AudioClip clip, Vector3 at)
        {
            if (clip == null || !Application.isPlaying) return;
            if (sound == null)
            {
                sound = new GameObject("Tutorial sound").AddComponent<AudioSource>();
                sound.playOnAwake = false;
                sound.spatialBlend = 1f;
                sound.minDistance = 1.5f;
            }
            sound.transform.position = at;
            sound.clip = clip;
            sound.Play();
        }
    }
}
