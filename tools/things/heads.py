# Per head: how wide and deep the skull is at each height (card units), and where the picture maps to the face. -> headfit.json
import bpy,json,os
import numpy as np
M=json.load(open("C:/haunt-work/items/metrics.json"));out={}
Y=[-.2,-.05,.1,.2,.3,.4,.5,.6]
for g,m in M.items():
    if m["kind"]!="head":continue
    for o in list(bpy.data.objects):bpy.data.objects.remove(o)
    bpy.ops.import_scene.fbx(filepath=next(p for p in(f"C:/haunt-work/char-visuals-1223/new/{g}.fbx",f"C:/haunt-work/items/fbx/{g}.fbx") if os.path.exists(p)));o=[o for o in bpy.data.objects if o.type=="MESH"][0];me=o.data
    V=np.array([o.matrix_world@v.co for v in me.vertices]);w=m["w"];mz=(m["front"]+m["back"])/2
    P=np.stack([-V[:,0]/w,(V[:,2]-m["eye"])/w,(-V[:,1]-mz)/w],1)     # unity axes, card units
    vi=np.array([l.vertex_index for l in me.loops]);uv=np.empty(len(vi)*2);me.uv_layers[0].data.foreach_get("uv",uv);uv=uv.reshape(-1,2)
    maps={}
    for n,(cx,cy,ax) in dict(f=(0,1,0),b=(1,1,0),s=(0,0,2)).items():
        k=((uv[:,0]>.5)==bool(cx))&((uv[:,1]>.5)==bool(cy));q=P[vi[k]];A=np.stack([q[:,ax],np.ones(k.sum())],1);B=np.stack([q[:,1],np.ones(k.sum())],1)
        a,ra,*_=np.linalg.lstsq(A,uv[k,0],rcond=None);b,rb,*_=np.linalg.lstsq(B,uv[k,1],rcond=None);maps[n]=[float(x) for x in(*a,*b)];e=[float(np.sqrt(r[0]/k.sum())) if len(r) else 9 for r in(ra,rb)]
        if max(e)>.01:print("fit?",g,n,np.round(e,3))
    # skull only: ears stick out near y -0.2..0.1, so the width there is taken from the back half
    W=[];D0=[];D1=[]
    for y in Y:
        b=P[abs(P[:,1]-y)<.035]
        if len(b)<6:W.append(0);D0.append(0);D1.append(0);continue
        W.append(float(np.percentile(abs(b[:,0]),98)*2));D0.append(float(b[:,2].min()));D1.append(float(b[:,2].max()))
    nk=P[P[:,1]<P[:,1].min()+.12]
    out[g]=dict(crown=float(P[:,1].max()),wide=np.round(W,3).tolist(),back=np.round(D0,3).tolist(),front=np.round(D1,3).tolist(),map=maps,neck=[float(np.ptp(nk[:,0])),float(nk[:,2].min()),float(nk[:,2].max())],low=float(P[:,1].min()))
json.dump(out,open("C:/haunt-work/char-visuals-1223/headfit.json","w"))
