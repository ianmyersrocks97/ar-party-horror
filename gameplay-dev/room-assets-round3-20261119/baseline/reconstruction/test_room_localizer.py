import unittest

import cv2
import numpy as np

from localize_room import RoomLocalizer


class SparsePooledMatchTests(unittest.TestCase):
    def test_pool_combines_references_and_deduplicates_query_and_xyz(self):
        query = np.eye(25, 128, dtype=np.float32) * 10.0
        ref_indices = [list(range(14)), list(range(11, 25))]
        descriptors, xyz, references = [], [], []
        positions = np.column_stack((np.arange(25), np.zeros(25), np.full(25, 3))).astype(np.float64)
        for ref, ids in enumerate(ref_indices):
            descriptors.extend(query[ids])
            xyz.extend(positions[ids])
            references.extend([ref] * len(ids))
        localizer = RoomLocalizer.__new__(RoomLocalizer)
        localizer.descriptors = np.asarray(descriptors, dtype=np.float32)
        localizer.xyz = np.asarray(xyz, dtype=np.float64)
        localizer.references = np.asarray(references, dtype=np.int32)
        localizer.groups = [np.flatnonzero(localizer.references == ref) for ref in range(2)]
        localizer.matcher = cv2.BFMatcher(cv2.NORM_L2)

        pooled = localizer._pooled_sparse_matches(query, [0, 1])

        self.assertEqual(len(pooled), 25)
        self.assertEqual(len({match[0] for match in pooled}), 25, 'a query feature may vote only once')
        actual_xyz = [tuple(localizer.xyz[match[1]]) for match in pooled]
        self.assertEqual(len(set(actual_xyz)), 25, 'the same COLMAP XYZ seen by two references appears once')


if __name__ == '__main__':
    unittest.main()
