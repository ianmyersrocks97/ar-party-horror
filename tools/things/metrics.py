# Fit points for the player card, in each model's own unit space. Unity axes: x right(viewer's left), y up, z = face forward.
import bpy,json,glob,os
R="C:/haunt-work/items"
kind={}
for f in("table.txt","heads.txt"):
    for l in open(f"{R}/{f}"):
        if l[0] not in "#\n": k,i,s,g,p=l.strip().split(";"); kind[g]=k
slot={}
for l in open(R+"/gear.txt"): n,s,g,sl,p=l.strip().split(";"); kind[g]="gear"; slot[g]=sl
out={}
for g,k in kind.items():
    if k=="item": continue
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    bpy.ops.import_scene.fbx(filepath=f"{R}/fbx/{g}.fbx")
    o=[o for o in bpy.data.objects if o.type=="MESH"][0]
    V=[o.matrix_world@v.co for v in o.data.vertices]; V=[(-v.x,v.z,-v.y) for v in V]   # blender(-Y front) -> unity (x mirrored, y up, z front)
    lo=[min(v[a] for v in V) for a in range(3)]; hi=[max(v[a] for v in V) for a in range(3)]
    m=dict(kind=k,lo=lo,hi=hi)
    if k=="head":
        H=hi[1]-lo[1]
        def prof(y,t=.035): 
            z=[v[2] for v in V if abs(v[1]-y)<t*H and abs(v[0])<.09]; return max(z) if z else None
        P=[(prof(lo[1]+H*i/60),lo[1]+H*i/60) for i in range(2,46)]; P=[(-9 if z is None else z,y) for z,y in P]
        z0,z1=P[0][0],max(z for z,_ in P); chin=next(y for z,y in P if z>z0+.6*(z1-z0)); m["chin"]=chin
        guess=chin+.53*(hi[1]-chin); near=[(prof(guess+H*d/100,.03) or 9,guess+H*d/100) for d in range(-7,6)]
        e=min(near)[1]; e=max((e+guess)/2-.15*H,lo[1]+.5*H); m["eye"]=e
        band=[v for v in V if e+.04*H<v[1]<e+.18*H]
        m["w"]=max(v[0] for v in band)-min(v[0] for v in band)
        m["front"]=max(v[2] for v in V if abs(v[1]-e)<.05*H); m["back"]=min(v[2] for v in band)
    if k=="wear":
        nk=[v for v in V if v[1]>hi[1]-.06 and abs(v[0])<.2]
        m["cx"]=(max(v[0] for v in nk)+min(v[0] for v in nk))/2; m["cz"]=(max(v[2] for v in nk)+min(v[2] for v in nk))/2
        m["front"]=max(v[2] for v in V if abs(v[0])<.12 and v[1]>hi[1]-.45 and v[1]<hi[1]-.25)
    if k=="gear": m["slot"]=slot[g]
    out[g]={a:(round(b,4) if isinstance(b,float) else [round(x,4) for x in b] if isinstance(b,list) else b) for a,b in m.items()}
json.dump(out,open(R+"/metrics.json","w"),indent=0)
hs=[(g,m["w"],(m["eye"]-m["lo"][1])/(m["hi"][1]-m["lo"][1])) for g,m in out.items() if m["kind"]=="head"]
print("METRICS",len(out)," ".join(f"{g[5:]}:{w:.2f}/{e:.2f}" for g,w,e in hs))
