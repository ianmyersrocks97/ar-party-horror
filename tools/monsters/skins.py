import os,json,base64,urllib.request,concurrent.futures as cf,sys
B="seamless full-frame macro texture photograph, flat even lighting, fills entire frame, no objects, no text, no border, photorealistic, highly detailed: "
P={"flesh":"raw wet flayed muscle tissue with sinew, veins, torn skin patches and glistening blood","dead":"rotting pale grey-green corpse skin with dark veins, sores, bruises, peeling patches and dried blood",
"fur":"extreme close-up of matted dirty wolf fur, long wet clumped dark brown animal hair strands caked with dried blood, hair fills the entire frame","scales":"wet dark green reptile scales, slimy, scarred, grime between the scales",
"slime":"black-green slimy octopus skin with suckers, warts, mucus and wet highlights","stone":"cracked ancient dark clay and rock with moss, dirt and old blood stains",
"rust":"one continuous sheet of heavily corroded dark steel, flaking rust, oil streaks, scratches, small rivets, dried blood drips, no tiles, no seams","cloth":"filthy torn burlap cloth soaked with old brown blood stains and mould",
"bandage":"ancient rotten linen mummy wrappings, overlapping horizontal bandage strips, stained brown and yellow","chitin":"extreme macro of glossy black and dark red insect exoskeleton surface only, overlapping ridged armor plates, slime dripping between plates, fills the entire frame, abstract surface, no whole insect, no legs",
"char":"charred burnt black skin, cracked, with faint glowing orange embers deep in the cracks"}
def go(k):
    for m,b in (("black-forest-labs/flux.2-klein-4b",dict(prompt=B+P[k],width=1024,height=1024,steps=4)),)*2:
        try:
            r=json.load(urllib.request.urlopen(urllib.request.Request("https://ai.api.nvidia.com/v1/genai/"+m,json.dumps(b).encode(),{"Authorization":"Bearer "+os.environ["NVIDIA_API_KEY"],"Content-Type":"application/json","Accept":"application/json"}),timeout=150))
            d=r.get("artifacts",[{}])[0].get("base64") or r.get("image"); open(f"skins/{k}.jpg","wb").write(base64.b64decode(d)); return k,m,os.path.getsize(f"skins/{k}.jpg")
        except Exception as e: err=(m,str(e),getattr(e,"read",lambda:b"")()[:160])
    return k,"FAIL",err
with cf.ThreadPoolExecutor(3) as x:
    for r in x.map(go,sys.argv[1:] or P): print(r)
