# Worn accessories -> card units (temple width 1). Origin = where it hangs from: eyes, hat line, ears, brow, mouth, collar. Keeps UVs and pictures.
# blender -b -P refit.py -- [slug...]
import bpy,bmesh,math,json,sys,os
import numpy as np
W="C:/haunt-work/char-visuals-1223/";OUT=W+"new/";SRC="C:/haunt-work/items/fbx/"
only=sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
D=json.load(open("C:/haunt-work/items/metrics.json"))
slots={}
for l in open("C:/haunt-work/items/gear.txt"):n,s,g,sl,p=l.strip().split(";");slots[g]=sl
# yaw, pitch (nose down +), roll, share of the height where the band sits, extra width
HAT={"retiree-cap":(33,0,0,.12,1),"mail-cap":(28,0,0,.14,1),"delivery-cap":(66,0,0,.3,1),"chef-hat":(0,0,0,.27,1.1),"janitor-cap":(20,30,0,.1,1),"carpenter-hard-hat":(20,0,0,.1,1.06),
"roofer-hard-hat":(-20,0,0,.1,1.06),"straw-hat":(0,0,0,.2,1.02),"fishing-hat":(0,0,0,.12,1.04),"camo-cap":(37,0,0,.14,1),"trucker-cap":(-43,0,0,.1,1),"bus-cap":(0,0,0,.18,1),"pilot-cap":(82,0,0,.2,1),
"sailor-hat":(-6,0,0,.18,1),"fire-helmet":(-10,0,0,.08,1.05),"police-cap":(0,0,0,.2,1),"nurse-cap":(-20,0,0,.08,.95),"lab-helmet":(0,0,0,.42,1.05),"engineer-helmet":(50,0,0,.1,1.08),
"small-influencer-cap":(38,0,0,.14,1),"artist-hat":(150,-20,0,.44,1.0),"top-hat":(0,0,0,.12,1),"army-cap":(20,0,0,.16,1),"athlete-cap":(-82,0,0,.36,1),"ranger-hat":(0,0,0,.2,1.02)}
CLIP={"flower-clip":(1.12,(0,.44)),"music-clip":(.8,(.36,.5))}
APRON={"barista-apron":(.80,1.15),"butcher-apron":(.755,1.25),"home-apron":(.85,1.1)}   # where the bib ends (share of height), bib width in card units
R=lambda ax,d:{"x":np.array([[1,0,0],[0,math.cos(d),-math.sin(d)],[0,math.sin(d),math.cos(d)]]),"y":np.array([[math.cos(d),0,math.sin(d)],[0,1,0],[-math.sin(d),0,math.cos(d)]]),"z":np.array([[math.cos(d),-math.sin(d),0],[math.sin(d),math.cos(d),0],[0,0,1]])}[ax]
rad=math.radians
def hull(P):
    P=sorted(map(tuple,np.round(P,5)));P=sorted(set(P))
    def half(Q):
        h=[]
        for p in Q:
            while len(h)>1 and (h[-1][0]-h[-2][0])*(p[1]-h[-2][1])-(h[-1][1]-h[-2][1])*(p[0]-h[-2][0])<=0:h.pop()
            h.append(p)
        return h[:-1]
    return np.array(half(P)+half(P[::-1]))
def drop(me,kill):
    bm=bmesh.new();bm.from_mesh(me);bm.verts.ensure_lookup_table();bmesh.ops.delete(bm,geom=[v for v in bm.verts if kill[v.index]],context="VERTS");bm.to_mesh(me);bm.free()
def islands(me):
    root=list(range(len(me.vertices)));key={}
    def f(a):
        while root[a]!=a:root[a]=root[root[a]];a=root[a]
        return a
    for v in me.vertices:
        k=tuple(round(c,4) for c in v.co)
        if k in key:root[f(v.index)]=f(key[k])
        else:key[k]=v.index
    for p in me.polygons:
        for v in p.vertices[1:]:root[f(v)]=f(p.vertices[0])
    return np.array([f(i) for i in range(len(root))])
fit={}
if os.path.exists(W+"wornfit.json"):fit=json.load(open(W+"wornfit.json"))
for g,sl in slots.items():
    if sl in("side","badge") or (only and g not in only):continue
    for o in list(bpy.data.objects):bpy.data.objects.remove(o)
    bpy.ops.import_scene.fbx(filepath=SRC+g+".fbx");o=[o for o in bpy.data.objects if o.type=="MESH"][0];me=o.data;me.transform(o.matrix_world);o.parent=None;o.matrix_world.identity()
    get=lambda:np.array([v.co for v in me.vertices]);m={}
    V=get()
    if sl=="eyes":
        yaw=0
        for _ in range(2):      # the longest straight side seen from above, facing the lens, is the front frame
            h=hull(V[:,:2]);e=np.roll(h,-1,0)-h;L=np.hypot(*e.T);a=np.degrees(np.arctan2(e[:,1],e[:,0]))
            ok=[(l*(1 if abs(t)<30 else .75),t) for l,t in zip(L,a) if abs(t)<52];
            # curved fronts give several short sides: take the length-weighted mean near the longest
            l,t=max(ok);near=[(q,s) for q,s in ok if abs(s-t)<14];t=sum(q*s for q,s in near)/sum(q for q,_ in near)
            V=V@R("z",rad(-t)).T;yaw-=t
        front=V[:,1].min();bar=V[V[:,1]<front+.16*np.ptp(V[:,0])]
        A=np.polyfit(bar[:,0],bar[:,2],1)[0];
        if abs(A)<.2:V=V@R("y",math.atan(A)).T
        bar=V[V[:,1]<V[:,1].min()+.16*np.ptp(V[:,0])];cx=(bar[:,0].min()+bar[:,0].max())/2;cz=(bar[:,2].min()+bar[:,2].max())/2;w=np.ptp(bar[:,0])
        V=(V-[cx,bar[:,1].max() if np.ptp(bar[:,1])<.12*w else bar[:,1].min()+.06*w,cz])*1.08/w;m["yaw"]=round(yaw,1)
    elif g in CLIP:
        w,(x,z)=CLIP[g];V=(V-(V.min(0)+V.max(0))/2)*w/np.ptp(V[:,0])
        if g=="music-clip":V=V@R("y",rad(-35)).T
        V+=[x,0,z]
    elif sl=="hat":
        yaw,pitch,roll,b,ex=HAT[g];V=V@R("z",rad(yaw)).T@R("x",rad(pitch)).T@R("y",rad(roll)).T
        lo,hi=V.min(0),V.max(0);zb=lo[2]+b*(hi[2]-lo[2]);up=V[(V[:,2]>lo[2]+max(b+.08,.3)*(hi[2]-lo[2]))&(V[:,2]<lo[2]+.75*(hi[2]-lo[2]))]
        w=np.percentile(up[:,0],99)-np.percentile(up[:,0],1);cx=(np.percentile(up[:,0],99)+np.percentile(up[:,0],1))/2;cy=(up[:,1].min()+up[:,1].max())/2
        if g in("sailor-hat","pilot-cap","police-cap","chef-hat"):   # the top is wider than the band
            q=V[(V[:,2]>zb)&(V[:,2]<zb+.13*(hi[2]-lo[2]))];w=np.percentile(q[:,0],98)-np.percentile(q[:,0],2);cx=(np.percentile(q[:,0],98)+np.percentile(q[:,0],2))/2
        V=(V-[cx,cy,zb])*ex/w
        if g=='fishing-hat':V[:,2]*=.78      # its crown left the picture
    elif sl=="ears":
        id=islands(me);n={i:(id==i).sum() for i in set(id)}
        if g in("gamer-headset","stream-headset"):   # a controller and a spare block sit between the cups
            kill=np.zeros(len(V),bool)
            for i in n:
                q=V[id==i];c=(q.min(0)+q.max(0))/2
                if abs(c[0])<.17 and c[2]<.0 and np.ptp(q[:,0])<.5 and c[2]>-.36:kill|=id==i
            print("drop",g,kill.sum());drop(me,kill);V=get()
        lowc=V[V[:,2]<V[:,2].min()+.4*np.ptp(V[:,2])][:,:2];c=np.cov((lowc-lowc.mean(0)).T);ev,E=np.linalg.eigh(c);ax=E[:,1];t=math.degrees(math.atan2(ax[1],ax[0]));t=t-180 if t>90 else t+180 if t<-90 else t
        V=V@R("z",rad(-t)).T;m["yaw"]=round(-t);H=np.ptp(V[:,2]);z0=V[:,2].min()
        cup=V[(V[:,2]<z0+.45*H)&(abs(V[:,0]-(V[:,0].min()+V[:,0].max())/2)>.3*np.ptp(V[:,0]))];cz=np.median(cup[:,2])
        V=(V-[(V[:,0].min()+V[:,0].max())/2,np.median(cup[:,1]),cz])*1.38/np.ptp(V[:,0]);m["top"]=float(V[:,2].max())
    elif sl=="brow":
        V=(V-(V.min(0)+V.max(0))/2);V[:,:2]/=np.ptp(V[:,:2],0);V[:,2]*=1.0/1
    elif sl=="face":V=(V-[(V[:,0].min()+V[:,0].max())/2,V[:,1].min(),.10])*1.28/np.ptp(V[:,0])
    elif sl=="mouth":
        drop(me,(V[:,2]>.06)&(V[:,1]>-.12));V=get();V=V@R("z",rad(175)).T@R("x",rad(14)).T   # it was sculpted looking backwards
        V=(V-[(V[:,0].min()+V[:,0].max())/2,0,(V[:,2].min()+V[:,2].max())/2])*1.02/np.ptp(V[:,0]);V[:,1]=(V[:,1]-V[:,1].min())*.62-.42
    elif g in APRON:
        b,w=APRON[g];lo,hi=V.min(0),V.max(0);zb=lo[2]+b*(hi[2]-lo[2]);bib=V[(V[:,2]<zb)&(V[:,2]>zb-.05)];s=w/np.ptp(bib[:,0]);cx=(bib[:,0].min()+bib[:,0].max())/2
        V=(V-[cx,np.median(bib[:,1]),zb])*s;V[:,1]*=.45;up=V[:,2]>0;h=V[:,2].max();t=np.clip(V[:,2]/h,0,1)
        # the strap leaves the bib, follows the neck and goes behind it
        V[up,2]=t[up]**.8*.62;V[up,1]=V[up,1]*.5+(t[up]**1.6)*1.5
        half=np.abs(V[up,0]).max();V[up,0]*=1+(np.clip(.44/max(np.abs(V[up&(t>.4),0]).max(),.01),.3,2)-1)*np.clip(t[up]*2,0,1)
        V[:,2]-=.5
    elif g=="lawyer-tie":
        drop(me,V[:,2]>.385);V=get();V=(V-[(V[:,0].min()+V[:,0].max())/2,0,V[:,2].max()])*1.75/np.ptp(V[:,2]);V[:,2]-=.04
    elif g=="stethoscope":
        V=V-[(V[:,0].min()+V[:,0].max())/2,(V[:,1].min()+V[:,1].max())/2,V[:,2].max()];V*=1.3/np.ptp(V[:,0]);V[:,1]*=.35;t=np.clip((V[:,2]+.42)/.42,0,1);V[:,1]+=t**1.3*1.5;V[:,2]+=.14
    else:V=(V-(V.min(0)+V.max(0))/2)*.78/np.ptp(V[:,0])-[0,0,.1]   # bow ties
    me.vertices.foreach_set("co",V.ravel());me.update()
    for p in me.polygons:p.use_smooth=True
    try:me.set_sharp_from_angle(angle=.7)
    except Exception:pass
    m.update(lo=np.round(V.min(0),3).tolist(),hi=np.round(V.max(0),3).tolist());fit[g]=m;print("FIT",g,m)
    me.materials.clear();bpy.ops.object.select_all(action="DESELECT");o.select_set(True);bpy.context.view_layer.objects.active=o;o.name=g
    bpy.ops.export_scene.fbx(filepath=OUT+g+".fbx",use_selection=True,object_types={"MESH"},bake_space_transform=True,add_leaf_bones=False,bake_anim=False,mesh_smooth_type="OFF",apply_scale_options="FBX_SCALE_ALL")
json.dump(fit,open(W+"wornfit.json","w"),indent=0)
