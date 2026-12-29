using System;
using System.IO;
using Haunt.VisualSuite;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using Object = UnityEngine.Object;

public static class VerifyVisuals
{
    const int Width = 960;
    const int Height = 540;
    const string Settings = "Assets/Settings";
    const string RendererPath = Settings + "/VisualSuiteRenderer.asset";
    const string PipelinePath = Settings + "/VisualSuitePipeline.asset";
    static readonly Vector3 ImpactPoint = new Vector3(.5f, 1.7f, 3.4f);
    static string Output => Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "builds", "visual-suite"));

    public static void Configure()
    {
        if (!AssetDatabase.IsValidFolder(Settings))
            AssetDatabase.CreateFolder("Assets", "Settings");

        UniversalRendererData renderer = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(RendererPath);
        if (renderer == null)
        {
            renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
            AssetDatabase.CreateAsset(renderer, RendererPath);
        }

        if (!renderer.rendererFeatures.Exists(item => item is VisualEffectsFeature))
        {
            var feature = ScriptableObject.CreateInstance<VisualEffectsFeature>();
            feature.name = "Haunt Visual Effects";
            AssetDatabase.AddObjectToAsset(feature, renderer);
            renderer.rendererFeatures.Add(feature);
            feature.Create();
            renderer.SetDirty();
            EditorUtility.SetDirty(renderer);
        }

        UniversalRenderPipelineAsset pipeline = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(PipelinePath);
        if (pipeline == null)
        {
            pipeline = UniversalRenderPipelineAsset.Create(renderer);
            pipeline.supportsCameraDepthTexture = true;
            pipeline.supportsHDR = false;
            pipeline.msaaSampleCount = 1;
            AssetDatabase.CreateAsset(pipeline, PipelinePath);
        }

        GraphicsSettings.defaultRenderPipeline = pipeline;
        QualitySettings.renderPipeline = pipeline;
        AssetDatabase.SaveAssets();
    }

    public static void Run()
    {
        if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null)
            throw new InvalidOperationException("Visual validation requires a graphics device.");

        Configure();
        Directory.CreateDirectory(Output);
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        Camera camera = CreateScene(out GameObject textured);
        var effects = camera.gameObject.AddComponent<VisualEffects>();
        effects.Quality = VisualEffectsQuality.High;
        effects.AsciiScale = 1.25f;
        effects.PaperDepthRange = 27f;
        effects.ShaftStrength = 1.1f;
        var buffer = new RenderTexture(Width, Height, 24, RenderTextureFormat.ARGB32);
        var image = new Texture2D(Width, Height, TextureFormat.RGBA32, false);
        buffer.Create();
        camera.targetTexture = buffer;

        try
        {
            Vector3 uv = camera.WorldToViewportPoint(textured.transform.position);
            var warmup = new UniversalRenderPipeline.SingleCameraRequest { destination = buffer };
            RenderPipeline.SubmitRenderRequest(camera, warmup);
            RenderPipeline.SubmitRenderRequest(camera, warmup);
            Color32[] before = Grab(camera, buffer, image, "baseline");

            effects.Clouds = true;
            Color32[] clouds = Grab(camera, buffer, image, "clouds");
            RequireChanged(before, clouds, "cloud mesh composite", 0.025);
            effects.ShaftStrength = 0f;
            Color32[] noShafts = Grab(camera, buffer, image, "clouds-no-shafts");
            RequireChanged(noShafts, clouds, "cloud shaft composite", 0.007);
            var blockerPoint = camera.transform.position - RenderSettings.sun.transform.forward * 19f;
            GameObject blocker = Prop("Sun Occluder", PrimitiveType.Sphere, blockerPoint,
                Vector3.one * 2.1f, new Color(.32f, .36f, .42f));
            effects.ShaftStrength = 1.1f;
            Color32[] occluded = Grab(camera, buffer, image, "clouds-occluded");
            effects.ShaftStrength = 0f;
            Color32[] occludedNoShafts = Grab(camera, buffer, image, "clouds-occluded-no-shafts");
            RequireSame(occluded, occludedNoShafts, "shafts with an opaque sun occluder", new RectInt(0, 0, Width, Height));
            Object.DestroyImmediate(blocker);
            effects.ShaftStrength = 1.1f;
            effects.Clouds = false;

            effects.Ascii = true;
            Color32[] ascii = Grab(camera, buffer, image, "ascii");
            RequireChanged(before, ascii, "material ASCII", 0.028);
            RequireSame(before, ascii, "textured material under ASCII", Region(uv, 5));
            RequireSame(before, ascii, "sky under ASCII", new RectInt(0, Height - 16, Width, 16));
            effects.Ascii = false;

            effects.Paper = true;
            effects.PaperSky = false;
            Color32[] paperOnly = Grab(camera, buffer, image, "paper-geometry");
            RequireChanged(before, paperOnly, "ripped paper geometry", 0.22);
            RequireSame(before, paperOnly, "sky with desktop strips disabled", new RectInt(0, Height - 16, Width, 16));
            effects.PaperSky = true;
            Color32[] paper = Grab(camera, buffer, image, "paper");
            RequireSkyStrips(before, paper);
            PaperPalette midnight = PaperPalette.Midnight;
            effects.SetPalette(midnight.Cream, midnight.Light, midnight.Mid, midnight.Dark, midnight.Ink);
            RequireChanged(paper, Grab(camera, buffer, image, "paper-midnight"), "paper palette swap", 0.22);
            effects.Palette = PaperPalette.Cutout;
            effects.Paper = false;

            effects.Impact = true;
            SetImpactPhase(effects, 1);
            Color32[] impact = Grab(camera, buffer, image, "impact");
            RequireImpactCenter(camera, impact);
            SetImpactPhase(effects, 2);
            Color32[] inversion = Grab(camera, buffer, image, "impact-inversion");
            RequireChanged(before, impact, "impact frame", 0.60);
            RequireChanged(impact, inversion, "second impact frame inversion", 0.40);
            effects.Impact = false;

            effects.Clouds = true;
            effects.Ascii = true;
            effects.Paper = true;
            RequireChanged(before, Grab(camera, buffer, image, "layered"), "combined styles", 0.32);
            effects.Ascii = false;
            effects.Paper = false;

            Quaternion originalRotation = camera.transform.rotation;
            camera.transform.rotation = originalRotation * Quaternion.Euler(-15f, 0f, 0f);
            effects.Clouds = false;
            Color32[] clearSky = Grab(camera, buffer, image, "sky-clear");
            effects.Clouds = true;
            effects.ShaftStrength = 0f;
            Color32[] naturalSky = Grab(camera, buffer, image, "sky");
            effects.Ascii = true;
            Color32[] printedSky = Grab(camera, buffer, image, "sky-ascii");
            effects.Ascii = false;
            effects.Paper = true;
            effects.PaperSky = false;
            Color32[] tornSky = Grab(camera, buffer, image, "sky-paper");
            effects.Paper = false;
            effects.PaperSky = true;
            // Derive coverage from the actual cloud contribution. Shafts are
            // off so changes here cannot come from a beam over the foreground.
            int covered = 0, inked = 0, torn = 0;
            for (int i = 0; i < naturalSky.Length; i++)
            {
                if (ColorDelta(naturalSky[i], clearSky[i]) < 40) continue;
                covered++;
                if (ColorDelta(naturalSky[i], printedSky[i]) > 15) inked++;
                if (ColorDelta(naturalSky[i], tornSky[i]) > 15) torn++;
            }
            Debug.Log($"Verified cloud coverage {covered}, ASCII {inked}, paper {torn}.");
            if (covered < 500 || inked < covered * .70 || torn < covered * .70)
                throw new InvalidOperationException("Cloud mask did not contribute to both print passes.");
            var clearRegion = new RectInt(0, Height * 4 / 5, Width, Height / 5);
            RequireSame(naturalSky, printedSky, "untagged sky above cloud type", clearRegion);
            RequireSame(naturalSky, tornSky, "clear sky outside paper clouds", clearRegion);
            effects.ShaftStrength = 1.1f;
            camera.transform.rotation = originalRotation;
            effects.Clouds = false;

            Color32[] restored = Grab(camera, buffer, image, "restored");
            RequireSame(before, restored, "restored baseline", new RectInt(0, 0, Width, Height));
            VerifyPaperEdges(buffer, image);
            VerifyCatalogGrid(buffer, image);
            CheckShader("HauntVisualGeometry");
            CheckShader("HauntVisualComposite");
            Debug.Log("Haunt visual validation passed. Captures at " + Output);
        }
        finally
        {
            camera.targetTexture = null;
            buffer.Release();
            Object.DestroyImmediate(buffer);
            Object.DestroyImmediate(image);
        }
    }

    static void RequireSkyStrips(Color32[] baseline, Color32[] paper)
    {
        var openSky = new RectInt(35, 320, 100, 200);
        double fraction = Changed(baseline, paper, openSky);
        if (fraction < 0.80)
            throw new InvalidOperationException("Desktop paper strips did not fill the visible sky.");

        int seams = 0;
        for (int y = openSky.yMin + 4; y < openSky.yMax - 4; y++)
        {
            float here = RowBrightness(paper, openSky.xMin, 16, y);
            float neighboring = RowBrightness(paper, openSky.xMin, 16, y - 3);
            if (here - neighboring >= 28f)
            {
                seams++;
                y += 12;
            }
        }
        if (seams < 2)
            throw new InvalidOperationException("Desktop sky did not show distinct layered paper seams.");
        Debug.Log("Desktop sky shows " + seams + " distinct paper strip seams in the sampled region.");
    }

    // Exercise the real URP ID pass and atlas, including the 200/201 bank
    // boundary. A uniform colour change must leave the ink positions alone.
    static void VerifyCatalogGrid(RenderTexture buffer, Texture2D image)
    {
        const int layer = 27, cols = 20, rows = 15;
        const int cellWidth = Width / cols, cellHeight = Height / rows;
        var camera = new GameObject("Semantic catalog camera").AddComponent<Camera>();
        camera.orthographic = true;
        camera.orthographicSize = rows * .5f;
        camera.aspect = (float)Width / Height;
        camera.enabled = false;
        camera.cullingMask = 1 << layer;
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = Color.black;
        camera.transform.position = new Vector3(0, 0, -6f);
        var effects = camera.gameObject.AddComponent<VisualEffects>();
        effects.AsciiCellWidth = 6;
        effects.AsciiScale = 1.7f;
        var root = new GameObject("Catalog grid");
        var materials = new Material[SemanticCatalog.Count];
        try
        {
            Shader shader = Shader.Find("Universal Render Pipeline/Unlit");
            float w = (float)cellWidth / cellHeight;
            for (int i = 0; i < materials.Length; i++)
            {
                var tile = GameObject.CreatePrimitive(PrimitiveType.Quad);
                tile.transform.SetParent(root.transform);
                tile.layer = layer;
                tile.transform.localPosition = new Vector3((i % cols - 9.5f) * w, 7f - i / cols, 0);
                tile.transform.localScale = new Vector3(w, 1, 1);
                var material = materials[i] = new Material(shader) { name = SemanticCatalog.At(i).name };
                material.SetColor("_BaseColor", new Color(.34f, .39f, .45f));
                tile.GetComponent<Renderer>().sharedMaterial = material;
            }
            var baseline = Grab(camera, buffer, image, "catalog-source");
            effects.Ascii = true;
            var ink = Grab(camera, buffer, image, "catalog-300");
            effects.StructuralMix = 0f;
            var original = Grab(camera, buffer, image, "catalog-symbols");
            effects.StructuralMix = .5f;
            var mixed = Grab(camera, buffer, image, "catalog-mixed");
            RequireChanged(ink, original, "six families and 300 structural patterns", .05);
            RequireChanged(ink, mixed, "mixed family cells", .02);
            RequireChanged(original, mixed, "mixed catalog cells", .02);
            for (int i = 0; i < mixed.Length; i++)
                if (ColorDelta(ink[i], mixed[i]) > 2 && ColorDelta(original[i], mixed[i]) > 2)
                    throw new InvalidOperationException("Blended glyph at pixel " + i);
            effects.StructuralMix = 1f;
            RequireSame(ink, Grab(camera, buffer, image, "catalog-restored"),
                "restored pattern mix", new RectInt(0, 0, Width, Height));
            foreach (Material m in materials) m.SetColor("_BaseColor", new Color(.44f, .16f, .14f));
            var tint = Grab(camera, buffer, image, "catalog-relit");
            int strokes = 0, recolored = 0, shifted = 0;
            for (int i = 0; i < materials.Length; i++)
            {
                int x0 = (i % cols) * cellWidth, y0 = (rows - 1 - i / cols) * cellHeight;
                int count = 0, field = 0;
                for (int y = y0 + 1; y < y0 + cellHeight - 1; y++)
                for (int x = x0 + 1; x < x0 + cellWidth - 1; x++)
                {
                    int k = y * Width + x;
                    bool mark = ink[k].r > 85;
                    if (mark) count++;
                    else if (ColorDelta(ink[k], baseline[k]) > 40) field++;
                    if (mark != (tint[k].r > 85)) shifted++;
                    if (mark && ColorDelta(ink[k], tint[k]) > 35) recolored++;
                }
                if (count < 2 || field < 80)
                    throw new InvalidOperationException("Missing structural ink or field for row " + (i + 1) +
                        " (" + materials[i].name + "), strokes " + count + ", field " + field);
                strokes += count;
            }
            if (shifted > 0 || recolored < strokes * .95f)
                throw new InvalidOperationException("Changing the colour moved " + shifted + " strokes or only recoloured " + recolored);
            Debug.Log("Verified 300 material rows with " + strokes + " ink pixels, " + recolored +
                      " recolored and " + shifted + " shifted.");
        }
        finally
        {
            Object.DestroyImmediate(root);
            foreach (Material m in materials) if (m) Object.DestroyImmediate(m);
            Object.DestroyImmediate(camera.gameObject);
        }
    }

    static void VerifyPaperEdges(RenderTexture buffer, Texture2D image)
    {
        const int probeLayer = 28;
        Camera camera = new GameObject("Paper Edge Validation Camera").AddComponent<Camera>();
        camera.transform.position = new Vector3(72f, 22f, -13f);
        camera.cullingMask = 1 << probeLayer;
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = new Color(.17f, .41f, .61f);
        camera.orthographic = true;
        camera.orthographicSize = 3f;
        camera.targetTexture = buffer;
        camera.farClipPlane = 60f;
        var effects = camera.gameObject.AddComponent<VisualEffects>();
        effects.Quality = VisualEffectsQuality.High;
        effects.PaperDepthRange = 24f;

        Vector3 location = camera.transform.position + new Vector3(0, .56f, 8f);
        GameObject sheet = Prop("Paper edge probe", PrimitiveType.Cube,
            location, new Vector3(3.1f, 2.15f, .10f), new Color(.66f, .20f, .13f));
        sheet.layer = probeLayer;

        try
        {
            var warmup = new UniversalRenderPipeline.SingleCameraRequest { destination = buffer };
            RenderPipeline.SubmitRenderRequest(camera, warmup);
            Color32[] baseline = Grab(camera, buffer, image, "paper-edge-baseline");
            effects.Paper = true;
            effects.PaperSky = false;
            Color32[] fiber = Grab(camera, buffer, image, "paper-edge-fibers");
            var center = new Vector2Int(Width / 2, Mathf.RoundToInt(.5f * Height + .56f * Height / 6f));

            int samples = 0, correct = 0, overspread = 0;
            for (int x = center.x - 90; x <= center.x + 90; x += 3)
            {
                int y = center.y + 138;
                while (y > center.y && ColorDelta(baseline[y * Width + x], baseline[Height * Width - 1]) < 20)
                    y--;
                if (y <= center.y)
                    throw new InvalidOperationException("The paper edge fixture did not render.");

                int width = 0;
                for (int i = 0; i < 8; i++)
                {
                    Color32 pixel = fiber[(y - i) * Width + x];
                    if (pixel.r < 202 || pixel.g < 180 || pixel.b < 131)
                        break;
                    width++;
                }
                samples++;
                if (width >= 2 && width <= 5) correct++;
                if (width > 5) overspread++;
            }
            if (correct < samples * .72 || overspread > samples * .12)
                throw new InvalidOperationException($"Expected 2?5 px of cream fiber. In range {correct}/{samples}, too wide {overspread}/{samples}.");
            Debug.Log($"Cream silhouette fiber measures 2?5 px in {correct}/{samples} sampled columns.");

            effects.PaperSky = true;
            effects.PaperShadowStrength = 0;
            Color32[] noShadow = Grab(camera, buffer, image, "paper-edge-no-shadow");
            effects.PaperShadowStrength = .66f;
            Color32[] shadow = Grab(camera, buffer, image, "paper-edge-shadow");
            int right = center.x;
            while (right < Width - 10 && ColorDelta(baseline[center.y * Width + right], baseline[Height * Width - 1]) >= 20)
                right++;
            var trailing = new RectInt(right + 1, center.y - 17, 4, 23);
            var facing = new RectInt(Width - trailing.xMax, trailing.yMin, trailing.width, trailing.height);
            float trailingDrop = MeanBrightness(noShadow, trailing) - MeanBrightness(shadow, trailing);
            float facingDrop = MeanBrightness(noShadow, facing) - MeanBrightness(shadow, facing);
            if (trailingDrop < 5f || trailingDrop - facingDrop < 4f)
                throw new InvalidOperationException($"Paper silhouette shadow lacked directional falloff. Far side {trailingDrop:F1}, facing side {facingDrop:F1}.");
            Debug.Log($"Paper silhouette shadow darkens the trailing side by {trailingDrop:F1} levels.");

            effects.ProtectCameraFeed = true;
            Color32[] protectedFeed = Grab(camera, buffer, image, "paper-protected-camera-feed");
            RequireSame(baseline, protectedFeed, "protected camera feed beside paper silhouette",
                new RectInt(0, Height - 20, Width, 20));
            RequireSame(baseline, protectedFeed, "protected camera feed behind projected shadow",
                trailing);
            RequireChanged(baseline, protectedFeed, "protected paper foreground", .09);
        }
        finally
        {
            camera.targetTexture = null;
            Object.DestroyImmediate(sheet);
            Object.DestroyImmediate(camera.gameObject);
        }
    }

    static float MeanBrightness(Color32[] image, RectInt region)
    {
        float total = 0f;
        for (int y = region.yMin; y < region.yMax; y++)
            total += RowBrightness(image, region.xMin, region.width, y);
        return total / region.height;
    }

    static float RowBrightness(Color32[] image, int x, int width, int y)
    {
        float total = 0f;
        for (int i = 0; i < width; i++)
        {
            Color32 color = image[y * Width + x + i];
            total += color.r * .2126f + color.g * .7152f + color.b * .0722f;
        }
        return total / width;
    }

    static int ColorDelta(Color32 a, Color32 b)
    {
        return Math.Abs(a.r - b.r) + Math.Abs(a.g - b.g) + Math.Abs(a.b - b.b);
    }

    static Camera CreateScene(out GameObject textured)
    {
        RenderSettings.ambientMode = AmbientMode.Flat;
        RenderSettings.ambientLight = new Color(.55f, .62f, .69f);
        Camera camera = new GameObject("Visual Validation Camera").AddComponent<Camera>();
        camera.transform.position = new Vector3(0f, 3.25f, -11f);
        camera.transform.LookAt(new Vector3(0f, 2.5f, 4.8f));
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = new Color(.23f, .44f, .62f);
        camera.fieldOfView = 48;
        camera.farClipPlane = 90f;
        camera.allowHDR = false;
        camera.allowMSAA = false;
        camera.GetUniversalAdditionalCameraData().renderPostProcessing = false;

        var sun = new GameObject("Sun").AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.color = new Color(1f, .92f, .77f);
        sun.intensity = 1.34f;
        sun.shadows = LightShadows.Soft;
        sun.transform.rotation = Quaternion.LookRotation(-new Vector3(.19f, .34f, 1.0f));
        RenderSettings.sun = sun;
        var fill = new GameObject("Foreground Fill").AddComponent<Light>();
        fill.type = LightType.Directional;
        fill.color = new Color(.73f, .83f, 1f);
        fill.intensity = .66f;
        fill.transform.rotation = Quaternion.Euler(34f, 40f, 0f);

        Prop("Grass", PrimitiveType.Plane, new Vector3(0, -.30f, 13), new Vector3(5.3f, 1, 4f), new Color(.33f, .50f, .27f));
        Prop("Brick", PrimitiveType.Cube, new Vector3(-3.95f, 1.30f, 5.6f), new Vector3(4.7f, 3.2f, 2), new Color(.72f, .27f, .16f));
        Prop("Roof", PrimitiveType.Cube, new Vector3(-4.1f, 3.10f, 5.6f), new Vector3(5.35f, .45f, 3.0f), new Color(.57f, .30f, .22f), new Vector3(0, 0, 8f));
        Prop("Plank", PrimitiveType.Cube, new Vector3(-4.55f, .70f, 4.45f), new Vector3(.98f, 2.2f, .35f), new Color(.49f, .29f, .15f));
        Prop("Stone", PrimitiveType.Sphere, new Vector3(1.85f, 1.15f, 2.9f), new Vector3(2.83f, 2.65f, 2.52f), new Color(.53f, .58f, .61f));
        Prop("Teleportation Afterimage", PrimitiveType.Capsule, new Vector3(-.45f, 1.65f, 5.05f), new Vector3(1.37f, 1.79f, 1.37f), new Color(.40f, .75f, .89f), new Vector3(0, 0, -12f));
        Prop("Pop-Up Book Tab Hinge", PrimitiveType.Cube, new Vector3(3.66f, 2.0f, 8.4f), new Vector3(3.1f, 3.4f, .45f), new Color(.98f, .76f, .29f), new Vector3(0, 22f, -8f));
        Prop("Grass", PrimitiveType.Sphere, new Vector3(9.2f, -.1f, 18.3f), new Vector3(8.5f, 4.9f, 5.1f), new Color(.29f, .43f, .32f));

        textured = Prop("Brick", PrimitiveType.Cube, new Vector3(4.65f, 1.0f, 2.4f), new Vector3(1.8f, 2.45f, 2.33f), Color.white);
        var swatch = new Texture2D(16, 16, TextureFormat.RGBA32, false) { filterMode = FilterMode.Point };
        for (int y = 0; y < swatch.height; y++)
        for (int x = 0; x < swatch.width; x++)
            swatch.SetPixel(x, y, (x / 4 + y / 4) % 2 == 0 ? new Color(.9f, .23f, .63f) : new Color(.23f, .71f, .72f));
        swatch.Apply();
        textured.GetComponent<Renderer>().sharedMaterial.SetTexture("_BaseMap", swatch);
        return camera;
    }

    static GameObject Prop(string name, PrimitiveType primitive, Vector3 position, Vector3 scale,
        Color tint, Vector3 rotation = default)
    {
        GameObject item = GameObject.CreatePrimitive(primitive);
        item.name = name;
        item.transform.SetPositionAndRotation(position, Quaternion.Euler(rotation));
        item.transform.localScale = scale;
        var material = new Material(Shader.Find("Universal Render Pipeline/Lit")) { name = name };
        material.SetColor("_BaseColor", tint);
        material.SetFloat("_Smoothness", 0.12f);
        item.GetComponent<Renderer>().sharedMaterial = material;
        return item;
    }

    static Color32[] Grab(Camera camera, RenderTexture buffer, Texture2D image, string name)
    {
        var request = new UniversalRenderPipeline.SingleCameraRequest { destination = buffer };
        if (!RenderPipeline.SupportsRenderRequest(camera, request))
            throw new InvalidOperationException("The camera requires the dedicated URP renderer.");
        RenderPipeline.SubmitRenderRequest(camera, request);
        RenderTexture previous = RenderTexture.active;
        try
        {
            RenderTexture.active = buffer;
            image.ReadPixels(new Rect(0, 0, Width, Height), 0, 0);
            image.Apply(false);
            File.WriteAllBytes(Path.Combine(Output, name + ".png"), image.EncodeToPNG());
            return image.GetPixels32();
        }
        finally
        {
            RenderTexture.active = previous;
        }
    }

    static void SetImpactPhase(VisualEffects effects, int phase)
    {
        effects.TriggerImpact(ImpactPoint);
        var field = typeof(VisualEffects).GetField("impactStartFrame",
            System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic);
        field.SetValue(effects, Time.frameCount - phase + 1);
        if (effects.ImpactFrame != phase)
            throw new InvalidOperationException("Could not initialize impact phase " + phase);
    }

    static void RequireImpactCenter(Camera camera, Color32[] pixels)
    {
        Vector3 projected = camera.WorldToViewportPoint(ImpactPoint);
        Vector2 center = new Vector2(projected.x * Width, projected.y * Height);
        int cyan = 0;
        const int samples = 24;
        for (int i = 0; i < samples; i++)
        {
            float theta = i * Mathf.PI * 2f / samples;
            Vector2 direction = new Vector2(Mathf.Cos(theta), Mathf.Sin(theta));
            for (int offset = -2; offset <= 2; offset++)
            {
                Vector2 point = center + direction * (Height * .083f + offset);
                Color32 color = pixels[Mathf.RoundToInt(point.y) * Width + Mathf.RoundToInt(point.x)];
                if (color.r < 90 && color.g > 180 && color.b > 180)
                {
                    cyan++;
                    break;
                }
            }
        }
        if (cyan < 18)
            throw new InvalidOperationException("Impact ring does not match the projected world point.");
        Debug.Log("Impact ring aligned with the projected world point.");
    }

    static RectInt Region(Vector3 uv, int radius)
    {
        var center = new Vector2Int((int)(uv.x * Width), (int)(uv.y * Height));
        return new RectInt(center.x - radius, center.y - radius, 2 * radius, 2 * radius);
    }

    static void RequireChanged(Color32[] a, Color32[] b, string label, double minFraction)
    {
        double ratio = Changed(a, b, new RectInt(0, 0, Width, Height));
        if (ratio < minFraction)
            throw new InvalidOperationException(label + " changed only " + ratio.ToString("P2") + " of pixels.");
        Debug.Log(label + " changed " + ratio.ToString("P2") + " of pixels.");
    }

    static void RequireSame(Color32[] a, Color32[] b, string label, RectInt region)
    {
        double ratio = Changed(a, b, region);
        if (ratio > .002)
            throw new InvalidOperationException(label + " changed " + ratio.ToString("P2") + " of pixels.");
        Debug.Log(label + " preserved.");
    }

    static double Changed(Color32[] a, Color32[] b, RectInt region)
    {
        int changed = 0;
        for (int y = region.yMin; y < region.yMax; y++)
        for (int x = region.xMin; x < region.xMax; x++)
        {
            int i = y * Width + x;
            if (ColorDelta(a[i], b[i]) > 15)
                changed++;
        }

        return (double)changed / (region.width * region.height);
    }

    static void CheckShader(string name)
    {
        Shader shader = Resources.Load<Shader>(name);
        if (!shader || !shader.isSupported)
            throw new InvalidOperationException("Missing or unsupported shader " + name);
        foreach (var message in ShaderUtil.GetShaderMessages(shader))
            if (string.Equals(message.severity.ToString(), "Error", StringComparison.Ordinal))
                throw new InvalidOperationException(name + " line " + message.line + ": " + message.message);
    }
}
