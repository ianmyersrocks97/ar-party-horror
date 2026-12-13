"""Show a small decimated copy of the actual mesh inside the conversation."""
import base64
import html
import json
from pathlib import Path
import sys
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'reconstruction/.fusion-runtime'))
import open3d as o3d

source,output=map(Path,sys.argv[1:3])
mesh=o3d.io.read_triangle_mesh(str(source))
original_faces=len(mesh.triangles)
mesh=mesh.simplify_quadric_decimation(target_number_of_triangles=30000)
mesh.remove_unreferenced_vertices()
points=np.asarray(mesh.vertices)
faces=np.asarray(mesh.triangles)
colors=np.uint8(np.clip(np.asarray(mesh.vertex_colors),0,1)*255)
if len(points)>65535:raise ValueError('Preview exceeds portable 16-bit vertex indexing')
minimum,maximum=points.min(0),points.max(0)
span=np.maximum(maximum-minimum,1e-8)
quantized=np.uint16(np.round((points-minimum)/span*65535))
encode=lambda array:base64.b64encode(array.tobytes()).decode()
data={'positions':encode(quantized.astype('<u2')),'colors':encode(colors),'indices':encode(faces.astype('<u2')),
      'min':minimum.tolist(),'span':span.tolist(),'center':((minimum+maximum)/2).tolist(),'radius':float(np.max(span)/2)}
caption='Your room · mesh preview from 172 connected views · estimated scale'
template=Path(__file__).with_name('room-preview.template.html').read_text()
content=template.replace('__CAPTION__',html.escape(caption)).replace('__POINT_DATA__',json.dumps(data,separators=(',',':')))
if len(content.encode())>1000000:raise ValueError('Preview is too large')
output.write_text(content,encoding='utf-8')
print(json.dumps({'sourceFaces':original_faces,'previewFaces':len(faces),'previewVertices':len(points),'bytes':len(content.encode()),'path':str(output.resolve())}))
