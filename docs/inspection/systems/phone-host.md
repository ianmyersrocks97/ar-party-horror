---
visibility: public
title: Phone and host
system_id: phone-host
---
# Phone and host

**Purpose:** the native Unity and AR Foundation product, with a TypeScript Socket.IO host. The browser runtime is a separate simulator.

**P2 state:** the Unity project was recovered on the native branch and an Android diagnostics APK was built. It provides camera and tracking diagnostics, origin/test markers, a boundary pause and host connection status.

**Interfaces:** Socket.IO remains the native contract. The Minotaur simulator also has a Socket.IO bridge to its existing authoritative game; no second simulation is introduced.

**Evidence:** the saved P2 checkpoint records successful Unity import, compile and APK build, host typecheck, and simulated transport checks. Those are build and automated results, not native device acceptance.

**Limitations:** the APK has not passed the physical-phone checklist. Anchors are session-only, and graph-to-room mapping and the native Minotaur gameplay adapter remain unfinished.

**Next:** physical Phase 0/1 verification, then a minimal native Minotaur interaction.
