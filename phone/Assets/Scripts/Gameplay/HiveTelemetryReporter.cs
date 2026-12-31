using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Pure-C# batching accumulator for HIVE v4 phone telemetry.
    /// Zero allocations during per-frame sampling; allocates JSON only on flush.
    /// </summary>
    public sealed class HiveTelemetryAccumulator
    {
        public const float RapidTurnDegThreshold = 75f;
        public const float RapidTurnWindowSec = 1.2f;

        private bool hasLastYaw;
        private float lastYawDeg;
        private float yawWindowTimer;
        private float yawDeltaAccum;

        private bool hasLastZone;
        private int lastZone;

        private bool hasLastLightState;
        private bool lastLightOn;

        public float MonsterInFovDuration { get; private set; }
        public int RapidCameraTurnAway { get; private set; }
        public int DoorwayCrossings { get; private set; }
        public int HeadSeveredCount { get; private set; }
        public int FlashlightToggles { get; private set; }
        public float FlashlightOnSeconds { get; private set; }
        public float DarknessStealthSeconds { get; private set; }
        public float ElapsedSeconds { get; private set; }

        public bool HasPendingData => ElapsedSeconds > 0.01f || DoorwayCrossings > 0 || HeadSeveredCount > 0 || RapidCameraTurnAway > 0;

        public void ObserveFrame(float dt, float cameraYawDeg, bool monsterInFov, bool flashlightOn)
        {
            if (dt <= 0f) return;
            ElapsedSeconds += dt;
            if (monsterInFov) MonsterInFovDuration += dt;

            if (flashlightOn) FlashlightOnSeconds += dt;
            else DarknessStealthSeconds += dt;

            if (hasLastLightState && lastLightOn != flashlightOn) FlashlightToggles += 1;
            lastLightOn = flashlightOn;
            hasLastLightState = true;

            if (hasLastYaw)
            {
                float d = Mathf.Abs(Mathf.DeltaAngle(lastYawDeg, cameraYawDeg));
                yawDeltaAccum += d;
                yawWindowTimer += dt;
                if (yawDeltaAccum >= RapidTurnDegThreshold && yawWindowTimer <= RapidTurnWindowSec)
                {
                    RapidCameraTurnAway += 1;
                    yawDeltaAccum = 0f;
                    yawWindowTimer = 0f;
                }
                else if (yawWindowTimer > RapidTurnWindowSec)
                {
                    yawDeltaAccum = d;
                    yawWindowTimer = 0f;
                }
            }
            lastYawDeg = cameraYawDeg;
            hasLastYaw = true;
        }

        public void ObserveZone(int zoneId)
        {
            if (hasLastZone && zoneId != lastZone) DoorwayCrossings += 1;
            lastZone = zoneId;
            hasLastZone = true;
        }

        public void ObserveGore(string goreType)
        {
            if (goreType == "slice")
                HeadSeveredCount += 1;
        }

        public JObject BuildBatchAndReset(int roundNumber = 1, bool isFinal = false)
        {
            float elapsed = Mathf.Max(0.1f, ElapsedSeconds);
            var obj = new JObject
            {
                ["round_number"] = Mathf.Max(1, roundNumber),
                ["monster_in_fov_duration"] = Round2(MonsterInFovDuration),
                ["rapid_camera_turn_away"] = RapidCameraTurnAway,
                ["anchor_doorway_crossings"] = DoorwayCrossings,
                ["head_severed_count"] = HeadSeveredCount,
                ["flashlight_toggle_rate"] = Round2(FlashlightToggles / elapsed),
                ["flashlight_on_ratio"] = Mathf.Clamp01(Round2(FlashlightOnSeconds / elapsed)),
                ["darkness_stealth_duration"] = Round2(DarknessStealthSeconds),
            };
            if (isFinal) obj["final"] = true;
            ResetBatch();
            return obj;
        }

        public void ResetBatch()
        {
            MonsterInFovDuration = 0f;
            RapidCameraTurnAway = 0;
            DoorwayCrossings = 0;
            HeadSeveredCount = 0;
            FlashlightToggles = 0;
            FlashlightOnSeconds = 0f;
            DarknessStealthSeconds = 0f;
            ElapsedSeconds = 0f;
            yawDeltaAccum = 0f;
            yawWindowTimer = 0f;
        }

        public void ResetAll()
        {
            ResetBatch();
            hasLastYaw = false;
            lastYawDeg = 0f;
            hasLastZone = false;
            lastZone = 0;
            hasLastLightState = false;
            lastLightOn = false;
        }

        private static float Round2(float v) => Mathf.Round(v * 100f) / 100f;
    }

    /// <summary>
    /// Zero-allocation per-frame telemetry observer flushing hiveTelemetry batches every 4s
    /// during active rounds and immediately upon entering BREATHER_1 / BREATHER_2.
    /// </summary>
    public sealed class HiveTelemetryReporter : MonoBehaviour
    {
        public const float FlushIntervalSeconds = 4f;

        private readonly HiveTelemetryAccumulator accumulator = new HiveTelemetryAccumulator();
        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private float flushTimer;
        private string lastPhase = "";

        public HiveTelemetryAccumulator Accumulator => accumulator;

        public void Bind(MinotaurClient c, RoomLocationTracker t)
        {
            if (client != null) client.GoreReceived -= OnGore;
            client = c;
            tracker = t;
            if (client != null) client.GoreReceived += OnGore;
        }

        private void OnDestroy()
        {
            if (client != null) client.GoreReceived -= OnGore;
        }

        private void OnGore(HiveGorePacket packet)
        {
            if (packet?.trigger == null || string.IsNullOrEmpty(packet.trigger.type)) return;
            // Desktop (troll_os) slices are counted once host-side by gore-bridge.ts; never multiply per phone.
            if (packet.trigger.source == "troll_os") return;
            accumulator.ObserveGore(packet.trigger.type);
        }

        private void Update()
        {
            if (client == null || !client.IsJoined || client.View == null)
            {
                if (lastPhase != "")
                {
                    accumulator.ResetAll();
                    flushTimer = 0f;
                    lastPhase = "";
                }
                return;
            }
            string phase = client.View.phase ?? "";
            bool activeRound = phase == "R1" || phase == "R2" || phase == "R3";
            bool phaseChanged = phase != lastPhase;
            bool enteredBreather = (phase == "BREATHER_1" || phase == "BREATHER_2") && phaseChanged;
            string prevPhase = lastPhase;
            lastPhase = phase;

            if (enteredBreather && accumulator.HasPendingData)
            {
                Flush(ParseRound(prevPhase), isFinal: true);
                accumulator.ResetAll();
                return;
            }
            if (phaseChanged)
            {
                accumulator.ResetAll();
                flushTimer = 0f;
                if (!activeRound) return;
            }
            if (!activeRound || client.Stopped || client.HostPaused) return;

            float dt = Mathf.Min(Time.unscaledDeltaTime, 0.25f);
            Camera cam = tracker != null ? tracker.TrackedCamera : null;
            float yaw = cam != null ? cam.transform.eulerAngles.y : 0f;
            bool inFov = false;
            if (cam != null)
            {
                Vector3 eye = cam.transform.position;
                Vector3 fwd = cam.transform.forward;
                for (int i = 0; i < MonsterBody.Active.Count; i++)
                {
                    var m = MonsterBody.Active[i];
                    if (m == null) continue;
                    Vector3 to = m.SculptPosition - eye;
                    if (to.sqrMagnitude > 0.04f && to.sqrMagnitude <= 144f && Vector3.Angle(fwd, to) <= 35f)
                    {
                        inFov = true;
                        break;
                    }
                }
            }
            bool lightOn = ARPartyHorror.Haunt.Bodycam.BodycamDarknessSettings.BodycamEnabled &&
                           ARPartyHorror.Haunt.Bodycam.BodycamDarknessSettings.RoomLight > 0.35f &&
                           ARPartyHorror.Haunt.Bodycam.BodycamDarknessSettings.FlashlightIntensity > 0.15f;
            accumulator.ObserveFrame(dt, yaw, inFov, lightOn);
            if (tracker != null) accumulator.ObserveZone(tracker.Zones.Current);

            flushTimer += dt;
            if (flushTimer >= FlushIntervalSeconds)
            {
                Flush(ParseRound(phase));
            }
        }

        private void Flush(int roundNumber, bool isFinal = false)
        {
            flushTimer = 0f;
            client.SendHiveTelemetry(accumulator.BuildBatchAndReset(roundNumber, isFinal));
        }

        private static int ParseRound(string phase)
        {
            if (phase == "R2" || phase == "BREATHER_2") return 2;
            if (phase == "R3") return 3;
            return 1;
        }
    }
}
