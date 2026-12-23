"""The Puffin: a 3.8 m inflatable with a rigid bottom and a small outboard steered by its tiller. Seats, tiller, lamps and
waterline are where render/boatModels.ts has them. No maker's shape."""
import math

import numpy as np

from boatkit import Boat, Hull, Part, cushion, letters, mat, middle, outboard, rounded, smooth_line, step01

FLOOR = 0.05


def tube(z):
    """The left tube's middle line at z: (x, y, radius)."""
    u = np.clip((np.asarray(z, float) - 0.35) / (1.70 - 0.35), 0, 1)
    x = 0.625 * np.maximum(1 - u ** 2.3, 0) ** (1 / 1.9)
    t = np.clip((np.asarray(z, float) + 1.9) / 3.6, 0, 1)
    return x, 0.30 + 0.115 * t ** 2.4, 0.205 - 0.030 * t ** 2


def build():
    b = Boat()
    h = Hull(3.8, 1.2, 0.30, (0.24, 0.40), math.radians(16), chine=0.82, stem=0.33, rise=(0.45, 2.2, 0.42), full=(2.6, 0.7), rail=0.0)
    zs = h.stations(-1.9, 1.80, 28)
    for p in h.bottom('white', zs):
        b.add(p)
    b.add(h.band('white', zs, 0, 1, 5))
    b.add(Part('white').grid(np.array([[(k * max(h.half(-1.9, y), 0.0), y, -1.9) for k in (0, 0.5, 1)] for y in np.linspace(-0.295, 0.06, 9)]), flip=True))
    # The tubes: from cones past the transom round the bow, a rubbing strake and seams' tapes along them.
    a = np.concatenate([np.linspace(-1.9, 0.35, 18), 0.35 + 1.35 * np.sin(np.linspace(0, math.pi / 2, 19)[1:])])
    x, y, r = tube(a)
    P = np.stack([x, y, a], 1)
    P[-1, 0] = 0
    cone = np.array([(0.612, 0.312, -2.17), (0.615, 0.308, -2.165), (0.618, 0.305, -2.13), (0.622, 0.302, -2.02)])
    P = np.vstack([cone, P])
    r = np.concatenate([[0.0, 0.052, 0.078, 0.150], r])
    n = 20

    def ring(i, k=1.0, lift=0.0, angles=None):
        t = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
        t = t * [1, 0.4, 1] / np.linalg.norm(t * [1, 0.4, 1])
        if i == len(P) - 1:
            t = np.array([-1.0, 0, 0])
        o = np.cross([0, 1.0, 0], t)      # outwards for the left tube, going forward
        o /= np.linalg.norm(o)
        u = np.cross(t, o)
        g = np.arange(n) * 2 * math.pi / n if angles is None else angles
        return P[i] + (r[i] * k + lift) * (np.outer(np.cos(g), o) + np.outer(np.sin(g), u))
    G = np.array([ring(i) for i in range(len(P))])
    t = Part('paint')
    t.grid(G, closed_v=True, flip=True)
    if np.einsum('ij,ij->i', t.N[0][:, 0], t.P[0][:, 0] - np.array([P[np.argmin(np.linalg.norm(P - q, axis=1))] for q in t.P[0][:, 0]])).mean() < 0:
        t = Part('paint').grid(G, closed_v=True, flip=False)
        flip = False
    else:
        flip = True
    b.add(middle(t))
    s = Part('hypalon')
    s.grid(np.array([np.stack([ring(i, 1, d_, np.array([w_]))[0] for w_, d_ in ((-0.17, 0.001), (-0.15, 0.013), (0.0, 0.016), (0.15, 0.013), (0.17, 0.001))]) for i in range(3, len(P))]), flip=flip)
    ang = np.arange(n + 1) * 2 * math.pi / n
    for i0 in (3, 9, 15, 21, 29):
        c = [ring(i0, 1, 0.0025, ang)]
        i1 = i0 + 1
        q = ring(i1, 1, 0.0025, ang)
        w = 0.045 / np.linalg.norm(P[i1] - P[i0])
        s.grid(np.array([c[0], c[0] + (q - c[0]) * w]), flip=flip)
    b.add(middle(s))
    # Grab lines between their rings, carrying handles, an oar strapped along the top.
    line, d = [], Part('hypalon')
    at = lambda z, g, lift=0.0: (lambda x_, y_, r_, o: np.array([x_ + (r_ + lift) * math.cos(g) * o[0], y_ + (r_ + lift) * math.sin(g), z + (r_ + lift) * math.cos(g) * o[1]]))(*(float(q) for q in tube(z)), outward(z))
    for i, z in enumerate((-1.62, -1.15, -0.68, -0.21, 0.26, 0.73, 1.14, 1.42)):
        p = at(z, 0.62, 0.004)
        m = np.array([outward(z)[0] * math.cos(0.62), math.sin(0.62), outward(z)[1] * math.cos(0.62)])
        d.turn(p - m * 0.004, p + m, [(0, 0), (0, 0.045), (0.006, 0.042), (0.008, 0.016), (0.020, 0.014), (0.022, 0)], 12)
        if line:
            line.append(at((z + zp) / 2, 0.36, 0.012))
        line.append(p + m * 0.012)
        zp = z
    b.add(d)
    b.add(Part('rope').hose(line, 0.0075, 6, 0.05))
    k = Part('black')
    for z in (-0.45, 0.85):
        q = [at(z + e, 1.45, l) for e, l in ((-0.10, 0.0), (-0.08, 0.030), (0.08, 0.030), (0.10, 0.0))]
        k.hose(q, 0.011, 6, 0.03)
    for z in (-1.35, 0.55):
        p = at(z, 2.4, -0.002)
        m = np.array([outward(z)[0] * math.cos(2.4), math.sin(2.4), 0])
        k.turn(p, p + m, [(0, 0), (0, 0.026), (0.010, 0.024), (0.013, 0.0)], 12)
    b.add(k)
    # ---- inside: a deck of non-skid with ribs, a transom, a locker in the bow with its cushion ------------------------------------------
    zz = np.linspace(-1.87, 1.25, 18)
    w = np.array([max(0.05, h.half(z, FLOOR) - 0.012) for z in zz])
    b.add(middle(Part('nonSkid').grid(np.array([[(w_ * q, FLOOR, z) for q in (1, 0.8, 0.6, 0.4, 0.2, 0)] for w_, z in zip(w, zz)]), flip=True)))
    q = Part('white')
    q.grid(np.array([[(w_, FLOOR - 0.01, z), (min(float(tube(z)[0]) - 0.02, w_ + 0.05), 0.22, z), (float(tube(z)[0]), 0.34, z)] for w_, z in zip(w, zz) if z < 1.1]), flip=False)
    b.add(q)
    rib = Part('white', 0)
    for x_ in np.arange(0.07, 0.5, 0.085):
        z = [v for v, w_ in zip(zz, w) if w_ > x_ + 0.03 and v > -1.7]
        if len(z) > 1:
            rib.box((x_ - 0.006, FLOOR - 0.002, z[0]), (x_ + 0.006, FLOOR + 0.004, z[-1]), 0)
    b.add(rib)
    q = Part('white')
    q.box((-0.05, -0.10, -1.93), (0.57, 0.315, -1.865), 0.018)
    q.box((-0.05, 0.28, -1.93), (0.24, 0.485, -1.865), 0.022)
    lk = float(h.half(1.02, 0.12)) - 0.03
    q.box((-0.05, FLOOR + 0.004, 0.80), (lk, 0.30, 1.10), 0.03)
    b.add(q)
    q = Part('black')
    q.box((-0.05, 0.30, -1.938), (0.15, 0.47, -1.925), 0.006)
    q.box((-0.05, 0.30, -1.870), (0.15, 0.47, -1.857), 0.006)
    b.add(q)
    # (The bow's deck ahead of it, laced between the tubes.)
    q = Part('hypalon')
    zb = np.linspace(1.07, 1.64, 10)
    q.grid(np.array([[(float(tube(z)[0]) * k, 0.272 + 0.14 * (z - 1.07), z) for k in (1, 0.75, 0.5, 0.25, 0)] for z in zb]), flip=True)
    b.add(middle(q))
    c = Part('cushionDark')
    cushion(c, mat((lk / 2, 0.292, 0.95)), lk / 2 + 0.01, 0.155, 0.05, 9, 9, 1)
    b.add(c)
    # The thwarts: boards with moulded ends resting on the tubes.
    for z0 in (-0.95, 0.20):
        xe = float(tube(z0)[0]) - 0.085
        q = Part('teak')
        for i in range(3):
            q.box((-0.05, 0.365, z0 - 0.145 + i * 0.098), (xe, 0.395, z0 - 0.145 + i * 0.098 + 0.092), 0.007)
        b.add(q)
        q = Part('hypalon')
        q.box((xe - 0.075, 0.345, z0 - 0.165), (xe + 0.035, 0.401, z0 + 0.165), 0.014)
        q.box((0.16, 0.342, z0 - 0.14), (0.20, 0.367, z0 + 0.14), 0.004)
        b.add(q)
    # A fuel tank with its hose, a pair of oars along the tubes.
    q = Part('red')
    q.whole = True
    q.box((-0.36, FLOOR, -1.62), (-0.06, 0.255, -1.38), 0.035)
    b.add(q)
    q = Part('black')
    q.whole = True
    q.turn((-0.21, 0.25, -1.50), (-0.21, 1, -1.50), [(0, 0), (0, 0.036), (0.030, 0.034), (0.034, 0.0)], 12)
    q.hose([(-0.30, 0.255, -1.47), (-0.31, 0.29, -1.50), (-0.26, 0.20, -1.72), (-0.14, 0.30, -1.80), (-0.08, 0.52, -1.90), (-0.06, 0.55, -2.0)], 0.0075, 6, 0.04)
    q.hose([(-0.30, 0.255, -1.45), (-0.30, 0.285, -1.45), (-0.12, 0.285, -1.45), (-0.12, 0.255, -1.45)], 0.010, 6, 0.04)
    b.add(q)
    q = Part('satin')
    pz = [at(z, 1.95, 0.022) for z in (-1.30, -0.9, 0.0, 0.42)]
    q.hose(pz, 0.014, 7, 0.12)
    b.add(q)
    q = Part('black')
    e = [at(z, 1.95, 0.018) for z in (0.40, 0.48, 0.62, 0.80, 0.84)]
    q.oval(e, [0.014, 0.045, 0.068, 0.062, 0.03], [0.014, 0.010, 0.007, 0.006, 0.005], 10, 2.4, up=(-0.35, 0.93, 0))
    q.turn(at(-1.42, 1.95, 0.022), at(-1.2, 1.95, 0.022), [(0, 0), (0, 0.018), (0.12, 0.017), (0.12, 0)], 8)
    b.add(q)
    # ---- the motor's tiller, the lamps' stalks, the bow's eye -----------------------------------------------------------------------------
    outboard(b, -1.92, 0.42, 0.58, -0.15, cowl='white', trim='black', text='15')
    base, g = np.array([0.02, 0.555, -2.00]), np.array([0.235, 0.598, -1.19])
    q = Part('black')
    q.whole = True
    q.oval(smooth_line([base, base + (g - base) * 0.35 + [0, 0.030, 0], base + (g - base) * 0.92], 0.08), [0.020] * len(smooth_line([base, base + (g - base) * 0.35 + [0, 0.030, 0], base + (g - base) * 0.92], 0.08)), 0.016, 8, 3)
    dr = (g - base) / np.linalg.norm(g - base)
    q.turn(g - dr * 0.085, g + dr * 0.055, [(0, 0), (0, 0.019), (0.012, 0.023), (0.045, 0.0205), (0.09, 0.0225), (0.128, 0.021), (0.140, 0.014), (0.140, 0)], 12)
    zb = 1.72
    q.box((-0.03, 0.470, zb - 0.045), (0.03, 0.492, zb + 0.045), 0.008)
    b.add(q)
    q = Part('satin')
    q.whole = True
    q.rod((-0.3, 0.28, -1.85), (-0.3, 0.858, -1.85), 0.010, 8)
    q.hose([(0, 0.06, 1.36), (0, 0.06, 1.46), (0, 0.13, 1.50), (0, 0.16, 1.45)], 0.008, 6, 0.03)
    b.add(q)
    b.hull = h
    return b


def outward(z):
    """The tube's outward direction in plan at z: (x, z)."""
    e = 1e-3
    z = min(float(z), 1.695)
    dx = float(tube(z + e)[0] - tube(z - e)[0]) / (2 * e)
    l = math.hypot(1, dx)
    return 1 / l, -dx / l
