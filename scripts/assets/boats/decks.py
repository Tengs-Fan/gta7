"""The larger boats' common parts: the skin in bands with its transom, an open cockpit's moulding and sole, a cambered
foredeck, a rub rail, a stanchioned rail, a wheel, a chair to steer from, fenders and a flat pane. On the boats' kit (boatkit.py)."""
import math

import numpy as np

from boatkit import Part, cushion, mat, middle, step01

Z = np.array([0, 0, 1.0])


def skin(b, h, bands, bottom='antifoul', stern=('paint', 0), n=54):
    """The hull below the chine, its topsides in `bands` [(finish, from, to, rows)] of height shares, and the flat transom."""
    a = -h.L / 2
    zs = h.stations(a, -a, n)
    for p in h.bottom(bottom, zs):
        b.add(p)
    for name, v0, v1, k in bands:
        b.add(h.band(name, zs, v0, v1, k))
    v = np.linspace(0, 1, 12)
    x, y = h.side(a, v)
    cx, cy = (float(c) for c in h.chine(a))
    low = [(0, -h.draft)] + [(cx * q, -h.draft + (cy + h.draft) * q) for q in (0.35, 0.7, 1.0)]
    O = np.array(low)
    b.add(middle(Part(bottom).grid(np.array([[(o[0] * q, o[1], a) for q in np.linspace(0, 1, 7)] for o in O]))))
    O = np.array(list(zip(x, y)))
    b.add(middle(Part(stern[0]).grid(np.array([[(o[0] * q, o[1], a) for q in np.linspace(0, 1, 7)] for o in O]))))
    return zs


def share(h, z, y):
    """The topsides' height share at height y over the water."""
    c = float(h.chine(z)[1])
    return float(np.clip((y - c) / max(float(h.sy(z)) - h.rail - c, 1e-6), 0, 1))


def cockpit(b, h, aft, fore, floor, wall, deck='white', sole='nonSkid', lip=0.0, n=18):
    """The moulding round an open cockpit: over the hull's edge, in along the gunwale and down to the sole."""
    a = -h.L / 2
    zc = np.concatenate([[a - 0.006, a - 0.003, a + 0.015, a + 0.06, a + 0.20], np.linspace(aft, fore, n)])
    G, F = [], []
    for i, z in enumerate(zc):
        sx, sy = float(h.sx(z)), float(h.sy(z)) + lip
        ix = sx - wall
        fx = min(ix, h.half(z, floor) - 0.08)
        row = [(sx + 0.008, sy - 0.09 - lip), (sx + 0.008, sy - 0.055), (sx - 0.004, sy - 0.022), (sx - 0.027, sy - 0.004), (sx - 0.055, sy), (ix + 0.045, sy + 0.004), (ix + 0.016, sy - 0.003), (ix, sy - 0.022), (ix - 0.002, sy - 0.05), (ix - 0.002, (sy + floor) / 2), (fx, floor + 0.06), (fx - 0.02, floor + 0.02), (fx - 0.05, floor)]
        if i < 3:
            k = (0.0, 0.45, 0.85)[i]
            y0 = sy - 0.09 - lip
            row = [(x_, y0 + (y_ - y0) * k if y_ > y0 else y_) for x_, y_ in row]
        G.append([(x_, y_, z) for x_, y_ in row])
        F.append([((fx - 0.05) * q, floor, z) for q in (1, 0.75, 0.5, 0.25, 0)])
    b.add(Part(deck).grid(np.array(G), flip=True), middle(Part(sole).grid(np.array(F)[4:], flip=True)))
    return lambda z: min(float(h.sx(z)) - wall, h.half(z, floor) - 0.08) - 0.05


def planks(b, half, z0, z1, floor, w=0.082, name='teak', n=8, x0=0.0, x1=9.0):
    """Planking laid on a sole as far out as `half(z)` allows."""
    p = Part(name, 1)
    for x in np.arange(x0, x1, w):
        zz = [z for z in np.linspace(z0, z1, n) if half(z) - 0.02 > x + w]
        if len(zz) > 1:
            p.grid(np.array([[(x + 0.003, floor + 0.005, z), (x + w - 0.003, floor + 0.005, z)] for z in zz]))
    b.add(p)


def foredeck(b, h, z0, camber=0.06, name='white', grip=None, n=36, lip=0.0, inner=None):
    """The deck from z0 to the stem, cambered; returns its height at (x, z). `inner(z)`: where a hole (a coaming) begins."""
    L = h.L / 2

    def deck(x, z):
        sx, sy = float(h.sx(z)), float(h.sy(z)) + lip
        w = max(sx - 0.06, 1e-3)
        return sy + camber * step01(sx, 0.0, 0.9) * np.maximum(1 - (np.asarray(x) / w) ** 2, 0)
    G = []
    zf = np.unique(np.concatenate([np.linspace(z0, z0 + (L - z0) * 0.3, 9), h.stations(z0 + (L - z0) * 0.3, L, n - 8, 1.5)]))
    for z in zf:
        sx, sy = float(h.sx(z)), float(h.sy(z)) + lip
        k = min(1.0, sx / 0.12)
        row = [(sx + 0.008 * k, sy - 0.09 - lip), (sx + 0.008 * k, sy - 0.055), (sx - 0.004 * k, sy - 0.022), (sx - 0.027 * k, sy - 0.004)]
        w = max(sx - 0.06 * k, 0.0)
        lo = min(w, inner(z)) if inner else 0.0
        for q in (1.0, 0.92, 0.84, 0.76, 0.62, 0.46, 0.30, 0.15, 0.0):
            x = lo + (w - lo) * q
            row.append((x, float(deck(np.array(x), z)) if sx > 0.02 else sy))
        G.append([(x_, y_, z) for x_, y_ in row])
    p = Part(name).grid(np.array(G), flip=True)
    b.add(p if inner else middle(p))
    if grip:
        g = Part('nonSkid', 1)
        a, c, half = grip
        zz = np.linspace(a, c, 18)
        R = []
        for z in zz:
            o = max(float(h.sx(z)) - 0.13, 0.05)
            i = min(max(half(z), 0.03), o - 0.02)
            R.append([(i + (o - i) * u, float(deck(np.array(i + (o - i) * u), z)) + 0.003, z) for u in (0, 0.5, 1)])
        g.grid(np.array(R))
        b.add(g)
    return deck


def rub(b, h, name='black', strip='chrome', r=(0.022, 0.032), drop=0.085):
    L = h.L / 2
    e = [(float(h.sx(z)) + 0.010, float(h.sy(z)) - drop, z) for z in h.stations(-L + 0.01, L - 0.015, 50)]
    b.add(Part(name).oval(e, r[0], r[1], 8, 3))
    if strip:
        b.add(Part(strip, 1).oval([(x_ + r[0] - 0.002, y_, z) for x_, y_, z in e], 0.007, 0.011, 6))


def guard(part, pts, hs, r=0.0135, mid=True, posts=None):
    """A rail over `pts`, hs high, on a stanchion at each (or those numbered `posts`), a wire half way up."""
    P = np.array(pts, float)
    hs = np.broadcast_to(hs, len(P))
    T = P + np.stack([0 * hs, hs, 0 * hs], 1)
    part.hose(T, r, 7, 0.10)
    if mid:
        part.hose(P + np.stack([0 * hs, hs * 0.52, 0 * hs], 1), r * 0.55, 5, 0.16)
    for i in range(len(P)) if posts is None else posts:
        part.rod(P[i], T[i], r * 0.9, 6)
        part.turn(P[i], P[i] + [0, 1, 0], [(0, 0), (0, 0.030), (0.010, 0.024), (0.014, 0.0)], 8)


def wheel(b, c, tilt, r, spokes=3, rim='leather', hub='satin', column=0.18, phase=-math.pi / 2):
    """A wheel whose rim's middle is at c, its top leaning forward by `tilt` from flat: 0 lies flat, pi/2 stands upright."""
    c = np.array(c, float)
    up, ax = np.array([0, math.sin(tilt), math.cos(tilt)]), np.array([0, -math.cos(tilt), math.sin(tilt)])
    q = Part(rim)
    q.whole = True
    q.tube([c + r * (np.array([1, 0, 0]) * math.cos(a) + up * math.sin(a)) for a in np.arange(30) * 2 * math.pi / 30], 0.0145, 8, closed=True)
    s = Part(hub)
    s.whole = True
    for i in range(spokes):
        a = phase + 2 * math.pi * i / spokes
        d = np.array([1, 0, 0]) * math.cos(a) + up * math.sin(a)
        s.rod(c + ax * 0.02 + d * 0.02, c + d * r, 0.0085, 6)
    s.turn(c - ax * 0.012, c + ax, [(0, 0), (0, 0.032), (0.03, 0.045), (0.05, 0.03), (column, 0.03), (column, 0)], 12)
    b.add(q, s)


def chair(b, x, y, z, floor, w=0.25, back=0.50, whole=False, name='cushion', dark='cushionDark', d=0.24):
    """A helm chair: a cushion whose top is at y, its back behind it, on a post down to the sole."""
    c, k, p = Part(name), Part(dark), Part('satin')
    sh = Part('white')
    for q in (c, k, p, sh):
        q.whole = whole
    cushion(c, mat((x, y - 0.085, z)), w, d, 0.085, 11, 11, 0, bolster=0.025, e=6)
    cushion(k, mat((x, y - 0.064, z)), w * 0.66, d * 0.82, 0.078, 11, 9, 3, across=True, cut=0.008, e=8)
    cushion(c, mat((x, y + back / 2 + 0.03, z - d + 0.03), rx=-math.pi / 2 + 0.14), w * 0.96, back / 2, 0.07, 11, 11, 0, bolster=0.03, e=6)
    cushion(k, mat((x, y + back / 2 + 0.04, z - d + 0.038), rx=-math.pi / 2 + 0.14), w * 0.62, back / 2 * 0.8, 0.068, 11, 9, 3, across=True, cut=0.008, e=8)
    sh.box((x - w + 0.01, y - 0.125, z - d + 0.005), (x + w - 0.01, y - 0.078, z + d - 0.005), 0.02)
    sh.box((x - w * 0.92, y + 0.02, z - d - 0.075), (x + w * 0.92, y + back, z - d - 0.012), 0.028, None)
    t = y - 0.12 - floor
    p.turn((x, floor, z), (x, floor + 1, z), [(0, 0), (0, 0.17), (0.012, 0.165), (0.03, 0.06), (0.05, 0.045), (t - 0.01, 0.045), (t, 0.11), (t + 0.01, 0)], 14)
    b.add(c, k, p, sh)


def pane(name, a, c, d, e, lift=0.0, lod=9):
    """A flat four-sided pane with both faces, its corners in order."""
    P = np.array([a, c, d, e], float)
    n = np.cross(P[1] - P[0], P[2] - P[0])
    n /= np.linalg.norm(n)
    p = Part(name, lod)
    F, B = P + n * max(lift, 0.003), P - n * max(lift, 0.003)
    p.tris(np.array([[F[0], F[1], F[2]], [F[0], F[2], F[3]], [B[0], B[2], B[1]], [B[0], B[3], B[2]]]))
    return p


def fenders(b, h, zs, y=0.34, r=0.115, tall=0.56, name='white', end='cushionDark', line='rope', on=0.0):
    """Cylinders hung over the side on lanyards, both sides."""
    f, e, rope = Part(name), Part(end), Part(line, 1)
    for z in zs:
        x = max(float(h.sx(z)) + 0.02, h.half(z, y + tall / 2)) + r + 0.01
        t = y + tall
        f.lathe([(y, 0.55 * r), (y + 0.04, 0.88 * r), (y + 0.10, r), (t - 0.10, r), (t - 0.04, 0.88 * r), (t, 0.55 * r)], 12, (x, 0, z), 1, flip=False)
        e.lathe([(y - 0.065, 0.0), (y - 0.06, 0.26 * r), (y - 0.02, 0.45 * r), (y + 0.005, 0.57 * r)], 12, (x, 0, z), 1, flip=False)
        e.lathe([(t - 0.005, 0.57 * r), (t + 0.02, 0.45 * r), (t + 0.06, 0.26 * r), (t + 0.065, 0.0)], 12, (x, 0, z), 1, flip=False)
        y1 = float(h.sy(z))
        rope.hose([(x, t + 0.05, z), (float(h.sx(z)) + 0.045, y1 - 0.02, z), (float(h.sx(z)) - 0.05, y1 + 0.014 + on, z)], 0.0075, 5, 0.06)
    b.add(f, e, rope)
