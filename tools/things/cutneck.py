# The conspiracy outfit brought its own neck: cut it off at the collar.
import bpy,bmesh
S="C:/haunt-work/items/fbx/conspiracy.fbx"
for o in list(bpy.data.objects):bpy.data.objects.remove(o)
bpy.ops.import_scene.fbx(filepath=S);o=[o for o in bpy.data.objects if o.type=="MESH"][0];me=o.data;me.transform(o.matrix_world);o.parent=None;o.matrix_world.identity()
bm=bmesh.new();bm.from_mesh(me);bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.co.z>.335 and abs(v.co.x)<.17],context="VERTS");bm.to_mesh(me);bm.free();me.materials.clear();o.name="conspiracy"
bpy.ops.object.select_all(action="DESELECT");o.select_set(True)
bpy.ops.export_scene.fbx(filepath="C:/haunt-work/char-visuals-1223/new/conspiracy.fbx",use_selection=True,object_types={"MESH"},bake_space_transform=True,add_leaf_bones=False,bake_anim=False,mesh_smooth_type="OFF",apply_scale_options="FBX_SCALE_ALL")
print("CUT",max(v.co.z for v in me.vertices))
