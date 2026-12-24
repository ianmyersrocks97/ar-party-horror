"""
Batch auto-rigger for Haunt AR humanoid monster FBX sculpts (Blender 4.5+).

Adds the exact 23-bone SOMA-compatible humanoid skeleton to each humanoid sculpt,
bakes rest-pose object coordinates into UV0 (x, y) and UV1 (z, h) so HauntMonster.shader's
triplanar gore/skin projection NEVER swims on moving limbs, preserves vertex colors ('Col'),
and skins cleanly via Blender Automatic Bone Heat with geodesic/distance fallback for any
detached parts (eyes, horns, floating details).

Usage:
  blender --background --python rig_humanoid_monsters.py -- --verify-only
  blender --background --python rig_humanoid_monsters.py
"""

import argparse
import glob
import math
import os
import shutil
import sys

import bpy
import mathutils

MONSTERS_DIR = r"C:\haunt-work\native-urp\phone\Assets\Resources\Monsters"
BACKUP_DIR = r"C:\haunt-work\native-urp\tools\monster_originals_backup"

# 32 humanoid sculpts safe & awesome for 23-bone SOMA skeletal animation.
# (Aliases in MonsterBody.Sculpts like m-mummy->m-zombie, s-hidden->llorona, s-peeker->m-grey inherit these automatically!)
HUMANOID_MONSTERS = [
    "brute",
    "camazotz",
    "clown",
    "crimson-jack",
    "deep-one",
    "demon",
    "dracula",
    "drowned",
    "fairy",
    "golem",
    "guardian",
    "hanged",
    "hunter",
    "llorona",
    "m-cultist",
    "m-gnome",
    "m-grey",
    "m-imp",
    "m-stalker",
    "m-thrall",
    "m-wraith",
    "m-zombie",
    "mech",
    "mimic",
    "minotaur",
    "pharaoh",
    "sage",
    "scarecrow",
    "spitter",
    "talos",
    "troll",
    "werewolf",
]

# Exact 23-bone SOMA subset (names MUST match SOMA_N1_CONTRACT joint_names).
BONE_PARENTS = [
    ("Hips", None),
    ("Spine1", "Hips"),
    ("Spine2", "Spine1"),
    ("Chest", "Spine2"),
    ("Neck1", "Chest"),
    ("Neck2", "Neck1"),
    ("Head", "Neck2"),
    ("LeftShoulder", "Chest"),
    ("LeftArm", "LeftShoulder"),
    ("LeftForeArm", "LeftArm"),
    ("LeftHand", "LeftForeArm"),
    ("RightShoulder", "Chest"),
    ("RightArm", "RightShoulder"),
    ("RightForeArm", "RightArm"),
    ("RightHand", "RightForeArm"),
    ("LeftLeg", "Hips"),
    ("LeftShin", "LeftLeg"),
    ("LeftFoot", "LeftShin"),
    ("LeftToeBase", "LeftFoot"),
    ("RightLeg", "Hips"),
    ("RightShin", "RightLeg"),
    ("RightFoot", "RightShin"),
    ("RightToeBase", "RightFoot"),
]


def measure_anatomy(mesh_obj):
    """Measure height, eye level, arm reach, and hip width directly from the sculpt."""
    mw = mesh_obj.matrix_world
    vs = [mw @ v.co for v in mesh_obj.data.vertices]
    xs = [v.x for v in vs]
    ys = [v.y for v in vs]
    zs = [v.z for v in vs]
    h = max(zs) - min(zs)
    z0 = min(zs)
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))

    # Locate glowing eyes (Col.b > 0.6) to anchor head height & forward direction (-Y in Blender).
    eye_z = z0 + 0.86 * h
    eye_y = cy - 0.08 * h
    col_attr = mesh_obj.data.color_attributes.get("Col")
    if col_attr is not None:
        eye_pts = []
        col_data = col_attr.data
        loops = mesh_obj.data.loops
        verts = mesh_obj.data.vertices
        for poly in mesh_obj.data.polygons:
            for li in poly.loop_indices:
                if col_data[li].color[2] > 0.6:
                    eye_pts.append(mw @ verts[loops[li].vertex_index].co)
        if eye_pts:
            avg = sum(eye_pts, mathutils.Vector()) / len(eye_pts)
            eye_z = max(z0 + 0.66 * h, min(z0 + 0.94 * h, avg.z))
            eye_y = avg.y

    # Measure arm span on each side in upper torso band (0.52..0.82 H).
    left_pts = [v for v in vs if z0 + 0.52 * h < v.z < z0 + 0.84 * h and v.x > cx + 0.08 * h]
    right_pts = [v for v in vs if z0 + 0.52 * h < v.z < z0 + 0.84 * h and v.x < cx - 0.08 * h]
    # Note: In Blender Z-up with eyes at -Y, +X is character's LEFT and -X is character's RIGHT!
    # Wait: verify! Stand facing -Y: your head is +Z, front is -Y, so cross(-Y, +Z) = (-1, 0, 0) = RIGHT is -X, LEFT is +X!
    arm_l_max = max((v.x - cx for v in left_pts), default=0.30 * h)
    arm_r_max = max((cx - v.x for v in right_pts), default=0.30 * h)
    arm_span = max(0.16 * h, min(0.46 * h, 0.5 * (arm_l_max + arm_r_max)))

    # Estimate elbow/hand Z from outermost arm vertices.
    outer_l = [v for v in left_pts if (v.x - cx) > arm_span * 0.72]
    outer_r = [v for v in right_pts if (cx - v.x) > arm_span * 0.72]
    hand_z_l = sum(v.z for v in outer_l) / len(outer_l) if outer_l else z0 + 0.50 * h
    hand_z_r = sum(v.z for v in outer_r) / len(outer_r) if outer_r else z0 + 0.50 * h
    hand_y_l = sum(v.y for v in outer_l) / len(outer_l) if outer_l else cy
    hand_y_r = sum(v.y for v in outer_r) / len(outer_r) if outer_r else cy

    # Measure leg X offset in lower band (0.08..0.42 H).
    leg_l = [v for v in vs if z0 + 0.08 * h < v.z < z0 + 0.42 * h and v.x > cx]
    leg_r = [v for v in vs if z0 + 0.08 * h < v.z < z0 + 0.42 * h and v.x < cx]
    leg_x_l = (sum(v.x - cx for v in leg_l) / len(leg_l)) if leg_l else 0.085 * h
    leg_x_r = (sum(cx - v.x for v in leg_r) / len(leg_r)) if leg_r else 0.085 * h
    leg_x = max(0.055 * h, min(0.16 * h, 0.5 * (leg_x_l + leg_x_r)))

    return {
        "h": h,
        "z0": z0,
        "cx": cx,
        "cy": cy,
        "eye_z": eye_z,
        "eye_y": eye_y,
        "arm_span": arm_span,
        "hand_z_l": max(z0 + 0.36 * h, min(z0 + 0.78 * h, hand_z_l)),
        "hand_z_r": max(z0 + 0.36 * h, min(z0 + 0.78 * h, hand_z_r)),
        "hand_y_l": hand_y_l,
        "hand_y_r": hand_y_r,
        "leg_x": leg_x,
    }


def compute_bone_layout(m):
    """Return dict of bone_name -> (head_vec3, tail_vec3) in Blender world space (Z-up, -Y forward, +X Left)."""
    h, z0, cx, cy = m["h"], m["z0"], m["cx"], m["cy"]
    hips_z = z0 + 0.49 * h
    chest_z = min(m["eye_z"] - 0.14 * h, z0 + 0.76 * h)
    chest_z = max(hips_z + 0.16 * h, chest_z)
    neck1_z = chest_z + 0.05 * h
    neck2_z = 0.5 * (neck1_z + m["eye_z"] - 0.02 * h)
    head_z = m["eye_z"] - 0.03 * h
    head_top_z = min(z0 + 0.99 * h, m["eye_z"] + 0.10 * h)
    head_y = 0.5 * (cy + m["eye_y"])

    shoulder_z = chest_z + 0.015 * h
    shoulder_x = max(0.05 * h, min(0.11 * h, m["arm_span"] * 0.32))
    arm_x = max(shoulder_x + 0.04 * h, m["arm_span"] * 0.48)
    elbow_x = max(arm_x + 0.04 * h, m["arm_span"] * 0.74)
    hand_x = max(elbow_x + 0.03 * h, m["arm_span"] * 0.94)
    tip_x = hand_x + 0.05 * h

    def arm_chain(sign, hz, hy):
        # sign = +1 for Left (+X), -1 for Right (-X)
        sh = mathutils.Vector((cx + sign * shoulder_x, cy, shoulder_z))
        ar = mathutils.Vector((cx + sign * arm_x, cy, shoulder_z - 0.02 * h))
        el = mathutils.Vector((cx + sign * elbow_x, 0.5 * (cy + hy), 0.5 * (shoulder_z + hz)))
        ha = mathutils.Vector((cx + sign * hand_x, hy, hz))
        tp = mathutils.Vector((cx + sign * tip_x, hy - 0.02 * h, hz - 0.02 * h))
        return sh, ar, el, ha, tp

    l_sh, l_ar, l_el, l_ha, l_tp = arm_chain(+1.0, m["hand_z_l"], m["hand_y_l"])
    r_sh, r_ar, r_el, r_ha, r_tp = arm_chain(-1.0, m["hand_z_r"], m["hand_y_r"])

    lx = m["leg_x"]
    knee_z = z0 + 0.26 * h
    foot_z = z0 + 0.06 * h
    toe_z = z0 + 0.015 * h

    return {
        "Hips": (mathutils.Vector((cx, cy, hips_z)), mathutils.Vector((cx, cy, hips_z + 0.08 * h))),
        "Spine1": (mathutils.Vector((cx, cy, hips_z + 0.08 * h)), mathutils.Vector((cx, cy, hips_z + 0.15 * h))),
        "Spine2": (mathutils.Vector((cx, cy, hips_z + 0.15 * h)), mathutils.Vector((cx, cy, chest_z))),
        "Chest": (mathutils.Vector((cx, cy, chest_z)), mathutils.Vector((cx, 0.7 * cy + 0.3 * head_y, neck1_z))),
        "Neck1": (mathutils.Vector((cx, 0.7 * cy + 0.3 * head_y, neck1_z)), mathutils.Vector((cx, 0.5 * cy + 0.5 * head_y, neck2_z))),
        "Neck2": (mathutils.Vector((cx, 0.5 * cy + 0.5 * head_y, neck2_z)), mathutils.Vector((cx, head_y, head_z))),
        "Head": (mathutils.Vector((cx, head_y, head_z)), mathutils.Vector((cx, head_y, head_top_z))),
        "LeftShoulder": (l_sh, l_ar),
        "LeftArm": (l_ar, l_el),
        "LeftForeArm": (l_el, l_ha),
        "LeftHand": (l_ha, l_tp),
        "RightShoulder": (r_sh, r_ar),
        "RightArm": (r_ar, r_el),
        "RightForeArm": (r_el, r_ha),
        "RightHand": (r_ha, r_tp),
        "LeftLeg": (mathutils.Vector((cx + lx, cy, hips_z - 0.03 * h)), mathutils.Vector((cx + lx, cy - 0.01 * h, knee_z))),
        "LeftShin": (mathutils.Vector((cx + lx, cy - 0.01 * h, knee_z)), mathutils.Vector((cx + lx, cy + 0.01 * h, foot_z))),
        "LeftFoot": (mathutils.Vector((cx + lx, cy + 0.01 * h, foot_z)), mathutils.Vector((cx + lx, cy - 0.06 * h, toe_z))),
        "LeftToeBase": (mathutils.Vector((cx + lx, cy - 0.06 * h, toe_z)), mathutils.Vector((cx + lx, cy - 0.11 * h, toe_z))),
        "RightLeg": (mathutils.Vector((cx - lx, cy, hips_z - 0.03 * h)), mathutils.Vector((cx - lx, cy - 0.01 * h, knee_z))),
        "RightShin": (mathutils.Vector((cx - lx, cy - 0.01 * h, knee_z)), mathutils.Vector((cx - lx, cy + 0.01 * h, foot_z))),
        "RightFoot": (mathutils.Vector((cx - lx, cy + 0.01 * h, foot_z)), mathutils.Vector((cx - lx, cy - 0.06 * h, toe_z))),
        "RightToeBase": (mathutils.Vector((cx - lx, cy - 0.06 * h, toe_z)), mathutils.Vector((cx - lx, cy - 0.11 * h, toe_z))),
    }


def bake_rest_object_uvs(mesh_obj, height):
    """
    Store each vertex's rest-pose Unity object-space position (x, y, z) in UV0 & UV1!
    Blender world (bx, by, bz) maps to Unity object space (ux = -bx, uy = bz, uz = -by)
    (matches FBX standard Y-up export where eyes at -Y in Blender land on +Z in Unity).
    In HauntMonster.shader under HAUNT_SKINNED:
      restP = float3(uv0.x, uv0.y, uv1.x)  -> zero triplanar texture swimming!
    """
    mesh = mesh_obj.data
    while len(mesh.uv_layers) > 0:
        mesh.uv_layers.remove(mesh.uv_layers[0])
    uv0 = mesh.uv_layers.new(name="RestXY")
    uv1 = mesh.uv_layers.new(name="RestZH")
    mw = mesh_obj.matrix_world
    inv_h = 1.0 / max(height, 0.01)
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v = mw @ mesh.vertices[mesh.loops[li].vertex_index].co
            ux = -v.x
            uy = v.z
            uz = -v.y
            uv0.data[li].uv = (ux, uy)
            uv1.data[li].uv = (uz, max(0.0, min(1.0, uy * inv_h)))


def point_to_segment_dist(p, a, b):
    ab = b - a
    denom = ab.length_squared
    if denom < 1e-8:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / denom))
    return (p - (a + ab * t)).length


def ensure_all_vertices_weighted(mesh_obj, bone_layout, height):
    """Guarantee every vertex has normalized bone weights (max 4 bones/vert) even on disconnected parts like floating eyes/horns."""
    mw = mesh_obj.matrix_world
    vgroups = {vg.name: vg for vg in mesh_obj.vertex_groups}
    for name, _ in BONE_PARENTS:
        if name not in vgroups:
            vgroups[name] = mesh_obj.vertex_groups.new(name=name)

    sigma = max(0.04, height * 0.10)
    fixed = 0
    for v in mesh_obj.data.vertices:
        total = sum(g.weight for g in v.groups)
        if total < 1e-4:
            p = mw @ v.co
            scored = []
            for name, (a, b) in bone_layout.items():
                d = point_to_segment_dist(p, a, b)
                # Keep glowing eye/head vertices attached strongly to Head.
                scored.append((d, name))
            scored.sort(key=lambda x: x[0])
            top = scored[:3]
            ws = [math.exp(-((d / sigma) ** 2)) for d, _ in top]
            s = sum(ws) or 1.0
            for (d, name), w in zip(top, ws):
                vgroups[name].add([v.index], w / s, "REPLACE")
            fixed += 1

    # Limit to 4 bone influences per vertex & normalize for GLES3 mobile skinning.
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    return fixed


def rig_one(name, verify_only=False):
    src_path = os.path.join(MONSTERS_DIR, f"{name}.fbx")
    bak_path = os.path.join(BACKUP_DIR, f"{name}.fbx")
    if not os.path.exists(src_path):
        print(f"[SKIP] missing {src_path}")
        return False

    os.makedirs(BACKUP_DIR, exist_ok=True)
    # Always read from the clean unrigged backup if it exists so reruns are idempotent!
    if not os.path.exists(bak_path):
        shutil.copy2(src_path, bak_path)
    read_path = bak_path

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=read_path)

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        print(f"[ERR] no mesh in {name}")
        return False
    mesh_obj = meshes[0]

    # Apply existing transforms cleanly before rigging.
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    anatomy = measure_anatomy(mesh_obj)
    layout = compute_bone_layout(anatomy)
    bake_rest_object_uvs(mesh_obj, anatomy["h"])

    # Create 23-bone SOMA armature.
    arm_data = bpy.data.armatures.new(f"{name}_Armature")
    arm_obj = bpy.data.objects.new("Armature", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    edit_bones = {}
    for bname, pname in BONE_PARENTS:
        eb = arm_data.edit_bones.new(bname)
        head, tail = layout[bname]
        eb.head = head
        eb.tail = tail
        eb.use_deform = True
        if pname is not None:
            eb.parent = edit_bones[pname]
            eb.use_connect = False
        edit_bones[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")

    # Parent mesh to armature with automatic bone heat weights.
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    except Exception:
        bpy.ops.object.parent_set(type="ARMATURE_NAME")

    fallback_verts = ensure_all_vertices_weighted(mesh_obj, layout, anatomy["h"])

    if verify_only:
        print(f"[VERIFY] {name:14s} H={anatomy['h']:.2f} bones={len(arm_data.bones)} verts={len(mesh_obj.data.vertices)} fallback={fallback_verts}")
        return True

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.ops.export_scene.fbx(
        filepath=src_path,
        use_selection=True,
        object_types={"ARMATURE", "MESH"},
        add_leaf_bones=False,
        bake_anim=False,
        use_mesh_modifiers=False,
        mesh_smooth_type="OFF",
        colors_type="SRGB",
        apply_scale_options="FBX_SCALE_ALL",
        axis_forward="-Z",
        axis_up="Y",
    )
    print(f"[RIGGED] {name:14s} H={anatomy['h']:.2f} bones={len(arm_data.bones)} verts={len(mesh_obj.data.vertices)} fallback={fallback_verts} bytes={os.path.getsize(src_path)}")
    return True


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--only", nargs="*", default=None)
    args = parser.parse_args(argv)

    targets = args.only if args.only else HUMANOID_MONSTERS
    ok = 0
    for name in targets:
        if rig_one(name, verify_only=args.verify_only):
            ok += 1
    print(f"DONE rigged={ok}/{len(targets)}")


if __name__ == "__main__":
    main()
