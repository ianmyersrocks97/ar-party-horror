"""Build a conservative colored surface from mutually supported depth maps."""
from pathlib import Path

import numpy as np
import trimesh


_GLB_FROM_WORLD = np.diag([1.0, -1.0, -1.0, 1.0])


class RoomGeometryError(ValueError):
    pass


def _validate(world_points, images, confidence_masks, camera_to_world, intrinsics):
    groups = (world_points, images, confidence_masks, camera_to_world, intrinsics)
    if any(not isinstance(g, (list, tuple)) for g in groups):
        raise ValueError("Inputs must be equally sized lists or tuples")
    n = len(world_points)
    if n < 2 or any(len(g) != n for g in groups):
        raise ValueError("At least two equally sized views are required")
    shape = None
    for i, (p, im, mask, pose, k) in enumerate(zip(*groups)):
        p, im, mask, pose, k = map(np.asarray, (p, im, mask, pose, k))
        if p.ndim != 3 or p.shape[-1] != 3 or im.shape != p.shape:
            raise ValueError(f"View {i}: points and RGB image must have shape HxWx3")
        if mask.shape != p.shape[:2] or mask.dtype != np.bool_:
            raise ValueError(f"View {i}: confidence mask must be bool HxW")
        if pose.shape != (4, 4) or k.shape != (3, 3):
            raise ValueError(f"View {i}: expected 4x4 pose and 3x3 intrinsics")
        if shape is None:
            shape = p.shape[:2]
        if not np.isfinite(pose).all() or not np.isfinite(k).all():
            raise ValueError("All views must have finite calibration")
        if abs(np.linalg.det(pose[:3, :3])) < 1e-8 or k[0, 0] <= 0 or k[1, 1] <= 0:
            raise ValueError(f"View {i}: invalid camera transform or focal length")
    return shape


def _camera_points(points, pose):
    return (points - pose[:3, 3]) @ pose[:3, :3]


def _support_for_view(points, candidates, source_index, camera_to_world, intrinsics,
                      masks, world_points, median_depth):
    """Return candidate support from distinct, sufficiently translated cameras."""
    ids = np.flatnonzero(candidates)
    supported = np.zeros(len(ids), dtype=bool)
    source_center = camera_to_world[source_index][:3, 3]
    for j, (pose, k, mask, depth_map) in enumerate(zip(camera_to_world, intrinsics, masks, world_points)):
        if j == source_index or np.linalg.norm(pose[:3, 3] - source_center) < .005 * median_depth:
            continue
        pending = np.flatnonzero(~supported)
        if not len(pending):
            break
        xyz = points[ids[pending]]
        cam = _camera_points(xyz, pose)
        z = cam[:, 2]
        zsafe = np.where(z > 0, z, 1.0)
        u = np.rint(k[0, 0] * cam[:, 0] / zsafe + k[0, 2]).astype(np.int64)
        v = np.rint(k[1, 1] * cam[:, 1] / zsafe + k[1, 2]).astype(np.int64)
        h, w = mask.shape
        inside = (z > 0) & (u >= 0) & (u < w) & (v >= 0) & (v < h)
        q = np.flatnonzero(inside)
        if not len(q):
            continue
        valid = mask[v[q], u[q]]
        q = q[valid]
        if len(q):
            observed = _camera_points(depth_map[v[q], u[q]], pose)[:, 2]
            agreement = np.abs(observed - z[q]) / np.maximum(z[q], 1e-8) <= .03
            supported[pending[q[agreement]]] = True
    result = np.zeros(candidates.size, dtype=bool)
    result[ids] = supported
    return result


def _view_mesh(points, image, valid, pose, intrinsics, world_to_glb=_GLB_FROM_WORLD):
    h, w, _ = points.shape
    ids = np.full((h, w), -1, dtype=np.int64)
    ys, xs = np.nonzero(valid)
    if not len(xs):
        return None
    verts = points[ys, xs] @ world_to_glb[:3, :3].T + world_to_glb[:3, 3]
    ids[ys, xs] = np.arange(len(xs))
    colors = np.clip(image[ys, xs] * (255 if np.nanmax(image) <= 1.0 else 1), 0, 255).astype(np.uint8)
    if colors.shape[1] == 3:
        colors = np.column_stack((colors, np.full(len(colors), 255, dtype=np.uint8)))
    camera_z = _camera_points(points[ys, xs], pose)[:, 2]
    quad_ids = np.stack((ids[:-1, :-1], ids[:-1, 1:], ids[1:, :-1], ids[1:, 1:]), axis=-1).reshape(-1, 4)
    keep = np.all(quad_ids >= 0, axis=1)
    quad_ids = quad_ids[keep]
    if len(quad_ids):
        # Use the per-vertex camera depths; each grid point maps to exactly one vertex.
        z_grid = np.full((h, w), np.nan, dtype=np.float64)
        z_grid[ys, xs] = camera_z
        zq = np.stack((z_grid[:-1, :-1], z_grid[:-1, 1:], z_grid[1:, :-1], z_grid[1:, 1:]), axis=-1).reshape(-1, 4)[keep]
        means = np.mean(zq, axis=1)
        continuous = (np.min(zq, axis=1) > 0) & ((np.max(zq, axis=1) - np.min(zq, axis=1)) <= .03 * means)
        qv = verts[quad_ids]
        lengths = np.stack((np.linalg.norm(qv[:, 0]-qv[:, 1], axis=1),
                            np.linalg.norm(qv[:, 0]-qv[:, 2], axis=1),
                            np.linalg.norm(qv[:, 1]-qv[:, 3], axis=1),
                            np.linalg.norm(qv[:, 2]-qv[:, 3], axis=1)), axis=1)
        short = np.max(lengths, axis=1) <= 3 * means / min(intrinsics[0, 0], intrinsics[1, 1])
        quad_ids = quad_ids[continuous & short]
    if not len(quad_ids):
        return None
    # Face the observing camera so floor/wall normals work for one-sided raycasts.
    faces = np.concatenate((quad_ids[:, (0, 2, 1)], quad_ids[:, (1, 2, 3)]), axis=0)
    mesh = trimesh.Trimesh(vertices=verts, faces=np.asarray(faces), vertex_colors=colors, process=False)
    mesh.remove_unreferenced_vertices()
    return mesh


def export_room_mesh(output_path, world_points, images, confidence_masks, camera_to_world, intrinsics, world_to_glb=_GLB_FROM_WORLD):
    """Export supported RGB-D surfaces as GLB and return concise support metrics."""
    _validate(world_points, images, confidence_masks, camera_to_world, intrinsics)
    world_to_glb = np.asarray(world_to_glb, dtype=np.float64)
    if world_to_glb.shape != (4, 4) or not np.isfinite(world_to_glb).all():
        raise ValueError('Invalid world-to-GLB transform')
    points = [np.asarray(x, dtype=np.float64) for x in world_points]
    images = [np.asarray(x, dtype=np.float64) for x in images]
    masks = [np.asarray(x, dtype=bool) for x in confidence_masks]
    poses = [np.asarray(x, dtype=np.float64) for x in camera_to_world]
    ks = [np.asarray(x, dtype=np.float64) for x in intrinsics]
    all_depths = []
    candidates = []
    for p, mask, pose in zip(points, masks, poses):
        z = _camera_points(p, pose)[..., 2]
        good = mask & np.isfinite(p).all(axis=2) & np.isfinite(z) & (z > 0)
        candidates.append(good)
        all_depths.append(z[good])
    nonempty = [d for d in all_depths if len(d)]
    median_depth = float(np.median(np.concatenate(nonempty))) if nonempty else 1.0
    scene = trimesh.Scene()
    meshes, per_view = [], []
    supported_count = candidate_count = 0
    for i, (p, im, candidate, pose, k) in enumerate(zip(points, images, candidates, poses, ks)):
        candidate_count += int(candidate.sum())
        support = _support_for_view(p.reshape(-1, 3), candidate.ravel(), i, poses, ks,
                                    masks, points, median_depth).reshape(candidate.shape)
        supported_count += int(support.sum())
        per_view.append(int(support.sum()))
        mesh = _view_mesh(p, im, support, pose, k, world_to_glb)
        if mesh is not None:
            meshes.append(mesh)
    if meshes:
        # Weld only observations within half an image pixel in reconstruction
        # units. Average recorded samples; leave unobserved holes open.
        combined = trimesh.util.concatenate(meshes)
        voxel = median_depth / np.median([k[0, 0] for k in ks]) * .5
        cells = np.rint(combined.vertices / voxel).astype(np.int64)
        _, inverse = np.unique(cells, axis=0, return_inverse=True)
        counts = np.bincount(inverse)
        vertices = np.column_stack([np.bincount(inverse, weights=combined.vertices[:, i]) / counts for i in range(3)])
        colors = np.column_stack([np.bincount(inverse, weights=combined.visual.vertex_colors[:, i]) / counts for i in range(4)])
        faces = inverse[combined.faces]
        keep = (faces[:, 0] != faces[:, 1]) & (faces[:, 0] != faces[:, 2]) & (faces[:, 1] != faces[:, 2])
        combined = trimesh.Trimesh(vertices=vertices, faces=faces[keep], vertex_colors=colors.astype(np.uint8), process=False)
        combined.update_faces(combined.unique_faces())
        combined.remove_unreferenced_vertices()
        scene.add_geometry(combined, node_name='supported_room')
        # room_materials is the established unlit, double-sided GLB postprocessor.
        from reconstruct import room_materials
        scene.export(str(output_path), file_type="glb", tree_postprocessor=room_materials)
    else:
        raise RoomGeometryError("No mutually supported surface triangles were found")
    image_pixels = sum(mask.size for mask in masks)
    return {"vertexCount": int(len(combined.vertices)),
            "faceCount": int(len(combined.faces)),
            "candidateCount": candidate_count, "supportedCount": supported_count,
            "supportedFraction": supported_count / candidate_count if candidate_count else 0.0,
            "imagePixelCount": image_pixels, "imageSupportedFraction": supported_count / image_pixels,
            "supportedViewFraction": float(np.mean([n >= .15 * mask.size for n, mask in zip(per_view, masks)])),
            "perViewSupport": per_view}
