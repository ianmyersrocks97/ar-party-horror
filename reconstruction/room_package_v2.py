"""Canonical RoomPackage v2 schema validator, builder, and v1.0->v2 migration.

Matches shared/room-package-v2.schema.json and host/src/room-package-v2.ts.
"""
import hashlib
import json
import math
import re
from pathlib import Path, PurePosixPath, PureWindowsPath

import numpy as np

SCHEMA_VERSION_V2 = 'haunt-room-package/2.0'
VERSION_V2 = '2.0'
COORDINATE_SYSTEM_V2 = 'right-handed; +X right; +Y up; -Z forward'
MATRIX_CONVENTION_V2 = 'row-major nested 4x4; column vectors; left multiplication'

COMMERCIAL_RECON_BACKENDS = frozenset({
    'mapanything-apache',
    'arcore-tracked-scan',
    'sandbox-synthetic',
    'manual',
})
LANDMARK_KINDS = frozenset({
    'door',
    'corner',
    'light_fixture',
    'window',
    'mirror',
    'surface',
    'vent',
    'custom',
})
LANDMARK_SOURCES = frozenset({
    'detected',
    'host_placed',
    'migrated_anchor',
    'sandbox_fixture',
})
NODE_BINDING_ROLES = frozenset({
    'spawn',
    'tribute_door',
    'exit_door',
    'offering_spot',
    'patrol',
    'cover',
    'hazard',
    'forbidden',
})
NODE_BINDING_SOURCES = frozenset({
    'auto_landmark',
    'host_placed',
    'sandbox_fixture',
})
RELOCALIZATION_METHODS = frozenset({
    'xfeat-lightglue-pnp',
    'aliked-lightglue-pnp',
    'opencv-sift-pnp',
    'arcore-tracked-scan',
    'simulated',
})
TRACKING_READINESS = frozenset({
    'unqualified',
    'simulated',
    'pc_verified',
    'physical_qualified',
})
PHYSICS_READINESS = frozenset({
    'unqualified',
    'simulated',
    'mesh_verified',
})
FORBIDDEN_IDS = frozenset({'__proto__', 'constructor', 'prototype'})

_HEX64 = re.compile(r'^[0-9a-f]{64}$')
_SAFE_ID = re.compile(r'^[a-zA-Z0-9_-]{1,64}$')
_SAFE_PATH_CHARS = re.compile(r'^[A-Za-z0-9._/-]+$')

_REQUIRED_KEYS = frozenset({
    'schemaVersion',
    'version',
    'roomId',
    'frameId',
    'mapRevision',
    'jobId',
    'setId',
    'reconstructionBackend',
    'units',
    'metersPerUnit',
    'scaleConfidence',
    'coordinateSystem',
    'up',
    'matrixConvention',
    'reconstructionToRoom',
    'roomToReconstruction',
    'roomToARWorld',
    'bounds',
    'actorClearanceMeters',
    'assets',
    'landmarks',
    'nodeBindings',
    'tracking',
    'physicsReadiness',
    'sourceClips',
})
_ALLOWED_KEYS = _REQUIRED_KEYS | frozenset({'provenance'})
_ASSET_KEYS = ('visual', 'collision', 'occlusion', 'cameras', 'frames', 'localizationIndex')


def _is_real_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(float(value))


def _is_vec(value, length):
    return isinstance(value, list) and len(value) == length and all(_is_real_number(v) for v in value)


def _is_safe_rel_posix_path(value):
    if not isinstance(value, str) or not value or len(value) > 240:
        return False
    if value.startswith('/') or '\\' in value or PureWindowsPath(value).drive:
        return False
    if not _SAFE_PATH_CHARS.match(value):
        return False
    parts = PurePosixPath(value).parts
    if not parts:
        return False
    return all(seg not in ('', '.', '..') for seg in value.split('/'))


def _is_safe_id(value):
    return isinstance(value, str) and bool(_SAFE_ID.match(value)) and value not in FORBIDDEN_IDS


def _sha256_file(filepath):
    digest = hashlib.sha256()
    with Path(filepath).open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def is_rigid_transform_4x4(matrix, tol=1e-4):
    """Return True iff matrix is a finite 4x4 affine rigid transform with R^T R = I and det(R) = +1."""
    if not isinstance(matrix, list) or len(matrix) != 4:
        return False
    for row in matrix:
        if not isinstance(row, list) or len(row) != 4 or not all(_is_real_number(v) for v in row):
            return False
    arr = np.asarray(matrix, dtype=np.float64)
    if not np.isfinite(arr).all():
        return False
    if not np.allclose(arr[3], [0.0, 0.0, 0.0, 1.0], atol=tol, rtol=0.0):
        return False
    rot = arr[:3, :3]
    if not np.allclose(rot.T @ rot, np.eye(3), atol=tol, rtol=0.0):
        return False
    return abs(float(np.linalg.det(rot)) - 1.0) <= tol


def _invert_rigid_4x4(matrix):
    arr = np.asarray(matrix, dtype=np.float64)
    rot = arr[:3, :3]
    trans = arr[:3, 3]
    inv = np.eye(4, dtype=np.float64)
    inv[:3, :3] = rot.T
    inv[:3, 3] = -(rot.T @ trans)
    return inv.tolist()


def _validate_asset_ref(ref, name):
    if ref is None:
        return
    if not isinstance(ref, dict) or set(ref.keys()) != {'path', 'sha256', 'bytes'}:
        raise ValueError(f'assets.{name} must be null or {{path, sha256, bytes}}')
    if not _is_safe_rel_posix_path(ref['path']):
        raise ValueError(f'Unsafe asset path for assets.{name}: {ref["path"]!r}')
    if not isinstance(ref['sha256'], str) or not _HEX64.match(ref['sha256']):
        raise ValueError(f'Invalid sha256 for assets.{name}')
    if type(ref['bytes']) is not int or ref['bytes'] < 1:
        raise ValueError(f'Invalid byte size for assets.{name}')


def _validate_aabb(box, label):
    if not isinstance(box, dict) or set(box.keys()) != {'min', 'max'}:
        raise ValueError(f'{label} must have exact keys min and max')
    if not _is_vec(box['min'], 3) or not _is_vec(box['max'], 3):
        raise ValueError(f'{label} min/max must be finite 3-element arrays')


def _point_in_bounds(pos, bounds):
    return all(bounds['min'][i] <= pos[i] <= bounds['max'][i] for i in range(3))


def validate_room_package_v2(package):
    """Validate a RoomPackage v2 dict strictly; raise ValueError on any violation."""
    if not isinstance(package, dict):
        raise ValueError('RoomPackage v2 must be a dict')
    missing = _REQUIRED_KEYS - set(package.keys())
    extra = set(package.keys()) - _ALLOWED_KEYS
    if missing:
        raise ValueError(f'Missing required keys: {sorted(missing)}')
    if extra:
        raise ValueError(f'Unexpected extra keys: {sorted(extra)}')

    if package['schemaVersion'] != SCHEMA_VERSION_V2 or package['version'] != VERSION_V2:
        raise ValueError('Invalid RoomPackage v2 schemaVersion/version')
    if not isinstance(package['roomId'], str) or not (1 <= len(package['roomId']) <= 100):
        raise ValueError('roomId must be a string of length 1..100')
    if not isinstance(package['frameId'], str) or not _HEX64.match(package['frameId']):
        raise ValueError('frameId must be a 64-character lowercase hex string')
    if type(package['mapRevision']) is not int or package['mapRevision'] < 0:
        raise ValueError('mapRevision must be a non-negative integer')
    for opt_id in ('jobId', 'setId'):
        val = package[opt_id]
        if val is not None and (not isinstance(val, str) or not (1 <= len(val) <= 100)):
            raise ValueError(f'{opt_id} must be null or a string of length 1..100')
    if package['reconstructionBackend'] not in COMMERCIAL_RECON_BACKENDS:
        raise ValueError(f'Unsupported or non-commercial backend: {package["reconstructionBackend"]!r}')
    if package['units'] != 'meters':
        raise ValueError('RoomPackage v2 units must be "meters"')
    if type(package['metersPerUnit']) not in (int, float) or isinstance(package['metersPerUnit'], bool) or package['metersPerUnit'] != 1:
        raise ValueError('RoomPackage v2 metersPerUnit must be 1')
    sc = package['scaleConfidence']
    if sc is not None and (not _is_real_number(sc) or not (0.0 <= float(sc) <= 1.0)):
        raise ValueError('scaleConfidence must be null or in [0, 1]')
    if package['coordinateSystem'] != COORDINATE_SYSTEM_V2:
        raise ValueError('Invalid coordinateSystem for RoomPackage v2')
    if package['up'] != [0, 1, 0]:
        raise ValueError('up vector must be [0, 1, 0]')
    if package['matrixConvention'] != MATRIX_CONVENTION_V2:
        raise ValueError('Invalid matrixConvention for RoomPackage v2')
    if package['roomToARWorld'] is not None:
        raise ValueError('roomToARWorld must be null (runtime-local per phone only)')

    if not is_rigid_transform_4x4(package['reconstructionToRoom']):
        raise ValueError('reconstructionToRoom must be a strict rigid 4x4 transform (R^T R = I, det(R) = +1)')
    if not is_rigid_transform_4x4(package['roomToReconstruction']):
        raise ValueError('roomToReconstruction must be a strict rigid 4x4 transform (R^T R = I, det(R) = +1)')
    prod = np.asarray(package['reconstructionToRoom'], dtype=np.float64) @ np.asarray(package['roomToReconstruction'], dtype=np.float64)
    if not np.allclose(prod, np.eye(4), atol=1e-5, rtol=0.0):
        raise ValueError('roomToReconstruction must be the strict inverse of reconstructionToRoom')

    bounds = package['bounds']
    _validate_aabb(bounds, 'bounds')
    for i in range(3):
        span = float(bounds['max'][i]) - float(bounds['min'][i])
        if not (bounds['min'][i] < bounds['max'][i]) or span < 0.5 or span > 100.0:
            raise ValueError(f'bounds axis {i} must satisfy min < max with span in [0.5, 100.0] meters')

    clearance = package['actorClearanceMeters']
    if not _is_real_number(clearance) or not (0.1 <= float(clearance) <= 2.0):
        raise ValueError('actorClearanceMeters must be in [0.1, 2.0]')

    assets = package['assets']
    if not isinstance(assets, dict) or set(assets.keys()) != set(_ASSET_KEYS):
        raise ValueError('assets must contain exact keys visual, collision, occlusion, cameras, frames, localizationIndex')
    for key in _ASSET_KEYS:
        _validate_asset_ref(assets[key], key)

    landmarks = package['landmarks']
    if not isinstance(landmarks, list) or len(landmarks) > 128:
        raise ValueError('landmarks must be a list of at most 128 items')
    lm_keys = {'id', 'kind', 'label', 'position', 'rotation', 'normal', 'bounds', 'confidence', 'source', 'excludeFromLocalization'}
    landmark_ids = set()
    for lm in landmarks:
        if not isinstance(lm, dict) or set(lm.keys()) != lm_keys:
            raise ValueError('Invalid landmark object shape')
        if not _is_safe_id(lm['id']):
            raise ValueError(f'Invalid landmark id: {lm["id"]!r}')
        if lm['id'] in landmark_ids:
            raise ValueError(f'Duplicate landmark id: {lm["id"]}')
        landmark_ids.add(lm['id'])
        if lm['kind'] not in LANDMARK_KINDS:
            raise ValueError(f'Invalid landmark kind: {lm["kind"]!r}')
        if not isinstance(lm['label'], str) or not (1 <= len(lm['label']) <= 80):
            raise ValueError(f'Invalid landmark label for {lm["id"]}')
        if not _is_vec(lm['position'], 3) or not _point_in_bounds(lm['position'], bounds):
            raise ValueError(f'Landmark {lm["id"]} position is invalid or outside room bounds')
        if not _is_vec(lm['rotation'], 4) or abs(float(np.linalg.norm(lm['rotation'])) - 1.0) > 1e-3:
            raise ValueError(f'Landmark {lm["id"]} rotation must be a unit quaternion')
        if lm['normal'] is not None:
            if not _is_vec(lm['normal'], 3) or abs(float(np.linalg.norm(lm['normal'])) - 1.0) > 1e-3:
                raise ValueError(f'Landmark {lm["id"]} normal must be a unit vector')
        if lm['bounds'] is not None:
            _validate_aabb(lm['bounds'], f'landmark {lm["id"]} bounds')
            if any(lm['bounds']['min'][i] > lm['bounds']['max'][i] for i in range(3)):
                raise ValueError(f'Landmark {lm["id"]} bounds are inverted')
        if not _is_real_number(lm['confidence']) or not (0.0 <= float(lm['confidence']) <= 1.0):
            raise ValueError(f'Landmark {lm["id"]} confidence must be in [0, 1]')
        if lm['source'] not in LANDMARK_SOURCES:
            raise ValueError(f'Invalid landmark source: {lm["source"]!r}')
        if type(lm['excludeFromLocalization']) is not bool:
            raise ValueError(f'Landmark {lm["id"]} excludeFromLocalization must be boolean')

    node_bindings = package['nodeBindings']
    if not isinstance(node_bindings, list) or len(node_bindings) > 64:
        raise ValueError('nodeBindings must be a list of at most 64 items')
    nb_keys = {'nodeId', 'landmarkId', 'position', 'enterRadiusMeters', 'exitHysteresisMeters', 'forbidden', 'role', 'source'}
    node_ids = set()
    for nb in node_bindings:
        if not isinstance(nb, dict) or set(nb.keys()) != nb_keys:
            raise ValueError('Invalid nodeBinding object shape')
        if not isinstance(nb['nodeId'], str) or not (1 <= len(nb['nodeId']) <= 64):
            raise ValueError('nodeBinding nodeId must be length 1..64')
        if nb['nodeId'] in node_ids:
            raise ValueError(f'Duplicate nodeBinding nodeId: {nb["nodeId"]}')
        node_ids.add(nb['nodeId'])
        if nb['landmarkId'] is not None:
            if not _is_safe_id(nb['landmarkId']) or nb['landmarkId'] not in landmark_ids:
                raise ValueError(f'nodeBinding {nb["nodeId"]} references unknown landmarkId: {nb["landmarkId"]!r}')
        if not _is_vec(nb['position'], 3) or not _point_in_bounds(nb['position'], bounds):
            raise ValueError(f'nodeBinding {nb["nodeId"]} position is invalid or outside room bounds')
        if not _is_real_number(nb['enterRadiusMeters']) or not (0.25 <= float(nb['enterRadiusMeters']) <= 10.0):
            raise ValueError(f'nodeBinding {nb["nodeId"]} enterRadiusMeters must be in [0.25, 10]')
        if not _is_real_number(nb['exitHysteresisMeters']) or not (0.05 <= float(nb['exitHysteresisMeters']) <= 5.0):
            raise ValueError(f'nodeBinding {nb["nodeId"]} exitHysteresisMeters must be in [0.05, 5]')
        if type(nb['forbidden']) is not bool:
            raise ValueError(f'nodeBinding {nb["nodeId"]} forbidden must be boolean')
        if nb['role'] is not None and nb['role'] not in NODE_BINDING_ROLES:
            raise ValueError(f'Invalid nodeBinding role: {nb["role"]!r}')
        if nb['source'] not in NODE_BINDING_SOURCES:
            raise ValueError(f'Invalid nodeBinding source: {nb["source"]!r}')

    tracking = package['tracking']
    if not isinstance(tracking, dict) or set(tracking.keys()) != {'relocalizationMethod', 'readiness', 'physicalPhoneQualified'}:
        raise ValueError('Invalid tracking block')
    if tracking['relocalizationMethod'] is not None and tracking['relocalizationMethod'] not in RELOCALIZATION_METHODS:
        raise ValueError(f'Invalid relocalizationMethod: {tracking["relocalizationMethod"]!r}')
    if tracking['readiness'] not in TRACKING_READINESS:
        raise ValueError(f'Invalid tracking readiness: {tracking["readiness"]!r}')
    if type(tracking['physicalPhoneQualified']) is not bool:
        raise ValueError('tracking.physicalPhoneQualified must be boolean')

    if package['physicsReadiness'] not in PHYSICS_READINESS:
        raise ValueError(f'Invalid physicsReadiness: {package["physicsReadiness"]!r}')

    clips = package['sourceClips']
    if not isinstance(clips, list):
        raise ValueError('sourceClips must be a list')
    for clip in clips:
        if not isinstance(clip, dict) or set(clip.keys()) != {'clipId', 'sha256', 'bytes'}:
            raise ValueError('Invalid sourceClip entry')
        if not isinstance(clip['clipId'], str) or not (1 <= len(clip['clipId']) <= 100):
            raise ValueError('Invalid sourceClip clipId')
        if not isinstance(clip['sha256'], str) or not _HEX64.match(clip['sha256']):
            raise ValueError('Invalid sourceClip sha256')
        if type(clip['bytes']) is not int or clip['bytes'] < 1:
            raise ValueError('Invalid sourceClip bytes')

    if 'provenance' in package:
        prov = package['provenance']
        if not isinstance(prov, dict) or not set(prov.keys()).issubset({'migratedFromVersion', 'sourceScaleMetersPerUnit', 'notes'}):
            raise ValueError('Invalid provenance block')
        if 'migratedFromVersion' in prov and prov['migratedFromVersion'] not in ('1.0', 'anchor-schema', 'haunt-metric-sandbox/1'):
            raise ValueError('Invalid provenance.migratedFromVersion')
        if 'sourceScaleMetersPerUnit' in prov:
            sv = prov['sourceScaleMetersPerUnit']
            if sv is not None and (not _is_real_number(sv) or float(sv) <= 0):
                raise ValueError('Invalid provenance.sourceScaleMetersPerUnit')
        if 'notes' in prov and (not isinstance(prov['notes'], str) or len(prov['notes']) > 500):
            raise ValueError('Invalid provenance.notes')

    return package


def _collect_asset_ref(root, rel_name):
    if rel_name is None:
        return None
    if not _is_safe_rel_posix_path(rel_name):
        raise ValueError(f'Unsafe asset path: {rel_name!r}')
    candidate = (root / rel_name).resolve()
    if root not in candidate.parents or not candidate.is_file() or candidate.stat().st_size < 1:
        raise ValueError(f'Asset missing or outside room directory: {rel_name!r}')
    return {
        'path': rel_name,
        'sha256': _sha256_file(candidate),
        'bytes': candidate.stat().st_size,
    }


def build_room_package_v2(
    *,
    room_id,
    frame_id,
    map_revision=0,
    output_dir=None,
    reconstruction_to_room=None,
    bounds=None,
    landmarks=None,
    node_bindings=None,
    job_id=None,
    set_id=None,
    clips=None,
    reconstruction_backend='mapanything-apache',
    scale_confidence=None,
    tracking=None,
    physics_readiness='unqualified',
    extra_assets=None,
    actor_clearance_meters=0.3,
):
    transform = np.eye(4, dtype=np.float64).tolist() if reconstruction_to_room is None else reconstruction_to_room
    if not is_rigid_transform_4x4(transform):
        raise ValueError('reconstruction_to_room must be a strict rigid 4x4 transform (R^T R = I, det(R) = +1)')
    inverse = _invert_rigid_4x4(transform)

    assets = {key: None for key in _ASSET_KEYS}
    if output_dir is not None:
        root = Path(output_dir).resolve(strict=True)
        defaults = {
            'visual': 'scene.glb',
            'collision': 'collision.glb',
            'occlusion': 'occlusion.glb',
            'cameras': 'cameras.json',
            'frames': 'frames.json',
            'localizationIndex': 'localization-index.npz',
        }
        for key, default_name in defaults.items():
            chosen = (extra_assets or {}).get(key, default_name)
            if chosen is not None and (root / chosen).is_file():
                assets[key] = _collect_asset_ref(root, chosen)
    elif extra_assets:
        for key, value in extra_assets.items():
            if key in assets:
                assets[key] = value

    source_clips = []
    for clip in clips or []:
        if 'sha256' in clip and 'bytes' in clip:
            source_clips.append({'clipId': clip['clipId'], 'sha256': clip['sha256'], 'bytes': clip['bytes']})
        else:
            file = Path(clip['filePath'])
            source_clips.append({
                'clipId': clip['clipId'],
                'sha256': _sha256_file(file),
                'bytes': file.stat().st_size,
            })

    package = {
        'schemaVersion': SCHEMA_VERSION_V2,
        'version': VERSION_V2,
        'roomId': room_id,
        'frameId': frame_id,
        'mapRevision': map_revision,
        'jobId': job_id,
        'setId': set_id,
        'reconstructionBackend': reconstruction_backend,
        'units': 'meters',
        'metersPerUnit': 1,
        'scaleConfidence': scale_confidence,
        'coordinateSystem': COORDINATE_SYSTEM_V2,
        'up': [0, 1, 0],
        'matrixConvention': MATRIX_CONVENTION_V2,
        'reconstructionToRoom': transform,
        'roomToReconstruction': inverse,
        'roomToARWorld': None,
        'bounds': bounds if bounds is not None else {'min': [-10.0, -2.0, -10.0], 'max': [10.0, 6.0, 10.0]},
        'actorClearanceMeters': actor_clearance_meters,
        'assets': assets,
        'landmarks': list(landmarks or []),
        'nodeBindings': list(node_bindings or []),
        'tracking': tracking if tracking is not None else {
            'relocalizationMethod': None,
            'readiness': 'unqualified',
            'physicalPhoneQualified': False,
        },
        'physicsReadiness': physics_readiness,
        'sourceClips': source_clips,
    }
    return validate_room_package_v2(package)


def migrate_v1_to_v2(
    v1_package,
    *,
    frame_id=None,
    meters_per_unit=None,
    bounds=None,
    landmarks=None,
    node_bindings=None,
    asset_sizes=None,
    notes=None,
):
    if not isinstance(v1_package, dict) or v1_package.get('version') != '1.0':
        raise ValueError('Expected a RoomPackage v1.0 dict')
    backend = v1_package.get('reconstructionBackend')
    if backend not in COMMERCIAL_RECON_BACKENDS:
        raise ValueError(f'Rejected non-commercial or unsupported backend: {backend!r}')
    room_id = v1_package.get('roomId')
    revision = v1_package.get('revision')
    if not isinstance(room_id, str) or not room_id.strip():
        raise ValueError('v1 package requires non-empty roomId')
    if type(revision) is not int or revision < 1:
        raise ValueError('v1 package revision must be a positive integer')

    raw_mat = v1_package.get('reconstructionToRoom')
    if not isinstance(raw_mat, list) or len(raw_mat) != 4 or not all(isinstance(r, list) and len(r) == 4 for r in raw_mat):
        raise ValueError('v1 reconstructionToRoom must be a 4x4 matrix')
    arr = np.asarray(raw_mat, dtype=np.float64)
    if not np.isfinite(arr).all() or not np.allclose(arr[3], [0, 0, 0, 1], atol=1e-6, rtol=0):
        raise ValueError('v1 reconstructionToRoom must be finite affine 4x4')
    rot = arr[:3, :3]
    det = float(np.linalg.det(rot))
    if not math.isfinite(det) or det <= 0.0:
        raise ValueError('v1 reconstructionToRoom cannot be a reflection or singular matrix (det(R) must be > 0)')
    col_norms = [float(np.linalg.norm(rot[:, c])) for c in range(3)]
    scale = col_norms[0]
    if scale <= 1e-6 or any(abs(n / scale - 1.0) > 1e-4 for n in col_norms):
        raise ValueError('v1 reconstructionToRoom upper 3x3 must be a uniform positive similarity/rotation')
    for i in range(3):
        for j in range(i + 1, 3):
            if abs(float(np.dot(rot[:, i], rot[:, j]))) / (scale * scale) > 1e-4:
                raise ValueError('v1 reconstructionToRoom upper 3x3 columns must be orthogonal')
    if meters_per_unit is not None and (not _is_real_number(meters_per_unit) or float(meters_per_unit) <= 0.0):
        raise ValueError('meters_per_unit must be positive and finite')
    is_unit = abs(scale - 1.0) <= 1e-4
    if not is_unit and meters_per_unit is None:
        raise ValueError('v1 reconstructionToRoom has non-unit scale; supply meters_per_unit')
    t_scale = float(meters_per_unit) if meters_per_unit is not None else 1.0
    rigid = np.eye(4, dtype=np.float64)
    rigid[:3, :3] = rot / scale
    rigid[:3, 3] = arr[:3, 3] * t_scale

    checksums = v1_package.get('assetChecksums') or {}
    raw_assets = v1_package.get('assets') or {}
    sizes = asset_sizes or {}
    assets = {}
    for key in _ASSET_KEYS:
        rel = raw_assets.get(key)
        if rel is None:
            assets[key] = None
            continue
        if not _is_safe_rel_posix_path(rel):
            raise ValueError(f'Unsafe v1 asset path: {rel!r}')
        sha = checksums.get(rel)
        if not isinstance(sha, str) or not _HEX64.match(sha):
            raise ValueError(f'Missing or invalid checksum for v1 asset: {rel!r}')
        byte_count = sizes.get(rel, 1)
        assets[key] = {'path': rel, 'sha256': sha, 'bytes': int(byte_count)}

    resolved_frame_id = frame_id
    if resolved_frame_id is None:
        digest_input = json.dumps(
            {'roomId': room_id.strip(), 'revision': revision, 'assetChecksums': checksums},
            sort_keys=True,
            separators=(',', ':'),
        ).encode('utf-8')
        resolved_frame_id = hashlib.sha256(digest_input).hexdigest()

    prov = {
        'migratedFromVersion': '1.0',
        'sourceScaleMetersPerUnit': float(meters_per_unit) if meters_per_unit is not None else (1.0 if is_unit else None),
    }
    if notes:
        prov['notes'] = notes

    package = {
        'schemaVersion': SCHEMA_VERSION_V2,
        'version': VERSION_V2,
        'roomId': room_id.strip(),
        'frameId': resolved_frame_id,
        'mapRevision': revision,
        'jobId': v1_package.get('jobId'),
        'setId': v1_package.get('setId'),
        'reconstructionBackend': backend,
        'units': 'meters',
        'metersPerUnit': 1,
        'scaleConfidence': v1_package.get('scaleConfidence'),
        'coordinateSystem': COORDINATE_SYSTEM_V2,
        'up': [0, 1, 0],
        'matrixConvention': MATRIX_CONVENTION_V2,
        'reconstructionToRoom': rigid.tolist(),
        'roomToReconstruction': _invert_rigid_4x4(rigid.tolist()),
        'roomToARWorld': None,
        'bounds': bounds if bounds is not None else {'min': [-10.0, -2.0, -10.0], 'max': [10.0, 6.0, 10.0]},
        'actorClearanceMeters': 0.3,
        'assets': assets,
        'landmarks': list(landmarks or []),
        'nodeBindings': list(node_bindings or []),
        'tracking': {
            'relocalizationMethod': None,
            'readiness': 'unqualified',
            'physicalPhoneQualified': False,
        },
        'physicsReadiness': 'unqualified',
        'sourceClips': list(v1_package.get('sourceClips') or []),
        'provenance': prov,
    }
    return validate_room_package_v2(package)


def write_room_package_v2(package, target, *, overwrite=False):
    validated = validate_room_package_v2(package)
    serialized = json.dumps(validated, indent=2, allow_nan=False)
    destination = Path(target) / 'room-package.json'
    mode = 'w' if overwrite else 'x'
    with destination.open(mode, encoding='utf-8') as stream:
        stream.write(serialized)
    return destination
