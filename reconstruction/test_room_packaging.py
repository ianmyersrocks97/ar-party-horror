"""A supported solve must survive GLB + COLMAP + trainer camera packaging."""
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
from PIL import Image

from room_poses import write_room_geometry
from room_cameras import package_cameras


class RoomPackagingCheck(unittest.TestCase):
    def test_supported_solve_packages_source_camera_rays_and_poses(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'images').mkdir()
            yy, xx = np.mgrid[:64, :64]
            k = np.array([[100., 0, 31.5], [0, 100., 31.5], [0, 0, 1.]])
            paths, world, rgb, masks, poses = [], [], [], [], []
            for index in range(4):
                path = root / 'images' / f'{index:04d}.jpg'
                Image.new('RGB', (64, 64), (102, 102, 102)).save(path)
                pose = np.eye(4)
                pose[0, 3] = index * .05
                paths.append(path)
                world.append(np.stack((pose[0, 3]+(xx-31.5)*2/100,
                                       (yy-31.5)*2/100, np.full_like(xx, 2)), axis=-1))
                rgb.append(np.full((64, 64, 3), .4))
                masks.append(np.ones((64, 64), dtype=bool))
                poses.append(pose)
            stats = write_room_geometry(root, paths, world, rgb, masks,
                                        np.stack(poses), np.stack([k]*4), image_size=64)
            self.assertGreater(stats['faceCount'], 5000)
            self.assertEqual(package_cameras(root), 4)
            exported = json.loads((root / 'cameras.json').read_text())['views']
            for index, view in enumerate(exported):
                np.testing.assert_allclose(view['cameraToWorldOpenCV'], poses[index], atol=1e-7)
                np.testing.assert_allclose(view['intrinsics'], k, atol=1e-7)
            training = json.loads((root / 'training-input/transforms.json').read_text())
            self.assertEqual(len(training['frames']), 4)
            self.assertGreater((root/'seed.ply').stat().st_size, 1000)


if __name__ == '__main__':
    unittest.main()
