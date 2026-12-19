import json
import tempfile
import unittest
from pathlib import Path

import numpy as np
import trimesh
from PIL import Image

import localize_room
import room_landmarks
import room_objects
import room_package_v2


def _make_synthetic_room_cloud(width=4.0, depth=5.0, height=2.6, door_center_x=2.0, door_width=1.0, seed=7):
    rng = np.random.default_rng(seed)
    pts = []

    # Floor (y = 0) and ceiling (y = height)
    for y in (0.0, height):
        xs = rng.uniform(0.0, width, 1000)
        zs = rng.uniform(0.0, depth, 1000)
        pts.append(np.column_stack([xs, np.full_like(xs, y), zs]))

    # Left (x = 0) and right (x = width) walls
    for x in (0.0, width):
        ys = rng.uniform(0.0, height, 900)
        zs = rng.uniform(0.0, depth, 900)
        pts.append(np.column_stack([np.full_like(ys, x), ys, zs]))

    # Back wall (z = depth)
    xs = rng.uniform(0.0, width, 900)
    ys = rng.uniform(0.0, height, 900)
    pts.append(np.column_stack([xs, ys, np.full_like(xs, depth)]))

    # Front wall (z = 0) with a 1.0 m doorway opening (y in [0, 2.05])
    xs = rng.uniform(0.0, width, 1200)
    ys = rng.uniform(0.0, height, 1200)
    in_door = (np.abs(xs - door_center_x) < door_width * 0.5) & (ys < 2.05)
    xs = xs[~in_door]
    ys = ys[~in_door]
    pts.append(np.column_stack([xs, ys, np.zeros_like(xs)]))

    cloud = np.concatenate(pts, axis=0)
    cloud += rng.normal(0.0, 0.004, size=cloud.shape)
    return cloud


class RoomLandmarksAndA4Tests(unittest.TestCase):
    def test_structural_landmarks_extract_four_corners_door_and_validate_v2(self):
        cloud = _make_synthetic_room_cloud()
        result = room_landmarks.extract_structural_landmarks(cloud, seed=42)
        self.assertAlmostEqual(result['floorY'], 0.0, delta=0.05)
        self.assertAlmostEqual(result['ceilingY'], 2.6, delta=0.05)

        corners = [lm for lm in result['landmarks'] if lm['kind'] == 'corner']
        doors = [lm for lm in result['landmarks'] if lm['kind'] == 'door']
        self.assertEqual(len(corners), 4, f'Expected 4 corners, got {corners}')
        self.assertEqual(len(doors), 1, f'Expected 1 door, got {doors}')

        expected_corners = np.array([[0, 0, 0], [4, 0, 0], [0, 0, 5], [4, 0, 5]], dtype=np.float64)
        actual_corners = np.array([c['position'] for c in corners], dtype=np.float64)
        for target in expected_corners:
            self.assertLess(float(np.min(np.linalg.norm(actual_corners - target, axis=1))), 0.05)
        self.assertAlmostEqual(doors[0]['position'][0], 2.0, delta=0.12)
        self.assertAlmostEqual(doors[0]['position'][2], 0.0, delta=0.08)

        merged = room_landmarks.merge_landmarks(result['landmarks'], [])
        bindings = room_landmarks.default_node_bindings_from_landmarks(merged)
        pkg = {
            'schemaVersion': room_package_v2.SCHEMA_VERSION_V2,
            'version': room_package_v2.VERSION_V2,
            'roomId': 'synth-room',
            'frameId': 'a' * 64,
            'mapRevision': 1,
            'jobId': 'job-1',
            'setId': None,
            'reconstructionBackend': 'mapanything-apache',
            'units': 'meters',
            'metersPerUnit': 1,
            'scaleConfidence': 0.9,
            'coordinateSystem': room_package_v2.COORDINATE_SYSTEM_V2,
            'up': [0, 1, 0],
            'matrixConvention': room_package_v2.MATRIX_CONVENTION_V2,
            'reconstructionToRoom': np.eye(4).tolist(),
            'roomToReconstruction': np.eye(4).tolist(),
            'roomToARWorld': None,
            'bounds': {'min': [-0.5, -0.5, -0.5], 'max': [4.5, 3.0, 5.5]},
            'actorClearanceMeters': 0.35,
            'assets': {k: None for k in ('visual', 'collision', 'occlusion', 'cameras', 'frames', 'localizationIndex')},
            'landmarks': merged,
            'nodeBindings': bindings,
            'tracking': {'relocalizationMethod': 'xfeat-lightglue-pnp', 'readiness': 'pc_verified', 'physicalPhoneQualified': False},
            'physicsReadiness': 'mesh_verified',
            'sourceClips': [],
        }
        room_package_v2.validate_room_package_v2(pkg)

    def test_florence2_grounding_and_priority_merge(self):
        detections = [
            {'label': 'door', 'box': [10, 10, 60, 120], 'position': [2.0, 1.0, 0.0], 'score': 0.9},
            {'label': 'mirror', 'box': [70, 20, 120, 100], 'position': [0.0, 1.2, 2.5], 'score': 0.85},
            {'label': 'person', 'box': [130, 10, 180, 150], 'position': [1.5, 0.9, 2.0], 'score': 0.95},
            {'label': 'light fixture', 'box': [40, 0, 80, 20], 'position': [2.0, 2.5, 2.5], 'score': 0.75},
        ]
        grounded = room_landmarks.ground_landmarks_florence2(detections)
        kinds = [lm['kind'] for lm in grounded['landmarks']]
        self.assertEqual(kinds, ['door', 'mirror', 'light_fixture'])
        mirror = [lm for lm in grounded['landmarks'] if lm['kind'] == 'mirror'][0]
        self.assertTrue(mirror['excludeFromLocalization'])
        self.assertEqual(len(grounded['exclusionBoxes']), 2)

        host = [{'kind': 'door', 'label': 'Host Door', 'position': [2.05, 1.0, 0.0], 'confidence': 1.0, 'source': 'host_placed', 'excludeFromLocalization': False}]
        structural = [{'kind': 'door', 'label': 'Auto Door', 'position': [2.02, 1.0, 0.0], 'confidence': 0.7, 'source': 'detected', 'excludeFromLocalization': False}]
        merged = room_landmarks.merge_landmarks(structural, grounded['landmarks'], host_placed=host)
        doors = [lm for lm in merged if lm['kind'] == 'door']
        self.assertEqual(len(doors), 1)
        self.assertEqual(doors[0]['label'], 'Host Door')

    def test_room_objects_blocks_segformer_and_runs_florence2_mock(self):
        with tempfile.TemporaryDirectory() as tmp:
            scene = Path(tmp)
            images = scene / 'images'
            images.mkdir()
            Image.new('RGB', (160, 120), color=(128, 128, 128)).save(images / 'frame_001.jpg')

            with self.assertRaises(PermissionError):
                room_objects.segment_images(scene, backend='segformer-b0-ade20k')

            def mock_runner(img, prompts):
                self.assertIn('mirror', prompts)
                return [
                    {'label': 'door', 'box': [10, 10, 40, 80], 'score': 0.9},
                    {'label': 'mirror', 'box': [50, 10, 90, 70], 'score': 0.8},
                    {'label': 'person', 'box': [100, 10, 140, 110], 'score': 0.95},
                ]

            room_objects.segment_images(scene, backend='florence2-mit', model_runner=mock_runner)
            excl = json.loads((scene / 'semantics' / 'frame_001.exclusions.json').read_text())
            self.assertEqual(len(excl['boxes']), 2)
            summary = json.loads((scene / 'semantics' / 'summary.json').read_text())
            self.assertEqual(summary['backend'], 'florence2-mit')
            self.assertIn('door', summary['pixelsByLabel'])

    def test_localize_room_rotation_round_trip_and_restricted_backends(self):
        for bad in ('superpoint', 'superglue', 'mast3r', 'slam3r', 'orb-slam3', 'yolo-world'):
            with self.assertRaises(PermissionError):
                localize_room.create_feature_backend(bad)

        img = np.arange(120 * 160, dtype=np.uint8).reshape(120, 160)
        k = np.array([[200.0, 0.0, 80.5], [0.0, 210.0, 60.25], [0.0, 0.0, 1.0]])
        c2w_orig = np.eye(4)
        c2w_orig[:3, :3] = np.array([[0.0, 0.0, 1.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0]])
        c2w_orig[:3, 3] = [1.2, -0.4, 2.3]

        point_orig = np.array([0.35, -0.25, 2.5])
        uv_orig = k @ point_orig
        uv_orig = uv_orig[:2] / uv_orig[2]

        for deg in (0, 90, 180, 270):
            rot_img, k_u = localize_room.normalize_frame_rotation(img, k, deg)
            r_u = localize_room._rotation_matrix_for_degrees(deg)
            self.assertAlmostEqual(float(np.linalg.det(r_u)), 1.0, delta=1e-12)
            point_u = r_u @ point_orig
            uv_u = k_u @ point_u
            uv_u = uv_u[:2] / uv_u[2]
            if deg == 0:
                self.assertEqual(rot_img.shape, (120, 160))
                expected = uv_orig
            elif deg == 90:
                self.assertEqual(rot_img.shape, (160, 120))
                expected = np.array([119.0 - uv_orig[1], uv_orig[0]])
            elif deg == 180:
                self.assertEqual(rot_img.shape, (120, 160))
                expected = np.array([159.0 - uv_orig[0], 119.0 - uv_orig[1]])
            else:
                self.assertEqual(rot_img.shape, (160, 120))
                expected = np.array([uv_orig[1], 159.0 - uv_orig[0]])
            self.assertLess(float(np.linalg.norm(uv_u - expected)), 1e-6)

            c2w_u = np.eye(4)
            c2w_u[:3, :3] = c2w_orig[:3, :3] @ r_u.T
            c2w_u[:3, 3] = c2w_orig[:3, 3]
            recovered = localize_room.unrotate_camera_to_world(c2w_u, deg)
            self.assertAlmostEqual(float(np.linalg.det(recovered[:3, :3])), 1.0, delta=1e-12)
            self.assertLess(float(np.max(np.abs(recovered - c2w_orig))), 1e-9)

    def test_localize_room_pluggable_xfeat_and_exclusion_boxes(self):
        with tempfile.TemporaryDirectory() as tmp:
            scene = Path(tmp)
            (scene / 'images').mkdir()
            (scene / 'room').mkdir()
            (scene / 'semantics').mkdir()
            frame_id = 'b' * 64
            (scene / 'room' / 'scene-index.json').write_text(json.dumps({'frameId': frame_id}))

            # Flat wall at z = 2.0 facing the camera so grid pixels lift cleanly.
            xs, ys = np.meshgrid(np.linspace(-2.0, 2.0, 80), np.linspace(-1.5, 1.5, 60))
            verts = np.column_stack([xs.ravel(), ys.ravel(), np.full(xs.size, 2.0)])
            faces = []
            for r in range(59):
                for c in range(79):
                    i = r * 80 + c
                    faces.append([i, i + 1, i + 80])
                    faces.append([i + 1, i + 81, i + 80])
            trimesh.Trimesh(vertices=verts, faces=faces).export(scene / 'scene.glb')

            views = []
            for idx in range(3):
                name = f'v{idx}.jpg'
                Image.new('L', (160, 120), color=120).save(scene / 'images' / name)
                views.append({
                    'name': name,
                    'imageWidth': 160,
                    'imageHeight': 120,
                    'intrinsics': [[120.0, 0.0, 80.0], [0.0, 120.0, 60.0], [0.0, 0.0, 1.0]],
                    'cameraToWorldOpenCV': np.eye(4).tolist(),
                })
                # Exclude left half (x <= 70) as a mirror/person zone.
                (scene / 'semantics' / f'v{idx}.exclusions.json').write_text(
                    json.dumps({'boxes': [[0, 0, 70, 120]]})
                )
            (scene / 'cameras.json').write_text(json.dumps({'worldToGlb': np.eye(4).tolist(), 'views': views}))

            def fake_xfeat(image):
                gx, gy = np.meshgrid(np.linspace(15, 145, 10), np.linspace(20, 100, 6))
                pts = np.column_stack([gx.ravel(), gy.ravel()]).astype(np.float32)
                desc = np.ones((len(pts), 64), dtype=np.float32)
                return pts, desc

            fb = localize_room.create_feature_backend('xfeat-lightglue', extractor=fake_xfeat)
            out_index = scene / 'localizer.npz'
            meta = localize_room.build_index(scene, out_index, feature_backend=fb)
            self.assertEqual(meta['method'], 'xfeat-lightglue-pnp')
            self.assertEqual(meta['backend'], 'xfeat-lightglue')
            self.assertEqual(meta['excludedKeypoints'], 3 * 24)  # 4 columns x 6 rows x 3 views
            self.assertTrue(out_index.is_file())

    def test_track_a_review_guards_mast3r_non_sift_graph_nodes_and_safe_id(self):
        import room_poses

        # MASt3R is blocked by default (commercial license policy)
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(PermissionError):
                room_poses.run_room_poses(Path(tmp), Path(tmp), Path(tmp), Path(tmp) / 'm.pth')

        # RoomLocalizer rejects non-SIFT indexes
        with tempfile.TemporaryDirectory() as tmp:
            idx = Path(tmp) / 'xfeat.npz'
            np.savez_compressed(
                idx,
                descriptors=np.ones((4, 64), dtype=np.float32),
                xyz=np.zeros((4, 3), dtype=np.float32),
                references=np.zeros(4, dtype=np.int32),
                metadata=np.array(json.dumps({
                    'version': 1,
                    'frameId': 'c' * 64,
                    'method': 'xfeat-lightglue-pnp',
                    'references': ['v0.jpg'],
                })),
            )
            with self.assertRaisesRegex(ValueError, 'SIFT'):
                localize_room.RoomLocalizer(idx)

        # Default node bindings map onto Minotaur graph node IDs
        lms = [
            {'id': 'd1', 'kind': 'door', 'position': [0, 0, 0], 'excludeFromLocalization': False},
            {'id': 'd2', 'kind': 'door', 'position': [1, 0, 0], 'excludeFromLocalization': False},
            {'id': 'c1', 'kind': 'corner', 'position': [2, 0, 0], 'excludeFromLocalization': False},
            {'id': 'c2', 'kind': 'corner', 'position': [3, 0, 0], 'excludeFromLocalization': False},
        ]
        bindings = room_landmarks.default_node_bindings_from_landmarks(lms)
        self.assertEqual([b['nodeId'] for b in bindings], ['tribute-door', 'hall', 'corner-a', 'corner-b'])

        # More than 7 landmarks cap cleanly at the 7 valid Minotaur graph nodes (no node-01 overflow)
        many = [
            {'id': f'lm-{i}', 'kind': 'door' if i < 2 else 'corner', 'position': [float(i), 0.0, 0.0], 'excludeFromLocalization': False}
            for i in range(10)
        ]
        capped = room_landmarks.default_node_bindings_from_landmarks(many)
        allowed_nodes = {'tribute-door', 'hall', 'corner-a', 'corner-b', 'hall-fork', 'spine', 'mouth'}
        self.assertEqual(len(capped), 7)
        self.assertEqual(set(b['nodeId'] for b in capped), allowed_nodes)

        # nodeBinding nodeId rejects __proto__
        with self.assertRaisesRegex(ValueError, 'Invalid nodeBinding nodeId'):
            room_package_v2.validate_room_package_v2({
                'schemaVersion': room_package_v2.SCHEMA_VERSION_V2,
                'version': room_package_v2.VERSION_V2,
                'roomId': 'r',
                'frameId': 'a' * 64,
                'mapRevision': 1,
                'jobId': None,
                'setId': None,
                'reconstructionBackend': 'manual',
                'units': 'meters',
                'metersPerUnit': 1,
                'scaleConfidence': None,
                'coordinateSystem': room_package_v2.COORDINATE_SYSTEM_V2,
                'up': [0, 1, 0],
                'matrixConvention': room_package_v2.MATRIX_CONVENTION_V2,
                'reconstructionToRoom': np.eye(4).tolist(),
                'roomToReconstruction': np.eye(4).tolist(),
                'roomToARWorld': None,
                'bounds': {'min': [-1, -1, -1], 'max': [1, 1, 1]},
                'actorClearanceMeters': 0.35,
                'assets': {k: None for k in ('visual', 'collision', 'occlusion', 'cameras', 'frames', 'localizationIndex')},
                'landmarks': [],
                'nodeBindings': [{
                    'nodeId': '__proto__',
                    'landmarkId': None,
                    'position': [0, 0, 0],
                    'enterRadiusMeters': 1.0,
                    'exitHysteresisMeters': 0.25,
                    'forbidden': False,
                    'role': 'patrol',
                    'source': 'host_placed',
                }],
                'tracking': {'relocalizationMethod': None, 'readiness': 'unqualified', 'physicalPhoneQualified': False},
                'physicsReadiness': 'unqualified',
                'sourceClips': [],
            })


if __name__ == '__main__':
    unittest.main()
