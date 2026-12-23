"""The sport bike: a full fairing drawn as one skin from the nose to the belly, over a twin-spar four."""
import math

import numpy as np

from bikekit import (Bike, Curve, Part, Slab, Solid, above, both, brake_disc, bump, capsule, front, guard, minus, plate, ring_section, rounded, side, smooth_line,
                     spokes, step01, tyre, union, xf)

SEATS = [((0, 1.06, -0.24), (0.21, 0.44, -0.16)), ((0, 1.14, -0.56), (0.21, 0.5, -0.46))]


def build():
    b = Bike('sportbike', 0.31, -0.7, 0.72, 0.98, 0.5)
    b.seats = SEATS
    fairing(b)
    tank(b)
    tail(b)
    chassis(b)
    engine(b)
    exhaust(b)
    cockpit(b)
    fork(b)
    wheels(b)
    return b


# ---- bodywork -----------------------------------------------------------------------------------------------------------
# The fairing's side outline (z, y, corner), from the nose's tip over the screen, down behind it along the tank and the
# engine to the belly, and up behind the front wheel.
FAIRING = [(0.892, 0.822, 0.035), (0.862, 0.895, 0.06), (0.765, 0.985, 0.2), (0.630, 1.118, 0.2), (0.540, 1.188, 0.03), (0.465, 1.16, 0.03), (0.400, 1.025, 0.06),
           (0.250, 0.965, 0.08), (0.135, 0.875, 0.05), (0.075, 0.70, 0.12), (-0.010, 0.50, 0.12), (-0.105, 0.33, 0.06), (-0.175, 0.225, 0.03), (-0.150, 0.185, 0.03),
           (0.060, 0.150, 0.1), (0.250, 0.160, 0.08), (0.345, 0.235, 0.08), (0.395, 0.38, 0.12), (0.440, 0.545, 0.1), (0.530, 0.690, 0.1), (0.690, 0.735, 0.12), (0.815, 0.748, 0.06)]
# Where the skin is trimmed: ahead of the lower panels (the wheel's side) and behind them (the engine's).
WHEEL_CUT = [(0.255, 0.05), (0.262, 0.165), (0.318, 0.245), (0.365, 0.385), (0.408, 0.55), (0.490, 0.700), (0.565, 0.750), (0.70, 0.60), (0.70, 0.05)]
REAR_CUT = [(0.575, 1.24), (0.556, 1.165), (0.505, 1.070), (0.440, 1.036), (0.262, 0.980), (0.160, 0.888), (0.106, 0.70), (0.024, 0.50), (-0.072, 0.33), (-0.150, 0.222), (-0.21, 0.19), (-0.4, 0.3), (-0.2, 1.3)]
SCREEN = [(0.812, 0.962, 0.05), (0.715, 1.016, 0.3), (0.585, 1.048, 0.1), (0.470, 1.062, 0.02), (0.450, 1.135, 0.02), (0.45, 1.30, 0), (0.95, 1.30, 0), (0.95, 0.99, 0)]
VENT = [(0.330, 0.655, 0.03), (0.150, 0.690, 0.02), (0.108, 0.600, 0.03), (0.075, 0.505, 0.02), (0.235, 0.545, 0.05)]


def fairing(b):
    wide = Curve([(-0.2, 0.105), (-0.05, 0.128), (0.08, 0.146), (0.22, 0.170), (0.38, 0.192), (0.52, 0.205), (0.64, 0.205), (0.74, 0.180), (0.81, 0.140), (0.865, 0.090), (0.91, 0.05)], 0.03)
    tall = Curve([(0.1, 0.52), (0.2, 0.70), (0.3, 0.84), (0.45, 0.95), (0.62, 1.0), (0.80, 1.02), (0.90, 0.99), (0.98, 0.86), (1.06, 0.72), (1.14, 0.60), (1.22, 0.5)], 0.02)
    # The upper cowl stands out over the side panel along a line from under the lamp back to the tank.
    fold = Curve([(-0.2, 0.60), (0.1, 0.745), (0.3, 0.775), (0.5, 0.785), (0.7, 0.800), (0.95, 0.835)], 0.03)
    blade = Curve([(-0.2, 0.33), (0.0, 0.375), (0.2, 0.42), (0.4, 0.47), (0.6, 0.55)], 0.03)

    def T(z, y):
        t = wide(z) * tall(y)
        up = y - fold(z)
        on = 1 - step01(z, 0.62, 0.80)
        t = t + on * (0.013 * step01(up, -0.009, 0.009) - 0.010 * bump(up, 0.0, 0.05) * (up < 0)) - 0.006 * step01(up, 0.02, 0.16)
        lo = y - blade(z)
        return t - 0.009 * step01(-lo, -0.007, 0.007) * step01(-z, -0.40, -0.30)
    f = Slab(FAIRING, T, 0.075, p=2.1, blur=0.006)
    s = Solid(f, (0, 0.12, -0.22), (0.26, 1.23, 1.0), 0.0085)
    yes = lambda P: np.ones(len(P), bool)
    s.region('hole', side, REAR_CUT, yes)
    s.region('hole', side, WHEEL_CUT, yes)
    s.region('glass', side, rounded(SCREEN), yes, over=('paint',))
    s.region('hole', side, rounded(VENT), yes, over=('paint',))
    # The intake between the lamps, its dark throat sunk back into the nose, and the twin lamps in their black surrounds.
    ahead = lambda P: P[:, 2] > 0.66
    s.region('throat', front, rounded([(-0.05, 0.778, 0), (0.040, 0.778, 0.008), (0.028, 0.834, 0.008), (-0.05, 0.834, 0)]), lambda P: P[:, 2] > 0.80, over=('paint',))
    s.region('throat', front, rounded([(0.032, 0.850, 0.006), (0.030, 0.878, 0.008), (0.165, 0.932, 0.01), (0.176, 0.915, 0.01), (0.140, 0.866, 0.02)]), ahead, over=('paint',))
    lens = [(0.041, 0.856, 0.005), (0.039, 0.874, 0.006), (0.155, 0.921, 0.008), (0.163, 0.913, 0.006), (0.133, 0.873, 0.02)]
    s.lens('head', front, lens, ahead, ('throat',), u=(0.10, 0.90))
    b.lamps['head'] = [0.125, 0.042]
    # Shut lines: between the upper cowl and the side panel, down the side panel, and the belly's.
    z = np.linspace(-0.1, 0.70, 40)
    s.stroke(side, smooth_line(np.stack([z[12:], fold(z[12:]) - 0.008], 1)), 0.0035, yes)
    s.stroke(side, smooth_line(np.stack([z, blade(z) + 0.009], 1)), 0.0035, yes)
    # (Body colour down to the belly, which ends in a black lip.)
    s.region_fn('black', lambda P: P[:, 1] - 0.205 - 0.05 * step01(P[:, 2], 0.0, 0.32), yes, over=('paint',))
    # The livery: a black flash along the top of the side panel, over a white line.
    band = lambda lo, hi: rounded([(0.735, fold(0.735) - 0.012 - lo * 0.2, 0.004), (0.45, fold(0.45) - 0.012, 0.1), (0.10, fold(0.10) - 0.012, 0.004), (0.13, fold(0.13) - 0.012 - hi, 0.004), (0.45, fold(0.45) - 0.012 - hi * 0.72, 0.1)])
    s.region('white', side, band(0, 0.066), yes, over=('paint',))
    s.region('black', side, band(0, 0.054), yes, over=('white',))
    walls = s.sunk(('throat',), 0.006, 'black')
    s.finish(0.0035, 'plastic', {'glass': 'glass', 'paint': 'plastic', 'black': 'plastic', 'head': 'plastic', 'gap': 'plastic'})
    b.add(s, walls)
    # Behind the vent: the dark of the radiator's side, with two vanes across.
    m = Part('mesh', 1)
    for (z0, y0), (z1, y1) in (((0.35, 0.675), (0.05, 0.50)),):
        m.box((0.118, 0.49, 0.075), (0.122, 0.70, 0.400), 0)
    v = Part('plastic', 1)
    for y in (0.572, 0.625):
        v.oval([(0.150, y - 0.02, 0.10), (0.158, y - 0.006, 0.20), (0.160, y + 0.012, 0.31)], 0.014, 0.0035, 8, 3)
    b.add(m, v)


def tank(b):
    out = [(0.455, 0.955, 0.03), (0.390, 1.045, 0.06), (0.270, 1.112, 0.12), (0.120, 1.128, 0.12), (-0.020, 1.092, 0.12), (-0.120, 1.045, 0.05), (-0.150, 0.985, 0.03), (-0.135, 0.90, 0.04), (0.02, 0.845, 0.1), (0.22, 0.88, 0.1), (0.43, 0.905, 0.03)]
    wide = Curve([(-0.17, 0.080), (-0.08, 0.098), (0.0, 0.118), (0.10, 0.155), (0.20, 0.178), (0.32, 0.176), (0.42, 0.150), (0.5, 0.11)], 0.02)
    edge = Curve([(-0.2, 0.985), (0.0, 1.010), (0.15, 1.038), (0.3, 1.030), (0.5, 0.985)], 0.03)

    def T(z, y):
        # Shoulders over a hollow for the knees.
        return wide(z) - 0.020 * step01(edge(z) - y, -0.004, 0.030) * step01(-z, -0.30, -0.16) - 0.30 * np.maximum(y - edge(z), 0) ** 1.35 * 2.0
    s = Solid(Slab(out, T, 0.070, p=2.2, blur=0.006), (0, 0.82, -0.18), (0.21, 1.15, 0.48), 0.0085)
    s.finish()
    b.add(s)
    c = Part('satin', 1)
    c.whole = True
    at, up = np.array([0, 1.1205, 0.165]), np.array([0, 0.990, 0.140])
    c.turn(at - up * 0.004, at + up, [(0, 0), (0, 0.041), (0.0085, 0.041), (0.0085, 0.031), (0.0068, 0.030), (0.0068, 0)], 28)
    k = Part('black', 0)
    k.whole = True
    k.turn(at + up * 0.0025, at + up, [(0, 0), (0, 0.0115), (0.0022, 0.0115), (0.0022, 0)], 14)
    for i in range(6):
        a = i * math.pi / 3
        e = np.array([math.sin(a), 0, math.cos(a)]) * 0.036
        c.bolt(at + up * 0.0045 + e - up * (e @ up), up, 0.0032, 0.002, 6)
    b.add(c, k)


def tail(b):
    out = [(-0.085, 1.000, 0.03), (-0.130, 1.035, 0.03), (-0.400, 1.030, 0.03), (-0.455, 1.085, 0.03), (-0.620, 1.110, 0.05), (-0.760, 1.140, 0.08), (-0.865, 1.146, 0.03), (-0.925, 1.128, 0.012), (-0.925, 1.108, 0.012),
           (-0.840, 1.060, 0.05), (-0.640, 0.975, 0.10), (-0.420, 0.900, 0.10), (-0.200, 0.865, 0.06), (-0.085, 0.890, 0.04)]
    wide = Curve([(-0.95, 0.050), (-0.88, 0.066), (-0.76, 0.086), (-0.6, 0.108), (-0.46, 0.121), (-0.3, 0.116), (-0.16, 0.100), (-0.06, 0.09)], 0.03)
    fold = Curve([(-0.95, 1.118), (-0.7, 1.058), (-0.45, 0.985), (-0.2, 0.950), (0, 0.945)], 0.03)

    def T(z, y):
        up = y - fold(z)
        return wide(z) * (1 - 0.55 * np.maximum(-up, 0) ** 1.0 * 4.5) + 0.007 * step01(up, -0.004, 0.006) - 0.45 * np.maximum(up - 0.02, 0) ** 1.2
    s = Solid(Slab(out, T, 0.050, p=2.2, blur=0.005), (0, 0.84, -0.95), (0.15, 1.17, -0.06), 0.0075)
    back = lambda P: P[:, 2] < -0.80
    yes = lambda P: np.ones(len(P), bool)
    behind = lambda P: (np.abs(P[:, 0]), P[:, 1])
    # A black channel under the fold, and the tail lamp: a blade across the tip, turned up at its ends.
    z = np.linspace(-0.87, -0.30, 30)
    s.stroke(side, smooth_line(np.stack([z, fold(z) - 0.007], 1)), 0.0035, yes)
    lens = [(-0.05, 1.098, 0), (0.030, 1.101, 0.02), (0.0615, 1.111, 0.004), (0.0575, 1.127, 0.004), (0.026, 1.122, 0.02), (-0.05, 1.120, 0)]
    s.region('black', behind, rounded([(-0.05, 1.090, 0), (0.034, 1.092, 0.02), (0.070, 1.106, 0.004), (0.064, 1.134, 0.004), (0.028, 1.129, 0.02), (-0.05, 1.127, 0)]), back, over=('paint',))
    s.lens('tail', behind, lens, back, ('black',), u=(-0.45, 1.0), v=(0.36, 1.0))
    b.lamps['tail'] = [0.123, 0.03]
    # Its underside is black plastic.
    s.region_fn('plastic', lambda P: P[:, 1] - (fold(P[:, 2]) - 0.062 - 0.02 * step01(-P[:, 2], 0.3, 0.6)), yes, over=('paint',))
    s.finish()
    b.add(s)
    # The rider's seat, and the pillion's pad on the tail.
    seat = [(-0.105, 1.030, 0.02), (-0.135, 1.047, 0.03), (-0.240, 1.050, 0.2), (-0.350, 1.056, 0.1), (-0.418, 1.094, 0.02), (-0.448, 1.090, 0.015), (-0.435, 1.02, 0.02), (-0.3, 0.995, 0.05), (-0.12, 1.00, 0.02)]
    w = Curve([(-0.46, 0.105), (-0.36, 0.128), (-0.26, 0.128), (-0.17, 0.108), (-0.10, 0.074)], 0.02)
    b.add(cushion(seat, lambda z, y: w(z), (0, 0.98, -0.47), (0.15, 1.12, -0.09)))
    pad = [(-0.462, 1.095, 0.015), (-0.485, 1.120, 0.03), (-0.560, 1.125, 0.2), (-0.655, 1.134, 0.05), (-0.690, 1.120, 0.012), (-0.6, 1.085, 0.03), (-0.47, 1.07, 0.02)]
    w2 = Curve([(-0.7, 0.050), (-0.64, 0.070), (-0.55, 0.084), (-0.48, 0.078), (-0.45, 0.062)], 0.02)
    b.add(cushion(pad, lambda z, y: w2(z), (0, 1.05, -0.71), (0.11, 1.16, -0.45)))
    # The tail's tidy: arm, plate, reflector, lamp over the plate, and the indicators on their stalks.
    h = Part('plastic')
    h.whole = True
    h.oval(smooth_line([(0, 1.050, -0.760), (0, 1.010, -0.845), (0, 0.945, -0.900), (0, 0.880, -0.925)], 0.02), 0.034, 0.009, 10, 3.5)
    e, k = plate((0, 0.865, -0.935), 0.20)
    r = Part('red', 1)
    r.whole = True
    r.box((-0.032, 0.786, -0.957), (0.032, 0.806, -0.949), 0.002)
    b.add(h, e, k, r)
    i = Part('plastic', 1)
    i.oval([(0.02, 0.962, -0.888), (0.085, 0.964, -0.892)], 0.005, 0.006, 8, 2)
    i.oval([(0.085, 0.964, -0.870), (0.088, 0.964, -0.885), (0.120, 0.964, -0.912), (0.150, 0.964, -0.922)], 0.008, [0.008, 0.013, 0.013, 0.005], 8, 2.5)
    a = Part('amber', 1)
    a.oval([(0.092, 0.964, -0.8985), (0.120, 0.964, -0.917), (0.146, 0.964, -0.9265)], 0.006, [0.008, 0.0095, 0.004], 8, 2.5)
    b.add(i, a)


def cushion(out, T, lo, hi):
    """A seat: soft-edged, with a welt round its lower edge."""
    s = Solid(Slab(out, T, 0.026, p=2.0, blur=0.003), lo, hi, 0.0065, 'leather')
    s.finish()
    return s


# ---- running gear ------------------------------------------------------------------------------------------------------
def chassis(b):
    # The spars, from the steering head round the engine to the swingarm's pivot; box castings with a groove along them.
    spar = [(0.500, 1.030, 0.02), (0.330, 0.955, 0.08), (0.120, 0.862, 0.10), (-0.080, 0.735, 0.08), (-0.185, 0.640, 0.05), (-0.255, 0.520, 0.02), (-0.245, 0.430, 0.02), (-0.170, 0.430, 0.02), (-0.120, 0.560, 0.08), (0.040, 0.690, 0.10),
            (0.230, 0.820, 0.1), (0.440, 0.900, 0.02), (0.500, 0.930, 0.02)]
    mid = Curve([(-0.27, 0.100), (-0.1, 0.103), (0.1, 0.106), (0.25, 0.108), (0.38, 0.085), (0.52, 0.040)], 0.03)
    s = Solid(Slab(spar, const_groove(0.0145, spar), 0.014, xc=lambda z, y: mid(z), p=3.0), (0.0, 0.41, -0.28), (0.14, 1.05, 0.52), 0.007, 'alloy', middle=False)
    s.finish()
    p = Part('graphite', 1)
    p.turn((0.095, 0.487, -0.215), (0.13, 0.487, -0.215), [(0, 0), (0, 0.024), (0.030, 0.024), (0.030, 0.014), (0.024, 0.013), (0.024, 0)], 14)
    b.add(s, p)
    q = Part('graphite')
    q.whole = True
    q.rod((0, 1.03, 0.483), (0, 0.885, 0.531), 0.034, 14)
    b.add(q)
    # The swingarm: a deep casting either side, braced over its front, the axle in its blocks.
    arm = [(-0.190, 0.540, 0.03), (-0.300, 0.555, 0.06), (-0.440, 0.500, 0.08), (-0.620, 0.365, 0.05), (-0.780, 0.348, 0.02), (-0.790, 0.300, 0.02), (-0.760, 0.268, 0.015), (-0.620, 0.268, 0.04), (-0.430, 0.360, 0.10), (-0.280, 0.420, 0.06), (-0.190, 0.440, 0.03)]
    xm = Curve([(-0.8, 0.1325), (-0.55, 0.1325), (-0.42, 0.129), (-0.30, 0.105), (-0.18, 0.095)], 0.02)
    a = Solid(Slab(arm, const_groove(0.014, arm), 0.012, xc=lambda z, y: xm(z), p=3.0), (0.06, 0.24, -0.81), (0.16, 0.57, -0.17), 0.007, 'satin', middle=False)
    a.finish()
    c = Part('satin', 1)
    c.whole = True
    c.oval([(-0.095, 0.490, -0.300), (0, 0.500, -0.292), (0.095, 0.490, -0.300)], 0.030, 0.026, 12, 3)
    n = Part('steel', 1)
    n.turn((0.140, 0.31, -0.7), (0.17, 0.31, -0.7), [(0, 0), (0, 0.021), (0.004, 0.021), (0.004, 0.0155), (0.017, 0.0145), (0.017, 0.008), (0.010, 0.008), (0.010, 0)], 12)
    n.turn((0.1325, 0.31, -0.775), (0.1325, 0.31, -0.812), [(0, 0), (0, 0.0045), (0.030, 0.0045), (0.030, 0)], 8)
    n.turn((0.1325, 0.31, -0.788), (0.1325, 0.31, -0.812), [(0, 0), (0, 0.0085), (0.007, 0.0085), (0.007, 0)], 6)
    b.add(a, c, n)
    # The shock and its spring, seen through the frame.
    k = Part('graphite', 1)
    k.whole = True
    k.turn((0, 0.80, -0.170), (0, 0.44, -0.330), [(0, 0), (0, 0.021), (0.16, 0.021), (0.165, 0.030), (0.175, 0.030), (0.18, 0.011), (0.39, 0.011), (0.39, 0)], 12)
    g = Part('red', 0)
    g.whole = True
    t = np.linspace(0, 1, 60)
    p0, p1 = np.array([0, 0.735, -0.199]), np.array([0, 0.48, -0.312])
    d = (p1 - p0) / np.linalg.norm(p1 - p0)
    e = np.cross(d, [1, 0, 0])
    g.tube(p0 + np.outer(t, p1 - p0) + 0.030 * (np.outer(np.cos(t * 6.5 * 2 * math.pi), [1, 0, 0]) + np.outer(np.sin(t * 6.5 * 2 * math.pi), e)), 0.0048, 5)
    b.add(k, g)
    # The subframe under the tail, and the undertray with its battery box between the rails.
    r = Part('graphite', 1)
    r.oval(smooth_line([(0.098, 0.745, -0.110), (0.088, 0.850, -0.330), (0.070, 0.965, -0.640)]), 0.011, 0.012, 8, 3)
    b.add(r)
    tray = [(-0.02, 0.93, 0.03), (-0.45, 0.92, 0.03), (-0.70, 0.985, 0.03), (-0.62, 0.895, 0.03), (-0.43, 0.775, 0.06), (-0.25, 0.655, 0.05), (-0.17, 0.655, 0.03), (-0.02, 0.76, 0.05)]
    u = Solid(Slab(tray, 0.084, 0.03, p=2.6), (0, 0.63, -0.73), (0.11, 0.96, 0.02), 0.010, 'plastic')
    u.finish()
    b.add(u)
    # The hugger over the rear tyre, its arms down to the swingarm.
    m = guard(0.31, -0.7, 0.094, 0.335, 0.30, -1.05)
    m.oval([(0.090, 0.55, -0.48), (0.116, 0.49, -0.46)], 0.008, 0.02, 8, 3)
    m.oval([(-0.090, 0.55, -0.48), (-0.116, 0.49, -0.46)], 0.008, 0.02, 8, 3)
    b.add(m)
    # The rearsets: hanger, heel guard, pegs, pedal and lever; the pillion's hangers from the subframe.
    hang = [(-0.225, 0.475, 0.012), (-0.215, 0.395, 0.02), (-0.165, 0.405, 0.015), (-0.140, 0.455, 0.01), (-0.150, 0.585, 0.012), (-0.180, 0.590, 0.012)]
    hs = Solid(Slab(hang, 0.0045, 0.0045, xc=0.133, p=2.6), (0.12, 0.38, -0.24), (0.146, 0.60, -0.13), 0.0055, 'graphite', middle=False)
    hs.finish()
    f = Part('satin')
    f.name_ = 'peg'
    f.turn((0.135, 0.431, -0.16), (0.25, 0.431, -0.16), [(0, 0), (0, 0.0075), (0.018, 0.0075), (0.020, 0.0095), (0.100, 0.0095), (0.104, 0.0125), (0.110, 0.0125), (0.110, 0)], 12)
    f2 = Part('satin')
    f2.turn((0.118, 0.491, -0.46), (0.25, 0.491, -0.46), [(0, 0), (0, 0.0075), (0.018, 0.0075), (0.020, 0.0095), (0.122, 0.0095), (0.122, 0)], 10)
    cast = [(-0.300, 0.770, 0.012), (-0.420, 0.840, 0.012), (-0.480, 0.490, 0.014), (-0.440, 0.480, 0.014), (-0.405, 0.640, 0.05)]
    xh = Curve([(0.46, 0.122), (0.60, 0.113), (0.75, 0.094), (0.86, 0.090)], 0.03)
    pc = Solid(minus(0.004, Slab(cast, 0.0055, 0.005, xc=lambda z, y: xh(y), p=2.6), Slab([(-0.345, 0.770, 0.01), (-0.402, 0.800, 0.01), (-0.432, 0.610, 0.01)], 0.05, 0.004, xc=0.1, p=3)), (0.07, 0.46, -0.50), (0.14, 0.86, -0.28), 0.006, 'graphite', middle=False)
    pc.finish()
    b.add(pc)
    l = Part('satin', 1)
    l.oval(smooth_line([(0.140, 0.405, -0.165), (0.146, 0.400, -0.05), (0.146, 0.418, 0.045)]), 0.0045, 0.006, 8, 3)
    b.add(hs, f, f2, l)
    peg = Part('rubber', 1)
    peg.turn((0.1465, 0.418, 0.045), (0.185, 0.418, 0.045), [(0, 0), (0, 0.008), (0.032, 0.008), (0.032, 0)], 8)
    b.add(peg)


def const_groove(t, out, depth=0.0035):
    """Thickness t with a shallow channel along the middle of the outline."""
    from bikekit import Sheet, poly_sdf
    P = rounded(out)
    d = Sheet(lambda z, y: -poly_sdf(z, y, P), P.min(0), P.max(0), 0.004, 0.004)
    return lambda z, y: t - depth * step01(d(z, y), 0.009, 0.030)


def engine(b):
    case = [(-0.215, 0.520, 0.03), (-0.235, 0.350, 0.04), (-0.130, 0.245, 0.06), (0.120, 0.225, 0.05), (0.235, 0.280, 0.05), (0.265, 0.430, 0.05), (0.140, 0.560, 0.04), (-0.100, 0.590, 0.04)]
    s = Solid(Slab(case, lambda z, y: 0.120 + 0.018 * step01(0.50 - y, 0, 0.05), 0.030, p=2.8), (0, 0.21, -0.25), (0.16, 0.61, 0.28), 0.009, 'engine')
    s.finish()
    # The cylinders and head, leaning forward, with the cam cover over them.
    block = [(-0.075, 0.560, 0.02), (0.140, 0.510, 0.02), (0.300, 0.780, 0.02), (0.085, 0.830, 0.03)]
    c = Solid(Slab(block, 0.112, 0.016, p=3), (0, 0.49, -0.09), (0.13, 0.85, 0.32), 0.010, 'engine')
    c.finish()
    # The covers on its left: the alternator's, ribbed, and the front sprocket's.
    lod = 1
    a = Part('graphite', 9)
    a.whole = True
    a.turn((0.130, 0.395, 0.090), (0.18, 0.395, 0.090), [(0, 0), (0, 0.078), (0.016, 0.076), (0.024, 0.060), (0.0245, 0.030), (0.022, 0.028), (0.022, 0)], 28)
    for i in range(6):
        t = i * math.pi / 3 + 0.3
        a.turn((0.132, 0.395 + 0.077 * math.cos(t), 0.090 + 0.077 * math.sin(t)), (0.16, 0.395 + 0.077 * math.cos(t), 0.090 + 0.077 * math.sin(t)), [(0, 0), (0, 0.0075), (0.013, 0.0075), (0.013, 0)], 8)
    sp = [(-0.235, 0.450, 0.03), (-0.215, 0.330, 0.04), (-0.110, 0.300, 0.03), (-0.060, 0.360, 0.03), (-0.075, 0.450, 0.03), (-0.14, 0.495, 0.04)]
    k = Solid(Slab(sp, 0.012, 0.012, xc=0.1335, p=2.6), (0.115, 0.28, -0.25), (0.152, 0.51, -0.04), 0.0065, 'plastic', middle=False)
    k.finish()
    k.whole = True
    # On its right: the clutch's round cover and the pickup's.
    r = Part('graphite', 9)
    r.whole = True
    r.turn((-0.128, 0.395, -0.060), (-0.18, 0.395, -0.060), [(0, 0), (0, 0.092), (0.012, 0.090), (0.020, 0.074), (0.021, 0.036), (0.018, 0.034), (0.018, 0)], 30)
    r.turn((-0.128, 0.375, 0.120), (-0.18, 0.375, 0.120), [(0, 0), (0, 0.058), (0.010, 0.056), (0.016, 0.042), (0.016, 0)], 22)
    for i in range(8):
        t = i * math.pi / 4 + 0.2
        r.turn((-0.13, 0.395 + 0.090 * math.cos(t), -0.060 + 0.090 * math.sin(t)), (-0.16, 0.395 + 0.090 * math.cos(t), -0.060 + 0.090 * math.sin(t)), [(0, 0), (0, 0.007), (0.010, 0.007), (0.010, 0)], 8)
    b.add(s, c, a, k, r)
    # The radiator: a finned core in its tanks, behind the front wheel.
    core = Part('mesh')
    core.whole = True
    rows = []
    for x in np.linspace(-0.125, 0.125, 9):
        zc = 0.018 - 1.1 * x * x
        rows.append([(x, 0.460, 0.318 + zc), (x, 0.720, 0.372 + zc)])
    core.grid(np.array(rows), flip=False)
    fin = Part('graphite', 0)
    fin.whole = True
    for i in range(12):
        f = (i + 0.5) / 12
        fin.tube([(x, 0.460 + 0.26 * f, 0.319 + 0.054 * f + 0.018 - 1.1 * x * x) for x in np.linspace(-0.125, 0.125, 7)], 0.0016, 3, cap=False)
    t = Part('graphite', 1)
    t.box((0.122, 0.455, 0.290), (0.140, 0.725, 0.345), 0.006, None)
    t.whole = False
    b.add(core, fin, t)
    # The chain's two runs, link by link, and its guard.
    ch, dull = Part('steel', 0), Part('graphite')
    ch.whole = dull.whole = True
    for (y0, z0), (y1, z1) in (((0.432, -0.150), (0.413, -0.700)), ((0.352, -0.150), (0.207, -0.700))):
        L = math.hypot(y1 - y0, z1 - z0)
        n = int(L / 0.0159)
        d = np.array([0, y1 - y0, z1 - z0]) / L
        dull.oval([(0.103, y0, z0), (0.103, y1, z1)], 0.0045, 0.0045, 4, 4)
        for i in range(n):
            c0 = np.array([0.103, y0, z0]) + d * 0.0159 * (i + 0.08)
            e = d * 0.0135
            for x in (0.0052, 0.0072) if i % 2 else (0.0072, 0.0052):
                pass
            x = 0.0078 if i % 2 else 0.0058
            ch.oval([c0 + [0, 0, 0], c0 + e * 0.5, c0 + e], x, [0.0062, 0.0050, 0.0062], 4, 4)
    g = Part('plastic', 1)
    g.whole = True
    g.oval(smooth_line([(0.104, 0.452, -0.260), (0.104, 0.448, -0.50), (0.104, 0.432, -0.72)]), 0.013, 0.004, 8, 4)
    b.add(ch, dull, g)


def exhaust(b):
    # Four headers down the front of the engine into a collector under it; the link pipe out on the right to the can.
    h = Part('titan', 1)
    h.whole = True
    for x in (0.093, 0.031, -0.031, -0.093):
        h.hose([(x, 0.640, 0.215), (x, 0.600, 0.285), (x * 0.95, 0.440, 0.300), (x * 0.75, 0.275, 0.255), (x * 0.45, 0.205, 0.120), (x * 0.3 - 0.02, 0.200, 0.02)], 0.0185, 10, 0.045)
    h.hose([(-0.02, 0.200, 0.05), (-0.055, 0.205, -0.06), (-0.110, 0.262, -0.20), (-0.158, 0.335, -0.33), (-0.186, 0.405, -0.44), (-0.182, 0.462, -0.545), (-0.166, 0.520, -0.612)], 0.0245, 14, 0.03)
    b.add(h)
    a, e = np.array([-0.166, 0.502, -0.590]), np.array([-0.166, 0.725, -0.920])
    d = e - a
    L = np.linalg.norm(d)
    at = lambda t: a + d * t / L
    st = [(0.0, 0.028), (0.004, 0.030), (0.035, 0.052), (0.045, 0.0565), (0.060, 0.058), (0.300, 0.058)]
    c = Part('satin')
    c.whole = True
    c.oval([at(t) for t, _ in st], [r * 0.88 for _, r in st], [r * 1.22 for _, r in st], 24, 2.7)
    k = Part('plastic')
    k.whole = True
    end = [(0.292, 0.0585), (0.294, 0.060), (0.330, 0.060), (0.350, 0.055), (0.392, 0.037), (0.394, 0.033), (0.380, 0.030)]
    k.oval([at(t) for t, _ in end], [r * 0.88 for _, r in end], [r * 1.22 for _, r in end], 24, 2.7)
    r = Part('plastic', 0)
    r.whole = True
    for t in (0.075, 0.24):
        r.oval([at(t - 0.007), at(t - 0.006), at(t + 0.006), at(t + 0.007)], [0.0515, 0.0530, 0.0530, 0.0515], [0.071, 0.0725, 0.0725, 0.071], 24, 2.7, cap=False)
    k.oval(smooth_line([(-0.150, 0.655, -0.700), (-0.105, 0.78, -0.655), (-0.085, 0.90, -0.60)]), 0.005, 0.013, 8, 3)
    n = Part('gap')
    n.whole = True
    n.oval([at(0.381), at(0.3815)], 0.026, 0.036, 20, 2.7)
    t = Part('steel', 1)
    t.whole = True
    t.turn(at(0.360), at(0.43), [(0, 0.020), (0, 0.0225), (0.042, 0.0225), (0.042, 0.020), (0.010, 0.019)], 18)
    b.add(c, k, r, n, t)


def cockpit(b):
    d = Part('plastic', 1)
    d.whole = True
    from bikekit import mat
    M = mat((0, 1.082, 0.578), rx=-0.85)
    d.box((-0.078, -0.010, -0.047), (0.078, 0.012, 0.047), 0.007, M)
    d.oval([(0, 1.075, 0.600), (0, 1.02, 0.655), (0, 0.95, 0.730)], [0.06, 0.09, 0.09], 0.008, 12, 3.5)
    s = Part('black', 1)
    s.whole = True
    s.box((-0.074, 0.0115, -0.042), (0.074, 0.0135, 0.042), 0.001, M)
    g = Part('white', 0)
    g.whole = True
    # (What the panel shows: the rev bar, the speed's figures, two rows of small print.)
    for x0, x1, z0, z1 in [(-0.064, 0.050, 0.026, 0.031), (-0.018, -0.004, -0.012, 0.012), (0.004, 0.018, -0.012, 0.012), (-0.062, -0.034, 0.004, 0.007), (-0.062, -0.040, -0.004, -0.001), (0.036, 0.062, 0.004, 0.007), (0.042, 0.062, -0.004, -0.001), (-0.062, 0.062, -0.031, -0.029)]:
        g.box((x0, 0.0136, z0), (x1, 0.0139, z1), 0, M)
    # The mirrors on their arms from the cowl, an indicator in each.
    m = Part('plastic')
    m.oval(smooth_line([(0.155, 0.985, 0.690), (0.205, 1.050, 0.665), (0.262, 1.108, 0.625)], 0.03), 0.006, 0.013, 8, 2.6)
    b.add(d, s, g, m)
    shell = [(0.250, 1.130, 0.02), (0.262, 1.094, 0.02), (0.330, 1.092, 0.02), (0.372, 1.110, 0.014), (0.366, 1.140, 0.018), (0.300, 1.152, 0.03)]
    P = rounded(shell)
    from bikekit import poly_sdf
    f = lambda x, y, z: (np.maximum(0.018 - np.clip(-poly_sdf(x, y, P), -0.03, 0.03), 0) / 0.018) ** 2.2 + (np.abs(z - 0.622 + 0.25 * (x - 0.31)) / np.where(z - 0.622 + 0.25 * (x - 0.31) > 0, 0.030, 0.012)) ** 2.2
    s = Solid(lambda x, y, z: (np.maximum(f(x, y, z), 1e-9) ** (1 / 2.2) - 1) * 0.015, (0.23, 1.07, 0.56), (0.39, 1.17, 0.69), 0.006, 'paint', middle=False)
    face = lambda Q: (Q[:, 0], Q[:, 1])
    s.region('mirror', face, rounded([(0.258, 1.128, 0.016), (0.268, 1.101, 0.016), (0.328, 1.099, 0.016), (0.364, 1.114, 0.010), (0.360, 1.135, 0.014), (0.300, 1.145, 0.025)]), lambda Q: Q[:, 2] - 0.622 + 0.25 * (Q[:, 0] - 0.31) < 0)
    s.finish()
    b.add(s)


# ---- the parts that steer ------------------------------------------------------------------------------------------------
def fork(b):
    H = b.head
    L = b.fork
    x = 0.1
    # The upside-down fork: gold outer tubes in the clamps, bright stanchions down to the axle's feet.
    g = Part('gold')
    g.turn((x, 0.150, 0), (x, -1, 0), [(0, 0), (0, 0.0265), (0.170, 0.0265), (0.180, 0.0285), (0.420, 0.0285), (0.450, 0.0270), (0.452, 0.0235), (0.452, 0)], 20)
    s = Part('chrome')
    s.turn((x, -0.300, 0), (x, -1, 0), [(0, 0), (0, 0.0205), (L - 0.300 - 0.045, 0.0205), (L - 0.300 - 0.045, 0)], 18)
    cap = Part('graphite', 1)
    cap.turn((x, 0.149, 0), (x, 0.17, 0), [(0, 0), (0, 0.024), (0.004, 0.024), (0.006, 0.014), (0.013, 0.014), (0.013, 0)], 14)
    foot = [(-0.030, -L - 0.036, 0.02), (0.034, -L - 0.036, 0.02), (0.036, -L + 0.02, 0.02), (0.026, -L + 0.10, 0.02), (-0.026, -L + 0.10, 0.02), (-0.034, -L + 0.02, 0.02)]
    f = Solid(union(0.012, Slab(foot, 0.0225, 0.018, xc=x, p=2.4), capsule((x - 0.006, -L + 0.045, -0.02), (x - 0.010, -L + 0.150, -0.092), 0.014, 0.011)), (0.06, -L - 0.05, -0.12), (0.135, -L + 0.18, 0.05), 0.006, 'graphite', middle=False)
    f.finish()
    n = Part('steel', 1)
    n.turn((x + 0.020, -L, 0), (0.2, -L, 0), [(0, 0), (0, 0.0155), (0.006, 0.0155), (0.006, 0.010), (0.003, 0.009), (0.003, 0)], 12)
    n.whole = False
    # The radial caliper: a one-piece body over the disc's edge, its four pistons' caps and two bolts.
    y0, z0 = -L + 0.108, -0.098
    c = Part('gold')
    ang = 0.75
    M = lambda q: np.array([q[0], y0 + q[1] * math.cos(ang) - q[2] * math.sin(ang), z0 + q[1] * math.sin(ang) + q[2] * math.cos(ang)])
    from bikekit import mat
    m = mat((0.068, y0, z0), rx=ang)
    body = [(-0.030, -0.062, 0.012), (0.020, -0.062, 0.012), (0.026, 0.0, 0.03), (0.020, 0.062, 0.012), (-0.030, 0.062, 0.012), (-0.036, 0, 0.03)]
    cs = Solid(Slab(body, lambda z, y: 0.026 - 0.0035 * bump(y, 0.0, 0.010) + 0.0, 0.012, p=2.6), (0, -0.075, -0.05), (0.035, 0.075, 0.04), 0.0055, 'gold')
    cs.finish()
    V, N, UV, F, lab, names = cs.done
    c.tris(xf(m, V)[F], (N @ m[:3, :3].T)[F])
    c.tris(xf(m, V * [-1, 1, 1])[F][:, ::-1], ((N * [-1, 1, 1]) @ m[:3, :3].T)[F][:, ::-1])
    pc = Part('graphite', 0)
    for y in (-0.030, 0.030):
        pc.turn(M((0.068 + 0.0245, y, -0.004)), M((0.12, y, -0.004)), [(0, 0), (0, 0.013), (0.003, 0.012), (0.003, 0)], 12)
        pc.turn(M((0.068, y * 1.75, -0.022)), M((0.068, y * 1.75, -0.06)), [(0, 0), (0, 0.007), (0.016, 0.007), (0.016, 0)], 8)
    b.add(g, s, cap, f, n, c, pc, group='steer')
    # Clamps: the top one's web shaped between the tubes, the bottom one deep.
    t = Part('satin')
    top = [(-0.140, -0.040, 0.03), (0.140, -0.040, 0.03), (0.140, 0.034, 0.03), (0.050, 0.030, 0.02), (0.030, 0.045, 0.02), (-0.030, 0.045, 0.02), (-0.050, 0.030, 0.02), (-0.140, 0.034, 0.03)]
    P = rounded(top)
    from bikekit import poly_sdf
    k = lambda y0, th, dz: (lambda x_, y, z: np.maximum(poly_sdf(np.abs(x_) if False else x_, z - dz, P), np.abs(y - y0) - th) - 0.0)
    tc = Solid(lambda x_, y, z: np.sqrt(np.maximum(poly_sdf(x_, z, P) + 0.006, 0) ** 2 + np.maximum(np.abs(y - 0.110) - 0.008, 0) ** 2) - 0.006 + np.minimum(np.maximum(poly_sdf(x_, z, P) + 0.006, np.abs(y - 0.110) - 0.008), 0), (0, 0.085, -0.055), (0.155, 0.135, 0.055), 0.006, 'satin')
    tc.finish()
    bc = Solid(lambda x_, y, z: np.sqrt(np.maximum(poly_sdf(x_, z, P) + 0.006, 0) ** 2 + np.maximum(np.abs(y + 0.105) - 0.018, 0) ** 2) - 0.006 + np.minimum(np.maximum(poly_sdf(x_, z, P) + 0.006, np.abs(y + 0.105) - 0.018), 0), (0, -0.14, -0.055), (0.155, -0.07, 0.055), 0.007, 'graphite')
    bc.finish()
    nut = Part('graphite', 1)
    nut.whole = True
    nut.turn((0, 0.117, 0.0), (0, 0.2, 0.0), [(0, 0), (0, 0.021), (0.010, 0.020), (0.010, 0.011), (0.006, 0.010), (0.006, 0)], 18)
    b.add(tc, bc, nut, group='steer')
    # Clip-ons: a clamp round each tube, the bar, grip, bar end, lever and its perch, switches; a reservoir on the right.
    i, o = H(0.205, 1.117, 0.392), H(0.318, 1.123, 0.383)
    d = (o - i) / np.linalg.norm(o - i)
    r = Part('graphite')
    r.turn((x, 0.080, 0), (x, 0.03, 0), [(0, 0.0), (0, 0.036), (0.030, 0.036), (0.030, 0)], 16)
    r.hose([(x, 0.066, 0.002), (0.125, 0.075, -0.012), i - d * 0.03, i, i + d * 0.115], 0.0111, 10, 0.02)
    r.turn(i - d * 0.044, o, [(0, 0), (0, 0.0165), (0.032, 0.0175), (0.032, 0.012), (0.034, 0)], 12)
    gr = Part('rubber')
    prof = [(0, 0.012), (0, 0.0195), (0.004, 0.0195), (0.005, 0.0165)]
    for q in np.arange(0.010, 0.106, 0.008):
        prof += [(q, 0.0165), (q + 0.0015, 0.0175), (q + 0.0055, 0.0175), (q + 0.007, 0.0165)]
    gr.turn(i - d * 0.002, o, prof + [(0.116, 0.0165), (0.116, 0)], 14, 0.0004)
    e = Part('satin', 1)
    e.turn(o + d * 0.002, o + d, [(0, 0), (0, 0.0145), (0.020, 0.0165), (0.026, 0.0150), (0.026, 0)], 14)
    lev = Part('satin')
    pts = [H(0.196, 1.112, 0.420), H(0.225, 1.108, 0.440), H(0.270, 1.102, 0.452), H(0.318, 1.096, 0.446)]
    lev.oval(smooth_line(pts, 0.02), 0.0062, 0.0042, 8, 2.6)
    lev.turn(H(0.196, 1.122, 0.418), H(0.196, 1.09, 0.424), [(0, 0), (0, 0.009), (0.022, 0.009), (0.022, 0)], 10)
    per = Part('graphite', 1)
    per.oval([H(0.186, 1.115, 0.392), H(0.190, 1.114, 0.420)], 0.012, 0.010, 10, 3)
    b.add(r, gr, e, lev, per, group='steer')
    res = Part('graphite', 1)
    res.whole = True
    res.turn(H(-0.172, 1.120, 0.432), H(-0.172, 1.19, 0.420), [(0, 0), (0, 0.017), (0.026, 0.019), (0.026, 0.021), (0.034, 0.021), (0.034, 0)], 16)
    res.oval([H(-0.150, 1.110, 0.415), H(-0.196, 1.112, 0.416)], 0.011, 0.011, 10, 3)
    for s_ in (1, -1):
        res.hose([(s_ * 0.060, -0.085, 0.045), (s_ * 0.105, -0.200, 0.045), (s_ * 0.128, -0.400, 0.010), (s_ * 0.118, y0 + 0.10, -0.050), (s_ * 0.080, y0 + 0.05, z0 - 0.02)], 0.0042, 6, 0.05)
    res.hose([H(-0.178, 1.112, 0.420), H(-0.120, 1.060, 0.470), (-0.040, 0.0, 0.060), (0, -0.085, 0.048)], 0.0042, 6, 0.04)
    b.add(res, group='steer')
    # The mudguard: a painted blade close over the tyre, drawn to a point ahead, its stays down to the fork's feet.
    th = np.linspace(-0.98, 1.12, 25)
    rings = []
    for t in th:
        f = (t + 0.98) / 2.10
        end = 1 - 0.55 * max(0.0, (f - 0.72) / 0.28) ** 2 - 0.40 * max(0.0, (0.16 - f) / 0.16) ** 2
        skirt = 0.052 * np.exp(-((f - 0.40) / 0.20) ** 2) + 0.012
        w = 0.0765 * end
        prof = []
        for u in np.linspace(1, -1, 21):
            a = abs(u)
            prof.append((math.copysign(w * min(1, a * 1.16) ** 0.94, u), 0.337 - 0.016 * a ** 2.4 - skirt * max(0, (a - 0.70) / 0.30) ** 1.5))
        inner = [(px * 0.955, r - 0.004) for px, r in prof[::-1]]
        rings.append([(px, -L + r * math.cos(t), r * math.sin(t)) for px, r in prof + inner])
    mg = Part('paint')
    mg.whole = True
    mg.loft(np.array(rings)[::-1])
    b.add(mg, group='steer')
    br = Part('plastic', 1)
    br.oval([(0.0775, -L + 0.300, -0.010), (0.086, -L + 0.262, -0.012), (0.096, -L + 0.225, -0.008)], 0.008, 0.026, 10, 3, up=(0, 0, 1))
    b.add(br, group='steer')


def wheels(b):
    rim = 0.216
    for g, hw, tw, n in (('wheelF', 0.050, 0.064, 14), ('wheelR', 0.074, 0.092, 14)):
        t, q = tyre(b.R, rim, tw, n)
        b.add(t, q, group=g)
        sec = [(-0.02, rim - 0.030, 0), (hw * 0.45, rim - 0.028, 0.02), (hw * 0.86, rim - 0.014, 0.01), (hw + 0.004, rim - 0.006, 0.003), (hw + 0.004, rim + 0.004, 0.003), (hw - 0.002, rim + 0.004, 0.002), (hw - 0.006, rim - 0.004, 0.003), (-0.02, rim - 0.018, 0)]
        ring = ring_section(sec)
        k = 1.0 if g == 'wheelF' else 1.25
        arms = [((0.030, 0.0), (0.110, 0.0), 0.014, 0.0105, 0.023 * k, 0.018 * k), ((0.105, 0.0), (0.196, 0.215), 0.0105, 0.0075, 0.018 * k, 0.013 * k), ((0.105, 0.0), (0.196, -0.215), 0.0105, 0.0075, 0.018 * k, 0.013 * k)]
        hub = ring_section([(-0.05, 0.012, 0), (0.052 * k, 0.012, 0), (0.052 * k, 0.034, 0.004), (0.020, 0.040, 0.01), (-0.05, 0.040, 0)])
        s = Solid(union(0.012, ring, hub, spokes(5, arms, 0.012)), (0, -rim - 0.02, -rim - 0.02), (hw + 0.012, rim + 0.02, rim + 0.02), 0.006, 'graphite')
        s.finish()
        b.add(s, group=g)
        # A pinstripe of tape round the rim's edge.
        pin = Part('red', 1)
        pin.lathe([(hw + 0.0046, rim - 0.0055), (hw + 0.0046, rim + 0.0005)], 40, (0, 0, 0), flip=False)
        b.add(facing(pin), group=g)
    for x in (0.068,):
        b.add(*brake_disc(x, 0.122, 0.160, 20, 8, 0.044), group='wheelF')
    ax = Part('steel', 1)
    ax.rod((0.05, 0, 0), (0.082, 0, 0), 0.016, 12)
    b.add(ax, group='wheelF')
    parts = brake_disc(-0.108, 0.080, 0.110, 14, 5, 0.044, 36)
    for p in parts:
        p.whole = True
    b.add(*parts, group='wheelR')
    # The sprocket on its carrier, on the left.
    sp = Part('steel')
    sp.whole = True
    n = 42
    th = np.arange(n * 4) * 2 * math.pi / (n * 4)
    r1 = np.where(np.arange(n * 4) % 4 < 2, 0.1085, 0.1020)
    rows = [np.stack([np.full(n * 4, x), r * np.cos(th), r * np.sin(th)], 1) for x, r in ((0.1005, np.full(n * 4, 0.075)), (0.1005, r1), (0.1055, r1), (0.1055, np.full(n * 4, 0.075)), (0.1005, np.full(n * 4, 0.075)))]
    sp.grid(np.array(rows), closed_v=True, flip=True, smooth=False)
    c = Part('graphite', 1)
    c.whole = True
    c.turn((0.060, 0, 0), (0.12, 0, 0), [(0, 0), (0, 0.052), (0.036, 0.052), (0.042, 0.040), (0.046, 0.026), (0.052, 0.026), (0.052, 0)], 20)
    c.turn((-0.060, 0, 0), (-0.13, 0, 0), [(0, 0), (0, 0.040), (0.044, 0.040), (0.050, 0.026), (0.062, 0.026), (0.062, 0)], 18)
    for i in range(5):
        a = 2 * math.pi * i / 5
        c.oval([(0.103, 0.045 * math.cos(a), 0.045 * math.sin(a)), (0.103, 0.079 * math.cos(a), 0.079 * math.sin(a))], 0.0035, [0.013, 0.009], 8, 3, up=(1, 0, 0))
    b.add(sp, c, group='wheelR')
    # The rear caliper and its hanger, under the swingarm on the right.
    k = Part('graphite', 1)
    k.whole = True
    k.oval([(-0.108, 0.310 - 0.055, -0.700 + 0.070), (-0.108, 0.310 - 0.015, -0.700 + 0.105)], 0.020, 0.024, 10, 3)
    k.oval([(-0.120, 0.300, -0.700 + 0.02), (-0.120, 0.285, -0.700 + 0.09)], 0.006, 0.016, 8, 3)
    b.add(k)


def facing(p):
    """Turns a flat ring's triangles to look along +x."""
    for P, N in zip(p.P, p.N):
        n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
        bad = n[:, 0] < 0
        P[bad] = P[bad][:, ::-1].copy()
        N[...] = [1.0, 0, 0]
    return p
