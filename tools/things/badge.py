"""Art of the hanging ID badge (Resources/Badge), from the web badge in D:/Repos/haunt-badge.

Cards: everything the phone prints itself is wiped off the two faces. Clips: the 30 carabiner meshes, packed small.
Items: one plain sentence per belief item. Fonts: Roboto (OFL) cut to the Latin letters.
    python badge.py [path to haunt-badge] [Roboto variable ttf]
"""
import base64, io, json, os, re, struct, subprocess, sys
import cv2, numpy as np

WEB = sys.argv[1] if len(sys.argv) > 1 else 'D:/Repos/haunt-badge'
FONT = sys.argv[2] if len(sys.argv) > 2 else 'C:/haunt-work/badge-src/font/R.ttf'
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = ROOT + '/phone/Assets/Resources/Badge'
TABLE = 'C:/AR-Party-Horror/gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md'
os.makedirs(OUT, exist_ok=True)


def wipe(img, x0, y0, x1, y1, far=11, grow=13):
    """Print off, paper stays: whatever differs from the paper is filled from the paper round it."""
    a = img[y0:y1, x0:x1].astype(np.float32)
    paper = np.median(a.reshape(-1, 3), 0)
    ink = (np.abs(a - paper).max(2) > far).astype(np.uint8)
    keep = 1 - cv2.dilate(ink, np.ones((grow, grow), np.uint8)).astype(np.float32)
    k = (0, 0)
    fill = cv2.GaussianBlur(a * keep[..., None], k, 25) + paper * 1e-3
    fill /= (cv2.GaussianBlur(keep, k, 25) + 1e-3)[..., None]
    img[y0:y1, x0:x1] = np.where(keep[..., None] > 0, a, fill).clip(0, 255).astype(np.uint8)


def faces():
    from PIL import Image, ImageDraw, ImageFont
    f = cv2.imread(WEB + '/site/front.jpg'); b = cv2.imread(WEB + '/site/back.jpg')
    # photo studio in the window: light in the middle, darker to the corners
    x0, y0, x1, y1 = 212, 530, 1288, 1294
    yy, xx = np.mgrid[0:y1 - y0, 0:x1 - x0].astype(np.float32)
    g = 214 - 70 * np.hypot((xx / (x1 - x0) - .5) * 1.1, yy / (y1 - y0) - .42) ** 1.5 * 1.6
    f[y0:y1, x0:x1] = np.stack([g * 1.0, g * .985, g * .96], -1)
    cv2.rectangle(f, (x0, y0), (x1 - 1, y1 - 1), (150, 160, 165), 2)
    # masks the phone tints: the pale strands of the hair, the skin swatch, the face
    def mask(name, x0, y0, x1, y1, pick):
        a = f[y0:y1, x0:x1].astype(np.float32); m = pick(a).astype(np.float32)
        m = cv2.GaussianBlur(m, (0, 0), .8)
        rgba = np.full(a.shape[:2] + (4,), 255, np.uint8); rgba[..., 3] = (m * 255).astype(np.uint8)
        cv2.imwrite(f'{OUT}/{name}.png', rgba); print(name, x0, y0, x1, y1, round(float(m.mean()), 2))
    orange = lambda a: (a[..., 2] - a[..., 0] > 60)
    grey = lambda a: (a.max(2) - a.min(2) < 26) & (a.mean(2) > 120) & (a.mean(2) < 222)
    mask('mask-hair', 270, 1595, 362, 1705, lambda a: grey(a) | orange(a))
    mask('mask-skin', 566, 1610, 645, 1667, lambda a: orange(a))
    mask('mask-head', 850, 1600, 940, 1700, lambda a: orange(a))
    wipe(f, 170, 1350, 1330, 1566)
    for x in (208, 498, 786, 1075): wipe(f, x, 1746, x + (218 if x != 1075 else 216), 1790)
    wipe(b, 185, 600, 1315, 1735)
    wipe(b, 158, 2016, 596, 2050)
    # the seal belongs to every belief: an H for Haunt
    k = 8; cx, cy = 750, 1992; r = 37; t = Image.fromarray(cv2.resize(b[cy - r:cy + r, cx - r:cx + r], None, fx=k, fy=k)[..., ::-1]); d = ImageDraw.Draw(t); c = r * k
    d.ellipse([c - 34 * k] * 2 + [c + 34 * k] * 2, fill=(24, 46, 80), outline=(196, 164, 100), width=2 * k)
    d.text((c, c), 'H', (214, 184, 120), ImageFont.truetype('C:/Windows/Fonts/georgiab.ttf', 52 * k), 'mm')
    b[cy - r:cy + r, cx - r:cx + r] = cv2.resize(np.array(t)[..., ::-1], (2 * r, 2 * r), interpolation=cv2.INTER_AREA)
    for n, i in (('front', f), ('back', b)):
        cv2.imwrite(f'{OUT}/{n}.jpg', i, [1, 93])
        cv2.imwrite(f'{OUT}/{n}-foil.jpg', cv2.imread(f'{WEB}/site/{n}-foil.jpg'), [1, 88])


def clips():
    import trimesh
    text = open(WEB + '/site/clips.js', encoding='utf-8').read()
    rows = [json.loads(x.rstrip(',')) for x in re.findall(r'^\s*(\{.*\}),?$', text, re.M)]
    for c in rows:
        n = '%02d' % c['n']; parts = []
        for tail in ('a', 'b') if 'split' in c else ('',):
            glb = base64.b64decode(json.load(open(f'{WEB}/site/clips/{n}{tail}.json'))['glb'])
            m = trimesh.load(io.BytesIO(glb), file_type='glb', process=False, force='mesh')
            v = np.round(np.asarray(m.vertices) * 128).astype('<i2'); i = np.asarray(m.faces).astype('<u2')
            assert len(v) < 65536 and np.abs(m.vertices).max() < 255
            parts.append(struct.pack('<ii', len(v), i.size) + v.tobytes() + i.tobytes())
        open(f'{OUT}/clip-{n}.bytes', 'wb').write(b''.join(parts))
        open(f'{OUT}/clip-{n}.jpg', 'wb').write(open(f'{WEB}/site/clips/{n}.jpg', 'rb').read())
    cv2.imwrite(OUT + '/clips.png', cv2.imread(WEB + '/site/clips/thumbs.png', -1))
    json.dump([dict(name=c['name'], turn=c['turn'], top=c['top'], eye=c['eye'], split='split' in c) for c in rows], open(OUT + '/clips.json', 'w'), separators=(',', ':'))
    print(len(rows), 'clips')


OWN = {  # Ian's own wording from the reference card
    'D38': ('KHANDA ▪ SACRED EMBLEM', 'A double-edged sword encircled by a chakkar (quoit) and flanked by two curved kirpans. Represents divine justice, spiritual sovereignty, and the eternal unity of spiritual and temporal authority.'),
    'D32': ('KIRPAN ▪ CEREMONIAL BLADE', 'A sacred ceremonial blade worn as a moral mandate to defend justice, protect the vulnerable, and stand against tyranny. Signifies courage, mercy, and honor.'),
    'D31': ('KARA ▪ SACRED STEEL BRACELET', 'An unbroken circular iron or steel bracelet symbolizing eternity, continuous connection to the divine, unwavering restraint, and communal solidarity.'),
    'D33': ('KANGHA ▪ WOODEN COMB', 'A traditional wooden comb worn in the hair. Symbolizes cleanliness, personal discipline, mental order, and maintaining a dignified natural state.'),
    'D36': ('DASTAR ▪ SACRED TURBAN', 'A hand-tied turban worn as an emblem of self-respect, honor, spiritual equality, and moral duty. Crowns and protects uncut hair (Kesh) with dignity.'),
}
LINES = {  # not in the table
    'D07': 'The medal carries "Vade retro satana": get behind me, Satan.',
    'D203': 'A candle left burning on the corner for someone who did not make it home.',
    'D205': 'The handshake that says who you are with before you say a word.',
    'D207': 'What the old head on the block says goes, because he has seen it all before.',
    'D209': 'A plain brick, kept close for when talking is over.',
    'D210': 'One whistle from the corner tells the whole block that trouble is coming.',
    'D213': 'A found flashlight whose batteries are always about to give out.',
    'D220': 'A broken piece of mirror, good enough to look round a corner.',
    'D230': 'The bag you bring yourself, so nothing gets thrown away.',
    'D289': 'Maccabee means hammer, the name of the fighters who won back the Temple.',
    'D290': 'Pre-packed bread and juice, handed out to thousands of seats at once.',
    'D291': 'The golden plates Joseph Smith said he translated the Book of Mormon from.',
    'D241': 'Leave it to the dice, man. The universe already knows how they land.',
    'D242': 'Beads to count while you breathe and say om.',
    'D244': 'Light it, breathe out, and everything starts to move by itself.',
    'D246': 'Snacks bought ahead, because the munchies always come.',
    'D250': 'A soft lamp that turns any room into a good place to sit.',
    'D255': 'Goldfish and granola bars, always in the bag for when somebody is hungry.',
    'D259': 'One roll fixes the toy, the shoe, the car seat and the costume.',
}


def items():
    table = {}
    for line in open(TABLE, encoding='utf-8'):
        c = [x.strip() for x in line.strip().strip('|').split('|')]
        if re.match(r'D\d+$', c[0]): table[c[0]] = c[-1]
    roster = json.load(open(ROOT + '/phone/Assets/Resources/Things/things.json', encoding='utf-8'))
    names = {i['id']: i for i in roster['items'] if i.get('belief')}
    does = dict(l.rstrip('\n').split('|') for l in open(ROOT + '/tools/things/effects.txt', encoding='utf-8'))
    assert set(does) == set(names), set(does) ^ set(names)
    out = []
    for i in list(OWN) + [i for i in names if i not in OWN]:
        if i in OWN: out.append(dict(id=i, title=OWN[i][0], does=does[i], text=OWN[i][1])); continue
        t = LINES.get(i) or re.sub(r'^Everyone knows (that )?', '', table[i].split(', so ')[0])
        t = t[0].upper() + t[1:]
        out.append(dict(id=i, does=does[i], text=t if t[-1] in '.!?' else t + '.'))
    assert all(re.fullmatch(r'[\x20-\x7e]+', o['does'] + o['text']) for o in out), [o for o in out if not re.fullmatch(r'[\x20-\x7e]+', o['text'])]
    json.dump(out, open(OUT + '/items.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print(len(out), 'items, longest', max(len(o['text']) for o in out))


def fonts():
    for n, w in (('Regular', 400), ('Bold', 700)):
        subprocess.check_call([sys.executable, '-m', 'fontTools.varLib.instancer', FONT, f'wght={w}', 'wdth=100', '-o', 'tmp.ttf'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.check_call([sys.executable, '-m', 'fontTools.subset', 'tmp.ttf', '--unicodes=U+0020-017F,U+2013,U+2014,U+2018-201D,U+2022,U+2026,U+25AA,U+2190-2193', '--layout-features=kern', f'--output-file={OUT}/Roboto-{n}.ttf'])
    os.remove('tmp.ttf')


faces(); clips(); items(); fonts()
print(sum(os.path.getsize(OUT + '/' + f) for f in os.listdir(OUT)) // 1024, 'KB')
