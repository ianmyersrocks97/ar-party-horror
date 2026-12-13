"""CPU vertex reprojection diagnostic using actual saved cameras, not AR proof."""
import json
from pathlib import Path

import numpy as np
import trimesh
from PIL import Image

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / 'apache-room-12'
cameras = json.loads((OUTPUT / 'cameras.json').read_text())
scene = trimesh.load_scene(OUTPUT / 'scene.glb', process=False)
points, colors = [], []
for node in scene.graph.nodes_geometry:
    transform, geometry_name = scene.graph[node]
    geometry = scene.geometry[geometry_name]
    points.append(trimesh.transform_points(geometry.vertices, transform))
    # Trimesh stores COLOR_0 here when a GLB also has an unlit material.
    rgba = geometry.visual.vertex_colors if hasattr(geometry.visual, 'vertex_colors') else geometry.visual.vertex_attributes['color']
    colors.append(np.asarray(rgba)[:, :3])
points, colors = np.concatenate(points), np.concatenate(colors)
report = {'scope': 'CPU depth-tested vertices at recorded input cameras; no triangle rasterization or held-out/physical AR qualification', 'vertices': len(points), 'views': []}
for index in (0, 3, 6, 9):
    view = cameras['views'][index]
    width, height = view['imageWidth'], view['imageHeight']
    camera = trimesh.transform_points(points, np.linalg.inv(view['cameraToGlbOpenCV']))
    good = np.isfinite(camera).all(axis=1) & (camera[:, 2] > .001)
    camera, rgb = camera[good], colors[good]
    intrinsics = np.asarray(view['intrinsics'])
    pixels = camera @ intrinsics.T
    u, v = np.rint(pixels[:, 0] / pixels[:, 2]).astype(int), np.rint(pixels[:, 1] / pixels[:, 2]).astype(int)
    inside = (u >= 0) & (v >= 0) & (u < width) & (v < height)
    u, v, camera, rgb = u[inside], v[inside], camera[inside], rgb[inside]
    identifiers = v * width + u
    order = np.lexsort((camera[:, 2], identifiers))
    _, first = np.unique(identifiers[order], return_index=True)
    chosen = order[first]
    raster = np.full((height, width, 3), (10, 12, 16), dtype=np.uint8)
    raster[v[chosen], u[chosen]] = rgb[chosen]
    filename = f'apache-reprojected-view-{index}.png'
    Image.fromarray(raster).save(ROOT / filename)
    report['views'].append({'viewIndex': index, 'image': filename, 'projectedPixels': len(chosen), 'imagePixels': width * height})
(ROOT / 'projection-inspection.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps(report))
