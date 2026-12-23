# python -I tufts.py <grass_medium_01 green> <dry> <alpha> <out.png>: five clumps of grass off Poly Haven's scan, in a row of 256 px cells,
# each standing on its cell's foot; the green ones above, the same dry below. The fifth cell's neighbours: three seed heads.
import sys
import numpy as np
from PIL import Image
from scipy import ndimage
al = np.asarray(Image.open(sys.argv[3]).convert('L'))
BOX = [(196, 768, 484, 898), (604, 774, 838, 874), (26, 892, 206, 1000), (256, 908, 512, 1004), (590, 894, 808, 1014)]
out = np.zeros((512, 1280, 4))
for r in (0, 1):
    c = np.asarray(Image.open(sys.argv[1 + r]).convert('RGB'))
    for k, (x0, y0, x1, y1) in enumerate(BOX):
        a = al[y0:y1, x0:x1].copy()
        lab, _ = ndimage.label(a > 90); a[lab != np.bincount(lab.ravel())[1:].argmax() + 1] = 0
        im = Image.fromarray(np.dstack([c[y0:y1, x0:x1], a]), 'RGBA')
        f = min(248 / im.width, 244 / im.height); im = im.resize((int(im.width * f), int(im.height * f)), Image.LANCZOS)
        v = np.asarray(im); ox = k * 256 + (256 - im.width) // 2; oy = r * 256 + 256 - im.height
        out[oy:oy + im.height, ox:ox + im.width] = v
m = out[..., 3] > 235
idx = ndimage.distance_transform_edt(~m, return_distances=False, return_indices=True)
out[..., :3] = out[..., :3][idx[0], idx[1]]
Image.fromarray(out.astype('uint8'), 'RGBA').save(sys.argv[4])
print('means', out[:256][m[:256]][:, :3].mean(0), out[256:][m[256:]][:, :3].mean(0))
