# head-NN-mask.png (256: red = skin, green = painted hair, rest stays as painted) and the head's own skin/hair colour -> tones.json
import json,numpy as np
from PIL import Image,ImageFilter
T="C:/haunt-work/native-urp/phone/Assets/Resources/Things/";W="C:/haunt-work/char-visuals-1223/"
H=json.load(open(W+"headfit.json"));tones={};PAINTED={3,11,16,21,22,26,27,31,34,39,40,44,49,62,67};S=lambda x,a,b:np.clip((x-a)/(b-a),0,1)
for g,h in H.items():
    n=512;p=np.asarray(Image.open(T+g+"-skin.jpg").convert("RGB").resize((n,n),1),float)/255
    v,u=np.mgrid[0:n,0:n];u=(u+.5)/n;v=1-(v+.5)/n;X=np.zeros((n,n));Y=np.full((n,n),.7);front=(u<.5)&(v>.5);side=(u<.5)&(v<.5);back=(u>.5)&(v>.5)
    for k,z in dict(f=front,b=back,s=side).items():a,b,c,d=h["map"][k];X[z]=((u-b)/a)[z];Y[z]=((v-d)/c)[z]
    r,gr,b=p[...,0],p[...,1],p[...,2];L=p@[.3,.59,.11];C=(r-b)/np.maximum(r,.02)
    ck=front&(abs(X)<.36)&(abs(X)>.12)&(Y<-.12)&(Y>-.38);fh=front&(abs(X)<.25)&(Y>.14)&(Y<.24)
    skin=np.median(np.concatenate([p[ck],p[fh]]),0);cl=skin@[.3,.59,.11];cc=(skin[0]-skin[2])/skin[0]
    grey=S(.55*cc-C,0,.1*cc)*S(L,.62*cl,.8*cl);blue=S(b-r,.0,.06);ging=S(C,1.25*cc,1.5*cc)*S(C,.5,.6)*S(r-b,.2,.3)
    up=S(Y,.12,.22)*np.where(front,1,1);up=np.where(front,S(Y,.22,.32),np.where(side,S(Y,-.05,.1),np.where(back,S(Y,-.3,-.1),1)))
    i=int(g[5:]);hair=np.maximum(np.maximum(grey,blue),ging)*up*(i in PAINTED)
    if i==31:hair=np.where(front,S(Y,.3,.38),np.where(back,S(Y,-.6,-.5),np.where(side,S(Y,.02,.12)*S(.86*cl-L,0,.08),1)))
    eye=(((abs(X)-.24)/.2)**2+((Y+.0)/.13)**2<1)&front|side&(X>.35)&(abs(Y)<.09);mouth=front&(abs(X)<.3)&(Y<-.36)&(Y>-.66)
    keep=np.maximum(S(.62*cc-C,0,.1*cc)*S(L,.35*cl,.5*cl),blue)*(eye|mouth);keep=np.maximum(keep,S(.1-L,0,.05)*(eye|mouth))
    R=np.clip(1-hair-keep,0,1);m=Image.fromarray(np.dstack([R*255,hair*255,R*0]).astype("uint8")).filter(ImageFilter.GaussianBlur(1)).resize((256,256),1);m.save(W+f"new/{g}-mask.png")
    hh=hair>.6;tones[g]=dict(skin=np.round(skin,3).tolist(),hair=np.round(np.median(p[hh],0) if hh.mean()>.02 else np.median(p[~(u<.5)&(v<.5)],0)*.7,3).tolist(),painted=round(float(hh.mean()),2))
for g,rule in dict(gymbro=lambda r,gr,b:S(r-gr,.02,.08)*S(r-b,.06,.12),conspiracy=lambda r,gr,b:S(r-gr,.06,.1)*S(r-b,.12,.18)*S(r,.35,.5)).items():
    p=np.asarray(Image.open(T+g+"-skin.jpg").convert("RGB"),float)/255;m=rule(*[p[...,i] for i in range(3)]);Image.fromarray(np.dstack([m*255,m*0,m*0]).astype("uint8")).resize((256,256),1).save(W+f"new/{g}-mask.png");tones[g]=dict(skin=np.round(np.median(p[m>.8],0),3).tolist())
for g in("hand","arm"):
    i=Image.open(W+f"new/{g}-skin-raw.png").convert("RGB");i.resize((512,int(512*i.height/i.width)//4*4),1).save(W+f"new/{g}-skin.png");p=np.asarray(i,float)/255;tones[g]=dict(skin=np.round(np.median(p.reshape(-1,3),0),3).tolist())
json.dump(tones,open(W+"tones.json","w"));print({k:v.get("painted") for k,v in tones.items() if v.get("painted",0)>.02});print(tones["hand"],tones["arm"],tones["head-09"],tones["conspiracy"])
o=Image.new("RGB",(12*160,6*160))
for i in range(67):
    a=Image.open(W+f"new/head-{i+1:02d}-mask.png").resize((160,160));o.paste(a,(i%12*160,i//12*160))
for k,g in enumerate(("gymbro","conspiracy")):o.paste(Image.open(W+f"new/{g}-mask.png").resize((160,160)),((8+k)*160,800))
o.save(W+"sk.png")
