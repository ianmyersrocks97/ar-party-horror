using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt.Tutorial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// The night around the haunts, for a host with night.version 1: ready marks, Mom's lessons, the quiet reveal, the ghost's page and the
    /// report at the end. Shows nothing on an old host. Everything is drawn from the newest snapshot, so a revive or a stop takes it all away at once.
    /// </summary>
    [DefaultExecutionOrder(1000)] // LateUpdate hides the haunt's name after every other screen has written it
    public sealed class NightController : MonoBehaviour
    {
        public static readonly HudBand LobbyBand = new HudBand(0.05f, 0.17f, 0.95f, 0.385f), PrepBand = new HudBand(0.03f, 0.735f, 0.97f, 0.795f),
            GhostBand = new HudBand(0.03f, 0.503f, 0.97f, 0.662f), ReportBand = new HudBand(0.04f, 0.10f, 0.96f, 0.925f), AgainBand = new HudBand(0.66f, 0.40f, 0.97f, 0.45f);
        private const float SlipSeconds = 5f, RevealSeconds = 8f, RefusalSeconds = 3.5f;
        private const int Acts = 5, Rows = 8;
        private static readonly Color Ice = new Color(0.78f, 0.90f, 1f), Grave = new Color(0.07f, 0.12f, 0.19f, 0.94f), Faint = new Color(0.62f, 0.72f, 0.84f);

        private sealed class Card { public GameObject root, tick, kidKey, skipKey; public Text waiting, level, xp, coins, kid; public RectTransform bar; }
        private sealed class Act { public GameObject root; public Button key; public Image box; public Text name, effect; public string id; }
        private sealed class Row { public GameObject root; public Text name, did, items, earned; }

        private MinotaurClient client;
        private AmbientLaneMixer mixer;
        private RoomLight clock;
        private PlayerCard look;
        private TutorialStateMachine onboarding;

        private MinotaurView view;
        private NightState night;
        private float readAt, now, nextWords;
        private bool wasKid, kidBefore;

        private readonly NightLessons lessons = new NightLessons();
        private AudioSource voice;
        private float slipUntil, wordsAt = -100f;
        private int revealed = -1; // the hauntRevision whose name is out
        private bool conceal;

        private string aim, askedAs, refusal = "";
        private float refusedAt = -100f, markedAt = -100f, actedAt = -100f;
        private bool mark;
        private int reportOf = -1; // night.haunts of the report that has opened by itself
        private bool reportOpen;

        private Font typed, pen;
        private Canvas low, top;
        private Card lobby, prep;
        private GameObject slip, reveal, ghostPage, cold, report, again, nextKey, wonStamp, lostStamp, levelStamp;
        private Text slipWords, revealName, revealGenre, ghostHead, ghostAim, reportName, reportBest, reportMine, reportLies;
        private Button aimKey;
        private readonly Act[] acts = new Act[Acts];
        private readonly Row[] rows = new Row[Rows];

        public void Bind(MinotaurClient c, AmbientLaneMixer m, RoomLight l, PlayerCard card, TutorialStateMachine t)
        {
            if (client != null) client.ServerErrorWithCommand -= OnRefused;
            client = c; mixer = m; clock = l; look = card; onboarding = t;
            if (client != null) client.ServerErrorWithCommand += OnRefused;
        }

        private void Awake() { BuildUi(); }
        private void OnDisable() { Rest(); Uncover(); Kid(false); }
        private void OnDestroy() { if (client != null) client.ServerErrorWithCommand -= OnRefused; }

        // ------------------------------------------------------------------ every frame

        private void Update()
        {
            now = Time.unscaledTime;
            MinotaurView latest = client != null ? client.View : null;
            bool joined = SharedSessionControls.IsCurrent(client, latest);
            if (!ReferenceEquals(latest, view)) { view = latest; night = joined ? NightState.Read(latest.raw) : null; readAt = now; nextWords = 0f; }
            if (!joined) { view = null; night = null; reportOf = revealed = -1; }
            Kid(night != null && night.kid);
            if (night == null) { conceal = false; Rest(); return; }
            if (client.Stopped || view.phase == "STOPPED") { Rest(); return; } // what was hidden stays hidden
            if (view.phase == "LOBBY") lessons.Forget();
            double? host = clock != null ? clock.HostNow : null;
            Teach(host);
            Reveal(host);
            conceal = night.Conceals(view.phase, host, revealed == view.hauntRevision);
            if (now >= nextWords) { nextWords = now + 0.2f; Say(); }
        }

        /// <summary>The host's children's mode softens this phone too; what was set before comes back afterwards.</summary>
        private void Kid(bool on)
        {
            if (on == wasKid || mixer == null) return;
            if (on) kidBefore = mixer.KidMode;
            mixer.KidMode = on || kidBefore;
            wasKid = on;
        }

        private void Rest()
        {
            Hush();
            wordsAt = -100f;
            Show(lobby.root, false); Show(prep.root, false); Show(reveal, false); Show(ghostPage, false); Show(cold, false); Show(report, false); Show(again, false);
        }

        // ------------------------------------------------------------------ Mom's lessons and the reveal

        private void Teach(double? host)
        {
            if (night.cues == null) { Hush(); return; }
            NightCue cue = host == null ? null : lessons.Step(night.cues, host.Value, onboarding != null && onboarding.Running);
            if (cue != null) Speak(cue);
            else if (now > slipUntil) Show(slip, false);
        }

        private void Speak(NightCue cue)
        {
            var (name, side) = NightLessons.SoundOf(cue.teaches);
            voice.Stop();
            Camera cam = Camera.main;
            if (cam != null) voice.transform.position = cam.transform.position + Quaternion.Euler(0f, cam.transform.eulerAngles.y + side, 0f) * Vector3.forward * 2f;
            voice.spatialBlend = cam != null ? 0.8f : 0f;
            voice.clip = HauntSounds.Clip(name);
            voice.volume = cue.loud ? 0.95f : 0.35f;
            // Mom's persona subtly cools and hollows out from R1 -> R2 -> R3 (never in Kid Mode).
            int stage = view != null ? WallLife.Stage(view.phase) : 1;
            voice.pitch = (mixer != null && mixer.KidMode) ? 1f : stage >= 3 ? 0.86f : stage == 2 ? 0.94f : 1f;
            if (voice.clip != null) voice.Play();
            if (cue.loud)
            {
                HauntSounds.Pulse(90);
                if (mixer != null) mixer.Scare(0.3f, 0.4f);
            }
            slipWords.text = cue.line;
            slipUntil = now + SlipSeconds;
            Show(slip, cue.line.Length > 0);
        }

        private void Hush()
        {
            if (voice.isPlaying) voice.Stop();
            Show(slip, false);
        }

        private void Reveal(double? host)
        {
            NightReveal r = night.reveal;
            if (r != null && host >= r.atMs && revealed != view.hauntRevision)
            {
                revealed = view.hauntRevision;
                if (host - r.atMs < 6000) // else this phone came late: the name is simply known
                {
                    Hush();
                    HauntSounds.Play(r.sound == "heartbeat" ? "heartbeat-slow" : r.sound == "whisper" ? "whisper" : "creak", 0.3f);
                    revealName.text = r.name;
                    revealGenre.text = r.genre;
                    wordsAt = now + 0.9f; // first the sound, then the words
                }
            }
            Show(reveal, now >= wordsAt && now < wordsAt + RevealSeconds);
        }

        // ------------------------------------------------------------------ keeping the name off the phone

        private readonly Dictionary<Text, (string was, string masked)> covered = new Dictionary<Text, (string, string)>();
        private readonly List<Text> texts = new List<Text>();
        private float nextSearch;

        private void LateUpdate()
        {
            if (!conceal) { Uncover(); return; }
            if (now >= nextSearch)
            {
                nextSearch = now + 1f;
                texts.Clear();
                foreach (Canvas c in FindObjectsOfType<Canvas>()) if (c.isRootCanvas && Tells(c.name)) texts.AddRange(c.GetComponentsInChildren<Text>(true));
            }
            foreach (Text t in texts) if (t != null) Cover(t);
        }

        private void Cover(Text t)
        {
            string text = t.text;
            bool known = covered.TryGetValue(t, out var pair);
            if (known && text == pair.masked) return;
            string masked = known && text == pair.was ? pair.masked : NightState.Masked(text);
            covered[t] = (text, masked);
            if (masked != text) t.text = masked;
        }

        /// <summary>The screens of the haunts themselves; the REC bar, the badge and this night's own pages never name one early.</summary>
        public static bool Tells(string canvas) => canvas == "HauntActionsCanvas" || canvas == "GameTypeOverlayCanvas" || canvas.EndsWith("HudCanvas", StringComparison.Ordinal) && canvas != "RecHudCanvas";

        private void Uncover()
        {
            if (covered.Count == 0) return;
            foreach (var one in covered) if (one.Key != null && one.Key.text == one.Value.masked) one.Key.text = one.Value.was;
            covered.Clear();
            nextSearch = 0f;
        }

        // ------------------------------------------------------------------ words

        private void Say()
        {
            bool form = look != null && look.EditorOpen, host = client != null && client.IsHost, over = view.phase == "COMPLETE" || view.phase == "FAILED";
            Fill(lobby, view.phase == "LOBBY" && !form, host);
            Fill(prep, view.phase == "PREP" && (client == null || !client.ActionsPaused), host); // the REC bar's banner stands there while paused

            NightGhost ghost = BreatherShopLogic.IsRoundPhase(view.phase) ? night.ghost : null;
            low.sortingOrder = ghost != null ? 482 : 458; // over the haunt HUDs, which a ghost cannot use
            Show(ghostPage, ghost != null);
            Show(cold, ghost != null);
            if (ghost != null) SayGhost(ghost);

            if (night.recap == null) reportOpen = false;
            else if (over && reportOf != night.haunts) { reportOf = night.haunts; reportOpen = true; HauntSounds.Play("page", 0.5f); }
            Show(report, reportOpen && !form);
            Show(again, night.recap != null && !reportOpen && !form);
            if (reportOpen) SayReport(night.recap, over && host);
        }

        /// <summary>What the host refused a moment ago, or null.</summary>
        private string Told => now < refusedAt + RefusalSeconds ? refusal : null;

        private static string Coins(int n) => n + (n == 1 ? " coin" : " coins");

        private void Fill(Card card, bool on, bool host)
        {
            Show(card.root, on);
            if (!on) return;
            Show(card.tick, now < markedAt + 2f ? mark : night.ready);
            card.waiting.text = Told ?? (night.waiting.Count > 0 ? "Still waiting for " + string.Join(", ", night.waiting) : "Everybody is ready.");
            card.waiting.color = Told != null ? BadgeEditor.Red : BadgeEditor.Ink;
            card.level.text = (look != null ? Things.Roster.beliefs[look.Look.belief].name + ", " : "") + "level " + night.rank;
            card.coins.text = Coins(night.coins);
            if (card.bar != null)
            {
                card.bar.anchorMax = new Vector2(night.nextRankXp > 0 ? Mathf.Clamp01(night.xp / (float)night.nextRankXp) : 1f, 1f);
                card.xp.text = night.nextRankXp > 0 ? night.xp + " of " + night.nextRankXp + " XP" : night.xp + " XP, top level";
            }
            Show(card.kidKey, host);
            card.kid.text = night.kid ? "KIDS: ON" : "KIDS: OFF";
            if (card.skipKey != null) Show(card.skipKey, host && night.cues != null);
        }

        private void SayGhost(NightGhost ghost)
        {
            int left = Mathf.CeilToInt(Mathf.Max(0f, ghost.readyInMs / 1000f - (now - readAt)));
            ghostHead.text = Told ?? (left > 0 ? "YOU ARE A GHOST. WAIT " + left + " s" : "YOU ARE A GHOST. HAUNT THEM.");
            ghostHead.color = Told != null ? new Color(1f, 0.6f, 0.58f) : Ice;
            string at = Aim(ghost);
            aimKey.interactable = ghost.targets.Count > 1;
            ghostAim.text = at == null ? "Nobody is alive to haunt." : "Haunt " + BagState.TargetName(view.raw, at, client != null ? client.PlayerId : null) +
                (ghost.targets.Count > 1 ? "  (" + (ghost.targets.IndexOf(at) + 1) + " of " + ghost.targets.Count + ", tap to change)" : "");
            for (int i = 0; i < Acts; i++)
            {
                NightAct act = i < ghost.acts.Count ? ghost.acts[i] : null;
                Show(acts[i].root, act != null);
                if (act == null) continue;
                string why = client != null && client.HostPaused ? "The host is away" : now < actedAt + 1f ? "..." : NightState.WhyNot(ghost, act, left, view.phase);
                acts[i].id = act.id;
                acts[i].key.interactable = why == null;
                acts[i].name.text = act.name;
                acts[i].effect.text = why ?? act.effect;
                acts[i].name.color = acts[i].box.color = why == null ? Color.white : Faint;
                acts[i].effect.color = why == null ? Ice : Faint;
            }
        }

        private string Aim(NightGhost ghost) => ghost.targets.Contains(aim) ? aim : ghost.targets.Count > 0 ? ghost.targets[0] : null;

        private void SayReport(NightRecap r, bool next)
        {
            Show(wonStamp, r.won);
            Show(lostStamp, !r.won);
            Show(levelStamp, r.rankUp);
            Show(nextKey, next);
            reportName.text = (r.name.Length > 0 ? char.ToUpperInvariant(r.name[0]) + r.name.Substring(1) : "") + (r.rounds > 0 ? ", " + r.rounds + (r.rounds == 1 ? " round" : " rounds") : "");
            reportBest.text = Told ?? (r.best.Length > 0 ? "Best moment: " + r.best : "");
            reportBest.color = Told != null ? BadgeEditor.Red : BadgeEditor.Ink;
            reportMine.text = r.mine ? "+" + Coins(r.coins) + ", " + r.purse + " in your purse\n+" + r.xp + " XP" : "";
            reportLies.text = r.lies.Count > 0 ? string.Join("\n", r.lies) : "None that we know of.";
            for (int i = 0; i < Rows; i++)
            {
                NightDeeds p = i < r.players.Count ? r.players[i] : null;
                Show(rows[i].root, p != null);
                if (p == null) continue;
                float high = Mathf.Min(0.46f / r.players.Count, 0.085f), y = 0.783f - (i + 1) * high;
                B4Ui.Anchor((RectTransform)rows[i].root.transform, 0.04f, y, 0.96f, y + high);
                rows[i].name.text = p.name + (p.title.Length > 0 ? ", " + p.title.ToLowerInvariant() : "");
                rows[i].did.text = p.did;
                rows[i].items.text = p.items;
                rows[i].earned.text = "+" + Coins(p.coins) + "\nlevel " + p.rank + (p.rankUp ? " UP" : "");
                rows[i].earned.color = p.rankUp ? BadgeEditor.Red : BadgeEditor.Print;
            }
        }

        private static void Show(GameObject o, bool on) { if (o != null && o.activeSelf != on) o.SetActive(on); }

        // ------------------------------------------------------------------ touches

        private bool Ask(string type, params (string name, JToken value)[] fields)
        {
            nextWords = 0f;
            BadgeEditor.Buzz(12);
            string why = client != null ? client.Night(type, id => askedAs = id, fields) : "NOT_JOINED";
            if (why != null) Refuse(BagController.NotSent(why));
            return why == null;
        }

        private void OnRefused(string code, string message, string commandId)
        {
            if (commandId != null && commandId == askedAs) Refuse(string.IsNullOrEmpty(message) ? "Not now." : message);
        }

        private void Refuse(string message) { refusal = message; refusedAt = now; markedAt = actedAt = -100f; nextWords = 0f; BadgeEditor.Buzz(60); }

        private void Mark()
        {
            if (night == null) return;
            bool want = !(now < markedAt + 2f ? mark : night.ready);
            if (!Ask("nightReady", ("ready", want))) return;
            mark = want; markedAt = now;
            HauntSounds.Play("page", 0.3f);
        }

        private void Haunt(int which)
        {
            NightAct act = night?.ghost?.acts.Find(a => a.id == acts[which].id);
            if (act != null && Ask("ghostAct", ("act", act.id), ("targetId", act.needsTarget ? Aim(night.ghost) : null))) actedAt = now;
        }

        private void NextAim()
        {
            NightGhost ghost = night?.ghost;
            if (ghost == null || ghost.targets.Count < 2) return;
            aim = ghost.targets[(ghost.targets.IndexOf(Aim(ghost)) + 1) % ghost.targets.Count];
            BadgeEditor.Buzz(8);
            nextWords = 0f;
        }

        private void Report(bool open) { reportOpen = open; nextWords = 0f; HauntSounds.Play("page", 0.4f); }

        // ------------------------------------------------------------------ building

        private void BuildUi()
        {
            typed = Resources.Load<Font>("Form/Typewriter"); pen = Resources.Load<Font>("Form/Handwriting");
            voice = new GameObject("Mom").AddComponent<AudioSource>();
            voice.transform.SetParent(transform, false);
            voice.playOnAwake = false;
            voice.minDistance = 1.5f;
            B4Ui.EnsureEventSystem();
            low = B4Ui.MakeCanvas("NightCanvas", 458, transform);
            top = B4Ui.MakeCanvas("NightPaperCanvas", 493, transform); // over the badge and the bag, under REC and ALL-STOP (500)
            BuildLobby(low.transform);
            BuildPrep(low.transform);
            BuildGhost(low.transform);
            BuildCold(B4Ui.MakeCanvas("NightColdCanvas", 440, transform).transform); // behind every page: CALL FOR HELP and the slips stay clear
            BuildTop(top.transform);
            Rest();
        }

        private static Text Line(Transform on, string name, int size, Font font, Color color, float x0, float y0, float x1, float y1, TextAnchor anchor = TextAnchor.MiddleLeft, string text = "") =>
            BagController.Left(BadgeEditor.Words(on, name, text, size, font, color, x0, y0, x1, y1), anchor);

        private static Transform Paper(Transform root, string name, HudBand at) => BagController.Sheet(root, name, at.xMin, at.yMin, at.xMax, at.yMax);

        /// <summary>The READY box. The word belongs to it: both take the finger. Returns the tick.</summary>
        private GameObject Box(Transform on, float x0, float y0, float x1, float y1, float side)
        {
            Transform reach = PlayerCard.Box(on, "Ready", BadgeEditor.Clear, x0, y0, x1, y1);
            reach.gameObject.AddComponent<Button>().onClick.AddListener(Mark);
            Image box = BadgeEditor.Boxed(reach, "Box", 0f, 0f, 1f, 1f);
            BadgeEditor.Pin(box.rectTransform, new Vector2(0f, 0.5f), new Vector2(side * 0.6f, 0f), new Vector2(side, side));
            Image tick = BadgeEditor.Drawn(box.transform, "Tick", "tick", BadgeEditor.Ink);
            B4Ui.Anchor(tick.rectTransform, -0.05f, 0f, 1.3f, 1.35f);
            Text word = Line(reach, "Word", Mathf.RoundToInt(side * 0.62f), typed, BadgeEditor.Print, 0f, 0f, 1f, 1f, TextAnchor.MiddleLeft, "READY");
            word.rectTransform.offsetMin = new Vector2(side * 1.3f, 0f);
            word.fontStyle = FontStyle.Bold;
            return tick.gameObject;
        }

        private void BuildLobby(Transform root)
        {
            Transform p = Paper(root, "Lobby Card", LobbyBand);
            lobby = new Card { root = p.gameObject, tick = Box(p, 0.03f, 0.62f, 0.44f, 0.96f, 104f) };
            lobby.waiting = Line(p, "Waiting", 46, pen, BadgeEditor.Ink, 0.46f, 0.60f, 0.97f, 0.97f);
            BadgeEditor.Art(p, "Rule", "rule", 0.03f, 0.575f, 0.97f, 0.60f).color = BadgeEditor.Print;
            lobby.level = Line(p, "Level", 50, pen, BadgeEditor.Ink, 0.04f, 0.38f, 0.70f, 0.57f);
            lobby.coins = Line(p, "Coins", 50, pen, BadgeEditor.Ink, 0.70f, 0.38f, 0.96f, 0.57f, TextAnchor.MiddleRight);
            Transform gauge = PlayerCard.Box(p, "XP", new Color(0.17f, 0.17f, 0.19f, 0.22f), 0.04f, 0.27f, 0.96f, 0.37f);
            lobby.bar = (RectTransform)PlayerCard.Box(gauge, "Fill", new Color(0.50f, 0.58f, 0.86f), 0f, 0f, 1f, 1f);
            lobby.xp = Line(gauge, "Words", 28, typed, BadgeEditor.Print, 0f, 0f, 1f, 1f, TextAnchor.MiddleCenter);
            BuildKeys(p, lobby, 0.27f, 0.04f, 0.73f, 0.23f, false);
        }

        private void BuildPrep(Transform root)
        {
            Transform p = Paper(root, "Prep Strip", PrepBand);
            prep = new Card { root = p.gameObject, tick = Box(p, 0.01f, 0.05f, 0.27f, 0.95f, 72f) };
            prep.waiting = Line(p, "Waiting", 36, pen, BadgeEditor.Ink, 0.28f, 0.45f, 0.72f, 0.97f);
            prep.level = Line(p, "Level", 32, pen, BadgeEditor.Ink, 0.28f, 0.04f, 0.56f, 0.46f);
            prep.coins = Line(p, "Coins", 32, pen, BadgeEditor.Ink, 0.56f, 0.04f, 0.72f, 0.46f, TextAnchor.MiddleRight);
            BuildKeys(p, prep, 0.73f, 0.52f, 0.99f, 0.95f, true);
        }

        private void BuildKeys(Transform p, Card card, float x0, float y0, float x1, float y1, bool skip)
        {
            Button kid = BagController.Key(p, "KIDS: OFF", x0, y0, x1, y1, () => { if (night != null) Ask("nightKid", ("on", !night.kid)); });
            card.kidKey = kid.gameObject;
            card.kid = kid.GetComponentInChildren<Text>();
            if (skip) card.skipKey = BagController.Key(p, "SKIP LESSONS", x0, 0.05f, x1, 0.48f, () => Ask("nightSkip")).gameObject;
        }

        private void BuildGhost(Transform root)
        {
            ghostPage = BadgeEditor.Page(root, "Ghost");
            Transform p = PlayerCard.Box(ghostPage.transform, "Ghost Page", Grave, GhostBand.xMin, GhostBand.yMin, GhostBand.xMax, GhostBand.yMax);
            ghostHead = Line(p, "Head", 32, typed, Ice, 0.02f, 0.83f, 0.98f, 0.99f, TextAnchor.MiddleCenter);
            Image box = BadgeEditor.Boxed(p, "Target", 0.02f, 0.63f, 0.98f, 0.82f);
            box.color = Ice;
            box.raycastTarget = true;
            aimKey = box.gameObject.AddComponent<Button>();
            aimKey.transition = Selectable.Transition.None;
            aimKey.onClick.AddListener(NextAim);
            ghostAim = Line(box.transform, "Words", 42, pen, Color.white, 0.02f, 0f, 0.98f, 1f, TextAnchor.MiddleCenter);
            for (int i = 0; i < Acts; i++)
            {
                int which = i;
                float x = 0.02f + i * 0.194f;
                var act = new Act { box = BadgeEditor.Boxed(p, "Act " + (i + 1), x, 0.03f, x + 0.184f, 0.61f) };
                act.root = act.box.gameObject;
                act.box.raycastTarget = true;
                act.key = act.root.AddComponent<Button>();
                act.key.transition = Selectable.Transition.None;
                act.key.onClick.AddListener(() => Haunt(which));
                act.name = Line(act.root.transform, "Name", 36, pen, Color.white, 0.05f, 0.70f, 0.95f, 0.97f, TextAnchor.MiddleCenter);
                act.effect = Line(act.root.transform, "Effect", 23, typed, Ice, 0.07f, 0.05f, 0.95f, 0.71f, TextAnchor.UpperCenter);
                acts[i] = act;
            }
        }

        private void BuildCold(Transform root)
        {
            cold = BadgeEditor.Page(root, "Cold");
            PlayerCard.Box(cold.transform, "Tint", new Color(0.30f, 0.52f, 0.82f, 0.22f), 0f, 0f, 1f, 1f).GetComponent<Image>().raycastTarget = false;
            var frost = new GameObject("Frost").AddComponent<RawImage>();
            frost.transform.SetParent(cold.transform, false);
            frost.texture = Frost();
            frost.raycastTarget = false;
            B4Ui.Anchor(frost.rectTransform, 0f, 0f, 1f, 1f);
        }

        /// <summary>Ice from the edges inward; the middle stays clear, people are walking.</summary>
        private static Texture2D Frost()
        {
            const int wide = 54, high = 120;
            var t = new Texture2D(wide, high, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp, hideFlags = HideFlags.DontSave };
            for (int y = 0; y < high; y++)
                for (int x = 0; x < wide; x++)
                {
                    float edge = Mathf.Min(Mathf.Min(x, wide - 1 - x), Mathf.Min(y, high - 1 - y)) / 16f, crystal = Mathf.PerlinNoise(x * 0.35f, y * 0.35f);
                    t.SetPixel(x, y, new Color(0.80f, 0.92f, 1f, 0.75f * Mathf.Pow(Mathf.Clamp01(1f - edge - crystal * 0.35f), 1.5f)));
                }
            t.Apply();
            return t;
        }

        private void BuildTop(Transform root)
        {
            Transform mom = BagController.Sheet(root, "Mom", 0.15f, 0.505f, 0.85f, 0.595f);
            mom.GetComponent<RawImage>().raycastTarget = false;
            mom.localRotation = Quaternion.Euler(0f, 0f, 1.5f);
            slip = mom.gameObject;
            Line(mom, "Head", 24, typed, BadgeEditor.Red, 0.05f, 0.74f, 0.95f, 0.96f, TextAnchor.MiddleLeft, "MOM SAYS");
            slipWords = Line(mom, "Words", 84, pen, BadgeEditor.Ink, 0.05f, 0.05f, 0.95f, 0.76f, TextAnchor.MiddleCenter);

            reveal = BadgeEditor.Page(root, "Reveal");
            PlayerCard.Box(reveal.transform, "Shade", new Color(0f, 0f, 0f, 0.55f), 0f, 0.505f, 1f, 0.60f).GetComponent<Image>().raycastTarget = false;
            revealName = Line(reveal.transform, "Name", 84, typed, Color.white, 0.05f, 0.543f, 0.95f, 0.597f, TextAnchor.MiddleCenter);
            revealGenre = Line(reveal.transform, "Genre", 42, typed, new Color(0.8f, 0.8f, 0.8f), 0.05f, 0.51f, 0.95f, 0.543f, TextAnchor.MiddleCenter);

            BuildReport(root);
            again = BagController.Sheet(root, "Report Again", AgainBand.xMin, AgainBand.yMin, AgainBand.xMax, AgainBand.yMax).gameObject;
            BagController.Key(again.transform, "REPORT", 0.04f, 0.08f, 0.96f, 0.92f, () => Report(true));
        }

        private void BuildReport(Transform root)
        {
            Transform p = Paper(root, "Report", ReportBand);
            report = p.gameObject;
            Line(p, "Head", 58, typed, BadgeEditor.Print, 0.05f, 0.925f, 0.64f, 0.98f, TextAnchor.MiddleLeft, "HUNT REPORT").fontStyle = FontStyle.Bold;
            reportName = Line(p, "Haunt", 60, pen, BadgeEditor.Ink, 0.05f, 0.865f, 0.64f, 0.925f);
            wonStamp = Stamped(p, "SURVIVED", new Vector2(0.81f, 0.925f), new Vector2(270f, 120f), 7f);
            lostStamp = Stamped(p, "LOST", new Vector2(0.81f, 0.925f), new Vector2(250f, 120f), -8f);
            reportBest = Line(p, "Best", 46, pen, BadgeEditor.Ink, 0.05f, 0.80f, 0.95f, 0.86f);
            BadgeEditor.Art(p, "Rule", "rule", 0.05f, 0.787f, 0.95f, 0.797f).color = BadgeEditor.Print;
            for (int i = 0; i < Rows; i++)
            {
                Transform r = PlayerCard.Box(p, "Player " + (i + 1), i % 2 == 0 ? new Color(0f, 0f, 0f, 0.045f) : BadgeEditor.Clear, 0.04f, 0f, 0.96f, 1f);
                rows[i] = new Row
                {
                    root = r.gameObject,
                    name = Line(r, "Name", 54, pen, BadgeEditor.Ink, 0.015f, 0.50f, 0.78f, 1f), did = Line(r, "Did", 31, typed, BadgeEditor.Print, 0.015f, 0.26f, 0.78f, 0.54f),
                    items = Line(r, "Items", 29, typed, new Color(0.35f, 0.35f, 0.40f), 0.015f, 0.01f, 0.78f, 0.28f), earned = Line(r, "Earned", 27, typed, BadgeEditor.Print, 0.78f, 0.08f, 0.985f, 0.92f, TextAnchor.MiddleRight),
                };
            }
            BadgeEditor.Art(p, "Rule 2", "rule", 0.05f, 0.307f, 0.95f, 0.317f).color = BadgeEditor.Print;
            reportMine = Line(p, "Mine", 48, pen, BadgeEditor.Ink, 0.05f, 0.235f, 0.66f, 0.303f);
            levelStamp = Stamped(p, "LEVEL UP", new Vector2(0.81f, 0.268f), new Vector2(270f, 105f), -5f);
            Line(p, "Lies Head", 28, typed, BadgeEditor.Red, 0.05f, 0.205f, 0.95f, 0.235f, TextAnchor.MiddleLeft, "LIES YOU WERE TOLD");
            reportLies = Line(p, "Lies", 38, pen, BadgeEditor.Ink, 0.05f, 0.085f, 0.95f, 0.205f, TextAnchor.UpperLeft);
            BagController.Key(p, "CLOSE", 0.05f, 0.015f, 0.42f, 0.075f, () => Report(false));
            Button next = BagController.Key(p, "NEXT HAUNT", 0.46f, 0.015f, 0.95f, 0.075f, () => Ask("nightNext"));
            next.targetGraphic.color = next.GetComponentInChildren<Text>().color = BadgeEditor.Red;
            nextKey = next.gameObject;
        }

        private static GameObject Stamped(Transform p, string word, Vector2 at, Vector2 size, float turn)
        {
            RectTransform stamp = BadgeEditor.Stamp(p, word, 46, size, turn);
            stamp.anchorMin = stamp.anchorMax = at;
            return stamp.gameObject;
        }
    }
}
