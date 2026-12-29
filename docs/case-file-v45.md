# HAUNT Case File v45

## Play a dressed room

Install `builds/android/haunt-p3-v45.apk` on an ARCore phone. From the host checkout run [Start Haunt Case File.cmd](../Start%20Haunt%20Case%20File.cmd) for Werewolf, or supply any slug below.

```bat
"Start Haunt Case File.cmd" kraken
```

Open [the host console](http://localhost:3100/host) on the PC. The phone download is on the LAN address printed by the launcher. Scan the floor all the way to a bare wall. Leave at least 1.5 m of measured wall and an open strip of floor in front. Let tracking settle in PREP. Start the round, stand about 2–3 m away and look down along the wall. A TV is optional.

Each haunt adds a small 3D scene, a current of airborne particles and a sound treatment. The floor objects are scenery. They have no hit targets or puzzle meaning. Placement is local to each phone's scan, so two players may see them on different walls. See the [wall carving and origin guide](case-file-v44.md) for the existing motifs. The new props are fictional set dressing.

## Room index

The [floor set sheet](case-file-v45-sets.png) and [particle sheet](case-file-v45-motes.png) read left to right, six per row and four centred in the last row. These are Unity editor renders on a plain background. The AR camera, depth occlusion and flashlight grading change their appearance during play.

![The 34 floor sets](case-file-v45-sets.png)

[Listen to five rooms in 30 seconds](case-file-v45-ambience.wav). Each excerpt lasts six seconds, in the order Werewolf, Kraken, Demon, Mech and La Llorona. These are the isolated round-three layers with short fades and five times the gameplay amplitude so the quieter details are audible.

| # | Launcher name | Floor set | Motion | Ambient bed / detail |
|---|---|---|---|---|
| 1 | `minotaur` | Horned shield pillar, votive candles and fallen masonry | Dust | stone / draught |
| 2 | `dracula` | Open coffin with a broken skeleton, lantern and wax | Pool | draught / rain |
| 3 | `queen` | Nest drill with a cluster of eggs | Spore | duct / husk |
| 4 | `talos` | Bronze shields and broken weapons at a column | Shard | relay / stone |
| 5 | `golem` | Clay bottle, stacked blocks and loose rock | Dust | stone / husk |
| 6 | `drowned` | Water pail, stacked barrels and marsh plants | Bubble | seep / draught |
| 7 | `clown` | Empty armchair, a fallen book and a floor lamp | Chaff | relay / reed |
| 8 | `werewolf` | Skull lanterns in a dead tree by a broken fence | Steam | draught / reed |
| 9 | `cerberus` | Three skulls guarding a stone gate | Ash | kiln / duct |
| 10 | `fairy` | Tiny lantern in an autumn grove | Spore | reed / frost |
| 11 | `demon` | Hanging skull, bone and candles at a post | Ash | kiln / draught |
| 12 | `troll` | Toll bridge with coins in the reeds | Chaff | stone / rain |
| 13 | `guardian` | Bright shield under a ruined arch | Thread | stone / reed |
| 14 | `flood` | Stranded ladder, bucket and flooded supply crate | Pool | seep / rain |
| 15 | `brute` | Gravestone breaking through rock | Shard | stone / duct |
| 16 | `sage` | Books, portrait and a skull candle | Steam | husk / draught |
| 17 | `llorona` | Empty riverside bench, lamp and water lilies | Thread | rain / surf |
| 18 | `leviathan` | Coils breaking around a drowned pillar | Vortex | surf / stone |
| 19 | `hunter` | Antlers, arrow bucket and a skull | Chaff | reed / husk |
| 20 | `darkness` | Melted candles around a dead tree | Ash | draught / duct |
| 21 | `pharaoh` | Gold fan inlay on a casket with coins and a jar | Dust | husk / kiln |
| 22 | `mech` | Orbital service rig with batteries and cargo | Shard | relay / duct |
| 23 | `hanged` | Severed cord over an empty chair | Thread | draught / surf |
| 24 | `kraken` | Keg and bottles caught in purple tentacles | Bubble | surf / seep |
| 25 | `shoggoth` | Ooze sacs spreading over rock and bones | Bubble | frost / seep |
| 26 | `camazotz` | Bare tree with a lantern and scattered bones | Dust | Silent |
| 27 | `moult` | Empty rib cage beside split husks | Spore | husk / seep |
| 28 | `star-spawn` | Orbiting fragments over fallen stones | Vortex | frost / static |
| 29 | `lamp` | Oversized lantern, glass bottles and coins | Steam | kiln / reed |
| 30 | `deep-one` | Salvage crate overgrown by marine life | Bubble | surf / frost |
| 31 | `mimic` | Paired signal lights and a floating orbit | Thread | relay / static |
| 32 | `spitter` | Ruptured sack, leaking vials and spore sacs | Spore | seep / duct |
| 33 | `crimson-jack` | Broken grave marker and a carved pumpkin | Chaff | husk / rain |
| 34 | `scarecrow` | Crooked iron fence, lantern, pumpkins and grain | Chaff | reed / surf |

## What gets priority

- **Room safety.** A valid room frame, settled wall and measured floor under all four corners are required. A set occupies up to 92 × 44 cm and stands at most 80 cm high. Doors, TV areas, detected furniture, uneven patches, cabinets, low carvings and gameplay spots limit placement. Each active room node keeps 1.1 m of horizontal clearance, even without PlaySpace. A nearby echo figure hides the set. The scan cannot detect every real obstacle.
- **Performance.** Each phone loads its own scene asynchronously. The baked mesh uses one material, no shadow pass and at most 5,462 triangles. Tier 2 allows static scenery. Tier 3 adds 28 sprites in one mesh. A budget drop hides expensive layers immediately. Recovery takes three seconds. Two drops below tier 2 retire the floor set for that revision. The wall carving can still return.
- **Gameplay cues.** Threats, director reservations and private cues take priority over the background audio. The second layer rises each round. Both layers yield during mic challenges. Camazotz has no added sound. The two ambient sources stop on pause, tracking loss, stale packets, Kid Mode and breaks. An empty plan or a disabled director removes the new layers.
- **Compatibility.** No change to the host protocol. The normal launcher is unchanged. For comparison, the v44 download remains available for another device. Android may require uninstalling a newer build before accepting an older version.

## Rebuilding the artwork

The native checkout contains `tools/case-sets/scenes.txt` and `tools/case-sets/bake.py`. Run the latter with a cache directory using Python 3.11, NumPy, Pillow and trimesh. The baker checks archive revisions and licenses, then saves vertex colours and positions in millimetres. The Android build includes the source revisions and notices in `Assets/StreamingAssets/CaseSetCredits.txt`.

The CC0 assets are by Kay Lousberg from [Dungeon Remastered](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0), [Halloween Bits](https://github.com/KayKit-Game-Assets/KayKit-Halloween-Bits-1.0), [Medieval Hexagon](https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0), [Space Base Bits](https://github.com/KayKit-Game-Assets/KayKit-Space-Base-Bits-1.0) and [Furniture Bits](https://github.com/KayKit-Game-Assets/KayKit-Furniture-Bits-1.0). Original additions include tentacles, egg sacs, orbital rings, reeds, inlays and stone bases. Run `tools/case-audio/render.py` with NumPy and SoundFile to regenerate the 12 nonmusical loops from seeded noise. No asset server is needed during play.

## Physical acceptance pass

The v45 editor run passed 1,234 tests. The two sheets above came from that run. The host run passed 447 checks and skipped the optional browser check, which passed separately in Chromium. These results cover the software paths. The physical checks below are still open.

1. Use Kraken or Werewolf. Observe the base from 1.5, 3 and 5 m. Check for holes, floating edges or an object showing through a leg. Walk past the set, return and check its anchor.
2. Try Cerberus with a nearby gate and no PlaySpace. The ritual must stay visible. Repeat after a room rescan. Check that a crowded scan omits the set gracefully.
3. Compare two phones through R1, STOP, resume, a private cue, a break and R2. Listen for immediate silence during the stop and clean shop audio. Verify Camazotz and Kid Mode separately.
4. Record sustained frame time, thermal tier and visual changes over three rounds. The editor sheets do not measure phone heat, microphone bleed or AR depth accuracy.
