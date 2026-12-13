import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

from tracked_scan import _read_archive, import_tracked_scan


def fixture(path, mutate=None, duplicate=False):
    frames, files = [], {}
    w, h = 160, 120
    rgb = io.BytesIO()
    Image.new('RGB', (w, h), (120, 80, 60)).save(rgb, format='JPEG')
    rot = np.diag([-1., -1., 1.])
    for i in range(8):
        pose = np.eye(4); pose[:3, :3] = rot; pose[0, 3] = i * .1
        frames.append({'rgb':f'rgb/{i:04d}.jpg','width':w,'height':h,
            'depth':f'depth/{i:04d}.f32','depthWidth':w,'depthHeight':h,
            'intrinsics':[100,0,80,0,100,60,0,0,1],
            'depthIntrinsics':[100,0,80,0,100,60,0,0,1],
            'worldFromCamera':pose.ravel().tolist(),'cameraTimestampSeconds':i+1.,'depthTimestampSeconds':i+1.,'trackingState':'tracking'})
        files[f'rgb/{i:04d}.jpg'] = rgb.getvalue()
        files[f'depth/{i:04d}.f32'] = np.full((h,w), 2, dtype='<f4').tobytes()
    doc={'schema':'haunt-tracked-scan/v1','units':'meters','coordinateSystem':'right-handed-y-up','cameraConvention':'opencv','source':'arcore-environment-depth','up':[0,1,0],'worldToGlb':np.eye(4).tolist(),'physicalPhoneQualified':False,'frames':frames}
    if mutate: mutate(doc, files)
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('scan.json', json.dumps(doc))
        for n,b in files.items(): z.writestr(n,b)
        if duplicate: z.writestr('scan.json', json.dumps(doc))


class TrackedScanValidationTests(unittest.TestCase):
    def check_bad(self, change=None, duplicate=False):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'bad.zip'; fixture(path, change, duplicate)
            with self.assertRaises(ValueError): _read_archive(path)
            self.assertEqual(list(Path(d).iterdir()), [path])

    def test_translated_metric_views_validate(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'ok.zip'; fixture(path)
            doc, frames=_read_archive(path)
            self.assertEqual(len(frames), 8)
            self.assertAlmostEqual(float(frames[0][3][40,40]), 2.)
            self.assertAlmostEqual(float(frames[-1][-1][0,3]), .7)

    def test_import_exports_metric_geometry_and_camera_bundle(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'ok.zip'; fixture(path)
            out=Path(d)/'room'
            meta=import_tracked_scan(path, out)
            self.assertEqual(meta['method'], 'arcore-depth')
            self.assertEqual(meta['frames_used'], 8)
            self.assertGreaterEqual(meta['geometry']['supportedCount'], 5000)
            self.assertTrue((out/'scene.glb').is_file())
            self.assertTrue((out/'sparse/0/cameras.bin').is_file())
            self.assertTrue((out/'sparse/0/images.bin').is_file())
            self.assertTrue((out/'sparse/0/points3D.bin').is_file())
            self.assertEqual(json.loads((out/'camera-source.json').read_text())['source'], 'arcore-depth')
            self.assertEqual(len(list((out/'images').glob('*.jpg'))), 8)

    def test_invalid_pose_timestamp_tracking_and_depth(self):
        self.check_bad(lambda doc, files: doc['frames'][0]['worldFromCamera'].__setitem__(0, 3))
        self.check_bad(lambda doc, files: doc['frames'][2].__setitem__('depthTimestampSeconds', 3.1))
        self.check_bad(lambda doc, files: doc['frames'][2].__setitem__('trackingState', 'limited'))
        self.check_bad(lambda doc, files: files.__setitem__('depth/0000.f32', np.full((120,160), 9, dtype='<f4').tobytes()))

    def test_traversal_and_duplicate_names_rejected(self):
        self.check_bad(lambda doc, files: doc['frames'][0].__setitem__('rgb', '../rgb.jpg'))
        self.check_bad(duplicate=True)


if __name__ == '__main__':
    unittest.main()
