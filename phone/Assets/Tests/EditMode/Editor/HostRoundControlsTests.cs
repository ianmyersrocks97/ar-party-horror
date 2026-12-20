using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

public sealed class HostRoundControlsTests
{
    [TestCase("LOBBY")]
    [TestCase("PREP")]
    public void APressCannotStartTheReplacementHauntOrFireTwice(string phase)
    {
        var touch = new HostRoundPress();
        var original = Snapshot();
        original.phase = phase;
        original.scenarioId = "H7-03.guardian-wakes";
        var replacement = Snapshot();
        replacement.phase = phase;
        replacement.scenarioId = "H8-03.high-water";
        touch.Begin(4, original, true);
        Assert.That(touch.Release(4, replacement), Is.False);
        replacement.scenarioId = original.scenarioId;
        replacement.hauntRevision++;
        touch.Begin(4, original, true);
        Assert.That(touch.Release(4, replacement), Is.False);
        touch.Begin(4, original, true);
        Assert.That(touch.Release(9, original), Is.False);
        Assert.That(touch.Release(4, original), Is.True);
        Assert.That(touch.Release(4, original), Is.False);
        touch.Begin(4, original, false);
        Assert.That(touch.Release(4, original), Is.False);
        touch.Begin(4, original, true);
        touch.Cancel();
        Assert.That(touch.Release(4, original), Is.False);
    }

    [TestCase("minotaur")]
    [TestCase("H6-01.dracula")]
    [TestCase("H3-01.the-queen")]
    [TestCase("H10-01.talos")]
    [TestCase("H8-01.golem-wipe")]
    [TestCase("H4-03.drowned-seal")]
    [TestCase("H0-03.humming-clown")]
    [TestCase("H6-03.werewolf-restraint")]
    [TestCase("H5-03.cerberus-gate")]
    [TestCase("H9-02.fairy-vote")]
    [TestCase("H5-01.demon-banish")]
    [TestCase("H9-03.troll-toll")]
    [TestCase("H7-03.guardian-wakes")]
    [TestCase("H8-03.high-water")]
    [TestCase("H1-02.lay-them-to-rest")]
    [TestCase("H9-01.name-and-wards")]
    public void LobbyAndPrepExposeTheSameHostFlowAcrossHaunts(string scenarioId)
    {
        MinotaurView view = Snapshot();
        view.scenarioId = scenarioId;
        Assert.That(Resolve(view), Is.EqualTo(HostRoundAction.Begin));

        view.phase = "PREP";
        Assert.That(Resolve(view), Is.EqualTo(HostRoundAction.StartRound));

        view.phase = "R1";
        Assert.That(Resolve(view), Is.EqualTo(HostRoundAction.None));
    }

    [Test]
    public void RequiresJoinedHostAndCurrentMatchingPrivateSnapshot()
    {
        MinotaurView view = Snapshot();
        Assert.That(Resolve(null), Is.EqualTo(HostRoundAction.None));
        Assert.That(Resolve(view, joined: false), Is.EqualTo(HostRoundAction.None));
        Assert.That(Resolve(view, host: false), Is.EqualTo(HostRoundAction.None));
        Assert.That(Resolve(view, joinGeneration: 8), Is.EqualTo(HostRoundAction.None));

        view.hostId = "p2";
        Assert.That(Resolve(view), Is.EqualTo(HostRoundAction.None));

        view.hostId = "p1";
        view.raw["you"] = new JObject { ["id"] = "p2" };
        Assert.That(Resolve(view), Is.EqualTo(HostRoundAction.None));

        view.raw.Remove("you");
        Assert.That(Resolve(view), Is.EqualTo(HostRoundAction.None));
    }

    [Test]
    public void HidesWhileUnfocusedOrStoppedAndUntilTheNewStopGenerationArrives()
    {
        MinotaurView view = Snapshot();
        Assert.That(Resolve(view, focused: false), Is.EqualTo(HostRoundAction.None));
        Assert.That(Resolve(view, visible: false), Is.EqualTo(HostRoundAction.None));
        Assert.That(Resolve(view, paused: true), Is.EqualTo(HostRoundAction.None));
        Assert.That(Resolve(view, stopGeneration: 4), Is.EqualTo(HostRoundAction.None));

        view.hostPaused = true;
        Assert.That(Resolve(view), Is.EqualTo(HostRoundAction.None));
        view.hostPaused = false;
        view.stopped = true;
        Assert.That(Resolve(view), Is.EqualTo(HostRoundAction.None));

        view.stopped = false;
        view.stopGeneration = 4;
        Assert.That(Resolve(view, stopGeneration: 4), Is.EqualTo(HostRoundAction.Begin));
    }

    [Test]
    public void SubmissionRequiresTheDisplayedActionAndBlocksRepeatedOrUnlocalizedTaps()
    {
        const HostRoundAction begin = HostRoundAction.Begin;
        Assert.That(HostRoundControlLogic.CanSubmit(begin, begin, false, false, 10f, 10f), Is.True);
        Assert.That(HostRoundControlLogic.CanSubmit(begin, begin, false, true, 11f, 10f), Is.False);
        Assert.That(HostRoundControlLogic.CanSubmit(begin, begin, false, false, 9.9f, 10f), Is.False);
        Assert.That(HostRoundControlLogic.CanSubmit(begin, begin, true, false, 10f, 10f), Is.False);
        Assert.That(HostRoundControlLogic.CanSubmit(begin, HostRoundAction.StartRound, false, false, 10f, 10f),
            Is.False);
    }

    [Test]
    public void ANewSnapshotKeepsTheSubmissionPendingOnlyInTheSamePhaseScope()
    {
        MinotaurView submitted = Snapshot();
        MinotaurView current = Snapshot();
        Assert.That(HostRoundControlLogic.SamePhaseScope(submitted, current), Is.True);

        current.phase = "PREP";
        Assert.That(HostRoundControlLogic.SamePhaseScope(submitted, current), Is.False);
        current = Snapshot();
        current.hauntRevision++;
        Assert.That(HostRoundControlLogic.SamePhaseScope(submitted, current), Is.False);
        current = Snapshot();
        current.joinGeneration++;
        Assert.That(HostRoundControlLogic.SamePhaseScope(submitted, current), Is.False);
        current = Snapshot();
        current.stopGeneration++;
        Assert.That(HostRoundControlLogic.SamePhaseScope(submitted, current), Is.False);
    }

    [TestCase("NOT_ENOUGH_PLAYERS", "More players must join.")]
    [TestCase("SEATS_NOT_CONNECTED", "Wait for the whole party to reconnect.")]
    [TestCase("NOT_ALL_CONNECTED", "Wait for the whole party to reconnect.")]
    [TestCase("PREP_NOT_READY", "Find the required items to start.")]
    public void EngineErrorsGiveTheHostAnActionableMessage(string code, string text)
    {
        Assert.That(HostRoundControlLogic.FeedbackFor(code), Is.EqualTo(text));
    }

    [TestCase(1080, 1920, 0, 0, 1080, 1920)]
    [TestCase(1080, 2340, 0, 100, 1080, 2100)]
    [TestCase(2340, 1080, 105, 50, 2130, 1030)]
    public void HudFitsTheSafeAreaAndClearsTheLobbyAndRecControls(
        float width, float height, float safeX, float safeY, float safeWidth, float safeHeight)
    {
        var safe = new Rect(safeX, safeY, safeWidth, safeHeight);
        Rect lobby = HostRoundControlLogic.FitHud(HostRoundAction.Begin, safe, width, height);
        Rect prep = HostRoundControlLogic.FitHud(HostRoundAction.StartRound, safe, width, height);
        float scale = Mathf.Sqrt(width / 1080f * (height / 1920f));
        var allStop = new Rect((safe.xMax - 340f * scale) / width, safe.yMin / height,
            340f * scale / width, 160f * scale / height);
        var timecode = new Rect(safe.xMin / width, safe.yMin / height, 460f * scale / width, 90f * scale / height);

        foreach (Rect band in new[] { lobby, prep })
        {
            Assert.That(band.width, Is.GreaterThan(0f));
            Assert.That(band.height, Is.GreaterThan(0f));
            Assert.That(band.xMin, Is.GreaterThanOrEqualTo(safe.xMin / width));
            Assert.That(band.xMax, Is.LessThanOrEqualTo(safe.xMax / width));
            Assert.That(band.yMin, Is.GreaterThanOrEqualTo(safe.yMin / height));
            Assert.That(band.yMax, Is.LessThanOrEqualTo(safe.yMax / height));
            Assert.That(band.Overlaps(allStop), Is.False);
            Assert.That(band.Overlaps(timecode), Is.False);
        }
        Assert.That(lobby.yMax, Is.LessThan(0.16f));
        Assert.That(prep.yMin, Is.GreaterThan(HauntArHudBands.PrivateStripBand.yMax));
        Assert.That(prep.yMax, Is.LessThan(HauntArHudBands.MidBannerBand.yMin));
    }

    private static HostRoundAction Resolve(MinotaurView view, int joinGeneration = 7, int stopGeneration = 3,
        bool joined = true, bool host = true, bool focused = true, bool visible = true, bool paused = false)
    {
        return HostRoundControlLogic.Resolve(view, "p1", joinGeneration, stopGeneration, joined, host, focused, visible, paused);
    }

    private static MinotaurView Snapshot()
    {
        return new MinotaurView
        {
            phase = "LOBBY",
            hostId = "p1",
            joinGeneration = 7,
            stopGeneration = 3,
            hauntRevision = 2,
            raw = new JObject { ["you"] = new JObject { ["id"] = "p1" } },
        };
    }
}
