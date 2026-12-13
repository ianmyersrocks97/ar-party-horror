"""Resume packaging this attempt's completed numeric camera solve."""
import json
import sys
from pathlib import Path
import numpy as np

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / 'reconstruction'))
from room_poses import write_room_geometry

scene = Path(__file__).with_name('candidate') / 'output'
capture = json.loads((scene / 'capture.json').read_text())
assert capture == {k: json.loads((scene.parent / 'manifest.json').read_text())[k] for k in ('jobId', 'setId', 'revision')}
paths, world, rgb, masks, poses, intrinsics = [], [], [], [], [], []
files = sorted((scene / 'pose-data').glob('*.npz'))
assert len(files) == 64
for path in files:
    with np.load(path, allow_pickle=False) as values:
        source = scene / 'images' / str(values['source'])
        assert source.is_file()
        paths.append(source)
        world.append(values['world'])
        rgb.append(values['rgb'].astype(np.float32))
        masks.append(values['mask'])
        poses.append(values['cameraToWorld'])
        intrinsics.append(values['intrinsics'])
stats = write_room_geometry(scene, paths, world, rgb, masks, np.stack(poses), np.stack(intrinsics),
                            available_frames=len(list((scene / 'images').glob('*.jpg'))))
(scene / 'camera-recovery.json').write_text(json.dumps(stats, indent=2) + '\n')
print(json.dumps(stats, indent=2))
