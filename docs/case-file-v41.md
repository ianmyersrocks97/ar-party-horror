# HAUNT v41 · Case File director

For the playable interaction catalog, see [v43](case-file-v43.md). This page describes v41.

Run **Start Haunt Case File.cmd** for Werewolf, or **"Start Haunt Case File.cmd" scarecrow**.
Install the v41 APK from the link printed in the console. Open the [host panel](http://localhost:3100/host)
on the PC. Follow the [TV setup](case-file-v39.md) if using the TV. Both pilots also work without it.

1. In PREP, wait for the Director line to show the phones ready before starting. The first
   scene is authored. The host starts immediately even if a phone isn't ready.
2. Play round one. Listen for the footsteps, knock and whisper. A shadow can use a
   visible tracked surface. If that surface is unavailable or busy, a footfall takes its place.
3. During the case file or shop, the host prepares a scene for the next round. Watch the
   panel change from **planning locally** to **local AI** or **authored**. Wait for the
   timer for the model choice. A deliberate skip uses the ready authored fallback.
4. On each new preview the phones acknowledge the plan again. A silent opening can mean
   a phone is still loading audio, is hot, or is running an older APK. The host uses the
   lowest reported tier. Once the round starts a downed, tracking-lost or busy phone
   can skip a cue without interrupting other players. Missed cues do not queue up.

## What the host decides

The two pilots have six timed scenes each, plus silence. The host remembers recent scenes
and how many players were down at the same time during the previous round. It rules out an
immediate repeat and reduces intensity after a difficult round. This memory is per haunt.
The model sees the haunt, next round, pressure tier, availability of a TV and allowed scene
options. It can return a single approved ID. It cannot change puzzles, answers, combat,
permissions, inventory, room state or code. The investigation still uses its separate
validated rules and each participant's private notebook.

The 400 lightweight candidates from the December feasibility review (349 motions and
51 room effects) are an inactive inventory. No measured device profiles exist for them.
Nothing in that inventory is executed by name. Only the four authored effect types can
run. The v40 swarm retains local tracking and thermal checks and can be capped at 50,
100 or 200 creatures. A mixed party can still see the v40 swarm. Missing acknowledgements
silence the new scene. Kid Mode disables both.

Readiness expires after eight seconds. Reports contain only revision, STOP generation
and tier. A model request times out at 18 seconds. A change in scene invalidates the
old confirmations. The host ignores proposals in the last four seconds of a break.
Pause, STOP, a new roster or frame, a reset and shutdown cancel pending work.
A committed scene runs on the game clock, including across STOP and rejoin.

## Local model and rollback

On this PC the launcher uses the installed Ollama executable and the verified Qwen3 1.7B
copy under `%LOCALAPPDATA%\Haunt\director-models`. It runs on CPU, on loopback port
11447, separately from the usual Ollama service. MotionBricks keeps CUDA. No model
download, account or internet access is required. Without the local files the authored
director still runs. A separate existing local Ollama can be selected by setting
`HAUNT_DIRECTOR_PORT` and `HAUNT_DIRECTOR_MODEL` before launching. Use a local model.

- Set `HAUNT_DIRECTOR_MODEL=off` to disable proposals and keep authored scenes.
- Set `HAUNT_DIRECTOR=0` to restore v40 behavior. `HAUNT_SWARM=0` independently removes the swarm.
- Restart after changing the environment. Use Ctrl+C for clean shutdown. After a source
  change, run `npm run build` in `host` first. The normal launcher and previous APKs remain separate.

## Physical acceptance

Check simultaneous R2 cues on two phones, first with a wall in view and then without one.
Verify volume against gameplay audio, STOP and resume across a cue, reconnect a solo seat,
and check R3 after warming up. Repeat without TV tracking. Check quiet fallback, purchasing
and the private answer recap. The tier thresholds still need measurements on actual phones.
