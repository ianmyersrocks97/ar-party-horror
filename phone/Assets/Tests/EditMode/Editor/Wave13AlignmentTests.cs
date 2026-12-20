using ARPartyHorror;
using ARPartyHorror.Haunt;
using NUnit.Framework;

public sealed class Wave13AlignmentTests
{
    [TestCase("new", "old", "old", false)]
    [TestCase("new", "new", "old", false)]
    [TestCase("new", "old", "new", false)]
    [TestCase(null, null, null, false)]
    [TestCase("", "", "", false)]
    [TestCase("new", "NEW", "new", false)]
    [TestCase("new", "new", "new", true)]
    [TestCase("new", "new", null, true)]
    public void ActionsRequireTheSameFrameAsThePoseStream(string package, string location, string tracker, bool matches)
    {
        Assert.That(RoomLocationPoseSource.FrameIdsMatch(package, location, tracker), Is.EqualTo(matches));
    }

    [TestCase(0.94f)]
    [TestCase(0.91f)]
    [TestCase(0.97f)]
    public void PregameGuidanceUsesFreeSpaceBelowTheNotch(float safeTop)
    {
        var banner = HauntArHudBands.ResolveWave13Banner(safeTop, false, false);
        Assert.That(banner.visible, Is.True);
        Assert.That(banner.yMin, Is.EqualTo(HauntArHudBands.MidBannerBand.yMin));
        foreach (var occupied in HauntArHudBands.OccupiedByOthers(0f, safeTop, false))
            Assert.That(banner.Intersects(occupied), Is.False);
        Assert.That(HauntArHudBands.ResolveWave13Banner(safeTop, true, false).visible, Is.False);
        Assert.That(HauntArHudBands.ResolveWave13Banner(safeTop, false, true).visible, Is.False);
        Assert.That(HauntArHudBands.ResolveBanner(safeTop, false, true).visible, Is.False);
    }
}
