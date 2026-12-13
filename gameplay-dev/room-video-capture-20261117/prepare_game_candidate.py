"""Adopt the verified recorded-room surface into the shared-frame app contract.

Does not replace a live job or claim physical-phone acceptance.
"""
import json
import os
import sys
from pathlib import Path

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP / 'reconstruction'))
from full_pass import finalize_candidate
from full_pass_sfm import build_sparse_localization_index_from_paths, digest_file

SOURCE = Path(__file__).resolve().parent
DENSE = SOURCE / 'dense-anchored-full-passes'
OUTPUT = APP / 'gameplay-dev/room-usability-20261117/candidate'
if OUTPUT.exists():
    raise ValueError('Candidate output must be new')
OUTPUT.mkdir(parents=True)
os.link('D:/outputs/haunt-room-full-passes-20261117/viewable/room-map.glb', OUTPUT / 'scene.glb')
for name in ('frames.json', 'cameras.json'):
    (OUTPUT / name).write_bytes((DENSE / name).read_bytes())
(OUTPUT / 'views').mkdir()
for file in (DENSE / 'views').iterdir():
    if file.is_file():
        os.link(file, OUTPUT / 'views' / file.name)
identity = digest_file(OUTPUT / 'scene.glb')
index_metadata = build_sparse_localization_index_from_paths(DENSE / 'undistorted/sparse',
    DENSE / 'undistorted/images', OUTPUT / 'localization-index.npz', identity)
report = json.loads((SOURCE / 'sfm-all-passes/solve.json').read_text())
manifest = {**report['sourceManifest'], 'jobId': 'full-pass-game-qualification-20261117'}
mesh = json.loads(Path('D:/outputs/haunt-room-full-passes-20261117/viewable/room-map.json').read_text())
result = finalize_candidate(output_dir=OUTPUT, manifest=manifest,
    source_frames_decoded=report['decodedFrames'], camera_candidates=report['selectedFrames'],
    registered_views=len(mesh['frames']), vertex_count=mesh['vertexCount'], face_count=mesh['faceCount'],
    elapsed_seconds=0, extra_diagnostics={'adoptedSurface': mesh['assets']['room-map.glb'],
        'sourceSolve': str(SOURCE / 'sfm-all-passes/solve.json'),
        'sources': report['sources'], 'localization': index_metadata,
        'scope': 'Existing recorded reconstruction; no new physical device qualification.'})
(OUTPUT / 'candidate-manifest.json').write_text(json.dumps(manifest, indent=2))
print(json.dumps({'output': str(OUTPUT), 'frameId': identity, 'index': index_metadata, 'result': result}))
