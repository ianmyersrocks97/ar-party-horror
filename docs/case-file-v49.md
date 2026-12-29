# HAUNT Case File v49 · creature motion

Install the [v49 Android build](../builds/android/haunt-p3-v49.apk) over the previous P3 dev build. Launch [Case File](../Start%20Haunt%20Case%20File.cmd) on the Windows host and join from the same network. The local host offers the current APK at `/downloads/haunt-p3.apk` and the versioned copy at `/downloads/haunt-p3-v49.apk` after restart. Private builds stay on the host.

## Interaction pass

Six fitted rigs bring the 48 unique sculpts to 38 skeletal and ten procedural forms. The 54 presentation keys include alternate looks. The new Pack Stalker, Tomb Hound, Cerberus and bat have their own anatomy. Lamp and Moult use fitted 23-joint skeletons. The client applies reaction cues to the existing presenter, preserves authored stillness and pause, and leaves host command resolution and tracking anchors intact. Support and boss IDs use the same response path. Retain both live MotionBricks and offline poses.

In the Troll OS Sandbox, open F7 → Gore physics. **Monsters & NPCs** keeps combat local. For two-way practice effects, choose **Spawn dummy**, enter the console pairing code and choose **Pair**. The host and the browser must be on the same PC. Only a live round opens the bridge. STOP, Kid Mode and pause still close it. **Clear & stop** or **Monsters & NPCs** disconnects the practice relay.

## Verification

The Android-target Unity EditMode suite passed 1,278 tests on native source `e467e06b`. The APK is an ARM64 development build from that checkout with pre-existing XR metadata changes. Its package name is `com.horror.party.p3`, version code 49. SHA-256 is `0c3a68f99b9131c678a5d1a45e908ef98db49a6f1bbce2867fb90e565e9d9b60`.

Run the TypeScript build in `host`, then `node --test test/gore-lan.test.mjs test/tv-page.test.mjs`. For the combined browser and round test, set `HAUNT_PLAYWRIGHT_MODULE` to the local pinned Playwright module and `HAUNT_WORLD` to the built WorldTree.local.html file, then run `node test/gore-sandbox.e2e.mjs`. It uses test seats on its own port and does not join an active game.

Phone tracking, extended thermal performance and a manual round through every interaction remain unverified.
