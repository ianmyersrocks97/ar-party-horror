"""Offline corner shading for the centimetre-scale room sets. Requires NumPy."""
import numpy as np


def _wear(v, normals, distances=False):
    # Weld by position across the OBJ files' colour and UV splits. Group the
    # directed edges by unordered endpoint pair to recover adjacent faces.
    _, ids = np.unique(np.rint(v.reshape(-1, 3) * 100), axis=0, return_inverse=True)
    ids = ids.reshape(-1, 3)
    dst = np.roll(ids, -1, axis=1)
    keys = (np.minimum(ids, dst) * ids.size + np.maximum(ids, dst)).ravel()
    _, first, counts = np.unique(keys, return_index=True, return_counts=True)
    a = first[counts == 2]
    b = np.argsort(keys, kind='stable')[np.cumsum(counts)[counts == 2] - 1]
    left, right = a // 3, b // 3
    flat = ids.ravel()
    # For a convex fold, the opposite vertex lies behind the first face.
    # Discard coincident faces, collapsed triangles and non-manifold seams.
    delta = v[right, (b + 2) % 3] - v[left, a % 3]
    dot = np.sum(normals[left] * normals[right], axis=1)
    valid = ((flat[a] != flat[b]) & (np.sum(delta * normals[left], axis=1) < -1e-5)
             & (dot > -.999) & (np.sum(normals[right]**2, axis=1) > .99))
    strength = np.clip((.74 - dot) / .65, 0., 1.) * valid
    if distances:
        # Millimetres from each edge. A non-crease carries a constant
        # sentinel, including across quad diagonals.
        out = np.full((len(v),3,3),255.)
        for edges in (a[strength>.04],b[strength>.04]):
            f, i = edges//3, edges%3
            side = v[f,(i+1)%3]-v[f,i]
            cross = np.cross(side,v[f,(i+2)%3]-v[f,i])
            height = np.linalg.norm(cross,axis=1)/np.maximum(1e-6,np.linalg.norm(side,axis=1))
            out[f,:,i] = 0
            out[f,(i+2)%3,i] = np.clip(np.rint(height*10),1,255)
        return out
    wear = np.zeros(ids.size)
    np.maximum.at(wear, flat[a], strength)
    np.maximum.at(wear, flat[b], strength)
    return wear[ids]


def _surface(triangles, shape):
    """Fill a thin shell on a voxel grid, sampling even the large floor faces."""
    grid = np.zeros(shape, dtype=bool)
    edges = triangles - np.roll(triangles, 1, axis=1)
    longest = np.sqrt(np.max(np.sum(edges * edges, axis=2), axis=1))
    # Group similar-sized faces into batches sharing a triangular lattice.
    steps = np.maximum(1, np.ceil(longest * 1.45 / 4).astype(int)) * 4
    for n in np.unique(steps):
        i, j = np.tril_indices(n + 1)
        bary = np.column_stack((n-i, i-j, j)) / n
        faces = triangles[steps == n]
        batch = max(1, 120000 // len(i))
        for start in range(0, len(faces), batch):
            xyz = bary @ faces[start:start + batch]
            grid[tuple(np.rint(xyz).astype(np.int32).reshape(-1, 3).T)] = True
    return grid


def exposure(v, normals):
    """Return (visibility, wear), each one float in [0, 1] per triangle corner.

    Positions are in cm, face normals point outwards. Only nearby surfaces
    contribute, so a distant wall cannot black out an otherwise exposed prop.
    """
    v, normals = np.asarray(v, float), np.asarray(normals, float)
    if not len(v):
        return np.ones((0, 3)), np.zeros((0, 3))
    cell, reach = .32, 26
    xyz = (v - v.min((0, 1))) / cell + reach + 4
    shape = np.ceil(xyz.max((0, 1))).astype(int) + reach + 5
    grid = _surface(xyz, shape)
    # Sample just inside each corner to see the adjacent side in a recess,
    # and offset in the normal direction to prevent self-shadowing on flats.
    inward = xyz.mean(axis=1, keepdims=True) - xyz
    inward /= np.maximum(1, np.linalg.norm(inward, axis=2, keepdims=True))
    probes = np.rint(xyz + inward + 1.35 * normals[:, None]).astype(np.int32)
    stride = np.asarray(grid.strides, dtype=np.int32)
    base = probes @ stride
    occupied = grid.ravel()
    shaded = np.zeros_like(base, dtype=float)
    total = np.zeros(len(v))
    # Fixed equal-area directions shared by all corners. Walk each ray in
    # steps of one cell along its dominant axis and retain the nearest hit.
    samples = 40
    for k in range(samples):
        y = (2*k + 1) / samples - 1
        r = np.sqrt(1 - y*y)
        phi = k * 2.399963229728653
        ray = np.array([r*np.cos(phi), y, r*np.sin(phi)])
        weight = normals @ ray
        front = weight > 0
        total[front] += weight[front]
        distance = np.arange(1, reach + 1) / np.max(np.abs(ray))
        offsets = np.rint(distance[:, None] * ray).astype(np.int32) @ stride
        hit = occupied[base[front, :, None] + offsets]
        falloff = np.clip(1 - (distance / reach)**2, 0, 1).astype(np.float32)
        shaded[front] += weight[front, None] * np.max(hit * falloff, axis=2)
    visibility = np.maximum(.35, 1 - 1.22 * shaded / np.maximum(total[:, None], 1e-8))
    return visibility, _wear(v, normals)


if __name__ == '__main__':
    def check(mesh):
        v = np.asarray(mesh, dtype=float)
        n = np.cross(v[:, 1]-v[:, 0], v[:, 2]-v[:, 0])
        n /= np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))
        vis, wear = exposure(v, n)
        for field in (vis, wear):
            assert field.shape == v.shape[:2] and np.isfinite(field).all()
            assert field.min() >= 0 and field.max() <= 1
        return vis, wear

    a, b, c, d = (0, 0, 0), (0, 0, 12), (12, 0, 0), (12, 0, 12)
    floor = [(a,b,c), (c,b,d)]
    vis, wear = check(floor)
    assert vis.min() == 1 and wear.max() == 0
    u, w = (0, 12, 0), (0, 12, 12)
    vis, wear = check(floor + [(b,a,u), (b,u,w)])
    assert vis[0, 0] < .65 and vis[0, 2] > .95 and wear.max() == 0
    vis, wear = check(floor + [(b,a,(0,-12,0))])
    assert wear[0, 0] == wear[0, 1] == 1 and wear[0, 2] == 0
    check([(a,a,a)])
    from trimesh.creation import box
    cube = box((12,12,12))
    mm = _wear(cube.triangles,cube.face_normals,True)
    assert (mm.mean(axis=1).min(axis=1)>30).all()
    assert (mm.min(axis=2)==0).all()
    print('Passed flat seam, inner recess, exposed ridge, closed box and collapsed face checks')
