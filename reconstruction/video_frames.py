import av
import math
from pathlib import Path
from PIL import Image


def sample_videos(clips: list[dict], output_dir: Path, max_frames: int = 12) -> list[dict]:
    """Select representative frames from video clips for analysis.

    Distributes max_frames across clips using divmod, decodes each clip with PyAV
    in a two-pass manner (count then select), validates stream properties,
    rotates/thumbnails selected frames to 1024x1024 PNG, and returns metadata.

    Two-pass approach (pass 1 counts, pass 2 selects) keeps no full clip in RAM.

    Args:
        clips: List of dicts with clipId (str) and filePath (absolute Path).
        output_dir: Base directory; frames saved under output_dir/frames/ as globalNNNN.png.
        max_frames: Total frames to select across all clips. Range 4..48 inclusive.

    Returns:
        List of dicts, each with clipId, frameIndex, timestampSeconds, image
        (absolute PNG path), and rotationDegreesCCW.

    Raises:
        ValueError: If validation or frame selection fails.
    """
    # ---- Validate inputs ----
    if not isinstance(clips, list) or not 1 <= len(clips) <= 3:
        raise ValueError(f"Expected 1-3 clips, got {len(clips)}")

    if any(not isinstance(c, dict) or not isinstance(c.get('clipId'), str) or not c['clipId'].strip() for c in clips):
        raise ValueError('Each clip needs a nonempty string clipId')
    clip_ids = [c["clipId"] for c in clips]
    if len(clip_ids) != len(set(clip_ids)):
        raise ValueError("Duplicate clipIds found")
    if any(not cid for cid in clip_ids):
        raise ValueError("Empty clipIds found")

    clips = [{**c, 'filePath': Path(c.get('filePath', ''))} for c in clips]
    for c in clips:
        if not c["filePath"].is_absolute() or not c["filePath"].is_file() or not c['filePath'].stat().st_size:
            raise ValueError(f"Invalid filePath for clip {c['clipId']}: {c['filePath']}")

    if type(max_frames) is not int or not 4 <= max_frames <= 48:
        raise ValueError(f"max_frames must be 4-48, got {max_frames}")

    if max_frames < 2 * len(clips):
        raise ValueError(
            f"max_frames ({max_frames}) must be >= 2*clipCount ({2 * len(clips)})"
        )

    # ---- Distribute budget across clips using divmod ----
    clip_count = len(clips)
    base_budget, remainder = divmod(max_frames, clip_count)

    # ---- Create output directory ----
    frames_dir = Path(output_dir).resolve() / "frames"
    frames_dir.mkdir(parents=True, exist_ok=True)

    results: list[dict] = []
    total_selected = 0

    # ---- Process each clip ----
    for i, clip in enumerate(clips):
        clip_budget = base_budget + (1 if i < remainder else 0)

        # ---- Pass 1: count frames only (no retain in RAM) ----
        frame_count = 0
        with av.open(str(clip["filePath"])) as ctr:
            video_streams = ctr.streams.video
            if not video_streams:
                raise ValueError(f"No video stream in clip {clip['clipId']}")
            stream = video_streams[0]
            if stream.width * stream.height > 33 * 1024 * 1024:
                raise ValueError(f"Dimensions exceed 33MP in clip {clip['clipId']}")
            for frame_count, _ in enumerate(ctr.decode(video=0), start=1):
                if frame_count > 30000:
                    raise ValueError(f"Too many source frames in clip {clip['clipId']}")

        if frame_count > 30000:
            raise ValueError(
                f"Too many source frames ({frame_count}) in clip {clip['clipId']}"
            )
        if frame_count < 2:
            raise ValueError(
                f"Too few source frames ({frame_count}) in clip {clip['clipId']}"
            )

        # ---- Calculate selected frame indices (uniform full coverage) ----
        n = min(clip_budget, frame_count)
        if n < 2:
            raise ValueError(
                f"Not enough frames/budget for clip {clip['clipId']}: "
                f"clip_budget={clip_budget}, source_frames={frame_count}"
            )

        # Select n indices uniformly across the count frames:
        #   round(i * (count-1) / (n-1)) for i in range(n)
        selected_indices = sorted(
            round(i * (frame_count - 1) / (n - 1)) for i in range(n)
        )

        # ---- Pass 2: reopen and select only the chosen frames ----
        # Iterate the decoder once, keeping only frames whose index is in selected_indices.
        # Since selected_indices is sorted ascending, we'll collect frames in that order.
        target_set = set(selected_indices)
        current_idx = 0
        selected_frames: list[any] = []

        with av.open(str(clip["filePath"])) as sel:
            avg_rate = sel.streams.video[0].average_rate
            for frame in sel.decode(video=0):
                if current_idx in target_set:
                    selected_frames.append(frame)
                    if len(selected_frames) == n:
                        break
                current_idx += 1
        if len(selected_frames) != n:
            raise ValueError(f"Video decode changed between passes in clip {clip['clipId']}")

        # ---- Process each selected frame ----
        for frame_idx in selected_indices:
            # selected_frames are in the same order as selected_indices (sorted ascending),
            # so selected_frames[k] corresponds to selected_indices[k].
            # Build index->frame mapping:
            frame_by_index: dict[int, any] = {}
            for pos, fd_frame in enumerate(selected_frames):
                frame_by_index[selected_indices[pos]] = fd_frame
            frame = frame_by_index[frame_idx]

            # ---- Timestamp ----
            timestamp = getattr(frame, "time", None)
            if timestamp is None:
                # Fall back: frameIndex / float(stream.average_rate)
                if avg_rate is not None and avg_rate > 0:
                    timestamp = frame_idx / float(avg_rate)
                else:
                    raise ValueError(
                        f"Cannot determine timestamp for frame {frame_idx} "
                        f"in clip {clip['clipId']}: no frame.time and "
                        f"no valid stream.average_rate"
                    )

            if not math.isfinite(float(timestamp)):
                raise ValueError('Invalid frame timestamp')
            timestamp = float(timestamp)

            # ---- Rotation verification ----
            rotation = frame.rotation
            if not isinstance(rotation, int):
                raise ValueError(
                    f"Rotation not int on frame {frame_idx} in clip {clip['clipId']}: {rotation}"
                )
            if rotation < -180 or rotation > 180:
                raise ValueError(
                    f"Rotation out of CCW range [-180,180]: {rotation} "
                    f"in clip {clip['clipId']}"
                )
            if rotation % 90 != 0:
                raise ValueError(
                    f"Rotation not multiple of 90 CCW: {rotation} "
                    f"in clip {clip['clipId']}"
                )

            # ---- Image: rotate, thumbnail, save PNG ----
            img = frame.to_image()
            rotated = img.rotate(rotation, expand=True)
            rotated.thumbnail((1024, 1024))

            png_name = f"global{total_selected:04d}.png"
            png_path = frames_dir / png_name
            rotated.save(png_path, format="PNG")

            # ---- Append result entry ----
            results.append(
                {
                    "clipId": clip["clipId"],
                    "frameIndex": frame_idx,
                    "timestampSeconds": timestamp,
                    "image": str(png_path),
                    "rotationDegreesCCW": rotation,
                }
            )
            total_selected += 1

    # ---- Require >=4 total selected frames ----
    if total_selected < 4:
        raise ValueError(
            f"Insufficient total selected frames: {total_selected}, need >= 4"
        )

    return results
