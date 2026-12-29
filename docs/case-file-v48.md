# HAUNT Case File v48 · Android pilot

## Run it

Install [the v48 APK](../builds/android/haunt-p3-v48.apk) over v47 and start [Case File](../Start%20Haunt%20Case%20File.cmd). The launcher prints the LAN URL. On a clean host checkout build the host first with `npm run build` in `host` and put the APK in `builds/android`. APKs stay local. Use the same Wi-Fi for the PC and phones.

The optional desktop room moved into the Troll OS sandbox on 29 Dec. Open `http://127.0.0.1:8765/?sandbox=1` in Chrome on the host PC, press **F7**, open **Gore physics** and choose **Spawn dummy**. Under **Pair with HAUNT**, enter the code from the host console and select **Pair**. It also works independently. Turn on **Grab** to pull a limb or drag over the floor, and use **Slice**, **Fracture** or **Carve** on the dummy and the block. **Clear & stop** ends it.

## Anchor the shop without a ruler

In the lobby, finish **Scan Room** on the lead phone. On the host PC open [TV setup](http://localhost:3100/tv) on the final display. Pick one method.

* **Wallet card** works even on a mirrored display. Hold a standard gift card against the picture. Adjust the slider until the card fits just inside the small gold outline, then take the card away. The arrows fine-tune the slider. No camera reads the card.
* **Screen size** uses the viewable diagonal in inches. Choose **Full screen** on the actual display and enter that number. For example, [a 21.5-inch preset](http://localhost:3100/tv?inches=21.5) fills the field. Use a card if the image is cropped, stretched, mirrored or letterboxed.

Confirm the scale and choose **Lock picture**. Tap **Room Ready** on the lead phone and aim at all four edges of the crow from about an arm’s length. Keep the window stationary. In a break choose **Shop → 3D Shop**. If the display moves, reset and repeat in the lobby.

The card outline uses the [ISO ID-1 nominal dimensions](https://www.iso.org/obp/ui?_escaped_fragment_=iso%3Astd%3Aiso-iec%3A7810%3Aed-3%3Av1%3Aen). Both methods keep the existing 22 cm marker. A wrong diagonal or card size can still shift the shop in AR.

## What should be visible

Trollie is the tutorial supervisor. Only the animated face in the tutorial header is character art. The camera, equipment, rooms, monsters and impact room keep full materials and lighting. The v47 gear keeps its worn surfaces and bright identifying paint. The separate Troll OS world retains its own visual settings.

* The AR camera requests room light estimates, with spherical harmonics weighted at 15% and an optional reflection probe. The bodycam pass combines depth-based relighting, flashlight shadow reception, darkening, vignette and grain. Movement lifts the visibility floor. A missing depth frame should leave a usable camera image.
* One offset flashlight uses a 1024² monster shadow map, 50° cone and 0.17–8 m range. Secondary lights have no maps. Existing contact shadows remain. The physical phone LED stays off.
* Impacts use a 50-decal ring, bounded spray and four reusable jointed limb pairs. EzySlice cuts a closed proxy once. The effect follows a supported bone on a confirmed kill. Live character skins remain intact. A missing enemy identifier or unsupported rig can limit the effect.
* The desktop uses Three.js r187, Rapier, three-pinata, three-bvh-csg and three-fluid-fx. The 15-part dummy and static block are the supported targets. Fractures make 12 pieces with at most 60 active. The floor uses bounded trails. Arbitrary imported characters need their own rig and closed geometry.

## Local event pairing

The lead phone can send effects to one authenticated desktop on loopback. The desktop can send effects back. The host never grants the desktop a player seat. Each event is wrapped in a short-lived round token and validated at the host, with a maximum of six per second per socket. STOP, pause, Kid Mode and non-playing phases close the window. No backlog is replayed. Set `HAUNT_GORE=0` before launching to disable pairing. The launcher generates a fresh pairing code by default.

Example recorded from the Unity serializer, in right-handed room metres with Y up.

```json
{"event":"gore_trigger","type":"tear","source":"haunt_ar","position":[0,1,0],"normal":[0,1,0],"force":10}
```

## Build and checks

* Android source `85cfd247`, Unity 2022.3.62f3, URP 14, AR Foundation 5.2. The source APK has a dirty suffix from existing XR simulation metadata. The output package is `com.horror.party.p3`, version code 48. Its signing certificate matches v47. The host download matched SHA-256 `BA99599498017315B49C99CF70060EA3E4A7FD78FD840F77E39C7365A56D1DDE`. Both v47 and v48 download routes worked.
* Desktop room as tested for v48: commit `69ef6592`, since retired. The offline HTML is a local build. 1,264 Unity EditMode, 455 host and 27 desktop tests passed. The cross-app test used the Unity event fixture on a simulated lead connection, the real host and the built desktop room in Chrome. A desktop impact came back to the phone socket.
* At 1280 × 720, Chrome averaged 60.0 FPS at rest and 57.4 FPS for 600 animation frames with ten fracture/reset cycles. P95 was 16.8 ms in that run. Separate whole-GPU samples ranged from 1,149 to 1,579 MiB including other apps. These samples cannot prove a hard 3 GiB ceiling or sustained 60 FPS.
* The Unity 6 Render Graph path had a C# compile check only. The installed Unity 6 editor lacks Android support. AR Foundation 6.3 migration, iOS, live hand tracking and phone profiling remain unverified.

## Phone acceptance

Run a lit-room scan, then view a monster against a wall, doorway and table. Move the flashlight and pass a hand in front. Check shadow alignment, corner splatter, the walking visibility floor and gear color. Try tracking loss, STOP, a break and Kid Mode. Verify the tutorial face stays out of ordinary play.

For a ten-minute sample, cold-launch with boolean Android extra `HAUNT_FRAME_AUDIT` or set the matching integer PlayerPref to 1. Accumulate 600 tracked seconds. Check local `[HAUNT_FRAME_AUDIT]` output for p50/p95/p99, long frames and peak thermal status. Confirm GPU pass count in a device capture.

## Captures

[Desktop room](case-file-v48-room.png) · [Editor depth and light fixture](case-file-v48-relight.png) · [Minotaur shadow map](case-file-v48-shadow.png) · [Decal projection fixture](case-file-v48-blood.png)

The editor fixtures use synthetic surfaces. None of these frames is an AR camera capture.
