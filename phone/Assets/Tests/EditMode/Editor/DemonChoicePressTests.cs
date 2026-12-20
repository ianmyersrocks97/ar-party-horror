using ARPartyHorror.Haunt;
using NUnit.Framework;

public sealed class DemonChoicePressTests
{
    [TestCase(true)]
    [TestCase(false)]
    public void FirstPressOwnsBothButtons(bool signFirst)
    {
        var view = Offer();
        var choice = new DemonBanishLogic.BargainChoicePress();
        choice.Begin(Press(view, signFirst, 7));
        choice.Begin(Press(view, !signFirst, 8));

        choice.Release(!signFirst);
        Assert.IsTrue(choice.IsHeld);
        Assert.IsFalse(choice.TryClick(view, 3, !signFirst, null, false, 8, out _));

        choice.Release(signFirst);
        Assert.IsFalse(choice.TryClick(view, 3, signFirst, null, false, 8, out _));
        Assert.IsTrue(choice.TryClick(view, 3, signFirst, null, false, 7, out string offerId));
        Assert.AreEqual("offer-a", offerId);
        Assert.IsFalse(choice.TryClick(view, 3, signFirst, null, false, 7, out _));
    }

    [Test]
    public void ExitAllowsAFreshDownButDoesNotPromoteTheOtherFinger()
    {
        var view = Offer();
        var choice = new DemonBanishLogic.BargainChoicePress();
        choice.Begin(Press(view, true, 7));
        choice.Begin(Press(view, false, 8));
        // B4HoldButton emits Released on exit and suppresses the owner's click.
        choice.Release(true);
        choice.Release(false);
        Assert.IsFalse(choice.TryClick(view, 3, false, null, false, 8, out _));

        choice.Begin(Press(view, false, 9));
        choice.Release(false);
        Assert.IsTrue(choice.TryClick(view, 3, false, null, false, 9, out _));
    }

    [TestCase("offer-b", "R2", 3)]
    [TestCase("offer-a", "R3", 3)]
    [TestCase("offer-a", "R2", 4)]
    public void SnapshotChangeInvalidatesPressEvenIfOriginalContextReturns(
        string offerId, string phase, int generation)
    {
        var original = Offer();
        var choice = new DemonBanishLogic.BargainChoicePress();
        choice.Begin(Press(original, true, 7));
        choice.Begin(Press(original, false, 8));
        choice.Revalidate(Offer(offerId, phase), generation);
        choice.Revalidate(original, 3);

        choice.Release(true);
        choice.Release(false);
        Assert.IsFalse(choice.TryClick(original, 3, true, null, false, 7, out _));
        Assert.IsFalse(choice.TryClick(original, 3, false, null, false, 8, out _));
    }

    private static DemonBanishView Offer(string offerId = "offer-a", string phase = "R2")
    {
        return new DemonBanishView
        {
            scenarioId = DemonBanishLogic.DemonScenarioId,
            phase = phase,
            bargainOffer = new DemonBargainOffer { offerId = offerId }
        };
    }

    private static DemonBanishLogic.BargainPress Press(DemonBanishView view, bool sign, int pointerId)
    {
        return DemonBanishLogic.BeginBargainPress(view, view.bargainOffer.offerId, null,
            false, sign, 3, pointerId);
    }
}
