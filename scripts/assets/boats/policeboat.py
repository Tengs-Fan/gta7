"""The Patrol Launch: an 8.4 m harbour police boat. A white hull with a blue band and a fendered collar, a wheelhouse open at
the back, two outboards, a mast with the blue lights. Seats, wheel, lamps and waterline are where render/boatModels.ts has
them. No maker's shape and no real force's livery."""
import math

import numpy as np

from boatkit import Boat, Hull, Part, Slab, Solid, cleat, letters, mat, middle, outboard, poly_sdf, rounded, side
from decks import chair, cockpit, foredeck, guard, pane, rub, share, skin, wheel

FLOOR = 0.34
AFT, FORE = -3.55, 1.35
WALL = 0.15
BACK, NOSE, EAVE, XW = -0.75, 1.42, 2.42, 1.10


def build():
    b = Boat()
    h = Hull(8.4, 2.60, 0.55, (0.86, 1.28), math.radians(20), chine=0.84, transom=0.95, full=(2.3, 0.74), stem=0.95, rise=(0.45, 2.2, 0.85), rail=0.08)
    boot = lambda z: share(h, z, 0.10)
    skin(b, h, [('black', 0, boot, 3), ('paint', boot, 0.40, 4), ('navy', 0.40, 0.72, 5), ('paint', 0.72, 1, 4)], bottom='black', stern=('paint', 0))
    cockpit(b, h, AFT, FORE, FLOOR, WALL, n=22)
    deck = foredeck(b, h, FORE, 0.06, grip=(1.9, 3.5, lambda z: 0.03))
    # A bulkhead under the foredeck's edge, the consoles inside the house.
    y = float(h.sy(FORE))
    q = Part('white')
    q.box((-0.02, FLOOR, FORE - 0.02), (h.half(FORE, FLOOR) - 0.04, 0.8, FORE + 0.03), 0.008)
    q.box((-0.02, 0.7, FORE - 0.02), (float(h.sx(FORE)) - WALL, y + 0.03, FORE + 0.03), 0.008)
    q.box((0.16, FLOOR, 0.92), (h.half(FORE, FLOOR) - 0.06, 1.22, FORE), 0.025)
    q.box((0.16, 0.72, 0.92), (XW - 0.06, 1.22, FORE), 0.025)
    b.add(q)
    d = Part('dash')
    d.put(Part('').box((0.17, -0.02, -0.17), (XW - 0.04, 0.03, 0.20), 0.015), mat((0, 1.27, 1.10), rx=-0.40))
    b.add(d)
    k = Part('window')
    for x0, x1 in ((0.20, 0.52), (0.56, 0.90)):
        k.put(Part('').box((x0, 0.028, -0.11), (x1, 0.036, 0.12), 0.003), mat((0, 1.27, 1.10), rx=-0.40))
    b.add(k)
    wheel(b, (0.52, 1.17, 0.74), 1.0, 0.18, 3, column=0.23)
    c = Part('chrome')
    c.whole = True
    for x in (0.82, 0.88):
        c.rod((x, 1.18, 0.94), (x, 1.36, 0.86), 0.009, 7)
        c.turn((x - 0.018, 1.37, 0.857), (x + 1, 1.37, 0.857), [(0, 0), (0, 0.017), (0.036, 0.017), (0.036, 0)], 9)
    b.add(c)
    chair(b, 0.52, 0.98, 0.36, FLOOR, 0.24, 0.60, False, name='cushionDark', dark='black', d=0.23)
    # ---- the house: posts, sills and panes, a raked front, a roof aft over the helm ----------------------------------------------------------
    w = Part('white')
    sill = 1.48
    # (Forward its foot rises with the hull's narrowing, so that it nowhere stands out through the topsides.)
    zs = np.linspace(BACK, NOSE, 10)
    for z0, z1 in zip(zs, zs[1:]):
        foot = next((y_ for y_ in np.arange(0.62, sill, 0.02) if h.half(z1, y_) > XW + 0.05), None) or float(h.sy(z1)) - 0.02
        w.box((XW - 0.04, min(foot, float(h.sy(z1)) - 0.02), z0 - 0.004), (XW + 0.02, sill, z1), 0.002)
    for z, e in ((BACK + 0.06, 0.06), (0.42, 0.04)):
        w.box((XW - 0.04, sill - 0.02, z - e), (XW + 0.02, EAVE, z + e), 0.014)
    w.box((XW - 0.043, 2.28, BACK - 0.003), (XW + 0.023, EAVE + 0.02, NOSE - 0.34), 0.014)
    fz = lambda y_: NOSE - 0.03 - 0.40 * (y_ - sill)
    w.box((-0.02, y - 0.05, NOSE - 0.06), (XW + 0.01, sill + 0.01, NOSE + 0.02), 0.014)
    for x0, x1 in ((XW - 0.08, XW + 0.015),):
        w.oval([((x0 + x1) / 2, sill - 0.02, fz(sill)), ((x0 + x1) / 2, EAVE, fz(EAVE))], (x1 - x0) / 2, 0.035, 8, 5, up=(0, 0, 1))
    w.oval([(-0.02, 2.33, fz(2.33)), (XW, 2.33, fz(2.33))], 0.05, 0.035, 8, 5)
    b.add(w)
    m = Part('black')
    m.whole = True
    m.oval([(0, sill, fz(sill) + 0.004), (0, 2.31, fz(2.31) + 0.004)], 0.025, 0.02, 8, 4, up=(0, 0, 1))
    b.add(m)
    b.add(pane('glass', (0.0, sill, fz(sill)), (XW - 0.07, sill, fz(sill)), (XW - 0.07, 2.30, fz(2.30)), (0.0, 2.30, fz(2.30)), 0.004))
    b.add(pane('glass', (XW - 0.01, sill, 0.45), (XW - 0.01, sill, fz(sill) - 0.05), (XW - 0.01, 2.29, fz(2.29) - 0.05), (XW - 0.01, 2.29, 0.45), 0.004))
    b.add(pane('glass', (XW - 0.01, sill, BACK + 0.11), (XW - 0.01, sill, 0.39), (XW - 0.01, 2.29, 0.39), (XW - 0.01, 2.29, BACK + 0.11), 0.004))
    roof = Slab([(NOSE - 0.22, EAVE - 0.02, 0.03), (NOSE - 0.34, EAVE + 0.07, 0.05), (0.2, EAVE + 0.11, 0.7), (-1.05, EAVE + 0.06, 0.04), (-1.12, EAVE, 0.02), (-1.04, EAVE - 0.03, 0.02), (NOSE - 0.34, EAVE - 0.035, 0.02)], lambda z, y_: 1.22 - 0.06 * np.clip((z - 0.5) / 0.6, 0, 1) ** 2, 0.035, p=2.6, step=0.01)
    b.add(Solid(roof, (0, EAVE - 0.1, -1.18), (1.28, EAVE + 0.17, NOSE - 0.12), 0.018, 'white'))
    # ---- the mast: the bar its lights stand on (boatView.ts draws them, blue and red), a radar, a searchlight, an aerial, a horn ---------------------------------------------------------------
    t = EAVE + 0.09
    p = Part('white')
    p.oval([(0.50, t - 0.02, -0.80), (0.42, t + 0.52, -0.92), (0.36, t + 0.60, -0.94), (-0.01, t + 0.60, -0.94)], 0.030, 0.045, 9, 3)
    b.add(p)
    p = Part('white')
    p.whole = True
    p.lathe([(t + 0.60, 0.0), (t + 0.60, 0.08), (t + 0.68, 0.07), (t + 0.69, 0.22), (t + 0.72, 0.235), (t + 0.79, 0.23), (t + 0.85, 0.17), (t + 0.865, 0.0)], 18, (0, 0, -0.94), 1, flip=False)
    p.rod((-0.9, t - 0.03, -0.9), (-0.93, t + 2.3, -1.15), 0.010, 6, 0.005)
    b.add(p)
    l = Part('black')
    l.box((-0.01, t + 0.01, -0.06), (0.66, t + 0.055, 0.14), 0.01)
    b.add(l)
    l = Part('satin')
    l.whole = True
    l.turn((0, t + 0.16, 0.50), (0, t + 0.16, 1), [(0, 0), (0, 0.07), (0.05, 0.095), (0.16, 0.10), (0.16, 0.085), (0.13, 0)], 16)
    l.rod((0, t, 0.56), (0, t + 0.09, 0.56), 0.02, 8)
    b.add(l)
    # ---- the working deck: a locker with a seat, a life ring, a tow post, a rail over the motors -----------------------------------------------------
    q = Part('white')
    q.box((-0.02, FLOOR, -2.05), (0.52, FLOOR + 0.42, -1.45), 0.025)
    q.box((-0.02, FLOOR, -4.16), (h.half(-4, FLOOR) - 0.06, 0.66, -3.50), 0.03)
    b.add(q)
    q = Part('cushionDark')
    q.box((-0.02, FLOOR + 0.415, -2.06), (0.53, FLOOR + 0.49, -1.44), 0.03)
    b.add(q)
    o = Part('buoy')
    o.whole = True
    o.tube([(XW + 0.055, 1.10 + 0.25 * math.sin(a), -0.28 + 0.25 * math.cos(a)) for a in np.arange(20) * 2 * math.pi / 20], 0.042, 8, closed=True)
    b.add(o)
    r = Part('satin')
    r.hose([(1.05, 0.90, -3.60), (1.02, 1.45, -3.62), (0.94, 1.52, -3.62), (-0.01, 1.52, -3.62)], 0.019, 8, 0.07)
    r.rod((0.0, 0.64, -3.62), (0.0, 1.52, -3.62), 0.019, 8)
    zz = (1.9, 2.5, 3.1, 3.55)
    pts = [(float(h.sx(z)) - 0.08, float(h.sy(z)) - 0.004, z) for z in zz] + [(0.0, float(h.sy(3.85)) - 0.004, 3.86)]
    guard(r, pts, np.array([0.40, 0.48, 0.52, 0.54, 0.55]), 0.016)
    for z in (-3.5, -1.1, 3.2):
        cleat(r, (float(h.sx(z)) - 0.075, float(h.sy(z)) + 0.004, z), s=1.5)
    b.add(r)
    rub(b, h, 'black', None, (0.055, 0.075), 0.10)
    outboard_pair(b, h)
    for sg in (1, -1):
        def on(x, y_, sg=sg, z0=0.95, v0=0.475):
            z = z0 - sg * x if sg > 0 else z0 - 1.95 + x
            H = float(h.sy(z)) - h.rail - float(h.chine(z)[1])
            px, py = h.side(z, v0 + y_ / H)
            return sg * (float(px) + 0.006), float(py), z
        b.add(letters('white', 'POLICE', 0.25, on))
    b.add(letters('navy', 'H7', 0.42, lambda x, y_: (0.32 - x, EAVE + 0.116, -0.66 + y_)))
    b.line = [(z, h.half(z, 0.0)) for z in np.linspace(-h.L / 2, h.L / 2, 21)]
    b.hull = h
    return b


def outboard_pair(b, h):
    """Two motors: one built on the middle, each of its pieces set out to the left and mirrored."""
    t = Boat()
    outboard(t, -4.22, 0.66, 0.92, -0.42, cowl='black', trim='black')
    for q in t.items:
        for d in (0.42,):
            if isinstance(q, Solid):
                b.add(Shifted(q, d))
            else:
                p = Part(q.name, q.lod)
                whole = getattr(q, 'whole', False)
                for P, N in zip(q.P, q.N):
                    p.tris(P + [d, 0, 0], N)
                    if not whole:
                        p.tris((P * [-1, 1, 1])[:, ::-1] + [d, 0, 0], (N * [-1, 1, 1])[:, ::-1])
                b.add(p)


class Shifted(Part):
    """A solid's two halves as one piece, moved left by d."""

    def __new__(cls, q, d):
        V, N, _, F, L, names = q.arrays()
        p = Part('black')
        for s in (1, -1):
            f = F if s > 0 else F[:, ::-1]
            p.tris(V[f] * [s, 1, 1] + [d, 0, 0], N[f] * [s, 1, 1])
        return p
