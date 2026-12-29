"""Bake original HAUNT room scenes from pinned CC0 OBJ kits. Run with a zip cache directory.
Dependencies: Python 3.11, numpy, Pillow, trimesh. Never import scene scripts or extract archives.
"""
import io
import struct
import sys
import urllib.request
import zipfile
from functools import lru_cache
from pathlib import Path

import numpy as np
import trimesh
from PIL import Image

PACKS = {
    'd': ('Dungeon-Remastered', 'b0ca9bd96a8072ab36a3a5464f00ed1e06a16d07'),
    'h': ('Halloween-Bits', '6dc69bf6b2fa766a985754f35ec6a0324090e6c6'),
    'm': ('Medieval-Hexagon-Pack', '84fa4e91af6a88989be7c99e0891cede11f2ca38'),
    's': ('Space-Base-Bits', '6dfbcac9927d06283752c4defd4882cfe0d29666'),
    'f': ('Furniture-Bits', '96d5930a8dbdb363409bbc2d3341718b00e17c9c'),
}
ASSETS = Path(__file__).resolve().parents[2] / 'phone' / 'Assets'
DEST = ASSETS / 'Resources' / 'CaseSets'
CACHE = Path(sys.argv[1])
CACHE.mkdir(exist_ok=True, parents=True)
DEST.mkdir(parents=True, exist_ok=True)
notices = ['HAUNT • Room props adapted from Kay Lousberg’s KayKit 1.0 packs (CC0 1.0).',
           'Models have been posed, scaled, recoloured, relit and combined with original geometry.']
archives = {}
for key, (name, sha) in PACKS.items():
    path = CACHE / (name.split('-')[0].lower() + '.zip')
    repo = 'KayKit-Game-Assets/KayKit-' + name + '-1.0'
    if not path.exists():
        urllib.request.urlretrieve('https://codeload.github.com/' + repo + '/zip/' + sha, path)
    z = zipfile.ZipFile(path)
    license_text = z.read(next(n for n in z.namelist() if n.endswith('LICENSE.txt'))).decode()
    if z.comment.decode() != sha or 'CC0' not in license_text:
        raise ValueError('Check revision and license: ' + name)
    notices += ['https://github.com/' + repo + '/tree/' + sha, license_text.strip()]
    atlas = next(n for n in z.namelist() if '/obj/' in n and n.endswith('.png'))
    archives[key] = z, np.asarray(Image.open(io.BytesIO(z.read(atlas))).convert('RGB'))
(ASSETS / 'StreamingAssets' / 'CaseSetCredits.txt').write_text('\n\n'.join(notices), encoding='utf-8')


@lru_cache(None)
def model(code):
    z, atlas = archives[code[0]]
    path = next(x for x in z.namelist() if x.endswith('/' + code[1:] + '.obj'))
    vertices, uvs, faces = [], [], []
    for line in z.read(path).decode().splitlines():
        if line.startswith('v '):
            vertices.append(list(map(float, line.split()[1:4])))
        elif line.startswith('vt '):
            uvs.append(list(map(float, line.split()[1:3])))
        elif line.startswith('f '):
            ring = [list(map(int, word.split('/')[:2])) for word in line.split()[1:]]
            for i in range(1, len(ring)-1):
                faces.append([ring[0], ring[i], ring[i+1]])
    indices = np.array(faces)-1
    v = np.asarray(vertices)[indices[:,:,0]]
    uv = np.asarray(uvs)[indices[:,:,1]]
    x,y = np.rint(uv * (np.array(atlas.shape[1::-1])-1)).astype(int).transpose(2,0,1)
    return v, atlas[-1-y,x].astype(float)


def rgb(code):
    return np.array(list(bytes.fromhex(code)), float)


def add(v, colors):
    triangles.append(v)
    pigments.append(np.broadcast_to(colors, v.shape))


def orb(center, radius, hexcolor):
    m = trimesh.creation.icosphere(subdivisions=1)
    add(m.triangles * radius + center, rgb(hexcolor))


def rod(a, b, r, color):
    add(trimesh.creation.cylinder(radius=r, sections=7, segment=[a,b]).triangles, rgb(color))


def curve(points, radius, color):
    for i, (a,b) in enumerate(zip(points, points[1:])):
        rod(a, b, radius * (1-.8*i/len(points)), color)


def assemble(line):
    # OBJ is right handed, +Z faces the viewer. Centre and ground each prop
    # after rotation. Layout units are cm, dimensions are maximum extent.
    tag, tint, *parts = line.split('|')
    light = rgb(tint)
    rng = np.random.default_rng(sum(tag.encode()))
    for part in parts:
        code, *args = part.split()
        x,z,size,yaw,pitch,roll = (list(map(float,args))+[0]*3)[:6]
        v, c = model(code)
        if code == 'hpost_skull':
            # Supplied as two pieces sharing a common pivot.
            skull, paint = model('hpost_skull_skull')
            v, c = np.concatenate((v,skull)), np.concatenate((c,paint))
        for axis, angle in enumerate((pitch,yaw,roll)):
            if angle:
                v = v @ trimesh.transformations.rotation_matrix(np.radians(angle), np.eye(3)[axis])[:3,:3].T
        v = v * size/np.ptp(v,axis=(0,1)).max()
        centre = .5*(v.min((0,1))+v.max((0,1)))
        centre[1] = v[:,:,1].min()
        add(v-centre+[x,1,z], c)
    # Chipped layered flagstones anchor the objects and give a visual contact edge.
    for i in range(8):
        for j in range(3):
            m = trimesh.creation.box([10.9,rng.uniform(.83,1.2),13.4])
            add(m.triangles+[11.15*(i-3.5),.54,(j-1)*13.8],
                np.array([47,43,49])*rng.uniform(.68,1.15)+light*.055)
    for i in range(13):
        orb([rng.uniform(-42,42),1.3,rng.uniform(15,19)],rng.uniform(.6,1.45),'706662')
    if tag == 'pharaoh':
        # Gold fan inlay with an amber cabochon on the front of the casket.
        for sign in (-1,1):
            for j in range(6):
                rod([-3+sign*3,37-j*.8,1],[-3+sign*(15-j),46-j*2.4,1],.62,'f7c370')
        orb([-3,37,1],[4.2,4.2,1.3],'f8a548')
        for y in (14,17,29):
            rod([-16,y,1],[10,y,1],.65,'d8a65d')
    if tag == 'hanged':
        curve([[1,65,0],[1,58,0],[0,53,0],[1,49,0]],.85,'af9369')
    if tag in ('kraken','leviathan','deep-one','shoggoth'):
        for sign, height in [(-1,42),(1,29)]:
            path = [[sign*(29+9*np.sin(2*np.pi*u)), 3+u*height, 7+4*np.cos(7*u)] for u in np.linspace(0,1,16)]
            curve(path, 4.3, tint)
            for p in path[1:13:2]:
                orb(np.array(p)+[0,0,2.4], 1.45, 'dfc6b2')
    if tag in ('queen','spitter','moult','shoggoth'):
        for i in range(8):
            orb([23+9*np.cos(i*2.4),6+1.5*i,6+7*np.sin(i*2.4)], [5,7,5],tint)
    if tag in ('star-spawn','mimic','mech'):
        for tilt in (-.57,.57):
            path = [[24*np.cos(t),43+22*np.sin(t),-3+tilt*20*np.sin(t)] for t in np.linspace(0,2*np.pi,26)]
            for a,b in zip(path,path[1:]):
                rod(a,b,.63,tint)
            orb(path[5 if tilt<0 else 19], 2.6, 'ffedbe')
    if tag in ('minotaur','hunter'):
        for sign in [-1,1]:
            curve([[sign*x,y,0] for x,y in [(9,29),(18,33),(25,40),(28,48),(26,59)]],4.7,'d6aa78')
    if tag in ('scarecrow','fairy','troll','flood','llorona'):
        for i in range(12):
            x = rng.uniform(-41,-28)
            top = [x+rng.uniform(-3,3),rng.uniform(14,35),rng.uniform(-9,4)]
            rod([x,1,top[2]], top, .38, '877e4b')
            orb(top,[.85,3,.85],tint)
    v = np.concatenate(triangles)
    # The stone undersides and roots of the tendrils meet the measured floor.
    v[:,:,1] = np.maximum(0, v[:,:,1])
    c = np.concatenate(pigments)
    v *= [1,1,-1]
    v = v[:,::-1]
    c = c[:,::-1]
    # Fit a 92 x 44 cm footprint. Keep the original prop proportions.
    v *= min(1,np.min(np.array([45.9,79.8,21.9])/np.abs(v).max((0,1))))
    normals = np.cross(v[:,1]-v[:,0], v[:,2]-v[:,0])
    normals /= np.maximum(1e-9,np.linalg.norm(normals,axis=1)[:,None])
    key = np.maximum(0, normals @ [-.51,.69,-.51])
    rim = np.maximum(0, normals @ [.75,.32,.58])
    c = (c*.72 + c.mean(2,keepdims=True)*.28) * (.48+.58*key[:,None,None])
    c += light * (.09+.4*rim[:,None,None])
    c *= np.clip(.65+v[:,:,1:2]*.035,.55,1)
    vertices = np.concatenate((np.rint(v*10),np.clip(c,0,255).round()),axis=2).reshape(-1,6)
    vertices,indices = np.unique(vertices.astype(int),axis=0,return_inverse=True)
    if (vertices[:,1] < 0).any() or (np.abs(vertices[:,:3]) > [460,800,220]).any():
        raise ValueError(f'{tag} violates the phone footprint')
    if len(vertices)>65535 or len(v)>10000:
        raise ValueError((tag,len(vertices),len(v)))
    packed = np.empty(len(vertices),dtype=[('pos','<i2',3),('col','u1',3)])
    packed['pos'],packed['col'] = vertices[:,:3],vertices[:,3:]
    data = struct.pack('<HH',len(vertices),len(v)) + packed.tobytes() + indices.astype('<u2').tobytes()
    (DEST / (tag+'.bytes')).write_bytes(data)
    print(tag,len(v),len(data),np.ceil(v.max((0,1))).astype(int))


for line in Path(__file__).with_name('scenes.txt').read_text().splitlines():
    if line and not line.startswith('#'):
        triangles, pigments = [], []
        assemble(line)
