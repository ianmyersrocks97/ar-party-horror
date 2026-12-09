"""Recorded-room localization checks, with query and nearby references withheld.

These validate visual localization in the SfM frame, not real phone AR or meters.
"""
import base64
import argparse
import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import pycolmap

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP / 'reconstruction'))
from full_pass_sfm import build_sparse_localization_index
from localize_room import RoomLocalizer

SOURCE = Path(__file__).resolve().parent
DENSE = SOURCE / 'dense-anchored-full-passes'
ROOT = APP / 'gameplay-dev/room-usability-20261117'
parser = argparse.ArgumentParser()
parser.add_argument('--reuse-index', action='store_true')
parser.add_argument('--label', choices=['baseline','pooled','production'], default='baseline')
parser.add_argument('--candidate', default=str(ROOT / 'candidate'))
parser.add_argument('--dense', default=str(DENSE))
parser.add_argument('--solve', default=str(SOURCE / 'sfm-all-passes/solve.json'))
parser.add_argument('--index', default=str(ROOT / 'withheld-localization-index.npz'))
parser.add_argument('--payloads-output', default=str(ROOT / 'recorded-localization-payloads.private.json'))
args = parser.parse_args()
candidate, DENSE = Path(args.candidate), Path(args.dense)
frame_id = json.loads((candidate / 'room/scene-index.json').read_text())['frameId']
reconstruction = pycolmap.Reconstruction(str(DENSE / 'undistorted/sparse'))
images = sorted([im for im in reconstruction.images.values() if im.has_pose], key=lambda im: im.name)
by_name = {frame['image']: frame for frame in json.loads(Path(args.solve).read_text())['frames']}
queries = [images[int(index)] for index in np.linspace(8, len(images)-9, 10)]
excluded = {image.name for image in images if any(by_name[image.name]['clipId'] == by_name[query.name]['clipId'] and
    abs(by_name[image.name]['timestampSeconds'] - by_name[query.name]['timestampSeconds']) <= 1 for query in queries)}
index = Path(args.index)
if index.exists() and not args.reuse_index:
    raise ValueError('Withheld index must be new')
cv2.setNumThreads(2)
cv2.setRNGSeed(27)
if not index.exists():
    metadata = build_sparse_localization_index(reconstruction, DENSE / 'undistorted/images', index, frame_id, exclude=excluded)
else:
    with np.load(index, allow_pickle=False) as data:
        metadata = json.loads(str(data['metadata']))
    assert metadata['frameId'] == frame_id and not set(metadata['references']).intersection(excluded)
localizer = RoomLocalizer(index)
centers = np.stack([image.cam_from_world().inverse().matrix()[:, 3] for image in images])
extent = float(np.linalg.norm(np.ptp(centers, axis=0)))
records, payloads = [], []
for image in queries:
    gray = cv2.imread(str(DENSE / 'undistorted/images' / image.name), cv2.IMREAD_GRAYSCALE)
    h, w = gray.shape
    k = np.asarray(reconstruction.cameras[image.camera_id].calibration_matrix())
    if max(w, h) > 960:
        factor = 960 / max(w, h)
        gray = cv2.resize(gray, (round(w*factor), round(h*factor)))
        k = k.copy(); k[0] *= gray.shape[1]/w; k[1] *= gray.shape[0]/h
    h, w = gray.shape
    ok, jpeg = cv2.imencode('.jpg', gray, [cv2.IMWRITE_JPEG_QUALITY, 75])
    assert ok
    payload = {'frameId':frame_id, 'width':w, 'height':h, 'intrinsics':k.reshape(-1).tolist(),
               'jpegBase64':base64.b64encode(jpeg).decode()}
    started = time.monotonic()
    result = localizer.request(payload)
    record = {'query':image.name, 'timestampSeconds':by_name[image.name]['timestampSeconds'],
              'clipId':by_name[image.name]['clipId'], 'elapsedSeconds':round(time.monotonic()-started, 3), 'result':result}
    if result['localized']:
        recovered = np.asarray(result['worldFromCamera']).reshape(4, 4)
        actual = np.vstack((image.cam_from_world().inverse().matrix(), [0,0,0,1]))
        position_error = float(np.linalg.norm(recovered[:3,3] - actual[:3,3]))
        rotation = recovered[:3,:3] @ actual[:3,:3].T
        angle = float(np.degrees(np.arccos(np.clip((np.trace(rotation)-1)/2,-1,1))))
        record.update(positionErrorReconstructionUnits=position_error, positionErrorCaptureExtent=position_error/extent,
                      rotationErrorDegrees=angle, poseConsistent=angle <= 3 and position_error/extent <= .02)
        assert result['reference'] not in excluded
    records.append(record); payloads.append({**payload, 'query':image.name, 'expectedCameraToWorld':actual.tolist() if result['localized'] else None})
    print(json.dumps(record), flush=True)
negatives = []
for name, gray in [('blank',np.full((480,640),128,np.uint8)),
                   ('unrelated-noise',np.random.default_rng(27).integers(0,256,(480,640),dtype=np.uint8))]:
    result = localizer.locate(gray, [[500,0,320],[0,500,240],[0,0,1]])
    negatives.append({'input':name,'localized':result['localized']})
localized = [record for record in records if record['result']['localized']]
passed = len(localized) >= 7 and all(record['poseConsistent'] for record in localized) and not any(n['localized'] for n in negatives)
report = {'passed':passed, 'scope':'Recorded JPEG localization with query and +/-1 second references excluded; full capture contributed to SfM geometry.',
    'frameId':frame_id, 'registeredViews':len(images), 'queryCount':len(queries), 'acceptedQueryCount':len(localized),
    'excludedReferenceCount':len(excluded), 'index':metadata, 'captureExtentReconstructionUnits':extent,
    'queries':records, 'negativeInputs':negatives, 'physicalPhoneQualified':False, 'unitsMeasured':False}
(ROOT / ('recorded-localization-' + args.label + '-verification.json')).write_text(json.dumps(report,indent=2,allow_nan=False))
Path(args.payloads_output).write_text(json.dumps(payloads))
print(json.dumps({'passed':passed,'accepted':len(localized),'total':len(queries),'excludedReferences':len(excluded)}), flush=True)
raise SystemExit(0 if passed else 1)
