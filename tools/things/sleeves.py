# colour of each outfit's sleeve -> sleeves.json
import bpy,json,numpy as np,os
T="C:/haunt-work/native-urp/phone/Assets/Resources/Things/";M=json.load(open("C:/haunt-work/items/metrics.json"));out={}
for g,m in M.items():
    if m["kind"]!="wear":continue
    for o in list(bpy.data.objects):bpy.data.objects.remove(o)
    bpy.ops.import_scene.fbx(filepath=f"C:/haunt-work/items/fbx/{g}.fbx");o=[o for o in bpy.data.objects if o.type=="MESH"][0];me=o.data;V=np.array([o.matrix_world@v.co for v in me.vertices])
    vi=np.array([l.vertex_index for l in me.loops]);uv=np.empty(len(vi)*2);me.uv_layers[0].data.foreach_get("uv",uv);uv=uv.reshape(-1,2)
    im=bpy.data.images.load(T+g+"-skin.jpg");w,h=im.size;px=np.empty(w*h*4,np.float32);im.pixels.foreach_get(px);px=px.reshape(h,w,4)[...,:3]
    x=abs(V[:,0])/m["hi"][0];mid=(m["lo"][2]+0)/2;zz=V[:,2];zr=(zz-zz.min())/np.ptp(zz);k=(x[vi]>.72)&(zr[vi]<.6)&(zr[vi]>.1);p=px[(np.clip(uv[k][:,1],0,.999)*h).astype(int),(np.clip(uv[k][:,0],0,.999)*w).astype(int)]
    out[g]=np.round(np.median(p,0),3).tolist()
json.dump(out,open("C:/haunt-work/char-visuals-1223/sleeves.json","w"));print("SL",out)
