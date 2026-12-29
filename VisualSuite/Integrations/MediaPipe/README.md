# Homuler MediaPipe hand input

This assembly activates with the Homuler MediaPipe Unity Plugin `com.github.homuler.mediapipe` 0.16.3 series. Add **Haunt > Visual Suite > MediaPipe Hand Input** next to `WizardActions` or assign the target explicitly.

Use the MediaPipe project's own camera image feed and Hand Landmarker task model. For live streaming, pass `adapter.ReceiveLiveResult` as the plugin's `HandLandmarkerOptions` result callback. For synchronous video detection, call `adapter.SubmitResult(result, timestampMilliseconds)` with the same timestamp passed to the detector. The adapter copies one hand's normalized landmarks before the callback returns, then submits the latest frame from Unity's `Update`. It ignores stale timestamps and drops superseded frames.

Use **Hand Index** to select a detection, **Image Rotation** to align the input to the rendered camera image, and **Mirror Display** to match a mirrored view. Leave rotation and mirror disabled when the detector already receives images in display orientation. Call `ResetStream()` when recreating a detector whose timestamps start over.

The adapter consumes the landmarker result. The host project supplies the model, native plugin binaries, camera frames, and capture permissions.
