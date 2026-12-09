"""Change only standard GLB material flags; retain original mesh binary bytes."""
import hashlib
import json
from pathlib import Path
import struct
import sys

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root.parents[1]/'reconstruction'))
from reconstruct import room_materials

evidence = []
for name, kind in ((name, kind) for name in ('upstream-control', 'upstream-clip1-shared-camera')
                   for kind in ('mesh', 'pointcloud')):
    original = root/name/('upstream-'+kind+'.glb')
    data = original.read_bytes()
    magic, version, length, size, kind = struct.unpack('<4sIIII',data[:20])
    assert magic == b'glTF' and version == 2 and length == len(data) and kind == 0x4e4f534a
    document = json.loads(data[20:20+size])
    previous = json.loads(json.dumps(document))
    room_materials(document)
    packed = json.dumps(document,separators=(',',':')).encode()
    packed += b' '*((-len(packed))%4)
    remaining = data[20+size:]
    repaired = struct.pack('<4sIIII',magic,version,20+len(packed)+len(remaining),len(packed),kind)+packed+remaining
    output = root/name/('native-unlit.glb' if kind == 'mesh' else 'native-unlit-points.glb')
    output.write_bytes(repaired)
    for before, after in zip(previous['meshes'], document['meshes']):
        for first, second in zip(before['primitives'], after['primitives']):
            assert {k:v for k,v in first.items() if k != 'material'} == {k:v for k,v in second.items() if k != 'material'}
    assert document['accessors'] == previous['accessors']
    assert document['bufferViews'] == previous['bufferViews']
    evidence.append({'name':name,'kind':kind,'meshBinaryUnchanged':True,
                     'meshBinarySha256':hashlib.sha256(remaining).hexdigest(),
                     'originalMaterials':previous.get('materials'),
                     'patchedMaterials':document.get('materials'),
                     'originalAttributes':previous['meshes'][0]['primitives'][0]['attributes']})
(root/'material-check-evidence.json').write_text(json.dumps(evidence,indent=2))
files = [
    {'name':'control-unlit','file':str(root/'upstream-control/native-unlit.glb'),
     'cameraPosition':[0,0,0],'cameraForward':[0,0,1]},
    {'name':'room-unlit','file':str(root/'upstream-clip1-shared-camera/native-unlit.glb'),
     'cameraPosition':[0,0,0],'cameraForward':[0,0,1]},
    {'name':'control-points','file':str(root/'upstream-control/native-unlit-points.glb'),
     'cameraPosition':[0,0,0],'cameraForward':[0,0,1]},
    {'name':'room-points','file':str(root/'upstream-clip1-shared-camera/native-unlit-points.glb'),
     'cameraPosition':[0,0,0],'cameraForward':[0,0,1]},
]
(root/'native-material-config.json').write_text(json.dumps({'output':str(root),'report':'native-material.json','files':files},indent=2))
print('Prepared unlit native check with identical original mesh buffers.')
