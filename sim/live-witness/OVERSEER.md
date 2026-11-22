# Live witness — overseer

CODE NOT REVIEWED

No live PASS. No sim PASS. This sheet is the empty evidence form for a later multi-phone run. It is not the run. A complete form is still not a live PASS.

Lane folder: `D:\AR-Party-Horror\sim\live-witness`. This round writes only this file. `index.js`, `test.js`, and `STATUS.json` are not graded. `phone/` and `host/` stay untouched. No other folder is edited. No commit.

The module returns `livePass` false always. `simPassClaimed` stays false. `livePassClaimed` stays false.

Witness cells below are blank. Filling this sheet later still does not set `livePass` true.

## 1. What this form is

Phase 0 and Phase 1 evidence is collected on a later run with phones on the same Wi-Fi as the host. This file does not hold that run. Editor output, a sim result, and a screenshot are not that run.

| Reject | Rule |
|---|---|
| `editorOnly` | Reject. An editor run is not evidence. Shape stays incomplete. |
| `simOnly` | Reject. A sim result is not evidence. Shape stays incomplete. |
| `screenshotOnly` | Reject. A screenshot is not evidence. Shape stays incomplete. |

## 2. APK on disk

The current rebuild on disk is `horror-phase01-pixel10-4e9c21f-dirty-20261111-v3.apk`, versionCode 3, versionName 3. The base commit is `4e9c21f` and the tree was dirty when Unity wrote the file. The older v2 file is not this run.

Path: `D:\AR-Party-Horror\builds\android\horror-phase01-pixel10-4e9c21f-dirty-20261111-v3.apk`.

This sheet does not say that file has passed. Naming the file is not a live PASS. A later `apkFile` and `commit` must name that file and `4e9c21f`. Those two filled cells are still not a pass.

## 3. Phase 0 evidence keys

All of these keys are required. The witness cell stays empty until a later multi-phone run.

| Key | Shape rule | Witness |
|---|---|---|
| `phones` | 4 | |
| `joinSeconds` | a number under 30 | |
| `manualCodeUsed` | required | |
| `hostStartOnly` | required | |
| `allStopHostMs` | a number under 2000 | |
| `allStopPhoneMs` | a number under 2000 | |
| `afterReconnect` | required | |
| `secretStripped` | required | |
| `malformedRejected` | required | |
| `auditVerified` | required | |
| `cloudGrepZero` | required | |
| `apkFile` | required | |
| `commit` | required | |
| `sameWifi` | required | |
| `qrHost` | a LAN address, not localhost and not 127.0.0.1 | |

`joinSeconds` must be a number under 30. Both ALL-STOP times must be numbers under 2000. `qrHost` must be a LAN address, not localhost and not 127.0.0.1.

## 4. Phase 1 evidence keys

All of these keys are required. The witness cell stays empty until a later multi-phone run.

| Key | Shape rule | Witness |
|---|---|---|
| `anchorJsonShown` | required | |
| `anchorIds` | length 5 | |
| `archetypes` | exactly door, window, mirror, vent, corner | |
| `noGoRefused` | required | |
| `errorsCm` | every value is a number at or under 10 | |
| `fps` | a number at or over 30 | |
| `afterRestartCm` | required | |
| `allStopScanMs` | required | |
| `allStopPlayMs` | required | |

`anchorIds` length is 5. `archetypes` are exactly door, window, mirror, vent, corner. Every `errorsCm` value must be a number at or under 10. `fps` must be a number at or over 30.

## 5. Shape

Empty input is not shape-complete. A missing Phase 0 key is not shape-complete. A missing Phase 1 key is not shape-complete.

`phones` other than 4 fails the shape. `joinSeconds` at 30 or more fails the shape. `allStopHostMs` or `allStopPhoneMs` at 2000 or more fails the shape. `anchorIds` with a length other than 5 fails the shape. Any archetype list other than door, window, mirror, vent, corner fails the shape. `fps` under 30 fails the shape.

A localhost QR fails. `qrHost` of localhost fails. `qrHost` of 127.0.0.1 fails. Neither is a LAN address.

A 12cm error fails the shape. An `errorsCm` value of 12 fails. Any `errorsCm` value over 10 fails.

`editorOnly`, `simOnly`, and `screenshotOnly` fail the shape.

`livePass` is false even when every key is present. A shape-complete form still returns `livePass` false.

## 6. Required later assertions

A later module test asserts all of these. This sheet does not run that test and does not grade the JavaScript already in the folder.

- Empty input is not shape-complete.
- `livePass` is false even when every key is present.
- A localhost QR fails.
- A 12cm error fails the shape.
- `simPassClaimed` and `livePassClaimed` stay false.
- The module returns `livePass` false always.

## 7. Bounds

| Check | Holds for this round |
|---|---|
| Review line | This file contains the line CODE NOT REVIEWED. |
| Pass claims | No sim PASS. No live PASS. `simPassClaimed` stays false. `livePassClaimed` stays false. |
| JavaScript | `index.js`, `test.js`, and `STATUS.json` are not graded. |
| APK | The v2 file is named. This sheet does not say that file has passed. |
| Writes | Only this `OVERSEER.md`. |
| Elsewhere | `phone/`, `host/`, and every other folder stay unedited. No commit. |
