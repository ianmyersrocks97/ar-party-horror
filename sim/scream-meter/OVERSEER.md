# Scream meter — overseer

CODE NOT REVIEWED

No live PASS. No sim PASS. This note records no score. `simPassClaimed` is false. `livePassClaimed` is false.

Lane folder: `D:\AR-Party-Horror\sim\scream-meter`. This file is the only write. `index.js`, `test.js`, and `STATUS.json` already sit in the folder. This round does not open them and does not grade them.

Spec read: `D:\AR-Party-Horror\sim\part2\Build-Outlines-20261110.md`, section 8, the sim-check bullet (line 261), with the Pre-Haunt sentence (line 252), the fade sentence through S-09 (line 253), and the Kid-tier sentence (line 255). Section 8's sim check is not its own module yet. This note outlines that check. It does not create the module.

`phone/` and `host/` stay untouched. `sim/ambient-fade`, `sim/tutorial-scares`, and `sim/noise-event` stay untouched. This round is a sim contract. It is not a phone build. No commit.

## 1. The sim check is not a module yet

Section 8 names one sim check: a full Pre-Haunt plus fade runs in sim; the scream meter flips from safe to attracts, with no announcement, and the flip is logged; Kid tier stays Mom only.

That check is not its own module yet. This folder does not hold it. A later round may assert the scream-meter slice below. This note does not authorize the twelve ambient lanes, the T-01–T-12 script, the full fade table, the genre-reveal script, or the TV loop. Those stay outside this folder. `sim/ambient-fade`, `sim/tutorial-scares`, and `sim/noise-event` stay other folders.

## 2. Acceptance checks

A later person passes or fails the lane deliverable (`index.js`, `test.js`, `STATUS.json`). These checks do not grade a game, a phone, or a host. A sim result is not a live PASS. This round claims no PASS of any kind. This round does not apply the table. This round does not grade the JavaScript already in the folder.

| Check | PASS | FAIL |
|---|---|---|
| Review line | This note contains the line CODE NOT REVIEWED. `livePassClaimed` is false. `simPassClaimed` is false. | That line is missing, or this round grades coder files, or either claim is true. |
| Not a module yet | The section 8 sim check stays an outline in this note. No new module file is created for it. | This round adds a module, or treats the check as already shipped. |
| Pre-Haunt | `preHaunt.attracts` is false. `preHaunt.announced` is false. `preHaunt.ping` is false. A Pre-Haunt scream does not attract and does not ping. | A Pre-Haunt scream attracts, pings, or is announced. |
| Before the flip | S-01 through S-08 each have `attracts` false. | Any step from S-01 through S-08 has `attracts` true. |
| Flip | S-09 has `attracts` true and `announced` false. Screaming attracts. There is no announcement. S-09 appends a log row with `announced` false. | S-09 stays safe, announces the flip, or appends no such row. |
| After the flip | S-10 has `attracts` true and `announced` false, and appends a log row with `announced` false. | S-10 drops attract, announces, or appends no such row. |
| Kid | `kid` returns `momOnly` true, `waller` false, `fadeApplied` false, `attracts` false. Kid tier stays Mom only. No Waller. No fade. Screams still do not attract. | Kid shifts, applies the fade, sets Waller, or lets a scream attract. |
| Unset | `preHauntLength`, `fadeMinutes`, and `finalMomLines` stay unset. `fadeEveryRun` stays unset. | Any of those four is locked, or this file contains a Mom line. |
| Bounds | Writes from this round stay this `OVERSEER.md`. | `index.js`, `test.js`, `STATUS.json`, `phone/`, `host/`, `sim/ambient-fade`, `sim/tutorial-scares`, `sim/noise-event`, or any other folder is edited. A commit is made. |

## 3. Pre-Haunt

A scream in Pre-Haunt does not attract. A scream in Pre-Haunt does not ping. Nothing announces it.

| Field | Value |
|---|---|
| `preHaunt.attracts` | false |
| `preHaunt.announced` | false |
| `preHaunt.ping` | false |

## 4. Fade steps S-01 through S-10

The meter stays safe through S-08. At S-09 the scream meter flips: screaming attracts, and there is no announcement. The flip is logged. S-10 keeps that flipped meter and logs again. Both log rows have `announced` false.

| Step | attracts | announced | log |
|---|---|---|---|
| S-01 | false | — | — |
| S-02 | false | — | — |
| S-03 | false | — | — |
| S-04 | false | — | — |
| S-05 | false | — | — |
| S-06 | false | — | — |
| S-07 | false | — | — |
| S-08 | false | — | — |
| S-09 | true | false | append a row with `announced` false |
| S-10 | true | false | append a row with `announced` false |

S-01 through S-08 require `attracts` false only. This note does not add `announced` or a log row onto those eight steps. S-09 is the flip. S-09 and S-10 each append one log row, and that row has `announced` false.

This note does not write what each fade step strips. Spoken lines stay out of this file.

## 5. Kid tier

Kid tier stays Mom only. No Waller. No fade. Screams still do not attract.

`kid` returns:

| Field | Value |
|---|---|
| `momOnly` | true |
| `waller` | false |
| `fadeApplied` | false |
| `attracts` | false |

## 6. Unset

These stay unset. This note does not lock them. This note does not decide whether the fade happens every run.

| Field | Value |
|---|---|
| `preHauntLength` | unset |
| `fadeMinutes` | unset |
| `finalMomLines` | unset |
| `fadeEveryRun` | unset |

`finalMomLines` stays unset. This file contains no Mom lines. Draft minute ranges from section 8 are not copied here.

## 7. Required later assertions

A later test asserts these and nothing in this round runs that test:

- `preHaunt.attracts === false`
- `preHaunt.announced === false`
- `preHaunt.ping === false`
- S-01 through S-08: each `attracts === false`
- S-09: `attracts === true`, `announced === false`, and a log row is appended with `announced === false`
- S-10: `attracts === true`, `announced === false`, and a log row is appended with `announced === false`
- `kid` returns `momOnly === true`, `waller === false`, `fadeApplied === false`, `attracts === false`
- `simPassClaimed === false`
- `livePassClaimed === false`

## 8. Sources

Checked 2026-11-11 by directory listing under `D:\AR-Party-Horror\sim\part2\hidden_files`. The section 8 reference files named below are not in that directory. This note does not invent their rows, the T-01–T-12 script, or any spoken line.

| Input section 8 names | Status |
|---|---|
| `hidden_files/ambient-horror-always-on-20261108.md` | MISSING |
| `hidden_files/mom-inc-pre-haunt-tutorial-jumpscares-20261109.md` | MISSING |
| `hidden_files/ghost-hunter-mom-waller-persona.md` | MISSING |
| `hidden_files/build-plan-parallel-agents-20261109.md` | MISSING |
| `hidden_files/build/c3-director/c3-ambient-prehaunt.md` | MISSING |
| `hidden_files/build/c3-director/c3-director-spec.md` | MISSING |

The usable source is section 8 of `D:\AR-Party-Horror\sim\part2\Build-Outlines-20261110.md`, narrowed to the assertions in this note. The decisions PDF was not opened.

## 9. Bounds

This round writes only `D:\AR-Party-Horror\sim\scream-meter\OVERSEER.md`. No commit. `index.js`, `test.js`, and `STATUS.json` stay ungraded. `sim/ambient-fade`, `sim/tutorial-scares`, `sim/noise-event`, `phone/`, `host/`, masters, CONTROL.md, and other folders stay untouched.

CODE NOT REVIEWED
