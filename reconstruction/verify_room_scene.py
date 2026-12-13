"""Check a real capture's calibrated cameras, trained splat and persistent object split."""
import argparse
import hashlib
import json
import re
import struct
from pathlib import Path

import numpy as np
from plyfile import PlyData


def verify(scene_dir):
    result = json.loads((scene_dir / 'result.json').read_text())
    room = json.loads((scene_dir / 'room/scene-index.json').read_text())
    cameras = json.loads((scene_dir / 'cameras.json').read_text())['views']
    frames = json.loads((scene_dir / 'transforms.json').read_text())['frames']
    original_path = scene_dir / 'training-room/scene.ply'
    original = PlyData.read(original_path)['vertex'].data
    assert result['backend'] == 'room-splat'
    assert len(cameras) == len(frames) == result['frameCount']
    assert all((scene_dir / f['file_path']).is_file() for f in frames)
    assert not list((scene_dir / 'training-input').rglob('*.bin')), 'Ambiguous SfM sources entered training.'
    assert len(list((scene_dir / 'training-input/images').glob('*.jpg'))) == len(frames)
    assert room['sourcePlySha256'] == hashlib.sha256(original_path.read_bytes()).hexdigest()
    assert len(original) == room['gaussianCount'] == result['gaussianCount']
    ids = [obj['id'] for obj in room['objects']]
    assert len(set(ids)) == len(ids) == result['objectCount']
    assignments = np.load(scene_dir / 'room/gaussian-objects.npz')['object_index']
    assert len(assignments) == len(original)
    background_count = int((assignments < 0).sum())
    assert len(PlyData.read(scene_dir / 'room' / room['background'])['vertex']) == background_count
    for index, obj in enumerate(room['objects']):
        selected = np.flatnonzero(assignments == index)
        exported = PlyData.read(scene_dir / 'room' / obj['ply'])['vertex'].data
        assert len(exported) == len(selected) == obj['gaussianCount']
        assert obj['observedViews'] >= 2 and obj['semanticLabel'] != 'person'
        for axis, field in enumerate(('x','y','z')):
            assert np.allclose(exported[field] + obj['center'][axis], original[field][selected], atol=2e-6)
        for field in original.dtype.names:
            if field not in ('x','y','z'):
                assert np.array_equal(exported[field], original[field][selected]), 'Object split changed its appearance.'
    memory = json.loads((scene_dir / 'room/object-memory.json').read_text())
    states = {obj['id']: obj for obj in memory['objects']}
    assert memory['engine'] == 'rtsm.WorkingMemory' and all(i in states for i in ids)
    assert all(states[i]['hits'] >= 2 for i in ids)
    glb = (scene_dir / 'scene.glb').read_bytes()
    assert struct.unpack('<4sII', glb[:12]) == (b'glTF', 2, len(glb))
    json_length = struct.unpack('<I', glb[12:16])[0]
    document = json.loads(glb[20:20+json_length])
    assert all(m['doubleSided'] and 'KHR_materials_unlit' in m['extensions'] for m in document['materials'])
    log = (scene_dir / 'training-room/training.log').read_text(encoding='utf8')
    evaluation = re.findall(r'Eval iter (\d+): PSNR ([\d.]+), ssim ([\d.]+)', log)
    assert evaluation and 'Using ply' in log, 'Training did not use the recovered geometry.'
    step, psnr, ssim = evaluation[-1]
    return {'jobId': result['jobId'], 'backend': result['backend'], 'cameraViews': len(frames),
            'gaussianCount': len(original), 'objectCount': len(ids), 'persistentObjectIds': ids,
            'segmentedFraction': room['segmentedFraction'], 'meshBytes': len(glb),
            'heldOutEvaluation': {'iteration': int(step), 'psnr': float(psnr), 'ssim': float(ssim)},
            'checks': ['camera/image correspondence', 'isolated training inputs', 'training seed used',
                       'lossless object split with local pivots', 'multi-view semantic support',
                       'persistent RTSM IDs and observations', 'native unlit double-sided mesh'],
            'limitations': ['Estimated scale and labels', 'Blur and ghosting remain in some views',
                            'Physical phone display not verified by this check']}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('scene_dir', type=Path)
    parser.add_argument('--report', type=Path, required=True)
    args = parser.parse_args()
    report = verify(args.scene_dir)
    args.report.write_text(json.dumps(report, indent=2))
    print(json.dumps(report))
