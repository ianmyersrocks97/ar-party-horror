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

    /// <summary>How this player reacts, from the onboarding pranks. Written to this phone only.</summary>
    [Serializable]
    public struct HIVEBaselineProfile
    {
        public const int CurrentSchema = 1, Gentle = 1, Standard = 2, Severe = 3;

        public int schema;
        public string createdAtUtc;
        public bool micAvailable;
        public PrankReaction[] pranks;
        public int startleCount;
        public float averageReactionSeconds;
        /// <summary>1 gentle, 2 standard, 3 severe.</summary>
        public int hazardTier;

        public static HIVEBaselineProfile From(List<PrankReaction> reactions, bool mic, DateTime now)
        {
            int startles = 0, timed = 0;
            float total = 0f;
            foreach (PrankReaction r in reactions)
            {
                if (r.startled) startles++;
                if (r.reactionSeconds >= 0f) { timed++; total += r.reactionSeconds; }
            }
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
            };
        }

        public string ToJson() => JsonUtility.ToJson(this, true);

        public static bool TryParse(string json, out HIVEBaselineProfile profile)
        {
            profile = default;
            try { profile = JsonUtility.FromJson<HIVEBaselineProfile>(json); }
            catch (ArgumentException) { return false; }
            return profile.schema == CurrentSchema && profile.hazardTier >= Gentle && profile.hazardTier <= Severe;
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
