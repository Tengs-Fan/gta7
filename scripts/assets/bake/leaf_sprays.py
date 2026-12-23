"""Composes the leaf atlas's tiles anew from its own sprays at half size: python -I leaf_sprays.py <leaves.png> <out.png>

The first bake's leaves are 10 cm across on a 1.1 m card, so a crown read as a heap of pebbles. Here each open tile is a
bough: smaller sprays along a stem and its side twigs, sky between them, the ones behind darker; the last tile is a loose
clump of them.
"""
import math
import random
import sys

from PIL import Image, ImageDraw, ImageEnhance

src = Image.open(sys.argv[1]).convert('RGBA')
S = src.width // 2
tiles = [src.crop(((k % 2) * S, (k // 2) * S, (k % 2 + 1) * S, (k // 2 + 1) * S)) for k in range(4)]
rnd = random.Random(41)
UP = 2  # Drawn at twice the size and brought down, so that the leaves' edges stay smooth.


def shaded(im, k, warm):
    r, g, b, a = im.split()
    return Image.merge('RGBA', (r.point(lambda v: min(255, int(v * k * (1 + warm)))), g.point(lambda v: min(255, int(v * k))), b.point(lambda v: min(255, int(v * k * (1 - warm)))), a))


def spray(canvas, x, y, angle, size, k):
    """A spray whose twig starts at (x, y) and points `angle` from upright; `size` is its length in px."""
    im = tiles[rnd.randrange(3)].resize((int(size), int(size)), Image.LANCZOS)
    if rnd.random() < 0.5:
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
    im = shaded(im, k, rnd.uniform(-0.05, 0.1))
    # Turned about its twig's foot, which is at the middle of its lower edge.
    big = Image.new('RGBA', (im.width * 2, im.height * 2))
    big.alpha_composite(im, (im.width // 2, int(im.height * 0.03)))
    big = big.rotate(-math.degrees(angle), Image.BICUBIC, center=(im.width, im.height))
    ox, oy = int(x - im.width), int(y - im.height)
    layer = Image.new('RGBA', canvas.size)
    layer.paste(big, (ox, oy))
    canvas.alpha_composite(layer)


def bough(n):
    c = Image.new('RGBA', (S * UP, S * UP))
    W = S * UP
    bend = rnd.uniform(-0.12, 0.12)
    stem = [(W * (0.5 + bend * math.sin(t * 2.4)), W * (0.985 - 0.62 * t)) for t in [i / 12 for i in range(13)]]
    at = lambda t: stem[min(12, int(t * 12))]
    twigs = []
    for i in range(n):
        t = 0.1 + 0.9 * i / (n - 1)
        side = 1 if i % 2 else -1
        twigs.append((t, side * rnd.uniform(0.6, 1.25) * (1 - 0.45 * t)))
    # The far ones first, and darker.
    order = twigs[:]
    rnd.shuffle(order)
    d = ImageDraw.Draw(c)
    for j, (t, a) in enumerate(order):
        x, y = at(max(t, 0.22))
        l = W * rnd.uniform(-0.16, 0.17) * (1.15 - 0.5 * t)
        x1, y1 = x + math.sin(a) * l, y - math.cos(a) * l
        if l > 0:
            d.line([(x, y), (x1, y1)], fill=(52, 42, 30, 255), width=4)
        depth = 0.62 + 0.46 * j / len(order)
        spray(c, x1, y1, a + rnd.uniform(-0.25, 0.25), W * rnd.uniform(0.2, 0.31), depth)
    d = ImageDraw.Draw(c)
    d.line(stem[:9], fill=(58, 46, 32, 255), width=8, joint='curve')
    x, y = stem[-1]
    spray(c, x, y, rnd.uniform(-0.2, 0.2), W * 0.36, 1.1)
    return c


def clump():
    c = Image.new('RGBA', (S * UP, S * UP))
    W = S * UP
    for j in range(46):
        a = rnd.uniform(0, 2 * math.pi)
        r = W * 0.33 * math.sqrt(rnd.random())
        # Its middle, not its foot, where it falls.
        t, l = a + rnd.uniform(-1.6, 1.6), W * rnd.uniform(0.2, 0.28)
        spray(c, W / 2 + math.sin(a) * r - math.sin(t) * l * 0.55, W / 2 - math.cos(a) * r + math.cos(t) * l * 0.55, t, l, 0.5 + 0.55 * j / 46)
    return c


out = Image.new('RGBA', src.size)
for k, im in enumerate([bough(25), bough(22), bough(26), clump()]):
    im = im.resize((S, S), Image.LANCZOS)
    # Nothing may touch a tile's edge: its neighbour would bleed in.
    m = 6
    clear = Image.new('RGBA', (S, S))
    clear.paste(im.crop((m, m, S - m, S - m)), (m, m))
    out.paste(clear, ((k % 2) * S, (k // 2) * S))
# What is clear takes the leaves' mean colour, or the small mips would have a dark rim.
px = [p for p in out.resize((256, 256)).get_flattened_data() if p[3] > 200]
mean = tuple(sum(p[i] for p in px) // len(px) for i in range(3))
base = Image.new('RGBA', out.size, mean + (0,))
solid = Image.composite(out, base, out.split()[3].point(lambda v: 255 if v > 0 else 0))
solid.putalpha(out.split()[3])
solid.save(sys.argv[2])
cover = [sum(1 for p in out.crop(((k % 2) * S, (k // 2) * S, (k % 2 + 1) * S, (k // 2 + 1) * S)).split()[3].get_flattened_data() if p > 127) / S / S for k in range(4)]
print('coverage', [round(q, 3) for q in cover])
print('was', [round(sum(1 for p in t.split()[3].get_flattened_data() if p > 127) / S / S, 3) for t in tiles])
