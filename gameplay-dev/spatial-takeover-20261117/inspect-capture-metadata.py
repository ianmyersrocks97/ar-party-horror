"""Check whether the saved phone recording contains location metadata; do not log coordinates."""
import json
import os
import sqlite3
from pathlib import Path
import av

database = Path(os.environ['LOCALAPPDATA']) / 'Haunt/RoomMapper/data/ar-party-horror.db'
with sqlite3.connect(database.as_uri() + '?mode=ro', uri=True) as connection:
    clips = connection.execute("SELECT file_path FROM clips WHERE set_id LIKE '384TGS-%'").fetchall()
results = []
for (filename,) in clips:
    with av.open(filename) as video:
        metadata = dict(video.metadata)
        for stream in video.streams:
            metadata.update(stream.metadata)
        location_keys = [key for key in metadata if any(word in key.lower() for word in ('location', 'latitude', 'longitude', 'gps'))]
        results.append({'durationSeconds': video.duration / av.time_base if video.duration else None,
                        'metadataKeys': sorted(metadata), 'hasLocationMetadata': bool(location_keys),
                        'locationKeys': location_keys})
evidence = {'source': 'Existing actual phone upload, inspected locally with PyAV', 'clips': results,
            'coordinatesLogged': False, 'gpsInferred': False}
Path(__file__).with_name('capture-metadata-verification.json').write_text(json.dumps(evidence, indent=2))
print(json.dumps(evidence))
