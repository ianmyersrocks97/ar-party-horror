# things.json + everything the player card needs since v14: head profiles, tones, hair, hands, grips, arms, sleeves. Copies the new models into the app.
import json,sys,os,shutil,uuid,re,glob
W=os.path.dirname(os.path.abspath(__file__))+"/";W="C:/haunt-work/char-visuals-1223/";T="C:/haunt-work/native-urp/phone/Assets/Resources/Things/"
d=json.load(open(T+"things.json",encoding="utf8"));L=lambda f:json.load(open(W+f));H,TN,SL,WF=L("headfit.json"),L("tones.json"),L("sleeves.json"),L("wornfit.json")
R=lambda v:[round(x,3) for x in v]
F={f["slug"]:f for f in d["fit"]}
for g,h in H.items():F[g].update(crown=round(h["crown"],3),wide=h["wide"],deepF=h["front"],deepB=h["back"])
for g,t in TN.items():
    f=F.setdefault(g,dict(slug=g));f["tone"]=t["skin"]
    if "hair" in t and t["painted"]>.02:f["hairTone"]=t["hair"]
for g,m in WF.items():      # models already in card units; Blender -> Unity axes
    lo,hi=m["lo"],m["hi"];F[g]=dict(slug=g,lo=R([-hi[0],lo[2],-hi[1]]),hi=R([-lo[0],hi[2],-lo[1]]))
F["conspiracy"]["hi"][1]=.33
G=dict(peace=[7,12,14,24,62,73,84,85,92,99],finger=[2,9,26,28,35,40,61,70,86,96,101],thumb=[8,13,18,19,32,33,36,37,41,42,44,45,46,47,50,53,55,63,66,67,68,71,89,93,94,95,100,104],
 ok=[6,16,21,23,25,27,39,54,57,59,64,65,72,90,103],rock=[56,69,76,77,81,87,88],ily=[75,82],shaka=[11,38,43,97,102])
pose={n:k for k,v in G.items() for n in v};grip={l.split(";")[0]:l.strip().split(";")[1:] for l in open(W+"grips.txt") if l[0]!="#"}
for n,p in enumerate(d["professions"],1):
    p.pop("hand",None);p.pop("grip",None)
    if p["slot"]=="side":assert n not in pose;m,*v=grip[p["slug"]];p["hand"]=m;p["grip"]=[float(x) for x in v]
    else:p["hand"]=pose[n]
# bare arms: shoulder x,y -> way out x,y, forward (outfit units)
A={"mormon":(.30,.28,.43,-.05,-.09),"buddhist":(.33,.2,.45,0,-.1),"witch-doctor":(.30,.1,.42,-.1,-.05),"flat-earther":(.28,.27,.39,-.01,-.1),"astrology":(.36,.2,.43,.03,-.13),"scientology":(.32,.22,.40,.02,-.1),
"conspiracy":(.36,.2,.45,.02,-.1),"lgbtq":(.30,.27,.42,.05,-.07),"vegan":(.30,.27,.44,.09,-.07),"emo":(.30,.27,.44,.05,-.06),"stoner":(.30,.27,.44,.04,-.05),"single-parent":(.30,.28,.44,-.03,-.07)}
WIDE={"scientology":2.4,"conspiracy":2.55,"astrology":2.6,"witch-doctor":2.6,"buddhist":2.6}
for b in d["beliefs"]:
    g=b["slug"];b["width"]=WIDE.get(g,2.9);b.pop("arms",None);b.pop("sleeve",None)
    if g in A:
        a=list(A[g])
        if g not in("buddhist","witch-doctor","astrology","scientology","conspiracy"):a[0],a[1],a[2],a[3]=a[0]+(a[2]-a[0])*.3,a[1]+(a[3]-a[1])*.3,a[2]+(a[2]-a[0])*.3,a[3]+(a[3]-a[1])*.3     # starts inside the short sleeve
        b["arms"]=R(a)
    elif g!="gymbro":b["sleeve"]=R(SL[g])
d["hairs"]=[dict(slug=None,name="As painted")]+[dict(slug="hair-"+s,name=n) for s,n in (("short01","Short"),("short02","Side part"),("short03","Swept back"),("short04","Crop"),("afro01","Afro"),("bob01","Bob"),("bob02","Fringe bob"),("ponytail01","Ponytail"),("braid01","Braid"),("long01","Long"),("locs","Uncut"),("mohawk","Mohawk"))]
d["fit"]=list(F.values());json.dump(d,open(T+"things.json","w",encoding="utf8"),separators=(",",":"))
new=0
def meta(p,like):
    if not os.path.exists(p+".meta"):
        s=open(like+".meta",encoding="utf8").read();open(p+".meta","w",encoding="utf8",newline="\n").write(re.sub(r"guid: \w+","guid: "+uuid.uuid4().hex,s,1));return 1
    return 0
for p in glob.glob(W+"new/*"):
    n=os.path.basename(p)
    if "-raw" in n:continue
    shutil.copy(p,T+n);new+=meta(T+n,T+("head-01.fbx" if n.endswith(".fbx") else "conspiracy-skin.jpg"))
print("new files",new,"MB",sum(os.path.getsize(p) for p in glob.glob(W+"new/*") if "-raw" not in p)/1e6)
