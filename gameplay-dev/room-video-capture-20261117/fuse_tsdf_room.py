"""Integrate calibrated recorded depth surfaces into one colored TSDF surface."""
import argparse
import hashlib
import json
import os
import sys
import time
from pathlib import Path

os.environ.setdefault('OMP_NUM_THREADS','6')
APP = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(APP/'reconstruction/.fusion-runtime'))
sys.path.insert(0,str(APP/'reconstruction'))
import numpy as np
import open3d as o3d
import trimesh
from PIL import Image
from reconstruct import room_materials

def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream,'sha256').hexdigest()

parser=argparse.ArgumentParser()
parser.add_argument('--source',required=True)
parser.add_argument('--portable',required=True)
parser.add_argument('--output',required=True)
parser.add_argument('--voxel-factor',type=float,default=1.0)
args=parser.parse_args()
source,portable,output=map(lambda p:Path(p).resolve(),(args.source,args.portable,args.output))
if output.exists() or output.is_symlink():raise ValueError('Output must be new')
output.mkdir(parents=True)
metadata=json.loads((portable/'room-map.json').read_text())
frames,cameras=metadata['frames'],metadata['cameras']
voxel=metadata['fusion']['voxelEstimatedUnits']*args.voxel_factor
volume=o3d.pipelines.integration.ScalableTSDFVolume(voxel_length=voxel,sdf_trunc=voxel*4,
    color_type=o3d.pipelines.integration.TSDFVolumeColorType.RGB8,depth_sampling_stride=2)
started=time.monotonic()
for index,(frame,camera) in enumerate(zip(frames,cameras['views'])):
    with np.load(source/frame['numeric'],allow_pickle=False) as data:
        depth=data['depth_z'].astype(np.float32)
        mask=data['mask'].astype(bool)
    depth[~mask]=0
    color=np.asarray(Image.open(source/frame['image']).convert('RGB'))
    if color.shape[:2]!=depth.shape:raise ValueError('Mismatched RGB-D dimensions')
    rgbd=o3d.geometry.RGBDImage.create_from_color_and_depth(o3d.geometry.Image(color),
        o3d.geometry.Image(depth),depth_scale=1.0,depth_trunc=float(np.max(depth))*1.01,convert_rgb_to_intensity=False)
    k=np.asarray(camera['intrinsics']);h,w=depth.shape
    intrinsics=o3d.camera.PinholeCameraIntrinsic(w,h,k[0,0],k[1,1],k[0,2],k[1,2])
    volume.integrate(rgbd,intrinsics,np.linalg.inv(camera['cameraToWorldOpenCV']))
    if index%20==0:print(json.dumps({'stage':'integrating-surfaces','completedViews':index+1,'totalViews':len(frames)}),flush=True)
mesh=volume.extract_triangle_mesh()
mesh.remove_degenerate_triangles();mesh.remove_duplicated_triangles();mesh.remove_duplicated_vertices();mesh.remove_unreferenced_vertices()
mesh.transform(np.asarray(cameras['worldToGlb']))
vertices=np.asarray(mesh.vertices);faces=np.asarray(mesh.triangles)
colors=np.uint8(np.clip(np.asarray(mesh.vertex_colors),0,1)*255)
if not len(faces) or not np.isfinite(vertices).all():raise ValueError('Integrated mesh is invalid')
trimesh.Scene(trimesh.Trimesh(vertices=vertices,faces=faces,vertex_colors=colors,process=False)).export(output/'room-map.glb',tree_postprocessor=room_materials)
o3d.io.write_triangle_mesh(str(output/'room-map.ply'),mesh)
metadata['fusion']={'method':'Open3D scalable TSDF integration of every registered RGB-D view, 4-voxel truncation',
    'open3dVersion':o3d.__version__,'voxelEstimatedUnits':voxel,'sdfTruncationEstimatedUnits':voxel*4,
    'inputHighDetailGlbSha256':digest(portable/'room-map.glb'),'elapsedSeconds':round(time.monotonic()-started,2)}
metadata['vertexCount']=len(vertices);metadata['faceCount']=len(faces)
metadata['assets']={name:{'sha256':digest(output/name),'bytes':(output/name).stat().st_size} for name in ('room-map.glb','room-map.ply')}
(output/'room-map.json').write_text(json.dumps(metadata,indent=2,allow_nan=False))
print(json.dumps({'status':'complete','views':len(frames),'vertices':len(vertices),'faces':len(faces),'assets':metadata['assets'],'fusion':metadata['fusion']}),flush=True)
