"""
Option B: Offline NVIDIA MotionBricks Horror Bank Baker.

Runs the real NVIDIA MotionBricks SOMA neural model (mmm_v6_soma_fp16.onnx) across
all 7 horror motion styles (idle, stalk, shamble, lunge, crouch_peek, corner_freeze, stunned),
chains two generations per style for natural physics momentum, blends ends into clean 30 Hz loops,
and writes the compact ~80-120 KB binary asset:
  C:\\haunt-work\\native-urp\\phone\\Assets\\Resources\\Monsters\\motionbricks-horror-bank.bytes
"""

from __future__ import annotations

import argparse
import math
import os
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


def _blend_loop(
    pos: np.ndarray,
    rot: np.ndarray,
    foot: np.ndarray,
    blend_frames: int = 8,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Crossfade the tail of a MotionBricks clip smoothly back to frame 0 so loops never pop."""
    n = len(pos)
    b = min(blend_frames, n // 4)
    if b < 2:
        return pos, rot, foot

    out_p = pos.copy()
    out_r = rot.copy()
    out_f = foot.copy()
    n_joints = rot.shape[1]

    for k in range(b):
        alpha = (k + 1) / (b + 1)
        idx = n - b + k
        out_p[idx, :, 1] = (1.0 - alpha) * pos[idx, :, 1] + alpha * pos[k, :, 1]
        out_f[idx] = (1.0 - alpha) * foot[idx] + alpha * foot[k]
        for j in range(n_joints):
            slerp = Slerp([0.0, 1.0], Rotation.from_matrix([rot[idx, j], rot[k, j]]))
            out_r[idx, j] = slerp([alpha])[0].as_matrix().astype(np.float32)

    return out_p, out_r, out_f


def bake_style(engine: SomaMotionBricksEngine, style: str) -> Tuple[List[bytes], float]:
    """Generate a rich 2-cycle (~60 frame, 2.0s) horror motion clip via real MotionBricks SOMA."""
    # Seed 4 context poses at phase 0
    ctx = []
    for k in range(4):
        dt = k / SAMPLE_RATE
        sp, hip_dy, deltas = horror_style_recipe(style, dt * 3.2)
        ctx.append(engine.make_pose((0.0, sp * dt), 0.0, hip_dy, deltas))

    # Pass 1: phase 0 -> pi (first stride / sway half-cycle)
    tgt1 = []
    for k in range(4):
        dt = k / SAMPLE_RATE
        sp, hip_dy, deltas = horror_style_recipe(style, math.pi + dt * 3.2)
        tgt1.append(engine.make_pose((0.0, sp * (0.95 + dt)), 0.0, hip_dy, deltas))

    pos1, rot1, foot1, ms1 = engine.generate(ctx, tgt1, allowed_tokens=(9, 10))

    # Pass 2: chain from last 4 generated frames -> phase 2*pi (completing full symmetric stride!)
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

    # Combine valid frames from both chained MotionBricks generations and make seamless loop.
    all_pos = np.concatenate([pos1, pos2[1:]], axis=0)
    all_rot = np.concatenate([rot1, rot2[1:]], axis=0)
    all_foot = np.concatenate([foot1, foot2[1:]], axis=0)

    all_pos, all_rot, all_foot = _blend_loop(all_pos, all_rot, all_foot, blend_frames=8)
    packed = [engine.pack_frame_bytes(all_pos[i], all_rot[i], all_foot[i]) for i in range(len(all_pos))]
    return packed, ms1 + ms2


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
        frames, ms = bake_style(engine, style)
        clips.append((style, frames))
        print(f"[Baker] {style:15s} frames={len(frames):3d} ({len(frames)/SAMPLE_RATE:.2f}s) gen={ms:.1f}ms bytes={len(frames)*FRAME_BYTES}")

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
