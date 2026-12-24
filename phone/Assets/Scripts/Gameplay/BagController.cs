using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// The bag of a host with bagVersion 1. In play: the held item at the bottom of the screen with its tag and USE, the bag's handle, and
    /// private notes on slips of paper. Turned sideways with the handle pulled up for three seconds: the inside of the bag, drawn turned
    /// while the app itself stays upright. Shows nothing on an old host.
    /// </summary>
    public sealed class BagController : MonoBehaviour
    {
        public const string InsideKey = "haunt.bag.inside", HandleKey = "haunt.bag.handle";
        public const float UseSeconds = 0.6f, PullEnough = 0.07f; // screen heights
        public const int Places = 6;
        private const int ChipSize = 25;
        public static readonly HudBand HandleBand = new HudBand(0.32f, 0f, 0.63f, 0.085f), TagBand = new HudBand(0.36f, 0.262f, 0.97f, 0.322f),
            PowerBand = new HudBand(0.645f, 0.082f, 0.97f, 0.165f), ShoutBand = new HudBand(0.645f, 0.170f, 0.97f, 0.253f), SosBand = new HudBand(0.05f, 0.095f, 0.95f, 0.25f),
            HackBand = new HudBand(0.03f, 0.262f, 0.345f, 0.322f); // CANCEL's place: gone while something is being done
        private const float HandHigh = 0.325f, NoteSeconds = 9f, RefusalSeconds = 3.5f, SosSeconds = 5f, DarkSeconds = 12f; // the host takes one call for help in 5 s
        private const float Edge = 0.085f; // ALL-STOP and the camera hole keep the ends of the turned screen
        private const string InkTag = "<color=#1a2f73>";
        private static readonly Color Paper = new Color(0.97f, 0.95f, 0.90f), Dark = new Color(0.27f, 0.24f, 0.31f), Pale = new Color(0.86f, 0.84f, 0.92f), Grave = new Color(0.10f, 0.15f, 0.22f),
            Good = new Color(0.10f, 0.36f, 0.18f), Faint = new Color(1f, 1f, 1f, 0.5f);

        [SerializeField] private MinotaurClient client;

        private sealed class Slip { public GameObject root; public RawImage paper; public Text head, words; }
        private sealed class Spot { public GameObject root, tag; public Image box; public Text name, empty; }
        private sealed class Calling { public GameObject root; public Image head, fill; public Text word, name, effect; public string type; public bool pressing, used; public float held; }
        private sealed class Lying { public GameObject root; public RawImage icon; public Text name; public Button take; public string id; }

        private readonly BagLatch latch = new BagLatch();
        private readonly string[] placed = new string[Places]; // what lies where; an item keeps its place while others come and go
        private readonly Dictionary<int, float> noteAt = new Dictionary<int, float>();
        private readonly List<BagStage.Laid> laid = new List<BagStage.Laid>();

        private BagState state;
        private MinotaurView view;
        private float readAt, now, nextWords, refusedAt = -10f;
        private int hauntRead = -1, lastHp, side;
        private Vector3 down;
        private Vector2 lean;
        private bool held, sensor;
        private float pull, pullShown;
        private string aim, askedAs, asked, refusal = "";
        private BagNote told; // a refusal with no paper of its own
        private float toldAt, sosAt = -10f, darkAt = -100f;
        private bool ghost; // slips in white ink
        // the hand
        private string handSlug, handId;
        private float raised, useHeld;
        private bool pressing, used;
        // the inside
        private string lifted;
        private float rise, spin, handleShownUntil = -1f;
        private int inside, handle;

        private BagStage stage;
        private RenderTexture handPicture, bagPicture;
        private Font typed, pen;
        private readonly Calling shout = new Calling { type = "bagSay" }, power = new Calling { type = "bagJob" }, hack = new Calling { type = "bagHack" };
        private OfferingInteractionController shared;
        private BreatherShopController shop;
        private RoomLight light_;
        private GameObject counter, stopKey;
        private RectTransform shopKey;
        private Image hackRing;
        private Text hackWord;
        private Button sosKey;
        private Text sosWord;
        private GameObject play, tag_, useKey, pullHint, bagView, sheet, closeKey;
        private RawImage handWindow, bagWindow;
        private RectTransform turned, hintTurned, sanityFill;
        private Image useDisc, useFill, ring;
        private Text tagName, tagText, tagAim, useWord, handleWord, hint, sheetName, sheetUses, sheetText, sheetWhy, title, sanityWord, floorWords, liningName, handleName;
        private Button aimKey, holdKey, awayKey, dropKey;
        private readonly Slip[] slips = new Slip[2], bagSlips = new Slip[3];
        private readonly Text[] chips = new Text[3], bagChips = new Text[4];
        private readonly Spot[] spots = new Spot[Places];
        private readonly Rect[] areas = new Rect[Places], tags = new Rect[Places];
        private string tagged; // what the name tags were laid out for
        private readonly Lying[] lying = new Lying[4];

        private void Awake()
        {
            inside = BagKit.IndexOf(BagKit.Current.insides, PlayerPrefs.GetString(InsideKey));
            handle = BagKit.IndexOf(BagKit.Current.handles, PlayerPrefs.GetString(HandleKey));
            BuildUi();
        }

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (client != null) client.ServerErrorWithCommand += OnRefused;
        }

        private void OnDisable()
        {
            if (client != null) client.ServerErrorWithCommand -= OnRefused;
            Rest();
        }

        private void OnApplicationPause(bool away) { LetGo(); pressing = shout.pressing = power.pressing = hack.pressing = false; }

        // ------------------------------------------------------------------ every frame

        private void Update()
        {
            now = Time.unscaledTime;
            float dt = Time.unscaledDeltaTime;
            MinotaurView latest = client != null ? client.View : null;
            if (!SharedSessionControls.IsCurrent(client, latest) || client.Stopped) { Rest(); view = null; return; }
            if (!ReferenceEquals(latest, view)) Read(latest);
            if (state == null || !ShowsIn(view.phase)) { Rest(); return; }
            Sense(dt);
            Tick(dt);
            if (now >= nextWords) { nextWords = now + 0.2f; Say(); }
            if (latch.IsOpen) DrawBag(Screen.width, Screen.height); else DrawHand(Screen.width, Screen.height);
        }

        public static bool ShowsIn(string phase) => phase == "PREP" || BreatherShopLogic.IsRoundPhase(phase) || BreatherShopLogic.IsBreatherPhase(phase);

        private void Read(MinotaurView latest)
        {
            if (view != null && latest.hp < lastHp) latch.Hit();
            lastHp = latest.hp;
            view = latest;
            BagState before = state;
            state = BagState.Read(latest.raw);
            readAt = now;
            nextWords = 0f;
            bool sameHaunt = hauntRead == latest.hauntRevision;
            if (!sameHaunt) { hauntRead = latest.hauntRevision; noteAt.Clear(); darkAt = -100f; }
            ghost = NightState.Read(latest.raw)?.ghost != null;
            if (state == null) return;
            if (before != null && sameHaunt) Sound(HauntSoundLogic.OfBag(before, state));
            if (before != null && state.panic && !before.panic) { HauntSounds.Play("breath-scared", 0.8f); HauntSounds.Pulse(90); }
            if (light_ == null) light_ = FindObjectOfType<RoomLight>();
            if (sameHaunt && BreatherShopLogic.IsRoundPhase(latest.phase) && BagState.Darkened(before, state, light_ != null ? light_.Baseline : null)) darkAt = now;
            foreach (BagNote n in state.notes) if (!noteAt.ContainsKey(n.id)) noteAt[n.id] = now;
            Place(placed, state);
            if (state.Find(lifted) == null) lifted = null;
        }

        private static void Sound(string name)
        {
            if (name == null) return;
            HauntSounds.Play(name);
            if (HauntSoundLogic.IsUse(name)) HauntSounds.Pulse(45);
        }

        public static void Place(string[] placed, BagState state)
        {
            for (int i = 0; i < placed.Length; i++) if (state.Find(placed[i]) == null) placed[i] = null;
            foreach (BagItem item in state.items)
            {
                int free = Array.IndexOf(placed, null);
                if (free >= 0 && Array.IndexOf(placed, item.instanceId) < 0) placed[free] = item.instanceId;
            }
        }

        private void Sense(float dt)
        {
            if (SystemInfo.supportsGyroscope && !Input.gyro.enabled) Input.gyro.enabled = true;
            Vector3 g = BadgeSway.Gravity();
            sensor = g.sqrMagnitude > 0.1f;
            down = Vector3.Lerp(down, g, Mathf.Min(1f, dt * 9f));
            int was = side;
            side = sensor ? BagLatch.SideOf(down, side) : -1;
            if (was != side) nextWords = 0f;
            Vector2 leans = sensor ? BadgeSway.Lean(down) : new Vector2(0f, 0.5f);
            if (latch.IsOpen && sensor) leans.x = down.normalized.y * side; // sideways, the long axis is the one that tips left and right
            lean = Vector2.Lerp(lean, new Vector2(Mathf.Clamp(leans.x, -0.5f, 0.5f), Mathf.Clamp(leans.y - 0.5f, -0.5f, 0.5f)), Mathf.Min(1f, dt * 6f));
        }

        private void Tick(float dt)
        {
            bool open = latch.IsOpen;
            latch.Step(dt, held, pull >= PullEnough, side, sensor, false);
            if (open != latch.IsOpen) { if (open) BadgeEditor.Buzz(15); else HauntSounds.Pulse(45); HauntSounds.Play(open ? "bag-close" : "bag-open"); lifted = null; held = pressing = false; nextWords = 0f; }
            pullShown = Mathf.Lerp(pullShown, held ? Mathf.Clamp(pull, 0f, 0.13f) : 0f, Mathf.Min(1f, dt * 14f));
            rise = Mathf.MoveTowards(rise, lifted != null || now < handleShownUntil ? 1f : 0f, dt * 5f);
            spin += dt * 38f;
            if (held) SayPull();

            // one hand: the old item goes down before the new one comes up
            BagItem item = state.Held;
            if (handId != item?.instanceId)
            {
                raised = Mathf.MoveTowards(raised, 0f, dt * 5f);
                if (raised <= 0f || handSlug == null) { handId = item?.instanceId; handSlug = Things.SlugOf(item?.typeId); raised = 0f; }
            }
            else if (item != null)
            {
                float wait = EquipLeft / 1000f;
                raised = view.downed ? Mathf.MoveTowards(raised, 0f, dt * 2f) : wait > 0f ? Mathf.Max(raised, 1f - wait) : Mathf.MoveTowards(raised, 1f, dt * 4f);
            }

            Hold(shout, state.phrase, dt);
            Hold(power, state.job, dt);
            Hold(hack, hack.root.activeSelf ? HackCall : null, dt);
            useHeld = pressing && !used && WhyNot(item) == null ? useHeld + Mathf.Min(dt, 0.1f) : 0f;
            useFill.fillAmount = useHeld / UseSeconds;
            if (useHeld < UseSeconds) return;
            used = true;
            BadgeEditor.Buzz(35);
            Send("bagUse", item.instanceId, Aim(item));
        }

        private void Hold(Calling call, BagCall what, float dt)
        {
            call.held = call.pressing && !call.used && WhyNot(what) == null ? call.held + Mathf.Min(dt, 0.1f) : 0f;
            call.fill.fillAmount = call.held / UseSeconds;
            if (call.held < UseSeconds) return;
            call.used = true;
            BadgeEditor.Buzz(35);
            Send(call.type, null);
        }

        private string WhyNot(BagCall what) => what == null || what.passive ? "" : !what.usable ? (what.why.Length > 0 ? what.why : "Not now.") : Paused;
        private string Paused => client != null && client.ActionsPaused ? "Wait: " + client.PauseReason.ToLowerInvariant() + "." : null;

        private float EquipLeft => Mathf.Max(0f, state.equipInMs - (now - readAt) * 1000f);
        /// <summary>0 when over, and for -1, which has no clock.</summary>
        private int Seconds(int ms) => Mathf.CeilToInt(Mathf.Max(0f, ms - (now - readAt) * 1000f) / 1000f);
        private bool Refused => now < refusedAt + RefusalSeconds;

        /// <summary>Null when USE works right now.</summary>
        private string WhyNot(BagItem item)
        {
            if (item == null || item.passive) return "";
            if (EquipLeft > 0f) return "Getting it ready...";
            if (item.readyInMs < 0) return "Used up for this round.";
            if (Seconds(item.readyInMs) > 0) return "Ready again in " + Seconds(item.readyInMs) + " s";
            if (!item.usable) return item.why.Length > 0 ? item.why : "Not now.";
            if (item.target != "none" && item.targets.Count == 0) return "Nobody to use it on.";
            return Paused;
        }

        /// <summary>The chosen target while it is still legal, else the host's best one.</summary>
        private string Aim(BagItem item) => item.targets.Contains(aim) ? aim : item.targets.Count > 0 ? item.targets[0] : null;

        private void NextAim()
        {
            BagItem item = state?.Held;
            if (item == null || item.targets.Count < 2) return;
            aim = item.targets[(item.targets.IndexOf(Aim(item)) + 1) % item.targets.Count];
            BadgeEditor.Buzz(8);
            HauntSounds.Play("page", 0.3f);
            nextWords = 0f;
        }

        /// <summary>Tapped in the room instead of in the bag. A refusal is shown the same way.</summary>
        public void Take(string foundId) { if (client != null) Send("bagTake", foundId); }

        private void Send(string type, string itemId, string target = null)
        {
            asked = type;
            string why = client.Bag(type, itemId, target, id => askedAs = id);
            if (why != null) Refuse(NotSent(why));
        }

        internal static string NotSent(string why) => why == "TRACKING_PAUSED" ? "The phone lost the room. Hold it up and look around." : why == "HOST_PAUSED" ? "The host is away. Wait a moment." : "Not now.";

        private BagCall HackCall => state.hack == null ? null : new BagCall { name = "The shop, now", effect = "Stand still: 1 % off each second, up to " + state.hack.max + " %. The monster hears it.", why = state.hack.why, usable = state.hack.usable };

        private void StopHack()
        {
            asked = "bagHack";
            string why = client.Night("bagHack", id => askedAs = id, ("on", false));
            if (why != null) Refuse(NotSent(why));
        }

        private void OpenShop() { if (shop != null) shop.OpenMidRound(); }

        private void OnRefused(string code, string message, string commandId)
        {
            if (string.IsNullOrEmpty(message)) message = "Not now.";
            if (code == "JAMMED") Tell(message, "jammed"); // a step, asked for by the room tracking and not by this bag
            else if (commandId != null && commandId == askedAs) Refuse(message);
        }

        private void Refuse(string message)
        {
            if (asked == "bagSos") sosAt = -10f;
            bool slip = asked == "bagSay" || asked == "bagJob" || asked == "bagSos" || asked == "bagHack";
            if (slip || state?.Held == null) Tell(message, "refused");
            if (slip) return;
            refusal = message; refusedAt = now; nextWords = 0f; BadgeEditor.Buzz(60);
        }

        private void Tell(string message, string kind) { told = new BagNote { text = message, kind = kind }; toldAt = now; nextWords = 0f; BadgeEditor.Buzz(60); }

        private void CallForHelp()
        {
            if (state == null || view == null || !view.downed || now < sosAt + SosSeconds) return;
            sosAt = now;
            nextWords = 0f;
            Send("bagSos", null);
        }

        // ------------------------------------------------------------------ hide and clean up

        private void Rest()
        {
            latch.Close();
            LetGo();
            pressing = shout.pressing = power.pressing = hack.pressing = false;
            told = null;
            pullShown = raised = 0f;
            handId = handSlug = lifted = null;
            if (play.activeSelf) play.SetActive(false);
            if (pullHint.activeSelf) pullHint.SetActive(false);
            ShowBag(false);
            stage?.Dispose(); stage = null;
            Free(ref handPicture, handWindow); Free(ref bagPicture, bagWindow);
        }

        private void ShowBag(bool show)
        {
            if (show) RecHudOverlay.Turned = side;
            if (bagView.activeSelf == show) return;
            bagView.SetActive(show);
            RecHudOverlay.FormOpen = show;
            if (!show) RecHudOverlay.Turned = 0;
        }

        private static void Free(ref RenderTexture picture, RawImage window)
        {
            if (picture == null) return;
            if (window != null) window.texture = null;
            picture.Release(); Things.Kill(picture); picture = null;
        }

        // ------------------------------------------------------------------ pictures

        private static void Fit(ref RenderTexture picture, RawImage window, int width, int height, string name)
        {
            if (picture != null && picture.width == width && picture.height == height) return;
            Free(ref picture, window);
            picture = new RenderTexture(width, height, 24, RenderTextureFormat.ARGB32) { name = name, antiAliasing = 4 };
            window.texture = picture;
        }

        private void DrawHand(int width, int height)
        {
            if (stage == null) stage = new BagStage();
            Free(ref bagPicture, bagWindow);
            Fit(ref handPicture, handWindow, width, Mathf.RoundToInt(height * HandHigh), "Hand");
            stage.DrawHand(handPicture, handSlug, raised, lean, now, BagKit.Current.handles[handle].id, (HandleBand.xMin + HandleBand.xMax) / 2f, pullShown / HandHigh);
        }

        private void DrawBag(int width, int height)
        {
            if (stage == null) stage = new BagStage();
            Free(ref handPicture, handWindow);
            const float sharp = 0.8f; // ponytail: a full-size picture costs the phone more than it shows
            Fit(ref bagPicture, bagWindow, Mathf.RoundToInt(height * sharp), Mathf.RoundToInt(width * sharp), "Bag");
            laid.Clear();
            for (int i = 0; i < Places; i++)
            {
                BagItem item = state.Find(placed[i]);
                string slug = item == null || item.instanceId == lifted ? null : Things.SlugOf(item.typeId);
                if (slug != null) laid.Add(new BagStage.Laid { slug = slug, place = i, level = item.instanceId == state.heldId ? 0.4f : 1f });
            }
            string up = Things.SlugOf(state.Find(lifted)?.typeId), shown = up != null ? "Things/" + up : now < handleShownUntil ? BagStage.HandlePath(BagKit.Current.handles[handle].id) : null;
            stage.DrawInside(bagPicture, BagKit.Current.insides[inside], laid, shown, rise, spin, lean);
        }

        // ------------------------------------------------------------------ words

        private void Say()
        {
            bool open = latch.IsOpen;
            if (play.activeSelf == open) play.SetActive(!open);
            if (pullHint.activeSelf && (open || !held)) pullHint.SetActive(false);
            ShowBag(open);
            if (open) { SayBag(); return; }

            BagItem item = state.Held;
            tag_.SetActive(item != null && !ghost);
            if (item != null && !ghost) SayTag(item);
            handleWord.text = "BAG " + state.items.Count + "/" + state.slots;

            float band = BreatherShopLogic.QuickUseMinY(view);
            bool room = !BreatherShopLogic.IsBreatherPhase(view.phase); // the shop covers the band then; the bag itself still has them
            bool rounds = BreatherShopLogic.IsRoundPhase(view.phase), down = view.downed;
            if (shared == null) shared = FindObjectOfType<OfferingInteractionController>();
            SayCall(shout, rounds && !down && !(shared != null && shared.ReviveShown) ? state.phrase : null, "SHOUT"); // a friend on the floor comes first
            SayCall(power, rounds && !down ? state.job : null, "POWER");
            if (sosKey.gameObject.activeSelf != (rounds && down)) sosKey.gameObject.SetActive(rounds && down);
            sosKey.interactable = now >= sosAt + SosSeconds;
            sosWord.text = sosKey.interactable ? "CALL FOR HELP" : "THEY HEARD YOU";

            SayHack(rounds && !down && string.IsNullOrEmpty(view.channelId));
            List<BagEffect> marks = Marks();
            int effects = room ? Mathf.Min(marks.Count, chips.Length) : 0, shown = 0;
            for (int i = 0; i < chips.Length; i++)
            {
                SayEffect(chips[i], i < effects ? marks[i] : null, i == chips.Length - 1 ? marks.Count - chips.Length : 0);
                B4Ui.Anchor((RectTransform)chips[i].transform.parent, 0.60f, band + 0.0475f - i * 0.0235f, 0.97f, band + 0.0695f - i * 0.0235f);
            }
            if (told != null && now > toldAt + NoteSeconds * 0.6f) told = null;
            for (int i = 0; i < slips.Length; i++)
            {
                if (i == 0 && told != null) { SayNote(slips[0], told); B4Ui.Anchor((RectTransform)slips[0].root.transform, 0.03f, band, effects > 0 ? 0.59f : 0.495f, band + 0.0695f); continue; }
                BagNote note = room && shown < state.notes.Count && (i == 0 || effects == 0) ? state.notes[shown++] : null;
                if (note != null && (!noteAt.TryGetValue(note.id, out float at) || now > at + NoteSeconds)) note = null;
                SayNote(slips[i], note);
                float x = i == 0 ? 0.03f : 0.505f;
                B4Ui.Anchor((RectTransform)slips[i].root.transform, x, band, effects > 0 ? 0.59f : x + 0.465f, band + 0.0695f);
            }
        }

        /// <summary>The most pressing first: panic, the dark, then the spot and what works on you.</summary>
        private List<BagEffect> Marks()
        {
            var marks = new List<BagEffect>();
            if (state.panic) marks.Add(new BagEffect { label = "PANIC: loud, cannot hide" });
            if (now < darkAt + DarkSeconds) marks.Add(new BagEffect { label = "TOO DARK: Sanity falls" });
            marks.AddRange(state.spot);
            marks.AddRange(state.effects);
            return marks;
        }

        /// <summary>For hackers the paper that hacks the shop; the counter with the percent and the shop's key while a hack runs or the shop is open anyway.</summary>
        private void SayHack(bool room)
        {
            bool open = room && state.midRound, active = open && state.hack != null && state.hack.active;
            SayCall(hack, room && !open && state.hack != null ? HackCall : null, "HACK");
            if (counter.activeSelf != open) counter.SetActive(open);
            if (!open) return;
            if (shop == null) shop = FindObjectOfType<BreatherShopController>();
            hackRing.gameObject.SetActive(active);
            stopKey.SetActive(active);
            B4Ui.Anchor(shopKey, 0.41f, active ? 0.52f : 0.10f, 0.97f, active ? 0.95f : 0.90f);
            if (active) hackRing.fillAmount = state.hack.percent / (float)state.hack.max;
            hackWord.text = active ? "-" + state.hack.percent + "%" : "IT IS\nOPEN";
        }

        private void SayTag(BagItem item)
        {
            string why = WhyNot(item), at = item.passive ? null : Aim(item);
            bool ready = why == null, red = Refused || (!item.passive && !ready);
            tagName.text = item.name.ToUpperInvariant() + "  " + InkTag + Uses(item) + "</color>";
            tagText.text = Refused ? refusal : red ? why : item.effect;
            tagText.color = red ? BadgeEditor.Red : BadgeEditor.Print;
            aimKey.interactable = item.targets.Count > 1;
            tagAim.text = item.passive ? "works by itself" : at == null ? (item.cost > 0 ? "costs " + item.cost + " sanity" : "") :
                "on " + BagState.TargetName(view.raw, at, client != null ? client.PlayerId : null) + (item.targets.Count > 1 ? "  (" + (item.targets.IndexOf(at) + 1) + " of " + item.targets.Count + ", tap to change)" : "");
            tagText.rectTransform.anchorMin = new Vector2(0.035f, tagAim.text.Length > 0 ? 0.30f : 0.06f);
            useKey.SetActive(!item.passive);
            useDisc.color = ready ? BadgeEditor.Red : new Color(0.42f, 0.40f, 0.39f);
            int wait = Seconds(item.readyInMs);
            useWord.text = wait > 0 ? wait.ToString() : "USE";
            useWord.color = ready ? Color.white : new Color(1f, 1f, 1f, 0.6f);
        }

        private void SayCall(Calling call, BagCall what, string word)
        {
            if (what != null && what.passive) what = null;
            if (call.root.activeSelf != (what != null)) call.root.SetActive(what != null);
            if (what == null) return;
            string why = WhyNot(what);
            call.word.text = why != null ? word : "HOLD: " + word + (what.cost > 0 ? "  -" + what.cost + " SANITY" : "");
            call.head.color = why == null ? BadgeEditor.Red : new Color(0.42f, 0.40f, 0.39f);
            call.name.text = what.name;
            call.name.color = why == null ? BadgeEditor.Ink : BadgeEditor.Print;
            call.effect.text = why ?? what.effect;
            call.effect.color = why == null ? BadgeEditor.Print : BadgeEditor.Red;
        }

        private static string Uses(BagItem item) => item.uses < 0 ? "no limit" : item.uses == 1 ? "1 use" : item.uses + " uses";

        private void SayPull()
        {
            if (!pullHint.activeSelf) pullHint.SetActive(true);
            hintTurned.localRotation = Quaternion.Euler(0f, 0f, (sensor ? side : 0) * 90f);
            ring.fillAmount = latch.Progress;
            hint.text = latch.Progress > 0f ? "KEEP HOLDING\n" + Mathf.CeilToInt((1f - latch.Progress) * BagLatch.Seconds) : sensor && pull < PullEnough ? "PULL THE\nHANDLE UP" :
                sensor && side == 0 ? "NOW TURN THE\nPHONE SIDEWAYS" : "LET GO AND\nPULL AGAIN";
        }

        private void SayNote(Slip slip, BagNote note)
        {
            if (slip.root.activeSelf != (note != null)) slip.root.SetActive(note != null);
            if (note == null) return;
            bool whisper = note.kind == "whisper", bad = note.kind == "bad" || note.kind == "jammed" || note.kind == "refused", truth = note.kind == "truth";
            slip.paper.color = whisper ? Dark : ghost ? Grave : Paper;
            slip.head.text = whisper ? "A WHISPER. MAYBE A LIE." : truth ? "TRUE" : note.kind == "jammed" ? "THE DOOR IS JAMMED" : note.kind == "refused" ? "NOT NOW" : note.IsBrokenHack ? "HACK BROKEN" : bad ? "BAD NEWS" : "NOTE";
            slip.head.color = whisper ? new Color(0.75f, 0.62f, 0.88f) : truth ? Good : bad ? BadgeEditor.Red : BadgeEditor.Print;
            slip.words.text = note.text;
            slip.words.color = whisper ? Pale : bad ? BadgeEditor.Red : BadgeEditor.Ink;
            slip.words.fontStyle = whisper ? FontStyle.Italic : FontStyle.Normal;
            if (ghost && !whisper) { slip.words.color = Color.white; if (!bad && !truth) slip.head.color = Pale; }
        }

        private void SayEffect(Text chip, BagEffect effect, int more)
        {
            GameObject box = chip.transform.parent.gameObject;
            if (box.activeSelf != (effect != null)) box.SetActive(effect != null);
            if (effect == null) return;
            box.GetComponent<Image>().color = effect.good ? new Color(0.06f, 0.24f, 0.13f, 0.92f) : new Color(0.38f, 0.05f, 0.07f, 0.92f);
            int left = Seconds(effect.msLeft);
            chip.text = (effect.good ? "+ " : "! ") + effect.label + (left > 0 ? "  " + left + " s" : effect.msLeft < 0 ? "  this round" : "") + (more > 0 ? "  (+" + more + ")" : "");
            chip.fontSize = ChipSize;
            chip.fontSize = Mathf.Clamp(Mathf.FloorToInt(ChipSize * chip.rectTransform.rect.width / Mathf.Max(1f, chip.preferredWidth)), 13, ChipSize); // one line
        }

        private void SayBag()
        {
            turned.localRotation = Quaternion.Euler(0f, 0f, side * 90f);
            Rect screen = ((RectTransform)turned.parent).rect;
            turned.sizeDelta = new Vector2(screen.height, screen.width);
            closeKey.SetActive(!sensor);
            BagItem up = state.Find(lifted);
            BagKit.Look lies = BagKit.Current.insides[inside];
            float aspect = screen.width > 0f ? screen.height / screen.width : 2.2f;
            title.text = state.items.Count + " of " + state.slots + " places full";
            sanityWord.text = "SANITY " + state.sanity;
            sanityFill.anchorMax = new Vector2(Mathf.Clamp01(state.sanity / (float)state.sanityMax), 1f);
            liningName.text = lies.name; handleName.text = BagKit.Current.handles[handle].name;

            PlaceTags(lies, aspect);
            for (int i = 0; i < Places; i++)
            {
                Spot spot = spots[i];
                BagItem item = state.Find(placed[i]);
                bool there = up == null && now >= handleShownUntil && (item != null || i < Mathf.Max(state.slots, lies.places.Length));
                if (spot.root.activeSelf != there) spot.root.SetActive(there);
                spot.tag.SetActive(there && item != null);
                if (!there) continue;
                Rect area = BagStage.AreaOf(lies, i, aspect);
                B4Ui.Anchor((RectTransform)spot.root.transform, area.xMin, area.yMin, area.xMax, area.yMax);
                if (item != null) B4Ui.Anchor((RectTransform)spot.tag.transform, tags[i].xMin, tags[i].yMin, tags[i].xMax, tags[i].yMax - 0.003f);
                spot.box.enabled = item == null && i < state.slots;
                spot.empty.text = item != null ? "" : i < state.slots ? "EMPTY" : "opens when you\nclear a round";
                if (item != null) spot.name.text = item.name + "  " + InkTag + (item.instanceId == state.heldId ? "in hand" : item.uses < 0 ? "" : "x" + item.uses) + "</color>";
            }

            sheet.SetActive(up != null);
            if (up != null) SaySheet(up);
            for (int i = 0; i < bagSlips.Length; i++) SayNote(bagSlips[i], up == null && i < state.notes.Count ? state.notes[i] : null);
            List<BagEffect> marks = Marks();
            for (int i = 0; i < bagChips.Length; i++) SayEffect(bagChips[i], up == null && i < marks.Count ? marks[i] : null, i == bagChips.Length - 1 ? marks.Count - bagChips.Length : 0);

            bool full = state.items.Count >= state.slots, tell = Refused && up == null;
            for (int i = 0; i < lying.Length; i++)
            {
                BagFound f = !tell && i < state.here.Count ? state.here[i] : null;
                if (lying[i].root.activeSelf != (f != null)) lying[i].root.SetActive(f != null);
                if (f == null) continue;
                lying[i].id = f.id;
                lying[i].icon.texture = Things.Icon(Things.SlugOf(f.typeId));
                lying[i].icon.enabled = lying[i].icon.texture != null;
                lying[i].name.text = f.name;
                lying[i].take.interactable = !full;
                lying[i].take.GetComponentInChildren<Text>().text = full ? "BAG FULL" : "TAKE";
            }
            floorWords.text = tell ? refusal : state.here.Count > 0 ? "" : sensor ? "Nothing lies here. Turn the phone upright to close the bag." : "Nothing lies here.";
            floorWords.color = tell ? new Color(1f, 0.55f, 0.5f) : Pale;
        }

        private void PlaceTags(BagKit.Look lies, float aspect)
        {
            string key = lies.id + aspect + string.Join(",", placed);
            if (key == tagged) return;
            tagged = key;
            for (int i = 0; i < Places; i++) areas[i] = state.Find(placed[i]) != null ? BagStage.AreaOf(lies, i, aspect) : default;
            LayTags(areas, tags);
        }

        /// <summary>
        /// A name tag for every item (an empty area has none): near its foot, never on another tag, and off the other items as far as there is
        /// room. ponytail: tries a grid of places one item after the other; good for the six a bag holds.
        /// </summary>
        public static void LayTags(Rect[] items, Rect[] tags)
        {
            const float wide = 0.125f, high = 0.054f;
            for (int n = 0; n < items.Length; n++)
            {
                if (items[n].width <= 0f) { tags[n] = default; continue; }
                float best = float.MaxValue;
                Rect at = default;
                for (float x = Edge; x <= 0.7f - wide; x += 0.0125f)
                    for (float y = 0.165f; y <= 0.82f; y += 0.0125f)
                    {
                        var tag = new Rect(x, y, wide, high);
                        // the screen lies on its side, about twice as wide as high
                        float cost = 12f * new Vector2((tag.center.x - items[n].center.x) * 2.2f, tag.center.y - items[n].yMin).magnitude + 1.5f * Shared(tag, items[n]);
                        for (int k = 0; k < items.Length; k++)
                        {
                            if (k != n) cost += 14f * Shared(tag, items[k]);
                            if (k < n && tags[k].Overlaps(tag)) cost += 1000f;
                        }
                        if (cost < best) { best = cost; at = tag; }
                    }
                tags[n] = at;
            }
        }

        /// <summary>The part of a tag that lies on an item, 0 to 1.</summary>
        public static float Shared(Rect tag, Rect item) =>
            Mathf.Max(0f, Mathf.Min(tag.xMax, item.xMax) - Mathf.Max(tag.xMin, item.xMin)) * Mathf.Max(0f, Mathf.Min(tag.yMax, item.yMax) - Mathf.Max(tag.yMin, item.yMin)) / (tag.width * tag.height);

        private void SaySheet(BagItem item)
        {
            bool inHand = item.instanceId == state.heldId;
            sheetName.text = item.name;
            sheetUses.text = Uses(item).ToUpperInvariant() + (item.cost > 0 ? " / COSTS " + item.cost + " SANITY" : "") + (item.from == "shop" ? " / BOUGHT" : item.from == "found" ? " / FOUND" : "");
            sheetText.text = item.effect;
            sheetWhy.text = Refused ? refusal : item.passive ? "Works by itself, even in the bag." : inHand ? "In your hand. Turn the phone upright to use it." : "Hold it to use it.";
            sheetWhy.color = Refused ? BadgeEditor.Red : BadgeEditor.Ink;
            holdKey.interactable = !inHand; awayKey.interactable = inHand;
        }

        // ------------------------------------------------------------------ touches

        private void Lift(int place)
        {
            if (state?.Find(placed[place]) == null) return;
            lifted = placed[place];
            rise = spin = 0f;
            HauntSounds.Play("page", 0.5f);
            BadgeEditor.Buzz(12);
            nextWords = 0f;
        }

        private void LayDown() { lifted = null; nextWords = 0f; }

        private void Step(bool ofHandle, int by)
        {
            BagKit.Look[] all = ofHandle ? BagKit.Current.handles : BagKit.Current.insides;
            int next = ((ofHandle ? handle : inside) + by + all.Length) % all.Length;
            if (ofHandle) handle = next; else inside = next;
            handleShownUntil = ofHandle ? now + 1.8f : -1f; // a new handle is held up for a moment
            lifted = null;
            PlayerPrefs.SetString(ofHandle ? HandleKey : InsideKey, all[next].id);
            HauntSounds.Play("clasp", 0.4f);
            BadgeEditor.Buzz(8);
            nextWords = 0f;
        }

        private void Pulled(Vector2 by) { if (!held) HauntSounds.Play("zip", 0.4f); held = true; pull = by.y; }
        private void LetGo() { held = false; pull = 0f; nextWords = 0f; }

        // ------------------------------------------------------------------ building

        private void BuildUi()
        {
            typed = Resources.Load<Font>("Form/Typewriter"); pen = Resources.Load<Font>("Form/Handwriting");
            B4Ui.EnsureEventSystem();
            BuildPlay(B4Ui.MakeCanvas("BagHandCanvas", 445, transform).transform); // under every other control
            Transform over = B4Ui.MakeCanvas("BagCanvas", 491, transform).transform; // over the haunt HUDs, under REC and ALL-STOP (500)
            BuildHint(over);
            BuildBag(over);
        }

        private void BuildPlay(Transform root)
        {
            play = BadgeEditor.Page(root, "Hand");
            handWindow = Window(play.transform, "Held Item", HandHigh);
            handWindow.raycastTarget = false;

            Transform zone = PlayerCard.Box(play.transform, "Bag Handle", BadgeEditor.Clear, HandleBand.xMin, HandleBand.yMin, HandleBand.xMax, HandleBand.yMax);
            var touch = zone.gameObject.AddComponent<BadgeTouch>();
            touch.Moved = Pulled;
            touch.Released = (at, by, seconds) => LetGo();
            handleWord = Words(zone, "Places", "", 28, typed, Paper, 0f, 0.02f, 1f, 0.27f);
            handleWord.gameObject.AddComponent<Outline>().effectColor = new Color(0f, 0f, 0f, 0.9f);

            Transform t = Sheet(play.transform, "Item Tag", TagBand.xMin, TagBand.yMin, TagBand.xMax, TagBand.yMax);
            tag_ = t.gameObject;
            aimKey = tag_.AddComponent<Button>();
            aimKey.transition = Selectable.Transition.None;
            aimKey.onClick.AddListener(NextAim);
            tagName = Left(Words(t, "Name", "", 29, typed, BadgeEditor.Print, 0.035f, 0.70f, 0.76f, 0.97f), TextAnchor.MiddleLeft);
            tagText = Left(Words(t, "Effect", "", 27, typed, BadgeEditor.Print, 0.035f, 0.30f, 0.76f, 0.71f), TextAnchor.UpperLeft);
            tagAim = Left(Words(t, "Target", "", 34, pen, BadgeEditor.Ink, 0.035f, 0.02f, 0.76f, 0.31f), TextAnchor.MiddleLeft);
            useKey = PlayerCard.Box(t, "Use", BadgeEditor.Clear, 0.775f, 0f, 1f, 1f).gameObject;
            useDisc = Disc(useKey.transform, "Disc", BadgeEditor.Red, 124f);
            useFill = Disc(useKey.transform, "Fill", BadgeEditor.Ink, 124f);
            useFill.type = Image.Type.Filled; useFill.fillMethod = Image.FillMethod.Radial360; useFill.fillOrigin = 2; useFill.fillAmount = 0f;
            Image cap = Disc(useKey.transform, "Cap", new Color(0f, 0f, 0f, 0.16f), 98f);
            useWord = Words(cap.transform, "Word", "USE", 38, typed, Color.white, 0.02f, 0.1f, 0.98f, 0.9f);
            useWord.fontStyle = FontStyle.Bold;
            var hold = useKey.AddComponent<B4HoldButton>();
            hold.Pressed += () => { pressing = true; used = false; };
            hold.Released += () => pressing = false;

            BuildCall(shout, ShoutBand);
            BuildCall(power, PowerBand);
            BuildCall(hack, HackBand);
            Transform desk = Sheet(play.transform, "Shop Counter", HackBand.xMin, HackBand.yMin, HackBand.xMax, HackBand.yMax);
            counter = desk.gameObject;
            hackRing = BadgeEditor.Drawn(desk, "Ring", "ring", BadgeEditor.Red);
            hackRing.fillMethod = Image.FillMethod.Radial360; hackRing.fillOrigin = 2;
            B4Ui.Anchor(hackRing.rectTransform, 0.01f, 0.03f, 0.39f, 0.97f);
            hackWord = Words(desk, "Percent", "", 32, typed, BadgeEditor.Print, 0.06f, 0.2f, 0.34f, 0.8f);
            shopKey = (RectTransform)Key(desk, "SHOP", 0.41f, 0.52f, 0.97f, 0.95f, OpenShop).transform;
            stopKey = Key(desk, "STOP", 0.41f, 0.06f, 0.97f, 0.48f, StopHack).gameObject;
            Transform help = Sheet(play.transform, "Call For Help", SosBand.xMin, SosBand.yMin, SosBand.xMax, SosBand.yMax);
            Transform cry = PlayerCard.Box(help, "Red", BadgeEditor.Red, 0.02f, 0.08f, 0.98f, 0.92f);
            sosWord = Words(cry, "Word", "", 92, typed, Color.white, 0.03f, 0.36f, 0.97f, 0.96f);
            sosWord.fontStyle = FontStyle.Bold;
            Words(cry, "What", "Everybody hears you and learns where you lie.", 44, pen, Paper, 0.03f, 0.05f, 0.97f, 0.38f);
            sosKey = help.gameObject.AddComponent<Button>();
            sosKey.targetGraphic = cry.GetComponent<Image>();
            sosKey.onClick.AddListener(CallForHelp);

            for (int i = 0; i < slips.Length; i++) slips[i] = Note(play.transform, 34, 0.71f);
            for (int i = 0; i < chips.Length; i++) chips[i] = Chip(play.transform);
            play.SetActive(false);
        }

        /// <summary>The whole paper is the button: the fill runs over its head while a finger holds it.</summary>
        private void BuildCall(Calling call, HudBand at)
        {
            Transform t = Sheet(play.transform, call.type, at.xMin, at.yMin, at.xMax, at.yMax);
            call.root = t.gameObject;
            call.head = PlayerCard.Box(t, "Head", BadgeEditor.Red, 0f, 0.80f, 1f, 1f).GetComponent<Image>();
            call.head.raycastTarget = false;
            call.fill = Drawn(call.head.transform, "Fill", BadgeEditor.Ink);
            call.word = Words(call.head.transform, "Word", "", 25, typed, Color.white, 0.03f, 0f, 0.97f, 1f);
            call.word.fontStyle = FontStyle.Bold;
            call.name = Left(Words(t, "Name", "", 36, pen, BadgeEditor.Ink, 0.04f, 0.57f, 0.97f, 0.80f), TextAnchor.MiddleLeft);
            call.effect = Left(Words(t, "Effect", "", 25, typed, BadgeEditor.Print, 0.04f, 0.02f, 0.97f, 0.57f), TextAnchor.UpperLeft);
            var hold = call.root.AddComponent<B4HoldButton>();
            hold.Pressed += () => { call.pressing = true; call.used = false; };
            hold.Released += () => call.pressing = false;
        }

        private static Image Drawn(Transform parent, string name, Color color)
        {
            Image bar = Disc(parent, name, color, 0f);
            bar.sprite = Sprite.Create(Texture2D.whiteTexture, new Rect(0f, 0f, 4f, 4f), Vector2.one * 0.5f);
            B4Ui.Anchor(bar.rectTransform, 0f, 0f, 1f, 1f);
            bar.type = Image.Type.Filled; bar.fillMethod = Image.FillMethod.Horizontal; bar.fillAmount = 0f;
            return bar;
        }

        private void BuildHint(Transform root)
        {
            pullHint = BadgeEditor.Page(root, "Pull");
            hintTurned = (RectTransform)BadgeEditor.Page(pullHint.transform, "Turned").transform;
            BadgeEditor.Pin(hintTurned, new Vector2(0.5f, 0.56f), Vector2.zero, new Vector2(460f, 460f));
            Disc(hintTurned, "Back", new Color(0.03f, 0.03f, 0.04f, 0.72f), 440f);
            ring = BadgeEditor.Drawn(hintTurned, "Ring", "ring", Paper);
            ring.fillMethod = Image.FillMethod.Radial360; ring.fillOrigin = 2;
            BadgeEditor.Pin(ring.rectTransform, Vector2.one * 0.5f, Vector2.zero, new Vector2(470f, 470f));
            hint = Words(hintTurned, "Hint", "", 40, typed, Paper, 0.12f, 0.2f, 0.88f, 0.8f);
            pullHint.SetActive(false);
        }

        private void BuildBag(Transform root)
        {
            bagView = PlayerCard.Box(root, "Bag", Color.black, 0f, 0f, 1f, 1f).gameObject;
            turned = (RectTransform)BadgeEditor.Page(bagView.transform, "Turned").transform;
            BadgeEditor.Pin(turned, Vector2.one * 0.5f, Vector2.zero, new Vector2(1920f, 1080f));
            Transform p = turned;
            bagWindow = Window(p, "Inside", 1f);
            var beside = bagWindow.gameObject.AddComponent<Button>();
            beside.transition = Selectable.Transition.None;
            beside.onClick.AddListener(LayDown);

            for (int i = 0; i < Places; i++)
            {
                int place = i;
                var spot = new Spot { root = PlayerCard.Box(p, "Place " + (i + 1), BadgeEditor.Clear, 0f, 0f, 1f, 1f).gameObject };
                spot.root.AddComponent<Button>().onClick.AddListener(() => Lift(place));
                spot.box = BadgeEditor.Boxed(spot.root.transform, "Box", 0.2f, 0.2f, 0.8f, 0.8f);
                spot.box.color = Faint;
                spot.empty = Words(spot.root.transform, "Empty", "", 26, typed, new Color(1f, 1f, 1f, 0.75f), 0.1f, 0.3f, 0.9f, 0.7f);
                spots[i] = spot;
            }
            for (int i = 0; i < Places; i++) // over every item
            {
                int place = i;
                Spot spot = spots[i];
                spot.tag = Sheet(p, "Tag " + (i + 1), 0f, 0f, 1f, 1f).gameObject;
                spot.tag.AddComponent<Button>().onClick.AddListener(() => Lift(place));
                spot.name = Words(spot.tag.transform, "Name", "", 26, typed, BadgeEditor.Print, 0.03f, 0f, 0.97f, 1f);
            }

            // top: what the bag holds, sanity, and how the bag looks
            Transform top = Sheet(p, "Label", Edge, 0.885f, 0.485f, 0.975f);
            title = Words(top, "Places", "", 38, pen, BadgeEditor.Ink, 0.03f, 0.05f, 0.45f, 0.95f);
            Transform gauge = PlayerCard.Box(top, "Sanity", new Color(0.17f, 0.17f, 0.19f, 0.25f), 0.48f, 0.2f, 0.97f, 0.8f);
            sanityFill = (RectTransform)PlayerCard.Box(gauge, "Fill", new Color(0.50f, 0.58f, 0.86f), 0f, 0f, 1f, 1f);
            sanityWord = Words(gauge, "Word", "", 26, typed, BadgeEditor.Print, 0f, 0f, 1f, 1f);
            liningName = Choice(p, "LINING", 0.495f, false);
            handleName = Choice(p, "HANDLE", 0.71f, true);

            // right: the lifted item's paper, or notes and effects
            sheet = Sheet(p, "Item Paper", 0.60f, 0.20f, 1f - Edge, 0.865f).gameObject;
            sheetName = Left(Words(sheet.transform, "Name", "", 62, pen, BadgeEditor.Ink, 0.06f, 0.83f, 0.96f, 0.98f), TextAnchor.MiddleLeft);
            BadgeEditor.Art(sheet.transform, "Rule", "rule", 0.06f, 0.815f, 0.94f, 0.835f).color = BadgeEditor.Print;
            sheetUses = Left(Words(sheet.transform, "Uses", "", 25, typed, BadgeEditor.Red, 0.06f, 0.735f, 0.94f, 0.81f), TextAnchor.MiddleLeft);
            sheetText = Left(Words(sheet.transform, "Effect", "", 34, typed, BadgeEditor.Print, 0.06f, 0.39f, 0.94f, 0.725f), TextAnchor.UpperLeft);
            sheetWhy = Left(Words(sheet.transform, "Why", "", 36, pen, BadgeEditor.Ink, 0.06f, 0.23f, 0.94f, 0.385f), TextAnchor.MiddleLeft);
            holdKey = Key(sheet.transform, "HOLD", 0.05f, 0.04f, 0.325f, 0.21f, () => Send("bagHold", lifted));
            awayKey = Key(sheet.transform, "PUT AWAY", 0.345f, 0.04f, 0.655f, 0.21f, () => Send("bagHold", "none"));
            dropKey = Key(sheet.transform, "DROP", 0.675f, 0.04f, 0.95f, 0.21f, () => Send("bagDrop", lifted));
            for (int i = 0; i < bagSlips.Length; i++)
            {
                bagSlips[i] = Note(p, 36, 0.76f);
                B4Ui.Anchor((RectTransform)bagSlips[i].root.transform, 0.71f, 0.705f - i * 0.172f, 1f - Edge, 0.865f - i * 0.172f);
                bagSlips[i].root.transform.localRotation = Quaternion.Euler(0f, 0f, new[] { -1.2f, 0.9f, -0.6f }[i]);
            }
            for (int i = 0; i < bagChips.Length; i++)
            {
                bagChips[i] = Chip(p);
                B4Ui.Anchor((RectTransform)bagChips[i].transform.parent, 0.71f, 0.305f - i * 0.047f, 1f - Edge, 0.347f - i * 0.047f);
            }

            // bottom: what lies at your spot
            Transform floor = PlayerCard.Box(p, "Lying Here", new Color(0.03f, 0.025f, 0.03f, 0.78f), Edge, 0.025f, 1f - Edge, 0.15f);
            Words(floor, "Title", "LYING\nHERE", 24, typed, Pale, 0.005f, 0f, 0.075f, 1f);
            floorWords = Words(floor, "Words", "", 38, pen, Pale, 0.09f, 0f, 0.98f, 1f);
            for (int i = 0; i < lying.Length; i++)
            {
                float x = 0.08f + i * 0.23f;
                Transform paper = Sheet(floor, "Found " + (i + 1), x, 0.08f, x + 0.222f, 0.92f);
                var one = new Lying { root = paper.gameObject, icon = PlayerCard.Picture(paper, "Icon", 0.01f, 0.05f, 0.28f, 0.95f), name = Words(paper, "Name", "", 26, typed, BadgeEditor.Print, 0.28f, 0.05f, 0.62f, 0.95f) };
                one.take = Key(paper, "TAKE", 0.64f, 0.12f, 0.97f, 0.88f, () => Send("bagTake", one.id));
                lying[i] = one;
            }
            Transform shut = Sheet(p, "Close", 0.44f, 0.16f, 0.56f, 0.245f);
            Key(shut, "CLOSE", 0.03f, 0.05f, 0.97f, 0.95f, latch.Close);
            closeKey = shut.gameObject;
            bagView.SetActive(false);
        }

        private Text Choice(Transform root, string label, float x, bool ofHandle)
        {
            Transform box = Sheet(root, label, x, 0.885f, x + 0.205f, 0.975f);
            for (int by = -1; by <= 1; by += 2)
            {
                int way = by;
                float at = by < 0 ? 0.01f : 0.81f;
                Button key = Key(box, "", at, 0.06f, at + 0.18f, 0.94f, () => Step(ofHandle, way));
                Image pointer = BadgeEditor.Drawn(key.transform, "Arrow", "next", BadgeEditor.Ink);
                BadgeEditor.Pin(pointer.rectTransform, Vector2.one * 0.5f, Vector2.zero, new Vector2(52f, 42f));
                pointer.transform.localScale = new Vector3(by, 1f, 1f);
            }
            Words(box, "Label", label, 20, typed, BadgeEditor.Print, 0.2f, 0.62f, 0.8f, 0.96f);
            return Words(box, "Name", "", 34, pen, BadgeEditor.Ink, 0.2f, 0.04f, 0.8f, 0.66f);
        }

        internal static Button Key(Transform parent, string label, float x0, float y0, float x1, float y1, UnityEngine.Events.UnityAction tapped)
        {
            Image box = BadgeEditor.Boxed(parent, label + " Key", x0, y0, x1, y1);
            box.raycastTarget = true;
            if (label.Length > 0) Words(box.transform, "Label", label, 32, Resources.Load<Font>("Form/Typewriter"), BadgeEditor.Print, 0.05f, 0.05f, 0.95f, 0.95f);
            var key = box.gameObject.AddComponent<Button>();
            ColorBlock colors = key.colors;
            colors.disabledColor = new Color(1f, 1f, 1f, 0.25f);
            key.colors = colors;
            key.onClick.AddListener(tapped);
            return key;
        }

        private Slip Note(Transform parent, int size, float split)
        {
            RawImage paper = Sheet(parent, "Slip", 0f, 0f, 1f, 1f).GetComponent<RawImage>();
            paper.raycastTarget = false;
            return new Slip
            {
                root = paper.gameObject, paper = paper,
                head = Left(Words(paper.transform, "Kind", "", 20, typed, BadgeEditor.Print, 0.04f, split, 0.96f, 0.97f), TextAnchor.MiddleLeft),
                words = Left(Words(paper.transform, "Words", "", size, pen, BadgeEditor.Ink, 0.04f, 0.03f, 0.97f, split + 0.02f), TextAnchor.UpperLeft),
            };
        }

        private Text Chip(Transform parent)
        {
            Transform box = PlayerCard.Box(parent, "Effect", Color.black, 0f, 0f, 1f, 1f);
            box.GetComponent<Image>().raycastTarget = false;
            Text words = Left(Words(box, "Words", "", ChipSize, typed, Color.white, 0.03f, 0f, 0.98f, 1f), TextAnchor.MiddleLeft);
            words.resizeTextForBestFit = false;
            words.horizontalOverflow = HorizontalWrapMode.Overflow;
            return words;
        }

        /// <summary>A piece of paper; the grain is cut from another corner for every piece.</summary>
        internal static Transform Sheet(Transform parent, string name, float x0, float y0, float x1, float y1)
        {
            RawImage paper = BadgeEditor.Art(parent, name, "paper", x0, y0, x1, y1);
            paper.uvRect = new Rect(name.Length % 6 * 0.1f, 0.05f, 0.42f, 0.25f);
            paper.raycastTarget = true;
            var shade = paper.gameObject.AddComponent<Shadow>();
            shade.effectColor = new Color(0f, 0f, 0f, 0.55f); shade.effectDistance = new Vector2(4f, -5f);
            return paper.transform;
        }

        private static RawImage Window(Transform parent, string name, float high)
        {
            var window = new GameObject(name).AddComponent<RawImage>();
            window.transform.SetParent(parent, false);
            B4Ui.Anchor(window.rectTransform, 0f, 0f, 1f, high);
            return window;
        }

        internal static Image Disc(Transform parent, string name, Color color, float wide)
        {
            var disc = new GameObject(name).AddComponent<Image>();
            disc.transform.SetParent(parent, false);
            disc.sprite = RecHudOverlay.CircleSprite();
            disc.color = color;
            disc.raycastTarget = false;
            BadgeEditor.Pin(disc.rectTransform, Vector2.one * 0.5f, Vector2.zero, new Vector2(wide, wide));
            return disc;
        }

        private static Text Words(Transform parent, string name, string text, int size, Font font, Color color, float x0, float y0, float x1, float y1) => BadgeEditor.Words(parent, name, text, size, font, color, x0, y0, x1, y1);
        internal static Text Left(Text words, TextAnchor anchor) { words.alignment = anchor; return words; }
    }
}
