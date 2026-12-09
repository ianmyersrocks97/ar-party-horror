# Haunt room-location qualification — 2026-11-17

The v7 APK is a local test candidate. The public MOM download is still v6.
No physical Android camera, AR alignment or GPS qualification has been completed.

## Candidate

- Source: `D:/AR-Party-Horror`, branch `master`, base `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`. This checkout contains unrelated uncommitted work; no blanket commit or reset was performed.
- APK: `builds/android/haunt-v7-full-pass-test.apk`, 71,529,795 bytes.
- SHA-256: `a8370aed88ba794f71bd9873e4a6b1cc8361f0c43ff315127fdc8aad8d8dc89d`.
- Package: `com.horror.party.test`, version 7; signature matches v6.
- Public release: <https://mominc.online/download/haunt/>. Nothing has been uploaded there during this qualification.
- Existing mapper at <http://localhost:61469/map> has not been restarted into the new implementation. The separate host on port 3000 has not been changed.

## Implemented locally

- Full-pass COLMAP cameras, sparse-anchor calibrated depth and streamed TSDF geometry. Every source frame is decoded; sharp candidate frames and every view in the selected connected reconstruction are examined. Depth without cross-view support is recorded and excluded; at least 95% of registered views must contribute. Twelve is the GPU batch limit, not the room's frame limit.
- Saved named anchors use the immutable mesh frame, with revision checks and an explicit reconstruction-to-GLB transform.
- Native phone tracking consumes the same frame, converts between each phone's AR origin and room coordinates, and places visible anchor markers only while alignment is valid and fresh.
- Typed room and GPS cues, a test tone, tracking-loss suppression and STOP cleanup are available to game code. Full legacy game integration is not yet complete.
- Existing saved videos can be rebuilt without uploading or recording them again. New jobs snapshot their clip inputs.

## Verified

- Unity build: zero errors; 22 native smoke checks pass. Evidence: `../room-video-capture-20261117/unity-v7-release-check.log`.
- APK hash and signature verified after the final build.
- Host capture/rebuild, frame identity, anchor persistence/export, simulated independent phone origins, GPS freshness and accuracy gates, map replacement and STOP checks pass.
- Headed browser journeys pass for both the actual 16.6 MB full-pass mesh editor and the existing Gaussian editor. Evidence: `../../host/.qa/.e2e-mesh-location/report.json` and `../../host/.qa/.e2e-location-regression/report.json`.
- Recorded holdout evidence in `recorded-localization-pooled-verification.json`: 6/10 accepted, all accepted poses consistent with the SfM reference, blank/noise inputs rejected. Query and adjacent reference frames were withheld, but the full capture contributed to the SfM geometry. This is not independent physical ground truth.
- Increasing the feature cap and retrieval width did not establish better reliable coverage. Exploratory direct-`locate` trials accepted 7/10 with a different FLANN initialization seed; they bypassed request validation and used a different pose-consistency threshold. The saved request-path report remains the transport acceptance evidence.
- CPU pipeline regression checks pass, including matching the correct saved COLMAP component when output folder numbers differ from returned model IDs. The real production camera report matches all 174 poses and intrinsics, with 14,923 points and mean reprojection error 0.9213 px. Evidence: `production-sfm-selection-verification.json`.
- The real production stages now complete using the original two videos: 2,252 decoded frames, 226 camera candidates, 174 connected cameras, 173 supported depth views, one recorded rejection. Output is `../../reconstruction/output/full-pass-production-20261117/scene.glb`, 16,617,052 bytes, 429,575 vertices and 811,885 faces. Frame/hash: `d46cf84f4914f41f1251e8fb230e1fea699e6c076a752810068b6f8a13d0aaec`. The host runner accepts this exact output and rejects altered frame IDs/counts. The stages were run separately during diagnosis; the result's elapsed time covers packaging, not the complete reconstruction.
- The new production model passes the recorded request-path gate: 7/10 views accepted with query and adjacent references excluded; all accepted poses are consistent, with maximum rotation error 0.277 degrees and maximum position error 0.243% of capture extent. Blank and noise inputs are rejected. Three views still reject alignment. Evidence: `recorded-localization-production-verification.json`. This remains recorded-view evidence, not physical qualification.
- Geometry integrity and six recorded-camera projections were checked in `production-inspection/verification.json` and `production-inspection/source-and-fused-projections.png`. The room still has incomplete surfaces and mixed lighting; it is an estimated draft, not collision ground truth.

## Remaining gate

- The corrected production depth/package output passes the host artifact contract. The mapper is still running the previous implementation; do not report the new route as live.
- Recorded-view localization still rejects three of ten new-model views; it must not invent a pose to hide missing alignment.
- A real supported Android phone must verify camera orientation/intrinsics, stable room anchors while walking and after tracking loss, and opt-in real GPS behavior. The emulator did not provide these checks.

USB is only an optional installation/debugging connection. It is not required to play or walk around. The current PC-host test setup connects the APK and PC over the same Wi-Fi. A phone can install the APK manually and test over Wi-Fi without USB; USB provides native logs and easier installation. GPS is a separate location input, not the room-anchor coordinate frame.
