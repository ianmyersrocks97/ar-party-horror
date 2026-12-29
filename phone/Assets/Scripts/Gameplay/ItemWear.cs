using System;
using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Stable per-model material settings for the AR renderer and the bag stage.
    /// Components are wear amount, material, colour protection and pattern offset.
    /// Art is keyed by slug so aliases of a pickup keep their finish in every view.</summary>
    public static class ItemWear
    {
        // Numeric values are part of the ItemWear.hlsl contract.
        enum Finish { Stone, Timber, Bone, Metal, Glass, Cloth, Paper, Organic }
        static readonly Dictionary<string, Vector4> Items = new Dictionary<string, Vector4>(StringComparer.Ordinal);
        static readonly Dictionary<string, Vector4> Bags = new Dictionary<string, Vector4>(StringComparer.Ordinal);

        public static Vector4 For(string slug) =>
            slug != null && Items.TryGetValue(slug, out var value) ? value : Vector4.zero;

        public static Vector4 Bag(string id) =>
            id != null && Bags.TryGetValue(id, out var value) ? value : Vector4.zero;

        static void Add(Dictionary<string, Vector4> into, Finish finish, float amount, float protect,
            params string[] groups)
        {
            foreach (string group in groups)
            foreach (string id in group.Split(' '))
            {
                // Deterministic across editor, Android and restarts. Never advance gameplay RNG.
                uint hash = 2166136261u;
                foreach (char c in id) hash = unchecked((hash ^ c) * 16777619u);
                into.Add(id, new Vector4(amount, (float)finish, protect, (hash >> 8) / 16777216f));
            }
        }

        static ItemWear()
        {
            // Explicit allowlist. Heads, player skin, clothing rigs, hair, the merchant
            // and the three animal companions share the renderer but keep their own paint.
            Add(Items, Finish.Stone, 0.96f, 0.50f,
                "baal-altar brick buddha calendar-wheel fossil obsidian-blade pyramid river-stone",
                "rune-stone stonewall-brick sun-stone");
            Add(Items, Finish.Stone, 0.73f, 0.90f,
                "amethyst baal-idol baphomet big-bang comet five-elements ganesh hanuman jade-mask",
                "jade-seal jade-token scarab taiji");
            Add(Items, Finish.Timber, 0.92f, 0.51f,
                "basket briefcase door dreidel gavel handcart-wheel incense-stick kanga root-charm sauna",
                "shop-shelf treasure-chest");
            Add(Items, Finish.Timber, 0.78f, 0.94f,
                "calligraphy-plaque crucifix fake-news-stamp horizon-ruler kitsune-mask red-string-board",
                "safe-space-sign torii");
            Add(Items, Finish.Bone, 0.84f, 0.64f,
                "black-candle bone-dice candle demon-horn dentures dragon-scale goat-horn mary-candle",
                "naga shabbat-candles shofar");
            Add(Items, Finish.Metal, 1.00f, 0.51f,
                "ammo-box anchor arrow-of-rama big-key brass-key bunker-key cathedral-bell chalice",
                "community-key dharma-wheel durga-sword gurdwara-bell incense-burner kara kirpan knife",
                "langar-bowl lockpick mars-sword mechanic-bolt microphone mjolnir profit-scale scimitar",
                "scissors singing-bowl telescope trishul wrench");
            Add(Items, Finish.Metal, 0.76f, 0.86f,
                "airplane ankh arc-triangle athena-owl benedict-medal bitcoin black-helicopter",
                "christopher-medal crescent-lantern deep-state-badge drag-crown equality-ring",
                "eye-of-horus flashlight fog-machine fountain-pen gold-coin golden-calf golden-tower",
                "hamsa hellfire-ember house-pin house-token iching-coins ishtar-star jupiter-eagle",
                "khanda lakshmi-coin leviathan-cross lightning-token mammon-coin menorah mercury-charm",
                "mezuzah odin-eye om-pendant patriot-eagle pawn-watch pentagram pr-plate pride-pin pump",
                "rocket sadaqah-coin scientology-cross sealing-key security-badge star-of-david",
                "stethoscope swamp-bucket tinfoil-hat torah-pointer valkyrie-wing whistle wind-token",
                "zodiac-wheel");
            Add(Items, Finish.Glass, 0.84f, 0.70f,
                "bagua-mirror bourbon calculator clear-bracelet coffee-cup compass crystal-ball decoder",
                "dome-sky dragon-pearl duct-tape e-meter film-camera hidden-camera ice-wall magnifier",
                "meal-prep-box microscope-slide mirror-selfie mirror-shards photo-camera ring-light",
                "scoop shaker stadium-seat tea-cup till-calculator truth-radio walkie-talkie",
                "water-bottle");
            Add(Items, Finish.Glass, 0.65f, 0.99f,
                "air-horn attar battery chemtrail-jar dna-helix first-aid-kit guitar-pick holy-water",
                "honey-jar lifeguard-whistle pharmacy-bottle pill-bottle pink-heart potion spray-bottle",
                "test-tube zamzam");
            Add(Items, Finish.Glass, 0.57f, 0.92f,
                "actor-shades banker-glasses calculator-glasses cat-eye-glasses ceo-shades",
                "consultant-glasses data-glasses designer-glasses entrepreneur-shades",
                "grandfather-glasses insurance-glasses investor-shades librarian-glasses manager-glasses",
                "nonprofit-glasses podcast-glasses professor-glasses retired-teacher-glasses",
                "round-glasses safety-goggles social-glasses teacher-glasses youtuber-glasses");
            Add(Items, Finish.Glass, 0.70f, 0.90f,
                "basement-headset carpenter-hard-hat coder-headphones dj-headphones engineer-helmet",
                "fire-helmet gamer-headset lab-helmet pest-mask roofer-hard-hat stream-headset",
                "teen-headset welding-mask");
            Add(Items, Finish.Cloth, 0.86f, 0.61f,
                "backpack barista-apron butcher-apron camo-cap chalk-hand coin-pouch cushion gym-bag",
                "handbag healing-drum home-apron kesh lifting-belt rope salt-bag straw-hat towel",
                "winged-sandal");
            Add(Items, Finish.Cloth, 0.63f, 0.96f,
                "ally-ribbon america-first-banner army-cap artist-hat athlete-cap black-bow-tie bus-cap",
                "chef-hat confession-stole delivery-cap dreamcatcher fishing-hat flower-clip gris-gris",
                "hijab janitor-cap kachera kippah lab-coat lanyard lawyer-tie mail-cap medic-bag",
                "music-clip nurse-cap pilot-cap police-cap prayer-flags prayer-rug rainbow-flag",
                "rally-flag ranger-hat red-cap retiree-cap sailor-hat sales-bow-tie scapular",
                "sea-org-uniform seva-apron small-influencer-cap sweatband therapy-headband top-hat",
                "trucker-cap turban waiter-bow-tie");
            Add(Items, Finish.Paper, 0.65f, 0.95f,
                "airline-chart birth-chart black-book bridge-chart creed-card dianetics-book",
                "earnings-report equation-notebook family-photo flat-map fu-talisman golden-book",
                "holy-book hr-badge ledger letter name-tag notebook offering-envelope periodic-table",
                "press-notebook retail-tag sermon-booklet snack-pack star-map tarot-card",
                "tattoo-sketchbook tax-document temple-card therapist-notebook ticker-tape",
                "truth-notebook whistleblower-file");
            Add(Items, Finish.Organic, 0.69f, 0.89f,
                "alchemy-pill bodhi-leaf bud-leaf challah communion-wafer crane-feather date",
                "eagle-feather garuda handshake herbal-bundle lotus lotus-mala mala misbaha peach",
                "ramen-cup rosary sage-bundle serpent toast tulsi");

            // The bag catalogue names the handle and lining independently. Their
            // muted finish keeps the smaller coloured pickups easy to distinguish.
            Add(Bags, Finish.Cloth, 0.81f, 0.72f,
                "BH-01 BH-02 BH-03 BH-04 BH-05 BH-06 BH-07 BH-08 BH-09 BH-10 BH-12 BH-13 BH-23 BH-24",
                "BH-26 BH-27 BH-28 BH-29 BH-30 BH-31 BH-32 BH-34 BH-39 BH-40 BH-48 BI-01 BI-02 BI-05",
                "BI-06 BI-08 BI-09 BI-12 BI-13 BI-14 BI-15 BI-16 BI-17 BI-22");
            Add(Bags, Finish.Timber, 0.87f, 0.71f,
                "BH-18 BH-19 BH-20 BH-21 BH-22 BH-45 BH-49 BH-55 BI-07 BI-18 BI-24");
            Add(Bags, Finish.Metal, 0.93f, 0.69f,
                "BH-15 BH-16 BH-17 BH-33 BH-35 BH-36 BH-37 BH-38 BH-43 BH-44 BH-46 BH-50 BH-52 BH-53",
                "BH-54 BH-56 BH-57 BH-58 BH-62 BI-03 BI-04 BI-10 BI-11 BI-23 BI-26");
            Add(Bags, Finish.Glass, 0.64f, 0.95f,
                "BH-11 BH-14 BH-25 BH-41 BH-51 BH-60 BI-21");
            Add(Bags, Finish.Bone, 0.79f, 0.82f,
                "BH-42 BH-47 BH-59");
            Add(Bags, Finish.Paper, 0.65f, 1.00f,
                "BH-61");
            Add(Bags, Finish.Stone, 0.75f, 0.93f,
                "BI-19 BI-20 BI-25");
        }
    }
}
