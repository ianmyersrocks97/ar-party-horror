"""Migrate a v1 reconstruction output directory to a schema-compliant RoomPackage v2.

CPU only (NumPy/SciPy/trimesh). Input dir is read-only; output goes to --output
(or a fresh temp dir). Real SHA-256 asset hashes, structural landmarks, Minotaur
node bindings, det(R)=+1 transforms, then ``validate_room_package_v2``.

    python migrate_room_package_v2.py INPUT_DIR [--output OUT] [--use-mesh] [--copy-assets]
"""
import argparse
import json
import re
import shutil
import sys
import tempfile
import time
from pathlib import Path

import numpy as np

import room_landmarks
from room_package_v2 import (
    _collect_asset_ref,
    _HEX64,
    build_room_package_v2,
    is_rigid_transform_4x4,
    validate_room_package_v2,
)

PACKAGE_NAME = 'room-package-v2.json'
ALLOWED_MINOTAUR_NODES = frozenset({'tribute-door', 'hall', 'corner-a', 'corner-b', 'hall-fork', 'spine', 'mouth'})
FORBIDDEN_MINOTAUR_NODES = ('cellar-mouth', 'stairwell', 'yard', 'sealed')
FORBIDDEN_MINOTAUR_NODE_SET = frozenset(FORBIDDEN_MINOTAUR_NODES)
MINOTAUR_NODES = ALLOWED_MINOTAUR_NODES | FORBIDDEN_MINOTAUR_NODE_SET
MIN_FORBIDDEN_RADIUS_M = 1.0
# v1 name -> candidate file names, first existing wins.
_ASSET_CANDIDATES = {
    'visual': ('scene.glb', 'room-map.glb'),
    'cameras': ('cameras.json', 'room-cameras.json'),
    'localizationIndex': ('localization-index.npz',),
}
_OBJECT_KIND = {**room_landmarks.FLORENCE2_LABEL_TO_KIND, 'windowpane': 'window'}
# ponytail: handheld-camera height guess only used when no point cloud exists; replace with real floor fit.
_FALLBACK_CAMERA_HEIGHT_M = 1.4


def rotation_aligning_up(up):
    """Proper rotation (det +1) taking unit(up) onto +Y."""
    u = np.asarray(up, dtype=np.float64)
    n = float(np.linalg.norm(u))
    if u.shape != (3,) or not np.isfinite(u).all() or n < 1e-9:
        raise ValueError('up must be a finite non-zero 3-vector')
    u = u / n
    y = np.array([0.0, 1.0, 0.0])
    v = np.cross(u, y)
    s = float(np.linalg.norm(v))
    c = float(u @ y)
    if s < 1e-9:
        # Parallel: identity, or 180 deg about X (det +1) when pointing down.
        return np.eye(3) if c > 0 else np.diag([1.0, -1.0, -1.0])
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k * ((1.0 - c) / (s * s))


def check_node_bindings(bindings, *, require_forbidden=True):
    """Minotaur invariants: <=11 unique graph nodes (7 allowed + 4 forbidden); forbidden nodes present with radius >= 1.0 m."""
    if len(bindings) > len(MINOTAUR_NODES):
        raise ValueError(f'nodeBindings capped at {len(MINOTAUR_NODES)}, got {len(bindings)}')
    seen = set()
    by_id = {}
    for nb in bindings:
        nid = nb['nodeId']
        if nid not in MINOTAUR_NODES:
            raise ValueError(f'nodeId {nid!r} is not a Minotaur graph node')
        if nid in seen:
            raise ValueError(f'duplicate nodeId {nid!r}')
        seen.add(nid)
        by_id[nid] = nb
        if nid in FORBIDDEN_MINOTAUR_NODE_SET and not nb['forbidden']:
            raise ValueError(f'forbidden node {nid!r} must have forbidden=True')
        if nb['forbidden'] and nb['enterRadiusMeters'] < MIN_FORBIDDEN_RADIUS_M:
            raise ValueError(f'forbidden node {nid!r} enterRadiusMeters must be >= {MIN_FORBIDDEN_RADIUS_M}')
    if require_forbidden:
        for fid in FORBIDDEN_MINOTAUR_NODES:
            if fid not in by_id:
                raise ValueError(f'missing required forbidden graph node binding: {fid!r}')
    return bindings


def _build_forbidden_bindings(bounds, forbidden_placements=None, allowed_bindings=None):
    """Build the 4 required Minotaur forbidden graph node bindings inside room bounds."""
    bmin = np.asarray(bounds['min'], dtype=np.float64)
    bmax = np.asarray(bounds['max'], dtype=np.float64)
    span = bmax - bmin
    inset = np.minimum(span * 0.05, 0.15)
    lo = bmin + inset
    hi = bmax - inset
    y = float(np.clip(0.0, bmin[1], bmax[1]))
    mid_x = float((lo[0] + hi[0]) * 0.5)
    mid_z = float((lo[2] + hi[2]) * 0.5)
    candidate_pool = [
        [float(lo[0]), y, float(lo[2])],
        [float(hi[0]), y, float(lo[2])],
        [float(lo[0]), y, float(hi[2])],
        [float(hi[0]), y, float(hi[2])],
        [mid_x, y, float(lo[2])],
        [mid_x, y, float(hi[2])],
        [float(lo[0]), y, mid_z],
        [float(hi[0]), y, mid_z],
    ]
    allowed_pts = [np.asarray(b['position'], dtype=np.float64) for b in (allowed_bindings or ())]
    def _min_dist_to_allowed(pt):
        if not allowed_pts:
            return float('inf')
        p = np.asarray(pt, dtype=np.float64)
        return min(float(np.linalg.norm(p[[0, 2]] - a[[0, 2]])) for a in allowed_pts)
    ranked_pool = sorted(candidate_pool, key=_min_dist_to_allowed, reverse=True)
    default_positions = {fid: ranked_pool[i] for i, fid in enumerate(FORBIDDEN_MINOTAUR_NODES)}
    provisional = forbidden_placements is None
    if forbidden_placements is not None:
        if not isinstance(forbidden_placements, dict):
            raise ValueError('forbidden_placements must be a mapping of forbidden nodeId -> position or spec')
        extra = set(forbidden_placements.keys()) - FORBIDDEN_MINOTAUR_NODE_SET
        if extra:
            raise ValueError(f'unknown forbidden_placements nodeIds: {sorted(extra)}')
    out = []
    for fid in FORBIDDEN_MINOTAUR_NODES:
        if forbidden_placements and fid in forbidden_placements:
            spec = forbidden_placements[fid]
            if isinstance(spec, dict):
                pos = [float(v) for v in spec['position']]
                radius = float(spec.get('enterRadiusMeters', MIN_FORBIDDEN_RADIUS_M))
            else:
                pos = [float(v) for v in spec]
                radius = MIN_FORBIDDEN_RADIUS_M
            if len(pos) != 3 or not all(np.isfinite(pos)):
                raise ValueError(f'forbidden placement for {fid!r} must be a finite 3-vector')
            if any(pos[i] < bounds['min'][i] or pos[i] > bounds['max'][i] for i in range(3)):
                raise ValueError(f'forbidden placement for {fid!r} is outside room bounds')
            if not np.isfinite(radius) or radius < MIN_FORBIDDEN_RADIUS_M:
                raise ValueError(f'forbidden node {fid!r} enterRadiusMeters must be >= {MIN_FORBIDDEN_RADIUS_M}')
            source = 'host_placed'
        else:
            pos = default_positions[fid]
            radius = MIN_FORBIDDEN_RADIUS_M
            source = 'host_placed'
            provisional = True
        out.append({
            'nodeId': fid,
            'landmarkId': None,
            'position': [round(v, 4) for v in pos],
            'enterRadiusMeters': round(radius, 4),
            'exitHysteresisMeters': 0.35,
            'forbidden': True,
            'role': 'forbidden',
            'source': source,
        })
    return out, provisional


def enforce_forbidden_radius(bindings):
    return [{**nb, 'enterRadiusMeters': max(nb['enterRadiusMeters'], MIN_FORBIDDEN_RADIUS_M)} if nb['forbidden'] else nb
            for nb in bindings]


def _read_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def _subsample(points, max_points):
    if len(points) <= max_points:
        return points
    return points[::int(np.ceil(len(points) / max_points))]


def _load_points(src, cameras, use_mesh, max_points):
    """Reconstruction-frame points: mesh (opt-in, heavy) > localization-index xyz > none."""
    if use_mesh:
        import trimesh
        glb = next((src / n for n in _ASSET_CANDIDATES['visual'] if (src / n).is_file()), None)
        if glb is not None:
            geom = trimesh.load(glb, force='scene').to_geometry()
            verts = _subsample(np.asarray(geom.vertices, dtype=np.float64), max_points)
            glb_to_world = np.linalg.inv(np.asarray(cameras['worldToGlb'], dtype=np.float64))
            return verts @ glb_to_world[:3, :3].T + glb_to_world[:3, 3], 'mesh'
    idx = src / 'localization-index.npz'
    if idx.is_file():
        with np.load(idx, allow_pickle=False) as data:
            if 'xyz' in data.files:
                return _subsample(data['xyz'].astype(np.float64), max_points), 'localization-index'
    return np.zeros((0, 3)), 'cameras-only'


def _index_method(src):
    idx = src / 'localization-index.npz'
    if not idx.is_file():
        return None
    with np.load(idx, allow_pickle=False) as data:
        if 'metadata' not in data.files:
            return None
        method = json.loads(str(data['metadata'])).get('method', 'opencv-sift-pnp')
    return 'opencv-sift-pnp' if method.startswith('opencv-sift-pnp') else None


def _migrated_object_landmarks(objects, to_room):
    out = []
    for obj in objects or ():
        if obj.get('hidden'):
            continue
        label = re.sub(r'[\s_-]*\d+$', '', str(obj.get('label', '')).strip().lower())
        kind = _OBJECT_KIND.get(label)
        if kind is None or len(obj.get('position') or ()) != 3:
            continue  # wall/floor/ceiling groups are re-derived structurally
        out.append(room_landmarks._make_landmark(
            kind, str(obj.get('label')), to_room(np.asarray(obj['position'], dtype=np.float64)),
            confidence=0.7, source='migrated_anchor', exclude_from_localization=(kind == 'mirror')))
    return out


def migrate_room_dir(src, output_dir=None, *, room_id=None, map_revision=None, meters_per_unit=None,
                     forbidden_placements=None, use_mesh=False, copy_assets=False, overwrite=False,
                     backend='manual', max_points=200000, seed=42):
    """Return (package, report); writes ``room-package-v2.json`` into output_dir (temp dir if None)."""
    t0 = time.perf_counter()
    src = Path(src).resolve(strict=True)
    out = Path(output_dir).resolve() if output_dir else Path(tempfile.mkdtemp(prefix='room-v2-')).resolve()
    if out == src or src in out.parents or out in src.parents:
        raise ValueError('output must be outside the input dataset (input is read-only)')
    rmap = _read_json(src / 'room-map.json')
    cam_file = next((src / n for n in _ASSET_CANDIDATES['cameras'] if (src / n).is_file()), None)
    if rmap.get('version') not in (1, '1', '1.0') or cam_file is None:
        raise ValueError('Expected a v1 dir with room-map.json (version 1) and room-cameras.json')
    cameras = _read_json(cam_file)
    frame_id = rmap.get('frameId')
    if not isinstance(frame_id, str) or not _HEX64.match(frame_id):
        raise ValueError('room-map.json lacks a valid 64-hex frameId')
    mpu = 1.0 if meters_per_unit is None else float(meters_per_unit)
    if not np.isfinite(mpu) or mpu <= 0:
        raise ValueError('meters_per_unit must be positive and finite')
    if abs(mpu - 1.0) > 1e-6:
        raise ValueError('meters_per_unit != 1.0 is unsupported because RoomPackage v2 requires a rigid det(R)=+1 reconstructionToRoom')

    if 'up' not in rmap or rmap['up'] is None:
        raise ValueError('room-map.json is missing required "up" vector')
    r_align = rotation_aligning_up(rmap['up'])
    cam_centers = np.array([np.asarray(v['cameraToWorldOpenCV'], dtype=np.float64)[:3, 3]
                            for v in cameras.get('views', ())]).reshape(-1, 3) @ r_align.T
    raw_points, point_source = _load_points(src, cameras, use_mesh, max_points)
    points = raw_points @ r_align.T
    t1 = time.perf_counter()

    ext = {'floorY': None, 'ceilingY': None, 'planes': [], 'landmarks': []}
    if len(points) >= 80:
        ext = room_landmarks.extract_structural_landmarks(points, seed=seed)
    floor_y = ext['floorY']
    if floor_y is None:
        floor_y = (float(np.percentile(points[:, 1], 1.0)) if len(points)
                   else float(cam_centers[:, 1].min()) - _FALLBACK_CAMERA_HEIGHT_M if len(cam_centers) else 0.0)
    t2 = time.perf_counter()

    shift = np.array([0.0, -floor_y, 0.0])
    to_room = lambda p: r_align @ np.asarray(p, dtype=np.float64) + shift  # noqa: E731
    transform = np.eye(4)
    transform[:3, :3] = r_align
    transform[:3, 3] = shift

    shaped = np.concatenate([points, cam_centers]) + shift
    if not len(shaped):
        raise ValueError('No points or cameras to bound the room')
    lo, hi = np.percentile(shaped, 0.5, axis=0) - 0.5, np.percentile(shaped, 99.5, axis=0) + 0.5
    mid, span = (lo + hi) / 2, np.clip(hi - lo, 0.6, 100.0)
    bounds = {'min': (mid - span / 2).tolist(), 'max': (mid + span / 2).tolist()}

    def inside(lm):
        return all(bounds['min'][i] <= lm['position'][i] <= bounds['max'][i] for i in range(3))

    structural = [{**lm, 'position': (np.asarray(lm['position']) + shift).tolist()} for lm in ext['landmarks']]
    migrated = _migrated_object_landmarks(rmap.get('objects'), to_room)
    candidates = structural + migrated
    kept_in = [lm for lm in candidates if inside(lm)]
    kept_ids = {id(lm) for lm in kept_in}
    landmarks = room_landmarks.merge_landmarks(
        [lm for lm in structural if id(lm) in kept_ids], [],
        host_placed=[lm for lm in migrated if id(lm) in kept_ids])[:128]
    allowed_bindings = [b for b in room_landmarks.default_node_bindings_from_landmarks(landmarks)
                        if b['nodeId'] in ALLOWED_MINOTAUR_NODES]
    forbidden_bindings, forbidden_provisional = _build_forbidden_bindings(
        bounds, forbidden_placements, allowed_bindings=allowed_bindings)
    bindings = check_node_bindings(enforce_forbidden_radius(allowed_bindings + forbidden_bindings))

    out.mkdir(parents=True, exist_ok=True)
    target = out / PACKAGE_NAME
    if target.exists() and not overwrite:
        raise FileExistsError(f'{target} already exists (pass overwrite=True / --overwrite to replace)')

    asset_root = out if copy_assets else src
    assets = {}
    for key, names in _ASSET_CANDIDATES.items():
        name = next((n for n in names if (src / n).is_file()), None)
        if name is None:
            continue
        if copy_assets:
            candidate_src = (src / name).resolve(strict=True)
            if src not in candidate_src.parents:
                raise ValueError(f'Asset {name!r} resolves outside input directory')
            dest_asset = out / name
            if dest_asset.exists() and not overwrite:
                raise FileExistsError(f'{dest_asset} already exists (pass overwrite=True / --overwrite to replace)')
            shutil.copy2(candidate_src, dest_asset)
        assets[key] = _collect_asset_ref(asset_root, name)

    def _safe_rev(val, label):
        if val is None:
            return 0
        if isinstance(val, bool) or not isinstance(val, int) or val < 0:
            raise ValueError(f'room-map.json {label} must be a non-negative integer')
        return val

    if map_revision is not None:
        resolved_rev = int(map_revision)
        if resolved_rev < 0:
            raise ValueError('map_revision must be >= 0')
    else:
        base_rev = max(_safe_rev(rmap.get('revision'), 'revision'), _safe_rev(rmap.get('editsRevision'), 'editsRevision'))
        resolved_rev = base_rev + 1

    glb_note = ' visual GLB uses worldToGlb frame.' if 'visual' in assets and 'worldToGlb' in cameras else ''
    forb_note = ' Provisional forbidden zones require host review.' if forbidden_provisional else ' Host forbidden zones set.'
    notes = ('Migrated from v1 room-map; scale ' + ('assumed 1 unit = 1 m (uncalibrated); ' if meters_per_unit is None
             else '1.0 m/unit; ') + f'points: {point_source}; floor-aligned; collision/occlusion not generated.'
             + glb_note + forb_note + (' Assets copied.' if copy_assets else ' Assets hashed in source dir.'))
    package = build_room_package_v2(
        room_id=(room_id or src.name)[:100], frame_id=frame_id, map_revision=resolved_rev,
        reconstruction_to_room=transform.tolist(), bounds=bounds, landmarks=landmarks, node_bindings=bindings,
        job_id=(rmap.get('sourceJob') or None) and str(rmap['sourceJob'])[:100], reconstruction_backend=backend,
        tracking={'relocalizationMethod': _index_method(src), 'readiness': 'unqualified', 'physicalPhoneQualified': False},
        extra_assets=assets)
    package['provenance'] = {'migratedFromVersion': '1.0', 'sourceScaleMetersPerUnit': mpu if meters_per_unit else None,
                             'notes': notes[:500]}
    validate_room_package_v2(package)
    for key in ('reconstructionToRoom', 'roomToReconstruction'):
        assert is_rigid_transform_4x4(package[key])  # det(R) = +1 re-check on the written values
    payload = json.dumps(package, indent=2, allow_nan=False)
    with open(target, 'w' if overwrite else 'x', encoding='utf-8') as fh:
        fh.write(payload)
    validate_room_package_v2(json.loads(target.read_text(encoding='utf-8')))

    kinds = {}
    for lm in landmarks:
        kinds[lm['kind']] = kinds.get(lm['kind'], 0) + 1
    t3 = time.perf_counter()
    return package, {
        'inputDir': str(src), 'packagePath': str(target), 'pointSource': point_source, 'pointCount': int(len(points)),
        'cameraCount': int(len(cam_centers)), 'floorY': floor_y, 'ceilingY': ext['ceilingY'],
        'planeCount': len(ext['planes']), 'landmarkCounts': kinds, 'landmarkTotal': len(landmarks),
        'nodeBindings': [b['nodeId'] for b in bindings], 'forbiddenPlacementsProvisional': forbidden_provisional,
        'mapRevision': resolved_rev,
        'droppedOutOfBounds': len(candidates) - len(kept_in),
        'assets': {k: v['sha256'][:12] for k, v in package['assets'].items() if v},
        'detR': float(np.linalg.det(np.asarray(package['reconstructionToRoom'])[:3, :3])),
        'timingsMs': {'load': (t1 - t0) * 1e3, 'landmarks': (t2 - t1) * 1e3, 'package': (t3 - t2) * 1e3, 'total': (t3 - t0) * 1e3},
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('input', type=Path)
    ap.add_argument('--output', type=Path, help='output dir (default: new temp dir); never the input dir')
    ap.add_argument('--room-id', help='must match host roomId when uploading via PUT /api/rooms/:id/package')
    ap.add_argument('--map-revision', type=int, help='override output mapRevision (default: max(revision, editsRevision) + 1)')
    ap.add_argument('--meters-per-unit', type=float)
    ap.add_argument('--forbidden-placements', type=Path, help='optional JSON mapping forbidden nodeIds to [x,y,z] or {position, enterRadiusMeters}')
    ap.add_argument('--use-mesh', action='store_true', help='extract landmarks from the GLB (slow on 70 MB+ meshes)')
    ap.add_argument('--copy-assets', action='store_true')
    ap.add_argument('--overwrite', action='store_true', help='allow replacing an existing room-package-v2.json')
    ap.add_argument('--backend', default='manual')
    ap.add_argument('--max-points', type=int, default=200000)
    args = ap.parse_args(argv)
    forb = _read_json(args.forbidden_placements) if args.forbidden_placements else None
    _, report = migrate_room_dir(
        args.input, args.output, room_id=args.room_id, map_revision=args.map_revision,
        meters_per_unit=args.meters_per_unit, forbidden_placements=forb, use_mesh=args.use_mesh,
        copy_assets=args.copy_assets, overwrite=args.overwrite, backend=args.backend, max_points=args.max_points,
    )
    print(json.dumps(report, indent=2))
    return 0


if __name__ == '__main__':
    sys.exit(main())
