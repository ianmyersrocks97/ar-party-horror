import json
import sys
from pathlib import Path

import av
import numpy as np
import trimesh
from PIL import Image, ImageDraw

root = Path(__file__).parent
source = Path('C:/Users/ianmy/AppData/Local/Haunt/RoomMapper/data/maps/map-Ohv3xF')
output = Path(sys.argv[1]) if len(sys.argv) > 1 else source / 'output'
label = sys.argv[2] if len(sys.argv) > 2 else 'initial'
manifest = json.loads((source / 'manifest.json').read_text())
frames = json.loads((output / 'frames.json').read_text())
cameras = json.loads((output / 'cameras.json').read_text())
report = {'source': str(source), 'result': json.loads((output / 'result.json').read_text()), 'views': []}
with av.open(manifest['clips'][0]['filePath']) as video:
    stream = video.streams.video[0]
    report['video'] = {'width': stream.width, 'height': stream.height, 'frames': stream.frames,
                       'rate': str(stream.average_rate), 'durationSeconds': float(stream.duration * stream.time_base),
                       'metadata': stream.metadata}

sheet = Image.new('RGB', (4 * 300, ((len(frames)+3)//4) * 260), '#20242b')
draw = ImageDraw.Draw(sheet)
for i, (frame, camera) in enumerate(zip(frames, cameras['views'])):
    numeric = np.load(output / frame['numeric'])
    depth, conf, mask = numeric['depth_z'], numeric['conf'], numeric['mask'].astype(bool)
    valid = mask & np.isfinite(depth) & (depth > 0)
    report['views'].append({'index': i, 'time': frame['timestampSeconds'],
                            'rotation': frame['rotationDegreesCCW'], 'validFraction': float(valid.mean()),
                            'depthPercentiles': np.percentile(depth[valid], [0, 1, 25, 50, 75, 99, 100]).tolist(),
                            'confidencePercentiles': np.percentile(conf, [0, 1, 25, 50, 75, 99, 100]).tolist(),
                            'cameraPosition': np.asarray(camera['cameraToGlbOpenCV'])[:3, 3].tolist()})
    image = Image.open(output / frame['image']).convert('RGB')
    image.thumbnail((290, 220))
    x, y = (i % 4) * 300, (i // 4) * 260
    sheet.paste(image, (x + (300-image.width)//2, y + 27))
    draw.text((x+5, y+5), f"{i}: {frame['timestampSeconds']:.1f}s valid {100*valid.mean():.0f}%", fill='white')
sheet.save(root / (label + '-sampled-frames.png'))

scene = trimesh.load(output / 'scene.glb', force='scene', process=False)
report['sceneBounds'] = scene.bounds.tolist()
positions = np.concatenate([g.vertices for g in scene.dump()])
report['globalPositionPercentiles'] = np.percentile(positions, [0, 1, 5, 50, 95, 99, 100], axis=0).tolist()
report['geometry'] = []
for name, mesh in scene.geometry.items():
    report['geometry'].append({'name': name, 'vertices': len(mesh.vertices), 'faces': len(mesh.faces),
                              'bounds': mesh.bounds.tolist(),
                              'positionPercentiles': np.percentile(mesh.vertices, [0, 1, 5, 50, 95, 99, 100], axis=0).tolist(),
                              'doubleSided': getattr(getattr(mesh.visual, 'material', None), 'doubleSided', None)})
(root / (label + '-diagnosis.json')).write_text(json.dumps(report, indent=2))
print(json.dumps({'frames':len(frames), 'bounds':report['sceneBounds'], 'percentiles':report['globalPositionPercentiles'],
                  'validFractions':[v['validFraction'] for v in report['views']]}, indent=2))
