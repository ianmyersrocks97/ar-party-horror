# Poses the CC0 MakeHuman arm: hand-<pose>.fbx + arm-l/arm-r, all in one skin picture. blender -b -P hand.py -- [preview]
import bpy,json,math,sys,os
import numpy as np
from mathutils import Matrix,Vector
W="C:/haunt-work/char-visuals-1223/";OUT=W+"new/";os.makedirs(OUT,exist_ok=True)
V=[];T=[];F=[];grp=None
for l in open(W+"mh/base.obj"):
    p=l.split()
    if not p:continue
    if p[0]=="v":V.append([float(x) for x in p[1:4]])
    elif p[0]=="vt":T.append([float(x) for x in p[1:3]])
    elif p[0]=="g":grp=p[1]
    elif p[0]=="f" and grp=="body":F.append([tuple(int(x)-1 for x in q.split("/")[:2]) for q in p[1:]])
V=np.array(V);T=np.array(T)
sk=json.load(open(W+"mh/default.mhskel"));wt=json.load(open(W+"mh/default_weights.mhw"))["weights"]
J=lambda n:V[sk["joints"][n]].mean(0)
B=sk["bones"];hd=lambda b:J(B[b]["head"]);tl=lambda b:J(B[b]["tail"])
arm=[b for b in B if b.endswith(".R") and any(b.startswith(x) for x in("lowerarm","wrist","finger","metacarpal","upperarm"))]
order=[]
def add(b):
    if b in order:return
    if B[b]["parent"] in arm:add(B[b]["parent"])
    order.append(b)
for b in arm:add(b)
Wm=np.zeros((len(V),len(order)))
for k,b in enumerate(order):
    for i,x in wt[b]:Wm[i,k]=x
own=Wm.sum(1)
unit=lambda v:v/np.linalg.norm(v)
wr=hd("wrist.R");mid=hd("finger3-1.R");U=unit(mid-wr);ac=hd("finger2-1.R")-hd("finger5-1.R");N=unit(np.cross(U,ac));S=np.cross(N,U)   # S toward the thumb
# palm side: the thumb tip lies on the palm side of the hand plane
if np.dot(tl("finger1-3.R")-wr,N)<0:N=-N;
S=unit(ac-np.dot(ac,U)*U);N=unit(np.cross(U,S)) if np.dot(np.cross(U,S),tl("finger1-3.R")-wr)>0 else unit(np.cross(S,U))
print("hand size",np.linalg.norm(tl("finger3-3.R")-wr),"handed",np.dot(np.cross(S,U),N))
def rot(ax,deg):return np.array(Matrix.Rotation(math.radians(deg),3,Vector(ax)))
hl=np.linalg.norm(tl("finger3-3.R")-wr)
# finger: (curl1,curl2,curl3,spread toward thumb)  thumb: (flex across palm, opposition(lift out of palm), curl2, curl3)
O=(0,4,3,0)
def C(s):return (78,98,62,s)
Ci,Cm,Cr,Cp=C(-5),C(0),C(6),C(12)     # curled fingers lie side by side instead of meeting in the palm
TH=(30,46,42,38,-18)
POSE={
 "fist":  dict(t=TH,i=Ci,m=Cm,r=Cr,p=Cp,touch=("3-2",.9)),
 "grip":  dict(t=TH,i=(50,76,45,-4),m=(54,78,45,0),r=(58,78,45,5),p=(60,78,45,10),touch=("2-2",.75)),
 "peace": dict(t=(42,40,48,40,-10),i=(-4,3,2,9),m=(-4,3,2,-9),r=Cr,p=Cp,touch=("4-2",.7)),
 "finger":dict(t=TH,i=Ci,m=(-3,3,2,0),r=Cr,p=Cp,touch=("2-2",.9)),
 "thumb": dict(t=(-22,-14,-8,-12,0),i=Ci,m=Cm,r=Cr,p=Cp),
 "ok":    dict(t=(24,38,22,28,-15),i=(48,58,34,-3),m=(14,16,10,-1),r=(4,10,8,-5),p=(-4,6,6,-13),touch=("2-3",.55)),
 "rock":  dict(t=(42,40,48,40,-10),i=(-4,3,2,3),m=Cm,r=Cr,p=(-4,3,2,-6),touch=("3-2",.8)),
 "ily":   dict(t=(-34,2,-6,-8,0),i=(-4,3,2,3),m=Cm,r=Cr,p=(-4,3,2,-6)),
 "shaka": dict(t=(-34,2,-6,-8,0),i=Ci,m=Cm,r=Cr,p=(-2,3,2,-22)),
}
def pose(P,bones=False):
    M={}
    for b in order:
        par=B[b]["parent"];Mp=M.get(par,(np.eye(3),np.zeros(3)))
        R=np.eye(3)
        if b.startswith("finger"):
            f,j=int(b[6]),int(b[8])
            if f==1:
                a,o,c2,c3,tw=P["t"];d=unit(tl(b)-hd(b))
                if j==1:R=rot(N,0)@rot(U,-o*hand)@rot(N,a*hand)@rot(d,tw*hand)
                else:
                    ax=unit(np.cross(d,unit(np.cross(d,np.cross(N,d)*0+S+N*0.9))))   # thumb bends toward the palm and fingers
                    ax=unit(np.cross(d,unit(-S+0.55*N)));R=rot(ax,(c2,c3)[j-2])
            else:
                c=P["_imrp"[f-1]];d=unit(tl(b)-hd(b));ax=unit(np.cross(d,N))
                R=rot(ax,c[j-1])
                if j==1:R=rot(N,-c[3]*hand)@R
        h=hd(b);Rw=Mp[0]@R;M[b]=(Rw,Mp[0]@h+Mp[1]-Rw@h)
    if bones:return M
    X=np.zeros_like(V)
    for k,b in enumerate(order):X+=Wm[:,k:k+1]*(V@M[b][0].T+M[b][1])
    X[own>0]/=own[own>0][:,None];return X
hand=np.sign(np.dot(np.cross(S,U),N))
def settle(P):
    if "touch" not in P:return
    f,r=P["touch"];M=pose(P,True);at=lambda M,b,p:M[b][0]@p+M[b][1]
    fb="finger"+f+".R";bone=(hd(fb)+tl(fb))/2;q=at(M,fb,bone);out=M[fb][0]@(-N if f!="2-3" else N*1.0);goal=q+out*(.105 if f!="2-3" else .06)*hl*(-1 if f!="2-3" else 1)
    if f!="2-3":goal=q+unit(q-wr-(q-wr)@U*U-(q-wr)@S*S)*.10*hl
    rng=np.random.default_rng(1);x0=np.array(P["t"],float)
    def cost(x):
        m=pose(dict(P,t=x),True);tip=at(m,"finger1-3.R",hd("finger1-3.R")*.35+tl("finger1-3.R")*.65);return np.linalg.norm(tip-goal)/hl+.0012*np.abs(x-x0).mean()
    x=x0;c=cost(x);sg=14
    for i in range(700):
        y=x+rng.normal(0,sg,5);y=np.clip(y,[-10,0,0,0,-45],[75,85,75,70,20]);k=cost(y)
        if k<c:x,c=y,k
        if i%120==119:sg*=.6
    P["t"]=tuple(x);print("thumb",f,np.round(x),round(c,3))
el=hd("lowerarm01.R");keepH=[f for f in F if all(own[v]>.95 and np.dot(V[v]-wr,unit(wr-el))>-np.linalg.norm(wr-el)*.93 for v,_ in f)]
used=[t for f in keepH for _,t in f];tl0=T[used].min(0)-.004;th0=T[used].max(0)+.004;print("uv",tl0,th0)
def mesh(name,X,faces,uvbox=(tl0,th0)):
    ids=sorted({v for f in faces for v,_ in f});ix={v:i for i,v in enumerate(ids)}
    me=bpy.data.meshes.new(name);me.from_pydata([tuple(X[v]) for v in ids],[],[[ix[v] for v,_ in f] for f in faces]);uv=me.uv_layers.new(name="UVMap").data;k=0
    for f in faces:
        for _,t in f:uv[k].uv=(T[t]-uvbox[0])/(uvbox[1]-uvbox[0]);k+=1
    for p in me.polygons:p.use_smooth=True
    o=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(o);return o
for o in list(bpy.data.objects):bpy.data.objects.remove(o)
objs={}
for n,P in POSE.items():
    settle(P)
    X=(pose(P)-wr)/hl;X=np.stack([X@S,X@N,X@U],1)   # x to the thumb, y out of the palm, z to the fingertips; hand length 1
    X[:,1]*=-1                                        # Blender front is -Y: palm faces the lens
    low=X[:,2]<-.3;X[low,2]=-.3+(X[low,2]+.3)*1.55       # a long forearm: its end always leaves the picture
    if np.linalg.det(np.stack([S,-N,U]))<0:print("mirrored!",n)
    objs[n]=mesh("hand-"+n,X,keepH)
def save(o,n):
    bpy.ops.object.select_all(action="DESELECT");o.select_set(True);bpy.context.view_layer.objects.active=o;o.name=n
    bpy.ops.export_scene.fbx(filepath=OUT+n+".fbx",use_selection=True,object_types={"MESH"},bake_space_transform=True,add_leaf_bones=False,bake_anim=False,mesh_smooth_type="OFF",apply_scale_options="FBX_SCALE_ALL")
for n,o in objs.items():save(o,"hand-"+n);print("HAND",n,len(o.data.vertices))
# bare arm: shoulder joint at the origin, hanging straight down, card units; the elbow leaves the picture
sh_=hd("upperarm01.R");D=unit(el-sh_);side=unit(np.cross(N,D));fr=np.cross(D,side)
kA=[f for f in F if all(own[v]>.05 and (V[v]-sh_)@D>-.9 and (V[v]-el)@D<.5 for v,_ in f)]
ua=[t for f in kA for _,t in f];a0=T[ua].min(0)-.004;a1=T[ua].max(0)+.004;XA=(V-sh_)/1.5042
arm_o=mesh("arm",np.stack([XA@side,XA@fr,-(XA@D)],1),kA,(a0,a1))
import bmesh
bm=bmesh.new();bm.from_mesh(arm_o.data);med=1 if np.mean([(V[v]-sh_)@side for f in kA for v,_ in f if (V[v]-sh_)@D<.3])>0 else -1
for co,no in(((0,0,.10),(.45*med,0,1)),((.24*med,0,0),(med,0,.15)),((0,.33,0),(0,1,0)),((0,-.36,0),(0,-1,0))):bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=co,plane_no=no,clear_outer=True)
for v in bm.verts:
    if v.co.z<-.9:v.co.z=-.9+(v.co.z+.9)*1.6
bm.to_mesh(arm_o.data);bm.free();save(arm_o,"arm");print("ARM uv",a0,a1,len(arm_o.data.vertices),[tuple(round(c,2) for c in b) for b in arm_o.bound_box][::6])
# sleeve for people in long sleeves: a plain tube round the forearm, hand units
import bmesh
bm=bmesh.new();rings=[]
fore=np.array([v.co for v in objs["fist"].data.vertices])
def ring(z):
    q=fore[abs(fore[:,2]-z)<.3];lo,hi=q.min(0),q.max(0);return (lo+hi)/2,(hi-lo)/2
for z,k in((-2.7,1.14),(-2.2,1.14),(-1.7,1.15),(-1.2,1.17),(-.8,1.2),(-.42,1.28),(-.2,1.34),(-.15,1.4),(-.10,1.34),(-.12,1.02)):
    c_,r_=ring(max(z,-1.85) if z<-.25 else -.25);r_=np.maximum(r_,.13)
    rings.append([bm.verts.new((c_[0]+math.cos(t)*r_[0]*k*(1+.02*math.sin(3*t+z*9)),c_[1]+math.sin(t)*r_[1]*k*(1+.02*math.cos(4*t+z*7)),z)) for t in np.linspace(0,2*math.pi,25)[:-1]])
for a_,b_ in zip(rings,rings[1:]):
    for i in range(24):bm.faces.new((a_[i],a_[(i+1)%24],b_[(i+1)%24],b_[i]))
me=bpy.data.meshes.new("s");bm.to_mesh(me);me.uv_layers.new(name="UVMap")
for p in me.polygons:p.use_smooth=True
o=bpy.data.objects.new("sleeve",me);bpy.context.collection.objects.link(o);save(o,"sleeve");o.hide_render=True;arm_o.hide_render=True
if __name__=="__main__":
    s=bpy.context.scene;s.render.engine="BLENDER_WORKBENCH";s.render.resolution_x=s.render.resolution_y=330
    sh=s.display.shading;sh.light="STUDIO";sh.color_type="TEXTURE";sh.show_cavity=True;s.view_settings.view_transform="Standard"
    m=bpy.data.materials.new("skin");m.use_nodes=True;n=m.node_tree.nodes.new("ShaderNodeTexImage");im=bpy.data.images.load(W+"mh/sys/skins/young_caucasian_male/young_lightskinned_male_diffuse.png");n.image=im;m.node_tree.nodes.active=n
    w,h=im.size;px=np.empty(w*h*4,np.float32);im.pixels.foreach_get(px);px=px.reshape(h,w,4);x0,y0=(tl0*[w,h]).astype(int);x1,y1=(th0*[w,h]).astype(int);c=px[y0:y1,x0:x1];print("crop",c.shape)
    i2=bpy.data.images.new("hs",c.shape[1],c.shape[0]);i2.pixels.foreach_set(c.ravel().copy());i2.filepath_raw=OUT+"hand-skin-raw.png";i2.file_format="PNG";i2.save();n.image=i2
    x0,y0=(a0*[w,h]).astype(int);x1,y1=(a1*[w,h]).astype(int);c=px[y0:y1,x0:x1];i3=bpy.data.images.new("as",c.shape[1],c.shape[0]);i3.pixels.foreach_set(c.ravel().copy());i3.filepath_raw=OUT+"arm-skin-raw.png";i3.file_format="PNG";i3.save()
    cam=bpy.data.objects.new("c",bpy.data.cameras.new("c"));s.collection.objects.link(cam);s.camera=cam;cam.data.type="ORTHO";cam.data.ortho_scale=2.1
    for k,o in objs.items():o.data.materials.append(m);o.hide_render=True
    for k,o in objs.items():
        o.hide_render=False
        for v,d in dict(p=(0,-1,0),b=(0,1,0),t=(1,0,0)).items():
            d=Vector(d);cam.location=d*5+Vector((0,0,.1));cam.rotation_euler=(-d).to_track_quat("-Z","Y").to_euler();s.render.filepath=W+f"v/hand-{k}.{v}.png";bpy.ops.render.render(write_still=True)
        o.hide_render=True
