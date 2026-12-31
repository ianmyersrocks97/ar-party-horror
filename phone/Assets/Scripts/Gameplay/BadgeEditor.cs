using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// "Who are you?" on a real ID badge: the hanging 3D card shows the player's own look, and tapping a part of the card changes that
    /// part. Tilting or dragging sways it, a swipe turns it to the items of the belief. The controls are the paper form that goes with
    /// it: printed boxes, filled in with a pen while you choose, stamped when you are done.
    /// </summary>
    public sealed class BadgeEditor : MonoBehaviour
    {
        public enum Part { Head, Belief, Profession, Hair, HairColor, Skin, Clip } // the first five in the order of CardLook.Stepped
        private const string ClipKey = "haunt.card.clip";
        private const float FormTop = 0.325f, Floor = 0.39f; // the form starts over the ALL-STOP bar; the photo row lies on top of it
        private static readonly string[] Names = { "HEAD", "BELIEF", "JOB", "HAIR", "COLOR", "SKIN", "CLIP" };
        private static readonly Part[] Order = { Part.Head, Part.Skin, Part.Hair, Part.HairColor, Part.Profession, Part.Belief, Part.Clip };

        private static readonly float[] Starts = { 0f, 0.132f, 0.261f, 0.390f, 0.537f, 0.660f, 0.822f }; // the tick boxes, spaced by their words

        /// <summary>Where each part is printed on the front, in card pixels.</summary>
        private static readonly Rect[] Places =
        {
            new Rect(764f, 1590f, 262f, 204f), new Rect(180f, 1494f, 1140f, 68f), new Rect(180f, 1420f, 1140f, 68f),
            new Rect(1053f, 1590f, 262f, 204f), new Rect(187f, 1590f, 262f, 204f), new Rect(475f, 1590f, 262f, 204f), default,
        };

        internal static readonly Color Ink = new Color(0.07f, 0.13f, 0.44f), Print = new Color(0.17f, 0.17f, 0.19f), Red = new Color(0.70f, 0.10f, 0.12f), Clear = new Color(1f, 1f, 1f, 0f);

        public event Action<CardLook> Changed;
        public event Action<byte[]> SelfieChanged;
        public event Action Done;
        /// <summary>Power of a profession on this host, or null.</summary>
        public Func<string, string> PowerOf = _ => null;

        private GameObject panel, stepper, slider, strip;
        private RawImage window;
        private readonly Image[] ticks = new Image[7];
        private Image clipRing;
        private RectMask2D written;
        private RectTransform pen, stamp;
        private Font typed;
        private float writeAt = -10f, tickAt = -10f, ringAt = -10f, stampAt = -1f, penLeft, penRight;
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
        private CanvasGroup form;
        private Button shoot, drop;
        private Text faceNote;
        private Texture2D selfie;
        private WebCamTexture lens;
        private float lensSince;
        private bool asking, seen;
        private readonly BadgePreviewDelay previewDelay = new BadgePreviewDelay(12);
        private RenderTexture[] previewRing;
        private int previewRingW, previewRingH;
        private float nextPreviewStamp;

        public bool IsOpen => panel != null && panel.activeSelf;
        public Part Editing { get; private set; }

        // ------------------------------------------------------------------ open and shut

        public void Open(CardLook now)
        {
            look = now;
            page = Mathf.Max(0, BadgePrint.ItemsOf(look.BeliefId).FindIndex(i => i.id == look.StarterId)) / BadgePrint.ItemsAPage;
            panel.SetActive(true);
            if (print == null) print = new BadgePrint();
            if (selfie == null) selfie = BadgeSelfie.Load();
            print.selfie = selfie;
            ShowFace();
            if (stage == null) stage = new BadgeStage(print.front, print.back);
            stage.SetClip(PlayerPrefs.GetInt(ClipKey, 13));
            stage.swayZ.speed[2] = 1.1f; stage.swayX.speed[2] = 0.5f; // arrives still swinging a little
            if (SystemInfo.supportsGyroscope) Input.gyro.enabled = true;
            restPitch = float.NaN;
            frontOld = backOld = true;
            quick = rough = false;
            stampAt = -1f;
            stamp.gameObject.SetActive(false);
            RecHudOverlay.FormOpen = true;
            Edit(Part.Head);
        }

        /// <summary>Everything 3D is thrown away; the room needs the memory.</summary>
        public void Shut()
        {
            StopLens();
            RecHudOverlay.FormOpen = false;
            panel.SetActive(false);
            stage?.Dispose(); stage = null;
            print?.Dispose(); print = null;
            Things.Kill(selfie); selfie = null;
            if (picture != null) { window.texture = null; picture.Release(); Things.Kill(picture); picture = null; }
        }

        private void OnDestroy()
        {
            ClearPreviewRing();
            if (panel != null) Shut();
        }

        private void OnDisable() => StopLens();

        private void OnApplicationPause(bool away)
        {
            if (!away) frontOld = backOld = true; // Android may have dropped the pictures
            else if (lens != null) StopLens(); // the permission question also pauses the app, and must be answered
        }

        // ------------------------------------------------------------------ every frame

        private void Update()
        {
            if (!IsOpen) return;
            ReadTilt(Time.unscaledDeltaTime);
            stage.Step(Mathf.Min(0.05f, Time.unscaledDeltaTime));
            Film();
            Refresh(Time.unscaledTime);
            Draw(Screen.width, Screen.height);
            Write(Time.unscaledTime);
        }

        /// <summary>Moves the ink: a tick, a ring or a word grows as the pen makes it, and the stamp comes down.</summary>
        private void Write(float now)
        {
            ticks[(int)Editing].fillAmount = Mathf.Clamp01((now - tickAt) / 0.16f);
            clipRing.fillAmount = Mathf.Clamp01((now - ringAt) / 0.22f);
            float word = Mathf.Clamp01((now - writeAt) / 0.38f), away = Mathf.Clamp01((now - writeAt - 0.38f) / 0.3f);
            Rect line = written.rectTransform.rect;
            float at = Mathf.Lerp(penLeft, penRight, word);
            written.padding = new Vector4(0f, -30f, word < 1f ? line.width * 0.5f - at : -30f, -30f);
            bool shown = away < 1f && penRight > penLeft && Editing <= Part.HairColor;
            if (pen.gameObject.activeSelf != shown) pen.gameObject.SetActive(shown);
            if (shown) pen.anchoredPosition = new Vector2(at + away * away * 700f, Mathf.Sin(now * 55f) * 9f * (word < 1f ? 1f : 0f) - away * away * 500f - 8f);

            if (stampAt < 0f) return;
            float down = Mathf.Clamp01((now - stampAt) / 0.11f);
            stamp.localScale = Vector3.one * Mathf.Lerp(1.9f, 1f, down * down);
            if (now - stampAt < 0.75f) return;
            stampAt = -1f;
            Done?.Invoke();
        }

        private void Sign()
        {
            if (stampAt >= 0f) return;
            stampAt = Time.unscaledTime;
            stamp.localScale = Vector3.one * 1.9f;
            stamp.gameObject.SetActive(true);
            HauntSounds.Play("thud", 0.4f);
            Buzz(40);
        }

        /// <summary>Prints what changed: the photo small while the skin slider moves, belief icons one a frame.</summary>
        private void Refresh(float now)
        {
            if (frontOld && !seen && now >= printedAt + (quick ? 0.07f : rough ? 0.25f : 0f))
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
            Vector3 gravity = BadgeSway.Gravity();
            if (gravity.sqrMagnitude < 0.1f) { stage.tilt = Vector2.zero; return; } // no sensor
            Vector2 lean = BadgeSway.Lean(gravity);
            if (float.IsNaN(restPitch)) restPitch = lean.y;
            restPitch += (lean.y - restPitch) * Mathf.Min(1f, dt * 0.15f); // however the phone is usually held becomes straight down
            stage.tilt = new Vector2(Mathf.Clamp(lean.x * 0.45f, -0.17f, 0.17f), Mathf.Clamp((lean.y - restPitch) * 0.9f, -0.4f, 0.4f));
        }

        // ------------------------------------------------------------------ touching the badge

        private void Drag(Vector2 moved) => stage.hand = new Vector2(Mathf.Clamp(moved.x * 1.5f, -0.6f, 0.6f), Mathf.Clamp(moved.y * 1.7f, -0.6f, 0.6f));

        /// <summary>moved in screen heights; at from 0 to 1.</summary>
        private void Release(Vector2 at, Vector2 moved, float seconds)
        {
            stage.hand = null;
            if (lens != null) return; // nothing turns or changes while the camera is in the frame
            if (BadgeSway.IsSwipe(moved, seconds)) Flip(moved.x > 0f ? 1 : -1);
            else if (moved.magnitude < 0.015f && seconds < 0.5f && stage.Hit(at, out Vector2 pixel)) Tap(pixel);
        }

        private void Tap(Vector2 pixel)
        {
            if (stage.BackShown) { TapBack(pixel); return; }
            if (PartAt(pixel) is Part part) { Edit(part); Buzz(12); }
        }

        /// <summary>A row picks the starting item; anywhere else turns the page.</summary>
        private void TapBack(Vector2 pixel)
        {
            var shown = BadgePrint.PageOf(look.BeliefId, ref page, out _);
            int row = BadgePrint.RowAt(pixel);
            Buzz(12);
            HauntSounds.Play("page", 0.4f);
            backOld = true;
            icon = 0;
            if (row < 0 || row >= shown.Count) { page++; return; }
            look.starter = shown[row].id;
            Changed?.Invoke(look);
            Say();
        }

        /// <summary>What a tap on the front of the card changes.</summary>
        public static Part? PartAt(Vector2 pixel)
        {
            for (int i = 0; i < Places.Length; i++)
                if (Places[i].Contains(pixel)) return (Part)i;
            if (pixel.y < 440f) return Part.Clip;
            return pixel.x > 160f && pixel.x < 1340f && pixel.y > 480f && pixel.y < 1420f ? Part.Head : (Part?)null; // the photo and the ID number
        }

        private void Flip(int way) { stage.Flip(way); Buzz(22); HauntSounds.Play("page"); Say(); }

        // ------------------------------------------------------------------ changing

        private void Edit(Part part)
        {
            Editing = part;
            if (stage.BackShown && part != Part.Belief && part != Part.Clip) Flip(1);
            stage.pick = Places[(int)part];
            for (int i = 0; i < ticks.Length; i++) ticks[i].enabled = i == (int)part;
            tickAt = ringAt = Time.unscaledTime;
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
            ringAt = Time.unscaledTime;
            PlayerPrefs.SetInt(ClipKey, index);
            HauntSounds.Play("clasp");
            Buzz(12);
            Say();
        }

        /// <summary>The words over the controls: what is chosen, and what it does.</summary>
        private void Say()
        {
            ThingRoster r = Things.Roster;
            ThingRoster.Entry job = r.professions[look.profession];
            title.text = new[] { "HEAD TYPE", "BELIEF", "PROFESSION", "HAIR TYPE", "HAIR COLOR", "SKIN COLOR", "CARABINER" }[(int)Editing];
            string help = "", was = value.text;
            switch (Editing)
            {
                case Part.Head: value.text = (look.head + 1) + " of " + r.heads.Length; break;
                case Part.Belief: value.text = r.beliefs[look.belief].name; 
                    help = BadgePrint.ItemsOf(look.BeliefId).Count == 0 ? "" : stage.BackShown ? "Tap the item you want to start with" :
                        "Starts with: " + Things.NameOf(look.StarterId) + ". Pick another on the back of the card";
                    break;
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
            if (help == "" && selfie != null) help = "The PC and TV still show your drawn character";
            note.text = help;
            skin.SetValueWithoutNotify(look.tone > 0 ? look.tone : CardRig.ToneOf(look.head));
            clipRing.rectTransform.anchoredPosition = new Vector2((stage.ClipIndex + 0.5f) * ClipWide, 0f);
            if (value.text == was) return;
            writeAt = Time.unscaledTime;
            float half = Mathf.Min(value.preferredWidth, value.rectTransform.rect.width) * 0.5f + 6f;
            penLeft = -half; penRight = value.text == "" ? -half : half;
        }

        // ------------------------------------------------------------------ the player's own face

        /// <summary>The photo row: what its two buttons do now, and one line under them.</summary>
        private void ShowFace(string problem = null)
        {
            form.interactable = lens == null;
            form.alpha = lens == null ? 1f : 0.35f;
            shoot.GetComponentInChildren<Text>().text = lens != null ? "TAKE PHOTO" : selfie != null ? "RETAKE" : "TAKE SELFIE";
            drop.GetComponentInChildren<Text>().text = lens != null ? "CANCEL" : "USE DRAWN CHARACTER";
            drop.gameObject.SetActive(lens != null || selfie != null);
            faceNote.text = problem ?? "Line up eyes & chin for your 3D head. Shared on LAN only.";
            faceNote.color = problem != null ? Red : Print;
        }

        private void PressShoot()
        {
            Buzz(12);
            if (lens != null) { Shoot(); return; }
            if (asking || stampAt >= 0f) return;
            if (Application.HasUserAuthorization(UserAuthorization.WebCam)) { StartLens(); return; }
            asking = true;
            StartCoroutine(Ask());
        }

        private System.Collections.IEnumerator Ask()
        {
            yield return Application.RequestUserAuthorization(UserAuthorization.WebCam);
            asking = false;
            if (!IsOpen || stampAt >= 0f) yield break;
            if (Application.HasUserAuthorization(UserAuthorization.WebCam)) StartLens();
            else ShowFace("No camera permission. Allow it in the phone's settings.");
        }

        private void PressDrop()
        {
            Buzz(12);
            if (lens != null) { StopLens(); return; }
            if (stampAt >= 0f) return;
            if (!BadgeSelfie.Delete()) { ShowFace("The selfie could not be deleted. Try again."); return; }
            Keep(null);
        }

        private void Keep(Texture2D photo)
        {
            Things.Kill(selfie);
            print.selfie = selfie = photo;
            frontOld = true;
            SelfieChanged?.Invoke(photo != null ? BadgeSelfie.LoadFaceBytes() : null);
            ShowFace();
            Say();
        }

        private static bool RoomHasCamera()
        {
            var room = FindObjectOfType<RoomLocationTracker>();
            return P3JoinFallbackController.TrackingOwnsCamera(room != null && room.IsActive, room != null && room.ResumePending, UnityEngine.XR.ARFoundation.ARSession.state);
        }

        private void StartLens()
        {
            if (RoomHasCamera()) { ShowFace("Close the room camera first."); return; }
            int own = Array.FindIndex(WebCamTexture.devices, d => d.isFrontFacing);
            if (own < 0) { ShowFace("No front camera found on this phone."); return; }
            if (stage.BackShown) Flip(1);
            stage.hand = null;
            lens = new WebCamTexture(WebCamTexture.devices[own].name, 1280, 720, 24);
            lens.Play();
            lensSince = Time.unscaledTime;
            ShowFace();
        }

        /// <summary>Lets go of the camera, whatever it was doing.</summary>
        private void StopLens(string problem = null)
        {
            StopAllCoroutines(); // only the permission question
            asking = false;
            ClearPreviewRing();
            if (lens == null) return;
            lens.Stop();
            Things.Kill(lens);
            lens = null;
            seen = false;
            frontOld = true;
            ShowFace(problem);
        }

        private void ClearPreviewRing()
        {
            previewDelay.Clear();
            nextPreviewStamp = 0f;
            if (previewRing == null) return;
            for (int i = 0; i < previewRing.Length; i++)
            {
                if (previewRing[i] != null)
                {
                    previewRing[i].Release();
                    Things.Kill(previewRing[i]);
                    previewRing[i] = null;
                }
            }
            previewRing = null;
            previewRingW = previewRingH = 0;
        }

        private void EnsurePreviewRing(int srcW, int srcH)
        {
            int rw = 256;
            int rh = Mathf.Clamp(Mathf.RoundToInt(256f * srcH / Mathf.Max(1, srcW)), 64, 512);
            if (previewRing != null && previewRingW == rw && previewRingH == rh) return;
            ClearPreviewRing();
            previewRingW = rw;
            previewRingH = rh;
            previewRing = new RenderTexture[previewDelay.Capacity];
            for (int i = 0; i < previewRing.Length; i++)
                previewRing[i] = new RenderTexture(rw, rh, 0) { name = "BadgePreviewRing_" + i };
        }

        /// <summary>Puts each new camera picture into the photo's place on the badge.</summary>
        private void Film()
        {
            if (lens == null) return;
            if (RoomHasCamera()) { StopLens("Close the room camera first."); return; }
            if (!seen && Time.unscaledTime - lensSince > 6f) { StopLens("The camera did not start. Try again."); return; }
            if (!lens.didUpdateThisFrame || lens.width <= 16) return; // 16 wide until the first real picture
            if (!seen) print.PrintFront(look, true); // the words may still be old
            seen = true;
            if (Bodycam.BodycamDarknessSettings.KidMode)
            {
                ClearPreviewRing();
                print.PrintLive(lens);
                return;
            }
            float now = Time.unscaledTime;
            if (now >= nextPreviewStamp)
            {
                nextPreviewStamp = now + 0.045f; // ~22 Hz capture -> ~0.5s total span across 12 RAM-only slots
                EnsurePreviewRing(lens.width, lens.height);
                int readSlot = previewDelay.PushAndPickDelayed(now, 0.40f, out int writeSlot);
                Graphics.Blit(lens, previewRing[writeSlot]);
                var crop = BadgeSelfie.CropOf(lens.width, lens.height, lens.videoRotationAngle, lens.videoVerticallyMirrored, true, BadgePrint.PhotoAspect);
                print.PrintLive(previewRing[readSlot], crop);
            }
        }

        private void Shoot()
        {
            if (!seen) return;
            Texture2D photo = BadgeSelfie.Take(lens, BadgePrint.PhotoAspect);
            StopLens(photo == null ? "The selfie could not be saved." : null);
            if (photo == null) return;
            HauntSounds.Play("clasp");
            Keep(photo);
        }

        // ------------------------------------------------------------------ controls

        public void Build(Transform root)
        {
            typed = Resources.Load<Font>("Form/Typewriter");
            panel = PlayerCard.Box(root, "Badge Editor", Color.black, 0f, 0f, 1f, 1f).gameObject;
            window = new GameObject("Badge").AddComponent<RawImage>();
            window.transform.SetParent(panel.transform, false);
            B4Ui.Anchor(window.rectTransform, 0f, 0f, 1f, 1f);
            var touch = window.gameObject.AddComponent<BadgeTouch>();
            touch.Moved = Drag;
            touch.Released = Release;

            RawImage paper = Art(panel.transform, "Paper", "paper", 0f, 0f, 1f, Floor);
            paper.raycastTarget = true; // a finger on the form never swings the badge
            RawImage tear = Art(panel.transform, "Torn Edge", "tear", 0f, Floor, 1f, Floor);
            tear.rectTransform.offsetMin = new Vector2(0f, -12f); tear.rectTransform.offsetMax = new Vector2(0f, 42f);
            Words(panel.transform, "Small Print", "FORM 47-H   REV. 12/26\nPRESS FIRMLY. YOU ARE MAKING THREE COPIES.\nFALSE STATEMENTS WILL BE HAUNTED.", 19, typed, Print, 0.035f, 0.022f, 0.56f, 0.088f).alignment = TextAnchor.MiddleLeft;

            var p = (RectTransform)new GameObject("Form", typeof(RectTransform)).transform;
            p.SetParent(panel.transform, false);
            B4Ui.Anchor(p, 0f, 0.095f, 1f, FormTop);
            form = p.gameObject.AddComponent<CanvasGroup>();
            Words(p, "Heading", "APPLICATION FOR HAUNT CREDENTIALS", 27, typed, Print, 0.03f, 0.915f, 0.72f, 0.985f).alignment = TextAnchor.MiddleLeft;
            Words(p, "Order", "USE INK ONLY", 21, typed, Red, 0.74f, 0.915f, 0.97f, 0.985f).alignment = TextAnchor.MiddleRight;
            for (int i = 0; i < Order.Length; i++)
            {
                Part part = Order[i];
                float x = 0.02f + Starts[i], end = i + 1 < Order.Length ? 0.02f + Starts[i + 1] : 0.985f;
                Transform cell = PlayerCard.Box(p, Names[(int)part], Clear, x, 0.79f, end, 0.915f);
                cell.gameObject.AddComponent<Button>().onClick.AddListener(() => { Edit(part); Buzz(8); });
                Image square = Drawn(cell, "Square", "check", Print);
                Pin(square.rectTransform, new Vector2(0f, 0.5f), new Vector2(21f, 0f), new Vector2(38f, 38f));
                ticks[(int)part] = Drawn(cell, "Tick", "tick", Ink);
                Pin(ticks[(int)part].rectTransform, new Vector2(0f, 0.5f), new Vector2(26f, 7f), new Vector2(56f, 56f));
                Text label = Words(cell, "Label", Names[(int)part], 24, typed, Print, 0f, 0f, 1f, 1f);
                label.alignment = TextAnchor.MiddleLeft;
                label.rectTransform.offsetMin = new Vector2(45f, 0f);
            }

            Boxed(p, "Section", 0.02f, 0.29f, 0.98f, 0.785f);
            title = Words(p, "Title", "", 24, typed, Print, 0.04f, 0.695f, 0.6f, 0.77f); title.alignment = TextAnchor.MiddleLeft;
            note = Words(p, "Note", "", 25, typed, Print, 0.04f, 0.30f, 0.96f, 0.385f);

            stepper = Page(p, "Stepper");
            Step("Back Ten", "skip", 0.035f, -10); Step("Back", "next", 0.145f, -1); Step("Next", "next", 0.745f, 1); Step("Next Ten", "skip", 0.855f, 10);
            Art(stepper.transform, "Rule", "rule", 0.26f, 0.405f, 0.74f, 0.43f).color = Print;
            written = Page(stepper.transform, "Written").AddComponent<RectMask2D>();
            B4Ui.Anchor(written.rectTransform, 0.262f, 0.385f, 0.738f, 0.70f);
            value = Words(written.transform, "Value", "", 84, Resources.Load<Font>("Form/Handwriting"), Ink, 0f, -0.13f, 1f, 0.87f);

            slider = Page(p, "Skin");
            BuildSkin(slider.transform);

            strip = Page(p, "Clips");
            BuildClips(strip.transform);

            Printed(p, "FLIP CARD", 0.02f, 0.045f, 0.325f, 0.255f).onClick.AddListener(() => Flip(1));
            Printed(p, "SURPRISE ME", 0.345f, 0.045f, 0.655f, 0.255f).onClick.AddListener(() => { Wear(PlayerCard.Surprise()); Buzz(12); });
            Transform done = PlayerCard.Box(p, "Done", Clear, 0.675f, 0.03f, 0.98f, 0.27f);
            done.gameObject.AddComponent<Button>().onClick.AddListener(Sign);
            Stamp(done, "DONE", 54, new Vector2(286f, 108f), -3f);

            Transform own = Page(panel.transform, "Own Photo").transform;
            B4Ui.Anchor((RectTransform)own, 0f, FormTop, 1f, Floor);
            own.SetSiblingIndex(p.GetSiblingIndex()); // the pen passes over it
            shoot = Printed(own, "TAKE SELFIE", 0.02f, 0.30f, 0.40f, 0.94f);
            shoot.onClick.AddListener(PressShoot);
            drop = Printed(own, "USE DRAWN CHARACTER", 0.42f, 0.30f, 0.98f, 0.94f);
            drop.onClick.AddListener(PressDrop);
            faceNote = Words(own, "Privacy", "", 24, typed, Print, 0.03f, 0.02f, 0.97f, 0.28f);
            faceNote.alignment = TextAnchor.MiddleLeft;

            pen = Art(p, "Pen", "pen", 0f, 0f, 0f, 0f).rectTransform;
            pen.anchorMin = pen.anchorMax = new Vector2(0.5f, 0.47f); pen.pivot = new Vector2(14f / 470f, 1f - 14f / 470f);
            pen.sizeDelta = new Vector2(360f, 360f);
            stamp = Stamp(p, "APPROVED", 92, new Vector2(620f, 236f), 7f);
            stamp.anchorMin = stamp.anchorMax = new Vector2(0.5f, 0.56f);
            stamp.gameObject.SetActive(false);
            panel.SetActive(false);
        }

        // ------------------------------------------------------------------ things on paper

        internal static RawImage Art(Transform parent, string name, string art, float x0, float y0, float x1, float y1)
        {
            var picture = new GameObject(name).AddComponent<RawImage>();
            picture.transform.SetParent(parent, false);
            picture.texture = Resources.Load<Texture2D>("Form/" + art);
            picture.raycastTarget = false;
            B4Ui.Anchor(picture.rectTransform, x0, y0, x1, y1);
            return picture;
        }

        /// <summary>A pen stroke or print that can grow from left to right, or be stretched by its middle.</summary>
        internal static Image Drawn(Transform parent, string name, string art, Color color, float border = 0f)
        {
            var image = new GameObject(name).AddComponent<Image>();
            image.transform.SetParent(parent, false);
            var picture = Resources.Load<Texture2D>("Form/" + art);
            image.sprite = Sprite.Create(picture, new Rect(0f, 0f, picture.width, picture.height), Vector2.one * 0.5f, 100f, 0, SpriteMeshType.FullRect, Vector4.one * border);
            image.type = border > 0f ? Image.Type.Sliced : Image.Type.Filled;
            image.fillMethod = Image.FillMethod.Horizontal;
            image.color = color;
            image.raycastTarget = false;
            return image;
        }

        internal static Image Boxed(Transform parent, string name, float x0, float y0, float x1, float y1)
        {
            Image box = Drawn(parent, name, "box", Print, 24f);
            B4Ui.Anchor(box.rectTransform, x0, y0, x1, y1);
            return box;
        }

        internal static void Pin(RectTransform r, Vector2 anchor, Vector2 at, Vector2 size) { r.anchorMin = r.anchorMax = anchor; r.anchoredPosition = at; r.sizeDelta = size; }

        private Button Printed(Transform parent, string label, float x0, float y0, float x1, float y1)
        {
            Image box = Boxed(parent, label, x0, y0, x1, y1);
            box.raycastTarget = true;
            if (label.Length > 0) Words(box.transform, "Label", label, 32, typed, Print, 0.05f, 0f, 0.95f, 0.96f);
            return box.gameObject.AddComponent<Button>();
        }

        internal static RectTransform Stamp(Transform parent, string word, int size, Vector2 wide, float turn)
        {
            Image frame = Drawn(parent, word, "stamp", Red);
            Pin(frame.rectTransform, Vector2.one * 0.5f, Vector2.zero, wide);
            frame.transform.localRotation = Quaternion.Euler(0f, 0f, turn);
            Text words = Words(frame.transform, "Word", word, size, Resources.Load<Font>("Form/Typewriter"), Red, 0.08f, 0.1f, 0.92f, 0.86f);
            words.fontStyle = FontStyle.Bold;
            return frame.rectTransform;
        }

        internal static GameObject Page(Transform parent, string name)
        {
            var page = new GameObject(name, typeof(RectTransform));
            page.transform.SetParent(parent, false);
            B4Ui.Anchor((RectTransform)page.transform, 0f, 0f, 1f, 1f);
            return page;
        }

        internal static Text Words(Transform parent, string name, string text, int size, Font font, Color color, float x0, float y0, float x1, float y1)
        {
            Text words = B4Ui.MakeText(parent, name, text, size, font, TextAnchor.MiddleCenter, color);
            PlayerCard.Fit(words, 14);
            B4Ui.Anchor(words.rectTransform, x0, y0, x1, y1);
            return words;
        }

        private void Step(string name, string arrow, float x, int by)
        {
            Button key = Printed(stepper.transform, "", x, 0.40f, x + 0.10f, 0.68f);
            key.name = name;
            key.onClick.AddListener(() => { Wear(look.Stepped((int)Editing, by)); Buzz(8); HauntSounds.Play("page", 0.3f); });
            Image pointer = Drawn(key.transform, "Arrow", arrow, Ink);
            Pin(pointer.rectTransform, Vector2.one * 0.5f, Vector2.zero, new Vector2(78f, 62f));
            if (by < 0) pointer.transform.localScale = new Vector3(-1f, 1f, 1f);
        }

        private void BuildSkin(Transform page)
        {
            // a printed colour scale, one patch every fourth place; the choice is ringed with the pen
            var ramp = new Texture2D(100, 1, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Point, hideFlags = HideFlags.DontSave };
            for (int i = 0; i < 100; i++) ramp.SetPixel(i, 0, CardRig.SkinAt(i / 4 * 4 + 3));
            ramp.Apply();
            Transform reach = PlayerCard.Box(page, "Skin Bar", Clear, 0.035f, 0.40f, 0.72f, 0.70f); // the whole bar takes the finger, not only the ring
            var bar = new GameObject("Scale").AddComponent<RawImage>();
            bar.transform.SetParent(reach, false);
            bar.texture = ramp;
            bar.raycastTarget = false;
            B4Ui.Anchor(bar.rectTransform, 0.01f, 0.24f, 0.99f, 0.76f);
            Image frame = Boxed(reach, "Frame", 0f, 0.2f, 1f, 0.8f);
            frame.raycastTarget = false;
            var track = new GameObject("Track", typeof(RectTransform));
            track.transform.SetParent(reach, false);
            B4Ui.Anchor((RectTransform)track.transform, 0.02f, 0f, 0.98f, 1f);
            Image ring = Drawn(track.transform, "Ring", "ring", Ink);
            ring.rectTransform.sizeDelta = new Vector2(112f, 0f);
            skin = reach.gameObject.AddComponent<Slider>();
            skin.transition = Selectable.Transition.None;
            skin.handleRect = ring.rectTransform;
            skin.minValue = 1f; skin.maxValue = 100f; skin.wholeNumbers = true;
            skin.onValueChanged.AddListener(at => { CardLook next = look; next.tone = (int)at; quick = true; Wear(next); });
            Printed(page, "AS PAINTED", 0.745f, 0.42f, 0.965f, 0.68f).onClick.AddListener(() => { CardLook next = look; next.tone = 0; Wear(next); });
        }

        private const float ClipWide = 124f;

        private void BuildClips(Transform page)
        {
            Transform view = PlayerCard.Box(page, "View", Clear, 0.03f, 0.385f, 0.97f, 0.70f);
            view.gameObject.AddComponent<RectMask2D>();
            var row = (RectTransform)new GameObject("Row", typeof(RectTransform)).transform;
            row.SetParent(view, false);
            row.anchorMin = new Vector2(0f, 0f); row.anchorMax = new Vector2(0f, 1f); row.pivot = new Vector2(0f, 0.5f);
            row.sizeDelta = new Vector2(BadgeStage.ClipCount * ClipWide, 0f);
            clipScroll = view.gameObject.AddComponent<ScrollRect>();
            clipScroll.content = row;
            clipScroll.vertical = false;
            var thumbs = Resources.Load<Texture2D>("Badge/clips");
            for (int i = 0; i < BadgeStage.ClipCount; i++)
            {
                int index = i;
                var key = new GameObject("Clip " + (i + 1)).AddComponent<Image>();
                key.transform.SetParent(row, false);
                key.color = Clear;
                RectTransform r = key.rectTransform;
                r.anchorMin = Vector2.zero; r.anchorMax = new Vector2(0f, 1f); r.pivot = new Vector2(0f, 0.5f);
                r.anchoredPosition = new Vector2(i * ClipWide, 0f); r.sizeDelta = new Vector2(ClipWide, 0f);
                key.gameObject.AddComponent<Button>().onClick.AddListener(() => WearClip(index));
                RawImage face = PlayerCard.Picture(key.transform, "Face", 0.12f, 0.12f, 0.88f, 0.88f);
                face.texture = thumbs;
                face.color = new Color(0.42f, 0.46f, 0.62f); // drawn in ink
                face.uvRect = new Rect(i % 10 * 0.1f, 1f - (i / 10 + 1) / 3f, 0.1f, 1f / 3f);
                face.GetComponent<AspectRatioFitter>().aspectRatio = 140f / 156f;
            }
            clipRing = Drawn(row, "Ring", "ring", Ink);
            Pin(clipRing.rectTransform, new Vector2(0f, 0.5f), Vector2.zero, new Vector2(136f, 146f));
        }

        // ------------------------------------------------------------------ a short tick under the finger

        internal static void Buzz(long milliseconds)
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
