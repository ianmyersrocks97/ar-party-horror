"""Recover one room frame from actual MASt3R feature correspondences."""
import gc
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def original_intrinsics(intrinsic, original_size, processed_size, resize_size=512):
    """Undo DUSt3R's resize and center crop, including its rounded dimensions."""
    width, height = original_size
    pw, ph = processed_size
    scale = resize_size / max(width, height)
    rw, rh = round(width * scale), round(height * scale)
    sx, sy = rw / width, rh / height
    crop_x, crop_y = rw // 2 - pw / 2, rh // 2 - ph / 2
    result = np.array(intrinsic, dtype=np.float64, copy=True)
    result[0] /= sx
    result[1] /= sy
    result[0, 2] += crop_x / sx
    result[1, 2] += crop_y / sy
    return result


def run_room_poses(images_dir, output, mast3r_dir, checkpoint, max_frames=64, device='cuda', image_size=512, allow_noncommercial=False):
    if not allow_noncommercial:
        raise PermissionError(
            'MASt3R pose recovery is blocked by commercial license policy (CC-BY-NC-SA 4.0); '
            'use mapanything-apache or COLMAP.'
        )
    for source in (mast3r_dir, mast3r_dir / 'dust3r'):
        if str(source) not in sys.path:
            sys.path.insert(0, str(source))
    import torch
    from scipy.spatial.transform import Rotation
    from mast3r.model import AsymmetricMASt3R
    from mast3r.cloud_opt.sparse_ga import (
        convert_dust3r_pairs_naming, forward_mast3r, sparse_global_alignment,
    )
    from dust3r.utils.image import load_images
    from dust3r.image_pairs import make_pairs
    from roomsplat.pipeline.poses import _write_cameras_bin, _write_images_bin, _write_points3d_bin

    paths = sorted(images_dir.glob('*.jpg'))
    if len(paths) < 4 or not 4 <= max_frames <= 96:
        raise ValueError('A room needs at least four overlapping views.')
    if len(paths) > max_frames:
        paths = [paths[i] for i in np.linspace(0, len(paths) - 1, max_frames, dtype=int)]
    names = [str(p) for p in paths]
    images = load_images(names, size=image_size, verbose=False)
    pairs = make_pairs(images, scene_graph='logwin-3', prefilter=None, symmetrize=True)
    pairs = convert_dust3r_pairs_naming(names, pairs)
    cache = output / 'matching-cache'
    cache.mkdir(exist_ok=True)
    print(json.dumps({'stage': 'matching_room_features', 'views': len(paths), 'pairs': len(pairs)}), flush=True)
    model = AsymmetricMASt3R.from_pretrained(str(checkpoint)).eval()
    try:
        model = model.to(device)
        forward_mast3r(pairs, model, str(cache), device=device)
    except torch.cuda.OutOfMemoryError:
        # Keep the same vision model and completed pair cache; never stop another studio app.
        print(json.dumps({'stage': 'matching_room_features_cpu', 'reason': 'GPU memory is occupied by other applications'}), flush=True)
        model = model.to('cpu')
        gc.collect()
        torch.cuda.empty_cache()
        torch.set_num_threads(min(8, torch.get_num_threads()))
        forward_mast3r(pairs, model, str(cache), device='cpu')
    del model
    gc.collect()
    torch.cuda.empty_cache()

    # Upstream MASt3R refines matching descriptors in 2D and 3D. The old path
    # discarded descriptors and used only DUSt3R's dense point-cloud alignment.
    print(json.dumps({'stage': 'refining_matched_room_cameras'}), flush=True)
    scene = sparse_global_alignment(names, pairs, str(cache), None, device=device, kinematic_mode='mst',
        lr1=.07, niter1=300, lr2=.01, niter2=300, matching_conf_thr=5.,
        shared_intrinsics=False, opt_depth=True)
    poses = scene.get_im_poses().detach().cpu().numpy()
    intrinsic = scene.intrinsics.detach().cpu().numpy()
    points, depths, confidences = scene.get_dense_pts3d(clean_depth=True)
    rgb = [np.asarray(im).copy() for im in scene.imgs]
    world = [p.detach().cpu().numpy().reshape(*im.shape[:2], 3) for p, im in zip(points, rgb)]
    conf = [c.detach().cpu().numpy().reshape(im.shape[:2]) for c, im in zip(confidences, rgb)]
    valid = [(c >= 2.) & np.isfinite(p).all(axis=-1) for c, p in zip(conf, world)]
    numeric = output / 'pose-data'
    numeric.mkdir(exist_ok=True)
    for i, (p, im, c, mask, pose, k) in enumerate(zip(world, rgb, conf, valid, poses, intrinsic)):
        np.savez_compressed(numeric / f'view{i:04d}.npz', world=p, rgb=im.astype(np.float16),
            confidence=c, mask=mask, cameraToWorld=pose, intrinsics=k, source=paths[i].name)
    del scene, points, depths, confidences
    gc.collect()
    torch.cuda.empty_cache()

    return write_room_geometry(output, paths, world, rgb, valid, poses, intrinsic,
                               image_size, len(list(images_dir.glob('*.jpg'))))


def write_room_geometry(output, paths, world, rgb, valid, poses, intrinsic,
                        image_size=512, available_frames=None):
    """Package recovered numeric views; permits export repair without GPU inference."""

    from scipy.spatial.transform import Rotation
    from roomsplat.pipeline.poses import _write_cameras_bin, _write_images_bin, _write_points3d_bin
    from room_mesh import export_room_mesh, RoomGeometryError
    quality = export_room_mesh(output / 'scene.glb', world, rgb, valid, list(poses), list(intrinsic))
    (output / 'geometry-quality.json').write_text(json.dumps(quality, indent=2))
    print(json.dumps({'stage': 'multiview_room_geometry', **quality}), flush=True)
    if quality['supportedCount'] < 5000 or quality['imageSupportedFraction'] < .30 or quality['supportedViewFraction'] < .70:
        raise RoomGeometryError('The videos did not establish enough consistent room geometry. Use a tracked depth scan for the game.')

    cameras, registered = {}, {}
    for i, (path, im, pose, k) in enumerate(zip(paths, rgb, poses, intrinsic), 1):
        with Image.open(path) as source:
            original_size = source.size
        original = original_intrinsics(k, original_size, im.shape[1::-1], image_size)
        cameras[i] = dict(model_id=1, width=original_size[0], height=original_size[1],
            params=[float(original[0, 0]), float(original[1, 1]), float(original[0, 2]), float(original[1, 2])])
        w2c = np.linalg.inv(pose)
        q = Rotation.from_matrix(w2c[:3, :3]).as_quat()
        registered[i] = dict(qw=float(q[3]), qx=float(q[0]), qy=float(q[1]), qz=float(q[2]),
            tx=float(w2c[0, 3]), ty=float(w2c[1, 3]), tz=float(w2c[2, 3]), camera_id=i, name=path.name)
    import trimesh
    mesh = trimesh.load(output / 'scene.glb', force='scene', skip_materials=True).to_geometry()
    xyz = np.asarray(mesh.vertices) * np.array([1, -1, -1])
    colors = np.asarray(mesh.visual.vertex_colors)[:, :3]
    selected = np.linspace(0, len(xyz) - 1, min(50000, len(xyz)), dtype=int)
    sparse_points = {i + 1: dict(x=float(xyz[j, 0]), y=float(xyz[j, 1]), z=float(xyz[j, 2]),
        r=int(colors[j, 0]), g=int(colors[j, 1]), b=int(colors[j, 2]), error=0., track=[])
        for i, j in enumerate(selected)}
    sparse = output / 'sparse/0'
    sparse.mkdir(parents=True, exist_ok=True)
    _write_cameras_bin(cameras, sparse / 'cameras.bin')
    _write_images_bin(registered, sparse / 'images.bin')
    _write_points3d_bin(sparse_points, sparse / 'points3D.bin')
    meta = dict(method='mast3r-sparse', n_frames=available_frames or len(paths),
        frames_used=len(paths), n_points3D=len(sparse_points), vertexCount=quality['vertexCount'],
        faceCount=quality['faceCount'], poseSource='MASt3R reciprocal feature matching and 2D/3D refinement; estimated scale',
        geometry=quality)
    (output / 'poses_meta.json').write_text(json.dumps(meta, indent=2))
    return meta
