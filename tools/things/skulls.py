# Three heads were sculpted without a top (two heart-shaped, one sawn flat): give them a round skull in their own forehead colour.
import bpy,bmesh,json,numpy as np,math
M=json.load(open("C:/haunt-work/items/metrics.json"))
for g in("head-08","head-32","head-52"):
    for o in list(bpy.data.objects):bpy.data.objects.remove(o)
    bpy.ops.import_scene.fbx(filepath=f"C:/haunt-work/items/fbx/{g}.fbx");o=[o for o in bpy.data.objects if o.type=="MESH"][0];me=o.data;me.transform(o.matrix_world);o.parent=None;o.matrix_world.identity();m=M[g];w=m["w"]
    V=np.array([v.co for v in me.vertices]);ez=m["eye"];top=V[:,2].max()
    lv=ez+(.22 if g!="head-52" else .26)*w;b=V[abs(V[:,2]-lv)<.05*w];yf,yb=np.percentile(b[:,1],2),b[:,1].max();rx=np.percentile(abs(b[:,0]),97)
    cy,ry=(yf+yb)/2,(yb-yf)/2;H=(.40 if g!="head-52" else .30)*w;up=max(top-lv+.03*w,H) if g!="head-52" else H
    # forehead colour: the front picture just above the brows
    uvl=me.uv_layers[0].data;best=min(me.loops,key=lambda l:(V[l.vertex_index][0])**2+(V[l.vertex_index][2]-(ez+.2*w))**2+(0 if V[l.vertex_index][1]<0 else 9));uv0=tuple(uvl[best.index].uv)
    bm=bmesh.new();bm.from_mesh(me);ul=bm.loops.layers.uv.active;n=28;rs=[]
    for k in range(9):
        a=math.radians(-14+104*k/8);rs.append([bm.verts.new((math.cos(t)*rx*1.0*math.cos(a),cy+math.sin(t)*ry*1.02*math.cos(a),lv+up*math.sin(a))) for t in np.linspace(0,2*math.pi,n+1)[:-1]] if k<8 else [bm.verts.new((0,cy,lv+up))])
    F=[]
    for p,q in zip(rs,rs[1:]):
        for i in range(n):F.append(bm.faces.new((p[i],p[(i+1)%n],q[(i+1)%n],q[i]) if len(q)>1 else (p[i],p[(i+1)%n],q[0])))
    for f in F:
        for l in f.loops:l[ul].uv=(uv0[0]+l.vert.co.x*.01,uv0[1]+l.vert.co.z*.005)
    if g=="head-52":pass
    bm.to_mesh(me);bm.free()
    for p in me.polygons:p.use_smooth=True
    me.materials.clear();o.name=g;bpy.ops.object.select_all(action="DESELECT");o.select_set(True)
    bpy.ops.export_scene.fbx(filepath=f"C:/haunt-work/char-visuals-1223/new/{g}.fbx",use_selection=True,object_types={"MESH"},bake_space_transform=True,add_leaf_bones=False,bake_anim=False,mesh_smooth_type="OFF",apply_scale_options="FBX_SCALE_ALL");print("SKULL",g,uv0)
