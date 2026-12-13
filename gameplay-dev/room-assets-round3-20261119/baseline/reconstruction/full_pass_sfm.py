"""CPU camera recovery and sparse-landmark utilities for the full-pass pipeline."""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path

import numpy as np


def validate_manifest(document, checkpoint, encoder_source):
    """Validate all cheap inputs before importing torch/COLMAP/model code."""
    if not isinstance(document, dict):
        raise ValueError('manifest must be an object')
    if set(document) != {'jobId', 'setId', 'revision', 'clips'}:
        raise ValueError('manifest has unexpected fields')
    job_id, set_id, revision = document.get('jobId'), document.get('setId'), document.get('revision')
    clips = document.get('clips')
    if not isinstance(job_id, str) or not job_id.strip() or len(job_id) > 200:
        raise ValueError('jobId must be a nonempty string')
    if not isinstance(set_id, str) or not set_id.strip() or len(set_id) > 200:
        raise ValueError('setId must be a nonempty string')
    if type(revision) is not int or revision <= 0:
        raise ValueError('revision must be a positive integer')
    if not isinstance(clips, list) or not 1 <= len(clips) <= 3:
        raise ValueError('clips must contain 1-3 clip objects')
    ids, checked = set(), []
    for clip in clips:
        if not isinstance(clip, dict):
            raise ValueError('invalid clip')
        if set(clip) != {'clipId', 'filePath'}:
            raise ValueError('clip has unexpected fields')
        clip_id, file_path = clip.get('clipId'), clip.get('filePath')
        if not isinstance(clip_id, str) or not clip_id.strip() or len(clip_id) > 200 or clip_id in ids:
            raise ValueError('clipId values must be nonempty and unique')
        if not isinstance(file_path, str) or not file_path.strip():
            raise ValueError('clip filePath must be a nonempty absolute local path')
        path = Path(file_path)
        if not path.is_absolute() or not path.is_file() or path.stat().st_size <= 0:
            raise ValueError('clip filePath must be an existing nonempty file')
        ids.add(clip_id)
        checked.append({'clipId': clip_id, 'filePath': str(path.resolve(strict=True))})
    checkpoint, encoder_source = Path(checkpoint), Path(encoder_source)
    if not checkpoint.is_dir() or not (checkpoint / 'config.json').is_file() or not (checkpoint / 'model.safetensors').is_file():
        raise ValueError('Local checkpoint must contain config.json and model.safetensors')
    if not encoder_source.is_dir() or not (encoder_source / 'hubconf.py').is_file():
        raise ValueError('Local encoder source must contain hubconf.py')
    return {'jobId': job_id, 'setId': set_id, 'revision': revision, 'clips': checked}


def digest_file(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def extract_sharp_views(manifest, output, interval_seconds=1 / 3, max_decoded_per_clip=30000):
    """Decode all frames and save only the sharpest frame in each time bucket."""
    import av
    import cv2
    from PIL import Image
    cv2.setNumThreads(2)
    output = Path(output)
    frames_dir = output / 'images'
    frames_dir.mkdir(parents=True, exist_ok=False)
    frames, sources = [], []
    for clip_index, clip in enumerate(manifest['clips']):
        source = Path(clip['filePath']).resolve(strict=True)
        before = digest_file(source)
        relative = f'clip{clip_index}'
        (frames_dir / relative).mkdir()
        best, bucket, decoded = None, None, 0
        def save(candidate):
            filename = f'{relative}/frame{candidate[1]:06d}.jpg'
            candidate[3].save(frames_dir / filename, quality=95)
            frames.append({'clipId': clip['clipId'], 'image': filename, 'frameIndex': candidate[1],
                           'timestampSeconds': candidate[2], 'sharpness': candidate[0]})
        with av.open(str(source)) as container:
            if not container.streams.video:
                raise ValueError(f'No video stream in {clip["clipId"]}')
            for index, decoded_frame in enumerate(container.decode(video=0)):
                if index >= max_decoded_per_clip:
                    raise ValueError('Clip exceeds the decoded frame limit')
                timestamp = decoded_frame.time
                if timestamp is None or not math.isfinite(timestamp):
                    raise ValueError('Every decoded source frame needs a valid timestamp')
                decoded += 1
                image = decoded_frame.to_image().rotate(decoded_frame.rotation, expand=True)
                image.thumbnail((1024, 1024))
                gray = cv2.cvtColor(np.asarray(image), cv2.COLOR_RGB2GRAY)
                sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
                current_bucket = int(timestamp / interval_seconds)
                candidate = (sharpness, index, float(timestamp), image)
                if current_bucket != bucket:
                    if best is not None:
                        save(best)
                    best, bucket = candidate, current_bucket
                elif sharpness > best[0]:
                    best = candidate
            if best is not None:
                save(best)
        if digest_file(source) != before:
            raise ValueError('Original video changed while extracting')
        sources.append({'clipId': clip['clipId'], 'sha256': before, 'decodedFrames': decoded,
                        'selectedFrames': sum(frame['clipId'] == clip['clipId'] for frame in frames)})
    if len(frames) < 4:
        raise ValueError('At least four sharp camera views are required')
    if len(frames) > 4096:
        raise ValueError('These videos exceed 4096 candidate views; use shorter room clips')
    return frames, sources


def solve_camera_network(frames, output):
    """Run exhaustive CPU SIFT matching and incremental COLMAP mapping."""
    import pycolmap
    output = Path(output)
    database = output / 'database.db'
    options = pycolmap.FeatureExtractionOptions()
    options.num_threads = 6
    options.max_image_size = 1024
    options.sift.max_num_features = 4096
    pycolmap.extract_features(str(database), str(output / 'images'), camera_mode=pycolmap.CameraMode.PER_FOLDER,
                              camera_model='SIMPLE_RADIAL', extraction_options=options, device=pycolmap.Device.cpu)
    matching = pycolmap.FeatureMatchingOptions()
    matching.num_threads = 6
    matching.guided_matching = True
    pycolmap.match_exhaustive(str(database), matching_options=matching, device=pycolmap.Device.cpu)
    sparse = output / 'sparse'
    sparse.mkdir()
    mapper = pycolmap.IncrementalPipelineOptions()
    mapper.num_threads = 6
    mapper.random_seed = 27
    mapper.max_num_models = 5
    mapper.max_runtime_seconds = 600
    mapper.mapper.init_min_tri_angle = 4
    models = pycolmap.incremental_mapping(str(database), str(output / 'images'), str(sparse), options=mapper)
    report_models = []
    for model_id, model in models.items():
        model.export_PLY(str(output / f'sparse-model-{model_id}.ply'))
        registered = []
        for image in model.images.values():
            if not image.has_pose:
                continue
            camera = model.cameras[image.camera_id]
            c2w = np.vstack((image.cam_from_world().inverse().matrix(), [0, 0, 0, 1]))
            registered.append({'image': image.name, 'cameraId': image.camera_id,
                               'cameraToWorldOpenCV': c2w.tolist(), 'intrinsics': camera.calibration_matrix().tolist(),
                               'cameraModel': camera.model.name, 'cameraParams': camera.params.tolist(),
                               'width': camera.width, 'height': camera.height})
        report_models.append({'modelId': int(model_id), 'registeredViews': model.num_reg_images(),
                              'pointCount': model.num_points3D(),
                              'meanReprojectionErrorPixels': model.compute_mean_reprojection_error(),
                              'cameraCount': model.num_cameras(), 'cameras': registered})
    report_models.sort(key=lambda model: model['registeredViews'], reverse=True)
    if not report_models:
        raise ValueError('COLMAP did not recover a connected camera network')
    return report_models


def resolve_sparse_model(sfm_dir, selected, load_reconstruction=None):
    """Match a saved model by its cameras, not COLMAP's returned dictionary ID.

    COLMAP may reorder the numbered output folders independently of the IDs in
    its returned reconstruction dictionary when several components are found.
    """
    if load_reconstruction is None:
        import pycolmap
        load_reconstruction = pycolmap.Reconstruction
    expected = {camera['image']: camera for camera in selected['cameras']}
    matches = []
    for path in sorted((Path(sfm_dir) / 'sparse').iterdir()):
        if not path.is_dir() or path.is_symlink():
            continue
        model = load_reconstruction(str(path))
        if (model.num_reg_images() != selected['registeredViews'] or
                model.num_points3D() != selected['pointCount']):
            continue
        images = {image.name: image for image in model.images.values() if image.has_pose}
        if set(images) != set(expected):
            continue
        for name, image in images.items():
            pose = np.vstack((image.cam_from_world().inverse().matrix(), [0, 0, 0, 1]))
            intrinsic = model.cameras[image.camera_id].calibration_matrix()
            if (not np.allclose(pose, expected[name]['cameraToWorldOpenCV'], atol=1e-7, rtol=1e-7) or
                    not np.allclose(intrinsic, expected[name]['intrinsics'], atol=1e-7, rtol=1e-7)):
                break
        else:
            matches.append(path)
    if not matches:
        raise ValueError('No saved COLMAP component matches the selected camera solution')
    return matches[0]


def calibrate_depth_to_sparse(depth, intrinsics, source_intrinsics, pose, sparse_world, sparse_pixels,
                              minimum_anchors=8, maximum_residual=.25):
    """Estimate a positive depth scale and reject sparse-anchor disagreement."""
    depth = np.asarray(depth, dtype=np.float64)
    k = np.asarray(intrinsics, dtype=np.float64)
    source_k = np.asarray(source_intrinsics, dtype=np.float64)
    pose = np.asarray(pose, dtype=np.float64)
    xyz = np.asarray(sparse_world, dtype=np.float64).reshape(-1, 3)
    xy = np.asarray(sparse_pixels, dtype=np.float64).reshape(-1, 2)
    if depth.ndim != 2 or k.shape != (3, 3) or source_k.shape != (3, 3) or pose.shape != (4, 4) or len(xyz) != len(xy):
        raise ValueError('Invalid depth calibration inputs')
    if not np.isfinite(depth).all() or not np.isfinite(k).all() or not np.isfinite(pose).all():
        raise ValueError('Nonfinite depth calibration inputs')
    pixels = np.column_stack((xy, np.ones(len(xy)))) @ (k @ np.linalg.inv(source_k)).T
    pixels = pixels[:, :2] / pixels[:, 2:3]
    px, py = np.rint(pixels).astype(int).T
    camera_z = ((xyz - pose[:3, 3]) @ pose[:3, :3])[:, 2]
    h, w = depth.shape
    inside = (px >= 0) & (py >= 0) & (px < w) & (py < h) & (camera_z > 0)
    observed = depth[py[inside], px[inside]]
    true_z = camera_z[inside]
    valid = np.isfinite(observed) & (observed > 0) & np.isfinite(true_z)
    ratios = true_z[valid] / observed[valid]
    if len(ratios) < minimum_anchors:
        raise ValueError(f'View has fewer than {minimum_anchors} usable sparse depth anchors')
    scale = float(np.median(ratios))
    residual = float(np.median(np.abs(observed[valid] * scale - true_z[valid]) / true_z[valid]))
    if not math.isfinite(scale) or scale <= 0 or not math.isfinite(residual) or residual > maximum_residual:
        raise ValueError(f'Sparse depth calibration residual exceeds {maximum_residual}: {residual}')
    return scale, {'anchors': int(len(ratios)), 'medianRelativeAnchorResidual': residual}


def batch_windows(view_count, batch_limit):
    """Partition new views once while keeping new plus support context within the GPU limit."""
    if type(view_count) is not int or view_count < 1 or type(batch_limit) is not int or not 1 <= batch_limit <= 12:
        raise ValueError('Invalid GPU batch dimensions')
    new_count = max(1, batch_limit - 4)
    context_budget = batch_limit - new_count
    start = 0
    while start < view_count:
        end = min(start + new_count, view_count)
        left = min(2, start, context_budget // 2)
        right = min(2, view_count - end, context_budget - left)
        if right < min(2, view_count - end) and left < min(2, start):
            left += min(min(2, start) - left, context_budget - left - right)
        yield start, end, list(range(start - left, end + right))
        start = end


def build_sparse_localization_index(reconstruction, undistorted_images, destination, frame_id, exclude=()):
    """Associate re-detected SIFT descriptors to projected triangulated COLMAP points."""
    import cv2
    from scipy.spatial import cKDTree
    cv2.setNumThreads(2)
    image_root = Path(undistorted_images)
    sift = cv2.SIFT_create(nfeatures=2400, contrastThreshold=.02)
    descriptors, positions, references, names = [], [], [], []
    excluded = set(exclude)
    for image in sorted(reconstruction.images.values(), key=lambda item: item.name):
        if not image.has_pose or image.name in excluded:
            continue
        camera = reconstruction.cameras[image.camera_id]
        intrinsic = np.asarray(camera.calibration_matrix(), dtype=np.float64)
        pose = np.vstack((image.cam_from_world().inverse().matrix(), [0, 0, 0, 1]))
        xyz, observed = [], []
        for point2d in image.points2D:
            if point2d.has_point3D():
                xyz.append(reconstruction.points3D[point2d.point3D_id].xyz)
                observed.append(point2d.xy)
        if len(xyz) < 20:
            continue
        xyz, observed = np.asarray(xyz, dtype=np.float64), np.asarray(observed, dtype=np.float64)
        image_path = image_root / image.name
        gray = cv2.imread(str(image_path), cv2.IMREAD_GRAYSCALE)
        if gray is None:
            continue
        camera_points = (xyz - pose[:3, 3]) @ pose[:3, :3]
        projected = camera_points @ intrinsic.T
        projected = projected[:, :2] / np.maximum(projected[:, 2:3], 1e-9)
        h, w = gray.shape
        keep = ((camera_points[:, 2] > .001) & (projected[:, 0] >= 0) & (projected[:, 0] < w) &
                (projected[:, 1] >= 0) & (projected[:, 1] < h))
        if keep.sum() < 20:
            continue
        keypoints, desc = sift.detectAndCompute(gray, None)
        if desc is None or len(keypoints) < 20:
            continue
        key_xy = np.asarray([keypoint.pt for keypoint in keypoints], dtype=np.float64)
        # Project actual triangulated points; retain the nearest projected point for each feature.
        tree = cKDTree(projected[keep])
        distance, selected = tree.query(key_xy, k=1, distance_upper_bound=1.5)
        good = np.isfinite(distance) & (selected < int(keep.sum()))
        if good.sum() < 20:
            continue
        world_points = xyz[keep][selected[good]].astype(np.float32)
        descriptors.append(desc[good].astype(np.float32))
        positions.append(world_points)
        references.append(np.full(len(world_points), len(names), dtype=np.int32))
        names.append(image.name)
    if len(names) < 3:
        raise ValueError('Too few registered views have sparse SIFT associations')
    metadata = {'version': 1, 'frameId': frame_id, 'method': 'opencv-sift-pnp-colmap-sparse',
                'geometry': 'estimated', 'references': names,
                'descriptorCount': int(sum(len(array) for array in descriptors)),
                'maxLiftingDistancePixels': 1.5, 'physicalPhoneQualified': False}
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    temp = destination.with_name(destination.name + '.tmp')
    try:
        with temp.open('xb') as stream:
            np.savez_compressed(stream, descriptors=np.concatenate(descriptors), xyz=np.concatenate(positions),
                                references=np.concatenate(references), metadata=np.array(json.dumps(metadata)))
        temp.replace(destination)
    finally:
        temp.unlink(missing_ok=True)
    return metadata


def build_sparse_localization_index_from_paths(sparse_model, undistorted_images, destination, frame_id, exclude=()):
    """Load a saved COLMAP reconstruction and build its sparse SIFT index."""
    import pycolmap
    reconstruction = pycolmap.Reconstruction(str(Path(sparse_model)))
    return build_sparse_localization_index(reconstruction, undistorted_images, destination, frame_id, exclude=exclude)
