"""blender -b --factory-startup -P build.py -- <out dir> [--preview views]"""
import json
import os
import sys
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '../bikes')]
import numpy as np  # noqa: E402

import heli  # noqa: E402
from bikekit import Solid, xf  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
out = args[0]
os.makedirs(out, exist_ok=True)
t0 = time.time()
b = heli.build()
blob, head = [], {'arrays': {}, 'skins': [], 'pieces': [], 'meta': {'hub': heli.HUB, 'tail': heli.TAIL}}


def put(name, a, kind):
    a = np.asarray(a, kind)
    head['arrays'][name] = [sum(len(q) for q in blob), int(a.size), 'f' if kind == np.float32 else 'u']
    blob.append(a.tobytes())


lo, hi = np.full(3, 9.0), np.full(3, -9.0)
for i, t in enumerate(b.items):
    if isinstance(t, Solid):
        V, N, UV, F, L, names = t.arrays()
        for n, a, k in (('V', V, np.float32), ('N', N, np.float32), ('UV', UV, np.float32), ('F', F, np.uint32), ('label', L, np.uint32)):
            put(f'{n}{i}', a, k)
        head['skins'].append({'id': i, 'group': t.group, 'names': names})
    else:
        V, N, U = t.arrays()
        for n, a in (('P', V), ('N', N), ('U', U)):
            put(f'{n}{i}', a, np.float32)
        head['pieces'].append({'id': i, 'group': t.group, 'name': t.name, 'whole': bool(getattr(t, 'whole', False))})
    V = xf(b.place(t.group), V.reshape(-1, 3))
    lo, hi = np.minimum(lo, V.min(0)), np.maximum(hi, V.max(0))
with open(os.path.join(out, 'heli.json'), 'w') as f:
    json.dump(head, f)
with open(os.path.join(out, 'heli.bin'), 'wb') as f:
    f.write(b''.join(blob))
print('heli low', lo.round(3), 'high', hi.round(3), f'{time.time() - t0:.1f} s', flush=True)
if len(args) > 2:
    import preview
    preview.cars.LOOK.update({
        'paint': ((0.012, 0.022, 0.055), 0.1, 0.3, 1), 'white': ((0.75, 0.75, 0.74), 0, 0.3, 1), 'red': ((0.7, 0.01, 0.01), 0, 0.3, 0), 'green': ((0.01, 0.5, 0.05), 0, 0.3, 0),
        'beacon': ((0.8, 0.02, 0.01), 0, 0.3, 0), 'tailLight': ((0.9, 0.9, 0.9), 0, 0.3, 0),
    })
    preview.render(b, os.path.join(out, 'heli'), args[2].split(','), {
        'front': ((5.5, 0.6, 7.5), (0, 0, -0.6), 45), 'rear': ((6.0, 1.4, -10.5), (0, 0.2, -2.6), 45), 'side': ((14, 0.4, -1.8), (0, 0.2, -1.8), 45), 'nose': ((0.8, -0.2, 8.0), (0, 0.1, 0), 60), 'below': ((4.5, -8.5, 6.5), (0, 0, -1.4), 45), 'top': ((3.5, 6.5, 4.5), (0, 0.4, -1.0), 45)}, floor=heli.SKID)
