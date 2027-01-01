"""The Homard: a 10.4 m inshore lobster boat. A high flared bow, a wheelhouse open at the back with its helm on the left, a
long working deck with pots, a hauler on its davit, buoys and a fish box. Seats, wheel, lamps and waterline are where
render/boatModels.ts has them."""
import math

import numpy as np

from boatkit import Boat, Curve, Hull, Part, Slab, Solid, cleat, letters, mat, middle, poly_sdf, rounded, side, step01
from decks import cockpit, foredeck, guard, pane, planks, rub, share, skin, wheel

FLOOR = 0.42
AFT, FORE = -4.95, 1.75
WALL = 0.16
BACK, NOSE = -0.55, 1.95     # the wheelhouse
EAVE = 2.72


def pot(b, M, lod=9):
    """A wire lobster pot: bent hoops, slats and a net head."""
    f, s, n = Part('teak', lod), Part('rope', lod), Part('net', lod)
    for q in (f, s, n):
        q.whole = True
    w, hh, d = 0.27, 0.34, 0.46
    t = Part('')
    for z in (-d, 0, d):
        t.tube([(-w, 0.02, z), (-w, hh * 0.55, z), (-w * 0.6, hh * 0.92, z), (0, hh, z), (w * 0.6, hh * 0.92, z), (w, hh * 0.55, z), (w, 0.02, z)], 0.014, 5)
    for x, y in ((-w, 0.03), (w, 0.03), (0, 0.02), (-w, 0.19), (w, 0.19), (-w * 0.72, 0.28), (w * 0.72, 0.28), (-0.06, hh), (0.06, hh)):
        t.box((x - 0.018, y - 0.008, -d - 0.02), (x + 0.018, y + 0.008, d + 0.02), 0)
    f.put(t, M)
    t = Part('')
    for z, sg in ((-d + 0.02, -1), (d - 0.02, 1)):
        P = [(-w, 0.03, z), (w, 0.03, z), (w, hh * 0.55, z), (w * 0.6, hh * 0.9, z), (-w * 0.6, hh * 0.9, z), (-w, hh * 0.55, z)]
        for i in range(1, 5):
            tri = np.array([P[0], P[i], P[i + 1]])
            t.tris(np.array([tri, tri[::-1] + [0, 0, -sg * 0.004]]) if sg > 0 else np.array([tri[::-1], tri + [0, 0, 0.004]]))
    n.put(t, M)
    b.add(f, n)


def build():
    b = Boat()
    h = Hull(10.4, 3.40, 0.85, (0.86, 1.86), math.radians(15), chine=0.84, transom=0.88, full=(2.2, 0.78), stem=1.2, rise=(0.42, 2.0, 1.15), shoulder=0.42, rail=0.09, run=(0.28, 0.91, 2.3, 0.85))
    boot = lambda z: share(h, z, 0.12)
    skin(b, h, [('red', 0, boot, 3), ('white', boot, lambda z: boot(z) + 0.05, 2), ('paint', lambda z: boot(z) + 0.05, 0.85, 9), ('white', 0.85, 1, 3)], bottom='red')
    half = cockpit(b, h, AFT, FORE, FLOOR, WALL, n=26)
    planks(b, half, AFT + 0.1, FORE - 0.1, FLOOR, 0.14, n=40)
    deck = foredeck(b, h, FORE, 0.08, grip=(2.4, 4.3, lambda z: max(0.05, 1.10 - 0.55 * max(0, z - 2.0))))
    # A raised trunk ahead of the wheelhouse.
    T = Curve([(1.6, 1.12), (2.3, 1.05), (3.0, 0.74), (3.6, 0.42), (3.9, 0.3)], 0.3)
    y0 = float(h.sy(FORE))
    t = Slab([(1.6, 1.05, 0.04), (1.6, 1.84, 0.08), (2.6, 1.84, 0.4), (3.50, 1.78, 0.12), (3.60, 1.3, 0.05)], lambda z, y: T(z), 0.10, p=3, blur=0.02, step=0.02)
    s = Solid(t, (0, 1.2, 1.55), (1.2, 1.92, 3.66), 0.034, 'white')
    for zc in (2.25, 2.95):
        w = rounded([(zc - 0.2, 1.52, 0.09), (zc + 0.2, 1.52, 0.09), (zc + 0.2, 1.71, 0.09), (zc - 0.2, 1.71, 0.09)])
        s.region_fn('satin', lambda P, w=w: poly_sdf(*side(P), w) - 0.02, lambda P: P[:, 0] > 0.3, ('white',))
        s.region_fn('window', lambda P, w=w: poly_sdf(*side(P), w), lambda P: P[:, 0] > 0.3, ('satin',))
    b.add(s)
    # ---- the wheelhouse: two sides with a window and an opening each, a raked front of three panes, a roof that runs aft ------------------
    gx = lambda z: float(h.sx(z)) - WALL + 0.02
    xw = 1.42
    wh = Part('white')
    gl = Part('glass')
    # (Each side is built of posts and panels, so one sees through it.)
    sill = 1.72
    low = lambda z: float(h.sy(z)) - 0.05
    b.add(pane('white', (xw - 0.015, low(BACK), BACK + 0.01), (xw - 0.015, low(NOSE), NOSE - 0.01), (xw - 0.015, sill, NOSE - 0.01), (xw - 0.015, sill, BACK + 0.01), 0.033))
    wh.box((xw - 0.053, sill - 0.03, BACK), (xw + 0.026, sill + 0.012, NOSE - 0.02), 0.012)
    for z, d, y in ((BACK + 0.07, 0.07, low(BACK + 0.14)), (0.72, 0.045, sill - 0.02), (NOSE - 0.10, 0.07, sill - 0.02)):
        wh.box((xw - 0.05, y, z - d), (xw + 0.02, EAVE, z + d), 0.016)
    wh.box((xw - 0.053, 2.52, BACK - 0.003), (xw + 0.023, EAVE + 0.02, NOSE - 0.02), 0.016)
    gl2 = pane('glass', (xw - 0.014, sill, 0.765), (xw - 0.014, sill, NOSE - 0.17), (xw - 0.014, 2.53, NOSE - 0.17), (xw - 0.014, 2.53, 0.765), 0.004)
    b.add(gl2)
    # The front, raked forward at the top as on the coast's boats.
    fz = lambda y: NOSE - 0.03 + 0.16 * (y - sill)
    wh.box((-0.05, float(h.sy(NOSE)) - 0.03, NOSE - 0.06), (xw + 0.01, sill + 0.02, NOSE + 0.02), 0.016)
    for x0, x1 in ((0.385, 0.455), (xw - 0.09, xw + 0.015)):
        wh.oval([((x0 + x1) / 2, sill - 0.02, fz(sill)), ((x0 + x1) / 2, EAVE, fz(EAVE))], (x1 - x0) / 2, 0.035, 8, 5, up=(0, 0, 1))
    wh.oval([(-0.02, 2.57, fz(2.57)), (xw, 2.57, fz(2.57))], 0.035, 0.06, 8, 5)
    b.add(wh)
    b.add(pane('glass', (0.0, sill, fz(sill)), (0.39, sill, fz(sill)), (0.39, 2.54, fz(2.54)), (0.0, 2.54, fz(2.54)), 0.004))
    b.add(pane('glass', (0.45, sill, fz(sill)), (xw - 0.085, sill, fz(sill)), (xw - 0.085, 2.54, fz(2.54)), (0.45, 2.54, fz(2.54)), 0.004))
    roof = Slab([(NOSE + 0.34, EAVE - 0.01, 0.03), (NOSE + 0.24, EAVE + 0.10, 0.05), (0.6, EAVE + 0.15, 0.8), (-1.72, EAVE + 0.08, 0.04), (-1.80, EAVE, 0.02), (-1.70, EAVE - 0.035, 0.02), (NOSE + 0.2, EAVE - 0.035, 0.02)], lambda z, y: 1.64 - 0.10 * np.clip((z - 1.4) / 0.9, 0, 1) ** 2, 0.04, p=2.6, step=0.01)
    b.add(Solid(roof, (0, EAVE - 0.1, -1.86), (1.70, EAVE + 0.2, NOSE + 0.42), 0.02, 'white'))
    p = Part('satin')
    p.rod((1.56, float(h.sy(-1.6)) - 0.02, -1.62), (1.50, EAVE - 0.02, -1.60), 0.028, 9)
    b.add(p)
    # ---- inside: the dash right across, the helm at its left end, a door down to the cuddy, a seat's locker, a chart, two screens --------
    d = Part('white')
    d.box((0.30, FLOOR, 1.52), (h.half(NOSE, FLOOR) - 0.06, 1.22, NOSE - 0.05), 0.02)
    d.box((0.24, FLOOR - 0.02, FORE - 0.03), (h.half(FORE, FLOOR) - 0.05, 0.90, FORE), 0.004)
    d.box((0.24, 0.86, FORE - 0.03), (h.half(FORE, 0.86) - 0.04, 1.30, FORE), 0.004)
    d.box((0.30, 1.04, 1.52), (min(xw, float(h.sx(NOSE))) - 0.08, 1.22, NOSE - 0.05), 0.02)
    b.add(d)
    d = Part('teak')
    d.box((-0.02, 1.20, 1.42), (xw - 0.045, 1.255, NOSE - 0.05), 0.012)
    b.add(d)
    k = Part('black')
    k.whole = True
    k.box((-0.26, FLOOR + 0.05, 1.56), (0.26, 1.19, 1.60), 0.004)
    k.box((-1.05, 1.27, 1.56), (-0.62, 1.58, 1.64), 0.015)
    k.box((-0.50, 1.27, 1.56), (-0.10, 1.54, 1.64), 0.015)
    k.box((0.10, 2.40, 1.55), (0.46, 2.53, 1.80), 0.015)
    b.add(k)
    k = Part('window')
    k.whole = True
    k.box((-1.03, 1.29, 1.552), (-0.64, 1.56, 1.57), 0.003)
    k.box((-0.48, 1.29, 1.552), (-0.12, 1.52, 1.57), 0.003)
    b.add(k)
    wheel(b, (0.72, 1.40, 1.26), 1.12, 0.24, 6, rim='teak', column=0.20)
    q = Part('chrome')
    q.whole = True
    for x in (1.10, 1.16):
        q.rod((x, 1.25, 1.52), (x, 1.43, 1.44), 0.010, 7)
        q.turn((x - 0.02, 1.44, 1.437), (x + 1, 1.44, 1.437), [(0, 0), (0, 0.018), (0.04, 0.018), (0.04, 0)], 9)
    b.add(q)
    s = Part('white')
    s.whole = True
    s.box((-xw + 0.05, FLOOR, -0.45), (-0.80, FLOOR + 0.48, 0.55), 0.02)
    b.add(s)
    s = Part('cushionDark')
    s.whole = True
    s.box((-xw + 0.06, FLOOR + 0.475, -0.43), (-0.79, FLOOR + 0.56, 0.53), 0.035)
    b.add(s)
    # ---- the working deck --------------------------------------------------------------------------------------------------------------------
    eng = Part('white')
    eng.box((-0.05, FLOOR - 0.01, -2.35), (0.42, FLOOR + 0.16, -1.25), 0.03)
    b.add(eng)
    # Pots stacked along the right side and across the stern, two and three high.
    at = [(-1.16, 0, -2.45, 0.02), (-1.17, 0, -3.48, -0.03), (-1.14, 1, -2.52, 0.05), (-1.16, 1, -3.44, 0.0), (-1.13, 2, -2.98, -0.04), (-0.50, 0, -4.42, math.pi / 2 + 0.03), (0.52, 0, -4.44, math.pi / 2 - 0.04), (-0.05, 1, -4.43, math.pi / 2 + 0.05)]
    for i, (x, l, z, a) in enumerate(at):
        pot(b, mat((x, FLOOR + 0.005 + l * 0.365, z), ry=a))
    # Buoys on a line along the rail, a fish box, a barrel of bait, coils.
    bu = Part('buoy')
    w = Part('white')
    for q in (bu, w):
        q.whole = True
    for x, y, z, rx, rz in ((1.16, FLOOR + 0.16, -3.1, 1.2, 0.3), (1.02, FLOOR + 0.15, -3.45, 1.5, -0.5), (1.18, FLOOR + 0.15, -3.75, 1.35, 0.9), (1.10, FLOOR + 0.36, -3.38, 1.4, 0.1)):
        M = mat((x, y, z), rx=rx, rz=rz)
        t = Part('')
        t.lathe([(-0.20, 0.0), (-0.20, 0.05), (-0.12, 0.115), (0.02, 0.12), (0.02, 0.0)], 12, (0, 0, 0), 1, flip=False)
        bu.put(t, M)
        t = Part('')
        t.lathe([(0.02, 0.0), (0.02, 0.12), (0.14, 0.10), (0.20, 0.03), (0.34, 0.016), (0.34, 0.0)], 12, (0, 0, 0), 1, flip=False)
        w.put(t, M)
    b.add(bu, w)
    bx = Part('plastic')
    bx.whole = True
    bx.box((0.70, FLOOR, -2.75), (1.28, FLOOR + 0.42, -1.92), 0.02)
    b.add(bx)
    bx = Part('navy')
    bx.whole = True
    bx.box((0.67, FLOOR + 0.40, -2.78), (1.31, FLOOR + 0.48, -1.89), 0.02)
    bx.lathe([(FLOOR, 0.0), (FLOOR, 0.25), (FLOOR + 0.05, 0.275), (FLOOR + 0.3, 0.29), (FLOOR + 0.55, 0.275), (FLOOR + 0.62, 0.25), (FLOOR + 0.62, 0.225), (FLOOR + 0.52, 0.22), (FLOOR + 0.52, 0.0)], 18, (-0.38, 0, -3.35), 1, flip=False)
    b.add(bx)
    rp = Part('rope', 1)
    rp.whole = True
    for k_ in range(3):
        rp.tube([(0.35 + (0.20 - 0.03 * k_) * math.cos(a), FLOOR + 0.022 + 0.028 * k_, -3.45 + (0.20 - 0.03 * k_) * math.sin(a)) for a in np.arange(18) * 2 * math.pi / 18], 0.016, 5, closed=True)
    b.add(rp)
    # The hauler: a davit, its block and the plates it winds the line between.
    hx = -float(h.sx(-0.95)) + 0.16
    hh = Part('satin')
    hh.whole = True
    hh.hose([(hx, float(h.sy(-0.95)) - 0.05, -0.98), (hx, 1.9, -0.98), (hx - 0.03, 2.12, -0.98), (hx - 0.22, 2.24, -0.98), (hx - 0.48, 2.22, -0.98)], 0.034, 9, 0.08)
    hh.turn((hx + 0.05, 1.28, -0.98), (hx + 1, 1.28, -0.98), [(0, 0), (0, 0.17), (0.02, 0.17), (0.045, 0.10), (0.07, 0.17), (0.09, 0.17), (0.09, 0)], 18)
    hh.turn((hx - 0.50, 2.12, -1.01), (hx - 0.50, 2.12, 0), [(0, 0), (0, 0.075), (0.015, 0.075), (0.03, 0.05), (0.045, 0.075), (0.06, 0.075), (0.06, 0)], 14)
    b.add(hh)
    # ---- on the roof: the radar, the mast with its lights, the exhaust, a horn, a life ring ---------------------------------------------------
    r = Part('white')
    r.whole = True
    y = EAVE + 0.13
    r.rod((0, y - 0.02, 0.25), (0, y + 1.55, 0.18), 0.032, 9, 0.022)
    r.rod((-0.42, y + 1.05, 0.20), (0.42, y + 1.05, 0.20), 0.016, 7)
    r.lathe([(y, 0.0), (y, 0.08), (y + 0.12, 0.07), (y + 0.13, 0.27), (y + 0.17, 0.295), (y + 0.26, 0.29), (y + 0.33, 0.22), (y + 0.35, 0.0)], 18, (0.62, 0, 0.75), 1, flip=False)
    r.rod((-0.9, y - 0.06, 0.1), (-0.92, y + 2.6, -0.1), 0.011, 6, 0.005)
    b.add(r)
    e = Part('black')
    e.whole = True
    e.rod((-1.0, y - 0.1, 1.15), (-1.0, y + 0.85, 1.10), 0.055, 12)
    e.hose([(-1.0, y + 0.82, 1.10), (-1.0, y + 0.95, 1.07), (-1.0, y + 1.0, 0.95)], 0.05, 10, 0.03)
    b.add(e)
    o = Part('buoy')
    o.whole = True
    o.tube([(xw + 0.055, 1.44 + 0.25 * math.sin(a), 0.1 + 0.25 * math.cos(a)) for a in np.arange(20) * 2 * math.pi / 20], 0.045, 8, closed=True)
    b.add(o)
    # ---- rails, cleats, the anchor, tyres for fenders, the name -------------------------------------------------------------------------------
    r = Part('satin')
    zz = (2.3, 3.0, 3.7, 4.3, 4.75)
    pts = [(float(h.sx(z)) - 0.09, float(h.sy(z)) - 0.004, z) for z in zz] + [(0.0, float(h.sy(5.05)) - 0.004, 5.06)]
    guard(r, pts, np.array([0.42, 0.50, 0.54, 0.57, 0.60, 0.60]), 0.018)
    for z in (-4.7, -1.1, 4.2):
        cleat(r, (float(h.sx(z)) - 0.09, float(h.sy(z)) + 0.004, z), s=1.9)
    b.add(r)
    a = Part('black')
    a.whole = True
    ya = float(h.sy(4.9))
    a.box((-0.05, ya + 0.02, 4.35), (0.05, ya + 0.07, 5.28), 0.012)
    a.oval([(-0.3, ya - 0.28, 5.28), (0.0, ya - 0.40, 5.20), (0.3, ya - 0.28, 5.28)], [0.02, 0.035, 0.02], [0.05, 0.035, 0.05], 8, 3)
    a.rod((0, ya + 0.04, 5.26), (0, ya - 0.38, 5.22), 0.022, 7)
    b.add(a)
    ty = Part('rubber')
    for z in (-3.3, -1.0, 1.4):
        x = h.half(z, 0.42) + 0.085
        ty.tube([(x, 0.44 + 0.21 * math.sin(a_), z + 0.21 * math.cos(a_)) for a_ in np.arange(18) * 2 * math.pi / 18], 0.075, 8, closed=True)
    b.add(ty)
    rub(b, h, 'black', None, (0.03, 0.045), 0.09)
    for sg in (1, -1):
        def on(x, y, sg=sg, z0=3.7, v0=0.60):
            z = z0 - sg * x if sg > 0 else z0 - 1.35 + x
            H = float(h.sy(z)) - h.rail - float(h.chine(z)[1])
            px, py = h.side(z, v0 + y / H)
            return sg * (float(px) + 0.005), float(py), z
        b.add(letters('white', 'HOMARD', 0.24, on))
    b.add(letters('white', 'HOMARD', 0.17, lambda x, y: (0.42 - x, 0.50 + y, -5.205)))
    b.add(letters('white', 'CEDAR HARBOUR', 0.09, lambda x, y: (0.44 - x, 0.34 + y, -5.205)))
    b.line = [(z, h.half(z, 0.0)) for z in np.linspace(-h.L / 2, h.L / 2, 21)]
    b.hull = h
    return b
