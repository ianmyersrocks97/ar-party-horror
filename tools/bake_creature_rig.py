"""Bake a fitted SkinTokens packet onto an original static HAUNT FBX, then reimport.

Use the GameRig Python environment (bpy 4.5, numpy) in a standalone process.
Example with the approved rig:
    python bake_creature_rig.py originals/m-wolf.fbx pilot-m-wolf/geometry.npz out/m-wolf.fbx --weights pilot-m-wolf/fitted.npy

Packets contain v (original vertex order), j (joint heads), parent (indices,
root -1), names and w (dense weights). Coordinates are in metres, right handed,
Y up, Z forward. Input FBX stays the source of topology, normals and Col.
"""
import argparse
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector

from rig_humanoid_monsters import bake_rest_object_uvs


def xyz(v):
    return v.x, v.z, -v.y


def read(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(path), colors_type="LINEAR")
    obj, = (o for o in bpy.context.scene.objects if o.type == "MESH")
    mesh = obj.data
    mw = obj.matrix_world
    normal = mw.to_3x3().inverted().transposed()
    col = mesh.color_attributes["Col"]
    indices = np.array([loop.vertex_index for loop in mesh.loops])
    colors = np.array([c.color[:] for c in col.data])
    return obj, dict(
        v=np.array([xyz(mw @ p.co) for p in mesh.vertices]),
        n=np.array([xyz((normal @ n.vector).normalized()) for n in mesh.corner_normals]),
        ix=indices, faces=np.array([p.loop_total for p in mesh.polygons]),
        colors=colors[indices] if col.domain == "POINT" else colors,
    )


def bake(obj, names, parents, joints, weights, height, path):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bake_rest_object_uvs(obj, height)
    arm = bpy.data.objects.new("Armature", bpy.data.armatures.new(obj.name + "_Armature"))
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    heads = [Vector((x, -z, y)) for x, y, z in joints]
    bones = []
    for i, (name, parent) in enumerate(zip(names, parents)):
        bone = arm.data.edit_bones.new(name)
        bone.head = heads[i]
        children = np.flatnonzero(parents == i)
        if parent >= 0:
            bone.parent = bones[parent]
        if len(children):
            bone.tail = heads[children[0]]
        else:
            bone.tail = heads[i] + (heads[i] - heads[parent]).normalized() * height * 0.03
        bones.append(bone)
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.parent = arm
    obj.modifiers.new("Skin", "ARMATURE").object = arm
    for name, column in zip(names, weights.T):
        group = obj.vertex_groups.new(name=name)
        for index in np.flatnonzero(column):
            group.add([int(index)], float(column[index]), "REPLACE")
    bpy.ops.export_scene.fbx(
        filepath=str(path), object_types={"ARMATURE", "MESH"}, add_leaf_bones=False,
        bake_anim=False, use_mesh_modifiers=False, mesh_smooth_type="OFF",
        colors_type="LINEAR", apply_scale_options="FBX_SCALE_ALL", axis_forward="-Z", axis_up="Y",
    )


def verify(path, original, names, parents, joints, weights):
    obj, exported = read(path)
    for key, source in original.items():
        # Blender re-encodes custom split normals in 16-bit angular space on import.
        if key == "n":
            if np.max(np.linalg.norm(exported[key] - source, axis=1)) > np.deg2rad(0.1):
                raise ValueError("Corner normal changed by more than 0.1 degree")
        else:
            np.testing.assert_allclose(exported[key], source, atol=1e-6, rtol=0, err_msg=key)
    uv0, uv1 = obj.data.uv_layers
    rest = np.array([(*a.uv, b.uv.x) for a, b in zip(uv0.data, uv1.data)])
    np.testing.assert_allclose(rest, original["v"][original["ix"]] * [-1, 1, 1], atol=1e-6)
    arm = obj.find_armature()
    if arm is None or len(arm.data.bones) != len(names):
        raise ValueError("Export dropped skeleton or bones")
    for i, name in enumerate(names):
        bone = arm.data.bones[name]
        if (bone.parent.name if bone.parent else None) != (names[parents[i]] if i else None):
            raise ValueError(f"Changed parent of {name}")
        np.testing.assert_allclose(xyz(arm.matrix_world @ bone.head_local), joints[i], atol=1e-5)
    actual = np.zeros_like(weights)
    for vertex in obj.data.vertices:
        for group in vertex.groups:
            actual[vertex.index, names.index(obj.vertex_groups[group.group].name)] = group.weight
    np.testing.assert_allclose(actual, weights, atol=1e-6)
    np.testing.assert_allclose(actual.sum(1), 1, atol=1e-6)
    # Exercise Blender's reimported skin modifier, including the bind matrix.
    arm.pose.bones[names[1]].rotation_quaternion = (0.995, 0.1, 0, 0)
    posed = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    moved = np.array([xyz(posed.matrix_world @ p.co) for p in posed.data.vertices])
    if not np.isfinite(moved).all() or np.max(np.abs(moved - original["v"])) < 0.001:
        raise ValueError("Child rotation did not deform the mesh correctly")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("packet", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--weights", type=Path)
    args = cli.parse_args()
    if args.output.exists() or args.output.suffix.lower() != ".fbx":
        cli.error("Choose a new output FBX path")
    obj, original = read(args.source.resolve())
    if obj.find_armature() or obj.vertex_groups:
        cli.error("Expected an unrigged original FBX")
    with np.load(args.packet, allow_pickle=False) as packet:
        np.testing.assert_allclose(original["v"], packet["v"], atol=1e-6, rtol=0)
        names = packet["names"].tolist()
        joints, parents = packet["j"], packet["parent"]
        weights = np.load(args.weights, allow_pickle=False) if args.weights else packet["w"]
    n = len(names)
    if (n < 2 or len(set(names)) != n or parents.shape != (n,) or parents[0] != -1
            or np.any(parents[1:] < 0) or np.any(parents >= np.arange(n))
            or joints.shape != (n, 3) or not np.isfinite(joints).all()):
        cli.error("Invalid joint hierarchy")
    if (weights.shape != (len(original["v"]), n) or not np.isfinite(weights).all()
            or np.min(weights) < 0 or np.max(np.count_nonzero(weights, axis=1)) > 4
            or np.min(weights.sum(0)) <= 0):
        cli.error("Expected one to four positive influences per vertex and no unused joints")
    np.testing.assert_allclose(weights.sum(1), 1, atol=1e-6)
    height = np.ptp(original["v"][:, 1])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output.parent) as tmp:
        path = Path(tmp).resolve() / args.output.name
        bake(obj, names, parents, joints, weights, height, path)
        verify(path, original, names, parents, joints, weights)
        path.rename(args.output)
    print(f"Verified {args.output}: {len(weights)} vertices, {n} bones, {height:.2f} m")


if __name__ == "__main__":
    main()
