"""
Real NVIDIA MotionBricks-SOMA-RP-v1 (mmm_v6_soma_fp16.onnx) inference core
for both Option A (live LAN host streaming) and Option B (offline horror bank baking).

Zero NVIDIA evaluation-only BVH sample files are used: all conditioning target poses
are synthesized mathematically from the SOMA rest skeleton, so generated animations
fall cleanly under Apache 2.0 + NVIDIA Open Model Agreement.
"""

from __future__ import annotations

import base64
import json
import math
import os
import struct
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy.spatial.transform import Rotation

# Exact 23-bone SOMA subset matching MonsterPoseBank.cs on the Android phone.
HAUNT_BONES: List[str] = [
    "Hips", "Spine1", "Spine2", "Chest", "Neck1", "Neck2", "Head",
    "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
    "RightShoulder", "RightArm", "RightForeArm", "RightHand",
    "LeftLeg", "LeftShin", "LeftFoot", "LeftToeBase",
    "RightLeg", "RightShin", "RightFoot", "RightToeBase",
]

HAUNT_PARENTS: List[int] = [
    -1, 0, 1, 2, 3, 4, 5,
    3, 7, 8, 9,
    3, 11, 12, 13,
    0, 15, 16, 17,
    0, 19, 20, 21,
]

SAMPLE_RATE = 30.0
BOUNDARY_FRAMES = 3
FRAME_BYTES = 4 + len(HAUNT_BONES) * 8  # 188 bytes


def _rot_from_6d(x_raw: np.ndarray, y_raw: np.ndarray) -> np.ndarray:
    """Gram-Schmidt 6D -> 3x3 rotation matrix matching motionbricks/model/soma/kernels.py."""
    x = x_raw / (np.linalg.norm(x_raw) + 1e-8)
    z = np.cross(x, y_raw)
    z = z / (np.linalg.norm(z) + 1e-8)
    y = np.cross(z, x)
    return np.stack([x, y, z], axis=1).astype(np.float32)


def _heading_from_legs(right_leg: np.ndarray, left_leg: np.ndarray) -> float:
    across = np.array([right_leg[0] - left_leg[0], 0.0, right_leg[2] - left_leg[2]], dtype=np.float64)
    n = np.linalg.norm(across)
    if n <= 1e-6:
        return 0.0
    across /= n
    fwd = np.cross(np.array([0.0, 1.0, 0.0]), across)
    return float(math.atan2(fwd[0], fwd[2]))


def _rot_y(angle: float) -> np.ndarray:
    c, s = math.cos(angle), math.sin(angle)
    return np.array([[c, 0.0, s], [0.0, 1.0, 0.0], [-s, 0.0, c]], dtype=np.float32)


def _euler_xyz(rx_deg: float, ry_deg: float, rz_deg: float) -> np.ndarray:
    return Rotation.from_euler("xyz", [rx_deg, ry_deg, rz_deg], degrees=True).as_matrix().astype(np.float32)


def _load_soma_rest_skeleton(mb_root: Path) -> Tuple[List[str], np.ndarray, np.ndarray, np.ndarray]:
    """
    Load the 30-joint SOMA rest skeleton directly from soma_base_skel_minimal_no_root.usd.
    Returns (model_joint_names[30], parents[30], rest_world_pos[30,3], rest_world_rot[30,3,3])
    in SOMA Y-up right-handed model space (meters).
    """
    manifest_path = mb_root / "motionbricks" / "assets" / "onnx" / "soma" / "soma_n1.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    model_joints: List[str] = manifest["joint_names"]

    usd_path = mb_root / "motionbricks" / "assets" / "human" / "soma_base_skel_minimal_no_root.usd"
    from pxr import Usd, UsdGeom, UsdSkel

    stage = Usd.Stage.Open(str(usd_path))
    meters_per_unit = float(UsdGeom.GetStageMetersPerUnit(stage) or 1.0)
    skel_prim = None
    for prim in stage.Traverse():
        if prim.IsA(UsdSkel.Skeleton):
            skel_prim = prim
            break
    if skel_prim is None:
        raise RuntimeError(f"No UsdSkel.Skeleton found in {usd_path}")

    skel = UsdSkel.Skeleton(skel_prim)
    raw_joints = list(skel.GetJointsAttr().Get())
    rest_xforms = list(skel.GetRestTransformsAttr().Get())
    topo = UsdSkel.Topology(raw_joints)

    short_names = [j.split("/")[-1] for j in raw_joints]
    n_raw = len(short_names)
    raw_parents = [int(topo.GetParent(i)) for i in range(n_raw)]

    # USD matrices are row-major (translation in row 3); convert to column-vector 4x4 (M_col = M_usd.T).
    world_mats: List[np.ndarray] = [np.eye(4, dtype=np.float64)] * n_raw
    for i in range(n_raw):
        m = np.array(rest_xforms[i], dtype=np.float64).T
        m[:3, 3] *= meters_per_unit
        # Orthonormalize upper-left 3x3
        for col in range(3):
            norm = np.linalg.norm(m[:3, col])
            if norm > 1e-6:
                m[:3, col] /= norm
        p = raw_parents[i]
        world_mats[i] = m if p < 0 else (world_mats[p] @ m)

    name_to_raw = {nm: idx for idx, nm in enumerate(short_names)}
    rest_pos = np.zeros((len(model_joints), 3), dtype=np.float32)
    rest_rot = np.zeros((len(model_joints), 3, 3), dtype=np.float32)
    parents = np.full(len(model_joints), -1, dtype=np.int32)
    model_name_to_idx = {nm: idx for idx, nm in enumerate(model_joints)}

    for mi, nm in enumerate(model_joints):
        ri = name_to_raw[nm]
        rest_pos[mi] = world_mats[ri][:3, 3].astype(np.float32)
        rest_rot[mi] = world_mats[ri][:3, :3].astype(np.float32)
        rp = raw_parents[ri]
        while rp >= 0 and short_names[rp] not in model_name_to_idx:
            rp = raw_parents[rp]
        parents[mi] = model_name_to_idx[short_names[rp]] if rp >= 0 else -1

    # Ground skeleton so lowest foot/toe starts near y = 0.03m and hips XZ at origin, facing +Z.
    min_y = float(np.min(rest_pos[:, 1]))
    hip_xz = np.array([rest_pos[0, 0], 0.0, rest_pos[0, 2]], dtype=np.float32)
    rest_pos[:, 0] -= hip_xz[0]
    rest_pos[:, 2] -= hip_xz[2]
    rest_pos[:, 1] -= max(0.0, min_y - 0.02)

    return model_joints, parents, rest_pos, rest_rot


class SomaMotionBricksEngine:
    """
    Lightweight ONNX Runtime wrapper for NVIDIA MotionBricks SOMA (mmm_v6_soma_fp16.onnx).
    Runs on RTX CUDA GPU when available, else falls back cleanly to CPUExecutionProvider.
    """

    def __init__(self, mb_root: str | Path, prefer_cuda: bool = True) -> None:
        self.mb_root = Path(mb_root)
        self.model_joints, self.model_parents, self.rest_pos, self.rest_rot = _load_soma_rest_skeleton(self.mb_root)
        self.joint_to_idx: Dict[str, int] = {nm: i for i, nm in enumerate(self.model_joints)}
        self.haunt_to_model: List[int] = [self.joint_to_idx[nm] for nm in HAUNT_BONES]
        self.right_leg_idx = self.joint_to_idx["RightLeg"]
        self.left_leg_idx = self.joint_to_idx["LeftLeg"]
        self.foot_joint_idxs = [self.joint_to_idx[n] for n in ("LeftFoot", "LeftToeBase", "RightFoot", "RightToeBase")]
        self.rest_hips_y = float(self.rest_pos[0, 1])
        self.rest_foot_min_y = float(min(self.rest_pos[idx, 1] for idx in self.foot_joint_idxs))

        # Compute SOMA rest facing angle so we normalize all poses cleanly to +Z forward.
        self.rest_heading = _heading_from_legs(self.rest_pos[self.right_leg_idx], self.rest_pos[self.left_leg_idx])
        # Precompute parent-to-child rest bone vectors for procedural target pose construction.
        self.rest_local_offset = np.zeros_like(self.rest_pos)
        for i in range(len(self.model_joints)):
            p = int(self.model_parents[i])
            self.rest_local_offset[i] = self.rest_pos[i] if p < 0 else (self.rest_pos[i] - self.rest_pos[p])

        onnx_path = self.mb_root / "motionbricks" / "assets" / "onnx" / "soma" / "mmm_v6_soma_fp16.onnx"
        if not onnx_path.exists() or onnx_path.stat().st_size < 10_000_000:
            raise FileNotFoundError(f"SOMA ONNX model not pulled: {onnx_path}")

        import onnxruntime as ort

        avail = ort.get_available_providers()
        providers = []
        if prefer_cuda and "CUDAExecutionProvider" in avail:
            # Only this ONNX process sees HAUNT's private runtime. Keep the
            # directory handle alive for delayed cuDNN loads during inference.
            if os.name == "nt":
                folder = os.environ.get("HAUNT_CUDA_DIR")
                if folder and not (os.path.isabs(folder) and os.path.isdir(folder)):
                    print(f"Ignoring invalid HAUNT_CUDA_DIR: {folder}", file=sys.stderr)
                    folder = None
                if not folder and os.environ.get("LOCALAPPDATA"):
                    folder = os.path.join(os.environ["LOCALAPPDATA"], "Haunt", "cuda13")
                if folder and os.path.isabs(folder) and os.path.isdir(folder):
                    self._cuda_dir = os.add_dll_directory(folder)
                    os.environ["PATH"] = folder + os.pathsep + os.environ.get("PATH", "")
            providers.append("CUDAExecutionProvider")
        providers.append("CPUExecutionProvider")

        sess_opts = ort.SessionOptions()
        sess_opts.intra_op_num_threads = 2
        sess_opts.log_severity_level = 3  # keep provider errors, omit per-node graph warnings
        sess_opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        self.session = ort.InferenceSession(str(onnx_path), sess_options=sess_opts, providers=providers)
        active = self.session.get_providers()
        self.provider_name = active[0] if active else "CPUExecutionProvider"
        if self.provider_name == "CUDAExecutionProvider":
            # A failed GPU run must never turn a six-actor GPU job into a CPU job.
            self.session.disable_fallback()
        self.engine_label = f"motionbricks-soma-fp16:{'cuda' if 'CUDA' in self.provider_name else 'cpu'}"

    def make_pose(
        self,
        root_xz: Tuple[float, float] = (0.0, 0.0),
        heading: float = 0.0,
        hip_dy: float = 0.0,
        joint_deltas_deg: Optional[Dict[str, Tuple[float, float, float]]] = None,
    ) -> Tuple[np.ndarray, np.ndarray]:
        """
        Synthesize a clean, anatomically valid 30-joint SOMA pose (world_pos[30,3], world_rot[30,3,3])
        by applying model-space Euler deltas (in degrees, +Z forward, +Y up, +X character-left)
        down the SOMA kinematic chain. Zero external BVH clips needed!
        """
        deltas = joint_deltas_deg or {}
        n = len(self.model_joints)
        pos = np.zeros((n, 3), dtype=np.float32)
        rot = np.zeros((n, 3, 3), dtype=np.float32)
        accum_delta = np.zeros((n, 3, 3), dtype=np.float32)

        yaw_mat = _rot_y(heading - self.rest_heading)

        for i, nm in enumerate(self.model_joints):
            p = int(self.model_parents[i])
            local_d = _euler_xyz(*deltas[nm]) if nm in deltas else np.eye(3, dtype=np.float32)
            if p < 0:
                accum_delta[i] = yaw_mat @ local_d
                pos[i] = np.array([root_xz[0], self.rest_hips_y + hip_dy, root_xz[1]], dtype=np.float32)
            else:
                accum_delta[i] = accum_delta[p] @ local_d
                pos[i] = pos[p] + (accum_delta[p] @ self.rest_local_offset[i])
            rot[i] = accum_delta[i] @ self.rest_rot[i]

        return pos, rot

    def generate(
        self,
        context_poses: List[Tuple[np.ndarray, np.ndarray]],
        target_poses: List[Tuple[np.ndarray, np.ndarray]],
        allowed_tokens: Tuple[int, ...] = (8, 9, 10, 11, 12),
    ) -> Tuple[np.ndarray, np.ndarray, np.ndarray, float]:
        """
        Run real NVIDIA MotionBricks SOMA ONNX inference!
        context_poses: 4 recent (pos[30,3], rot[30,3,3]) poses at 30 Hz.
        target_poses:  1..4 target (pos[30,3], rot[30,3,3]) poses at 30 Hz.
        Returns (out_pos[F,30,3], out_rot[F,30,3,3], foot_contacts[F,4], gen_ms) in SOMA model space.
        """
        assert len(context_poses) == 4
        assert 1 <= len(target_poses) <= 4
        n_targets = len(target_poses)
        padded_targets = list(target_poses) + [target_poses[-1]] * (4 - n_targets)
        guide = context_poses + padded_targets  # 8 poses

        # Align last context pose to origin facing +X (matches SOMA training heading_alignment=(1, 0)).
        last_ctx_pos, _ = guide[3]
        align_p = np.array([last_ctx_pos[0, 0], 0.0, last_ctx_pos[0, 2]], dtype=np.float32)
        cur_h = _heading_from_legs(last_ctx_pos[self.right_leg_idx], last_ctx_pos[self.left_leg_idx])
        desired_h = math.atan2(1.0, 0.0)  # +X
        align_yaw = cur_h - desired_h
        align_rot = _rot_y(align_yaw)
        align_inv = align_rot.T

        n_joints = len(self.model_joints)
        global_root = np.zeros((1, 8, 5), dtype=np.float32)
        local_root = np.zeros((1, 8, 4), dtype=np.float32)
        local_poses = np.zeros((1, 8, (n_joints - 1) * 3 + n_joints * 6), dtype=np.float32)

        aligned_pos = []
        aligned_rot = []
        for f in range(8):
            p_f = (guide[f][0] - align_p) @ align_inv.T
            r_f = np.einsum("ij,njk->nik", align_inv, guide[f][1])
            aligned_pos.append(p_f)
            aligned_rot.append(r_f)

        for f in range(8):
            nf = f if f == 3 else min(f + 1, 7)
            ch = aligned_pos[f][0]
            nh = aligned_pos[nf][0]
            h0 = _heading_from_legs(aligned_pos[f][self.right_leg_idx], aligned_pos[f][self.left_leg_idx])
            h1 = _heading_from_legs(aligned_pos[nf][self.right_leg_idx], aligned_pos[nf][self.left_leg_idx])
            dh = math.atan2(math.sin(h1 - h0), math.cos(h1 - h0))

            global_root[0, f, 0:3] = ch
            global_root[0, f, 3] = math.cos(h0)
            global_root[0, f, 4] = math.sin(h0)

            local_root[0, f, 0] = dh * SAMPLE_RATE
            local_root[0, f, 1] = (nh[0] - ch[0]) * SAMPLE_RATE
            local_root[0, f, 2] = (nh[2] - ch[2]) * SAMPLE_RATE
            local_root[0, f, 3] = ch[1]

            root_ground = np.array([ch[0], 0.0, ch[2]], dtype=np.float32)
            # Child positions relative to root ground
            rel = aligned_pos[f][1:] - root_ground
            local_poses[0, f, : (n_joints - 1) * 3] = rel.reshape(-1)
            # 6D rotations: first two columns of each 3x3 world rotation matrix
            rot_off = (n_joints - 1) * 3
            for j in range(n_joints):
                rm = aligned_rot[f][j]
                local_poses[0, f, rot_off + j * 6 : rot_off + j * 6 + 3] = rm[:, 0]
                local_poses[0, f, rot_off + j * 6 + 3 : rot_off + j * 6 + 6] = rm[:, 1]

        mask = np.zeros((1, 8), dtype=np.int32)
        mask[0, :4] = 1
        mask[0, 4 : 4 + n_targets] = 1

        tok_mask = np.zeros((1, 11), dtype=np.int32)
        for tk in allowed_tokens:
            if 6 <= tk <= 16:
                tok_mask[0, tk - 6] = 1
        if tok_mask.sum() == 0:
            tok_mask[0, 2:7] = 1

        t0 = time.perf_counter()
        pred_motions, pred_tokens = self.session.run(
            None,
            {
                "global_root_values": global_root,
                "has_global_root_values": mask,
                "local_root_values": local_root,
                "has_local_root_values": mask,
                "local_poses": local_poses,
                "has_local_poses": mask,
                "allowed_pred_num_tokens": tok_mask,
            },
        )
        gen_ms = (time.perf_counter() - t0) * 1000.0

        raw_count = int(np.clip(int(pred_tokens[0]) * 4, 24, pred_motions.shape[1]))
        valid_count = max(1, raw_count - 2 * BOUNDARY_FRAMES)
        out_pos = np.zeros((valid_count, n_joints, 3), dtype=np.float32)
        out_rot = np.zeros((valid_count, n_joints, 3, 3), dtype=np.float32)
        out_foot = np.zeros((valid_count, 4), dtype=np.float32)

        pos_off = 5
        rot_off = 5 + (n_joints - 1) * 3
        foot_off = pred_motions.shape[2] - 4

        for k in range(valid_count):
            rf = BOUNDARY_FRAMES + k
            row = pred_motions[0, rf]
            out_foot[k] = np.clip(row[foot_off : foot_off + 4], 0.0, 1.0)

            hips_a = row[0:3]
            root_g = np.array([hips_a[0], 0.0, hips_a[2]], dtype=np.float32)
            out_pos[k, 0] = align_rot @ hips_a + align_p
            child_rel = row[pos_off:rot_off].reshape(n_joints - 1, 3)
            for j in range(1, n_joints):
                out_pos[k, j] = align_rot @ (root_g + child_rel[j - 1]) + align_p
            for j in range(n_joints):
                off = rot_off + j * 6
                rm_a = _rot_from_6d(row[off : off + 3], row[off + 3 : off + 6])
                out_rot[k, j] = align_rot @ rm_a

        return out_pos, out_rot, out_foot, gen_ms

    def pack_frame_bytes(self, pos: np.ndarray, rot: np.ndarray, foot: np.ndarray) -> bytes:
        """
        Convert one SOMA 30-joint world pose into our compact 188-byte Unity binary frame:
          - Heading-normalized so character faces +Z (MonsterBody handles room placement & yaw).
          - Computes parent-relative world-delta rotations L_j = D_parent^T @ D_j in SOMA Y-up space.
          - Mirrors X (SOMA RH Y-up -> Unity LH Y-up: R_u = M @ R_s @ M, M = diag(-1,1,1)).
        """
        cur_h = _heading_from_legs(pos[self.right_leg_idx], pos[self.left_leg_idx])
        unyaw = _rot_y(-(cur_h - self.rest_heading))  # removes yaw so pose faces SOMA rest forward (+Z)

        # Compute model-space delta D_j relative to SOMA rest pose for the 23 Haunt bones.
        deltas_soma: List[np.ndarray] = []
        for mi in self.haunt_to_model:
            r_norm = unyaw @ rot[mi]
            d_j = r_norm @ self.rest_rot[mi].T
            deltas_soma.append(d_j)

        # N11: Ground the animated pose relative to its lowest foot/toe joint so feet stay planted
        # on the AR floor (no sinking 25 cm through the floor on crouch/stun or floating on stalk).
        anim_foot_min_y = float(min(pos[idx, 1] for idx in self.foot_joint_idxs))
        grounded_hips_y = float(pos[0, 1]) - (anim_foot_min_y - self.rest_foot_min_y)
        hip_dy = float(np.clip(grounded_hips_y - self.rest_hips_y, -0.45, 0.08))
        hip_mm = int(round(hip_dy * 1000.0))
        foot_mask = 0
        for bit in range(4):
            if float(foot[bit]) >= 0.5:
                foot_mask |= 1 << bit

        mirror = np.diag([-1.0, 1.0, 1.0])
        buf = bytearray(FRAME_BYTES)
        struct.pack_into("<hBB", buf, 0, max(-32767, min(32767, hip_mm)), foot_mask, 0)

        offset = 4
        for i in range(len(HAUNT_BONES)):
            p = HAUNT_PARENTS[i]
            l_soma = deltas_soma[i] if p < 0 else (deltas_soma[p].T @ deltas_soma[i])
            # Convert RH Y-up rotation matrix to Unity LH Y-up via similarity transform M R M.
            l_unity = mirror @ l_soma @ mirror
            q = Rotation.from_matrix(l_unity).as_quat()  # xyzw
            if q[3] < 0.0:
                q = -q
            qx = int(max(-32767, min(32767, round(float(q[0]) * 32767.0))))
            qy = int(max(-32767, min(32767, round(float(q[1]) * 32767.0))))
            qz = int(max(-32767, min(32767, round(float(q[2]) * 32767.0))))
            qw = int(max(-32767, min(32767, round(float(q[3]) * 32767.0))))
            struct.pack_into("<hhhh", buf, offset, qx, qy, qz, qw)
            offset += 8

        return bytes(buf)

    def pack_frame_b64(self, pos: np.ndarray, rot: np.ndarray, foot: np.ndarray) -> str:
        return base64.b64encode(self.pack_frame_bytes(pos, rot, foot)).decode("ascii")


# -------------------------------------------------------------------------
# Original Procedural Horror Smart-Primitive Pose Recipes (Zero BVH Assets)
# -------------------------------------------------------------------------
def horror_style_recipe(style: str, phase: float = 0.0) -> Tuple[float, float, Dict[str, Tuple[float, float, float]]]:
    """
    Return (stride_speed_mps, hip_dy, joint_deltas_deg) for a horror motion primitive.
    MotionBricks fills in the full 30 Hz physics-consistent body mechanics between these guides!
    """
    s = math.sin(phase)
    c = math.cos(phase)

    if style == "stalk":
        return (
            1.15,
            -0.09 + 0.025 * abs(s),
            {
                "Hips": (12.0, 5.0 * s, -3.0 * s),
                "Spine1": (10.0, -4.0 * s, 2.0 * s),
                "Spine2": (11.0, -5.0 * s, 0.0),
                "Chest": (8.0, -6.0 * s, 0.0),
                "Neck1": (-10.0, 4.0 * s, 0.0),
                "Head": (-14.0, 6.0 * c, 6.0 * s),
                "LeftArm": (22.0 - 24.0 * s, 0.0, -24.0),
                "LeftForeArm": (32.0 + 10.0 * s, 0.0, 0.0),
                "RightArm": (22.0 + 24.0 * s, 0.0, 24.0),
                "RightForeArm": (32.0 - 10.0 * s, 0.0, 0.0),
                "LeftLeg": (-26.0 * s - 8.0, 0.0, 4.0),
                "LeftShin": (26.0 * max(0.0, s) + 12.0, 0.0, 0.0),
                "RightLeg": (26.0 * s - 8.0, 0.0, -4.0),
                "RightShin": (26.0 * max(0.0, -s) + 12.0, 0.0, 0.0),
            },
        )
    if style == "shamble":
        return (
            0.55,
            -0.06 + 0.03 * s,
            {
                "Hips": (7.0, 7.0 * s, 8.0 + 4.0 * s),
                "Spine1": (8.0, -4.0 * s, -5.0),
                "Spine2": (9.0, 3.0 * c, 6.0),
                "Chest": (6.0, -4.0 * s, 4.0),
                "Neck1": (-4.0, 0.0, 12.0),
                "Head": (-8.0, 8.0 * s, 14.0 + 5.0 * c),
                "LeftShoulder": (0.0, 0.0, -10.0),
                "LeftArm": (48.0 - 16.0 * s, 8.0, -18.0),
                "LeftForeArm": (28.0 + 12.0 * s, 0.0, 0.0),
                "RightShoulder": (0.0, 0.0, 6.0),
                "RightArm": (26.0 + 18.0 * s, -6.0, 26.0),
                "RightForeArm": (18.0 - 10.0 * s, 0.0, 0.0),
                "LeftLeg": (-18.0 * s - 5.0, 0.0, 6.0),
                "LeftShin": (22.0 * max(0.0, s) + 8.0, 0.0, 0.0),
                "RightLeg": (14.0 * s - 4.0, 0.0, -3.0),
                "RightShin": (10.0 * max(0.0, -s) + 6.0, 0.0, 0.0),
            },
        )
    if style == "lunge":
        return (
            1.75,
            -0.14 + 0.04 * abs(s),
            {
                "Hips": (20.0, 8.0 * s, 0.0),
                "Spine1": (14.0, -6.0 * s, 0.0),
                "Spine2": (12.0, -6.0 * s, 0.0),
                "Chest": (10.0, -5.0 * s, 0.0),
                "Neck1": (-16.0, 0.0, 0.0),
                "Head": (-20.0, 0.0, 4.0 * s),
                "LeftArm": (72.0 - 20.0 * s, 12.0, -20.0),
                "LeftForeArm": (38.0, 0.0, 0.0),
                "RightArm": (72.0 + 20.0 * s, -12.0, 20.0),
                "RightForeArm": (38.0, 0.0, 0.0),
                "LeftLeg": (-36.0 * s - 14.0, 0.0, 5.0),
                "LeftShin": (38.0 * max(0.0, s) + 18.0, 0.0, 0.0),
                "RightLeg": (36.0 * s - 14.0, 0.0, -5.0),
                "RightShin": (38.0 * max(0.0, -s) + 18.0, 0.0, 0.0),
            },
        )
    if style == "crouch_peek":
        return (
            0.0,
            -0.36 + 0.015 * s,
            {
                "Hips": (18.0, 0.0, 6.0 * s),
                "Spine1": (16.0, 0.0, 4.0 * s),
                "Spine2": (14.0, 6.0 * s, 5.0 * s),
                "Chest": (10.0, 8.0 * s, 4.0 * s),
                "Neck1": (-14.0, 6.0 * s, 0.0),
                "Head": (-22.0, 12.0 * s, 8.0 * c),
                "LeftArm": (35.0, 0.0, -28.0),
                "LeftForeArm": (48.0, 0.0, 0.0),
                "RightArm": (35.0, 0.0, 28.0),
                "RightForeArm": (48.0, 0.0, 0.0),
                "LeftLeg": (-52.0, 0.0, 8.0),
                "LeftShin": (68.0, 0.0, 0.0),
                "RightLeg": (-52.0, 0.0, -8.0),
                "RightShin": (68.0, 0.0, 0.0),
            },
        )
    if style == "corner_freeze":
        return (
            0.0,
            -0.02,
            {
                "Hips": (2.0, 0.0, 0.0),
                "Spine1": (3.0, 0.0, 0.0),
                "Spine2": (4.0, 0.0, 0.0),
                "Chest": (3.0, 0.0, 0.0),
                "Neck1": (8.0, 0.0, 3.0 * s),
                "Head": (12.0, 2.0 * s, 4.0 * c),
                "LeftArm": (6.0, 0.0, -8.0),
                "LeftForeArm": (8.0, 0.0, 0.0),
                "RightArm": (6.0, 0.0, 8.0),
                "RightForeArm": (8.0, 0.0, 0.0),
            },
        )
    if style == "stunned":
        return (
            0.0,
            -0.22 + 0.03 * s,
            {
                "Hips": (24.0, 6.0 * s, 5.0 * c),
                "Spine1": (20.0, -4.0 * s, 4.0 * s),
                "Spine2": (18.0, 0.0, -4.0 * c),
                "Chest": (14.0, 5.0 * s, 0.0),
                "Neck1": (16.0, 0.0, 8.0 * s),
                "Head": (24.0, 10.0 * c, 12.0 * s),
                "LeftArm": (28.0, 0.0, -14.0),
                "LeftForeArm": (55.0 + 12.0 * s, 0.0, 0.0),
                "RightArm": (28.0, 0.0, 14.0),
                "RightForeArm": (55.0 - 12.0 * s, 0.0, 0.0),
                "LeftLeg": (-28.0, 0.0, 6.0),
                "LeftShin": (38.0, 0.0, 0.0),
                "RightLeg": (-28.0, 0.0, -6.0),
                "RightShin": (38.0, 0.0, 0.0),
            },
        )
    # Default: uncanny "idle"
    return (
        0.0,
        -0.03 + 0.015 * s,
        {
            "Hips": (4.0, 3.0 * s, 2.5 * c),
            "Spine1": (4.0, -2.0 * s, -2.0 * c),
            "Spine2": (5.0 + 2.0 * s, 2.0 * c, 0.0),
            "Chest": (4.0 + 2.5 * s, 0.0, 2.0 * s),
            "Neck1": (-3.0, 4.0 * s, 5.0 * c),
            "Head": (-5.0, 7.0 * s, 9.0 * c),
            "LeftArm": (14.0 + 5.0 * s, 0.0, -14.0),
            "LeftForeArm": (18.0 + 6.0 * c, 0.0, 0.0),
            "RightArm": (14.0 - 5.0 * s, 0.0, 14.0),
            "RightForeArm": (18.0 - 6.0 * c, 0.0, 0.0),
            "LeftLeg": (-6.0, 0.0, 3.0),
            "LeftShin": (10.0, 0.0, 0.0),
            "RightLeg": (-6.0, 0.0, -3.0),
            "RightShin": (10.0, 0.0, 0.0),
        },
    )
