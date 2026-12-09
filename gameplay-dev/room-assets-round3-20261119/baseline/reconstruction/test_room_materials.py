import json
import struct
import unittest

import numpy as np
import trimesh

from reconstruct import room_materials


class RoomMaterialCheck(unittest.TestCase):
    def test_export_preserves_captured_surface_geometry_and_color_on_both_sides(self):
        mesh = trimesh.Trimesh(vertices=[[0,0,0], [1,0,0], [0,1,0]], faces=[[0,1,2]],
                               vertex_colors=[[180,140,90,255]] * 3, process=False)
        data = trimesh.Scene(mesh).export(file_type='glb', tree_postprocessor=room_materials)
        length = struct.unpack_from('<I', data, 12)[0]
        document = json.loads(data[20:20+length])
        material = document['materials'][0]
        self.assertTrue(material['doubleSided'])
        self.assertIn('KHR_materials_unlit', material['extensions'])
        primitive = document['meshes'][0]['primitives'][0]
        self.assertEqual(primitive['material'], 0)
        self.assertIn('COLOR_0', primitive['attributes'])
        bounds = document['accessors'][primitive['attributes']['POSITION']]
        np.testing.assert_equal(bounds['min'], [0,0,0])
        np.testing.assert_equal(bounds['max'], [1,1,0])


if __name__ == '__main__':
    unittest.main()
