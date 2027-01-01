"""The Beluga: a 12 m hard-top cruiser, driven from a helm in the open cockpit. A trunk cabin forward, a raked screen, a hard
top on two raked sides, sofas, a table, a sun pad over the engines and a bathing platform. Seats, wheel, lamps and waterline
are where render/boatModels.ts has them. No maker's shape."""
import math

import numpy as np

from boatkit import Boat, Curve, Hull, Part, Slab, Solid, cleat, cushion, letters, mat, middle, poly_sdf, rounded, side, step01
from decks import chair, cockpit, fenders, foredeck, guard, pane, planks, rub, share, skin, wheel

FLOOR = 0.50
AFT, FORE = -5.50, 0.95
WALL = 0.24


def build():
    b = Boat()
    h = Hull(12, 3.60, 0.75, (1.12, 1.52), math.radians(16), chine=0.87, transom=0.93, full=(2.3, 0.72), stem=1.3, rise=(0.45, 2.2, 1.0), shoulder=0.45, rail=0.085, run=(0.30, 0.91, 2.4, 0.85))
    boot = lambda z: share(h, z, 0.13)
    skin(b, h, [('antifoul', 0, boot, 3), ('white', boot, lambda z: boot(z) + 0.035, 2), ('paint', lambda z: boot(z) + 0.035, 0.84, 9), ('satin', 0.84, 0.862, 2), ('white', 0.862, 1, 3)])
    # Long windows let into the topsides, narrowing forward.
    for z0, z1, v0, v1 in ((-1.9, 0.9, 0.56, 0.76), (1.25, 3.25, 0.60, 0.76)):
        m = (v0 + v1) / 2
        s = lambda q, z0=z0, z1=z1: np.clip(min((q - z0) / 0.20, (z1 - q) / 0.75), 0, 1) ** 0.5
        b.add(h.band('chrome', np.linspace(z0, z1, 22), lambda q: m - ((v1 - v0) / 2 + 0.018) * s(q), lambda q: m + ((v1 - v0) / 2 + 0.018) * s(q), 3, 1, 0.003))
        b.add(h.band('window', np.linspace(z0 + 0.03, z1 - 0.06, 22), lambda q: m - (v1 - v0) / 2 * s(q), lambda q: m + (v1 - v0) / 2 * s(q), 3, 9, 0.006))
    # The bathing platform.
    p = Part('white')
    p.box((-0.05, 0.20, -6.86), (1.56, 0.33, -5.97), 0.04)
    b.add(p)
    t = Part('teak')
    for i in range(10):
        t.box((-0.05, 0.327, -6.82 + i * 0.081), (1.52, 0.336, -6.82 + i * 0.081 + 0.075), 0.003)
    b.add(t)
    half = cockpit(b, h, AFT, FORE, FLOOR, WALL, lip=0.0, n=22)
    planks(b, half, -3.45, FORE - 0.35, FLOOR, 0.09)
    # The sun pad over the engines, a walk past it on the right is left out: the boat is boarded over the side.
    sx0 = float(h.sx(-5.5))
    e = Part('white')
    e.box((-0.05, FLOOR - 0.01, -5.965), (sx0 - WALL + 0.03, 1.02, -4.28), 0.04)
    e.box((-0.05, FLOOR - 0.01, -4.30), (sx0 - WALL + 0.03, FLOOR + 0.30, -3.72), 0.03)
    b.add(e)
    for x0, x1 in ((0.006, 0.66), (0.668, sx0 - WALL - 0.01)):
        c = Part('cushion')
        cushion(c, mat(((x0 + x1) / 2, 1.005, -5.13)), (x1 - x0) / 2, 0.80, 0.11, 9, 15, 4, across=True, e=12)
        cushion(c, mat(((x0 + x1) / 2, FLOOR + 0.285, -3.99)), (x1 - x0) / 2, 0.27, 0.13, 9, 9, 2, e=10)
        cushion(c, mat(((x0 + x1) / 2, FLOOR + 0.58, -4.275), rx=-math.pi / 2 + 0.12), (x1 - x0) / 2, 0.20, 0.10, 9, 9, 2, e=10)
        b.add(c)
    # A sofa down the right side and its table, a wet bar on the left behind the helm.
    s = Part('white')
    s.whole = True
    s.box((-1.50, FLOOR - 0.01, -3.35), (-0.92, FLOOR + 0.30, -0.95), 0.03)
    s.box((0.98, FLOOR - 0.01, -3.30), (1.48, FLOOR + 0.86, -1.75), 0.035)
    s.box((-0.60, FLOOR + 0.66, -2.85), (0.02, FLOOR + 0.70, -1.55), 0.018)
    b.add(s)
    s = Part('satin')
    s.whole = True
    s.turn((-0.29, FLOOR, -2.2), (-0.29, 2, -2.2), [(0, 0), (0, 0.17), (0.012, 0.165), (0.03, 0.05), (0.66, 0.045), (0.66, 0)], 14)
    s.box((1.00, FLOOR + 0.855, -3.28), (1.46, FLOOR + 0.872, -1.77), 0.005)
    b.add(s)
    s = Part('black', 1)
    s.whole = True
    s.box((1.10, FLOOR + 0.868, -2.25), (1.38, FLOOR + 0.876, -1.88), 0.003)
    b.add(s)
    c, k = Part('cushion'), Part('cushion')
    c.whole = k.whole = True
    for i in range(3):
        z = -2.95 + i * 0.80
        cushion(c, mat((-1.20, FLOOR + 0.285, z), ry=0), 0.27, 0.396, 0.13, 9, 9, 2, across=True, e=10)
        cushion(k, mat((-1.455, FLOOR + 0.57, z), ry=math.pi / 2) @ mat(rx=-math.pi / 2 + 0.10), 0.396, 0.17, 0.09, 9, 9, 2, e=10)
    b.add(c, k)
    # ---- the deck forward and the trunk cabin on it ----------------------------------------------------------------------------
    T = Curve([(0.2, 1.28), (1.2, 1.24), (2.2, 1.02), (3.1, 0.66), (3.7, 0.36), (4.1, 0.2)], 0.3)
    deck = foredeck(b, h, FORE, 0.07, grip=(1.2, 5.2, lambda z: float(T(z)) + 0.05 if z < 3.9 else 0.02))
    y = float(h.sy(FORE))
    b.add(Part('white').grid(np.array([[(q * (float(h.sx(FORE)) - WALL + 0.02), FLOOR + (y + 0.05 - FLOOR) * k, FORE) for q in np.linspace(0, 1, 4)] for k in np.linspace(0, 1, 4)])))
    trunk = Slab([(0.50, 1.0, 0.05), (0.50, 1.86, 0.10), (1.55, 1.86, 0.5), (2.7, 1.74, 0.7), (3.72, 1.50, 0.2), (3.85, 1.2, 0.05)], lambda z, y_: T(z) * (1 - 0.10 * np.clip((y_ - 1.3) / 0.6, 0, 1) ** 1.4), 0.16, p=2.7, blur=0.03, step=0.02)
    s = Solid(trunk, (0, 1.18, 0.45), (1.36, 1.95, 3.9), 0.034, 'white')
    flank = lambda P: (P[:, 0] > 0.30) & (P[:, 2] < 3.4)
    w = rounded([(1.35, 1.46, 0.05), (1.45, 1.74, 0.05), (2.35, 1.69, 0.10), (3.05, 1.52, 0.03)])
    s.region_fn('black', lambda P: poly_sdf(*side(P), w) - 0.018, flank, ('white',))
    s.region_fn('window', lambda P: poly_sdf(*side(P), w), flank, ('black',))
    b.add(s)
    # A sun pad on the trunk, a hatch ahead of it.
    for x0, x1 in ((0.006, 0.52),):
        c = Part('cushion', 1)
        cushion(c, mat(((x0 + x1) / 2, 1.795, 2.22), rx=0.085), (x1 - x0) / 2, 0.62, 0.095, 9, 13, 3, across=True, e=10)
        b.add(c)
    k, g = Part('black'), Part('window')
    k.whole = g.whole = True
    for part, lo, hi, q in ((k, 0.0, 0.028, 0.24), (g, 0.012, 0.033, 0.205)):
        m = Part('')
        m.box((-q, lo, -q), (q, hi, q), 0.008)
        part.put(m, mat((0, float(deck(np.array(0.0), 4.35)) - 0.006, 4.35), rx=-0.06))
    b.add(k, g)
    # ---- the dash and the helm ----------------------------------------------------------------------------------------------------
    dw = float(h.sx(0.6)) - WALL + 0.01
    d = Slab([(0.98, 0.9, 0.03), (0.98, 1.86, 0.03), (0.60, 1.86, 0.06), (0.14, 1.60, 0.05), (0.10, 1.50, 0.03), (0.34, 1.16, 0.06), (0.42, 0.9, 0.03)], lambda z, y_: 0 * z + dw, 0.04, p=2.8)
    s = Solid(d, (0, 0.95, 0.05), (1.65, 1.92, 1.02), 0.022, 'white')
    s.region('dash', side, rounded([(0.05, 1.50, 0), (0.05, 1.62, 0), (0.145, 1.615, 0), (0.56, 1.838, 0.02), (0.62, 1.95, 0.02), (1.1, 1.95, 0), (1.1, 1.99, 0), (-0.1, 1.99, 0)]), lambda P: P[:, 0] > -1, ('white',))
    b.add(s)
    q = Part('white')
    q.box((0.30, FLOOR - 0.01, 0.52), (dw - 0.02, 1.2, 0.97), 0.03)
    b.add(q)
    q = Part('teak')
    q.whole = True
    q.box((-0.26, FLOOR + 0.10, 0.90), (0.26, 1.45, 0.944), 0.006)      # the cabin's door, between the consoles
    b.add(q)
    q = Part('black', 1)
    q.whole = True
    M = mat((0.72, 1.735, 0.355), rx=-0.50)
    for x0, x1, nm in ((-0.34, -0.01, 'black'), (0.01, 0.34, 'black')):
        m = Part('')
        m.box((x0, -0.004, -0.13), (x1, 0.022, 0.13), 0.008)
        q.put(m, M)
    b.add(q)
    q = Part('window', 1)
    q.whole = True
    for x0, x1 in ((-0.32, -0.03), (0.03, 0.32)):
        m = Part('')
        m.box((x0, 0.018, -0.11), (x1, 0.026, 0.11), 0.002)
        q.put(m, M)
    b.add(q)
    wheel(b, (0.72, 1.42, 0.06), 0.95, 0.19, 3, column=0.20)
    q = Part('chrome')
    q.whole = True
    for x in (1.10, 1.16):
        q.rod((x, 1.50, 0.17), (x, 1.68, 0.07), 0.010, 7)
        q.turn((x - 0.02, 1.69, 0.065), (x + 1, 1.69, 0.065), [(0, 0), (0, 0.018), (0.04, 0.018), (0.04, 0)], 9)
    b.add(q)
    chair(b, 0.72, 1.06, -0.72, FLOOR, 0.29, 0.62, True, d=0.27)
    chair(b, -0.55, 1.06, -0.50, FLOOR, 0.27, 0.58, True, d=0.25)
    # ---- the screen, the sides and the hard top --------------------------------------------------------------------------------------
    foot, head = [], []
    for u in np.linspace(0, 1, 13):
        x = (dw - 0.02) * math.sin(min(1, u) * math.pi / 2)
        zf = 1.32 - 0.62 * (1 - math.cos(u * math.pi / 2)) ** 1.15
        foot.append((x, 1.845 - 0.20 * step01(x, 1.05, dw), zf))
        head.append((x * 0.93, 2.60, zf - 0.86))
    foot, head = np.array(foot), np.array(head)
    b.add(middle(Part('glass').grid(np.array([foot, foot * 0.5 + head * 0.5, head]))))
    fr = Part('black')
    fr.tube(foot, 0.022, 7)
    for i in (5,):
        fr.oval([foot[i], head[i]], 0.030, 0.018, 8, 3)
    b.add(fr)
    # Raked sides from the gunwale up to the top, a pane in each.
    R = np.array([(dw + 0.01, 1.28, -0.95), (dw - 0.02, 1.62, 0.66)])
    frame = Part('white')
    gx = lambda z: float(h.sx(z)) - WALL + 0.10
    frame.oval([(foot[-1][0], foot[-1][1] - 0.1, foot[-1][2] + 0.03), (foot[-1][0] * 0.965, 2.2, foot[-1][2] - 0.44), (head[-1][0], 2.60, head[-1][2])], 0.032, 0.055, 10, 3, up=(0, 0.3, 1))
    frame.oval([(gx(-2.95), float(h.sy(-2.95)) - 0.01, -2.95), (1.47, 1.95, -2.50), (1.42, 2.56, -1.90)], [0.05, 0.045, 0.05], [0.24, 0.17, 0.21], 14, 3, up=(0, 0.5, 1))
    b.add(frame)
    b.add(pane('glass', (gx(-0.55), float(h.sy(-0.55)) + 0.02, -0.55), (dw - 0.01, 1.64, 0.62), (head[-1][0] + 0.005, 2.56, -0.22), (1.44, 2.56, -1.10), 0.004))
    c = Part('chrome', 1)
    c.tube([(gx(-0.55), float(h.sy(-0.55)) + 0.02, -0.55), (1.44, 2.56, -1.10)], 0.012, 6)
    b.add(c)
    top = Slab([(0.16, 2.575, 0.02), (-0.10, 2.665, 0.06), (-1.6, 2.70, 0.8), (-3.35, 2.655, 0.05), (-3.46, 2.60, 0.02), (-3.30, 2.565, 0.02), (-1.6, 2.58, 0.6), (-0.1, 2.56, 0.05)], lambda z, y_: 1.52 - 0.18 * np.clip((z + 0.9) / 1.1, 0, 1) ** 2, 0.045, p=2.4, step=0.01)
    s = Solid(top, (0, 2.50, -3.52), (1.58, 2.76, 0.22), 0.026, 'white')
    s.region_fn('black', lambda P: poly_sdf(P[:, 0], P[:, 2], rounded([(-0.2, -1.95, 0.08), (0.92, -1.95, 0.08), (0.92, -0.62, 0.10), (-0.2, -0.50, 0.10)])), lambda P: P[:, 1] > 2.63, ('white',))
    b.add(s)
    d = Part('white')
    d.whole = True
    d.lathe([(2.68, 0.0), (2.68, 0.11), (2.74, 0.11), (2.75, 0.27), (2.79, 0.295), (2.87, 0.29), (2.94, 0.23), (2.965, 0.11), (2.97, 0.0)], 20, (0, 0, -2.55), 1, flip=False)
    d.lathe([(2.66, 0.0), (2.66, 0.05), (3.20, 0.020), (3.22, 0.0)], 10, (0, 0, -3.05), 1, flip=False)
    d.rod((1.15, 2.64, -2.95), (1.17, 4.5, -3.35), 0.012, 6, 0.005)
    d.rod((-1.15, 2.64, -2.95), (-1.17, 4.1, -3.28), 0.012, 6, 0.005)
    b.add(d)
    # ---- rails, cleats, the anchor, fenders ---------------------------------------------------------------------------------------------
    r = Part('chrome')
    zz = (1.5, 2.3, 3.1, 3.8, 4.5, 5.1, 5.5)
    pts = [(float(h.sx(z)) - 0.075, float(h.sy(z)) - 0.004, z) for z in zz] + [(0.0, float(h.sy(5.85)) - 0.004, 5.86)]
    guard(r, pts, np.array([0.50, 0.58, 0.60, 0.62, 0.64, 0.66, 0.67, 0.67]))
    r.hose([np.array(pts[0]) + [0, 0, -0.22], np.array(pts[0]) + [0, 0.40, -0.12], np.array(pts[0]) + [0, 0.50, 0]], 0.0135, 7, 0.07)
    for z in (-5.7, -0.9, 4.9):
        cleat(r, (float(h.sx(z)) - 0.11, float(h.sy(z)) + 0.004, z), s=1.7)
    r.hose([(1.50, 0.33, -6.72), (1.50, 0.72, -6.70), (1.50, 0.80, -6.5), (1.50, 0.80, -6.06), (1.50, 0.80, -5.99)], 0.015, 7, 0.06)
    for x in (0.55, 0.20):
        r.rod((x, 0.33, -6.87), (x, -0.45, -6.93), 0.013, 6)
    for y_ in (-0.02, -0.30):
        r.rod((0.20, y_, -6.90), (0.55, y_, -6.90), 0.013, 6)
    b.add(r)
    r = Part('chrome')
    r.whole = True
    yb = float(h.sy(5.7))
    r.box((-0.06, yb + 0.004, 5.35), (0.06, yb + 0.04, 6.14), 0.01)
    r.lathe([(yb, 0.0), (yb, 0.085), (yb + 0.05, 0.08), (yb + 0.06, 0.055), (yb + 0.11, 0.055), (yb + 0.125, 0.075), (yb + 0.145, 0.07), (yb + 0.15, 0.0)], 14, (0, 0, 5.05), 1, flip=False)
    r.oval([(0, yb + 0.06, 5.55), (0, yb + 0.06, 5.95), (0, yb - 0.01, 6.16), (0, yb - 0.18, 6.20)], 0.014, 0.03, 8, 3)
    b.add(r)
    rub(b, h, 'white', r=(0.026, 0.036), drop=0.09)
    fenders(b, h, (-4.4, -1.6, 1.6))
    v_ = Part('satin', 0)
    for z, y_ in ((-5.3, 0.34), (-4.9, 0.34), (-2.6, 0.45), (3.4, 0.6)):
        x_ = h.half(z, y_)
        v_.turn((x_ - 0.006, y_, z), (x_ + 1, y_, z), [(0, 0), (0, 0.035), (0.010, 0.030), (0.012, 0.018), (0.004, 0.0)], 10)
    b.add(v_)
    b.add(letters('satin', 'BELUGA', 0.17, lambda x, y_: (0.42 - x, 0.66 + y_, -6.005)))
    b.line = [(z, h.half(z, 0.0)) for z in np.linspace(-h.L / 2, h.L / 2, 21)]
    b.hull = h
    return b
