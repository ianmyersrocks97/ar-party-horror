# Burn the Darkness continuation

Target: `D:/AR-Party-Horror`, dirty `master`, base `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`, no Git remote. Development route: `http://127.0.0.1:3222/sandbox/content/`. Public download remains version 6 at `https://mominc.online/download/haunt/`.

H1-01 Burn the Darkness is the sixth simulated finale objective. Burn five distinct anchors with uninterrupted five-second holds (DRAFT); the existing eligible Locksmith adjustment is 4.5 seconds. The development bindings are Hall, Hall fork, Corner A, Corner B and Tribute door. A node counts once, including concurrent burners or command retries. Release, movement, damage, tag, disconnect, expiry and being downed revoke the active hold. Previously completed anchors remain burned.

Solo is hard: the third Darkness tag fails the run. Mode uses connected participants at start and stays fixed across disconnect/reconnect. New participants cannot join a running objective. Multiplayer tags are tracked and interrupt holds, but have no invented loss threshold. The DEV self-tag control represents a hit; it is not monster AI. STOP is terminal and fresh replay resets progress and tags.

The guide shows named remaining/completed anchors, mode, personal tag count, and distinct completed 3D markers. Existing keyboard and pointer hold controls are reused.

Source: `sim/part2/hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md`, H1 lines 280–287 and the channel interruption rule at line 116. Everything remains DESIGN DRAFT. This is a finale objective loop, not a full haunt: earlier rounds, Darkness chase, shambler waves, physical fire, native Unity gameplay and physical-phone alignment are unfinished.

## Verification

- `node --test gameplay-dev/minotaur-scene/sandbox/content/burn-haunt.test.cjs`
- `node --test gameplay-dev/minotaur-scene/sandbox/content/burn-haunt.browser.test.cjs`
- `node tools/haunt-regression.cjs`
- `node tools/haunt-dev.cjs smoke`

`RESULT.json` records executed acceptance; expected full regression is 264 cases. The new browser journeys use Chromium at 390×844 in both room layouts, not physical devices. Tests use temporary servers/data. The pre-existing persistent preview still needs its previously supplied manual restart; no persistent process or public release was changed here.

`before/` preserves prior edited files; `prior-source-manifest.json` is the unchanged previous manifest. The successor manifest carries the existing sealed files plus the new tests and stylesheet. Both earlier source archives and seven pinned inputs remain checked. Do not revert unrelated dirty repository work.

## Delegation and review

Separate Codex Luna workers audited source rules, implemented runtime, implemented controls/browser journeys, and independently reviewed gameplay. Root reviewed integration, corrected two reproduced defects (disconnected lobby member disabling solo loss and tags failing to interrupt holds), and added regression cases. Routing returned a generic keyword fallback/heuristic; actual workers used the available Codex provider. Local T3 delegation could not switch projects, so each worker explicitly verified command cwd/Git root in the real repository before work.

H10-01 Talos defuse is a source-audited follow-up candidate. It is not implemented in this continuation; fall-window semantics must be resolved before connecting its five-second hold to combat.
