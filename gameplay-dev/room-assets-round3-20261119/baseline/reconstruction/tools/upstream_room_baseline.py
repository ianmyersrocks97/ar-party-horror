"""Run the installed original MASt3R demo without the Haunt mesh/export path.

This diagnostic writes into a new directory and never changes a saved room.
The stock demo's complete image graph, optimizer and exporter are called directly.
Frame sampling is recorded explicitly; this is not a metric-map qualification.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time

os.environ.setdefault('GRADIO_ANALYTICS_ENABLED', 'False')


def sha256(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--manifest', type=Path)
    source.add_argument('--images-dir', type=Path, help='Use original upstream example images as a control.')
    parser.add_argument('--output-dir', type=Path, required=True)
    parser.add_argument('--clip-index', type=int, default=0)
    parser.add_argument('--max-frames', type=int, default=24)
    parser.add_argument('--resume', action='store_true', help='Reuse the same verified inputs and upstream cache.')
    parser.add_argument('--shared-intrinsics', action='store_true', help='Use the original demo option for one fixed camera calibration.')
    parser.add_argument('--cache-dir', type=Path, help='Reuse original upstream matches for the same image paths.')
    parser.add_argument('--repos-root', type=Path, default=Path('D:/Repos'))
    args = parser.parse_args()
    if not 4 <= args.max_frames <= 30:
        raise ValueError('Use 4 to 30 frames for the isolated baseline.')
    output = args.output_dir.resolve()
    if output.exists() and not args.resume:
        raise ValueError('Choose a new baseline directory; existing output is preserved.')
    if args.resume and not (output/'baseline.json').is_file():
        raise ValueError('Resume requires the baseline identity record.')
    video = None
    if args.manifest:
        manifest = json.loads(args.manifest.read_text())
        clip = manifest['clips'][args.clip_index]
        video = Path(clip['filePath'])
        if not video.is_file():
            raise FileNotFoundError('Saved source clip is unavailable.')
    elif not args.images_dir.is_dir():
        raise FileNotFoundError('The source image directory is unavailable.')
    mast3r = args.repos_root / 'mast3r'
    for source in (mast3r, mast3r / 'dust3r'):
        sys.path.insert(0, str(source))
    import numpy as np
    import torch
    import scipy.cluster.hierarchy as hierarchy
    from scipy.spatial import distance
    from importlib.metadata import version
    compatibility = []
    if not hasattr(hierarchy, 'distance'):
        # SciPy removed this old re-export. The upstream call uses squareform,
        # whose implementation lives in scipy.spatial.distance.
        hierarchy.distance = distance
        compatibility.append('Restore legacy scipy.cluster.hierarchy.distance alias to scipy.spatial.distance')
    from roomsplat.pipeline.extract import extract_frames
    from mast3r.model import AsymmetricMASt3R
    from mast3r.demo import get_reconstructed_scene, get_3D_model_from_scene, SparseGAState

    output.mkdir(parents=True, exist_ok=args.resume)
    started = time.monotonic()
    images = output / 'images' if video else args.images_dir.resolve()
    if video and not args.resume:
        extract_frames(video, images, target_fps=2.5, max_dim=1600)
    available = sorted(p for p in images.iterdir() if p.suffix.lower() in ('.jpg', '.jpeg', '.png'))
    if len(available) < 4:
        raise ValueError('Too few source frames for the stock baseline.')
    chosen = [available[i] for i in np.linspace(0, len(available)-1,
              min(args.max_frames, len(available)), dtype=int)]
    evidence = {
        'status': 'running', 'sourceClipSha256': sha256(video) if video else None,
        'sourceClipIndex': args.clip_index if video else None, 'availableFrames': len(available),
        'sourceType': 'saved-video' if video else 'image-directory',
        'sourceDirectory': str(images),
        'selectedFrames': [{'name': p.name, 'sha256': sha256(p)} for p in chosen],
        'upstreamRepo': 'https://github.com/naver/mast3r',
        'upstreamCommit': subprocess.check_output(['git', '-C', str(mast3r), 'rev-parse', 'HEAD'], text=True).strip(),
        'upstreamSourceSha256': {str(p.relative_to(mast3r)): sha256(p) for p in
            (mast3r/'mast3r/demo.py', mast3r/'mast3r/cloud_opt/sparse_ga.py')},
        'parameters': {'imageSize': 512, 'sceneGraph': 'complete',
            'optimLevel': 'refine+depth', 'niter1': 300, 'niter2': 300,
            'matchingConfidenceThreshold': 0, 'minimumConfidence': 1.5,
            'sharedIntrinsics': args.shared_intrinsics, 'cleanDepth': True},
        'runtime': {name: version(name) for name in ('torch', 'scipy', 'gradio')},
        'compatibilityAdapters': compatibility,
        'scope': 'Original upstream demo functions, selected saved-video frames, estimated scale; no game conversion, no physical-device qualification.',
    }
    record = output / 'baseline.json'
    if args.resume:
        previous = json.loads(record.read_text())
        for key in ('sourceClipSha256', 'sourceClipIndex', 'selectedFrames',
                    'upstreamCommit', 'upstreamSourceSha256', 'parameters'):
            if previous[key] != evidence[key]:
                raise ValueError('The resume input or upstream source changed: '+key)
        if previous['status'] == 'complete':
            raise ValueError('The baseline is already complete; keep the result unchanged.')
        evidence['resumed'] = True
    record.write_text(json.dumps(evidence, indent=2))
    checkpoint = Path.home()/'.cache/haunt/mast3r/MASt3R_ViTLarge_BaseDecoder_512_catmlpdpt_metric.pth'
    model = AsymmetricMASt3R.from_pretrained(str(checkpoint)).to('cuda').eval()
    cached_state = None
    if args.cache_dir:
        if not args.cache_dir.is_dir():
            raise ValueError('The original matching cache is unavailable.')
        cached_state = SparseGAState(None, False, str(args.cache_dir.resolve()))
        evidence['matchingCache'] = str(args.cache_dir.resolve())
    state, filename = get_reconstructed_scene(
        str(output), False, model, None, 'cuda', False, 512, cached_state,
        [str(p) for p in chosen], 'refine+depth', .07, 300, .01, 300,
        1.5, 0., True, False, True, True, .001, 'complete', 1, False, 0, 0., args.shared_intrinsics)
    pointcloud = output/'upstream-pointcloud.glb'
    Path(filename).replace(pointcloud)
    state.outfile_name = str(output/'upstream-mesh.glb')
    get_3D_model_from_scene(False, state, min_conf_thr=1.5, as_pointcloud=False,
                          clean_depth=True, transparent_cams=True, cam_size=.001)
    # Record the actual original-export camera frame so the native viewer can
    # be checked from captured positions as well as an outside orbit view.
    from scipy.spatial.transform import Rotation
    from dust3r.viz import OPENGL
    poses = state.sparse_ga.get_im_poses().detach().cpu().numpy()
    intrinsics = state.sparse_ga.intrinsics.detach().cpu().numpy()
    rotation = np.eye(4)
    rotation[:3, :3] = Rotation.from_euler('y', np.deg2rad(180)).as_matrix()
    export_frame = np.linalg.inv(poses[0] @ OPENGL @ rotation)
    cameras = {'worldToGlb': export_frame.tolist(), 'units': 'estimated',
        'views': [{'name': path.name, 'cameraToWorldOpenCV': pose.tolist(),
                   'cameraToGlbOpenCV': (export_frame@pose).tolist(), 'intrinsics': k.tolist()}
                  for path, pose, k in zip(chosen, poses, intrinsics)]}
    camera_file = output/'upstream-cameras.json'
    camera_file.write_text(json.dumps(cameras, indent=2))
    evidence.update(status='complete', elapsedSeconds=round(time.monotonic()-started, 2),
        artifacts={p.name: {'bytes': p.stat().st_size, 'sha256': sha256(p)} for p in
                   (pointcloud, Path(state.outfile_name), camera_file)})
    record.write_text(json.dumps(evidence, indent=2))
    print(json.dumps({'stage': 'upstream_baseline_complete', 'output': str(output),
                      'elapsedSeconds': evidence['elapsedSeconds']}), flush=True)


if __name__ == '__main__':
    main()
