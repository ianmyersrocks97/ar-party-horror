# Spellcraft controls

Add **Haunt > Visual Suite > Spellcraft Controls** to the scene. Assign **Wizard Actions** and the camera's **Visual Effects** component in the Inspector, or call `Configure(actions, effects)` after configuring the initial module settings. Add the Visual Effects renderer feature to the configured URP renderer to see the camera effects.

`DestinationResolver` is required for flash-step. The host receives the current world-space aim ray and returns a valid world-space landing point. Return false for an invalid surface, obstruction, or out-of-range destination. A scene can assign an `AimRayProvider` to supply a center-screen, controller, or tracked pointer ray. The optional panel leaves the scene's camera and cursor ownership with the host. For a first-person rig that locks its cursor, use **1–4** to select from an open material menu or unlock the cursor while `ToolMenuOpen` is true.

The panel stays within the display safe area and uses larger hit targets on touch layouts. Tap or point outside it to change aim, then use a panel control. **Looks** contains separate switches for Build, Spells, Flash-step, Impact, Clouds, Paper, and ASCII. Quality switches between Low, Medium, and High, with High also enabling detailed action visuals. The paper palette cycles through Cutout, Midnight and Eclipse. When ASCII is active, **Type grid** and **Wrap type** switch between fixed pixel cells and projected lettering. **Mix** cycles through 100%, 75%, 50%, 25% and 0% material patterns. The remaining cells use the six Symbols alphabets. Both projections retain the selected mix. **Reset all** restores the original fraction, including a custom setting from the host. Use `SetPalette(PaperPalette)` for a custom palette. On touch screens the collapsed panel leaves a reopen button. Desktop scenes can opt into this button with `ShowDesktopLauncher`.

| Key | Action |
| --- | --- |
| 1 / 2 / 3 | Palm / Wand / Hammer |
| 4 | Summon orbiting boulders |
| 5 | Charge an orb, launch a charge, or launch an orbiting boulder |
| 6 | Flash-step to a destination that the host accepts |
| R | Open the surface material menu for the current target |
| 1 / 2 / 3 / 4 in the surface menu | King post / Timber / Plaster / Stone |
| B | Cycle building objects and preview the next one |
| F | Preview or confirm the current object |
| U | Dismiss the preview or undo the latest build |
| I | Test the impact effect |
| F7 | Hide or open the panel |
| Escape | Close the surface menu or dismiss the preview |

The Legacy Input Manager supports the panel's built-in mouse, keyboard and touch controls. Hosts using Input System can bind `Execute(SpellcraftCommand)` or `HandleShortcut(KeyCode)`, and forward pointer positions to `PointerDown`, `PointerMove`, and `PointerUp`. Pass Unity screen coordinates with the origin at the bottom left. `PointerOverControls` lets a host suppress its own world clicks. `InputEnabled` disables the built-in input path while allowing programmatic commands.

Action impacts call `VisualEffects.TriggerImpact` and use the configured action hitstop duration. Hitstop pauses only the Wizard Actions simulation. Reset All clears this controller's temporary construction, spell, and flash objects and restores the settings captured when the components were bound. The avatar stays at its current position.
