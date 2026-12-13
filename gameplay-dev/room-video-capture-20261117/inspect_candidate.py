"""Inspect real saved room predictions without running a model or changing them."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP / 'reconstruction'))
from room_mesh import export_room_mesh


def sha256(path):
    return hashlib.file_digest(path.open('rb'), 'sha256').hexdigest()


def project(points, pose, k):
    cam = (points - pose[:3, 3]) @ pose[:3, :3]
    pixel = cam @ k.T
    return pixel[:, :2] / np.maximum(pixel[:, 2:], 1e-9), cam[:, 2]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', required=True)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    source, output = Path(args.source).resolve(), Path(args.output).resolve()
    if output.exists() or output.is_symlink():
        raise ValueError('Inspection output must be new')
    output.mkdir(parents=True)
    frames = json.loads((source / 'frames.json').read_text())
    cameras = json.loads((source / 'cameras.json').read_text())
    points, images, masks, poses, ks, features = [], [], [], [], [], []
    sift = cv2.SIFT_create(nfeatures=2200)
    for index, frame in enumerate(frames):
        with np.load(source / frame['numeric'], allow_pickle=False) as data:
            depth, mask = data['depth_z'].astype(float), data['mask'].astype(bool)
            pose, k = data['pose'].astype(float), data['intrinsics'].astype(float)
        camera = cameras['views'][index]
        if (camera['viewIndex'] != index or not np.allclose(pose, camera['cameraToWorldOpenCV'])
                or not np.allclose(k, camera['intrinsics'])):
            raise ValueError('Saved view calibration does not match camera metadata')
        h, w = depth.shape
        yy, xx = np.mgrid[:h, :w]
        xyz = (np.stack((xx, yy, np.ones_like(xx)), -1) @ np.linalg.inv(k).T) * depth[..., None]
        xyz = xyz @ pose[:3, :3].T + pose[:3, 3]
        image = np.asarray(Image.open(source / frame['image']).convert('RGB'))
        if image.shape != (h, w, 3):
            raise ValueError('Image and prediction dimensions differ')
        mask &= np.isfinite(xyz).all(-1) & (depth > 0)
        keypoints, descriptors = sift.detectAndCompute(cv2.cvtColor(image, cv2.COLOR_RGB2GRAY), None)
        features.append((keypoints, descriptors))
        points.append(xyz)
        images.append(image)
        masks.append(mask)
        poses.append(pose)
        ks.append(k)
    pairs = []
    bf = cv2.BFMatcher()
    for a in range(len(frames)):
        ka, da = features[a]
        for b in range(a + 1, len(frames)):
            kb, db = features[b]
            if da is None or db is None or len(db) < 2:
                continue
            matches = [m for m, n in bf.knnMatch(da, db, k=2) if m.distance < .72 * n.distance]
            if len(matches) < 8:
                continue
            uv_a = np.float32([ka[m.queryIdx].pt for m in matches])
            uv_b = np.float32([kb[m.trainIdx].pt for m in matches])
            _, inliers = cv2.findFundamentalMat(uv_a, uv_b, cv2.FM_RANSAC, 1.5, .999)
            if inliers is None:
                continue
            good = inliers.ravel().astype(bool)
            if good.sum() < 8:
                continue
            uv_a, uv_b = uv_a[good], uv_b[good]
            x, y = np.rint(uv_a).astype(int).T
            valid = masks[a][y, x]
            predicted, z = project(points[a][y, x], poses[b], ks[b])
            error = np.linalg.norm(predicted - uv_b, axis=1)
            valid &= (z > 0) & np.isfinite(error)
            residual = error[valid]
            ray_a = points[a][y, x] - poses[a][:3, 3]
            ray_b = points[a][y, x] - poses[b][:3, 3]
            cosine = (ray_a * ray_b).sum(1) / np.maximum(np.linalg.norm(ray_a, axis=1) * np.linalg.norm(ray_b, axis=1), 1e-9)
            angle = np.degrees(np.arccos(np.clip(cosine, -1, 1)))
            pairs.append({'a': a, 'b': b, 'sameClip': frames[a]['clipId'] == frames[b]['clipId'],
                          'fundamentalInlierMatches': int(good.sum()), 'validPredictedMatches': int(valid.sum()),
                          'medianReprojectionErrorPixels': float(np.median(residual)) if len(residual) else None,
                          'fractionWithin3Pixels': float(np.mean(residual < 3)) if len(residual) else None,
                          'modelRayAngleDegreesMedian': float(np.median(angle[valid])) if valid.any() else None})
    metrics = export_room_mesh(output / 'supported-room.glb', points, images, masks, poses, ks,
                               world_to_glb=np.asarray(cameras['worldToGlb']))
    for same, label in [(True, 'withinClip'), (False, 'acrossClips')]:
        group = [p for p in pairs if p['sameClip'] == same and p['medianReprojectionErrorPixels'] is not None]
        metrics[label] = {'pairCount': len(group), 'medianOfPairReprojectionMediansPixels':
                         float(np.median([p['medianReprojectionErrorPixels'] for p in group])) if group else None}
    spacings = []
    for cid in dict.fromkeys(f['clipId'] for f in frames):
        timestamps = [f['timestampSeconds'] for f in frames if f['clipId'] == cid]
        spacings.append({'clipId': cid, 'sampleCount': len(timestamps),
                         'medianSecondsBetweenSamples': float(np.median(np.diff(timestamps))) if len(timestamps) > 1 else None})
    report = {'source': str(source), 'sourceSceneSha256': sha256(source / 'scene.glb'),
              'frameCount': len(frames), 'sampleSpacing': spacings, 'metrics': metrics, 'pairs': pairs,
              'exportSha256': sha256(output / 'supported-room.glb'), 'physicalPhoneQualified': False,
              'roomQualityAccepted': False, 'unitsMeasured': False,
              'scope': 'Recorded-view geometry agreement and SIFT correspondences only. Filtering keeps depth-supported surfaces and leaves holes; this is not a complete surveyed room or an independent ground-truth test.'}
    (output / 'inspection.json').write_text(json.dumps(report, indent=2, allow_nan=False), encoding='utf-8')
    print(json.dumps({'report': str(output / 'inspection.json'), 'frameCount': len(frames), 'metrics': metrics}))


if __name__ == '__main__':
    main()
