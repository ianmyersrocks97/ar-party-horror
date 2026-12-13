import json
import sys
from pathlib import Path
import cv2
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'reconstruction'))
from localize_room import RoomLocalizer

scene = Path(sys.argv[1])
index = RoomLocalizer(scene / 'localization-index.npz')
views = json.loads((scene / 'cameras.json').read_text())['views']
checks = []
for i in [8, 20, 32, 44, 56]:
    view = views[i]
    image = cv2.imread(str(scene / 'images' / view['name']), cv2.IMREAD_GRAYSCALE)
    k = np.array(view['intrinsics'])
    factor = min(1, 960/max(image.shape))
    image = cv2.resize(image, (round(image.shape[1]*factor), round(image.shape[0]*factor)))
    k[:2] *= factor
    result = index.locate(image, k, exclude=[view['name']])
    if result['localized']:
        predicted = np.array(result['worldFromCamera']).reshape(4, 4)
        actual = np.array(view['cameraToWorldOpenCV'])
        result['translationErrorReconstructionUnits'] = float(np.linalg.norm(predicted[:3, 3]-actual[:3, 3]))
        result['rotationErrorDegrees'] = float(np.degrees(np.arccos(np.clip((np.trace(predicted[:3, :3].T@actual[:3, :3])-1)/2, -1, 1))))
    checks.append({'query': view['name'], 'queryReferenceExcluded': True, **result})
    print(json.dumps(checks[-1]), flush=True)
blank = index.locate(np.zeros((480, 640), dtype=np.uint8), [[500,0,320],[0,500,240],[0,0,1]])
assert blank['localized'] is False
report = {'source':'Ian submitted room video', 'frameId':index.metadata['frameId'],
          'descriptorCount':index.metadata['descriptorCount'], 'queries':checks,
          'blankRejected':True, 'physicalPhoneQualified':False,
          'scope':'Recorded reconstruction views with self-reference excluded; no physical-phone accuracy claim.'}
Path(__file__).with_name('localizer-verification.json').write_text(json.dumps(report,indent=2))
assert sum(c['localized'] for c in checks)>=3, 'Insufficient held-out-view localization; do not enable as qualified tracking.'
