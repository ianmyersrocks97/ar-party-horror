# Tripo GLB (untextured) -> game FBX: welded, smoothed, metres, feet at 0, facing -Y, creases + eyes in vertex colour.
# blender -b -P prep.py -- <out fbx dir> <front png dir> [key ...]
import bpy,sys,os,json,math,bmesh
from mathutils import Vector,Matrix
OUT,PNG,*only=sys.argv[sys.argv.index("--")+1:]
D="C:/Users/ianmy/Downloads/"; HERE=os.path.dirname(os.path.abspath(__file__))
CFG=json.load(open(HERE+"/monsters.json")); EYES=json.load(open(HERE+"/eyes.json")) if os.path.exists(HERE+"/eyes.json") else {}
def load(n):
    before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=D+n+".glb"); new=[o for o in bpy.data.objects if o not in before]
    m=[o for o in new if o.type=='MESH']; bpy.ops.object.select_all(action='DESELECT')
    for o in m: o.select_set(True)
    bpy.context.view_layer.objects.active=m[0]; bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    if len(m)>1: bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    for o in new:
        if o.name in bpy.data.objects and o!=m[0] and o.type!='MESH': bpy.data.objects.remove(o)
    m[0].data.materials.clear(); return m[0]
def cut(o,test):
    b=bmesh.new(); b.from_mesh(o.data); bmesh.ops.delete(b,geom=[v for v in b.verts if test(v.co)],context='VERTS'); b.to_mesh(o.data); b.free()
def join(a,*r):
    bpy.ops.object.select_all(action='DESELECT')
    for o in (a,*r): o.select_set(True)
    bpy.context.view_layer.objects.active=a; bpy.ops.object.join(); return a
def bounds(o): 
    c=[v.co for v in o.data.vertices]; return Vector(min(v[i] for v in c) for i in range(3)),Vector(max(v[i] for v in c) for i in range(3))
def minotaur():
    b=load("werewolf 3d model (1)"); lo,hi=bounds(b); H=hi.z-lo.z
    top=[v.co for v in b.data.vertices if v.co.z>lo.z+H*.86]; c=sum(top,Vector())/len(top)
    cut(b,lambda v:v.z>lo.z+H*.80 and abs(v.y-c.y)<H*.16)
    h=load("red demon 3d model"); l2,h2=bounds(h); K=h2.z-l2.z; m=(l2.y+h2.y)/2
    cut(h,lambda v:v.z<l2.z+K*.60 or abs(v.y-m)>K*.222 or v.x<(l2.x+h2.x)/2-K*.10); l2,h2=bounds(h)
    s=H*.56/(h2.z-l2.z); mid=(l2+h2)/2
    h.data.transform(Matrix.Translation((c.x+H*.05,c.y,lo.z+H*1.0))@Matrix.Scale(s,4)@Matrix.Translation(-mid)); return join(b,h)
def cerberus():
    b=load("hellhound 3d model"); lo,hi=bounds(b); S=hi-lo
    inhead=lambda v:v.x>lo.x+S.x*.66 and v.z>lo.z+S.z*.45
    P=Vector((lo.x+S.x*.60,(lo.y+hi.y)/2,lo.z+S.z*.7)); extra=[]
    for a in(-42,42):
        c=b.copy(); c.data=b.data.copy(); bpy.context.collection.objects.link(c); cut(c,lambda v:not inhead(v))
        c.data.transform(Matrix.Translation(P+Vector((-S.x*.03,math.copysign(S.y*.10,a),-S.z*.03)))@Matrix.Rotation(math.radians(a),4,'Z')@Matrix.Scale(.92,4)@Matrix.Translation(-P)); extra.append(c)
    return join(b,*extra)
def hanged():
    r=load("hanged ghost 3d model"); lo,hi=bounds(r); H=hi.z-lo.z; cut(r,lambda v:v.z<lo.z+H*.47 or v.z<lo.z+H*.66 and abs(v.y-(lo.y+hi.y)/2)>H*.06 or (v.z<lo.z+H*.60 and abs(v.y-(lo.y+hi.y)/2)<H*.085))
    g=load("ghost girl 3d model"); a,b=bounds(g); c=[v.co for v in g.data.vertices if v.co.z>b.z-(b.z-a.z)*.12]; m=sum(c,Vector())/len(c)
    t=[v.co for v in r.data.vertices if v.co.z<lo.z+H*.7]; q=sum(t,Vector())/len(t)
    g.data.transform(Matrix.Translation((q.x,q.y,lo.z+H*.60))@Matrix.Rotation(math.radians(14),4,'X')@Matrix.Scale(H*.85/(b.z-a.z),4)@Matrix.Translation((-m.x,-m.y,-b.z))); return join(r,g)
def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
for key,(src,height,skin) in CFG.items():
    if only and key not in only: continue
    clear(); o={"minotaur":minotaur,"cerberus":cerberus,"hanged":hanged}[key]() if src=="*" else load(src)
    o.data.transform(Matrix.Rotation(-math.pi/2,4,'Z')); lo,hi=bounds(o); s=height/(hi.z-lo.z)
    o.data.transform(Matrix.Scale(s,4)@Matrix.Translation(-Vector(((lo.x+hi.x)/2,(lo.y+hi.y)/2,lo.z))))
    b=bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b,verts=b.verts,dist=height*.0004); bmesh.ops.recalc_face_normals(b,faces=b.faces)
    for f in b.faces: f.smooth=True
    for e in b.edges:
        if len(e.link_faces)==2 and e.calc_face_angle(0)>math.radians(70): e.smooth=False
    b.to_mesh(o.data); b.free(); o.name=o.data.name=key
    # front view for picking eyes
    lo,hi=bounds(o); R=max(hi.x-lo.x,hi.z-lo.z)*1.04
    if PNG!="-":
        cam=bpy.data.objects.new("c",bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera=cam; cam.data.type='ORTHO'; cam.data.ortho_scale=R
        cam.location=(0,-20,(lo.z+hi.z)/2); cam.rotation_euler=(math.pi/2,0,0); sc.render.engine='BLENDER_WORKBENCH'; sc.display.shading.show_cavity=True
        sc.render.resolution_x=sc.render.resolution_y=700; sc.render.filepath=f"{PNG}/{key}.png"; bpy.ops.render.render(write_still=True); bpy.data.objects.remove(cam)
    # creases
    ca=o.data.color_attributes.new("Col",'FLOAT_COLOR','POINT'); o.data.color_attributes.active_color=ca
    sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=48
    if not sc.world: sc.world=bpy.data.worlds.new("w")
    sc.world.light_settings.distance=height*.12
    m=bpy.data.materials.new("m"); o.data.materials.append(m); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    bpy.ops.object.bake(type='AO',target='VERTEX_COLORS')
    b=bmesh.new(); b.from_mesh(o.data); L=b.verts.layers.float_color["Col"]; b.normal_update()
    for v in b.verts:
        n=[e.other_vert(v) for e in v.link_edges]; k=sum((x.co-v.co).normalized().dot(v.normal) for x in n)/max(1,len(n)); ao=v[L][0]
        v[L]=(ao,max(0,min(1,.5-k)),0,1)
    b.to_mesh(o.data); b.free()
    # eyes: [px,py,r] on the 700px front picture, dropped onto the surface
    for px,py,r in EYES.get(key,[]):
        x=(px/700-.5)*R; z=(lo.z+hi.z)/2+(.5-py/700)*R; hit,at,nrm,_=o.ray_cast(Vector((x,-20,z)),Vector((0,1,0)))
        if not hit: print("EYE_MISS",key,px,py); continue
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10,ring_count=6,radius=r/700*R,location=at+Vector((0,r/700*R*.45,0))); e=bpy.context.object
        for p in e.data.polygons: p.use_smooth=True
        c2=e.data.color_attributes.new("Col",'FLOAT_COLOR','POINT')
        for d in c2.data: d.color=(1,.5,1,1)
        e.data.materials.append(m); join(o,e)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.export_scene.fbx(filepath=f"{OUT}/{key}.fbx",use_selection=True,object_types={'MESH'},apply_unit_scale=True,bake_space_transform=True,axis_forward='-Z',axis_up='Y',mesh_smooth_type='OFF',colors_type='LINEAR',bake_anim=False,add_leaf_bones=False)
    print("DONE",key,len(o.data.vertices),"verts",tuple(round(x,2) for x in hi-lo),skin)
