using System;
using System.Collections.Generic;
using Haunt.VisualSuite;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using Object = UnityEngine.Object;

/// <summary>The standalone, untracked sample. No part of the package loads this scene in Haunt.</summary>
[DefaultExecutionOrder(-140)]
public sealed class WindmillHollow : MonoBehaviour
{
    public TextAsset Village;
    public Shader SurfaceShader, SkyShader;
    public Camera View { get; private set; }
    public Transform Avatar { get; private set; }
    public SpellcraftControls Controls { get; private set; }
    public WizardActions Actions { get; private set; }
    public VisualEffects Looks { get; private set; }

    [Serializable] sealed class Plan
    {
        public Vector3 sails, gem;
        public Shape[] shapes;
        public Batch[] batches;
    }
    [Serializable] sealed class Shape { public float[] v, n; public int[] i; }
    [Serializable] sealed class Batch
    {
        public int id, pivot, shape;
        public string tint;
        public bool glow, shades, solid;
        public float[] poses;
    }

    readonly List<Object> allocated = new List<Object>();
    Transform sails, gem, head;
    Vector3 gemOrigin;
    float yaw, pitch, clock;
    bool dragging;
    Vector2 last, walkOrigin, walkInput;
    int walkFinger = -1, lookFinger = -1;
    float TouchScale => Mathf.Clamp(Mathf.Min(Screen.width, Screen.height) / 440f, .8f, 3.1f);
    float WalkRadius => 42f * TouchScale;
    const float Eye = 1.72f;
    const int StructureLayer = 10;
    const int FloorLayer = 11;
    const int Solids = 1 << StructureLayer;
    const int Ground = 1 << FloorLayer;
    T Own<T>(T obj) where T : Object { allocated.Add(obj); return obj; }
    Transform Root(string label, Vector3 position, Transform parent = null)
    {
        var item = new GameObject(label).transform;
        item.SetParent(parent ? parent : transform, false);
        item.localPosition = position;
        return item;
    }

    void Awake()
    {
        bool mobile = Application.isMobilePlatform;
        Application.targetFrameRate = mobile ? 60 : 120;
        QualitySettings.vSyncCount = mobile ? 0 : 1;
        if (!Village || !SurfaceShader || !SkyShader)
            throw new InvalidOperationException("Rebuild the sample through Spellcraft > Prepare village.");
        Avatar = Root("Walker", new Vector3(.5f,0,-9.45f));
        head = Root("Look", Vector3.up * Eye, Avatar);
        View = Root("First person", Vector3.zero, head).gameObject.AddComponent<Camera>();
        View.tag = "MainCamera";
        View.fieldOfView = 60;
        View.nearClipPlane = .055f;
        View.farClipPlane = 180;
        View.clearFlags = CameraClearFlags.Skybox;
        View.backgroundColor = new Color(.34f, .57f, .93f);
        View.GetUniversalAdditionalCameraData().requiresDepthTexture = true;
        View.GetUniversalAdditionalCameraData().renderPostProcessing = false;
        LookAt(new Vector3(-2.98f,2.33f,.22f));
        var sunlight = Root("Late morning", Vector3.zero).gameObject.AddComponent<Light>();
        sunlight.type = LightType.Directional;
        sunlight.transform.rotation = Quaternion.LookRotation(new Vector3(14,-23,12));
        sunlight.color = new Color(1,.91f,.79f);
        sunlight.intensity = .84f;
        sunlight.shadows = mobile ? LightShadows.None : LightShadows.Soft;
        sunlight.shadowNormalBias = .22f;
        sunlight.shadowBias = .07f;
        RenderSettings.sun = sunlight;
        RenderSettings.skybox = Own(new Material(SkyShader));
        RenderSettings.ambientMode = AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = new Color(.68f,.79f,.98f);
        RenderSettings.ambientGroundColor = new Color(.48f,.32f,.25f);
        BuildVillage();
        Physics.SyncTransforms();

        Looks = View.gameObject.AddComponent<VisualEffects>();
        Looks.Quality = mobile ? VisualEffectsQuality.Low : VisualEffectsQuality.High;
        Looks.Clouds = true;
        Looks.CloudSunDirection = new Vector3(-.28f, .40f, .93f);
        Looks.PaperDepthRange = 32;
        Looks.AsciiScale = mobile ? .8f : 1f;
        Looks.CloudLayers = new[] {
            Cloud(new Vector3(-9,19,46), new Vector3(23,12,14)),
            Cloud(new Vector3(23,22,63), new Vector3(24,13,17)),
            Cloud(new Vector3(-40,19,8), new Vector3(27,11,19)),
            Cloud(new Vector3(20,16,-34), new Vector3(47,14,19))
        };
        Actions = gameObject.AddComponent<WizardActions>();
        Actions.Avatar = Avatar;
        Actions.ViewCamera = View;
        Actions.TrackedView = false;
        Actions.AllowUntrackedCameraPunch = true;
        Actions.Quality = mobile ? WizardQuality.Mobile : WizardQuality.High;
        Actions.SurfaceLayers = Actions.ProjectileLayers = Ground | Solids;
        Controls = gameObject.AddComponent<SpellcraftControls>();
        Controls.Configure(Actions, Looks);
        Controls.AimRayProvider = Aim;
        Controls.PointerAims = false;
        Controls.DestinationResolver = TryStep;
        Controls.ShowDesktopLauncher = true;
        Controls.PanelVisible = !mobile;
        if (Array.IndexOf(Environment.GetCommandLineArgs(), "-verifySpellcraft") >= 0)
            gameObject.AddComponent<VerifyPlayer>();
    }

    VisualCloud Cloud(Vector3 center, Vector3 size)
    {
        var cloud = Root("Cloud bank", center).gameObject.AddComponent<VisualCloud>();
        cloud.Size = size;
        cloud.Density = .94f;
        return cloud;
    }

    public Ray Aim() => new Ray(View.transform.position, View.transform.forward);
    public void LookAt(Vector3 point)
    {
        Vector3 euler = Quaternion.LookRotation(point - head.position).eulerAngles;
        yaw = euler.y;
        pitch = Mathf.DeltaAngle(0, euler.x);
        head.rotation = Quaternion.Euler(pitch, yaw, 0);
    }

    // Each sample shape is stored once. Bake static vertices by semantic group, keeping the
    // exposed transforms for the sails, magical stone and interactive physics proxies.
    void BuildVillage()
    {
        Plan plan = JsonUtility.FromJson<Plan>(Village.text);
        sails = Root("Mill sails", plan.sails);
        gem = Root("Waystone", gemOrigin = plan.gem);
        var anchors = new[] { Root("Windmill Hollow", Vector3.zero), sails, gem };
        var paint = Own(new Material(SurfaceShader) { name = "Courtyard colors" });
        foreach (Batch batch in plan.batches)
        {
            var source = plan.shapes[batch.shape];
            if (!ColorUtility.TryParseHtmlString("#" + batch.tint, out var color)) throw new FormatException(batch.tint);
            color = color.linear;
            color.a = batch.glow ? 1f : 0f;
            int count = batch.poses.Length / 10;
            int stride = source.v.Length / 3;
            var vertices = new Vector3[count * stride];
            var normals = new Vector3[vertices.Length];
            var colors = new Color32[vertices.Length];
            var indices = new int[count * source.i.Length];
            Transform holder = Root(SemanticCatalog.At(batch.id - 1).name, Vector3.zero, anchors[batch.pivot]);
            for (int k = 0; k < count; k++)
            {
                float[] pose = batch.poses;
                int start = k * 10, offset = stride * k;
                var p = Triple(pose, start);
                var rotation = new Quaternion(pose[start+3], pose[start+4], pose[start+5], pose[start+6]).normalized;
                var scale = Triple(pose, start+7);
                var matrix = Matrix4x4.TRS(p, rotation, scale);
                var normal = matrix.inverse.transpose;
                for (int v = 0; v < stride; v++)
                {
                    vertices[offset+v] = matrix.MultiplyPoint3x4(Triple(source.v, 3*v));
                    normals[offset+v] = normal.MultiplyVector(Triple(source.n, 3*v)).normalized;
                    colors[offset+v] = color;
                }
                for (int i = 0; i < source.i.Length; i++) indices[k * source.i.Length + i] = source.i[i] + offset;
                if (batch.solid || batch.id == 7 || (batch.id == 12 && scale.x > 2 && scale.z > 3))
                {
                    Transform proxy = Root("Surface", p, holder);
                    proxy.localRotation = rotation;
                    proxy.gameObject.layer = batch.id == 62 || batch.id == 7 ? FloorLayer : StructureLayer;
                    proxy.gameObject.AddComponent<BoxCollider>().size = scale;
                }
            }
            var mesh = Own(new Mesh { name = holder.name });
            if (vertices.Length >= 65535) mesh.indexFormat = IndexFormat.UInt32;
            mesh.vertices = vertices;
            mesh.normals = normals;
            mesh.colors32 = colors;
            mesh.triangles = indices;
            mesh.RecalculateBounds();
            holder.gameObject.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = holder.gameObject.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = paint;
            renderer.shadowCastingMode = batch.shades ? ShadowCastingMode.On : ShadowCastingMode.Off;
            holder.gameObject.AddComponent<SemanticSurface>().CatalogNumber = batch.id;
        }
    }

    static Vector3 Triple(float[] a, int n) => new Vector3(a[n], a[n+1], a[n+2]);

    bool Clear(Vector3 feet)
    {
        return Mathf.Abs(feet.x) < 14 && feet.z > -16 && feet.z < 18 &&
            !Physics.CheckCapsule(feet + Vector3.up*.29f, feet + Vector3.up*1.44f, .23f, Solids, QueryTriggerInteraction.Ignore);
    }

    bool TryStep(Ray ray, out Vector3 result)
    {
        var direction = Vector3.ProjectOnPlane(ray.direction, Vector3.up).normalized;
        result = Avatar.position;
        if (direction.sqrMagnitude < .9f) return false;
        for (int i = 1; i <= 24; i++)
        {
            var next = Avatar.position + direction * (.25f * i);
            if (!Clear(next)) break;
            result = next;
        }
        return (result - Avatar.position).sqrMagnitude > .49f;
    }

    void Update()
    {
        if (Actions.Frozen || Looks.IsFrozen) return;
        float dt = Mathf.Min(.06f, Time.unscaledDeltaTime);
        clock += dt;
        sails.localRotation = Quaternion.AngleAxis(21f + clock * 8.65f, Vector3.forward);
        gem.localRotation = Quaternion.Euler(0, -clock * 60f, 13f);
        gem.position = gemOrigin + Vector3.up * (.10f * Mathf.Sin(clock * 2.65f));
        if (Controls.ToolMenuOpen) { ClearTouch(); return; }
#if ENABLE_LEGACY_INPUT_MANAGER
        if (Input.touchCount > 0)
        {
            dragging = false;
            for (int i = 0; i < Input.touchCount; i++) ReadTouch(Input.GetTouch(i));
        }
        else
        {
            if (walkFinger >= 0 || lookFinger >= 0) ClearTouch();
            Vector2 pointer = Input.mousePosition;
            bool onHud = Controls.PointerOverControls(pointer);
            if (Input.GetMouseButtonDown(0) && !onHud) { last = pointer; dragging = true; }
            if (!Input.GetMouseButton(0)) dragging = false;
            if (Input.GetMouseButtonDown(1) && !onHud) Controls.Execute(SpellcraftCommand.SurfaceMenu);
            if (dragging)
            {
                DragLook(pointer - last);
                last = pointer;
            }
        }
        yaw += Axis(KeyCode.RightArrow,KeyCode.LeftArrow)*dt*90f;
        pitch += Axis(KeyCode.DownArrow,KeyCode.UpArrow)*dt*75f;
        pitch = Mathf.Clamp(pitch,-84,84);
        head.rotation = Quaternion.Euler(pitch,yaw,0);
        Vector3 move = Quaternion.Euler(0,yaw,0) * Vector3.ClampMagnitude(new Vector3(
            Axis(KeyCode.D,KeyCode.A) + walkInput.x, 0, Axis(KeyCode.W,KeyCode.S) + walkInput.y), 1)
            * (Input.GetKey(KeyCode.LeftShift) ? 6.4f : 3.6f) * dt;
        Vector3 p = Avatar.position;
        p.x += move.x;
        if (!Clear(p)) p.x = Avatar.position.x;
        p.z += move.z;
        if (!Clear(p)) p.z = Avatar.position.z;
        Avatar.position = p;
        if (Input.GetKeyDown(KeyCode.Home)) ReturnHome();
#endif
    }

    void ReturnHome()
    {
        ClearTouch();
        Avatar.position = new Vector3(.5f,0,-9.45f);
        LookAt(new Vector3(-2.98f,2.33f,.22f));
    }

    void ClearTouch()
    {
        dragging = false;
        walkInput = Vector2.zero;
        lookFinger = walkFinger = -1;
    }

    void OnApplicationFocus(bool active) { if (!active) ClearTouch(); }

#if ENABLE_LEGACY_INPUT_MANAGER
    void DragLook(Vector2 delta)
    {
        float sensitivity = 137f / Mathf.Max(480, Screen.height);
        yaw += delta.x * sensitivity;
        pitch -= delta.y * sensitivity;
    }

    void ReadTouch(Touch touch)
    {
        int id = touch.fingerId;
        if (touch.phase == TouchPhase.Ended || touch.phase == TouchPhase.Canceled)
        {
            if (id == walkFinger) { walkFinger = -1; walkInput = Vector2.zero; }
            if (id == lookFinger) lookFinger = -1;
            return;
        }
        if (touch.phase == TouchPhase.Began)
        {
            if (Controls.PointerOverControls(touch.position)) return;
            if (Application.isMobilePlatform && touch.position.x < Screen.safeArea.x + 202 * TouchScale &&
                touch.position.y > Screen.safeArea.yMax - 48 * TouchScale)
            {
                ReturnHome();
                return;
            }
            if (touch.position.x < Screen.width * .4f && walkFinger < 0)
            {
                walkOrigin = touch.position;
                walkFinger = id;
            }
            else if (lookFinger < 0) lookFinger = id;
        }
        if (id == walkFinger) walkInput = Vector2.ClampMagnitude((touch.position - walkOrigin) / WalkRadius, 1);
        if (id == lookFinger && touch.phase == TouchPhase.Moved) DragLook(touch.deltaPosition);
    }

    static float Axis(KeyCode positive, KeyCode negative) =>
        (Input.GetKey(positive) ? 1f : 0f) - (Input.GetKey(negative) ? 1f : 0f);
#endif

    GUIStyle title, note;
    void OnGUI()
    {
        if (Event.current.type != EventType.Repaint) return;
        bool mobile = Application.isMobilePlatform;
        float s = mobile ? TouchScale : 1f;
        float x = Screen.safeArea.x + 12*s, y = Screen.height - Screen.safeArea.yMax + 10*s;
        title ??= new GUIStyle(GUI.skin.label) {fontStyle = FontStyle.Bold};
        note ??= new GUIStyle(GUI.skin.label);
        title.fontSize = Mathf.RoundToInt((mobile ? 15 : 22)*s);
        note.fontSize = Mathf.RoundToInt((mobile ? 10 : 12)*s);
        float width = Mathf.Min((mobile ? 192 : 325)*s, Screen.safeArea.width - 24*s);
        GUI.color = new Color(.028f,.065f,.091f,.82f);
        GUI.DrawTexture(new Rect(x,y,width,(mobile ? 43 : 62)*s),Texture2D.whiteTexture);
        GUI.color = new Color(1,.87f,.66f);
        GUI.Label(new Rect(x+8*s,y+2*s,width-8*s, (mobile ? 22 : 31)*s),"Windmill Hollow",title);
        GUI.color = Color.white;
        GUI.Label(new Rect(x+8*s,y+(mobile ? 21 : 33)*s,width-8*s,19*s),
            mobile ? "Left  Walk     Right  Look     Tap here  Home" : "WASD   Walk      Drag   Aim      Home   Return",note);
        if (walkFinger >= 0)
        {
            Vector2 anchor = new Vector2(walkOrigin.x, Screen.height - walkOrigin.y);
            Vector2 knob = anchor + new Vector2(walkInput.x,-walkInput.y) * WalkRadius;
            GUI.color = new Color(.06f,.13f,.19f,.53f);
            GUI.DrawTexture(new Rect(anchor.x-WalkRadius,anchor.y-WalkRadius,2*WalkRadius,2*WalkRadius), Texture2D.whiteTexture);
            GUI.color = new Color(1f,.85f,.55f,.9f);
            GUI.DrawTexture(new Rect(knob.x-9*s,knob.y-9*s,18*s,18*s), Texture2D.whiteTexture);
            GUI.color = Color.white;
        }
        if (Controls.ToolMenuOpen) return;
        x = Screen.width*.5f; y = Screen.height*.5f;
        GUI.DrawTexture(new Rect(x-5,y-1,10,2),Texture2D.whiteTexture);
        GUI.DrawTexture(new Rect(x-1,y-5,2,10),Texture2D.whiteTexture);
    }

    void OnDestroy()
    {
        foreach (var resource in allocated) if (resource) Destroy(resource);
        allocated.Clear();
    }
}