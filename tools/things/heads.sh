cd /c/haunt-work/items
H=$(grep -v '^#' heads.txt | awk -F';' 'NF>3{print $4}'); B="/c/Program Files/Blender Foundation/Blender 4.5/blender.exe"
"$B" -b -P prep.py -- 0 1 $H > prepx.log 2>&1; grep "PREPDONE\|Traceback\|Error" prepx.log
"$B" -b -P metrics.py 2>&1 | grep "METRICS\|Error\|Trace" | cut -c1-60; python things.py C:/haunt-work/native-urp/phone/Assets/Resources/Things/things.json | head -1 | cut -c1-30
python - <<'P'
import json
from PIL import Image,ImageDraw
M=json.load(open('metrics.json')); o=Image.new('RGB',(2040,2160)); D=ImageDraw.Draw(o)
for k in range(67):
    g='head-%02d'%(k+1); x,y=170*(k%12),360*(k//12)
    for v in(0,2):
        yy=y+(172 if v else 0); o.paste(Image.open(f'depth/{g}.{v}.png').convert('RGB').resize((170,170)),(x,yy))
        for n in('chin','eye'): q=yy+85-M[g][n]/1.06*170; D.line((x,q,x+165,q),fill='red')
o.save('t.jpg')
P
