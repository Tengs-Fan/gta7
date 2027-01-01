# python -I packsprays.py <folder of sprays.py's pictures> <source folder> <out folder>
# Lays the trees' sprays out as conifer_boughs.png (2048 x 2048), tree_leaves.png (2048 x 1536) and leaves_small.png (1024 x 1024: the bushes'
# and the hedges'), and two barks side by side as tree_bark(_nor).png. Colour is bled under the clear texels, or the mips go black at the edges.
import sys
import numpy as np
from PIL import Image
from scipy import ndimage
B, SRC, OUT = sys.argv[1:4]
Image.MAX_IMAGE_PIXELS = None

def spray(name, w, h, gain=(1, 1, 1), grey=0.0, gamma=1.0):
    import subprocess
    im = Image.open(f'{B}/{name}.png').convert('RGBA'); a = np.asarray(im).astype(float) / 255
    # Linear light and weighted by alpha while it is made smaller.
    rgb = (a[..., :3] ** 2.2) * a[..., 3:]
    f = a.shape[1] / w
    assert abs(f - a.shape[0] / h) < 1e-6 and f == int(f), (name, a.shape, w, h)
    f = int(f); box = lambda x: x.reshape(h, f, w, f, -1).mean((1, 3))
    al = box(a[..., 3:]); rgb = box(rgb) / np.maximum(al, 1e-4)
    lum = (rgb * [.21, .72, .07]).sum(-1, keepdims=True)
    rgb = (rgb * (1 - grey) + lum * grey) * gain
    al = al[..., 0]
    # A clear margin all round but at the foot, where the wood goes on into the limb.
    al[:3] = 0; al[:, -3:] = 0; al[-3:] = 0; al[:, :3] = 0
    solid = al > .4
    i = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    rgb = np.where(solid[..., None], rgb, rgb[i[0], i[1]])
    return np.dstack([rgb.clip(0, 1) ** (1 / 2.2), al])

def scales(t, name):
    """What alpha must be multiplied by at each mip level for the picture to cover as much as it does at level 0 (test at 0.5)."""
    a = t[..., 3]; want = (a > .5).mean(); out = []
    while min(a.shape) > 8:
        a = a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2).mean((1, 3))
        out.append(round(float(.5 / max(np.quantile(a, 1 - want), 1e-3)), 2))
    print(f'{name:10s} covers {want:.2f}, alpha by level', out)

def sheet(w, h, parts, out):
    im = np.zeros((h, w, 4))
    for x, y, t in parts: im[y:y + t.shape[0], x:x + t.shape[1]] = t
    Image.fromarray((im * 255 + .5).astype('uint8'), 'RGBA').save(f'{OUT}/{out}.png')

K = {'spruce': ((1.45, 1.5, 1.25), .1), 'fir': ((1.75, 1.65, 1.15), .1), 'young': ((1.7, 1.75, 1.3), .05), 'old': ((1.5, 1.5, 1.3), .2)}
parts = []
for k, (x, y) in {'spruce': (0, 0), 'fir': (1024, 0), 'young': (0, 896), 'old': (1024, 896)}.items():
    g, q = K[k]; t = spray(f'{k}_top', 1024, 512, g, q); parts.append((x, y, t)); scales(t, k)
    t = spray(f'{k}_side', 1024, 384, g, q); parts.append((x, y + 512, t)); scales(t, k + ' side')
for i in (0, 1): parts.append((1024 * i, 1792, spray(f'dead{i}', 1024, 256)))
sheet(2048, 2048, parts, 'conifer_boughs')

G = {'maple': ((.62, .6, .9), .2), 'elm': ((.52, .52, .6), .12), 'locust': ((.85, 1.12, .8), .05), 'leaf': ((.85, .8, .85), .12)}
def row(k): 
    g, q = G[k]; r = [spray(f'{k}{i}', 512, 512, g, q) for i in range(4)]; scales(r[0], k); scales(r[3], k + ' dense'); return r
parts = [(512 * i, 512 * j, t) for j, k in enumerate(('maple', 'elm', 'locust')) for i, t in enumerate(row(k))]
sheet(2048, 1536, parts, 'tree_leaves')
sheet(1024, 1024, [(512 * (i % 2), 512 * (i // 2), t) for i, t in enumerate(row('leaf'))], 'leaves_small')

# The barks: each the middle half of its scan, twice up the sheet; round a trunk it is laid there and back, so it has no seam.
def bark(name, kind, x0):
    im = Image.open(f'{SRC}/polyhaven/{name}/{kind}_1k.jpg').convert('RGB').resize((1024, 1024))
    return np.asarray(im).astype(float)[:, x0:x0 + 512] / 255
c, b = bark('pine_bark', 'diff', 128), bark('tree_bark_03', 'diff', 300)
mix = lambda a, grey, tint: (a * (1 - grey) + (a @ [.3, .59, .11])[..., None] * grey) * tint
al = np.hstack([mix(c, .45, (.86, .84, .8)), mix(b, .7, (.66, .63, .58))])
Image.fromarray((al.clip(0, 1) * 255).astype('uint8')).save(f'{OUT}/tree_bark.png')
Image.fromarray((np.hstack([bark('pine_bark', 'nor_gl', 128), bark('tree_bark_03', 'nor_gl', 300)]) * 255).astype('uint8')).save(f'{OUT}/tree_bark_nor.png')
