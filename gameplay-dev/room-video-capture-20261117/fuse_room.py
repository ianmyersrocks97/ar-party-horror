"""Fuse duplicate surface observations at approximately one image-pixel scale."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import trimesh

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP / 'reconstruction'))
from reconstruct import room_materials


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


parser = argparse.ArgumentParser()
parser.add_argument('--source', required=True)
parser.add_argument('--output', required=True)
args = parser.parse_args()
source, output = Path(args.source).resolve(), Path(args.output).resolve()
if output.exists() or output.is_symlink():
    raise ValueError('Portable output must be a new directory')
result = json.loads((source / 'result.json').read_text())
frames = json.loads((source / 'frames.json').read_text())
cameras = json.loads((source / 'cameras.json').read_text())
package = json.loads((source / 'room-package.json').read_text())
output.mkdir(parents=True)
depths = []
for frame in frames:
    with np.load(source / frame['numeric'], allow_pickle=False) as data:
        z, mask = data['depth_z'][::6, ::6], data['mask'][::6, ::6].astype(bool)
        depths.extend(z[mask].tolist())
median_depth = float(np.median(depths))
focal = float(np.median([v['intrinsics'][0][0] for v in cameras['views']]))
voxel = median_depth / focal * 1.25
print(json.dumps({'stage': 'loading-supported-surfaces', 'voxelEstimatedUnits': voxel}), flush=True)
scene = trimesh.load_scene(source / 'scene.glb', process=False)
meshes = []
for node in scene.graph.nodes_geometry:
    transform, name = scene.graph[node]
    geometry = scene.geometry[name]
    colors = geometry.visual.vertex_colors if hasattr(geometry.visual, 'vertex_colors') else geometry.visual.vertex_attributes['color']
    colors = np.asarray(colors)
    if colors.max() <= 1:
        colors = colors * 255
    meshes.append(trimesh.Trimesh(vertices=trimesh.transform_points(geometry.vertices, transform),
                                 faces=geometry.faces, vertex_colors=np.uint8(colors), process=False))
combined = trimesh.util.concatenate(meshes)
raw_vertices, raw_faces = len(combined.vertices), len(combined.faces)
cells = np.rint(combined.vertices / voxel).astype(np.int32)
print(json.dumps({'stage': 'fusing-surface-observations', 'inputVertices': raw_vertices, 'inputFaces': raw_faces}), flush=True)
_, inverse = np.unique(cells, axis=0, return_inverse=True)
counts = np.bincount(inverse)
vertices = np.column_stack([np.bincount(inverse, weights=combined.vertices[:, axis])/counts for axis in range(3)])
colors = np.column_stack([np.bincount(inverse, weights=combined.visual.vertex_colors[:, axis])/counts for axis in range(4)])
faces = inverse[combined.faces]
good = (faces[:, 0] != faces[:, 1]) & (faces[:, 0] != faces[:, 2]) & (faces[:, 1] != faces[:, 2])
fused = trimesh.Trimesh(vertices=vertices, faces=faces[good], vertex_colors=np.uint8(colors), process=False)
fused.update_faces(fused.unique_faces())
fused.remove_unreferenced_vertices()
if not len(fused.faces) or not np.isfinite(fused.vertices).all():
    raise ValueError('Fused geometry is invalid')
trimesh.Scene(fused).export(output / 'room-map.glb', tree_postprocessor=room_materials)
trimesh.PointCloud(vertices=fused.vertices, colors=fused.visual.vertex_colors).export(output / 'room-points.ply')
calibration = [c for batch in result['batches'] for c in batch['calibration']]
metadata = {'sourceSetId': result['setId'], 'sourceRevision': result['revision'], 'jobId': result['jobId'],
            'backend': result['backend'], 'sourceFramesDecoded': result['sourceFramesDecoded'],
            'cameraCandidates': result['cameraCandidates'], 'registeredViews': result['sfmRegisteredViews'],
            'meanCameraReprojectionErrorPixels': result['sfmMeanReprojectionErrorPixels'],
            'cameraSource': 'COLMAP image correspondences; learned depth is calibrated to triangulated landmarks',
            'medianSparseDepthAnchorResidual': float(np.median([c['medianRelativeAnchorResidual'] for c in calibration])),
            'sourcePackage': package, 'sourceResultSha256': digest(source/'result.json'),
            'frames': frames, 'cameras': cameras, 'unitsMeasured': False, 'physicalPhoneQualified': False,
            'collisionQualified': False, 'occlusionQualified': False, 'roomQualityAccepted': False,
            'fusion': {'method': 'Average same-voxel observations; remove degenerate and duplicate faces; leave unobserved holes open',
                       'voxelEstimatedUnits': voxel, 'imagePixelFactor': 1.25,
                       'inputVertices': raw_vertices, 'inputFaces': raw_faces},
            'vertexCount': len(fused.vertices), 'faceCount': len(fused.faces),
            'assets': {name: {'sha256': digest(output / name), 'bytes': (output / name).stat().st_size}
                       for name in ('room-map.glb', 'room-points.ply')}}
(output / 'room-map.json').write_text(json.dumps(metadata, indent=2, allow_nan=False), encoding='utf-8')
print(json.dumps({k:v for k,v in metadata.items() if k not in ('sourcePackage','frames','cameras')}), flush=True)
