"""Independent numeric inspection and CPU point projection of exported geometry."""
import json
from pathlib import Path
import numpy as np
from PIL import Image
import trimesh

root = Path(__file__).resolve().parent
reports = []
for name, width, height, focal in [('upstream-control',512,384,484.6),
                                   ('upstream-clip1-shared-camera',288,512,446.65)]:
    for kind in ('pointcloud', 'mesh'):
        scene = trimesh.load(root/name/('upstream-'+kind+'.glb'), force='scene', process=False)
        node = max(scene.graph.nodes_geometry, key=lambda n: len(scene.geometry[scene.graph[n][1]].vertices))
        transform, geometry_name = scene.graph[node]
        geometry = scene.geometry[geometry_name]
        vertices = trimesh.transform_points(geometry.vertices, transform)
        colors = geometry.colors if isinstance(geometry, trimesh.PointCloud) else geometry.visual.vertex_colors
        report = {'name': name, 'kind': kind, 'vertices': len(vertices),
                  'bounds': np.quantile(vertices,[.01,.99],axis=0).tolist()}
        if isinstance(geometry, trimesh.Trimesh):
            edges = np.linalg.norm(vertices[geometry.faces[:,0]]-vertices[geometry.faces[:,1]],axis=1)
            report['edgeLengthQuantiles'] = np.quantile(edges,[.5,.9,.99,1.]).tolist()
        # Original demo export puts the first OpenCV camera at diag(-1,-1,1).
        camera = vertices*np.array([-1,-1,1])
        good = np.isfinite(camera).all(axis=1)&(camera[:,2]>.01)
        camera, colors = camera[good], colors[good]
        u = np.rint(camera[:,0]/camera[:,2]*focal+width/2).astype(int)
        v = np.rint(camera[:,1]/camera[:,2]*focal+height/2).astype(int)
        inside = (u>=0)&(u<width)&(v>=0)&(v<height)
        u,v,camera,colors = u[inside],v[inside],camera[inside],colors[inside]
        ids = v*width+u
        order = np.lexsort((camera[:,2],ids))
        _, first = np.unique(ids[order],return_index=True)
        chosen = order[first]
        raster = np.full((height,width,3),(10,12,16),dtype=np.uint8)
        raster[v[chosen],u[chosen]] = colors[chosen,:3]
        Image.fromarray(raster).save(root/(name+'-'+kind+'-cpu.png'))
        report['projectedPixels'] = len(chosen)
        reports.append(report)
(root/'geometry-inspection.json').write_text(json.dumps(reports,indent=2))
print(json.dumps(reports,indent=2))
