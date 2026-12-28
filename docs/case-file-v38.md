# HAUNT Case File v38 · LAN playtest

Run **Start Haunt Case File.cmd** on the PC for Werewolf. Pass `scarecrow` to play Scarecrow. The launcher uses port 3100. Use [the PC console](http://localhost:3100/host) and install the printed v38 APK link on both Android phones. Join the PC over Wi-Fi as usual. The public download and default APK are unchanged.

## Align with the TV

1. In the lobby, tap **SCAN ROOM** on the lead phone. Finish the walked floor scan. Keep that phone connected.
2. Open **Set up TV alignment** from the PC console on the display connected to the PC. Choose full screen before measuring. Adjust the square until a ruler reads **22 cm** between its gold ticks, confirm and lock. The artwork must stay stationary.
3. On the scanning phone, tap **ROOM READY**. Begin an arm’s length away. Point at the entire crow and hold steady until the TV confirms registration.
4. On the other phone, tap **JOIN ROOM** and look at the crow. Use **Line up again** to replace a poor lock. If the target is hard to see, use the existing phone mark or doorway method.
5. Compare both phones against the same physical landmarks before playing. If the display moves, reset the picture, measure again and explicitly realign both phones. A rescan requires registration again. Changing the display cannot correct an existing phone lock automatically.

TV setup is optional. Both investigations still work without a display. Each player uses **CASE FILE** or **SHOP** in the two breaks. The deductions are authored reconstructions. No camera history or generative director is needed.

## Physical acceptance still required

- Record the phones, OS versions, TV, glare and viewing angles. Compare the same virtual point from both phones at 1, 3 and 5 m, straight on and at 30° and 50°. Aim for agreement within 10 cm at 3 m. Check at the far wall after walking away and back.
- Repeat after a display resize, an interrupted connection and a deliberate realignment. The ruler is the scale check. The tracker cannot independently verify a wrong measurement.
- Try a full game without TV setup, including a purchase, an answer, STOP/resume and a reconnect. Check frame pacing and heat with the camera running.

## Runtime and recovery

The pilot requests CUDA for one live monster at a time, with boss priority. Phones have baked animations during model startup, outages and puzzle breaks. The separate pilot launcher defaults to CUDA-required mode. Set `HAUNT_MOTIONBRICKS=0` to use the bank alone or `HAUNT_TV=0` to disable the TV endpoints. Explicitly setting `HAUNT_MOTIONBRICKS=1` permits CPU inference unless `HAUNT_REQUIRE_CUDA=1` is also set.

This PC uses MotionBricks in `D:\External Tools\motionbricks` and ONNX Runtime GPU 1.32. The signed NVIDIA CUDA 13 and cuDNN 9 libraries live in `%LOCALAPPDATA%\Haunt\cuda13`. Only the inference process adds that directory. To use another compatible runtime, set `HAUNT_CUDA_DIR` to its absolute DLL directory. No DLLs are bundled in Git or the APK.

From the host folder in PowerShell, rebuild and require live CUDA in the integration test.

```powershell
npm run build
$env:HAUNT_REQUIRE_CUDA = '1'
node --test test/motionbricks-bridge.test.mjs test/tv-calibration.test.mjs test/tv-page.test.mjs
```

The browser check uses Playwright. Set `HAUNT_PLAYWRIGHT_MODULE` and `HAUNT_CHROMIUM_EXECUTABLE` for an external installation. During a game, check [the motion status](http://localhost:3100/api/unified/motionbricks/status) for `ready`, `motionbricks-soma-fp16:cuda` and a rising frame count.

## Why one live stream

On this RTX 5070 Ti, a local Python driver requested 100 updates per actor count at a nominal 20 Hz. The times below include the pipe and pose generation. They exclude Wi-Fi, Unity rendering and camera tracking. The run included other development activity on the PC.

| Live actors | Median | 95th percentile | Slowest | Updates over 50 ms |
| --- | ---: | ---: | ---: | ---: |
| 1 | 3 ms | 78 ms | 227 ms | 9 |
| 3 | 13 ms | 249 ms | 479 ms | 18 |
| 6 | 27 ms | 437 ms | 663 ms | 27 |

Three and six actors crossed the 450 ms phone fallback threshold. One stayed below it in this run but still missed some 50 ms deadlines. Measure end-to-end pacing before increasing the cap. This test covers live skeletal poses only. It does not establish a limit on puzzle count or simultaneous room effects.
