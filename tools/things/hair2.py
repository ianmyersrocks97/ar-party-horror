# Two styles MakeHuman does not have: Ian's own uncut hair opened over the face, and a mohawk. Same units as hair.py.
import bpy,bmesh,math,random,numpy as np
OUT="C:/haunt-work/char-visuals-1223/new/"
def clear():
    for o in list(bpy.data.objects):bpy.data.objects.remove(o)
def save(o,n):
    bpy.ops.object.select_all(action="DESELECT");o.select_set(True);bpy.context.view_layer.objects.active=o;o.name=n;o.data.materials.clear()
    for p in o.data.polygons:p.use_smooth=True
    bpy.ops.export_scene.fbx(filepath=OUT+n+".fbx",use_selection=True,object_types={"MESH"},bake_space_transform=True,add_leaf_bones=False,bake_anim=False,mesh_smooth_type="OFF",apply_scale_options="FBX_SCALE_ALL")
clear();bpy.ops.import_scene.gltf(filepath="C:/Users/ianmy/Downloads/uncut hair bundle 3d model.glb");o=[o for o in bpy.data.objects if o.type=="MESH"][0]
me=o.data;me.transform(o.matrix_world);o.parent=None;o.matrix_world.identity();print("N",len(me.vertices))
bm=bmesh.new();bm.from_mesh(me);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5);bm.to_mesh(me);bm.free()
if len(me.polygons)>9000:
    m=o.modifiers.new("d","DECIMATE");m.ratio=9000/len(me.polygons);bpy.ops.object.select_all(action="DESELECT");o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier="d")
V=np.array([v.co for v in me.vertices]);lo,hi=V.min(0),V.max(0);s=1.62/(hi[0]-lo[0]);V=(V-[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,hi[2]])*s+[0,.06,.93];print(V.min(0),V.max(0))
me.vertices.foreach_set("co",V.ravel());me.update()
bm=bmesh.new();bm.from_mesh(me);bm.verts.ensure_lookup_table()
face=lambda c:c.y<-.12 and (abs(c.x)<.42 and c.z<.42-.55*c.x**2 or abs(c.x)<.42+.12*min(1,max(0,-c.z)) and c.z<0)
bmesh.ops.delete(bm,geom=[v for v in bm.verts if face(v.co)],context="VERTS");bm.to_mesh(me);bm.free();print("LOCS",len(me.vertices));save(o,"hair-locs")
# mohawk: three rows of leaning blades along the skull
clear();random.seed(3);bm=bmesh.new();uv=bm.loops.layers.uv.new("UVMap")
for i in range(46):
    t=math.radians(38+i*152/45);base=np.array([0,-.60*math.cos(t),.12+.63*math.sin(t)]);out=np.array([0,-math.cos(t),math.sin(t)])*1.0
    for k in(-1,0,1):
        h=(.46+.10*math.sin(i*2.1))*(1-.35*abs(i/45-.45))*(1 if k==0 else .8);lean=np.array([k*.05+random.uniform(-.03,.03),.12+random.uniform(-.04,.04),0]);tip=base+out*h+lean;b=base-out*.10+np.array([k*.055,0,0]);tan=np.array([0,out[2],-out[1]])*.05
        a=[b-tan+[-.045,0,0],b+tan+[-.045,0,0],b+tan+[.045,0,0],b-tan+[.045,0,0]];q=[bm.verts.new(p) for p in a];m_=[bm.verts.new((np.array(p)*.42+(tip)*.58)+(np.array(p)-b)*.35) for p in a];T=bm.verts.new(tip)
        for j in range(4):
            for f,z in((bm.faces.new((q[j],q[(j+1)%4],m_[(j+1)%4],m_[j])),(0,0,.6,.6)),(bm.faces.new((m_[j],m_[(j+1)%4],T)),(.6,.6,1))):
                for l,(u,v) in zip(f.loops,zip((.1,.9,.9,.1) if len(z)==4 else(.1,.9,.5),z)):l[uv].uv=(u,v)
me=bpy.data.meshes.new("m");bm.to_mesh(me);o=bpy.data.objects.new("m",me);bpy.context.collection.objects.link(o);save(o,"hair-mohawk");print("MOHAWK",len(me.vertices))
