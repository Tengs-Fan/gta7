# python -I alpine.py <folder of Poly Haven scans> <out folder>: the mountains' ground (render/country/strata.ts). Seven scans stacked in
# one picture, the last on top: two rock walls, scree, grass, the pines' floor, snow and the shore's stones. alpine_diff.png is their
# colour, each with the same mean light (MEAN, linear) and its broad patches evened out so that no tile shows from across a valley;
# alpine_relief.png the normal's x and y in red and green and the height in blue.
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

MEAN, N = 0.2, 1024
# scan, how much of its colour is kept, how much of its broad light and dark is taken out, its contrast
LAYERS = [('marble_cliff_05', 0.75, 0.75, 1.15), ('marble_cliff_06', 0.42, 0.85, 1.0), ('rocky_trail', 0.6, 0.9, 1.1), ('leafy_grass', 0.8, 0.9, 1.0),
          ('forest_ground_04', 0.9, 0.9, 1.1), ('snow_02', 0.6, 0.9, 1.0), ('ganges_river_pebbles', 0.8, 0.9, 1.0)]
src, out = sys.argv[1:3]
diff, relief = [], []
for name, keep, even, contrast in LAYERS:
    read = lambda m: np.asarray(Image.open(f'{src}/{name}/{m}_1k.jpg').convert('RGB').resize((N, N), Image.LANCZOS)) / 255.0
    v = read('diff') ** 2.2
    g = v @ np.array([.2126, .7152, .0722])
    broad = np.dstack([ndimage.gaussian_filter(v[..., i], 110, mode='wrap') for i in range(3)])
    v = v / np.maximum(broad, 1e-4) ** even
    g2 = v @ np.array([.2126, .7152, .0722])
    v = g2[..., None] * (1 - keep) + v * keep
    l = (v @ np.array([.2126, .7152, .0722]))
    v *= ((l / l.mean()) ** (contrast - 1))[..., None]
    # The even colour the patches had goes back in.
    hue = broad.mean((0, 1)); hue = hue / (hue @ np.array([.2126, .7152, .0722])) * keep + (1 - keep)
    v *= hue ** even
    v *= MEAN / (v @ np.array([.2126, .7152, .0722])).mean()
    d = read('disp')[..., 0]
    d = d - ndimage.gaussian_filter(d, 200, mode='wrap') * 0.6
    lo, hi = np.percentile(d, [1, 99])
    n = read('nor_gl')
    print(name, 'colour', v.mean((0, 1)).round(3), 'clipped', round((v > 1).mean(), 4), 'tilt', np.abs(n[..., :2] * 2 - 1).mean().round(3))
    diff.append(v.clip(0, 1) ** (1 / 2.2)); relief.append(np.dstack([n[..., 0], n[..., 1], ((d - lo) / (hi - lo)).clip(0, 1)]))
enc = lambda a: Image.fromarray((np.concatenate(a[::-1]) * 255 + 0.5).astype('uint8'))
enc(diff).save(f'{out}/alpine_diff.png'); enc(relief).save(f'{out}/alpine_relief.png')
