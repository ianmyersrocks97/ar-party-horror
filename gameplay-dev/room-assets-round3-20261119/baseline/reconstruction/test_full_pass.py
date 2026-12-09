import tempfile
import subprocess
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np

from full_pass_depth import compute_world_to_glb, validate_depth_coverage
from full_pass_sfm import batch_windows, calibrate_depth_to_sparse, resolve_sparse_model, validate_manifest


class FullPassCpuTests(unittest.TestCase):
    def test_depth_coverage_allows_isolated_rejection_but_rejects_large_holes(self):
        validate_depth_coverage(173, 174)
        validate_depth_coverage(95, 100)
        validate_depth_coverage(4, 4)
        for retained, registered in ((3, 3), (94, 100), (4, 0), (5, 4)):
            with self.assertRaises(ValueError):
                validate_depth_coverage(retained, registered)

    def test_saved_component_selection_uses_cameras_instead_of_returned_id(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for name in ('0', '1'):
                (root / 'sparse' / name).mkdir(parents=True)
            pose = np.eye(4)
            intrinsic = np.diag([500., 500., 1.])
            camera = SimpleNamespace(calibration_matrix=lambda: intrinsic)
            image = SimpleNamespace(name='room.jpg', has_pose=True, camera_id=1,
                cam_from_world=lambda: SimpleNamespace(inverse=lambda: SimpleNamespace(matrix=lambda: pose[:3])))
            main = SimpleNamespace(num_reg_images=lambda: 1, num_points3D=lambda: 20,
                images={1: image}, cameras={1: camera})
            other = SimpleNamespace(num_reg_images=lambda: 1, num_points3D=lambda: 0)
            selected = {'modelId': 1, 'registeredViews': 1, 'pointCount': 20,
                'cameras': [{'image': 'room.jpg', 'cameraToWorldOpenCV': pose.tolist(),
                             'intrinsics': intrinsic.tolist()}]}
            loader = lambda path: main if Path(path).name == '0' else other
            self.assertEqual(resolve_sparse_model(root, selected, loader), root / 'sparse' / '0')
            selected['cameras'][0]['cameraToWorldOpenCV'][0][3] = 99
            with self.assertRaises(ValueError):
                resolve_sparse_model(root, selected, loader)

    def test_stage_process_propagates_failure_and_accepts_success(self):
        import full_pass
        with patch('full_pass._child_command', return_value=[sys.executable, '-c', 'pass']):
            full_pass._run_child(None, 'sfm', None)
        with patch('full_pass._child_command', return_value=[sys.executable, '-c', 'raise SystemExit(3)']):
            with self.assertRaises(subprocess.CalledProcessError) as failure:
                full_pass._run_child(None, 'sfm', None)
            self.assertEqual(failure.exception.returncode, 3)

    def test_manifest_checks_identity_paths_and_local_model_files(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            checkpoint = root / 'checkpoint'
            encoder = root / 'encoder'
            checkpoint.mkdir()
            encoder.mkdir()
            (checkpoint / 'config.json').write_text('{}')
            (checkpoint / 'model.safetensors').write_bytes(b'weights')
            (encoder / 'hubconf.py').write_text('')
            clip = root / 'clip.mp4'
            clip.write_bytes(b'video')
            manifest = {'jobId': 'job-1', 'setId': 'set-1', 'revision': 3,
                        'clips': [{'clipId': 'clip-1', 'filePath': str(clip)}]}
            validated = validate_manifest(manifest, checkpoint, encoder)
            self.assertEqual(validated['jobId'], 'job-1')
            self.assertEqual(validated['clips'][0]['filePath'], str(clip.resolve()))
            with self.assertRaises(ValueError):
                validate_manifest({**manifest, 'revision': True}, checkpoint, encoder)
            with self.assertRaises(ValueError):
                validate_manifest({**manifest, 'extra': 'unexpected'}, checkpoint, encoder)
            with self.assertRaises(ValueError):
                validate_manifest({**manifest, 'clips': [{'clipId': 'clip-1', 'filePath': str(clip), 'url': 'https://example.invalid'}]}, checkpoint, encoder)

    def test_sparse_landmarks_anchor_depth_scale_and_reject_bad_residual(self):
        depth = np.full((16, 16), 2.0, dtype=np.float64)
        intrinsic = np.eye(3)
        pose = np.eye(4)
        pixels = np.array([(x, y) for y in range(3, 6) for x in range(3, 6)], dtype=np.float64)
        world = np.column_stack((pixels * 4, np.full(len(pixels), 4.0)))
        scale, report = calibrate_depth_to_sparse(depth, intrinsic, intrinsic, pose, world, pixels)
        self.assertAlmostEqual(scale, 2.0)
        self.assertEqual(report['anchors'], 9)
        self.assertAlmostEqual(report['medianRelativeAnchorResidual'], 0.0)
        bad_depth = np.full((16, 16), 2.0, dtype=np.float64)
        bad_pixels = pixels[:8]
        bad_z = np.array([4.0] * 4 + [8.0] * 4)
        bad_world = np.column_stack((bad_pixels * bad_z[:, None], bad_z))
        with self.assertRaises(ValueError):
            calibrate_depth_to_sparse(bad_depth, intrinsic, intrinsic, pose, bad_world, bad_pixels)

    def test_world_to_glb_is_finite_and_invertible(self):
        poses = np.repeat(np.eye(4)[None, :, :], 3, axis=0)
        poses[:, 0, 3] = [-1, 0, 1]
        transform = compute_world_to_glb(poses)
        self.assertTrue(np.isfinite(transform).all())
        self.assertAlmostEqual(abs(np.linalg.det(transform[:3, :3])), 1.0)
        self.assertTrue(np.allclose(transform[3], [0, 0, 0, 1]))

    def test_gpu_windows_bound_context_and_visit_each_view_once(self):
        for count, limit in ((4, 4), (12, 12), (13, 12), (27, 12), (9, 4), (5, 2)):
            windows = list(batch_windows(count, limit))
            new_views = [index for start, end, _ in windows for index in range(start, end)]
            self.assertEqual(new_views, list(range(count)))
            self.assertTrue(all(len(indices) <= limit for _, _, indices in windows))


if __name__ == '__main__':
    unittest.main()
