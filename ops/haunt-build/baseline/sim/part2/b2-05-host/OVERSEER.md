# B2-05 overseer — Host Tools + Lobby

Lane folder: `sim/part2/b2-05-host`. Spec module only.
Source: `Part-2-Build-Branches-Update-20261110.md`, section B2-05 (lines 244–273), plus the standard at lines 59–84.
Pack status: DRAFT. A number is DRAFT unless that pack marks it USER-LOCKED.
This note does not edit `host/`, `phone/`, the Phase 0/1 packet, or any master.
This note does not claim a sim pass or a live PASS.

CODE NOT REVIEWED

## 1. Acceptance checks

A person grades the branch deliverable in this folder. Pass or fail each line. No partial credit inside a line.

1. **Lobby order.** PASS if the deliverable exports the twelve steps below in this order and labels the order DRAFT. FAIL if a step is missing, renamed, reordered, or the order is marked locked.
2. **Step fields.** PASS if every step has an owner, a timing label, and an exit, and those fields match the table below, including every UNSTATED and every DRAFT. FAIL if a field is blank, a DRAFT timing is marked locked, or an UNSTATED field is replaced with a new owner, duration, or exit.
3. **ALL-STOP availability.** PASS if ALL-STOP is a top-level transition from every named state in this note, in under 2 seconds, pressable by the host or any phone, with no confirm dialog. FAIL if any named state has no ALL-STOP, if a confirm dialog exists, or if only one side can press it.
4. **Reading B label.** PASS if Reading B is copied as PROPOSED: transition plus stop outbound broadcasts within 2s. Reading A stays the named alternative. FAIL if Reading B is marked USER-LOCKED, or if either reading is deleted.
5. **Merge C3.** PASS if all three points stay BLOCKED and unanswered. FAIL if any point is picked, closed, or removed.
6. **Host drop.** PASS if a host drop ends in ALL-STOP and resume-to-lobby, and the deliverable has no internet failover. The resume-to-lobby versus resume-where-stopped blocker stays OPEN, with neither side marked USER-LOCKED. FAIL if failover is added, the drop does not end in ALL-STOP, or that blocker is closed.
7. **One phone drop.** PASS if the round continues and that player is absent-not-dead. FAIL if the round stops, the player is marked dead, or failover starts.
8. **Phase 2.** PASS if no step requires a Phase 2 system. Director override stays LATER, DRAFT, Phase 2+ only, and is not the exit of any step. FAIL if any step needs Director override, auto-fire-on-silence, or another Phase 2 system.
9. **Mom copy.** PASS if the deliverable has no Mom onboarding lines and the three-letter versus three-word question stays BLOCKED with all three readings still open. FAIL if a Mom line is written or a reading is chosen.
10. **Tests.** PASS if the tests assert all three of these: ALL-STOP has no confirm; Reading B is not marked locked; no step requires a Phase 2 system. FAIL if any assertion is missing or inverted.
11. **Bounds.** PASS if the deliverable leaves `host/`, the Phase 0/1 packet, and the masters unedited, and does not claim a live PASS. FAIL if it edits them or claims that PASS.
12. **Missing inputs.** PASS if every item in section 4 is marked MISSING and left empty. FAIL if cue rows, fade beats, Mom lines, the host is/is-not list, L03's four reasons, or the unread Gate 7 packet text are filled in as if those files were read.

## 2. Blockers (all OPEN)

Copied from B2-05. None is picked.

- ALL-STOP wording. Reading B is the L03 recommendation. The decision is OPEN.
- Merge C3, three points, all BLOCKED:
  1. The "ended state" sentence is a question per C0-3, not a gate.
  2. Whether "within 2s" binds the broadcast-stop or only the phone stop.
  3. What the observable broadcast-stop test is: a broadcast log with zero post-stop events, versus phones-stopped.
- Minimum host PC spec.
- Host accept: one-tap-per-player versus auto-accept.
- Host haunt preview: Genre/Archetype/Game versus "Haunt locked", and whether that preview is host-only.
- Which live stats are public to the host versus private.
- Any host live-view exception. The pack's stated default inside this question is NO. The question stays OPEN.
- ALL-STOP audio.
- Resume-to-lobby only versus resume-where-stopped.
- Director proposal lead time plus auto-fire.
- Veto replacement speed.
- Is a softened player told.
- Can the fade go forward, skip, or backward.
- Host-authored free-text Director events versus proposals only.
- Pick order: Belief-first versus Profession-first.
- Returning-player fast path: what is stored, where, and how long.
- Consent re-asked every night versus carried.
- Pre-Haunt (5–8 min) and fade (3–5 min) timings.
- Kid-tier fade at all.
- Does the 3s bag channel extend to lobby and between rounds.
- Final Mom onboarding lines, and "three-letter" versus "three-word" sentences. Three readings stay open: three-word sentences as written; literal three-letter words; likely mishearing.

## 3. USER-LOCKED versus PROPOSED

### USER-LOCKED

- LAN-only authoritative host. Phase 0/1 constitution. What the host is, and what it is not, beyond this sentence is MISSING.
- ALL-STOP availability: top-level transition from every state, under 2 seconds, host or any phone, no confirm dialog.
- Front-camera recording opt-in at the lobby. Opt-out result: blurred/avatar plus audio-only.
- Format lock: the host computer AR-maps the house first. Phones sign in after that.
- Room rule: Starting Hall plus 3 rooms. One of those includes the TV. The TV is one of the 3 rooms or the Starting Hall.
- Movement-speed ban. No player move-speed increase or decrease.
- No animated or CG hands. No hand model, no hand rig, no first-person arms mesh.
- Phase 0/1 gates: 12 gates. No Phase 2 until a live PASS. The gate text is MISSING. This note does not claim that PASS.
- Safety boundary from the standard: no real harm, no real unsafe eating, no leaving the house, no-go zones, ALL-STOP.
- Bag, from the standard, stays 3s, fixed, no quick-draw. Whether that channel extends to lobby and between rounds stays the OPEN blocker above.

The under-2-second lock is the availability of the press. It does not lock Reading B. C3 point 2 still asks whether "within 2s" also binds the broadcast stop.

### Stated in B2-05 scope (not marked USER-LOCKED)

Export these as written. Do not promote them to USER-LOCKED.

- Host drop ends in ALL-STOP and resume-to-lobby. No internet failover.
- A single phone drop: the round continues. The player is absent-not-dead.
- Host-accept is per player.
- The host sees "Haunt locked" only. The preview blocker stays OPEN beside this sentence.
- Always visible on the host screen in every phase: ALL-STOP, roster, consent, room code/QR.
- Lobby view is IN Phase 0. Scan view is IN Phase 1.
- During-a-round Director/live view is LATER, DRAFT.
- Between-rounds reel view and shop view are LATER, DRAFT.
- First-time onboarding script, in this order: 60s host welcome, ALL-STOP test-press, T-11 second press.

### PROPOSED or DRAFT

- Reading B (L03 §1.1 summary): transition plus stop outbound broadcasts within 2s. PROPOSED.
- Reading A: transition only. Named alternative. Not selected.
- auto-fire-on-silence, so the host is a veto rather than a bottleneck. PROPOSED. It is not required by any lobby step. The four constitution reasons L03 uses to defer Director override are MISSING.
- Director override: LATER, DRAFT, Phase 2+ only.
- Host hardware assumed: DRAFT. Minimum PC spec stays OPEN.
- Lobby order: DRAFT. The order is the spec.
- Host setup timing: 10 min DRAFT.
- Phone sign-in duration: under 30s for 4 phones. The pack does not mark this number USER-LOCKED, so it stays DRAFT. The phase tag IN Phase 0 stays as written.
- Host welcome duration: 60s. The pack does not mark this number USER-LOCKED, so it stays DRAFT.
- Pre-Haunt 5–8 min and fade 3–5 min stay inside the OPEN timing blocker. They are not timings on the steps.
- Belief-first is the name of step 4 in the DRAFT order. The Belief-first versus Profession-first blocker stays OPEN.

Phase tags are copied as written. Sign-in is tagged IN Phase 0 and sits after Scan, which is tagged IN Phase 1. This note does not reorder them.

### Named states ALL-STOP must cover

Host screen: lobby (Phase 0), Scan (Phase 1), during-a-round Director/live view, between-rounds reel, between-rounds shop.

Flow: host setup, host films the house, phones sign in, Belief-first character pick, front-camera/mic opt-in, T-01 through T-12, fade S-01 through S-10, genre reveal, haunt, reel, shop, debrief.

Onboarding beats: host welcome, ALL-STOP test-press, T-11 second press.

ALL-STOP is also always visible in every phase. From each state: under 2 seconds, host or any phone, no confirm dialog.

### Lobby order (DRAFT)

| Step | Name | Owner | Timing label | Exit |
|---|---|---|---|---|
| 1 | host setup | host | 10 min DRAFT | UNSTATED |
| 2 | host films the house (Scan) | host | IN Phase 1. No duration in the pack. | House is AR-mapped. Phones sign in after that (format lock). |
| 3 | phones sign in | phone | IN Phase 0. Under 30s for 4 phones, DRAFT. | UNSTATED |
| 4 | Belief-first character pick | UNSTATED | UNSTATED | UNSTATED. Pick-order blocker stays OPEN. |
| 5 | front-camera/mic opt-in | UNSTATED | UNSTATED | Opt-out result is USER-LOCKED: blurred/avatar plus audio-only. Opt-in payload is UNSTATED. |
| 6 | T-01–T-12 tutorial jumpscares | host, for the cue table | UNSTATED. Cue rows are MISSING. | UNSTATED. Internal beat: T-11 is the second ALL-STOP press. |
| 7 | fade S-01–S-10 | UNSTATED | UNSTATED. The 3–5 min figure stays the OPEN timing blocker. Fade rows are MISSING. | UNSTATED. Forward, skip, and backward stay OPEN. Kid-tier fade stays OPEN. |
| 8 | genre reveal | UNSTATED | UNSTATED | UNSTATED |
| 9 | haunt | UNSTATED | UNSTATED | UNSTATED. The during-round Director view is LATER, DRAFT, and is not required here. |
| 10 | reel | UNSTATED | UNSTATED | UNSTATED. The host reel view is LATER, DRAFT. |
| 11 | shop | UNSTATED | UNSTATED | UNSTATED. The host shop view is LATER, DRAFT. |
| 12 | debrief | UNSTATED | UNSTATED | UNSTATED |

### First-time onboarding script

These three beats are the script named in the section. They do not replace the twelve-step order.

| Beat | Name | Owner | Timing label | Exit |
|---|---|---|---|---|
| A | host welcome | host | 60s, DRAFT | UNSTATED |
| B | ALL-STOP test-press | UNSTATED. The press follows the ALL-STOP rule: host or any phone, no confirm. | UNSTATED | UNSTATED beyond the press itself, with no confirm dialog. |
| C | T-11 second press | UNSTATED. Same ALL-STOP press rule. | UNSTATED | The second ALL-STOP press has happened. T-11 cue content is MISSING. |

## 4. MISSING (`hidden_files/` is not on this machine)

Do not invent these. Leave them empty.

- `hidden_files/gap-lane-03-host-tools-lobby-fleshed-20261110.md` (1,271 lines), including L03 §1.1 beyond the Reading B summary quoted in B2-05, and the four constitution reasons for deferring Director override.
- `hidden_files/host-tools-lobby-20261110.md` (839 lines), including the host is / is-not list beyond "LAN-only authoritative host", and the DRAFT hardware assumption details.
- `hidden_files/phase0-phase1-nemotron-overseer-spec.md`. The packet stays unread and unedited. Gate 7's full wording is MISSING. The update's quoted check is the only Gate 7 text in hand: top-level, stops broadcasts, survives reconnect, no duplicates, timed under 2s. The "ended state reachable alone does not satisfy it" sentence stays a QUESTION under C3 point 1.
- What ALL-STOP does in Phase 0/1 versus later, beyond the locked availability rule and the PROPOSED Reading B summary.
- `hidden_files/player-card-landscape.md`.
- `hidden_files/ghost-hunter-mom-waller-persona.md`. No Mom lines are written from memory or from this persona file.
- Ambient and pre-haunt tutorial files. T-01–T-12 cue-table rows and S-01–S-10 fade beats are MISSING.
- Any URL, host PC spec number, or new system that is not already written in B2-05 or the standard.

## 5. Review limit

CODE NOT REVIEWED

`index.js`, `test.js`, and `STATUS.json` were not graded in this round.
