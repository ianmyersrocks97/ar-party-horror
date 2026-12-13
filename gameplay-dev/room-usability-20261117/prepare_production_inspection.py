"""Adapt the new production output to the existing projection inspector."""
import hashlib
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP = ROOT.parents[1]
source = APP / 'reconstruction/output/full-pass-production-20261117'
output = ROOT / 'production-viewable'
output.mkdir()
result = json.loads((source / 'result.json').read_text())
scene = source / 'scene.glb'
with scene.open('rb') as stream:
    digest = hashlib.file_digest(stream, 'sha256').hexdigest()
os.link(scene, output / 'room-map.glb')
metadata = {'frames': json.loads((source / 'frames.json').read_text()),
            'cameras': json.loads((source / 'cameras.json').read_text()),
            'assets': {'room-map.glb': {'bytes': scene.stat().st_size, 'sha256': digest}},
            'vertexCount': result['vertexCount'], 'faceCount': result['faceCount'],
            'sourcePackage': {}, 'physicalPhoneQualified': False, 'unitsMeasured': False}
(output / 'room-map.json').write_text(json.dumps(metadata, indent=2))
print(output)
