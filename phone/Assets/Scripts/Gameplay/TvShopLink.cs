using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    // An alignment belongs to one AR session, seat and measured layout.
    // No callbacks can install another link or change an existing room transform.
    internal sealed class TvShopLink
    {
        readonly MinotaurClient owner;
        int epoch;
        readonly string seat, room;
        int join;
        readonly string frame, revision;
        public readonly Matrix4x4 Placement;
        bool pending, acknowledged, retired, needsPose;
        string phase, verifiedPhase;
        float next, expires, deadline;
        int stop, request;

        public TvShopLink(MinotaurClient owner, string frame, string revision, Matrix4x4 placement, int epoch)
        {
            this.owner = owner;
            this.frame = frame;
            this.revision = revision;
            Placement = placement;
            this.epoch = epoch;
            join = owner.JoinGeneration;
            seat = owner.PlayerId;
            room = owner.RoomId;
        }

        public void Retire() => retired = true;
        public bool Matches(string value) => !retired && revision == value;

        bool Current(string currentFrame, int currentEpoch) => !retired && owner != null &&
            currentFrame == frame && currentEpoch == epoch && join == owner.JoinGeneration &&
            owner.IsCurrentSession(owner.View);

        static bool Break(string value) => value == "BREATHER_1" || value == "BREATHER_2";

        public bool TrySwarm(string currentFrame, int currentEpoch, double now, out int seed, out float seconds, out int limit)
        {
            seed = 0;
            seconds = 0;
            limit = owner != null ? TvSwarmCue.Limit(owner.View) : 0;
            return limit > 0 && Current(currentFrame, currentEpoch) && !needsPose && !owner.ActionsPaused &&
                TvSwarmCue.TryRead(owner.View, frame, revision, owner.StopGeneration, now, out seed, out seconds);
        }

        public bool CanShow(MinotaurClient client, string currentFrame, int currentEpoch) =>
            client == owner && Current(currentFrame, currentEpoch) && !client.ActionsPaused &&
            Break(verifiedPhase) && client.View.phase == verifiedPhase && stop == client.StopGeneration &&
            Time.realtimeSinceStartup < expires;

        public bool Tick(string currentFrame, int currentEpoch, bool tracking)
        {
            if (retired || owner == null || currentFrame != frame) { retired = true; return false; }
            if (!owner.IsCurrentSession(owner.View) || join != owner.JoinGeneration || currentEpoch != epoch)
            {
                // PumpLocal can recover a temporary AR interruption in the same rig.
                // EndTracking and SetLocalRoom always retire the entire link.
                verifiedPhase = null;
                acknowledged = pending = false;
                needsPose = true;
                request++;
                next = 0;
                if (!owner.IsCurrentSession(owner.View)) return true;
                if (owner.PlayerId != seat || owner.RoomId != room) { retired = true; return false; }
                join = owner.JoinGeneration;
                epoch = currentEpoch;
            }
            float now = Time.realtimeSinceStartup;
            if (phase != owner.View.phase || stop != owner.StopGeneration || owner.ActionsPaused || !tracking)
            {
                phase = owner.View.phase;
                stop = owner.StopGeneration;
                verifiedPhase = null;
                pending = false;
                request++;
                next = 0;
            }
            if (!tracking || owner.ActionsPaused || !(Break(phase) || RoomSetup.RegistrationPhase(phase) && !acknowledged)) return true;
            if (now < next || pending && now < deadline) return true;
            pending = true;
            deadline = now + 4f;
            next = now + .75f;
            int token = ++request;
            owner.AskTvMark((code, json) =>
            {
                if (!ValidReply(token)) return;
                pending = false;
                if (code != 200)
                {
                    if (code == 404) retired = true;
                    if (code == 401) { verifiedPhase = null; acknowledged = false; }
                    return;
                }
                if (!TvSightings.TryRead(json, frame, revision, false, out _, out var placement) ||
                    !TvSightings.Agrees(placement, Placement)) { retired = true; return; }
                var reply = JObject.Parse(json);
                if (reply["connection"] == null) { retired = true; return; } // v38 host
                verifiedPhase = null;
                if (reply["phase"]?.Type != JTokenType.String || (string)reply["phase"] != phase ||
                    reply["paused"]?.Type != JTokenType.Boolean || (bool)reply["paused"]) return;
                acknowledged = !needsPose && reply["ready"]?.Type == JTokenType.Boolean && (bool)reply["ready"];
                if (Break(phase) && acknowledged)
                {
                    if (reply["morph"]?.Type == JTokenType.Boolean && (bool)reply["morph"])
                    {
                        verifiedPhase = phase;
                        expires = now + 1.8f;
                    }
                    return;
                }
                if (acknowledged || reply["connection"]?.Type != JTokenType.String ||
                    string.IsNullOrEmpty((string)reply["connection"])) return;
                pending = true;
                owner.ReportTvReady(frame, revision, (string)reply["connection"], (result, _) =>
                {
                    if (!ValidReply(token)) return;
                    pending = false;
                    acknowledged = result == 204;
                    if (acknowledged) needsPose = false;
                });
            });
            return true;
        }

        bool ValidReply(int token) => !retired && token == request && owner != null &&
            owner.IsCurrentSession(owner.View) && owner.JoinGeneration == join &&
            owner.StopGeneration == stop && owner.View.phase == phase && !owner.ActionsPaused;
    }

    public sealed class TvThermalBudget
    {
        float next, recovery;
        bool allowed;
        public int DirectorTier { get; private set; }
        public bool Record(float now, int status, float headroom)
        {
            // Moderate throttling or a warming phone keeps the counter in 2D.
            // Without a headroom sensor, require Android's coolest status.
            bool healthy = float.IsNaN(headroom) ? status == 0 :
                status >= 0 && status < 2 && headroom >= 0f && headroom < .8f;
            if (!healthy) recovery = now + 30f;
            allowed = healthy && now >= recovery;
            DirectorTier = status >= 3 ? 0 : status < 0 || !allowed ? 1 : float.IsNaN(headroom) ? 2 :
                status == 0 && headroom < .6f ? 3 : 2;
            return allowed;
        }

        internal bool Available(float now)
        {
            if (now < next) return allowed;
            next = now + 11f;
#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                using (var version = new AndroidJavaClass("android.os.Build$VERSION"))
                {
                    int api = version.GetStatic<int>("SDK_INT");
                    if (api < 29) return Record(now, -1, float.NaN);
                    using (var player = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
                    using (var activity = player.GetStatic<AndroidJavaObject>("currentActivity"))
                    using (var power = activity.Call<AndroidJavaObject>("getSystemService", "power"))
                    {
                        int status = power.Call<int>("getCurrentThermalStatus");
                        float headroom = api >= 30 ? power.Call<float>("getThermalHeadroom", 0) : float.NaN;
                        return Record(now, status, headroom);
                    }
                }
            }
            catch (System.Exception) { return Record(now, -1, float.NaN); }
#else
            return Record(now, 0, 0f);
#endif
        }
    }
}
