"""The police helicopter: a light single-engined machine on skids, its cabin an egg of glass, the engine's cowling on its
roof, a tapering boom with a stabiliser and fins. Built on the bikes' kit (../bikes/bikekit.py).

Frame: the game's place for a helicopter is the origin (its cabin's middle), +x its left, +y up, +z forward, metres. The main
rotor turns about +y at HUB, the tail rotor about +x at TAIL. No maker's shape: an invented type.
"""
import math
import os
import sys

import numpy as np

sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../bikes'))
from bikekit import Curve, Part, Slab, Solid, both, capsule, front, poly_sdf, rounded, side, smooth_line, step01, union  # noqa: E402

HUB = (0.0, 1.62, 0.0)
TAIL = (0.30, 0.92, -6.62)
SKID = -1.42
R = 5.35


class Heli:
    def __init__(self):
        self.items = []

    def add(self, *things, group='body'):
        for t in things:
            t.group = group
            self.items.append(t)

    def place(self, group):
        M = np.eye(4)
        if group != 'body':
            M[:3, 3] = HUB if group == 'rotor' else TAIL
        return M


def wing(p, root, tip, c0, c1, t0, t1, n=9, m=2, up=(0, 1, 0), twist=0.0, sweep=0.0):
    """An aerofoil from root to tip: chords along -z (or as `sweep` moves the tip), thickness along `up`."""
    root, tip, up = (np.array(q, float) for q in (root, tip, up))
    rings = []
    for k in np.linspace(0, 1, m):
        c, t = c0 + (c1 - c0) * k, t0 + (t1 - t0) * k
        o = root + (tip - root) * k + np.array([0, 0, -sweep * k])
        a = twist * k
        xs = (1 - np.cos(np.linspace(0, math.pi, n))) / 2
        h = 2.6 * t * (0.2969 * np.sqrt(xs) - 0.126 * xs - 0.3516 * xs ** 2 + 0.2843 * xs ** 3 - 0.1036 * xs ** 4) / 0.26
        loop = [(x, y) for x, y in zip(xs, h)] + [(x, -y) for x, y in zip(xs[::-1][1:-1], h[::-1][1:-1])]
        fwd = np.array([0, 0, 1.0])
        rings.append([o + (0.3 - x) * c * (fwd * math.cos(a) + up * math.sin(a)) + up * y * math.cos(a) for x, y in loop])
    G = np.array(rings)
    d = tip - root
    # (Outward whichever way the wing runs.)
    if np.dot(np.cross(up, np.array([0, 0, 1.0])), d) > 0:
        G = G[:, ::-1]
    return p.loft(G)


def build():
    b = Heli()
    # ---- fuselage, cowling and boom -------------------------------------------------------------------------------------
    wide = Curve([(-2.6, 0.24), (-1.9, 0.46), (-1.2, 0.84), (-0.5, 1.03), (0.4, 1.09), (1.2, 1.06), (1.9, 0.92), (2.5, 0.66), (2.9, 0.40), (3.2, 0.24)], 0.25)
    cabin = Slab([(3.02, -0.30, 0.30), (2.72, 0.12, 0.6), (2.02, 0.80, 0.6), (1.25, 1.10, 0.5), (-0.30, 1.12, 0.4), (-1.75, 0.86, 0.5), (-2.55, 0.66, 0.1), (-2.55, 0.22, 0.1), (-1.75, -0.12, 0.6), (-0.95, -0.80, 0.5), (0.2, -0.90, 0.6), (1.9, -0.86, 0.6), (2.75, -0.66, 0.35)],
                 lambda z, y: wide(z) * (1 - 0.16 * np.clip((y - 0.25) / 0.85, 0, 1) ** 1.7 - 0.13 * np.clip((-0.2 - y) / 0.7, 0, 1) ** 2), 0.62, p=2.5, blur=0.03, step=0.02)
    cowl = Slab([(0.85, 0.95, 0.1), (0.62, 1.25, 0.2), (0.10, 1.40, 0.3), (-0.75, 1.40, 0.4), (-1.85, 1.14, 0.4), (-2.45, 0.80, 0.2), (-2.3, 0.55, 0.1), (0.7, 0.75, 0.1)],
                lambda z, y: 0.50 - 0.20 * np.clip((-z - 1.0) / 1.4, 0, 1), 0.26, p=2.4, blur=0.02, step=0.02)
    boom = capsule((0, 0.46, -2.0), (0, 0.66, -6.75), 0.235, 0.115)
    s = Solid(union(0.10, union(0.30, cabin, boom), cowl), (0, -1.0, -7.0), (1.2, 1.5, 3.2), 0.030)

    def outline(name, view, pts, where, over, grow=0.0):
        poly = rounded(pts)
        s.region_fn(name, lambda P: poly_sdf(*view(P), poly) - grow, where, over)
    flank = lambda P: P[:, 0] > 0.45
    # The paint: navy, with a white band along the flanks that narrows on to the boom.
    outline('white', side, [(2.86, -0.40, 0.05), (2.55, -0.20, 0.3), (1.6, -0.14, 0.5), (-1.3, -0.02, 0.6), (-2.6, 0.40, 0.5), (-6.4, 0.60, 0.1), (-6.4, 0.68, 0.1), (-2.6, 0.56, 0.6), (-1.3, 0.20, 0.6), (-1.0, -0.40, 0.4), (1.6, -0.46, 0.5), (2.6, -0.52, 0.1)][::1], lambda P: P[:, 0] > 0.02, ('paint',))
    # Glass in black frames: two doors a side, the screens either side of a post, chin and roof windows.
    for pts in ([(1.86, -0.10, 0.10), (1.60, 0.62, 0.16), (1.34, 0.86, 0.12), (0.72, 0.88, 0.10), (0.72, -0.10, 0.10)], [(0.58, -0.10, 0.10), (0.58, 0.88, 0.10), (-0.42, 0.86, 0.22), (-0.82, 0.42, 0.24), (-0.74, -0.06, 0.12)]):
        outline('black', side, pts, flank, ('paint', 'white'), 0.028)
        outline('glass', side, pts, flank, ('black',))
    screen = lambda P, m: np.maximum.reduce([0.035 + m - P[:, 0], -(P[:, 2] - (2.09 + m - 0.36 * (P[:, 1] + 0.1))) * 0.9, -0.27 + m - P[:, 1], P[:, 1] - 0.90 + m])
    ahead = lambda P: P[:, 2] > 1.2
    s.region_fn('black', lambda P: screen(P, -0.03), ahead, ('paint', 'white'))
    s.region_fn('glass', lambda P: screen(P, 0.0), ahead, ('black',))
    chin = [(0.10, -0.40, 0.05), (0.62, -0.40, 0.10), (0.56, -0.66, 0.12), (0.12, -0.70, 0.05)]
    outline('black', front, chin, lambda P: P[:, 2] > 1.9, ('paint', 'white'), 0.022)
    outline('glass', front, chin, lambda P: P[:, 2] > 1.9, ('black',))
    # Shut lines: the doors, the baggage hatch, the cowling's panels.
    for line in ([(1.98, -0.16), (1.70, 0.66), (1.40, 0.95)], [(0.65, -0.60), (0.65, 0.95)], [(-0.92, -0.10), (-0.95, 0.45), (-0.50, 0.95)], [(1.92, -0.12), (1.80, -0.52), (1.60, -0.60)], [(1.60, -0.60), (-0.62, -0.60)], [(-0.62, -0.60), (-0.92, -0.10)], [(1.40, 0.95), (-0.50, 0.95)],
                 [(-1.10, 0.02), (-1.10, 0.52)], [(-1.75, 0.18), (-1.75, 0.52)], [(-1.10, 0.52), (-1.75, 0.52)], [(-1.10, 0.02), (-1.75, 0.18)]):
        s.stroke(side, smooth_line(line) if len(line) > 2 else np.array(line, float), 0.010, lambda P: P[:, 0] > 0.16, over=('paint', 'white'))
    for z in (0.22, -0.62, -1.5):
        s.stroke(side, np.array([(z, 1.02), (z, 1.45)]), 0.009, lambda P: P[:, 1] > 0.98, over=('paint',))
    # The engine's intake in the cowling's shoulder.
    intake = [(0.50, 1.10, 0.05), (0.42, 1.30, 0.07), (0.02, 1.32, 0.05), (0.02, 1.10, 0.05)]
    outline('mesh', side, intake, lambda P: (P[:, 0] > 0.2) & (P[:, 1] > 1.0), ('paint', 'gap'))
    b.add(s)
    b.add(s.sunk(('mesh',), 0.05, 'black'))
    # ---- the engine's pipe ------------------------------------------------------------------------------------------------
    e = Part('titan')
    e.whole = True
    e.oval([(0, 1.12, -1.75), (0, 1.17, -2.15), (0, 1.25, -2.42)], [0.17, 0.17, 0.19], [0.13, 0.13, 0.14], 18, cap=False)
    e.oval([(0, 1.25, -2.42), (0, 1.242, -2.37), (0, 1.16, -2.1)], [0.175, 0.165, 0.15], [0.125, 0.115, 0.10], 18, cap=False)
    k = Part('black')
    k.whole = True
    k.disc((0, 1.17, -2.14), (0, 0.25, -1), 0.155, 14)
    b.add(e, k)
    # ---- skids: tubes turned up at the toe, two arched legs with fairings, steps --------------------------------------------
    k = Part('plastic')
    k.hose([(1.02, SKID + 0.32, 2.42), (1.02, SKID + 0.12, 2.22), (1.02, SKID + 0.045, 1.9), (1.02, SKID + 0.045, 0.0), (1.02, SKID + 0.045, -1.55)], 0.045, 9, 0.16)
    for z in (1.10, -0.80):
        k.oval(smooth_line([(0.0, -0.80, z), (0.45, -0.86, z), (0.84, -1.06, z), (1.02, SKID + 0.06, z)], 0.12), 0.055, 0.032, 10, up=(0, 0, 1))
    k.box((0.80, -1.075, 0.50), (1.16, -1.045, 1.02), 0.006)
    k.rod((0.98, -1.06, 0.62), (1.02, SKID + 0.05, 0.62), 0.016, 6)
    k.rod((0.98, -1.06, 0.92), (1.02, SKID + 0.05, 0.92), 0.016, 6)
    b.add(k)
    # ---- the tail: stabiliser with end plates, a fin above and one below with its guard, the gearbox ----------------------
    t = Part('paint')
    wing(t, (0.10, 0.60, -5.02), (1.18, 0.60, -5.02), 0.50, 0.42, 0.030, 0.024)
    wing(t, (1.18, 0.30, -5.00), (1.18, 0.98, -5.14), 0.56, 0.40, 0.022, 0.018, up=(1, 0, 0))
    b.add(t)
    f = Part('paint')
    f.whole = True
    wing(f, (0, 0.62, -6.30), (0, 1.86, -7.02), 0.86, 0.46, 0.055, 0.032, 11, up=(1, 0, 0))
    wing(f, (0, 0.60, -6.30), (0, -0.16, -6.72), 0.80, 0.42, 0.050, 0.030, 11, up=(-1, 0, 0))
    b.add(f)
    g = Part('satin')
    g.whole = True
    g.hose([(0, -0.10, -6.60), (0, -0.30, -6.72), (0, -0.36, -7.0)], 0.018, 6, 0.1)
    g.turn((0.04, TAIL[1], TAIL[2]), (0.24, TAIL[1], TAIL[2]), [(0, 0), (0, 0.10), (0.16, 0.085), (0.20, 0.045), (0.20, 0)], 12)
    b.add(g)
    # ---- on the hull: the searchlight and the camera ball under the nose, aerials, wipers, handles, lamps --------------
    ball = Part('black')
    ball.whole = True
    c = (0.0, -1.10, 2.05)
    ball.lathe([(-0.94, 0.09), (-1.00, 0.12), (-1.02, 0.165), (-1.10, 0.185), (-1.18, 0.165), (-1.25, 0.10), (-1.285, 0.0)], 16, (0, 0, c[2]), 1, flip=False)
    ball.box((-0.10, -0.98, 1.92), (0.10, -0.82, 2.18), 0.02)
    b.add(ball)
    eye = Part('glass')
    eye.whole = True
    eye.disc((0.05, -1.10, 2.236), (0.1, 0, 1), 0.060, 12)
    eye.disc((-0.08, -1.10, 2.224), (-0.2, 0, 1), 0.035, 10)
    b.add(eye)
    lamp = Part('black')
    lamp.whole = True
    lamp.turn((0, -1.03, -0.16), (0, -1.05, 0.30), [(0, 0), (0, 0.11), (0.30, 0.165), (0.44, 0.17), (0.44, 0.15), (0.41, 0.0)], 16)
    lamp.box((-0.05, -0.96, -0.02), (0.05, -0.80, 0.14), 0.012)
    b.add(lamp)
    a = Part('plastic')
    a.whole = True
    wing(a, (0, 1.36, -1.10), (0, 1.62, -1.22), 0.16, 0.09, 0.010, 0.007, 7, up=(1, 0, 0))
    wing(a, (0, -0.86, 0.95), (0, -1.10, 0.85), 0.18, 0.10, 0.010, 0.007, 7, up=(-1, 0, 0))
    a.hose([(0, 0.66, -3.4), (0, 0.96, -3.55), (0, 1.02, -4.4)], 0.008, 5, 0.12)
    b.add(a)
    h = Part('satin')
    for z, y in ((0.86, -0.150), (-0.62, -0.150)):
        x = float(s_at(cabin, y, z))
        h.box((x - 0.01, y - 0.018, z - 0.08), (x + 0.022, y + 0.018, z + 0.08), 0.006)
    b.add(h)
    # The word on the white band, read from either side.
    w = Part('livery')
    w.whole = True
    z0, z1, y0, y1 = -0.02, 1.42, -0.415, -0.175
    Z, Y = np.linspace(z1, z0, 15), np.linspace(y0, y1, 5)
    G = np.array([[(float(s_at(cabin, y, z)) + 0.006, y, z) for y in Y] for z in Z])
    UV = np.array([[(i / 14, j / 4) for j in range(5)] for i in range(15)])
    w.grid(G, uv=UV)
    w.grid((G * [-1, 1, 1])[::-1], uv=UV)
    b.add(w)
    for name, at, r in (('red', (1.20, 0.60, -4.86), 0.030), ('green', (-1.20, 0.60, -4.86), 0.030), ('beacon', (0, 1.90, -7.16), 0.042), ('beacon', (0, -0.92, 0.55), 0.045), ('tailLight', (0, 0.66, -6.88), 0.035)):
        q = Part(name)
        q.whole = True
        q.lathe([(-r, 0.0001), (-0.6 * r, 0.8 * r), (0, r), (0.6 * r, 0.8 * r), (r, 0.0001)], 8, at, 1)
        b.add(q)
    # ---- the main rotor: a mast, the swash plate and its rods, a head of three arms, three blades ------------------------
    m = Part('satin')
    m.whole = True
    m.lathe([(-0.32, 0.0), (-0.32, 0.075), (-0.16, 0.07), (-0.16, 0.17), (-0.115, 0.17), (-0.115, 0.06), (0.05, 0.06), (0.05, 0.12), (0.085, 0.11), (0.10, 0.0)], 14, (0, 0, 0), 1)
    d = Part('black')
    d.whole = True
    tip = Part('white')
    tip.whole = True
    for n in range(3):
        t = n * 2 * math.pi / 3
        # A blade along +x, turned into place.
        c_, s_ = math.cos(t), math.sin(t)
        M = np.array([[c_, 0, s_, 0], [0, 1, 0, 0], [-s_, 0, c_, 0], [0, 0, 0, 1.0]])
        arm = Part('')
        arm.oval([(0.05, 0.02, 0), (0.35, 0.025, 0), (0.62, 0.035, 0)], [0.10, 0.075, 0.065], [0.035, 0.028, 0.022], 10, up=(0, 1, 0))
        arm.rod((0.24, -0.13, 0.12), (0.30, 0.02, 0.12), 0.012, 6)
        m.put(arm, M)
        # (Coned up by its lift, and washed out to the tip.)
        for x0, x1, part in ((0.55, 0.82 * R + 0.55, d), (0.82 * R + 0.55, R, tip)):
            q = Part('')
            k0, k1 = (x0 - 0.55) / (R - 0.55), (x1 - 0.55) / (R - 0.55)
            lift = lambda k: 0.035 + 0.30 * k ** 1.3
            twist = lambda k: 0.12 - 0.13 * k
            G = []
            xs = (1 - np.cos(np.linspace(0, math.pi, 7))) / 2
            hh = 0.030 * (0.2969 * np.sqrt(xs) - 0.126 * xs - 0.3516 * xs ** 2 + 0.2843 * xs ** 3 - 0.1036 * xs ** 4) / 0.10
            loop = [(u, v) for u, v in zip(xs, hh)] + [(u, -v) for u, v in zip(xs[::-1][1:-1], hh[::-1][1:-1])]
            for k in np.linspace(k0, k1, 6 if part is d else 2):
                a_ = twist(k)
                chord = 0.30 * (0.55 + 0.45 * step01(k, 0.0, 0.08))
                G.append([(0.55 + (R - 0.55) * k, lift(k) + (0.3 - u) * chord * math.sin(a_) + v, (0.3 - u) * chord * math.cos(a_)) for u, v in loop])
            q.loft(np.array(G)[:, ::-1])
            part.put(q, M)
    b.add(m, d, tip, group='rotor')
    # ---- the tail rotor: two blades and their hub, about +x ----------------------------------------------------------------
    m = Part('satin')
    m.whole = True
    m.turn((-0.04, 0, 0), (0.07, 0, 0), [(0, 0), (0, 0.06), (0.11, 0.05), (0.11, 0)], 10)
    d = Part('black')
    d.whole = True
    tip = Part('white')
    tip.whole = True
    for sg in (1, -1):
        for y0, y1, part in ((0.05, 0.72, d), (0.72, 0.90, tip)):
            wing(part, (0.04, sg * y0, 0), (0.04, sg * y1, 0), 0.15 if part is d else 0.155, 0.155, 0.009, 0.008, 7, up=(1, 0, 0))
    b.add(m, d, tip, group='tailRotor')
    return b


def s_at(field, y, z):
    """The half width of a field at (y, z)."""
    xs = np.linspace(0, 1.4, 1401)
    f = field(xs, np.full_like(xs, y), np.full_like(xs, z))
    return xs[f < 0].max() if (f < 0).any() else 0.0
