import math
import unittest

import numpy as np
from scipy.spatial.transform import Rotation

from coordinate_frames import (
    is_rigid_so3_pose,
    opencv_pose_to_unity,
    room_cv_camera_to_unity_room,
    rotate_camera_pose,
    rotate_intrinsics,
    unity_pose_to_opencv,
    unity_room_camera_to_room_cv,
)


def _pose(euler, translation):
    mat = np.eye(4, dtype=np.float64)
    mat[:3, :3] = Rotation.from_euler('xyz', euler, degrees=True).as_matrix()
    mat[:3, 3] = translation
    return mat


def _rot_err_deg(a, b):
    cos_theta = np.clip((np.trace(a[:3, :3].T @ b[:3, :3]) - 1.0) / 2.0, -1.0, 1.0)
    return float(math.degrees(math.acos(float(cos_theta))))


class CoordinateFrameTests(unittest.TestCase):
    def test_opencv_unity_and_room_conversions_round_trip_and_det_plus_one(self):
        poses = [
            _pose((12, -28, 17), (1.2, -0.8, 3.4)),
            _pose((-18, 63, -40), (-2.5, 1.7, 0.9)),
            _pose((45, 11, 109), (4.1, 0.3, -2.2)),
        ]
        k0 = np.array([[500.0, 0.0, 310.0], [0.0, 480.0, 230.0], [0.0, 0.0, 1.0]])
        width, height = 640, 480
        point_world_cv = np.array([1.7, -0.9, 6.2, 1.0])

        for pose in poses:
            self.assertTrue(is_rigid_so3_pose(pose))
            for deg in (0, 90, 180, 270):
                p_cv_rot = rotate_camera_pose(pose, deg, 'opencv')
                self.assertTrue(is_rigid_so3_pose(p_cv_rot))

                p_unity = opencv_pose_to_unity(p_cv_rot)
                self.assertTrue(is_rigid_so3_pose(p_unity))
                self.assertAlmostEqual(float(np.linalg.det(p_unity[:3, :3])), 1.0, places=9)

                # Rotation commutes with basis change
                p_unity_then_rot = rotate_camera_pose(opencv_pose_to_unity(pose), deg, 'unity')
                np.testing.assert_allclose(p_unity, p_unity_then_rot, atol=1e-9)

                # Round trip < 1 mm / < 0.01 deg
                back_cv = unity_pose_to_opencv(p_unity)
                self.assertLess(_rot_err_deg(back_cv, p_cv_rot), 0.01)
                self.assertLess(float(np.linalg.norm(back_cv[:3, 3] - p_cv_rot[:3, 3])), 1e-3)

                # Room RH (+Y up, -Z fwd) <-> Unity Room LH (+Y up, +Z fwd)
                p_u_room = room_cv_camera_to_unity_room(p_cv_rot)
                self.assertTrue(is_rigid_so3_pose(p_u_room))
                back_room_cv = unity_room_camera_to_room_cv(p_u_room)
                self.assertLess(_rot_err_deg(back_room_cv, p_cv_rot), 0.01)
                self.assertLess(float(np.linalg.norm(back_room_cv[:3, 3] - p_cv_rot[:3, 3])), 1e-3)

                # Pixel reprojection consistency across clockwise sensor image rotation
                p_cam0 = (np.linalg.inv(pose) @ point_world_cv)[:3]
                if p_cam0[2] <= 0.1:
                    continue
                u0 = k0[0, 0] * p_cam0[0] / p_cam0[2] + k0[0, 2]
                v0 = k0[1, 1] * p_cam0[1] / p_cam0[2] + k0[1, 2]

                k_rot, w_rot, h_rot = rotate_intrinsics(k0, width, height, deg)
                p_cam_r = (np.linalg.inv(p_cv_rot) @ point_world_cv)[:3]
                ur = k_rot[0, 0] * p_cam_r[0] / p_cam_r[2] + k_rot[0, 2]
                vr = k_rot[1, 1] * p_cam_r[1] / p_cam_r[2] + k_rot[1, 2]
                if deg == 0:
                    exp_u, exp_v = u0, v0
                elif deg == 90:
                    exp_u, exp_v = height - 1.0 - v0, u0
                elif deg == 180:
                    exp_u, exp_v = width - 1.0 - u0, height - 1.0 - v0
                else:
                    exp_u, exp_v = v0, width - 1.0 - u0
                self.assertLess(math.hypot(ur - exp_u, vr - exp_v), 1e-6)

                k_back, wb, hb = rotate_intrinsics(k_rot, w_rot, h_rot, (360 - deg) % 360)
                self.assertEqual((wb, hb), (width, height))
                np.testing.assert_allclose(k_back, k0, atol=1e-9)

    def test_is_rigid_so3_pose_rejects_reflections(self):
        ref = np.diag([1.0, -1.0, 1.0, 1.0])
        self.assertFalse(is_rigid_so3_pose(ref))

    def test_matches_exact_cross_language_reference_vector(self):
        pose = np.array([
            [1.0, 0.0, 0.0, 5.0],
            [0.0, 1.0, 0.0, 8.0],
            [0.0, 0.0, 1.0, -4.0],
            [0.0, 0.0, 0.0, 1.0],
        ])
        unity = opencv_pose_to_unity(pose)
        np.testing.assert_allclose(unity[:, 3], [5.0, -8.0, -4.0, 1.0], atol=1e-12)
        np.testing.assert_allclose(unity[:3, :3], np.eye(3), atol=1e-12)


if __name__ == '__main__':
    unittest.main()
