"""
Option A: Real-time LAN Host NVIDIA MotionBricks Sidecar.

Spawned on-demand by host/src/motionbricks-bridge.ts when HAUNT_MOTIONBRICKS=1.
Reads JSON-line `step` requests from stdin containing active monsters + target spots,
chains real NVIDIA MotionBricks SOMA neural generations per monster on the host GPU,
and writes compact 188-byte base64 23-bone frames to stdout at 20-30 Hz.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np

from soma_motionbricks import SAMPLE_RATE, SomaMotionBricksEngine, horror_style_recipe


@dataclass
class MonsterTrack:
    monster_id: str
    key: str
    style: str = "idle"
    seq: int = 0
    phase: float = 0.0
    history: List[Tuple[np.ndarray, np.ndarray]] = field(default_factory=list)
    queue_pos: List[np.ndarray] = field(default_factory=list)
    queue_rot: List[np.ndarray] = field(default_factory=list)
    queue_foot: List[np.ndarray] = field(default_factory=list)
    cursor: int = 0
    last_gen_style: str = ""
    last_seen_ms: float = 0.0
    last_pos_xz: Tuple[float, float] = (0.0, 0.0)
    still_ms: float = 0.0


def _build_target_window(
    engine: SomaMotionBricksEngine,
    last_pos: np.ndarray,
    heading: float,
    style: str,
    phase: float,
) -> List[Tuple[np.ndarray, np.ndarray]]:
    speed, hip_dy, deltas = horror_style_recipe(style, phase)
    lead_sec = 0.75
    dist = speed * lead_sec
    fx, fz = math.sin(heading), math.cos(heading)
    base_x = float(last_pos[0, 0]) + fx * dist
    base_z = float(last_pos[0, 2]) + fz * dist

    poses = []
    for k in range(4):
        dt = k / SAMPLE_RATE
        step_speed, step_hip, step_deltas = horror_style_recipe(style, phase + dt * 3.8)
        px = base_x + fx * step_speed * dt
        pz = base_z + fz * step_speed * dt
        poses.append(engine.make_pose((px, pz), heading, step_hip, step_deltas))
    return poses


def run_sidecar(mb_root: Path, hz: int) -> None:
    try:
        import onnxruntime as ort
        ort.set_default_logger_severity(3)  # avoid per-node diagnostics on the live pipe
        engine = SomaMotionBricksEngine(mb_root, prefer_cuda=True)
        if os.environ.get("HAUNT_REQUIRE_CUDA") == "1" and engine.provider_name != "CUDAExecutionProvider":
            raise RuntimeError("CUDA unavailable. Using the phone animation bank.")
        # Exercise deferred DLL loads and the actual model before advertising readiness.
        seed = engine.make_pose()
        targets = _build_target_window(engine, seed[0], 0.0, "stalk", 0.0)
        pos, rot, foot, _ = engine.generate([seed] * 4, targets, allowed_tokens=(8, 9, 10))
        if not all(np.isfinite(values).all() for values in (pos, rot, foot)) or len(pos) == 0:
            raise RuntimeError("SOMA warm-up returned invalid poses")
    except Exception as exc:
        sys.stdout.write(json.dumps({"type": "error", "message": str(exc)}) + "\n")
        sys.stdout.flush()
        return

    sys.stdout.write(json.dumps({"type": "ready", "engine": engine.engine_label}) + "\n")
    sys.stdout.flush()

    tracks: Dict[str, MonsterTrack] = {}
    default_step_frames = max(1, round(SAMPLE_RATE / max(5, min(30, hz))))

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except Exception:
            continue
        if msg.get("type") != "step":
            continue

        now_ms = float(msg.get("nowMs") or time.time() * 1000.0)
        monsters = msg.get("monsters") or []
        out_list = []
        total_gen_ms = 0.0
        gens = 0

        active_ids = set()
        for m in monsters[:6]:
            mid = str(m.get("id") or "")
            mkey = str(m.get("key") or "m-zombie")
            req_style = str(m.get("style") or "idle")
            if not mid:
                continue
            active_ids.add(mid)

            pos_arr = m.get("position") or [0.0, 0.0, 0.0]
            tgt_arr = m.get("targetPosition") or [0.0, 0.0, 1.5]
            px, pz = float(pos_arr[0]), float(pos_arr[2])
            dx = float(tgt_arr[0]) - px
            dz = float(tgt_arr[2]) - pz
            heading = math.atan2(dx, dz) if (dx * dx + dz * dz) > 1e-4 else 0.0

            tr = tracks.get(mid)
            if tr is None:
                tr = MonsterTrack(monster_id=mid, key=mkey, style=req_style, last_seen_ms=now_ms, last_pos_xz=(px, pz))
                _, hip0, d0 = horror_style_recipe(req_style, 0.0)
                seed = engine.make_pose((0.0, 0.0), heading, hip0, d0)
                tr.history = [seed, seed, seed, seed]
                tracks[mid] = tr
                dt_ms = 1000.0 / max(5, min(30, hz))
            else:
                dt_ms = max(16.0, min(250.0, now_ms - tr.last_seen_ms))
                moved_sq = (px - tr.last_pos_xz[0]) ** 2 + (pz - tr.last_pos_xz[1]) ** 2
                if moved_sq > 0.0025:
                    tr.still_ms = 0.0
                    tr.last_pos_xz = (px, pz)
                else:
                    tr.still_ms += dt_ms

            # N8: Don't stride forever on the spot when a monster hasn't changed nodes for > 1.5s.
            style = "idle" if (req_style in ("stalk", "shamble") and tr.still_ms > 1500.0) else req_style
            tr.key = mkey
            tr.style = style
            tr.last_seen_ms = now_ms

            # N8: Advance by real elapsed time at 30 Hz and record EVERY intermediate frame into history.
            step_frames = max(1, min(6, int(round(dt_ms * 0.001 * SAMPLE_RATE)))) if dt_ms > 0 else default_step_frames

            remaining = len(tr.queue_pos) - tr.cursor
            need_gen = remaining <= max(6, step_frames + 2) or tr.last_gen_style != style
            if need_gen:
                tr.phase += 1.65
                targets = _build_target_window(engine, tr.history[-1][0], heading, style, tr.phase)
                try:
                    g_pos, g_rot, g_foot, gen_ms = engine.generate(tr.history[-4:], targets, allowed_tokens=(8, 9, 10))
                    tr.queue_pos = [g_pos[i] for i in range(len(g_pos))]
                    tr.queue_rot = [g_rot[i] for i in range(len(g_rot))]
                    tr.queue_foot = [g_foot[i] for i in range(len(g_foot))]
                    tr.cursor = 0
                    tr.last_gen_style = style
                    total_gen_ms += gen_ms
                    gens += 1
                except Exception as exc:
                    if engine.provider_name == "CUDAExecutionProvider":
                        print(json.dumps({"type": "error", "message": f"CUDA generation failed: {exc}"}), flush=True)
                        return
                    sys.stderr.write(f"generate error for {mid}: {exc}\n")
                    continue

            if not tr.queue_pos:
                continue

            end_idx = min(len(tr.queue_pos) - 1, tr.cursor + step_frames - 1)
            for k in range(tr.cursor, end_idx + 1):
                tr.history.append((tr.queue_pos[k], tr.queue_rot[k]))
            if len(tr.history) > 8:
                tr.history = tr.history[-4:]

            cur_p = tr.queue_pos[end_idx]
            cur_r = tr.queue_rot[end_idx]
            cur_f = tr.queue_foot[end_idx]
            tr.cursor = end_idx + 1

            tr.seq += 1
            out_list.append({
                "id": tr.monster_id,
                "key": tr.key,
                "style": tr.style,
                "seq": tr.seq,
                "b64": engine.pack_frame_b64(cur_p, cur_r, cur_f),
            })

        # Prune stale monster tracks
        for old_id in [k for k, v in tracks.items() if k not in active_ids and (now_ms - v.last_seen_ms) > 15000.0]:
            del tracks[old_id]

        # Always reply to step so the host clears its single in-flight gate cleanly.
        payload = {
            "type": "poses",
            "serverTimeMs": now_ms,
            "genMs": round(total_gen_ms / gens, 2) if gens else 0.0,
            "monsters": out_list,
        }
        if isinstance(msg.get("tag"), str):
            payload["tag"] = msg["tag"]
        sys.stdout.write(json.dumps(payload) + "\n")
        sys.stdout.flush()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mb-root", default=r"D:\External Tools\motionbricks")
    parser.add_argument("--hz", type=int, default=20)
    args = parser.parse_args()
    run_sidecar(Path(args.mb_root), args.hz)


if __name__ == "__main__":
    main()
