using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// H6-02 Camazotz (scenario H6-02.light-ritual) phone verbs. reportSound is telemetry and is sent by the presenter, not as a
    /// command here. begin, start, skipBreather, resume, ALL-STOP, move and trackingState belong to the shared controls and the client.
    /// </summary>
    public enum CamazotzAction { None, Strike, Sidestep, Revive, CancelRevive, BeginLight, FinishLight, HoldAck, Cancel }

    /// <summary>One phone verb. <c>id</c> is the target or channel, <c>attempt</c> the light attempt.</summary>
    public readonly struct CamazotzCommand
    {
        public readonly CamazotzAction action;
        public readonly string id;
        public readonly string attempt;

        public CamazotzCommand(CamazotzAction action, string id = null, string attempt = null)
        {
            this.action = action;
            this.id = id;
            this.attempt = attempt;
        }

        public bool Matches(CamazotzCommand other) =>
            action != CamazotzAction.None && action == other.action && id == other.id && attempt == other.attempt;

        public JObject ToWire()
        {
            if (action == CamazotzAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            string key = action == CamazotzAction.Strike || action == CamazotzAction.Revive ? "targetId" :
                action == CamazotzAction.FinishLight || action == CamazotzAction.HoldAck || action == CamazotzAction.Cancel
                    ? "channelId" : null;
            if (key != null)
            {
                if (string.IsNullOrWhiteSpace(id)) return null;
                wire[key] = id;
            }
            if (action == CamazotzAction.BeginLight || action == CamazotzAction.FinishLight)
            {
                if (string.IsNullOrWhiteSpace(attempt)) return null;
                wire["attemptId"] = attempt;
            }
            return wire;
        }
    }

    public enum CamazotzMicState { Blocked, NoSound, Live }

    /// <summary>
    /// The phone's ear. Unity can only hand samples over through a clip, so it keeps a one second ring in memory: it is never saved,
    /// logged or sent, the block read from it is wiped, and it is destroyed on <see cref="Stop"/>. Only quiet or loud leaves this class.
    /// </summary>
    public sealed class CamazotzMicrophone
    {
        private readonly MicPriority priority;
        private AudioClip clip;
        private int last;
        private float lastPoll;

        public CamazotzMicrophone(MicPriority priority = MicPriority.Ambient) { this.priority = priority; }

        private static float localVoiceLevel;
        private static float localVoiceAt;
        public static float LocalVoiceLevel =>
            (Bodycam.BodycamDarknessSettings.KidMode || !MicArbiter.HasOwner || Time.unscaledTime - localVoiceAt > 0.6f)
                ? 0f : localVoiceLevel;
        public bool Running => clip != null;
        /// <summary>Sees each fresh block (samples, rate, channels) before it is wiped. Must not keep it.</summary>
        public Action<float[], int, int> Block;
        /// <summary>Invoked when a higher-priority owner preempts this microphone lease.</summary>
        public Action Preempted;
        /// <summary>Loudest 50 ms RMS of the last block, for this phone's own level bar. Never sent or saved.</summary>
        public float Level { get; private set; }

        public static bool Allowed
        {
            get
            {
#if UNITY_ANDROID && !UNITY_EDITOR
                return UnityEngine.Android.Permission.HasUserAuthorizedPermission(UnityEngine.Android.Permission.Microphone);
#else
                return Application.HasUserAuthorization(UserAuthorization.Microphone);
#endif
            }
        }

        public static void Request()
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            UnityEngine.Android.Permission.RequestUserPermission(UnityEngine.Android.Permission.Microphone);
#else
            Application.RequestUserAuthorization(UserAuthorization.Microphone);
#endif
        }

        /// <summary>1 loud, 0 quiet, -1 nothing heard (not proof of silence, so nothing is sent).</summary>
        public int Poll(float now)
        {
            if (clip != null && !MicArbiter.IsOwner(this)) StopForPreemption();
            if (clip != null && !Microphone.IsRecording(null)) Stop();
            if (clip == null)
            {
                if (Microphone.devices.Length == 0) return -1;
                if (!MicArbiter.TryAcquire(this, priority, StopForPreemption)) return -1;
                Microphone.GetDeviceCaps(null, out int min, out int max);
                clip = Microphone.Start(null, true, 1, max == 0 ? 16000 : Mathf.Clamp(16000, min, max));
                if (clip == null) { MicArbiter.Release(this); return -1; }
                last = 0;
                lastPoll = now;
                return -1;
            }
            int position = Microphone.GetPosition(null);
            int fresh = (position - last + clip.samples) % clip.samples;
            // After a long hitch the ring has wrapped and a shout may be gone: skip, never call that quiet.
            bool stale = now - lastPoll > 0.9f;
            lastPoll = now;
            if (!stale && fresh < clip.frequency / 20) return -1;
            int from = last;
            last = position;
            if (stale) return -1;
            var block = new float[fresh * clip.channels];
            clip.GetData(block, from);
            int level = CamazotzArLogic.Loudness(block, clip.frequency / 20 * clip.channels, out float peak);
            Level = peak;
            localVoiceLevel = Bodycam.BodycamDarknessSettings.KidMode ? 0f : peak;
            localVoiceAt = now;
            Block?.Invoke(block, clip.frequency, clip.channels);
            Array.Clear(block, 0, block.Length);
            return level;
        }

        private void StopForPreemption()
        {
            Level = 0f;
            if (!MicArbiter.HasOwner) localVoiceLevel = 0f;
            if (clip != null)
            {
                // Only end the device mic if no other owner has already acquired it (e.g. after Reset).
                if (!MicArbiter.HasOwner) Microphone.End(null);
                UnityEngine.Object.Destroy(clip);
                clip = null;
            }
            Preempted?.Invoke();
        }

        public void Stop()
        {
            Level = 0f;
            bool owns = MicArbiter.IsOwner(this);
            if (owns || !MicArbiter.HasOwner) localVoiceLevel = 0f;
            if (clip != null)
            {
                if (owns) Microphone.End(null);
                UnityEngine.Object.Destroy(clip);
                clip = null;
            }
            if (owns) MicArbiter.Release(this);
        }
    }

    public sealed class CamazotzArView
    {
        public bool IsCamazotz { get; internal set; }
        public string phase;
        public string playerId;
        public string nodeId;
        public int generation;
        public bool downed;
        public bool able;
        public bool stopped;
        public bool hostPaused;
        public string holdId;
        public string holdKind;
        public string holdNode;
        public int holdRemainingMs;
        public int lightReadyMs;

        public bool solo;
        public int roundRemainingMs = -1;
        public string outcome;

        public string ventNode = "mouth";
        public string attemptId;
        public int banked;
        public int needed = 3;
        public int durationMs = 3000;
        public int creditMs;
        public string holderId;
        public bool ventOpen;
        public int ventOpensInMs;
        public int required;
        public int verified;
        public int missing;
        public bool silenceOk;
        public bool wardenRequired;
        public bool wardenPresent;

        public bool suppressed;
        public int suppressedMs;
        public int recoveries;

        public readonly List<string> strikeTargets = new List<string>();
        public readonly List<string> incomingIds = new List<string>();
        public int incomingMs = -1;
        public bool incomingSwoop;
        public bool flameUnderAttack;
        public bool canSidestep;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;

        internal readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> downedIds = new SortedSet<string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool Rite => phase == "R2" || phase == "R3";
        public string NameOf(string id) => id != null && names.TryGetValue(id, out string name) && !string.IsNullOrWhiteSpace(name) ? name : id;
    }

    public static class CamazotzArLogic
    {
        public const string ScenarioId = "H6-02.light-ritual";
        public const float AckSeconds = 0.5f;
        public const float SoundSeconds = 0.25f;
        public const string LightKind = "camazotz-light";
        public const string BossId = "camazotz";
        public const int SidestepWindowMs = 500;
        /// <summary>
        /// The phone's own shout line: RMS of 50 ms of full-scale audio. ponytail: one fixed threshold, phone gain differs widely;
        /// tune on real phones (a per-seat noise floor if one number does not fit).
        /// </summary>
        public const float LoudRms = 0.2f;

        public const string MicReason =
            "This phone listens for shouting, so the light can prove the team is silent. Nothing is recorded or saved: it only sends quiet or loud.";

        /// <summary>1 loud, 0 quiet, -1 for exact digital silence: a muted or blocked microphone is not proof.</summary>
        public static int Loudness(float[] samples, int window) => Loudness(samples, window, out _);

        public static int Loudness(float[] samples, int window, out float peak)
        {
            peak = 0f;
            bool heard = false;
            window = Math.Max(1, window);
            for (int start = 0; samples != null && start < samples.Length; start += window)
            {
                int end = Math.Min(samples.Length, start + window);
                double sum = 0;
                for (int i = start; i < end; i++) sum += (double)samples[i] * samples[i];
                if (sum <= 0) continue;
                heard = true;
                peak = Math.Max(peak, (float)Math.Sqrt(sum / window));
            }
            return peak >= LoudRms ? 1 : heard ? 0 : -1;
        }

        /// <summary>In LOBBY and PREP only <see cref="CamazotzMicCheck"/> opens it. Otherwise the microphone runs only while the haunt runs for this seat and the app is in front. Downed seats keep it.</summary>
        public static bool ShouldListen(CamazotzArView view, bool currentSeat, bool actionsPaused, bool background) =>
            view.IsCamazotz && currentSeat && !actionsPaused && !background && !view.stopped && !view.hostPaused &&
            (view.Play || view.phase == "BREATHER_1" || view.phase == "BREATHER_2");

        public static CamazotzArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new CamazotzArView();
            return Parse(snapshot);
        }

        public static CamazotzArView Parse(JObject snapshot)
        {
            var view = new CamazotzArView();
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), ScenarioId,
                    StringComparison.OrdinalIgnoreCase)) return view;

            view.IsCamazotz = true;
            var self = snapshot["you"] as JObject;
            var hold = self?["hold"] as JObject;
            var rite = haunt?["ritual"] as JObject;
            var silence = rite?["silence"] as JObject;
            var boss = snapshot["camazotz"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.downed = Bool(self, "downed");
            view.stopped = Bool(snapshot["stop"] as JObject, "stopped");
            view.hostPaused = Bool(haunt, "hostPaused");
            view.able = !string.IsNullOrEmpty(view.playerId) && !view.downed && Bool(self, "connected") &&
                Str(self, "trackingState") == "tracking" && !view.stopped;
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdRemainingMs = Int(hold, "remainingMs");
            view.lightReadyMs = Int(self, "lightReadyInMs");

            view.solo = Bool(haunt, "soloHard");
            view.roundRemainingMs = Int(haunt?["round"] as JObject, "remainingMs", -1);

            view.ventNode = Str(rite, "ventNodeId") ?? view.ventNode;
            view.attemptId = Str(rite, "attemptId");
            view.banked = Int(rite, "banked");
            view.needed = Int(rite, "needed", 3);
            view.durationMs = Math.Max(1, Int(rite, "durationMs", 3000));
            view.creditMs = Int(rite, "creditMs");
            view.holderId = Str(rite, "holderId");
            view.ventOpen = Bool(rite, "ventOpen");
            view.ventOpensInMs = Int(rite, "ventOpensInMs");
            view.required = Int(silence, "required");
            view.verified = Int(silence, "verified");
            view.missing = Int(silence, "missing");
            view.silenceOk = Bool(silence, "ok");
            view.wardenRequired = Bool(rite, "wardenRequired");
            view.wardenPresent = Bool(rite, "wardenPresent");

            view.suppressed = Bool(boss, "suppressed");
            view.suppressedMs = Int(boss, "suppressedRemainingMs");
            view.recoveries = Int(boss, "recoveries");
            view.outcome = Str(boss, "outcome");

            AddStrings(view.strikeTargets, haunt?["strikeTargets"]);

            if (haunt?["attacks"] is JArray attacks)
                foreach (JObject attack in attacks.Children<JObject>())
                {
                    int remaining = Int(attack, "hitInMs", -1);
                    if (Str(attack, "targetId") == "vent") view.flameUnderAttack = true;
                    if (string.IsNullOrEmpty(view.playerId) || Str(attack, "targetId") != view.playerId || remaining < 0) continue;
                    string attackId = Str(attack, "id");
                    if (!string.IsNullOrEmpty(attackId)) view.incomingIds.Add(attackId);
                    if (view.incomingMs < 0 || remaining < view.incomingMs)
                    {
                        view.incomingMs = remaining;
                        view.incomingSwoop = Str(attack, "creatureId") == BossId;
                    }
                    if (remaining > 0 && remaining <= SidestepWindowMs) view.canSidestep = true;
                }

            var near = new HashSet<string>(StringComparer.Ordinal);
            if (!string.IsNullOrEmpty(view.nodeId)) near.Add(view.nodeId);
            if (snapshot["nodes"] is JArray graph)
                foreach (JObject node in graph.Children<JObject>())
                    if (Str(node, "id") == view.nodeId && node["connections"] is JArray links)
                        foreach (var link in links) near.Add(Str(link));

            if (haunt?["revives"] is JArray revives)
                foreach (JObject revive in revives.Children<JObject>())
                {
                    if (Str(revive, "reviverId") != view.playerId) continue;
                    view.reviving = true;
                    view.activeReviveTarget = Str(revive, "targetId");
                    view.reviveRemainingMs = Int(revive, "remainingMs");
                }

            if (snapshot["players"] is JArray roster)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id)) continue;
                    view.names[id] = Str(player, "name");
                    if (!Bool(player, "downed")) continue;
                    view.downedIds.Add(id);
                    if (id != view.playerId && view.reviveTarget == null && Bool(player, "connected") &&
                        near.Contains(Str(player, "nodeId")))
                        view.reviveTarget = id;
                }
            return view;
        }

        // An inactive tracker is the supported non-AR fallback. Alignment alone can outlive a valid fix.
        public static bool LocalizationLost(bool required, bool active, bool roomValid) => required && active && !roomValid;

        public static bool CanAct(CamazotzArView view, bool gated) =>
            view.IsCamazotz && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(CamazotzArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        private static bool LightHere(CamazotzArView view) =>
            view.Rite && view.nodeId == view.ventNode && view.banked < view.needed;

        public static CamazotzCommand Hold(CamazotzArView view, bool gated, CamazotzMicState mic) =>
            Idle(view, gated) && LightHere(view) && mic == CamazotzMicState.Live && view.ventOpen && view.holderId == null &&
            view.lightReadyMs <= 0 ? new CamazotzCommand(CamazotzAction.BeginLight, attempt: view.attemptId) : default;

        public static string HoldLabel(CamazotzArView view, bool gated, CamazotzMicState mic, out bool enabled)
        {
            enabled = false;
            if (!Idle(view, gated) || !LightHere(view)) return null;
            if (mic != CamazotzMicState.Live) return "Microphone needed";
            if (!view.ventOpen) return $"Vent opens in {Seconds(view.ventOpensInMs)}s";
            if (view.holderId != null) return ShortLabel(view.NameOf(view.holderId)) + " holds the light";
            if (view.lightReadyMs > 0) return $"Light again in {Seconds(view.lightReadyMs)}s";
            enabled = true;
            return "Hold the light";
        }

        public static CamazotzCommand Strike(CamazotzArView view, bool gated, bool boss)
        {
            if (!Idle(view, gated)) return default;
            if (boss) return view.strikeTargets.Contains(BossId) && !view.suppressed
                ? new CamazotzCommand(CamazotzAction.Strike, BossId) : default;
            foreach (string id in view.strikeTargets)
                if (id != BossId) return new CamazotzCommand(CamazotzAction.Strike, id);
            return default;
        }

        /// <summary>A light holder may sidestep and keeps the light; a reviver may not.</summary>
        public static CamazotzCommand Dodge(CamazotzArView view, bool gated) =>
            CanAct(view, gated) && !view.reviving && view.canSidestep ? new CamazotzCommand(CamazotzAction.Sidestep) : default;

        public static CamazotzCommand Rescue(CamazotzArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving) return new CamazotzCommand(CamazotzAction.CancelRevive);
            return Idle(view, gated) && view.reviveTarget != null
                ? new CamazotzCommand(CamazotzAction.Revive, view.reviveTarget) : default;
        }

        internal static string HoldKind(CamazotzAction begin) => begin == CamazotzAction.BeginLight ? LightKind : null;

        /// <summary>The finish goes out only when the host's credit is full and its public silence and guard agree.</summary>
        public static CamazotzCommand Finish(CamazotzArView view) =>
            CanAct(view, false) && view.holdKind == LightKind && !string.IsNullOrEmpty(view.holdId) &&
            !string.IsNullOrEmpty(view.attemptId) && view.holdRemainingMs <= 0 && view.silenceOk &&
            (!view.wardenRequired || view.wardenPresent)
                ? new CamazotzCommand(CamazotzAction.FinishLight, view.holdId, view.attemptId) : default;

        public static HudBand StatusBand(CamazotzArView view, float safeTop, bool safety)
        {
            bool breather = view.phase == "BREATHER_1" || view.phase == "BREATHER_2";
            safety |= view.hostPaused || view.phase == "STOPPED";
            if (view.phase == "LOBBY" || view.phase == "PREP")
                return HauntArHudBands.ResolveWave13Banner(safeTop, breather, safety);
            var band = HauntArHudBands.ResolveBanner(safeTop, breather, safetyOverlay: safety);
            if (view.Play && !safety)
            {
                band = HauntArHudBands.EncounterBanner(safeTop);
            }
            return band;
        }

        internal static int Seconds(int ms) => Mathf.CeilToInt(Math.Max(0, ms) / 1000f);
        internal static string NodeLabel(string id) => (id ?? "").Replace('-', ' ');

        private static string ShortLabel(string value)
        {
            if (string.IsNullOrEmpty(value)) return "—";
            if (value.Length > 18) value = value.Substring(0, 17) + "…";
            return value.Replace('\r', ' ').Replace('\n', ' ');
        }

        public static string FailureText(string outcome)
        {
            switch (outcome)
            {
                case "CAMAZOTZ_RECOVERED_X3": return "he recovered three times";
                case "ROUND_TIME_UP": return "time ran out";
                case "PARTY_WIPED": return "no one is left standing";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                default: return "the haunt failed";
            }
        }

        private static string MicLine(CamazotzMicState mic) =>
            mic == CamazotzMicState.Blocked
                ? "MICROPHONE BLOCKED · the team cannot win a vigil until this phone allows it.\n" + MicReason
                : mic == CamazotzMicState.NoSound
                    ? "MICROPHONE GIVES NO SOUND · check the privacy switch or other apps. The team cannot win a vigil until it works."
                    : null;

        public static string Status(CamazotzArView view, CamazotzMicState mic)
        {
            if (view.phase == "STOPPED") return "ALL-STOP · microphone off";
            if (view.hostPaused) return "HOST PAUSED · microphone off";
            if (view.phase == "COMPLETE") return "CAMAZOTZ IS DRIVEN OFF";
            if (view.phase == "FAILED") return "HE STAYS · " + FailureText(view.outcome);
            if (view.phase == "LOBBY" || view.phase == "PREP")
                return "LIGHT THE RITUAL\n" + (view.solo
                    ? "SOLO: hard. You hold the light 2s × 3 and fight alone. Stay silent."
                    : "One holds the light at the mouth, one guards, everyone stays silent. Needs a holder and a guard.");

            string warning = MicLine(mic);
            string status = warning != null ? warning + "\n" : "";
            if (!view.Play)
                return status + (view.phase == "BREATHER_1"
                    ? "Next: a practice vigil. Hold the light at the mouth, guard it, stay silent."
                    : "Next: three vigils. The vent opens after a wait. A shout resets the light.");
            if (view.downed) return status + "DOWNED · A nearby teammate can revive you. Your microphone stays on.";

            status += view.phase == "R1" ? "STAGE 1 · Kill the bats" :
                view.phase == "R2" ? $"STAGE 2 · Practice vigil {view.banked}/{view.needed} and clear the bats" :
                $"STAGE 3 · Light the ritual {view.banked}/{view.needed}";
            if (view.roundRemainingMs >= 0) status += $" · {Seconds(view.roundRemainingMs)}s";
            if (view.Rite && view.banked < view.needed) status += "\n" + RiteLine(view);
            if (view.suppressed) status += $"\nStunned {Seconds(view.suppressedMs)}s: the light waits";
            else if (view.recoveries > 0) status += $"\nHe has recovered {view.recoveries}/3";
            if (view.flameUnderAttack) status += "\nA BAT DIVES AT THE FLAME · strike it";
            if (view.incomingMs >= 0)
                status += (view.incomingSwoop ? "\nSWOOP AT YOU" : "\nBAT ATTACK") + (view.canSidestep ? " · Sidestep now" : " · Incoming") +
                    (!string.IsNullOrEmpty(view.holdId) ? " (you keep the light)" : "");
            if (view.reviving) status += $"\nReviving {ShortLabel(view.NameOf(view.activeReviveTarget))} · {Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        private static string RiteLine(CamazotzArView view)
        {
            if (view.holderId == null)
                return view.ventOpen ? "Vent open: hold the light at the " + NodeLabel(view.ventNode)
                    : $"Vent opens in {Seconds(view.ventOpensInMs)}s · stay silent and clear bats";
            string holder = view.holderId == view.playerId ? "You hold" : ShortLabel(view.NameOf(view.holderId)) + " holds";
            string line = $"{holder} the light {view.creditMs * 100 / Math.Max(1, view.durationMs)}% · silence proven {view.verified}/{view.required}";
            if (view.missing > 0) line += $"\n{view.missing} phone(s) not proven silent: someone is loud or a microphone is off";
            if (view.wardenRequired && !view.wardenPresent) line += "\nNO GUARD near the mouth: the light waits";
            return line;
        }

        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "INVALID_PARTY": return "This haunt takes one to eight players.";
                case "INVALID_LAYOUT": return "This room layout cannot run the haunt.";
                case "SEATS_NOT_CONNECTED": return "Wait for every player to reconnect.";
                case "VENT_CLOSED": return "He is still circling. Wait for the vent to open.";
                case "LIGHT_COOLDOWN": return "Your light is still guttering. Wait 3 seconds.";
                case "ANCHOR_BUSY": return "Someone else is holding the light.";
                case "STALE_ATTEMPT": return "That attempt has ended. Try again.";
                case "RITUAL_BLOCKED": return "Not yet: the light needs silence, a guard and its full time.";
                case "ROSTER_UNSETTLED": return "The party is changing. Wait a moment.";
                case "STALE_CHANNEL":
                case "NO_ACTIVE_HOLD": return "That hold has ended. Press again when ready.";
                case "CAMAZOTZ_SUPPRESSED": return "He is stunned. Strikes do nothing until he wakes.";
                case "ALREADY_COMPLETED": return "The light is already kindled.";
                case "ITEM_UNAVAILABLE": return "There is nothing to take here.";
                case "NOT_FOUND": return "That target is gone.";
                case "OUT_OF_RANGE": return "Too far. Move next to it.";
                case "COOLDOWN": return "Strike is cooling down.";
                case "NO_CHARGE": return "Nothing you can sidestep is aimed at you.";
                case "TOO_EARLY": return "Too early. Sidestep in the last half second.";
                case "NOT_HOST": return "Only the host can do that.";
                case "NOT_STARTED": return "The host has not begun yet.";
                case "HAUNT_OVER": return "The haunt is over.";
                case "WRONG_PHASE": return "Not available right now.";
                case "PLAYER_DOWNED": return "You are down.";
                case "ALREADY_CHANNELLING": return "Finish what you are holding first.";
                case "ALREADY_REVIVING": return "A teammate is already doing that.";
                case "NO_ACTIVE_REVIVE": return "You are not reviving anyone.";
                case "NOT_DOWNED": return "They are not down.";
                case "NOT_CONNECTED": return "That player is not connected.";
                case "WRONG_NODE": return "You are in the wrong room for that.";
                case "UNKNOWN_NODE":
                case "NOT_ADJACENT": return "That room is not next to you.";
                case "FORBIDDEN_NODE": return "That room is off limits.";
                case "HOST_PAUSED": return "The host is paused.";
                case "STOPPED": return "All-stop is active.";
                case "STALE_GENERATION": return "That command is out of date. Try again.";
                case "TRACKING_LOST": return "Tracking lost. Look around to recover.";
                case "UNKNOWN_COMMAND":
                case "BAD_COMMAND":
                case "INVALID_COMMAND": return "The host rejected that command.";
                default: return null;
            }
        }

        public static bool DropsHold(string code) => code == "STALE_CHANNEL" || code == "NO_ACTIVE_HOLD";

        /// <summary>The host ended a light hold that the finger is still on, without banking it.</summary>
        public static string BrokeText(CamazotzArView previous, CamazotzArView next) =>
            previous.holdId != null && next.holdId == null && previous.phase == next.phase && previous.banked == next.banked &&
            previous.generation == next.generation && !next.hostPaused
                ? "The light went out: you moved, lost tracking or held 20s. Press again shortly." : null;

        /// <summary>Public host cues from consecutive own-seat snapshots.</summary>
        public static void Cues(CamazotzArView previous, CamazotzArView next, List<string> cues)
        {
            if (previous == null || next == null || !previous.IsCamazotz || !next.IsCamazotz ||
                previous.playerId != next.playerId || previous.generation != next.generation) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("CAMAZOTZ IS DRIVEN OFF");
                else if (previous.Play && next.phase == "FAILED") cues.Add("HE STAYS · " + FailureText(next.outcome));
                return;
            }

            if (next.phase == "R3" && !previous.ventOpen && next.ventOpen) cues.Add("The vent is open");
            if (next.banked > previous.banked) cues.Add($"The light holds · vigil {next.banked}/{next.needed}");
            if (previous.holderId == null && next.holderId != null) cues.Add("He screeches: the swarm comes");
            if (next.holderId != null && previous.attemptId == next.attemptId && next.creditMs < previous.creditMs)
                cues.Add("The light gutters and starts again");
            if (!previous.suppressed && next.suppressed) cues.Add("He is stunned");

            foreach (string id in next.downedIds)
                if (!previous.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are down" : ShortLabel(next.NameOf(id)) + " is down");
            foreach (string id in previous.downedIds)
                if (!next.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are back up" : ShortLabel(next.NameOf(id)) + " is back up");
        }

        /// <summary>Counts attacks aimed at this seat that were not seen before, so each windup is announced once.</summary>
        public static int FreshAttacks(ISet<string> seen, CamazotzArView view)
        {
            int fresh = 0;
            foreach (string id in view.incomingIds) if (seen.Add(id)) fresh++;
            return fresh;
        }

        private static void AddStrings(List<string> into, JToken token)
        {
            if (token is JArray array)
                foreach (var item in array)
                {
                    string value = Str(item);
                    if (!string.IsNullOrEmpty(value)) into.Add(value);
                }
        }

        private static string Str(JToken token) => token?.Type == JTokenType.String ? token.Value<string>() : null;
        private static string Str(JObject obj, string key) => Str(obj?[key]);
        private static bool Bool(JObject obj, string key) =>
            obj?[key]?.Type == JTokenType.Boolean && obj[key].Value<bool>();
        private static int Int(JObject obj, string key, int fallback = 0)
        {
            var token = obj?[key];
            return token?.Type == JTokenType.Integer && int.TryParse(token.ToString(), out int value) ? value : fallback;
        }
    }

    /// <summary>Owns a single pressed tap and matches the authoritative view it was shown against.</summary>
    public sealed class CamazotzTapPress
    {
        private CamazotzCommand command;
        private CamazotzArView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, CamazotzArView view, CamazotzCommand shown, CamazotzCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, CamazotzArView view, CamazotzCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || !command.Matches(current))) Reset();
        }

        public CamazotzCommand Release(int pointer, int join, CamazotzArView view, CamazotzCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            CamazotzCommand result = command;
            Reset();
            return result;
        }

        public void Reset()
        {
            command = default;
            pressedView = null;
        }
    }

    /// <summary>
    /// The pressed light. The lease (1500 ms) renews with holdAck every 500 ms while pressed. The finish goes out only once the
    /// host's credit allows it; any other release or interruption cancels. A host-dropped hold simply ends.
    /// </summary>
    public sealed class CamazotzHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private CamazotzCommand retryBegin;
        private CamazotzCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;
        /// <summary>The host granted the hold and the finger is still down.</summary>
        public bool Held => Active && !released && channel != null;

        public void Begin(CamazotzCommand command, CamazotzArView view, float now)
        {
            kind = CamazotzArLogic.HoldKind(command.action);
            begin = command;
            retryBegin = default;
            node = view.nodeId;
            phase = view.phase;
            generation = view.generation;
            channel = null;
            released = frozen = interrupted = false;
            deadline = now + 2.5f;
            nextAck = now;
            nextFinish = now;
        }

        public void Reset()
        {
            kind = null;
            channel = null;
            retryBegin = default;
        }

        public void Release() { released = true; }

        public void RejectBegin(string code)
        {
            if (code == "HOST_PAUSED" && Active)
            {
                frozen = true;
                retryBegin = begin;
            }
            else Reset();
        }

        public CamazotzCommand Step(CamazotzArView view, bool gated, float now, bool hostPaused = false, bool visible = true,
            CamazotzMicState mic = CamazotzMicState.Live)
        {
            if (!Active) return default;
            // A new stop or round is a different hold: the host already dropped this one.
            if (!view.IsCamazotz || generation != view.generation || phase != view.phase)
            {
                Reset();
                return default;
            }

            // A host freeze stops the lease clock, even when it arrives before the begin response.
            bool paused = view.hostPaused || hostPaused;
            if (released && (paused || frozen)) interrupted = true;
            if (frozen && !paused)
            {
                deadline = now + 2.5f;
                nextAck = now;
            }
            frozen = paused;
            if ((!frozen && gated) || !view.able || view.nodeId != node) interrupted = true;
            bool matching = !string.IsNullOrEmpty(view.holdId) && view.holdKind == kind && view.holdNode == node;
            if (channel == null)
            {
                if (!matching)
                {
                    if ((!frozen && now >= deadline) || !string.IsNullOrEmpty(view.holdId))
                    {
                        Reset();
                        return default;
                    }
                    if (!frozen && visible && retryBegin.action != CamazotzAction.None)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted && retry.Matches(CamazotzArLogic.Hold(view, gated, mic))) return retry;
                        Reset();
                    }
                    return default;
                }
                channel = view.holdId;
                retryBegin = default;
            }

            if (!matching || view.holdId != channel)
            {
                Reset();
                return default;
            }

            if (frozen) return default;
            if (released || interrupted)
            {
                // Letting go after the host says it is full still finishes; any earlier release or interruption cancels.
                CamazotzCommand done = !interrupted ? CamazotzArLogic.Finish(view) : default;
                var end = done.action != CamazotzAction.None ? done : new CamazotzCommand(CamazotzAction.Cancel, channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + CamazotzArLogic.AckSeconds;
                return new CamazotzCommand(CamazotzAction.HoldAck, channel);
            }

            CamazotzCommand finish = CamazotzArLogic.Finish(view);
            if (finish.action == CamazotzAction.None || now < nextFinish) return default;
            nextFinish = now + CamazotzArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class CamazotzArPresenter : MonoBehaviour
    {
        private sealed class Tap
        {
            public Button button;
            public readonly CamazotzTapPress press = new CamazotzTapPress();
            public CamazotzCommand shown;
            public Func<CamazotzCommand> current;
            public float readyAt;
            public float cooldown;
        }

        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 475;

        private readonly CamazotzHoldPress hold = new CamazotzHoldPress();
        private readonly CamazotzMicrophone microphone = new CamazotzMicrophone(MicPriority.HauntMechanic);
        private readonly CamazotzMicCheck micCheck = new CamazotzMicCheck();
        private string micOwner;
        private float nextMicSend;
        private Text micText;
        private Button testButton;
        private readonly Queue<string> soundCommandIds = new Queue<string>();
        private Canvas canvas;
        private Text banner;
        private Button holdButton, micButton;
        private Tap rescue, strikeBoss, strikeBat, dodge;
        private Tap[] taps = new Tap[0];
        private int joinGeneration = -1;
        private bool uiAllowed = true;
        private bool wired;
        private bool background;
        private float nextSound;
        private float heardAt;
        private string beginCommandId;
        private bool awaitingBeginSnapshot;
        private string feedback;
        private float feedbackUntil;
        private string cue;
        private float cueUntil;
        private int displayedGeneration;
        private readonly HashSet<string> announcedAttacks = new HashSet<string>(StringComparer.Ordinal);
        private readonly List<string> cueScratch = new List<string>();
        private readonly TextMesh[] markers = new TextMesh[1]; // the vent

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public bool IsListening => microphone.Running;
        public CamazotzMicCheck MicCheck => micCheck;
        public CamazotzArView CurrentView { get; private set; } = new CamazotzArView();

        public void Bind(MinotaurClient c, RoomLocationTracker t, SpatialArHandsFreeController handsFree)
        {
            Bind(c, t, poseSource, handsFree);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p = null,
            SpatialArHandsFreeController handsFree = null)
        {
            ResetPresenter();
            Unwire();
            client = c;
            tracker = t;
            poseSource = p != null ? p : FindObjectOfType<RoomLocationPoseSource>();
            handsFreeController = handsFree != null ? handsFree : FindObjectOfType<SpatialArHandsFreeController>();
            if (isActiveAndEnabled) Wire();
        }

        public void SetUiVisible(bool visible)
        {
            uiAllowed = visible;
            if (visible) return;
            Disarm();
            micCheck.Interrupt();
            microphone.Stop();
            // Keep the pressed surface alive while frozen so pointer-up still reaches the original hold.
            if (canvas != null && !PausedPress) canvas.enabled = false;
            HideMarkers();
        }

        private void Awake()
        {
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("CamazotzHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            banner = B4Ui.MakeText(canvas.transform, "Camazotz Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            banner.resizeTextMaxSize = 24;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            holdButton = Button("Hold", font, HauntArHudBands.CamazotzHoldBand);
            var holdTouch = holdButton.gameObject.AddComponent<B4HoldButton>();
            holdTouch.PointerPressed += _ => PressHold();
            holdTouch.Released += ReleaseHold;

            rescue = BindTap("Revive", font, HauntArHudBands.CamazotzRescueBand, 0f,
                () => CamazotzArLogic.Rescue(CurrentView, TapGated));
            strikeBoss = BindTap("Strike him", font, HauntArHudBands.CamazotzBossBand, 1f,
                () => CamazotzArLogic.Strike(CurrentView, TapGated, true));
            strikeBat = BindTap("Strike bat", font, HauntArHudBands.CamazotzStrikeBand, 1f,
                () => CamazotzArLogic.Strike(CurrentView, TapGated, false));
            // Not TapGated: a light holder sidesteps with a second finger and keeps the light.
            dodge = BindTap("Sidestep", font, HauntArHudBands.CamazotzDodgeBand, 0.5f,
                () => CamazotzArLogic.Dodge(CurrentView, InputGated));
            taps = new[] { rescue, strikeBoss, strikeBat, dodge };

            micButton = Button("Allow microphone", font, HauntArHudBands.CamazotzMicBand);
            micButton.onClick.AddListener(CamazotzMicrophone.Request);

            var panel = HauntArHudBands.CamazotzMicTextBand;
            micText = B4Ui.MakeText(canvas.transform, "Camazotz Mic Check", "", 30, font, TextAnchor.MiddleCenter, Color.white);
            B4Ui.Anchor(micText.rectTransform, panel.xMin, panel.yMin, panel.xMax, panel.yMax);
            micText.raycastTarget = false;
            micText.supportRichText = false;
            micText.verticalOverflow = VerticalWrapMode.Truncate;
            micText.resizeTextForBestFit = true;
            micText.resizeTextMinSize = 16;
            micText.resizeTextMaxSize = 30;
            micText.gameObject.AddComponent<Outline>().effectDistance = new Vector2(2, -2);
            testButton = Button("Test microphone", font, HauntArHudBands.CamazotzMicTestBand);
            testButton.onClick.AddListener(TapMicTest);
        }

        private Tap BindTap(string label, Font font, HudBand band, float cooldown, Func<CamazotzCommand> current)
        {
            var tap = new Tap { button = Button(label, font, band), cooldown = cooldown };
            tap.current = () => Time.unscaledTime < tap.readyAt ? default : current();
            var touch = tap.button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => tap.press.Begin(pointer, joinGeneration, CurrentView, tap.shown, tap.current());
            touch.PointerClicked += pointer => SendTap(tap, tap.press.Release(pointer, joinGeneration, CurrentView, tap.current()));
            touch.Submitted += () =>
            {
                CamazotzCommand command = tap.current();
                if (tap.shown.Matches(command)) SendTap(tap, command);
            };
            return tap;
        }

        private void SendTap(Tap tap, CamazotzCommand command)
        {
            if (Send(command)) tap.readyAt = Time.unscaledTime + tap.cooldown;
        }

        private Button Button(string label, Font font, HudBand band)
        {
            Button button = B4Ui.MakeButton(canvas.transform, label, label, font,
                new Color(0.2f, 0.12f, 0.06f, 0.96f), band.xMin, band.yMin, band.xMax, band.yMax);
            var text = button.GetComponentInChildren<Text>(true);
            text.supportRichText = false;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            text.resizeTextForBestFit = true;
            text.resizeTextMinSize = 14;
            text.resizeTextMaxSize = 24;
            return button;
        }

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
        }

        private void OnDisable()
        {
            ResetPresenter();
            Unwire();
        }

        // Update does not run in the background, so the microphone is closed here.
        private void OnApplicationPause(bool paused)
        {
            background = paused;
            if (!paused) return;
            micCheck.Interrupt();
            microphone.Stop();
        }

        private void Wire()
        {
            if (wired) return;
            wired = true;
            if (client != null)
            {
                client.SnapshotReceived += OnSnapshot;
                client.LinkStateChanged += OnLink;
                client.ActionsPausedChanged += OnPause;
                client.ServerErrorWithCommand += OnError;
                if (client.IsCurrentSession(client.View)) OnSnapshot(client.View);
            }
            if (handsFreeController != null) handsFreeController.OnPhoneSlash += OnSlash;
        }

        private void Unwire()
        {
            if (!wired) return;
            wired = false;
            if (client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.LinkStateChanged -= OnLink;
                client.ActionsPausedChanged -= OnPause;
                client.ServerErrorWithCommand -= OnError;
            }
            if (handsFreeController != null) handsFreeController.OnPhoneSlash -= OnSlash;
        }

        private bool CurrentSeat => client != null && client.IsCurrentSession(client.View) &&
            joinGeneration == client.JoinGeneration && CurrentView.playerId == client.PlayerId &&
            CurrentView.generation == client.StopGeneration;
        private bool LocalizationLost => !RoomLocationPoseSource.MatchesFrame(tracker, client) ||
            CamazotzArLogic.LocalizationLost(requireRoomLocalization,
                tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid);
        private bool PausedPress => hold.Active && CurrentSeat && !client.Stopped && (client.HostPaused || CurrentView.hostPaused);
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        private bool TapGated => InputGated || hold.Active;

        private CamazotzMicState Mic => !CamazotzMicrophone.Allowed ? CamazotzMicState.Blocked :
            Time.unscaledTime - heardAt > 1.5f ? CamazotzMicState.NoSound : CamazotzMicState.Live;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            bool current = client.IsCurrentSession(latest);
            var next = CamazotzArLogic.Parse(latest?.raw, client.PlayerId, current);
            // Another haunt or another seat starts untested. A reconnect to the same seat keeps the result and sends it again.
            if (current && (!next.IsCamazotz || (micOwner != null && micOwner != next.playerId))) micCheck.Forget();
            if (current) micOwner = next.IsCamazotz ? next.playerId : null;
            if (!CamazotzMicCheck.CanTest(next)) micCheck.Interrupt();
            joinGeneration = latest?.joinGeneration ?? -1;
            if (!next.IsCamazotz || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
                next.nodeId != CurrentView.nodeId || !next.able)
                Disarm();
            if (next.generation != displayedGeneration || next.phase != CurrentView.phase)
            {
                hold.Reset();
                feedback = null;
                cue = null;
                announcedAttacks.Clear();
                foreach (var tap in taps) tap.readyAt = 0;
            }

            cueScratch.Clear();
            CamazotzArLogic.Cues(CurrentView, next, cueScratch);
            if (CamazotzArLogic.FreshAttacks(announcedAttacks, next) > 0)
                cueScratch.Add(next.incomingSwoop ? "He swoops at you" : "A bat dives at you");
            if (cueScratch.Count > 0) ShowCue(cueScratch[cueScratch.Count - 1]);

            string broke = hold.Held ? CamazotzArLogic.BrokeText(CurrentView, next) : null;
            if (broke != null) ShowFeedback(broke, 3f);

            displayedGeneration = next.generation;
            CurrentView = next;
            awaitingBeginSnapshot = false;
            if (!micCheck.Testing && !CamazotzArLogic.ShouldListen(next, CurrentSeat, client.ActionsPaused, background))
                microphone.Stop();
            foreach (var tap in taps) tap.press.Revalidate(joinGeneration, next, tap.current());
            StepHold();
        }

        private void ShowCue(string text)
        {
            cue = text;
            cueUntil = Time.unscaledTime + 3.5f;
        }

        private void ShowFeedback(string text, float seconds)
        {
            feedback = text;
            feedbackUntil = Time.unscaledTime + seconds;
        }

        private void OnLink(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined || joinGeneration != client.JoinGeneration) ResetPresenter();
        }

        private void OnPause(bool paused, string reason)
        {
            if (!paused) return;
            Disarm();
            // Losing tracking in the lobby does not cut a test short; ALL-STOP and host pause do, through the next frame.
            if (client.Stopped || client.HostPaused) micCheck.Interrupt();
            if (!micCheck.Testing) microphone.Stop();
            if (client.ActionsPausedForTracking) hold.Release();
            StepHold();
        }

        private void OnError(string code, string message, string commandId)
        {
            if (!CurrentView.IsCamazotz) return;
            // A refused sample repeats four times a second; the pause or tracking banner already says why.
            if (commandId != null && soundCommandIds.Contains(commandId)) return;
            if (beginCommandId != null && commandId == beginCommandId && string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            // The host says this hold is gone: drop the hold UI and stop renewing or finishing it.
            if (CamazotzArLogic.DropsHold(code)) hold.Reset();
            string text = CamazotzArLogic.ErrorText(code);
            if (text != null) ShowFeedback(text, 2f);
        }

        private void Disarm()
        {
            foreach (var tap in taps) tap.press.Reset();
        }

        private void ResetPresenter()
        {
            Disarm();
            ReleaseHold();
            hold.Reset();
            micCheck.Interrupt();
            microphone.Stop();
            soundCommandIds.Clear();
            beginCommandId = null;
            awaitingBeginSnapshot = false;
            joinGeneration = -1;
            CurrentView = new CamazotzArView();
            feedback = null;
            cue = null;
            announcedAttacks.Clear();
            foreach (var tap in taps) tap.readyAt = 0;
            if (canvas != null) canvas.enabled = false;
            HideMarkers();
        }

        private void PressHold()
        {
            if (hold.Active) return;
            CamazotzCommand command = CamazotzArLogic.Hold(CurrentView, InputGated, Mic);
            if (Send(command, id => beginCommandId = id))
                hold.Begin(command, CurrentView, Time.unscaledTime);
        }

        private void ReleaseHold()
        {
            hold.Release();
            StepHold();
        }

        private void StepHold()
        {
            if (!hold.Active || awaitingBeginSnapshot) return;
            if (!CurrentSeat || client.Stopped) { hold.Reset(); return; }
            CamazotzCommand command = hold.Step(CurrentView, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed, Mic);
            if (CamazotzArLogic.HoldKind(command.action) != null)
                Send(command, id => beginCommandId = id);
            else if (Send(command) && command.action == CamazotzAction.Cancel)
                ShowFeedback("You let go: wait 3 seconds before lighting again", 3f);
        }

        private bool Send(CamazotzCommand command, Action<string> captureCommandId = null)
        {
            JObject wire = command.ToWire();
            if (wire == null || !CurrentSeat) return false;
            string type = (string)wire["type"];
            wire.Remove("type");
            return client.TrySend(type, out _, frame =>
            {
                foreach (JProperty field in wire.Properties()) frame[field.Name] = field.Value.DeepClone();
                captureCommandId?.Invoke((string)frame["commandId"]);
            });
        }

        private void TapMicTest()
        {
            if (!CurrentSeat || background || !CamazotzMicCheck.CanTest(CurrentView)) return;
            if (micCheck.Tap(Time.unscaledTime, CamazotzMicrophone.Allowed)) CamazotzMicrophone.Request();
        }

        /// <summary>The lobby test. True while it owns the microphone.</summary>
        private bool PumpMicCheck()
        {
            bool open = uiAllowed && !background && CurrentSeat && !client.Stopped && !client.HostPaused &&
                CamazotzMicCheck.CanTest(CurrentView);
            if (!open)
            {
                if (micCheck.Testing) microphone.Stop();
                if (!background) micCheck.Interrupt();
                return false;
            }
            float now = Time.unscaledTime;
            bool allowed = CamazotzMicrophone.Allowed;
            bool was = micCheck.Testing;
            bool on = micCheck.Step(now, allowed, !allowed || Microphone.devices.Length > 0);
            if (on && now >= nextSound)
            {
                nextSound = now + 0.1f;
                micCheck.Heard(microphone.Poll(now));
                on = micCheck.Testing;
            }
            if (was && !on) microphone.Stop();
            SendMicWord(now);
            return on;
        }

        // Only the word. A host without the check publishes none, so nothing is sent to it.
        private void SendMicWord(float now)
        {
            if (micCheck.Result == CamazotzMicResult.Untested || now < nextMicSend) return;
            string known = CamazotzMicCheck.HostWord(client.View?.raw, client.PlayerId);
            if (known == null || known == micCheck.Word) return;
            nextMicSend = now + 1f;
            client.TrySend("micStatus", out _, frame =>
            {
                frame["status"] = micCheck.Word;
                soundCommandIds.Enqueue((string)frame["commandId"]); // a refusal needs no banner: it is sent again
                while (soundCommandIds.Count > 16) soundCommandIds.Dequeue();
            });
        }

        private void PumpMicrophone()
        {
            if (PumpMicCheck())
            {
                heardAt = Time.unscaledTime;
                return;
            }
            if (!CamazotzArLogic.ShouldListen(CurrentView, uiAllowed && CurrentSeat, client == null || client.ActionsPaused, background) ||
                !CamazotzMicrophone.Allowed)
            {
                microphone.Stop();
                heardAt = Time.unscaledTime;
                return;
            }
            float now = Time.unscaledTime;
            if (now < nextSound) return;
            nextSound = now + CamazotzArLogic.SoundSeconds;
            int level = microphone.Poll(now);
            if (level < 0) return;
            heardAt = now;
            client.TrySend("reportSound", out _, frame =>
            {
                frame["level"] = level;
                frame["sampledAtMs"] = (long)(Time.realtimeSinceStartup * 1000f);
                soundCommandIds.Enqueue((string)frame["commandId"]);
                while (soundCommandIds.Count > 16) soundCommandIds.Dequeue();
            });
            if (level == 1 && CurrentView.holderId != null) ShowFeedback("Your phone heard a shout: the light starts again", 2f);
        }

        // The slash strikes a bat first: they are what gutters the flame.
        private void OnSlash(float magnitude)
        {
            if (!handsFreeMode || strikeBat == null) return;
            var tap = strikeBat.current().action != CamazotzAction.None ? strikeBat : strikeBoss;
            SendTap(tap, tap.current());
        }

        private void Update()
        {
            StepHold();
            PumpMicrophone();
            bool show = CurrentView.IsCamazotz && (uiAllowed || PausedPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            CamazotzMicState mic = Mic;
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);

            var band = CamazotzArLogic.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string status = client.ActionsPaused && !micCheck.Testing ? client.PauseReason + " · microphone off" : CamazotzArLogic.Status(view, mic);
                if (view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (!safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            string holdLabel = CamazotzArLogic.HoldLabel(view, gated || busy, mic, out bool holdEnabled);
            // A held button stays up whatever the view says, so lifting the finger always reaches it.
            if (busy)
            {
                holdLabel = view.holdId == null ? "Starting…" : "Holding the light · stay silent";
                holdEnabled = true;
            }
            SetButton(holdButton, holdLabel, holdEnabled);
            foreach (var tap in taps)
            {
                tap.shown = tap.current();
                string label = tap.shown.action == CamazotzAction.None ? null :
                    tap == rescue ? (tap.shown.action == CamazotzAction.CancelRevive ? "Cancel revive" : "Revive " + view.NameOf(tap.shown.id)) :
                    tap == strikeBoss ? "Strike him" : tap == strikeBat ? "Strike bat" : "Sidestep now";
                SetButton(tap.button, label, true);
            }
            bool check = uiAllowed && CamazotzMicCheck.CanTest(view);
            micText.enabled = check;
            if (check)
            {
                string team = CamazotzMicCheck.Team(client.View?.raw);
                string line = micCheck.Line(microphone.Level) + (team.Length > 0 ? "\n" + team : "");
                if (micText.text != line) micText.text = line;
            }
            SetButton(testButton, check ? micCheck.ButtonLabel : null, !micCheck.Testing);
            // In the lobby and preparation the test button above owns the permission.
            SetButton(micButton, mic == CamazotzMicState.Blocked && view.phase != "LOBBY" && view.phase != "PREP" &&
                view.phase != "COMPLETE" &&
                view.phase != "FAILED" ? "MIC BLOCKED · Allow microphone" : null, true);
        }

        private static void SetButton(Button button, string label, bool enabled)
        {
            button.gameObject.SetActive(label != null);
            button.interactable = enabled;
            if (label == null) return;
            var text = button.GetComponentInChildren<Text>(true);
            if (text.text != label) text.text = label;
        }

        private void LateUpdate()
        {
            var view = CurrentView;
            var room = tracker != null ? tracker.GameLocation : null;
            var package = poseSource != null ? poseSource.ActivePackage : null;
            Camera camera = tracker != null && tracker.TrackedCamera != null ? tracker.TrackedCamera : Camera.main;
            if (!IsShowing || InputGated || !view.Play || room == null || !room.IsRoomLocationValid ||
                tracker == null || !tracker.HasAlignment || package?.nodeBindings == null ||
                package.frameId != room.RoomFrameId || camera == null)
            {
                HideMarkers();
                return;
            }

            SetMarker(0, view.ventNode, view.phase != "R3" ? "Light here" : view.suppressed ? "Stunned" : "CAMAZOTZ", camera, 1.6f);
            if (view.phase == "R3") MonsterBody.Under(markers[0], "camazotz", "CAMAZOTZ", 1.6f, camera);
            else MonsterBody.Release(markers[0]);
        }

        private void SetMarker(int index, string nodeId, string label, Camera camera, float height)
        {
            if (nodeId == null || label == null || !TryLocate(nodeId, out Vector3 position))
            {
                if (markers[index] != null) markers[index].gameObject.SetActive(false);
                return;
            }

            if (markers[index] == null)
            {
                var marker = new GameObject("Camazotz Marker " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = new Color(1f, 0.5f, 0.4f);
                markers[index] = marker;
            }
            var text = markers[index];
            text.gameObject.SetActive(true);
            if (text.text != label) text.text = label;
            text.transform.SetPositionAndRotation(position + Vector3.up * height, camera.transform.rotation);
            Things.Under(text, position);
        }

        private bool TryLocate(string id, out Vector3 position)
        {
            var package = poseSource.ActivePackage;
            var room = tracker.GameLocation;
            foreach (var node in package.nodeBindings)
            {
                if (node == null || node.nodeId != id) continue;
                return room.TryRoomToWorldPosition(node.GetUnityRoomPosition(package, tracker.LastFrameConvention), out position);
            }
            position = default;
            return false;
        }

        private void HideMarkers()
        {
            foreach (var marker in markers)
                if (marker != null) marker.gameObject.SetActive(false);
        }
    }
}
