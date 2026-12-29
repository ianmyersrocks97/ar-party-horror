# HAUNT v46 • Materials and decay

Open the [room viewer](case-file-v46.html) to compare all 34 haunts with v45. Use the menu or arrow keys. The floor shots have different viewing angles. The original wall sheet is from v44, when the carvings were introduced. For full resolution see [the floor sets](case-file-v46-sets.png), [wall carvings](case-file-v46-art.png) or [Dracula through the Unity bodycam pass](case-file-v46-bodycam.png).

## Reading the references

The TV photo identifies *Labyrinth of the Demon King*. The trailer panel in that photo is mostly blank under glare. The useful material reference is the chapel in 10213. Its horizontal beams, dark recesses and simple forms stay readable beneath coarse, broken-up wood grain. Wax points and pale wall markings carry the eye across a nearly monochrome room. Its particular strength is decay at a distance. Too much of that grain in a phone camera would hide the enemy's silhouette.

The strongest realism cue in the *Outlast Trials* images is the different history of each surface. In 10215, the tile catches the overhead bulb in broken patches. Paper, wood and fabric stay dull under the same light. Rust gathers on the frames. The desk and loose papers suggest a workplace abandoned in the middle of a shift. In 10214, the warm table lamp pulls attention toward a chair while the doorway and surrounding wall panels fall away into dirty green and brown. Uneven wear, selective reflections and that small pool of attention make the room feel occupied.

HAUNT borrows the idea of coarse damage for silhouettes and specific damage for close range. Timber splits along the grain, metal loses its shine under oxidation, salt dries into tide marks and damp patches catch the light as the player moves. Snapped cords, hanging teeth, torn nets and spent candles give the objects a history. All textures are generated from seeded fields. The reference images are not in the game.

## Playing the build

Use the v46 Android package with [Start Haunt Case File.cmd](../Start%20Haunt%20Case%20File.cmd). The default is Werewolf. The local console is at [localhost on port 3100](http://localhost:3100/host). Start a named room from the host checkout with a command such as

```bat
"Start Haunt Case File.cmd" dracula
```

Scan a clear patch of floor beside a wall, allow the PREP scene to settle and look down along the wall during a round. Try Dracula for wood and bone, Mech for rust and Kraken for damp cloth. The [v45 guide](case-file-v45.md) lists the slugs, soundtrack layers and AR placement requirements. The room markers, attack cues, depth checks, Kid Mode and thermal gates are unchanged.

## Rendering and verification

- Each phone still draws at most one floor set and one carving. Across the library the largest floor set has 6,410 triangles. The 34 meshes use 8,669,914 bytes before packaging. Materials share one linear 512 × 512 texture with mipmaps. The bodycam's full-screen noise setting did not change.
- The native checkout uses Python, NumPy, Pillow, trimesh and SciPy. Run `python tools/case-sets/patina.py`, `python tools/case-sets/cavity.py` and `python tools/case-sets/bake.py <cache-directory>` from the repository root. The [existing CC0 model sources](case-file-v45.md#rebuilding-the-artwork) remain pinned. The 17-byte vertex layout now contains millimetre positions, shaded RGB, a normal, wear, a material code and three hard-edge distances. Ship the data and decoder together.
- The editor suite passed 1,236 tests. The host suite passed 448, including the TV browser check. The graded render test uses 1080 × 2400 frames, two camera offsets and distances of 1.3, 2.5 and 4.5 m for five haunts. These are synthetic studio views without a real phone camera or ARCore depth. The gallery uses ungraded renders to keep all cells equally visible.
- On hardware, check that a hand occludes the stone base and wall, that thin cords remain stable during a slow pan, that shader detail survives Android compression and that the handset sustains three rounds without frequent thermal drops. On crowded scans the floor set can be omitted. A low phone budget can also hide it.
