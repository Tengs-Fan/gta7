"""The scooter: a step-through body in one flowing skin (apron, floorboard, the bodywork under the seat) on small wheels."""
import math

import numpy as np

from bikekit import (Bike, Curve, Part, Slab, Solid, brake_disc, front, guard, mat, minus, plate, poly_sdf, ring_section, rounded, side, smooth_line, spokes,
                     step01, tyre, union, xf)

SEATS = [((0, 0.86, -0.1), (0.13, 0.311, 0.18)), ((0, 0.90, -0.55), (0.30, 0.40, -0.32))]


def build():
    b = Bike('scooter', 0.22, -0.6, 0.62, 0.92, 0.48)
    b.seats = SEATS
    body(b)
    seat(b)
    rear(b)
    engine(b)
    headset(b)
    fork(b)
    wheels(b)
    return b


yes = lambda P: np.ones(len(P), bool)

# The apron's side outline at the middle (its edges sweep back from it), the tunnel over the front wheel's back, the
# floorboard and the body under the seat.
APRON = [(0.470, 1.003, 0.02), (0.530, 0.988, 0.04), (0.580, 0.890, 0.15), (0.612, 0.760, 0.2), (0.622, 0.630, 0.12), (0.608, 0.535, 0.04), (0.560, 0.497, 0.03), (0.480, 0.490, 0.05), (0.437, 0.400, 0.08), (0.423, 0.250, 0.05), (0.412, 0.180, 0.010),
         (0.396, 0.180, 0.012), (0.404, 0.330, 0.10), (0.418, 0.500, 0.15), (0.446, 0.700, 0.2), (0.440, 0.900, 0.1), (0.425, 0.970, 0.03)]
TUNNEL = [(0.440, 0.760, 0.03), (0.470, 0.600, 0.05), (0.430, 0.460, 0.05), (0.420, 0.180, 0.03), (0.300, 0.180, 0.03), (0.318, 0.340, 0.05), (0.352, 0.520, 0.1), (0.400, 0.740, 0.03)]
FLOOR = [(0.416, 0.262, 0.03), (0.350, 0.303, 0.06), (-0.140, 0.303, 0.02), (-0.170, 0.200, 0.03), (0.000, 0.172, 0.06), (0.300, 0.172, 0.06), (0.404, 0.186, 0.03)]
BODY = [(0.010, 0.775, 0.03), (-0.030, 0.620, 0.1), (-0.045, 0.420, 0.1), (-0.030, 0.250, 0.04), (-0.120, 0.215, 0.05), (-0.260, 0.330, 0.10), (-0.390, 0.468, 0.10), (-0.600, 0.520, 0.12), (-0.800, 0.570, 0.10), (-0.885, 0.640, 0.05),
        (-0.905, 0.720, 0.04), (-0.870, 0.782, 0.04), (-0.700, 0.800, 0.1), (-0.350, 0.775, 0.1)]


def body(b):
    wide = Curve([(0.15, 0.185), (0.30, 0.200), (0.42, 0.228), (0.55, 0.236), (0.66, 0.228), (0.78, 0.207), (0.90, 0.174), (0.97, 0.130), (1.03, 0.09)], 0.03)
    sweep = Curve([(0.15, 0.10), (0.36, 0.20), (0.50, 0.95), (0.62, 1.05), (0.76, 0.85), (0.90, 1.0), (1.0, 1.2)], 0.03)
    apron = Slab(APRON, lambda z, y: wide(y), 0.030, p=2.6, blur=0.004, bow=lambda ax, y: sweep(y) * ax * ax)
    tunnel = Slab(TUNNEL, 0.074, 0.040, p=2.4)
    floor = Slab(FLOOR, Curve([(-0.2, 0.168), (0.05, 0.186), (0.25, 0.194), (0.42, 0.186)], 0.04).__call__ and (lambda z, y, c=Curve([(-0.2, 0.170), (0.05, 0.186), (0.25, 0.194), (0.42, 0.186)], 0.04): c(z)), 0.028, p=2.6)
    # The body under the seat: full over the engine, drawn in at the feet and to the tail; its upper half stands proud
    # along a line that rises from the floorboard to the tail lamp.
    full = Curve([(-0.95, 0.080), (-0.88, 0.108), (-0.78, 0.152), (-0.62, 0.196), (-0.45, 0.216), (-0.28, 0.206), (-0.14, 0.172), (-0.04, 0.128), (0.05, 0.09)], 0.03)
    fold = Curve([(-0.95, 0.700), (-0.75, 0.655), (-0.50, 0.590), (-0.28, 0.490), (-0.10, 0.360), (0.02, 0.24)], 0.04)

    def T(z, y):
        up = y - fold(z)
        t = full(z) + 0.012 * step01(up, -0.011, 0.017)
        return t - 0.42 * np.maximum(up - 0.055, 0) ** 1.35 - 0.36 * np.maximum(-up, 0) ** 1.1 * step01(-z, 0.1, 0.3)
    under = Slab(BODY, T, 0.055, p=2.2, blur=0.005)
    # (The front one wider low down, where the wheel's back swings out as it steers.)
    well = lambda zc, r, w: (lambda x, y, z: np.maximum(np.hypot(y - 0.22, z - zc) - r, np.abs(x) - w - 0.016 * step01(0.312 - y, 0, 0.02) * (zc > 0)))
    f = minus(0.012, minus(0.012, union(0.035, union(0.03, union(0.03, apron, tunnel), floor), under), well(0.62, 0.252, 0.088)), well(-0.60, 0.262, 0.092))
    s = Solid(f, (0, 0.15, -0.94), (0.28, 1.05, 0.66), 0.0085)
    z_ = lambda P: P[:, 2] + sweep(P[:, 1]) * P[:, 0] ** 2
    # The inner side of the apron in grained black behind a bright edge, down to the mat on the floorboard.
    mid = Curve([(0.15, 0.410), (0.30, 0.420), (0.42, 0.427), (0.50, 0.452), (0.60, 0.500), (0.72, 0.522), (0.85, 0.510), (0.95, 0.492), (1.03, 0.485)], 0.02)
    ahead = lambda P: (P[:, 2] > 0.20) & (P[:, 1] > 0.285)
    s.region_fn('satin', lambda P: z_(P) - mid(P[:, 1]) - 0.004, lambda P: (P[:, 2] > 0.25) & (P[:, 1] > 0.315), over=('paint',))
    s.region_fn('plastic', lambda P: z_(P) - mid(P[:, 1]) + 0.004, lambda P: (P[:, 2] > 0.25) & (P[:, 1] > 0.300), over=('paint', 'satin'))
    s.region('plastic', lambda P: (np.abs(P[:, 0]), P[:, 2]), rounded([(-0.1, -0.030, 0), (0.128, -0.030, 0.03), (0.158, 0.02, 0.05), (0.166, 0.30, 0.05), (0.150, 0.45, 0.03), (-0.1, 0.45, 0)]), lambda P: (P[:, 1] > 0.285) & (P[:, 1] < 0.36) & (z_(P) < mid(P[:, 1])), over=('paint', 'satin'))
    # The glovebox's lid in the apron's back, and the shut lines round the side panels and the seat's front cover.
    s.stroke(front, smooth_line([(0, 0.862), (0.10, 0.858), (0.128, 0.835), (0.130, 0.735), (0.105, 0.712), (0, 0.709)], 0.01), 0.003, lambda P: (z_(P) < mid(P[:, 1]) - 0.01) & (P[:, 2] > 0.25), over=('plastic',))
    z = np.linspace(-0.86, 0.0, 40)
    rear_ = lambda P: P[:, 2] < 0.02
    s.stroke(side, smooth_line(np.stack([z, fold(z) - 0.009], 1)), 0.0035, rear_)
    s.stroke(side, smooth_line([(-0.075, 0.79), (-0.095, 0.60), (-0.110, 0.45), (-0.120, 0.372)], 0.02), 0.003, rear_)
    s.stroke(side, smooth_line([(0.36, 0.315), (0.348, 0.25), (0.33, 0.16)], 0.02), 0.003, lambda P: (P[:, 0] > 0.1))
    # Underneath: black.
    s.region_fn('plastic', lambda P: P[:, 1] - 0.203 - 0.30 * step01(-P[:, 2], 0.10, 0.45) + 0.0 * P[:, 0], yes, over=('paint',))
    # The horn's grille down the apron's middle, the indicators in its shoulders, the tail lamp and its indicators.
    face = lambda P: (P[:, 2] > 0.45) & (z_(P) > mid(P[:, 1]) + 0.02)
    grille = [(-0.05, 0.640, 0), (0.030, 0.640, 0.012), (0.043, 0.735, 0.01), (0.046, 0.800, 0.012), (-0.05, 0.800, 0)]
    s.region('throat', front, rounded(grille), face, over=('paint',))
    ind = [(0.116, 0.842, 0.010), (0.112, 0.812, 0.010), (0.176, 0.796, 0.014), (0.192, 0.820, 0.012), (0.170, 0.842, 0.012)]
    s.region('throat', front, rounded(ind), face, over=('paint',))
    i2 = [(0.121, 0.837, 0.008), (0.118, 0.817, 0.008), (0.174, 0.802, 0.012), (0.185, 0.820, 0.010), (0.168, 0.837, 0.010)]
    s.region('amber', front, rounded(i2), face, over=('throat',))
    back = lambda P: P[:, 2] < -0.72
    aft = lambda P: (np.abs(P[:, 0]), P[:, 1])
    s.region('throat', aft, rounded([(-0.05, 0.648, 0), (0.060, 0.650, 0.02), (0.098, 0.672, 0.012), (0.094, 0.722, 0.015), (0.050, 0.732, 0.03), (-0.05, 0.733, 0)]), back, over=('paint', 'gap'))
    s.lens('tail', aft, [(-0.05, 0.654, 0), (0.040, 0.655, 0.01), (0.056, 0.660, 0.006), (0.056, 0.722, 0.006), (0.040, 0.726, 0.02), (-0.05, 0.727, 0)], back, ('throat',), u=(0.03, 1.0), v=(0.36, 1.0))
    s.region('amber', aft, rounded([(0.061, 0.662, 0.004), (0.090, 0.677, 0.008), (0.088, 0.716, 0.010), (0.061, 0.721, 0.004)]), back, over=('throat',))
    b.lamps['tail'] = [0.112, 0.073]
    walls = s.sunk(('throat',), 0.006, 'black')
    s.finish()
    b.add(s, walls)
    # Slats across the grille, in bright metal.
    g = Part('satin', 1)
    g.whole = True
    fz = lambda x, y: np.interp(y, [0.63, 0.76, 0.89], [0.622, 0.612, 0.580]) - sweep(y) * x * x
    for y in np.arange(0.655, 0.800, 0.0215):
        w = 0.026 + 0.10 * (y - 0.640)
        g.oval([(x, y, fz(x, y) - 0.003) for x in np.linspace(-w, w, 7)], 0.0035, 0.0040, 6, 2.6, up=(0, 1, 0))
    b.add(g)
    # The mat's ribs, a hook and the ignition's lock.
    m = Part('rubber', 1)
    for x in (0.030, 0.062, 0.094, 0.126):
        m.box((x - 0.008, 0.298, 0.0), (x + 0.008, 0.311, 0.335 if x > 0.08 else 0.270), 0.003)
    h = Part('satin', 1)
    h.whole = True
    h.hose([(0, 0.690, 0.395), (0, 0.680, 0.372), (0, 0.660, 0.362), (0, 0.645, 0.368), (0, 0.642, 0.380)], 0.0042, 8, 0.008)
    h.turn((0.085, 0.900, 0.440), (0.085, 0.905, 0.38), [(0, 0), (0, 0.015), (0.022, 0.015), (0.022, 0.009), (0.019, 0)], 14)
    b.add(m, h)


def seat(b):
    out = [(0.045, 0.800, 0.02), (0.030, 0.828, 0.03), (-0.060, 0.849, 0.12), (-0.170, 0.8505, 0.2), (-0.290, 0.856, 0.10), (-0.352, 0.889, 0.05), (-0.550, 0.885, 0.4), (-0.700, 0.880, 0.05), (-0.742, 0.845, 0.03), (-0.720, 0.795, 0.02), (-0.35, 0.765, 0.1), (0.03, 0.765, 0.02)]
    w = Curve([(0.06, 0.060), (0.0, 0.098), (-0.10, 0.140), (-0.22, 0.160), (-0.40, 0.164), (-0.56, 0.154), (-0.68, 0.122), (-0.76, 0.08)], 0.02)
    s = Solid(Slab(out, lambda z, y: w(z) - 0.012 * step01(0.80 - y, 0, 0.03), 0.034, p=2.2, blur=0.003), (0, 0.74, -0.77), (0.19, 0.92, 0.07), 0.0075, 'tan')
    # Piped seams: the welt under the cushion's edge and across the step.
    s.stroke(side, smooth_line([(0.05, 0.803), (-0.10, 0.806), (-0.35, 0.812), (-0.60, 0.822), (-0.75, 0.826)], 0.03), 0.004, yes, over=('tan',))
    s.stroke(lambda P: (np.abs(P[:, 0]), P[:, 2]), np.array([(-0.05, -0.338), (0.10, -0.336), (0.2, -0.325)]), 0.0035, lambda P: P[:, 1] > 0.83, over=('tan',))
    s.finish()
    b.add(s)


def rear(b):
    # The rack: a tube round it and three slats, on two stays from the body.
    r = Part('chrome')
    r.whole = True
    r.tube(smooth_line([(0.138, 0.812, -0.560), (0.150, 0.838, -0.660), (0.138, 0.868, -0.780), (0.085, 0.874, -0.885), (0, 0.875, -0.905), (-0.085, 0.874, -0.885), (-0.138, 0.868, -0.780), (-0.150, 0.838, -0.660), (-0.138, 0.812, -0.560)], 0.025), 0.0095, 10)
    s = Part('chrome', 1)
    s.whole = True
    for z in (-0.785, -0.825, -0.865):
        w = 0.132 if z > -0.80 else 0.122 if z > -0.84 else 0.098
        s.oval([(-w, 0.873, z), (w, 0.873, z)], 0.0075, 0.0030, 8, 3)
    for x in (-0.06, 0.06):
        s.hose([(x, 0.870, -0.865), (x * 1.05, 0.830, -0.862), (x * 1.1, 0.770, -0.850)], 0.006, 8, 0.03)
    b.add(r, s)
    # The inner mudguard behind the wheel, with the plate, its lamp and a reflector on it.
    g = guard(0.22, -0.6, 0.076, 0.244, 0.30, -1.25)
    e, k = plate((0, 0.508, -0.905), 0.16)
    a = Part('plastic', 1)
    a.whole = True
    a.oval([(0, 0.605, -0.845), (0, 0.560, -0.878), (0, 0.46, -0.893), (0, 0.33, -0.880)], [0.060, 0.056, 0.052, 0.060], 0.006, 12, 4, up=(0, 0, 1))
    c = Part('red', 1)
    c.whole = True
    c.box((-0.030, 0.405, -0.902), (0.030, 0.428, -0.893), 0.002)
    b.add(g, e, k, a, c)


def engine(b):
    # The swinging engine: the belt drive's long case on the left, ribbed, with its kick start; the wheel turns on its end.
    case = [(-0.130, 0.300, 0.05), (-0.175, 0.185, 0.05), (-0.330, 0.152, 0.07), (-0.560, 0.138, 0.06), (-0.690, 0.170, 0.05), (-0.695, 0.262, 0.05), (-0.560, 0.300, 0.06), (-0.340, 0.330, 0.06), (-0.200, 0.345, 0.04)]
    P = rounded(case)
    from bikekit import Sheet
    d = Sheet(lambda z, y: -poly_sdf(z, y, P), P.min(0), P.max(0), 0.004, 0.003)
    ribs = lambda z, y: 0.032 + 0.005 * step01(d(z, y), 0.012, 0.024) - 0.004 * step01(d(z, y), 0.030, 0.038) * (0.5 + 0.5 * np.cos((z + 0.35 * y) * 2 * math.pi / 0.030)) * step01(-z, 0.24, 0.27) * step01(z, -0.53, -0.50)
    s = Solid(Slab(case, ribs, 0.022, xc=0.112, p=2.6), (0.07, 0.13, -0.71), (0.16, 0.36, -0.12), 0.006, 'graphite', middle=False)
    s.finish()
    s.whole = True
    k = Part('satin', 1)
    k.whole = True
    k.oval(smooth_line([(0.156, 0.205, -0.600), (0.164, 0.215, -0.50), (0.166, 0.250, -0.385)]), 0.0045, 0.008, 8, 3)
    k.turn((0.140, 0.205, -0.600), (0.18, 0.205, -0.600), [(0, 0), (0, 0.016), (0.022, 0.016), (0.022, 0)], 12)
    for z, y in ((-0.17, 0.30), (-0.20, 0.200), (-0.36, 0.172), (-0.52, 0.162), (-0.67, 0.182), (-0.545, 0.284), (-0.37, 0.308)):
        k.bolt((0.142, y, z), (1, 0, 0), 0.0055, 0.004, 6)
    b.add(s, k)
    # The block between the case and the exhaust, under the seat.
    c = Solid(Slab([(-0.10, 0.345, 0.03), (-0.13, 0.205, 0.03), (-0.300, 0.180, 0.04), (-0.335, 0.320, 0.03), (-0.300, 0.420, 0.03), (-0.17, 0.420, 0.03)], 0.098, 0.03, p=2.6), (0, 0.16, -0.36), (0.12, 0.44, -0.08), 0.010, 'engine')
    c.finish()
    b.add(c)
    # The silencer on the right: a bent pipe up from under the engine, the can with its slotted heat shield, a turned tip.
    p = Part('titan', 1)
    p.whole = True
    p.hose([(-0.040, 0.215, -0.150), (-0.075, 0.170, -0.210), (-0.125, 0.180, -0.300), (-0.140, 0.225, -0.375)], 0.016, 12, 0.03)
    q = Part('plastic')
    q.whole = True
    a, e = np.array([-0.142, 0.222, -0.345]), np.array([-0.150, 0.330, -0.800])
    v = (e - a) / np.linalg.norm(e - a)
    at = lambda t: a + v * t
    st = [(0.0, 0.024), (0.004, 0.028), (0.045, 0.048), (0.060, 0.050), (0.400, 0.050), (0.425, 0.044), (0.455, 0.028), (0.457, 0.022)]
    q.oval([at(t) for t, _ in st], [r * 0.94 for _, r in st], [r * 1.18 for _, r in st], 22, 2.5)
    h = Part('chrome', 9)
    h.whole = True
    th = np.linspace(-0.55, 1.15, 9)
    R = []
    for t in np.linspace(0.085, 0.375, 9):
        f = 1.0 - 0.10 * abs((t - 0.23) / 0.145) ** 6
        c0 = at(t)
        R.append([(c0[0] - 0.0535 * math.cos(g * f), c0[1] + 0.0655 * math.sin(g * f), c0[2]) for g in th] + [(c0[0] - 0.0505 * math.cos(g * f), c0[1] + 0.0625 * math.sin(g * f), c0[2]) for g in th[::-1]])
    h.loft(R)
    o = Part('gap', 0)
    o.whole = True
    for i in range(7):
        c0, c1 = at(0.125 + i * 0.030), at(0.140 + i * 0.030)
        w = [[(c[0] - 0.0541 * math.cos(g), c[1] + 0.0661 * math.sin(g), c[2]) for g in (0.02, 0.2, 0.38, 0.56)] for c in (c0, c1)]
        o.grid(np.array(w))
    side_out(o, -1)
    n = Part('chrome', 1)
    n.whole = True
    n.turn(at(0.44), at(0.50), [(0, 0.012), (0, 0.0155), (0.048, 0.0155), (0.048, 0.0125), (0.006, 0.0120)], 14)
    b.add(p, q, h, o, n)
    # The shock absorber on the left, with its spring, and the stand under the engine.
    y = Part('satin', 1)
    y.whole = True
    p0, p1 = np.array([0.118, 0.245, -0.650]), np.array([0.108, 0.545, -0.585])
    y.turn(p0, p1, [(0, 0), (0, 0.013), (0.04, 0.013), (0.05, 0.020), (0.06, 0.020), (0.065, 0.010), (0.30, 0.010), (0.30, 0)], 12)
    g = Part('red', 0)
    g.whole = True
    d = (p1 - p0) / np.linalg.norm(p1 - p0)
    u = np.cross(d, [1, 0, 0])
    u /= np.linalg.norm(u)
    w = np.cross(d, u)
    t = np.linspace(0, 1, 54)
    g.tube(p0 + np.outer(0.062 + 0.21 * t, d) + 0.0235 * (np.outer(np.cos(t * 11 * math.pi), u) + np.outer(np.sin(t * 11 * math.pi), w)), 0.0042, 5)
    f = Part('graphite', 1)
    f.whole = True
    for x in (0.075, -0.075):
        f.hose([(x * 0.8, 0.185, -0.235), (x, 0.120, -0.330), (x * 1.5, 0.095, -0.400)], 0.009, 8, 0.05)
    f.rod((0.07, 0.135, -0.310), (-0.07, 0.135, -0.310), 0.008, 8)
    b.add(y, g, f)
    # The pillion's pegs, folded out from the body.
    z = Part('graphite')
    z.turn((0.165, 0.389, -0.32), (0.35, 0.389, -0.32), [(0, 0), (0, 0.009), (0.070, 0.009), (0.074, 0.0115), (0.182, 0.0115), (0.182, 0)], 10)
    z.rod((0.05, 0.385, -0.30), (0.172, 0.389, -0.32), 0.0085, 8)
    b.add(z)


def side_out(p, s):
    """Turns loose faces lying on a side to look out from it (s: +1 left, -1 right)."""
    for P, N in zip(p.P, p.N):
        n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
        bad = n[:, 0] * s < 0
        P[bad] = P[bad][:, ::-1].copy()
        N[bad] = N[bad][:, ::-1].copy()
        N[N[..., 0] * s < 0] *= -1
    return p


# ---- the parts that steer ------------------------------------------------------------------------------------------------
def headset(b):
    H = b.head
    bike = lambda view: (lambda P: view(xf(b.H, P)))
    out = [(0.622, 1.060, 0.04), (0.585, 1.115, 0.05), (0.480, 1.150, 0.12), (0.360, 1.142, 0.05), (0.292, 1.112, 0.02), (0.305, 1.070, 0.03), (0.420, 1.020, 0.08), (0.540, 0.998, 0.05), (0.608, 1.012, 0.04)]
    w = Curve([(0.66, 0.055), (0.60, 0.098), (0.54, 0.136), (0.45, 0.168), (0.36, 0.196), (0.28, 0.200)], 0.02)
    slab = Slab(out, lambda z, y: w(z) - 6.0 * np.abs(y - 1.085) ** 2, 0.045, p=2.2, blur=0.004)

    def f(x, y, z):
        q = xf(b.H, np.stack([x, y, z], 1))
        return slab(q[:, 0], q[:, 1], q[:, 2])
    lo, hi = np.min([H(0, y, z) for y in (0.98, 1.17) for z in (0.27, 0.65)], 0), np.max([H(0, y, z) for y in (0.98, 1.17) for z in (0.27, 0.65)], 0)
    s = Solid(f, (0, lo[1], lo[2]), (0.22, hi[1], hi[2]), 0.0075)
    split = Curve([(0.95, 0.395), (1.05, 0.400), (1.10, 0.412), (1.2, 0.44)], 0.01)
    s.region_fn('plastic', lambda P: bike(side)(P)[0] - split(bike(side)(P)[1]), yes, over=('paint',))
    s.stroke(bike(side), np.stack([split(np.linspace(0.98, 1.17, 12)) + 0.002, np.linspace(0.98, 1.17, 12)], 1), 0.003, yes, over=('paint', 'plastic'))
    lamp = lambda P: bike(side)(P)[0] > 0.50
    # (Its ends wrap round the headset's nose: lit, it shows from the front quarter.)
    ring = lambda k: [(-0.05, 1.063 - 0.043 * k, 0), (0.045 * k, 1.063 - 0.043 * k, 0.03), (0.101 * k, 1.063 - 0.010 * k, 0.03), (0.099 * k, 1.063 + 0.020 * k, 0.015), (0.055 * k, 1.063 + 0.036 * k, 0.03), (-0.05, 1.063 + 0.039 * k, 0)]
    s.region('chrome', bike(front), rounded(ring(1.10)), lamp, over=('paint',))
    s.region('throat', bike(front), rounded(ring(1.0)), lamp, over=('chrome',))
    s.lens('head', bike(front), ring(0.96), lamp, ('throat',), u=(0.36, 0.90))
    b.lamps['head'] = [0.190, 0.078]
    walls = s.sunk(('throat', 'head'), 0.004, 'black')
    s.finish()
    b.add(s, walls, group='steer')
    # The dial, under its little cowl.
    M = b.inv @ mat((0, 1.1475, 0.385), rx=-0.28)
    d = Part('black', 1)
    d.whole = True
    q = Part('')
    q.turn((0, -0.012, 0), (0, 1, 0), [(0, 0), (0, 0.050), (0.018, 0.050), (0.019, 0.046), (0.0165, 0.045), (0.0165, 0)], 26)
    d.put(q, M)
    t = Part('white', 0)
    t.whole = True
    q = Part('')
    for i in range(11):
        a = -2.2 + 4.4 * i / 10
        e = lambda r, k: (r * math.sin(a) + k * math.cos(a), 0.0049, r * math.cos(a) - k * math.sin(a))
        q.tris(np.array([[e(0.034, -0.001), e(0.041, 0.001), e(0.041, -0.001)], [e(0.034, -0.001), e(0.034, 0.001), e(0.041, 0.001)]]), np.full((2, 3, 3), [0, 1.0, 0]))
    q.box((-0.012, 0.0046, -0.030), (0.012, 0.0050, -0.022))
    for P, N in zip(q.P, q.N):
        n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
        bad = (n * N[:, 0]).sum(1) < 0
        P[bad] = P[bad][:, ::-1].copy()
    t.put(q, M)
    b.add(d, t, group='steer')
    # Bars, grips, levers, switches, mirrors.
    i, o = H(0.19, 1.104, 0.285), H(0.31, 1.107, 0.279)
    v = (o - i) / np.linalg.norm(o - i)
    r = Part('graphite', 1)
    r.turn(i - v * 0.050, o, [(0, 0), (0, 0.0155), (0.030, 0.0175), (0.046, 0.0175), (0.046, 0.012), (0.05, 0)], 12)
    g = Part('rubber')
    prof = [(0, 0.012), (0, 0.0205), (0.004, 0.0205), (0.005, 0.0165)]
    for u in np.arange(0.012, 0.106, 0.010):
        prof += [(u, 0.0165), (u + 0.002, 0.0178), (u + 0.007, 0.0178), (u + 0.009, 0.0165)]
    g.turn(i - v * 0.004, o, prof + [(0.118, 0.0175), (0.124, 0.0165), (0.124, 0)], 14, 0.0004)
    e = Part('satin', 1)
    e.oval(smooth_line([H(0.178, 1.098, 0.312), H(0.205, 1.094, 0.330), H(0.255, 1.088, 0.338), H(0.305, 1.082, 0.332)], 0.02), 0.0060, 0.0042, 8, 2.6)
    b.add(r, g, e, group='steer')
    m = Part('chrome')
    stalk = [H(0.150, 1.120, 0.350), H(0.175, 1.165, 0.365), H(0.230, 1.205, 0.385), H(0.270, 1.222, 0.395)]
    t = Part('chrome', 1)
    t.hose(stalk, 0.0052, 8, 0.02)
    u = Part('plastic')
    u.far = True
    u.tube(stalk, 0.010, 4)
    b.add(t, u, group='steer')
    face = xf(b.H, H(0.285, 1.232, 0.392))
    back = np.array([-0.10, 0.06, -1.0])
    q = Part('')
    q.turn((0, 0, 0), back, [(-0.030, 0), (-0.028, 0.018), (-0.018, 0.036), (-0.004, 0.0475), (0.004, 0.0480), (0.006, 0.0465), (0.0045, 0.0450)], 24, 0)
    R3 = b.inv[:3, :3]
    c = np.eye(4)
    c[:3, :3], c[:3, 3] = R3, H(0.285, 1.232, 0.392)
    m.put(q, c)
    n = Part('mirror')
    q = Part('')
    q.disc(back / np.linalg.norm(back) * 0.0050, back, 0.0455, 24)
    n.put(q, c)
    b.add(m, n, group='steer')


def fork(b):
    L, H = b.fork, b.head
    x = 0.083
    t = Part('graphite')
    t.turn((x, -0.330, 0.0), (x, -2, 0), [(0, 0), (0, 0.021), (0.175, 0.021), (0.180, 0.017), (0.182, 0)], 14)
    c = Part('chrome')
    c.turn((x, -0.480, 0.0), (x, -2, 0), [(0, 0), (0, 0.0145), (L - 0.480 - 0.05, 0.0145), (L - 0.480 - 0.05, 0)], 14)
    f = Part('graphite')
    f.turn((x, -L + 0.095, 0), (x, -2, 0), [(0, 0), (0, 0.018), (0.075, 0.019), (0.118, 0.016), (0.118, 0)], 14)
    n = Part('steel', 1)
    n.turn((x + 0.014, -L, 0), (1, -L, 0), [(0, 0), (0, 0.013), (0.007, 0.013), (0.007, 0.007), (0.012, 0.007), (0.012, 0)], 6)
    y = Part('graphite')
    y.whole = True
    y.box((-0.105, -0.345, -0.028), (0.105, -0.305, 0.030), 0.010)
    y.turn((0, 0.10, 0), (0, -1, 0), [(0, 0), (0, 0.021), (0.42, 0.021), (0.42, 0)], 14)
    k = Part('graphite', 1)
    k.whole = True
    k.oval([(0.064, -L + 0.045, -0.075), (0.064, -L + 0.105, -0.055)], 0.018, 0.022, 10, 3, up=(0, 0, 1))
    k.hose([(0.075, -L + 0.11, -0.055), (0.112, -L + 0.22, -0.035), (0.108, -0.36, 0.0)], 0.0045, 6, 0.04)
    b.add(t, c, f, n, y, k, group='steer')
    # The mudguard: deep and round over the wheel, its skirts down over the tyre's shoulders, bright trim on its crest.
    th = np.linspace(-1.12, 1.22, 25)
    rings = []
    for a in th:
        f_ = (a + 1.12) / 2.34
        end = 1 - 0.36 * max(0.0, (f_ - 0.74) / 0.26) ** 2.2 - 0.26 * max(0.0, (0.2 - f_) / 0.2) ** 2.2
        skirt = 0.040 * np.exp(-((f_ - 0.48) / 0.27) ** 4) + 0.014
        w = 0.0745 * end
        prof = [(math.copysign(w * min(1, abs(u) * 1.12) ** 0.85, u), 0.2455 - 0.017 * abs(u) ** 2.6 - skirt * max(0, (abs(u) - 0.74) / 0.26) ** 1.4) for u in np.linspace(1, -1, 21)]
        inner = [(p * 0.95, r - 0.004) for p, r in prof[::-1]]
        rings.append([(p, -L + r * math.cos(a), r * math.sin(a)) for p, r in prof + inner])
    m = Part('paint')
    m.whole = True
    m.loft(np.array(rings)[::-1])
    b.add(m, group='steer')


def wheels(b):
    rim = 0.152
    for g, hw, tw in (('wheelF', 0.043, 0.056), ('wheelR', 0.050, 0.064)):
        t, q = tyre(b.R, rim, tw, 12, seg=48)
        b.add(t, q, group=g)
        sec = [(-0.02, rim - 0.026, 0), (hw * 0.45, rim - 0.024, 0.02), (hw * 0.86, rim - 0.012, 0.01), (hw + 0.004, rim - 0.006, 0.003), (hw + 0.004, rim + 0.004, 0.003), (hw - 0.002, rim + 0.004, 0.002), (hw - 0.006, rim - 0.004, 0.003), (-0.02, rim - 0.016, 0)]
        arms = [((0.024, 0.0), (0.136, 0.10), 0.0165, 0.0120, 0.024, 0.017)]
        hub = ring_section([(-0.05, 0.010, 0), (0.044, 0.010, 0), (0.044, 0.028, 0.004), (0.020, 0.034, 0.01), (-0.05, 0.034, 0)])
        s = Solid(union(0.010, ring_section(sec), hub, spokes(5, arms, 0.012)), (0, -rim - 0.02, -rim - 0.02), (hw + 0.012, rim + 0.02, rim + 0.02), 0.0055, 'satin')
        s.finish()
        b.add(s, group=g)
    parts = brake_disc(0.058, 0.080, 0.110, 14, 5, 0.034, 36)
    for p in parts:
        p.whole = True
    b.add(*parts, group='wheelF')
    a = Part('steel', 1)
    a.rod((0.04, 0, 0), (0.070, 0, 0), 0.012, 12)
    b.add(a, group='wheelF')
    # The rear hub: a drum on the case's side, a nut under its cap on the other.
    d = Part('graphite', 1)
    d.whole = True
    d.turn((0.030, 0, 0), (0.09, 0, 0), [(0, 0), (0, 0.075), (0.044, 0.075), (0.050, 0.068), (0.050, 0)], 26)
    d.turn((-0.040, 0, 0), (-0.09, 0, 0), [(0, 0), (0, 0.030), (0.016, 0.028), (0.026, 0.018), (0.026, 0)], 16)
    b.add(d, group='wheelR')
