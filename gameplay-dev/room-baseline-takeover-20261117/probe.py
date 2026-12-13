import importlib.util
import json
import sys
from pathlib import Path

print(json.dumps({
    'python': sys.executable,
    'packages': {name: bool(importlib.util.find_spec(name)) for name in
                 ('pycolmap', 'torch', 'open3d', 'scipy', 'gradio', 'trimesh', 'roomsplat')},
    'mast3rCheckpoint': (Path.home() / '.cache/haunt/mast3r/MASt3R_ViTLarge_BaseDecoder_512_catmlpdpt_metric.pth').is_file(),
}, indent=2))
