using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public enum CamazotzMicResult { Untested, Ok, Blocked, Silent, None }

    /// <summary>
    /// The lobby microphone check (H6-02, LOBBY and PREP). Plain state: the presenter owns the microphone and only the result word
    /// (<see cref="Word"/>) ever goes to the host. No audio or level is kept here or sent.
    /// </summary>
    public sealed class CamazotzMicCheck
    {
        public const float TestSeconds = 8f;
        /// <summary>Foreground time without permission before it reads as blocked. A later allow still starts the test.</summary>
        public const float AskGraceSeconds = 1f;
        public const float AskSeconds = 60f;

        private float askedAt;
        private float until;

        public CamazotzMicResult Result { get; private set; }
        public bool Testing { get; private set; }
        public bool Asking { get; private set; }
        public string Word => Result.ToString().ToLowerInvariant();

        public static bool CanTest(CamazotzArView view) =>
            view.IsCamazotz && !view.stopped && !view.hostPaused && (view.phase == "LOBBY" || view.phase == "PREP");

        /// <summary>The player's tap. True when the phone has to ask for the permission.</summary>
        public bool Tap(float now, bool allowed)
        {
            if (Testing) return false;
            if (!allowed)
            {
                Asking = true;
                askedAt = now;
                return true;
            }
            Listen(now);
            return false;
        }

        private void Listen(float now)
        {
            Asking = false;
            Testing = true;
            until = now + TestSeconds;
        }

        /// <summary>Once a frame, in front. True while the microphone should be on for the test.</summary>
        public bool Step(float now, bool allowed, bool device)
        {
            if (Asking)
            {
                if (allowed) Listen(now);
                else if (now - askedAt >= AskSeconds) Asking = false;
                else if (now - askedAt >= AskGraceSeconds) Result = CamazotzMicResult.Blocked;
            }
            if (!allowed && (Testing || Result == CamazotzMicResult.Ok)) End(CamazotzMicResult.Blocked);
            if (Testing && !device) End(CamazotzMicResult.None);
            if (Testing && now >= until) End(CamazotzMicResult.Silent);
            return Testing;
        }

        /// <summary>The presenter's loudness verdict for one poll: the game's own loud line passes the test.</summary>
        public void Heard(int level)
        {
            if (Testing && level == 1) End(CamazotzMicResult.Ok);
        }

        private void End(CamazotzMicResult result)
        {
            Testing = false;
            Result = result;
        }

        /// <summary>Background or hidden: the test ends with no new verdict. A permission popup still open is not forgotten.</summary>
        public void Interrupt()
        {
            Testing = false;
            if (Result == CamazotzMicResult.Blocked) Asking = false;
        }

        /// <summary>Another haunt, another seat or leaving: back to untested.</summary>
        public void Forget()
        {
            Testing = Asking = false;
            Result = CamazotzMicResult.Untested;
        }

        public static string Bar(float peakRms)
        {
            int filled = Mathf.Clamp(Mathf.RoundToInt(peakRms / CamazotzArLogic.LoudRms * 10f), 0, 10);
            return "[" + new string('#', filled) + new string('-', 10 - filled) + "]";
        }

        public string Line(float peakRms)
        {
            if (Testing) return "Shout now!  " + Bar(peakRms);
            switch (Result)
            {
                case CamazotzMicResult.Ok: return "Microphone works";
                case CamazotzMicResult.Blocked: return "Blocked: open Settings";
                case CamazotzMicResult.Silent: return "No sound heard, try again";
                case CamazotzMicResult.None: return "No microphone found";
                default: return Asking ? "Allow the microphone in the popup." : CamazotzArLogic.MicReason;
            }
        }

        public string ButtonLabel => Testing ? "Listening…" :
            Result == CamazotzMicResult.Untested ? "Test microphone" : "Test microphone again";

        public static string Label(string word) => word == "ok" ? "mic ready" :
            word == "blocked" || word == "none" ? "mic blocked" : "mic not tested";

        /// <summary>The host's word for this seat; null when the host has no microphone check (then nothing is sent).</summary>
        public static string HostWord(JObject snapshot, string playerId)
        {
            if (snapshot?["players"] is JArray players)
                foreach (var player in players)
                    if (player is JObject seat && Text(seat["id"]) == playerId) return Text(seat["micStatus"]);
            return null;
        }

        /// <summary>One line per seat the host publishes a word for.</summary>
        public static string Team(JObject snapshot)
        {
            var seats = new List<string>();
            if (snapshot?["players"] is JArray players)
                foreach (var player in players)
                    if (player is JObject seat && Text(seat["micStatus"]) is string word)
                        seats.Add(Short(Text(seat["name"]) ?? Text(seat["id"])) + ": " + Label(word));
            return string.Join(" · ", seats);
        }

        /// <summary>Who is connected and not ready, for the host's Start. Null when nobody, or this haunt has no check.</summary>
        public static string StartWarning(JObject snapshot)
        {
            var seats = new List<string>();
            if (snapshot?["players"] is JArray players)
                foreach (var player in players)
                    if (player is JObject seat && Text(seat["micStatus"]) is string word && word != "ok" &&
                        seat["connected"]?.Type == JTokenType.Boolean && (bool)seat["connected"])
                        seats.Add(Short(Text(seat["name"]) ?? Text(seat["id"])) + " (" + Label(word) + ")");
            return seats.Count == 0 ? null : "Not ready: " + string.Join(", ", seats);
        }

        private static string Short(string name) =>
            name == null ? "?" : name.Length > 12 ? name.Substring(0, 11) + "…" : name;

        private static string Text(JToken token) => token?.Type == JTokenType.String ? (string)token : null;
    }
}
