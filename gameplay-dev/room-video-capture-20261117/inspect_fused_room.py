"""Check portable geometry and inspect its projections at recorded cameras."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import trimesh
from PIL import Image, ImageDraw

parser = argparse.ArgumentParser()
parser.add_argument('--room', required=True)
parser.add_argument('--source', required=True)
parser.add_argument('--output', required=True)
args = parser.parse_args()
room, source, output = map(lambda p: Path(p).resolve(), (args.room, args.source, args.output))
if output.exists():
    raise ValueError('Inspection output must be new')
output.mkdir(parents=True)
metadata = json.loads((room/'room-map.json').read_text())
frames, cameras = metadata['frames'], metadata['cameras']
for name, asset in metadata['assets'].items():
    file = room/name
    with file.open('rb') as stream:
        assert hashlib.file_digest(stream,'sha256').hexdigest() == asset['sha256']
    assert file.stat().st_size == asset['bytes']
scene = trimesh.load_scene(room/'room-map.glb', process=False)
points, colors, faces = [], [], 0
for node in scene.graph.nodes_geometry:
    transform, name = scene.graph[node]
    geometry = scene.geometry[name]
    assert np.isfinite(geometry.vertices).all()
    assert geometry.faces.min() >= 0 and geometry.faces.max() < len(geometry.vertices)
    points.append(trimesh.transform_points(geometry.vertices, transform))
    rgb = geometry.visual.vertex_colors if hasattr(geometry.visual,'vertex_colors') else geometry.visual.vertex_attributes['color']
    colors.append(np.asarray(rgb)[:,:3])
    faces += len(geometry.faces)
points, colors = np.concatenate(points), np.concatenate(colors)
assert len(points) == metadata['vertexCount'] and faces == metadata['faceCount']
targets = [(frames[0]['clipId'], t) for t in (10,14,24,34)] + [(frames[-1]['clipId'],t) for t in (6,18)]
chosen = [min(range(len(frames)),key=lambda i: abs(frames[i]['timestampSeconds']-t) if frames[i]['clipId']==cid else 1e9) for cid,t in targets]
sheet = Image.new('RGB',(6*294,2*546),(18,20,25))
draw = ImageDraw.Draw(sheet)
projections = []
for column, index in enumerate(chosen):
    frame, camera = frames[index], cameras['views'][index]
    width, height = camera['imageWidth'], camera['imageHeight']
    pose = np.asarray(camera['cameraToGlbOpenCV'])
    inv = np.linalg.inv(pose)
    xyz = points @ inv[:3,:3].T + inv[:3,3]
    valid = np.isfinite(xyz).all(1) & (xyz[:,2] > .001)
    xyz, rgb = xyz[valid], colors[valid]
    projected = xyz @ np.asarray(camera['intrinsics']).T
    u,v = np.rint(projected[:,:2]/projected[:,2:]).astype(int).T
    inside = (u>=0)&(v>=0)&(u<width)&(v<height)
    u,v,xyz,rgb=u[inside],v[inside],xyz[inside],rgb[inside]
    ids = v*width+u
    order = np.lexsort((xyz[:,2],ids))
    _,first = np.unique(ids[order],return_index=True)
    selected = order[first]
    raster = np.full((height,width,3),(18,20,25),np.uint8)
    raster[v[selected],u[selected]]=rgb[selected]
    original = Image.open(source/frame['image']).convert('RGB')
    expected = np.asarray(original)
    error = np.abs(expected[v[selected],u[selected]].astype(float)-rgb[selected].astype(float)).mean()
    original.thumbnail((294,518))
    view = Image.fromarray(raster); view.thumbnail((294,518))
    sheet.paste(original,(column*294,25))
    sheet.paste(view,(column*294,571))
    draw.text((column*294+5,5),f"Source {index}, {frame['timestampSeconds']:.1f}s",fill=(240,240,240))
    draw.text((column*294+5,551),'Fused room at same camera',fill=(240,240,240))
    projections.append({'viewIndex':index,'sourceTimestamp':frame['timestampSeconds'],
                        'rasterizedVertexPixels':len(selected),'imagePixels':width*height,
                        'meanAbsoluteRgbError':float(error)})
sheet.save(output/'source-and-fused-projections.png')
report = {'artifactIntegrity':'pass','sourceVideoHashes':metadata['sourcePackage'].get('sourceClips'),
          'vertexCount':len(points),'faceCount':faces,'recordedCameraProjections':projections,
          'scope':'CPU depth-tested vertices at recorded input cameras. This checks visible consistency, not held-out views, measured scale or physical-phone AR.',
          'physicalPhoneQualified':False,'unitsMeasured':False}
(output/'verification.json').write_text(json.dumps(report,indent=2,allow_nan=False))
print(json.dumps(report))
