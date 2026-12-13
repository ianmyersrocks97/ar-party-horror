"""Export already saved COLMAP models without repeating matching or mapping."""
import json
from pathlib import Path
import sys
import numpy as np
import pycolmap

output = Path(sys.argv[1]).resolve()
report = json.loads((output / 'capture.json').read_text())
if (output / 'solve.json').exists():
    raise ValueError('Do not replace an existing completed solve report')
results = []
for folder in sorted((output / 'sparse').iterdir()):
    if not (folder / 'cameras.bin').is_file():
        continue
    model = pycolmap.Reconstruction(str(folder))
    model.export_PLY(str(output / f'sparse-model-{folder.name}.ply'))
    registered = []
    for image in model.images.values():
        if not image.has_pose:
            continue
        camera = model.cameras[image.camera_id]
        pose = np.vstack((image.cam_from_world().inverse().matrix(), [0, 0, 0, 1]))
        registered.append({'image': image.name, 'cameraId': image.camera_id,
                           'cameraToWorldOpenCV': pose.tolist(), 'intrinsics': camera.calibration_matrix().tolist(),
                           'cameraModel': camera.model.name, 'cameraParams': camera.params.tolist(),
                           'width': camera.width, 'height': camera.height})
    results.append({'modelId': int(folder.name), 'registeredViews': model.num_reg_images(),
                    'pointCount': model.num_points3D(), 'meanReprojectionErrorPixels': model.compute_mean_reprojection_error(),
                    'cameraCount': model.num_cameras(), 'cameras': registered})
results.sort(key=lambda m: m['registeredViews'], reverse=True)
report.update(models=results, selectedFrames=len(report['frames']),
              decodedFrames=sum(s['decodedFrames'] for s in report['sources']))
if not results:
    raise ValueError('No saved connected models')
report.update(bestModelId=results[0]['modelId'], bestRegisteredFraction=results[0]['registeredViews']/len(report['frames']))
(output / 'solve.json').write_text(json.dumps(report, indent=2, allow_nan=False), encoding='utf-8')
print(json.dumps({'views': report['selectedFrames'], 'decodedFrames': report['decodedFrames'],
                  'models': [{k:v for k,v in m.items() if k != 'cameras'} for m in results]}))
