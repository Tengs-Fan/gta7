"""blender -b --factory-startup -P build.py -- <out dir> <kinds> [--preview views]"""
import importlib
import json
import math
import os
import sys
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '../bikes')]
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

from bikekit import Solid  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
out = args[0]
os.makedirs(out, exist_ok=True)


def triangles(t):
    if isinstance(t, Solid):
        V, N, _, F, _, _ = t.arrays()
        return V[F], N[F]
    P, N, _ = t.arrays()
    return P.reshape(-1, 3, 3), N.reshape(-1, 3, 3)


def shade(b):
    """How much of the sky each corner sees past the boat itself (and of the light the sea sends back), 0..1."""
    T = []
    for t in b.items:
        if getattr(t, 'name', '') == 'glass':
            continue
        P, _ = triangles(t)
        T.append(P)
        if not getattr(t, 'whole', False):
            T.append((P * [-1, 1, 1])[:, ::-1])
    P = np.concatenate(T)
    tree = BVHTree.FromPolygons([Vector(p) for p in P.reshape(-1, 3)], [tuple(range(i, i + 3)) for i in range(0, 3 * len(P), 3)])
    n = 26
    k = np.arange(n) + 0.5
    th, z = math.pi * (1 + 5 ** 0.5) * k, np.sqrt(1 - k / n)       # cosine weighted
    r = np.sqrt(1 - z * z)
    D = np.stack([r * np.cos(th), r * np.sin(th), z], 1)
    seen = {}

    def at(p, m):
        key = (tuple(np.round(p, 3)), tuple(np.round(m, 1)))
        if key in seen:
            return seen[key]
        a = np.cross(m, [0, 0, 1.0] if abs(m[2]) < 0.9 else [1.0, 0, 0])
        a /= max(np.linalg.norm(a), 1e-9)
        q = D @ np.stack([a, np.cross(m, a), m])
        o = Vector(p + m * 0.006)
        s = 0.0
        for d in q:
            hit = tree.ray_cast(o, Vector(d), 1.6)[3]
            s += 1.0 if hit is None else min(1.0, hit / 1.6) ** 1.5 * 0.6
        seen[key] = s / n
        return seen[key]
    for t in b.items:
        if isinstance(t, Solid):
            V, N, UV, F, L, names = t.arrays()
            UV[:, 0] = [at(p, m) for p, m in zip(V, N)]
        else:
            P, N, U = t.arrays()
            P, N = P.reshape(-1, 3), N.reshape(-1, 3)
            a = np.array([at(p, m) for p, m in zip(P, N)])
            t.ao = np.stack([a, np.zeros(len(a))], 1)


for kind in args[1].split(','):
    t0 = time.time()
    b = importlib.import_module(kind).build()
    print(kind, f'built {time.time() - t0:.1f} s', flush=True)
    if '--no-shade' not in args:
        shade(b)
    blob, head = [], {'arrays': {}, 'skins': [], 'pieces': []}

    def put(name, a, kind_):
        a = np.asarray(a, kind_)
        head['arrays'][name] = [sum(len(q) for q in blob), int(a.size), 'f' if kind_ == np.float32 else 'u']
        blob.append(a.tobytes())

    for i, t in enumerate(b.items):
        if isinstance(t, Solid):
            V, N, UV, F, L, names = t.arrays()
            for n, a, k in (('V', V, np.float32), ('N', N, np.float32), ('UV', UV, np.float32), ('F', F, np.uint32), ('label', L, np.uint32)):
                put(f'{n}{i}', a, k)
            head['skins'].append({'id': i, 'names': names})
        else:
            V, N, U = t.arrays()
            if not len(V):
                continue
            for n, a in (('P', V), ('N', N), ('U', getattr(t, 'ao', U))):
                put(f'{n}{i}', a, np.float32)
            head['pieces'].append({'id': i, 'name': t.name, 'lod': t.lod, 'whole': bool(getattr(t, 'whole', False))})
    with open(os.path.join(out, f'{kind}.json'), 'w') as f:
        json.dump(head, f)
    with open(os.path.join(out, f'{kind}.bin'), 'wb') as f:
        f.write(b''.join(blob))
    if getattr(b, 'line', None) is not None:       # for render/boatModels.ts: the skin's half breadth on the water, stern to stem
        print(kind, 'waterline', ' '.join(f'[{z:.2f}, {x:.3f}],' for z, x in b.line))
    print(kind, f'done {time.time() - t0:.1f} s', flush=True)
