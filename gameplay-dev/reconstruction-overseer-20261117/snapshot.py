"""Read-only provenance snapshot for the overseer takeover and local restart."""
import hashlib
import json
import sqlite3
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path('D:/AR-Party-Horror')
MANIFEST = ROOT / 'gameplay-dev/room-usability-fix-20261117/candidate/manifest.json'
DATABASE = Path('C:/Users/ianmy/AppData/Local/Haunt/RoomMapper/data/ar-party-horror.db')


def digest(file):
    h = hashlib.sha256()
    with file.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(chunk)
    return {'path': str(file), 'bytes': file.stat().st_size, 'sha256': h.hexdigest()}


def snapshot():
    manifest = json.loads(MANIFEST.read_text(encoding='utf-8'))
    data = {'createdAt': datetime.now(timezone.utc).isoformat(), 'sourceManifest': digest(MANIFEST)}
    data['sourceClips'] = [dict(clipId=clip['clipId'], **digest(Path(clip['filePath']))) for clip in manifest['clips']]
    with sqlite3.connect(DATABASE.as_uri() + '?mode=ro', uri=True) as db:
        db.row_factory = sqlite3.Row
        data['activeJobs'] = [dict(row) for row in db.execute("SELECT job_id,status FROM jobs WHERE status IN ('running','awaiting_backend')")]
        data['retainedJobs'] = [dict(row) for row in db.execute('SELECT job_id,set_id,status,revision,updated_at,output_directory FROM jobs WHERE set_id=? ORDER BY job_id', (manifest['setId'],))]
    files = []
    for row in data['retainedJobs']:
        if row['output_directory']:
            output = Path(row['output_directory'])
            for name in ('result.json', 'scene.glb', 'cameras.json', 'room/scene-index.json', 'room/edits.json', 'room/spatial.json'):
                candidate = output / name
                if candidate.is_file():
                    files.append(digest(candidate))
    data['retainedArtifacts'] = files
    for key, url in [('mapper', 'http://127.0.0.1:61469/api/room-mapper'), ('house', 'http://127.0.0.1:3000/health')]:
        with urllib.request.urlopen(url, timeout=5) as response:
            data[key] = {'status': response.status, 'json': json.load(response)}
    return data


if __name__ == '__main__':
    target = Path(sys.argv[1])
    document = snapshot()
    with target.open('x', encoding='utf-8') as stream:
        json.dump(document, stream, indent=2, allow_nan=False)
    print(json.dumps({'snapshot': str(target), 'activeJobs': document['activeJobs'], 'retainedJobs': len(document['retainedJobs']), 'retainedArtifacts': len(document['retainedArtifacts']), 'sourceClips': len(document['sourceClips']), 'mapper': document['mapper'], 'house': document['house']}))
