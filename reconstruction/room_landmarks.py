"""Commercial-safe structural landmark extraction and open-vocabulary grounding.

Pure NumPy/SciPy implementation (MIT/BSD safe). Uses deterministic RANSAC for
floor, ceiling, wall planes, room corners, and doorway openings, plus a
Florence-2 (MIT) grounding adapter that excludes mirrors and people from
localization. Never downloads or invokes non-commercial weights.
"""
import math
import re

import numpy as np

_UNIT_QUAT = [0.0, 0.0, 0.0, 1.0]
_SAFE_KIND_SLUG = re.compile(r'[^a-z0-9_]+')

FLORENCE2_LABEL_TO_KIND = {
    'door': 'door',
    'doorway': 'door',
    'entryway': 'door',
    'light fixture': 'light_fixture',
    'ceiling light': 'light_fixture',
    'lamp': 'light_fixture',
    'chandelier': 'light_fixture',
    'light': 'light_fixture',
    'window': 'window',
    'mirror': 'mirror',
    'table': 'surface',
    'desk': 'surface',
    'counter': 'surface',
    'shelf': 'surface',
    'vent': 'vent',
}
EXCLUDED_LOCALIZATION_LABELS = frozenset({'person', 'human', 'reflection', 'mirror'})


def _normalize(vec):
    arr = np.asarray(vec, dtype=np.float64)
    norm = float(np.linalg.norm(arr))
    if norm < 1e-12:
        raise ValueError('Cannot normalize zero-length vector.')
    return arr / norm


def _fit_plane_svd(points):
    centroid = points.mean(axis=0)
    _, _, vt = np.linalg.svd(points - centroid, full_matrices=False)
    normal = _normalize(vt[-1])
    d = float(np.dot(normal, centroid))
    return normal, d


def _ransac_plane(points, dist_thresh, iterations, rng):
    n_pts = len(points)
    if n_pts < 3:
        return None, 0.0, np.zeros(n_pts, dtype=bool)
    sample_count = min(n_pts, 15000)
    if sample_count < n_pts:
        sub_idx = rng.choice(n_pts, size=sample_count, replace=False)
        sample_pts = points[sub_idx]
    else:
        sample_pts = points

    best_count = 0
    best_normal = None
    best_d = 0.0
    m = len(sample_pts)
    for _ in range(iterations):
        tri = rng.choice(m, size=3, replace=False)
        p0, p1, p2 = sample_pts[tri]
        cross = np.cross(p1 - p0, p2 - p0)
        norm = float(np.linalg.norm(cross))
        if norm < 1e-9:
            continue
        normal = cross / norm
        d = float(np.dot(normal, p0))
        dists = np.abs(sample_pts @ normal - d)
        count = int((dists <= dist_thresh).sum())
        if count > best_count:
            best_count = count
            best_normal = normal
            best_d = d

    if best_normal is None:
        return None, 0.0, np.zeros(n_pts, dtype=bool)

    mask = np.abs(points @ best_normal - best_d) <= dist_thresh
    if int(mask.sum()) >= 3:
        refined_n, refined_d = _fit_plane_svd(points[mask])
        mask = np.abs(points @ refined_n - refined_d) <= dist_thresh
        best_normal, best_d = refined_n, refined_d
    return best_normal, best_d, mask


def _detect_wall_doors(wall_pts, wall_normal, wall_origin, up, floor_y, ceiling_y):
    tangent = _normalize(np.cross(up, wall_normal))
    rel = wall_pts - wall_origin
    u = rel @ tangent
    v = (wall_pts @ up) - floor_y
    band = (v >= 0.15) & (v <= 1.75)
    if int(band.sum()) < 20:
        return []
    u_min = float(u.min())
    u_max = float(u.max())
    bin_w = 0.05
    n_bins = int(math.floor((u_max - u_min) / bin_w)) + 1
    if n_bins < 18:
        return []
    hist_band, _ = np.histogram(u[band], bins=n_bins, range=(u_min, u_min + n_bins * bin_w))
    occ = hist_band >= 2
    max_height_by_bin = np.full(n_bins, -np.inf, dtype=np.float64)
    bin_ids = np.clip(np.floor((u - u_min) / bin_w).astype(np.int32), 0, n_bins - 1)
    np.maximum.at(max_height_by_bin, bin_ids, v)

    doors = []
    i = 0
    while i < n_bins:
        if occ[i]:
            i += 1
            continue
        start = i
        while i < n_bins and not occ[i]:
            i += 1
        end = i  # exclusive
        width = (end - start) * bin_w
        left_occ = int(occ[max(0, start - 6):start].sum())
        right_occ = int(occ[end:min(n_bins, end + 6)].sum())
        if not (0.65 <= width <= 1.45 and left_occ >= 3 and right_occ >= 3):
            continue
        flank_h = max(
            float(max_height_by_bin[max(0, start - 4):start].max()) if start > 0 else 0.0,
            float(max_height_by_bin[end:min(n_bins, end + 4)].max()) if end < n_bins else 0.0,
        )
        if flank_h < 1.7:
            continue
        u_mid = u_min + (start + end) * 0.5 * bin_w
        door_top = min(2.05, ceiling_y - floor_y) if ceiling_y is not None else 2.0
        v_mid = 0.5 * door_top
        center = wall_origin + tangent * u_mid + up * (floor_y + v_mid - float(wall_origin @ up))
        doors.append({
            'kind': 'door',
            'label': f'Door {len(doors) + 1}',
            'position': [float(x) for x in center],
            'rotation': list(_UNIT_QUAT),
            'normal': [float(x) for x in wall_normal],
            'bounds': None,
            'confidence': 0.72,
            'source': 'detected',
            'excludeFromLocalization': False,
        })
    return doors


def _make_landmark(kind, label, position, normal=None, bounds=None, confidence=0.8,
                   source='detected', exclude_from_localization=False):
    return {
        'kind': kind,
        'label': label[:80],
        'position': [float(x) for x in position],
        'rotation': list(_UNIT_QUAT),
        'normal': None if normal is None else [float(x) for x in _normalize(normal)],
        'bounds': None if bounds is None else {
            'min': [float(x) for x in bounds['min']],
            'max': [float(x) for x in bounds['max']],
        },
        'confidence': float(max(0.0, min(1.0, confidence))),
        'source': source,
        'excludeFromLocalization': bool(exclude_from_localization),
    }


def extract_structural_landmarks(
    points_xyz,
    up_axis=(0.0, 1.0, 0.0),
    plane_dist_m=0.04,
    min_plane_points=80,
    max_walls=8,
    seed=42,
    use_open3d=False,
):
    """Extract floor/ceiling/wall planes, corners, and door gaps from metric XYZ points."""
    pts = np.asarray(points_xyz, dtype=np.float64)
    if pts.ndim != 2 or pts.shape[1] != 3 or not np.isfinite(pts).all():
        raise ValueError('points_xyz must be a finite (N, 3) array.')
    if len(pts) < min_plane_points:
        return {'floorY': None, 'ceilingY': None, 'planes': [], 'landmarks': []}

    up = _normalize(up_axis)
    cloud_center = pts.mean(axis=0)
    rng = np.random.default_rng(seed)

    # Optional Open3D fast path only when explicitly requested and installed.
    o3d = None
    if use_open3d:
        try:
            import open3d as o3d  # type: ignore
        except ImportError:
            o3d = None

    remaining_idx = np.arange(len(pts), dtype=np.int64)
    planes = []
    max_planes = max_walls + 4
    for _ in range(max_planes):
        if len(remaining_idx) < min_plane_points:
            break
        subset = pts[remaining_idx]
        if o3d is not None:
            pcd = o3d.geometry.PointCloud()
            pcd.points = o3d.utility.Vector3dVector(subset)
            model, inliers = pcd.segment_plane(
                distance_threshold=plane_dist_m, ransac_n=3, num_iterations=400
            )
            if len(inliers) < min_plane_points:
                break
            normal = _normalize(model[:3])
            d = -float(model[3])
            mask = np.zeros(len(subset), dtype=bool)
            mask[np.asarray(inliers, dtype=np.int64)] = True
        else:
            normal, d, mask = _ransac_plane(subset, plane_dist_m, 400, rng)
            if normal is None or int(mask.sum()) < min_plane_points:
                break

        inlier_pts = subset[mask]
        planes.append({'normal': normal, 'd': d, 'points': inlier_pts})
        remaining_idx = remaining_idx[~mask]

    cos_15 = math.cos(math.radians(15.0))
    sin_15 = math.sin(math.radians(15.0))
    horizontals = []
    verticals = []
    for p in planes:
        n = p['normal']
        alignment = abs(float(np.dot(n, up)))
        if alignment >= cos_15:
            if float(np.dot(n, up)) < 0.0:
                n = -n
                p['d'] = -p['d']
                p['normal'] = n
            level = float(np.median(p['points'] @ up))
            horizontals.append({**p, 'kind': 'horizontal', 'level': level})
        elif alignment <= sin_15:
            origin = p['points'].mean(axis=0)
            if float(np.dot(n, cloud_center - origin)) < 0.0:
                n = -n
                p['d'] = -p['d']
                p['normal'] = n
            verticals.append({**p, 'kind': 'wall'})

    floor_y = None
    ceiling_y = None
    if horizontals:
        horizontals.sort(key=lambda h: h['level'])
        floor_y = horizontals[0]['level']
        horizontals[0]['kind'] = 'floor'
        if len(horizontals) >= 2 and horizontals[-1]['level'] > floor_y + 1.5:
            ceiling_y = horizontals[-1]['level']
            horizontals[-1]['kind'] = 'ceiling'
    else:
        floor_y = float(np.percentile(pts @ up, 1.0))

    verticals.sort(key=lambda w: len(w['points']), reverse=True)
    walls = verticals[:max_walls]

    landmarks = []
    for i in range(len(walls)):
        for j in range(i + 1, len(walls)):
            w1, w2 = walls[i], walls[j]
            n1, n2 = w1['normal'], w2['normal']
            if abs(float(np.dot(n1, n2))) >= 0.7:
                continue
            mat = np.stack([n1, n2, up], axis=0)
            if abs(float(np.linalg.det(mat))) < 1e-4:
                continue
            rhs = np.array([w1['d'], w2['d'], floor_y], dtype=np.float64)
            corner = np.linalg.solve(mat, rhs)
            dist1 = float(np.min(np.linalg.norm(w1['points'] - corner, axis=1)))
            dist2 = float(np.min(np.linalg.norm(w2['points'] - corner, axis=1)))
            # Compare horizontal proximity so elevated wall sampling still matches floor corner.
            h_diff1 = w1['points'] - corner
            h_diff1 = h_diff1 - np.outer(h_diff1 @ up, up)
            h_diff2 = w2['points'] - corner
            h_diff2 = h_diff2 - np.outer(h_diff2 @ up, up)
            h_dist1 = float(np.min(np.linalg.norm(h_diff1, axis=1)))
            h_dist2 = float(np.min(np.linalg.norm(h_diff2, axis=1)))
            if min(dist1, h_dist1) <= 0.35 and min(dist2, h_dist2) <= 0.35:
                inward = _normalize(n1 + n2)
                landmarks.append(_make_landmark(
                    kind='corner',
                    label=f'Corner {len(landmarks) + 1}',
                    position=corner,
                    normal=inward,
                    confidence=0.88,
                    source='detected',
                    exclude_from_localization=False,
                ))

    door_landmarks = []
    for wall in walls:
        origin = wall['points'].mean(axis=0)
        door_landmarks.extend(_detect_wall_doors(
            wall['points'], wall['normal'], origin, up, floor_y, ceiling_y
        ))
    landmarks.extend(door_landmarks)

    plane_summaries = []
    for p in horizontals + walls:
        plane_summaries.append({
            'kind': p['kind'],
            'normal': [float(x) for x in p['normal']],
            'd': float(p['d']),
            'inlierCount': int(len(p['points'])),
        })
    return {
        'floorY': float(floor_y),
        'ceilingY': None if ceiling_y is None else float(ceiling_y),
        'planes': plane_summaries,
        'landmarks': landmarks,
    }


def ground_landmarks_florence2(detections, depth_project_fn=None):
    """Map Florence-2 open-vocabulary detections to RoomPackage v2 landmarks + exclusion boxes."""
    landmarks = []
    exclusion_boxes = []
    for idx, det in enumerate(detections or ()):
        raw_label = str(det.get('label', '')).strip().lower()
        box = det.get('box')
        score = float(det.get('score', 0.7))
        if raw_label in EXCLUDED_LOCALIZATION_LABELS and box is not None and len(box) == 4:
            exclusion_boxes.append([float(v) for v in box])
        if raw_label in ('person', 'human', 'reflection'):
            continue
        kind = FLORENCE2_LABEL_TO_KIND.get(raw_label)
        if kind is None:
            continue
        position = det.get('position')
        if position is None and depth_project_fn is not None and box is not None:
            position = depth_project_fn(box)
        if position is None:
            continue
        landmarks.append(_make_landmark(
            kind=kind,
            label=det.get('displayLabel') or f'{raw_label.title()} {idx + 1}',
            position=position,
            normal=det.get('normal'),
            bounds=det.get('bounds'),
            confidence=score,
            source='detected',
            exclude_from_localization=(kind == 'mirror'),
        ))
    return {'landmarks': landmarks, 'exclusionBoxes': exclusion_boxes}


def merge_landmarks(structural, grounded, host_placed=(), merge_radius_m=0.35):
    """Merge landmarks with priority host_placed > grounded > structural and safe IDs."""
    merged = []
    for source_list in (host_placed, grounded, structural):
        for lm in source_list or ():
            pos = np.asarray(lm['position'], dtype=np.float64)
            kind = lm['kind']
            duplicate = False
            for kept in merged:
                if kept['kind'] == kind:
                    dist = float(np.linalg.norm(np.asarray(kept['position'], dtype=np.float64) - pos))
                    if dist <= merge_radius_m:
                        duplicate = True
                        break
            if not duplicate:
                merged.append(dict(lm))

    counts = {}
    out = []
    for lm in merged:
        kind = lm['kind']
        slug = _SAFE_KIND_SLUG.sub('_', kind).strip('_') or 'custom'
        counts[slug] = counts.get(slug, 0) + 1
        out.append({
            'id': f'lm-{slug}-{counts[slug]:02d}',
            'kind': kind,
            'label': str(lm.get('label') or f'{kind} {counts[slug]}')[:80],
            'position': [float(x) for x in lm['position']],
            'rotation': [float(x) for x in (lm.get('rotation') or _UNIT_QUAT)],
            'normal': None if lm.get('normal') is None else [float(x) for x in lm['normal']],
            'bounds': lm.get('bounds'),
            'confidence': float(max(0.0, min(1.0, lm.get('confidence', 0.8)))),
            'source': lm.get('source', 'detected'),
            'excludeFromLocalization': bool(lm.get('excludeFromLocalization', kind == 'mirror')),
        })
    return out


def default_node_bindings_from_landmarks(landmarks, enter_radius_m=1.2, exit_hysteresis_m=0.25):
    """Bind Minotaur graph roles to detected non-mirror landmarks in RoomPackage v2 format."""
    usable = [lm for lm in (landmarks or ()) if not lm.get('excludeFromLocalization', False)]
    if not usable:
        return []
    doors = [lm for lm in usable if lm['kind'] == 'door']
    corners_surfaces = [lm for lm in usable if lm['kind'] in ('corner', 'surface')]
    ordered = doors + corners_surfaces + [
        lm for lm in usable if lm not in doors and lm not in corners_surfaces
    ]
    bindings = []
    used_ids = set()

    def _bind(node_id, role, lm):
        used_ids.add(lm['id'])
        bindings.append({
            'nodeId': node_id,
            'landmarkId': lm['id'],
            'position': [float(x) for x in lm['position']],
            'enterRadiusMeters': float(enter_radius_m),
            'exitHysteresisMeters': float(exit_hysteresis_m),
            'forbidden': False,
            'role': role,
            'source': 'auto_landmark',
        })

    if doors:
        _bind('tribute-door', 'tribute_door', doors[0])
        if len(doors) >= 2:
            _bind('hall', 'exit_door', doors[1])
    elif ordered:
        _bind('tribute-door', 'tribute_door', ordered[0])

    fallback_nodes = ['corner-a', 'corner-b', 'hall-fork', 'spine', 'mouth']
    if 'hall' not in {b['nodeId'] for b in bindings}:
        fallback_nodes.insert(0, 'hall')
    used_node_ids = {b['nodeId'] for b in bindings}
    slot_idx = 0
    overflow_idx = 0
    for lm in ordered:
        if lm['id'] in used_ids:
            continue
        node_id = None
        while slot_idx < len(fallback_nodes):
            candidate = fallback_nodes[slot_idx]
            slot_idx += 1
            if candidate not in used_node_ids:
                node_id = candidate
                break
        if node_id is None:
            overflow_idx += 1
            node_id = f'node-{overflow_idx:02d}'
        used_node_ids.add(node_id)
        role = 'offering_spot' if lm['kind'] in ('corner', 'surface') and overflow_idx == 0 and slot_idx <= 2 else 'patrol'
        _bind(node_id, role, lm)
    return bindings
