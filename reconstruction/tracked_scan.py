"""Import a bounded, tracked ARCore depth scan into the room pipeline."""
import json
import math
import struct
import zipfile
from pathlib import Path, PurePosixPath

import numpy as np
from PIL import Image

from room_mesh import RoomGeometryError, export_room_mesh


MAX_TOTAL = 256 * 1024 * 1024
MAX_JSON = 1024 * 1024


def _pairs_no_duplicates(pairs):
    out = {}
    for k, v in pairs:
        if k in out:
            raise ValueError('Duplicate JSON key')
        out[k] = v
    return out


def _matrix(value, shape, label):
    a = np.asarray(value, dtype=np.float64)
    if a.shape == (int(np.prod(shape)),):
        a = a.reshape(shape)
    if a.shape != shape or not np.isfinite(a).all():
        raise ValueError('Invalid ' + label)
    return a


def _pose(value):
    p = _matrix(value, (4, 4), 'pose')
    r = p[:3, :3]
    if not np.allclose(p[3], [0, 0, 0, 1], atol=1e-5) or not np.allclose(r.T @ r, np.eye(3), atol=2e-3) or not np.isclose(np.linalg.det(r), 1, atol=2e-3):
        raise ValueError('Camera pose must be a rigid right-handed transform')
    return p


def _intrinsics(value, w, h):
    k = _matrix(value, (3, 3), 'intrinsics')
    if not np.allclose(k[2], [0, 0, 1], atol=1e-6) or abs(k[0, 1]) > 1e-6 or abs(k[1, 0]) > 1e-6 or k[0, 0] <= 0 or k[1, 1] <= 0 or not (-w <= k[0, 2] <= 2*w and -h <= k[1, 2] <= 2*h):
        raise ValueError('Invalid pinhole intrinsics')
    return k


def _read_archive(path):
    with zipfile.ZipFile(path, 'r') as zf:
        infos = zf.infolist()
        names = set()
        total = 0
        for info in infos:
            name = info.filename
            p = PurePosixPath(name)
            mode = info.external_attr >> 16
            if (not name or name.startswith('/') or '\\' in name or '..' in p.parts or p.is_absolute()
                    or (mode and (mode & 0o170000) == 0o120000) or name in names or name.endswith('/')):
                raise ValueError('Unsafe or duplicate archive member')
            names.add(name)
            total += info.file_size
            if total > MAX_TOTAL:
                raise ValueError('Archive expands beyond the size limit')
        if 'scan.json' not in names or zf.getinfo('scan.json').file_size > MAX_JSON:
            raise ValueError('Missing or oversized scan.json')
        raw = zf.read('scan.json')
        doc = json.loads(raw.decode('utf-8'), object_pairs_hook=_pairs_no_duplicates,
                         parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Invalid JSON number')))
        if not isinstance(doc, dict):
            raise ValueError('Invalid scan document')
        frames = doc.get('frames')
        if not isinstance(frames, list) or not 8 <= len(frames) <= 64:
            raise ValueError('Tracked scans require 8 to 64 frames')
        expected = {'scan.json'}
        payloads = []
        for i, f in enumerate(frames):
            if not isinstance(f, dict):
                raise ValueError('Invalid frame')
            rgb_name, dep_name = f'rgb/{i:04d}.jpg', f'depth/{i:04d}.f32'
            if f.get('rgb') != rgb_name or f.get('depth') != dep_name:
                raise ValueError('Frame members must use canonical ordered names')
            expected.update((rgb_name, dep_name))
            rw, rh, dw, dh = (f.get(k) for k in ('width', 'height', 'depthWidth', 'depthHeight'))
            if any(type(x) is not int for x in (rw, rh, dw, dh)) or not (1 <= rw <= 960 and 1 <= rh <= 960 and 1 <= dw <= 640 and 1 <= dh <= 640):
                raise ValueError('Image dimensions exceed limits')
            if dw * dh > 409600 or rw * rh > 921600:
                raise ValueError('Image pixel count exceeds limits')
            if rgb_name not in names or dep_name not in names:
                raise ValueError('Missing frame payload')
            rgb = zf.read(rgb_name)
            depth = zf.read(dep_name)
            if len(depth) != dw * dh * 4 or len(rgb) > 4 * 1024 * 1024:
                raise ValueError('Invalid depth or RGB payload size')
            try:
                import io
                with Image.open(io.BytesIO(rgb)) as im:
                    if im.format != 'JPEG' or im.size != (rw, rh):
                        raise ValueError('JPEG dimensions do not match declaration')
                    im.load()
                    rgb_image = np.asarray(im.convert('RGB'), dtype=np.uint8)
            except Exception as e:
                raise ValueError('Malformed RGB JPEG') from e
            depth_map = np.frombuffer(depth, dtype='<f4').reshape(dh, dw).copy()
            if not np.isfinite(depth_map).all() or np.any((depth_map != 0) & ((depth_map < .2) | (depth_map > 8.0))):
                raise ValueError('Depth values must be zero or between 0.2 and 8 meters')
            k = _intrinsics(f.get('intrinsics'), rw, rh)
            kd = _intrinsics(f.get('depthIntrinsics'), dw, dh)
            pose = _pose(f.get('worldFromCamera'))
            try:
                ct, dt = float(f['cameraTimestampSeconds']), float(f['depthTimestampSeconds'])
            except (KeyError, TypeError, ValueError):
                raise ValueError('Invalid frame timestamps')
            if not math.isfinite(ct) or not math.isfinite(dt) or ct < 0 or dt < 0 or abs(ct-dt) > .05:
                raise ValueError('Stale or invalid depth timestamp')
            if f.get('trackingState') != 'tracking':
                raise ValueError('Tracking was lost during capture')
            payloads.append((f, rgb, rgb_image, depth_map, k, kd, pose))
        if names != expected:
            raise ValueError('Unexpected archive members')
    return doc, payloads


def import_tracked_scan(archive_path: Path, output: Path, max_frames=64, repos=Path('D:/Repos')) -> dict:
    if type(max_frames) is not int or not 8 <= max_frames <= 64:
        raise ValueError('max_frames must be between 8 and 64')
    doc, payloads = _read_archive(Path(archive_path))
    if doc.get('schema') != 'haunt-tracked-scan/v1' or doc.get('units') != 'meters' or doc.get('coordinateSystem') != 'right-handed-y-up' or doc.get('cameraConvention') != 'opencv' or doc.get('source') != 'arcore-environment-depth' or doc.get('up') != [0, 1, 0] or doc.get('worldToGlb') != np.eye(4).tolist() or doc.get('physicalPhoneQualified') is not False:
        raise ValueError('Unsupported tracked scan contract')
    if len(payloads) > max_frames:
        raise ValueError('Scan exceeds max_frames')
    poses = [p[-1] for p in payloads]
    if max(np.linalg.norm(a[:3, 3] - b[:3, 3]) for i, a in enumerate(poses) for b in poses[i+1:]) < .4:
        raise ValueError('Tracked views need at least 0.4 m camera baseline')

    world, images, masks, intrinsics = [], [], [], []
    out = Path(output)
    # Inputs are fully validated before any output is created.
    (out / 'images').mkdir(parents=True, exist_ok=True)
    for i, (f, rgb_bytes, rgb, depth, k, kd, pose) in enumerate(payloads):
        h, w = depth.shape
        yy, xx = np.indices((h, w), dtype=np.float64)
        z = depth.astype(np.float64)
        cam = np.stack(((xx-kd[0, 2])*z/kd[0, 0], (yy-kd[1, 2])*z/kd[1, 1], z), axis=-1)
        pts = cam @ pose[:3, :3].T + pose[:3, 3]
        valid = (z >= .2) & (z <= 8.0)
        # Sample the matching raw-sensor RGB grid by normalized pixel centers.
        xs = np.clip(np.rint((xx + .5) * rgb.shape[1] / w - .5).astype(int), 0, rgb.shape[1]-1)
        ys = np.clip(np.rint((yy + .5) * rgb.shape[0] / h - .5).astype(int), 0, rgb.shape[0]-1)
        small_rgb = rgb[ys, xs].astype(np.float64) / 255.0
        world.append(pts); images.append(small_rgb); masks.append(valid); intrinsics.append(kd)
        (out / 'images' / f'scan_{i:04d}.jpg').write_bytes(rgb_bytes)
    quality = export_room_mesh(out / 'scene.glb', world, images, masks, poses, intrinsics, world_to_glb=np.eye(4))
    (out / 'geometry-quality.json').write_text(json.dumps(quality, indent=2))
    if quality['imageSupportedFraction'] < .30 or quality['supportedViewFraction'] < .70 or quality['supportedCount'] < 5000:
        raise RoomGeometryError('Tracked scan did not establish enough supported room geometry')

    import trimesh
    from roomsplat.pipeline.poses import _write_cameras_bin, _write_images_bin, _write_points3d_bin
    from scipy.spatial.transform import Rotation
    camera_defs, image_defs = {}, {}
    for i, (f, rgb_bytes, rgb, depth, k, kd, pose) in enumerate(payloads, 1):
        camera_defs[i] = dict(model_id=1, width=f['width'], height=f['height'], params=[float(k[0,0]), float(k[1,1]), float(k[0,2]), float(k[1,2])])
        w2c = np.linalg.inv(pose)
        q = Rotation.from_matrix(w2c[:3, :3]).as_quat()
        image_defs[i] = dict(qw=float(q[3]), qx=float(q[0]), qy=float(q[1]), qz=float(q[2]), tx=float(w2c[0,3]), ty=float(w2c[1,3]), tz=float(w2c[2,3]), camera_id=i, name=f'scan_{i-1:04d}.jpg')
    mesh = trimesh.load(out / 'scene.glb', force='scene', skip_materials=True).to_geometry()
    xyz = np.asarray(mesh.vertices)
    colors = np.asarray(mesh.visual.vertex_colors)[:, :3]
    selected = np.linspace(0, len(xyz)-1, min(50000, len(xyz)), dtype=int)
    cloud = {j+1: dict(x=float(xyz[n,0]), y=float(xyz[n,1]), z=float(xyz[n,2]), r=int(colors[n,0]), g=int(colors[n,1]), b=int(colors[n,2]), error=0., track=[]) for j,n in enumerate(selected)}
    sparse = out / 'sparse' / '0'; sparse.mkdir(parents=True, exist_ok=True)
    _write_cameras_bin(camera_defs, sparse/'cameras.bin')
    _write_images_bin(image_defs, sparse/'images.bin')
    _write_points3d_bin(cloud, sparse/'points3D.bin')
    camera_source = {'schema':'haunt-camera-source/v1','source':'arcore-depth','units':'meters','up':[0,1,0],'worldToGlb':np.eye(4).tolist(),'physicalPhoneQualified':False}
    (out/'camera-source.json').write_text(json.dumps(camera_source, indent=2))
    meta = dict(method='arcore-depth', frames_used=len(payloads), n_frames=len(payloads), n_points3D=len(cloud), vertexCount=quality['vertexCount'], faceCount=quality['faceCount'], poseSource='tracked ARCore environmental depth; metric estimate', geometry=quality)
    (out/'poses_meta.json').write_text(json.dumps(meta, indent=2))
    return meta
