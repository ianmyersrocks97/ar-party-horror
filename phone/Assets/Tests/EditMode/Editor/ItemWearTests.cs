using System.Collections.Generic;
using System.IO;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;

public sealed class ItemWearTests
{
    static void Check(string id, Vector4 v)
    {
        Assert.That(v.x, Is.InRange(.55f,1f),id);
        Assert.That(v.y, Is.InRange(0f,7f),id);
        Assert.AreEqual(Mathf.Floor(v.y),v.y,id);
        Assert.That(v.z, Is.InRange(0f,1f),id);
        Assert.That(v.w, Is.InRange(0f,1f),id);
    }

    [Test]
    public void EveryPickupAndPropHasAFinishWithoutWeatheringPeopleOrPets()
    {
        var roster = Things.Roster;
        var clean = new HashSet<string>(roster.heads)
        {
            "merchant", "sleeve", "arm", "puppy", "vet-dog", "zoo-bear",
            "hand-finger", "hand-fist", "hand-grip", "hand-ily", "hand-ok", "hand-peace",
            "hand-rock", "hand-shaka", "hand-thumb"
        };
        foreach (var outfit in roster.beliefs) clean.Add(outfit.slug);
        foreach (var hair in roster.hairs) if (hair.slug != null) clean.Add(hair.slug);
        foreach (string id in clean) Assert.AreEqual(Vector4.zero, ItemWear.For(id), id);

        var unique = new HashSet<string>();
        foreach (var item in roster.items)
        {
            Check(item.slug, ItemWear.For(item.slug));
            Assert.AreEqual(ItemWear.For(item.slug),ItemWear.For(Things.SlugOf(item.id)),item.id);
            unique.Add(item.slug);
        }
        Assert.AreEqual(234,unique.Count);
        foreach (var job in roster.professions)
            if (!clean.Contains(job.slug)) Check(job.slug,ItemWear.For(job.slug));

        // Include props referenced directly by scene code, outside the roster.
        int painted = 0;
        foreach (var path in Directory.GetFiles(Path.Combine(Application.dataPath,"Resources","Things"),"*.fbx"))
        {
            string id = Path.GetFileNameWithoutExtension(path);
            if (clean.Contains(id)) continue;
            Check(id,ItemWear.For(id));
            painted++;
        }
        Assert.AreEqual(342,painted);
        Assert.AreEqual(Vector4.zero,ItemWear.For("not-in-the-catalogue"));
        Assert.AreEqual(Vector4.zero,ItemWear.For(null));
    }

    [Test]
    public void FlagsEmergencySuppliesAndPrintedCluesPreserveTheirColours()
    {
        foreach (string id in new[] {"first-aid-kit", "medic-bag", "red-cap", "ally-ribbon",
            "rainbow-flag", "prayer-flags", "fu-talisman", "air-horn", "battery", "pill-bottle",
            "spray-bottle", "family-photo", "carpenter-hard-hat", "test-tube"})
        {
            var v = ItemWear.For(id);
            Assert.GreaterOrEqual(v.z,.9f,id);
            Assert.LessOrEqual(v.x,.7f,id);
        }
        Assert.AreNotEqual(ItemWear.For("gold-coin").w, ItemWear.For("knife").w);
        Assert.AreEqual(3f, ItemWear.For("wrench").y);
        Assert.AreEqual(4f, ItemWear.For("potion").y);
        Assert.AreEqual(6f, ItemWear.For("notebook").y);
    }

    [Test]
    public void AllBagModelsHaveASeparateFinish()
    {
        var ids = new HashSet<string>();
        foreach (var look in BagKit.Current.insides) ids.Add(look.id);
        foreach (var look in BagKit.Current.handles) ids.Add(look.id);
        Assert.AreEqual(88,ids.Count);
        foreach (var id in ids)
        {
            Check(id,ItemWear.Bag(id));
            Assert.AreEqual(Vector4.zero,ItemWear.For(id));
        }
        Assert.AreEqual(1f,ItemWear.Bag("BH-18").y);
        Assert.AreEqual(3f,ItemWear.Bag("BH-52").y);
        Assert.AreEqual(Vector4.zero,ItemWear.Bag("plain"));
        Assert.AreEqual(Vector4.zero,ItemWear.Bag(null));
    }
}
