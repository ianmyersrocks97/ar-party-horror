"""Reproducible Apache reconstruction runs and read-only mesh diagnostics.

Success describes valid benchmark execution, never physical room/AR acceptance.
"""
import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import trimesh

RECONSTRUCTION_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RECONSTRUCTION_ROOT))
from room_package import _asset, _validate_transform, compute_file_sha256


def reject_nonfinite(value):
    raise ValueError('Nonfinite JSON value: ' + value)


def read_json(path, expected):
    value = json.loads(Path(path).read_text(encoding='utf-8'), parse_constant=reject_nonfinite)
    if not isinstance(value, expected):
        raise ValueError(f'{Path(path).name} has an invalid structure')
    return value


def identity(data):
    if any(not isinstance(data.get(key), str) or not data[key].strip() for key in ('jobId', 'setId')):
        raise ValueError('Nonempty jobId and setId are required')
    if type(data.get('revision')) is not int or data['revision'] < 1:
        raise ValueError('revision must be a positive integer')
    return {key: data[key] for key in ('jobId', 'setId', 'revision')}


def source_manifest(path):
    data = read_json(path, dict)
    identity(data)
    clips = data.get('clips')
    if not isinstance(clips, list) or not 1 <= len(clips) <= 3:
        raise ValueError('Expected 1-3 source clips')
    ids, hashes = set(), {}
    for clip in clips:
        if not isinstance(clip, dict) or not isinstance(clip.get('clipId'), str) or not clip['clipId'].strip() or clip['clipId'] in ids:
            raise ValueError('Clip IDs must be nonempty and unique')
        if not isinstance(clip.get('filePath'), str):
            raise ValueError('Clip filePath must be an absolute local file')
        file = Path(clip['filePath'])
        if not file.is_absolute() or not file.is_file() or not file.stat().st_size:
            raise ValueError('Clip filePath must be a nonempty absolute local file')
        ids.add(clip['clipId'])
        hashes[clip['clipId']] = compute_file_sha256(file)
    return data, hashes


def mesh_stats(scene_path):
    with scene_path.open('rb') as stream:
        header = stream.read(12)
    if (len(header) != 12 or header[:4] != b'glTF' or int.from_bytes(header[4:8], 'little') != 2
            or int.from_bytes(header[8:12], 'little') != scene_path.stat().st_size):
        raise ValueError('scene.glb must be a complete GLB v2 file')
    scene = trimesh.load_scene(scene_path, process=False)
    if not scene.geometry or not scene.graph.nodes_geometry:
        raise ValueError('GLB contains no geometry')
    vertices, faces, components, largest = 0, 0, 0, 0
    for mesh in scene.geometry.values():
        if (not isinstance(mesh, trimesh.Trimesh) or not len(mesh.vertices) or not len(mesh.faces)
                or not np.isfinite(mesh.vertices).all() or mesh.faces.min() < 0
                or mesh.faces.max() >= len(mesh.vertices)):
            raise ValueError('GLB must contain finite indexed triangle meshes')
        vertices += len(mesh.vertices)
        faces += len(mesh.faces)
        groups = trimesh.graph.connected_components(mesh.face_adjacency, nodes=np.arange(len(mesh.faces)), engine='scipy')
        components += len(groups)
        largest = max(largest, max(map(len, groups), default=0))
    bounds = []
    for node in scene.graph.nodes_geometry:
        transform, name = scene.graph[node]
        transform = _validate_transform(transform.tolist(), 'GLB scene transform')
        points = trimesh.transform_points(scene.geometry[name].vertices, transform)
        if not np.isfinite(points).all():
            raise ValueError('GLB scene coordinates are nonfinite')
        bounds.extend((points.min(axis=0), points.max(axis=0)))
    points = np.array(bounds)
    return {'vertexCount': vertices, 'faceCount': faces,
            'boundsScene': [points.min(axis=0).tolist(), points.max(axis=0).tolist()],
            'componentCount': components, 'largestComponentFaces': largest,
            'largestFaceFraction': largest / faces,
            'componentScope': 'Face adjacency within each stored mesh; no spatial welding; not room coverage'}


def analyze_result_dir(directory, expected=None):
    root = Path(directory).resolve(strict=True)
    files = {name: _asset(root, name) for name in ('result.json', 'scene.glb', 'cameras.json', 'frames.json')}
    result, cameras = read_json(files['result.json'], dict), read_json(files['cameras.json'], dict)
    frames = read_json(files['frames.json'], list)
    result_identity = identity(result)
    if result.get('status') != 'reconstruction_preview' or not isinstance(result.get('backend'), str):
        raise ValueError('A completed reconstruction preview is required')
    if type(result.get('clipCount')) is not int or not 1 <= result['clipCount'] <= 3:
        raise ValueError('Result clip count must be 1-3')
    if expected and (result_identity != identity(expected) or result['backend'] != 'mapanything-apache'
                     or result.get('clipCount') != len(expected['clips'])):
        raise ValueError('Result identity, backend or clip count does not match this run')
    views = cameras.get('views')
    if (not frames or not isinstance(views, list) or not views or len(frames) != len(views)
            or type(result.get('frameCount')) is not int or result['frameCount'] != len(views)):
        raise ValueError('Frame and camera counts must match the result')
    transform = _validate_transform(cameras.get('worldToGlb'), 'worldToGlb')
    selected = []
    for index, (view, frame) in enumerate(zip(views, frames)):
        if (not isinstance(view, dict) or not isinstance(frame, dict)
                or view.get('viewIndex') != index or frame.get('viewIndex') != index
                or not isinstance(view.get('clipId'), str) or frame.get('clipId') != view['clipId']):
            raise ValueError('Camera and frame identities are inconsistent')
        if expected and view['clipId'] not in {clip['clipId'] for clip in expected['clips']}:
            raise ValueError('Camera refers to an unexpected source clip')
        pose = _validate_transform(view.get('cameraToWorldOpenCV'), 'cameraToWorldOpenCV')
        if 'cameraToGlbOpenCV' in view:
            glb_pose = _validate_transform(view['cameraToGlbOpenCV'], 'cameraToGlbOpenCV')
            if not np.allclose(transform @ pose, glb_pose, atol=1e-5, rtol=1e-5):
                raise ValueError('Camera transform uses the wrong direction/order')
        for reference in ('image', 'numeric'):
            _asset(root, frame.get(reference))
        image = _asset(root, frame.get('sourceImage', frame['image']))
        selected.append({'viewIndex': index, 'clipId': view['clipId'], 'frameIndex': frame.get('frameIndex'),
                         'timestampSeconds': frame.get('timestampSeconds'), 'imageSha256': compute_file_sha256(image)})
    mesh = mesh_stats(files['scene.glb'])
    if any(type(result.get(key)) is not int or result[key] != mesh[key] for key in ('vertexCount', 'faceCount')):
        raise ValueError('Reported vertex/face counts do not match the exported mesh')
    return {'backend': result['backend'], 'identity': result_identity, 'frameCount': len(views),
            'clipCount': result.get('clipCount'), 'cameraConvention': cameras.get('convention'),
            'worldToGlb': transform.tolist(), 'finitePoseCount': len(views), 'selectedFrames': selected,
            'artifactHashes': {name: {'bytes': file.stat().st_size, 'sha256': compute_file_sha256(file)} for name, file in files.items()},
            'measurements': result.get('measurements'), **mesh}


def run_process(command, timeout):
    env = {**os.environ, 'HF_HUB_OFFLINE': '1', 'TRANSFORMERS_OFFLINE': '1', 'PYTHONUTF8': '1'}
    try:
        result = subprocess.run(command, capture_output=True, text=True, encoding='utf-8', errors='replace',
                                timeout=timeout, env=env,
                                creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        return result.returncode, result.stdout, result.stderr
    except subprocess.TimeoutExpired as error:
        decode = lambda value: value.decode('utf-8', 'replace') if isinstance(value, bytes) else value or ''
        return -1, decode(error.stdout), decode(error.stderr) + f'\nTimed out after {timeout}s'


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--manifest')
    mode.add_argument('--analyze-dir')
    parser.add_argument('--output-dir', required=True, help='A new directory; existing directories are never changed')
    parser.add_argument('--max-frames', type=int, default=12)
    parser.add_argument('--timeout', type=int, default=600)
    args = parser.parse_args(argv)
    output = Path(args.output_dir).absolute()
    if output.exists() or output.is_symlink():
        print('Output must be a new directory', file=sys.stderr)
        return 2
    if args.analyze_dir and Path(args.analyze_dir).resolve() in output.resolve().parents:
        print('Analysis output must stay outside the input room', file=sys.stderr)
        return 2
    output.mkdir(parents=True)
    started = time.monotonic()
    report = {'benchmarkStatus': 'failed', 'mode': 'analyze' if args.analyze_dir else 'run',
              'scaleConfidence': None, 'physicsReady': False, 'arAlignmentVerified': False,
              'physicalPhoneQualified': False, 'topologyOnly': True}
    code = 1
    try:
        if not 4 <= args.max_frames <= 48 or args.timeout <= 0:
            raise ValueError('max-frames must be 4-48 and timeout positive')
        if args.analyze_dir:
            report['analysis'] = analyze_result_dir(args.analyze_dir)
        else:
            source = Path(args.manifest).resolve(strict=True)
            manifest, hashes = source_manifest(source)
            report.update(sourceManifestSha256=compute_file_sha256(source), sourceVideoHashes=hashes,
                          reconstructScriptSha256=compute_file_sha256(RECONSTRUCTION_ROOT / 'reconstruct.py'))
            snapshot = output / 'input-manifest.json'
            snapshot.write_text(json.dumps(manifest, indent=2), encoding='utf-8')
            room = output / 'reconstruction'
            command = [sys.executable, '-X', 'utf8', str(RECONSTRUCTION_ROOT / 'reconstruct.py'),
                       '--manifest', str(snapshot), '--output-dir', str(room), '--max-frames', str(args.max_frames)]
            report['command'] = command
            process_code, stdout, stderr = run_process(command, args.timeout)
            (output / 'stdout.log').write_text(stdout, encoding='utf-8')
            (output / 'stderr.log').write_text(stderr, encoding='utf-8')
            report['processExitCode'] = process_code
            if process_code != 0:
                raise ValueError('Reconstruction timed out' if process_code == -1 else 'Reconstruction process failed')
            if source_manifest(source)[1] != hashes or compute_file_sha256(source) != report['sourceManifestSha256']:
                raise ValueError('Source manifest or video changed during reconstruction')
            report['analysis'] = analyze_result_dir(room, expected=manifest)
            if not 4 <= report['analysis']['frameCount'] <= args.max_frames:
                raise ValueError('Returned frame count is outside the requested budget')
        report['benchmarkStatus'] = 'success'
        code = 0
    except Exception as error:
        report['error'] = str(error)
    report['elapsedSeconds'] = round(time.monotonic() - started, 3)
    report['exitCode'] = code
    (output / 'benchmark.json').write_text(json.dumps(report, indent=2, allow_nan=False), encoding='utf-8')
    print(json.dumps({'benchmarkStatus': report['benchmarkStatus'], 'report': str(output / 'benchmark.json'), 'error': report.get('error')}))
    return code


if __name__ == '__main__':
    sys.exit(main())
