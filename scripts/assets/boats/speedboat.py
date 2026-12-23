"""The Marlin: a 6.4 m runabout with a big outboard. Seats, wheel, lamps and waterline are where render/boatModels.ts has
them. No maker's shape."""
import math

import numpy as np

from boatkit import Boat, Hull, Part, Slab, Solid, cleat, cushion, letters, mat, middle, minus, outboard, rails, rounded, shell, side, smooth_line, step01, union

FLOOR = 0.15
AFT, FORE = -2.92, 0.52      # the cockpit
WALL = 0.15


def build():
    b = Boat()
    h = Hull(6.4, 2.24, 0.45, (0.78, 0.95), math.radians(18), rise=(0.40, 2.1, 0.66), run=(0.28, 0.885, 2.3, 0.9))
    zs = h.stations(-3.2, 3.2, 46)
    # ---- the hull: a white bottom, the colour between two rising lines, a white shoulder ------------------------------------
    for p in h.bottom('white', zs):
        b.add(p)
    lo = lambda z: 0.17 + 0.05 * step01(z, -3.2, 2.4)
    hi = lambda z: 0.70 + 0.10 * step01(z, -3.2, 0.5) + 0.16 * step01(z, 0.0, 3.0)
    b.add(h.band('white', zs, 0, lo, 4), h.band('paint', zs, lo, lambda z: hi(z) - 0.045, 7), h.band('satin', zs, lambda z: hi(z) - 0.045, lambda z: hi(z) - 0.022, 2), h.band('black', zs, lambda z: hi(z) - 0.022, hi, 2), h.band('white', zs, hi, 1.0, 4))
    # Spray rails under the chine, forward.
    r = Part('white')
    for k in (0.42, 0.72):
        path = []
        for z in np.linspace(-1.6, 2.25 - 0.25 * k, 22):
            cx, cy = (float(c) for c in h.chine(z))
            y0 = float(h.keel(z))
            path.append((k * cx, y0 + (cy - y0) * (0.12 * math.sin(k * math.pi) + k) * 0.97 - 0.002, z))
        r.oval(path, 0.020, 0.012, 6, 2)
    b.add(r)
    # The transom.
    y1 = float(h.sy(-3.2)) - h.rail
    v = np.linspace(0, 1, 12)
    x, y = h.side(-3.2, v)
    cx, cy = (float(c) for c in h.chine(-3.2))
    O = np.array([(0, -h.draft)] + [(cx * q, -h.draft + (cy + h.draft) * q) for q in (0.35, 0.7)] + list(zip(x, y)))
    G = np.array([[(o[0] * q, o[1], -3.2) for q in np.linspace(0, 1, 7)] for o in O])
    b.add(middle(Part('paint').grid(G, flip=False)))
    # ---- the deck moulding: down over the hull's edge to the rub rail, round the coaming and down the cockpit's side ----------
    d = Part('white')
    floor = Part('nonSkid')
    zc = np.concatenate([[-3.206, -3.203, -3.19, -3.16, -3.10], np.linspace(AFT, FORE, 30)])
    G, F = [], []
    for z in zc:
        sx, sy = float(h.sx(z)), float(h.sy(z))
        ix = sx - WALL
        fx = min(ix + 0.02, h.half(z, FLOOR) - 0.07)
        G.append([(sx + 0.006, sy - 0.075), (sx + 0.006, sy - 0.045), (sx - 0.003, sy - 0.018), (sx - 0.022, sy - 0.003), (sx - 0.045, sy), (ix + 0.045, sy + 0.004), (ix + 0.016, sy - 0.002), (ix + 0.002, sy - 0.018), (ix, sy - 0.045), (ix, sy - 0.16), (ix + 0.03, sy - 0.18), (ix + 0.035, sy - 0.22), (fx + 0.012, FLOOR + 0.10), (fx - 0.005, FLOOR + 0.035), (fx - 0.04, FLOOR + 0.002)])
        F.append([(fx - 0.04, FLOOR + 0.002), ((fx - 0.04) * 0.75, FLOOR), ((fx - 0.04) * 0.5, FLOOR), ((fx - 0.04) * 0.25, FLOOR), (0, FLOOR)])
    for i, k in ((0, 0.0), (1, 0.45), (2, 0.85)):       # (rounded off at the stern)
        y0 = float(h.sy(-3.2)) - 0.075
        G[i] = [(x, y0 + (y - y0) * k if y > y0 else y) for x, y in G[i]]
    at = lambda G: np.array([[(p[0], p[1], z) for p in row] for z, row in zip(zc, G)])
    d.grid(at(G), flip=True)
    b.add(d, middle(floor.grid(at(F)[5:], flip=True)))
    # The foredeck: cambered, with a raised pad's plinth down its middle.
    zf = h.stations(FORE, 3.2, 34, 1.6)

    def deck(x, z):
        sx, sy = float(h.sx(z)), float(h.sy(z))
        w = max(sx - 0.05, 1e-3)
        c = 0.075 * step01(sx, 0.0, 0.9)
        out = np.abs(x) - (0.80 * w - 0.06)
        rise = 0.055 * (1 - step01(out, -0.05, 0.03)) * (1 - step01(z, 1.75, 2.05)) * step01(z, 0.60, 0.68)
        return sy + c * np.maximum(1 - (np.asarray(x) / w) ** 2, 0) + rise * step01(sx, 0.3, 0.6)
    G = []
    for z in zf:
        sx, sy = float(h.sx(z)), float(h.sy(z))
        k = min(1.0, sx / 0.10)
        row = [(sx + 0.006 * k, sy - 0.075), (sx + 0.006 * k, sy - 0.045), (sx - 0.003 * k, sy - 0.018), (sx - 0.022 * k, sy - 0.003)]
        w = max(sx - 0.05 * k, 0.0)
        for q in (1.0, 0.95, 0.90, 0.86, 0.82, 0.78, 0.74, 0.70, 0.62, 0.48, 0.32, 0.16, 0.0):
            row.append((w * q, float(deck(np.array(w * q), z)) if sx > 0.02 else sy))
        G.append(row)
    f = Part('white')
    f.grid(np.array([[(p[0], p[1], z) for p in row] for z, row in zip(zf, G)]), flip=True)
    b.add(middle(f))
    # Its bulkhead under the dash.
    s = float(h.sx(FORE))
    fx = min(s - WALL + 0.02, h.half(FORE, FLOOR) - 0.07)
    P = Part('white')
    P.grid(np.array([[(q * (fx + 0.05 + (s - WALL - fx) * k), FLOOR + (float(h.sy(FORE)) - FLOOR) * k, FORE) for q in np.linspace(0, 1, 4)] for k in np.linspace(0, 1, 4)]), flip=False)
    b.add(P)
    # Sun pads on the plinth, a hatch and the anchor's locker ahead of them.
    for z0, z1, n in ((0.66, 1.18, 0), (1.20, 1.76, 0)):
        c = Part('cushion', 1)
        w = 0.80 * float(h.sx((z0 + z1) / 2)) - 0.12
        ym = float(deck(np.array(w / 2), (z0 + z1) / 2))
        tilt = math.atan2(float(deck(np.array(w / 2), z0)) - float(deck(np.array(w / 2), z1)), z1 - z0)
        cushion(c, mat((w / 2 + 0.004, ym - 0.006, (z0 + z1) / 2), rx=tilt, rz=-0.05), w / 2, (z1 - z0) / 2, 0.065, 13, 9, 3, cut=0.012)
        b.add(c)
    k = Part('plastic', 1)
    k.whole = True
    hz = 2.32
    hy = float(deck(np.array(0.0), hz))
    M = mat((0, hy - 0.002, hz), rx=-0.055)
    ring = Part('')
    ring.box((-0.17, 0, -0.17), (0.17, 0.018, 0.17), 0.008)
    k.put(ring, M)
    g = Part('window', 1)
    g.whole = True
    q = Part('')
    q.box((-0.14, 0.010, -0.14), (0.14, 0.021, 0.14), 0.004)
    b.add(k, g.put(q, M))
    # Non-skid either side of the pads, along the gunwales.
    n = Part('nonSkid', 1)
    z = np.linspace(0.70, 2.55, 20)
    lo_ = [0.82 * max(float(h.sx(q)) - 0.05, 0) + 0.02 for q in z]
    hi_ = [max(float(h.sx(q)) - 0.065, 0) for q in z]
    G = np.array([[(a + (c - a) * u, float(deck(np.array(a + (c - a) * u), q)) + 0.0022, q) for u in (0, 0.5, 1)] for q, a, c in zip(z, lo_, hi_)])
    n.grid(G[[i for i in range(20) if hi_[i] - lo_[i] > 0.02]])
    b.add(n)
    # The rub rail: a black bumper with a steel strip let into it.
    zr = h.stations(-3.19, 3.19, 44)
    e = [(float(h.sx(z)) + 0.010, float(h.sy(z)) - 0.075, z) for z in zr]
    p = Part('black')
    p.oval(e, 0.018, 0.026, 8, 3)
    b.add(p)
    p = Part('chrome', 1)
    p.oval([(x + 0.017, y, z) for x, y, z in e], 0.005, 0.008, 6)
    b.add(p)
    # ---- the stern: a splash well for the motor, platforms either side of it -----------------------------------------------------
    sx0, sy0 = float(h.sx(-3.2)), float(h.sy(-3.2))
    st = Solid(minus(0.05, Slab([(-3.215, 0.40, 0.03), (-3.215, sy0 + 0.002, 0.03), (AFT + 0.02, sy0 + 0.002, 0.05), (AFT + 0.02, 0.10, 0.02), (-3.1, 0.10, 0.02)], lambda z, y: 0 * z + sx0 - 0.045, 0.030, p=3.2, blur=0.004),
                     Slab([(-3.5, 0.60, 0.02), (-3.5, 1.3, 0.05), (-3.02, 1.3, 0.05), (-3.02, 0.62, 0.04)], 0.36, 0.05)), (0, 0.05, -3.24), (1.1, 0.85, AFT + 0.06), 0.022, 'white')
    b.add(st)
    pf = Part('white')
    pf.box((0.38, 0.215, -3.60), (sx0 - 0.05, 0.285, -3.17), 0.025)
    pf.box((0.50, 0.03, -3.42), (0.56, 0.24, -3.18), 0.012)
    pf.box((0.84, 0.03, -3.42), (0.90, 0.24, -3.18), 0.012)
    b.add(pf)
    t = Part('teak')
    for i in range(6):
        t.box((0.42, 0.282, -3.57 + i * 0.064), (sx0 - 0.09, 0.291, -3.57 + i * 0.064 + 0.058), 0.003)
    b.add(t)
    # ---- the dash: a moulding across the cockpit's front, a hooded binnacle a side, instruments, the wheel --------------------------
    w = float(h.sx(0.35)) - WALL
    y = float(h.sy(FORE))
    dash = Slab([(0.60, 0.70, 0.03), (0.60, y + 0.075, 0.03), (0.42, y + 0.09, 0.05), (0.20, 0.965, 0.045), (0.165, 0.90, 0.03), (0.27, 0.74, 0.05), (0.40, 0.66, 0.03)], lambda z, y: 0 * z + w + 0.01, 0.03, p=2.6)
    pod = Slab([(0.62, 0.80, 0.03), (0.60, y + 0.10, 0.05), (0.40, 1.065, 0.07), (0.17, 1.045, 0.035), (0.15, 1.00, 0.02), (0.215, 0.86, 0.04), (0.42, 0.76, 0.04)], 0.245, 0.06, xc=0.45, p=2.8)
    s = Solid(union(0.045, dash, pod), (0, 0.60, 0.08), (1.02, 1.12, 0.66), 0.0125, 'white')
    s.region(name='dash', view=side, poly=rounded([(0.10, 0.60, 0), (0.10, 1.032, 0), (0.172, 1.032, 0), (0.24, 0.80, 0.02), (0.34, 0.60, 0)]), where=lambda P: P[:, 0] > -1, over=('white',))
    b.add(s)
    face = lambda x, u, o=0.0: np.array([x, 0.955 + 0.045 * u, 0.178 - 0.022 * u - o])     # up the instrument panel
    nrm = np.array([0, 0.45, -0.89])
    ch, bl, wh = Part('chrome', 0), Part('black', 0), Part('white', 0)
    for q in (ch, bl, wh):
        q.whole = True
    for x, r in ((0.45, 0.048), (0.335, 0.034), (0.565, 0.034), (0.27, 0.022), (0.63, 0.022)):
        c = np.array([x, 0.955, 0.188])
        ch.turn(c - nrm * 0.004, c + nrm, [(0, r * 0.86), (0, r), (0.011, r), (0.013, r * 0.93), (0.008, r * 0.86)], 16, 0.001)
        bl.disc(c + nrm * 0.004, nrm, r * 0.88, 14)
        a = 2.4 - 40 * r
        u = np.array([math.cos(a), math.sin(a) * 0.89, math.sin(a) * 0.45])
        v = np.cross(nrm, u)
        wh.tris(np.array([[c + nrm * 0.0055 - v * 0.002, c + nrm * 0.0055 + v * 0.002, c + nrm * 0.0055 + u * r * 0.75]]))
        wh.tris(np.array([[c + nrm * 0.0055 + v * 0.002, c + nrm * 0.0055 - v * 0.002, c + nrm * 0.0055 + u * r * 0.75]]))
    b.add(ch, bl, wh)
    # The wheel: its rim's middle at the helm's points.
    c, tl = np.array([0.45, 1.0, 0.1]), 0.61
    up, ax = np.array([0, math.cos(tl), math.sin(tl)]), np.array([0, -math.sin(tl), math.cos(tl)])
    rim = Part('leather')
    rim.whole = True
    a = np.arange(28) * 2 * math.pi / 28
    rim.tube([c + 0.17 * (np.array([1, 0, 0]) * math.cos(q) + up * math.sin(q)) for q in a], 0.0145, 8, closed=True)
    b.add(rim)
    sp = Part('satin')
    sp.whole = True
    for q in (-math.pi / 2, math.pi * 0.10, math.pi * 0.90):
        d_ = np.array([1, 0, 0]) * math.cos(q) + up * math.sin(q)
        sp.oval([c + d_ * 0.03 + ax * 0.028, c + d_ * 0.10 + ax * 0.018, c + d_ * 0.165], [0.020, 0.015, 0.011], 0.0045, 8, 3, up=tuple(-ax))
    sp.turn(c + ax * 0.045, c - ax, [(0, 0), (0, 0.045), (0.024, 0.040), (0.030, 0.025), (0.031, 0)], 14)
    b.add(sp)
    q = Part('black')
    q.whole = True
    q.rod(c + ax * 0.03, c + ax * 0.17, 0.030, 10, 0.042)
    # The throttle's box and lever by the driver's outer hand.
    q.box((0.745, 0.80, 0.06), (0.83, 0.935, 0.22), 0.014)
    q.turn((0.79, 1.062, 0.075), (0.80, 1.10, 0.06), [(0, 0), (0, 0.016), (0.02, 0.021), (0.042, 0.015), (0.046, 0)], 10)
    b.add(q)
    q = Part('chrome')
    q.whole = True
    q.rod((0.785, 0.92, 0.14), (0.79, 1.065, 0.075), 0.009, 8)
    b.add(q)
    # A plotter on the mate's side, drink holders, speakers and grab handles.
    q = Part('black', 1)
    q.whole = True
    q.box((-0.60, 0.905, 0.150), (-0.33, 1.025, 0.205), 0.012, None)
    b.add(q)
    q = Part('window', 1)
    q.whole = True
    q.box((-0.585, 0.920, 0.146), (-0.345, 1.010, 0.156), 0.003)
    b.add(q)
    # ---- the screen: curved glass in a frame, raked, with wings along the gunwales -----------------------------------------------------
    B, T = [], []
    for u in np.linspace(0, 1, 15):
        x = (float(h.sx(0.3)) - 0.075) * min(1, u / 0.86) ** 1.0 if u < 0.86 else float(h.sx(0.3)) - 0.075
        back = 0.10 * min(1, u / 0.86) ** 2.2 + 0.50 * max(0, u - 0.80) ** 1.3 * 3.2
        zb = FORE + 0.09 - back
        yb = float(deck(np.array(x), max(zb, FORE))) if zb > FORE else max(float(h.sy(zb)) + 0.004, y + 0.075 * (1 - (x / 1.0) ** 2))
        hgt = 0.315 * (1 - 0.72 * max(0, (u - 0.72) / 0.28) ** 1.4)
        B.append((x, yb - 0.004, zb))
        T.append((x * (1 - 0.055 * hgt / 0.315), yb + hgt, zb - 0.62 * hgt))
    B, T = np.array(B), np.array(T)
    gl = Part('glass')
    gl.grid(np.array([B, T]), flip=False)
    b.add(middle(gl))
    fr = Part('chrome')
    fr.tube(T, 0.011, 7, cap=True)
    fr.tube(B + [0, 0.006, 0], 0.012, 6)
    fr.rod(B[10], T[10], 0.010, 6)
    b.add(fr)
    fr = Part('chrome')
    fr.whole = True
    fr.rod(B[0], T[0], 0.010, 6)
    b.add(fr)
    # ---- the seats: moulded white shells with bolstered cushions, on turned pedestals ------------------------------------------------------
    top = 0.585
    lean = 0.14
    for part in ('cushion', 'cushionDark'):
        c_ = Part(part)
        if part == 'cushion':
            cushion(c_, mat((0.45, top - 0.085, -0.36)), 0.235, 0.235, 0.085, 13, 13, 0, bolster=0.028, e=6)
            cushion(c_, mat((0.45, 0.865, -0.585), rx=-math.pi / 2 + lean), 0.225, 0.275, 0.070, 13, 13, 0, bolster=0.032, e=6)
        else:
            cushion(c_, mat((0.45, top - 0.066, -0.36)), 0.150, 0.195, 0.082, 13, 9, 4, across=True, cut=0.008, e=8)
            cushion(c_, mat((0.45, 0.875, -0.576), rx=-math.pi / 2 + lean), 0.140, 0.215, 0.070, 13, 9, 4, across=True, cut=0.008, e=8)
        b.add(c_)
    sh = Part('white')
    shell(sh, mat((0.45, 0.855, -0.592), rx=lean), 0.235, 0.295, 0.060)
    sh.box((0.225, top - 0.125, -0.595), (0.675, top - 0.075, -0.115), 0.022)
    b.add(sh)
    pd = Part('satin')
    pd.turn((0.45, FLOOR, -0.36), (0.45, 1, -0.36), [(0, 0), (0, 0.16), (0.012, 0.155), (0.03, 0.055), (0.05, 0.042), (0.30, 0.042), (0.31, 0.11), (0.325, 0.11), (0.325, 0)], 16)
    b.add(pd)
    # The bench across the stern: a moulded base with lockers, pleated cushions, a bolster of a back.
    z0 = -2.6
    bx = min(0.93, float(h.sx(z0)) - WALL - 0.01)
    base = Part('white')
    base.box((-0.05, FLOOR - 0.01, AFT), (bx + 0.03, top - 0.10, z0 + 0.255), 0.025)
    b.add(base)
    dr = Part('gap', 0)
    for x0, x1 in ((0.06, 0.44), (0.50, 0.84)):
        P = [(x0, 0.24), (x1, 0.24), (x1, 0.42), (x0, 0.42), (x0, 0.24)]
        for (ax_, ay), (cx_, cy_) in zip(P, P[1:]):
            dr.box((min(ax_, cx_) - 0.003, min(ay, cy_) - 0.003, z0 + 0.250), (max(ax_, cx_) + 0.003, max(ay, cy_) + 0.003, z0 + 0.2565), 0)
    b.add(dr)
    for name, x0, x1, pl in (('cushion', 0.006, 0.464, 3), ('cushion', 0.468, bx, 3)):
        c_ = Part(name)
        cushion(c_, mat(((x0 + x1) / 2, top - 0.105, z0 + 0.0)), (x1 - x0) / 2, 0.27, 0.100, 11, 13, pl, e=12, cut=0.009)
        cushion(c_, mat(((x0 + x1) / 2, top + 0.125, z0 - 0.320), rx=-math.pi / 2 + 0.18), (x1 - x0) / 2, 0.150, 0.085, 11, 11, pl, e=12, cut=0.009)
        b.add(c_)
    c_ = Part('cushionDark')
    c_.whole = True
    c_.oval([(x, top + 0.300 - 0.02 * abs(x / bx) ** 4, z0 - 0.330) for x in np.linspace(-bx, bx, 15)], [0.03] + [0.055] * 13 + [0.03], [0.025] + [0.042] * 13 + [0.025], 12, 2.6)
    b.add(c_)
    # Padding along the coamings, and a pocket let into each side under it.
    c_ = Part('cushionDark')
    zz = np.linspace(-1.95, 0.05, 15)
    c_.oval([(float(h.sx(z)) - WALL - 0.012, float(h.sy(z)) - 0.095, z) for z in zz], [0.008] + [0.026] * 13 + [0.008], [0.03] + [0.058] * 13 + [0.03], 10, 3)
    b.add(c_)
    pk = Part('black', 0)
    P = [(float(h.sx(z)) - WALL + 0.0245, z) for z in np.linspace(-1.75, -0.55, 7)]
    pk.grid(np.array([[(x - 0.012 - 0.022 * (0.50 - y) / 0.15, y, z) for y in (0.35, 0.50)] for x, z in P]))
    b.add(pk)
    # The sole's planking.
    pl_ = Part('teak', 1)
    xs = np.arange(0, 0.80, 0.072)
    for x0 in xs:
        zz = [z for z in np.linspace(AFT + 0.62, 0.44, 12) if min(float(h.sx(z)) - WALL + 0.02, h.half(z, FLOOR) - 0.07) - 0.07 > x0 + 0.066]
        if len(zz) > 1:
            pl_.grid(np.array([[(x0 + 0.003, FLOOR + 0.004, z), (x0 + 0.069, FLOOR + 0.004, z)] for z in zz]), flip=False)
    b.add(pl_)
    # ---- rails, cleats, lamps' stalks, fittings -------------------------------------------------------------------------------------------
    pts = [(float(h.sx(z)) - 0.055, float(h.sy(z)) - 0.002, z) for z in (0.95, 1.45, 1.95, 2.40, 2.75, 2.98)]
    pts.append((0.0, float(h.sy(3.1)) + 0.0, 3.10))
    r = Part('chrome')
    P = np.array(pts)
    P[5][0] = 0.21
    top_ = P + [0, 0.26, 0]
    r.hose([P[0] + [0, 0, -0.06], P[0] + [0, 0.16, -0.05]] + list(top_), 0.0125, 8, 0.07)
    for i in (1, 2, 3, 4):
        r.rod(P[i], top_[i], 0.0105, 7)
        r.turn(P[i] - [0, 0.004, 0], P[i] + [0, 1, 0], [(0, 0), (0, 0.026), (0.010, 0.020), (0.014, 0.0)], 8)
    b.add(r)
    r = Part('chrome')
    for z0_, z1_ in ((-2.5, -1.75), (-1.35, -0.6)):
        q_ = [(float(h.sx(z)) - 0.075, float(h.sy(z)) + 0.002, z) for z in (z0_, z0_ + 0.05, (z0_ + z1_) / 2, z1_ - 0.05, z1_)]
        for i in (1, 2, 3):
            q_[i] = (q_[i][0], q_[i][1] + 0.055, q_[i][2])
        r.hose(q_, 0.010, 7, 0.04)
    cleat(r, (float(h.sx(-2.98)) - 0.075, float(h.sy(-2.98)) + 0.004, -2.98))
    cleat(r, (float(h.sx(0.72)) - 0.055, float(h.sy(0.72)) + 0.002, 0.72))
    r.hose([(0.50, 0.29, -3.52), (0.50, 0.42, -3.52), (0.50, 0.46, -3.40), (0.50, 0.46, -3.24)], 0.011, 7, 0.05)
    b.add(r)
    r = Part('chrome')
    r.whole = True
    yb = float(h.sy(2.752))
    r.box((-0.022, yb - 0.004, 2.715), (0.022, 1.040, 2.785), 0.006)
    r.rod((0.62, 0.77, -3.08), (0.62, 1.325, -3.08), 0.011, 8)
    # A bow eye, a roller and the anchor's shank over the stem.
    ze = float(np.interp(0.36, h.keel(np.linspace(1.5, 3.2, 300)), np.linspace(1.5, 3.2, 300)))
    r.hose([(0, 0.32, ze - 0.06), (0, 0.315, ze + 0.03), (0, 0.37, ze + 0.055), (0, 0.42, ze + 0.02)], 0.009, 7, 0.02)
    r.box((-0.035, float(h.sy(3.1)) + 0.002, 3.02), (0.035, float(h.sy(3.1)) + 0.022, 3.27), 0.006)
    b.add(r)
    lp = Part('red', 0)
    lp.box((0.006, 1.000, 2.788), (0.024, 1.036, 2.792), 0.001)
    # Drains, a bilge outlet and a vent on the hull's side.
    v_ = Part('satin', 0)
    for z, v in ((-2.2, 0.36), (-1.9, 0.36), (-0.2, 0.92)):
        x, y = h.side(z, v)
        v_.turn((float(x) - 0.004, float(y), z), (float(x) + 1, float(y), z), [(0, 0), (0, 0.024), (0.008, 0.022), (0.010, 0.012), (0.004, 0.0)], 10)
    b.add(v_)
    # ---- letters ---------------------------------------------------------------------------------------------------------------------------
    for sg in (1, -1):
        def on(x, y, sg=sg, z0=1.60, v0=0.60):
            z = z0 - sg * x
            H = float(h.sy(z)) - h.rail - float(h.chine(z)[1])
            px, py = h.side(z, v0 + y / H)
            return sg * (float(px) + 0.004), float(py), z
        b.add(letters('satin', 'LV 4471 MK', 0.085, on))
        b.add(letters('satin', 'Marlin', 0.20, lambda x, y, sg=sg: on(x, y + 0.03, sg, -1.7, 0.45)))
    b.add(letters('satin', 'MARLIN', 0.075, lambda x, y: (0.68 + x, 0.42 + y, -3.206)))
    outboard(b, -3.2, 0.62, 1.0, -0.25, text='150')
    b.hull = h
    return b
