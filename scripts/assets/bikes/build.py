"""blender -b --factory-startup -P build.py -- <out dir> <kind,...> [--preview views]"""
import json
import os
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import scooter  # noqa: E402
import sport  # noqa: E402
from bikekit import Patch, Solid, clearance, xf  # noqa: E402

KINDS = {'sportbike': sport.build, 'scooter': scooter.build}

args = sys.argv[sys.argv.index('--') + 1:]
out, kinds = args[0], args[1].split(',')
views = args[3].split(',') if len(args) > 3 and args[2] == '--preview' else None
os.makedirs(out, exist_ok=True)


def write(path, b):
    """Every solid (indexed, a finish per triangle) and loose piece with its group, for pack.mjs."""
    blob, head = [], {'arrays': {}, 'skins': [], 'pieces': [], 'meta': {'kind': b.kind, 'wheelR': b.R, 'rearZ': b.rearZ, 'frontZ': b.frontZ, 'headY': b.headY, 'headZ': b.headZ, 'rake': b.rake, 'forkLen': b.fork, 'lamps': b.lamps}}

    def put(name, a, kind):
        a = np.asarray(a, kind)
        head['arrays'][name] = [sum(len(q) for q in blob), int(a.size), 'f' if kind == np.float32 else 'u']
        blob.append(a.tobytes())
    for i, t in enumerate(b.items):
        if isinstance(t, Solid):
            V, N, UV, F, L, names = t.arrays()
            for n, a, k in (('V', V, np.float32), ('N', N, np.float32), ('UV', UV, np.float32), ('F', F, np.uint32), ('label', L, np.uint32)):
                put(f'{n}{i}', a, k)
            head['skins'].append({'id': i, 'group': t.group, 'names': names, 'lod': t.lod, 'whole': bool(getattr(t, 'whole', False))})
        else:
            P, N, U = t.arrays()
            for n, a in (('P', P), ('N', N), ('U', U)):
                put(f'{n}{i}', a, np.float32)
            head['pieces'].append({'id': i, 'group': t.group, 'name': t.name, 'lod': t.lod, 'whole': bool(getattr(t, 'whole', False)), 'wall': bool(getattr(t, 'wall', False))})
    with open(path + '.json', 'w') as f:
        json.dump(head, f)
    with open(path + '.bin', 'wb') as f:
        f.write(b''.join(blob))


for kind in kinds:
    t0 = time.time()
    b = KINDS[kind]()
    write(os.path.join(out, kind), b)
    lo, hi = np.full(3, 9.0), np.full(3, -9.0)
    for t in b.items:
        V = t.arrays()[0].reshape(-1, 3)
        if not len(V):
            continue
        V = xf(b.place(t.group), V)
        lo, hi = np.minimum(lo, V.min(0)), np.maximum(hi, V.max(0))
        if t.group == 'body':
            g, at = clearance(V, b.seats)
            if g < 0.011:
                print(f'  {t.names[0] if isinstance(t, Solid) else t.name}: {g * 1000:.1f} mm from a {at[0]} at {at[1]}')
    print(kind, 'low', lo.round(3), 'high', hi.round(3), f'{time.time() - t0:.1f} s', flush=True)
    if views:
        import preview
        preview.render(b, os.path.join(out, kind), views)
