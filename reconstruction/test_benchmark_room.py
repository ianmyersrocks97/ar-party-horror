import contextlib
import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
import trimesh

sys.path.insert(0, str(Path(__file__).resolve().parent / 'tools'))
import benchmark_room as benchmark


class BenchmarkTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='haunt-benchmark-')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.input = self.root / 'original.mp4'
        self.input.write_bytes(b'original-video-bytes')
        self.manifest = {'jobId':'j', 'setId':'s', 'revision':1, 'clips':[{'clipId':'c', 'filePath':str(self.input)}]}
        self.manifest_path = self.root / 'manifest.json'
        self.manifest_path.write_text(json.dumps(self.manifest))
        self.room = self.root / 'room'
        self.room.mkdir()
        scene = trimesh.Scene()
        scene.add_geometry(trimesh.creation.box(), geom_name='a')
        transform = np.eye(4)
        transform[0, 3] = 4
        scene.add_geometry(trimesh.creation.box(), geom_name='b', transform=transform)
        scene.export(self.room / 'scene.glb')
        self.result = {'status':'reconstruction_preview', 'backend':'mapanything-apache', 'jobId':'j',
                       'setId':'s', 'revision':1, 'frameCount':4, 'clipCount':1, 'vertexCount':16, 'faceCount':24}
        self.cameras = {'convention':'OpenCV camera-to-world', 'worldToGlb':np.eye(4).tolist(), 'views':[]}
        self.frames = []
        for index in range(4):
            self.cameras['views'].append({'viewIndex':index, 'clipId':'c', 'cameraToWorldOpenCV':np.eye(4).tolist()})
            self.frames.append({'viewIndex':index, 'clipId':'c', 'frameIndex':index, 'image':'view.png', 'numeric':'view.npz'})
        (self.room / 'view.png').write_bytes(b'input-image-fixture')
        (self.room / 'view.npz').write_bytes(b'input-numeric-fixture')
        self.save()

    def save(self):
        for name, value in [('result',self.result), ('cameras',self.cameras), ('frames',self.frames)]:
            (self.room / (name+'.json')).write_text(json.dumps(value), encoding='utf-8')

    def call(self, *args):
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return benchmark.main(list(args))

    def test_actual_cli_persists_transformed_bounds_and_real_topology(self):
        output = self.root / 'analysis'
        result = subprocess.run([sys.executable, str(Path(benchmark.__file__)), '--analyze-dir', str(self.room),
            '--output-dir', str(output)], capture_output=True, text=True, timeout=15)
        self.assertEqual(result.returncode, 0, result.stderr+result.stdout)
        report = json.loads((output / 'benchmark.json').read_text())
        analysis = report['analysis']
        self.assertEqual(analysis['componentCount'], 2)
        self.assertEqual(analysis['largestFaceFraction'], .5)
        np.testing.assert_allclose(analysis['boundsScene'], [[-.5,-.5,-.5], [4.5,.5,.5]])
        self.assertEqual(analysis['finitePoseCount'], 4)
        self.assertIsNone(report['scaleConfidence'])
        self.assertFalse(report['arAlignmentVerified'])
        self.assertEqual([file.name for file in output.iterdir()], ['benchmark.json'])

    def test_isolated_triangles_are_individual_components(self):
        mesh = trimesh.Trimesh(vertices=[[0,0,0],[1,0,0],[0,1,0],[3,0,0],[4,0,0],[3,1,0]],
                              faces=[[0,1,2],[3,4,5]], process=False)
        mesh.export(self.room / 'scene.glb')
        self.result.update(vertexCount=6, faceCount=2)
        self.save()
        self.assertEqual(benchmark.analyze_result_dir(self.room)['componentCount'], 2)

    def test_malformed_outputs_produce_failure_report(self):
        for index, failure in enumerate(('missing-mesh', 'invalid-transform', 'missing-view', 'unsafe-frame', 'wrong-count')):
            self.save()
            target = self.root / ('bad-'+str(index))
            shutil.copytree(self.room, target)
            if failure == 'missing-mesh':
                (target / 'scene.glb').unlink()
            elif failure == 'invalid-transform':
                cameras = dict(self.cameras, worldToGlb=[[float('nan')]*4]*4)
                (target / 'cameras.json').write_text(json.dumps(cameras))
            elif failure == 'missing-view':
                (target / 'cameras.json').write_text(json.dumps(dict(self.cameras, views=[])))
            elif failure == 'unsafe-frame':
                frames = [dict(frame) for frame in self.frames]
                frames[0]['image'] = '../original.mp4'
                (target / 'frames.json').write_text(json.dumps(frames))
            else:
                (target / 'result.json').write_text(json.dumps(dict(self.result, faceCount=123)))
            output = self.root / ('failure-'+str(index))
            self.assertEqual(self.call('--analyze-dir',str(target),'--output-dir',str(output)), 1)
            self.assertEqual(json.loads((output / 'benchmark.json').read_text())['benchmarkStatus'], 'failed')

    def test_run_command_and_identity_validation(self):
        for mismatch in (False, True):
            output = self.root / ('run-bad' if mismatch else 'run-good')
            def fake_run(command, **kwargs):
                self.assertEqual(command[0], sys.executable)
                self.assertEqual(Path(command[3]), benchmark.RECONSTRUCTION_ROOT / 'reconstruct.py')
                self.assertIn('--manifest', command)
                self.assertNotIn('--timeout', command)
                self.assertEqual(kwargs['timeout'], 600)
                destination = Path(command[command.index('--output-dir')+1])
                shutil.copytree(self.room, destination)
                if mismatch:
                    result = dict(self.result, jobId='wrong-job')
                    (destination / 'result.json').write_text(json.dumps(result))
                return subprocess.CompletedProcess(command, 0, stdout='actual child log', stderr='')
            with patch.object(benchmark.subprocess,'run',side_effect=fake_run):
                code = self.call('--manifest',str(self.manifest_path),'--output-dir',str(output))
            self.assertEqual(code, 1 if mismatch else 0)
            self.assertEqual((output / 'stdout.log').read_text(), 'actual child log')
            self.assertEqual(self.input.read_bytes(), b'original-video-bytes')

    def test_nonzero_and_timeout_keep_diagnostics_and_fail(self):
        for timed_out in (False, True):
            output = self.root / ('timeout' if timed_out else 'nonzero')
            failure = subprocess.TimeoutExpired(['child'],600,output=b'partial stdout',stderr=b'partial error')
            with patch.object(benchmark.subprocess,'run',side_effect=failure if timed_out else None,
                              return_value=subprocess.CompletedProcess(['child'],7,stdout='partial stdout',stderr='partial error')):
                self.assertEqual(self.call('--manifest',str(self.manifest_path),'--output-dir',str(output)), 1)
            report = json.loads((output / 'benchmark.json').read_text())
            self.assertEqual(report['processExitCode'], -1 if timed_out else 7)
            self.assertIn('partial stdout', (output / 'stdout.log').read_text())

    def test_existing_output_is_never_changed(self):
        before = (self.room / 'scene.glb').read_bytes()
        self.assertEqual(self.call('--manifest',str(self.manifest_path),'--output-dir',str(self.room)), 2)
        self.assertEqual(before, (self.room / 'scene.glb').read_bytes())


if __name__ == '__main__':
    unittest.main()
