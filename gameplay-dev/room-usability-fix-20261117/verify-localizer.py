"""Recorded-view localization, with every query image absent from the index."""
import json
import sys
from pathlib import Path
import cv2
import numpy as np

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / 'reconstruction'))
from localize_room import RoomLocalizer, build_index

scene = Path(sys.argv[1]).resolve()
target = Path(sys.argv[2]).resolve()
views = json.loads((scene / 'cameras.json').read_text())['views']
query_views = [views[i] for i in np.linspace(3, len(views) - 4, 7, dtype=int)]
held_out = [v['name'] for v in query_views]
index_path = target.with_suffix('.npz')
cv2.setNumThreads(2)
build_index(scene, index_path, exclude=held_out)
index = RoomLocalizer(index_path)
assert all(name not in index.metadata['references'] for name in held_out)
checks = []
for view in query_views:
    image = cv2.imread(str(scene / 'images' / view['name']), cv2.IMREAD_GRAYSCALE)
    height, width = image.shape
    factor = min(1., 960 / max(width, height))
    image = cv2.resize(image, (round(width * factor), round(height * factor)))
    k = np.array(view['intrinsics'], dtype=np.float64)
    k[0] *= image.shape[1] / width
    k[1] *= image.shape[0] / height
    result = index.locate(image, k)
    if result['localized']:
        predicted = np.array(result['worldFromCamera']).reshape(4, 4)
        recovered = np.array(view['cameraToWorldOpenCV'])
        result['translationErrorReconstructionUnits'] = float(np.linalg.norm(predicted[:3, 3] - recovered[:3, 3]))
        result['rotationErrorDegrees'] = float(np.degrees(np.arccos(np.clip((np.trace(predicted[:3, :3].T @ recovered[:3, :3]) - 1) / 2, -1, 1))))
    checks.append(dict(query=view['name'], queryImageAbsentFromIndex=True, **result))
    print(json.dumps(checks[-1]), flush=True)
blank = index.locate(np.zeros((480, 640), dtype=np.uint8), [[500, 0, 320], [0, 500, 240], [0, 0, 1]])
assert blank['localized'] is False
localized = [c for c in checks if c['localized']]
report = dict(scope='Recorded reconstruction views; query images excluded from index. Camera-pose comparison uses the learned reconstruction, not measured physical ground truth.',
    frameId=index.metadata['frameId'], queries=checks, blankRejected=True,
    localizedQueries=len(localized), totalQueries=len(checks), physicalPhoneQualified=False,
    medianRotationErrorDegrees=float(np.median([c['rotationErrorDegrees'] for c in localized])) if localized else None,
    medianTranslationErrorReconstructionUnits=float(np.median([c['translationErrorReconstructionUnits'] for c in localized])) if localized else None)
target.write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps({k: v for k, v in report.items() if k != 'queries'}, indent=2))
