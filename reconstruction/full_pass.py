"""Full-pass COLMAP + anchored MapAnything + streamed TSDF reconstruction."""
from __future__ import annotations

import argparse
import json
import os
import sys
import subprocess
import time
from pathlib import Path

for _name, _value in {'OPENBLAS_NUM_THREADS': '1', 'OMP_NUM_THREADS': '6', 'MKL_NUM_THREADS': '1',
                      'HF_HUB_OFFLINE': '1', 'TRANSFORMERS_OFFLINE': '1'}.items():
    os.environ[_name] = _value

from full_pass_sfm import digest_file, validate_manifest


PIPELINE = 'full-pass-sfm-tsdf'


def validate_empty_output(output_dir):
    output = Path(output_dir).absolute()
    if output.is_symlink() or not output.is_dir() or any(output.iterdir()):
        raise ValueError('Output directory must be a pre-created empty attempt directory')
    return output


def _load_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def _write_new_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('x', encoding='utf-8') as stream:
        json.dump(value, stream, indent=2, allow_nan=False)
        stream.write('\n')


def _require_absent(*paths):
    existing = [str(Path(path)) for path in paths if Path(path).exists()]
    if existing:
        raise FileExistsError('Refusing to overwrite existing stage output: ' + ', '.join(existing))


def _load_validated_manifest(args):
    return validate_manifest(_load_json(args.manifest), args.checkpoint, args.encoder_source)


def finalize_candidate(*, output_dir, manifest, source_frames_decoded, camera_candidates,
                       registered_views, vertex_count, face_count, elapsed_seconds,
                       warnings=None, extra_diagnostics=None, sfm_registered_views=None):
    """Publish the immutable mesh identity and host-compatible compact result."""
    import numpy as np
    output = Path(output_dir).resolve(strict=True)
    scene = output / 'scene.glb'
    frames_path, cameras_path = output / 'frames.json', output / 'cameras.json'
    localization_path = output / 'localization-index.npz'
    _require_absent(output / 'result.json', output / '.result.json.tmp',
                    output / 'full-pass-diagnostics.json', output / 'room')
    for artifact in (scene, frames_path, cameras_path, localization_path):
        if not artifact.is_file() or artifact.stat().st_size <= 0:
            raise ValueError(f'Missing required full-pass artifact: {artifact.name}')
    cameras = json.loads(cameras_path.read_text(encoding='utf-8'))
    frames = json.loads(frames_path.read_text(encoding='utf-8'))
    if not isinstance(frames, list) or len(frames) != registered_views or len(cameras.get('views', [])) != registered_views:
        raise ValueError('Registered frame and camera counts differ')
    if not 4 <= registered_views <= camera_candidates <= source_frames_decoded:
        raise ValueError('Full-pass frame counts violate the decoded/candidate/registered ordering')
    transform = np.asarray(cameras.get('worldToGlb'), dtype=np.float64)
    if (transform.shape != (4, 4) or not np.isfinite(transform).all() or
            not np.allclose(transform[3], [0, 0, 0, 1], atol=1e-8, rtol=0) or
            not np.allclose(transform[:3, :3].T @ transform[:3, :3], np.eye(3), atol=1e-5, rtol=0) or
            not np.isclose(np.linalg.det(transform[:3, :3]), 1.0, atol=1e-5, rtol=0)):
        raise ValueError('Camera metadata has an invalid rigid worldToGlb transform')
    with scene.open('rb') as stream:
        header = stream.read(12)
    if len(header) != 12 or header[:4] != b'glTF' or int.from_bytes(header[4:8], 'little') != 2 or int.from_bytes(header[8:12], 'little') != scene.stat().st_size:
        raise ValueError('Final scene is not a complete GLB v2 asset')
    frame_id = digest_file(scene)
    with np.load(localization_path, allow_pickle=False) as index:
        try:
            index_metadata = json.loads(str(index['metadata']))
        except (KeyError, ValueError, TypeError) as error:
            raise ValueError('Localization index metadata is invalid') from error
    if index_metadata.get('frameId') != frame_id:
        raise ValueError('Localization index frameId does not match the final GLB')
    room_dir = output / 'room'
    room_dir.mkdir(exist_ok=True)
    room_manifest = {'version': 1, 'representation': 'mesh', 'frameId': frame_id,
        'reconstructionToGlb': transform.tolist(), 'objects': [],
        'background': None, 'unitsMeasured': False, 'physicalPhoneQualified': False}
    room_manifest_path = room_dir / 'scene-index.json'
    temporary_room = room_manifest_path.with_name('.scene-index.json.tmp')
    temporary_room.write_text(json.dumps(room_manifest, indent=2, allow_nan=False), encoding='utf-8')
    os.replace(temporary_room, room_manifest_path)
    warnings = warnings or [
        'Estimated reconstruction geometry; metric scale is not measured.',
        'Physical phone localization and AR tracking are not qualified.',
    ]
    if (not isinstance(warnings, list) or len(warnings) > 20 or
            any(not isinstance(item, str) or len(item) > 500 for item in warnings)):
        raise ValueError('Warnings must contain at most 20 short strings')
    result = {'status': 'reconstruction_preview', 'jobId': manifest['jobId'], 'setId': manifest['setId'],
        'revision': manifest['revision'], 'backend': 'mapanything-apache', 'pipeline': PIPELINE,
        'frameCount': registered_views, 'clipCount': len(manifest['clips']),
        'sourceFramesDecoded': int(source_frames_decoded), 'cameraCandidates': int(camera_candidates),
        'vertexCount': int(vertex_count), 'faceCount': int(face_count),
        'elapsedSeconds': round(float(elapsed_seconds), 2), 'warnings': warnings,
        'artifacts': {'scene': 'scene.glb', 'frames': 'frames.json', 'cameras': 'cameras.json',
                      'room': 'room/scene-index.json', 'localization': 'localization-index.npz'}}
    serialized = json.dumps(result, separators=(',', ':'), allow_nan=False)
    if len(serialized.encode('utf-8')) > 64 * 1024:
        raise ValueError('result.json exceeds the host size limit')
    diagnostics = {'frameId': frame_id, 'sourceFramesDecoded': int(source_frames_decoded),
        'cameraCandidates': int(camera_candidates),
        'sfmRegisteredViews': int(sfm_registered_views if sfm_registered_views is not None else registered_views),
        'retainedDepthViews': int(registered_views),
        'sourceClipCount': len(manifest['clips']), 'unitsMeasured': False,
        'physicalPhoneQualified': False, 'extra': extra_diagnostics or {}}
    (output / 'full-pass-diagnostics.json').write_text(json.dumps(diagnostics, indent=2, allow_nan=False), encoding='utf-8')
    temporary_result = output / '.result.json.tmp'
    temporary_result.write_text(json.dumps(result, indent=2, allow_nan=False), encoding='utf-8')
    os.replace(temporary_result, output / 'result.json')
    return result


def _sfm_stage(args, manifest):
    from full_pass_sfm import extract_sharp_views, solve_camera_network

    output = Path(args.output_dir).resolve()
    sfm_dir = output / 'diagnostics' / 'sfm'
    _require_absent(sfm_dir)
    sfm_dir.mkdir(parents=True)
    print(json.dumps({'stage': 'decoding-every-source-frame'}), flush=True)
    frames, sources = extract_sharp_views(manifest, sfm_dir)
    _write_new_json(sfm_dir / 'frames.json', frames)
    print(json.dumps({'stage': 'recovering-global-cameras', 'candidateViews': len(frames)}), flush=True)
    models = solve_camera_network(frames, sfm_dir)
    if not models:
        raise ValueError('COLMAP did not recover a connected camera network')
    import pycolmap
    solve = {'pycolmapVersion': pycolmap.__version__, 'sourceManifest': manifest,
        'intervalSeconds': 1 / 3, 'unitsMeasured': False, 'physicalPhoneQualified': False,
        'frames': frames, 'sources': sources, 'models': models, 'bestModelId': models[0]['modelId'],
        'selectedFrames': len(frames), 'decodedFrames': sum(item['decodedFrames'] for item in sources),
        'bestRegisteredFraction': models[0]['registeredViews'] / len(frames)}
    _write_new_json(sfm_dir / 'solve.json', solve)
    return solve


def _depth_stage(args):
    from full_pass_depth import densify_and_fuse

    output = Path(args.output_dir).resolve()
    sfm_dir = output / 'diagnostics' / 'sfm'
    solve_path = sfm_dir / 'solve.json'
    solve = _load_json(solve_path)
    if not isinstance(solve.get('models'), list) or not solve['models'] or not isinstance(solve.get('frames'), list):
        raise ValueError('Saved SfM solve is incomplete; cannot start depth stage')
    _require_absent(output / 'undistorted', output / 'views', output / 'frames.json',
        output / 'cameras.json', output / 'calibration.json', output / 'depth-diagnostics.json',
        output / 'scene.glb', output / 'scene.ply', output / 'localization-index.npz',
        output / 'room', output / 'result.json')
    batch_limit = min(args.max_frames, 12)
    depth = densify_and_fuse(sfm_dir=sfm_dir, output_dir=output, checkpoint=args.checkpoint,
        encoder_source=args.encoder_source, batch_limit=batch_limit, device=args.device)
    diagnostics = {'registeredViews': len(depth['frames']), 'batchLimit': batch_limit,
        'sfmRegisteredViews': depth['sfmRegisteredViews'], 'rejectedViews': depth['rejectedViews'],
        'elapsedSeconds': depth['elapsedSeconds'], 'peakCudaAllocatedBytes': depth['peakCudaAllocatedBytes'],
        'medianDepth': depth['medianDepth'], 'batches': depth['batches'], 'calibration': depth['calibration']}
    _write_new_json(output / 'depth-diagnostics.json', diagnostics)
    print(json.dumps({'stage': 'depth-complete', 'frameCount': diagnostics['registeredViews'],
        'peakCudaAllocatedBytes': diagnostics['peakCudaAllocatedBytes']}), flush=True)
    return diagnostics


def _package_stage(args, manifest, started):
    from full_pass_depth import integrate_tsdf
    from full_pass_sfm import build_sparse_localization_index_from_paths, digest_file

    output = Path(args.output_dir).resolve()
    solve = _load_json(output / 'diagnostics' / 'sfm' / 'solve.json')
    depth = _load_json(output / 'depth-diagnostics.json')
    frames = _load_json(output / 'frames.json')
    cameras = _load_json(output / 'cameras.json')
    if (not isinstance(frames, list) or not frames or not isinstance(cameras.get('views'), list) or
            len(frames) != len(cameras['views']) or len(frames) != depth.get('registeredViews') or
            not isinstance(solve.get('models'), list) or not solve['models']):
        raise ValueError('Saved depth artifacts are incomplete; cannot package this room')
    _require_absent(output / 'scene.glb', output / 'scene.ply', output / 'localization-index.npz',
        output / 'localization-diagnostics.json', output / 'full-pass-diagnostics.json',
        output / 'room', output / 'result.json', output / '.result.json.tmp')
    mesh_stats = integrate_tsdf(output, output / 'scene.glb', voxel_pixel_factor=3.75)
    frame_id = digest_file(output / 'scene.glb')
    metadata = build_sparse_localization_index_from_paths(output / 'undistorted' / 'sparse',
        output / 'undistorted' / 'images', output / 'localization-index.npz', frame_id)
    _write_new_json(output / 'localization-diagnostics.json', metadata)
    result = finalize_candidate(output_dir=output, manifest=manifest,
        source_frames_decoded=solve['decodedFrames'], camera_candidates=len(solve['frames']),
        registered_views=len(frames), vertex_count=mesh_stats['vertexCount'],
        face_count=mesh_stats['faceCount'], elapsed_seconds=time.monotonic() - started,
        sfm_registered_views=depth.get('sfmRegisteredViews', len(frames)),
        warnings=[
            'Estimated reconstruction geometry; metric scale is not measured.',
            'Physical phone localization and AR tracking are not qualified.',
        ] + ([f"Excluded {len(depth['rejectedViews'])} registered view(s) without cross-view depth support."]
             if depth.get('rejectedViews') else []),
        extra_diagnostics={'pycolmapVersion': solve['pycolmapVersion'],
            'sfmModels': [{key: value for key, value in model.items() if key != 'cameras'} for model in solve['models']],
            'batchLimit': depth['batchLimit'], 'batches': depth['batches'], 'calibration': depth['calibration'],
            'depth': {'elapsedSeconds': depth['elapsedSeconds'], 'medianDepth': depth['medianDepth']},
            'rejectedDepthViews': depth.get('rejectedViews', []),
            'tsdf': mesh_stats, 'localization': metadata,
            'peakCudaAllocatedBytes': depth['peakCudaAllocatedBytes'], 'frameId': frame_id})
    print(json.dumps({'stage': 'complete', 'frameCount': result['frameCount'],
        'vertexCount': result['vertexCount'], 'faceCount': result['faceCount'], 'frameId': frame_id}), flush=True)
    return result


def _child_command(args, stage, started):
    command = [sys.executable, str(Path(__file__).resolve()), '--manifest', args.manifest,
        '--output-dir', args.output_dir, '--checkpoint', args.checkpoint,
        '--encoder-source', args.encoder_source, '--max-frames', str(args.max_frames),
        '--device', args.device, '--stage', stage]
    if started is not None:
        command.extend(['--started-at', str(started)])
    return command


def _run_child(args, stage, started):
    command = _child_command(args, stage, started)
    creationflags = getattr(subprocess, 'CREATE_NO_WINDOW', 0) if os.name == 'nt' else 0
    process = subprocess.Popen(command, stdout=None, stderr=None, creationflags=creationflags)
    try:
        code = process.wait()
    except KeyboardInterrupt:
        try:
            if os.name == 'nt':
                subprocess.run(['taskkill', '/PID', str(process.pid), '/T', '/F'], check=False,
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                    creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            elif process.poll() is None:
                process.terminate()
            process.wait(timeout=10)
        except Exception:
            if process.poll() is None:
                process.kill()
                process.wait()
        raise
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
    if code != 0:
        raise subprocess.CalledProcessError(code, command)


def run(args):
    if not 1 <= args.max_frames <= 12:
        raise ValueError('--max-frames must be between 1 and 12')
    manifest = _load_validated_manifest(args)
    if args.stage != 'all':
        if args.stage in ('depth', 'package'):
            saved = _load_json(Path(args.output_dir) / 'diagnostics' / 'sfm' / 'solve.json')
            if saved.get('sourceManifest') != manifest:
                raise ValueError('Saved camera solution belongs to another capture request')
        if args.stage == 'sfm':
            return _sfm_stage(args, manifest)
        if args.stage == 'depth':
            return _depth_stage(args)
        return _package_stage(args, manifest, args.started_at or time.monotonic())

    validate_empty_output(args.output_dir)
    started = time.monotonic()
    for stage in ('sfm', 'depth', 'package'):
        _run_child(args, stage, started)
    return _load_json(Path(args.output_dir) / 'result.json')


def main():
    parser = argparse.ArgumentParser(description='Full-pass COLMAP, sparse anchored depth, and TSDF room mapper')
    parser.add_argument('--manifest', required=True)
    parser.add_argument('--output-dir', required=True)
    parser.add_argument('--checkpoint', required=True)
    parser.add_argument('--encoder-source', required=True)
    parser.add_argument('--max-frames', type=int, default=12,
        help='Maximum GPU batch views (1-12); this does not limit total reconstructed views')
    parser.add_argument('--device', choices=['cuda', 'cpu'], default='cuda')
    parser.add_argument('--stage', choices=['all', 'sfm', 'depth', 'package'], default='all', help=argparse.SUPPRESS)
    parser.add_argument('--started-at', type=float, default=None, help=argparse.SUPPRESS)
    args = parser.parse_args()
    try:
        result = run(args)
        frame_count = result.get('frameCount', result.get('registeredViews', result.get('selectedFrames')))
        print(json.dumps({'status': 'complete', 'stage': args.stage, 'frameCount': frame_count}), flush=True)
    except Exception as exc:
        print(f'Full-pass reconstruction failed: {exc}', file=sys.stderr)
        raise


if __name__ == '__main__':
    main()
