"""blender -b --factory-startup -P build.py -- <out dir> <kind,...> [--preview views]"""
import os
import sys
import time

import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bodies  # noqa: E402
import more  # noqa: E402
import trucks  # noqa: E402
import service  # noqa: E402
import streetcar  # noqa: E402
from carkit import smooth_line  # noqa: E402

KINDS = {**bodies.KINDS, **service.KINDS, **streetcar.KINDS, **more.KINDS, **trucks.KINDS}

args = sys.argv[sys.argv.index('--') + 1:]
out, kinds = args[0], args[1].split(',')
views = args[3].split(',') if len(args) > 3 and args[2] == '--preview' else None
os.makedirs(out, exist_ok=True)


def lens_uv(c, s, name, end):
    """Where each vertex of a lamp lies across it (from its inner end to its outer one) and up it between its own lower
    and upper edge there, 0 to 1: what is drawn along v = const follows the lamp's outline."""
    from carkit import rounded
    O = rounded(c.head if end > 0 else c.tail_lamp)
    u, v = c.end_view(end)(s.V if s.O is None else s.O)
    lo, hi = O[:, 0].min(), O[:, 0].max()
    grid = np.linspace(lo, hi, 161)
    y0, y1 = np.full(161, np.inf), np.full(161, -np.inf)
    for (ax, ay), (bx, by) in zip(O, np.roll(O, -1, 0)):
        if abs(bx - ax) < 1e-9:
            continue
        m = (grid >= min(ax, bx) - 1e-9) & (grid <= max(ax, bx) + 1e-9)
        y = ay + (by - ay) * (grid[m] - ax) / (bx - ax)
        y0[m], y1[m] = np.minimum(y0[m], y), np.maximum(y1[m], y)
    # (Towards a pointed end the lamp has no height left to divide by.)
    mid, h = (y0 + y1) / 2, np.maximum(y1 - y0, 0.35 * (y1 - y0).max())
    m, hh = np.interp(u, grid, mid), np.interp(u, grid, h)
    return np.clip(np.stack([(u - lo) / (hi - lo), 0.5 + (v - m) / hh], 1), 0, 1)


def door_lines(c):
    """The hinged doors' shut lines, front to back, as points (z, y) up from the sill: the game cuts the doors out along them."""
    if c.hinges:
        return c.hinges
    foot = max((y for _, y in c.door_foot), default=0)
    out = []
    for d in c.doors[:c.hinged]:
        P = smooth_line(d)
        P = P[P[:, 1] > foot + 0.01]
        keep = sorted({*range(0, len(P), 4), len(P) - 1})
        out.append([[round(float(P[0][0]), 4), round(foot, 4)], *P[keep].round(4).tolist()])
    return out


def panels(c):
    """Where the bonnet, the boot lid and the bumpers part from the body (left half), for the damage the game shows (panels that
    hang loose). A lid: its side cut as points (x, z) from its free end to its hinge, the height of its free edge as points
    (x, y) out from the middle, and the hinge's (y, z). A bumper: its upper edge as points (x, y, z) out from the middle."""
    thin = lambda q: q[sorted({*range(0, len(q), 4), len(q) - 1})]
    places = lambda a: np.asarray(a, float).round(3).tolist()
    out = {}
    if c.bonnet_side:
        side = thin(np.array(smooth_line(c.bonnet_side)))
        edge = np.array(c.bonnet_edge) if c.bonnet_edge else np.array([(0, float(c.top(side[0][1])) - 0.03)])
        out['bonnet'] = {'side': places(side), 'edge': places(edge), 'hinge': places([float(c.top(side[-1][1])), side[-1][1]])}
    if c.boot_side:
        side = thin(np.array(smooth_line(c.boot_side)))[::-1]
        out['boot'] = {'side': places(side), 'edge': places([(0, c.boot_foot)]), 'hinge': places([float(c.top(side[-1][1])), side[-1][1]])}
    for name, line, end in (('front', c.bumper_f, 1), ('rear', c.bumper_r, -1)):
        if not line:
            continue
        line = [*(nose_line(c, line[0][0]) if end > 0 else []), *thin(np.array(smooth_line(line)))]
        pts = [c.end_at(end, a, b) for a, b in line]
        out[name] = places([p for p in pts if np.isfinite(p).all()])
    if c.grille:
        out['grille'] = places([max(p[0] for p in c.grille), min(p[1] for p in c.grille)])
    return out


def nose_line(c, end):
    """The front bumper's upper edge from the middle out to `end`, where its own cut starts: through the middle of the grille and
    of the lamp, whose rims it is parted along, and with no grille up at the bonnet's edge."""
    if end < 0.3:
        return []

    def middle(outline, u):
        q = [p[:2] for p in outline]
        ys = [a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]) for a, b in zip(q, q[1:] + q[:1]) if a[0] != b[0] and min(a[0], b[0]) <= u <= max(a[0], b[0])]
        return (min(ys) + max(ys)) / 2 if ys else None

    lamp = min(p[0] for p in c.head)
    known = []
    for u in np.arange(0.0, end - 0.02, 0.04):
        y = middle(c.grille, u) if c.grille else (float(np.interp(u, *np.array(c.bonnet_edge or [(0, float(c.top(c.bonnet_side[0][1])))]).T)) if u < lamp else None)
        y = middle(c.head, u) if y is None else y
        if y is not None:
            known.append((u, y))
    u, y = np.array(known).T
    return [(a, float(np.interp(a, u, y))) for a in np.arange(0.0, end - 0.02, 0.04)]


def write(path, c, s, pieces):
    """The left half's skin (indexed, a part per triangle) and the loose pieces, for pack.mjs."""
    blob, head = [], {'arrays': {}, 'pieces': []}

    def put(name, a, kind):
        a = np.asarray(a, kind)
        head['arrays'][name] = [sum(len(b) for b in blob), int(a.size), 'f' if kind == np.float32 else 'u']
        blob.append(a.tobytes())

    O = s.V if s.O is None else s.O
    N = s.normals(O)
    # The flanks mirror the street: their normals are those of the shape evened out over a hand's breadth. (The crease along a
    # sill is finer than the mesh, which caught it here and missed it there, and the mirrored horizon ran in waves.)
    g = s.grad(O, 0.024)
    even = g / np.maximum(np.linalg.norm(g, axis=1), 1e-9)[:, None]
    t = np.clip((np.minimum(np.abs(N[:, 0]), np.abs(even[:, 0])) - 0.8) / 0.12, 0, 1)[:, None]
    N = N + (even - N) * t
    N /= np.linalg.norm(N, axis=1)[:, None]
    uv = np.zeros((len(s.V), 2))
    for name, end in (('head', 1), ('tail', -1)):
        vid = np.unique(s.F[s.is_(name)])
        if len(vid):
            uv[vid] = lens_uv(c, s, name, end)[vid]
    keep = ~s.is_('hole')
    put('V', s.V, np.float32)
    put('N', N, np.float32)
    put('UV', uv, np.float32)
    put('F', s.F[keep], np.uint32)
    put('label', s.label[keep], np.uint32)
    head['names'] = s.names
    size = lambda o: (np.array([q[:2] for q in o]).max(0) - np.array([q[:2] for q in o]).min(0)).round(4).tolist()
    head['meta'] = {'spec': c.spec, 'wheelR': c.R, 'rearR': c.rear_r or c.R, 'length': c.L, 'head': size(c.head), 'tail': size(c.tail_lamp), 'track': 0.85 * c.WIDTH / 2, 'axle': c.a, 'doors': door_lines(c), 'parted': bool(c.hinges), 'panels': panels(c)}
    for i, p in enumerate(q for p in pieces for q in (p, getattr(p, 'extra', None)) if q is not None):
        P, NN, U = p.arrays()
        put(f'P{i}', P, np.float32)
        put(f'N{i}', NN, np.float32)
        put(f'U{i}', U, np.float32)
        head['pieces'].append({'name': p.name, 'lod': p.lod, 'whole': bool(getattr(p, 'whole', False)), 'wall': bool(getattr(p, 'wall', False))})
    import json
    with open(path + '.json', 'w') as f:
        json.dump(head, f)
    with open(path + '.bin', 'wb') as f:
        f.write(b''.join(blob))


for kind in kinds:
    t0 = time.time()
    c = KINDS[kind]()
    s, pieces = bodies.build(c)
    write(os.path.join(out, kind), c, s, pieces)
    lo, hi = s.V.min(0), s.V.max(0)
    print(kind, 'half skin', len(s.F), 'size', (2 * hi[0]).round(3), hi[1].round(3), (hi[2] - lo[2]).round(3), f'{time.time() - t0:.1f} s', flush=True)
    if views:
        import preview
        N = s.normals(s.V if s.O is None else s.O)
        ms = np.array([-1, 1, 1.0])
        skin = {}
        for i, name in enumerate(s.names):
            F = s.F[s.label == i]
            if name != 'hole' and len(F):
                skin[name] = (np.concatenate([s.V[F], s.V[F][:, ::-1] * ms]), np.concatenate([N[F], N[F][:, ::-1] * ms]))
        loose = []
        for p in pieces:
            loose += [p, p.extra] if hasattr(p, 'extra') else [p] if getattr(p, 'whole', False) else [p, p.mirrored()]
        preview.render(c, skin, loose, os.path.join(out, kind), views)
