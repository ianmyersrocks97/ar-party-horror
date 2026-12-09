"""Read calibrated scene inputs without loading native COLMAP DLLs on Windows."""
import importlib.util
import json
import os
from pathlib import Path

import numpy as np
from plyfile import PlyData, PlyElement
from scipy.spatial.transform import Rotation


def load_source(name, filename):
    spec = importlib.util.spec_from_file_location(name, filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def package_cameras(scene_dir, repos=Path('D:/Repos')):
    # Reuse vid2scene's portable binary reader; this route writes PINHOLE only.
    reader = load_source('vid2scene_colmap', repos / 'vid2scene/vid2scene_core/reduce_colmap_points.py')
    sparse = scene_dir / 'sparse/0'
    cameras = reader.read_cameras_binary(sparse / 'cameras.bin')
    images = reader.read_images_binary(sparse / 'images.bin')
    points = reader.read_points3D_binary(sparse / 'points3D.bin')
    frames, views, names = [], [], []
    for image in sorted(images.values(), key=lambda x: x.name):
        cam = cameras[image.camera_id]
        if cam.model != 1:
            raise ValueError('Room splat inputs must be undistorted PINHOLE cameras.')
        fx, fy, cx, cy = map(float, cam.params)
        w2c = np.eye(4)
        w2c[:3, :3] = Rotation.from_quat(image.qvec[[1, 2, 3, 0]]).as_matrix()
        w2c[:3, 3] = image.tvec
        c2w = np.linalg.inv(w2c)
        if not np.isfinite(c2w).all() or not (scene_dir / 'images' / image.name).is_file():
            raise ValueError('Camera or its source image is unavailable.')
        frames.append({'file_path': 'images/' + image.name, 'w': int(cam.width), 'h': int(cam.height),
                       'fl_x': fx, 'fl_y': fy, 'cx': cx, 'cy': cy,
                       'transform_matrix': (c2w @ np.diag([1, -1, -1, 1])).tolist()})
        views.append({'cameraToWorldOpenCV': c2w.tolist(),
                      'intrinsics': [[fx, 0, cx], [0, fy, cy], [0, 0, 1]],
                      'imageWidth': int(cam.width), 'imageHeight': int(cam.height), 'name': image.name})
        names.append({'sourceImage': 'images/' + image.name, 'viewIndex': len(names)})
    if len(frames) < 4 or not points:
        raise ValueError('Camera recovery did not produce a usable room.')
    data = np.empty(len(points), dtype=[(n, 'f4') for n in ('x', 'y', 'z')] +
                    [(n, 'u1') for n in ('red', 'green', 'blue')])
    for index, point in enumerate(points.values()):
        data[index] = (*point.xyz, *point.rgb)
    PlyData([PlyElement.describe(data, 'vertex')], text=False).write(scene_dir / 'seed.ply')
    transforms = json.dumps({'camera_model': 'OPENCV', 'ply_file_path': 'seed.ply', 'frames': frames}, indent=2)
    (scene_dir / 'transforms.json').write_text(transforms)
    # Brush searches recursively for COLMAP filenames. A dedicated input prevents
    # earlier failed solves or evaluation images from becoming training data.
    training_input = scene_dir / 'training-input'
    (training_input / 'images').mkdir(parents=True, exist_ok=True)
    (training_input / 'transforms.json').write_text(transforms)
    for source, dest in [(scene_dir / 'seed.ply', training_input / 'seed.ply')] + [
            (scene_dir / f['file_path'], training_input / f['file_path']) for f in frames]:
        if dest.exists():
            if os.path.samefile(source, dest):
                continue
            raise ValueError('Training input already contains a different source file.')
        os.link(source, dest)
    (scene_dir / 'frames.json').write_text(json.dumps(names, indent=2))
    (scene_dir / 'cameras.json').write_text(json.dumps({'convention': 'OpenCV camera to world; estimated scale',
        'worldToGlb': np.diag([1, -1, -1, 1]).tolist(), 'views': views}, indent=2))
    from roomsplat.pipeline.export import write_cameras_json
    viewer = scene_dir / 'room'
    viewer.mkdir(exist_ok=True)
    write_cameras_json(sparse, viewer)
    return len(frames)


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('scene_dir', type=Path)
    print(package_cameras(parser.parse_args().scene_dir))
