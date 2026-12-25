using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>What a player wears on their card. Indexes into the roster; the last three are 0 for "as painted".</summary>
    [Serializable]
    public struct CardLook : IEquatable<CardLook>
    {
        public int head, belief, profession; // from 0
        public int tone, hair, hairColor;    // tone 1 (light) to 100 (deep)
        /// <summary>Item picked on the back of the card. Not part of how the card looks, so equality leaves it out.</summary>
        public string starter;

        public CardLook(int head, int belief, int profession, int tone = 0, int hair = 0, int hairColor = 0)
        {
            this.head = head; this.belief = belief; this.profession = profession;
            this.tone = tone; this.hair = hair; this.hairColor = hairColor;
            starter = null;
        }

        /// <summary>What the bag starts with: the picked item, or the first one of the belief.</summary>
        public string StarterId
        {
            get
            {
                List<BadgePrint.Item> all = BadgePrint.ItemsOf(BeliefId);
                string picked = starter;
                return all.Exists(i => i.id == picked) ? picked : all.Count > 0 ? all[0].id : null;
            }
        }

        public bool Equals(CardLook o) => SameBase(o) && tone == o.tone && hair == o.hair && hairColor == o.hairColor;
        public bool SameBase(CardLook o) => head == o.head && belief == o.belief && profession == o.profession;
        public override bool Equals(object o) => o is CardLook look && Equals(look);
        public override int GetHashCode() => ((((head * 26 + belief) * 105 + profession) * 101 + tone) * 13 + hair) * 12 + hairColor;

        public string BeliefId => "belief-" + (belief + 1);
        public string ProfessionId => "profession-" + (profession + 1);

        public CardLook Stepped(int row, int by)
        {
            CardLook next = this;
            if (row == 0) next.head = Wrap(head + by, Things.Roster.heads.Length);
            else if (row == 1) next.belief = Wrap(belief + by, Things.Roster.beliefs.Length);
            else if (row == 2) next.profession = Wrap(profession + by, Things.Roster.professions.Length);
            else if (row == 3) next.hair = Wrap(hair + by, Things.Roster.hairs.Length);
            else next.hairColor = Wrap(hairColor + by, CardRig.HairColors.Length);
            if (next.belief != belief) next.starter = null;
            return next;
        }

        /// <summary>Pulls stale or foreign numbers into range.</summary>
        public CardLook Tidy()
        {
            CardLook next = Stepped(0, 0).Stepped(1, 0).Stepped(2, 0).Stepped(3, 0).Stepped(4, 0);
            next.tone = Mathf.Clamp(tone, 0, 100);
            return next;
        }

        private static int Wrap(int value, int count) => ((value % count) + count) % count;

        /// <summary>Reads <c>players[].look</c> as the host shares it.</summary>
        public static bool TryRead(JToken token, out CardLook look)
        {
            look = default;
            if (!(token is JObject o) || !(o["head"] is JValue h) || h.Type != JTokenType.Integer) return false;
            look = new CardLook((int)h - 1, Number(o["belief"], "belief-"), Number(o["profession"], "profession-"), Whole(o["tone"]), Whole(o["hair"]), Whole(o["hairColor"]));
            if (look.head < 0 || look.head >= Things.Roster.heads.Length || look.belief < 0 || look.belief >= Things.Roster.beliefs.Length ||
                look.profession < 0 || look.profession >= Things.Roster.professions.Length) return false;
            look = look.Tidy();
            return true;
        }

        private static int Whole(JToken token) => token is JValue v && v.Type == JTokenType.Integer ? (int)Math.Min(1000L, Math.Max(0L, (long)v)) : 0;

        private static int Number(JToken token, string prefix) =>
            token is JValue v && v.Type == JTokenType.String && ((string)v).StartsWith(prefix, StringComparison.Ordinal) &&
            int.TryParse(((string)v).Substring(prefix.Length), out int n) ? n - 1 : -1;
    }

    /// <summary>
    /// Dresses a head. Everything is measured in temple widths with the eyes at the origin. The worn models are stored in those units
    /// with their origin where they hang from (tools/things/refit.py). The lens is flat, so a piece can be pulled toward it without
    /// moving in the picture: that is how glasses stay over hair and the raised hand over everything.
    /// </summary>
    public static class CardRig
    {
        public static readonly Vector3 Middle = new Vector3(0f, -0.52f, 0f);
        public const float Span = 3.9f;

        public static readonly (string name, Color color)[] HairColors =
        {
            ("Natural", default), ("Black", Rgb(28, 25, 26)), ("Dark brown", Rgb(56, 38, 28)), ("Brown", Rgb(98, 65, 42)), ("Auburn", Rgb(118, 52, 30)),
            ("Ginger", Rgb(188, 92, 36)), ("Blonde", Rgb(206, 168, 104)), ("Platinum", Rgb(232, 222, 200)), ("Grey", Rgb(150, 150, 152)),
            ("Blue", Rgb(38, 82, 190)), ("Pink", Rgb(224, 92, 156)), ("Green", Rgb(58, 158, 80)),
        };
        private static readonly Color[] Skins = { Rgb(232, 192, 168), Rgb(222, 178, 148), Rgb(206, 154, 118), Rgb(184, 128, 92), Rgb(142, 92, 62), Rgb(100, 63, 43), Rgb(62, 40, 30) };

        private static Color Rgb(int r, int g, int b) => new Color(r / 255f, g / 255f, b / 255f, 1f);
        private static Color Rgb(float[] c) => new Color(c[0], c[1], c[2], 1f);

        /// <summary>Slider place 1 (light) to 100 (deep) as a colour.</summary>
        public static Color SkinAt(int tone)
        {
            float t = Mathf.Clamp01((tone - 1) / 99f) * (Skins.Length - 1);
            int i = Mathf.Min((int)t, Skins.Length - 2);
            return Color.Lerp(Skins[i], Skins[i + 1], t - i);
        }

        public static Color SkinOf(CardLook look) => look.tone > 0 ? SkinAt(look.tone) : Rgb(Things.FitOf(Things.Roster.heads[look.head]).tone);

        public static Color HairOf(CardLook look)
        {
            float[] own = Things.FitOf(Things.Roster.heads[look.head]).hairTone;
            return look.hairColor > 0 ? HairColors[look.hairColor].color : own != null ? Rgb(own) : HairColors[2].color;
        }

        /// <summary>The slider place closest to the skin a head was painted with.</summary>
        public static int ToneOf(int head)
        {
            Color was = Rgb(Things.FitOf(Things.Roster.heads[head]).tone);
            int best = 1;
            float least = float.MaxValue;
            for (int i = 1; i <= 100; i++)
            {
                float off = ((Vector4)(SkinAt(i) - was)).sqrMagnitude;
                if (off < least) { least = off; best = i; }
            }
            return best;
        }

        /// <summary>Height of the collar: a good piece of neck shows under the chin, the cut edge of the neck stays inside the clothes.</summary>
        public static float CollarOf(ThingRoster.Fit head) => Mathf.Max(head.chin - 0.02f * head.w, head.lo[1] + 0.06f * head.w) / head.w - head.eye / head.w;

        public static void Build(Transform stage, CardLook look, float turn = 0f, bool showHead = true, bool showClothes = true, bool showGear = true, float? collarAt = null)
        {
            ThingRoster roster = Things.Roster;
            Transform body = Root(stage, 180f + turn); // models look along +z, the lens stands at -z
            Vector3 lens = Quaternion.Euler(0f, -turn, 0f) * Vector3.forward;

            string headSlug = roster.heads[look.head];
            ThingRoster.Fit head = Things.FitOf(headSlug);
            ThingRoster.Entry job = roster.professions[look.profession];
            string style = roster.hairs[look.hair].slug;
            float s = 1f / head.w, midZ = (head.front + head.back) * 0.5f, face = (head.front - midZ) * s;
            Color skin = SkinOf(look), hair = HairOf(look);

            // a hat sits halfway up the skull; head and hair end inside it
            bool clip = job.slug == "flower-clip" || job.slug == "music-clip", cap = job.slug == "nurse-cap", hat = showGear && job.slot == "hat" && !clip, helmet = showGear && job.slot == "face";
            float line = head.crown * (cap ? 0.6f : 0.42f), wide = head.Wide(line), deep = head.Front(line) - head.Back(line), middle = (head.Front(line) + head.Back(line)) * 0.5f;
            float cut = hat && !cap ? stage.position.y + line + 0.05f : helmet ? stage.position.y + 0.42f : 100000f;

            if (showHead)
            {
                Dress block = new Dress { cut = cut };
                if (look.tone > 0) { block.tone = skin; block.toneWas = Rgb(head.tone); }
                if (head.hairTone != null && (style != null || look.hairColor > 0)) { block.hair = hair; block.hairWas = Rgb(head.hairTone); }
                Put(headSlug, body, s, new Vector3(0f, -head.eye * s, -midZ * s), block);
                if (style != null)
                    Put(style, body, new Vector3(Mathf.Max(0.86f, head.Wide(0.2f)) * 1.03f, head.crown / 0.8025f, (head.Front(0.1f) - head.Back(0.1f)) / 1.2817f * 1.04f),
                        new Vector3(0f, 0.02f, (head.Front(0.1f) + head.Back(0.1f)) * 0.5f) + lens * 0.04f, new Dress { tone = hair, toneWas = new Color(0.5f, 0.5f, 0.5f), cut = cut });
            }

            ThingRoster.Entry clothes = roster.beliefs[look.belief];
            ThingRoster.Fit wear = Things.FitOf(clothes.slug);
            float ws = clothes.width / (wear.hi[0] - wear.lo[0]), collar = collarAt ?? CollarOf(head);
            float neckZ = (head.cz - midZ) * s, chest = (wear.front - wear.cz) * ws + neckZ;
            if (showClothes)
            {
                var at = new Vector3(-wear.cx * ws, collar - wear.hi[1] * ws, neckZ - wear.cz * ws);
                Put(clothes.slug, body, ws, at, wear.tone != null ? new Dress { tone = skin, toneWas = Rgb(wear.tone) } : default);
                if (clothes.arms != null)
                    for (int side = -1; side <= 1; side += 2)
                    {
                        float[] a = clothes.arms;
                        var shoulder = new Vector3(side * a[0], a[1], a[4]) * ws;
                        Transform arm = Put("arm", body, new Vector3(side, 1f, 1f) * 0.9f, at + shoulder - lens * 0.3f, Skin("arm", skin));
                        if (arm != null) arm.localRotation = Quaternion.FromToRotation(Vector3.down, new Vector3(side * 0.75f * (a[2] - a[0]), a[3] - a[1], 0f));
                    }
            }

            if (!showGear) return;
            Hand(stage, job, skin, showClothes ? clothes : null);
            if (job.slot == "side") return;
            float puff = !showHead || style == null ? 1f : style == "hair-afro01" ? 1.22f : 1.1f; // room for the hair underneath
            Vector3 size = Vector3.one, spot;
            switch (job.slot)
            {
                case "hat":
                    if (clip) { size *= 1f; spot = new Vector3(0f, (head.crown - 0.62f) * 0.6f, 0f) + lens * 0.75f; break; }
                    size *= Mathf.Max(wide * 1.1f, deep * 0.94f) * (style != null ? 1.05f : 1f);
                    spot = new Vector3(0f, line, middle) + lens * 0.08f;
                    break;
                case "eyes": spot = new Vector3(0f, 0f, face + 0.02f) + lens * 0.3f; break;
                case "ears":
                    size = new Vector3(1f, (head.crown * puff + 0.12f) / Things.FitOf(job.slug).hi[1], 1f);
                    spot = new Vector3(0f, -0.06f, 0f) + lens * 0.2f;
                    break;
                case "brow":
                    size = new Vector3(wide * 1.07f, 1f, deep * 1.07f) * (puff > 1.2f ? 1.12f : puff);
                    size.y = 1.5f;
                    spot = new Vector3(0f, line, middle) + lens * 0.1f;
                    break;
                case "face": spot = new Vector3(0f, 0f, face + 0.35f) + lens * 0.4f; break;
                case "mouth": spot = new Vector3(0f, -0.42f, face - 0.05f) + lens * 0.4f; break;
                case "neck": spot = new Vector3(0f, collar, chest + 0.06f) + lens * (job.slug == "stethoscope" ? 0.05f : 0.3f); break;
                case "chest": spot = new Vector3(0f, collar, chest + 0.14f); break;
                default: // badge
                    ThingRoster.Fit pin = Things.FitOf(job.slug);
                    size *= 0.42f / Mathf.Max(pin.hi[0] - pin.lo[0], pin.hi[1] - pin.lo[1]);
                    spot = new Vector3(0.52f, collar - 0.62f, chest + 0.06f) + lens * 0.35f;
                    break;
            }
            Put(job.slug, body, size, spot);
        }

        // ------------------------------------------------------------------ the raised hand

        // Seen from the lens: x to the right, y up, z toward it. Hand models: wrist at the origin, length 1.
        private const float HandSize = 1.12f, HandX = -0.14f, HandY = -1.46f, FingerY = -1.7f; // every sign comes up in front of the chest

        /// <summary>The way every raised forearm points. The open signs have this bend baked into their wrist (hand.py, FORE and SIGN).</summary>
        private static readonly Vector3 Forearm = new Vector3(0.42f, 0.5f, 0.76f), Raised = new Vector3(0.22f, 1f, 0.2f);

        private static (string model, Vector3 thumb, Vector3 fingers) Sign(string hand)
        {
            switch (hand)
            {
                case "finger": return ("hand-finger", new Vector3(-1f, 0.22f, 0f), Raised); // back of the hand
                case "thumb": return ("hand-thumb", new Vector3(-0.2f, 1f, 0.05f), Forearm);
                case "rod": return ("hand-grip", new Vector3(-0.35f, 1f, -0.2f), new Vector3(0.46f, 0.62f, 0.62f));
                case "bag": return ("hand-fist", new Vector3(1f, -0.1f, -0.3f), new Vector3(0.45f, 0.5f, 0.74f));
                default: return ("hand-" + hand, new Vector3(1f, -0.22f, 0f), Raised);
            }
        }

        private static void Hand(Transform stage, ThingRoster.Entry job, Color skin, ThingRoster.Entry clothes)
        {
            Transform root = Root(stage, 180f); // never turned with the body: signs are read from the front
            (string model, Vector3 thumb, Vector3 fingers) = Sign(job.hand);
            fingers.Normalize();
            thumb = (thumb - Vector3.Dot(thumb, fingers) * fingers).normalized;
            var palm = new Vector3(thumb.y * fingers.z - thumb.z * fingers.y, thumb.z * fingers.x - thumb.x * fingers.z, thumb.x * fingers.y - thumb.y * fingers.x);
            Quaternion pose = Quaternion.LookRotation(Flip(palm), Flip(fingers));
            // signs and held things alike come up in the middle of the chest
            Vector2 place = job.hand == "rod" ? new Vector2(-0.5f, -1.66f) : job.hand == "bag" ? new Vector2(-0.35f, -1.32f) : new Vector2(HandX, job.hand == "finger" ? FingerY : HandY);
            Vector3 wrist = new Vector3(place.x, place.y, 1.6f) - fingers * (0.42f * HandSize);
            Transform hand = Put(model, root, HandSize, Flip(wrist), Skin("hand", skin));
            if (hand != null) hand.localRotation = pose;
            if (clothes?.sleeve != null)
            {
                Transform sleeve = Put("sleeve", root, HandSize, Flip(wrist), new Dress { tone = Rgb(clothes.sleeve), toneWas = Color.white });
                if (sleeve != null) sleeve.localRotation = fingers == Raised.normalized ? Quaternion.FromToRotation(Flip(fingers), Flip(Forearm)) * pose : pose;
            }
            if (job.grip == null) return;
            float[] g = job.grip;
            Quaternion roll = Quaternion.Euler(0f, 0f, -g[4]);
            Vector3 hollow = wrist + (fingers * 0.45f + palm * 0.16f) * HandSize;
            Transform item = Put(job.slug, root, g[0], Flip(hollow - Vector3.forward * g[5]) - roll * new Vector3(-g[1], g[2], 0f) * g[0]);
            if (item != null) item.localRotation = roll * Quaternion.Euler(0f, -g[3], 0f);
        }

        private static Vector3 Flip(Vector3 seen) => new Vector3(-seen.x, seen.y, seen.z);

        // ------------------------------------------------------------------ pieces

        private struct Dress { public Color tone, toneWas, hair, hairWas; public float cut; }

        private static Dress Skin(string slug, Color skin) => new Dress { tone = skin, toneWas = Rgb(Things.FitOf(slug).tone) };

        private static Transform Root(Transform stage, float yaw)
        {
            var root = new GameObject("Card").transform;
            root.SetParent(stage, false);
            root.localRotation = Quaternion.Euler(0f, yaw, 0f);
            return root;
        }

        private static Transform Put(string slug, Transform body, float scale, Vector3 at, Dress dress = default) => Put(slug, body, Vector3.one * scale, at, dress);

        private static Transform Put(string slug, Transform body, Vector3 scale, Vector3 at, Dress dress = default)
        {
            GameObject thing = Things.Make(slug, body);
            if (thing == null) return null;
            thing.transform.localPosition = at;
            thing.transform.localScale = scale;
            if (dress.tone.a > 0f || dress.hair.a > 0f || dress.cut != 0f)
            {
                var block = new MaterialPropertyBlock();
                block.SetVector("_Tone", dress.tone); block.SetVector("_ToneWas", dress.toneWas);
                block.SetVector("_Hair", dress.hair); block.SetVector("_HairWas", dress.hairWas);
                block.SetFloat("_Cut", dress.cut != 0f ? dress.cut : 100000f);
                foreach (var part in thing.GetComponentsInChildren<MeshRenderer>()) part.SetPropertyBlock(block);
            }
            return thing.transform;
        }

        /// <summary>
        /// Builds only the 3D head (plus hair and face/head gear) at canonical head scale (eyes at origin, facing +Z).
        /// Clones every material into <paramref name="ownedMaterials"/> so WallMounts.Cut never mutates shared Things.Materials,
        /// applies per-head aspect-accurate FaceHalfU, signed <paramref name="mirrorFlip"/> (+1 mirror, -1 peer), and hat _Cut.
        /// </summary>
        public static Material BuildHeadOnly(
            Transform stage,
            CardLook look,
            Texture2D faceTex,
            float mirrorFlip,
            List<Material> ownedMaterials,
            out float cutLocalY,
            List<Material> cutMaterials = null)
        {
            ThingRoster roster = Things.Roster;
            look = look.Tidy();
            Transform body = Root(stage, 0f); // faces +Z in local space so LookRotation points the face toward the target
            string headSlug = roster.heads[look.head];
            ThingRoster.Fit head = Things.FitOf(headSlug);
            ThingRoster.Entry job = roster.professions[look.profession];
            string style = roster.hairs[look.hair].slug;
            float s = 1f / head.w, midZ = (head.front + head.back) * 0.5f, face = (head.front - midZ) * s;
            Color skin = SkinOf(look), hair = HairOf(look);

            bool clip = job.slug == "flower-clip" || job.slug == "music-clip", cap = job.slug == "nurse-cap", hat = job.slot == "hat" && !clip, helmet = job.slot == "face";
            float line = head.crown * (cap ? 0.6f : 0.42f), wide = head.Wide(line), deep = head.Front(line) - head.Back(line), middle = (head.Front(line) + head.Back(line)) * 0.5f;
            cutLocalY = hat && !cap ? (line + 0.05f) : helmet ? 0.42f : float.PositiveInfinity;
            float cut = float.IsInfinity(cutLocalY) ? 100000f : stage.position.y + cutLocalY * stage.lossyScale.y;
            float halfU = BadgeSelfie.HalfUForHead(head.w, head.eye, head.chin, BadgePrint.PhotoAspect) * (mirrorFlip >= 0f ? 1f : -1f);

            Material CloneMats(Transform part, Color? toneCol = null, Color? toneWas = null, Color? hairCol = null, Color? hairWas = null, float cutY = 100000f, bool trackCut = false)
            {
                if (part == null) return null;
                Material first = null;
                foreach (var r in part.GetComponentsInChildren<MeshRenderer>())
                {
                    if (r == null || r.sharedMaterial == null) continue;
                    var m = new Material(r.sharedMaterial) { name = "HeadMat_" + part.name };
                    if (toneCol.HasValue && toneWas.HasValue) { m.SetColor("_Tone", toneCol.Value); m.SetColor("_ToneWas", toneWas.Value); }
                    if (hairCol.HasValue && hairWas.HasValue) { m.SetColor("_Hair", hairCol.Value); m.SetColor("_HairWas", hairWas.Value); }
                    m.SetFloat("_Cut", cutY);
                    r.sharedMaterial = m;
                    r.SetPropertyBlock(null);
                    ownedMaterials?.Add(m);
                    if (trackCut) cutMaterials?.Add(m);
                    if (first == null) first = m;
                }
                return first;
            }

            Transform headTr = Put(headSlug, body, s, new Vector3(0f, -head.eye * s, -midZ * s));
            Material faceMat = CloneMats(
                headTr,
                look.tone > 0 ? skin : (Color?)null,
                look.tone > 0 ? Rgb(head.tone) : (Color?)null,
                head.hairTone != null && (style != null || look.hairColor > 0) ? hair : (Color?)null,
                head.hairTone != null && (style != null || look.hairColor > 0) ? Rgb(head.hairTone) : (Color?)null,
                cut,
                trackCut: true);
            if (faceMat != null)
            {
                faceMat.SetVector("_FaceBounds", new Vector4(head.eye, head.chin, head.w * 0.5f, midZ));
                faceMat.SetVector("_FaceUv", new Vector4(BadgeSelfie.EyeUvY, BadgeSelfie.ChinUvY, halfU, faceTex != null ? 1f : 0f));
                faceMat.SetVector("_FaceHorror", Vector4.zero);
                if (faceTex != null)
                {
                    faceMat.SetTexture("_FaceTex", faceTex);
                    faceMat.EnableKeyword("HAUNT_FACE");
                }
            }
            if (style != null)
            {
                Transform hairTr = Put(style, body, new Vector3(Mathf.Max(0.86f, head.Wide(0.2f)) * 1.03f, head.crown / 0.8025f, (head.Front(0.1f) - head.Back(0.1f)) / 1.2817f * 1.04f),
                    new Vector3(0f, 0.02f, (head.Front(0.1f) + head.Back(0.1f)) * 0.5f));
                CloneMats(hairTr, hair, new Color(0.5f, 0.5f, 0.5f), null, null, cut, trackCut: true);
            }
            if (job.slot == "eyes") CloneMats(Put(job.slug, body, Vector3.one, new Vector3(0f, 0f, face + 0.02f)));
            else if (hat && !clip) CloneMats(Put(job.slug, body, Vector3.one * (Mathf.Max(wide * 1.1f, deep * 0.94f) * (style != null ? 1.05f : 1f)), new Vector3(0f, line, middle)));
            return faceMat;
        }

        public static Texture2D Photo(CardLook look, int pixels, float span = Span)
        {
            Texture2D photo = Things.Photo(stage => Build(stage, look, 14f), Middle, span, pixels);
            if (Things.Roster.professions[look.profession].hand == "finger") Censor(photo, span);
            return photo;
        }

        /// <summary>The middle finger is never drawn sharp: big blocks are painted into the picture itself.</summary>
        private static void Censor(Texture2D photo, float span)
        {
            int n = photo.width, block = Mathf.Max(3, Mathf.RoundToInt(n * 0.042f * Span / span));
            int Px(float unit, float middle) => Mathf.RoundToInt(((unit - middle) / span + 0.5f) * n);
            int x0 = Mathf.Max(0, Px(HandX - 0.30f, 0f)), x1 = Px(HandX + 0.36f, 0f), y0 = Px(FingerY + 0.12f, Middle.y), y1 = Mathf.Min(n, Px(FingerY + 0.78f, Middle.y));
            Color[] p = photo.GetPixels();
            for (int by = y0; by < y1; by += block)
                for (int bx = x0; bx < x1; bx += block)
                {
                    Color sum = default;
                    int count = 0, ex = Mathf.Min(bx + block, n), ey = Mathf.Min(by + block, n);
                    for (int y = by; y < ey; y++) for (int x = bx; x < ex; x++) { Color c = p[y * n + x]; sum += new Color(c.r * c.a, c.g * c.a, c.b * c.a, c.a); count++; }
                    Color mean = sum.a > 0f ? new Color(sum.r / sum.a, sum.g / sum.a, sum.b / sum.a, sum.a / count) : default;
                    for (int y = by; y < ey; y++) for (int x = bx; x < ex; x++) p[y * n + x] = mean;
                }
            photo.SetPixels(p);
            photo.Apply(false, false);
        }
    }

    /// <summary>
    /// The player card. In the lobby a strip shows everyone in the party; tapping your own card opens the badge editor. The look is kept on
    /// this phone, sent to the host whenever the host shows something else, and five professions also switch on their power.
    /// </summary>
    public sealed class PlayerCard : MonoBehaviour
    {
        private const string PrefKey = "haunt.card.look";
        private const int StripSeats = 6;

        [SerializeField] private MinotaurClient client;

        private sealed class Seat { public GameObject root; public RawImage face, held; public Text name; }

        private static readonly Color Key = new Color(0.36f, 0.09f, 0.10f, 0.98f),
            Quiet = new Color(0.16f, 0.15f, 0.19f, 0.98f), Bone = new Color(0.93f, 0.89f, 0.80f);

        private readonly Dictionary<CardLook, Texture2D> photos = new Dictionary<CardLook, Texture2D>();
        private readonly List<Seat> seats = new List<Seat>();
        private Canvas canvas;
        private GameObject strip;
        private BadgeEditor editor;
        private float nextSendAt, nextPhotoAt, nextFaceAt, settledAt;
        private object drawnFrom;
        private string toldStarter;
        private byte[] cachedFaceBytes;
        private bool introduced, faceDirty, faceCacheLoaded;

        public CardLook Look { get; private set; }
        public bool EditorOpen => editor != null && editor.IsOpen;
        public event Action SelfieUpdated;

        private void Awake()
        {
            introduced = PlayerPrefs.HasKey(PrefKey);
            Look = introduced ? Parse(PlayerPrefs.GetString(PrefKey)) : Surprise();
            BuildUi();
        }

        private void OnEnable() { if (client == null) client = FindObjectOfType<MinotaurClient>(); }

        private void OnDestroy()
        {
            foreach (var photo in photos.Values) Things.Kill(photo);
        }

        public static string Save(CardLook look) => string.Join(",", look.head, look.belief, look.profession, look.tone, look.hair, look.hairColor, look.starter);

        public static CardLook Parse(string saved)
        {
            string[] part = (saved ?? "").Split(',');
            int At(int i) => part.Length > i && int.TryParse(part[i], out int n) ? n : 0;
            CardLook look = new CardLook(At(0), At(1), At(2), At(3), At(4), At(5)).Tidy();
            if (part.Length > 6 && part[6].Length > 0) look.starter = part[6];
            return look;
        }

        internal static CardLook Surprise() => new CardLook(UnityEngine.Random.Range(0, Things.Roster.heads.Length),
            UnityEngine.Random.Range(0, Things.Roster.beliefs.Length), UnityEngine.Random.Range(0, Things.Roster.professions.Length),
            0, UnityEngine.Random.Range(0, Things.Roster.hairs.Length), UnityEngine.Random.value < 0.6f ? 0 : UnityEngine.Random.Range(1, CardRig.HairColors.Length));

        private void Update()
        {
            MinotaurView view = client != null ? client.View : null;
            bool lobby = view != null && SharedSessionControls.IsCurrent(client, view) && !client.Stopped && BreatherShopLogic.IsLobbyPhase(view.phase);
            if (!lobby && EditorOpen) Close();
            bool showStrip = lobby && !EditorOpen;
            if (strip.activeSelf != showStrip) { strip.SetActive(showStrip); drawnFrom = null; }
            if (lobby && !introduced) { introduced = true; Open(); }
            if (showStrip && !ReferenceEquals(drawnFrom, view)) { drawnFrom = view; DrawStrip(view); }
            if (view != null && Time.unscaledTime >= nextSendAt && Time.unscaledTime >= settledAt) Tell(view, lobby);
        }

        /// <summary>The host is always told again until it shows what this phone shows.</summary>
        private void Tell(MinotaurView view, bool lobby)
        {
            nextSendAt = Time.unscaledTime + 1f;
            if (!client.IsJoined || client.HostPaused || client.Stopped) return;
            JObject me = PlayerIn(view.raw, client.PlayerId);
            bool known = CardLook.TryRead(me?["look"], out CardLook shown), newHost = view.raw?["lookVersion"] is JValue v && v.Type == JTokenType.Integer && (int)v >= 2;
            // the host never shows the starting item to others, so it is told once per choice and haunt
            string starter = BagState.VersionOf(view.raw) >= 1 ? view.joinGeneration + "/" + view.hauntRevision + "/" + lobby + "/" + Look.StarterId : null;
            if (!newHost) { if (!known || !shown.SameBase(Look)) client.SetLook(Look.head + 1, Look.BeliefId, Look.ProfessionId); }
            else if (!known || !shown.Equals(Look) || starter != toldStarter)
            {
                if (client.SetLook(Look.head + 1, Look.BeliefId, Look.ProfessionId, Look.tone, Look.hair, Look.hairColor, starter == null ? null : Look.StarterId)) toldStarter = starter;
            }
            else if (me["lookPhoto"] == null && Time.unscaledTime >= nextPhotoAt)
            {
                nextPhotoAt = Time.unscaledTime + 5f;
                Texture2D photo = CardRig.Photo(Look, 256); // drawn character for TV card
                client.SendLookPhoto(photo.EncodeToPNG());
                Things.Kill(photo);
            }
            if (Time.unscaledTime >= nextFaceAt)
            {
                if (!faceCacheLoaded) { cachedFaceBytes = BadgeSelfie.LanShareConsented ? BadgeSelfie.LoadFaceBytes() : null; faceCacheLoaded = true; }
                bool consented = BadgeSelfie.LanShareConsented && cachedFaceBytes != null;
                bool hostHasFace = me?["facePhoto"] != null && me["facePhoto"].Type == JTokenType.String && !string.IsNullOrEmpty((string)me["facePhoto"]);
                if (consented && (!hostHasFace || faceDirty))
                {
                    nextFaceAt = Time.unscaledTime + 6f;
                    client.SendFacePhoto(cachedFaceBytes, ok => { if (ok) faceDirty = false; });
                }
                else if (!consented && (hostHasFace || faceDirty))
                {
                    nextFaceAt = Time.unscaledTime + 6f;
                    client.DeleteFacePhoto(ok => { if (ok) faceDirty = false; });
                }
            }
            if (!lobby || client.LocalTracking != HauntTracking.Tracking) return;
            string power = PowerId(view.raw, Look.ProfessionId);
            var mine = (view.raw?["you"] as JObject)?["professionId"] as JValue;
            if (power != null && power != ((mine?.Value as string) ?? "none")) client.SelectProfession(power);
        }

        /// <summary>Engine id of the power behind a profession, "none" when it only has an accessory, null when this host has no powers.</summary>
        public static string PowerId(JObject snapshot, string professionId)
        {
            if (!((snapshot?["haunt"] as JObject)?["professions"] is JArray list) || list.Count == 0) return null;
            foreach (JToken p in list)
                if (p is JObject o && (string)(o["sourceId"] as JValue) == professionId) return (string)(o["id"] as JValue);
            return "none";
        }

        private static string PowerText(JObject snapshot, string professionId)
        {
            if ((snapshot?["haunt"] as JObject)?["professions"] is JArray list)
                foreach (JToken p in list)
                    if (p is JObject o && (string)(o["sourceId"] as JValue) == professionId) return (string)(o["effect"] as JValue);
            return null;
        }

        private static JObject PlayerIn(JObject snapshot, string id)
        {
            if (id != null && snapshot?["players"] is JArray players)
                foreach (JToken p in players)
                    if (p is JObject o && (string)(o["id"] as JValue) == id) return o;
            return null;
        }

        // ------------------------------------------------------------------ party strip

        private void DrawStrip(MinotaurView view)
        {
            int used = 0;
            Fill(seats[used++], Look, "YOU  ·  CHANGE", BagState.HeldBy(PlayerIn(view.raw, client.PlayerId)));
            if (view.raw?["players"] is JArray players)
                foreach (JToken token in players)
                {
                    if (used == StripSeats) break;
                    if (!(token is JObject p) || (string)(p["id"] as JValue) == client.PlayerId) continue;
                    if (CardLook.TryRead(p["look"], out CardLook look)) Fill(seats[used++], look, (string)(p["name"] as JValue) ?? "Player", BagState.HeldBy(p));
                }
            for (int i = 0; i < seats.Count; i++)
                if (seats[i].root.activeSelf != i < used) seats[i].root.SetActive(i < used);
        }

        private void Fill(Seat seat, CardLook look, string label, string held = null)
        {
            seat.held.texture = Things.Icon(Things.SlugOf(held));
            seat.held.transform.parent.parent.gameObject.SetActive(seat.held.texture != null);
            seat.face.texture = PhotoOf(look);
            seat.name.text = label;
        }

        private Texture2D PhotoOf(CardLook look)
        {
            if (photos.TryGetValue(look, out Texture2D photo) && photo != null) return photo;
            if (photos.Count >= 24)
            {
                foreach (var old in photos.Values) Things.Kill(old);
                photos.Clear();
                drawnFrom = null; // every seat is drawn again with the next snapshot
            }
            return photos[look] = CardRig.Photo(look, 256);
        }

        // ------------------------------------------------------------------ the editor

        public void Open()
        {
            strip.SetActive(false);
            editor.Open(Look);
        }

        private void Close()
        {
            editor.Shut();
            PlayerPrefs.SetString(PrefKey, Save(Look));
            PlayerPrefs.Save();
        }

        private void Wear(CardLook look)
        {
            Look = look;
            settledAt = Time.unscaledTime + 0.5f;
        }

        private void BuildUi()
        {
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("PlayerCardCanvas", 490, transform); // over the haunt HUDs, under the REC and ALL-STOP bar (500)
            Transform root = canvas.transform;

            strip = Box(root, "PartyStrip", new Color(0f, 0f, 0f, 0.45f), 0.03f, 0.655f, 0.97f, 0.79f).gameObject;
            for (int i = 0; i < StripSeats; i++)
            {
                float x = 0.01f + i * 0.98f / StripSeats;
                var seat = new Seat();
                if (i == 0)
                {
                    Button mine = B4Ui.MakeButton(strip.transform, "MyCard", "", font, Key, x, 0.03f, x + 0.158f, 0.97f);
                    mine.onClick.AddListener(Open);
                    seat.root = mine.gameObject;
                }
                else seat.root = Box(strip.transform, "Seat " + i, Quiet, x, 0.03f, x + 0.158f, 0.97f).gameObject;
                seat.face = Picture(seat.root.transform, "Face", 0.02f, 0.24f, 0.98f, 0.99f);
                seat.face.uvRect = new Rect(0.15f, 0f, 0.7f, 1f); // seats are tall: keep the head and the hand
                seat.face.GetComponent<AspectRatioFitter>().aspectRatio = 0.7f;
                seat.name = B4Ui.MakeText(seat.root.transform, "Name", "", 22, font, TextAnchor.MiddleCenter, Bone);
                Fit(seat.name, 12);
                seat.held = Picture(Box(seat.root.transform, "Held", new Color(0.05f, 0.05f, 0.07f, 0.8f), 0.56f, 0.25f, 0.99f, 0.56f), "Item", 0.05f, 0.05f, 0.95f, 0.95f);
                B4Ui.Anchor(seat.name.rectTransform, 0.02f, 0.01f, 0.98f, 0.24f);
                seats.Add(seat);
            }

            // Under the party: what the volume keys do in a round, and the switch for all sound. Children of the strip, so they come and go with it.
            Text keys = B4Ui.MakeText(Box(strip.transform, "Volume Keys", new Color(0f, 0f, 0f, 0.45f), 0f, -0.33f, 0.74f, -0.06f), "Words", "In a round: VOLUME DOWN takes a photo, VOLUME UP is the quick move of haunts that have one.", 26, font, TextAnchor.MiddleLeft, Bone);
            Fit(keys, 16);
            B4Ui.Anchor(keys.rectTransform, 0.02f, 0.04f, 0.98f, 0.96f);
            Button sound = B4Ui.MakeButton(strip.transform, "Sound", "", font, Quiet, 0.76f, -0.33f, 1f, -0.06f);
            Text soundWord = sound.GetComponentInChildren<Text>();
            soundWord.fontSize = 28;
            soundWord.text = HauntSounds.Off ? "SOUND: OFF" : "SOUND: ON";
            sound.onClick.AddListener(() => { HauntSounds.Off = !HauntSounds.Off; soundWord.text = HauntSounds.Off ? "SOUND: OFF" : "SOUND: ON"; HauntSounds.Play("page"); });

            strip.SetActive(false);
            editor = gameObject.AddComponent<BadgeEditor>();
            editor.Build(root);
            editor.Changed += Wear;
            editor.SelfieChanged += bytes => { cachedFaceBytes = bytes; faceCacheLoaded = true; faceDirty = true; nextFaceAt = 0f; SelfieUpdated?.Invoke(); };
            editor.Done += Close;
            editor.PowerOf = id => PowerText(client != null ? client.View?.raw : null, id);
        }

        internal static void Fit(Text text, int smallest)
        {
            text.resizeTextForBestFit = true;
            text.resizeTextMinSize = smallest;
            text.resizeTextMaxSize = text.fontSize;
            text.verticalOverflow = VerticalWrapMode.Truncate;
        }

        internal static Transform Box(Transform parent, string name, Color color, float x0, float y0, float x1, float y1)
        {
            var image = new GameObject(name).AddComponent<Image>();
            image.transform.SetParent(parent, false);
            image.color = color;
            B4Ui.Anchor(image.rectTransform, x0, y0, x1, y1);
            return image.transform;
        }

        internal static RawImage Picture(Transform parent, string name, float x0, float y0, float x1, float y1)
        {
            var frame = new GameObject(name + " Frame", typeof(RectTransform));
            frame.transform.SetParent(parent, false);
            B4Ui.Anchor((RectTransform)frame.transform, x0, y0, x1, y1);
            var picture = new GameObject(name).AddComponent<RawImage>();
            picture.transform.SetParent(frame.transform, false);
            picture.raycastTarget = false;
            var square = picture.gameObject.AddComponent<AspectRatioFitter>();
            square.aspectMode = AspectRatioFitter.AspectMode.FitInParent;
            square.aspectRatio = 1f;
            return picture;
        }
    }
}
