# HAUNT Case File v50 · Doorway playtest

Install [v50](../builds/android/haunt-p3-v50.apk) over the existing P3 development build. The host serves the current local APK at `/downloads/haunt-p3.apk`. Launch [Case File](../Start%20Haunt%20Case%20File.cmd) to pick up the additional versioned download route. Keep the APKs local.

## Scan a home

1. Start in the room with the TV. Choose **Scan Room** in the lobby. If a map already exists, choose **Join Room** or **Room Ready**, then **Scan again** for a fresh floor plan. Face into the room from its entrance and tap **Start**.
2. Walk the playable floor. Sweep across the floor, wall corners, shelves, and door frames. Stand in each new doorway facing into the next room, tap **Add Door** once, then walk through. Check that the room name changes. Walk back through the same door and check that it switches back. **Undo** removes the most recently marked door. Tap the room name to cycle through the marked rooms if tracking missed a crossing.
3. Return to **TV Room** and tap **Finish**. In the lobby, open [TV setup](http://localhost:3100/tv) on the host display. Match the wallet card outline to a standard gift card, or enter the display diagonal in full screen. Confirm the scale, lock the picture, then aim **Room Ready** at the entire crow mark. Wait for registration before starting prep.
4. Each additional phone aligns to the same scan and marks its own doorways in **Room Ready**. Door markers are local to the camera session. Mark them again after ending tracking or replacing the scan.

## What to check on the phone

- Inspect the hallway from both sides. Check cabinet feet, rear clearance, doors, counters and tight corners. Move close, walk away, and return. A closed or blocked cabinet should give no pickup prompt through the wall. Stand in front of an open one and take its item.
- Look at a window and a mirror in prep. The reflection effect should stay off. During a round, a saved selfie can appear after looking at a confirmed mirror. Check Kid Mode separately.
- Collect all required prep items, start a round and confirm the pause banner still blocks actions on lost tracking. Recover by slowly looking at the same floor or corner. In a breather, open **Shop → 3D Shop**, move through a marked doorway and return.
- Compare a long hall and a room that doubles back. Marked thresholds approximate same-floor rooms using the nearest door. Unseen partitions, glass, depth noise, and large jumps after tracking loss still need a physical check. Very crowded spots can remain hidden if none of the nearby placements fit.

## Verification

Android package `com.horror.party.p3`, ARM64, version code 50, 224,634,855 bytes. SHA-256 is `d010ffe9c039eeb305c2ec108909cb51a87194238305b060f38ca220604a0f12`. Both the private HTTPS download and the running host's current APK returned this file in full. The signing certificate matches v49.

Unity EditMode passed 1,297 tests with Android selected on native source `40f563ae`. The host TypeScript build passed. All 74 host checks passed across TV calibration, TV page, unified room scan, bag and gore LAN tests with the local Playwright module enabled. The Android player was built with the existing XR simulation metadata changes present. Real phone placement and sustained performance are unverified.
