import tempfile
import unittest
from pathlib import Path

import numpy as np
import trimesh

from room_mesh import export_room_mesh, _view_mesh


class RoomMeshChecks(unittest.TestCase):
    def setUp(self):
        self.h, self.w = 20, 24
        self.k = np.array([[40., 0, 11.5], [0, 40., 9.5], [0, 0, 1.]])
        self.poses = [np.eye(4), np.eye(4)]
        self.poses[1][0, 3] = .2
        self.masks = [np.ones((self.h, self.w), dtype=bool) for _ in range(2)]
        self.images = [np.full((self.h, self.w, 3), .4) for _ in range(2)]
        self.points = [self._plane(pose) for pose in self.poses]

    def _plane(self, pose):
        yy, xx = np.mgrid[:self.h, :self.w]
        z = np.full((self.h, self.w), 2.)
        return np.stack((pose[0, 3] + (xx-self.k[0, 2])*z/self.k[0, 0],
                         (yy-self.k[1, 2])*z/self.k[1, 1], z), axis=-1)

    def _export(self, points=None, poses=None, masks=None):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "room.glb"
            stats = export_room_mesh(path, points or self.points, self.images,
                                     masks or self.masks, poses or self.poses,
                                     [self.k, self.k])
            return stats, trimesh.load(path, force="scene")

    def test_translated_views_support_plane_and_export_glb_axis_conversion(self):
        stats, scene = self._export()
        self.assertGreater(stats["supportedCount"], 700)
        self.assertGreater(stats["faceCount"], 500)
        verts = np.vstack([g.vertices for g in scene.geometry.values()])
        self.assertAlmostEqual(float(np.median(verts[:, 2])), -2., places=5)
        self.assertTrue(all(np.all(g.face_normals[:, 2] > .99) for g in scene.geometry.values()))
        # Border points leave the other view's FOV under the translated baseline.
        self.assertGreater(stats["supportedFraction"], .8)

    def test_isolated_depth_artifact_is_removed(self):
        points = [p.copy() for p in self.points]
        points[0][10, 12, 2] = 4.
        points[0][10, 12, 0] = self.poses[0][0, 3] + (12-self.k[0, 2])*4/self.k[0, 0]
        stats, scene = self._export(points=points)
        self.assertLess(stats["supportedCount"], stats["candidateCount"])
        self.assertGreater(stats["faceCount"], 0)
        self.assertGreater(np.vstack([g.vertices for g in scene.geometry.values()])[:, 2].min(), -3.)

    def test_faces_do_not_bridge_depth_discontinuity(self):
        points = [p.copy() for p in self.points]
        for p in points:
            p[:, 12:, 2] = 3.
            p[:, 12:, 0] = self.poses[0][0, 3] + (np.arange(12, 24)[None, :]-self.k[0, 2])*3/self.k[0, 0]
            p[:, 12:, 1] = (np.arange(self.h)[:, None]-self.k[1, 2])*3/self.k[1, 1]
        mesh = _view_mesh(points[0], self.images[0], self.masks[0], self.poses[0], self.k)
        self.assertIsNotNone(mesh)
        # No face has vertices on both sides of the 2m-to-3m jump.
        camera_z = mesh.vertices[:, 2] * -1
        self.assertFalse(any(np.ptp(camera_z[f]) > .03 * np.mean(camera_z[f]) for f in mesh.faces))

    def test_stationary_duplicate_cameras_do_not_supply_support(self):
        poses = [np.eye(4), np.eye(4)]
        with tempfile.TemporaryDirectory() as td:
            with self.assertRaisesRegex(ValueError, "No mutually supported"):
                export_room_mesh(Path(td)/"room.glb", self.points, self.images,
                                 self.masks, poses, [self.k, self.k])

    def test_bad_shapes_are_rejected_at_boundary(self):
        with tempfile.TemporaryDirectory() as td:
            with self.assertRaisesRegex(ValueError, "shape"):
                export_room_mesh(Path(td)/"room.glb", [self.points[0][..., :2], self.points[1]],
                                 self.images, self.masks, self.poses, [self.k, self.k])


if __name__ == "__main__":
    unittest.main()
