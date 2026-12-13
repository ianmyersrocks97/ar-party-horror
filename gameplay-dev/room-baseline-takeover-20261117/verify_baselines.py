import hashlib
import json
from pathlib import Path
import struct
import subprocess

root = Path(__file__).resolve().parent
records = {}
for name in ('upstream-clip1', 'upstream-control', 'upstream-clip1-shared-camera'):
    directory = root/name
    record = json.loads((directory/'baseline.json').read_text())
    assert record['status'] == 'complete', name
    for filename, expected in record['artifacts'].items():
        path = directory/filename
        assert path.stat().st_size == expected['bytes']
        assert hashlib.sha256(path.read_bytes()).hexdigest() == expected['sha256']
        if path.suffix == '.glb':
            with path.open('rb') as stream:
                magic, version, length, chunk_length, kind = struct.unpack('<4sIIII', stream.read(20))
                assert magic == b'glTF' and version == 2 and length == path.stat().st_size and kind == 0x4e4f534a
                model = json.loads(stream.read(chunk_length))
                assert model.get('meshes') and model.get('accessors')
    records[name] = record
assert records['upstream-clip1']['selectedFrames'] == records['upstream-clip1-shared-camera']['selectedFrames']
subprocess.run(['git', '-C', 'D:/Repos/mast3r', 'diff', '--exit-code', 'HEAD', '--',
                'mast3r/demo.py', 'mast3r/cloud_opt/sparse_ga.py'], check=True, capture_output=True)
report = {'result': 'PASS', 'artifactsVerified': sum(len(r['artifacts']) for r in records.values()),
    'stockVideoViews': len(records['upstream-clip1']['selectedFrames']),
    'stockControlViews': len(records['upstream-control']['selectedFrames']),
    'sameSourceFramesForSharedCalibration': True, 'originalDemoAndOptimizerUnchanged': True,
    'qualification': 'Artifact integrity and source identity only. Not a visual or physical-map acceptance.'}
(root/'artifact-verification.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=2))
