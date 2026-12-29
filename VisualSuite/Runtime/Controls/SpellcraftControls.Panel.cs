using System.Collections.Generic;
using UnityEngine;

namespace Haunt.VisualSuite
{
    public sealed partial class SpellcraftControls
    {
        private enum PanelTab { Actions, Looks }
        private enum PanelClick { Command, Actions, Looks }

        private readonly struct Button
        {
            public readonly Rect Bounds;
            public readonly string Label, Shortcut;
            public readonly SpellcraftCommand Command;
            public readonly PanelClick Click;
            public readonly bool Selected, Available;

            public Button(Rect bounds, string label, string shortcut, SpellcraftCommand command,
                bool selected, bool available, PanelClick click = PanelClick.Command)
            {
                Bounds = bounds;
                Label = label;
                Shortcut = shortcut;
                Command = command;
                Selected = selected;
                Available = available;
                Click = click;
            }

            public bool SameAction(Button other) => Click == other.Click && Command == other.Command;
        }

        private static readonly Color Panel = new Color(.059f, .066f, .089f, .97f);
        private static readonly Color Divider = new Color(.235f, .268f, .33f, .85f);
        private static readonly Color ButtonFill = new Color(.12f, .135f, .173f, 1f);
        private static readonly Color ActiveFill = new Color(.088f, .258f, .29f, 1f);
        private static readonly Color Accent = new Color(.47f, .86f, .96f, 1f);
        private static readonly Color Ink = new Color(.91f, .94f, .96f, 1f);
        private static readonly Color LowInk = new Color(.59f, .641f, .72f, 1f);
#if ENABLE_LEGACY_INPUT_MANAGER
        private static readonly KeyCode[] ActionKeys =
        {
            KeyCode.Alpha1, KeyCode.Alpha2, KeyCode.Alpha3, KeyCode.Alpha4, KeyCode.Alpha5, KeyCode.Alpha6
        };
#endif
        private readonly List<Button> buttons = new List<Button>(24);
        private PanelTab tab;
        private Rect panelBounds, radialBounds, radialCenter;
        private Button? pressed;
        private float scale;
        private bool touchLayout;
#if ENABLE_LEGACY_INPUT_MANAGER
        private int activeTouch = -1, lastTouchFrame = -10;
#endif
        private GUIStyle normalLabel, smallLabel, headingLabel, keyLabel;

        /// <summary>Use bottom-left Unity screen coordinates. The host can suppress world or camera input here.</summary>
        public bool PointerOverControls(Vector2 screenPoint)
        {
            if (!isActiveAndEnabled || !inputEnabled)
                return false;
            BuildLayout();
            Vector2 point = PanelPoint(screenPoint);
            return panelBounds.Contains(point) || (surfaceOpen && radialBounds.Contains(point));
        }

        /// <summary>External pointer input accepting bottom-left Unity screen coordinates.</summary>
        public void PointerDown(Vector2 screenPoint)
        {
            if (!isActiveAndEnabled || !inputEnabled)
                return;
            AimAt(screenPoint);
            pressed = HitButton(screenPoint);
        }

        public void PointerUp(Vector2 screenPoint)
        {
            if (!isActiveAndEnabled || !inputEnabled)
                return;
            Button? initialButton = pressed;
            pressed = null;
            Button? button = HitButton(screenPoint);
            if (initialButton.HasValue && button.HasValue && initialButton.Value.SameAction(button.Value))
            {
                Activate(button.Value);
                return;
            }
            if (!initialButton.HasValue && surfaceOpen && !PointerOverControls(screenPoint))
                surfaceOpen = false;
            AimAt(screenPoint);
        }

        public void PointerMove(Vector2 screenPoint)
        {
            if (isActiveAndEnabled && inputEnabled)
                AimAt(screenPoint);
        }

        private void UpdateInput()
        {
#if ENABLE_LEGACY_INPUT_MANAGER
            for (int i = 0; i < ActionKeys.Length; i++)
            {
                if (Input.GetKeyDown(ActionKeys[i]))
                    HandleShortcut(ActionKeys[i]);
            }
            if (Input.GetKeyDown(KeyCode.R)) HandleShortcut(KeyCode.R);
            if (Input.GetKeyDown(KeyCode.B)) HandleShortcut(KeyCode.B);
            if (Input.GetKeyDown(KeyCode.F)) HandleShortcut(KeyCode.F);
            if (Input.GetKeyDown(KeyCode.U)) HandleShortcut(KeyCode.U);
            if (Input.GetKeyDown(KeyCode.I)) HandleShortcut(KeyCode.I);
            if (Input.GetKeyDown(KeyCode.F7)) HandleShortcut(KeyCode.F7);
            if (Input.GetKeyDown(KeyCode.Escape)) HandleShortcut(KeyCode.Escape);

            if (Input.touchCount > 0)
            {
                lastTouchFrame = Time.frameCount;
                for (int i = 0; i < Input.touchCount; i++)
                    ReadTouch(Input.GetTouch(i));
                return;
            }
            if (!Input.mousePresent || Time.frameCount <= lastTouchFrame + 1)
                return;
            if (Cursor.lockState == CursorLockMode.Locked)
            {
                if (AimRayProvider == null)
                    hasAim = false;
                return;
            }
            Vector2 mouse = Input.mousePosition;
            PointerMove(mouse);
            if (Input.GetMouseButtonDown(0)) PointerDown(mouse);
            if (Input.GetMouseButtonUp(0)) PointerUp(mouse);
#endif
        }

#if ENABLE_LEGACY_INPUT_MANAGER
        private void ReadTouch(Touch touch)
        {
            if (touch.phase == TouchPhase.Began && activeTouch < 0)
            {
                // In centre-aim games the left thumb may already be walking.
                // Only reserve a panel pointer for a touch the UI can consume.
                if (!pointerAims && !surfaceOpen && !PointerOverControls(touch.position)) return;
                activeTouch = touch.fingerId;
                PointerDown(touch.position);
            }
            if (touch.fingerId != activeTouch)
                return;
            switch (touch.phase)
            {
                case TouchPhase.Moved:
                    PointerMove(touch.position);
                    break;
                case TouchPhase.Ended:
                    PointerUp(touch.position);
                    activeTouch = -1;
                    break;
                case TouchPhase.Canceled:
                    ResetInput();
                    break;
            }
        }
#endif

        private void ResetInput()
        {
            pressed = null;
#if ENABLE_LEGACY_INPUT_MANAGER
            activeTouch = -1;
            lastTouchFrame = -10;
#endif
        }

        public bool HandleShortcut(KeyCode key)
        {
            if (!isActiveAndEnabled || !inputEnabled)
                return false;
            if (key >= KeyCode.Alpha1 && key <= KeyCode.Alpha6)
            {
                int index = key - KeyCode.Alpha1;
                if (surfaceOpen && index < 4)
                    return Execute(SpellcraftCommand.KingPostTruss + index);
                return Execute(SpellcraftCommand.Palm + index);
            }
            switch (key)
            {
                case KeyCode.R: return Execute(SpellcraftCommand.SurfaceMenu);
                case KeyCode.B: return Execute(SpellcraftCommand.CycleObject);
                case KeyCode.F: return Execute(SpellcraftCommand.Place);
                case KeyCode.U: return Execute(SpellcraftCommand.Undo);
                case KeyCode.I: return Execute(SpellcraftCommand.TestImpact);
                case KeyCode.F7: return Execute(SpellcraftCommand.TogglePanel);
                case KeyCode.Escape:
                    if (surfaceOpen)
                    {
                        surfaceOpen = false;
                        return true;
                    }
                    if (!placementOpen || !wizardActions)
                        return false;
                    wizardActions.CancelPlacement();
                    placementOpen = false;
                    return true;
                default:
                    return false;
            }
        }

        private void OnGUI()
        {
            BuildLayout();
#if !ENABLE_LEGACY_INPUT_MANAGER
            Event input = Event.current;
            Vector2 screenPoint = new Vector2(input.mousePosition.x, Screen.height - input.mousePosition.y);
            switch (input.type)
            {
                case EventType.KeyDown:
                    if (HandleShortcut(input.keyCode))
                        input.Use();
                    break;
                case EventType.MouseDown:
                    if (input.button == 0)
                        PointerDown(screenPoint);
                    break;
                case EventType.MouseUp:
                    if (input.button == 0)
                        PointerUp(screenPoint);
                    break;
                case EventType.MouseMove:
                case EventType.MouseDrag:
                    PointerMove(screenPoint);
                    break;
            }
#endif
            if (Event.current.type != EventType.Repaint)
                return;
            EnsureStyles();
            Matrix4x4 previous = GUI.matrix;
            GUI.matrix = previous * Matrix4x4.Scale(new Vector3(scale, scale, 1f));
            try
            {
                DrawPanel();
            }
            finally
            {
                GUI.matrix = previous;
            }
        }

        private void BuildLayout()
        {
            Rect safeArea = Screen.safeArea;
            if (safeArea.width < 1f || safeArea.height < 1f)
                safeArea = new Rect(0f, 0f, Mathf.Max(1f, Screen.width), Mathf.Max(1f, Screen.height));
            touchLayout = Application.isMobilePlatform || safeArea.width < 620f;
            float preferredScale = touchLayout ? Mathf.Clamp(safeArea.width / 398f, .85f, 2.8f) : 1f;
            scale = Mathf.Max(.25f, Mathf.Min(preferredScale, safeArea.height / 330f));
            Rect safe = new Rect(safeArea.x / scale, (Screen.height - safeArea.yMax) / scale,
                safeArea.width / scale, safeArea.height / scale);
            buttons.Clear();

            float width = Mathf.Max(24f, Mathf.Min(414f, safe.width - 24f));
            float left = touchLayout ? safe.center.x - width * .5f : safe.x + 12f;
            if (!panelVisible)
            {
                if (!touchLayout && !showDesktopLauncher)
                {
                    panelBounds = default;
                    return;
                }
                panelBounds = new Rect(left, safe.yMax - 52f, Mathf.Min(width, 118f), 40f);
                Add(panelBounds, "Spellcraft", "F7", SpellcraftCommand.TogglePanel);
                return;
            }

            const float spacing = 6f;
            float header = touchLayout ? 50f : 43f;
            float cellHeight = touchLayout ? 43f : 37f;
            float contentHeight = header + (cellHeight + spacing) * (tab == PanelTab.Actions ? 3 : 4) + 30f;
            panelBounds = new Rect(left, safe.yMax - contentHeight - 12f, width, contentHeight);
            float row = panelBounds.y + header;
            float right = panelBounds.xMax - 9f;
            float tabHeight = touchLayout ? 38f : 28f;
            AddTab(new Rect(right - 180f, panelBounds.y + 8f, 64f, tabHeight), "Actions", PanelClick.Actions, tab == PanelTab.Actions);
            AddTab(new Rect(right - 110f, panelBounds.y + 8f, 52f, tabHeight), "Looks", PanelClick.Looks, tab == PanelTab.Looks);
            Add(new Rect(right - 52f, panelBounds.y + 8f, 52f, tabHeight), "Hide", string.Empty, SpellcraftCommand.TogglePanel);
            if (tab == PanelTab.Actions)
                AddActionButtons(row, cellHeight, spacing);
            else
                AddLooksButtons(row, cellHeight, spacing);
            if (surfaceOpen)
                AddRadialButtons(safe);
        }

        private void AddActionButtons(float row, float height, float spacing)
        {
            bool hands = wizardActions && (wizardActions.BuildEnabled || wizardActions.SpellsEnabled);
            bool spells = wizardActions && wizardActions.SpellsEnabled;
            bool build = wizardActions && wizardActions.BuildEnabled;
            bool launch = wizardActions && (wizardActions.IsCharging || wizardActions.OrbitingBoulderCount > 0);
            Add(Cell(3, 0, row, height), "Palm", "1", SpellcraftCommand.Palm, hands && wizardActions.Tool == WizardTool.Palm, hands);
            Add(Cell(3, 1, row, height), "Wand", "2", SpellcraftCommand.Wand, hands && wizardActions.Tool == WizardTool.Wand, hands);
            Add(Cell(3, 2, row, height), "Hammer", "3", SpellcraftCommand.Hammer, hands && wizardActions.Tool == WizardTool.Hammer, hands);
            row += height + spacing;
            Add(Cell(3, 0, row, height), "Summon", "4", SpellcraftCommand.Summon, false, spells);
            Add(Cell(3, 1, row, height), launch ? "Launch" : "Charge", "5", SpellcraftCommand.ChargeOrLaunch, launch, spells);
            Add(Cell(3, 2, row, height), "Flash-step", "6", SpellcraftCommand.FlashStep, false,
                wizardActions && wizardActions.FlashStepEnabled && DestinationResolver != null);
            row += height + spacing;
            Add(Cell(4, 0, row, height), "Surface", "R", SpellcraftCommand.SurfaceMenu, surfaceOpen, build);
            Add(Cell(4, 1, row, height), PlacementLabel(), "B", SpellcraftCommand.CycleObject, false, build);
            Add(Cell(4, 2, row, height), placementOpen ? "Place" : "Preview", "F", SpellcraftCommand.Place, placementOpen, build);
            Add(Cell(4, 3, row, height), "Undo", "U", SpellcraftCommand.Undo, false, build);
        }

        private void AddLooksButtons(float row, float height, float spacing)
        {
            AddToggle(3, 0, row, height, "Build", SpellcraftModule.Build);
            AddToggle(3, 1, row, height, "Spells", SpellcraftModule.Spells);
            AddToggle(3, 2, row, height, "Flash-step", SpellcraftModule.FlashStep);
            row += height + spacing;
            AddToggle(3, 0, row, height, "Impact", SpellcraftModule.Impact);
            AddToggle(3, 1, row, height, "Clouds", SpellcraftModule.Clouds);
            AddToggle(3, 2, row, height, "Paper", SpellcraftModule.Paper);
            row += height + spacing;
            AddToggle(3, 0, row, height, "ASCII", SpellcraftModule.Ascii);
            Add(Cell(3, 1, row, height), QualityLabel(), string.Empty, SpellcraftCommand.CycleQuality, false,
                visualEffects || wizardActions);
            Add(Cell(3, 2, row, height), PaletteLabel(), string.Empty, SpellcraftCommand.CyclePalette, false, visualEffects);
            row += height + spacing;
            Add(Cell(4, 0, row, height), "Test hit", "I", SpellcraftCommand.TestImpact, false,
                visualEffects && visualEffects.Impact);
            Add(Cell(4, 1, row, height), visualEffects && visualEffects.ScreenAlignedGlyphs ? "Type grid" : "Wrap type",
                string.Empty, SpellcraftCommand.ToggleGlyphProjection, false, visualEffects && visualEffects.Ascii);
            string mix = visualEffects ? "Mix " + Mathf.RoundToInt(visualEffects.StructuralMix * 100f) + "%" : "Mix";
            Add(Cell(4, 2, row, height), mix, string.Empty, SpellcraftCommand.CyclePatternMix, false,
                visualEffects && visualEffects.Ascii);
            Add(Cell(4, 3, row, height), "Reset all", string.Empty, SpellcraftCommand.ResetAll, false, settingsReady);
        }

        private void AddRadialButtons(Rect safe)
        {
            float cx = safe.center.x;
            float cy = safe.center.y;
            Camera view = View;
            if (view && wizardActions && wizardActions.SelectedSurface.HasValue)
            {
                Vector3 screen = view.WorldToScreenPoint(wizardActions.SelectedSurface.Value.Point);
                if (screen.z > 0f)
                {
                    Vector2 point = PanelPoint(screen);
                    cx = point.x;
                    cy = point.y;
                }
            }
            float radius = Mathf.Min(125f, safe.width * .47f);
            cx = Mathf.Clamp(cx, safe.xMin + radius, safe.xMax - radius);
            float availableBottom = Mathf.Max(safe.yMin + 74f, panelBounds.y - 74f);
            cy = Mathf.Clamp(cy, safe.yMin + 74f, availableBottom);
            radialBounds = new Rect(cx - radius, cy - 72f, radius * 2f, 144f);
            radialCenter = new Rect(cx - 26f, cy - 17f, 52f, 34f);
            float width = radius * .71f;
            float xOffset = radius - width - 4f;
            Add(new Rect(cx - width / 2f, cy - 63f, width, 39f), "King post", "1",
                SpellcraftCommand.KingPostTruss, lastStructure == WizardStructure.KingPostTruss);
            Add(new Rect(cx + xOffset, cy - 20f, width, 40f), "Timber", "2",
                SpellcraftCommand.Timber, lastStructure == WizardStructure.Timber);
            Add(new Rect(cx - width / 2f, cy + 24f, width, 39f), "Plaster", "3",
                SpellcraftCommand.Plaster, lastStructure == WizardStructure.Plaster);
            Add(new Rect(cx - xOffset - width, cy - 20f, width, 40f), "Stone", "4",
                SpellcraftCommand.Stone, lastStructure == WizardStructure.Stone);
        }

        private void AddToggle(int count, int column, float row, float height, string label, SpellcraftModule module)
        {
            bool available = module <= SpellcraftModule.FlashStep ? wizardActions : visualEffects;
            Add(Cell(count, column, row, height), label, string.Empty, SpellcraftCommand.ToggleBuild + (int)module,
                IsModuleEnabled(module), available);
        }

        private Rect Cell(int count, int column, float y, float height)
        {
            const float gutter = 6f;
            float width = (panelBounds.width - 18f - (count - 1) * gutter) / count;
            return new Rect(panelBounds.x + 9f + column * (width + gutter), y, width, height);
        }

        private void Add(Rect rect, string label, string shortcut, SpellcraftCommand command, bool selected = false,
            bool available = true) => buttons.Add(new Button(rect, label, shortcut, command, selected, available));

        private void AddTab(Rect rect, string label, PanelClick click, bool selected) =>
            buttons.Add(new Button(rect, label, string.Empty, default, selected, true, click));

        private void Activate(Button button)
        {
            if (button.Click == PanelClick.Command)
                Execute(button.Command);
            else
                tab = button.Click == PanelClick.Actions ? PanelTab.Actions : PanelTab.Looks;
        }

        private Button? HitButton(Vector2 screenPoint)
        {
            BuildLayout();
            Vector2 point = PanelPoint(screenPoint);
            for (int i = buttons.Count - 1; i >= 0; i--)
            {
                Button button = buttons[i];
                if (button.Bounds.Contains(point))
                    return button.Available ? button : (Button?)null;
            }
            return null;
        }

        private Vector2 PanelPoint(Vector2 point) => new Vector2(point.x / scale, (Screen.height - point.y) / scale);

        private string PlacementLabel()
        {
            switch (placement)
            {
                case WizardPlacement.Chair: return "Chair";
                case WizardPlacement.Table: return "Table";
                case WizardPlacement.Wall: return "Wall";
                default: return "Stairs";
            }
        }

        private string QualityLabel()
        {
            if (!visualEffects)
                return wizardActions && wizardActions.Quality == WizardQuality.High ? "High" : "Mobile";
            switch (visualEffects.Quality)
            {
                case VisualEffectsQuality.High: return "Quality · High";
                case VisualEffectsQuality.Medium: return "Quality · Med";
                default: return "Quality · Low";
            }
        }

        private string PaletteLabel()
        {
            if (!visualEffects)
                return "Palette";
            if (SamePalette(visualEffects.Palette, PaperPalette.Cutout))
                return "Cutout";
            if (SamePalette(visualEffects.Palette, PaperPalette.Eclipse)) return "Eclipse";
            return SamePalette(visualEffects.Palette, PaperPalette.Midnight) ? "Midnight" : "Custom";
        }

        private void EnsureStyles()
        {
            if (normalLabel != null)
                return;
            normalLabel = new GUIStyle(GUI.skin.label) { fontSize = 13, alignment = TextAnchor.MiddleLeft, clipping = TextClipping.Clip };
            smallLabel = new GUIStyle(normalLabel) { fontSize = 11 };
            headingLabel = new GUIStyle(normalLabel) { fontSize = 16, fontStyle = FontStyle.Bold };
            keyLabel = new GUIStyle(smallLabel) { alignment = TextAnchor.MiddleRight };
        }

        private void DrawPanel()
        {
            if (buttons.Count == 0)
                return;
            if (panelVisible)
            {
                Fill(panelBounds, Divider);
                Fill(Inset(panelBounds, 1f), Panel);
                Text(new Rect(panelBounds.x + 10f, panelBounds.y + 8f, 122f, 28f), "Spellcraft", headingLabel, Ink);
                Rect footer = new Rect(panelBounds.x + 10f, panelBounds.yMax - 28f, panelBounds.width - 20f, 24f);
                if (Time.unscaledTime < statusUntil)
                    Text(footer, status, smallLabel, Accent);
                else if (tab == PanelTab.Actions && placementOpen)
                    Text(footer, "Aim at a surface, then place.", smallLabel, LowInk);
                else if (tab == PanelTab.Looks && visualEffects)
                    DrawPaletteSwatches(footer);
            }
            if (surfaceOpen)
            {
                Fill(radialCenter, Divider);
                Fill(Inset(radialCenter, 1f), Panel);
                Text(Inset(radialCenter, 3f), "Surface", smallLabel, Ink);
            }
            foreach (Button button in buttons)
            {
                bool down = pressed.HasValue && button.SameAction(pressed.Value);
                Color fill = button.Selected || down ? ActiveFill : ButtonFill;
                if (!button.Available)
                    fill = Color.Lerp(fill, Panel, .45f);
                Fill(button.Bounds, button.Selected ? Accent : Divider);
                Fill(Inset(button.Bounds, 1f), fill);
                Rect label = Inset(button.Bounds, touchLayout ? 5f : 7f);
                if (!touchLayout && !string.IsNullOrEmpty(button.Shortcut))
                {
                    Text(label, button.Shortcut, keyLabel, button.Available ? Accent : LowInk);
                    label.width -= button.Shortcut.Length > 1 ? 24f : 13f;
                }
                Text(label, button.Label, normalLabel, button.Available ? Ink : LowInk);
            }
        }

        private void DrawPaletteSwatches(Rect footer)
        {
            Text(footer, "Paper palette", smallLabel, LowInk);
            PaperPalette palette = visualEffects.Palette;
            float left = footer.x + 80f;
            Fill(new Rect(left, footer.y + 6f, 15f, 12f), palette.Cream);
            Fill(new Rect(left + 17f, footer.y + 6f, 15f, 12f), palette.Light);
            Fill(new Rect(left + 34f, footer.y + 6f, 15f, 12f), palette.Mid);
            Fill(new Rect(left + 51f, footer.y + 6f, 15f, 12f), palette.Dark);
            Fill(new Rect(left + 68f, footer.y + 6f, 15f, 12f), palette.Ink);
        }

        private static Rect Inset(Rect rect, float by) =>
            new Rect(rect.x + by, rect.y + by, Mathf.Max(0f, rect.width - 2f * by), Mathf.Max(0f, rect.height - 2f * by));

        private static void Text(Rect rect, string value, GUIStyle style, Color color)
        {
            Color previous = GUI.contentColor;
            GUI.contentColor = color;
            GUI.Label(rect, value, style);
            GUI.contentColor = previous;
        }

        private static void Fill(Rect rect, Color color)
        {
            Color previous = GUI.color;
            GUI.color = color;
            GUI.DrawTexture(rect, Texture2D.whiteTexture);
            GUI.color = previous;
        }
    }
}
