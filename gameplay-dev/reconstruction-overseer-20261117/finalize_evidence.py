"""Assert completed evidence and record the exact final source/artifact identities."""
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path('D:/AR-Party-Horror')
sys.path.insert(0, str(ROOT / 'reconstruction'))
from room_package import compute_file_sha256

EVIDENCE = Path(__file__).resolve().parent
load = lambda path: json.loads((EVIDENCE / path).read_text(encoding='utf-8'))
before, after = load('before.json'), load('after-restart.json')
for field in ('sourceClips', 'retainedJobs', 'retainedArtifacts'):
    assert before[field] == after[field], field + ' changed'
flow, restart = load('real-flow-verification.json'), load('real-flow-restart-verification.json')
assert flow['pass'] and restart['pass'] and restart['sameJobAndDownloadedBytesAfterRestart']
analysis = load('apache-final-analysis-12/benchmark.json')
smoke = load('benchmark-smoke-4/benchmark.json')
assert analysis['benchmarkStatus'] == smoke['benchmarkStatus'] == 'success'
assert analysis['analysis']['frameCount'] == 12 and smoke['analysis']['frameCount'] == 4
assert smoke['processExitCode'] == 0
assert analysis['analysis']['backend'] == smoke['analysis']['backend'] == 'mapanything-apache'
assert set(flow['source'][i]['sha256'] for i in range(2)) == set(smoke['sourceVideoHashes'].values())
with urllib.request.urlopen('http://127.0.0.1:61469/api/room-mapper', timeout=5) as response:
    mapper = json.load(response)
assert mapper['reconstructionBackend'] == 'mapanything-apache' and mapper['maxFrames'] == 12
with urllib.request.urlopen('http://127.0.0.1:3000/health', timeout=5) as response:
    house = response.status
assert house == 200
sources = ['host/run-room-mapper.mjs', 'host/src/server.ts', 'host/src/desktop-routes.ts',
           'host/test/reconstruction-license-policy.test.mjs', 'reconstruction/reconstruct.py',
           'reconstruction/room_package.py', 'reconstruction/test_room_package.py',
           'reconstruction/tools/benchmark_room.py', 'reconstruction/test_benchmark_room.py']
report = {'checkedAt': datetime.now(timezone.utc).isoformat(),
          'sourceBase': 'dirty master 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76; no remote',
          'mapper': mapper, 'mapperUrl': 'http://localhost:61469/map', 'houseHealth': house,
          'checks': {'typeScript': 'pass', 'realServerPolicyTests': 3, 'selectedHostRegressions': 30,
                     'packageMeshPackagingTrackedInputTests': 15, 'materialTest': 1,
                     'benchmarkBehaviorTests': 6, 'sourceImageIntrinsicsSelfCheck': 'pass',
                     'originalVideoHttpGpuDownload': 'pass', 'newRoomRestartAndDownload': 'pass',
                     'originalRoomPreservedAcrossRestart': 'pass', 'realBenchmarkCliFourFrames': 'pass',
                     'realBenchmarkReadOnlyTwelveFrameAnalysis': 'pass'},
          'roomQualityAccepted': False, 'physicalPhoneQualified': False,
          'qualityEvidence': 'Recorded-camera vertex projections contain inconsistent overlapping geometry; no metric/physics/AR acceptance',
          'primaryRun': load('apache-room-12/result.json')['measurements'],
          'benchmarkSmoke': {'elapsedSeconds': smoke['elapsedSeconds'], 'measurements': smoke['analysis'].get('measurements')},
          'sourceHashes': {name: compute_file_sha256(ROOT / name) for name in sources},
          'licenseAuditSha256': compute_file_sha256(EVIDENCE / 'license-audit.json'),
          'workerDisposition': 'Three NVIDIA Lightning tasks completed; SuperVL repair stopped after real-check defects; final corrections reviewed/executed by root; no active workers',
          'publicPublicationPerformed': False, 'commitOrPrCreated': False}
destination = EVIDENCE / 'FINAL-VERIFICATION.json'
with destination.open('x', encoding='utf-8') as stream:
    json.dump(report, stream, indent=2, allow_nan=False)
print(json.dumps({'verified': True, 'evidence': str(destination), 'roomQualityAccepted': False}))
