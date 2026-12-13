"""Bounded GPU densification and streamed TSDF fusion for full-pass maps."""
from __future__ import annotations

import gc
import json
import os
import sys
import time
from pathlib import Path
from unittest.mock import patch

import numpy as np

from full_pass_sfm import batch_windows, calibrate_depth_to_sparse, resolve_sparse_model


def compute_world_to_glb(poses):
    poses = np.asarray(poses, dtype=np.float64)
    if poses.ndim != 3 or poses.shape[1:] != (4, 4) or len(poses) < 2 or not np.isfinite(poses).all():
        raise ValueError('At least two finite camera poses are needed for the room frame')
    up = -np.median(poses[:, :3, 1], axis=0)
    norm = np.linalg.norm(up)
    if norm < 1e-8:
        raise ValueError('Camera network does not define a stable up direction')
    up /= norm
    forward = poses[0, :3, 2]
    right = np.cross(forward, up)
    norm = np.linalg.norm(right)
    if norm < 1e-8:
        raise ValueError('Camera network does not define a stable room heading')
    right /= norm
    rotation = np.stack((right, up, np.cross(right, up)))
    world_to_glb = np.eye(4)
    world_to_glb[:3, :3] = rotation
    world_to_glb[:3, 3] = -rotation @ np.median(poses[:, :3, 3], axis=0)
    if not np.isfinite(world_to_glb).all() or abs(np.linalg.det(rotation)) < .99:
        raise ValueError('Derived room frame is invalid')
    return world_to_glb


def _local_encoder(real_load, encoder_path):
    def load(repo, name, *args, **kwargs):
        if repo != 'facebookresearch/dinov2' or kwargs.get('pretrained') is not False:
            raise RuntimeError('Unexpected encoder or pretrained weights request')
        for key in ('source', 'force_reload', 'skip_validation', 'trust_repo'):
            kwargs.pop(key, None)
        return real_load(str(encoder_path), name, *args, source='local', **kwargs)
    return load


def validate_depth_coverage(retained_views, registered_views):
    if retained_views < 4 or not 0 < registered_views or retained_views > registered_views:
        raise ValueError('Too few usable depth views to reconstruct this room')
    if retained_views / registered_views < .95:
        raise ValueError('More than 5% of registered views lack supported depth')


def densify_and_fuse(*, sfm_dir, output_dir, checkpoint, encoder_source, batch_limit=12, device='cuda'):
    """Use exact COLMAP cameras, sparse-anchor calibrated depth, and streamed TSDF."""
    os.environ.setdefault('OMP_NUM_THREADS', '6')
    app = Path(__file__).resolve().parents[1]
    fusion_runtime = app / 'reconstruction' / '.fusion-runtime'
    if fusion_runtime.is_dir():
        sys.path.insert(0, str(fusion_runtime))
    print(json.dumps({'stage': 'loading-cached-depth-backend'}), flush=True)
    import pycolmap
    import torch
    import trimesh
    from PIL import Image
    from mapanything.models import MapAnything
    from mapanything.utils.image import preprocess_inputs
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from room_mesh import _support_for_view
    from reconstruct import room_materials

    sfm_dir, output_dir = Path(sfm_dir).resolve(), Path(output_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / 'views').mkdir()
    solve = json.loads((sfm_dir / 'solve.json').read_text(encoding='utf-8'))
    models = solve.get('models')
    if not models:
        raise ValueError('No connected camera reconstruction is available')
    selected = models[0]
    undistorted = output_dir / 'undistorted'
    selected_path = resolve_sparse_model(sfm_dir, selected)
    print(json.dumps({'stage': 'undistorting-registered-views', 'modelId': selected['modelId'],
                      'savedComponent': selected_path.name, 'registeredViews': selected['registeredViews']}), flush=True)
    pycolmap.undistort_images(str(undistorted), str(selected_path), str(sfm_dir / 'images'))
    reconstruction = pycolmap.Reconstruction(str(undistorted / 'sparse'))
    frame_by_name = {frame['image']: frame for frame in solve['frames']}
    entries = []
    for image in sorted(reconstruction.images.values(), key=lambda item: item.name):
        if not image.has_pose or image.name not in frame_by_name:
            continue
        camera = reconstruction.cameras[image.camera_id]
        pose = np.vstack((image.cam_from_world().inverse().matrix(), [0, 0, 0, 1]))
        sparse_world, sparse_pixels = [], []
        for point in image.points2D:
            if point.has_point3D():
                sparse_world.append(reconstruction.points3D[point.point3D_id].xyz)
                sparse_pixels.append(point.xy)
        entries.append({'image': image.name, 'pose': pose, 'k': camera.calibration_matrix(),
                        'sparseWorld': np.asarray(sparse_world, dtype=np.float64).reshape(-1, 3),
                        'sparsePixels': np.asarray(sparse_pixels, dtype=np.float64).reshape(-1, 2)})
    if len(entries) < 4:
        raise ValueError('COLMAP registered fewer than four usable views')
    poses = np.stack([entry['pose'] for entry in entries])
    world_to_glb = compute_world_to_glb(poses)

    checkpoint, encoder_path = Path(checkpoint).resolve(), Path(encoder_source).resolve()
    original_hub_load = torch.hub.load
    with patch('torch.hub.load', _local_encoder(original_hub_load, encoder_path)):
        model = MapAnything.from_pretrained(str(checkpoint), local_files_only=True).to(device).eval()
    if device == 'cuda':
        torch.cuda.reset_peak_memory_stats()

    from room_mesh import _support_for_view
    calibration_records, frame_records, camera_records, batch_records, rejected_views = [], [], [], [], []
    original_frames = solve['frames']
    started = time.monotonic()
    batch_limit = min(12, max(1, int(batch_limit)))
    for start, end, indices in batch_windows(len(entries), batch_limit):
        raw = []
        for index in indices:
            entry = entries[index]
            rgb = Image.open(undistorted / 'images' / entry['image']).convert('RGB')
            raw.append({'img': rgb, 'intrinsics': torch.tensor(entry['k'], dtype=torch.float32),
                        'camera_poses': torch.tensor(entry['pose'], dtype=torch.float32),
                        'is_metric_scale': torch.tensor([False])})
        views = preprocess_inputs(raw)
        print(json.dumps({'stage': 'densifying', 'completedViews': start, 'totalViews': len(entries),
                          'gpuBatchViews': len(indices)}), flush=True)
        with torch.inference_mode():
            predictions = model.infer(views, minibatch_size=1, memory_efficient_inference=True,
                                      use_amp=device == 'cuda', amp_dtype='bf16', apply_mask=True,
                                      mask_edges=True, apply_confidence_mask=True, confidence_percentile=10)
        points, masks, rgb_views, poses_batch, intrinsics_batch, depths, confs = [], [], [], [], [], [], []
        calibrations = []
        for local, prediction in enumerate(predictions):
            entry_index = indices[local]
            entry = entries[entry_index]
            depth = prediction['depth_z'][0].squeeze(-1).float().cpu().numpy().astype(np.float64)
            k = views[local]['intrinsics'][0].float().cpu().numpy().astype(np.float64)
            pose = entry['pose']
            scale, calibration = calibrate_depth_to_sparse(depth, k, entry['k'], pose,
                entry['sparseWorld'], entry['sparsePixels'], minimum_anchors=8, maximum_residual=.25)
            depth *= scale
            h, w = depth.shape
            yy, xx = np.mgrid[:h, :w]
            camera_points = (np.stack((xx, yy, np.ones_like(xx)), -1) @ np.linalg.inv(k).T) * depth[..., None]
            world_points = camera_points @ pose[:3, :3].T + pose[:3, 3]
            mask = (prediction['mask'][0].squeeze(-1).cpu().numpy().astype(bool) &
                    np.isfinite(world_points).all(-1) & np.isfinite(depth) & (depth > 0))
            rgb = prediction['img_no_norm'][0].float().cpu().numpy()
            if rgb.ndim == 3 and rgb.shape[0] == 3:
                rgb = rgb.transpose(1, 2, 0)
            if rgb.shape != (h, w, 3) or not mask.any():
                raise ValueError(f'View {entry_index} has incompatible RGB-D output')
            if 'conf' not in prediction:
                raise ValueError(f'View {entry_index} has no confidence output')
            points.append(world_points)
            masks.append(mask)
            rgb_views.append(np.uint8(np.clip(rgb, 0, 1) * 255))
            poses_batch.append(pose)
            intrinsics_batch.append(k)
            depths.append(depth)
            confs.append(prediction['conf'][0].squeeze(-1).float().cpu().numpy().astype(np.float32))
            calibration_records.append({'viewIndex': entry_index, **calibration, 'depthScale': scale})
            calibrations.append({'viewIndex': entry_index, 'anchors': calibration['anchors'],
                                 'medianRelativeAnchorResidual': calibration['medianRelativeAnchorResidual']})
        valid_depths = [depth[mask] for depth, mask in zip(depths, masks) if mask.any()]
        median_depth = float(np.median(np.concatenate(valid_depths)))
        supported_counts = []
        for local, entry_index in enumerate(indices):
            if not start <= entry_index < end:
                continue
            support = _support_for_view(points[local].reshape(-1, 3), masks[local].ravel(), local,
                                        poses_batch, intrinsics_batch, masks, points, median_depth).reshape(masks[local].shape)
            if not support.any():
                rejection = {'viewIndex': entry_index, 'image': entries[entry_index]['image'],
                             'reason': 'no-cross-view-depth-support'}
                rejected_views.append(rejection)
                supported_counts.append(0)
                print(json.dumps({'stage': 'depth-view-rejected', **rejection}), flush=True)
                continue
            frame = frame_by_name[entries[entry_index]['image']]
            image_name, numeric_name = f'views/view{entry_index:04d}.png', f'views/view{entry_index:04d}.npz'
            Image.fromarray(rgb_views[local]).save(output_dir / image_name)
            np.savez_compressed(output_dir / numeric_name, depth_z=depths[local].astype(np.float32),
                                mask=support.astype(np.float32), conf=confs[local],
                                pose=poses_batch[local].astype(np.float32),
                                intrinsics=intrinsics_batch[local].astype(np.float32))
            h, w = support.shape
            frame_records.append({'clipId': frame['clipId'], 'frameIndex': frame['frameIndex'],
                'timestampSeconds': frame['timestampSeconds'], 'sourceImage': f'undistorted/images/{entries[entry_index]["image"]}',
                'image': image_name, 'numeric': numeric_name,
                'rotationDegreesCCW': frame.get('rotationDegreesCCW', 0), 'imageWidth': w,
                'imageHeight': h, 'viewIndex': entry_index})
            camera_records.append({'clipId': frame['clipId'], 'viewIndex': entry_index,
                'cameraToWorldOpenCV': poses_batch[local].tolist(),
                'cameraToGlbOpenCV': (world_to_glb @ poses_batch[local]).tolist(),
                'intrinsics': intrinsics_batch[local].tolist(), 'imageWidth': w, 'imageHeight': h,
                'validPixelFraction': float(support.mean())})
            supported_counts.append(int(support.sum()))
        batch_records.append({'start': start, 'end': end, 'gpuBatchViews': len(indices),
                              'calibration': calibrations, 'supportedPixels': supported_counts})
        del predictions, raw, views, points, masks, rgb_views, depths, confs
        gc.collect()
        if device == 'cuda':
            torch.cuda.empty_cache()

    # Index records are in ascending view order despite overlapping batches.
    frame_records.sort(key=lambda record: record['viewIndex'])
    camera_records.sort(key=lambda record: record['viewIndex'])
    validate_depth_coverage(len(frame_records), len(entries))
    (output_dir / 'frames.json').write_text(json.dumps(frame_records, indent=2), encoding='utf-8')
    (output_dir / 'cameras.json').write_text(json.dumps({'convention': 'OpenCV camera to world; intrinsics match processed undistorted view images',
        'worldToGlb': world_to_glb.tolist(), 'views': camera_records}, indent=2, allow_nan=False), encoding='utf-8')
    (output_dir / 'calibration.json').write_text(json.dumps({'calibration': calibration_records,
        'batches': batch_records, 'rejectedViews': rejected_views, 'unitsMeasured': False,
        'cameraSource': 'exact COLMAP sparse camera poses'},
        indent=2, allow_nan=False), encoding='utf-8')
    return {'reconstruction': reconstruction, 'entries': entries, 'worldToGlb': world_to_glb,
            'frames': frame_records, 'cameras': camera_records, 'batches': batch_records,
            'sfmRegisteredViews': len(entries), 'rejectedViews': rejected_views,
            'calibration': calibration_records, 'elapsedSeconds': time.monotonic() - started,
            'peakCudaAllocatedBytes': torch.cuda.max_memory_allocated() if device == 'cuda' else None,
            'medianDepth': median_depth}


def integrate_tsdf(source_dir, scene_path, voxel_pixel_factor=3.75):
    """Integrate each saved supported RGB-D view once without concatenating meshes."""
    runtime = Path(__file__).resolve().parent / '.fusion-runtime'
    if runtime.is_dir():
        sys.path.insert(0, str(runtime))
    import open3d as o3d
    import trimesh
    from PIL import Image
    from reconstruct import room_materials
    source_dir = Path(source_dir)
    frames = json.loads((source_dir / 'frames.json').read_text(encoding='utf-8'))
    cameras = json.loads((source_dir / 'cameras.json').read_text(encoding='utf-8'))
    if not frames or len(frames) != len(cameras['views']):
        raise ValueError('TSDF needs matching recorded frames and cameras')
    depth_samples = []
    for frame in frames:
        with np.load(source_dir / frame['numeric'], allow_pickle=False) as data:
            depth = data['depth_z'][::8, ::8]
            mask = data['mask'][::8, ::8].astype(bool)
            valid = depth[mask & np.isfinite(depth) & (depth > 0)]
            if len(valid):
                depth_samples.append(valid)
    if not depth_samples:
        raise ValueError('TSDF has no supported depth samples')
    median_depth = float(np.median(np.concatenate(depth_samples)))
    median_focal = float(np.median([camera['intrinsics'][0][0] for camera in cameras['views']]))
    voxel = median_depth / median_focal * float(voxel_pixel_factor)
    if not np.isfinite(voxel) or voxel <= 0:
        raise ValueError('Invalid estimated TSDF voxel size')
    volume = o3d.pipelines.integration.ScalableTSDFVolume(voxel_length=voxel, sdf_trunc=voxel * 4,
        color_type=o3d.pipelines.integration.TSDFVolumeColorType.RGB8, depth_sampling_stride=2)
    for index, (frame, camera) in enumerate(zip(frames, cameras['views'])):
        with np.load(source_dir / frame['numeric'], allow_pickle=False) as data:
            depth = data['depth_z'].astype(np.float32)
            depth[~data['mask'].astype(bool)] = 0
        color = np.asarray(Image.open(source_dir / frame['image']).convert('RGB'))
        if color.shape[:2] != depth.shape:
            raise ValueError('RGB-D image sizes differ during TSDF integration')
        rgbd = o3d.geometry.RGBDImage.create_from_color_and_depth(o3d.geometry.Image(color),
            o3d.geometry.Image(depth), depth_scale=1.0, depth_trunc=float(np.max(depth)) * 1.01,
            convert_rgb_to_intensity=False)
        intrinsic = np.asarray(camera['intrinsics'], dtype=np.float64)
        height, width = depth.shape
        pinhole = o3d.camera.PinholeCameraIntrinsic(width, height, intrinsic[0, 0], intrinsic[1, 1], intrinsic[0, 2], intrinsic[1, 2])
        volume.integrate(rgbd, pinhole, np.linalg.inv(np.asarray(camera['cameraToWorldOpenCV'], dtype=np.float64)))
        if index % 20 == 0:
            print(json.dumps({'stage': 'integrating-tsdf', 'completedViews': index + 1, 'totalViews': len(frames)}), flush=True)
    mesh = volume.extract_triangle_mesh()
    mesh.remove_degenerate_triangles()
    mesh.remove_duplicated_triangles()
    mesh.remove_duplicated_vertices()
    mesh.remove_unreferenced_vertices()
    mesh.transform(np.asarray(cameras['worldToGlb'], dtype=np.float64))
    vertices, faces = np.asarray(mesh.vertices), np.asarray(mesh.triangles)
    colors = np.uint8(np.clip(np.asarray(mesh.vertex_colors), 0, 1) * 255)
    if not len(faces) or not np.isfinite(vertices).all():
        raise ValueError('Integrated TSDF mesh is invalid')
    trimesh.Scene(trimesh.Trimesh(vertices=vertices, faces=faces, vertex_colors=colors, process=False)).export(
        scene_path, tree_postprocessor=room_materials)
    o3d.io.write_triangle_mesh(str(Path(scene_path).with_suffix('.ply')), mesh)
    return {'vertexCount': int(len(vertices)), 'faceCount': int(len(faces)),
            'voxelEstimatedUnits': voxel, 'imagePixelFactor': voxel_pixel_factor,
            'open3dVersion': o3d.__version__}
