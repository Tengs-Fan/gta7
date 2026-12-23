# python -I land.py <dirt diffuse> <rock diffuse> <needle floor diffuse> <out.png>: three scans of the county's ground in one picture, the
# light and dark of each (0.5 its mean, in linear light) in red, green and blue; the land's shader gives each its colour.
import sys
import numpy as np
from PIL import Image
from scipy import ndimage
out = []
for p in sys.argv[1:4]:
    v = (np.asarray(Image.open(p).convert('RGB').resize((1024, 1024), Image.LANCZOS)) / 255.0) ** 2.2
    g = v @ np.array([.2126, .7152, .0722])
    # Broad patches taken out, so that a tile's repeat does not show from a distance.
    g = g / np.maximum(ndimage.gaussian_filter(g, 170, mode='wrap'), 1e-3)
    out.append(np.clip(g / g.mean() * .5, 0, 1)); print(p.split('/')[-2], 'mean colour', v.mean((0, 1)).round(3), 'clipped', (g / g.mean() > 2).mean())
Image.fromarray((np.dstack(out) * 255).astype('uint8')).save(sys.argv[4])
