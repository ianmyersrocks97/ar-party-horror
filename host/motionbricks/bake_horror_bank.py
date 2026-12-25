"""
Option B: Offline NVIDIA MotionBricks Horror Bank Baker.

Runs the real NVIDIA MotionBricks SOMA neural model (mmm_v6_soma_fp16.onnx) across
all 7 horror motion styles (idle, stalk, shamble, lunge, crouch_peek, corner_freeze, stunned),
chains two generations per style for natural physics momentum, crossfades both the interior
pass join AND the loop boundary cleanly (exporting frames [b..n-1] so frame n-1 wraps
seamlessly into frame b with zero seam pop!), and writes:
  C:\\haunt-work\\native-urp\\phone\\Assets\\Resources\\Monsters\\motionbricks-horror-bank.bytes
"""

from __future__ import annotations

import argparse
import math
import struct
import time
from pathlib import Path
from typing import List, Tuple

import numpy as np
from scipy.spatial.transform import Rotation, Slerp

from soma_motionbricks import (
    FRAME_BYTES,
    HAUNT_BONES,
    SAMPLE_RATE,
    SomaMotionBricksEngine,
    horror_style_recipe,
)

STYLES = ["idle", "stalk", "shamble", "lunge", "crouch_peek", "corner_freeze", "stunned"]
DEFAULT_OUT = Path(r"C:\haunt-work\native-urp\phone\Assets\Resources\Monsters\motionbricks-horror-bank.bytes")


def _max_frame_angle_deg(frame_a: bytes, frame_b: bytes) -> float:
    """Measure the largest single-bone quaternion rotation delta (degrees) between two packed 188-byte frames."""
    max_deg = 0.0
    for i in range(len(HAUNT_BONES)):
        off = 4 + i * 8
        qa = np.array(struct.unpack_from("<hhhh", frame_a, off), dtype=np.float64) / 32767.0
        qb = np.array(struct.unpack_from("<hhhh", frame_b, off), dtype=np.float64) / 32767.0
        na = np.linalg.norm(qa)
        nb = np.linalg.norm(qb)
        if na > 1e-6:
            qa /= na
        if nb > 1e-6:
            qb /= nb
        dot = min(1.0, abs(float(np.dot(qa, qb))))
        deg = math.degrees(2.0 * math.acos(dot))
        if deg > max_deg:
            max_deg = deg
    return max_deg


def _crossfade_join(
    pos1: np.ndarray,
    rot1: np.ndarray,
    foot1: np.ndarray,
    pos2: np.ndarray,
    rot2: np.ndarray,
    foot2: np.ndarray,
    overlap: int = 6,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """N6: Smoothly crossfade the last `overlap` frames of pass 1 into the first `overlap` frames of pass 2."""
    k = min(overlap, len(pos1) // 3, len(pos2) // 3)
    if k < 2:
        return (
            np.concatenate([pos1, pos2[1:]], axis=0),
            np.concatenate([rot1, rot2[1:]], axis=0),
            np.concatenate([foot1, foot2[1:]], axis=0),
        )

    n_joints = rot1.shape[1]
    blended_p = np.zeros((k, pos1.shape[1], 3), dtype=np.float32)
    blended_r = np.zeros((k, n_joints, 3, 3), dtype=np.float32)
    blended_f = np.zeros((k, foot1.shape[1]), dtype=np.float32)
    for i in range(k):
        alpha = (i + 1) / (k + 1)
        a_idx = len(pos1) - k + i
        blended_p[i] = (1.0 - alpha) * pos1[a_idx] + alpha * pos2[i]
        blended_f[i] = (1.0 - alpha) * foot1[a_idx] + alpha * foot2[i]
        for j in range(n_joints):
            slerp = Slerp([0.0, 1.0], Rotation.from_matrix([rot1[a_idx, j], rot2[i, j]]))
            blended_r[i, j] = slerp([alpha])[0].as_matrix().astype(np.float32)

    return (
        np.concatenate([pos1[:-k], blended_p, pos2[k:]], axis=0),
        np.concatenate([rot1[:-k], blended_r, rot2[k:]], axis=0),
        np.concatenate([foot1[:-k], blended_f, foot2[k:]], axis=0),
    )


def _blend_loop(
    pos: np.ndarray,
    rot: np.ndarray,
    foot: np.ndarray,
    blend_frames: int = 10,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    N6: Crossfade the tail [n-b..n-1] smoothly into the head [0..b-1], THEN trim the head
    and return [b..n-1]. Now frame (n-1) has blended smoothly to match frame (b-1), so
    wrapping back to index 0 (original frame b) has a smooth 1-frame step with zero pop!
    """
    n = len(pos)
    b = min(blend_frames, n // 4)
    if b < 2:
        return pos, rot, foot

    out_p = pos.copy()
    out_r = rot.copy()
    out_f = foot.copy()
    n_joints = rot.shape[1]

    for k in range(b):
        # Smoothstep alpha from ~0 at k=0 to ~1 at k=b-1 so frame n-1 lands right before original frame b.
        u = (k + 1) / (b + 1)
        alpha = u * u * (3.0 - 2.0 * u)
        idx = n - b + k
        out_p[idx] = (1.0 - alpha) * pos[idx] + alpha * pos[k]
        out_f[idx] = (1.0 - alpha) * foot[idx] + alpha * foot[k]
        for j in range(n_joints):
            slerp = Slerp([0.0, 1.0], Rotation.from_matrix([rot[idx, j], rot[k, j]]))
            out_r[idx, j] = slerp([alpha])[0].as_matrix().astype(np.float32)

    return out_p[b:], out_r[b:], out_f[b:]


def bake_style(engine: SomaMotionBricksEngine, style: str) -> Tuple[List[bytes], float, float, float]:
    """Generate a rich 2-cycle (~45-55 frame) horror motion loop via real MotionBricks SOMA."""
    ctx = []
    for k in range(4):
        dt = k / SAMPLE_RATE
        sp, hip_dy, deltas = horror_style_recipe(style, dt * 3.2)
        ctx.append(engine.make_pose((0.0, sp * dt), 0.0, hip_dy, deltas))

    tgt1 = []
    for k in range(4):
        dt = k / SAMPLE_RATE
        sp, hip_dy, deltas = horror_style_recipe(style, math.pi + dt * 3.2)
        tgt1.append(engine.make_pose((0.0, sp * (0.95 + dt)), 0.0, hip_dy, deltas))

    pos1, rot1, foot1, ms1 = engine.generate(ctx, tgt1, allowed_tokens=(9, 10))

    ctx2 = [(pos1[i], rot1[i]) for i in range(max(0, len(pos1) - 4), len(pos1))]
    while len(ctx2) < 4:
        ctx2.insert(0, ctx2[0])
    last_z = float(pos1[-1, 0, 2])
    tgt2 = []
    for k in range(4):
        dt = k / SAMPLE_RATE
        sp, hip_dy, deltas = horror_style_recipe(style, 2.0 * math.pi + dt * 3.2)
        tgt2.append(engine.make_pose((0.0, last_z + sp * (0.95 + dt)), 0.0, hip_dy, deltas))

    pos2, rot2, foot2, ms2 = engine.generate(ctx2, tgt2, allowed_tokens=(9, 10))

    all_pos, all_rot, all_foot = _crossfade_join(pos1, rot1, foot1, pos2, rot2, foot2, overlap=8)
    all_pos, all_rot, all_foot = _blend_loop(all_pos, all_rot, all_foot, blend_frames=10)
    packed = [engine.pack_frame_bytes(all_pos[i], all_rot[i], all_foot[i]) for i in range(len(all_pos))]

    seam_deg = _max_frame_angle_deg(packed[-1], packed[0])
    max_interior_deg = max(_max_frame_angle_deg(packed[i], packed[i + 1]) for i in range(len(packed) - 1))
    if seam_deg > 26.0:
        raise RuntimeError(f"Seam pop too large on {style}: seam={seam_deg:.1f}deg (interior max={max_interior_deg:.1f}deg)")
    return packed, ms1 + ms2, seam_deg, max_interior_deg


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mb-root", default=r"D:\External Tools\motionbricks")
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    args = parser.parse_args()

    t_start = time.perf_counter()
    engine = SomaMotionBricksEngine(Path(args.mb_root), prefer_cuda=True)
    print(f"[Baker] Loaded {engine.engine_label}")

    clips = []
    for style in STYLES:
        frames, ms, seam_deg, max_int_deg = bake_style(engine, style)
        clips.append((style, frames))
        print(
            f"[Baker] {style:15s} frames={len(frames):3d} ({len(frames)/SAMPLE_RATE:.2f}s) "
            f"seam={seam_deg:4.1f}deg maxStep={max_int_deg:4.1f}deg gen={ms:.1f}ms bytes={len(frames)*FRAME_BYTES}"
        )

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    buf = bytearray()
    buf += b"MBH1"
    buf += struct.pack("<HH", len(clips), len(HAUNT_BONES))
    for name, frames in clips:
        name_b = name.encode("ascii")
        buf += struct.pack("<BBH", len(name_b), int(SAMPLE_RATE), len(frames))
        buf += name_b
        for fb in frames:
            assert len(fb) == FRAME_BYTES
            buf += fb

    out_path.write_bytes(bytes(buf))
    elapsed = time.perf_counter() - t_start
    print(f"[Baker] Wrote {out_path} ({len(buf):,} bytes, {len(clips)} clips) in {elapsed:.1f}s")


if __name__ == "__main__":
    main()
