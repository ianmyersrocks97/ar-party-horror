HAUNT ROOM RECONSTRUCTION
========================

Active app
----------
D:/AR-Party-Horror, existing master 4e9c21f plus local work.
Start Room Mapper.cmd starts the dedicated PC mapper at localhost:61469/map.
New application jobs use reconstruct.py with the explicit MapAnything Apache
checkpoint, default 12 sampled frames (configurable 4-48). The public APK is a
separate release. Current selection/exclusions and pinned source evidence:
gameplay-dev/reconstruction-overseer-20261117/license-audit.json.

The former room_scene.py / room-splat path depends on noncommercial MASt3R.
It is disabled for new app jobs. Historical code, saved maps and editor data
are retained for inspection; retaining them is not commercial clearance.
SLAM3R, AETHER-SLAM and pipelines with restricted or unclear dependencies are
skipped. VGGT's current custom agreement is not assumed to be Apache/MIT.

Historical room-splat path (disabled for new app jobs)
----------------------------------------------------
1. Reuse roomsplat's video frame extraction.
2. Recover cameras with installed MASt3R feature matching and sparse alignment.
3. Export mutually supported depth surfaces into scene.glb; reject inadequate
   coverage rather than declare a playable room.
4. Package cameras for the installed Brush trainer, then train Gaussian splats.
5. Reuse object segmentation, editing, spatial data and localization packaging.

These are distinct results: a splat is a view-dependent appearance model; a GLB
is a surface representation; shared phone localization is a separate runtime
path. A recognizable splat or successful export does not establish a complete
collision mesh, measured dimensions, or real-phone accuracy.

The Python environment is reconstruction/.venv. It reuses the existing
soup-p02-gpu Torch installation through a .pth file. Do not replace another
studio application's runtime or stop its GPU process to run a room job.
MapRunner sets UTF-8 for Python children. Use Python's -X utf8 option in a
PowerShell terminal for upstream Unicode progress messages.

Historical original upstream baseline (do not run for this sprint)
----------------------------------------------------------------
tools/upstream_room_baseline.py calls the installed original MASt3R demo's
get_reconstructed_scene and get_3D_model_from_scene directly. It uses the
demo's complete pair graph, 512-pixel inference, 300+300 optimization steps,
default confidence settings, and original point-cloud and mesh exporters.
It does not call Haunt's room_poses.py, room_mesh.py, Brush packaging, semantic
labels or game code. Extraction uses unmodified roomsplat extract code.

From D:/AR-Party-Horror, put this command on one line:

reconstruction/.venv/Scripts/python.exe -X utf8 -u reconstruction/tools/upstream_room_baseline.py --manifest gameplay-dev/room-usability-fix-20261117/candidate/manifest.json --output-dir gameplay-dev/room-baseline-takeover-20261117/upstream-clip1 --clip-index 0 --max-frames 24

Select a new output directory for each run. Source videos, the saved live room
and its edits are never replaced.

To resume a failed run, add --resume. The source hashes, selected frames,
upstream sources and parameters must still match the baseline record.
The wrapper restores SciPy's removed hierarchy.distance alias using the same
scipy.spatial.distance implementation; this compatibility adapter is recorded.
Use --images-dir D:/Repos/mast3r/assets/NLE_tower for the supplied example
control. --shared-intrinsics is the original demo's fixed-camera option;
--cache-dir reuses original matches for the same absolute source image paths.

The baseline records the source-video hash, exact sampled-frame hashes,
upstream source hashes and parameters in baseline.json. The 24-view sampling
is explicit; it is not a claim that all video frames were used. Inspect
upstream-pointcloud.glb and upstream-mesh.glb before comparing integration
results. This is a learned visual reconstruction at estimated scale.

Requirements: existing MASt3R checkpoint under ~/.cache/haunt/mast3r,
D:/Repos/mast3r with its dust3r submodule, Torch/CUDA, roomsplat and the upstream
demo dependencies (including gradio). No demo web server is launched and no
recording is uploaded to a cloud model.

Checks
------
From reconstruction:
  .venv/Scripts/python.exe -X utf8 -m unittest test_room_packaging test_room_mesh
  .venv/Scripts/python.exe -X utf8 test_room_intrinsics.py

The packaging check exercises a supported synthetic camera solve through real
mesh export, COLMAP binary writers, portable readers, and Brush camera inputs.
It does not qualify actual-room geometry or physical-phone tracking.

Current Apache baseline and room package
---------------------------------------
reconstruct.py reuses its existing local Apache checkpoint and DINOv2 source;
it never substitutes the similarly named research checkpoint or downloads new
encoder weights. It emits scene.glb, frames.json, cameras.json, and the new
room-package.json before publishing result.json. The package includes source
clip hashes, asset checksums, coordinate conventions and inverse transforms.
Collision/occlusion assets, scale confidence and live AR alignment remain null.
Empty semantic arrays mean no semantic extraction has been qualified on this
path. Peak CUDA allocation/reservation measures this Python process only.
Passing an encoded public Desk example was a runtime check, not proof of room
coverage. Actual-room diagnostics and physical-phone qualification are distinct.

Focused checks, from reconstruction:
  .venv/Scripts/python.exe -X utf8 -m unittest test_room_package

Host policy check, after compiling host/.room-mapper/dist:
  node --test host/test/reconstruction-license-policy.test.mjs

Reproducible benchmark
----------------------
From the app root, use the existing Python environment:
  reconstruction/.venv/Scripts/python.exe -X utf8 reconstruction/tools/benchmark_room.py --manifest PATH/manifest.json --output-dir PATH/new-benchmark --max-frames 12

Read an existing completed result without executing its backend:
  reconstruction/.venv/Scripts/python.exe -X utf8 reconstruction/tools/benchmark_room.py --analyze-dir PATH/existing-output --output-dir PATH/new-analysis

Output directories must be NEW and analysis output must stay outside its input
room. Run mode snapshots the manifest, hashes original videos, invokes only the
Apache script, retains stdout/stderr and emits benchmark.json on failure or
success. Reconstruction assets are inside the benchmark's reconstruction/
subdirectory. Failed/timeout/malformed runs exit nonzero. Analysis validates
actual GLB data, view identities/matrices, scene-node transforms and frame
references. Components measure per-mesh face adjacency without spatial welding;
they are not room coverage. A benchmark success is execution/metadata integrity,
never metric alignment, collision readiness or physical AR qualification.

Focused check, from reconstruction:
  .venv/Scripts/python.exe -X utf8 -m unittest test_benchmark_room
