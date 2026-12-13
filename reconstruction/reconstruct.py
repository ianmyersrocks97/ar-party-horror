"""Reconstruction pipeline for AR-Party-Horror using map-anything-apache."""

import argparse, json, os, sys, time
from pathlib import Path

from unittest.mock import patch
from video_frames import sample_videos
from room_package import build_room_package, write_room_package


def room_materials(document):
    # Captured walls are thin surfaces; preserve their recorded colors from either side.
    document['materials'] = [{
        'name': 'Captured room surfaces', 'doubleSided': True,
        'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 1},
        'extensions': {'KHR_materials_unlit': {}},
    }]
    document.setdefault('extensionsUsed', []).append('KHR_materials_unlit')
    for mesh in document.get('meshes', []):
        for primitive in mesh['primitives']:
            primitive['material'] = 0


def main():
    parser = argparse.ArgumentParser(description="AR Party Horror reconstruction pipeline")
    parser.add_argument("--manifest", required=True, help="Path to JSON manifest")
    parser.add_argument("--output-dir", required=True, help="Output directory")
    parser.add_argument("--checkpoint", default="C:/Users/ianmy/.cache/haunt/map-anything-apache", help="Checkpoint dir")
    parser.add_argument("--encoder-source", default="C:/Users/ianmy/.cache/haunt/dinov2-source", help="Encoder source dir")
    parser.add_argument("--max-frames", type=int, default=48, help="Total sampled frames across clips (4-48)")
    parser.add_argument("--device", choices=["cuda", "cpu"], default="cuda", help="Inference device")
    args = parser.parse_args()

    # ── Load and validate manifest ────────────────────────────────────
    manifest_path = Path(args.manifest)
    if not manifest_path.exists():
        print(f"ERROR: Manifest not found: {manifest_path}", file=sys.stderr)
        sys.exit(1)
    with open(manifest_path) as f:
        manifest = json.load(f)

    # --- REAL validation BEFORE model/torch heavy imports ---
    if not isinstance(manifest, dict):
        print("ERROR: manifest must be a dict", file=sys.stderr)
        sys.exit(1)
    jobId = manifest.get("jobId")
    setId = manifest.get("setId")
    revision = manifest.get("revision")
    clips = manifest.get("clips", [])
    if not isinstance(clips, list) or not 1 <= len(clips) <= 3 or any(not isinstance(c, dict) for c in clips):
        raise ValueError("clips must contain 1-3 clip objects")

    # jobId and setId must be non-empty strings
    if not isinstance(jobId, str) or not jobId.strip():
        print("ERROR: jobId must be a non-empty string", file=sys.stderr)
        sys.exit(1)
    if not isinstance(setId, str) or not setId.strip():
        print("ERROR: setId must be a non-empty string", file=sys.stderr)
        sys.exit(1)

    # revision must be a positive int (reject bool)
    if not isinstance(revision, int) or isinstance(revision, bool) or revision <= 0:
        print("ERROR: revision must be a positive integer", file=sys.stderr)
        sys.exit(1)

    # clips: each clip must have unique non-empty string clipId and absolute existing filePath
    clip_ids = set()
    for clip in clips:
        clipId = clip.get("clipId")
        filePath = clip.get("filePath")
        if not isinstance(clipId, str) or not clipId.strip():
            print("ERROR: each clip clipId must be a non-empty string", file=sys.stderr)
            sys.exit(1)
        if not isinstance(filePath, str) or not filePath.strip():
            print("ERROR: each clip filePath must be a non-empty string", file=sys.stderr)
            sys.exit(1)
        if clipId in clip_ids:
            print(f"ERROR: duplicate clipId: {clipId}", file=sys.stderr)
            sys.exit(1)
        clip_ids.add(clipId)
        p = Path(filePath)
        if not p.is_absolute() or not p.is_file() or not p.stat().st_size:
            print(f"ERROR: clip filePath does not exist: {filePath}", file=sys.stderr)
            sys.exit(1)

    # Keep room tours dense enough for overlap, with a bounded GPU workload.
    max_frames = args.max_frames
    if not (4 <= max_frames <= 48):
        print(f"ERROR: --max-frames must be 4-48 inclusive, got {max_frames}", file=sys.stderr)
        sys.exit(1)
    if max_frames < 2 * len(clips):
        print(f"ERROR: --max-frames ({max_frames}) must be >= 2*clips ({2*len(clips)})", file=sys.stderr)
        sys.exit(1)

    # Required files must exist: checkpoint/config.json, model.safetensors, encoder/hubconf.py
    checkpoint_path = Path(args.checkpoint)
    if not checkpoint_path.is_dir():
        print(f"ERROR: Checkpoint dir not found: {checkpoint_path}", file=sys.stderr)
        sys.exit(1)
    if not (checkpoint_path / "config.json").is_file():
        print(f"ERROR: Required file missing: checkpoint/config.json", file=sys.stderr)
        sys.exit(1)
    if not (checkpoint_path / "model.safetensors").is_file():
        print(f"ERROR: Required file missing: checkpoint/model.safetensors", file=sys.stderr)
        sys.exit(1)
    encoder_path = Path(args.encoder_source).resolve()
    encoder_hubconf = encoder_path / "hubconf.py"
    if not encoder_hubconf.is_file():
        print(f"ERROR: Required file missing: encoder-source/hubconf.py", file=sys.stderr)
        sys.exit(1)

    # Output directory MUST be fresh or empty; reject nonempty/symlink, never overwrite existing user files
    output_path = Path(args.output_dir).absolute()
    if output_path.is_symlink() or (output_path.exists() and (not output_path.is_dir() or any(output_path.iterdir()))):
        print(f"ERROR: Output directory must be fresh or empty, got non-empty: {output_path}", file=sys.stderr)
        sys.exit(1)

    # ── Save ORIGINAL torch.hub.load BEFORE patch ──────────────────────

    # ── Validate and load video frames ────────────────────────────────
    # sample_videos BEFORE model load (fail corrupt clip cheap)
    if not output_path.exists():
        output_path.mkdir(parents=True, exist_ok=True)
    main.owned_output = output_path
    started = time.monotonic()
    print(json.dumps({"stage": "sampling"}), flush=True)

    probe = sample_videos(clips, output_path, max_frames)
    # Validate probe is non-empty
    if not probe:
        print("ERROR: sample_videos returned no probes", file=sys.stderr)
        sys.exit(1)

    import numpy as np
    import torch
    from PIL import Image
    from mapanything.models import MapAnything
    from mapanything.utils.image import load_images
    from mapanything.utils.geometry import depthmap_to_world_frame
    from mapanything.utils.viz import predictions_to_glb

    if args.device == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("CUDA is not available")
    original_torch_hub_load = torch.hub.load
    views = load_images([f["image"] for f in probe])

    # ── Load model ────────────────────────────────────────────────────
    print(json.dumps({"stage": "loading"}), flush=True)

    # scoped torch.hub.load wrapper: only DINOv2/pretrainedFalse/sourceLocal, no autodownload
    def local_encoder(repo, name, *args, **kwargs):
        if repo != "facebookresearch/dinov2" or kwargs.get("pretrained") is not False:
            raise RuntimeError("Unexpected encoder source or weights request")
        for k in ["source", "force_reload", "skip_validation", "trust_repo"]:
            kwargs.pop(k, None)
        # Call ORIGINAL torch.hub.load (not the patched one) with source='local'
        return original_torch_hub_load(str(encoder_path), name, source="local", *args, **kwargs)

    with patch("torch.hub.load", local_encoder):
        model = MapAnything.from_pretrained(str(checkpoint_path), local_files_only=True).to(args.device).eval()
    print(json.dumps({"stage": "inference"}), flush=True)

    # ── Inference under torch.inference_mode ──────────────────────────
    # Only call CUDA methods if device is cuda and available; clear error otherwise
    if args.device == "cuda" and not torch.cuda.is_available():
        print("ERROR: --device=cuda but CUDA is not available", file=sys.stderr)
        sys.exit(1)

    if args.device == "cuda":
        torch.cuda.reset_peak_memory_stats()
    with torch.inference_mode():
        outputs = model.infer(views, memory_efficient_inference=True, minibatch_size=1, use_amp=args.device == "cuda", amp_dtype="bf16", apply_mask=True, mask_edges=True)
    if len(outputs) != len(probe):
        raise ValueError("Model output count does not match selected frames")
    print(json.dumps({"stage": "export"}), flush=True)

    # ── Process outputs ───────────────────────────────────────────────
    world, images, masks, cameras = [], [], [], []
    for i, p in enumerate(outputs):
        # depth_z .float() before .cpu().numpy(); no bfloat16 NumPy error
        depth_z = p["depth_z"][0].squeeze(-1)
        points, valid = depthmap_to_world_frame(depth_z, p["intrinsics"][0], p["camera_poses"][0])
        points = points.float().cpu().numpy()

        # mask: use actual conf tensor, not invented mask.mean
        mask_tensor = p["mask"][0].squeeze(-1)
        mask = mask_tensor.cpu().numpy().astype(bool) & valid.cpu().numpy() & np.isfinite(points).all(axis=-1)

        if not mask.any() or (masks and mask.shape != masks[0].shape):
            raise ValueError(f"View {i}: empty mask or incompatible image dimensions")

        world.append(points)
        images.append(p["img_no_norm"][0].float().cpu().numpy())
        masks.append(mask)

        # conf: save actual p['conf'][0] tensor, not mask.mean (which is validPixelFraction)
        if "conf" not in p:
            raise ValueError(f"View {i}: model confidence is missing")

        c2w = p["camera_poses"][0].float().cpu().numpy()
        # cameras.json: worldToGlb @ c2w, NEVER c2w @ worldToGlb
        worldToGlb = np.diag([1, -1, -1, 1])
        cameraToGlbOpenCV = worldToGlb @ c2w  # correct order

        cameras.append({
            "cameraToWorldOpenCV": c2w.tolist(),
            "cameraToGlbOpenCV": cameraToGlbOpenCV.tolist(),
            "intrinsics": p["intrinsics"][0].float().cpu().numpy().tolist(),
            "validPixelFraction": float(mask.mean()),  # maskmean only validPixelFraction
            "clipId": probe[i]["clipId"],
            "viewIndex": i,
            "imageWidth": int(mask.shape[1]),
            "imageHeight": int(mask.shape[0]),
        })

    # ── Build scene.glb ───────────────────────────────────────────────
    scene = predictions_to_glb({"world_points": np.stack(world), "images": np.stack(images), "final_masks": np.stack(masks)}, as_mesh=True)
    assert all(np.isfinite(g.vertices).all() for g in scene.geometry.values())
    vertices = sum(len(g.vertices) for g in scene.geometry.values())
    faces = sum(len(g.faces) for g in scene.geometry.values())
    assert vertices > 0 and faces > 0, "No geometry produced"
    scene.export(output_path / "scene.glb", tree_postprocessor=room_materials)

    # ── Save per-view npz and frames.json ─────────────────────────────
    frames_data = []
    view_dir = output_path / "views"
    view_dir.mkdir()
    for i, p_entry in enumerate(probe):
        depth_z_np = outputs[i]["depth_z"][0].squeeze(-1).float().cpu().numpy()
        # per-view numeric archive: views/view0000.npz (relative PNG path, numeric npz)
        img_path = Path(p_entry["image"])
        rel_png = img_path.relative_to(output_path).as_posix()

        # conf per view: use actual p['conf'][0] from outputs, fallback to mask mean
        view_conf = outputs[i]["conf"][0].squeeze(-1).float().cpu().numpy()
        if not np.isfinite(view_conf).all():
            raise ValueError(f"View {i}: nonfinite confidence")
        rgb = outputs[i]["img_no_norm"][0].float().cpu().numpy()
        if rgb.ndim == 3 and rgb.shape[0] == 3:
            rgb = rgb.transpose(1, 2, 0)
        if rgb.shape != (*masks[i].shape, 3):
            raise ValueError(f"View {i}: image/depth dimensions differ")
        image_name = f"views/view{i:04d}.png"
        numeric_name = f"views/view{i:04d}.npz"
        Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(output_path / image_name)
        np.savez_compressed(output_path / numeric_name,
                            depth_z=depth_z_np.astype(np.float32),
                            mask=masks[i].astype(np.float32),
                            conf=view_conf.astype(np.float32),
                            pose=np.asarray(cameras[i]["cameraToWorldOpenCV"], dtype=np.float32),
                            intrinsics=np.asarray(cameras[i]["intrinsics"], dtype=np.float32))

        frames_data.append({
            "clipId": p_entry["clipId"],
            "frameIndex": p_entry["frameIndex"],
            "timestampSeconds": float(p_entry["timestampSeconds"]),
            "sourceImage": rel_png,
            "image": image_name,
            "numeric": numeric_name,
            "rotationDegreesCCW": p_entry["rotationDegreesCCW"],
            "imageWidth": cameras[i]["imageWidth"],
            "imageHeight": cameras[i]["imageHeight"],
            "viewIndex": i
        })

    # ── Save frames.json and cameras.json ─────────────────────────────
    with open(output_path / "frames.json", "w") as f:
        json.dump(frames_data, f, indent=2)
    with open(output_path / "cameras.json", "w") as f:
        json.dump({"convention": "OpenCV camera to world; intrinsics match processed view images", "worldToGlb": worldToGlb.tolist(), "views": cameras}, f, indent=2, allow_nan=False)

    # ── Build and write room-package.json (additive, before result.json) ─────
    package = build_room_package(
        job_id=jobId,
        set_id=setId,
        revision=revision,
        clips=clips,
        output_dir=output_path,
        world_to_glb=worldToGlb.tolist(),
        inverse_world_to_glb=None,
    )
    write_room_package(package, output_path)

    # ── Write result.json LAST atomically (now with roomPackage reference) ─────
    result = {
        "status": "reconstruction_preview",
        "jobId": jobId,
        "setId": setId,
        "revision": revision,
        "backend": "mapanything-apache",
        "frameCount": len(outputs),
        "clipCount": len(clips),
        "vertexCount": vertices,
        "faceCount": faces,
        "measurements": {
            "elapsedSeconds": round(time.monotonic() - started, 2),
            "peakCudaAllocatedBytes": torch.cuda.max_memory_allocated() if args.device == "cuda" else None,
            "peakCudaReservedBytes": torch.cuda.max_memory_reserved() if args.device == "cuda" else None,
            "gpuMemoryScope": "This Python process, including model; excludes other applications",
        },
        "artifacts": {
            "scene": "scene.glb",
            "frames": "frames.json",
            "cameras": "cameras.json",
            "roomPackage": "room-package.json"
        },
        "warnings": [
            "AI-estimated geometry; scale/coverage not calibrated",
            "Physical localization not connected"
        ]
    }
    tmp = output_path / ".result.json.tmp"
    with open(tmp, "w") as f:
        json.dump(result, f, indent=2)
    os.replace(str(tmp), str(output_path / "result.json"))

    # Progress JSON stages (not capability tokens)
    elapsed = round(time.monotonic() - started, 2)
    print(json.dumps({"stage": "complete", "frameCount": len(outputs), "vertexCount": vertices, "faceCount": faces, "elapsedSeconds": elapsed}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        owned_output = getattr(main, "owned_output", None)
        if owned_output is not None:
            (owned_output / "error.json").write_text(json.dumps({"error": str(exc)}), encoding="utf-8")
        print(f"Reconstruction failed: {exc}", file=sys.stderr)
        sys.exit(1)
