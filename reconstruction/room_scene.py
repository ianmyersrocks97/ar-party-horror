"""Rebuild a captured room using the installed video/SfM/splat projects."""
import argparse
import json
import os
import re
import subprocess
import time
from pathlib import Path

from roomsplat.pipeline.poses import run_colmap
from room_poses import run_room_poses


def progress(stage, **values):
    print(json.dumps({'stage': stage, **values}), flush=True)


def local_path(value):
    match = re.match(r'^([A-Za-z]):[\\/](.*)$', value)
    if os.name != 'nt' and match:
        return Path('/mnt/' + match[1].lower() + '/' + match[2].replace('\\', '/'))
    return Path(value)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--manifest', required=True)
    parser.add_argument('--output-dir', required=True)
    parser.add_argument('--resume', action='store_true')
    parser.add_argument('--matcher', choices=['sequential', 'exhaustive'], default='sequential')
    parser.add_argument('--feature-type', choices=['sift', 'aliked'], default='aliked')
    parser.add_argument('--pose-method', choices=['colmap', 'mast3r'], default='colmap')
    parser.add_argument('--image-size', type=int, choices=[256, 512], default=512)
    parser.add_argument('--max-frames', type=int, default=64)
    parser.add_argument('--poses-only', action='store_true')
    parser.add_argument('--training-steps', type=int, default=10000)
    parser.add_argument('--device', choices=['cuda'], default='cuda')
    args = parser.parse_args()
    if not 4 <= args.max_frames <= 96 or not 1000 <= args.training_steps <= 30000:
        raise ValueError('Use 4 to 96 views and 1000 to 30000 training steps.')
    started = time.monotonic()
    repos = Path(os.environ.get('HAUNT_REPOS_ROOT', 'D:/Repos'))
    manifest = json.loads(Path(args.manifest).read_text())
    clips = manifest.get('clips')
    if not isinstance(clips, list) or not 1 <= len(clips) <= 3:
        raise ValueError('A room needs one to three saved videos.')
    for clip in clips:
        video = local_path(clip['filePath'])
        if not video.is_absolute() or not video.is_file() or not video.stat().st_size:
            raise ValueError('A saved room video is unavailable.')
    output = Path(args.output_dir).absolute()
    if output.exists() and any(output.iterdir()) and not args.resume:
        raise ValueError('Use a fresh output directory, or resume the same job.')
    output.mkdir(parents=True, exist_ok=True)
    identity = {k: manifest[k] for k in ('jobId', 'setId', 'revision')}
    identity_path = output / 'capture.json'
    if identity_path.exists() and json.loads(identity_path.read_text()) != identity:
        raise ValueError('This output belongs to another capture or revision.')
    identity_path.write_text(json.dumps(identity, indent=2))
    images = output / 'images'
    if not (args.resume and images.exists() and list(images.glob('*.jpg'))):
        from roomsplat.pipeline.extract import extract_frames
        progress('extracting_video_frames')
        for index, clip in enumerate(clips):
            temporary = output / ('clip-' + str(index))
            extract_frames(local_path(clip['filePath']), temporary, target_fps=2.5, max_dim=1200)
            images.mkdir(exist_ok=True)
            for image in temporary.glob('*.jpg'):
                image.rename(images / (f'clip{index:02d}_' + image.name))
            temporary.rmdir()
    progress('recovering_camera_poses', frameCount=len(list(images.glob('*.jpg'))))
    stats_path = output / 'camera-recovery.json'
    if args.resume and stats_path.exists() and (output / 'scene.glb').is_file():
        stats = json.loads(stats_path.read_text())
    elif args.pose_method == 'mast3r':
        checkpoint = Path(os.environ.get('HAUNT_MAST3R_CHECKPOINT', str(Path.home() / '.cache/haunt/mast3r/MASt3R_ViTLarge_BaseDecoder_512_catmlpdpt_metric.pth')))
        stats = run_room_poses(images, output, repos / 'mast3r', checkpoint,
                               max_frames=args.max_frames, device=args.device, image_size=args.image_size)
    else:
        stats = run_colmap(images, output, camera_model='SIMPLE_PINHOLE', sequential_overlap=20,
                           matcher=args.matcher, use_gpu=False, feature_type=args.feature_type)
    (output / 'camera-recovery.json').write_text(json.dumps(stats, indent=2))
    if stats['method'] == 'colmap' and stats['pct_registered'] < 80:
        raise RuntimeError(f"Camera recovery covers only {stats['registered']}/{stats['n_frames']} frames; do not treat this as a complete room.")
    progress('camera_poses_recovered', **stats)
    if args.poses_only:
        return
    from room_cameras import package_cameras
    frame_count = package_cameras(output, repos)
    trainer = Path(os.environ.get('HAUNT_BRUSH', str(Path(__file__).parent / 'tools/brush-v0.3.0/brush_app.exe'))).resolve()
    if not trainer.is_file():
        raise FileNotFoundError('The local Gaussian splat trainer is unavailable.')
    training = output / 'training-room'
    ply = training / 'scene.ply'
    if not (args.resume and ply.is_file()):
        progress('training_gaussian_room', iterations=args.training_steps, frameCount=frame_count)
        training.mkdir(exist_ok=True)
        command = [str(trainer), str(output / 'training-input'), '--total-steps', str(args.training_steps),
            '--max-splats', '800000', '--sh-degree', '2', '--max-resolution', '1000',
            '--eval-split-every', '8', '--eval-every', str(args.training_steps), '--eval-save-to-disk',
            '--export-every', str(args.training_steps), '--export-path', str(training), '--export-name', 'scene.ply']
        with (training / 'training.log').open('w', encoding='utf8') as log:
            result = subprocess.run(command, stdout=log, stderr=subprocess.STDOUT,
                env={**os.environ, 'RUST_LOG': 'warn,brush_cli=info,brush_dataset::formats=info'},
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        if result.returncode != 0 or not ply.is_file():
            raise RuntimeError('Gaussian training failed; inspect training/training.log on the PC.')
    from room_objects import segment_images, lift_objects
    if not (output / 'semantics/summary.json').exists():
        segment_images(output)
    room = lift_objects(output, ply, repos)
    if room['gaussianCount'] < 1000 or not room['objects']:
        raise ValueError('The room did not produce enough visible geometry or semantic groups.')
    warnings = ['Geometry and labels are estimated from video; scale is not calibrated.',
                'Inspect the room coverage and correct object names before using this map.']
    # Reuse the accepted geometry and camera images for CPU phone localization.
    # A failed localization package must not discard a usable room reconstruction.
    try:
        from localize_room import build_index
        progress('indexing_room_for_phone_localization')
        build_index(output, output / 'localization-index.npz')
    except Exception:
        warnings.append('Visual phone localization data could not be prepared; rebuild before tracking.')
        progress('phone_localization_unavailable')
    result = {**identity, 'status': 'reconstruction_preview', 'backend': 'room-splat',
        'frameCount': frame_count, 'clipCount': len(clips), 'vertexCount': stats['vertexCount'],
        'faceCount': stats['faceCount'], 'gaussianCount': room['gaussianCount'], 'objectCount': len(room['objects']),
        'warnings': warnings, 'elapsedSeconds': round(time.monotonic()-started, 2),
        'artifacts': {'scene': 'scene.glb', 'frames': 'frames.json', 'cameras': 'cameras.json',
                      'room': 'room/scene-index.json'}}
    (output / 'result.json').write_text(json.dumps(result, indent=2))
    progress('room_ready', **result)


if __name__ == '__main__':
    from room_mesh import RoomGeometryError
    try:
        main()
    except RoomGeometryError:
        progress('room_geometry_rejected')
        raise
