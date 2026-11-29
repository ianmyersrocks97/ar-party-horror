# HAUNT checkpoint (rolling)

Updated 2026-11-28 by Codex after reconciling the moved checkout. Gate: **P2, waiting for the owner physical-phone checklist.** Native acceptance is NOT claimed. The earlier full-roster repair checkpoint is superseded by the later committed work.

## Resume verification - 28 Nov

- Main checkout: `C:/AR-Party-Horror`. The former D: directory has no source tree or Git metadata; do not resume there. Native worktree: `C:/haunt-work/native-p2`.
- H010 Dracula mirror and the P010 Faith Leader module were committed by the later takeover. Do not replay the obsolete Nov 22 repairs or automatically restart their workers. Ian explicitly resumed independent roster implementation on 28 Nov; see `ops/haunt-build/continuation.json` for reconciled workers and exact next tasks. Historical scheduler timestamps are not current enablement evidence.
- Fixed `Start Minotaur Haunt.cmd` to resolve its own folder and stop on a failed directory change. Its path was exercised from D: using a harmless Node substitute; no persistent simulator was started. The native host launcher already uses its own folder.
- Fresh checks: Minotaur **141/141**, native host TypeScript **PASS**. The APK SHA-256 still matches the build below. Test sources, 30 protected working files and existing seeded replay evidence were preserved.
- Device discovery found one Android emulator and no physical phone. No APK installation, native hardware result, persistent preview restart or public deployment is claimed.
- Evidence: `ops/haunt-build/test_runs/resume-relocation-20261128/result.json`, raw command logs and before/after hashes.
- The remaining native work is the checklist in section 5, then the minimal native adapter described in section 6. Independent roster candidates do not bypass that gate.

## 1. Refs and state
| What | Ref | State |
|---|---|---|
| Native baseline | `master` @ `4e9c21f` | untouched |
| Native P2 branch | `native/p2-recovery` @ `d5ce628` (worktree `C:/haunt-work/native-p2`) | clean. APK built from `32e0a10` |
| Browser simulator | `build/haunt-full-roster-20261121`, resume base `8ec017e` (includes P2D `4430a57`) | pre-existing dirty files left untouched (native host/phone edits, ops evidence) |
| Backups | `refs/backup/p0-dirty-20261123`, `refs/takeover/gpt-wip-20261122` | kept |
| Publication | `mominc.online/haunt` | **not updated**. Needs Ian's go. |

## 2. What was recovered and changed
- **P2A recovery** (`23e0fe1`): master tracked only scripts and scenes, with no ProjectSettings, Packages or .meta files, so it could not compile. Recovered the on-disk project: Unity **2022.3.62f3**, AR Foundation + ARCore **5.2.0**, built-in render pipeline, SocketIOUnity, zxing. Also recovered the Phase1 + RoomMapper runtime, editor build/check scripts, XR settings, and the host location/room modules + tests. The tracked files match `refs/backup/p0-dirty-20261123` byte for byte. The Runtime asmdef is removed, as it was on disk. No Library and no keys were committed.
- **P2B/C** (`4abb464`…`32e0a10`):
  - `Phase0Diagnostics.cs` shows the build id/SHA, AR session state and not-tracking reason, tracking-loss count, camera permission with **Retry**, camera frames/s, frame avg/p95/worst ms, network and host status, and room-relative position.
  - Offline calibration: **Place origin** and **Test marker** (ARAnchors on planes), marker drift in cm, origin-to-marker distance, Clear and Reset session.
  - Boundary ring around the origin (2.0 m, R-/R+). Leaving it, or losing tracking, shows **PAUSED** and blocks anchor tagging.
  - `HAUNT_DIAG` lines go to logcat every 5 s and on every event.
  - The mapper is now behind the `HAUNT_MAPPER` define, so the mapper builds are kept.
  - `HorrorApkBuild.BuildP2` + `build-p2.cmd`. glTF shaders are stripped from P2 (they caused out-of-memory shader errors), and the scene spot-cookie refs are fixed.
- **P2D server** (`4430a57`, browser branch): a Socket.IO transport on the Minotaur server. It carries the same JSON frames and feeds the same authoritative haunt, so there is no second simulation. ws now routes its own upgrades and leaves `/socket.io/` alone.
- Dependency changes: none. socket.io 4.8.4 was already in host.

## 3. Test results
| Test | Kind | Result |
|---|---|---|
| Browser Minotaur suite, before | automated | PASS 138/138 |
| Browser Minotaur suite + bridge, after | automated | PASS 141/141 |
| qualify.cjs, after | automated | PASS 56/56 |
| Socket.IO bridge: mixed ws + Socket.IO haunt, schema reject, duplicate replay, invalid pickup, drop + rejoin, wrong secret | automated (raw Engine.IO client, simulated) | PASS 3/3 |
| Host typecheck, native branch | automated | PASS |
| Host start + Socket.IO handshake, loopback | automated smoke | PASS |
| Unity import + compile, Android | editor batch | PASS, 0 errors |
| APK build | editor batch | PASS, exit 0, 0 errors |
| Install, camera, AR session, drift, FPS, background/resume | **physical device** | **NOT RUN** (no device on adb) |
| Native Minotaur play | native | NOT RUN (C# adapter not built yet) |

## 4. APK
- `C:/AR-Party-Horror/builds/android/haunt-p2-v8-32e0a10.apk` (also in `C:/haunt-work/native-p2/builds/`)
- `com.horror.party.p2`, versionCode/Name 8, "Haunt P2", arm64, minSdk 24 / target 34, IL2CPP, Development build
- SHA-256 `f9b8137b99ef422c28ca760a7ce77860f5fa5bbce0f36a4672a9a23eebe1ac01`, 38,636,809 bytes
- Signed with the Unity debug keystore (Android Debug cert, SHA-256 `8cd664e6…fa753`). It installs **beside** the Room Mapper (`com.horror.party.test`) and does not replace it.
- ARCore **required** (project setting), so it needs Google Play Services for AR.
- Rebuild: `C:/haunt-work/native-p2/build-p2.cmd`, then grep `P2_BUILD_` in `builds/build-p2.log`.
- Install: `adb install -r haunt-p2-v8-32e0a10.apk`, or copy it to the phone and open it (allow unknown apps).
- LAN: run `C:/haunt-work/native-p2/Start Native Host.cmd` (Socket.IO host, port 3000), then enter `http://<PC LAN IP>:3000` in the app. The IP is typed in the app, never baked into the APK. It was 192.168.0.7 on 24 Nov.

## 5. Phone checklist (Pixel)
Logs: `adb logcat -s Unity | findstr HAUNT_DIAG > p2-phone.log`
1. Install and launch. Expect the camera prompt. **Deny**: the DIAG panel shows "camera perm NOT granted" and a Retry button. **Retry → Allow**: the camera feed appears and AR goes to SessionTracking.
2. Move slowly over the floor. Expect `reason None`, steady camera frames, and frame avg ≤ 33 ms (30 fps target). Note heat after 5 min.
3. **Place origin** on the floor: a cyan disc and green ring appear. **Test marker** 1–2 m away: a magenta cube.
4. Walk around the marker at 1 m and 3 m. Record the drift cm. Provisional warning: >10 cm shows HIGH.
5. Step outside the ring: red PAUSED banner, ring turns red. Step back in: it clears.
6. Cover the camera: PAUSED, AR NOT TRACKING, losses +1. Uncover: it recovers.
7. Home → wait 10 s → return, then relaunch. Record whether tracking and anchors recover.
8. Wi-Fi off: DIAG still works, net shows offline. Wi-Fi on + host running → CONNECT: host shows connected.
9. Reset session clears anchors and re-initializes.
Known limits: anchors are session-only (not persistent or shared). Portrait only. The thermal number is a manual observation. The drift number is ARCore's own correction plus what you see by eye, not ground truth.

## 6. Open items
- Provisional, not canon: boundary 2.0 m, drift warning 10 cm, `haunt.js ATTACK_CONFIG` OPEN values (telegraph 1500, too-early 500, calf charge 6000, strike cooldown 1000, reach 1 hop, series gap 12000).
- Coordinates: Unity world = ARCore session space (resets each session). Room = origin-anchor local frame (DIAG "room pos"). The mapping from graph nodes to room positions is undefined; that is P3.
- **Next smallest task:** a native `MinotaurClient.cs` (SocketIOUnity, `frame` event) that joins the bridge, moves one node and picks up/delivers one offering at the test marker. Only after the phone checklist passes.
- Not done in P2: native C# Minotaur adapter, two-phone tests, inspection-portal update (needs Ian's go).

## 7. Original P2 cost/context (24 Nov)
Single Opus session, no subagents, no paid external runs. Provider token accounting is not visible from this session. Unity: 1 import + 5 builds (2 failed on my compile typos, fixed). Logs: `C:/haunt-work/logs/`.
