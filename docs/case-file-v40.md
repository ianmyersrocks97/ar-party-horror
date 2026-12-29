# HAUNT v40 · Ash Widow swarm

Use the [Case File setup](case-file-v39.md) with the **v40** Android download
printed by the launcher. Start Werewolf with `Start Haunt Case File.cmd` or
Scarecrow with `"Start Haunt Case File.cmd" scarecrow`. The TV runs on the PC
at [localhost:3100/tv](http://localhost:3100/tv).

Line up on the measured 22 cm crow before starting play. Wait for the join code
to turn into the skull. Stand still with the phone facing the TV as the round
starts. Look through the phone to see the creatures. The PC display stays still.

During the first 12 seconds of R1, R2 and R3, ten waves spread from the edges
of the crow. They crawl on a flat extension of the TV plane and fade near the
scanned floor. A TV mounted close to a wall gives the best illusion. The
creatures have no hit boxes, damage, loot or effect on the case file.

The host sends a shared seed and elapsed time to each eligible seat. STOP and
host pause freeze the clock. A late TV approval joins the current instant of
the burst. A socket rejoin or interrupted AR session may need to confirm the
TV again during the next break. Use **Line up again** if the lock has drifted.

The renderer submits at most 200 instances together. A slow phone reduces
the population to 100, 50 or zero. Heat, a stale snapshot, missing alignment
or unsupported graphics can suppress it entirely. This is a local visual
budget. A slower phone does not change another player's combat or view.

## Test on the actual TV

- Compare two aligned phones at 1 m and 2 m. Watch the top, sides and bottom
  of the crow. Check legs and depth from an angle and with a hand in front.
- Pause, resume, try STOP, cover a camera and reconnect a seat. Check that
  there is no late replay. Try one aligned player alongside a 2D player.
- Check the investigation, 2D shop, 3D counter and purchases during both breaks.
  Only an active round should show insects.
- Repeat rounds for ten minutes on the slowest intended phone. Check Android
  logs for `[TvSwarm]`, including peak submitted instances, final budget and
  mean frame time. Use the Unity profiler and Frame Debugger for spikes, actual
  device draw calls and heat. The target is 30 fps at full density.

To disable the effect, set `HAUNT_SWARM=0` in the launch environment and
restart the host. The TV and 3D counter remain available. The ordinary launcher
and previous versioned APKs are unchanged.
