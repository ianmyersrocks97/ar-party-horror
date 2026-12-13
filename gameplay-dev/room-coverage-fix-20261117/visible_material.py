import json
import struct
import sys
from pathlib import Path

root = Path(__file__).parent
sys.path.insert(0, str(root.parent.parent / 'reconstruction'))
from reconstruct import room_materials
source = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('C:/Users/ianmy/AppData/Local/Haunt/RoomMapper/data/maps/map-Ohv3xF/output/scene.glb')
data = source.read_bytes()
size = struct.unpack_from('<I', data, 12)[0]
document = json.loads(data[20:20+size])
room_materials(document)
encoded = json.dumps(document, separators=(',', ':')).encode()
encoded += b' ' * (-len(encoded) % 4)
tail = data[20+size:]
destination = root / (sys.argv[2] if len(sys.argv) > 2 else 'baseline-visible.glb')
destination.write_bytes(struct.pack('<III', 0x46546c67, 2, 20+len(encoded)+len(tail)) + struct.pack('<II', len(encoded), 0x4e4f534a) + encoded + tail)
if len(sys.argv) == 1:
    (root / 'coverage-config.json').write_text(json.dumps({'output': str(root), 'report': 'baseline-native.json', 'files': [
        {'name': 'original-native', 'file': str(source)}, {'name': 'visible-material-native', 'file': str(destination)}]}))
print('Prepared native baseline comparison')
