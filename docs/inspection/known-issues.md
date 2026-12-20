---
visibility: public
title: Known issues
---
# Known issues

1. **Unity URP import and BuildP3 APK are license- and environment-gated:** Track B URP 14.0.12 configuration, AR world presenter, offering interactions, QR fallback, occlusion shader, HIVE spatial engine, bodycam darkness shader, ambient audio mixer, EditMode tests, and `build-p3.cmd` are committed on the separate native branch, but Unity 2022.3.62f3 batch execution is blocked locally on Unity Hub Personal/Pro license activation (no valid ULF/token in cache) plus Genie OS GPU/RAM headroom.
2. **Physical Android/Pixel two-phone verification is pending:** neither P2 nor P3 has recorded physical-device acceptance. Camera permissions, ARCore tracking (optional depth), markerless relocalization drift, portrait/landscape pixel-orientation alignment parity on device, background/resume, host-drop pause, and two-phone LAN play remain unverified on hardware.
3. **Public APK unchanged:** the public APK hosted on mominc.online has not been updated and does not reflect the unified LAN v2 or URP markerless v2 changes.
4. **GPU-backed A4 ML inference deferred:** CPU structural landmarks, real-room v1-to-v2 migration, and SIFT relocalization are CPU-verified, while GPU-backed Florence-2 and XFeat inference remain environment-gated on GPU headroom.
5. **Remaining gameplay defaults and support creatures:** round-three support creatures and several provisional design defaults (attack timing, reach, down time, deliveries, breathers, boundary radius, drift thresholds) remain open pending playtesting and owner sign-off.
6. **Spec-blocked items and remaining physical hooks:** about 280 source item IDs still lack effect text in the design masters, 20 legacy-reserved item IDs stay uncataloged to preserve prior module test invariants (all implemented in their modules), and CEO (`profession-61`) remains SPEC_BLOCKED pending owner tier-scaling confirmation. Live sandbox producers are now wired for spray/acid `damage-cause`, `mind-event`, `director-record`, `grapple`, `curse-grab`, and `shop-tx`; remaining physical-room producers (doors/vents, noise ping persistence, and device sensors) await native playtest integration. Non-Minotaur finale scenarios run as Content Lab slices rather than full multi-round loops.
7. **Separate working trees:** Track A (unified host, simulator, reconstruction, Content Lab) and Track B (native Unity URP client) live in separate branches and working trees; older dirty native files in the simulator checkout must not be conflated with the native URP branch.
8. **Private source access not configured:** outside reviewers cannot read private source through this portal today.
9. **Client-supplied damage amounts (all haunts):** `hit*` commands take a client `amount` (schema-bounded 1–200); there is no server-side damage cap yet.
10. **Older engines' hold leases:** Cerberus and older engines may still let a hold complete without heartbeats and allow concurrent channels; Troll and Demon fixed this, siblings not yet backported.
11. **Checkpoints carry secrets server-side:** role, whisper and riddle state stay server-private and must never reach an export, log or debug endpoint.
12. **Per-seat expiry in older engines:** only Demon implements batched `expireSeats`; other haunts still expire seats one at a time.
13. **Two-finger SIGN/REFUSE (Track B):** the latest press wins; untested on device.
14. **Pre-existing Fairy overlap EditMode failure:** fails at exactly 2.0 s under standalone NUnit; predates Wave 12.
15. **Demon whisper hidden in breathers (by design):** unanswered offers expire safely with no penalty.
16. **Demon whisper redirect:** a brief disconnect right before `skipBreather` can hand that round's whisper to the next connected seat; no private answer affects selection.
17. **All-seats expiry:** if every reservation expires (e.g. in PREP) the match is left with no players or host and new joins get `HAUNT_STARTED`; needs a lobby reset with a new `matchNonce`.
