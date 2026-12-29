using System;
using UnityEngine;

namespace Haunt.VisualSuite
{
    public enum SpellcraftModule { Build, Spells, FlashStep, Impact, Clouds, Paper, Ascii }

    public enum SpellcraftCommand
    {
        Palm, Wand, Hammer, Summon, ChargeOrLaunch, FlashStep, SurfaceMenu, CycleObject, Place,
        Undo, TestImpact, TogglePanel, KingPostTruss, Timber, Plaster, Stone,
        ToggleBuild, ToggleSpells, ToggleFlashStep, ToggleImpact, ToggleClouds, TogglePaper, ToggleAscii,
        CycleQuality, CyclePalette, ResetAll, ToggleGlyphProjection, CyclePatternMix
    }

    [DisallowMultipleComponent]
    [AddComponentMenu("Haunt/Visual Suite/Spellcraft Controls")]
    public sealed partial class SpellcraftControls : MonoBehaviour
    {
        public delegate bool TryResolveDestination(Ray aim, out Vector3 destination);

        [SerializeField] private WizardActions wizardActions = null;
        [SerializeField] private VisualEffects visualEffects = null;
        [SerializeField] private bool panelVisible = true;
        [SerializeField] private bool showDesktopLauncher = false;
        [SerializeField] private bool inputEnabled = true;
        [SerializeField] private bool pointerAims = true;

        private WizardActions boundActions;
        private VisualEffects boundEffects;
        private InitialSettings initial;
        private bool settingsReady, ownsPauseDuration, hasAim, surfaceOpen, placementOpen;
        private float lastWrittenPause, statusUntil;
        private Ray aim;
        private WizardPlacement placement;
        private WizardStructure? lastStructure;
        private string status;

        private struct InitialSettings
        {
            public bool Build, Spells, Flash, Impact, Clouds, Paper, Ascii, ScreenAligned;
            public WizardQuality ActionQuality;
            public VisualEffectsQuality RenderQuality;
            public WizardTool Tool;
            public float LocalPause, StructuralMix;
            public PaperPalette Palette;
        }

        /// <summary>Define and validate a world-space landing point for this scene before moving an avatar.</summary>
        public TryResolveDestination DestinationResolver { get; set; }
        /// <summary>Optional aim source for first-person camera rigs, gamepads, or external input.</summary>
        public Func<Ray> AimRayProvider { get; set; }
        public bool PanelVisible
        {
            get => panelVisible;
            set { panelVisible = value; if (!value) surfaceOpen = false; }
        }
        public bool InputEnabled
        {
            get => inputEnabled;
            set { inputEnabled = value; if (!value) ResetInput(); }
        }
        public bool PointerAims { get => pointerAims; set => pointerAims = value; }
        public bool ShowDesktopLauncher { get => showDesktopLauncher; set => showDesktopLauncher = value; }
        public bool ToolMenuOpen => surfaceOpen;
        public WizardPlacement Placement => placement;

        public void Configure(WizardActions actions, VisualEffects effects)
        {
            wizardActions = actions;
            visualEffects = effects;
            if (isActiveAndEnabled)
                RefreshBindings();
        }

        public bool IsModuleEnabled(SpellcraftModule module)
        {
            switch (module)
            {
                case SpellcraftModule.Build: return wizardActions && wizardActions.BuildEnabled;
                case SpellcraftModule.Spells: return wizardActions && wizardActions.SpellsEnabled;
                case SpellcraftModule.FlashStep: return wizardActions && wizardActions.FlashStepEnabled;
                case SpellcraftModule.Impact: return visualEffects && visualEffects.Impact;
                case SpellcraftModule.Clouds: return visualEffects && visualEffects.Clouds;
                case SpellcraftModule.Paper: return visualEffects && visualEffects.Paper;
                case SpellcraftModule.Ascii: return visualEffects && visualEffects.Ascii;
                default: return false;
            }
        }

        public bool SetModule(SpellcraftModule module, bool enabled)
        {
            if (module <= SpellcraftModule.FlashStep ? !wizardActions : !visualEffects)
                return false;
            switch (module)
            {
                case SpellcraftModule.Build:
                    wizardActions.BuildEnabled = enabled;
                    if (!enabled)
                    {
                        placementOpen = false;
                        surfaceOpen = false;
                    }
                    return true;
                case SpellcraftModule.Spells:
                    wizardActions.SpellsEnabled = enabled;
                    return true;
                case SpellcraftModule.FlashStep:
                    wizardActions.FlashStepEnabled = enabled;
                    return true;
                case SpellcraftModule.Impact:
                    visualEffects.Impact = enabled;
                    SyncImpactPause();
                    return true;
                case SpellcraftModule.Clouds:
                    visualEffects.Clouds = enabled;
                    return true;
                case SpellcraftModule.Paper:
                    visualEffects.Paper = enabled;
                    return true;
                case SpellcraftModule.Ascii:
                    visualEffects.Ascii = enabled;
                    if (enabled)
                        visualEffects.InvalidateAsciiRenderers();
                    return true;
                default:
                    return false;
            }
        }

        public void SetQuality(VisualEffectsQuality quality)
        {
            if (quality < VisualEffectsQuality.Low || quality > VisualEffectsQuality.High)
                return;
            if (visualEffects)
                visualEffects.Quality = quality;
            if (wizardActions)
                wizardActions.Quality = quality == VisualEffectsQuality.High ? WizardQuality.High : WizardQuality.Mobile;
        }

        public void SetPalette(PaperPalette palette)
        {
            if (visualEffects)
                visualEffects.Palette = palette;
        }

        /// <summary>Programmatic command entry point for Input System, gamepad, and other host UI bindings.</summary>
        public bool Execute(SpellcraftCommand command)
        {
            if (!isActiveAndEnabled)
                return false;
            RefreshBindings();
            if (command >= SpellcraftCommand.ToggleBuild && command <= SpellcraftCommand.ToggleAscii)
            {
                SpellcraftModule module = (SpellcraftModule)(command - SpellcraftCommand.ToggleBuild);
                return SetModule(module, !IsModuleEnabled(module));
            }
            if (command >= SpellcraftCommand.KingPostTruss && command <= SpellcraftCommand.Stone)
                return ApplyStructure((WizardStructure)(command - SpellcraftCommand.KingPostTruss));

            switch (command)
            {
                case SpellcraftCommand.TogglePanel:
                    PanelVisible = !PanelVisible;
                    return true;
                case SpellcraftCommand.CycleQuality:
                    if (visualEffects)
                        SetQuality((VisualEffectsQuality)(((int)visualEffects.Quality + 1) % 3));
                    else if (wizardActions)
                        wizardActions.Quality = wizardActions.Quality == WizardQuality.High ? WizardQuality.Mobile : WizardQuality.High;
                    return wizardActions || visualEffects;
                case SpellcraftCommand.ToggleGlyphProjection:
                    if (!visualEffects) return false;
                    visualEffects.ScreenAlignedGlyphs = !visualEffects.ScreenAlignedGlyphs;
                    return true;
                case SpellcraftCommand.CyclePatternMix:
                    if (!visualEffects) return false;
                    int level = Mathf.CeilToInt(Mathf.Clamp01(visualEffects.StructuralMix) * 4f);
                    visualEffects.StructuralMix = level == 0 ? 1f : (level - 1) * .25f;
                    return true;
                case SpellcraftCommand.CyclePalette:
                    if (!visualEffects)
                        return false;
                    SetPalette(SamePalette(visualEffects.Palette, PaperPalette.Cutout) ? PaperPalette.Midnight :
                        SamePalette(visualEffects.Palette, PaperPalette.Midnight) ? PaperPalette.Eclipse : PaperPalette.Cutout);
                    return true;
                case SpellcraftCommand.ResetAll:
                    ResetAll();
                    return settingsReady;
                case SpellcraftCommand.TestImpact:
                    return TestImpact();
            }
            if (!wizardActions || !wizardActions.isActiveAndEnabled)
                return false;

            wizardActions.SetAimRay(CurrentAim());
            switch (command)
            {
                case SpellcraftCommand.Palm:
                case SpellcraftCommand.Wand:
                case SpellcraftCommand.Hammer:
                    wizardActions.SetTool((WizardTool)command);
                    return true;
                case SpellcraftCommand.Summon:
                    return wizardActions.Levitate();
                case SpellcraftCommand.ChargeOrLaunch:
                    return wizardActions.IsCharging || wizardActions.OrbitingBoulderCount > 0
                        ? wizardActions.Launch() : wizardActions.ToggleCharge();
                case SpellcraftCommand.FlashStep:
                    return FlashStep();
                case SpellcraftCommand.SurfaceMenu:
                    return ToggleSurfaceMenu();
                case SpellcraftCommand.CycleObject:
                    if (!wizardActions.BuildEnabled)
                        return false;
                    WizardPlacement next = (WizardPlacement)(((int)placement + 1) % ((int)WizardPlacement.Table + 1));
                    if (!wizardActions.PreviewPlacement(next))
                        return false;
                    placement = next;
                    placementOpen = true;
                    return true;
                case SpellcraftCommand.Place:
                    return PlaceObject();
                case SpellcraftCommand.Undo:
                    if (placementOpen)
                    {
                        wizardActions.CancelPlacement();
                        placementOpen = false;
                        return true;
                    }
                    return wizardActions.Undo() || Inform("Nothing to undo.");
                default:
                    return false;
            }
        }

        /// <summary>Restores the scene settings captured by Configure and clears its temporary action state.</summary>
        public void ResetAll()
        {
            RefreshBindings();
            if (!settingsReady)
                return;

            surfaceOpen = placementOpen = false;
            placement = WizardPlacement.CurvedStairs;
            lastStructure = null;
            if (wizardActions)
            {
                wizardActions.ClearConstruction();
                wizardActions.BuildEnabled = false;
                wizardActions.SpellsEnabled = false;
                wizardActions.FlashStepEnabled = false;
                wizardActions.Quality = initial.ActionQuality;
                wizardActions.SetTool(initial.Tool);
                wizardActions.BuildEnabled = initial.Build;
                wizardActions.SpellsEnabled = initial.Spells;
                wizardActions.FlashStepEnabled = initial.Flash;
            }
            if (visualEffects)
            {
                if (visualEffects.enabled)
                {
                    visualEffects.enabled = false;
                    visualEffects.enabled = true;
                }
                visualEffects.Quality = initial.RenderQuality;
                visualEffects.Palette = initial.Palette;
                visualEffects.Impact = initial.Impact;
                visualEffects.Clouds = initial.Clouds;
                visualEffects.Paper = initial.Paper;
                visualEffects.Ascii = initial.Ascii;
                visualEffects.ScreenAlignedGlyphs = initial.ScreenAligned;
                visualEffects.StructuralMix = initial.StructuralMix;
                SyncImpactPause();
            }
            Inform("Scene settings restored.");
        }

        private Camera View => wizardActions && wizardActions.ViewCamera ? wizardActions.ViewCamera :
            visualEffects ? visualEffects.GetComponent<Camera>() : Camera.main;

        private void OnEnable() => RefreshBindings();

        private void OnDisable()
        {
            ReleaseBindings();
            surfaceOpen = false;
            hasAim = false;
            ResetInput();
        }

        private void Update()
        {
            RefreshBindings();
            if (!inputEnabled)
                return;
            UpdateInput();
            if (wizardActions)
                wizardActions.SetAimRay(CurrentAim());
        }

        private void RefreshBindings()
        {
            if (!isActiveAndEnabled || (settingsReady && boundActions == wizardActions && boundEffects == visualEffects))
                return;
            ReleaseBindings();
            boundActions = wizardActions;
            boundEffects = visualEffects;
            initial = default;
            if (boundActions)
            {
                initial.Build = boundActions.BuildEnabled;
                initial.Spells = boundActions.SpellsEnabled;
                initial.Flash = boundActions.FlashStepEnabled;
                initial.ActionQuality = boundActions.Quality;
                initial.Tool = boundActions.Tool;
                initial.LocalPause = boundActions.ImpactHitStopSeconds;
                boundActions.Impact += OnActionImpact;
            }
            if (boundEffects)
            {
                initial.Impact = boundEffects.Impact;
                initial.Clouds = boundEffects.Clouds;
                initial.Paper = boundEffects.Paper;
                initial.Ascii = boundEffects.Ascii;
                initial.ScreenAligned = boundEffects.ScreenAlignedGlyphs;
                initial.StructuralMix = boundEffects.StructuralMix;
                initial.RenderQuality = boundEffects.Quality;
                initial.Palette = boundEffects.Palette;
            }
            settingsReady = boundActions || boundEffects;
            SyncImpactPause();
        }

        private void ReleaseBindings()
        {
            if (boundActions)
            {
                boundActions.Impact -= OnActionImpact;
                if (ownsPauseDuration && Mathf.Approximately(boundActions.ImpactHitStopSeconds, lastWrittenPause))
                    boundActions.ImpactHitStopSeconds = initial.LocalPause;
            }
            ownsPauseDuration = settingsReady = false;
            boundActions = null;
            boundEffects = null;
        }

        private void SyncImpactPause()
        {
            if (!boundActions || !boundEffects)
                return;
            lastWrittenPause = boundEffects.Impact ? initial.LocalPause : 0f;
            boundActions.ImpactHitStopSeconds = lastWrittenPause;
            ownsPauseDuration = true;
        }

        private void OnActionImpact(Vector3 point)
        {
            if (boundEffects)
                boundEffects.TriggerImpact(point);
        }

        private bool TestImpact()
        {
            if (!visualEffects || !visualEffects.isActiveAndEnabled || !visualEffects.Impact)
                return Inform("Enable Impact in Looks.");
            Ray ray = CurrentAim();
            Vector3 point = wizardActions && wizardActions.SelectedSurface.HasValue
                ? wizardActions.SelectedSurface.Value.Point : ray.GetPoint(2.5f);
            if (wizardActions)
                wizardActions.HitStop(wizardActions.ImpactHitStopSeconds);
            visualEffects.TriggerImpact(point);
            return true;
        }

        private bool FlashStep()
        {
            if (!wizardActions.FlashStepEnabled)
                return Inform("Enable Flash-step in Looks.");
            if (DestinationResolver == null || !DestinationResolver(CurrentAim(), out Vector3 destination) ||
                !WizardHand.IsFinite(destination))
                return Inform("Aim at a clear landing point.");
            return wizardActions.FlashStep(destination);
        }

        private bool ToggleSurfaceMenu()
        {
            if (surfaceOpen)
            {
                surfaceOpen = false;
                return true;
            }
            if (!wizardActions.BuildEnabled)
                return Inform("Enable Build in Looks.");
            if (!wizardActions.SelectSurface())
                return Inform("Aim at a surface to build.");
            PanelVisible = true;
            surfaceOpen = true;
            return true;
        }

        private bool ApplyStructure(WizardStructure structure)
        {
            if (!surfaceOpen || !wizardActions || !wizardActions.ApplySurface(structure))
                return false;
            lastStructure = structure;
            surfaceOpen = false;
            return true;
        }

        private bool PlaceObject()
        {
            if (!wizardActions.BuildEnabled)
                return Inform("Enable Build in Looks.");
            if (!placementOpen)
            {
                placementOpen = wizardActions.PreviewPlacement(placement);
                return placementOpen;
            }
            if (!wizardActions.ConfirmPlacement())
                return Inform("Aim at a surface where this object fits.");
            placementOpen = false;
            return true;
        }

        private Ray CurrentAim()
        {
            if (AimRayProvider != null)
            {
                Ray supplied = AimRayProvider();
                if (WizardHand.IsFinite(supplied.origin) && WizardHand.IsFinite(supplied.direction) &&
                    supplied.direction.sqrMagnitude > .00001f)
                    return new Ray(supplied.origin, supplied.direction.normalized);
            }
            if (hasAim)
                return aim;
            Camera view = View;
            return view ? view.ViewportPointToRay(new Vector3(.5f, .5f)) : new Ray(transform.position, transform.forward);
        }

        private void AimAt(Vector2 screenPosition)
        {
            Camera view = View;
            if (!view || !pointerAims || AimRayProvider != null || PointerOverControls(screenPosition))
                return;
            aim = view.ScreenPointToRay(screenPosition);
            hasAim = true;
        }

        private bool Inform(string message)
        {
            status = message;
            statusUntil = Time.unscaledTime + 2.6f;
            return false;
        }

        private static bool SamePalette(PaperPalette a, PaperPalette b) =>
            a.Cream == b.Cream && a.Light == b.Light && a.Mid == b.Mid && a.Dark == b.Dark && a.Ink == b.Ink;
    }
}
