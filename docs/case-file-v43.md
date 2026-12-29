# HAUNT v43 · Interaction guide

For all 34 haunts, the current launcher and wall decoration guide, see [v44](case-file-v44.md). This page describes the two original pilots.

[Find an interaction by ID](case-file-v43-catalog.md) · [Source manifest](../host/src/director-candidates.json) · [Puzzle guide](case-file-v42.md)

The director can schedule 349 short, articulated performances by a translucent masked figure and 51 room effects. Of the room effects, 14 are sound only and 37 use visuals. Werewolf allows all 400. Scarecrow allows 331 and excludes attack-like silhouettes that could confuse its gaze mechanic. Echoes are atmosphere. They never deal damage, reveal a solution or change the evidence.

## Try a specific effect

1. Start **Start Haunt Case File.cmd** for Werewolf. To request an ID, run one of the commands below in Command Prompt from the game folder. Restart the host between commands.
2. Open [the PC console](http://localhost:3100/host). Install v43 on every phone from the host download link, join and scan the room. TV alignment is optional.
3. In PREP, wait for all phones to report ready. For a generated case, also wait for **Puzzle · AI verified**. Read **Echoes** for the preview. At round start check the live IDs and times again. A lower phone budget can change them.
4. Aim across at least 2.2 m of clear, scanned floor. Hold the phone level. Keep playing through the listed times. A round that ends early loses its remaining cues.

```bat
"Start Haunt Case File.cmd" werewolf A226
"Start Haunt Case File.cmd" scarecrow R103
```

A226 tilts the figure's head slowly. R103 frosts the edge of the screen. Try A069 to see the figure sink through the floor, A326 for a raised lantern pose, or R032 for a whisper on the left. A requested ID takes priority only when eligible. A blocked or unknown ID leaves the normal selection in place.

## When cues play

| Live scene | Maximum additional cues per round |
| --- | --- |
| Quiet | None |
| Sound only | One sound |
| Standard | One motion and one room effect or sound |
| Full | Two motions and one room effect or sound |

One cue plays at a time for up to 2.4 seconds. The first starts at 13 seconds or later to leave room for the TV swarm. The host leaves at least 14 seconds between echoes and four seconds from other planned beats. These are scheduling limits. Device profiles remain unmeasured.

The host rotates eligible IDs in memory across matches, counting a cue when its time arrives. A host restart clears the history. R1 uses local selection. In the breaks, the local model can prefer one ID from a short list in its existing scene request. The host checks the selection and fills the other slots. The model cannot send code or arbitrary assets. Each phone keeps its own puzzle reaction.

All phones must acknowledge the preview and have the assets ready. A v42 phone in the group disables shared echoes. The weakest current report limits the scene. Individual phones can still suppress a cue for heat, tracking, an obstructed view, a private event or combat. An active figure disappears inside 1.85 m. STOP, pause and Kid Mode take priority. Consumed cues never replay. A clock entry does not prove every player saw the effect.

Lens faults, compass movement, frame drops and prop effects are brief visual or audio simulations. They leave the camera, sensors and frame-rate settings alone. Music-box and record effects use mechanical sounds.

## Check on hardware

Use two v43 phones in a dim room. Compare the live times and visibility, repeat a burrow near a wall, listen for the left whisper and check the phone mic does not react to its own output. Interrupt a cue with STOP or a camera cover, then resume and check for repeats. Play three rounds to check frame time and heat alongside the swarm, shop and puzzles.

To disable echoes, set `HAUNT_ECHOES=0` before starting Case File again. Omit the ID to resume normal rotation. The standard **Start Haunt.cmd** is unchanged.
