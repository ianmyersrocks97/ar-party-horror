# out/<slug>.png + depth masks -> Resources/Things/<slug>-skin.jpg (512), background filled with the nearest model colour. bake.py [slug...]
import sys,os,shutil,glob
import numpy as np
from PIL import Image
from scipy import ndimage as N
T="C:/haunt-work/native-urp/phone/Assets/Resources/Things/"
def stripes(w,h):   # six pride colours, top to bottom
    c=np.array([(228,3,3),(255,140,0),(255,237,0),(0,128,38),(0,77,255),(117,7,135)],float); return np.repeat(c[np.minimum(np.arange(h)*6//h,5)][:,None],w,1)
bad=[]
for g in sys.argv[1:] or [os.path.basename(p)[:-4] for p in glob.glob("out/*.png")]:
    im=np.asarray(Image.open(f"out/{g}.png").convert("RGB").resize((1024,1024)),float); m=np.zeros((1024,1024),bool)
    for v,(x,y) in enumerate(((0,0),(512,0),(0,512),(512,512))):
        a=np.asarray(Image.open(f"depth/{g}.{v}.png").convert("RGBA"))[...,3]>128
        if g in("rainbow-flag",) and v<3 and a.any():
            ys=np.where(a.any(1))[0]; h=ys[-1]-ys[0]+1; q=im[y+ys[0]:y+ys[-1]+1,x:x+512]; l=q.mean(2,keepdims=True)/max(q.mean(),1); q[:]=stripes(512,h)*np.clip(l,.7,1.15)
        e=N.binary_erosion(a,iterations=8); e=e if e.sum()>.45*a.sum() else N.binary_erosion(a,iterations=3); m[y:y+512,x:x+512]=e if e.sum()>60 else a
    if g.startswith("head-"):   # the side view gets the front view's skin tone, or a seam runs down every cheek
        f,b=[im[y+230:y+460,x:x+512][m[y+230:y+460,x:x+512]] for x,y in((0,0),(0,512))]
        if len(f) and len(b): q=im[512:,:512]; q*=np.clip(np.median(f,0)/np.maximum(np.median(b,0),1),.6,1.6)
    i=N.distance_transform_edt(~m,return_distances=False,return_indices=True); f=im[i[0],i[1]]
    if g.startswith("head-"):   # the crown comes from the back of the head: the painter likes to put a second face on top
        b=m[:512,512:]; ys=np.where(b.any(1))[0]; xs=np.where(b[ys[0]+40])[0]; c=f[ys[0]+8:ys[0]+100,512+xs[0]+8:512+xs[-1]-8]
        f[512:,512:]=np.asarray(Image.fromarray(np.clip(c,0,255).astype("uint8")).resize((512,512),Image.BICUBIC),float)
    # inside each picture only: neighbours must not bleed over the middle line, distance already keeps them apart
    out=Image.fromarray(np.clip(f,0,255).astype("uint8")).resize((1024,1024) if g[:5]=='head-' else (512,512),Image.LANCZOS); out.save(T+g+"-skin.jpg",quality=92)
    shutil.copy(f"fbx/{g}.fbx",T+g+".fbx")
    bg=im[~N.binary_dilation(m,iterations=12)]; s=bg.std(0).mean() if len(bg) else 0
    if s>45: bad.append((round(s),g))
print(sorted(bad,reverse=True))
