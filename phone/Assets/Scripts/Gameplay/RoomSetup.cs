using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using ARPartyHorror.Haunt.Bodycam;
using ARPartyHorror.Haunt.Tutorial;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// A floor walked with the phone. The room's own frame starts where the player stood at the doorway: +Z into the room, floor at 0.
    /// </summary>
    public sealed class RoomWalk
    {
        /// <summary>The player's body and an arm's length count as floor too.</summary>
        public const float Reach = 0.4f, EyeHeight = 1.4f, StepMeters = 0.25f;
        public const int MostSteps = 256;   // what the PC takes: about 16 square metres, every quarter metre of them

        private readonly List<Vector2> path = new List<Vector2>();
        /// <summary>Where the player's body really was, in the room's own frame. The PC puts its places on these.</summary>
        public IReadOnlyList<Vector2> Path => path;

        public Matrix4x4 ArFromRoom { get; private set; } = Matrix4x4.identity;
        public Vector2 Min { get; private set; }
        public Vector2 Max { get; private set; }
        public Vector2 Size => Max - Min;

        /// <summary>Where the phone looks along the floor, also when it is held flat.</summary>
        public static Vector3 Ahead(Transform eye)
        {
            Vector3 way = new Vector3(eye.forward.x, 0f, eye.forward.z);
            if (way.sqrMagnitude < 0.1f) way = new Vector3(eye.up.x, 0f, eye.up.z) * (eye.forward.y > 0f ? -1f : 1f);
            return way.sqrMagnitude < 0.0001f ? Vector3.forward : way.normalized;
        }

        public void Begin(Vector3 eye, Vector3 ahead, float floorY)
        {
            ArFromRoom = Matrix4x4.TRS(new Vector3(eye.x, floorY, eye.z), Quaternion.LookRotation(ahead), Vector3.one);
            Min = Vector2.one * -Reach;
            Max = Vector2.one * Reach;
            path.Clear();
            path.Add(Vector2.zero);
        }

        /// <summary>The floor is often found a little later than the doorway.</summary>
        public void Floor(float y)
        {
            Matrix4x4 m = ArFromRoom;
            m.m13 = y;
            ArFromRoom = m;
        }

        public void Step(Vector3 eye)
        {
            Vector3 at = ArFromRoom.inverse.MultiplyPoint3x4(eye);
            Min = Vector2.Min(Min, new Vector2(at.x - Reach, at.z - Reach));
            Max = Vector2.Max(Max, new Vector2(at.x + Reach, at.z + Reach));
            var here = new Vector2(at.x, at.z);
            if (path.Count < MostSteps && !path.Exists(p => (p - here).sqrMagnitude < StepMeters * StepMeters)) path.Add(here);
        }

        /// <summary>The PC looks into the room along -Z.</summary>
        public (Vector2 min, Vector2 max) ForHost() => (new Vector2(Min.x, -Max.y), new Vector2(Max.x, -Min.y));

        public IEnumerable<Vector2> PathForHost() => path.Select(p => new Vector2(p.x, -p.y));
        /// <summary>What the camera saw, for the PC to measure: floor, walls, furniture, and what is in the walls.</summary>
        public JObject SpaceForHost(RoomScan seen, bool compact)
        {
            Matrix4x4 toRoom = ArFromRoom.inverse;
            JArray Point(Vector3 world) { Vector3 p = toRoom.MultiplyPoint3x4(world); return new JArray(Cut(p.x), Cut(-p.z)); }
            JArray Shapes(List<Vector3[]> from, int most, int corners)
            {
                var all = new JArray();
                foreach (Vector3[] shape in from.Where(s => s.Length >= 3).OrderByDescending(s => s.Length).Take(most))
                {
                    int step = (shape.Length + corners - 1) / corners;
                    all.Add(new JArray(shape.Where((_, i) => i % step == 0).Select(Point)));
                }
                return all;
            }
            var walls = new JArray(seen.walls.Where(w => !w.fresh).Take(64).Select(w => new JArray(Point(w.a).Concat(Point(w.b)))));
            var openings = new JArray(seen.features.Select(f => (f.centre, f.width)).Concat(seen.doors.Select(d => (d.centre, d.width))).Take(64)
                .Select(o => new JArray(Point(o.centre).Concat(new JArray(Mathf.Clamp(o.width, 0f, 10f))))));
            var space = new JObject { ["floors"] = Shapes(seen.floors, 12, 60), ["tables"] = Shapes(seen.tops, 24, 30), ["walls"] = walls, ["openings"] = openings };
            if (seen.ceiling > 0.5f && seen.ceiling < 20f) space["ceiling"] = seen.ceiling;
            if (compact) space["compact"] = true;
            return space;
        }

        private static float Cut(float v) => Mathf.Clamp(Mathf.Round(v * 1000f) / 1000f, -25f, 25f);

        public Vector3 OnFloor(Vector2 p) => ArFromRoom.MultiplyPoint3x4(new Vector3(p.x, 0.02f, p.y));
    }

    /// <summary>
    /// SCAN ROOM in the lobby: stand in the doorway, walk the floor, FINISH. No PC map. A room that is too small says what is missing
    /// and can be played small all the same: never a dead end.
    /// The first player walks the room; everybody else stands in the same doorway and taps once.
    /// </summary>
    public sealed class RoomSetup : MonoBehaviour
    {
        public const float LostSeconds = 25f;
        private enum Step { Closed, Doorway, Walking, Sending }

        private static readonly Color Paper = new Color(0.96f, 0.955f, 0.93f), Ink = new Color(0.09f, 0.13f, 0.22f),
            Violet = new Color(0.36f, 0.22f, 0.56f), Green = new Color(0.1f, 0.45f, 0.25f), Faint = new Color(0.27f, 0.3f, 0.36f);

        private readonly RoomWalk walk = new RoomWalk();
        private readonly RoomScan seen = new RoomScan();
        private readonly OthersAway others = new OthersAway();
        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private RoomLocationPoseSource poses;
        private TutorialStateMachine tutorial;
        private PlayerCard card;
        private IARRoomProvider provider;
        private RoomHauntEffects room;
        private Step step;
        private bool joining;      // a scan exists: line up only
        private bool refused;      // chose to play without the camera
        private Camera walkedWith;
        private float opened, darkness, lost, away;
        private string trouble;

        private Canvas canvas;
        private GameObject sheet;
        private Button launcher, go, again, rescan, small;
        private bool tooSmall;
        private Text title, words, hint, goLabel, launcherLabel;
        private LineRenderer outline;

        public bool Open => step != Step.Closed;

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p, RoomHauntEffects effects, TutorialStateMachine intro, PlayerCard playerCard)
        {
            client = c;
            tracker = t;
            poses = p;
            tutorial = intro;
            card = playerCard;
            provider = new ArFoundationRoomProvider(t, effects);
            room = effects;
            if (canvas == null) Build();
        }

        /// <summary>The room everybody plays in right now was walked with a phone.</summary>
        private bool Walked => poses.ActivePackage != null && poses.ActivePackage.reconstructionBackend == "arcore-tracked-scan";
        private bool LinedUp => tracker.LocalFrame != null && tracker.LocalFrame == poses.ActivePackage?.frameId;

        private void Update()
        {
            if (client == null || canvas == null) return;
            MinotaurView view = client.View;
            bool joined = client.IsJoined && client.IsCurrentSession(view);
            bool lobby = joined && view.phase == "LOBBY";
            // Back from the background the phone joins again by itself: a short gap must not take the camera away.
            away = joined ? 0f : away + Mathf.Min(Time.unscaledDeltaTime, 0.1f);
            if (Open && !MayStay(joined, client.Stopped, view?.phase, joining && Walked, away)) Close(true);
            // Never a dead end once the haunt runs: when this phone is not in the room everybody plays in, or the camera
            // does not find the room again, the haunt goes on with buttons.
            if (!Open && !lobby && view != null && client.IsCurrentSession(view) && tracker.LocalFrame != null)
            {
                lost = ARSession.state == ARSessionState.SessionTracking ? 0f : lost + Mathf.Min(Time.unscaledDeltaTime, 0.1f);
                if (lost > LostSeconds || poses.ActivePackage != null && !LinedUp) tracker.EndTracking();
            }
            else lost = 0f;

            bool paired = tracker.IsActive && !tracker.Solo || !string.IsNullOrEmpty(poses.ActivePackage?.jobId);
            // In a running haunt only to get back into the scanned room, for instance after the app was closed.
            bool back = joined && InPlay(view.phase) && Walked && !tracker.IsActive && !refused;
            Show(launcher.gameObject, (lobby || back) && !client.Stopped && !Open && !paired && poses.ActivePackage != null && !tutorial.Running && !card.EditorOpen);
            string label = LinedUp ? "ROOM READY" : Walked ? "JOIN ROOM" : "SCAN ROOM";
            if (launcherLabel.text != label) launcherLabel.text = label;
            launcher.image.color = LinedUp ? Green : Violet;
            Show(sheet, Open);
            if (room != null && room.Eyes != null) room.Eyes.Scanning = Open;
            if (Open) Advance();
        }

        public const float AwaySeconds = 20f;
        private static bool InPlay(string phase) => phase == "PREP" || phase == "R1" || phase == "R2" || phase == "R3";
        /// <summary>The scan sheet belongs to the lobby; lining up with a finished scan is also possible in a running haunt.</summary>
        public static bool MayStay(bool joined, bool stopped, string phase, bool liningUp, float away) =>
            !stopped && (joined ? phase == "LOBBY" || liningUp && InPlay(phase) : away < AwaySeconds);

        private void LateUpdate() { others.Keep(Open, canvas, card, transform.root); }
        private void OnDisable() { Close(true); others.Keep(false, canvas, card, transform.root); }
        private void OnDestroy() { if (outline != null) Things.Kill(outline.gameObject); }

        private void Begin(bool scanAnew)
        {
            if (!Open) { darkness = BodycamDarknessSettings.DarknessStrength; BodycamDarknessSettings.DarknessStrength = 0f; }
            joining = Walked && !scanAnew;
            refused = false;
            step = Step.Doorway;
            opened = Time.unscaledTime;
            trouble = null;
            tooSmall = false;
            provider.Retry();
        }

        /// <summary>Without a finished scan the camera is given back and the haunt is played with buttons, as before.</summary>
        private void Close(bool giveUp)
        {
            if (!Open) return;
            step = Step.Closed;
            BodycamDarknessSettings.DarknessStrength = darkness;
            if (outline != null) outline.enabled = false;
            if (giveUp && !LinedUp) { if (tracker.LocalFrame != null) tracker.EndTracking(); else provider.Release(); }
        }

        private void Advance()
        {
            provider.Keep();
            Camera cam = provider.Camera;
            bool ready = cam != null && provider.Tracking;
            if (step == Step.Walking && cam != null && cam != walkedWith)
            {
                step = Step.Doorway;   // a new camera knows nothing of the old doorway
                trouble = "The camera had to start again. Go back to the doorway.";
            }
            string problem = provider.Problem;
            if (ready)
            {
                provider.Scan(seen);
                if (step == Step.Walking)
                {
                    walk.Step(cam.transform.position);
                    if (seen.hasFloor) walk.Floor(seen.floorY);
                }
            }
            DrawOutline(step == Step.Walking || step == Step.Sending);

            bool door = step == Step.Doorway;
            Set(title, joining ? "Join the room" : door ? "Scan the room: 1 of 2" : "Scan the room: 2 of 2");
            Set(words, problem ?? (door
                ? joining ? "Stand in the same doorway as the first player. Hold the phone up, look straight into the room, tap I'M HERE."
                          : "Stand in the doorway. Hold the phone up, look straight into the room, tap START."
                : "Walk once around the floor you will play on. Point the phone at every wall, window, door, shelf and vent, from two steps away."));
            Set(hint, trouble ?? (problem != null ? "" : !ready ? Waiting(cam != null) :
                step == Step.Sending ? "Telling the PC..." :
                door ? "Ready." : walk.Size.x.ToString("0.0") + " x " + walk.Size.y.ToString("0.0") + " m. " + (RoomEyes.Found(seen) is string found && found != "" ? "Found: " + found + "." : "Look at the walls.")));
            Set(goLabel, !door ? "FINISH" : joining ? "I'M HERE" : "START");
            go.interactable = step == Step.Walking || door && ready;
            Show(go.gameObject, problem == null);
            Show(again.gameObject, problem != null);
            Show(small.gameObject, step == Step.Walking && tooSmall && problem == null);
            Show(rescan.gameObject, door && joining && (client.View == null || client.View.phase == "LOBBY"));
        }

        /// <summary>Why it takes so long; after a while with the phone's own words, so a screenshot tells what is wrong.</summary>
        private string Waiting(bool picture)
        {
            string state = Time.unscaledTime - opened > 12f ? "  [" + ARSession.state + ", " + ARSession.notTrackingReason + "]" : "";
            if (!picture) return (state == "" ? "Starting the camera..." : "The camera is slow. Close other camera apps.") + state;
            switch (ARSession.notTrackingReason)
            {
                case NotTrackingReason.InsufficientLight: return "Too dark for the camera. Turn on a light." + state;
                case NotTrackingReason.ExcessiveMotion: return "Slower, please." + state;
                case NotTrackingReason.InsufficientFeatures: return "Point at furniture or a pattern, not a blank wall." + state;
                default: return "Move the phone a little from side to side." + state;
            }
        }

        private void Go()
        {
            trouble = null;
            Camera cam = provider.Camera;
            if (step == Step.Doorway)
            {
                if (cam == null || !provider.Tracking) return;
                walk.Begin(cam.transform.position, RoomWalk.Ahead(cam.transform), TutorialRoom.Floor(seen, cam.transform.position));
                walkedWith = cam;
                if (!joining) { step = Step.Walking; return; }
                LineUp(poses.ActivePackage?.frameId, null);
            }
            else if (step == Step.Walking)
            {
                Send(false);
            }
        }

        private void Send(bool compact)
        {
            if (step != Step.Walking) return;
            step = Step.Sending;
            (Vector2 min, Vector2 max) = walk.ForHost();
            client.SendRoomScan(min, max, walk.PathForHost(), walk.SpaceForHost(seen, compact), LineUp);
        }

        private void LineUp(string frame, string why, bool small = false)
        {
            if (!Open) return;
            if (frame != null && tracker.SetLocalRoom(frame, walk.ArFromRoom)) { Close(false); return; }
            step = joining ? Step.Doorway : Step.Walking;
            tooSmall = small;
            trouble = (why ?? "The camera lost the room.") + (small ? " Walk more of the floor, or play small." : " Tap again.");
        }

        private void TurnOff()
        {
            refused = true;
            Close(false);
            if (tracker.Solo) tracker.EndTracking();
        }

        private void DrawOutline(bool on)
        {
            if (!on) { if (outline != null) outline.enabled = false; return; }
            if (outline == null)
            {
                outline = new GameObject("Walked floor").AddComponent<LineRenderer>();
                outline.transform.SetParent(transform, false);
                outline.material = new Material(Shader.Find("Sprites/Default"));
                outline.startColor = outline.endColor = new Color(0.75f, 0.55f, 1f);
                outline.widthMultiplier = 0.05f;
                outline.useWorldSpace = true;
            }
            outline.enabled = true;
            outline.positionCount = walk.Path.Count;
            for (int i = 0; i < walk.Path.Count; i++) outline.SetPosition(i, walk.OnFloor(walk.Path[i]));
        }

        private static void Show(GameObject thing, bool on) { if (thing.activeSelf != on) thing.SetActive(on); }
        private static void Set(Text text, string value) { if (text.text != value) text.text = value; }

        private void Build()
        {
            var bold = Resources.Load<Font>("Badge/Roboto-Bold");
            var plain = Resources.Load<Font>("Badge/Roboto-Regular");
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("RoomSetupCanvas", 484, transform);
            launcher = Press(canvas.transform, "SCAN ROOM", bold, Violet, Color.white, 0.6f, 0.832f, 0.95f, 0.885f, () => Begin(false));   // where PAIR ROOM stands with a PC map
            launcherLabel = launcher.GetComponentInChildren<Text>();

            var page = new GameObject("Sheet").AddComponent<Image>();
            page.transform.SetParent(canvas.transform, false);
            page.color = Paper;
            B4Ui.Anchor(page.rectTransform, 0.03f, 0.075f, 0.97f, 0.39f);
            sheet = page.gameObject;
            title = Write("Title", bold, 50, Ink, 0.82f, 0.97f);
            words = Write("Words", plain, 38, Ink, 0.52f, 0.81f);
            hint = Write("Hint", bold, 32, Faint, 0.38f, 0.51f);
            go = Press(sheet.transform, "START", bold, Violet, Color.white, 0.04f, 0.17f, 0.96f, 0.36f, Go);
            goLabel = go.GetComponentInChildren<Text>();
            again = Press(sheet.transform, "TRY AGAIN", bold, Violet, Color.white, 0.04f, 0.17f, 0.96f, 0.36f, () => { opened = Time.unscaledTime; provider.Retry(); });
            Press(sheet.transform, "Play without the camera", plain, new Color(0f, 0f, 0f, 0.07f), Faint, 0.04f, 0.03f, 0.55f, 0.14f, TurnOff);
            rescan = Press(sheet.transform, "Scan again", plain, new Color(0f, 0f, 0f, 0.07f), Faint, 0.58f, 0.03f, 0.96f, 0.14f, () => Begin(true));
            small = Press(sheet.transform, "Play small", bold, Green, Color.white, 0.58f, 0.03f, 0.96f, 0.14f, () => Send(true));
            sheet.SetActive(false);
            launcher.gameObject.SetActive(false);
        }

        private Text Write(string name, Font font, int size, Color color, float y0, float y1)
        {
            Text text = B4Ui.MakeText(sheet.transform, name, "", size, font, TextAnchor.MiddleLeft, color);
            PlayerCard.Fit(text, 18);
            B4Ui.Anchor(text.rectTransform, 0.04f, y0, 0.96f, y1);
            return text;
        }

        private static Button Press(Transform parent, string words, Font font, Color back, Color front, float x0, float y0, float x1, float y1, UnityEngine.Events.UnityAction act)
        {
            Button button = B4Ui.MakeButton(parent, words, words, font, back, x0, y0, x1, y1);
            Text label = button.GetComponentInChildren<Text>();
            label.color = front;
            PlayerCard.Fit(label, 18);
            button.onClick.AddListener(act);
            return button;
        }
    }
}
