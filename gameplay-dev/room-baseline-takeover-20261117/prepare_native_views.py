import json
from pathlib import Path
import numpy as np

root = Path(__file__).resolve().parent
shared = root/'upstream-clip1-shared-camera'
cameras = json.loads((shared/'upstream-cameras.json').read_text())['views']
files = [
    {'name': 'stock-default-inside', 'file': str(root/'upstream-clip1/upstream-mesh.glb'),
     'cameraPosition': [0,0,0], 'cameraForward': [0,0,1]},
    {'name': 'stock-control', 'file': str(root/'upstream-control/upstream-mesh.glb')},
    {'name': 'shared-camera-overview', 'file': str(shared/'upstream-mesh.glb')},
]
for index in (0, len(cameras)//2):
    view = cameras[index]
    pose = np.asarray(view['cameraToGlbOpenCV'])
    reflection = np.diag([-1.,1,1])
    files.append({'name': 'shared-camera-view-'+str(index), 'file': str(shared/'upstream-mesh.glb'),
        'cameraPosition': (reflection@pose[:3,3]).tolist(),
        'cameraForward': (reflection@pose[:3,2]).tolist(),
        'cameraUp': (-reflection@pose[:3,1]).tolist(),
        'verticalFieldOfView': float(np.degrees(2*np.arctan(512/(2*view['intrinsics'][1][1]))))})
config = {'output': str(root), 'report': 'native-final.json', 'files': files}
(root/'native-final-config.json').write_text(json.dumps(config, indent=2))
print('Prepared stock control, stock room and captured-camera native views.')
