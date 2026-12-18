import hashlib
import json
import tempfile
import unittest
from pathlib import Path

import numpy as np
import trimesh

from room_package import (
    SCHEMA_VERSION_V2,
    build_room_package,
    build_room_package_v2,
    is_rigid_transform_4x4,
    migrate_v1_to_v2,
    validate_room_package_v2,
    write_room_package_v2,
)


class RoomPackageV2Tests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='haunt-rpv2-')
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.output = self.root / 'room'
        self.output.mkdir()
        self.clip = self.root / 'scan.mp4'
        self.clip.write_bytes(b'video-bytes-for-v2-test')
        trimesh.creation.box().export(self.output / 'scene.glb')
        trimesh.creation.box().export(self.output / 'collision.glb')
        trimesh.creation.box().export(self.output / 'occlusion.glb')
        self.frame_id = 'a' * 64
        self.landmarks = [
            {
                'id': 'lm-door',
                'kind': 'door',
                'label': 'Entry door',
                'position': [1.0, 1.0, 0.2],
                'rotation': [0.0, 0.0, 0.0, 1.0],
                'normal': [0.0, 0.0, 1.0],
                'bounds': None,
                'confidence': 0.95,
                'source': 'detected',
                'excludeFromLocalization': False,
            },
            {
                'id': 'lm-mirror',
                'kind': 'mirror',
                'label': 'Hall mirror',
                'position': [3.0, 1.5, 0.1],
                'rotation': [0.0, 0.0, 0.0, 1.0],
                'normal': [0.0, 0.0, 1.0],
                'bounds': None,
                'confidence': 0.9,
                'source': 'detected',
                'excludeFromLocalization': True,
            },
        ]
        self.bindings = [
            {
                'nodeId': 'hall',
                'landmarkId': 'lm-door',
                'position': [1.0, 0.0, 1.0],
                'enterRadiusMeters': 1.5,
                'exitHysteresisMeters': 0.4,
                'forbidden': False,
                'role': 'spawn',
                'source': 'auto_landmark',
            }
        ]

    def test_build_and_write_v2_with_separate_asset_hashes(self):
        pkg = build_room_package_v2(
            room_id='living-room',
            frame_id=self.frame_id,
            map_revision=1,
            output_dir=self.output,
            bounds={'min': [0.0, 0.0, 0.0], 'max': [12.0, 3.0, 10.0]},
            landmarks=self.landmarks,
            node_bindings=self.bindings,
            clips=[{'clipId': 'clip-1', 'filePath': str(self.clip)}],
        )
        self.assertEqual(pkg['schemaVersion'], SCHEMA_VERSION_V2)
        self.assertEqual(pkg['version'], '2.0')
        self.assertIsNone(pkg['roomToARWorld'])
        self.assertTrue(is_rigid_transform_4x4(pkg['reconstructionToRoom']))
        for key, fname in (('visual', 'scene.glb'), ('collision', 'collision.glb'), ('occlusion', 'occlusion.glb')):
            self.assertEqual(
                pkg['assets'][key]['sha256'],
                hashlib.sha256((self.output / fname).read_bytes()).hexdigest(),
            )
            self.assertEqual(pkg['assets'][key]['bytes'], (self.output / fname).stat().st_size)
        dest = write_room_package_v2(pkg, self.output)
        reloaded = validate_room_package_v2(json.loads(dest.read_text(encoding='utf-8')))
        self.assertEqual(reloaded, pkg)

    def test_rejects_reflections_shears_bad_inverse_and_policy_violations(self):
        base = build_room_package_v2(
            room_id='room',
            frame_id=self.frame_id,
            bounds={'min': [0.0, 0.0, 0.0], 'max': [12.0, 3.0, 10.0]},
            landmarks=self.landmarks,
            node_bindings=self.bindings,
        )
        # Reflection
        bad = json.loads(json.dumps(base))
        bad['reconstructionToRoom'] = [[1, 0, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
        bad['roomToReconstruction'] = bad['reconstructionToRoom']
        with self.assertRaisesRegex(ValueError, 'rigid'):
            validate_room_package_v2(bad)

        # Shear
        bad = json.loads(json.dumps(base))
        bad['reconstructionToRoom'] = [[1, 0.2, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
        with self.assertRaisesRegex(ValueError, 'rigid'):
            validate_room_package_v2(bad)

        # Non-inverse
        bad = json.loads(json.dumps(base))
        bad['reconstructionToRoom'] = [[1, 0, 0, 2], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
        with self.assertRaisesRegex(ValueError, 'inverse'):
            validate_room_package_v2(bad)

        # Non-null roomToARWorld
        bad = json.loads(json.dumps(base))
        bad['roomToARWorld'] = np.eye(4).tolist()
        with self.assertRaisesRegex(ValueError, 'roomToARWorld'):
            validate_room_package_v2(bad)

        # Non-commercial backend
        bad = json.loads(json.dumps(base))
        bad['reconstructionBackend'] = 'mast3r'
        with self.assertRaisesRegex(ValueError, 'backend'):
            validate_room_package_v2(bad)

        # Dangling landmarkId
        bad = json.loads(json.dumps(base))
        bad['nodeBindings'][0]['landmarkId'] = 'missing-lm'
        with self.assertRaisesRegex(ValueError, 'unknown landmarkId'):
            validate_room_package_v2(bad)

        # Unsafe asset path
        bad = json.loads(json.dumps(base))
        bad['assets']['visual'] = {'path': '../escape.glb', 'sha256': 'a' * 64, 'bytes': 12}
        with self.assertRaisesRegex(ValueError, 'Unsafe asset path'):
            validate_room_package_v2(bad)

    def test_migrate_v1_to_v2_round_trip(self):
        transform = np.array([[1, 0, 0, 2], [0, -1, 0, 0], [0, 0, -1, 0], [0, 0, 0, 1]], dtype=float)
        pose = np.eye(4)
        pose[:3, 3] = [3, 4, 5]
        cameras = {
            'convention': 'OpenCV camera-to-world',
            'worldToGlb': transform.tolist(),
            'views': [{
                'clipId': 'clip-1',
                'viewIndex': 0,
                'cameraToWorldOpenCV': pose.tolist(),
                'cameraToGlbOpenCV': (transform @ pose).tolist(),
            }],
        }
        frames = [{'clipId': 'clip-1', 'viewIndex': 0, 'image': 'view.png', 'sourceImage': 'source.png', 'numeric': 'view.npz'}]
        for name in ('view.png', 'source.png', 'view.npz'):
            (self.output / name).write_bytes(b'frame-data')
        (self.output / 'frames.json').write_text(json.dumps(frames), encoding='utf-8')
        (self.output / 'cameras.json').write_text(json.dumps(cameras), encoding='utf-8')

        v1 = build_room_package(
            job_id='job-1',
            set_id='room-1',
            revision=2,
            clips=[{'clipId': 'clip-1', 'filePath': str(self.clip)}],
            output_dir=self.output,
            world_to_glb=transform.tolist(),
        )
        v2 = migrate_v1_to_v2(
            v1,
            asset_sizes={'scene.glb': (self.output / 'scene.glb').stat().st_size},
        )
        self.assertEqual(v2['version'], '2.0')
        self.assertEqual(v2['units'], 'meters')
        self.assertIsNone(v2['roomToARWorld'])
        self.assertEqual(v2['provenance']['migratedFromVersion'], '1.0')
        self.assertTrue(is_rigid_transform_4x4(v2['reconstructionToRoom']))
        self.assertEqual(v2['assets']['visual']['bytes'], (self.output / 'scene.glb').stat().st_size)

        # Scaled positive v1 requires meters_per_unit
        v1_scaled = json.loads(json.dumps(v1))
        v1_scaled['reconstructionToRoom'] = [[2, 0, 0, 4], [0, 2, 0, 2], [0, 0, 2, -6], [0, 0, 0, 1]]
        with self.assertRaisesRegex(ValueError, 'meters_per_unit'):
            migrate_v1_to_v2(v1_scaled)
        v2_scaled = migrate_v1_to_v2(v1_scaled, meters_per_unit=0.5)
        self.assertTrue(is_rigid_transform_4x4(v2_scaled['reconstructionToRoom']))
        self.assertEqual([row[3] for row in v2_scaled['reconstructionToRoom']], [2.0, 1.0, -3.0, 1.0])


if __name__ == '__main__':
    unittest.main()
