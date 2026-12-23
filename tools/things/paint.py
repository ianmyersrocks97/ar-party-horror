# Paints each 2x2 view sheet with SDXL held to the model's own depth. paint.py [slug...]; skips finished ones.
import json,urllib.request,time,sys,os
from PIL import Image
U="http://127.0.0.1:8199"; R="C:/haunt-work/items"
P={}
for f in("table.txt","heads.txt"):
    for l in open(f"{R}/{f}"):
        if l[0] not in "#\n": k,i,s,g,p=l.strip().split(";"); P[g]=(k,p)
for l in open(R+"/gear.txt"): n,s,g,slot,p=l.strip().split(";"); P[g]=("gear",p)
END={"item":"game prop","gear":"game prop","head":"natural portrait photo, clean bare skin, neutral expression, bare neck in the same skin, same person in every view","wear":"clothing only, no head, no person"}
for i in range(300):
    try: urllib.request.urlopen(U+"/system_stats",timeout=3); break
    except Exception: time.sleep(2)
else: sys.exit("server never came up")
def run(g,seed=7):
    k,p=P[g]; s=Image.new("RGB",(1024,1024))
    for v in range(4): s.paste(Image.open(f"{R}/depth/{g}.{v}.png"),((v%2)*512,(v//2)*512),Image.open(f"{R}/depth/{g}.{v}.png"))
    s.save(f"{R}/in/{g}.png")
    G={"1":{"class_type":"CheckpointLoaderSimple","inputs":{"ckpt_name":"juggernautXL.safetensors"}},
    "2":{"class_type":"CLIPTextEncode","inputs":{"clip":["1",1],"text":f"{p}, {END[k]}, turnaround sheet of the same object from front, back, side and top, photorealistic, vivid true colours, detailed real material, flat even shadowless light, plain grey background"}},
    "3":{"class_type":"CLIPTextEncode","inputs":{"clip":["1",1],"text":("shirt, collar, stripes, logo, tattoo, wires, dots, face markers, electrodes, hat, glasses, jewellery, " if k=="head" else "human face, " if k=="wear" else "")+"text, letters, watermark, strong shadows, dramatic light, dark, monochrome, clay, unpainted, blurry, cartoon, frame"}},
    "4":{"class_type":"EmptyLatentImage","inputs":{"width":1024,"height":1024,"batch_size":1}},
    "8":{"class_type":"ControlNetLoader","inputs":{"control_net_name":"union-promax.safetensors"}},
    "9":{"class_type":"SetUnionControlNetType","inputs":{"control_net":["8",0],"type":"depth"}},
    "10":{"class_type":"LoadImage","inputs":{"image":g+".png"}},
    "11":{"class_type":"ControlNetApplyAdvanced","inputs":{"positive":["2",0],"negative":["3",0],"control_net":["9",0],"image":["10",0],"strength":.8,"start_percent":0,"end_percent":.85,"vae":["1",2]}},
    "5":{"class_type":"KSampler","inputs":{"model":["1",0],"positive":["11",0],"negative":["11",1],"latent_image":["4",0],"seed":seed,"steps":20,"cfg":6,"sampler_name":"dpmpp_2m","scheduler":"karras","denoise":1}},
    "6":{"class_type":"VAEDecodeTiled","inputs":{"samples":["5",0],"vae":["1",2],"tile_size":512,"overlap":64,"temporal_size":64,"temporal_overlap":8}},
    "7":{"class_type":"SaveImage","inputs":{"images":["6",0],"filename_prefix":g}}}
    i=json.load(urllib.request.urlopen(urllib.request.Request(U+"/prompt",json.dumps({"prompt":G}).encode(),{"Content-Type":"application/json"})))["prompt_id"]; t=time.time()
    while True:
        h=json.load(urllib.request.urlopen(U+"/history/"+i))
        if i in h: break
        time.sleep(1)
    h=h[i]
    try: im=[x for o in h["outputs"].values() for x in o.get("images",[])][0]; os.replace(f"{R}/raw/{im['filename']}",f"{R}/out/{g}.png")
    except Exception as e: print(g,"FAILED",h["status"],flush=True); return
    print(g,round(time.time()-t),"s",flush=True)
if __name__=="__main__":
    for g in sys.argv[1:] or P:
        if sys.argv[1:] or not os.path.exists(f"{R}/out/{g}.png"): run(g)
    print("PAINTDONE")
