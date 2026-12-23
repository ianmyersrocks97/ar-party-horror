import json,urllib.request,time,re,sys,random
src=open("skins.py").read(); ns={}; exec(src[src.index("B="):src.index("def go")],ns); B,P=ns["B"],ns["P"]
U="http://127.0.0.1:8199"
for i in range(300):
    try: urllib.request.urlopen(U+"/system_stats",timeout=3); break
    except Exception: time.sleep(2)
else: sys.exit("server never came up")
for k in sys.argv[1:] or P:
    g={"1":{"class_type":"CheckpointLoaderSimple","inputs":{"ckpt_name":"juggernautXL.safetensors"}},
    "2":{"class_type":"CLIPTextEncode","inputs":{"clip":["1",1],"text":P[k]+", "+B}},
    "3":{"class_type":"CLIPTextEncode","inputs":{"clip":["1",1],"text":"text, watermark, frame, border, whole animal, person, face, hands, object, dark vignette, blurry, depth of field, cartoon"}},
    "4":{"class_type":"EmptyLatentImage","inputs":{"width":1024,"height":1024,"batch_size":1}},
    "5":{"class_type":"KSampler","inputs":{"model":["1",0],"positive":["2",0],"negative":["3",0],"latent_image":["4",0],"seed":11,"steps":26,"cfg":5.5,"sampler_name":"dpmpp_2m","scheduler":"karras","denoise":1}},
    "6":{"class_type":"VAEDecodeTiled","inputs":{"samples":["5",0],"vae":["1",2],"tile_size":512,"overlap":64,"temporal_size":64,"temporal_overlap":8}},
    "7":{"class_type":"SaveImage","inputs":{"images":["6",0],"filename_prefix":k}}}
    r=json.load(urllib.request.urlopen(urllib.request.Request(U+"/prompt",json.dumps({"prompt":g}).encode(),{"Content-Type":"application/json"}))); i=r["prompt_id"]; t=time.time()
    while True:
        h=json.load(urllib.request.urlopen(U+"/history/"+i))
        if i in h: print(k,h[i]["status"]["status_str"],round(time.time()-t),"s",flush=True); break
        time.sleep(2)
