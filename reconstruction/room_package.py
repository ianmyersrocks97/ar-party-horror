"""Portable metadata for a visual room preview; no fabricated physics or AR map."""
import hashlib
import json
from pathlib import Path, PureWindowsPath

import numpy as np


def compute_file_sha256(filepath):
    digest = hashlib.sha256()
    with Path(filepath).open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def _asset(root, name):
    if not isinstance(name, str) or '\\' in name or PureWindowsPath(name).drive:
        raise ValueError('Asset must be a relative room path')
    relative = Path(name)
    if relative.is_absolute() or '..' in relative.parts:
        raise ValueError('Asset must stay inside this room')
    file = (root / relative).resolve(strict=True)
    if root not in file.parents or not file.is_file() or not file.stat().st_size:
        raise ValueError('Asset is empty or outside this room')
    return file


def _validate_transform(matrix, name):
    try:
        if any(type(value) not in (int, float) for row in matrix for value in row):
            raise ValueError('Expected numeric matrix')
        value = np.asarray(matrix, dtype=np.float64)
    except (TypeError, ValueError) as error:
        raise ValueError(name + ' must be a finite affine 4x4 matrix') from error
    if (value.shape != (4, 4) or not np.isfinite(value).all()
            or not np.allclose(value[3], [0, 0, 0, 1], atol=1e-8, rtol=0)):
        raise ValueError(name + ' must be a finite affine 4x4 matrix')
    if not np.isfinite(np.linalg.det(value[:3, :3])) or abs(np.linalg.det(value[:3, :3])) < 1e-10:
        raise ValueError(name + ' must be invertible')
    return value


def build_room_package(*, job_id, set_id, revision, clips, output_dir,
                       world_to_glb, inverse_world_to_glb=None):
    if any(not isinstance(value, str) or not value.strip() for value in (job_id, set_id)):
        raise ValueError('Room set and job identity must be nonempty')
    if type(revision) is not int or revision < 1:
        raise ValueError('revision must be a positive integer')
    if not isinstance(clips, list) or not 1 <= len(clips) <= 3:
        raise ValueError('Expected 1-3 source clips')
    source_clips, ids = [], set()
    for clip in clips:
        if not isinstance(clip, dict):
            raise ValueError('Invalid source clip')
        cid, filename = clip.get('clipId'), clip.get('filePath')
        if not isinstance(cid, str) or not cid.strip() or cid in ids or not isinstance(filename, str):
            raise ValueError('Source clip IDs must be nonempty and unique')
        file = Path(filename)
        if not file.is_absolute() or not file.is_file() or not file.stat().st_size:
            raise ValueError('Source clip must be a nonempty absolute local file')
        ids.add(cid)
        source_clips.append({'clipId': cid, 'sha256': compute_file_sha256(file), 'bytes': file.stat().st_size})

    root = Path(output_dir).resolve(strict=True)
    names = ('scene.glb', 'frames.json', 'cameras.json')
    assets = {name: _asset(root, name) for name in names}
    with assets['scene.glb'].open('rb') as stream:
        header = stream.read(12)
    if (len(header) != 12 or header[:4] != b'glTF' or int.from_bytes(header[4:8], 'little') != 2
            or int.from_bytes(header[8:12], 'little') != assets['scene.glb'].stat().st_size):
        raise ValueError('Visual scene must be a complete GLB v2 file')
    cameras = json.loads(assets['cameras.json'].read_text(encoding='utf-8'))
    frames = json.loads(assets['frames.json'].read_text(encoding='utf-8'))
    if not isinstance(cameras, dict) or not isinstance(frames, list) or not frames:
        raise ValueError('Camera and frame metadata are required')
    views = cameras.get('views')
    if not isinstance(views, list) or len(views) != len(frames):
        raise ValueError('Camera and frame counts must agree')
    transform = _validate_transform(world_to_glb, 'worldToGlb')
    recorded = _validate_transform(cameras.get('worldToGlb'), 'recorded worldToGlb')
    if not np.allclose(transform, recorded, atol=1e-7, rtol=0):
        raise ValueError('Export transform must match cameras.json')
    inverse = (np.linalg.inv(transform) if inverse_world_to_glb is None
               else _validate_transform(inverse_world_to_glb, 'inverseWorldToGlb'))
    if not np.allclose(transform @ inverse, np.eye(4), atol=1e-7, rtol=0):
        raise ValueError('Inverse must undo the reconstruction transform')
    for index, (view, frame) in enumerate(zip(views, frames)):
        if (not isinstance(view, dict) or not isinstance(frame, dict)
                or view.get('clipId') not in ids or frame.get('clipId') != view['clipId']
                or view.get('viewIndex') != index or frame.get('viewIndex') != index):
            raise ValueError('View identities must match source clips and frames')
        pose = _validate_transform(view.get('cameraToWorldOpenCV'), 'cameraToWorldOpenCV')
        glb_pose = _validate_transform(view.get('cameraToGlbOpenCV'), 'cameraToGlbOpenCV')
        if not np.allclose(transform @ pose, glb_pose, atol=1e-5, rtol=1e-5):
            raise ValueError('Camera transform must be worldToGlb @ cameraToWorldOpenCV')
        for reference in ('image', 'numeric', 'sourceImage'):
            _asset(root, frame.get(reference))

    return {
        'version': '1.0', 'roomId': set_id, 'setId': set_id, 'jobId': job_id, 'revision': revision,
        'reconstructionBackend': 'mapanything-apache', 'sourceClips': source_clips,
        'units': 'estimated_reconstruction_units', 'scaleConfidence': None,
        'coordinateSystem': 'right-handed GLB scene frame; gravity alignment unverified',
        'matrixConvention': 'row-major nested arrays; column vectors; left multiplication',
        'reconstructionToRoom': transform.tolist(), 'roomToReconstruction': inverse.tolist(),
        'roomToARWorld': None,
        'assets': {'visual': 'scene.glb', 'collision': None, 'occlusion': None,
                   'cameras': 'cameras.json', 'frames': 'frames.json'},
        'assetChecksums': {name: compute_file_sha256(file) for name, file in assets.items()},
        'cameraConvention': cameras.get('convention'), 'sourceViewCount': len(views),
        'surfaces': [], 'objects': [], 'spawnZones': [],
        'tracking': {'relocalizationMethod': None, 'readiness': 'unqualified'},
        'physicsReadiness': 'unqualified',
    }


def write_room_package(package, target):
    # result.json is published last by the caller; exclusive creation preserves old rooms.
    serialized = json.dumps(package, indent=2, allow_nan=False)
    destination = Path(target) / 'room-package.json'
    with destination.open('x', encoding='utf-8') as stream:
        stream.write(serialized)
    return destination


from room_package_v2 import (  # noqa: E402,F401
    SCHEMA_VERSION_V2,
    build_room_package_v2,
    is_rigid_transform_4x4,
    migrate_v1_to_v2,
    validate_room_package_v2,
    write_room_package_v2,
)

