"""CPU visual localization against an existing room; OpenCV SIFT + PnP-RANSAC.

The room and poses are estimated geometry. This does not establish surveyed
accuracy. Live JPEGs are processed in memory and are never persisted.
"""
import os
os.environ.setdefault('OPENCV_IO_MAX_IMAGE_PIXELS', '1048576')
import argparse
import base64
import json
import sys
from pathlib import Path

import cv2
import numpy as np
import trimesh
from scipy.spatial import cKDTree

COMMERCIAL_BACKENDS = frozenset({'opencv-sift', 'xfeat-lightglue', 'aliked-lightglue'})
RESTRICTED_BACKENDS = frozenset({'superpoint', 'superglue', 'mast3r', 'slam3r', 'orb-slam3', 'yolo-world'})
_VALID_ROTATIONS = (0, 90, 180, 270)


def normalize_frame_rotation(image, intrinsic, rotation_degrees=0):
    """Rotate image clockwise by 0/90/180/270 degrees into upright orientation and update K."""
    if rotation_degrees not in _VALID_ROTATIONS:
        raise ValueError(f'Unsupported rotation_degrees: {rotation_degrees!r}')
    k = np.array(intrinsic, dtype=np.float64).reshape(3, 3)
    h, w = image.shape[:2]
    fx, fy, cx, cy = k[0, 0], k[1, 1], k[0, 2], k[1, 2]
    if rotation_degrees == 0:
        return image, k
    if rotation_degrees == 90:
        rotated = cv2.rotate(image, cv2.ROTATE_90_CLOCKWISE)
        k_out = np.array([[fy, 0.0, (h - 1) - cy], [0.0, fx, cx], [0.0, 0.0, 1.0]], dtype=np.float64)
        return rotated, k_out
    if rotation_degrees == 180:
        rotated = cv2.rotate(image, cv2.ROTATE_180)
        k_out = np.array([[fx, 0.0, (w - 1) - cx], [0.0, fy, (h - 1) - cy], [0.0, 0.0, 1.0]], dtype=np.float64)
        return rotated, k_out
    rotated = cv2.rotate(image, cv2.ROTATE_90_COUNTERCLOCKWISE)
    k_out = np.array([[fy, 0.0, cy], [0.0, fx, (w - 1) - cx], [0.0, 0.0, 1.0]], dtype=np.float64)
    return rotated, k_out


def _rotation_matrix_for_degrees(rotation_degrees):
    if rotation_degrees == 0:
        return np.eye(3, dtype=np.float64)
    if rotation_degrees == 90:
        return np.array([[0.0, -1.0, 0.0], [1.0, 0.0, 0.0], [0.0, 0.0, 1.0]], dtype=np.float64)
    if rotation_degrees == 180:
        return np.array([[-1.0, 0.0, 0.0], [0.0, -1.0, 0.0], [0.0, 0.0, 1.0]], dtype=np.float64)
    if rotation_degrees == 270:
        return np.array([[0.0, 1.0, 0.0], [-1.0, 0.0, 0.0], [0.0, 0.0, 1.0]], dtype=np.float64)
    raise ValueError(f'Unsupported rotation_degrees: {rotation_degrees!r}')


def unrotate_camera_to_world(camera_to_world, rotation_degrees=0):
    """Map an upright cameraToWorld 4x4 back to original sensor orientation (det=+1)."""
    mat = np.array(camera_to_world, dtype=np.float64).reshape(4, 4)
    r_u = _rotation_matrix_for_degrees(rotation_degrees)
    out = np.eye(4, dtype=np.float64)
    out[:3, :3] = mat[:3, :3] @ r_u
    out[:3, 3] = mat[:3, 3]
    return out


def _points_outside_boxes(points_xy, boxes):
    if not boxes or len(points_xy) == 0:
        return np.ones(len(points_xy), dtype=bool)
    keep = np.ones(len(points_xy), dtype=bool)
    for box in boxes:
        if len(box) != 4:
            continue
        x1, y1, x2, y2 = box
        inside = (points_xy[:, 0] >= x1) & (points_xy[:, 0] <= x2) & (points_xy[:, 1] >= y1) & (points_xy[:, 1] <= y2)
        keep &= ~inside
    return keep


def _load_exclusion_boxes(scene, image_stem, factor, exclusion_masks):
    boxes = []
    if exclusion_masks and image_stem in exclusion_masks:
        boxes = exclusion_masks[image_stem]
    else:
        excl_file = scene / 'semantics' / f'{image_stem}.exclusions.json'
        if excl_file.is_file():
            payload = json.loads(excl_file.read_text())
            boxes = payload.get('boxes', []) if isinstance(payload, dict) else []
    if factor == 1.0:
        return boxes
    return [[float(v) * factor for v in box] for box in boxes if len(box) == 4]


def create_feature_backend(backend='opencv-sift', extractor=None, matcher=None):
    """Create a commercial-safe feature extraction backend; blocks restricted models."""
    key = str(backend).strip().lower()
    if key in RESTRICTED_BACKENDS:
        raise PermissionError(
            f'Relocalization backend {backend!r} is blocked by commercial license policy; '
            f'use one of {sorted(COMMERCIAL_BACKENDS)}.'
        )
    if key not in COMMERCIAL_BACKENDS:
        raise ValueError(f'Unknown relocalization backend: {backend!r}')
    if key == 'opencv-sift':
        sift = cv2.SIFT_create(nfeatures=1600, contrastThreshold=.025)

        def _sift_detect(image):
            keys, desc = sift.detectAndCompute(image, None)
            if desc is None or len(keys) == 0:
                return np.zeros((0, 2), dtype=np.float32), None
            return np.array([kp.pt for kp in keys], dtype=np.float32), desc.astype(np.float32)

        return {'name': 'opencv-sift', 'method': 'opencv-sift-pnp', 'detect': _sift_detect, 'match': matcher}

    if extractor is None:
        if key == 'xfeat-lightglue':
            try:
                import torch  # noqa: F401
                import accelerated_features  # noqa: F401
            except ImportError as exc:
                raise ImportError(
                    'xfeat-lightglue requires local Apache-2.0 XFeat/LightGlue packages (never auto-downloaded); '
                    'pass extractor= for CPU adapter tests.'
                ) from exc
        else:
            try:
                import lightglue  # noqa: F401
            except ImportError as exc:
                raise ImportError(
                    'aliked-lightglue requires local BSD-3/Apache-2.0 ALIKED/LightGlue packages (never auto-downloaded); '
                    'pass extractor= for CPU adapter tests.'
                ) from exc
        raise NotImplementedError(
            f'{key} runtime extractor is not yet wired for CPU execution; '
            'pass extractor= for tests or use opencv-sift.'
        )
    method = 'xfeat-lightglue-pnp' if key == 'xfeat-lightglue' else 'aliked-lightglue-pnp'
    return {'name': key, 'method': method, 'detect': extractor, 'match': matcher}


def frame_id(scene):
    manifest = json.loads((scene / 'room/scene-index.json').read_text())
    identity = manifest.get('frameId', manifest.get('sourcePlySha256', ''))
    if len(identity) != 64 or any(c not in '0123456789abcdef' for c in identity):
        raise ValueError('Room lacks a valid reconstruction identity.')
    return identity


def inside_file(root, relative):
    file = (root / relative).resolve()
    if not file.is_relative_to(root.resolve()) or not file.is_file():
        raise ValueError('Localization reference is outside this map.')
    return file


def build_index(scene, destination, exclude=(), backend='opencv-sift', feature_backend=None, exclusion_masks=None):
    scene = scene.resolve()
    identity = frame_id(scene)
    fb = feature_backend if feature_backend is not None else create_feature_backend(backend)
    mesh = trimesh.load(scene / 'scene.glb', force='scene').to_geometry()
    # The native mesh retains the jointly recovered dense room geometry. Reuse
    # its documented worldToGlb transform rather than guessing per-view depths.
    cameras = json.loads((scene / 'cameras.json').read_text())
    glb_to_world = np.linalg.inv(np.array(cameras['worldToGlb'], dtype=np.float64))
    vertices = np.asarray(mesh.vertices)
    vertices = vertices[::max(1, int(np.ceil(len(vertices) / 750000)))]
    world = vertices @ glb_to_world[:3, :3].T + glb_to_world[:3, 3]
    if len(world) < 100 or not np.isfinite(world).all():
        raise ValueError('Room has insufficient finite localization geometry.')
    views = cameras['views']
    descriptors, positions, references, names = [], [], [], []
    excluded_keypoints = 0
    for view in views:
        name = view['name']
        if name in exclude:
            continue
        image = cv2.imread(str(inside_file(scene, 'images/' + name)), cv2.IMREAD_GRAYSCALE)
        if image is None:
            raise ValueError('Unreadable reference image.')
        height, width = image.shape
        if [width, height] != [view['imageWidth'], view['imageHeight']]:
            raise ValueError('Reference image/intrinsics dimensions differ.')
        factor = min(1., 800. / max(width, height))
        if factor < 1:
            image = cv2.resize(image, (round(width * factor), round(height * factor)))
        intrinsic = np.array(view['intrinsics'], dtype=np.float64)
        intrinsic[:2] *= factor
        camera_to_world = np.array(view['cameraToWorldOpenCV'], dtype=np.float64)
        camera = (world - camera_to_world[:3, 3]) @ camera_to_world[:3, :3]
        pixels = camera @ intrinsic.T
        pixels = pixels[:, :2] / np.maximum(camera[:, 2:3], 1e-9)
        h, w = image.shape
        keep = (camera[:, 2] > .001) & (pixels[:, 0] >= 0) & (pixels[:, 0] < w-1) & (pixels[:, 1] >= 0) & (pixels[:, 1] < h-1)
        ids = np.flatnonzero(keep)
        if len(ids) < 100:
            continue
        # Keep the frontmost recovered landmark in each pixel. This is a depth
        # association, not an invented feature-to-3D correspondence.
        cells = np.floor(pixels[ids]).astype(np.int32)
        cell_ids = cells[:, 1] * w + cells[:, 0]
        order = np.argsort(camera[ids, 2])
        _, nearest = np.unique(cell_ids[order], return_index=True)
        ids = ids[order[nearest]]
        pts_xy, desc = fb['detect'](image)
        if desc is None or len(pts_xy) < 20:
            continue
        pts_xy = np.asarray(pts_xy, dtype=np.float64)
        boxes = _load_exclusion_boxes(scene, Path(name).stem, factor, exclusion_masks)
        mask = _points_outside_boxes(pts_xy, boxes)
        excluded_keypoints += int((~mask).sum())
        pts_xy = pts_xy[mask]
        desc = np.asarray(desc, dtype=np.float32)[mask]
        if len(pts_xy) < 20:
            continue
        distance, index = cKDTree(pixels[ids]).query(pts_xy)
        valid = distance <= 1.5
        if valid.sum() < 20:
            continue
        descriptors.append(desc[valid])
        positions.append(world[ids[index[valid]]].astype(np.float32))
        references.append(np.full(int(valid.sum()), len(names), dtype=np.int32))
        names.append(name)
    if len(names) < 3:
        raise ValueError('Too few supported keyframes to build a visual localizer.')
    metadata = {'version': 1, 'frameId': identity, 'method': fb['method'], 'backend': fb['name'],
                'geometry': 'estimated', 'references': names,
                'descriptorCount': sum(len(d) for d in descriptors),
                'excludedKeypoints': excluded_keypoints,
                'maxLiftingDistancePixels': 1.5, 'physicalPhoneQualified': False}
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(destination.name + '.tmp')
    try:
        with temporary.open('xb') as file:
            np.savez_compressed(file, descriptors=np.concatenate(descriptors),
                                xyz=np.concatenate(positions), references=np.concatenate(references),
                                metadata=np.array(json.dumps(metadata)))
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)
    return metadata


class RoomLocalizer:
    def __init__(self, index):
        with np.load(index, allow_pickle=False) as data:
            self.descriptors = data['descriptors'].astype(np.float32)
            self.xyz = data['xyz'].astype(np.float64)
            self.references = data['references']
            self.metadata = json.loads(str(data['metadata']))
        if self.metadata['version'] != 1 or len(self.xyz) != len(self.descriptors) or len(self.references) != len(self.xyz):
            raise ValueError('Invalid localization index.')
        method = self.metadata.get('method', 'opencv-sift-pnp')
        if method not in ('opencv-sift-pnp', 'opencv-sift-pnp-colmap-sparse'):
            raise ValueError(f'RoomLocalizer only supports SIFT indexes, got method={method!r}')
        self.sift = cv2.SIFT_create(nfeatures=1800, contrastThreshold=.025)
        self.search = cv2.FlannBasedMatcher(dict(algorithm=1, trees=4), dict(checks=48))
        self.search.add([self.descriptors])
        self.search.train()
        self.matcher = cv2.BFMatcher(cv2.NORM_L2)
        self.groups = [np.flatnonzero(self.references == i) for i in range(len(self.metadata['references']))]

    def _pooled_sparse_matches(self, descriptors, reference_ids):
        """Pool ratio-tested matches across references, with unique queries and 3D landmarks."""
        candidates = []
        for ref in reference_ids:
            group = self.groups[ref]
            if len(group) < 2:
                continue
            for pair in self.matcher.knnMatch(descriptors, self.descriptors[group], k=2):
                if len(pair) != 2:
                    continue
                first, second = pair
                if first.distance < .75 * second.distance:
                    candidates.append((float(first.distance), first.queryIdx,
                                       int(group[first.trainIdx]), int(ref)))
        candidates.sort(key=lambda item: item[0])
        used_queries, used_landmarks, distinct = set(), set(), []
        for distance, query_index, train_index, ref in candidates:
            if query_index in used_queries:
                continue
            # COLMAP point IDs are not in this compact index. Exact sparse XYZs
            # are repeated across references, so use a tight coordinate key.
            landmark_key = tuple(np.rint(self.xyz[train_index] * 10000).astype(np.int64))
            if landmark_key in used_landmarks:
                continue
            used_queries.add(query_index)
            used_landmarks.add(landmark_key)
            distinct.append((query_index, train_index, distance, ref))
        return distinct

    def locate(self, image, intrinsic, exclude=()):
        if image is None or image.ndim != 2 or max(image.shape) > 1200 or min(image.shape) < 96:
            raise ValueError('Use a 96–1200 pixel grayscale camera image.')
        intrinsic = np.array(intrinsic, dtype=np.float64).reshape(3, 3)
        h, w = image.shape
        if not np.isfinite(intrinsic).all() or min(intrinsic[0, 0], intrinsic[1, 1]) <= 0 or not np.allclose(intrinsic[2], [0, 0, 1]) or not (0 <= intrinsic[0, 2] <= w and 0 <= intrinsic[1, 2] <= h):
            raise ValueError('Invalid camera intrinsics.')
        keys, descriptors = self.sift.detectAndCompute(image, None)
        missing = {'localized': False, 'frameId': self.metadata['frameId'], 'reason': 'Look toward a textured part of the saved room.'}
        if descriptors is None or len(keys) < 25:
            return missing
        votes = np.zeros(len(self.groups), dtype=np.int32)
        for pair in self.search.knnMatch(descriptors, k=2):
            if pair:
                votes[self.references[pair[0].trainIdx]] += 1
        best = None
        sparse_pool = self.metadata.get('method') == 'opencv-sift-pnp-colmap-sparse'
        ranked = [int(ref) for ref in np.argsort(votes)[::-1][:8]
                  if self.metadata['references'][ref] not in exclude]
        candidate_sets = []
        if sparse_pool:
            eligible = [ref for ref in ranked if votes[ref] > 0]
            pooled = self._pooled_sparse_matches(descriptors, eligible)
            if pooled:
                candidate_sets.append((None, pooled))
            # Keep the existing single-reference hypotheses as fallbacks. Pooling
            # adds coverage, while the established PnP checks still vet every pose.
            for ref in ranked:
                if votes[ref] < 8:
                    continue
                group = self.groups[ref]
                pairs = self.matcher.knnMatch(descriptors, self.descriptors[group], k=2)
                matches = [a for pair in pairs if len(pair) == 2 for a, b in [pair] if a.distance < .75 * b.distance]
                used, distinct = set(), []
                for match in sorted(matches, key=lambda m: m.distance):
                    if match.trainIdx not in used:
                        used.add(match.trainIdx)
                        distinct.append((match.queryIdx, int(group[match.trainIdx]), float(match.distance), ref))
                candidate_sets.append((ref, distinct))
        else:
            for ref in ranked:
                if votes[ref] < 8:
                    continue
                group = self.groups[ref]
                pairs = self.matcher.knnMatch(descriptors, self.descriptors[group], k=2)
                matches = [a for pair in pairs if len(pair) == 2 for a, b in [pair] if a.distance < .75 * b.distance]
                # Multiple query features must not claim the same map descriptor.
                used, distinct = set(), []
                for match in sorted(matches, key=lambda m: m.distance):
                    if match.trainIdx not in used:
                        used.add(match.trainIdx)
                        distinct.append((match.queryIdx, int(group[match.trainIdx]), float(match.distance), ref))
                candidate_sets.append((ref, distinct))

        for source_ref, distinct in candidate_sets:
            if len(distinct) < 25:
                continue
            points = np.array([keys[query].pt for query, _, _, _ in distinct], dtype=np.float64)
            objects = self.xyz[[train for _, train, _, _ in distinct]]
            success, rotation, translation, inliers = cv2.solvePnPRansac(objects, points, intrinsic, None,
                iterationsCount=300, reprojectionError=4., confidence=.999, flags=cv2.SOLVEPNP_EPNP)
            if not success or inliers is None or len(inliers) < 20 or len(inliers) / len(distinct) < .35:
                continue
            selected = inliers.ravel()
            rotation, translation = cv2.solvePnPRefineLM(objects[selected], points[selected], intrinsic, None, rotation, translation)
            projected, _ = cv2.projectPoints(objects[selected], rotation, translation, intrinsic, None)
            errors = np.linalg.norm(projected.reshape(-1, 2) - points[selected], axis=1)
            cells = np.floor(points[selected] / [w/4., h/4.]).astype(int)
            coverage = len(np.unique(cells, axis=0))
            matrix, _ = cv2.Rodrigues(rotation)
            depths = (objects[selected] @ matrix.T + translation.reshape(1, 3))[:, 2]
            if np.median(errors) > 2.5 or coverage < 5 or (depths > 0).mean() < .98:
                continue
            if source_ref is None:
                inlier_refs = [distinct[int(index)][3] for index in selected]
                ref = max(set(inlier_refs), key=inlier_refs.count)
            else:
                ref = source_ref
            camera_to_world = np.eye(4)
            camera_to_world[:3, :3] = matrix.T
            camera_to_world[:3, 3] = -matrix.T @ translation.ravel()
            candidate = {'localized': True, 'frameId': self.metadata['frameId'],
                'worldFromCamera': camera_to_world.reshape(-1).tolist(), 'inliers': len(selected),
                'matches': len(distinct), 'medianReprojectionPixels': float(np.median(errors)),
                'imageCoverageCells': coverage, 'reference': self.metadata['references'][ref],
                'units': 'reconstruction', 'physicalPhoneQualified': False}
            if best is None or candidate['inliers'] > best['inliers']:
                best = candidate
        return best or missing

    def request(self, message):
        if message.get('frameId') != self.metadata['frameId']:
            raise ValueError('Map identity mismatch.')
        width, height = message['width'], message['height']
        if isinstance(width, bool) or isinstance(height, bool) or not isinstance(width, int) or not isinstance(height, int) or not 96 <= width <= 960 or not 96 <= height <= 960:
            raise ValueError('Invalid image dimensions.')
        encoded = message['jpegBase64']
        if not isinstance(encoded, str) or len(encoded) > 1400000:
            raise ValueError('Camera frame exceeds the limit.')
        rotation_degrees = message.get('rotationDegrees', 0)
        if isinstance(rotation_degrees, bool) or rotation_degrees not in _VALID_ROTATIONS:
            raise ValueError('Invalid rotationDegrees.')
        jpeg = base64.b64decode(encoded, validate=True)
        image = cv2.imdecode(np.frombuffer(jpeg, np.uint8), cv2.IMREAD_GRAYSCALE)
        if image is None or image.shape != (height, width):
            raise ValueError('JPEG and camera dimensions differ.')
        upright, k_upright = normalize_frame_rotation(image, message['intrinsics'], rotation_degrees)
        result = self.locate(upright, k_upright)
        if result.get('localized') and rotation_degrees != 0 and 'worldFromCamera' in result:
            result['worldFromCamera'] = unrotate_camera_to_world(
                result['worldFromCamera'], rotation_degrees
            ).reshape(-1).tolist()
            result['rotationDegrees'] = rotation_degrees
        return result


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest='command', required=True)
    build = commands.add_parser('build')
    build.add_argument('--scene', type=Path, required=True)
    build.add_argument('--index', type=Path, required=True)
    build.add_argument('--exclude', action='append', default=[])
    serve = commands.add_parser('serve')
    serve.add_argument('--index', type=Path, required=True)
    args = parser.parse_args()
    cv2.setNumThreads(2)
    if args.command == 'build':
        print(json.dumps(build_index(args.scene, args.index, args.exclude)), flush=True)
        return
    localizer = RoomLocalizer(args.index)
    print(json.dumps({'ready': True, 'frameId': localizer.metadata['frameId']}), flush=True)
    while True:
        line = sys.stdin.readline(1600000)
        if not line:
            break
        if not line.endswith('\n'):
            raise ValueError('Oversized localizer request.')
        message = json.loads(line)
        try:
            result = localizer.request(message)
        except (ValueError, KeyError, TypeError, cv2.error):
            result = {'localized': False, 'reason': 'Invalid camera frame or insufficient map features.'}
        print(json.dumps({'requestId': message.get('requestId'), **result}), flush=True)


if __name__ == '__main__':
    main()
