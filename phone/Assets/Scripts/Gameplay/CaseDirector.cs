using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt
{
    /// <summary>Read only the public, authored beat list. The host's clock is the only trigger.</summary>
    public sealed class CaseDirector
    {
        const int MaxBeats = 8, MaxMs = 3600000;
        readonly int[] times = new int[MaxBeats];
        readonly string[] effects = new string[MaxBeats];
        int count, elapsed, consumed, haunt;
        int sentRevision, sentJoin, sentStop;
        double nextReport;
        bool live;
        public int Revision { get; private set; }
        public int ElapsedMs => elapsed;
        public bool Live => live;
        double sceneryAfter;

        // A short reservation only clears animated ambience. A real budget
        // drop hides the carving immediately and needs a stable recovery.
        public bool ShowScenery(int budget, double now)
        {
            if (budget < 2) sceneryAfter = now + 3;
            // A two-beat shared plan can still dress a cool phone. Keep silence on an empty plan.
            return live && count > 0 && budget >= 2 && now >= sceneryAfter;
        }

        static string Text(JToken token) => (token as JValue)?.Value as string;
        static int Number(JToken token)
        {
            if (!(token is JValue v) || token.Type != JTokenType.Integer) return -1;
            if (v.Value is long n && n >= 0 && n <= int.MaxValue) return (int)n;
            return v.Value is int i ? i : -1;
        }

        // Minotaur is the original unlabelled wire format. All subsequent scenarios
        // must match an actual presenter, including the solo Moult variant.
        public static bool Supports(MinotaurView view) => view != null &&
            (view.scenarioId == "minotaur" || view.IsNonMinotaurHaunt);

        // Legacy delivery channels, encounter holds and team revives use different wire shapes.
        public static bool Busy(MinotaurView view)
        {
            if (view == null || RoomScareLogic.Busy(view)) return true;
            var you = view.raw?["you"] as JObject;
            if (you?["hold"] is JObject) return true;
            var haunt = view.raw?["haunt"] as JObject;
            string id = Text(you?["id"]);
            if (string.IsNullOrEmpty(id)) return false;
            if (haunt?["thread"] is JObject thread && Number(thread["layingMs"]) > 0 && Text(thread["carriedBy"]) == id)
                return true;
            if (haunt?["revives"] is JArray revives)
                for (int i = 0; i < revives.Count; i++)
                    if (revives[i] is JObject revive && Text(revive["reviverId"]) == id) return true;
            return false;
        }

        static bool AimedHere(JObject attack, string me, string key = "targetId")
        {
            string target = Text(attack?[key]);
            // An unnamed target can be an area attack. Only an explicit other seat is safe.
            return string.IsNullOrEmpty(me) || string.IsNullOrEmpty(target) || target == me;
        }

        static bool Incoming(JToken list, string me)
        {
            if (!(list is JArray attacks)) return false;
            for (int i = 0; i < attacks.Count; i++)
                if (AimedHere(attacks[i] as JObject, me)) return true;
            return false;
        }

        public static bool Threatened(MinotaurView view)
        {
            if (!(view?.raw?["haunt"] is JObject haunt)) return true;
            var you = view.raw["you"] as JObject;
            string me = Text(you?["id"]);
            if (Incoming(haunt["attacks"], me) || Incoming(haunt["tells"], me)) return true;

            var boss = haunt["boss"] as JObject;
            string light = Text(boss?["lightState"]);
            if (light == "RED" || light == "YELLOW") return true;
            if (boss?["activeThrow"] is JObject ball && AimedHere(ball, me)) return true;
            if (boss?["tell"] is JObject tell && AimedHere(tell, me)) return true;
            if (haunt["mech"] is JObject mech && mech["tell"] is JObject slam && AimedHere(slam, me)) return true;
            if (haunt["crush"] is JObject crush && Text(crush["state"]) == "tell") return true;
            // A Flood warning envelope is always present, even when the seat has no warning.
            if (you?["warning"] is JObject warning && warning["rise"] is JObject) return true;
            if (haunt["tide"] is JObject tide && !string.IsNullOrEmpty(Text(tide["warningNodeId"]))) return true;
            if (haunt["mark"] is JObject mark && AimedHere(mark, me, "playerId")) return true;
            if (haunt["spit"] is JObject spit && AimedHere(spit, me, "baiterId")) return true;
            return haunt["scarecrow"] is JObject straw && (straw["crowded"] as JValue)?.Value is true;
        }

        public static bool AllowShadow(MinotaurView view) =>
            view != null && !view.IsGuardianHaunt && !view.IsGolemHaunt;

        public bool Read(MinotaurView view, int join, int stop, double now)
        {
            count = 0;
            if (view == null || view.joinGeneration != join || view.stopGeneration != stop ||
                view.hostPaused || view.stopped || !Supports(view) ||
                !(view.raw?["caseDirector"] is JObject plan) || plan.Count != 5 ||
                !(plan["beats"] is JArray beats) || beats.Count > MaxBeats) return false;

            int revision = Number(plan["revision"]);
            elapsed = Number(plan["elapsedMs"]);
            string state = Text(plan["state"]), round = Text(plan["round"]);
            live = state == "live";
            double age = now - view.receivedAt;
            // Unchanged PREP frames can be deduplicated indefinitely. Only live triggers expire.
            if (revision <= 0 || elapsed < 0 || elapsed > MaxMs || !(age >= 0) || live && age > .6 ||
                (!live && state != "prepare") || !(round == "R1" || round == "R2" || round == "R3")) return false;
            if (live) elapsed += (int)(age * 1000);
            string expected = live ? round : round == "R1" ? "PREP" : round == "R2" ? "BREATHER_1" : "BREATHER_2";
            if (view.phase != expected) return false;

            for (int i = 0; i < beats.Count; i++)
            {
                if (!(beats[i] is JObject beat) || beat.Count != 2) return false;
                int at = Number(beat["atMs"]);
                string effect = Text(beat["effect"]);
                if (at < 0 || at > MaxMs || (i > 0 && times[i-1] >= at) ||
                    !(effect == "knock" || effect == "footsteps" || effect == "whisper" || effect == "shadow")) return false;
                times[i] = at;
                effects[i] = effect;
            }

            // Rejoin and STOP do not replay the last one-shot. Prepared beats may change at commit.
            if (haunt != view.hauntRevision || Revision != revision)
            {
                haunt = view.hauntRevision;
                Revision = revision;
                consumed = sentRevision = 0;
            }
            count = beats.Count;
            return true;
        }

        public bool ReportDue(int join, int stop, double now)
        {
            if (sentRevision == Revision && sentJoin == join && sentStop == stop && now < nextReport) return false;
            sentRevision = Revision;
            sentJoin = join;
            sentStop = stop;
            nextReport = now + 3;
            return true;
        }

        public string Take(bool allowed, out bool reserve)
        {
            reserve = false;
            if (!live) return null;
            string result = null;
            for (int i = 0; i < count; i++)
            {
                int age = elapsed - times[i];
                if (allowed && age >= -400 && age <= 1500) reserve = true;
                if (age < 0 || i < consumed) continue;
                consumed = i + 1; // Busy, missed and disabled beats expire too.
                if (allowed && age <= 650) result = effects[i];
            }
            return result;
        }

        float duration;
        int frames, tier = 1;
        public int Sample(float dt, int thermalTier, bool enabled)
        {
            if (dt > 0)
            {
                duration += Mathf.Min(dt, .065f);
                frames++;
                if (duration >= .75f)
                {
                    float mean = duration / frames;
                    tier = mean <= .036f ? 3 : mean <= .044f ? 2 : mean <= .056f ? 1 : 0;
                    duration = 0;
                    frames = 0;
                }
            }
            return enabled ? Mathf.Min(tier, thermalTier) : 0;
        }
    }

    // All four possible effects fit the existing house sound bank and room surface shader.
    // Preload the fallback sounds as well, even if the proposal lists only the shadow.
    internal sealed class CaseDirectorAssets
    {
        AudioClip knock, step, whisper;
        Shader surface;
        bool requested;

        public bool Ready(out bool supported)
        {
            supported = false;
            if (!requested)
            {
                requested = true;
                knock = Load("knock-1");
                step = Load("step-heavy-1");
                whisper = Load("whisper-1");
                surface = Shader.Find(RoomHauntEffects.SurfaceShader);
            }
            if (Loading(knock) || Loading(step) || Loading(whisper)) return false;
            supported = Loaded(knock) && Loaded(step) && Loaded(whisper);
            return true;
        }

        static AudioClip Load(string key)
        {
            AudioClip clip = Resources.Load<AudioClip>("Audio/" + key);
            if (clip && clip.loadState == AudioDataLoadState.Unloaded) clip.LoadAudioData();
            return clip;
        }

        static bool Loaded(AudioClip clip) => clip && clip.loadState == AudioDataLoadState.Loaded;
        static bool Loading(AudioClip clip) => clip && clip.loadState == AudioDataLoadState.Loading;

        public void Play(string effect, AmbientLaneMixer mixer, RoomHauntEffects room, Camera cam, Vector3 door, int budget,
            bool silent = false)
        {
            var eye = cam.transform.position;
            var forward = cam.transform.forward;
            if (effect == "shadow" && budget >= 2 && surface && surface.isSupported && room != null &&
                room.isActiveAndEnabled && room.Planes != null)
            {
                var ray = new Ray(eye, forward);
                float closest = 4f, size = 0;
                Vector3 best = default, normal = default;
                foreach (var plane in room.Planes.trackables)
                {
                    if (plane.subsumedBy != null || plane.trackingState != TrackingState.Tracking ||
                        (plane.alignment != PlaneAlignment.Vertical && plane.alignment != PlaneAlignment.HorizontalUp) ||
                        !plane.infinitePlane.Raycast(ray, out float range) || range < .65f || range >= closest) continue;
                    Vector3 local = plane.transform.InverseTransformPoint(ray.GetPoint(range));
                    if (!RoomHauntLogic.TryFitPatch(new Vector2(local.x, local.z), plane.centerInPlaneSpace,
                        plane.size, out Vector2 at, out float patch)) continue;
                    Vector3 point = plane.transform.TransformPoint(new Vector3(at.x, 0, at.y));
                    if (Vector3.Angle(forward, point - eye) > 30f) continue;
                    best = point;
                    normal = plane.normal;
                    closest = range;
                    size = Mathf.Min(1.2f, patch);
                }
                if (size > 0 && room.ShowSurface(RoomSurfaceEffect.Shadow, best, normal, size, eye)) return;
            }
            // Camazotz measures real room silence. No speaker fallback even for a failed shadow.
            if (silent) return;
            // A passing footfall carries the same cue if no suitable patch is in view.
            mixer.BreakSilence();
            if (effect == "whisper") mixer.PlayBehindEar(whisper, .55f);
            else if (effect == "knock") mixer.PlayFrom(knock, door, .65f);
            else mixer.PlayFrom(step, eye + cam.transform.right * 1.4f - Vector3.up, .6f);
            HauntSounds.MarkSpoke();
        }
    }
}
