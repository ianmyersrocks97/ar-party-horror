using System.Collections.Generic;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;

public sealed class BadgeTests
{
    [Test]
    public void TheBadgeSwingsAndComesToRestWhereGravityPoints()
    {
        var sway = new BadgeSway();
        float most = 0f;
        for (int i = 0; i < 120; i++) { sway.Step(1f / 60f, 0.3f); most = Mathf.Max(most, sway.at[2]); }
        Assert.That(most, Is.InRange(0.36f, 0.8f), "it overshoots like something hanging");
        for (int i = 0; i < 1200; i++) sway.Step(1f / 60f, 0.3f);
        foreach (float a in sway.at) Assert.That(a, Is.EqualTo(0.3f).Within(0.003f));
        sway.Step(5f, 50f); // a stall or a nonsense reading never throws it off the hook
        foreach (float a in sway.at) Assert.That(Mathf.Abs(a), Is.LessThanOrEqualTo(0.9f));
    }

    [Test]
    public void LeaningThePhoneAndSwipingAreReadTheRightWay()
    {
        Assert.That(BadgeSway.Lean(new Vector3(0f, -1f, 0f)).magnitude, Is.LessThan(0.001f), "held upright");
        Assert.That(BadgeSway.Lean(new Vector3(0.5f, -0.8f, 0f)).x, Is.GreaterThan(0.4f), "right side down swings right");
        Assert.That(BadgeSway.Lean(new Vector3(0f, -0.7f, -0.7f)).y, Is.GreaterThan(0.7f), "lying on its back");
        Assert.That(BadgeSway.IsSwipe(new Vector2(0.1f, 0.01f), 0.2f), Is.True);
        Assert.That(BadgeSway.IsSwipe(new Vector2(0.1f, 0.01f), 0.8f), Is.False, "a slow pull only swings it");
        Assert.That(BadgeSway.IsSwipe(new Vector2(0.06f, 0.2f), 0.2f), Is.False, "up and down");
    }

    [Test]
    public void EveryPartOfTheCardChangesWhatIsPrintedThere()
    {
        var want = new Dictionary<Vector2, BadgeEditor.Part>
        {
            { new Vector2(750f, 900f), BadgeEditor.Part.Head }, { new Vector2(750f, 1380f), BadgeEditor.Part.Head }, { new Vector2(750f, 1455f), BadgeEditor.Part.Profession },
            { new Vector2(750f, 1530f), BadgeEditor.Part.Belief }, { new Vector2(316f, 1700f), BadgeEditor.Part.HairColor }, { new Vector2(605f, 1700f), BadgeEditor.Part.Skin },
            { new Vector2(895f, 1700f), BadgeEditor.Part.Head }, { new Vector2(1183f, 1700f), BadgeEditor.Part.Hair }, { new Vector2(750f, 290f), BadgeEditor.Part.Clip },
        };
        foreach (var w in want) Assert.That(BadgeEditor.PartAt(w.Key), Is.EqualTo(w.Value), w.Key.ToString());
        Assert.That(BadgeEditor.PartAt(new Vector2(750f, 2000f)), Is.Null, "the barcode");
    }

    [Test]
    public void EveryBeliefItemHasItsSentenceAndEveryPageTurnsRound()
    {
        var known = new HashSet<string>();
        foreach (var item in BadgePrint.Items) { known.Add(item.id); Assert.That(item.text.Length, Is.InRange(12, 200), item.id); Assert.That(item.does.Length, Is.InRange(12, 120), item.id); }
        foreach (var item in Things.Roster.items) if (!string.IsNullOrEmpty(item.belief)) Assert.That(known, Does.Contain(item.id), item.name);
        int shown = 0;
        foreach (var belief in Things.Roster.beliefs)
        {
            int page = 0;
            BadgePrint.PageOf(belief.id, ref page, out int pages);
            for (int i = 0; i < pages; i++) { page = i; shown += BadgePrint.PageOf(belief.id, ref page, out _).Count; }
            page = pages;
            BadgePrint.PageOf(belief.id, ref page, out _);
            Assert.That(page, Is.Zero, belief.name);
        }
        Assert.That(shown, Is.EqualTo(known.Count));
    }

    [Test]
    public void AllThirtyCarabinersAreRealMeshesThatHangFromTheirTop()
    {
        Assert.That(BadgeStage.Clips.Length, Is.EqualTo(BadgeStage.ClipCount));
        for (int i = 0; i < BadgeStage.ClipCount; i++)
        {
            string name = BadgeStage.Clips[i].name;
            Assert.That(Resources.Load<Texture2D>("Badge/clip-" + (i + 1).ToString("00")), Is.Not.Null, name);
            Mesh[] parts = BadgeStage.Load(i);
            Bounds all = parts[0].bounds;
            foreach (Mesh m in parts) { all.Encapsulate(m.bounds); Assert.That(m.vertexCount, Is.GreaterThan(1500), name); }
            Assert.That(all.size.z, Is.GreaterThan(0.15f), name + " has depth");
            Assert.That(all.max.y, Is.InRange(0f, 1.6f), name); // the cord sits just under its highest edge
            Assert.That(all.min.y, Is.LessThan(-3f), name);
            foreach (Mesh m in parts) Object.DestroyImmediate(m);
        }
    }

    [Test]
    public void TheFormHasItsPaperPenAndTypeAndCleansUpAfterItself()
    {
        foreach (string art in new[] { "paper", "tear", "pen", "box", "check", "tick", "ring", "next", "skip", "rule", "stamp" }) Assert.That(Resources.Load<Texture2D>("Form/" + art), Is.Not.Null, art);
        foreach (string font in new[] { "Handwriting", "Typewriter" }) Assert.That(Resources.Load<Font>("Form/" + font), Is.Not.Null, font);
        var root = new GameObject("root", typeof(RectTransform));
        var form = root.AddComponent<BadgeEditor>();
        form.Build(root.transform);
        Assert.That(form.IsOpen, Is.False);
        form.Shut();
        Assert.That(RecHudOverlay.FormOpen, Is.False, "the camera readings come back");
        Object.DestroyImmediate(root);
    }
}
