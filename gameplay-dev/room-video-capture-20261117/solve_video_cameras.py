"""Recover one camera network from all room passes using the installed COLMAP."""
import argparse
import hashlib
import json
import time
from pathlib import Path

import av
import cv2
import numpy as np
import pycolmap


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def extract(manifest, output, interval):
    """Decode every source frame; keep the sharpest view per short time window."""
    frames, sources = [], []
    for ci, clip in enumerate(manifest['clips']):
        source = Path(clip['filePath']).resolve(strict=True)
        before = digest(source)
        target = output / 'images' / f'clip{ci}'
        target.mkdir(parents=True)
        pending, bucket, count = None, -1, 0

        def save(candidate):
            name = f'clip{ci}/frame{candidate[1]:06d}.jpg'
            candidate[3].save(output / 'images' / name, quality=95)
            frames.append({'clipId': clip['clipId'], 'image': name, 'frameIndex': candidate[1],
                           'timestampSeconds': candidate[2], 'sharpness': candidate[0]})

        with av.open(str(source)) as container:
            for index, frame in enumerate(container.decode(video=0)):
                timestamp = frame.time
                if timestamp is None or not np.isfinite(timestamp):
                    raise ValueError('Every decoded source frame needs a valid time')
                count += 1
                image = frame.to_image().rotate(frame.rotation, expand=True)
                image.thumbnail((1024, 1024))
                gray = cv2.cvtColor(np.asarray(image), cv2.COLOR_RGB2GRAY)
                sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
                next_bucket = int(timestamp / interval)
                candidate = (sharpness, index, float(timestamp), image)
                if next_bucket != bucket:
                    if pending is not None:
                        save(pending)
                    pending, bucket = candidate, next_bucket
                elif sharpness > pending[0]:
                    pending = candidate
            if pending is not None:
                save(pending)
        if digest(source) != before:
            raise ValueError('Original video changed while extracting')
        sources.append({'clipId': clip['clipId'], 'sha256': before, 'decodedFrames': count,
                        'selectedFrames': sum(f['clipId'] == clip['clipId'] for f in frames)})
    return frames, sources


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--manifest', required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--interval', type=float, default=1/3)
    args = parser.parse_args()
    output = Path(args.output).resolve()
    if output.exists() or output.is_symlink():
        raise ValueError('Output must be a new directory')
    if not 0 < args.interval <= 1:
        raise ValueError('Interval must be positive and no more than one second')
    output.mkdir(parents=True)
    manifest = json.loads(Path(args.manifest).read_text())
    started = time.monotonic()
    report = {'pycolmapVersion': pycolmap.__version__, 'sourceManifest': manifest,
              'intervalSeconds': args.interval, 'unitsMeasured': False, 'roomQualityAccepted': False}
    print(json.dumps({'stage': 'decoding-every-source-frame'}), flush=True)
    frames, sources = extract(manifest, output, args.interval)
    report.update(frames=frames, sources=sources)
    (output / 'frames.json').write_text(json.dumps(frames, indent=2), encoding='utf-8')
    (output / 'capture.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps({'stage': 'extracting-features', 'views': len(frames), 'sources': sources}), flush=True)
    database = output / 'database.db'
    extraction = pycolmap.FeatureExtractionOptions()
    extraction.num_threads = 6
    extraction.max_image_size = 1024
    extraction.sift.max_num_features = 4096
    pycolmap.extract_features(str(database), str(output / 'images'), camera_mode=pycolmap.CameraMode.PER_FOLDER,
                             camera_model='SIMPLE_RADIAL', extraction_options=extraction, device=pycolmap.Device.cpu)
    matching = pycolmap.FeatureMatchingOptions()
    matching.num_threads = 6
    matching.guided_matching = True
    print(json.dumps({'stage': 'matching-all-view-pairs', 'views': len(frames)}), flush=True)
    pycolmap.match_exhaustive(str(database), matching_options=matching, device=pycolmap.Device.cpu)
    sparse = output / 'sparse'
    sparse.mkdir()
    options = pycolmap.IncrementalPipelineOptions()
    options.num_threads = 6
    options.random_seed = 27
    options.max_num_models = 5
    options.max_runtime_seconds = 600
    options.mapper.init_min_tri_angle = 4
    print(json.dumps({'stage': 'recovering-global-cameras'}), flush=True)
    models = pycolmap.incremental_mapping(str(database), str(output / 'images'), str(sparse), options=options)
    results = []
    for model_id, model in models.items():
        model.export_PLY(str(output / f'sparse-model-{model_id}.ply'))
        registered = []
        for image in model.images.values():
            if not image.has_pose:
                continue
            camera = model.cameras[image.camera_id]
            c2w = np.vstack((image.cam_from_world().inverse().matrix(), [0, 0, 0, 1]))
            registered.append({'image': image.name, 'cameraId': image.camera_id,
                               'cameraToWorldOpenCV': c2w.tolist(), 'intrinsics': camera.calibration_matrix().tolist(),
                               'cameraModel': camera.model.name, 'cameraParams': camera.params.tolist(),
                               'width': camera.width, 'height': camera.height})
        results.append({'modelId': model_id, 'registeredViews': model.num_reg_images(),
                        'pointCount': model.num_points3D(), 'meanReprojectionErrorPixels': model.compute_mean_reprojection_error(),
                        'cameraCount': model.num_cameras(), 'cameras': registered})
    results.sort(key=lambda m: m['registeredViews'], reverse=True)
    report.update(models=results, elapsedSeconds=round(time.monotonic()-started, 2),
                  selectedFrames=len(frames), decodedFrames=sum(s['decodedFrames'] for s in sources))
    if results:
        report['bestModelId'] = results[0]['modelId']
        report['bestRegisteredFraction'] = results[0]['registeredViews'] / len(frames)
    (output / 'solve.json').write_text(json.dumps(report, indent=2, allow_nan=False), encoding='utf-8')
    print(json.dumps({'stage': 'complete', 'views': len(frames),
                      'models': [{k:v for k,v in m.items() if k != 'cameras'} for m in results]}), flush=True)
    return 0 if results else 1


if __name__ == '__main__':
    raise SystemExit(main())
