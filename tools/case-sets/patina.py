"""Periodic material data for the floor sets and wall reliefs. No image inputs."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter
from scipy.spatial import cKDTree

N = 512
rng = np.random.default_rng(314159)
y, x = np.mgrid[:N, :N] / N


def layer(w, h=None):
    h = h or w
    return map_coordinates(rng.standard_normal((h, w)), [y*h, x*w],
                           mode='grid-wrap', order=3)


def unit(v):
    return np.clip(.5 + .21*(v-v.mean())/v.std(), 0, 1)


def strata(sizes):
    return sum(layer(n) * n**-.43 for n in sizes)


def cracks(count, warp):
    # Distance to a cell boundary with branching, weathered hairlines.
    points = np.stack([(x+warp) % 1, (y+np.roll(warp, 135, 0)) % 1], axis=2)
    d = cKDTree(rng.random((count, 2)), boxsize=1).query(points, k=2)[0]
    width = (d[:,:,1]-d[:,:,0])*N
    return np.exp(-width * .75)


def bake():
    macro = unit(strata([3, 6, 12, 24, 48, 96, 192, 384]))
    grain = unit(layer(70)*.45 + layer(150)*.68 + layer(355) + rng.normal(size=x.shape)*.54)
    warp = .008*layer(12) + .003*layer(32) + .0016*layer(80) + .001*grain
    fissure = np.maximum(cracks(36,warp), cracks(339,warp)*.64)
    fissure *= np.clip(.84+layer(7)*.47+grain*.26,0,1)
    pits = np.clip((grain-.74)*6,0,1) * np.clip((.67-macro)*3,0,1)
    fissure = np.maximum(fissure,pits)
    # One-sided streaks with darker heads and variable drainage lengths.
    streaks = np.zeros_like(x)
    for _ in range(3):
        high = np.maximum(layer(96,13)-1.77,0.)
        drip = np.zeros_like(x)
        decay = rng.uniform(.967,.991)
        for row in range(N*2):
            j = row % N
            drip[j] = np.maximum(high[j], drip[j-1]*decay)
        streaks += drip
    streaks = map_coordinates(streaks, [y*N,(x+.13*warp)*N], mode='grid-wrap', order=1)
    leak = np.clip(.8*streaks + .34*unit(layer(128,9)) + .24*gaussian_filter(streaks,4,mode='wrap'),0,1)
    return np.stack((macro, fissure, grain, leak), axis=-1)


if __name__ == '__main__':
    field = bake()
    assert np.isfinite(field).all() and np.all(field.std(axis=(0,1)) > .08)
    output = Path(__file__).resolve().parents[2]/'phone/Assets/Resources/CasePatina.png'
    Image.fromarray(np.rint(field*255).astype('uint8')).save(output)
    print(output, field.mean(axis=(0,1)), field.std(axis=(0,1)))
