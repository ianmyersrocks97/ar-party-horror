"""Make a small self-contained point preview from the actual geometry artifact."""
import argparse
import base64
import html
import json
from pathlib import Path
import numpy as np
import trimesh

parser = argparse.ArgumentParser()
parser.add_argument('--scene', required=True)
parser.add_argument('--output', required=True)
parser.add_argument('--sfm')
parser.add_argument('--caption', required=True)
args = parser.parse_args()
scene = trimesh.load_scene(args.scene, process=False)
points, colors = [], []
for node in scene.graph.nodes_geometry:
    transform, name = scene.graph[node]
    geometry = scene.geometry[name]
    points.append(trimesh.transform_points(geometry.vertices, transform))
    if hasattr(geometry, 'colors'):
        color = geometry.colors
    elif hasattr(geometry.visual, 'vertex_colors'):
        color = geometry.visual.vertex_colors
    else:
        color = geometry.visual.vertex_attributes['color']
    color = np.asarray(color)[:, :3]
    if color.max() <= 1:
        color = color * 255
    colors.append(np.uint8(color))
points, colors = np.concatenate(points), np.concatenate(colors)
if args.sfm:
    report = json.loads(Path(args.sfm).read_text())
    poses = np.array([c['cameraToWorldOpenCV'] for c in report['models'][0]['cameras']])
    up = -np.median(poses[:, :3, 1], axis=0); up /= np.linalg.norm(up)
    right = np.cross(poses[0, :3, 2], up); right /= np.linalg.norm(right)
    rotation = np.stack((right, up, np.cross(right, up)))
    points = points @ rotation.T
low, high = np.percentile(points, [.25, 99.75], axis=0)
inside = ((points >= low) & (points <= high)).all(1)
points, colors = points[inside], colors[inside]
if len(points) > 45000:
    chosen = np.random.default_rng(42).choice(len(points), 45000, replace=False)
    points, colors = points[chosen], colors[chosen]
minimum, maximum = points.min(0), points.max(0)
span = np.maximum(maximum-minimum, 1e-8)
quantized = np.uint16(np.round((points-minimum)/span*65535))
data = {'positions': base64.b64encode(quantized.astype('<u2').tobytes()).decode(),
        'colors': base64.b64encode(colors.tobytes()).decode(), 'min': minimum.tolist(), 'span': span.tolist(),
        'center': ((minimum+maximum)/2).tolist(), 'radius': float(np.max(span)/2)}
template = Path(__file__).with_name('room-preview.template.html').read_text()
content = template.replace('__CAPTION__',html.escape(args.caption)).replace('__POINT_DATA__',json.dumps(data,separators=(',',':')))
Path(args.output).write_text(content, encoding='utf-8')
print(json.dumps({'path': str(Path(args.output).resolve()), 'points': len(points), 'bytes': len(content.encode())}))
