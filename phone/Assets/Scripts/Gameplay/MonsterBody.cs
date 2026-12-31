using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt.Bodycam;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public enum MonsterPosture { Normal, FacingCorner, FrozenMidStride, CrouchedPeek, HeadSnap }

    /// <summary>One monster in the room. Skeletal and shader-driven sculpts share the same interaction cues.</summary>
    public sealed class MonsterBody : MonoBehaviour
    {
        public const string ShaderName = "Hidden/Haunt/Monster";

        private readonly struct Look
        {
            public readonly string skin;
            public readonly float height, tile, wet, gore, flap, writhe;
            public readonly Color tint, eye;

            public Look(string skin, float height, Color tint, Color eye, float tile = 1.1f, float wet = 0.45f, float gore = 0.5f,
                float flap = 0f, float writhe = 0.15f)
            {
                this.skin = skin; this.height = height; this.tint = tint; this.eye = eye;
                this.tile = tile; this.wet = wet; this.gore = gore; this.flap = flap; this.writhe = writhe;
            }
        }

        private static Color C(float r, float g, float b) => new Color(r, g, b);
        private static readonly Color Red = C(1f, .10f, .03f), Amber = C(1f, .50f, .08f), Sick = C(.55f, 1f, .15f),
            Cold = C(.55f, .85f, 1f), Milk = C(.95f, .93f, .75f), Violet = C(.65f, .25f, 1f);

        private static readonly Dictionary<string, Look> Looks = new Dictionary<string, Look>(StringComparer.Ordinal)
        {
            ["minotaur"] = new Look("fur", 2.3f, C(1.3f, 1.1f, 1f), Red, gore: .32f),
            ["cerberus"] = new Look("fur", 1.5f, C(.9f, .75f, .75f), Amber, wet: .6f, gore: .32f),
            ["crimson-jack"] = new Look("cloth", 1.95f, C(.75f, .35f, .32f), Milk, gore: .6f),
            ["clown"] = new Look("dead", 1.9f, C(1.25f, 1.1f, 1.1f), Milk, wet: .7f, gore: 1f),
            ["scarecrow"] = new Look("cloth", 1.95f, C(1f, .85f, .6f), Amber, wet: .1f, gore: .6f),
            ["darkness"] = new Look("smoke", 2.2f, C(.3f, .28f, .36f), Violet, gore: 0f, writhe: 1f),
            ["brute"] = new Look("dead", 2.2f, C(.85f, .8f, .7f), Milk, gore: .8f),
            ["spitter"] = new Look("dead", 1.85f, C(.85f, .85f, .5f), Sick, wet: 1f, gore: .4f),
            ["deep-one"] = new Look("slime", 2.1f, C(.7f, 1f, .9f), Sick, wet: 1f, gore: .3f),
            ["shoggoth"] = new Look("slime", 2.2f, C(.9f, .8f, 1f), Sick, wet: 1f, gore: .4f, writhe: .8f),
            ["star-spawn"] = new Look("slime", 2.0f, C(1.3f, 1.2f, .9f), Violet, wet: .9f, gore: .5f, writhe: 1f),
            ["queen"] = new Look("chitin", 1.8f, C(1.2f, .8f, .6f), Red, wet: .9f, gore: .4f),
            ["hunter"] = new Look("scales", 2.1f, C(1f, 1f, .8f), Amber, wet: .7f, gore: .4f),
            ["moult"] = new Look("chitin", 2.1f, C(.9f, 1.3f, 1.5f), Red, wet: 1f, gore: .5f),
            ["llorona"] = new Look("dead", 1.9f, C(1.15f, 1.2f, 1.3f), Cold, wet: .8f, gore: .25f, writhe: .8f),
            ["hanged"] = new Look("dead", 2.2f, C(1f, .95f, .85f), Milk),
            ["drowned"] = new Look("dead", 1.8f, C(.6f, .9f, .9f), Milk, wet: 1f, gore: .2f),
            ["demon"] = new Look("char", 2.3f, C(1f, .75f, .7f), Red, writhe: .5f),
            ["lamp"] = new Look("smoke", 2.2f, C(.75f, .75f, .85f), Amber, gore: 0f, writhe: .9f),
            ["dracula"] = new Look("dead", 2.0f, C(.55f, .45f, .5f), Red, gore: .7f),
            ["camazotz"] = new Look("flesh", 1.8f, C(.55f, .4f, .4f), Red, wet: .7f, gore: .6f, flap: .45f),
            ["werewolf"] = new Look("fur", 2.1f, C(1.3f, 1.35f, 1.45f), Amber, gore: .32f),
            ["leviathan"] = new Look("scales", 2.2f, C(.6f, .9f, 1f), Amber, wet: 1f, gore: .3f),
            ["kraken"] = new Look("slime", 1.7f, C(1.1f, .7f, .65f), Amber, wet: 1f, gore: .4f, writhe: 1f),
            ["guardian"] = new Look("stone", 2.3f, C(.85f, .95f, .85f), Cold, wet: .1f, gore: .2f),
            ["golem"] = new Look("stone", 2.2f, C(1.2f, .85f, .65f), Amber, wet: .3f, gore: .6f),
            ["pharaoh"] = new Look("bandage", 2.0f, C(1f, .9f, .7f), Amber, wet: .1f),
            ["sage"] = new Look("cloth", 2.0f, C(.5f, .5f, .7f), Violet, wet: .2f, gore: .3f),
            ["fairy"] = new Look("flesh", 1.7f, C(1f, .85f, 1f), Sick, wet: .7f, flap: .2f),
            ["troll"] = new Look("dead", 2.3f, C(.75f, .85f, .6f), Amber, gore: .6f),
            ["talos"] = new Look("rust", 2.2f, C(1.3f, 1f, .6f), Amber, gore: .3f),
            ["mimic"] = new Look("rust", 1.9f, C(1.1f, 1.1f, 1.1f), Red, gore: .8f),
            ["mech"] = new Look("rust", 2.4f, C(.9f, .95f, .85f), Red),
            ["m-stalker"] = new Look("cloth", 1.6f, C(.9f, .6f, .6f), Red, gore: .6f),
            ["m-hound"] = new Look("fur", .8f, C(1f, .85f, .85f), Red, tile: 1.6f, gore: .32f),
            ["m-wolf"] = new Look("fur", 1.4f, C(1.2f, 1.1f, 1f), Amber, gore: .32f),
            ["m-imp"] = new Look("flesh", 1.1f, C(.9f, .5f, .45f), Amber, tile: 1.6f, wet: .7f, flap: .3f),
            ["m-thrall"] = new Look("dead", 1.6f, C(.9f, .8f, .85f), Red, gore: .8f),
            ["m-zombie"] = new Look("dead", 1.65f, C(.9f, .95f, .8f), Milk, gore: .8f),
            ["m-mummy"] = new Look("bandage", 1.65f, C(.9f, .8f, .65f), Amber, wet: .1f),
            ["m-bat"] = new Look("flesh", .7f, C(.45f, .3f, .3f), Red, tile: 2f, wet: .7f, flap: .9f),
            ["m-wraith"] = new Look("dead", 1.5f, C(.6f, .85f, 1f), Cold, wet: 1f, gore: .2f, writhe: .8f),
            ["m-shade"] = new Look("smoke", 1.5f, C(.3f, .3f, .38f), Red, gore: 0f, writhe: 1f),
            ["m-root"] = new Look("stone", .9f, C(.8f, 1f, .6f), Sick, tile: 1.8f, writhe: .6f),
            ["m-wisp"] = new Look("flesh", .5f, C(.9f, .8f, 1.1f), Violet, tile: 3f, flap: .6f),
            ["m-spider"] = new Look("chitin", .45f, C(1f, .8f, .7f), Red, tile: 2.5f, wet: .9f),
            ["m-drone"] = new Look("rust", .4f, Color.white, Red, tile: 2.5f, gore: .3f),
            ["m-spiderbot"] = new Look("rust", .5f, C(1.1f, .9f, .7f), Red, tile: 2.5f, gore: .3f),
            ["m-gnome"] = new Look("dead", .7f, C(1f, .85f, .7f), Sick, tile: 2f, gore: .7f),
            ["m-grey"] = new Look("dead", 1.3f, C(.9f, .95f, 1f), C(.1f, .1f, .12f), wet: .9f, gore: .3f),
            // Decorations of RoomScares, never a real enemy.
            ["s-hidden"] = new Look("dead", 1.9f, C(1.2f, 1.15f, 1.1f), Milk, wet: .8f, gore: .7f, writhe: .6f),
            ["s-statue"] = new Look("stone", 1.8f, C(.85f, .85f, .82f), C(.05f, .05f, .05f), wet: .05f, gore: .12f, writhe: 0f),
            ["s-peeker"] = new Look("dead", 1.85f, C(1.1f, 1.05f, 1f), Milk, wet: .5f, gore: .35f),
            ["m-cultist"] = new Look("slime", 1.7f, C(.8f, .75f, .7f), Sick, wet: .6f, writhe: .5f),
        };

        // Same sculpt, another skin.
        private static readonly Dictionary<string, string> Sculpts = new Dictionary<string, string>(StringComparer.Ordinal)
            { ["m-mummy"] = "m-zombie", ["m-shade"] = "m-wraith", ["m-wisp"] = "fairy",
                ["s-hidden"] = "llorona", ["s-statue"] = "m-cultist", ["s-peeker"] = "m-grey" };

        public static IEnumerable<string> Keys => Looks.Keys;

        /// <summary>The walls this phone knows of.</summary>
        public static List<WallPanel> Walls;
        /// <summary>ALL-STOP and host pause: every monster holds still.</summary>
        public static bool Paused;

        private Transform model;
        internal Vector3 SculptPosition => model ? model.position : transform.position;
        internal static readonly List<MonsterBody> Active = new List<MonsterBody>(32);
        // x reach, y impact, z guard, w signed attention. Shared with the procedural sculpt and shadow passes.
        internal Vector4 Reaction { get; private set; }
        private Vector4 impulse;
        private float glanceSign = 1;
        private static readonly int ReactionId = Shader.PropertyToID("_Reaction");
        // Cache only the sculpt renderers, before adding its contact quad.
        internal Renderer[] LampParts { get; private set; }
        internal bool CastsLampShadow => model && !embedded && !veiled && form>.1f && isActiveAndEnabled;
        float lampHeight, lampSeed;
        internal Vector4 LampPose => new Vector4(lampHeight,slump,Posture==MonsterPosture.CrouchedPeek?1:0,
            .025f*Mathf.Sin((age+lampSeed)*.9f)*(1-slump));
        private GameObject contactShadow;
        private Material material, shadowMat;
        private Material[] fuzz;   // the body first, then the loose fibres of a felt monster. Nearly always just the body
        private float poseHeld;
        private bool restyleDue;   // the look changed, and the ring that brings it is not here yet
        private MonsterSkeletonRig skeletonRig;
        private static Texture2D shadowTex;
        private float age, form, slump, headSnapRad, headSnapDecay, moveSpeed;
        private Vector3 lastModelPos;
        private bool hasLastModelPos;
        private bool veiled, embedded;

        public string Key { get; private set; }
        /// <summary>Optional server monster ID ("boss" or enemy id) used to bind live host MotionBricks streams.</summary>
        public string StreamId { get; set; }
        public float Height { get; private set; }
        public bool IsRigged => skeletonRig != null && skeletonRig.IsValid;
        public bool Stunned { get; set; }
        /// <summary>It can be struck now: a red edge.</summary>
        public bool Alert { get; set; }
        /// <summary>Uncanny posture: Normal, FacingCorner (Blair Witch), FrozenMidStride, CrouchedPeek, or HeadSnap.</summary>
        public MonsterPosture Posture { get; set; }
        /// <summary>Extra retroreflective eye-shine boost (0..2) so eyes glint in deep darkness before the body resolves.</summary>
        public float EyeShine { get; set; } = 0.6f;

        // HIVE v4 co-evolution mutation modulation & spawn-time inheritance hook
        public static Action<MonsterBody> OnApplyActiveHiveMutation;
        private float hivePostureHunch;
        private float hiveSprintMult = 1f;
        private float hiveNeckTwitchRate;
        private float hiveAggression = 1f;
        private float hiveRecoverySec = 1.8f;
        private float hiveHeadTilt;
        private float hiveLimbReach;
        private float hiveTwitchTimer;
        private bool hiveForcedCrouch;
        private float headlessSurgeUntil;
        public bool PersistHeadless { get; private set; }
        public bool ThrowSeveredHead { get; private set; }
        public bool StalkBehindGaze { get; private set; }
        public bool SilentApproach { get; private set; }
        public bool HuntFlashlightBeam { get; private set; }
        public float HiveAggression => hiveAggression;
        public float HiveRecoveryWindowSec => hiveRecoverySec;
        public bool HasHiveMutation =>
            hivePostureHunch > 0.01f ||
            Mathf.Abs(hiveSprintMult - 1f) > 0.01f ||
            hiveNeckTwitchRate > 0.01f ||
            Mathf.Abs(hiveAggression - 1f) > 0.01f ||
            PersistHeadless ||
            ThrowSeveredHead ||
            StalkBehindGaze ||
            SilentApproach ||
            HuntFlashlightBeam;

        public void ApplyHiveMutation(
            float postureHunch,
            float sprintMultiplier,
            float neckTwitchRate,
            bool persistHeadless,
            bool throwSeveredHead,
            float aggressionCurve = 1f,
            float recoveryWindowSec = 1.8f,
            float headTilt = 0f,
            float limbReach = 0f,
            bool silentApproach = false,
            bool huntFlashlightBeam = false,
            bool stalkBehindGaze = false)
        {
            hivePostureHunch = Mathf.Clamp(postureHunch, 0f, 1.5f);
            hiveSprintMult = Mathf.Clamp(sprintMultiplier, 0.7f, 1.6f);
            hiveNeckTwitchRate = Mathf.Clamp(neckTwitchRate, 0f, 1.5f);
            hiveAggression = Mathf.Clamp(aggressionCurve, 0.7f, 1.6f);
            hiveRecoverySec = Mathf.Clamp(recoveryWindowSec, 0.8f, 4.0f);
            hiveHeadTilt = Mathf.Clamp(headTilt, 0f, 1.5f);
            hiveLimbReach = Mathf.Clamp(limbReach, 0f, 1.5f);
            PersistHeadless = persistHeadless;
            ThrowSeveredHead = throwSeveredHead;
            StalkBehindGaze = stalkBehindGaze;
            SilentApproach = silentApproach;
            HuntFlashlightBeam = huntFlashlightBeam;
            EyeShine = huntFlashlightBeam ? 2f : Mathf.Clamp(0.6f + hiveNeckTwitchRate * 0.9f, 0.6f, 2f);
            if (hivePostureHunch >= 0.6f && Posture == MonsterPosture.Normal)
            {
                Posture = MonsterPosture.CrouchedPeek;
                hiveForcedCrouch = true;
            }
            else if (hivePostureHunch < 0.6f && hiveForcedCrouch && Posture == MonsterPosture.CrouchedPeek)
            {
                Posture = MonsterPosture.Normal;
                hiveForcedCrouch = false;
            }
        }

        public void TriggerHeadlessSurge(float durationSec = 4.5f)
        {
            headlessSurgeUntil = Time.unscaledTime + Mathf.Max(0.5f, durationSec);
            TriggerHeadSnap(glanceSign);
        }

        public float HiveMoveMultiplier(Vector3 eye, Vector3 look, Vector3 worldPos)
        {
            bool inView = PlaySpace.InView(eye, look, worldPos);
            bool beamOn = ARPartyHorror.Haunt.Bodycam.BodycamDarknessSettings.FlashlightIntensity > 0.2f;
            float gazeMult = StalkBehindGaze ? (inView ? 0.6f : 1.3f) : 1f;
            float beamMult = HuntFlashlightBeam ? (beamOn && inView ? 1.25f : (!beamOn ? 0.75f : 1f)) : 1f;
            float headlessMult = PersistHeadless && Time.unscaledTime < headlessSurgeUntil ? 1.25f : 1f;
            return hiveSprintMult * hiveAggression * gazeMult * beamMult * headlessMult;
        }

        public void ClearHiveMutation()
        {
            if (hiveForcedCrouch && Posture == MonsterPosture.CrouchedPeek)
                Posture = MonsterPosture.Normal;
            hiveForcedCrouch = false;
            headlessSurgeUntil = 0f;
            hivePostureHunch = 0f;
            hiveSprintMult = 1f;
            hiveNeckTwitchRate = 0f;
            hiveAggression = 1f;
            hiveRecoverySec = 1.8f;
            hiveHeadTilt = 0f;
            hiveLimbReach = 0f;
            hiveTwitchTimer = 0f;
            PersistHeadless = false;
            ThrowSeveredHead = false;
            StalkBehindGaze = false;
            SilentApproach = false;
            HuntFlashlightBeam = false;
            EyeShine = 0.6f;
        }

        internal void Notice(float strength, Vector3? eye)
        {
            impulse.z = Mathf.Max(impulse.z, strength);
            float side = eye.HasValue && model ? Vector3.Dot(eye.Value - model.position, model.right) : 0;
            glanceSign = Mathf.Abs(side) > .05f ? Mathf.Sign(side) : -glanceSign;
            impulse.w = glanceSign * (.5f + .5f * strength);
        }

        internal void Flinch() { impulse.y = 1; impulse.x = impulse.z = 0; }
        internal void Reach(float strength = 1) { impulse.x = Mathf.Max(impulse.x, strength); }

        private void ResetMotion()
        {
            Reaction = impulse = Vector4.zero;
            age = moveSpeed = slump = headSnapRad = 0;
            hasLastModelPos = false;
            if (model) skeletonRig?.ResetToRest();
        }

        /// <summary>Triggers an instant 0.12s neck-snap twitch toward the camera (e.g. when caught in the flashlight beam).</summary>
        public void TriggerHeadSnap(float directionSign = 1f)
        {
            headSnapRad = Mathf.Clamp(directionSign, -1f, 1f) * 1.15f;
            headSnapDecay = 1.6f;
        }

        /// <summary>Gives <paramref name="owner"/> a monster, or swaps the one it has. Null when the sculpt is not in the build.</summary>
        public static MonsterBody Ensure(GameObject owner, string key)
        {
            if (!owner.TryGetComponent(out MonsterBody body)) body = owner.AddComponent<MonsterBody>();
            if (body.asked == key) return body.model != null ? body : null;
            body.asked = key;
            return body.Build(key) ? body : null;
        }

        /// <summary>Drawn only inside the warding lens (see RoomScares).</summary>
        public bool Veiled
        {
            set
            {
                veiled = value;
                if (material != null) material.SetFloat("_Veiled", value ? 1f : 0f);
                UpdateShadowVisibility();
            }
        }

        /// <summary>Comes out of a real wall: only what is on this side is drawn. With an opening it is also seen behind it, through the opening.</summary>
        public void Embed(Vector3 at, Vector3 inward, Vector2 opening = default)
        {
            embedded = true;
            if (material != null) WallMounts.Cut(material, at, inward, opening);
            UpdateShadowVisibility();
        }

        /// <summary>A statue: no breath, no sway. <see cref="Pose"/> moves it.</summary>
        public bool Still { get; set; }

        /// <summary>Puts it somewhere at once, facing the player (or away when FacingCorner), at another moment of its movement.</summary>
        /// <param name="lean">Degrees it bends forward over its feet.</param>
        public void Pose(Vector3 eye, Vector3 floor, float moment, float lean = 0f)
        {
            if (model == null) return;
            Vector3 look = Posture == MonsterPosture.FacingCorner ? floor - eye : eye - floor;
            look.y = 0f;
            model.SetPositionAndRotation(floor, look.sqrMagnitude < 0.0001f ? model.rotation : Quaternion.LookRotation(look, Vector3.up) * Quaternion.Euler(lean, 0f, 0f));
            age = moment;
            Apply();
        }

        private string asked;

        private bool Build(string key)
        {
            Clear();
            if (key == null || !Looks.TryGetValue(key, out Look look)) return false;
            if (!Sculpts.TryGetValue(key, out string sculpt)) sculpt = key;
            var prefab = Resources.Load<GameObject>("Monsters/" + sculpt);
            Shader shader = HauntStyle.MonsterShader();
            if (shader == null) shader = Shader.Find(ShaderName);
            Mesh proxy = HauntStyle.Proxy(sculpt);   // baked blocks or folded paper, on the same bones
            if (prefab == null || shader == null)
            {
                Debug.LogWarning("[MonsterBody] missing sculpt or shader for " + key);
                return false;
            }

            Key = key;
            Height = look.height;
            material = new Material(shader) { name = "Monster " + key };
            material.SetTexture("_Skin", Resources.Load<Texture2D>("Monsters/skin-" + look.skin));
            material.SetColor("_Tint", look.tint);
            material.SetColor("_Eye", look.eye);
            material.SetFloat("_Tile", look.tile);
            material.SetFloat("_Wet", look.wet);
            material.SetFloat("_Gore", look.gore);
            material.SetFloat("_Flap", look.flap);
            material.SetFloat("_Writhe", look.writhe);
            material.SetFloat("_Scuttle", key == "m-spider" || key == "m-spiderbot" || key == "queen" ? 1 : 0);
            material.SetFloat("_Seed", (GetInstanceID() & 1023) / 1024f);

            model = Instantiate(prefab, transform, false).transform;
            model.name = "Monster " + key;
            float sculptHeight = 0.1f;
            bool hasSkinned = false;
            foreach (var smr in model.GetComponentsInChildren<SkinnedMeshRenderer>())
            {
                hasSkinned = true;
                smr.sharedMaterial = material;
                smr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                smr.receiveShadows = false;
                smr.updateWhenOffscreen = false;
                smr.gameObject.layer = 2; // Ignore Raycast
                // N1: Transform mesh bounds into model-local Y-up space (FBX mesh space is Z-up; axis fix sits on node transform).
                Bounds meshBox = smr.sharedMesh != null ? smr.sharedMesh.bounds : smr.localBounds;
                Matrix4x4 toModel = model.worldToLocalMatrix * smr.transform.localToWorldMatrix;
                Vector3 c = meshBox.center, e = meshBox.extents;
                for (int ix = -1; ix <= 1; ix += 2)
                    for (int iy = -1; iy <= 1; iy += 2)
                        for (int iz = -1; iz <= 1; iz += 2)
                        {
                            Vector3 corner = toModel.MultiplyPoint3x4(c + new Vector3(ix * e.x, iy * e.y, iz * e.z));
                            sculptHeight = Mathf.Max(sculptHeight, corner.y);
                        }
                // N10: Keep Unity's imported root-bone-space culling bounds and expand them rather than overwriting with mesh space.
                Bounds cullBox = smr.localBounds;
                cullBox.Expand(look.height * 0.65f);
                if (proxy != null) smr.sharedMesh = proxy;   // after measuring: every look stands equally tall
                smr.localBounds = cullBox;
            }
            foreach (var part in model.GetComponentsInChildren<MeshRenderer>())
            {
                part.sharedMaterial = material;
                part.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                part.receiveShadows = false;
                part.gameObject.layer = 2; // Ignore Raycast
                MeshFilter mf = part.GetComponent<MeshFilter>();
                if (mf != null && mf.sharedMesh != null)
                {
                    Bounds box = mf.sharedMesh.bounds;
                    sculptHeight = Mathf.Max(sculptHeight, box.max.y);
                    box.Expand(look.height * 0.5f); // the shader moves points past the mesh's own box
                    if (proxy != null) mf.sharedMesh = proxy;
                    part.localBounds = box;
                }
            }
            material.SetFloat("_Height", sculptHeight);
            model.localScale *= look.height / sculptHeight;
            if (hasSkinned)
            {
                var rig = new MonsterSkeletonRig(model, look.height, key);
                if (rig.IsValid)
                {
                    skeletonRig = rig;
                    material.EnableKeyword("HAUNT_SKINNED");
                }
            }
            hasLastModelPos = false;
            moveSpeed = 0f;
            LampParts = model.GetComponentsInChildren<Renderer>(true);
            HauntStyle.Dress(material, key, look.skin, look.height, sculptHeight, proxy != null);
            fuzz = HauntStyle.Fuzz(material);
            if (fuzz.Length > 1) foreach (Renderer part in LampParts) part.sharedMaterials = fuzz;
            lampHeight = IsRigged ? 0 : sculptHeight;
            lampSeed = (GetInstanceID() & 1023) * (17f/1024f);
            BuildContactShadow(look.height);
            if (!key.StartsWith("s-", StringComparison.Ordinal))
                OnApplyActiveHiveMutation?.Invoke(this);
            Apply();
            return true;
        }

        private void BuildContactShadow(float height)
        {
            if (shadowTex == null)
            {
                const int n = 64;
                shadowTex = new Texture2D(n, n, TextureFormat.RGBA32, false) { name = "MonsterContactShadow", wrapMode = TextureWrapMode.Clamp };
                var px = new Color32[n * n];
                for (int y = 0; y < n; y++)
                    for (int x = 0; x < n; x++)
                    {
                        float dx = (x + 0.5f) / n * 2f - 1f, dy = (y + 0.5f) / n * 2f - 1f;
                        float a = Mathf.Pow(Mathf.Clamp01(1f - Mathf.Sqrt(dx * dx + dy * dy)), 1.9f) * 0.68f;
                        px[y * n + x] = new Color32(4, 3, 6, (byte)(a * 255f));
                    }
                shadowTex.SetPixels32(px);
                shadowTex.Apply(false, false);
            }
            Shader s = Shader.Find("Sprites/Default");
            if (s == null) return;
            shadowMat = new Material(s) { mainTexture = shadowTex };
            contactShadow = GameObject.CreatePrimitive(PrimitiveType.Quad);
            contactShadow.name = "ContactShadow";
            contactShadow.layer = 2;
            RoomHauntEffects.Release(contactShadow.GetComponent<Collider>());
            RoomHauntEffects.Dress(contactShadow.GetComponent<MeshRenderer>(), shadowMat);
            contactShadow.transform.SetParent(model, false);
            contactShadow.transform.localPosition = new Vector3(0f, 0.015f, 0f);
            contactShadow.transform.localRotation = Quaternion.Euler(90f, 0f, 0f);
            float diameter = Mathf.Clamp(height * 0.42f, 0.35f, 1.05f) / Mathf.Max(model.localScale.x, 0.01f);
            contactShadow.transform.localScale = new Vector3(diameter, diameter, 1f);
        }

        private void OnEnable()
        {
            form = 0f;
            FlashlightShadows.Join(this);
            if (!string.IsNullOrEmpty(Key) && !Key.StartsWith("s-", StringComparison.Ordinal))
                OnApplyActiveHiveMutation?.Invoke(this);
        }

        /// <summary>
        /// Feet on <paramref name="floor"/>, facing the player. It never stands inside the player: anyone closer than arm's length
        /// sees it step back.
        /// </summary>
        public void Stand(Vector3 floor, Vector3 eye, Vector3 look)
        {
            if (model == null) return;
            Vector3 away = floor - eye;
            away.y = 0f;
            float room = Mathf.Max(PlaySpace.SafeRadius, 0.6f + Height * 0.4f);
            if (away.magnitude < room)
            {
                if (away.sqrMagnitude < 0.0025f) { away = look; away.y = 0f; }
                if (away.sqrMagnitude < 0.0001f) away = Vector3.forward;
                away = away.normalized * room;
                floor = new Vector3(eye.x + away.x, floor.y, eye.z + away.z);
                if (Walls != null) floor = WallGuard.Pull(Walls, eye, floor, 0.3f);   // stepping back must not take it through the wall
            }
            Quaternion facing = Quaternion.LookRotation(Posture == MonsterPosture.FacingCorner ? away.normalized : -away.normalized, Vector3.up);
            float dt = Paused ? 0f : Time.unscaledDeltaTime;
            model.SetPositionAndRotation(floor, form <= 0f ? facing : Quaternion.Slerp(model.rotation, facing, dt * (Posture == MonsterPosture.FrozenMidStride ? 0.4f : 3f)));
        }

        // ---------------------------------------------------------------- standing in the walked room
        private static readonly List<MonsterBody> Standing = new List<MonsterBody>();
        private static float nextCue;
        private Vector3? goal;
        private Vector3 stood;

        /// <summary>Where its feet are.</summary>
        public Vector3 Feet => stood;

        /// <summary>
        /// A monster of the haunt, whose place in the rules is <paramref name="node"/>. It stands on floor with room for it, not in the
        /// player's face and not in another monster, walks there, and is heard when it turns up out of sight.
        /// </summary>
        public void Haunt(Vector3 node, Vector3 eye, Vector3 look)
        {
            if (model == null) return;
            bool turnsUp = goal == null;
            if (turnsUp) Standing.Add(this);
            Standing.RemoveAll(b => b == null);
            var others = new List<Vector3>();
            foreach (MonsterBody other in Standing) if (other != this && other.goal.HasValue) others.Add(other.goal.Value);
            Vector3 to = PlaySpace.Choose(node, goal, eye, Height, others);
            goal = to;
            if (Walls != null) to = WallGuard.Pull(Walls, node, to, 0.3f);
            float dt = Paused ? 0f : Mathf.Min(Time.unscaledDeltaTime, 0.1f);
            stood = turnsUp ? to : Vector3.MoveTowards(stood, to, PlaySpace.Pace(eye, look, stood, to) * HiveMoveMultiplier(eye, look, stood) * dt);
            stood.y = to.y;
            Stand(stood, eye, look);
            stood = model.position;   // the player walked into it: it goes on from where it was pushed
            if (!turnsUp || Stunned || SilentApproach || Time.unscaledTime < nextCue || PlaySpace.InView(eye, look, stood)) return;
            nextCue = Time.unscaledTime + 2f;
            string voice = HauntSoundLogic.VoiceOf(Key);
            if (voice != null) HauntSounds.Play(voice, 0.8f, stood + Vector3.up * Height * 0.8f);
        }

        private void Leave() { goal = null; Standing.Remove(this); }
        private void OnDisable() { FlashlightShadows.Leave(this); Leave(); ResetMotion(); }

        private void LateUpdate() { Advance(Paused ? 0f : Time.unscaledDeltaTime); }

        public void Advance(float dt)
        {
            if (restyleDue && RippleHere()) Rebuild(true);
            if (material == null || Paused) return;
            bool frozen = Still || Posture == MonsterPosture.FrozenMidStride;
            if (!frozen)
            {
                age += dt * (Stunned ? 0.35f : hiveSprintMult);
                float twitchRate = PersistHeadless && Stunned ? Mathf.Max(hiveNeckTwitchRate, 0.7f) : hiveNeckTwitchRate;
                if (twitchRate > 0.25f)
                {
                    hiveTwitchTimer += dt * twitchRate;
                    if (hiveTwitchTimer >= 2.2f)
                    {
                        hiveTwitchTimer = 0f;
                        TriggerHeadSnap(glanceSign);
                    }
                }
                if (hiveLimbReach > 0.25f && !Stunned) impulse.x = Mathf.Max(impulse.x, hiveLimbReach * 0.55f);
                if (HauntSounds.MonsterVoiceEnvelope > 0.05f && !Stunned) impulse.x = Mathf.Max(impulse.x, HauntSounds.MonsterVoiceEnvelope * 0.28f);
                if (Stunned) impulse.x = impulse.z = 0;
                var cue = Reaction;
                cue.x = Mathf.MoveTowards(cue.x, impulse.x, dt * 8);
                cue.y = Mathf.MoveTowards(cue.y, impulse.y, dt * 18);
                cue.z = Mathf.MoveTowards(cue.z, impulse.z, dt * 9);
                cue.w = Mathf.MoveTowards(cue.w, impulse.w, dt * 8);
                Reaction = cue;
                impulse.x = Mathf.MoveTowards(impulse.x, 0, dt * 2.6f);
                impulse.y = Mathf.MoveTowards(impulse.y, 0, dt * 2.8f);
                impulse.z = Mathf.MoveTowards(impulse.z, 0, dt * 2.1f);
                impulse.w = Mathf.MoveTowards(impulse.w, 0, dt * 1.65f);
            }
            form = Mathf.MoveTowards(form, 1f, dt / 0.9f);
            float recoverRate = 4.5f / Mathf.Max(0.8f, hiveRecoverySec);
            float slumpTarget = Stunned ? (PersistHeadless ? 0.35f : 1f) : 0f;
            slump = Mathf.MoveTowards(slump, slumpTarget, dt * recoverRate);
            if (Mathf.Abs(headSnapRad) > 0.001f) headSnapRad = Mathf.MoveTowards(headSnapRad, 0f, dt * headSnapDecay);

            if (model != null && dt > 0.0001f)
            {
                Vector3 pos = model.position;
                if (hasLastModelPos)
                {
                    Vector3 d = pos - lastModelPos;
                    d.y = 0f;
                    float instant = d.magnitude / dt;
                    moveSpeed = Mathf.Lerp(moveSpeed, Mathf.Min(instant, 4f), Mathf.Clamp01(dt * 8f));
                }
                lastModelPos = pos;
                hasLastModelPos = true;
            }

            if (IsRigged)
            {
                float pose = frozen ? 0f : HauntStyle.PoseStep(ref poseHeld, dt);   // stop motion: the limbs wait for the next step
                if (frozen || pose > 0f) Pose(pose);
            }
            Apply();
        }

        private void Apply()
        {
            material.SetFloat("_Age", age);
            material.SetVector(ReactionId, Reaction);
            material.SetFloat("_Form", form);
            material.SetFloat("_Slump", slump);
            material.SetFloat("_Alert", Alert ? 0.55f + 0.45f * Mathf.Sin(age * 3f) : 0f);
            float crouch = Mathf.Clamp01((Posture == MonsterPosture.CrouchedPeek ? 1f : 0f) + hivePostureHunch * 0.45f);
            float stiff = Posture == MonsterPosture.FacingCorner || Posture == MonsterPosture.FrozenMidStride ? 1f : 0f;
            material.SetVector("_Posture", new Vector4(headSnapRad + hiveHeadTilt * 0.25f, crouch, stiff, EyeShine));
            if (fuzz != null && fuzz.Length > 1) HauntStyle.Follow(fuzz);
            UpdateShadowVisibility();
        }

        private void UpdateShadowVisibility()
        {
            if (contactShadow == null) return;
            bool show = !veiled && !embedded && form > 0.05f;
            if (contactShadow.activeSelf != show) contactShadow.SetActive(show);
            if (show && shadowMat != null) shadowMat.color = new Color(1f, 1f, 1f, Mathf.Clamp01(form));
        }

        /// <summary>
        /// For presenters that mark a boss with floating words: stands the boss under the words. Its bare name is hidden (you can see
        /// what it is); a state such as "Stunned" stays, above its head.
        /// </summary>
        public static void Under(TextMesh words, string key, string bareName, float wordsHeight, Camera camera)
        {
            if (words == null || camera == null || !words.gameObject.activeSelf) return;
            MonsterBody body = Ensure(words.gameObject, key);
            if (body == null) return; // no sculpt: the words still say where it is
            string prevStream = body.StreamId;
            body.StreamId = "boss";
            if (prevStream != "boss" && !string.IsNullOrEmpty(body.Key) && !body.Key.StartsWith("s-", StringComparison.Ordinal))
                OnApplyActiveHiveMutation?.Invoke(body);
            Vector3 floor = words.transform.position - Vector3.up * wordsHeight;
            body.Stunned = SaysStunned(words.text);
            words.GetComponent<MeshRenderer>().enabled = words.text != bareName;
            body.Haunt(floor, camera.transform.position, camera.transform.forward);
            Vector3 feet = body.Feet;
            Quaternion facing = body.model.rotation;
            words.transform.position = feet + Vector3.up * (body.Height + 0.15f);
            body.model.SetPositionAndRotation(feet, facing);   // it is the words' child and must not go along
        }

        /// <summary>A pooled marker that no longer marks a boss.</summary>
        public static void Release(TextMesh words)
        {
            if (words == null || !words.TryGetComponent(out MonsterBody body) || body.asked == null) return;
            body.asked = null;
            body.Clear();
            words.GetComponent<MeshRenderer>().enabled = true;
        }

        private static readonly string[] StunnedWords =
            { "tunned", "DOWN", "down", "PINNED", "sunk", "Quiet", "Suppressed", "Withdrawn", "BURN HIM", "dead", "rooted" };

        public static bool SaysStunned(string text)
        {
            if (text != null)
                foreach (string word in StunnedWords)
                    if (text.Contains(word)) return true;
            return false;
        }

        private void Clear()
        {
            Leave();
            Key = null;
            LampParts = null;
            Stunned = Alert = veiled = embedded = false;
            StreamId = null;
            Still = false;
            Posture = MonsterPosture.Normal;
            ClearHiveMutation();
            ResetMotion();
            form = slump = 0f;
            if (model != null) Kill(model.gameObject);
            KillMaterials();
            model = null;
            skeletonRig = null;
            contactShadow = null;
            material = null;
            shadowMat = null;
            fuzz = null;
            poseHeld = 0f;
            restyleDue = false;
            hasLastModelPos = false;
            moveSpeed = 0f;
        }

        private void KillMaterials()
        {
            if (material != null) Kill(material);
            if (shadowMat != null) Kill(shadowMat);
            for (int i = 1; fuzz != null && i < fuzz.Length; i++) Kill(fuzz[i]);
        }

        /// <summary>
        /// The look changed: every monster is built again where it stands. While a ring brings the new look (HauntStyle.IsRippling) each one
        /// waits for it, stays solid and changes under it. KidMode never waits. Without a ring it forms up again, as it did when it came.
        /// </summary>
        internal static void Restyle()
        {
            foreach (MonsterBody b in Active.ToArray())
            {
                if (b == null || b.model == null || b.embedded) continue;   // one that is halfway through a wall is gone in seconds
                if (BodycamDarknessSettings.KidMode || b.RippleHere()) b.Rebuild(HauntStyle.IsRippling);
                else b.restyleDue = true;
            }
        }

        private bool RippleHere() => model == null || HauntStyle.RippleReached(Camera.main, model.position + Vector3.up * (Height * 0.5f));

        // solid: it is in the room already, so it keeps its form, its slump and its stride instead of vanishing.
        private void Rebuild(bool solid)
        {
            restyleDue = false;
            if (model == null || embedded) return;
            var (stream, wasVeiled, still, posture, stunned, alert) = (StreamId, veiled, Still, Posture, Stunned, Alert);
            var (wasGoal, wasStood, at, facing, wasAge) = (goal, stood, model.position, model.rotation, age);
            var (wasForm, wasSlump, speed) = (form, slump, moveSpeed);
            float wasSurgeUntil = headlessSurgeUntil;
            bool wasForcedCrouch = hiveForcedCrouch;
            if (!Build(asked)) return;
            StreamId = stream; Veiled = wasVeiled; Still = still; Posture = posture; Stunned = stunned; Alert = alert;
            if (!string.IsNullOrEmpty(Key) && !Key.StartsWith("s-", StringComparison.Ordinal))
                OnApplyActiveHiveMutation?.Invoke(this);
            headlessSurgeUntil = wasSurgeUntil;
            if (Posture != MonsterPosture.Normal && Posture != MonsterPosture.CrouchedPeek)
                hiveForcedCrouch = false;
            else if (!hiveForcedCrouch && wasForcedCrouch && Posture == MonsterPosture.CrouchedPeek)
                Posture = MonsterPosture.Normal;
            goal = wasGoal; stood = wasStood; age = wasAge;
            if (goal.HasValue) Standing.Add(this);
            model.SetPositionAndRotation(at, facing);
            if (solid)
            {
                form = wasForm; slump = wasSlump; moveSpeed = speed;
                lastModelPos = at; hasLastModelPos = true;
                Pose(0.3f);   // long enough to end its crossfades: it must not be seen in the pose it was modelled in, not even at ALL-STOP
            }
            Apply();
        }

        private void Pose(float dt)
        {
            if (!IsRigged) return;
            bool frozen = Still || Posture == MonsterPosture.FrozenMidStride;
            skeletonRig.Apply(dt, age, frozen ? 0f : moveSpeed, Posture, Stunned, Alert, headSnapRad, frozen ? null : StreamId, frozen ? null : Key, Reaction);
        }

        private static void Kill(UnityEngine.Object o)
        {
            if (Application.isPlaying) Destroy(o); else DestroyImmediate(o);
        }

        private void OnDestroy() { KillMaterials(); }
    }
}
