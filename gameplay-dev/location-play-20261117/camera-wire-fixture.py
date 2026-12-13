import base64
import json
import sys
from pathlib import Path
import cv2
import numpy as np
scene=Path(sys.argv[1])
view=next(v for v in json.loads((scene/'cameras.json').read_text())['views'] if v['name']=='clip00_frame_00193.jpg')
image=cv2.imread(str(scene/'images'/view['name']))
height,width=image.shape[:2]
out_width,out_height=round(width*min(1,960/max(width,height))),round(height*min(1,960/max(width,height)))
image=cv2.resize(image,(out_width,out_height));ok,jpeg=cv2.imencode('.jpg',image,[cv2.IMWRITE_JPEG_QUALITY,75]);assert ok
k=np.array(view['intrinsics']);k[0]*=out_width/width;k[1]*=out_height/height
manifest=json.loads((scene/'room/scene-index.json').read_text())
print(json.dumps({'frameId':manifest['sourcePlySha256'],'width':out_width,'height':out_height,'intrinsics':k.ravel().tolist(),'jpegBase64':base64.b64encode(jpeg).decode()}))
