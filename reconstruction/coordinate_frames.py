"""Standardized coordinate frame conversions matching host/src/location-alignment.ts.

Conventions:
- OpenCV camera/world: right-handed, +X right, +Y down, +Z forward.
- HAUNT Canonical Room: right-handed, +X right, +Y up, -Z forward.
- Unity AR / Unity Room: left-handed, +X right, +Y up, +Z forward.

Every pose conversion uses a two-sided change of basis so det(R) == +1 and R^T R == I.
"""
import numpy as np

OPENCV_TO_UNITY_BASIS = np.diag([1.0, -1.0, 1.0, 1.0])
ROOM_RH_TO_UNITY_LH_BASIS = np.diag([1.0, 1.0, -1.0, 1.0])
UNITY_CAM_TO_OPENCV_CAM = np.diag([1.0, -1.0, 1.0, 1.0])

VALID_ROTATIONS_CW = (0, 90, 180, 270)


def _as_mat4(pose):
    arr = np.asarray(pose, dtype=np.float64)
    if arr.shape == (16,):
        arr = arr.reshape(4, 4)
    if arr.shape != (4, 4) or not np.isfinite(arr).all():
        raise ValueError('Pose must be a finite 4x4 matrix')
    return arr


def is_rigid_so3_pose(pose, tol=1e-4):
    """Return True iff pose is affine 4x4 with R^T R = I and det(R) = +1."""
    try:
        arr = _as_mat4(pose)
    except ValueError:
        return False
    if not np.allclose(arr[3], [0.0, 0.0, 0.0, 1.0], atol=tol, rtol=0.0):
        return False
    rot = arr[:3, :3]
    if not np.allclose(rot.T @ rot, np.eye(3), atol=tol, rtol=0.0):
        return False
    return abs(float(np.linalg.det(rot)) - 1.0) <= tol


def opencv_pose_to_unity(pose_cv):
    """Proper similarity change of basis: T_unity = C_y @ T_cv @ C_y (det(R)=+1)."""
    return OPENCV_TO_UNITY_BASIS @ _as_mat4(pose_cv) @ OPENCV_TO_UNITY_BASIS


def unity_pose_to_opencv(pose_unity):
    """Exact inverse of opencv_pose_to_unity."""
    return opencv_pose_to_unity(pose_unity)


def room_cv_camera_to_unity_room(pose_room_from_cv):
    """Convert OpenCV camera pose in RH Room (+Y up, -Z fwd) to Unity LH Room (+Y up, +Z fwd)."""
    return ROOM_RH_TO_UNITY_LH_BASIS @ _as_mat4(pose_room_from_cv) @ UNITY_CAM_TO_OPENCV_CAM


def unity_room_camera_to_room_cv(pose_unity_room):
    """Exact inverse of room_cv_camera_to_unity_room."""
    return ROOM_RH_TO_UNITY_LH_BASIS @ _as_mat4(pose_unity_room) @ UNITY_CAM_TO_OPENCV_CAM


def _sensor_rotation_orig_from_rot(rotation_degrees_cw, convention):
    if rotation_degrees_cw not in VALID_ROTATIONS_CW:
        raise ValueError(f'rotation_degrees_cw must be one of {VALID_ROTATIONS_CW}')
    if convention not in ('opencv', 'unity'):
        raise ValueError('convention must be "opencv" or "unity"')
    if rotation_degrees_cw == 0:
        return np.eye(3, dtype=np.float64)
    if rotation_degrees_cw == 180:
        return np.diag([-1.0, -1.0, 1.0])
    if convention == 'opencv':
        if rotation_degrees_cw == 90:
            return np.array([[0.0, 1.0, 0.0], [-1.0, 0.0, 0.0], [0.0, 0.0, 1.0]])
        return np.array([[0.0, -1.0, 0.0], [1.0, 0.0, 0.0], [0.0, 0.0, 1.0]])
    if rotation_degrees_cw == 90:
        return np.array([[0.0, -1.0, 0.0], [1.0, 0.0, 0.0], [0.0, 0.0, 1.0]])
    return np.array([[0.0, 1.0, 0.0], [-1.0, 0.0, 0.0], [0.0, 0.0, 1.0]])


def rotate_camera_pose(pose, rotation_degrees_cw, convention='opencv'):
    """Adjust camera-to-world pose for clockwise in-plane sensor image rotation (det=+1)."""
    rot = np.eye(4, dtype=np.float64)
    rot[:3, :3] = _sensor_rotation_orig_from_rot(rotation_degrees_cw, convention)
    return _as_mat4(pose) @ rot


def rotate_intrinsics(intrinsics, width, height, rotation_degrees_cw):
    """Rotate 3x3 pinhole intrinsics to match clockwise image rotation."""
    if rotation_degrees_cw not in VALID_ROTATIONS_CW:
        raise ValueError(f'rotation_degrees_cw must be one of {VALID_ROTATIONS_CW}')
    k = np.asarray(intrinsics, dtype=np.float64)
    if k.shape == (9,):
        k = k.reshape(3, 3)
    if k.shape != (3, 3):
        raise ValueError('Intrinsics must be 3x3')
    fx, fy, cx, cy = float(k[0, 0]), float(k[1, 1]), float(k[0, 2]), float(k[1, 2])
    if rotation_degrees_cw == 0:
        return k.copy(), int(width), int(height)
    if rotation_degrees_cw == 90:
        return np.array([[fy, 0.0, height - 1.0 - cy], [0.0, fx, cx], [0.0, 0.0, 1.0]]), int(height), int(width)
    if rotation_degrees_cw == 180:
        return np.array([[fx, 0.0, width - 1.0 - cx], [0.0, fy, height - 1.0 - cy], [0.0, 0.0, 1.0]]), int(width), int(height)
    return np.array([[fy, 0.0, cy], [0.0, fx, width - 1.0 - cx], [0.0, 0.0, 1.0]]), int(height), int(width)
