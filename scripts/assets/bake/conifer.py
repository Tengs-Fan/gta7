# python -I conifer.py <twig diffuse> <twig alpha> <out.png>: boughs for the county's conifers, laid out from the twigs of Poly Haven's
# fir_tree_01. Upper half: a long bough, its foot at the left. Lower left: a treetop, its foot at the bottom. Lower right: a dead bough, foot left.
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
col = Image.open(sys.argv[1]).convert('RGB'); op = Image.open(sys.argv[2]).convert('L')
src = np.dstack([np.asarray(col), np.asarray(op)])
def cut(x0, y0, x1, y1):
    p = src[y0:y1, x0:x1].copy(); lab, _ = ndimage.label(ndimage.binary_dilation(p[..., 3] > 90, iterations=2))
    # The twig alone, without the ends of its neighbours on the sheet.
    p[lab != np.bincount(lab.ravel())[1:].argmax() + 1, 3] = 0
    return Image.fromarray(p, 'RGBA')
BIG = [cut(314, 406, 660, 798), cut(646, 460, 984, 853), cut(666, 40, 964, 381), cut(190, 44, 441, 322)]
SMALL = [cut(550, 98, 604, 237), cut(508, 266, 648, 411)]
random.seed(11)
def lay(tile, twig, x, y, ang, length, light):
    """The twig with its foot at (x, y), pointing `ang` radians off +x (positive down the picture), `length` px long."""
    h = max(8, int(length)); w = max(6, int(twig.width * h / twig.height))
    v = np.asarray(twig.resize((w, h), Image.LANCZOS)).astype(float)
    v[..., :3] *= light
    im = Image.fromarray(v.clip(0, 255).astype('uint8'), 'RGBA')
    R = int(math.hypot(w, h)) + 3
    p = Image.new('RGBA', (2 * R, 2 * R), (0, 0, 0, 0)); p.paste(im, (R - w // 2, R - h), im)
    p = p.rotate(-90 - math.degrees(ang), Image.BICUBIC)
    full = Image.new('RGBA', tile.size, (0, 0, 0, 0)); full.paste(p, (int(x) - R, int(y) - R)); tile.alpha_composite(full)
def stem(tile, pts, w0, w1, c):
    a = np.asarray(tile).copy(); H, W = a.shape[:2]
    n = 1600
    for i in range(n):
        t = i / (n - 1); x = pts[0][0] + (pts[1][0] - pts[0][0]) * t; y = pts[0][1] + (pts[1][1] - pts[0][1]) * t; r = w0 + (w1 - w0) * t
        x0, x1, y0, y1 = [int(round(q)) for q in (x - r, x + r + 1, y - r, y + r + 1)]
        a[max(y0, 0):y1, max(x0, 0):x1] = [*c, 255]
    return Image.fromarray(a, 'RGBA')
W, H = 2048, 1024
def bough(w, h, n):
    t0 = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    jobs = []
    for i in range(n):
        t = .05 + .83 * i / (n - 1)
        for s in (-1, 1):
            u = min(1, t + random.uniform(-.025, .025))
            reach = h * .5 * min(1, .5 + 2.2 * u) * (1 - .5 * max(0, u - .45) / .55)
            ang = s * (math.radians(58) - math.radians(20) * u + random.uniform(-.12, .12))
            jobs.append((u, ang, reach * random.uniform(.8, 1.02) / max(.8, abs(math.sin(ang)) + .1)))
    jobs.sort(key=lambda j: -j[0])
    # An under layer in the bough's own shade, then the twigs that see the sky.
    for u, ang, l in jobs: lay(t0, random.choice(BIG), u * w * .97, h / 2, ang * .8, l * .92, random.uniform(.42, .6))
    for u, ang, l in jobs:
        lay(t0, random.choice(BIG), max(6, u * w * .97), h / 2, ang, l, random.uniform(.85, 1.2))
    lay(t0, BIG[0], w * .8, h / 2, 0, w * .19, 1.15)
    return stem(t0, ((0, h / 2), (w * .86, h / 2)), h * .011, 2, (92, 74, 56))
out = Image.new('RGBA', (W, H * 2), (0, 0, 0, 0))
out.paste(bough(W, H, 13), (0, 0))
top = Image.new('RGBA', (H, H), (0, 0, 0, 0))
for layer in (0, 1):
    for i in range(8):
        t = 1 - i / 8
        for s in (-1, 1):
            # y up the leader; short nearly level twigs, shorter to the tip.
            y = H - 8 - (H * .84) * t
            lay(top, random.choice(BIG), H / 2, y, -math.pi / 2 + s * (math.radians(66) - math.radians(28) * t + random.uniform(-.1, .1)), H * (.47 - .33 * t) * random.uniform(.85, 1.05), (.5 if layer == 0 else 1.05) * random.uniform(.9, 1.12))
lay(top, BIG[2], H / 2, H * .3, -math.pi / 2, H * .28, 1.15)
out.paste(stem(top, ((H / 2, H), (H / 2, H * .1)), 11, 2, (92, 74, 56)), (0, H))
dead = Image.new('RGBA', (H, H), (0, 0, 0, 0)); d = ImageDraw.Draw(dead)
def twig(x, y, ang, l, w, deep):
    for k in range(12):
        x1, y1 = x + math.cos(ang) * l / 12, y + math.sin(ang) * l / 12; c = random.uniform(.75, 1.15)
        d.line([x, y, x1, y1], fill=(int(112 * c), int(100 * c), int(86 * c), 255), width=max(3, int(w * (1 - .7 * k / 12)))); x, y = x1, y1; ang += random.uniform(-.09, .09)
        if deep and k > 1 and random.random() < .75: twig(x, y, ang + random.choice((-1, 1)) * random.uniform(.5, 1), l * random.uniform(.2, .45) * (1 - k / 16), w * .5, deep - 1)
twig(0, H / 2, 0, H * .9, 24, 2)
out.paste(dead, (H, H))
v = np.asarray(out).astype(float)
v[:6] = 0; v[H - 6:H + 6, :, 3] = 0; v[-3:, :, 3] = 0; v[:, -6:, 3] = 0; v[H:, H - 6:H + 0, 3] = 0
al = v[..., 3] > 110
idx = ndimage.distance_transform_edt(~al, return_distances=False, return_indices=True)
v[..., :3] = v[..., :3][idx[0], idx[1]]
im = Image.fromarray(v.astype('uint8'), 'RGBA').resize((1024, 1024), Image.LANCZOS); im.save(sys.argv[3])
a = np.asarray(im); print('coverage', (a[:512, :, 3] > 128).mean(), 'mean', a[:512][a[:512, :, 3] > 128][:, :3].mean(0))
