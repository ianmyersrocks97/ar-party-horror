using System;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Pure-C# gaze-angle rules for Peripheral-Only Phantoms and Haunted Ceiling baits (EditMode testable).
    /// </summary>
    public static class PeripheralStalkerLogic
    {
        public const float SpawnMinDegrees = 28f, SpawnMaxDegrees = 40f, VanishDegrees = 21f;
        public const float CeilingLookPitchY = 0.42f, PhantomMaxSeconds = 7f, CeilingMaxSeconds = 9f;

        /// <summary>True when the player turns toward the peripheral figure closely enough to trigger an instant 1-frame vanish.</summary>
        public static bool CaughtInDirectGaze(Vector3 eye, Vector3 forward, Vector3 target) =>
            Vector3.Angle(forward, target - eye) <= VanishDegrees;

        /// <summary>Computes a peripheral spawn direction at 28..40 degrees left or right of camera forward.</summary>
        public static Vector3 PeripheralDirection(Vector3 forward, int sideSign, float angleDegrees)
        {
            Vector3 flat = new Vector3(forward.x, 0f, forward.z);
            if (flat.sqrMagnitude < 0.01f) flat = Vector3.forward;
            float clamped = Mathf.Clamp(angleDegrees, SpawnMinDegrees, SpawnMaxDegrees) * (sideSign >= 0 ? 1f : -1f);
            return Quaternion.Euler(0f, clamped, 0f) * flat.normalized;
        }
    }

    /// <summary>
    /// Two high-dread AR psychological scares:
    /// 1) Peripheral-Only Phantom: stands strictly in the outer corner of your screen (28..40 deg) and vanishes
    ///    silently in 1 frame the exact instant you turn to look directly at it.
    /// 2) Haunted Ceiling (activating RoomMemory.Scan.ceiling): drops a soft sound overhead to bait you into
    ///    tilting the phone up, revealing eyes/shadow clinging to your real ceiling that scuttles out of frame.
    /// </summary>
    public sealed class PeripheralStalker : MonoBehaviour
    {
        private RoomHauntEffects room;
        private GameObject phantom;
        private MonsterBody phantomBody;
        private Vector3 phantomFeet, ceilingAt;
        private float phantomAge, ceilingAge;
        private bool phantomActive, ceilingBaited, ceilingRevealed;
        private readonly System.Random rng = new System.Random();

        public bool PhantomActive => phantomActive;
        public bool CeilingActive => ceilingBaited || ceilingRevealed;

        /// <summary>Fires with (caughtByGaze, reactionSeconds) when a peripheral phantom finishes, feeding live FearVector telemetry.</summary>
        public event Action<bool, float> PeripheralResolved;

        public void Bind(RoomHauntEffects effects) { room = effects; }

        public bool TriggerPeripheral(Vector3 eye, Vector3 forward)
        {
            if (phantomActive || room == null) return false;
            int side = rng.Next(2) == 0 ? 1 : -1;
            float angle = Mathf.Lerp(PeripheralStalkerLogic.SpawnMinDegrees, PeripheralStalkerLogic.SpawnMaxDegrees, (float)rng.NextDouble());
            Vector3 dir = PeripheralStalkerLogic.PeripheralDirection(forward, side, angle);
            phantomFeet = room.FeetTowards(eye, dir);

            if (phantom == null) phantom = new GameObject("PeripheralPhantom");
            phantom.SetActive(true);
            phantomBody = MonsterBody.Ensure(phantom, RoomScares.PeekerKey);
            if (phantomBody == null) { phantom.SetActive(false); return false; }
            phantomBody.Veiled = false;
            phantomBody.Still = true;
            phantomBody.Posture = MonsterPosture.FrozenMidStride;
            phantomBody.EyeShine = 1.4f;
            phantomBody.Pose(eye, phantomFeet, 0.5f);
            phantomAge = 0f;
            phantomActive = true;
            return true;
        }

        public bool TriggerCeilingBait(Vector3 eye, Vector3 forward)
        {
            if (CeilingActive || room == null) return false;
            float ceilH = room.Memory.Scan.ceiling;
            if (ceilH <= 1.5f || !room.Memory.Scan.hasFloor) return false;
            Vector3 flat = new Vector3(forward.x, 0f, forward.z);
            if (flat.sqrMagnitude < 0.01f) flat = Vector3.forward;
            ceilingAt = new Vector3(eye.x + flat.normalized.x * 1.1f, room.Memory.Scan.floorY + ceilH - 0.02f, eye.z + flat.normalized.z * 1.1f);
            ceilingAge = 0f;
            ceilingBaited = true;
            ceilingRevealed = false;
            // Bait sound right above the player's head to make them tilt up.
            HauntSounds.Play(rng.Next(2) == 0 ? "drip" : "scrape", 0.65f, ceilingAt);
            return true;
        }

        public void Step(float dt, Vector3 eye, Vector3 forward)
        {
            if (phantomActive)
            {
                phantomAge += dt;
                Vector3 chest = phantomFeet + Vector3.up * (phantomBody != null ? phantomBody.Height * 0.65f : 1.2f);
                bool caught = phantomAge > 0.25f && PeripheralStalkerLogic.CaughtInDirectGaze(eye, forward, chest);
                if (caught || phantomAge >= PeripheralStalkerLogic.PhantomMaxSeconds)
                {
                    // Instant 1-frame vanish with zero audio confirmation — pure self-doubt.
                    phantomActive = false;
                    if (phantom != null) phantom.SetActive(false);
                    PeripheralResolved?.Invoke(caught, caught ? phantomAge : -1f);
                }
            }

            if (ceilingBaited || ceilingRevealed)
            {
                ceilingAge += dt;
                if (ceilingBaited && !ceilingRevealed && forward.y >= PeripheralStalkerLogic.CeilingLookPitchY)
                {
                    ceilingRevealed = true;
                    ceilingBaited = false;
                    ceilingAge = 0f;
                    room?.ShowSurface(RoomSurfaceEffect.Eyes, ceilingAt, Vector3.down, 1.15f, eye, 0.85f);
                    HauntSounds.Play("mon-click", 0.7f, ceilingAt);
                    Bodycam.BodycamDarknessSettings.PulseChroma(0.4f, 1.5f);
                }
                else if (ceilingAge >= PeripheralStalkerLogic.CeilingMaxSeconds)
                {
                    ceilingBaited = ceilingRevealed = false;
                }
            }
        }

        public void StopAll()
        {
            phantomActive = ceilingBaited = ceilingRevealed = false;
            if (phantom != null) phantom.SetActive(false);
        }

        private void OnDisable() { StopAll(); }
        private void OnDestroy() { RoomHauntEffects.Release(phantom); }
    }
}
