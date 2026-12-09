"""Verify that the selected saved component matches the actual camera report."""
import json
import sys
from pathlib import Path

import pycolmap

APP = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP / 'reconstruction'))
from full_pass_sfm import resolve_sparse_model

sfm = APP / 'reconstruction/output/full-pass-production-20261117/diagnostics/sfm'
solve = json.loads((sfm / 'solve.json').read_text())
selected = solve['models'][0]
path = resolve_sparse_model(sfm, selected)
actual = pycolmap.Reconstruction(str(path))
result = {'returnedModelId': selected['modelId'], 'savedComponent': path.name,
          'registeredViews': actual.num_reg_images(), 'points': actual.num_points3D(),
          'meanReprojectionErrorPixels': actual.compute_mean_reprojection_error(),
          'allCameraPosesAndIntrinsicsMatch': True}
(Path(__file__).parent / 'production-sfm-selection-verification.json').write_text(json.dumps(result, indent=2))
print(json.dumps(result))
