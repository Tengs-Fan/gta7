# python -I shingles.py <polyhaven/roof_slates_03 dir> <out dir>: the scan's plain courses (26, clear of its ridge), as a tile
# that repeats; in grey, for the roofs' own colours.
import sys, os
import numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
for name in ('diff', 'nor_gl', 'arm'):
    im = Image.open(os.path.join(src, f'{name}_1k.jpg')).convert('RGB').crop((0, 104, 1024, 1023)).resize((1024, 1024), Image.LANCZOS)
    if name == 'diff':
        a = np.asarray(im.convert('L')).astype(float)
        # Lichen and split slates are too bright for a shingle roof: the lights are held down.
        m = np.median(a)
        a = np.where(a > m, m + (a - m) * 0.55, a)
        im = Image.fromarray(np.clip(a, 0, 255).astype('uint8')).convert('RGB')
    im.save(os.path.join(out, f'shingles_{name}.png'))
