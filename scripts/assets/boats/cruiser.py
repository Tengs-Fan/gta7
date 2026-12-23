"""The cabin cruisers moored at the Marina: 12 m, on the hull and cabin the game's colliders have (world/staticWorld.ts
BOAT_HULL, BOAT_CABIN: in this frame z -6 to 6, the deck 1.2 m up; the cabin z -3.2 to 0.2, its roof 2.5 m up). No maker's
shape."""
import math

import numpy as np

from boatkit import Boat, Curve, Hull, Part, Slab, Solid, cleat, cushion, front, mat, middle, rounded, side, step01, union

FLOOR = 0.55
AFT, FORE = -5.55, -3.24
WALL = 0.17


def build():
    b = Boat()
    h = Hull(12, 2.50, 0.75, (1.02, 1.20), math.radians(16), chine=0.86, full=(2.5, 0.75), stem=1.13, rise=(0.45, 2.2, 0.95), shoulder=0.46, rail=0.085)
    zs = h.stations(-6, 6, 52)
    for p in h.bottom('antifoul', zs):
        b.add(p)
    boot = lambda z: np.clip((0.13 - float(h.chine(z)[1])) / (float(h.sy(z)) - h.rail - float(h.chine(z)[1])), 0.0, 1)
    b.add(h.band('antifoul', zs, 0, boot, 3), h.band('white', zs, boot, lambda z: max(boot(z), 0) + 0.035, 2), h.band('paint', zs, lambda z: boot(z) + 0.035, 0.865, 9), h.band('white', zs, 0.865, 0.885, 2), h.band('paint', zs, 0.885, 1, 3))
    # Windows let into the topsides, long and narrowing forward.
    for z0, z1, v0, v1 in ((-1.6, 1.15, 0.58, 0.76), (1.45, 3.1, 0.64, 0.78)):
        z = np.linspace(z0, z1, 22)
        s = lambda q: np.clip(min((q - z0) / 0.18, (z1 - q) / 0.55), 0, 1) ** 0.5
        m = (v0 + v1) / 2
        b.add(h.band('chrome', z, lambda q: m - ((v1 - v0) / 2 + 0.018) * s(q), lambda q: m + ((v1 - v0) / 2 + 0.018) * s(q), 3, 1, 0.003))
        zi = np.linspace(z0 + 0.03, z1 - 0.06, 22)
        b.add(h.band('window', zi, lambda q: m - (v1 - v0) / 2 * s(q), lambda q: m + (v1 - v0) / 2 * s(q), 3, 9, 0.006))
    # The transom, the platform on it.
    v = np.linspace(0, 1, 12)
    x, y = h.side(-6, v)
    cx, cy = (float(c) for c in h.chine(-6))
    O = np.array([(0, -h.draft)] + [(cx * q, -h.draft + (cy + h.draft) * q) for q in (0.35, 0.7)] + list(zip(x, y)))
    b.add(middle(Part('paint').grid(np.array([[(o[0] * q, o[1], -6) for q in np.linspace(0, 1, 7)] for o in O]))))
    p = Part('white')
    p.box((-0.05, 0.20, -6.62), (1.08, 0.315, -5.98), 0.035)
    p.box((0.70, -0.05, -6.45), (0.78, 0.22, -5.99), 0.02)
    b.add(p)
    t = Part('teak')
    for i in range(8):
        t.box((-0.05, 0.312, -6.585 + i * 0.073), (1.045, 0.321, -6.585 + i * 0.073 + 0.067), 0.003)
    b.add(t)
    # ---- the deck moulding round the cockpit ------------------------------------------------------------------------------------
    zc = np.concatenate([[-6.006, -6.003, -5.985, -5.94, -5.80], np.linspace(AFT, FORE, 14)])
    G, F = [], []
    for i, z in enumerate(zc):
        sx, sy = float(h.sx(z)), float(h.sy(z))
        ix = sx - WALL
        fx = min(ix, h.half(z, FLOOR) - 0.10)
        row = [(sx + 0.008, sy - 0.09), (sx + 0.008, sy - 0.055), (sx - 0.004, sy - 0.022), (sx - 0.027, sy - 0.004), (sx - 0.055, sy), (ix + 0.045, sy + 0.004), (ix + 0.016, sy - 0.003), (ix, sy - 0.022), (ix - 0.002, sy - 0.05), (ix - 0.002, sy - 0.20), (fx, FLOOR + 0.06), (fx - 0.02, FLOOR + 0.02), (fx - 0.05, FLOOR)]
        if i < 3:
            k = (0.0, 0.45, 0.85)[i]
            y0 = sy - 0.09
            row = [(x_, y0 + (y_ - y0) * k if y_ > y0 else y_) for x_, y_ in row]
        G.append([(x_, y_, z) for x_, y_ in row])
        F.append([((fx - 0.05) * q, FLOOR, z) for q in (1, 0.75, 0.5, 0.25, 0)])
    b.add(Part('white').grid(np.array(G), flip=True), middle(Part('nonSkid').grid(np.array(F)[5:], flip=True)))
    pl = Part('teak', 1)
    for x0 in np.arange(0, 0.98, 0.082):
        zz = [z for z in np.linspace(AFT + 0.55, FORE - 0.03, 6) if min(float(h.sx(z)) - WALL, h.half(z, FLOOR) - 0.10) - 0.03 > x0 + 0.078]
        if len(zz) > 1:
            pl.grid(np.array([[(x0 + 0.003, FLOOR + 0.005, z), (x0 + 0.079, FLOOR + 0.005, z)] for z in zz]))
    b.add(pl)
    # The bench across the stern, its lockers part of the moulding.
    sx0 = float(h.sx(-5.9))
    st = Part('white')
    st.box((-0.05, FLOOR, -5.975), (sx0 - 0.05, float(h.sy(-6)) + 0.002, -5.62), 0.03)
    st.box((-0.05, FLOOR - 0.01, -5.70), (sx0 - WALL + 0.02, FLOOR + 0.30, -5.02), 0.03)
    b.add(st)
    for x0, x1 in ((0.006, 0.52), (0.526, sx0 - WALL - 0.005)):
        c = Part('cushion')
        cushion(c, mat(((x0 + x1) / 2, FLOOR + 0.28, -5.32)), (x1 - x0) / 2, 0.29, 0.12, 9, 9, 2, e=10)
        cushion(c, mat(((x0 + x1) / 2, FLOOR + 0.56, -5.635), rx=-math.pi / 2 + 0.15), (x1 - x0) / 2, 0.17, 0.10, 9, 9, 2, e=10)
        b.add(c)
    # ---- the deck: side decks and foredeck in one, cambered ------------------------------------------------------------------------
    zf = np.unique(np.concatenate([np.linspace(FORE, 0, 9), h.stations(0, 6, 26, 1.5)]))

    def deck(x, z):
        sx, sy = float(h.sx(z)), float(h.sy(z))
        w = max(sx - 0.06, 1e-3)
        return sy + 0.05 * step01(sx, 0.0, 0.9) * np.maximum(1 - (np.asarray(x) / w) ** 2, 0)
    G = []
    for z in zf:
        sx, sy = float(h.sx(z)), float(h.sy(z))
        k = min(1.0, sx / 0.12)
        row = [(sx + 0.008 * k, sy - 0.09), (sx + 0.008 * k, sy - 0.055), (sx - 0.004 * k, sy - 0.022), (sx - 0.027 * k, sy - 0.004)]
        w = max(sx - 0.06 * k, 0.0)
        for q in (1.0, 0.92, 0.84, 0.76, 0.62, 0.46, 0.30, 0.15, 0.0):
            row.append((w * q, float(deck(np.array(w * q), z)) if sx > 0.02 else sy))
        G.append([(x_, y_, z) for x_, y_ in row])
    b.add(middle(Part('white').grid(np.array(G), flip=True)))
    n = Part('nonSkid', 1)
    zz = np.concatenate([np.linspace(-3.1, 0.4, 6), np.linspace(0.8, 5.3, 18)])
    n.grid(np.array([[(a + (c - a) * u, float(deck(np.array(a + (c - a) * u), z)) + 0.003, z) for u in (0, 0.5, 1)] for z in zz for c in [max(float(h.sx(z)) - 0.11, 0.05)] for a in [min(max(trunk_w(z) + 0.05, 0.03), c - 0.02)]]))
    b.add(n)
    # The bulkhead between cockpit and cabin, a step up through it.
    p = Part('white')
    p.box((-0.05, FLOOR - 0.02, FORE - 0.01), (float(h.sx(FORE)) - 0.05, float(h.sy(FORE)) + 0.02, FORE + 0.10), 0.02)
    p.box((-0.05, FLOOR - 0.01, FORE - 0.26), (0.36, FLOOR + 0.27, FORE + 0.02), 0.025)
    b.add(p)
    # Rub rail.
    zr = h.stations(-5.99, 5.985, 52)
    e = [(float(h.sx(z)) + 0.012, float(h.sy(z)) - 0.09, z) for z in zr]
    b.add(Part('white').oval(e, 0.026, 0.034, 8, 3))
    b.add(Part('chrome', 1).oval([(x_ + 0.024, y_, z) for x_, y_, z in e], 0.008, 0.013, 6))
    # ---- the cabin: a low trunk forward running into the wheelhouse, dark glass all round -----------------------------------------------
    T = Curve([(-3.4, 0.965), (-2.0, 0.975), (-0.6, 0.965), (0.3, 0.91), (1.2, 0.76), (2.2, 0.50), (3.0, 0.30), (3.4, 0.2)], 0.3)
    house = Slab([(-3.20, 0.85, 0.05), (-3.20, 2.40, 0.10), (-1.10, 2.44, 0.8), (-0.50, 2.36, 0.25), (0.66, 1.50, 0.35), (2.0, 1.40, 0.8), (2.95, 1.24, 0.15), (3.05, 0.95, 0.05)],
                 lambda z, y: T(z) * (1 - 0.13 * np.clip((y - 1.25) / 1.15, 0, 1) ** 1.3), 0.20, p=2.7, blur=0.03, step=0.02)
    s = Solid(house, (0, 0.95, -3.28), (1.05, 2.50, 3.1), 0.034, 'white')

    def pane(view, pts, where, grow=0.03):
        poly = rounded(pts)
        from boatkit import poly_sdf
        s.region_fn('black', lambda P: poly_sdf(*view(P), poly) - grow, where, ('white',))
        s.region_fn('window', lambda P: poly_sdf(*view(P), poly), where, ('black',))
    flank = lambda P: P[:, 0] > 0.55
    pane(side, [(-2.98, 1.60, 0.06), (-2.98, 2.20, 0.08), (-1.86, 2.23, 0.03), (-1.86, 1.60, 0.03)], flank)
    pane(side, [(-1.78, 1.60, 0.03), (-1.78, 2.23, 0.03), (-0.72, 2.20, 0.10), (-0.02, 1.70, 0.05), (0.12, 1.60, 0.05)], flank)
    pane(side, [(0.75, 1.27, 0.05), (0.85, 1.40, 0.05), (1.9, 1.32, 0.05), (2.0, 1.25, 0.04)], lambda P: (P[:, 0] > 0.40) & (P[:, 2] > 0.6), 0.015)
    pane(front, [(0.03, 1.60, 0.03), (0.03, 2.27, 0.04), (0.62, 2.23, 0.08), (0.72, 1.62, 0.06)], lambda P: (P[:, 2] > -0.75) & (P[:, 2] < 0.9))
    pane(front, [(-0.5, 0.98, 0.0), (-0.5, 2.18, 0.0), (0.42, 2.18, 0.05), (0.42, 0.98, 0.0)], lambda P: P[:, 2] < -3.05, 0.035)
    pane(front, [(0.54, 1.45, 0.05), (0.54, 2.12, 0.05), (0.78, 2.10, 0.05), (0.80, 1.45, 0.05)], lambda P: P[:, 2] < -3.05, 0.02)
    b.add(s)
    p = Part('chrome', 1)
    p.whole = True
    p.rod((0.0, 1.05, -3.235), (0.0, 2.16, -3.235), 0.014, 6)
    p.rod((0.06, 1.45, -3.25), (0.06, 1.75, -3.25), 0.010, 6)
    b.add(p)
    # The hard top over the cabin and half the cockpit, on two raked legs.
    top = Slab([(-0.42, 2.41, 0.02), (-0.62, 2.475, 0.05), (-4.45, 2.485, 0.03), (-4.55, 2.45, 0.02), (-4.42, 2.415, 0.02), (-3.2, 2.36, 0.1), (-0.9, 2.36, 0.1)], lambda z, y: 1.0 - 0.22 * np.clip((z + 1.1) / 0.7, 0, 1) ** 2, 0.032, p=2.4, step=0.01)
    b.add(Solid(top, (0, 2.32, -4.62), (1.06, 2.52, -0.36), 0.024, 'white'))
    p = Part('white')
    p.oval([(float(h.sx(-4.75)) - 0.085, float(h.sy(-4.75)), -4.78), (0.98, 1.75, -4.45), (0.94, 2.385, -4.12)], [0.030, 0.028, 0.03], [0.12, 0.085, 0.10], 12, 3, up=(0, 0.5, 1))
    b.add(p)
    # On it: the radar's dome, a mast light, aerials, a horn, a hatch.
    d = Part('white')
    d.whole = True
    d.lathe([(2.47, 0.0), (2.47, 0.10), (2.53, 0.10), (2.54, 0.24), (2.58, 0.265), (2.65, 0.262), (2.71, 0.21), (2.735, 0.10), (2.74, 0.0)], 20, (0, 0, -2.75), 1, flip=False)
    d.lathe([(2.47, 0.0), (2.47, 0.05), (2.90, 0.022), (2.92, 0.0)], 10, (0, 0, -3.35), 1, flip=False)
    d.rod((0.72, 2.47, -3.6), (0.74, 4.3, -3.85), 0.012, 6, 0.005)
    d.rod((-0.72, 2.47, -3.6), (-0.74, 3.9, -3.80), 0.012, 6, 0.005)
    b.add(d)
    k = Part('black')
    k.whole = True
    k.box((-0.26, 2.468, -1.75), (0.26, 2.492, -1.15), 0.01)
    b.add(k)
    k = Part('chrome', 1)
    k.whole = True
    k.turn((0.40, 2.52, -1.0), (0.40, 2.52, 0), [(0, 0), (0, 0.02), (0.22, 0.026), (0.30, 0.055), (0.30, 0.045), (0.24, 0.0)], 12)
    k.turn((0.30, 2.52, -1.0), (0.30, 2.52, 0), [(0, 0), (0, 0.02), (0.16, 0.024), (0.22, 0.048), (0.22, 0.04), (0.18, 0.0)], 12)
    b.add(k)
    # Wipers, grab rails, the trunk's hatches, a sun pad.
    k = Part('black', 0)
    k.rod((0.34, 1.545, 0.63), (0.20, 2.05, -0.03), 0.009, 5)
    b.add(k)
    r = Part('chrome')
    r.hose([(0.80, 2.475, -2.6), (0.80, 2.525, -2.55), (0.80, 2.53, -1.7), (0.78, 2.525, -0.95), (0.78, 2.475, -0.90)], 0.012, 7, 0.06)
    k = Part('black')
    k.whole = True
    w = Part('window')
    w.whole = True
    for z, y, a, q in ((1.65, 1.436, -0.09, 0.24), (4.05, None, -0.02, 0.23)):
        y = float(deck(np.array(0.0), z)) if y is None else y
        for part, lo, hi in ((k, 0.0, 0.028), (w, 0.012, 0.033)):
            m = Part('')
            g = q if part is k else q - 0.035
            m.box((-g, lo, -g), (g, hi, g), 0.008)
            part.put(m, mat((0, y - 0.004, z), rx=a))
    b.add(k, w)
    # ---- rails, cleats, the anchor and its winch, fenders -------------------------------------------------------------------------------
    pts = np.array([(float(h.sx(z)) - 0.075, float(h.sy(z)) - 0.004, z) for z in (-1.4, -0.3, 0.8, 1.9, 2.9, 3.8, 4.6, 5.25)] + [(0.24, float(h.sy(5.6)), 5.72), (0.0, float(h.sy(5.8)), 5.88)])
    rh = np.array([0.50, 0.53, 0.55, 0.56, 0.57, 0.58, 0.60, 0.62, 0.63, 0.63])
    tp = pts + np.stack([0 * rh, rh, 0 * rh], 1)
    r.hose([pts[0] + [0, 0, -0.22], pts[0] + [0, 0.42, -0.12]] + list(tp), 0.0145, 8, 0.10)
    r.hose([pts[0] + [0, 0.27, -0.13]] + list(pts[1:-1] + np.stack([0 * rh, rh * 0.52, 0 * rh], 1)[1:-1]), 0.008, 6, 0.16)
    for i in range(1, 9):
        r.rod(pts[i], tp[i], 0.012, 7)
        r.turn(pts[i], pts[i] + [0, 1, 0], [(0, 0), (0, 0.032), (0.010, 0.026), (0.014, 0.0)], 8)
    sq = [(float(h.sx(z)) - 0.085, float(h.sy(z)), z) for z in (-5.85, -5.80, -5.3, -5.12, -5.08)]
    r.hose([sq[0], np.array(sq[1]) + [0, 0.30, 0], np.array(sq[2]) + [0, 0.32, 0], np.array(sq[3]) + [0, 0.24, 0], sq[4]], 0.0135, 7, 0.07)
    r.hose([(0.98, float(h.sy(-6)), -5.86), (0.98, float(h.sy(-6)) + 0.30, -5.86), (0.45, float(h.sy(-6)) + 0.32, -5.87), (0.40, float(h.sy(-6)), -5.87)], 0.0135, 7, 0.07)
    for z in (-5.62, -0.85, 4.95):
        cleat(r, (float(h.sx(z)) - 0.12, float(h.sy(z)) + 0.004, z), s=1.5)
    b.add(r)
    r = Part('chrome')
    r.whole = True
    yb = float(h.sy(5.7))
    r.box((-0.05, yb + 0.004, 5.35), (0.05, yb + 0.035, 6.16), 0.01)
    r.rod((-0.05, yb - 0.005, 6.12), (0.05, yb - 0.005, 6.12), 0.032, 10)
    r.lathe([(yb, 0.0), (yb, 0.075), (yb + 0.05, 0.07), (yb + 0.06, 0.05), (yb + 0.10, 0.05), (yb + 0.115, 0.068), (yb + 0.135, 0.066), (yb + 0.14, 0.0)], 14, (0, 0, 5.12), 1, flip=False)
    # (A plough anchor stowed on the roller.)
    r.oval([(0, yb + 0.05, 5.55), (0, yb + 0.05, 5.95), (0, yb - 0.01, 6.22), (0, yb - 0.16, 6.26)], 0.012, 0.028, 8, 3)
    for sg in (1, -1):
        P = np.array([(0, yb - 0.13, 6.30), (sg * 0.13, yb - 0.17, 6.12), (0, yb - 0.36, 6.02), (0, yb - 0.14, 6.16)])
        for tri in ((0, 1, 2), (0, 2, 1), (3, 1, 2), (3, 2, 1)):
            r.tris(P[list(tri)][None])
    b.add(r)
    f, fb, rope = Part('white'), Part('cushionDark'), Part('rope', 1)
    for z in (-4.0, -0.9, 2.0):
        x_ = max(float(h.sx(z)) + 0.012, h.half(z, 0.55)) + 0.125
        f.lathe([(0.32, 0.062), (0.36, 0.10), (0.42, 0.115), (0.80, 0.115), (0.86, 0.10), (0.90, 0.062)], 12, (x_, 0, z), 1, flip=False)
        fb.lathe([(0.255, 0.0), (0.26, 0.030), (0.30, 0.050), (0.325, 0.064)], 12, (x_, 0, z), 1, flip=False)
        fb.lathe([(0.895, 0.064), (0.92, 0.050), (0.96, 0.030), (0.965, 0.0)], 12, (x_, 0, z), 1, flip=False)
        y1 = float(h.sy(z))
        rope.hose([(x_, 0.95, z), (float(h.sx(z)) + 0.045, y1 - 0.06, z), (float(h.sx(z)) - 0.04, y1 + 0.012, z), (float(h.sx(z)) - 0.075, y1 + (0.05 if z < -1.4 else 0.26), z)], 0.0075, 5, 0.06)
    b.add(f, fb, rope)
    v_ = Part('satin', 0)
    for z, y in ((-5.3, 0.30), (-4.9, 0.30), (-2.6, 0.45), (3.3, 0.55)):
        x_ = h.half(z, y)
        v_.turn((x_ - 0.006, y, z), (x_ + 1, y, z), [(0, 0), (0, 0.032), (0.010, 0.028), (0.012, 0.018), (0.004, 0.0)], 10)
    b.add(v_)
    b.hull = h
    return b


def trunk_w(z):
    """The cabin's half width at the deck."""
    return float(np.interp(z, [-3.2, -0.6, 0.3, 1.2, 2.2, 3.0, 3.05, 3.4], [0.97, 0.965, 0.91, 0.76, 0.50, 0.30, 0.02, 0.0]))
