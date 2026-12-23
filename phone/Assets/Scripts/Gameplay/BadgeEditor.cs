using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// "Who are you?" on a real ID badge: the hanging 3D card shows the player's own look, and tapping a part of the card changes that
    /// part. Tilting or dragging sways it, a swipe turns it to the items of the belief.
    /// </summary>
    public sealed class BadgeEditor : MonoBehaviour
    {
        public enum Part { Head, Belief, Profession, Hair, HairColor, Skin, Clip } // the first five in the order of CardLook.Stepped
        private const string ClipKey = "haunt.card.clip";
        private const float Floor = 0.325f; // the controls end here, over the ALL-STOP bar
        private static readonly string[] Names = { "HEAD", "BELIEF", "JOB", "HAIR", "COLOR", "SKIN", "CLIP" };
        private static readonly Part[] Order = { Part.Head, Part.Skin, Part.Hair, Part.HairColor, Part.Profession, Part.Belief, Part.Clip };

        /// <summary>Where each part is printed on the front, in card pixels.</summary>
        private static readonly Rect[] Places =
        {
            new Rect(764f, 1590f, 262f, 204f), new Rect(180f, 1494f, 1140f, 68f), new Rect(180f, 1420f, 1140f, 68f),
            new Rect(1053f, 1590f, 262f, 204f), new Rect(187f, 1590f, 262f, 204f), new Rect(475f, 1590f, 262f, 204f), default,
        };

        private static readonly Color Panel = new Color(0.035f, 0.07f, 0.135f, 0.97f), Key = new Color(0.10f, 0.19f, 0.34f, 1f), Gold = new Color(0.86f, 0.70f, 0.40f),
            Dark = new Color(0.05f, 0.08f, 0.14f), Cream = new Color(0.96f, 0.94f, 0.88f);

        public event Action<CardLook> Changed;
        public event Action Done;
        /// <summary>Power of a profession on this host, or null.</summary>
        public Func<string, string> PowerOf = _ => null;

        private GameObject panel, stepper, slider, strip;
        private RawImage window;
        private readonly Image[] chips = new Image[7];
        private readonly Image[] clipKeys = new Image[BadgeStage.ClipCount];
        private ScrollRect clipScroll;
        private Text title, value, note;
        private Slider skin;
        private BadgeStage stage;
        private BadgePrint print;
        private RenderTexture picture;
        private CardLook look;
        private int page;
        private bool frontOld, backOld, quick, rough;
        private float printedAt, restPitch = float.NaN;

        public bool IsOpen => panel != null && panel.activeSelf;
        public Part Editing { get; private set; }

        // ------------------------------------------------------------------ open and shut

        public void Open(CardLook now)
        {
            look = now;
            page = 0;
            panel.SetActive(true);
            if (print == null) print = new BadgePrint();
            if (stage == null) stage = new BadgeStage(print.front, print.back);
            stage.SetClip(PlayerPrefs.GetInt(ClipKey, 13));
            stage.swayZ.speed[2] = 1.1f; stage.swayX.speed[2] = 0.5f; // arrives still swinging a little
            if (SystemInfo.supportsGyroscope) Input.gyro.enabled = true;
            restPitch = float.NaN;
            frontOld = backOld = true;
            quick = rough = false;
            Edit(Part.Head);
        }

        /// <summary>Everything 3D is thrown away; the room needs the memory.</summary>
        public void Shut()
        {
            panel.SetActive(false);
            stage?.Dispose(); stage = null;
            print?.Dispose(); print = null;
            if (picture != null) { window.texture = null; picture.Release(); Things.Kill(picture); picture = null; }
        }

        private void OnDestroy() { if (panel != null) Shut(); }

        private void OnApplicationPause(bool away) { if (!away) frontOld = backOld = true; } // Android may have dropped the pictures

        // ------------------------------------------------------------------ every frame

        private void Update()
        {
            if (!IsOpen) return;
            ReadTilt(Time.unscaledDeltaTime);
            stage.Step(Mathf.Min(0.05f, Time.unscaledDeltaTime));
            Refresh(Time.unscaledTime);
            Draw(Screen.width, Screen.height);
        }

        /// <summary>Prints what changed: the photo small while the skin slider moves, belief icons one a frame.</summary>
        private void Refresh(float now)
        {
            if (frontOld && now >= printedAt + (quick ? 0.07f : rough ? 0.25f : 0f))
            {
                print.PrintFront(look, quick);
                printedAt = now;
                frontOld = rough = quick; // a rough print is followed by a sharp one once the finger rests
                quick = false;
            }
            if (!backOld || !NextIcon()) return;
            print.PrintBack(look, ref page);
            backOld = false;
        }

        private int icon;
        private bool NextIcon()
        {
            var shown = BadgePrint.PageOf(Things.Roster.beliefs[look.belief].id, ref page, out _);
            if (icon >= shown.Count) { icon = 0; return true; }
            string id = shown[icon++].id;
            Things.Icon(Array.Find(Things.Roster.items, r => r.id == id).slug);
            return false;
        }

        private void Draw(int width, int height)
        {
            if (picture == null || picture.width != width || picture.height != height)
            {
                if (picture != null) { picture.Release(); Things.Kill(picture); }
                picture = new RenderTexture(width, height, 24, RenderTextureFormat.ARGB32) { name = "Badge", antiAliasing = 4 };
                window.texture = picture;
            }
            stage.Draw(picture, Floor);
        }

        private void ReadTilt(float dt)
        {
            Vector3 gravity = SystemInfo.supportsGyroscope && Input.gyro.gravity.sqrMagnitude > 0.1f ? Input.gyro.gravity : Input.acceleration;
            if (gravity.sqrMagnitude < 0.1f) { stage.tilt = Vector2.zero; return; } // no sensor
            Vector2 lean = BadgeSway.Lean(gravity);
            if (float.IsNaN(restPitch)) restPitch = lean.y;
            restPitch += (lean.y - restPitch) * Mathf.Min(1f, dt * 0.15f); // however the phone is usually held becomes straight down
            stage.tilt = new Vector2(Mathf.Clamp(lean.x * 0.7f, -0.3f, 0.3f), Mathf.Clamp((lean.y - restPitch) * 0.9f, -0.4f, 0.4f));
        }

        // ------------------------------------------------------------------ touching the badge

        private void Drag(Vector2 moved) => stage.hand = new Vector2(Mathf.Clamp(moved.x * 1.5f, -0.6f, 0.6f), Mathf.Clamp(moved.y * 1.7f, -0.6f, 0.6f));

        /// <summary>moved in screen heights; at from 0 to 1.</summary>
        private void Release(Vector2 at, Vector2 moved, float seconds)
        {
            stage.hand = null;
            if (BadgeSway.IsSwipe(moved, seconds)) Flip(moved.x > 0f ? 1 : -1);
            else if (moved.magnitude < 0.015f && seconds < 0.5f && stage.Hit(at, out Vector2 pixel)) Tap(pixel);
        }

        private void Tap(Vector2 pixel)
        {
            if (stage.BackShown) { if (pixel.y > 480f && pixel.y < 1790f) { page++; icon = 0; backOld = true; Buzz(12); } return; }
            if (PartAt(pixel) is Part part) { Edit(part); Buzz(12); }
        }

        /// <summary>What a tap on the front of the card changes.</summary>
        public static Part? PartAt(Vector2 pixel)
        {
            for (int i = 0; i < Places.Length; i++)
                if (Places[i].Contains(pixel)) return (Part)i;
            if (pixel.y < 440f) return Part.Clip;
            return pixel.x > 160f && pixel.x < 1340f && pixel.y > 480f && pixel.y < 1420f ? Part.Head : (Part?)null; // the photo and the ID number
        }

        private void Flip(int way) { stage.Flip(way); Buzz(22); Say(); }

        // ------------------------------------------------------------------ changing

        private void Edit(Part part)
        {
            Editing = part;
            if (stage.BackShown && part != Part.Belief && part != Part.Clip) Flip(1);
            stage.pick = Places[(int)part];
            for (int i = 0; i < chips.Length; i++) Light(chips[i], Order[i] == part);
            stepper.SetActive(part <= Part.HairColor);
            slider.SetActive(part == Part.Skin);
            strip.SetActive(part == Part.Clip);
            if (part == Part.Clip) { Canvas.ForceUpdateCanvases(); clipScroll.horizontalNormalizedPosition = stage.ClipIndex / (BadgeStage.ClipCount - 1f); }
            Say();
        }

        private void Wear(CardLook next)
        {
            if (next.belief != look.belief) page = icon = 0;
            backOld |= next.belief != look.belief || next.head != look.head;
            look = next;
            frontOld = true;
            Changed?.Invoke(look);
            Say();
        }

        private void WearClip(int index)
        {
            stage.SetClip(index, true);
            PlayerPrefs.SetInt(ClipKey, index);
            Buzz(12);
            Say();
        }

        /// <summary>The words over the controls: what is chosen, and what it does.</summary>
        private void Say()
        {
            ThingRoster r = Things.Roster;
            ThingRoster.Entry job = r.professions[look.profession];
            title.text = new[] { "HEAD TYPE", "BELIEF", "PROFESSION", "HAIR TYPE", "HAIR COLOR", "SKIN COLOR", "CARABINER" }[(int)Editing];
            string help = "";
            switch (Editing)
            {
                case Part.Head: value.text = (look.head + 1) + " of " + r.heads.Length; break;
                case Part.Belief: value.text = r.beliefs[look.belief].name; help = stage.BackShown ? "" : "Turn the card over to read its items"; break;
                case Part.Profession:
                    string power = PowerOf(job.id);
                    value.text = job.name;
                    help = power != null ? "POWER: " + power : "Look only";
                    break;
                case Part.Hair: value.text = r.hairs[look.hair].name; break;
                case Part.HairColor:
                    value.text = CardRig.HairColors[look.hairColor].name;
                    help = look.hair == 0 && Things.FitOf(r.heads[look.head]).hairTone == null ? "Pick a hair type to see it" : "";
                    break;
                case Part.Skin: value.text = ""; help = look.tone > 0 ? BadgePrint.SkinName(look) : BadgePrint.SkinName(look) + ", as painted"; break;
                default: value.text = ""; help = (stage.ClipIndex + 1) + " of " + BadgeStage.ClipCount + "  ·  " + BadgeStage.Clips[stage.ClipIndex].name; break;
            }
            note.text = help;
            skin.SetValueWithoutNotify(look.tone > 0 ? look.tone : CardRig.ToneOf(look.head));
            for (int i = 0; i < clipKeys.Length; i++) clipKeys[i].color = i == stage.ClipIndex ? Gold : Cream;
        }

        // ------------------------------------------------------------------ controls

        public void Build(Transform root)
        {
            Font font = Resources.Load<Font>("Badge/Roboto-Bold");
            panel = PlayerCard.Box(root, "Badge Editor", Color.black, 0f, 0f, 1f, 1f).gameObject;
            window = new GameObject("Badge").AddComponent<RawImage>();
            window.transform.SetParent(panel.transform, false);
            B4Ui.Anchor(window.rectTransform, 0f, 0f, 1f, 1f);
            var touch = window.gameObject.AddComponent<BadgeTouch>();
            touch.Moved = Drag;
            touch.Released = Release;

            Transform p = PlayerCard.Box(panel.transform, "Controls", Panel, 0f, 0.095f, 1f, Floor);
            PlayerCard.Box(panel.transform, "Foot", Panel, 0f, 0f, 1f, 0.095f); // the ALL-STOP bar lies over this
            PlayerCard.Box(p, "Gold Rule", Gold, 0f, 0.988f, 1f, 1f);
            for (int i = 0; i < Order.Length; i++)
            {
                Part part = Order[i];
                float x = 0.02f + i * 0.96f / 7f;
                Button chip = B4Ui.MakeButton(p, Names[(int)part], Names[(int)part], font, Key, x + 0.003f, 0.80f, x + 0.134f, 0.96f);
                Text label = chip.GetComponentInChildren<Text>();
                label.fontSize = 28; PlayerCard.Fit(label, 14);
                chip.onClick.AddListener(() => Edit(part));
                chips[i] = chip.GetComponent<Image>();
            }
            title = Words(p, "Title", 26, font, Gold, 0.24f, 0.685f, 0.76f, 0.785f);
            note = Words(p, "Note", 28, font, Cream, 0.03f, 0.275f, 0.97f, 0.385f);

            stepper = Page(p, "Stepper");
            Step("<<", 0.02f, -10, font); Step("<", 0.135f, -1, font); Step(">", 0.755f, 1, font); Step(">>", 0.87f, 10, font);
            value = Words(stepper.transform, "Value", 46, font, Color.white, 0.255f, 0.40f, 0.745f, 0.68f);

            slider = Page(p, "Skin");
            BuildSkin(slider.transform, font);

            strip = Page(p, "Clips");
            BuildClips(strip.transform);

            B4Ui.MakeButton(p, "Flip", "FLIP CARD", font, Key, 0.02f, 0.04f, 0.325f, 0.255f).onClick.AddListener(() => Flip(1));
            B4Ui.MakeButton(p, "Surprise", "SURPRISE ME", font, Key, 0.345f, 0.04f, 0.655f, 0.255f).onClick.AddListener(() => { Wear(PlayerCard.Surprise()); Buzz(12); });
            Button done = B4Ui.MakeButton(p, "Done", "DONE", font, Gold, 0.675f, 0.04f, 0.98f, 0.255f);
            done.GetComponentInChildren<Text>().color = Dark;
            done.onClick.AddListener(() => Done?.Invoke());
            foreach (Text label in p.GetComponentsInChildren<Text>(true)) if (label.name == "Label" && !label.resizeTextForBestFit) PlayerCard.Fit(label, 18);
            panel.SetActive(false);
        }

        private static GameObject Page(Transform parent, string name)
        {
            var page = new GameObject(name, typeof(RectTransform));
            page.transform.SetParent(parent, false);
            B4Ui.Anchor((RectTransform)page.transform, 0f, 0f, 1f, 1f);
            return page;
        }

        private static Text Words(Transform parent, string name, int size, Font font, Color color, float x0, float y0, float x1, float y1)
        {
            Text words = B4Ui.MakeText(parent, name, "", size, font, TextAnchor.MiddleCenter, color);
            PlayerCard.Fit(words, 14);
            B4Ui.Anchor(words.rectTransform, x0, y0, x1, y1);
            return words;
        }

        private static void Light(Image key, bool on)
        {
            key.color = on ? Gold : Key;
            key.GetComponentInChildren<Text>().color = on ? Dark : Cream;
        }

        private void Step(string label, float x, int by, Font font) =>
            B4Ui.MakeButton(stepper.transform, label, label, font, Key, x, 0.40f, x + 0.11f, 0.68f).onClick.AddListener(() => { Wear(look.Stepped((int)Editing, by)); Buzz(8); });

        private void BuildSkin(Transform page, Font font)
        {
            var ramp = new Texture2D(100, 1, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp, hideFlags = HideFlags.DontSave };
            for (int i = 0; i < 100; i++) ramp.SetPixel(i, 0, CardRig.SkinAt(i + 1));
            ramp.Apply();
            var bar = new GameObject("Skin Bar").AddComponent<RawImage>(); // the whole bar takes the finger, not only the knob
            bar.transform.SetParent(page, false);
            bar.texture = ramp;
            B4Ui.Anchor(bar.rectTransform, 0.03f, 0.43f, 0.74f, 0.65f);
            var track = new GameObject("Track", typeof(RectTransform));
            track.transform.SetParent(bar.transform, false);
            B4Ui.Anchor((RectTransform)track.transform, 0.02f, 0f, 0.98f, 1f);
            var knob = new GameObject("Knob").AddComponent<Image>();
            knob.transform.SetParent(track.transform, false);
            knob.color = Color.white;
            knob.rectTransform.sizeDelta = new Vector2(20f, 20f);
            var edge = knob.gameObject.AddComponent<Outline>();
            edge.effectColor = Dark; edge.effectDistance = new Vector2(3f, 3f);
            skin = bar.gameObject.AddComponent<Slider>();
            skin.targetGraphic = knob;
            skin.handleRect = knob.rectTransform;
            skin.minValue = 1f; skin.maxValue = 100f; skin.wholeNumbers = true;
            skin.onValueChanged.AddListener(at => { CardLook next = look; next.tone = (int)at; quick = true; Wear(next); });
            B4Ui.MakeButton(page, "AsPainted", "AS PAINTED", font, Key, 0.765f, 0.42f, 0.98f, 0.66f).onClick.AddListener(() => { CardLook next = look; next.tone = 0; Wear(next); });
        }

        private void BuildClips(Transform page)
        {
            const float wide = 124f;
            Transform view = PlayerCard.Box(page, "View", new Color(0f, 0f, 0f, 0.25f), 0.02f, 0.385f, 0.98f, 0.695f);
            view.gameObject.AddComponent<RectMask2D>();
            var row = (RectTransform)new GameObject("Row", typeof(RectTransform)).transform;
            row.SetParent(view, false);
            row.anchorMin = new Vector2(0f, 0f); row.anchorMax = new Vector2(0f, 1f); row.pivot = new Vector2(0f, 0.5f);
            row.sizeDelta = new Vector2(BadgeStage.ClipCount * wide, 0f);
            clipScroll = view.gameObject.AddComponent<ScrollRect>();
            clipScroll.content = row;
            clipScroll.vertical = false;
            var thumbs = Resources.Load<Texture2D>("Badge/clips");
            for (int i = 0; i < BadgeStage.ClipCount; i++)
            {
                int index = i;
                var key = new GameObject("Clip " + (i + 1)).AddComponent<Image>();
                key.transform.SetParent(row, false);
                RectTransform r = key.rectTransform;
                r.anchorMin = Vector2.zero; r.anchorMax = new Vector2(0f, 1f); r.pivot = new Vector2(0f, 0.5f);
                r.anchoredPosition = new Vector2(i * wide + 4f, 0f); r.sizeDelta = new Vector2(wide - 8f, -8f);
                key.gameObject.AddComponent<Button>().onClick.AddListener(() => WearClip(index));
                clipKeys[i] = key;
                RawImage face = PlayerCard.Picture(key.transform, "Face", 0.03f, 0.03f, 0.97f, 0.97f);
                face.texture = thumbs;
                face.uvRect = new Rect(i % 10 * 0.1f, 1f - (i / 10 + 1) / 3f, 0.1f, 1f / 3f);
                face.GetComponent<AspectRatioFitter>().aspectRatio = 140f / 156f;
            }
        }

        // ------------------------------------------------------------------ a short tick under the finger

        private static void Buzz(long milliseconds)
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                using (var player = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
                using (var activity = player.GetStatic<AndroidJavaObject>("currentActivity"))
                using (var motor = activity.Call<AndroidJavaObject>("getSystemService", "vibrator"))
                    motor?.Call("vibrate", milliseconds);
            }
            catch (Exception e) { Debug.LogWarning("[Badge] no vibration: " + e.Message); }
#endif
        }
    }

    /// <summary>One finger on the badge, measured in screen heights.</summary>
    public sealed class BadgeTouch : MonoBehaviour, IPointerDownHandler, IDragHandler, IPointerUpHandler
    {
        public Action<Vector2> Moved;
        public Action<Vector2, Vector2, float> Released;
        private int finger = int.MinValue;
        private float since;

        public void OnPointerDown(PointerEventData e) { if (finger != int.MinValue) return; finger = e.pointerId; since = Time.unscaledTime; Moved(Vector2.zero); }
        public void OnDrag(PointerEventData e) { if (e.pointerId == finger) Moved(By(e)); }
        public void OnPointerUp(PointerEventData e)
        {
            if (e.pointerId != finger) return;
            finger = int.MinValue;
            Released(new Vector2(e.position.x / Screen.width, e.position.y / Screen.height), By(e), Time.unscaledTime - since);
        }
        private void OnDisable() => finger = int.MinValue;
        private static Vector2 By(PointerEventData e) => (e.position - e.pressPosition) / Screen.height;
    }
}
