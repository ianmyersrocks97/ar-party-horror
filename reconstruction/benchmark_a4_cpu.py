"""Reproducible CPU-only A4 benchmark: v1->v2 migration, SIFT relocalization, license gate.

Never touches the GPU: CUDA is hidden and the report asserts no torch/tensorflow/cupy was imported.
The real dataset (if present) is only read; all output goes to temp dirs.

    python benchmark_a4_cpu.py [--fast] [--real-dir DIR] [--report out.json]
"""
import os
os.environ['CUDA_VISIBLE_DEVICES'] = ''  # CPU only: Genie OS owns the GPU.
os.environ.setdefault('OPENCV_IO_MAX_IMAGE_PIXELS', '1048576')
import argparse
import base64
import contextlib
import inspect
import json
import statistics
import sys
import tempfile
import time
import types
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np

import localize_room
import room_package_v2
from coordinate_frames import rotate_intrinsics
from migrate_room_package_v2 import migrate_room_dir

REAL_ROOM_DIR = Path('D:/outputs/haunt-room-384TGS-20261117')
RESTRICTED = ('segformer', 'mast3r', 'superpoint', 'orb-slam3', 'yolo-world', 'superglue', 'slam3r')
GPU_MODULES = ('torch', 'tensorflow', 'cupy', 'jax')
SYNTH_FRAME_ID = 'd' * 64
IMG_W, IMG_H = 640, 480
SYNTH_K = np.array([[520.0, 0.0, (IMG_W - 1) / 2], [0.0, 520.0, (IMG_H - 1) / 2], [0.0, 0.0, 1.0]])


# ---------------------------------------------------------------- synthetic point-cloud rooms
def synthetic_room_cloud(width=4.0, depth=5.0, height=2.6, door_center_x=2.0, door_width=1.0, density=1.0, seed=7):
    """Axis-aligned box room (+Y up) with a 1 m doorway in the z=0 wall."""
    rng = np.random.default_rng(seed)
    n = lambda k: int(k * density)  # noqa: E731
    pts = []
    for y in (0.0, height):
        xs, zs = rng.uniform(0, width, n(1000)), rng.uniform(0, depth, n(1000))
        pts.append(np.column_stack([xs, np.full_like(xs, y), zs]))
    for x in (0.0, width):
        ys, zs = rng.uniform(0, height, n(900)), rng.uniform(0, depth, n(900))
        pts.append(np.column_stack([np.full_like(ys, x), ys, zs]))
    xs, ys = rng.uniform(0, width, n(900)), rng.uniform(0, height, n(900))
    pts.append(np.column_stack([xs, ys, np.full_like(xs, depth)]))
    xs, ys = rng.uniform(0, width, n(1200)), rng.uniform(0, height, n(1200))
    gap = (np.abs(xs - door_center_x) < door_width / 2) & (ys < 2.05)
    pts.append(np.column_stack([xs[~gap], ys[~gap], np.zeros(int((~gap).sum()))]))
    cloud = np.concatenate(pts)
    return cloud + rng.normal(0, 0.004, cloud.shape)


def tilt_rotation(seed=3):
    """Deterministic proper rotation (det +1) to disguise 'up' in the reconstruction frame."""
    q, _ = np.linalg.qr(np.random.default_rng(seed).normal(size=(3, 3)))
    return q if np.linalg.det(q) > 0 else q * np.array([1, 1, -1.0])


def write_synthetic_v1_dir(dest, cloud=None, tilt_seed=3, with_mesh=False, with_index=True, objects=None):
    """Write a v1-shaped dir (room-map.json, room-cameras.json, optional index/GLB) in a tilted frame."""
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    cloud = synthetic_room_cloud() if cloud is None else cloud
    rot = tilt_rotation(tilt_seed)
    recon = cloud @ rot.T  # reconstruction-frame points; world up = rot @ +Y
    centre = recon.mean(axis=0)
    views = []
    for i in range(6):
        c2w = np.eye(4)
        c2w[:3, 3] = centre + np.array([np.cos(i), 0.0, np.sin(i)]) * 0.5
        views.append({'cameraToWorldOpenCV': c2w.tolist(), 'intrinsics': SYNTH_K.tolist(),
                      'imageWidth': IMG_W, 'imageHeight': IMG_H, 'name': f'v{i}.jpg'})
    (dest / 'room-cameras.json').write_text(json.dumps({'convention': 'OpenCV camera to world', 'worldToGlb': np.eye(4).tolist(), 'views': views}))
    (dest / 'room-map.json').write_text(json.dumps({
        'version': 1, 'frameId': 'e' * 64, 'revision': 1, 'sourceJob': 'synthetic-job',
        'up': (rot @ np.array([0.0, 1.0, 0.0])).tolist(), 'objects': objects or [], 'units': 'reconstruction'}))
    if with_index:
        np.savez_compressed(dest / 'localization-index.npz', xyz=recon.astype(np.float32),
                            metadata=np.array(json.dumps({'version': 1, 'method': 'opencv-sift-pnp', 'references': []})))
    if with_mesh:
        import trimesh
        trimesh.PointCloud(recon).export(dest / 'room-map.glb')
    return dest, rot


def _stats(values):
    if not values:
        return {'n': 0}
    s = sorted(values)
    return {'n': len(s), 'min': s[0], 'median': statistics.median(s), 'p95': s[min(len(s) - 1, int(0.95 * len(s)))], 'max': s[-1]}


def bench_migration(real_dir, fast):
    rooms = {'synthetic-small': dict(density=0.5), 'synthetic-medium': dict(density=2.0)}
    if not fast:
        rooms['synthetic-large'] = dict(density=8.0)
    out = {}
    for name, kw in rooms.items():
        with tempfile.TemporaryDirectory() as tmp:
            src, _ = write_synthetic_v1_dir(Path(tmp) / 'v1', cloud=synthetic_room_cloud(**kw))
            _, rep = migrate_room_dir(src, Path(tmp) / 'out')
        out[name] = {k: rep[k] for k in ('pointCount', 'landmarkCounts', 'landmarkTotal', 'planeCount', 'detR', 'timingsMs')}
        out[name]['expected'] = {'corner': 4, 'door': 1}
    if real_dir is not None and Path(real_dir).is_dir():
        with tempfile.TemporaryDirectory() as tmp:
            _, rep = migrate_room_dir(real_dir, tmp)
        out['real-room'] = {k: rep[k] for k in ('pointSource', 'pointCount', 'cameraCount', 'landmarkCounts', 'landmarkTotal', 'planeCount',
                                                 'nodeBindings', 'detR', 'timingsMs')}
    else:
        out['real-room'] = {'skipped': 'dataset not present'}
    return out


# ---------------------------------------------------------------- synthetic textured room renderer
def _texture(seed, size=900):
    rng = np.random.default_rng(seed)
    img = np.zeros((size, size), np.float32)
    for sigma, amp in ((2, 60), (6, 70), (18, 60)):
        img += cv2.GaussianBlur(rng.normal(0, 1, (size, size)).astype(np.float32), (0, 0), sigma) * amp * sigma ** 0.5
    img = cv2.normalize(img, None, 30, 220, cv2.NORM_MINMAX).astype(np.uint8)
    for _ in range(160):
        c = tuple(int(v) for v in rng.integers(0, size, 2))
        shade = int(rng.integers(0, 255))
        if rng.random() < 0.5:
            cv2.circle(img, c, int(rng.integers(6, 40)), shade, -1)
        else:
            cv2.rectangle(img, c, (c[0] + int(rng.integers(10, 70)), c[1] + int(rng.integers(10, 70))), shade, -1)
    return img


class SyntheticRoom:
    """Textured box room: 4 walls, floor, ceiling. Renders OpenCV-convention cameras with exact 3D ground truth."""

    def __init__(self, extent=(4.0, 2.6, 5.0), seed=11):
        self.extent = np.asarray(extent, dtype=np.float64)
        self.px_per_m = 220.0
        # (axis, plane value, texture) for each face
        self.faces = [(a, v, _texture(seed + 10 * a + int(v > 0))) for a in range(3) for v in (0.0, self.extent[a])]

    def render(self, k, c2w, size=(IMG_W, IMG_H)):
        w, h = size
        u, v = np.meshgrid(np.arange(w, dtype=np.float64), np.arange(h, dtype=np.float64))
        rays = np.stack([(u - k[0, 2]) / k[0, 0], (v - k[1, 2]) / k[1, 1], np.ones_like(u)], -1) @ c2w[:3, :3].T
        origin = c2w[:3, 3]
        best_t = np.full((h, w), np.inf)
        image = np.zeros((h, w), np.uint8)
        for axis, val, tex in self.faces:
            with np.errstate(divide='ignore', invalid='ignore'):
                t = (val - origin[axis]) / rays[..., axis]
            hit = origin + rays * t[..., None]
            o1, o2 = [a for a in range(3) if a != axis]
            ok = (t > 0.05) & (t < best_t) & (hit[..., o1] >= 0) & (hit[..., o1] <= self.extent[o1]) & (hit[..., o2] >= 0) & (hit[..., o2] <= self.extent[o2])
            if not ok.any():
                continue
            sample = cv2.remap(tex, (hit[..., o1] * self.px_per_m % tex.shape[1]).astype(np.float32),
                               (hit[..., o2] * self.px_per_m % tex.shape[0]).astype(np.float32), cv2.INTER_LINEAR)
            image[ok] = sample[ok]
            best_t[ok] = t[ok]
        xyz = origin + rays * best_t[..., None]
        xyz[~np.isfinite(best_t)] = np.nan
        return image, xyz


def look_at(eye, target):
    """OpenCV camera-to-world (x right, y down, z forward) with +Y world up."""
    z = np.asarray(target, dtype=np.float64) - eye
    z /= np.linalg.norm(z)
    x = np.cross([0.0, -1.0, 0.0], z)
    x /= np.linalg.norm(x)
    c2w = np.eye(4)
    c2w[:3, :3] = np.column_stack([x, np.cross(z, x), z])
    c2w[:3, 3] = eye
    return c2w


def _pose(centre, yaw_deg, pitch_deg, radius, jitter=None):
    yaw, pitch = np.radians(yaw_deg), np.radians(pitch_deg)
    eye = centre - radius * np.array([np.sin(yaw), 0.0, np.cos(yaw)])
    if jitter is not None:
        eye = eye + jitter
    fwd = np.array([np.sin(yaw) * np.cos(pitch), -np.sin(pitch), np.cos(yaw) * np.cos(pitch)])
    return look_at(eye, eye + fwd)


def build_synthetic_index(room, destination, n_refs=16):
    """Reference views on a ring; keypoints lifted by exact ray-cast xyz (what build_index does with a mesh)."""
    sift = cv2.SIFT_create(nfeatures=1600, contrastThreshold=.025)
    centre = np.array([room.extent[0] / 2, 1.4, room.extent[2] / 2])
    descriptors, xyzs, refs, names = [], [], [], []
    for i in range(n_refs):
        image, xyz = room.render(SYNTH_K, _pose(centre, i * 360.0 / n_refs, 0.0, 0.5))
        keys, desc = sift.detectAndCompute(image, None)
        if desc is None:
            continue
        pix = np.rint([kp.pt for kp in keys]).astype(int)
        pts = xyz[pix[:, 1].clip(0, IMG_H - 1), pix[:, 0].clip(0, IMG_W - 1)]
        good = np.isfinite(pts).all(axis=1)
        descriptors.append(desc[good].astype(np.float32))
        xyzs.append(pts[good].astype(np.float32))
        refs.append(np.full(int(good.sum()), len(names), np.int32))
        names.append(f'ref{i:02d}.jpg')
    meta = {'version': 1, 'frameId': SYNTH_FRAME_ID, 'method': 'opencv-sift-pnp', 'backend': 'opencv-sift',
            'references': names, 'physicalPhoneQualified': False}
    np.savez_compressed(destination, descriptors=np.concatenate(descriptors), xyz=np.concatenate(xyzs),
                        references=np.concatenate(refs), metadata=np.array(json.dumps(meta)))
    return meta


def make_query(room, rng, rotation_degrees, centre):
    """Held-out pose near the ring + the phone's rotated sensor frame and its true sensor-frame pose.

    The sensor image is the upright render rotated back by ``rotation_degrees`` (what a portrait phone
    uploads). Ground truth is obtained by solvePnP on the rotated xyz map, independent of localize_room.
    """
    jitter = rng.uniform(-0.12, 0.12, 3) * np.array([1, 0.3, 1])
    c2w_up = _pose(centre, rng.uniform(0, 360), rng.uniform(-6, 6), 0.5, jitter)
    image, xyz = room.render(SYNTH_K, c2w_up)
    back = {0: None, 90: cv2.ROTATE_90_COUNTERCLOCKWISE, 270: cv2.ROTATE_90_CLOCKWISE}[rotation_degrees]
    k_sensor = SYNTH_K if back is None else rotate_intrinsics(SYNTH_K, IMG_W, IMG_H, (360 - rotation_degrees) % 360)[0]
    if back is not None:
        image, xyz = cv2.rotate(image, back), cv2.rotate(xyz, back)
    # Sensor-like degradation so accuracy is not a noise-free best case.
    image = np.clip(cv2.GaussianBlur(image, (0, 0), 0.8).astype(np.float32) + rng.normal(0, 3.0, image.shape), 0, 255).astype(np.uint8)
    h, w = image.shape
    valid = np.argwhere(np.isfinite(xyz).all(-1))
    pick = valid[rng.choice(len(valid), 400, replace=False)]
    obj, pix = xyz[pick[:, 0], pick[:, 1]], pick[:, ::-1].astype(np.float64)
    _, rvec, tvec = cv2.solvePnP(obj, pix, k_sensor, None, flags=cv2.SOLVEPNP_EPNP)
    rvec, tvec = cv2.solvePnPRefineLM(obj, pix, k_sensor, None, rvec, tvec)
    rot, _ = cv2.Rodrigues(rvec)
    gt = np.eye(4)
    gt[:3, :3], gt[:3, 3] = rot.T, -rot.T @ tvec.ravel()
    return {'image': image, 'k': k_sensor, 'gt': gt, 'xyz': obj, 'pix': pix, 'rotation': rotation_degrees}


def _rotation_error_deg(a, b):
    cos = (np.trace(a[:3, :3].T @ b[:3, :3]) - 1) / 2
    return float(np.degrees(np.arccos(np.clip(cos, -1, 1))))


def run_query(localizer, q):
    h, w = q['image'].shape
    ok, jpeg = cv2.imencode('.jpg', q['image'], [cv2.IMWRITE_JPEG_QUALITY, 92])
    message = {'frameId': localizer.metadata['frameId'], 'width': w, 'height': h, 'rotationDegrees': q['rotation'],
               'intrinsics': q['k'].tolist(), 'jpegBase64': base64.b64encode(jpeg.tobytes()).decode()}
    t0 = time.perf_counter()
    result = localizer.request(message)
    latency = (time.perf_counter() - t0) * 1e3
    row = {'localized': bool(result.get('localized')), 'latencyMs': latency, 'rotation': q['rotation']}
    if row['localized']:
        pose = np.array(result['worldFromCamera']).reshape(4, 4)
        proj = (np.linalg.inv(pose) @ np.c_[q['xyz'], np.ones(len(q['xyz']))].T)[:3]
        pix = (q['k'] @ proj)[:2] / proj[2]
        row.update(inliers=result['inliers'], matches=result['matches'], reportedReprojectionPx=result['medianReprojectionPixels'],
                   reprojectionPx=float(np.median(np.linalg.norm(pix.T - q['pix'], axis=1))),
                   translationMm=float(np.linalg.norm(pose[:3, 3] - q['gt'][:3, 3]) * 1000),
                   rotationDeg=_rotation_error_deg(pose, q['gt']), detR=float(np.linalg.det(pose[:3, :3])))
    return row


def bench_relocalization(fast, seed=7):
    prev_threads = cv2.getNumThreads()
    cv2.setNumThreads(2)
    try:
        room = SyntheticRoom()
        centre = np.array([room.extent[0] / 2, 1.4, room.extent[2] / 2])
        rng = np.random.default_rng(seed)
        per_orientation = 3 if fast else 8
        phones, per_phone = (2, 2) if fast else (4, 6)
        with tempfile.TemporaryDirectory() as tmp:
            index = Path(tmp) / 'synthetic-localizer.npz'
            t0 = time.perf_counter()
            meta = build_synthetic_index(room, index, 12 if fast else 16)
            build_s = time.perf_counter() - t0
            t0 = time.perf_counter()
            localizer = localize_room.RoomLocalizer(index)
            load_s = time.perf_counter() - t0
            descriptor_count = len(localizer.descriptors)
            rows = [run_query(localizer, make_query(room, rng, rot, centre)) for rot in (0, 90, 270) for _ in range(per_orientation)]

            # Multi-phone: a serialized single server (what `serve` does) vs one localizer per worker thread.
            queries = [make_query(room, rng, (0, 90, 270)[i % 3], centre) for i in range(phones * per_phone)]
            t0 = time.perf_counter()
            serial_rows = [run_query(localizer, q) for q in queries]
            serial_s = time.perf_counter() - t0
            workers = [localize_room.RoomLocalizer(index) for _ in range(phones)]
            t0 = time.perf_counter()
            with ThreadPoolExecutor(phones) as pool:
                chunks = [queries[i::phones] for i in range(phones)]
                par_rows = [r for part in pool.map(lambda a: [run_query(a[0], q) for q in a[1]], zip(workers, chunks)) for r in part]
            parallel_s = time.perf_counter() - t0
    finally:
        cv2.setNumThreads(prev_threads)

    def summarize(rs):
        done = [r for r in rs if r['localized']]
        return {'queries': len(rs), 'localizedRate': len(done) / len(rs) if rs else 0.0,
                'latencyMs': _stats([r['latencyMs'] for r in rs]), 'inliers': _stats([r['inliers'] for r in done]),
                'reprojectionPx': _stats([r['reprojectionPx'] for r in done]),
                'translationMm': _stats([r['translationMm'] for r in done]),
                'rotationDeg': _stats([r['rotationDeg'] for r in done]),
                'allDetRPlusOne': all(abs(r['detR'] - 1.0) < 1e-6 for r in done)}
    return {
        'index': {'descriptors': descriptor_count, 'references': len(meta['references']),
                  'buildSeconds': build_s, 'loadSeconds': load_s},
        'overall': summarize(rows),
        'byOrientation': {f'{rot}deg': summarize([r for r in rows if r['rotation'] == rot]) for rot in (0, 90, 270)},
        'concurrency': {'phones': phones, 'queriesPerPhone': per_phone,
                        'serializedQps': len(queries) / serial_s, 'serializedLocalizedRate': summarize(serial_rows)['localizedRate'],
                        'parallelThreadsQps': len(queries) / parallel_s, 'parallelLocalizedRate': summarize(par_rows)['localizedRate']},
    }


# ---------------------------------------------------------------- commercial license gate
@contextlib.contextmanager
def _plyfile_stub_if_missing():
    """room_cameras imports plyfile at module top; stub it only while checking the policy gate, then undo."""
    try:
        import plyfile  # noqa: F401
        has_plyfile = True
    except ImportError:
        has_plyfile = False
    if has_plyfile:
        yield
        return
    stub = types.ModuleType('plyfile')
    stub.PlyData = stub.PlyElement = object
    sys.modules['plyfile'] = stub
    try:
        yield
    finally:  # leave no stub-backed modules behind for other importers
        for name in ('plyfile', 'room_cameras', 'room_objects'):
            sys.modules.pop(name, None)


def verify_license_gate():
    checks, skipped = {}, {}
    for name in RESTRICTED:
        expected_exc = PermissionError if name in localize_room.RESTRICTED_BACKENDS else (PermissionError, ValueError)
        try:
            localize_room.create_feature_backend(name)
            checks[f'feature-backend-not-creatable:{name}'] = False
        except expected_exc:
            checks[f'feature-backend-not-creatable:{name}'] = True
        except Exception:
            checks[f'feature-backend-not-creatable:{name}'] = False
    checks['restricted-and-commercial-disjoint'] = not (localize_room.RESTRICTED_BACKENDS & localize_room.COMMERCIAL_BACKENDS)
    checks['default-feature-backend-is-opencv-sift'] = (
        inspect.signature(localize_room.build_index).parameters['backend'].default == 'opencv-sift'
        and localize_room.create_feature_backend()['name'] == 'opencv-sift')
    checks['recon-backends-contain-no-restricted'] = not any(
        r in b for r in RESTRICTED for b in room_package_v2.COMMERCIAL_RECON_BACKENDS)
    valid_base = room_package_v2.build_room_package_v2(
        room_id='license-gate-check',
        frame_id='a' * 64,
        map_revision=1,
        reconstruction_to_room=np.eye(4).tolist(),
        bounds={'min': [-2.0, 0.0, -2.0], 'max': [2.0, 3.0, 2.0]},
        landmarks=[],
        node_bindings=[],
        reconstruction_backend='manual',
    )
    room_package_v2.validate_room_package_v2(valid_base)
    for bad in ('mast3r', 'segformer-b0-ade20k', 'orb-slam3'):
        pkg = {**valid_base, 'reconstructionBackend': bad}
        try:
            room_package_v2.validate_room_package_v2(pkg)
            checks[f'v2-schema-rejects:{bad}'] = False
        except ValueError as exc:
            msg = str(exc).lower()
            checks[f'v2-schema-rejects:{bad}'] = ('backend' in msg or bad in msg)
    with _plyfile_stub_if_missing():
        try:
            import room_objects
            with tempfile.TemporaryDirectory() as tmp:
                try:
                    room_objects.segment_images(Path(tmp), backend='segformer-b0-ade20k')
                    checks['room-objects-blocks-segformer'] = False
                except PermissionError:
                    checks['room-objects-blocks-segformer'] = True
        except ImportError as exc:
            skipped['room-objects-blocks-segformer'] = f'import failed: {exc}'
    try:
        import room_poses
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)
            try:
                room_poses.run_room_poses(p, p, p, p / 'm.pth')
                checks['room-poses-blocks-mast3r'] = False
            except PermissionError:
                checks['room-poses-blocks-mast3r'] = True
    except ImportError as exc:
        skipped['room-poses-blocks-mast3r'] = f'import failed: {exc}'
    loaded = [m for m in GPU_MODULES if m in sys.modules]
    checks['no-gpu-framework-imported'] = not loaded
    return {'passed': all(checks.values()), 'checks': checks, 'skipped': skipped, 'gpuModulesLoaded': loaded}


def run_benchmark(fast=False, real_dir=REAL_ROOM_DIR, seed=7):
    t0 = time.perf_counter()
    report = {'mode': 'fast' if fast else 'standard', 'cpuOnly': True, 'cudaVisibleDevices': os.environ.get('CUDA_VISIBLE_DEVICES'),
              'realDir': str(real_dir) if real_dir and Path(real_dir).is_dir() else None}
    report['migration'] = bench_migration(real_dir, fast)
    report['relocalization'] = bench_relocalization(fast, seed)
    report['licenseGate'] = verify_license_gate()
    report['totalSeconds'] = time.perf_counter() - t0
    return report


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--fast', action='store_true')
    ap.add_argument('--real-dir', type=Path, default=REAL_ROOM_DIR)
    ap.add_argument('--report', type=Path)
    ap.add_argument('--seed', type=int, default=7)
    args = ap.parse_args(argv)
    report = run_benchmark(args.fast, args.real_dir, args.seed)
    text = json.dumps(report, indent=2)
    if args.report:
        args.report.write_text(text, encoding='utf-8')
    print(text)
    return 0 if report['licenseGate']['passed'] else 1


if __name__ == '__main__':
    sys.exit(main())
