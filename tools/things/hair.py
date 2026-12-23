# Hair in card units: temple width 1, eyes at the origin, face to Blender -Y, up Z. hair-<n>.fbx + hair-<n>-skin.png (grey, alpha)
import bpy,sys,os,glob,json
import numpy as np
from mathutils import Vector,Matrix
W="C:/haunt-work/char-visuals-1223/";OUT=W+"new/";os.makedirs(OUT,exist_ok=True)
V=[];body=set();g=None
for l in open(W+"mh/base.obj"):
    if l[:2]=="v ":V.append([float(x) for x in l.split()[1:4]])
    elif l[:2]=="g ":g=l.split()[1]
    elif l[:2]=="f " and g=="body":body|={int(q.split("/")[0])-1 for q in l.split()[1:]}
V=np.array(V);sk=json.load(open(W+"mh/default.mhskel"));H=V[sorted(body)]
eye=(V[sk["joints"]["eye.L____head"]].mean(0)+V[sk["joints"]["eye.R____head"]].mean(0))/2
top=H[:,1].max();chin=V[sk["joints"]["jaw____tail"]].mean(0)[1];T=top-chin
b=H[(H[:,1]>eye[1]+.04*T)&(H[:,1]<eye[1]+.18*T)&(abs(H[:,0])<1.2)]
w=np.ptp(b[:,0]);zf=H[(abs(H[:,1]-eye[1])<.05*T)&(abs(H[:,0])<1.2)][:,2].max();zb=b[:,2].min();mz=(zf+zb)/2
ref=dict(crown=(top-eye[1])/w,depth=(zf-zb)/w);print("REF",w,ref,"chin",(chin-eye[1])/w)
card=lambda P:np.stack([P[:,0]/w,-(P[:,2]-mz)/w,(P[:,1]-eye[1])/w],1)
NAMES=["afro01","short04","short01","short02","short03","bob01","bob02","ponytail01","braid01","long01"]
for o in list(bpy.data.objects):bpy.data.objects.remove(o)
def save(o,n):
    bpy.ops.object.select_all(action="DESELECT");o.select_set(True);bpy.context.view_layer.objects.active=o;o.name=n
    for p in o.data.polygons:p.use_smooth=True
    o.data.materials.clear()
    bpy.ops.export_scene.fbx(filepath=OUT+n+".fbx",use_selection=True,object_types={"MESH"},bake_space_transform=True,add_leaf_bones=False,bake_anim=False,mesh_smooth_type="OFF",apply_scale_options="FBX_SCALE_ALL")
bounds={}
for n in NAMES:
    d=W+f"mh/sys/hair/{n}/";S={};R=[];on=False
    for l in open(d+n+".mhclo"):
        p=l.split()
        if not p or p[0][0]=="#":continue
        if p[0] in("x_scale","y_scale","z_scale"):S[p[0][0]]=abs(V[int(p[1])]["xyz".index(p[0][0])]-V[int(p[2])]["xyz".index(p[0][0])])/float(p[3])
        elif p[0]=="verts":on=True
        elif on and p[0].lstrip("-").isdigit():
            if len(p)==1:R.append(V[int(p[0])])
            elif len(p)>=9:
                a=[int(x) for x in p[:3]];c=[float(x) for x in p[3:6]];o=np.array([float(x) for x in p[6:9]])*[S.get("x",1),S.get("y",1),S.get("z",1)];R.append(V[a[0]]*c[0]+V[a[1]]*c[1]+V[a[2]]*c[2]+o)
        elif on and p[0] in("weights","delete_verts"):on=False
    bpy.ops.wm.obj_import(filepath=d+n+".obj",forward_axis="NEGATIVE_Z",up_axis="Y");o=bpy.context.selected_objects[0];me=o.data;o.matrix_world=Matrix()
    assert len(R)==len(me.vertices),(n,len(R),len(me.vertices))
    P=card(np.array(R))
    me.vertices.foreach_set("co",P.ravel());me.update()
    if n=="long01":pass
    nm="hair-"+n;save(o,nm);bounds[nm]=[P.min(0).tolist(),P.max(0).tolist()];o.hide_render=True
    im=bpy.data.images.load(glob.glob(d+"*diffuse.png")[0]);im.filepath_raw=OUT+nm+"-raw.png";im.file_format="PNG";
    import shutil;shutil.copy(glob.glob(d+"*diffuse.png")[0],OUT+nm+"-raw.png")
hd=card(V);json.dump(dict(ref=ref,bounds=bounds),open(W+"hairref.json","w"))
