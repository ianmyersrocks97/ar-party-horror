"""Densify every registered view in bounded batches in one COLMAP room frame."""
import argparse
import gc
import json
import sys
import time
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pycolmap
import torch
import trimesh
from PIL import Image

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP / 'reconstruction'))
from reconstruct import room_materials
from room_mesh import _support_for_view, _view_mesh
from room_package import build_room_package, write_room_package
from mapanything.models import MapAnything
from mapanything.utils.image import preprocess_inputs


def align_poses(predicted, target):
    """Align unknown-scale predictions to supplied, photogrammetric cameras."""
    relative = np.stack([b[:3, :3] @ a[:3, :3].T for a, b in zip(predicted, target)])
    u, _, vt = np.linalg.svd(relative.sum(0))
    correction = np.eye(3)
    correction[2, 2] = np.linalg.det(u @ vt)
    rotation = u @ correction @ vt
    a = np.stack([p[:3, 3] for p in predicted])
    b = np.stack([p[:3, 3] for p in target])
    ac, bc = a - a.mean(0), b - b.mean(0)
    denominator = float(np.sum(ac * ac))
    if denominator < 1e-10:
        raise ValueError('Batch camera positions do not constrain a common scale')
    scale = float(np.sum((ac @ rotation.T) * bc) / denominator)
    translation = b.mean(0) - scale * (a.mean(0) @ rotation.T)
    aligned = a @ rotation.T * scale + translation
    baseline = max(float(np.sqrt(np.mean(np.sum(bc * bc, axis=1)))), 1e-9)
    relative_error = float(np.max(np.linalg.norm(aligned - b, axis=1)) / baseline)
    cosine = np.clip((np.trace(relative @ rotation.T, axis1=1, axis2=2) - 1) / 2, -1, 1)
    angle = float(np.max(np.degrees(np.arccos(cosine))))
    if not np.isfinite(scale) or scale <= 0 or relative_error > .03 or angle > 2:
        raise ValueError(f'Conditioned cameras disagree: scale={scale}, centerError={relative_error}, rotationDegrees={angle}')
    return scale, rotation, translation, {'scaleToSfm': scale, 'maxRelativeCenterError': relative_error,
                                          'maxRotationErrorDegrees': angle}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--sfm', required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--batch-new-views', type=int, default=8)
    args = parser.parse_args()
    source, output = Path(args.sfm).resolve(), Path(args.output).resolve()
    if output.exists() or output.is_symlink():
        raise ValueError('Output must be new')
    report = json.loads((source / 'solve.json').read_text())
    if not report.get('models'):
        raise ValueError('No connected camera reconstruction is available')
    model_id = report['bestModelId']
    output.mkdir(parents=True)
    (output / 'views').mkdir()
    undistorted = output / 'undistorted'
    print(json.dumps({'stage': 'undistorting-registered-views', 'modelId': model_id}), flush=True)
    pycolmap.undistort_images(str(undistorted), str(source / 'sparse' / str(model_id)), str(source / 'images'))
    reconstruction = pycolmap.Reconstruction(str(undistorted / 'sparse'))
    original = {f['image']: f for f in report['frames']}
    entries = []
    for image in sorted(reconstruction.images.values(), key=lambda im: im.name):
        if not image.has_pose:
            continue
        camera = reconstruction.cameras[image.camera_id]
        pose = np.vstack((image.cam_from_world().inverse().matrix(), [0, 0, 0, 1]))
        sparse_world, sparse_pixels = [], []
        for point in image.points2D:
            if point.has_point3D():
                sparse_world.append(reconstruction.points3D[point.point3D_id].xyz)
                sparse_pixels.append(point.xy)
        entries.append({'image': image.name, 'pose': pose, 'k': camera.calibration_matrix(),
                        'sparseWorld': np.asarray(sparse_world), 'sparsePixels': np.asarray(sparse_pixels)})
    poses = np.stack([entry['pose'] for entry in entries])
    up = -np.median(poses[:, :3, 1], axis=0)
    up /= np.linalg.norm(up)
    forward = poses[0, :3, 2]
    right = np.cross(forward, up)
    right /= np.linalg.norm(right)
    world_to_glb = np.eye(4)
    world_to_glb[:3, :3] = np.stack((right, up, np.cross(right, up)))
    world_to_glb[:3, 3] = -world_to_glb[:3, :3] @ np.median(poses[:, :3, 3], axis=0)
    checkpoint = Path('C:/Users/ianmy/.cache/haunt/map-anything-apache')
    encoder = Path('C:/Users/ianmy/.cache/haunt/dinov2-source')
    real_load = torch.hub.load

    def local_encoder(repo, name, *a, **kw):
        if repo != 'facebookresearch/dinov2' or kw.get('pretrained') is not False:
            raise ValueError('Unexpected encoder or weight request')
        for key in ('source', 'force_reload', 'skip_validation', 'trust_repo'):
            kw.pop(key, None)
        return real_load(str(encoder), name, *a, source='local', **kw)

    started = time.monotonic()
    with patch('torch.hub.load', local_encoder):
        model = MapAnything.from_pretrained(str(checkpoint), local_files_only=True).to('cuda').eval()
    torch.cuda.reset_peak_memory_stats()
    all_meshes, frames, cameras, batches = [], [], [], []
    for start in range(0, len(entries), args.batch_new_views):
        end = min(start + args.batch_new_views, len(entries))
        indices = list(range(max(0, start-2), min(len(entries), end+2)))
        raw = []
        for index in indices:
            entry = entries[index]
            raw.append({'img': Image.open(undistorted / 'images' / entry['image']).convert('RGB'),
                        'intrinsics': torch.tensor(entry['k'], dtype=torch.float32),
                        'camera_poses': torch.tensor(entry['pose'], dtype=torch.float32),
                        'is_metric_scale': torch.tensor([False])})
        views = preprocess_inputs(raw)
        print(json.dumps({'stage': 'densifying', 'completedViews': start, 'totalViews': len(entries),
                          'gpuBatchViews': len(indices)}), flush=True)
        with torch.inference_mode():
            predictions = model.infer(views, minibatch_size=1, memory_efficient_inference=True,
                                      use_amp=True, amp_dtype='bf16', apply_mask=True, mask_edges=True,
                                      apply_confidence_mask=True, confidence_percentile=10)
        predicted_poses = [p['camera_poses'][0].float().cpu().numpy().astype(float) for p in predictions]
        # Conditioning is soft: keep the geometrically recovered cameras exactly,
        # and calibrate each predicted depth against real triangulated landmarks.
        # A close predicted-camera fit is diagnostic, never a reason to replace SfM.
        try:
            _, _, _, alignment = align_poses(predicted_poses, [entries[i]['pose'] for i in indices])
        except ValueError as error:
            alignment = {'predictedCameraDiagnostic': str(error)}
        alignment['cameraSource'] = 'exact COLMAP camera poses and preprocessed intrinsics'
        calibration = []
        points, masks, rgb, batch_poses, intrinsics, depths, confs = [], [], [], [], [], [], []
        for local, p in enumerate(predictions):
            entry = entries[indices[local]]
            depth = p['depth_z'][0].squeeze(-1).float().cpu().numpy().astype(float)
            k = views[local]['intrinsics'][0].float().cpu().numpy().astype(float)
            aligned_pose = entry['pose'].copy()
            h, w = depth.shape
            # Convert the undistorted image landmarks through the same resize/crop.
            landmark_pixels = np.column_stack((entry['sparsePixels'], np.ones(len(entry['sparsePixels']))))
            transformed = landmark_pixels @ (k @ np.linalg.inv(entry['k'])).T
            uv = transformed[:, :2] / transformed[:, 2:]
            x, y = np.rint(uv).astype(int).T
            landmark_z = ((entry['sparseWorld']-aligned_pose[:3, 3]) @ aligned_pose[:3, :3])[:, 2]
            inside = (x >= 0) & (y >= 0) & (x < w) & (y < h) & (landmark_z > 0)
            landmark_z = landmark_z[inside]
            observed = depth[y[inside], x[inside]]
            good = np.isfinite(observed) & (observed > 0) & np.isfinite(landmark_z)
            ratios = landmark_z[good] / observed[good]
            if len(ratios) < 8:
                raise ValueError(f'View {indices[local]} lacks 8 usable sparse depth anchors')
            scale = float(np.median(ratios))
            residual = float(np.median(np.abs(observed[good]*scale-landmark_z[good])/landmark_z[good]))
            if not np.isfinite(scale) or scale <= 0 or residual > .25:
                raise ValueError(f'View {indices[local]} has inconsistent sparse depth calibration: {residual}')
            calibration.append({'viewIndex': indices[local], 'anchors': len(ratios), 'depthScale': scale,
                                'medianRelativeAnchorResidual': residual})
            depth *= scale
            yy, xx = np.mgrid[:h, :w]
            camera_points = (np.stack((xx, yy, np.ones_like(xx)), -1) @ np.linalg.inv(k).T) * depth[..., None]
            xyz = camera_points @ aligned_pose[:3, :3].T + aligned_pose[:3, 3]
            mask = p['mask'][0].squeeze(-1).cpu().numpy().astype(bool) & np.isfinite(xyz).all(-1) & (depth > 0)
            points.append(xyz)
            masks.append(mask)
            batch_poses.append(aligned_pose)
            intrinsics.append(k)
            depths.append(depth)
            confs.append(p['conf'][0].float().cpu().numpy())
            rgb.append(np.uint8(np.clip(p['img_no_norm'][0].float().cpu().numpy(), 0, 1)*255))
        median_depth = float(np.median(np.concatenate([d[m] for d, m in zip(depths, masks)])))
        support_counts = []
        for local, index in enumerate(indices):
            if not start <= index < end:
                continue
            support = _support_for_view(points[local].reshape(-1, 3), masks[local].ravel(), local,
                                        batch_poses, intrinsics, masks, points, median_depth).reshape(masks[local].shape)
            mesh = _view_mesh(points[local], rgb[local], support, batch_poses[local], intrinsics[local], world_to_glb)
            if mesh is not None:
                all_meshes.append(mesh)
            support_counts.append(int(support.sum()))
            original_entry = original[entries[index]['image']]
            image_path, numeric_path = f'views/view{index:04d}.png', f'views/view{index:04d}.npz'
            Image.fromarray(rgb[local]).save(output / image_path)
            np.savez_compressed(output / numeric_path, depth_z=depths[local].astype(np.float32),
                                mask=support.astype(np.float32), conf=confs[local],
                                pose=batch_poses[local].astype(np.float32), intrinsics=intrinsics[local].astype(np.float32))
            h, w = support.shape
            frames.append({**original_entry, 'sourceImage': 'undistorted/images/'+entries[index]['image'],
                           'image': image_path, 'numeric': numeric_path, 'viewIndex': index,
                           'imageWidth': w, 'imageHeight': h})
            cameras.append({'clipId': original_entry['clipId'], 'viewIndex': index,
                            'cameraToWorldOpenCV': batch_poses[local].tolist(),
                            'cameraToGlbOpenCV': (world_to_glb @ batch_poses[local]).tolist(),
                            'intrinsics': intrinsics[local].tolist(), 'imageWidth': w, 'imageHeight': h,
                            'validPixelFraction': float(support.mean())})
        batches.append({'start': start, 'end': end, **alignment, 'calibration': calibration,
                        'supportedPixels': support_counts})
        (output / 'progress.json').write_text(json.dumps({'completedViews': end, 'totalViews': len(entries), 'batches': batches}, indent=2))
        del predictions, raw, views, points, masks
        gc.collect()
        torch.cuda.empty_cache()
    if not all_meshes:
        raise ValueError('No depth-supported surface geometry survived')
    combined = trimesh.util.concatenate(all_meshes)
    scene = trimesh.Scene(combined)
    scene.export(output / 'scene.glb', tree_postprocessor=room_materials)
    (output / 'frames.json').write_text(json.dumps(frames, indent=2))
    (output / 'cameras.json').write_text(json.dumps({'convention': 'OpenCV camera to world; intrinsics match processed view images',
        'worldToGlb': world_to_glb.tolist(), 'views': cameras}, indent=2))
    manifest = report['sourceManifest']
    package = build_room_package(job_id='full-pass-room-20261117', set_id=manifest['setId'], revision=manifest['revision'],
                                 clips=manifest['clips'], output_dir=output, world_to_glb=world_to_glb.tolist())
    write_room_package(package, output)
    result = {'status': 'reconstruction_preview', 'backend': 'colmap-mapanything-apache',
              'jobId': 'full-pass-room-20261117', 'setId': manifest['setId'], 'revision': manifest['revision'],
              'frameCount': len(frames), 'clipCount': len(manifest['clips']),
              'sourceFramesDecoded': report['decodedFrames'], 'cameraCandidates': report['selectedFrames'],
              'sfmRegisteredViews': len(entries), 'sfmMeanReprojectionErrorPixels': report['models'][0]['meanReprojectionErrorPixels'],
              'vertexCount': len(combined.vertices), 'faceCount': len(combined.faces),
              'elapsedSeconds': round(time.monotonic()-started, 2), 'peakCudaAllocatedBytes': torch.cuda.max_memory_allocated(),
              'unitsMeasured': False, 'roomQualityAccepted': False, 'physicalPhoneQualified': False,
              'batches': batches, 'artifacts': {'scene': 'scene.glb', 'frames': 'frames.json', 'cameras': 'cameras.json', 'roomPackage': 'room-package.json'}}
    (output / 'result.json').write_text(json.dumps(result, indent=2, allow_nan=False))
    print(json.dumps({k:v for k,v in result.items() if k != 'batches'}), flush=True)


if __name__ == '__main__':
    main()
