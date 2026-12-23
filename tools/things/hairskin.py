from PIL import Image
import numpy as np,glob
for p in glob.glob("C:/haunt-work/char-visuals-1223/new/hair-*-raw.png"):
    i=Image.open(p).convert("RGBA");a=np.asarray(i).astype(float);l=a[...,:3]@[.3,.59,.11];m=a[...,3]>120
    lo,md,hi=np.percentile(l[m],[3,50,97]);g=np.clip(128+(l-md)/max(hi-lo,1)*190,18,250);g[a[...,3]<30]=110
    Image.fromarray(np.dstack([g,g,g,a[...,3]]).astype("uint8")).resize((512,512),1).save(p.replace("-raw","-skin"));print(p[-20:],i.size,round(lo),round(md),round(hi),round(m.mean(),2))
