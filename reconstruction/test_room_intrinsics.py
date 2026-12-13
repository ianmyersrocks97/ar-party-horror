"""Resize/crop must preserve the source-video pixel rays used for tracking."""
import numpy as np
from room_poses import original_intrinsics

if __name__ == '__main__':
    for original_size, processed_size in [((676, 1200), (288, 512)), ((1200, 676), (512, 288)), ((1200, 1200), (512, 384))]:
        k = np.array([[420., 0, processed_size[0] / 2], [0, 420., processed_size[1] / 2], [0, 0, 1.]])
        restored = original_intrinsics(k, original_size, processed_size)
        scale = 512 / max(original_size)
        resized = np.round(np.array(original_size) * scale)
        crop = resized // 2 - np.array(processed_size) / 2
        ray = np.array([.1, -.2, 1.])
        processed = k @ ray
        source = restored @ ray
        assert np.allclose(source[:2] * resized / original_size - crop, processed[:2])
        assert np.allclose(restored[2], [0, 0, 1])
    print('Source-image intrinsics round-trip: PASS')
