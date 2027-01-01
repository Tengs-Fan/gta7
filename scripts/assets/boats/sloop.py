"""The Tern: a 10.2 m sailing yacht with a fin keel. A coach roof with a row of windows, a teak cockpit with benches and a
wheel on its pedestal, an aluminium mast with its spreaders and wires, guard rails, a sail rolled on the forestay. The boom
and the sails are drawn by render/boatModels.ts, which swings them. Seats, wheel, mast, lamps and waterline are where it has
them. No maker's shape."""
import math

import numpy as np

from boatkit import Boat, Curve, Hull, Part, Slab, Solid, cleat, cushion, letters, mat, middle, poly_sdf, rounded, side, step01
from decks import cockpit, foredeck, guard, planks, share, wheel

FLOOR = 0.42
AFT, FORE = -4.35, -1.55
MAST, TOP = 0.75, 12.6       # its place along the boat and its head's height


def foil(name, z0, z1, y0, y1, t, sweep, n=10):
    """A fin: its root from z1 back to z0 at y0, its tip `sweep` further aft at y1."""
    p = Part(name)
    p.whole = True
    R = []
    for f in np.linspace(0, 1, 5):
        c = (z1 - z0) * (1 - 0.30 * f) / 2
        m = (z0 + z1) / 2 - sweep * f
        a = np.arange(2 * n) * math.pi / n
        R.append(np.stack([t * np.sin(a) * (1 - 0.45 * np.clip(-np.cos(a), 0, 1)), np.full(2 * n, y0 + (y1 - y0) * f), m + c * np.cos(a)], 1))
    p.loft(np.array(R)[:, ::-1])
    return p


def build():
    b = Boat()
    h = Hull(10.2, 3.15, 0.46, (1.00, 1.22), math.radians(17), chine=0.72, transom=0.80, shoulder=0.46, full=(1.9, 0.82), keel=(0.35, 2.2), stem=0.75, rise=(0.35, 2.0, 0.75), run=(0.25, 0.94, 2.0, 0.9), rail=0.05)
    a = -h.L / 2
    zs = h.stations(a, -a, 54)
    FINE = np.linspace(0, 1, 91)

    def section(z):
        """A round-bilged section, keel to gunwale."""
        cx, cy = (float(c) for c in h.chine(z))
        sx, sy, k = float(h.sx(z)), float(h.sy(z)) - h.rail, float(h.keel(z))
        t = FINE
        # (The counter: the bottom sweeps up to the waterline towards the stern.)
        up = 0.36 * float(step01(z, -2.2, -5.3)) ** 1.0
        x = 3 * t * (1 - t) ** 2 * cx * 1.05 + 3 * t * t * (1 - t) * max(cx * 1.30, sx * 1.02) + t ** 3 * sx
        y = (1 - t) ** 3 * (k + up) + 3 * t * (1 - t) ** 2 * (k + up + 0.02) + 3 * t * t * (1 - t) * (cy + 0.40 * (sy - cy)) + t ** 3 * sy
        return x, y

    def strip(name, y0, y1, n, lift=0.0, zz=zs, lod=9):
        G = []
        for z in zz:
            x, y = section(z)
            f = lambda q: (q(z) if callable(q) else q)
            lo, hi = max(f(y0), y[0]), max(f(y1), y[0])
            yy = np.linspace(lo, hi, n)
            xx = np.interp(yy, y, x)
            if yy[0] <= y[0] + 1e-6:
                xx[0] = 0
            G.append(np.stack([xx + lift, yy, np.full(n, z)], 1))
        return Part(name, lod).grid(np.array(G), flip=True)
    top = lambda z: float(h.sy(z)) - h.rail
    # (Below the water the strips follow the girth rather than the height, as the bottom is nearly flat.)
    G = []
    for z in zs:
        x, y = section(z)
        e = float(np.interp(0.07, y, FINE)) if y[0] < 0.07 else 0.0
        q = np.linspace(0, e, 10)
        G.append(np.stack([np.interp(q, FINE, x), np.interp(q, FINE, y), np.full(10, z)], 1))
    b.add(middle(Part('antifoul').grid(np.array(G), flip=True)))
    b.add(strip('paint', 0.07, 0.135, 2), strip('white', 0.135, lambda z: top(z) - 0.17, 9), strip('paint', lambda z: top(z) - 0.17, lambda z: top(z) - 0.115, 2), strip('white', lambda z: top(z) - 0.115, top, 3))
    # Three ports let into the topsides.
    for z0 in (-0.9, 0.3, 1.5):
        zz = np.linspace(z0, z0 + 0.62, 12)
        k = lambda z, z0=z0: 0.055 * max(0.0, 1 - abs((z - z0 - 0.31) / 0.31) ** 5) ** 0.5
        b.add(strip('window', lambda z: 0.62 + 0.02 * z - k(z), lambda z: 0.62 + 0.02 * z + k(z), 3, 0.005, zz))
    x, y = section(a)
    b.add(middle(Part('white').grid(np.array([[(p * q, c, a) for q in np.linspace(0, 1, 7)] for p, c in zip(x[::6], y[::6])]))))
    b.add(foil('antifoul', -0.95, 0.85, -0.40, -1.75, 0.085, 0.25), foil('antifoul', -4.55, -4.05, -0.05, -1.35, 0.035, 0.1))
    bulb = Part('antifoul')
    bulb.whole = True
    bulb.lathe([(-1.35, 0.0), (-1.1, 0.07), (-0.5, 0.15), (0.1, 0.17), (0.55, 0.11), (0.72, 0.0)], 14, (0, -1.78, 0), 2)
    b.add(bulb)
    # ---- the deck: round the cockpit, side decks past the coach roof, the foredeck ---------------------------------------------------------
    WALL = 0.62
    half = cockpit(b, h, AFT, FORE, FLOOR, WALL, n=18)
    planks(b, half, AFT + 0.1, FORE - 0.06, FLOOR, 0.07)
    bx = lambda z: float(h.sx(z)) - WALL
    for z0, z1 in ((-3.35, FORE),):
        xi = 0.40
        s = Part('white')
        s.grid(np.array([[(xi, FLOOR, z), (xi, FLOOR + 0.36, z), (xi + 0.02, FLOOR + 0.385, z), (bx(z) + 0.03, FLOOR + 0.385, z)] for z in np.linspace(z0, z1, 6)]), flip=False, smooth=False)
        s.box((xi, FLOOR, z0 - 0.02), (bx(z0) + 0.01, FLOOR + 0.386, z0 + 0.02), 0.008)
        b.add(s)
        t = Part('teak', 1)
        for x0 in np.arange(xi + 0.03, 0.95, 0.066):
            zz = [z for z in np.linspace(z0 + 0.03, z1 - 0.03, 8) if bx(z) > x0 + 0.06]
            if len(zz) > 1:
                t.box((x0, FLOOR + 0.383, zz[0]), (x0 + 0.060, FLOOR + 0.397, zz[-1]), 0.002)
        b.add(t)
    # Coamings along the cockpit, a winch on each, the traveller.
    c = Part('white')
    zz = np.linspace(-3.9, FORE + 0.25, 12)
    zz0 = zz[0]
    c.grid(np.array([[(bx(z) - 0.005, float(h.sy(z)) - 0.02, z), (bx(z) + 0.015, float(h.sy(z)) + 0.19, z), (bx(z) + 0.06, float(h.sy(z)) + 0.215, z), (bx(z) + 0.15, float(h.sy(z)) + 0.195, z), (bx(z) + 0.24, float(h.sy(z)) - 0.01, z)] for z in zz]), flip=False)
    c.grid(np.array([[(bx(z) - 0.005, float(h.sy(z)) - 0.02, z), (bx(z) + 0.015, float(h.sy(z)) + 0.19, z), (bx(z) + 0.06, float(h.sy(z)) + 0.215, z), (bx(z) + 0.15, float(h.sy(z)) + 0.195, z), (bx(z) + 0.24, float(h.sy(z)) - 0.01, z)] for z in zz]), flip=True)
    b.add(c)
    w = Part('chrome')
    for z, k in ((-2.45, 1.0),):
        yb = float(h.sy(z)) + 0.205
        w.lathe([(yb, 0.0), (yb, 0.085), (yb + 0.02, 0.08), (yb + 0.045, 0.058), (yb + 0.10, 0.058), (yb + 0.125, 0.075), (yb + 0.15, 0.07), (yb + 0.155, 0.0)], 18, (bx(z) + 0.095, 0, z), 1, flip=False)
    b.add(w)
    deck = foredeck(b, h, FORE, 0.07, grip=(1.9, 4.5, lambda z: 0.03 if z > 2.6 else 0.62))
    sd = Part('nonSkid', 1)
    zz = np.linspace(FORE + 0.1, 1.9, 16)
    sd.grid(np.array([[(1.02 + (float(h.sx(z)) - 0.14 - 1.02) * u, float(deck(np.array(1.02 + (float(h.sx(z)) - 0.14 - 1.02) * u), z)) + 0.003, z) for u in (0, 0.5, 1)] for z in zz]))
    b.add(sd)
    T = Curve([(-1.6, 0.98), (-0.6, 0.98), (0.6, 0.90), (1.7, 0.66), (2.5, 0.42)], 0.3)
    roof = Slab([(-1.60, 0.9, 0.03), (-1.60, 1.60, 0.06), (0.2, 1.58, 0.7), (1.5, 1.50, 0.5), (2.35, 1.36, 0.15), (2.48, 1.1, 0.03)], lambda z, y_: T(z) * (1 - 0.16 * np.clip((y_ - 1.15) / 0.45, 0, 1) ** 1.2), 0.17, p=2.6, blur=0.02, step=0.016)
    s = Solid(roof, (0, 1.02, -1.66), (1.08, 1.70, 2.52), 0.026, 'white')
    for pts in ([(-1.25, 1.26, 0.05), (-1.25, 1.45, 0.05), (-0.25, 1.44, 0.05), (-0.25, 1.26, 0.05)], [(-0.10, 1.26, 0.05), (-0.10, 1.435, 0.05), (1.55, 1.36, 0.06), (1.72, 1.28, 0.03)]):
        q = rounded(pts)
        s.region_fn('window', lambda P, q=q: poly_sdf(*side(P), q), lambda P: P[:, 0] > 0.28, ('white',))
    s.region_fn('nonSkid', lambda P: np.maximum(P[:, 0] - T(P[:, 2]) * 0.62, np.abs(P[:, 2] - 0.3) - 1.55), lambda P: P[:, 1] > 1.40, ('white',))
    b.add(s)
    # The cockpit's forward end under the coach roof, and the coamings' ends.
    k = Part('white')
    k.box((-0.02, FLOOR - 0.01, FORE - 0.05), (h.half(FORE, FLOOR) - 0.06, 0.95, FORE + 0.02), 0.008)
    k.box((-0.02, 0.80, FORE - 0.05), (bx(FORE) + 0.04, float(h.sy(FORE)) + 0.02, FORE + 0.02), 0.008)
    z = float(zz0)
    E = np.array([(bx(z) - 0.005, float(h.sy(z)) - 0.02, z), (bx(z) + 0.015, float(h.sy(z)) + 0.19, z), (bx(z) + 0.06, float(h.sy(z)) + 0.215, z), (bx(z) + 0.15, float(h.sy(z)) + 0.195, z), (bx(z) + 0.24, float(h.sy(z)) - 0.01, z)])
    for f in (1, -1):
        k.tris(np.array([[E[0], E[i], E[i + 1]] for i in (1, 2, 3)])[:, ::f])
    b.add(k)
    # The companionway: its dark opening, washboards, a sliding hatch, a canvas hood over it, hand rails, a skylight.
    k = Part('black')
    k.box((-0.02, FLOOR + 0.42, -1.625), (0.30, 1.575, -1.595), 0.004)
    b.add(k)
    k = Part('teak')
    k.box((-0.02, FLOOR + 0.30, -1.64), (0.33, FLOOR + 0.66, -1.60), 0.006)
    k.hose([(0.66, 1.52, -1.2), (0.66, 1.60, -1.15), (0.62, 1.605, 0.0), (0.55, 1.585, 0.9), (0.54, 1.50, 0.95)], 0.016, 7, 0.06)
    b.add(k)
    k = Part('smoke')
    k.box((-0.02, 1.57, -1.58), (0.34, 1.615, -0.80), 0.012)
    k.box((-0.02, 1.43, 1.55), (0.24, 1.50, 2.02), 0.012)
    b.add(k)
    hood = Part('navy')
    H = []
    for z, y_, x_ in ((-1.78, 2.14, 0.84), (-1.45, 2.16, 0.84), (-1.10, 2.06, 0.82), (-0.80, 1.86, 0.78), (-0.58, 1.60, 0.74)):
        a_ = np.linspace(0, math.pi / 2, 9)
        H.append([(x_ * math.sin(q) ** 0.55 if q > 0 else 0.0, 1.50 + (y_ - 1.50) * math.cos(q) ** 0.5, z) for q in a_])
    hood.grid(np.array(H), flip=True)
    hood.grid(np.array(H) * [0.985, 1, 1] - [0, 0.008, 0])
    b.add(middle(hood))
    # ---- the helm: a pedestal, its wheel, a compass; a seat across the stern; the table's leaf -------------------------------------------------
    p = Part('white')
    p.whole = True
    p.oval([(0, FLOOR, -3.28), (0, 0.95, -3.27), (0, 1.22, -3.25)], [0.13, 0.085, 0.10], [0.12, 0.08, 0.085], 14, 3, up=(0, 0, 1))
    p.lathe([(1.21, 0.0), (1.21, 0.105), (1.26, 0.11), (1.30, 0.085), (1.34, 0.045), (1.35, 0.0)], 16, (0, 0, -3.25), 1, flip=False)
    b.add(p)
    wheel(b, (0, 1.02, -3.45), math.pi / 2 - 0.14, 0.42, 5, rim='leather', hub='chrome', column=0.14)
    p = Part('chrome')
    p.hose([(0.16, 0.85, -3.20), (0.17, 1.28, -3.18), (0.12, 1.36, -3.17), (-0.01, 1.36, -3.17)], 0.0125, 7, 0.05)
    b.add(p)
    p = Part('white')
    p.box((-0.02, FLOOR, AFT - 0.72), (bx(AFT) + 0.03, FLOOR + 0.42, AFT + 0.10), 0.02)
    b.add(p)
    p = Part('cushionDark')
    cushion(p, mat((0.44, FLOOR + 0.41, AFT - 0.18)), 0.43, 0.22, 0.075, 9, 9, 1, e=10)
    for z in (-2.9, -2.05):
        cushion(p, mat((0.665, FLOOR + 0.392, z)), 0.235, 0.41, 0.06, 9, 11, 1, across=True, e=10)
    b.add(p)
    # ---- the mast with two pairs of spreaders, its wires, the rolled sail on the forestay ----------------------------------------------------------
    m = Part('satin')
    m.whole = True
    yb = 1.5
    m.oval([(0, yb, MAST), (0, 7, MAST), (0, TOP - 1.0, MAST), (0, TOP, MAST - 0.02)], [0.062, 0.062, 0.06, 0.04], [0.095, 0.095, 0.09, 0.055], 14, 2.4, up=(0, 0, 1))
    m.box((-0.03, TOP, MAST - 0.12), (0.03, TOP + 0.03, MAST + 0.12), 0.006)
    m.rod((0, TOP, MAST - 0.05), (0, TOP + 0.55, MAST - 0.05), 0.006, 5)
    b.add(m)
    m = Part('satin')
    SP = ((4.9, 0.86), (8.4, 0.62))
    for y_, x_ in SP:
        m.oval([(0.04, y_, MAST), (x_, y_ + 0.07, MAST - 0.12)], [0.045, 0.025], 0.014, 8, 3)
    b.add(m)
    wi = Part('steel')
    ch = (float(h.sx(MAST - 0.15)) - 0.10, float(h.sy(MAST)), MAST - 0.15)
    wi.tube([ch, (SP[0][1], SP[0][0] + 0.07, MAST - 0.12), (SP[1][1], SP[1][0] + 0.07, MAST - 0.12), (0.05, TOP - 0.15, MAST)], 0.0065, 4)
    wi.tube([(ch[0] - 0.05, ch[1], ch[2] - 0.05), (0.05, SP[0][0] - 0.05, MAST)], 0.006, 4)
    wi.tube([(float(h.sx(-4.8)) * 0.62, float(h.sy(-4.8)), -4.95), (0.0, 3.4, -4.30)], 0.006, 4)
    b.add(wi)
    wi = Part('steel')
    wi.whole = True
    wi.tube([(0, 3.4, -4.30), (0, TOP + 0.01, MAST - 0.10)], 0.0065, 4)
    wi.tube([(0, float(h.sy(4.95)) + 0.02, 4.92), (0, TOP - 0.9, MAST + 0.08)], 0.007, 4)
    b.add(wi)
    dr = Part('black')
    dr.whole = True
    dr.lathe([(1.25, 0.0), (1.25, 0.085), (1.28, 0.085), (1.285, 0.05), (1.36, 0.05), (1.365, 0.085), (1.39, 0.085), (1.39, 0.0)], 14, (0, 0, 4.905), 1, flip=False)
    b.add(dr)
    # ---- rails: a pulpit, a pushpit, stanchions with two wires; cleats, the anchor, a horseshoe buoy, the name --------------------------------------
    r = Part('chrome')
    at = lambda z, d=0.07: (float(h.sx(z)) - d, float(h.sy(z)) - 0.002, z)
    bow = [at(3.9), at(4.5, 0.06), (0.0, float(h.sy(5.0)), 5.06)]
    guard(r, bow, np.array([0.60, 0.62, 0.62]), 0.0135)
    st = [at(z) for z in (-4.9, -4.1)]
    guard(r, st, 0.62, 0.0135)
    r.hose([np.array(st[0]) + [0, 0.62, 0], (float(h.sx(a)) * 0.78, float(h.sy(a)) + 0.62, a - 0.01), (0.36, float(h.sy(a)) + 0.62, a - 0.02), (0.34, float(h.sy(a)) + 0.56, a), (0.34, float(h.sy(a)), a + 0.06)], 0.0135, 7, 0.07)
    posts = [at(z) for z in (-4.1, -2.5, -0.9, 0.7, 2.3, 3.9)]
    for q in posts[1:-1]:
        r.rod(q, np.array(q) + [0, 0.61, 0], 0.0115, 7)
        r.turn(q, np.array(q) + [0, 1, 0], [(0, 0), (0, 0.030), (0.010, 0.024), (0.040, 0.016), (0.042, 0.0)], 8)
    for z in (-4.6, 0.2, 4.4):
        cleat(r, (float(h.sx(z)) - 0.13, float(h.sy(z)) + 0.012, z), s=1.5)
    b.add(r)
    wi = Part('steel', 1)
    for d in (0.60, 0.32):
        wi.tube([np.array(q) + [0, d, 0] for q in posts], 0.0045, 4)
    b.add(wi)
    t = Part('teak')
    t.tube([(float(h.sx(z)) - 0.012, float(h.sy(z)) + 0.006, z) for z in h.stations(a + 0.02, -a - 0.03, 46)], 0.022, 6)
    b.add(t)
    o = Part('buoy')
    o.whole = True
    zq = -4.75
    xq = float(h.sx(zq)) - 0.02
    o.tube([(-xq, float(h.sy(zq)) + 0.38 + 0.19 * math.sin(a_), zq + 0.16 * math.cos(a_)) for a_ in np.linspace(-0.35 * math.pi, 1.35 * math.pi, 16)], 0.05, 8)
    b.add(o)
    an = Part('chrome')
    an.whole = True
    yb = float(h.sy(5.0))
    an.box((-0.055, yb + 0.005, 4.75), (0.055, yb + 0.03, 5.28), 0.008)
    an.oval([(0, yb + 0.05, 4.95), (0, yb + 0.05, 5.22), (0, yb - 0.05, 5.34), (0, yb - 0.20, 5.32)], 0.012, 0.026, 8, 3)
    b.add(an)
    b.add(letters('navy', 'TERN', 0.19, lambda x_, y_: (0.33 - x_, 0.62 + y_, a - 0.006)))
    b.line = [(z, float(np.interp(0.0, section(z)[1], section(z)[0])) if section(z)[1][0] < 0 else 0.0) for z in np.linspace(-h.L / 2, h.L / 2, 21)]
    b.hull = h
    return b
