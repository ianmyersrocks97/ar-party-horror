---
visibility: public
title: Phone and host
system_id: phone-host
---
# Phone and host

The LAN host and the native Android client are developed in separate working trees. The current phone changes are staged source. The public APK has not been updated for this work.

## LAN host and console

- The Socket.IO host advertises on the local network and supports up to eight clients by default. The desktop console lists [16 haunts](haunts-finales.md) and 11 game types. Only the active host can switch them, and only in the lobby.
- The console shows a floor plan, boundaries, landmarks, public encounter progress and recent events. It provides match controls, a room inspector and an emergency stop. ALL-STOP also reaches active host parties and mapping jobs. Only the active host can resume play.
- RoomPackage v2 carries the map, landmarks and shared coordinate frame. Revision checks prevent overwriting newer package or landmark edits. The package upload limit is 2 MB. Inbound gameplay frames have a separate 4 KB limit.
- On a single-level Wave 13 map the host checks the player’s footprint against floor anchors, so holding the phone above the floor still works. Multi-level maps retain three-dimensional checks. The host derives movement, physical sidesteps and stillness from pose samples and sends boundary warnings.

## Staged phone behavior

The native project uses Unity 2022.3.62f3, Universal Render Pipeline 14.0.12, AR Foundation 5.2 and ARCore with optional depth. It includes room scanning and alignment, pose smoothing, landmark editing, occlusion, low-light rendering, ambient audio and touch controls alongside movement.

Players can discover a host, enter its address manually or scan a QR code. Pairing a room from a joined lobby preserves the seat. A room change invalidates the old frame before the replacement finishes loading. Automatic tracking recovery checks that the host, room and seat still match. The host decides whether a seat is still reserved under the [rejoin rules](haunt-runtime.md).

Wave 13 selects the matching display and controls for each snapshot. With room tracking configured, gameplay input and outgoing poses require valid localization in the current frame. Hulking Brute and Speak the Name request stationary samples at intervals of 250 milliseconds or less. Objective prompts, breather controls and safety notices use separate screen areas. A host pause preserves a held action. If the player lets go during the pause, the phone can cancel it when play resumes.

## Verification boundary

Host tests cover discovery, controls, map revisions, room coordinates and connected play. CPU checks cover room migration, landmark extraction and relocalization. Replaying campaign frames through compiled phone code checks parsing and action selection. These checks leave camera permissions, tracking drift, display orientation, input placement, background recovery and two-phone LAN play for an Android build and physical verification.

See the [next work item](../NEXT_WORK_ITEM.md) for build and hardware checks.
