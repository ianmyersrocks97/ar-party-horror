"""Summarize existing geometric evidence without GPU work or database writes."""
import importlib.util
import json
from pathlib import Path
import sqlite3

root = Path(__file__).resolve().parents[2]
repo = Path('D:/Repos/vid2scene/vid2scene_core/reduce_colmap_points.py')
spec = importlib.util.spec_from_file_location('portable_colmap', repo)
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)
scene = root/'gameplay-dev/gaussian-integration-20261117/runtime-384TGS'
report = {'scope': 'Existing reconstruction diagnostics; original clips and live maps untouched.', 'sparseComponents': []}
for directory in sorted((scene/'colmap_workspace/sparse').glob('*')):
    if not (directory/'images.bin').is_file():
        continue
    images = reader.read_images_binary(directory/'images.bin')
    points = reader.read_points3D_binary(directory/'points3D.bin')
    clips = {}
    for image in images.values():
        prefix = image.name.split('_')[0]
        clips[prefix] = clips.get(prefix, 0)+1
    report['sparseComponents'].append({'component': directory.name,
        'registeredCameras': len(images), 'triangulatedPoints': len(points), 'camerasByClip': clips})
database = scene/'colmap_workspace/database.db'
with sqlite3.connect(database.as_uri()+'?mode=ro', uri=True) as db:
    report['sourceFrames'] = db.execute('select count(*) from images').fetchone()[0]
    report['verifiedPairs'] = db.execute('select count(*) from two_view_geometries where rows > 0').fetchone()[0]
    report['pairsWithAtLeast30Inliers'] = db.execute('select count(*) from two_view_geometries where rows >= 30').fetchone()[0]
candidate = root/'gameplay-dev/room-usability-fix-20261117/candidate/output'
quality = json.loads((candidate/'geometry-quality.json').read_text())
import numpy as np
archives = sorted((candidate/'pose-data').glob('*.npz'))
total_pixels = sum(np.load(path, allow_pickle=False)['mask'].size for path in archives)
report['candidateMesh'] = {'views': len(archives), 'supportedPixels': quality['supportedCount'],
    'totalViewPixels': total_pixels, 'supportedFractionOfAllImagePixels': quality['supportedCount']/total_pixels,
    'viewsWithNoSupportedPoints': sum(n == 0 for n in quality['perViewSupport'])}
destination = Path(__file__).with_name('existing-geometry-evidence.json')
destination.write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=2))
