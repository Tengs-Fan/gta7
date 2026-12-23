# python -I palmfrond.py <Foliage001 colour> <Foliage001 opacity> <out.png>: a palm frond from the ambientCG scan's blades, set along
# a rib that runs left (its foot) to right (its tip); the upper half green, the lower half the same frond dead and dry.
import sys, math, random
import numpy as np
from PIL import Image
from scipy import ndimage
col = np.asarray(Image.open(sys.argv[1]).convert('RGB')); op = np.asarray(Image.open(sys.argv[2]).convert('L'))
lab, _ = ndimage.label(op > 127)
blades = []
for k, (sy, sx) in enumerate(ndimage.find_objects(lab)):
    m = lab[sy, sx] == k + 1
    # The whole, nearly straight blades with their tips.
    if m.sum() < 9000 or sx.stop - sx.start > 60 or sx.start > 380 and sx.start < 640: continue
    blades.append(Image.fromarray(np.dstack([col[sy, sx], np.where(m, 255, 0).astype('uint8')]), 'RGBA'))
print('blades', len(blades))
random.seed(5)
W, H = 2048, 1024
out = Image.new('RGBA', (W, H * 2), (0, 0, 0, 0))
for dry in (0, 1):
    tile = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    n = 62
    jobs = []
    for i in range(n):
        t = 0.09 + 0.89 * i / (n - 1)
        reach = H * 0.47 * min(1, 0.45 + 2.6 * (t - 0.05)) * (1 - 0.62 * max(0, t - 0.55) / 0.45)
        for s in (-1, 1):
            if dry and random.random() < 0.3: continue
            # Nearly square to the rib at its foot, swept forward towards the tip.
            ang = s * (math.radians(72) - math.radians(52) * t ** 1.4 + random.uniform(-.09, .09) * (2.5 if dry else 1))
            jobs.append((t, ang, reach * random.uniform(.86, 1.04) / max(0.55, abs(math.sin(ang)) ** 0.5)))
    random.shuffle(jobs)
    for t, ang, length in jobs:
        b = random.choice(blades)
        w, h = max(9, int(H * 0.034 * random.uniform(.8, 1.1) * (1 - .35 * t))), int(length)
        im = b.resize((w, h), Image.LANCZOS)
        v = np.asarray(im).astype(float)
        light = random.uniform(.8, 1.18) * (np.where(np.arange(w) < w / 2, 1.13, .87)[None, :, None])
        v[..., :3] *= light
        if dry:
            g = v[..., :3].mean(-1, keepdims=True)
            v[..., :3] = g * np.array([1.75, 1.35, .86])
        im = Image.fromarray(v.clip(0, 255).astype('uint8'), 'RGBA')
        R = int(math.hypot(w, h)) + 4
        p = Image.new('RGBA', (2 * R, 2 * R), (0, 0, 0, 0)); p.paste(im, (R - w // 2, R - h), im)
        p = p.rotate(-90 + math.degrees(ang), Image.BICUBIC)
        full = Image.new('RGBA', (W, H), (0, 0, 0, 0)); full.paste(p, (int(t * W * 0.885) - R, H // 2 - R))
        tile.alpha_composite(full)
    a = np.asarray(tile).copy()
    x = np.arange(W)
    half = np.clip(15 * (1 - x / (W * .95)) + 2, 0, 15)
    for i in range(int(W * .885)):
        y0, y1 = int(H / 2 - half[i]), int(H / 2 + half[i]) + 1
        shade = 1 - np.abs(np.linspace(-1, 1, y1 - y0)) * .4
        a[y0:y1, i, :3] = (np.array([150, 118, 70] if dry else [122, 134, 62]) * shade[:, None]); a[y0:y1, i, 3] = 255
    a[:12] = 0; a[-12:] = 0; a[:, -12:] = 0
    out.paste(Image.fromarray(a, 'RGBA'), (0, H * dry))
v = np.asarray(out).astype(float); al = v[..., 3] > 128
idx = ndimage.distance_transform_edt(~al, return_distances=False, return_indices=True)
v[..., :3] = v[..., :3][idx[0], idx[1]]
im = Image.fromarray(v.astype('uint8'), 'RGBA').resize((1024, 1024), Image.LANCZOS); im.save(sys.argv[3])
print('coverage', (np.asarray(im)[:512, :, 3] > 128).mean(), 'mean', v[:H][al[:H]][:, :3].mean(0))
