# Minotaur R1 LEARN development prototype

Isolated loopback prototype in `gameplay-dev/minotaur`. It is not loaded by
the production host, Unity, or the phone APK. All location input is simulated.
The two-offering target, node layout, creature timings and transport constants
are DEV/DRAFT; the slice does not establish a full-haunt win.

Run from this directory (existing dependencies only):

```powershell
node server.js
# http://127.0.0.1:3220; open two clients and Connect both
node qualify.cjs
```

Pick up an offering, move both participants to Tribute Door, and hold Deliver
for three seconds with the pointer, Enter or Space. Release cancels. Repeat
with a distinct offering to reach `R1_COMPLETE`. ALL-STOP latches the session;
there is no local Resume. Reconnect assigns a new participant identity.

The server uses the host's existing `ws` and `zod`; browser qualification uses
`D:/coach-live/node_modules/playwright`. No package installation is required.
The server binds `127.0.0.1`, defaults to3220 and serves no production assets.

## Delivery and STOP protocol

The server starts a channel identified by the deliver command's `commandId`.
Snapshots expose its `id`, deadline, lease expiry and progress to its owner.
Each heartbeat, final confirmation and cancellation must include that
`channelId` and the current `stopGeneration`. An old hold cannot cancel,
renew or finish a retry. Schemas reject missing identities and extra fields.

DEV transport policy: the initial lease is1000ms; the client sends `holdAck`
every250ms while actually held. Expiry is enforced at ticks and command
boundaries, so a late heartbeat cannot revive a channel between ticks.
Heartbeats alone never consume an offering. After observing the server's
three-second deadline, the still-held client sends `finishDelivery` with the
matching channel. The server requires a live lease, continuing ownership,
connection, unchanged node and an uninterrupted original same-node witness.
A missing final confirmation expires at most1000ms after the deadline.

Release, button/window blur, hidden document, pointercancel or lost capture
cancel the hold without consuming it. The held button remains focusable.
Completion/cancellation releases pointer capture and clears timers. Action
menus retain their DOM nodes between equivalent snapshots.

Local STOP disables gameplay and clears the hold before sending to the
server. Authoritative STOP also latches locally; stale running snapshots
and same-page reconnect cannot enable gameplay. Server STOP cancels channels,
increments the generation, freezes the creature and blocks fresh identities.
Broken links can delay remote STOP receipt; no instantaneous remote guarantee
is claimed. Missing heartbeat/final confirmation cannot create a delivery.

## Qualification

`node qualify.cjs` runs52 checks:23 engine,7 deterministic hold-protocol,
5 real-WebSocket transport and17 Chromium browser journeys. It saves raw
`qualification.tap`, actual UTC timestamps, exit status and SHA256 source
hashes in `browser-safety-result.json`. Acceptance requires52pass with no
failures, skips, cancellations or todos; consult that generated result for
the latest run. The runner returns nonzero for any unmet condition.

Browser journeys use real mouse down/up and actual Enter/Space down/up,
including early release, immediate retry and two distinct deliveries.
Test-side WebSocket routing withholds actual heartbeat/final/STOP frames and
responses, and injects an old snapshot. These checks also cover reload/new
identity, same-page reconnect, pointer capture, runtime errors and a390px
emulated viewport. OS/window blur, hidden and pointercancel notifications are
synthetically dispatched; actual OS lifecycle and physical touch remain open.
Tests wait for causal state or server timestamps rather than fixed sleeps.

Earlier8/10 reports are superseded. Their keyboard, channel identity and
network claims were broader than their source/tests established. Placeholder
hashes and hand-entered future timestamps are withdrawn as evidence.

## Rules consumed and remaining work

- `sim/part2/b2-09-minotaur/index.js`: R1 target of two deliveries, ten staged
  offerings, three-second hold and same-node witness.
- `sim/part2/hidden_files/gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md`:
  round structure and tribute circuit; conflicting count labels remain draft.
- `sim/monster-graph/index.js`: creature patrol/investigate/search/lose,
  fading last-known noise, forbidden no-go/stairs/outside/locked nodes and
  draft timings. Creature movement is restricted to allowed graph edges.

Not implemented: solo/Director witness policy, fell/stun windows, false
offerings, coins/XP/scoring, boss HP/damage/combat/charge/capture/death,
A0/A1 mapping, G=755 derivation, complete-haunt finishing rules, AR tracking,
common coordinates, phone camera/gestures, Unity integration or physical
two-phone STOP qualification. Asset-lab integration is the next isolated
development step. This prototype is not a phone release.

## Solo practice on this PC

`node solo.js` (or `Start Haunt Solo.cmd`), then open the printed `http://127.0.0.1:3220` address. One player, in a
browser, with on-screen buttons only: find three offerings, open the final room, survive three nights. It is practice,
not AR and not the live party.

It binds loopback only (whatever `HOST` says), takes one seat, refuses other websites, needs no network or database and
is separate from the production host. It needs the already installed `host/node_modules`. Reloading the page starts a
new game. `SOLO_SEED`, `SOLO_ROOM` (`minotaur-room-a` or `-b`) and `PORT` override the random house and the port.

Tests: `node --test solo.test.js` and `node --test solo-browser.test.js` (needs Playwright). The win tests take several
minutes because the game runs on the wall clock.
