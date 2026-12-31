using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt.Bodycam
{
    /// <summary>
    /// The look of HAUNT: world, monsters, props, hit reaction and HUD, each chosen on its own. Goes beside BodycamDarknessSettings.cs in
    /// Scripts/Rendering/Core, with presets.json at Resources/HauntStyles/presets.json. Nothing chosen means today's look.
    ///
    /// <see cref="Current"/> is what is shown. In KidMode it is always the kid-safe version of what was chosen, whoever chose it and
    /// however it was put together. A monster takes its look when it is built, so whoever owns monsters rebuilds them on <see cref="Changed"/>.
    /// A new look comes in behind two waves that grow out of the middle of the screen, the first drawn like the old style and the second like
    /// the new one: see <see cref="TriggerRipple"/>.
    /// </summary>
    public static class HauntStyle
    {
        /// <summary>Every monster engine of the manifest and its shader. validate-manifests.mjs checks this table against the .shader files.</summary>
        public static readonly IReadOnlyDictionary<string, string> MonsterShaders = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["haunt_default"] = "Hidden/Haunt/Monster",
            ["cel_ferrofluid"] = "Hidden/Haunt/MonsterCelFerro",
            ["crt_mercury"] = "Hidden/Haunt/MonsterCrtMercury",
            ["bayer_halftone"] = "Hidden/Haunt/MonsterBayerAscii",
            ["origami_facet"] = "Hidden/Haunt/MonsterOrigami",
            ["ps1_retro"] = "Hidden/Haunt/MonsterPS1",
            ["toy_block"] = "Hidden/Haunt/MonsterToyBlock",
            ["clay_felt"] = "Hidden/Haunt/MonsterClayFelt",
            ["depth_pixel"] = "Hidden/Haunt/MonsterDepthPixel",
            ["ascii_wireframe"] = "Hidden/Haunt/MonsterBayerAscii",
            ["ascii_ferrofluid"] = "Hidden/Haunt/MonsterBayerAscii",
            ["watercolor_wash"] = "Hidden/Haunt/MonsterWatercolor",
            ["ink_crosshatch"] = "Hidden/Haunt/MonsterInkHatch",
            ["gouache_painterly"] = "Hidden/Haunt/MonsterGouache",
            ["knit_triplanar"] = "Hidden/Haunt/MonsterKnit",
        };

        /// <summary>_HauntWorldMode of HauntWorldRestyle.hlsl.</summary>
        public static readonly IReadOnlyDictionary<string, int> WorldModes = new Dictionary<string, int>(StringComparer.Ordinal)
        {
            ["real_room_clean"] = 0, ["toybox_clean"] = 0, ["stopmotion_clean"] = 0, ["bodycam_dark"] = 1, ["cel_poster"] = 2, ["cel_toybox"] = 3,
            ["crt_phosphor"] = 4, ["bayer_crt"] = 5, ["torn_paper"] = 6, ["ps1_bodycam"] = 7, ["depth_pixel_world"] = 8, ["ascii_matrix"] = 9,
            ["watercolor_storybook"] = 10, ["ink_crosshatch"] = 11, ["gouache_oil"] = 12, ["knit_tactile"] = 13,
        };

        /// <summary>_HauntPropMode of HauntPropRestyle.hlsl.</summary>
        public static readonly IReadOnlyDictionary<string, int> PropModes = new Dictionary<string, int>(StringComparer.Ordinal)
        {
            ["haunt_default"] = 0, ["cel_matte"] = 1, ["crt_glass"] = 2, ["bayer_halftone"] = 3, ["papercraft"] = 4, ["ps1_retro"] = 5, ["toy_block"] = 6,
            ["clay"] = 7, ["depth_pixel"] = 8, ["ascii"] = 9, ["watercolor"] = 10, ["ink_crosshatch"] = 11, ["gouache"] = 12, ["knit_wrap"] = 13,
        };

        /// <summary>
        /// How the wave of each world, monster and prop engine is drawn: the MOTIF_ numbers of HauntPatterns.hlsl. The same one when the style
        /// comes and when it leaves.
        /// </summary>
        public static readonly IReadOnlyDictionary<string, int> RippleMotifs = new Dictionary<string, int>(StringComparer.Ordinal)
        {
            ["real_room_clean"] = 0, ["bodycam_dark"] = 0, ["haunt_default"] = 0,
            ["cel_poster"] = 1, ["cel_ferrofluid"] = 1, ["cel_matte"] = 1,
            ["crt_phosphor"] = 2, ["crt_mercury"] = 2, ["crt_glass"] = 2,
            ["bayer_crt"] = 3, ["bayer_halftone"] = 3,
            ["torn_paper"] = 4, ["origami_facet"] = 4, ["papercraft"] = 4,
            ["ps1_bodycam"] = 5, ["ps1_retro"] = 5,
            ["cel_toybox"] = 6, ["toybox_clean"] = 6, ["toy_block"] = 6,
            ["stopmotion_clean"] = 7, ["clay_felt"] = 7, ["clay"] = 7,
            ["depth_pixel_world"] = 8, ["depth_pixel"] = 8,
            ["ascii_matrix"] = 9, ["ascii_wireframe"] = 9, ["ascii_ferrofluid"] = 9, ["ascii"] = 9,
            ["watercolor_storybook"] = 10, ["watercolor_wash"] = 10, ["watercolor"] = 10,
            ["ink_crosshatch"] = 11,
            ["gouache_oil"] = 12, ["gouache_painterly"] = 12, ["gouache"] = 12,
            ["knit_tactile"] = 13, ["knit_triplanar"] = 13, ["knit_wrap"] = 13,
        };

        /// <summary>Hit reactions, and whether children may see them.</summary>
        public static readonly IReadOnlyDictionary<string, bool> Hits = new Dictionary<string, bool>(StringComparer.Ordinal)
        {
            ["none"] = true, ["block_pop"] = true, ["yarn_puff"] = true, ["paper_confetti"] = true, ["sparkle_poof"] = true, ["watercolor_bloom"] = true,
            ["gore_default"] = false, ["pixel_shatter"] = false, ["ink_splash"] = false, ["wire_fray"] = false, ["glyph_scatter"] = false,
            ["ferro_splat"] = false, ["mercury_beads"] = false, ["gel_burst"] = false, ["paint_dab"] = false,
        };

        private static readonly string[] EyeStyles = { "glow", "button_stitch", "toy_peg", "painted_cartoon" };
        private static readonly string[] Finishes = { "painted_wood", "matte_foam", "satin_plastic" };
        private static readonly string[] Stitches = { "stockinette", "ribbing", "cable" };
        private static readonly JArray Nursery = new JArray("#D98F86", "#E3B866", "#8FB58A", "#86AFC9", "#B59BC9", "#E8DCC4");

        private static JArray presets;
        private static JObject recipes, chosen;
        private static JToken today;          // the bodycam settings the app had before any style
        private static bool kidWas, kidWasSent;
        private static float styleAge;

        /// <summary>The manifest that is shown, already made kid-safe in KidMode. Null: today's look. Do not change it.</summary>
        public static JObject Current { get; private set; }
        /// <summary>The look changed: build monsters again and recolour the HUD.</summary>
        public static event Action Changed;
        /// <summary>ALL-STOP or host pause, from <see cref="Tick"/>. Debris stands still too.</summary>
        public static bool Paused { get; private set; }
        /// <summary>The phone is hot (TvThermalBudget.DirectorTier below 2): no felt fuzz and no debris.</summary>
        public static bool LowPower;

        private static bool Kid => BodycamDarknessSettings.KidMode;

        // ---------------------------------------------------------------- choosing

        /// <summary>Reads another catalogue. The app does not need this: presets.json is read by itself. For tests and tools.</summary>
        public static void Load(string presetsJson)
        {
            var file = JObject.Parse(presetsJson);
            presets = (JArray)file["presets"];
            recipes = file["recipes"] as JObject ?? new JObject();
        }

        private static bool Ready()
        {
            if (presets != null) return true;
            var text = Resources.Load<TextAsset>("HauntStyles/presets");
            if (text == null) { Debug.LogWarning("[HauntStyle] Resources/HauntStyles/presets.json is not in this build"); return false; }
            Load(text.text);
            return true;
        }

        public static IEnumerable<string> PresetIds(bool kidMode)
        {
            if (!Ready()) yield break;
            foreach (JToken p in presets) if (!kidMode || (bool)p["kidSafe"]) yield return (string)p["presetId"];
        }

        /// <summary>A whole preset, or null for today's look. False, and nothing changes, when it is unknown or not for children in KidMode.</summary>
        public static bool Use(string presetId)
        {
            if (string.IsNullOrEmpty(presetId)) { chosen = null; Apply(); return true; }
            if (!Ready()) return false;
            foreach (JToken p in presets)
            {
                if ((string)p["presetId"] != presetId) continue;
                if (Kid && !(bool)p["kidSafe"]) return Refuse(presetId + " is not for KidMode");
                chosen = (JObject)p.DeepClone();
                Apply();
                return true;
            }
            return Refuse("there is no preset " + presetId);
        }

        public static bool SetWorldStyle(string engine) => Set("worldStyle", "engine", engine);
        public static bool SetMonsterStyle(string engine) => Set("monsterStyle", "engine", engine);
        public static bool SetPropStyle(string engine) => Set("propStyle", "engine", engine);
        public static bool SetHudSkin(string skinId) => Set("hudTokens", "skinId", skinId);
        public static bool SetHitReaction(string hit)
        {
            if (hit == null || !Hits.TryGetValue(hit, out bool forKids)) return Refuse("there is no hit reaction " + hit);
            if (Kid && !forKids) return Refuse(hit + " is not for KidMode");
            if (!Ready()) return false;
            JObject m = Mixed(forKids);
            m["hitReaction"] = hit;
            chosen = m;
            Apply();
            return true;
        }

        /// <summary>Five parts from five presets of one audience. KidMode wins over <paramref name="kidMode"/>.</summary>
        public static bool Randomize(bool kidMode)
        {
            kidMode |= Kid;
            if (!Ready()) return false;
            var from = new List<JToken>();
            foreach (JToken p in presets) if ((bool)p["kidSafe"] == kidMode) from.Add(p);
            if (from.Count == 0) return false;
            JToken Any() => from[UnityEngine.Random.Range(0, from.Count)];
            var m = (JObject)Any().DeepClone();   // its world and its safety limits stay together
            foreach (string part in new[] { "monsterStyle", "propStyle", "hitReaction", "hudTokens" }) m[part] = Any()[part].DeepClone();
            chosen = Named(m, kidMode);
            Apply();
            return true;
        }

        private static bool Refuse(string why) { Debug.LogWarning("[HauntStyle] " + why); return false; }

        private static bool Set(string part, string field, string name)
        {
            if (!Ready()) return false;
            bool kid = Kid || chosen != null && (bool)chosen["kidSafe"];
            JToken found = null, source = null;
            // The version made for this audience first, then the other one, then engines no preset leads with.
            for (int pass = 0; pass < 2 && found == null; pass++)
                foreach (JToken p in presets)
                    if ((string)p[part]?[field] == name && (bool)p["kidSafe"] == (kid == (pass == 0))) { found = p[part]; source = p; break; }
            if (found == null && recipes[part] is JArray more)
                foreach (JToken r in more) if ((string)r[field] == name) { found = r; break; }
            if (found == null) return Refuse("there is no " + part + " " + name);

            JObject m = Mixed(part == "hudTokens" || part == "propStyle" || source != null && (bool)source["kidSafe"]);
            m[part] = found.DeepClone();
            if (part == "worldStyle" && source != null) m["safetyGuardrails"]["walkFloor"] = source["safetyGuardrails"]["walkFloor"];   // it was tuned for this world
            chosen = m;
            Apply();
            return true;
        }

        // What is chosen now, ready to have one part changed. It stays a kid look only while every part is one.
        private static JObject Mixed(bool partForKids)
        {
            JObject m = (JObject)chosen?.DeepClone() ?? Today();
            return Named(m, (bool)m["kidSafe"] && partForKids);
        }

        private static JObject Named(JObject m, bool kid)
        {
            m["kidSafe"] = kid;
            m["presetId"] = kid ? "kid_custom" : "horror_custom";
            m["displayName"] = "Mixed look";
            m["description"] = "Parts chosen one by one in the game.";
            m.Remove("pantheonBridge");
            return m;
        }

        // Today's look written as a manifest, so that one part of it can be changed.
        private static JObject Today()
        {
            JObject m = null;
            foreach (JToken p in presets)
                if ((string)p["worldStyle"]["engine"] == "bodycam_dark" && (string)p["propStyle"]["engine"] == "haunt_default") m = (JObject)p.DeepClone();
            if (m == null) throw new InvalidOperationException("presets.json has no preset with the plain bodycam world and plain props");
            m["worldStyle"]["bodycam"] = Bodycam();
            m["monsterStyle"] = recipes["monsterStyle"][0].DeepClone();
            m["hitReaction"] = "gore_default";
            m["safetyGuardrails"]["goreScale"] = 1;
            return m;
        }

        // ---------------------------------------------------------------- KidMode

        private static float Num(JToken t, float or = 0f) => t == null || t.Type == JTokenType.Null ? or : (float)t;
        private static void AtMost(JToken block, string field, float most) { if (block?[field] != null && Num(block[field]) > most) block[field] = most; }

        /// <summary>The same look with everything a child should not see taken out. The rules are those of the schema's kidSafe branch.</summary>
        public static JObject KidSafe(JObject manifest)
        {
            var m = (JObject)manifest.DeepClone();
            if (!((string)m["presetId"]).StartsWith("kid_", StringComparison.Ordinal)) Named(m, true);
            JToken world = m["worldStyle"], cam = world["bodycam"], monster = m["monsterStyle"], safe = m["safetyGuardrails"];
            AtMost(world, "stylizeStrength", 0.6f);
            AtMost(cam, "grainStrength", 0.045f);
            foreach (string off in new[] { "scanlineStrength", "macroblockStrength", "trackingBandStrength" }) cam[off] = 0;
            AtMost(world["quantize"], "pixelScale", 2);

            if ((string)monster["engine"] == "haunt_default" && Ready())   // today's shader has no toy eyes
                foreach (JToken p in presets)
                    if ((bool)p["kidSafe"] && (string)p["monsterStyle"]["engine"] == "knit_triplanar") { m["monsterStyle"] = monster = p["monsterStyle"].DeepClone(); break; }
            if ((string)monster["eyeStyle"] == "glow") monster["eyeStyle"] = "painted_cartoon";
            var dye = monster["skinDye"] as JObject;
            if (dye == null) monster["skinDye"] = dye = new JObject { ["palette"] = Nursery.DeepClone() };
            dye["strength"] = 1;
            if (monster["knit"] != null) { monster["knit"]["dampness"] = 0; monster["knit"]["exposedWire"] = false; }
            if (monster["clayFelt"]?["wireSkin"] != null) monster["clayFelt"]["wireSkin"] = 0;
            if (monster["crtMercury"] != null) monster["crtMercury"]["lineStrength"] = 0;
            AtMost(monster["cel"], "spikeHeightM", 0.03f);
            AtMost(monster["asciiFerrofluid"], "spikeHeightM", 0.03f);
            AtMost(monster["depthPixel"], "fringe", 0.08f);

            if (!Hits.TryGetValue((string)m["hitReaction"], out bool forKids) || !forKids) m["hitReaction"] = "sparkle_poof";
            safe["goreScale"] = 0;
            safe["walkFloor"] = Mathf.Max(Num(safe["walkFloor"]), 0.40f);
            return m;
        }

        // ---------------------------------------------------------------- the picture of the room

        private static readonly int KidId = Shader.PropertyToID("_HauntKidMode"), AgeId = Shader.PropertyToID("_HauntStyleAge"),
            WorldModeId = Shader.PropertyToID("_HauntWorldMode"), WorldMixId = Shader.PropertyToID("_HauntWorldMix"),
            WorldFloorId = Shader.PropertyToID("_HauntWorldFloor"), WorldLookId = Shader.PropertyToID("_HauntWorldLook"),
            WorldQuantId = Shader.PropertyToID("_HauntWorldQuant"), PropModeId = Shader.PropertyToID("_HauntPropMode"),
            PropMixId = Shader.PropertyToID("_HauntPropMix");

        // ---------------------------------------------------------------- the two waves that bring a new look

        // WaveGap: how far the second wave is behind the first. Lengths are in short sides of the screen.
        private const float RippleSeconds = 1.6f, RingHalf = 0.055f, WaveGap = 0.18f;
        private static readonly int RippleId = Shader.PropertyToID("_HauntRipple"), OlderRippleId = Shader.PropertyToID("_HauntRippleOlder"),
            RippleColorId = Shader.PropertyToID("_HauntRippleColor"), RippleMotifsId = Shader.PropertyToID("_HauntRippleMotifs"), PrevWorldModeId = Shader.PropertyToID("_HauntPrevWorldMode"),
            PrevWorldMixId = Shader.PropertyToID("_HauntPrevWorldMix"), PrevWorldLookId = Shader.PropertyToID("_HauntPrevWorldLook"),
            PrevWorldQuantId = Shader.PropertyToID("_HauntPrevWorldQuant"), PrevPropModeId = Shader.PropertyToID("_HauntPrevPropMode"),
            PrevPropMixId = Shader.PropertyToID("_HauntPrevPropMix"), PrevLightId = Shader.PropertyToID("_HauntPrevLight"),
            PrevTintId = Shader.PropertyToID("_HauntPrevTint"), PrevGradeId = Shader.PropertyToID("_HauntPrevGrade"),
            OlderWorldId = Shader.PropertyToID("_HauntOlderWorld"), OlderWorldLookId = Shader.PropertyToID("_HauntOlderWorldLook"),
            OlderWorldQuantId = Shader.PropertyToID("_HauntOlderWorldQuant"), OlderPropId = Shader.PropertyToID("_HauntOlderProp"),
            OlderLightId = Shader.PropertyToID("_HauntOlderLight"), OlderTintId = Shader.PropertyToID("_HauntOlderTint"),
            OlderGradeId = Shader.PropertyToID("_HauntOlderGrade");

        /// <summary>What the shaders need to draw one look of the room and the props.</summary>
        private struct Shown { public float world, worldMix, prop, propMix; public Vector4 look, quant, light, grade; public Color tint; }

        // shown is behind the second wave, before is outside the first one. older: outside the pair before, while two pairs are under way.
        private static Shown shown, before, older;
        private static Vector4 motifs;   // _HauntRippleMotifs. x: new   y: old   z, w: old and new of the older pair
        private static float rippleTime = RippleSeconds, olderTime = RippleSeconds;
        private static bool shownKid;

        /// <summary>A new look is still spreading over the screen. It stands still at ALL-STOP.</summary>
        public static bool IsRippling => rippleTime < RippleSeconds;
        /// <summary>How far the waves have come, 0 in the middle to 1 when they are off the screen or there are none.</summary>
        public static float RippleProgress => Eased(rippleTime);

        private static float Eased(float seconds) => seconds >= RippleSeconds ? 1f : 1f - Mathf.Pow(1f - seconds / RippleSeconds, 2.2f);

        // The first wave. It starts just under nothing, so the soft edge is not there yet, and ends when all of it has left the farthest corner.
        private static float RippleOuter(float seconds)
        {
            float longSide = Mathf.Max(Mathf.Max(Screen.width, Screen.height) / (float)Mathf.Max(1, Mathf.Min(Screen.width, Screen.height)), 2f);
            return Mathf.Lerp(-0.035f, 0.5f * Mathf.Sqrt(1f + longSide * longSide) + RingHalf * 2.6f, Eased(seconds));
        }

        // The second wave. It keeps its distance across the screen and closes up at the very end, so both are gone at the same moment.
        private static float RippleInner(float seconds) => RippleOuter(seconds) - WaveGap * (1f - Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.8f, 1f, Eased(seconds))));

        /// <summary>True when the second wave has passed this place in the room, or there is none. Monsters change then.</summary>
        public static bool RippleReached(Camera eye, Vector3 at)
        {
            if (!IsRippling || eye == null) return true;
            Vector3 v = eye.WorldToViewportPoint(at);
            if (v.z <= 0f) return true;   // behind the player
            float w = eye.pixelWidth, h = eye.pixelHeight;
            return new Vector2((v.x - 0.5f) * w, (v.y - 0.5f) * h).magnitude <= RippleInner(rippleTime) * Mathf.Min(w, h);
        }

        /// <summary>Sends the two waves over the look that is shown now. A new look does this by itself.</summary>
        public static void TriggerRipple() => Ripple(Lit(shown), MotifsOf(Current, Current));

        /// <summary>Ends the change at once: the new look is everywhere. For tests, and for people who want less motion.</summary>
        public static void SnapRipple()
        {
            rippleTime = olderTime = RippleSeconds;
            SendRipple();
        }

        // ponytail: two pairs at once. A third change inside about half a second lets go of the outermost one, which has the least screen left.
        private static void Ripple(Shown from, Vector2 newAndOld)
        {
            olderTime = rippleTime;
            older = before;
            before = from;
            motifs = new Vector4(newAndOld.x, newAndOld.y, motifs.y, motifs.x);   // the older pair goes on as it was drawn until now
            rippleTime = 0f;
            SendRipple();
        }

        // The first part whose motif differs draws the waves (world, then monsters, then props), so clean-room presets with distinct
        // monsters still ripple in their monster motifs. Falls back to the changed engine or setting. x: new look   y: old look
        private static Vector2 MotifsOf(JObject was, JObject now)
        {
            string set = null;
            foreach (string part in new[] { "worldStyle", "monsterStyle", "propStyle" })
            {
                string plain = part == "worldStyle" ? "bodycam_dark" : "haunt_default";   // today's look
                string a = (string)was?[part]?["engine"] ?? plain, b = (string)now?[part]?["engine"] ?? plain;
                float ma = Motif(a), mb = Motif(b);
                if (ma != mb) return new Vector2(mb, ma);
                if (set == null && (a != b || !JToken.DeepEquals(was?[part], now?[part]))) set = b;
            }
            float same = Motif(set ?? (string)now?["worldStyle"]["engine"] ?? "bodycam_dark");
            return new Vector2(same, same);
        }

        private static float Motif(string engine) => RippleMotifs.TryGetValue(engine, out int n) ? n : 0;

        // The bodycam as it is this moment: rooms and the tutorial change it too.
        private static Shown Lit(Shown s)
        {
            s.light = new Vector4(Mathf.Clamp01(BodycamDarknessSettings.DarknessStrength), BodycamDarknessSettings.EffectiveGrainStrength, BodycamDarknessSettings.VignetteStrength, BodycamDarknessSettings.ScanlineStrength);
            s.grade = new Vector4(BodycamDarknessSettings.Saturation, BodycamDarknessSettings.GenreTintStrength, WalkFloor);
            s.tint = BodycamDarknessSettings.GenreTint;
            return s;
        }

        // KidMode does not wait for the ring: grain and scan lines go everywhere at once. The shader holds the rest (style strength, big pixels).
        private static Vector4 LightOf(Shown s) =>
            Kid ? new Vector4(s.light.x, Mathf.Min(s.light.y, BodycamDarknessSettings.KidModeMaxGrainStrength), s.light.z, 0f) : s.light;

        private static float LeastFloor => Kid ? 0.40f : 0.22f;
        private static Vector4 GradeOf(Shown s) => new Vector4(s.grade.x, s.grade.y, Mathf.Max(s.grade.z, LeastFloor));

        private static void SendRipple()
        {
            Shader.SetGlobalVector(RippleId, new Vector4(RippleOuter(rippleTime), IsRippling ? 1f : 0f, RingHalf, RippleInner(rippleTime)));
            Shader.SetGlobalVector(OlderRippleId, new Vector4(RippleOuter(olderTime), IsRippling && olderTime < RippleSeconds ? 1f : 0f, RingHalf, RippleInner(olderTime)));
            Shader.SetGlobalFloat(WorldFloorId, WalkFloor);
            if (!IsRippling) return;
            Shader.SetGlobalVector(RippleMotifsId, motifs);
            Shader.SetGlobalColor(RippleColorId, new Color(1f, 1f, 1f, Kid ? 0.6f : 0.95f));
            Shader.SetGlobalFloat(PrevWorldModeId, before.world);
            Shader.SetGlobalFloat(PrevWorldMixId, before.worldMix);
            Shader.SetGlobalVector(PrevWorldLookId, before.look);
            Shader.SetGlobalVector(PrevWorldQuantId, before.quant);
            Shader.SetGlobalFloat(PrevPropModeId, before.prop);
            Shader.SetGlobalFloat(PrevPropMixId, before.propMix);
            Shader.SetGlobalVector(PrevLightId, LightOf(before));
            Shader.SetGlobalColor(PrevTintId, before.tint);
            Shader.SetGlobalVector(PrevGradeId, GradeOf(before));
            Shader.SetGlobalVector(OlderWorldId, new Vector4(older.world, older.worldMix));
            Shader.SetGlobalVector(OlderWorldLookId, older.look);
            Shader.SetGlobalVector(OlderWorldQuantId, older.quant);
            Shader.SetGlobalVector(OlderPropId, new Vector4(older.prop, older.propMix));
            Shader.SetGlobalVector(OlderLightId, LightOf(older));
            Shader.SetGlobalColor(OlderTintId, older.tint);
            Shader.SetGlobalVector(OlderGradeId, GradeOf(older));
        }

        // World, monsters or props differ. The HUD and the hit reaction change without a ring.
        private static bool LooksDifferent(JObject a, JObject b)
        {
            foreach (string part in new[] { "worldStyle", "monsterStyle", "propStyle" }) if (!JToken.DeepEquals(a?[part], b?[part])) return true;
            return false;
        }

        /// <summary>
        /// Every frame, before anything is drawn (HauntMonsters.LateUpdate). Puts KidMode in force the moment it is switched on, and stops
        /// the style's own clock and the ring of a new look at ALL-STOP.
        /// </summary>
        public static void Tick(float unscaledDeltaTime, bool paused)
        {
            Paused = paused;
            if (!paused)
            {
                styleAge += unscaledDeltaTime;
                if (IsRippling)
                {
                    float step = Mathf.Min(unscaledDeltaTime, 0.1f);   // building monsters can cost a long frame, and the ring must not jump over it
                    rippleTime += step;
                    olderTime += step;
                    SendRipple();
                }
            }
            Shader.SetGlobalFloat(AgeId, styleAge);
            Shader.SetGlobalFloat(KidId, Kid ? 1f : 0f);
            if (kidWasSent && kidWas == Kid) return;
            bool first = !kidWasSent;
            kidWasSent = true;
            kidWas = Kid;
            if (!first || chosen != null) Apply();   // monsters built before KidMode are bloody underneath: build them again
        }

        /// <summary>
        /// Least share of the real picture's brightness. BodycamDarknessFeature takes the higher of this and its own floor. It is
        /// never under 0.22, or 0.40 in KidMode. While a ring runs, the old look keeps its own floor outside it (_HauntPrevGrade.z).
        /// </summary>
        public static float WalkFloor
        {
            get
            {
                if (Current == null) return IsRippling ? LeastFloor : 0f;
                return Mathf.Max(Num(Current["safetyGuardrails"]["walkFloor"]), LeastFloor);
            }
        }

        private static JObject Bodycam() => new JObject
        {
            ["darknessStrength"] = BodycamDarknessSettings.DarknessStrength, ["flashlightFlicker"] = BodycamDarknessSettings.FlashlightFlicker,
            ["grainStrength"] = BodycamDarknessSettings.GrainStrength, ["vignetteStrength"] = BodycamDarknessSettings.VignetteStrength,
            ["scanlineStrength"] = BodycamDarknessSettings.ScanlineStrength, ["macroblockStrength"] = 0, ["trackingBandStrength"] = 0,
            ["saturation"] = BodycamDarknessSettings.Saturation, ["genreTint"] = "#" + ColorUtility.ToHtmlStringRGB(BodycamDarknessSettings.GenreTint),
            ["genreTintStrength"] = BodycamDarknessSettings.GenreTintStrength,
        };

        private static void Apply()
        {
            bool had = Current != null;
            JObject was = Current;
            Shown from = Lit(shown);
            Current = chosen == null ? null : Kid ? KidSafe(chosen) : chosen;
            if (!had && Current != null)
            {
                today = Bodycam();
                today["trackingBandStrength"] = BodycamDarknessSettings.TrackingBandStrength;
                today["macroblockStrength"] = BodycamDarknessSettings.MacroblockStrength;
            }
            JToken world = Current?["worldStyle"], cam = Current != null ? world["bodycam"] : had ? today : null;
            if (cam != null)
            {
                BodycamDarknessSettings.DarknessStrength = Num(cam["darknessStrength"]);
                BodycamDarknessSettings.FlashlightFlicker = Num(cam["flashlightFlicker"]);
                BodycamDarknessSettings.GrainStrength = Num(cam["grainStrength"]);
                BodycamDarknessSettings.VignetteStrength = Num(cam["vignetteStrength"]);
                BodycamDarknessSettings.ScanlineStrength = Num(cam["scanlineStrength"]);
                BodycamDarknessSettings.MacroblockStrength = Num(cam["macroblockStrength"]);
                BodycamDarknessSettings.TrackingBandStrength = Num(cam["trackingBandStrength"]);
                BodycamDarknessSettings.Saturation = Num(cam["saturation"]);
                BodycamDarknessSettings.SetGenreTint(Hex(cam["genreTint"]), Num(cam["genreTintStrength"]));
            }

            string engine = (string)world?["engine"];
            JToken look = world?["look"], quant = world?["quantize"];
            Shader.SetGlobalFloat(KidId, Kid ? 1f : 0f);
            JToken prop = Current?["propStyle"];
            shown = new Shown
            {
                world = engine != null && WorldModes.TryGetValue(engine, out int mode) ? mode : 0, worldMix = Num(world?["stylizeStrength"]),
                look = new Vector4(Num(look?["cellPx"], 6), Num(look?["levels"], 5), Num(look?["edgeInk"], 0.5f), Num(look?["texture"], 0.5f)),
                quant = new Vector4(Num(quant?["ditherStrength"]), Num(quant?["pixelScale"], 1)),
                prop = prop != null && PropModes.TryGetValue((string)prop["engine"], out int propMode) ? propMode : 0, propMix = Num(prop?["strength"]),
            };
            Shader.SetGlobalFloat(WorldModeId, shown.world);
            Shader.SetGlobalFloat(WorldMixId, shown.worldMix);
            Shader.SetGlobalFloat(WorldFloorId, WalkFloor);
            Shader.SetGlobalVector(WorldLookId, shown.look);
            Shader.SetGlobalVector(WorldQuantId, shown.quant);
            Shader.SetGlobalFloat(PropModeId, shown.prop);
            Shader.SetGlobalFloat(PropMixId, shown.propMix);
            // Before Changed, so that monsters know they need not vanish and form up again.
            if (shownKid != Kid || LooksDifferent(was, Current)) Ripple(from, MotifsOf(was, Current));
            shownKid = Kid;
            Changed?.Invoke();
        }

        // ---------------------------------------------------------------- monsters

        /// <summary>Shader for the next monster to be built. Null: use today's. So a build that lacks one still has monsters.</summary>
        public static Shader MonsterShader()
        {
            string engine = (string)Current?["monsterStyle"]["engine"];
            if (engine == null || !MonsterShaders.TryGetValue(engine, out string name)) return null;
            Shader shader = Shader.Find(name);
            if (shader == null) Debug.LogWarning("[HauntStyle] " + name + " is not in this build. See Editor/UrpP3AssetSetup.cs");
            return shader;
        }

        /// <summary>Baked stand-in for a sculpt (tools/bake-haunt-proxies.mjs), with the sculpt's own bones. Null: draw the style on the sculpt itself.</summary>
        public static Mesh Proxy(string sculpt)
        {
            string engine = (string)Current?["monsterStyle"]["engine"];
            string kind = engine == "toy_block" ? "-blocks" : engine == "origami_facet" ? "-origami" : null;
            return kind == null ? null : Resources.Load<Mesh>("Monsters/" + sculpt + kind);
        }

        /// <summary>
        /// Gives a monster's material its style. The last step of MonsterBody.Build, after _Height, _Gore, _Wet and HAUNT_SKINNED are set.
        /// </summary>
        /// <param name="skin">Skin family from MonsterBody.Looks.</param>
        /// <param name="height">Metres it stands in the room.</param>
        /// <param name="modelHeight">Height of the sculpt before it is scaled.</param>
        public static void Dress(Material m, string key, string skin, float height, float modelHeight, bool baked = false)
        {
            if (Kid) m.SetFloat("_Gore", 0f);
            JToken s = Current?["monsterStyle"];
            m.SetColor("_SkinDye", Pick(s?["skinDye"]?["palette"] ?? Nursery, key, Kid ? 1f : Num(s?["skinDye"]?["strength"])));   // today's shader reads it in KidMode
            if (s == null) return;

            // Manifest sizes are real metres. grow: real metres in one model metre, with or without a skeleton.
            // fine: small monsters get smaller stitches and strokes, so a gnome is not three giant loops.
            float grow = height / Mathf.Max(modelHeight, 0.001f), fine = Mathf.Clamp(Mathf.Sqrt(1.9f / Mathf.Max(height, 0.1f)), 0.9f, 2.2f);
            float perMetre = grow * fine, push = 1f / grow;

            m.SetFloat("_Gore", Kid ? 0f : m.GetFloat("_Gore") * Num(Current["safetyGuardrails"]["goreScale"]));
            m.SetFloat("_EyeStyle", Mathf.Max(0, Array.IndexOf(EyeStyles, (string)s["eyeStyle"])));
            m.SetFloat("_EyeInflate", Num(s["eyeInflateM"]) / Mathf.Sqrt(fine) * push);
            m.SetColor("_EyeToy", Hex(s["eyeColor"]));   // glowing eyes keep the monster's own colour
            float boil = Mathf.Min(Num(s["surfaceBoilHz"]), 3f);

            switch ((string)s["engine"])
            {
                case "knit_triplanar":
                {
                    JToken k = s["knit"], yarn = k["bySkin"][skin] ?? k["bySkin"]["dead"];
                    float gauge = Num(yarn["gauge"]) * Num(k["gaugeScale"], 1f) * fine;
                    m.SetFloat("_KnitGauge", gauge * grow);
                    m.SetFloat("_KnitDepth", 0.34f / gauge);
                    m.SetFloat("_KnitLoft", Num(yarn["loft"]));
                    m.SetFloat("_KnitStitch", Mathf.Max(0, Array.IndexOf(Stitches, (string)yarn["stitch"])));
                    m.SetFloat("_Wet", m.GetFloat("_Wet") * Num(k["dampness"]));
                    break;
                }
                case "ps1_retro":
                {
                    JToken p = s["ps1"];
                    m.SetVector("_Ps1SnapRes", new Vector4(Num(p["snapWidth"]), Num(p["snapHeight"])));
                    m.SetFloat("_Ps1Texels", Num(p["texelsPerRepeat"]));
                    m.SetFloat("_Ps1Affine", Num(p["affineWarp"]));
                    // The PS1 world dithers the whole picture, monsters too. Twice would be a moire.
                    m.SetFloat("_Ps1Dither", (string)Current["worldStyle"]["engine"] == "ps1_bodycam" ? 0f : Num(p["ditherStrength"]));
                    m.SetFloat("_Ps1Pixel", Num(p["ditherPixel"], 3f));
                    break;
                }
                case "toy_block":
                {
                    JToken b = s["toyBlock"];
                    float size = Mathf.Max(0.04f, Num(b["blockSizeM"]) * Mathf.Min(1f, height / 2f));
                    m.SetVector("_BlockSize", new Vector4(size / grow, Num(b["heightRatio"]) > 0.75f ? 1f : 0.5f, Num(b["chamferRatio"])));
                    m.SetFloat("_BlockBaked", baked ? 1f : 0f);
                    m.SetFloat("_BlockFinish", Mathf.Max(0, Array.IndexOf(Finishes, (string)b["finish"])));
                    var paints = (JArray)b["palette"];
                    int n = Mathf.Min(paints.Count, 8);
                    m.SetFloat("_BlockPaints", n);
                    for (int i = 0; i < n; i++) m.SetColor("_Paint" + i, Hex(paints[i]));
                    break;
                }
                case "origami_facet":
                {
                    JToken o = s["origami"];
                    m.SetColor("_SkinDye", Pick(o["palette"], key, 1f));
                    m.SetFloat("_PaperFiber", Num(o["fiberStrength"]));
                    m.SetFloat("_PaperPhoto", 0f);
                    m.SetFloat("_FoldSnap", baked ? 0f : Mathf.Clamp(0.3f / Num(o["facetSizeM"], 0.1f), 2f, 5f));
                    break;
                }
                case "clay_felt":
                {
                    JToken c = s["clayFelt"];
                    bool felt = skin == "fur" || skin == "cloth" || skin == "bandage";
                    m.SetFloat("_PoseFps", Num(s["poseFps"]));
                    m.SetFloat("_ClayLump", 11f * perMetre);
                    m.SetFloat("_ClayPrint", Num(c["thumbprintStrength"]));
                    m.SetFloat("_ClayBoil", boil);
                    m.SetFloat("_Felt", felt ? 1f : 0f);
                    m.SetFloat("_FeltShell", Num(c["shellHeightM"]) * push);
                    m.SetFloat("_WireSkin", Kid ? 0f : Num(c["wireSkin"]));
                    break;
                }
                case "ink_crosshatch":
                {
                    JToken i = s["ink"];
                    m.SetFloat("_InkScale", Num(i["strokesPerMetre"]) * perMetre);
                    m.SetFloat("_InkLevels", Num(i["levels"]));
                    m.SetFloat("_InkOutline", Mathf.Clamp(Num(i["outlineM"]) * 73f, 0f, 0.5f));
                    m.SetFloat("_InkBoil", boil);
                    m.SetFloat("_InkTone", Num(i["tone"]));
                    m.SetFloat("_InkGraphite", Num(i["graphite"], 0.5f));
                    break;
                }
                case "cel_ferrofluid":
                {
                    JToken c = s["cel"];
                    m.SetFloat("_CelBands", Num(c["bands"]));
                    m.SetFloat("_CelInk", Num(c["inkWidth"]));
                    m.SetFloat("_FerroShare", Num(c["ferroShare"]));
                    m.SetFloat("_FerroSpike", Num(c["spikeHeightM"]) / fine * push);
                    m.SetFloat("_FerroScale", Num(c["spikesPerMetre"]) * perMetre);
                    break;
                }
                case "crt_mercury":
                {
                    JToken c = s["crtMercury"];
                    Color tube = Hex(c["phosphor"]);
                    tube.a = Num(c["phosphorStrength"]);
                    m.SetFloat("_MercuryFlow", Num(c["flow"]));
                    m.SetFloat("_MercuryWave", Num(c["rippleM"]) / fine);
                    m.SetColor("_Phosphor", tube);
                    m.SetFloat("_PhosphorLine", Kid ? 0f : Num(c["lineStrength"]));
                    m.SetFloat("_PhosphorPitch", Num(c["linePitchPx"]));
                    break;
                }
                case "bayer_halftone": Print(m, 0f, s["bayer"], 22f * perMetre, 0f); m.SetFloat("_DotPixel", Num(s["bayer"]["dotPx"])); break;
                case "ascii_wireframe": Print(m, 1f, s["wireframe"], Num(s["wireframe"]["cellsPerMetre"]) * perMetre, Num(s["wireframe"]["glyphHz"])); break;
                case "ascii_ferrofluid":
                {
                    JToken a = s["asciiFerrofluid"];
                    // The desk version measures characters in screen pixels. Here they lie on the body: about that size two metres away.
                    Print(m, 2f, a, 220f / Num(a["cellWidthPx"], 9f) * perMetre, 1f);
                    m.SetFloat("_InkHue", 1f - Num(a["structuralMix"]));
                    m.SetFloat("_FerroSpike", Num(a["spikeHeightM"]) / fine * push);
                    m.SetFloat("_FerroScale", 14f * perMetre);
                    break;
                }
                case "depth_pixel":
                {
                    JToken d = s["depthPixel"];
                    m.SetFloat("_PixelScale", perMetre / Num(d["blockM"], 0.03f));
                    m.SetFloat("_PixelSteps", Num(d["steps"]));
                    m.SetFloat("_PixelBevel", Num(d["bevel"]));
                    m.SetFloat("_PixelFringe", Num(d["fringe"]));
                    break;
                }
                case "watercolor_wash":
                {
                    JToken w = s["watercolor"];
                    m.SetFloat("_WashScale", Num(w["washesPerMetre"]) * perMetre);
                    m.SetFloat("_WashPool", Num(w["pooling"]));
                    m.SetFloat("_WashGrain", Num(w["granulation"]));
                    m.SetFloat("_WashPaper", Num(w["paper"]));
                    break;
                }
                case "gouache_painterly":
                {
                    JToken g = s["gouache"];
                    m.SetFloat("_DabScale", Num(g["dabsPerMetre"]) * perMetre);
                    m.SetFloat("_DabRelief", Num(g["reliefM"]) / fine);
                    m.SetFloat("_DabHue", Num(g["hueShift"]));
                    m.SetFloat("_DabSatin", Num(g["satin"]));
                    break;
                }
            }
        }

        private static void Print(Material m, float mode, JToken inks, float scale, float hz)
        {
            m.SetFloat("_GlyphMode", mode);
            m.SetFloat("_GlyphScale", scale);
            m.SetFloat("_GlyphHz", Mathf.Min(hz, 3f));
            if (inks["inkLow"] != null) m.SetColor("_InkLow", Hex(inks["inkLow"]));
            if (inks["inkHigh"] != null) m.SetColor("_InkHigh", Hex(inks["inkHigh"]));
            m.SetFloat("_InkHue", Num(inks["hue"]));
        }

        /// <summary>
        /// The materials for one renderer. Felt monsters get a few extra ones, each drawing the sculpt again a little bigger as loose
        /// fibres (Unity draws the last part of a mesh once for every extra material). All others get just the body.
        /// </summary>
        public static Material[] Fuzz(Material body)
        {
            int n = LowPower || !body.HasProperty("_Felt") || body.GetFloat("_Felt") < 0.5f ? 0 : Mathf.Clamp((int)Num(Current?["monsterStyle"]["clayFelt"]?["feltShells"]), 0, 6);
            var all = new Material[n + 1];
            all[0] = body;
            for (int i = 1; i <= n; i++) all[i] = new Material(body) { name = body.name + " fuzz " + i };
            Follow(all);
            return all;
        }

        /// <summary>After the body's own values change, every frame: the fuzz follows it.</summary>
        public static void Follow(Material[] all)
        {
            for (int i = 1; i < all.Length; i++)
            {
                all[i].CopyPropertiesFromMaterial(all[0]);
                all[i].SetFloat("_ShellAt", i / (float)(all.Length - 1));
            }
        }

        /// <summary>
        /// Stop motion for a skeleton: how much time to give it now. Mostly zero, then a whole step. Only the limbs; the monster still walks
        /// smoothly through the room. <paramref name="held"/> belongs to the monster.
        /// </summary>
        public static float PoseStep(ref float held, float dt)
        {
            float fps = Num(Current?["monsterStyle"]["poseFps"]);
            if (fps <= 0f) return dt;
            held += dt;
            if (held < 1f / fps) return 0f;
            float step = held;
            held = 0f;
            return step;
        }

        // ---------------------------------------------------------------- hits and HUD

        /// <summary>gore_default means HiveGoreBridge, as today. Everything else is <see cref="StyleDebris"/>.</summary>
        public static string HitReaction => (string)Current?["hitReaction"] ?? (Kid ? "none" : "gore_default");

        /// <summary>A colour of the HUD skin, or <paramref name="today"/> when there is no style. "panel" carries its own opacity.</summary>
        public static Color Hud(string token, Color today)
        {
            JToken hud = Current?["hudTokens"];
            if (hud?[token] == null) return today;
            Color c = Hex(hud[token]);
            if (token == "panel") c.a = Num(hud["panelOpacity"], 1f);
            return c;
        }

        internal static Color Hex(JToken t) => ColorUtility.TryParseHtmlString((string)t, out Color c) ? c : Color.magenta;

        // Always the same colour for the same monster, on every phone. string.GetHashCode is not.
        private static Color Pick(JToken palette, string key, float strength)
        {
            uint h = 2166136261;
            foreach (char ch in key) h = (h ^ ch) * 16777619;
            var list = (JArray)palette;
            Color c = Hex(list[(int)(h % (uint)list.Count)]);
            c.a = strength;
            return c;
        }
    }
}
