"""CPU-only tests: v1->v2 migration (synthetic + the real captured room) and the A4 benchmark harness."""
import hashlib
import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

import numpy as np

import benchmark_a4_cpu as bench
import migrate_room_package_v2 as mig
import room_package_v2 as v2

REAL = bench.REAL_ROOM_DIR


def _snapshot(root):
    return {p.name: (p.stat().st_size, p.stat().st_mtime_ns) for p in Path(root).iterdir()}


def _sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def _binding(node, forbidden, radius):
    return {'nodeId': node, 'landmarkId': None, 'position': [0, 0, 0], 'enterRadiusMeters': radius,
            'exitHysteresisMeters': 0.25, 'forbidden': forbidden, 'role': 'forbidden' if forbidden else 'patrol',
            'source': 'host_placed'}


class SyntheticMigrationTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.tmp = Path(self._tmp.name)

    def _migrate(self, use_mesh=False, **write_kw):
        src, rot = bench.write_synthetic_v1_dir(self.tmp / 'v1', **write_kw)
        before = _snapshot(src)
        package, report = mig.migrate_room_dir(src, self.tmp / 'out', use_mesh=use_mesh)
        self.assertEqual(before, _snapshot(src), 'input dataset must stay untouched')
        return src, rot, package, report

    def test_tilted_room_is_aligned_hashed_and_schema_valid(self):
        src, rot, package, report = self._migrate()
        v2.validate_room_package_v2(json.loads((self.tmp / 'out' / mig.PACKAGE_NAME).read_text()))
        for key in ('reconstructionToRoom', 'roomToReconstruction'):
            self.assertAlmostEqual(float(np.linalg.det(np.array(package[key])[:3, :3])), 1.0, places=9)
            self.assertTrue(v2.is_rigid_transform_4x4(package[key]))
        # Recorded up vector (tilted) must map to +Y in the room frame.
        up = rot @ np.array([0.0, 1.0, 0.0])
        self.assertLess(float(np.abs(np.array(package['reconstructionToRoom'])[:3, :3] @ up - [0, 1, 0]).max()), 1e-9)
        # Real hashes, relative paths, no fabricated assets.
        self.assertEqual(package['assets']['localizationIndex']['sha256'], _sha(src / 'localization-index.npz'))
        self.assertEqual(package['assets']['cameras']['sha256'], _sha(src / 'room-cameras.json'))
        self.assertIsNone(package['assets']['collision'])
        self.assertEqual(package['frameId'], 'e' * 64)
        self.assertEqual(package['tracking']['relocalizationMethod'], 'opencv-sift-pnp')
        self.assertEqual(package['tracking']['readiness'], 'unqualified')
        # Landmarks: 4 floor corners + 1 door; corner geometry is rotation invariant.
        self.assertEqual(report['landmarkCounts'], {'corner': 4, 'door': 1})
        corners = np.array([lm['position'] for lm in package['landmarks'] if lm['kind'] == 'corner'])
        self.assertLess(float(np.abs(corners[:, 1]).max()), 0.06, 'corners sit on the y=0 floor')
        dists = sorted(np.linalg.norm(corners[i] - corners[j]) for i in range(4) for j in range(i + 1, 4))
        expected = sorted([4, 4, 5, 5, np.hypot(4, 5), np.hypot(4, 5)])
        np.testing.assert_allclose(dists, expected, atol=0.1)

    def test_node_bindings_are_capped_unique_and_minotaur_only(self):
        _, _, package, report = self._migrate()
        ids = [b['nodeId'] for b in package['nodeBindings']]
        self.assertLessEqual(len(ids), 11)
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(set(ids) <= mig.MINOTAUR_NODES)
        self.assertEqual(ids[0], 'tribute-door')
        for fid in mig.FORBIDDEN_MINOTAUR_NODES:
            nb = next((b for b in package['nodeBindings'] if b['nodeId'] == fid), None)
            self.assertIsNotNone(nb, f'missing required forbidden node {fid}')
            self.assertTrue(nb['forbidden'])
            self.assertGreaterEqual(nb['enterRadiusMeters'], 1.0)
        self.assertTrue(report['forbiddenPlacementsProvisional'])
        mig.check_node_bindings(package['nodeBindings'])

    def test_forbidden_node_invariants(self):
        full_forb = [_binding(fid, True, 1.0) for fid in mig.FORBIDDEN_MINOTAUR_NODES]
        mig.check_node_bindings(full_forb + [_binding('spine', False, 0.5)])
        with self.assertRaisesRegex(ValueError, 'missing required forbidden'):
            mig.check_node_bindings([_binding('spine', False, 0.5)])
        with self.assertRaisesRegex(ValueError, 'forbidden node'):
            mig.check_node_bindings([_binding('cellar-mouth', True, 0.99)], require_forbidden=False)
        with self.assertRaisesRegex(ValueError, 'must have forbidden=True'):
            mig.check_node_bindings([_binding('cellar-mouth', False, 1.2)], require_forbidden=False)
        with self.assertRaisesRegex(ValueError, 'not a Minotaur'):
            mig.check_node_bindings([_binding('node-01', False, 1.2)], require_forbidden=False)
        with self.assertRaisesRegex(ValueError, 'duplicate'):
            mig.check_node_bindings([_binding('hall', False, 1.2), _binding('hall', False, 1.2)], require_forbidden=False)
        with self.assertRaisesRegex(ValueError, 'capped'):
            mig.check_node_bindings([_binding(f'n{i}', False, 1.2) for i in range(12)], require_forbidden=False)
        fixed = mig.enforce_forbidden_radius([_binding('cellar-mouth', True, 0.3), _binding('hall', False, 0.3)])
        self.assertEqual([b['enterRadiusMeters'] for b in fixed], [1.0, 0.3])

    def test_rotation_helper_is_proper_for_every_up_direction(self):
        rng = np.random.default_rng(1)
        ups = [np.array(v, float) for v in ([0, 1, 0], [0, -1, 0], [1, 0, 0], [0, 0, -1])] + list(rng.normal(size=(20, 3)))
        for up in ups:
            r = mig.rotation_aligning_up(up)
            self.assertAlmostEqual(float(np.linalg.det(r)), 1.0, places=9)
            np.testing.assert_allclose(r @ (up / np.linalg.norm(up)), [0, 1, 0], atol=1e-9)
        with self.assertRaises(ValueError):
            mig.rotation_aligning_up([0, 0, 0])

    def test_cameras_only_fallback_still_validates(self):
        _, _, package, report = self._migrate(with_index=False)
        self.assertEqual(report['pointSource'], 'cameras-only')
        self.assertEqual(package['landmarks'], [])
        self.assertIsNone(package['assets']['localizationIndex'])
        self.assertIsNone(package['tracking']['relocalizationMethod'])

    def test_mesh_mode_and_migrated_door_objects(self):
        objects = [{'id': 'a', 'label': 'door 1', 'position': (np.array([2.0, 1.0, 0.0]) @ bench.tilt_rotation().T).tolist(), 'hidden': False},
                   {'id': 'b', 'label': 'wall 1', 'position': [0, 0, 0], 'hidden': False},
                   {'id': 'c', 'label': 'mirror 1', 'position': (np.array([1.0, 1.0, 2.0]) @ bench.tilt_rotation().T).tolist(), 'hidden': False},
                   {'id': 'd', 'label': 'door 2', 'position': [0, 0, 0], 'hidden': True}]
        _, _, package, report = self._migrate(use_mesh=True, with_mesh=True, with_index=False, objects=objects)
        self.assertEqual(report['pointSource'], 'mesh')
        kinds = sorted(lm['kind'] for lm in package['landmarks'])
        self.assertEqual(kinds, ['corner'] * 4 + ['door', 'mirror'])
        mirror = next(lm for lm in package['landmarks'] if lm['kind'] == 'mirror')
        self.assertTrue(mirror['excludeFromLocalization'])
        self.assertNotIn(mirror['id'], [b['landmarkId'] for b in package['nodeBindings']])
        self.assertEqual(package['landmarks'][0]['source'], 'migrated_anchor')

    def test_output_inside_or_equal_to_input_is_refused(self):
        src, _ = bench.write_synthetic_v1_dir(self.tmp / 'v1')
        for bad in (src, src / 'sub'):
            with self.assertRaisesRegex(ValueError, 'outside the input'):
                mig.migrate_room_dir(src, bad)
        self.assertFalse((src / 'sub').exists())

    def test_copy_assets_and_cli(self):
        src, _ = bench.write_synthetic_v1_dir(self.tmp / 'v1')
        out = self.tmp / 'cli-out'
        buf = io.StringIO()
        with redirect_stdout(buf):
            self.assertEqual(mig.main([str(src), '--output', str(out), '--copy-assets', '--room-id', 'cli-room']), 0)
        report = json.loads(buf.getvalue())
        package = json.loads((out / mig.PACKAGE_NAME).read_text())
        self.assertEqual(package['roomId'], 'cli-room')
        self.assertAlmostEqual(report['detR'], 1.0, places=9)
        self.assertTrue((out / 'localization-index.npz').is_file())
        self.assertEqual(package['assets']['localizationIndex']['sha256'], _sha(out / 'localization-index.npz'))

    def test_non_v1_input_bad_scale_missing_up_and_overwrite_refused(self):
        src, _ = bench.write_synthetic_v1_dir(self.tmp / 'v1')
        mapfile = src / 'room-map.json'
        data = json.loads(mapfile.read_text())
        mapfile.write_text(json.dumps({**data, 'version': 2}))
        with self.assertRaises(ValueError):
            mig.migrate_room_dir(src, self.tmp / 'o1')
        mapfile.write_text(json.dumps({k: v for k, v in data.items() if k != 'up'}))
        with self.assertRaisesRegex(ValueError, 'up'):
            mig.migrate_room_dir(src, self.tmp / 'o_no_up')
        mapfile.write_text(json.dumps(data))
        with self.assertRaises(ValueError):
            mig.migrate_room_dir(src, self.tmp / 'o2', meters_per_unit=-1)
        with self.assertRaisesRegex(ValueError, 'meters_per_unit != 1.0'):
            mig.migrate_room_dir(src, self.tmp / 'o3', meters_per_unit=2.0)
        # Ancestor of input dir is refused
        with self.assertRaisesRegex(ValueError, 'outside the input'):
            mig.migrate_room_dir(src, self.tmp)
        # Silent overwrite refused without overwrite=True
        out = self.tmp / 'once'
        mig.migrate_room_dir(src, out)
        with self.assertRaises(FileExistsError):
            mig.migrate_room_dir(src, out)
        mig.migrate_room_dir(src, out, overwrite=True)


@unittest.skipUnless((REAL / 'room-map.json').is_file(), 'real captured room dataset not present')
class RealRoomMigrationTests(unittest.TestCase):
    def test_real_room_migrates_read_only_with_verified_hashes(self):
        before = _snapshot(REAL)
        with tempfile.TemporaryDirectory() as tmp:
            package, report = mig.migrate_room_dir(REAL, tmp, room_id='minotaur-room-a')
            pkg_path = Path(tmp) / mig.PACKAGE_NAME
            written = json.loads(pkg_path.read_text())
            v2.validate_room_package_v2(written)
            # Cross-language live host acceptance check against compiled host/dist/unified-haunt.js
            repo_root = Path(__file__).resolve().parent.parent
            host_dist = repo_root / 'host' / 'dist' / 'unified-haunt.js'
            if host_dist.is_file():
                import subprocess
                script = (
                    "import { readFileSync } from 'node:fs';"
                    "import { createUnifiedLanServer } from './dist/unified-haunt.js';"
                    f"const pkg = JSON.parse(readFileSync({json.dumps(str(pkg_path))}, 'utf8'));"
                    "const srv = createUnifiedLanServer({ port: 0, roomId: 'minotaur-room-a', roomPackage: pkg });"
                    "await srv.whenReady;"
                    "const live = srv.unified.getRoomPackage();"
                    "if (live.mapRevision !== pkg.mapRevision) throw new Error('rev mismatch');"
                    "await srv.close();"
                )
                proc = subprocess.run(['node', '--input-type=module', '-e', script],
                                      cwd=str(repo_root / 'host'), capture_output=True, text=True, timeout=15)
                self.assertEqual(proc.returncode, 0, f'host rejected migrated package: {proc.stderr}')
        self.assertEqual(before, _snapshot(REAL), 'D:/outputs dataset must not be modified')
        rmap = json.loads((REAL / 'room-map.json').read_text())
        self.assertEqual(package['frameId'], rmap['frameId'])
        expected_rev = max(int(rmap.get('revision', 0)), int(rmap.get('editsRevision', 0))) + 1
        self.assertEqual(package['mapRevision'], expected_rev)
        # Independent hashes: the capture's own checksums.json.
        sums = json.loads((REAL / 'checksums.json').read_text())
        self.assertEqual(package['assets']['visual']['sha256'], sums['room-map.glb']['sha256'])
        self.assertEqual(package['assets']['visual']['bytes'], sums['room-map.glb']['bytes'])
        self.assertEqual(package['assets']['cameras']['sha256'], sums['room-cameras.json']['sha256'])
        self.assertEqual(package['assets']['localizationIndex']['sha256'], sums['localization-index.npz']['sha256'])
        self.assertTrue(all(package['assets'][k] is None for k in ('collision', 'occlusion', 'frames')))
        # Geometry: det(R)=+1, recorded up -> +Y, floor corners found, bindings valid.
        rot = np.array(package['reconstructionToRoom'])[:3, :3]
        self.assertAlmostEqual(float(np.linalg.det(rot)), 1.0, places=9)
        np.testing.assert_allclose(rot @ (np.array(rmap['up']) / np.linalg.norm(rmap['up'])), [0, 1, 0], atol=1e-9)
        self.assertGreaterEqual(report['landmarkCounts'].get('corner', 0), 2)
        self.assertGreaterEqual(report['landmarkCounts'].get('door', 0), 1)
        mig.check_node_bindings(package['nodeBindings'])
        self.assertEqual(package['reconstructionBackend'], 'manual')
        self.assertEqual(package['tracking']['readiness'], 'unqualified')
        self.assertFalse(package['tracking']['physicalPhoneQualified'])
        self.assertLess(report['timingsMs']['total'], 15000)


class BenchmarkTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = bench.run_benchmark(fast=True, real_dir=REAL)

    def test_relocalization_metrics_and_portrait_round_trip(self):
        reloc = self.report['relocalization']
        self.assertGreaterEqual(reloc['overall']['localizedRate'], 0.8)
        self.assertTrue(reloc['overall']['allDetRPlusOne'])
        self.assertLess(reloc['overall']['translationMm']['median'], 25.0)
        self.assertLess(reloc['overall']['rotationDeg']['median'], 1.0)
        self.assertLess(reloc['overall']['reprojectionPx']['median'], 2.0)
        for key in ('0deg', '90deg', '270deg'):
            part = reloc['byOrientation'][key]
            self.assertGreaterEqual(part['localizedRate'], 2 / 3, key)
            self.assertTrue(part['allDetRPlusOne'], key)
            self.assertLess(part['rotationDeg']['median'], 1.0, key)
            self.assertLess(part['reprojectionPx']['median'], 2.0, key)
            self.assertGreater(part['inliers']['min'], 20, key)
        conc = reloc['concurrency']
        self.assertGreater(conc['serializedQps'], 0)
        self.assertGreater(conc['parallelThreadsQps'], 0)
        self.assertGreaterEqual(conc['parallelLocalizedRate'], 0.75)

    def test_migration_section_has_landmark_counts(self):
        mg = self.report['migration']
        for name in ('synthetic-small', 'synthetic-medium'):
            self.assertEqual(mg[name]['landmarkCounts'], {'corner': 4, 'door': 1})
            self.assertAlmostEqual(mg[name]['detR'], 1.0, places=9)
            self.assertGreater(mg[name]['timingsMs']['total'], 0)
        if REAL.is_dir():
            self.assertGreaterEqual(mg['real-room']['landmarkTotal'], 3)
            self.assertAlmostEqual(mg['real-room']['detR'], 1.0, places=9)

    def test_license_gate_and_cpu_only(self):
        gate = self.report['licenseGate']
        self.assertTrue(gate['passed'], gate)
        for name in ('mast3r', 'superpoint', 'orb-slam3', 'yolo-world', 'segformer'):
            self.assertTrue(gate['checks'][f'feature-backend-not-creatable:{name}'])
        self.assertTrue(gate['checks']['room-objects-blocks-segformer'] or 'room-objects-blocks-segformer' in gate['skipped'])
        self.assertEqual(gate['gpuModulesLoaded'], [])
        self.assertTrue(self.report['cpuOnly'])
        self.assertEqual(self.report['cudaVisibleDevices'], '')
        for module in bench.GPU_MODULES:
            self.assertNotIn(module, sys.modules)

    def test_report_is_json_and_cli_writes_report_file(self):
        json.dumps(self.report, allow_nan=False)
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / 'report.json'
            with redirect_stdout(io.StringIO()):
                code = bench.main(['--fast', '--real-dir', str(Path(tmp) / 'missing'), '--report', str(target)])
            self.assertEqual(code, 0)
            written = json.loads(target.read_text())
            self.assertEqual(written['migration']['real-room'], {'skipped': 'dataset not present'})


if __name__ == '__main__':
    unittest.main()
