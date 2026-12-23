# python foam.py <out png>: sea foam, a tile of warped cells at four sizes whose walls are the foam's threads.
# The values are ranked, so a threshold of 1 - c leaves a share c of the tile white.
import sys
import numpy as np
from PIL import Image
N = 512
rng = np.random.default_rng(7)
y, x = np.mgrid[0:N, 0:N] / N

def noise(cells, seed):
    g = np.random.default_rng(seed).random((cells, cells))
    fx, fy = x * cells, y * cells
    i, j = np.floor(fx).astype(int), np.floor(fy).astype(int)
    u, v = fx - i, fy - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    a = lambda p, q: g[q % cells, p % cells]
    return (a(i, j) * (1 - u) + a(i + 1, j) * u) * (1 - v) + (a(i, j + 1) * (1 - u) + a(i + 1, j + 1) * u) * v

def walls(cells, warp, seed):
    """1 on the walls between cells, falling to 0 at their middles."""
    pts = np.random.default_rng(seed).random((cells, cells, 2))
    px = x + warp * (noise(cells // 2 + 3, seed + 1) - .5) / cells * 2
    py = y + warp * (noise(cells // 2 + 3, seed + 2) - .5) / cells * 2
    fx, fy = px * cells, py * cells
    i, j = np.floor(fx).astype(int), np.floor(fy).astype(int)
    d1 = np.full((N, N), 9.); d2 = d1.copy()
    for dj in range(-2, 3):
        for di in range(-2, 3):
            p = pts[(j + dj) % cells, (i + di) % cells]
            d = np.hypot(i + di + p[..., 0] - fx, j + dj + p[..., 1] - fy)
            d2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d)
    return np.clip(1 - (d2 - d1) * 1.6, 0, 1) ** 2

big = noise(5, 11) * .6 + noise(11, 12) * .4
v = walls(9, 1.6, 21) * .8 + walls(21, 1.3, 31) * (.25 + .6 * noise(7, 13)) + walls(46, 1., 41) * (.1 + .55 * noise(9, 14)) + walls(100, .8, 51) * .16 + big * .9
r = np.empty(N * N); r[np.argsort(v.ravel(), kind='stable')] = np.linspace(0, 255, N * N)
Image.fromarray(r.reshape(N, N).round().astype(np.uint8)).save(sys.argv[1])
