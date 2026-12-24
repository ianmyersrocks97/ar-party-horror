using System;
using System.Collections.Generic;
using System.IO;
using ARPartyHorror.Haunt;
using UnityEngine;

namespace ARPartyHorror.Haunt.Tutorial
{
    [Serializable]
    public struct PrankReaction
    {
        public string prankId;
        /// <summary>Seconds to the first flinch or look at the source. -1: neither came.</summary>
        public float reactionSeconds;
        public float peakTurnDegreesPerSecond;
        /// <summary>0 watched the source the whole time, 1 never looked at it.</summary>
        public float gazeAvoidance;
        /// <summary>Loudness 0..1, -1 without a microphone. A number only: no sound is kept.</summary>
        public float peakMicLevel;
        public bool startled, vocal;
    }

    /// <summary>Multi-axis psychological fear profile (0..1 per channel), initialized from onboarding and adapted live as the player habituates.</summary>
    [Serializable]
    public struct FearVector
    {
        public float audio, peripheral, darkness, gaze;

        public static FearVector Default => new FearVector { audio = 0.5f, peripheral = 0.5f, darkness = 0.5f, gaze = 0.5f };

        /// <summary>Updates a channel weight based on whether a scare startled/engaged the player (reinforce what works, pivot away on habituation).</summary>
        public void RecordOutcome(string channel, bool startled, float reactionSeconds)
        {
            float delta = startled ? (reactionSeconds > 0f && reactionSeconds < 1.1f ? 0.14f : 0.08f) : -0.07f;
            switch (channel)
            {
                case "audio": audio = Mathf.Clamp(audio + delta, 0.15f, 1f); break;
                case "peripheral": peripheral = Mathf.Clamp(peripheral + delta, 0.15f, 1f); break;
                case "darkness": darkness = Mathf.Clamp(darkness + delta, 0.15f, 1f); break;
                case "gaze": gaze = Mathf.Clamp(gaze + delta, 0.15f, 1f); break;
            }
            // Habituation pivot: when a channel drops, slightly lift the other channels so the Director escalates elsewhere.
            if (!startled)
            {
                if (channel != "audio") audio = Mathf.Clamp(audio + 0.025f, 0.15f, 1f);
                if (channel != "peripheral") peripheral = Mathf.Clamp(peripheral + 0.025f, 0.15f, 1f);
                if (channel != "darkness") darkness = Mathf.Clamp(darkness + 0.025f, 0.15f, 1f);
                if (channel != "gaze") gaze = Mathf.Clamp(gaze + 0.025f, 0.15f, 1f);
            }
        }

        public string StrongestChannel()
        {
            if (audio >= peripheral && audio >= darkness && audio >= gaze) return "audio";
            if (peripheral >= darkness && peripheral >= gaze) return "peripheral";
            if (darkness >= gaze) return "darkness";
            return "gaze";
        }
    }

    /// <summary>How this player reacts, from the onboarding pranks. Written to this phone only.</summary>
    [Serializable]
    public struct HIVEBaselineProfile
    {
        public const int CurrentSchema = 2, Gentle = 1, Standard = 2, Severe = 3;

        public int schema;
        public string createdAtUtc;
        public bool micAvailable;
        public PrankReaction[] pranks;
        public int startleCount;
        public float averageReactionSeconds;
        /// <summary>1 gentle, 2 standard, 3 severe.</summary>
        public int hazardTier;
        public FearVector fearVector;

        public static HIVEBaselineProfile From(List<PrankReaction> reactions, bool mic, DateTime now)
        {
            int startles = 0, timed = 0;
            float total = 0f, avgAvoid = 0f, vocalHits = 0f, peakTurn = 0f;
            foreach (PrankReaction r in reactions)
            {
                if (r.startled) startles++;
                if (r.vocal) vocalHits += 1f;
                avgAvoid += r.gazeAvoidance;
                peakTurn = Mathf.Max(peakTurn, r.peakTurnDegreesPerSecond);
                if (r.reactionSeconds >= 0f) { timed++; total += r.reactionSeconds; }
            }
            int n = Mathf.Max(1, reactions.Count);
            var fv = new FearVector
            {
                audio = Mathf.Clamp(0.45f + (vocalHits / n) * 0.45f + (mic ? 0.08f : 0f), 0.2f, 1f),
                peripheral = Mathf.Clamp(0.45f + Mathf.InverseLerp(90f, 240f, peakTurn) * 0.45f, 0.2f, 1f),
                darkness = Mathf.Clamp(0.45f + (startles / (float)n) * 0.4f, 0.2f, 1f),
                gaze = Mathf.Clamp(0.4f + (avgAvoid / n) * 0.55f, 0.2f, 1f),
            };
            return new HIVEBaselineProfile
            {
                schema = CurrentSchema,
                createdAtUtc = now.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", System.Globalization.CultureInfo.InvariantCulture),
                micAvailable = mic,
                pranks = reactions.ToArray(),
                startleCount = startles,
                averageReactionSeconds = timed > 0 ? total / timed : -1f,
                // Nothing measured says nothing about nerves.
                hazardTier = reactions.Count == 0 ? Standard : startles >= 2 ? Gentle : startles == 0 ? Severe : Standard,
                fearVector = fv,
            };
        }

        public string ToJson() => JsonUtility.ToJson(this, true);

        public static bool TryParse(string json, out HIVEBaselineProfile profile)
        {
            profile = default;
            try { profile = JsonUtility.FromJson<HIVEBaselineProfile>(json); }
            catch (ArgumentException) { return false; }
            if (profile.schema == 1) profile.fearVector = FearVector.Default;
            return (profile.schema == 1 || profile.schema == CurrentSchema) && profile.hazardTier >= Gentle && profile.hazardTier <= Severe;
        }

        public static string FilePath => Path.Combine(Application.persistentDataPath, "hive-baseline.json");

        public void Save(string path)
        {
            try { File.WriteAllText(path, ToJson()); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { Debug.LogWarning("[HIVEBaselineProfile] not saved: " + e.Message); }
        }

        public static bool TryLoad(string path, out HIVEBaselineProfile profile)
        {
            profile = default;
            try { return File.Exists(path) && TryParse(File.ReadAllText(path), out profile); }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { return false; }
        }

        /// <summary>Waiting time between room scares: a jumpy player gets longer pauses, a calm one shorter.</summary>
        public float Pace => hazardTier == Gentle ? 1.35f : hazardTier == Severe ? 0.7f : 1f;
    }

    /// <summary>Watches one prank. Starts at the moment the player can first notice it.</summary>
    public sealed class ReactionMeter
    {
        // Tune on a real phone: a deliberate turn is 60 to 150 degrees a second, a flinch is faster.
        public const float FlinchDegrees = 170f, FlinchSeconds = 1.2f, LookDegrees = 25f;

        private readonly SteadyHand hand = new SteadyHand();
        private PrankReaction result;
        private float age, away, startSpeed;

        public float Speed => hand.Speed;
        public PrankReaction Result => result;

        /// <summary>Call every frame, also between pranks, so the phone's speed is known when one starts.</summary>
        public void Follow(float dt, Vector3 forward) { hand.Step(dt, forward, false); }

        public void Begin(string prankId, bool mic)
        {
            result = new PrankReaction { prankId = prankId, reactionSeconds = -1f, peakMicLevel = mic ? 0f : -1f };
            age = away = 0f;
            startSpeed = hand.Speed;
        }

        /// <summary>After <see cref="Follow"/>. <paramref name="level"/> below zero: the microphone hears nothing useful now.</summary>
        public void Step(float dt, float offSource, Heard heard, float level)
        {
            age += dt;
            if (offSource > LookDegrees) away += dt;
            result.gazeAvoidance = age > 0f ? Mathf.Clamp01(away / age) : 0f;
            result.peakTurnDegreesPerSecond = Mathf.Max(result.peakTurnDegreesPerSecond, hand.Speed);
            if (level >= 0f) result.peakMicLevel = Mathf.Max(result.peakMicLevel, level);
            // Someone already turning fast when it starts has to turn much faster to count.
            bool flinch = age <= FlinchSeconds && hand.Speed > Mathf.Max(FlinchDegrees, startSpeed * 1.6f);
            bool voice = heard == Heard.Scream || heard == Heard.Speech && age <= 3f;
            if (voice) result.vocal = true;
            if (flinch || voice) result.startled = true;
            if (result.reactionSeconds < 0f && (flinch || voice || offSource <= LookDegrees)) result.reactionSeconds = age;
        }
    }
}
