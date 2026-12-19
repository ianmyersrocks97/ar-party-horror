---
visibility: public
title: Known issues
---
# Known issues

1. **Unity URP import and BuildP3 APK are environment-gated:** Track B URP 14.0.12 configuration, bodycam darkness shader, ambient audio mixer, and markerless spatial v2 C# code are committed on the separate native branch, but Unity 2022.3.62f3 asset import and `BuildP3` Android APK compilation have not run yet due to Genie OS GPU/RAM headroom constraints.
2. **Physical Android/Pixel two-phone verification is pending:** neither P2 nor P3 has recorded physical-device acceptance. Camera permissions, ARCore tracking (optional depth), markerless relocalization drift, portrait/landscape pixel-orientation alignment parity on device, background/resume, host-drop pause, and two-phone LAN play remain unverified on hardware.
3. **Public APK unchanged:** the public APK hosted on mominc.online has not been updated and does not reflect the unified LAN v2 or URP markerless v2 changes.
4. **GPU-backed A4 ML inference deferred:** CPU structural landmarks, real-room v1-to-v2 migration, and SIFT relocalization are CPU-verified, while GPU-backed Florence-2 and XFeat inference remain environment-gated on GPU headroom.
5. **Remaining gameplay defaults and support creatures:** round-three support creatures and several provisional design defaults (attack timing, reach, down time, deliveries, breathers, boundary radius, drift thresholds) remain open pending playtesting and owner sign-off.
6. **Spec-blocked items and missing external/physical hooks:** about 280 source item IDs still lack effect text in the design masters, 18 legacy-reserved IDs stay uncataloged to preserve prior module test invariants, and several Wave 4/Wave 5 item effects and profession passives export hooks awaiting external event producers (spray/acid damage causes, grapple/curse-grab producers, Director Q&A ledger feeds, mind-read/whisper consumers, doors/vents, noise ping persistence, and device sensors). Non-Minotaur finale scenarios run as Content Lab slices rather than full multi-round loops.
7. **Separate working trees:** Track A (unified host, simulator, reconstruction, Content Lab) and Track B (native Unity URP client) live in separate branches and working trees; older dirty native files in the simulator checkout must not be conflated with the native URP branch.
8. **Private source access not configured:** outside reviewers cannot read private source through this portal today.
