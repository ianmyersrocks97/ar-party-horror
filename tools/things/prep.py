# One pass per model: pick piece, cut, shrink, map to a 2x2 view sheet, export FBX, render the depth + mask sheets.
# Sheet: TL front(+X) TR back(-X) BL side(-Y) BR top(+Z).  blender -b -P prep.py -- part parts [slug...]
import bpy,bmesh,sys,os,json
from mathutils import Matrix,Vector
R="C:/haunt-work/items"; names=json.load(open(R+"/names.json"))
a=sys.argv[sys.argv.index("--")+1:]; part,parts,only=int(a[0]),int(a[1]),a[2:]
rows=[]
for f in("table.txt","heads.txt"):
    for l in open(f"{R}/{f}"):
        if l[0] not in "#\n": k,ids,s,g,p=l.strip().split(";"); rows.append((k,s,g))
for l in open(R+"/gear.txt"): n,s,g,slot,p=l.strip().split(";"); rows.append(("gear",s,g))
rows=[r for r in rows if r[2] in only] if only else rows[part::parts]
for d in("fbx","depth","mask"): os.makedirs(f"{R}/{d}",exist_ok=True)
s=bpy.context.scene; s.render.engine="BLENDER_WORKBENCH"; s.render.film_transparent=True; s.render.resolution_x=s.render.resolution_y=512
sh=s.display.shading; sh.light="FLAT"; sh.color_type="VERTEX"; s.view_settings.view_transform="Raw"; s.display.render_aa="8"
VIEWS=((Vector((1,0,0)),0,1),(Vector((-1,0,0)),1,1),(Vector((0,-1,0)),0,0),(Vector((0,0,1)),1,0))

def islands(me,V):
    root=list(range(len(V))); seen={}
    def f(a):
        while root[a]!=a: root[a]=root[root[a]]; a=root[a]
        return a
    for a,p in enumerate(V):
        k=(round(p.x,4),round(p.y,4),round(p.z,4))
        if k in seen: root[f(a)]=f(seen[k])
        else: seen[k]=a
    for p in me.polygons:
        for v in p.vertices[1:]: root[f(v)]=f(p.vertices[0])
    G={}
    for a in range(len(V)): G.setdefault(f(a),[]).append(a)
    return [[g,[min(V[a][k] for a in g) for k in range(3)],[max(V[a][k] for a in g) for k in range(3)]] for g in G.values()]
def pieces(me,V):   # same grouping as parts.py, so the numbers on the picture sheets hold
    B=islands(me,V); ch=True
    while ch:
        ch=False
        for x in range(len(B)):
            for y in range(x+1,len(B)):
                (g,l,h),(g2,l2,h2)=B[x],B[y]; ov=1
                for k in range(3): ov*=max(0,min(h[k],h2[k])-max(l[k],l2[k]))
                vol=min((h[0]-l[0])*(h[1]-l[1])*(h[2]-l[2]),(h2[0]-l2[0])*(h2[1]-l2[1])*(h2[2]-l2[2]))
                if ov>.5*vol: B[x]=[g+g2,[min(a,b) for a,b in zip(l,l2)],[max(a,b) for a,b in zip(h,h2)]]; B.pop(y); ch=True; break
            if ch: break
    B.sort(key=lambda b:-len(b[0])); return [b for b in B if len(b[0])>40][:20]
def box(P): return Vector(min(p[i] for p in P) for i in range(3)),Vector(max(p[i] for p in P) for i in range(3))
def neck(me,lo,hi,f0,f1,flare=1.3):   # height of the foot of the neck
    def wide(z):
        ys=[]
        for e in me.edges:
            p,q=(me.vertices[i].co for i in e.vertices)
            if (p.z-z)*(q.z-z)<=0 and p.z!=q.z: ys.append((p+(q-p)*((z-p.z)/(q.z-p.z))).y)
        return max(ys)-min(ys) if len(ys)>5 else 9
    H=hi.z-lo.z; w,z=min((wide(lo.z+H*(f0+(f1-f0)*n/40)),lo.z+H*(f0+(f1-f0)*n/40)) for n in range(41))
    while z>lo.z+.02*H and wide(z)<flare*w: z-=.005*H   # down the neck until the shoulders begin
    return z
def cut(me,z,keepabove):
    bm=bmesh.new(); bm.from_mesh(me)
    r=bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,z),plane_no=(0,0,1),clear_inner=keepabove,clear_outer=not keepabove)
    bm.to_mesh(me); bm.free()
HEADED={501:(.45,.75),500:(.5,.8),516:(.5,.8),518:(.45,.75),505:(.7,.93),519:(.85,.99)}
SUNK={'head-05':.05,'head-18':.03,'head-48':.05,'head-54':.17}   # chins the profile cannot find, as a share of the height
info={}
for kind,src,g in rows:
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for m in list(bpy.data.meshes): bpy.data.meshes.remove(m)
    i,_,pc=src.partition(":"); i=int(i)
    bpy.ops.import_scene.gltf(filepath=f"C:/Users/ianmy/Downloads/{names[i]}.glb")
    ms=[o for o in bpy.data.objects if o.type=="MESH"]
    for o in bpy.data.objects: o.select_set(o.type=="MESH")
    bpy.context.view_layer.objects.active=ms[0]
    if len(ms)>1: bpy.ops.object.join()
    o=bpy.context.view_layer.objects.active; me=o.data; me.transform(o.matrix_world); o.parent=None; o.matrix_world=Matrix()
    if pc or i==502:
        V=[v.co.copy() for v in me.vertices]
        if i==502: lo,hi=box(V); keep={a for b in islands(me,V) if b[1][2]<lo.z+(hi.z-lo.z)*.88 for a in b[0]}
        elif pc=="s": keep=set(max(islands(me,V),key=lambda b:b[2][2]-b[1][2])[0])
        else:
            B=pieces(me,V); keep={a for n in ("0+1+2+3+4+5+6" if pc=="*" else pc).split("+") for a in B[int(n)][0]}
        bm=bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index not in keep],context="VERTS"); bm.to_mesh(me); bm.free()
    bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5); bm.to_mesh(me); bm.free()
    lo,hi=box([v.co for v in me.vertices]); m={}
    if kind=="head":
        up=neck(me,lo,hi,.12,.5); cut(me,neck(me,lo,hi,.12,.5,1.75),True); lo,hi=box([v.co for v in me.vertices])
        H=hi.z-lo.z; f=lambda z: max((v.co.x for v in me.vertices if abs(v.co.z-z)<.035*H and abs(v.co.y)<.09*H),default=-9)
        P=[(f(lo.z+H*n/60),lo.z+H*n/60) for n in range(1,46)]; F=P[0][0]; chin=lo.z+H*SUNK[g] if g in SUNK else next(z for x,z in P if x>F+.6*(max(P)[0]-F))
        cut(me,min(up,chin-.045*H),True); lo,hi=box([v.co for v in me.vertices])
        # the cut edge becomes a column that runs half a head down inside the clothes, never wider than three quarters of the head
        head=[v.co.y for v in me.vertices if abs(v.co.z-hi.z+.25*(hi.z-chin))<.06*H]; ring=[v for v in me.vertices if v.co.z<lo.z+1e-4]
        k=min(1,.75*(max(head)-min(head))/max(1e-4,max(v.co.y for v in ring)-min(v.co.y for v in ring))); y=sum(v.co.y for v in ring)/len(ring)
        for v in ring: v.co.z=chin-.5*(hi.z-chin); v.co.y=y+(v.co.y-y)*k
        w=.38*(max(head)-min(head)); front=max(v.co.x for v in me.vertices if abs(v.co.z-chin)<.05*H and abs(v.co.y)<.09*H)-.3*H
        for v in me.vertices:   # no shoulders left under the chin
            if v.co.z<chin+.09*H and v.co.x<front: v.co.y=min(max(v.co.y,y-.8*w),y+.8*w)
            if v.co.z<chin-.03*H: v.co.y=min(max(v.co.y,y-w),y+w); v.co.x=min(v.co.x,front)
        lo,hi=box([v.co for v in me.vertices])
    if kind=="wear" and i in HEADED:
        z=neck(me,lo,hi,*HEADED[i]); cut(me,z,False); lo,hi=box([v.co for v in me.vertices])
    n=len(me.polygons); want={"head":4200,"wear":5000}.get(kind,2600)
    if n>want:
        d=o.modifiers.new("d","DECIMATE"); d.ratio=want/n; bpy.ops.object.modifier_apply(modifier="d"); me=o.data
    c=(lo+hi)/2; me.transform(Matrix.Translation(-c)); size=max(hi-lo); me.transform(Matrix.Scale(1/size,4)); half=(hi-lo)/size/2
    S=1.06   # sheet covers this much around the unit model
    P=[v.co for v in me.vertices]
    if kind=="head":
        m["chin"]=(chin-c.z)/size
        nk=[p for p in P if p.z<-half.z+.03] or P; m["neck"]=[(min(p.x for p in nk)+max(p.x for p in nk))/2,(min(p.y for p in nk)+max(p.y for p in nk))/2,-half.z]
        up=[p for p in P if p.z>-half.z+.45*2*half.z and p.z<-half.z+.75*2*half.z]; m["eye"]=[max(p.x for p in up if abs(p.y)<.12),0,0]; m["w"]=max(p.y for p in up)-min(p.y for p in up); m["d"]=max(p.x for p in up)-min(p.x for p in up); m["xmid"]=(max(p.x for p in up)+min(p.x for p in up))/2
    if kind=="wear":
        tp=[p for p in P if p.z>half.z-.05 and abs(p.y)<.2]; m["neck"]=[(min(p.x for p in tp)+max(p.x for p in tp))/2,(min(p.y for p in tp)+max(p.y for p in tp))/2,half.z]; m["nw"]=max(p.y for p in tp)-min(p.y for p in tp)
    m["size"]=[round(2*x,4) for x in half]; m["kind"]=kind; info[g]=m
    # map every face to the picture that sees it best
    uv=(me.uv_layers.active or me.uv_layers.new(name="UVMap")).data
    for p in me.polygons:
        nx,ny,nz=p.normal; ax=(abs(nx)*(1.25 if nx>0 else 1),abs(ny),abs(nz)*{"wear":.25,"head":.7,"gear":.8}.get(kind,1)); k=ax.index(max(ax)); v=(0 if nx>0 else 1) if k==0 else 2 if k==1 else 3
        for li in p.loop_indices:
            q=me.vertices[me.loops[li].vertex_index].co
            u,w=((q.y,q.z),(-q.y,q.z),(q.x,q.z),(q.y,-q.x))[v]
            uv[li].uv=((VIEWS[v][1]+.5+u/S)/2,(VIEWS[v][2]+.5+w/S)/2)
    ca=me.color_attributes.new("c","FLOAT_COLOR","POINT"); me.color_attributes.active_color=ca; me.color_attributes.render_color_index=0
    cam=bpy.data.objects.new("c",bpy.data.cameras.new("c")); s.collection.objects.link(cam); s.camera=cam; cam.data.type="ORTHO"; cam.data.ortho_scale=S; cam.data.clip_end=9
    for vi,(d,_,_) in enumerate(VIEWS):
        t=[v.co.dot(d) for v in me.vertices]; t0,t1=min(t),max(t)
        for q,x in enumerate(t): y=.25+.75*(x-t0)/max(t1-t0,1e-4); ca.data[q].color=(y,y,y,1)
        cam.location=d*3
        cam.rotation_euler=(-d).to_track_quat("-Z","Y").to_euler() if vi<3 else Matrix(((0,1,0),(-1,0,0),(0,0,1))).to_4x4().inverted().to_euler()
        s.render.filepath=f"{R}/depth/{g}.{vi}.png"; bpy.ops.render.render(write_still=True)
    me.color_attributes.remove(ca); me.materials.clear()
    me.transform(Matrix.Rotation(-1.5707963,4,"Z"))   # face Blender -Y so Unity sees +Z
    for p in me.polygons: p.use_smooth=True
    try: me.set_sharp_from_angle(angle=.7)
    except Exception as e: print("sharp",e)
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); o.name=g
    bpy.ops.export_scene.fbx(filepath=f"{R}/fbx/{g}.fbx",use_selection=True,object_types={"MESH"},bake_space_transform=True,add_leaf_bones=False,bake_anim=False,mesh_smooth_type="OFF",apply_scale_options="FBX_SCALE_ALL")
f=f"{R}/prep{part if not only else 'x'}.json"; json.dump(info,open(f,"w")); print("PREPDONE",len(info))
