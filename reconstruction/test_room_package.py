import hashlib
import json
import tempfile
import unittest
from pathlib import Path

import numpy as np
import trimesh

from room_package import build_room_package, write_room_package


class RoomPackageTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='haunt-package-')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.output = self.root / 'room'
        self.output.mkdir()
        self.clip = self.root / 'original.mp4'
        self.clip.write_bytes(b'original-video-provenance-fixture')
        self.transform = np.array([[1, 0, 0, 2], [0, -1, 0, 0], [0, 0, -1, 0], [0, 0, 0, 1]], dtype=float)
        pose = np.eye(4)
        pose[:3, 3] = [3, 4, 5]
        self.cameras = {'convention': 'OpenCV camera-to-world', 'worldToGlb': self.transform.tolist(), 'views': [{
            'clipId': 'clip-1', 'viewIndex': 0, 'cameraToWorldOpenCV': pose.tolist(),
            'cameraToGlbOpenCV': (self.transform @ pose).tolist()}]}
        self.frames = [{'clipId': 'clip-1', 'viewIndex': 0, 'image': 'view.png', 'sourceImage': 'source.png', 'numeric': 'view.npz'}]
        for name in ('view.png', 'source.png', 'view.npz'):
            (self.output / name).write_bytes(b'referenced-frame-fixture')
        trimesh.creation.box().export(self.output / 'scene.glb')
        self.save_metadata()

    def save_metadata(self):
        (self.output / 'frames.json').write_text(json.dumps(self.frames), encoding='utf-8')
        (self.output / 'cameras.json').write_text(json.dumps(self.cameras), encoding='utf-8')

    def build(self, **changes):
        return build_room_package(**dict(job_id='job-1', set_id='room-1', revision=3,
            clips=[{'clipId': 'clip-1', 'filePath': str(self.clip)}], output_dir=self.output,
            world_to_glb=self.transform.tolist(), **changes))

    def test_real_artifacts_produce_portable_unqualified_package(self):
        package = self.build()
        self.assertEqual(package['roomId'], 'room-1')
        self.assertEqual(package['sourceViewCount'], 1)
        self.assertEqual(package['sourceClips'][0]['sha256'], hashlib.sha256(self.clip.read_bytes()).hexdigest())
        self.assertNotIn(str(self.clip), json.dumps(package))
        self.assertIsNone(package['assets']['collision'])
        self.assertIsNone(package['assets']['occlusion'])
        self.assertIsNone(package['roomToARWorld'])
        self.assertIsNone(package['scaleConfidence'])
        self.assertEqual(package['objects'], [])
        self.assertEqual(package['tracking']['readiness'], 'unqualified')
        np.testing.assert_allclose(np.array(package['roomToReconstruction']) @ self.transform, np.eye(4))
        destination = write_room_package(package, self.output)
        self.assertEqual(json.loads(destination.read_text())['assetChecksums']['scene.glb'], hashlib.sha256((self.output / 'scene.glb').read_bytes()).hexdigest())

    def test_malformed_and_wrong_direction_transforms_are_rejected(self):
        for matrix in ([[1, 0], [0, 1]], np.zeros((4, 4)).tolist(), [[float('nan')] * 4] * 4):
            with self.subTest(matrix=matrix), self.assertRaises(ValueError):
                build_room_package(job_id='j', set_id='s', revision=1,
                    clips=[{'clipId':'clip-1', 'filePath':str(self.clip)}], output_dir=self.output, world_to_glb=matrix)
        with self.assertRaises(ValueError):
            self.build(inverse_world_to_glb=np.eye(4).tolist())
        pose = np.array(self.cameras['views'][0]['cameraToWorldOpenCV'])
        self.cameras['views'][0]['cameraToGlbOpenCV'] = (pose @ self.transform).tolist()
        self.save_metadata()
        with self.assertRaisesRegex(ValueError, 'worldToGlb @'):
            self.build()

    def test_missing_and_unsafe_asset_references_are_rejected(self):
        self.frames[0]['image'] = '../original.mp4'
        self.save_metadata()
        with self.assertRaises(ValueError):
            self.build()
        self.frames[0]['image'] = 'missing.png'
        self.save_metadata()
        with self.assertRaises((ValueError, FileNotFoundError)):
            self.build()
        (self.output / 'scene.glb').write_bytes(b'not-a-glb')
        with self.assertRaisesRegex(ValueError, 'GLB'):
            self.build()

    def test_mismatched_view_identity_is_rejected(self):
        self.cameras['views'][0]['clipId'] = 'another-clip'
        self.save_metadata()
        with self.assertRaisesRegex(ValueError, 'identities'):
            self.build()

    def test_existing_package_cannot_be_overwritten(self):
        package = self.build()
        destination = write_room_package(package, self.output)
        before = destination.read_bytes()
        with self.assertRaises(FileExistsError):
            write_room_package({'changed':True}, self.output)
        self.assertEqual(before, destination.read_bytes())


if __name__ == '__main__':
    unittest.main()
