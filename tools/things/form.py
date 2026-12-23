"""Paper and ink of the form under the badge (Resources/Form). Pen strokes are white with alpha; the phone tints them with its ink.
    python form.py [folder with Caveat.ttf and SpecialElite.ttf]
"""
import os, subprocess, sys
import cv2, numpy as np

FONTS = sys.argv[1] if len(sys.argv) > 1 else 'C:/haunt-work/badge-src/font'
OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../phone/Assets/Resources/Form'))
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(47)
blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s)


def noise(h, w, s):
    n = blur(rng.normal(size=(h, w)).astype(np.float32), s); return n / n.std()


def paper(h=880, w=1200):
    p = np.full((h, w), 1, np.float32) + noise(h, w, .7) * .008 + noise(h, w, 3) * .007 + noise(h, w, 90) * .012
    fibre = np.zeros((h, w), np.float32)
    for _ in range(900):
        x, y, a, l = rng.uniform(0, w), rng.uniform(0, h), rng.uniform(0, 6.3), rng.uniform(6, 26)
        cv2.ellipse(fibre, (int(x), int(y)), (int(l), int(l * .5)), np.degrees(a), 0, int(rng.uniform(30, 110)), float(rng.uniform(-1, 1)), 1, cv2.LINE_AA)
    p += blur(fibre, .6) * .022
    # two folds, as if it came out of an envelope: light on one side, dark on the other
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    for at, line in ((h * .47, yy + noise(h, w, 40) * .6), (w * .5, xx + noise(h, w, 40) * .6)):
        d = line - at; p += .035 * np.exp(-((d + 2) / 2.2) ** 2) - .05 * np.exp(-((d - 1.5) / 2) ** 2) - .012 * np.exp(-np.abs(d) / 40) * np.sign(d)
    rgb = p[..., None] * np.array([206, 230, 240], np.float32)          # b g r
    ring = np.abs(np.hypot(xx - w * .83, (yy - h * .20)) - 118 - noise(h, w, 25) * 2.2)  # a mug stood here
    stain = np.exp(-(ring / 4.5) ** 2) * np.clip(noise(h, w, 45) * .5 + .75, .1, 1.3) * .16 + (np.hypot(xx - w * .83, yy - h * .2) < 118) * .02
    rgb *= 1 - stain[..., None] * np.array([1.0, .62, .38])
    edge = np.minimum(np.minimum(xx, w - xx), h - yy); rgb *= 1 - .10 * np.exp(-edge / 34)[..., None]
    cv2.imwrite(OUT + '/paper.jpg', rgb.clip(0, 255).astype(np.uint8), [1, 92])


def tear(w=1200, h=64):
    """Torn top edge with its shadow on the board; the lower part joins the paper."""
    line = 36 + np.cumsum(rng.normal(size=w)) * .35; line -= np.linspace(line[0], line[-1], w) - 36
    line = line + noise(1, w, 1.2)[0] * 1.3
    yy = np.arange(h, dtype=np.float32)[:, None]; a = np.clip(yy - line + .5, 0, 1)
    fluff = np.clip((yy - line) / np.maximum(6 + noise(1, w, 6)[0] * 2, 2), 0, 1)
    col = np.array([206, 230, 240]) * (1.0 + noise(h, w, .8)[..., None] * .012); white = np.array([244, 248, 250])
    side = np.arange(w); col = col * (1 - .10 * np.exp(-np.minimum(side, w - side) / 34.))[None, :, None]
    rgb = white * (1 - fluff[..., None]) + col * fluff[..., None]
    shade = blur(np.vstack([np.zeros((40, w), np.float32), a.astype(np.float32), np.ones((40, w), np.float32)]), 12)[40 + 8:40 + 8 + h] * .55
    al = a + (1 - a) * shade; rgb = rgb * (a / np.maximum(al, 1e-4))[..., None]
    cv2.imwrite(OUT + '/tear.png', np.dstack([rgb, al * 255]).clip(0, 255).astype(np.uint8))


def pen(name, w, h, strokes, width=5.5, ink=.9):
    """strokes: lists of points through which the pen runs."""
    k = 4; m = np.zeros((h * k, w * k), np.float32)
    for pts in strokes:
        p = np.array(pts, np.float32); p = np.vstack([p[0] * 2 - p[1], p, p[-1] * 2 - p[-2]]); run = []
        for i in range(1, len(p) - 2):
            a, b, c, d = p[i - 1:i + 3]
            for t in np.linspace(0, 1, 60, endpoint=False): run.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
        n = len(run); press = 1 + .16 * np.sin(np.linspace(0, rng.uniform(4, 9), n) + rng.uniform(0, 6)); s = np.linspace(0, 1, n)
        press *= np.clip(s / .05, .55, 1) * np.clip((1 - s) / .12, .3, 1)
        for q, r in zip(run, press): cv2.circle(m, (int(q[0] * k * 16), int(q[1] * k * 16)), int(width * k / 2 * r * 16), 1, -1, cv2.LINE_AA, 4)
    m = cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA); m = np.clip(m * (ink + noise(h, w, 1.1) * .07 + noise(h, w, 7) * .05), 0, 1)
    cv2.imwrite(f'{OUT}/{name}.png', np.dstack([np.full((h, w, 3), 255, np.uint8), (m * 255).astype(np.uint8)]))


def printed(name, w, h, inset, lines, rough=.12):
    """A box as an old press prints it: nearly straight, the ink a little thin in places."""
    m = np.zeros((h * 4, w * 4), np.float32)
    for off, thick in lines: cv2.rectangle(m, tuple([int((inset + off) * 4)] * 2), (int((w - inset - off) * 4), int((h - inset - off) * 4)), 1, int(thick * 4), cv2.LINE_AA)
    m = cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA); m = np.clip(m * (.92 + noise(h, w, .9) * rough), 0, 1)
    cv2.imwrite(f'{OUT}/{name}.png', np.dstack([np.full((h, w, 3), 255, np.uint8), (m * 255).astype(np.uint8)]))


def ballpoint(length=620, wide=54):
    """The pen itself, lying toward the lower right with its point at the upper left corner."""
    x = np.arange(length, dtype=np.float32)[None]; y = (np.arange(wide, dtype=np.float32)[:, None] - wide / 2 + .5)
    r = np.interp(x[0], [0, 3, 12, 14, 70, 74, 150, 560, 566, 600, 604, length], [1.5, 3, 4.5, 7, 19, 21, 22, 22, 17, 17, 14, 13])[None]
    n = np.clip(y / r, -1, 1); up = np.sqrt(1 - n * n); light = .30 + .55 * np.clip(-n * .6 + up * .75, 0, 1)
    gloss = np.exp(-((n + .45) / .13) ** 2) * .75 + np.exp(-((n - .72) / .08) ** 2) * .18
    steel, navy, gold = np.array([205, 205, 200.]), np.array([96, 48, 20.]), np.array([92, 168, 214.])
    base = np.where((x < 72)[..., None], steel, np.where(((x < 82) | ((x > 552) & (x < 566)))[..., None], gold, np.where((x > 566)[..., None], steel, navy)))
    base = np.broadcast_to(base, (wide, length, 3)); rgb = base * light[..., None] * 1.25 + 255 * gloss[..., None]
    al = np.clip(r - np.abs(y) + .5, 0, 1)
    img = np.zeros((wide + 40, length + 20, 4), np.float32); img[20:20 + wide, 10:10 + length] = np.dstack([rgb.clip(0, 255), np.broadcast_to(al, (wide, length)) * 255])
    side = 470; ang = 43; M = cv2.getRotationMatrix2D((10, 20 + wide / 2), -ang, .92); M[:, 2] += (14 - 10, 14 - 20 - wide / 2)
    pre = img.copy(); pre[..., :3] *= pre[..., 3:] / 255
    o = cv2.warpAffine(pre, M, (side, side), flags=cv2.INTER_AREA)
    a = o[..., 3] / 255; s = blur(np.roll(np.roll(a, 16, 0), -9, 1), 7) * .34 * (1 - a); s[:, :1] = 0
    al = a + s; rgb = o[..., :3] / np.maximum(al, 1e-3)[..., None]
    cv2.imwrite(OUT + '/pen.png', np.dstack([rgb, al * 255]).clip(0, 255).astype(np.uint8))


paper(); tear(); ballpoint()
printed('box', 96, 96, 6, [(0, 2.6)])
printed('stamp', 420, 170, 10, [(0, 9), (15, 3.5)], .3)
printed('check', 64, 64, 6, [(0, 3.4)])
pen('tick', 96, 96, [[(14, 50), (24, 62), (36, 80), (52, 50), (88, 8)]], 8)
pen('ring', 200, 200, [[(128, 22), (70, 14), (18, 70), (20, 134), (76, 186), (144, 176), (188, 116), (170, 48), (112, 16), (66, 30)]], 6)
pen('next', 120, 96, [[(16, 49), (52, 45), (102, 48)], [(68, 18), (88, 34), (104, 48), (86, 62), (66, 80)]], 7)
pen('skip', 120, 96, [[(20, 18), (42, 34), (58, 48), (40, 62), (18, 80)], [(64, 17), (86, 33), (104, 47), (84, 63), (62, 81)]], 7)
rule = np.zeros((12, 900), np.float32); rule[5:7] = 1; rule = np.clip(rule * (.8 + noise(12, 900, 1) * .15), 0, 1)
cv2.imwrite(OUT + '/rule.png', np.dstack([np.full((12, 900, 3), 255, np.uint8), (rule * 255).astype(np.uint8)]))
subprocess.check_call([sys.executable, '-m', 'fontTools.varLib.instancer', FONTS + '/Caveat.ttf', 'wght=650', '-o', 'tmp.ttf'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
for src, to in (('tmp.ttf', 'Handwriting'), (FONTS + '/SpecialElite.ttf', 'Typewriter')):
    subprocess.check_call([sys.executable, '-m', 'fontTools.subset', src, '--unicodes=U+0020-017F,U+2013,U+2014,U+2018-201D,U+2022,U+2026', f'--output-file={OUT}/{to}.ttf'])
os.remove('tmp.ttf')
print(sum(os.path.getsize(OUT + '/' + f) for f in os.listdir(OUT)) // 1024, 'KB')
