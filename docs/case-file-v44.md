# HAUNT v44 · Case File for 34 haunts

Install v44 on every phone. Run [Start Haunt Case File.cmd](../Start%20Haunt%20Case%20File.cmd) and open the [PC console](http://localhost:3100/host). The default is Werewolf. Pick another haunt in the lobby or use a slug from the table. The second argument requests an [interaction ID](case-file-v43-catalog.md) when permitted.

```bat
"Start Haunt Case File.cmd" minotaur
"Start Haunt Case File.cmd" star-spawn R142
"Start Haunt Case File.cmd" camazotz R107
```

Wait for the phones in PREP. **AI verified** means the host accepted the generated evidence. Starting early uses the authored case. In the first break pin a card, compare the four observations and choose a rule. In the next break predict how to stop a different object. **Shop** stays accessible from the notebook. The TV and its 3D counter are optional.

The [34 sets of props](../host/src/case-objects.ts) each contain four initial objects and four follow-ups. All use the same deduction and recall mechanics. The model picks from validated conditions, props and [scene choices](../host/src/director-plans.ts). The 10,784 valid combinations include variations of the same underlying rules. The [400 shared interactions](case-file-v43.md) remain limited to three per round, one at a time. The live scene and each phone's local conditions decide what actually plays.

## Wall guide

The sheet follows the table from left to right, six per row, with four in the last row. These are original reliefs rendered in Unity. Each wall height refers to the centre of the carving above the scanned floor. **High** is 1.84 m and **low** is 0.62 m. The last column describes the intended atmosphere. A cue may be replaced or skipped during play.

![All 34 wall carvings in game order](case-file-v44-art.png)

The origin column distinguishes named traditions, literary sources and studio inventions. A source explains the reference. Each motif, palette and placement is an art decision for this game. The new carvings avoid sacred text, copies of ritual objects and symbols tied to a player's chosen belief.

| # | Launch name | Theme and origin | Placement and ambience |
|---|---|---|---|
| 1 | minotaur | [Greek labyrinth myth](https://www.theoi.com/Ther/Minotauros.html) | High horn maze in ochre. Footsteps turn a blind corner. |
| 2 | dracula | [Stoker’s Gothic novel](https://www.britishlibrary.cn/en/works/dracula/) | High folded bat in wine red. A midnight chime beyond a shutter. |
| 3 | queen | Science-fiction hive and vent siege. Original monster. | High violet crown. A pipe groans as spores drift from a duct. |
| 4 | talos | [Bronze guardian of Crete](https://www.theoi.com/Gigante/GiganteTalos.html) in Greek myth | Low riveted joint. A clock tick gives way to static sparks. |
| 5 | golem | [Jewish folklore and mystical creation stories](https://www.myjewishlearning.com/article/golem/) | Low cracked clay hand. Falling dust and a creak. Keep the red and green signals for the fight. |
| 6 | drowned | A drowned revenant in an invented salt-and-water mystery | Low oxidized anchor. Condensation gathers above an old pipe. |
| 7 | clown | Carnival horror, built around a performer's tell | High torn pennants. Worn mechanical chimes under empty canvas. |
| 8 | werewolf | [European transformation folklore](https://uni.hi.is/adalh/files/2010/04/Werewolf.pdf) | High clawed moon in cold silver. Breath in the air, a heartbeat on the porch. |
| 9 | cerberus | [Greek underworld gatekeeper](https://www.theoi.com/Ther/KuonKerberos.html) | Low triple arches. Embers float above a groaning gate. |
| 10 | fairy | [Irish sídhe traditions](https://deriv.nls.uk/dcn23/8103/81036060.23.pdf#page=182) and an invented vote | High pale moth. The motes stop around it as a mechanism winds. |
| 11 | demon | An invented contract and loophole story. No specific theology assigned. | High split ember. Footfalls and a pulse leave private whispers distinct. |
| 12 | troll | [Scandinavian troll folklore](https://trollmuseumtromso.no/en/blog/trolls-the-villains-of-scandinavian-folklore) | Low mossy bridge. The boards creak near the toll crossing. |
| 13 | guardian | Studio combination of [Arachne](https://www.theoi.com/Heroine/Arakhne.html) and [Talos](https://www.theoi.com/Gigante/GiganteTalos.html) | High stone shield. Suspended dust and a tick keep the guardian silhouette readable. |
| 14 | flood | An environmental survival clock. No specific flood scripture assigned. | Low reeds at a turquoise tide line. Water fogs the lens. |
| 15 | brute | Original folk horror about disturbed remains | Low broken masonry. Dust trails a heavy footstep. |
| 16 | sage | Invented dark scholar and name puzzle | High oak branch in dull gold. Smoke bends toward a whisper. |
| 17 | llorona | [La Llorona](https://blogs.loc.gov/families/2021/10/la-llorona-an-introduction-to-the-weeping-woman/) in Mexican and wider Latin American storytelling. The engine's weeping-woman adaptation is fictional. | Low river veil. Use wet glass and pipe noise so a private knock remains meaningful. |
| 18 | leviathan | [Leviathan in Isaiah 27](https://bible.usccb.org/bible/isaiah/27), a biblical serpent | Low turquoise coil. Pressure muffles the room. The three seals are invented for play. |
| 19 | hunter | Original reptilian ambush and camouflage game | High forked antlers as a trophy left by prey. Afterimages disturb the room tone. |
| 20 | darkness | Original folk horror about keeping light alive | Low guttering flame. Soot at the edge of the lens. |
| 21 | pharaoh | Ancient Egyptian funerary imagery, informed by a [tomb model of a solar boat](https://www.metmuseum.org/art/collection/search/544259). The mummy fight is fiction. | High gold barque. Dust drifts through a procession of steps. |
| 22 | mech | Science-fiction reactor sabotage | High blue turbine. A static discharge cuts through radio noise. |
| 23 | hanged | An invented haunting about releasing a trapped spirit | High frayed fibres. Cold breath and a floor creak leave the private voice clear. |
| 24 | kraken | [North Atlantic sea legends](https://trollmuseumtromso.no/en/e/kraken) | Low curled tentacle. Pressure climbs with a deep metal groan. |
| 25 | shoggoth | Literary cosmic horror in [At the Mountains of Madness](https://www.hplovecraft.com/writings/texts/fiction/mm.aspx) | Low green bubbles. Frost creeps toward a distant crack. |
| 26 | camazotz | The bat chamber of the K’iche’ Maya *Popol Vuh*. [Research cautions against identifying all Maya bat images as Camazotz](https://digitalcommons.usf.edu/kip_articles/443/). | High cave wings, drawn from scratch. Motionless dust and silent director effects protect the microphone mechanic. |
| 27 | moult | Original body horror and hidden identity | Low split shell. Spores linger with a faint insect buzz. |
| 28 | star-spawn | [Literary cosmic horror](https://www.hplovecraft.com/writings/sources/cmt.aspx) and a game-specific countdown | High broken orbit in violet. A faulty timestamp echoes the ticking clock. |
| 29 | lamp | [Storybook wish bargain](haunt-specs/H5-02-smoke-in-the-lamp.md). [Jinn in Islamic tradition](https://www.iranicaonline.org/articles/genie/) are separate background context. The game names its character the Smoke. | High brass plume from a plain lamp. A winding mechanism draws smoke inward. |
| 30 | deep-one | [The Shadow over Innsmouth](https://www.hplovecraft.com/writings/texts/fiction/soi.aspx), literary horror | Low fish scales. Glass fogs over without revealing the hidden name. |
| 31 | mimic | Original android impersonation and a third call | High mirrored chevrons. A dead pixel and a burst of static. |
| 32 | spitter | Original corrosive predator and bait trap | Low acid-green spines. Flies gather. Keep bells for the gameplay tell. |
| 33 | crimson-jack | Original restless-dead story about a burial | Low thorn bloom in crimson. Floorboards shift under a brief red tint. |
| 34 | scarecrow | Agricultural folk horror and an invented watching rule | High bent wheat. Dry dust, rustling and a creaking board. |

## Placement and verification

The catalog is shared. The [host eligibility rules](../host/src/echoes.ts) apply to both model choices and host requests. Golem accepts only neutral room visuals. Camazotz silences director audio. La Llorona, Hanged and Demon reserve voices for private events, and Spitter reserves bell sounds. Gaze and identity mechanics restrict aggressive silhouettes. A real attack warning for you or the whole room takes precedence.

The visual and audio examples for the original Werewolf and Scarecrow scenes are art references. Their existing v43 rotations continue. The other 32 haunts get a preferred room and sound pairing in the rotation. For example, try `"Start Haunt Case File.cmd" golem R106` for dust over clay. Requesting a blocked ID leaves the normal selection in place.

A standard or full live scene may draw one carving on a phone with enough capacity. Scan the floor and a stable wall at least 1.5 m wide. Leave a clear section away from doors, screens and other mounted objects. The phone chooses from its local scan, so different players can see different walls. Moving close hides the carving and preserves its position. Rescanning or a new obstruction can change the anchor.

For a hardware check, compare the same carving before and after moving within 65 cm of its wall. Step back during an echo, then try STOP, rejoin and a room rescan. Check the real attack warning stays readable and that a phone in Camazotz never triggers its own microphone. Measure heat and frame times through all three rounds. The desktop contact sheet does not establish Android visibility or cost.

Use `HAUNT_ECHOES=0` to disable extra performances, `HAUNT_DIRECTOR=0` for authored puzzles without the director or carvings, or the unchanged **Start Haunt.cmd** for the standard host. Restart after changing flags.
