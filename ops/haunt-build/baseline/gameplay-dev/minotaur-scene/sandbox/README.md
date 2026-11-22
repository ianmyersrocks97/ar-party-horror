# Metric sandbox

The sandbox uses authored metres in a right-handed frame (+X right, +Y up, -Z forward). Its origin is the documented floor reference. The pose is a simulated graph-node pose, not physical AR tracking or alignment. Select a role, edit its X/Y/Z coordinates, Apply, then Save; Reload restores the saved revision. Room layouts and saved placement data are separate from mapping output. Saves use optimistic revision checks.

Each fresh session has its own authoritative development backend. Up to eight ready or starting sessions are retained; sessions expire after one hour when another session is created, or when the scene server shuts down. A stopped session remains readable until then; start a fresh session to replay. The sandbox runs locally and does not add gameplay rules.
