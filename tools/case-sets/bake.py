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
from cavity import exposure, _wear
from ruins import distress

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


def add(v, colors, surface=4):
    triangles.append(v)
    pigments.append(np.broadcast_to(colors, v.shape))
    surfaces.append(np.full(v.shape[:2],surface))


def stock(code):
    for category, parts in enumerate((
        'pillar rubble resource grave arch rock',
        'coffin barrel bridge crate bench chair ladder tree fence post shelf rack box bucket keg',
        'skull bone ribcage candle',
        'shield coin cargo drill container lights lantern bottle lamp',
        'pumpkin waterplant lily',
        'book sack'
    )):
        if any(word in code for word in parts.split()):
            return category
    return 0


def foundation(rng, light):
    # Broken masonry. Random snapped corners and staggered seams, plus
    # scattered scree that sheds into the room at the foot of the subject.
    for row in range(3):
        cuts = np.linspace(-43,43,rng.integers(5,8))
        cuts[1:-1] += rng.uniform(-3,3,len(cuts)-2)
        for left,right in zip(cuts,cuts[1:]):
            half = (right-left)*.5-.22
            z = 6.28
            ring = np.array([[-half,-z+2],[-half+2,-z],[half-2,-z],[half,-z+2],
                             [half,z-2],[half-2,z],[-half+2,z],[-half,z-2]])
            ring += rng.uniform(-.55,.55,ring.shape)
            if row==2:
                ring[4:8,1] -= rng.uniform(.15,3)
            cap = np.c_[ring[:,0],rng.uniform(.78,1.35,8),ring[:,1]]
            points = np.vstack([cap,cap*[1.03,0,1.04],[0,1.25,0]])
            faces = []
            for i in range(8):
                j = (i+1)%8
                faces.extend([[16,j,i],[i,j,i+8],[j,j+8,i+8]])
            # Extra contacts between the rim and centre.
            a,b,c = points[faces][::3].transpose(1,0,2)
            u,w,r = (a+b)/2,(b+c)/2,(c+a)/2
            split = np.vstack([np.stack(t,axis=1) for t in ((a,u,r),(b,w,u),(c,r,w),(u,w,r))])
            geometry = np.vstack([split,points[faces][1::3],points[faces][2::3]])
            add(geometry+[(left+right)/2,0,(row-1)*13.2],
                np.array([85,80,74])*rng.uniform(.73,1.22)+light*.055, 7)
    rubble = trimesh.creation.icosphere(subdivisions=0).triangles
    for _ in range(31):
        grain = rubble*rng.uniform([.4,.4,.6],[2.5,1.9,1.6])
        add(grain+[rng.uniform(-42,42),1,rng.uniform(9,20)],
            np.array([112,101,90])*rng.uniform(.5,1.28),0)


def orb(center, radius, hexcolor):
    m = trimesh.creation.icosphere(subdivisions=1)
    add(m.triangles * radius + center, rgb(hexcolor), 2 if hexcolor=='dfc6b2' else 4)


def rod(a, b, r, color, surface=3):
    add(trimesh.creation.cylinder(radius=r, sections=7, segment=[a,b]).triangles, rgb(color),surface)


def curve(points, radius, color):
    for i, (a,b) in enumerate(zip(points, points[1:])):
        rod(a, b, radius * (1-.8*i/len(points)), color,
            {'d6aa78':2,'af9369':5}.get(color,4))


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
        if code == 'hcoffin_decorated':
            # The stock skull faces into the box. Swap just that connected
            # piece for a turned, socket-forward cranium with the same scale.
            head, ivory = model('hskull')
            pts, faces = np.unique(v.reshape(-1,3),axis=0,return_inverse=True)
            parts = trimesh.Trimesh(pts,faces.reshape(-1,3),process=False)
            groups = trimesh.graph.connected_components(parts.face_adjacency, nodes=np.arange(len(v)))
            old, = [g for g in groups if len(g)==len(head) and v[g,:,-1].max() < 0]
            v, c = v.copy(), c.copy()
            head = head-(head.min((0,1))+head.max((0,1)))*.5
            tilt = trimesh.transformations.euler_matrix(-np.pi/2,.26,-.15)
            v[old] = head@tilt[:3,:3].T + [.01,.54,-.78]
            c[old] = ivory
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
        surface = stock(code)
        if code == 'hpost_skull':
            split = len(v)-len(skull)
            add((v-centre+[x,1,z])[:split],c[:split],1)
            add((v-centre+[x,1,z])[split:],c[split:],2)
        elif code.startswith('hcoffin_decorated'):
            # Separate the bones from the timber in the multi-material model.
            mask = c.mean(axis=(1,2)) > 155
            for region,kind in [(mask,2),(~mask,1)]:
                add((v-centre+[x,1,z])[region], c[region],kind)
        else:
            add(v-centre+[x,1,z], c, surface)
    foundation(rng, light)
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
            rod([x,1,top[2]], top, .38, '877e4b',1)
            orb(top,[.85,3,.85],tint)
    distress(tag, tint, rng, add, rod, orb, curve, rgb)
    v = np.concatenate(triangles)
    surface = np.concatenate(surfaces)
    # Distort welded corners together, preserving prop seams and the measured floor.
    x,y,z = v.transpose(2,0,1)
    damage = .23*np.clip((y-1)*.5,0,1)
    v += damage[:,:,None]*np.stack([np.sin(y*1.7+z),np.cos(x*.8+z*.45),np.sin(x-y*.7)],axis=-1)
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
    visibility, wear = exposure(v, normals)
    # One warm overhead key, cool bounced fill, a narrow haunt-coloured rim.
    key = np.maximum(0, normals @ [-.54,.66,-.52])
    rim = np.maximum(0, normals @ [.82,.28,.5])
    paint = np.array([[.96,.98,.94],[1.08,.86,.73],[1.1,1.02,.82],[.8,1,.99],
                      [.94,.78,.71],[1.03,.93,.74],[1,1,1],[.92,.99,.94]])[surface]
    c = (c*.54 + c.mean(2,keepdims=True)*.46) * paint
    c *= np.array([.46,.52,.54]) + key[:,None,None]*[.8,.74,.65]
    c += light * (.04+.35*rim[:,None,None])
    c *= .29+.71*visibility[:,:,None]
    normal = np.broadcast_to(np.rint((normals[:,None,:]+1)*127.5), v.shape)
    details = np.stack((np.rint(255*wear*visibility),surface),-1)
    distance = _wear(v, normals, True)
    vertices = np.concatenate((np.rint(v*10),np.clip(c,0,255).round(),normal,details,distance),axis=2).reshape(-1,14)
    vertices,indices = np.unique(vertices.astype(int),axis=0,return_inverse=True)
    if (vertices[:,1] < 0).any() or (np.abs(vertices[:,:3]) > [460,800,220]).any():
        raise ValueError(f'{tag} violates the phone footprint')
    if len(vertices)>65535 or len(v)>10000:
        raise ValueError((tag,len(vertices),len(v)))
    packed = np.empty(len(vertices),dtype=[('pos','<i2',3),('col','u1',11)])
    packed['pos'],packed['col'] = vertices[:,:3],vertices[:,3:]
    data = struct.pack('<HH',len(vertices),len(v)) + packed.tobytes() + indices.astype('<u2').tobytes()
    (DEST / (tag+'.bytes')).write_bytes(data)
    print(tag,len(v),len(data),np.ceil(v.max((0,1))).astype(int))


for line in Path(__file__).with_name('scenes.txt').read_text().splitlines():
    if line and not line.startswith('#'):
        triangles, pigments, surfaces = [], [], []
        assemble(line)
