---
visibility: public
title: Haunt runtime
system_id: haunt-runtime
---
# Haunt runtime

The LAN host runs 16 multi-round haunts. Each engine owns its objectives and outcomes. A separate rules layer provides 11 game types and party scaling. The [haunt catalog](haunts-finales.md) distinguishes these campaigns from the browser lab.

## Play clock and safety

- The host opens preparation and starts play. Three rounds are separated by two breathers. The host can skip a breather. Scenario rules determine success or failure.
- Wave 13 uses a shared clock that steps through due events in order. Elapsed play carries across phase boundaries and players keep their physical positions. Restoring a save against a new clock preserves play deadlines without simulating downtime.
- Host disconnection normally freezes play, including breathers. Reconnecting or promoting a connected successor lets play continue. ALL-STOP cancels active holds and blocks play until the active host resumes. Earlier commands cannot cross a stop generation.
- Tracking loss blocks gameplay input immediately. Damage protection begins after a default delay of 2.5 seconds.

## Seats and recovery

The host measures seat reservations in real time. The engine separately counts how long a player has been absent during active play. By default, Wave 13 seats expire at 60 seconds. Older campaigns accept a rejoin at exactly ten minutes and expire the seat on a later check.

The engines process simultaneous departures together, release affected actions and items, and promote at most one host before evaluating the remaining party. Wave 13 processes distinct deadlines in order even after a late update. A preparation reset in Wave 13 or Demon Lord keeps connected players and retires the previous match.

In the older engines that share seat cleanup, removing the final seats exactly as the disconnect grace ends leaves an empty round frozen. Without a valid removal, a fully disconnected party can still lose at the deadline. A sole downed survivor also loses. The LAN host opens a fresh lobby once every reservation is gone and keeps the selected room, haunt and game type.

## Timed actions and private state

- A player can work on a timed objective or revive a teammate, one action at a time. Different players can cooperate. Where a channel ID is required, renewals and finishes must identify the current action. A late message cannot restart an expired hold.
- Wave 13 holds require a fresh acknowledgement before the 1.5-second lease ends. Replaying an acknowledgement gives no extra time. The older Golem encounter also accepts valid continuous gaze input.
- The host determines hit damage, including equipment modifiers. It correlates commands and replies so a retry cannot apply the same action twice.
- Each phone gets its own view. Wave 13 keeps individual tracking details and raw poses out of other players’ views. Private prompts, answers and full checkpoint data stay out of public event summaries.

## Verification

Core checks cover clocks, simultaneous departures, restored saves, interrupted holds and cooperation. Separate LAN checks exercise real connections, including fresh parties after expiry and all four Wave 13 campaigns. Device acceptance is tracked in [phone and host](phone-host.md).
