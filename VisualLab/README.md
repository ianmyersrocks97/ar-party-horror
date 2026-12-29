# Windmill Hollow

Open this directory in Unity **6000.6.8f1** with the sibling `VisualSuite` package available. Choose **Spellcraft → Open village** and enter Play Mode. The scene creates a local, untracked first-person camera. It never starts a webcam or an AR session. The village starts with the hand, spells, flash-step and clouds enabled.

| Input | Action |
| --- | --- |
| Drag, WASD, Shift, Home | Look, walk, run, return to the lane |
| 1, 2, 3 | Palm, wand, hammer |
| R then 1–4 | Choose a king-post truss, timber, plaster or stone |
| B, F, U | Cycle blueprint, preview or place, cancel or undo |
| 4, 5, 6 | Summon, charge or fire, flash-step |
| F7, Looks, I | Toggle controls, select effects, test an enabled impact |

For a print comparison, open **F7 → Looks**, turn on **ASCII** and tap **Mix** twice. The 50% setting combines the six Symbols alphabets with the 300 material patterns. Try **Wrap type** on the windmill to see the letters turn with the surfaces. **Reset all** returns to the starting look.

On touch, drag the left side to walk and the right side to look. Tap **Spellcraft** to use Actions or Looks. Tap the village name to return home. Mobile starts with reduced cloud resolution, mobile hand effects and no dynamic sunlight shadows.

**Spellcraft → Build Windows player** writes a standalone player beside the project in `builds/visual-suite/Windows`. Keep the data and runtime folders beside the executable. For Android, switch the lab copy to Android before choosing **Spellcraft → Build Android touch lab**. This uses the separate identifier `online.mominc.spellcraft.lab`, ARM64 and x86-64 IL2CPP, and the local development signing configuration. This touch scene contains no Haunt services or camera capture.

## Reproduce the checks

Use an editor with a graphics device. Add `-batchmode -projectPath <VisualLab> -force-d3d11 -logFile <log>` and one of the following argument groups.

| Arguments | Check |
| --- | --- |
| `-runTests -testPlatform EditMode -testResults <file.xml>` | Gestures, build, toggles, tracked-view protection and material matching |
| `-executeMethod VerifyVisuals.Run -quit` | Actual camera renders, coverage of all 300 materials, texture exclusions, fiber widths, shadows, light occlusion, hit inversion and restoration |
| `-executeMethod PrepareHollow.Verify -verifySpellcraft` | Enter Play Mode, exercise construction, orbit, launch, presets, flash-step and restoration, then exit |
| `-executeMethod PrepareHollow.Build -quit` | Build the Windows player |
| `-buildTarget Android -executeMethod BuildSpellcraftAndroid.Build -quit` | Build the Android lab with an installed Android module |

A built Windows player accepts `-batchmode -force-d3d11 -verifySpellcraft -logFile <log>`. Use `-force-d3d12` for the other desktop backend. The test exits with a failure code on a failed assertion.

Use **Prepare village** only to regenerate this lab scene and pipeline. The tracked scene is ready to open. The scene layout is shared with the web sample. To refresh it from the companion web checkout, run `node client/tools/export-village.mjs <VisualLab>/Assets/WindmillHollow.json`. Append `--check` to verify the committed export.

## Local archives

With the lab and package under version control, run `python VisualLab/pack.py` from the repository root with Python 3.10 or later. It checks Unity metadata and creates a source ZIP and an importable Unity package in `builds/visual-suite`. Use `--windows` after building the player and `--apk <path>` to include a built APK in the checksum list. The Windows archive excludes Unity's build backups and debug symbols.
