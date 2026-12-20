using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;

// Uses the same parsers and command builders as the app without a graphics device.
internal static class Wire
{
    static int seq;
    static void Check(bool ok, string idea)
    {
        if (!ok) throw new InvalidDataException("Frame " + seq + " - " + idea);
    }

    static int Main(string[] args)
    {
        if (args.Length != 1) throw new ArgumentException("Expected one test snapshot file.");
        int wipes = 0, taps = 0, holds = 0, starts = 0, warnings = 0;
        var phases = new Dictionary<string, HashSet<string>>();
        var counts = new Dictionary<string, int>();
        foreach (string row in File.ReadLines(args[0]))
        {
            seq++;
            var raw = JObject.Parse(row);
            Check((string)raw["type"] == "snapshot" && raw["you"] is JObject, "expected a seated snapshot");
            var shared = MinotaurClient.ParseSnapshot(raw, 13, 0);
            var sid = (string)raw["scenarioId"];
            var who = (string)raw["you"]["id"];
            var node = (string)raw["you"]["nodeId"];
            var phase = (string)raw["haunt"]["phase"];
            var channel = (string)raw.SelectToken("you.hold.id");
            var generation = (int)raw["stopGeneration"];
            if (!counts.ContainsKey(sid)) { counts[sid] = 0; phases[sid] = new HashSet<string>(); }
            counts[sid]++;
            phases[sid].Add(phase);
            Check(raw["players"].All(p => p["trackingState"] == null), "unexpected public tracking");
            Check(shared.phase == phase && shared.myNodeId == node && shared.scenarioId == sid && shared.IsWave13Haunt, "routing");
            Check(shared.stopGeneration == generation && shared.hauntRevision > 0, "stop generation");
            Check(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(shared), "Minotaur-only visuals");
            var guard = GuardianWakesLogic.Parse(raw);
            var flood = FloodArLogic.Parse(raw, who, true);
            var brute = BruteLogic.Parse(raw, who, true);
            var sage = SageArLogic.Parse(raw, who, true);
            Check(new[] { guard.active, flood.isFlood, brute.IsBrute, sage.IsSage }.Count(x => x) == 1, "ambiguous or missing route");
            var host = shared.hostId == who;
            var start = HostRoundControlLogic.Resolve(shared, who, 13, generation, true, host, true, true, false);
            if (host && !shared.hostPaused && !shared.stopped && (phase == "LOBBY" || phase == "PREP"))
            {
                starts++;
                Check(start == (phase == "LOBBY" ? HostRoundAction.Begin : HostRoundAction.StartRound), "host cannot start");
            }
            else Check(start == HostRoundAction.None, "invalid host controls");
            if (channel != null) holds++;
            if (guard.active)
            {
                Check(guard.phase == phase && guard.playerId == who && guard.nodeId == node && guard.generation == generation && guard.hold?.id == channel, "Guardian private view");
                if (phase == "R3" && guard.fallen && !guard.wiping && guard.strikerId != who && node == "mouth" &&
                    !shared.hostPaused && guard.windowMs > guard.wipeMs && guard.hold == null && guard.nameSpoken)
                {
                    Check(GuardianWakesLogic.CanWipe(guard, 0), "multiplayer Wiper incorrectly disabled");
                    Check(GuardianWakesLogic.Actions(guard, 0).Any(a => a.verb == "beginWipe"), "Wipe input missing");
                    wipes++;
                }
            }
            else if (flood.isFlood)
            {
                Check(flood.phase == phase && flood.playerId == who && flood.nodeId == node && flood.generation == generation && flood.holdId == channel, "Flood private view");
                if (flood.warning != null)
                {
                    Check(raw.SelectToken("you.warning") is JObject, "warning derived from another seat");
                    warnings++;
                }
            }
            else if (brute.IsBrute)
            {
                Check(brute.HasSeat && brute.Phase == phase && brute.MyId == who && brute.MyNode == node && brute.StopGeneration == generation && brute.HoldId == channel, "Brute private view");
            }
            else
            {
                Check(sage.phase == phase && sage.playerId == who && sage.nodeId == node && sage.generation == generation && sage.holdId == channel, "Sage private view");
                var cmd = SageArLogic.Fragment(sage, false);
                if (cmd.action == SageAction.SpeakFragment)
                {
                    var wire = cmd.ToWire();
                    Check(raw.SelectToken("you.fragment") is JObject && wire.Count == 3 && (int)wire["fragmentIndex"] == (int)raw.SelectToken("you.fragment.index") &&
                        (string)wire["attemptId"] == (string)raw.SelectToken("haunt.name.attemptId"), "incorrect authorized fragment tap");
                    taps++;
                }
            }
        }
        foreach (var id in counts.Keys)
        {
            Console.WriteLine("{0} {1} frames through {2}", id, counts[id], string.Join(", ", phases[id]));
            Check(phases[id].IsSupersetOf(new[] { "LOBBY", "PREP", "R1", "BREATHER_1", "R2", "BREATHER_2", "R3", "COMPLETE" }), "incomplete campaign");
        }
        Check(wipes > 0 && taps > 0 && starts > 0 && holds > 0, "missing critical actions");
        Check(counts.Count == 4 && warnings > 0, "missing warnings or campaign");
        Console.WriteLine("PASS {0} snapshots, {1} Wipe affordances, {2} fragment taps, {3} hold frames, {4} host controls, {5} Flood warnings", seq, wipes, taps, holds, starts, warnings);
        return 0;
    }
}
