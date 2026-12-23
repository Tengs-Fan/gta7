"""The working vehicles: an ambulance (a box behind a pickup's cab), a fire engine, an armoured van and a city bus."""
import math

import numpy as np
from bodies import Pickup, Shape, Van, two_sided
from carkit import Curve, Patch, glyphs, smax, smin, smooth_line, step01


class Solid:
    """A convex side outline (z, y), drawn across the car to the half width `w` (a number or w(y, z)), its edges rounded over `r`
    metres; its flanks may be rounded over another `side`. `bow`: how far its front's edges stand back from its middle."""

    def __init__(self, outline, w, r=0.08, side=None, bow=0.0, bow_from=0.0):
        P = np.array(outline, float)
        c = P.mean(0)
        E = np.roll(P, -1, 0) - P
        N = np.stack([E[:, 1], -E[:, 0]], 1)
        N /= np.linalg.norm(N, axis=1)[:, None]
        flip = ((P - c) * N).sum(1) < 0
        N[flip] *= -1
        self.N, self.d = N, (P * N).sum(1)
        assert (P @ N.T - self.d < 1e-6).all(), f'not convex: {outline}'
        self.w, self.r, self.side, self.bow, self.bow_from = w, r, side if side is not None else r, bow, bow_from

    def __call__(self, ax, y, z):
        w = self.w(y, z) if callable(self.w) else self.w
        zz = z + self.bow * (ax / 1.2) ** 2.4 * (z > self.bow_from) if self.bow else z
        f = None
        for (nz, ny), d in zip(self.N, self.d):
            g = zz * nz + y * ny - d
            f = g if f is None else smax(f, g, self.r)
        return smax(f, ax - w, self.side)


class Slab(Shape):
    """A vehicle of solids. top(z) and roof(z): the outline seen from the side."""
    cabin = False
    zmid = 0.0
    screen_bow = back_bow = 0.0
    reach = 3.0
    solids = ()
    join = 0.012

    def setup(s):
        s.solids = s.build()
        zs = np.linspace(-s.L / 2 - 0.05, s.L / 2 + 0.05, 500)
        ys = np.linspace(0, s.H + 0.05, 400)
        Z, Y = np.meshgrid(zs, ys, indexing='ij')
        f = s(np.zeros(Z.size), Y.ravel(), Z.ravel()).reshape(Z.shape)
        t = np.where((f <= 0).any(1), ys[len(ys) - 1 - np.argmax((f <= 0)[:, ::-1], 1)], 0.0)
        s.top = s.roof = lambda z: np.interp(z, zs, t)

    def __call__(s, x, y, z):
        ax = np.abs(x)
        f = None
        for q in s.solids:
            g = q(ax, y, z)
            f = g if f is None else smin(f, g, s.join)
        return f


def clip_y(poly, lo, hi):
    """The part of a convex outline between two heights."""
    for sign, lim in ((1, hi), (-1, -lo)):
        out = []
        for (ax, ay), (bx, by) in zip(poly, poly[1:] + poly[:1]):
            a, b = sign * ay - lim, sign * by - lim
            if a <= 0:
                out.append((ax, ay))
            if (a < 0 < b) or (b < 0 < a):
                t = a / (a - b)
                out.append((ax + (bx - ax) * t, ay + (by - ay) * t))
        poly = out
    return poly


class Moved:
    """A curve with its values moved by `by`."""

    def __init__(self, curve, by):
        self.curve, self.by, self.d = curve, by, curve.d

    def __call__(self, t):
        return self.curve(t) + self.by


def shutter(s, z0, z1, y0, y1, x=None, slat=0.055):
    """A roller shutter let into the flank: slats in satin metal with a frame."""
    p = Patch('satin', 1)
    x = x if x is not None else s.side_pt((z0 + z1) / 2, (y0 + y1) / 2)[0]
    n = int(round((y1 - y0) / slat))
    G = []
    for k in range(n):
        a, b = y0 + (y1 - y0) * k / n, y0 + (y1 - y0) * (k + 1) / n
        G += [[[x + 0.002, a, z] for z in (z0, z1)], [[x + 0.012, (a + b) / 2, z] for z in (z0, z1)]]
    G.append([[x + 0.002, y1, z] for z in (z0, z1)])
    p.grid(np.array(G), smooth=False)
    f = Patch('plastic', 2)
    w = 0.035
    for a, b, c, d in ((z0 - w, z1 + w, y0 - w, y0), (z0 - w, z1 + w, y1, y1 + w), (z0 - w, z0, y0, y1), (z1, z1 + w, y0, y1)):
        f.box((x - 0.01, c, a), (x + 0.018, d, b), 0.004)
    h = Patch('chrome', 1)
    h.box((x + 0.01, y0 + 0.05, (z0 + z1) / 2 - 0.12), (x + 0.028, y0 + 0.075, (z0 + z1) / 2 + 0.12), 0.004)
    return [outward(p), f, h]


def outward(p):
    """Its faces turned to look away from the car's middle plane."""
    P, N, U = p.arrays()
    if (N[..., 0] * np.sign(P[..., 0] + 1e-6)).mean() < 0:
        p.P, p.N, p.UV = [P[:, ::-1]], [-N[:, ::-1]], [U[:, ::-1]]
    return p


def relief(u, v, plates, edge=0.016):
    """How far a wall stands out at (u, v): plates (u0, u1, v0, v1, out), their corners rounded and their edges sloped over `edge` metres."""
    out = 0.0
    for u0, u1, v0, v1, d in plates:
        r = 0.03
        a, b = np.abs(u - (u0 + u1) / 2) - (u1 - u0) / 2 + r, np.abs(v - (v0 + v1) / 2) - (v1 - v0) / 2 + r
        sd = np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r
        out = out + d * step01(-sd, -edge / 2, edge / 2)
    return out


def flares(s, x, out, w, name='plastic', square=0.0, lod=2, n=28):
    """Mudguard edges round both arches: a band `w` wide standing `out` from the flank at x(y, z), its lip turned in. `square`: how
    far its corners reach out of the round."""
    ps = []
    for zc in (s.a, -s.a):
        p = Patch(name, lod)
        G = []
        lo = math.asin(max(-0.95, (s.BOTTOM + 0.02 - s.R) / (s.R + s.ARCH)))
        for t in np.linspace(lo, math.pi - lo, n):
            c_, s_ = math.cos(t), math.sin(t)
            k = 1 + square * (1 - abs(math.cos(2 * t))) * (s_ > 0)
            r0 = s.R + s.ARCH - 0.012
            at = lambda d: (s.R + (r0 + d) * k * s_, zc + (r0 + d) * k * c_)
            G.append([(x(*at(d)) + e, *at(d)) for d, e in ((0.0, -0.10), (0.0, out - 0.006), (0.006, out), (w * 0.62, out * 0.86), (w * 0.92, out * 0.45), (w, -0.006))])
        G = np.array(G)
        for a, b in zip(range(5), range(1, 6)):
            p.grid(G[:, [a, b]])
        ps.append(outward(p))
    return ps


def arm_mirror(s, z, y, w=0.17, h=0.30, d=0.085, reach=0.10, lift=0.16, ahead=0.03):
    """A truck's mirror on the door at (z, y): a tall squared head on two arms, a flat glass over a small convex one."""
    f0, f1 = s.side_pt(z - 0.03, y - 0.09), s.side_pt(z - 0.03, y)
    c = np.array([f1[0] + reach + w / 2, y + lift, z + ahead])
    k = Patch('plastic', 2)
    k.box(c - [w / 2, h / 2, d / 2], c + [w / 2, h / 2, d / 2], 0.028)
    a = Patch('plastic', 2)
    a.box((f0[0] - 0.02, f0[1] - 0.025, z - 0.065), (f1[0] + 0.014, f1[1] + 0.025, z + 0.005), 0.007)
    rail(a, [(f0[0], f0[1], f0[2]), (f0[0] + 0.07, f0[1] + 0.005, f0[2] + ahead * 0.5), (c[0] - w * 0.18, c[1] - h / 2 - 0.02, c[2]), (c[0] - w * 0.18, c[1] - h * 0.3, c[2])], 0.013, 5)
    rail(a, [(f1[0], f1[1], f1[2]), (f1[0] + 0.05, f1[1] + 0.02, f1[2] + ahead * 0.5), (c[0] - w * 0.36, c[1] - h * 0.05, c[2])], 0.013, 5)
    m = Patch('mirror', 1)
    b = c[2] - d / 2 - 0.002
    m.box((c[0] - w / 2 + 0.018, c[1] - h * 0.18, b - 0.002), (c[0] + w / 2 - 0.018, c[1] + h / 2 - 0.02, b + 0.002), 0)
    m.box((c[0] - w / 2 + 0.018, c[1] - h / 2 + 0.02, b - 0.002), (c[0] + w / 2 - 0.018, c[1] - h * 0.22, b + 0.002), 0)
    return [k, a, m]


def latch(x, y, z, side=1):
    """A locker's paddle latch: a bright dished plate and its handle, on the flank at x."""
    c, k = Patch('chrome', 1), Patch('shade', 0)
    c.box((x - 0.006, y - 0.065, z - 0.045), (x + 0.007, y + 0.065, z + 0.045), 0.005)
    k.box((x + 0.004, y - 0.042, z - 0.030), (x + 0.008, y + 0.036, z + 0.030), 0)
    c.box((x + 0.006, y - 0.050, z - 0.024), (x + 0.016, y + 0.018, z + 0.024), 0.004)
    return [c, k]


def bolts(p, x, pts, r=0.011, out=0.007):
    for z, y in pts:
        a = x(y, z)
        p.lathe([(a - 0.002, r), (a + out * 0.8, r * 0.85), (a + out, 0.0001)], 5, (0, y, z), 0)


def rail(p, pts, r=0.014, n=7):
    p.tube(np.array(pts, float), r, n)


class Ambulance(Van):
    """A box module behind a van's cab: a tall upright screen over a short high bonnet, its roof near the box's."""
    spec, WIDTH = 'ambulance', 2.1
    L, HW, H, R = 5.4, 1.0, 2.5, 0.395
    livery = 0
    BOTTOM = 0.36
    ARCH = 0.06
    k_nose, k_top, k_end = 0.06, 0.11, 0.09
    clad = (0.045, 0.43)
    flare = 0.02
    bars, bar_step = 'chrome', 0.058
    bulkhead = None
    # The module's back, front, floor, roof and half width; it stands clear of the sim's width by its mudguards.
    BOX = (-2.63, 0.02, 0.44, 2.425, 1.018)
    # Lockers let into its flank (z, z, y, y, out), a header standing out over them, and the back doors.
    PLATES = [(-0.52, -0.10, 0.60, 2.17, -0.014), (-2.55, -2.17, 1.24, 2.17, -0.014), (-2.55, -2.27, 0.56, 0.93, -0.012), (-2.08, -0.62, 1.24, 2.17, 0.009)]
    BACK = [(-0.80, 0.80, 0.62, 2.20, -0.016)]
    mirror = None
    fog = None
    side_lines = [
        [(-0.115, 0.615), (-0.115, 1.3), (-0.115, 2.155)], [(-0.505, 0.615), (-0.505, 1.3), (-0.505, 2.155)], [(-0.115, 0.615), (-0.505, 0.615)], [(-0.115, 2.155), (-0.505, 2.155)],
        [(-2.185, 1.255), (-2.185, 1.7), (-2.185, 2.155)], [(-2.535, 1.255), (-2.535, 1.7), (-2.535, 2.155)], [(-2.185, 2.155), (-2.535, 2.155)], [(-2.185, 1.255), (-2.535, 1.255)],
        [(-2.285, 0.575), (-2.285, 0.75), (-2.285, 0.915)], [(-2.535, 0.575), (-2.535, 0.75), (-2.535, 0.915)], [(-2.285, 0.575), (-2.535, 0.575)], [(-2.285, 0.915), (-2.535, 0.915)],
    ]
    gate = [[(0.0, 0.635), (0.4, 0.635), (0.785, 0.635)], [(0.785, 0.635), (0.785, 1.3), (0.785, 2.185)], [(0.0, 2.185), (0.4, 2.185), (0.785, 2.185)], [(0.008, 0.635), (0.008, 1.3), (0.008, 2.185)]]
    dlo = [(1.515, 1.42, 0.04), (1.36, 1.68, 0.3), (1.15, 2.0, 0.08), (0.36, 1.995, 0.06), (0.32, 1.7, 0.3), (0.32, 1.41, 0.05), (1.0, 1.385, 0.6)]
    screen = [(0.0, 2.045, 0), (0.72, 2.01, 0.08), (0.80, 1.72, 0.4), (0.86, 1.47, 0.06), (0.0, 1.42, 0)]
    back = None
    head = [(0.68, 0.90, 0.03), (0.68, 1.08, 0.03), (0.95, 1.09, 0.08), (1.16, 1.09, 0.03), (1.17, 0.98, 0.04), (1.12, 0.90, 0.04)]
    tail_lamp = [(0.86, 0.70, 0.02), (0.86, 1.10, 0.02), (0.985, 1.10, 0.02), (0.985, 0.70, 0.02)]
    grille = [(-1, 1.09), (0.0, 1.09, 0), (0.53, 1.09, 0.04), (0.60, 0.95, 0.05), (0.54, 0.77, 0.04), (0.0, 0.76, 0), (-1, 0.76)]
    intake = Pickup.intake
    side_panels = [('satin', [(-2.70, 0.40), (-2.70, 0.545), (0.02, 0.545), (0.02, 0.40)]), ('red', [(-2.8, 0.99), (-2.8, 1.15), (1.30, 1.15), (1.62, 1.09), (1.62, 1.05), (1.30, 0.99)]), ('blue', [(-2.8, 1.17), (-2.8, 1.205), (1.30, 1.205), (1.30, 1.17)])]
    bonnet_edge = [(0, 1.155), (0.35, 1.16), (0.60, 1.17), (0.80, 1.20), (0.95, 1.24)]
    bonnet_side = [(0.80, 2.32), (0.83, 2.12), (0.845, 1.92), (0.85, 1.70)]
    doors = [[(1.08, 0.47), (1.08, 0.66), (1.20, 0.88), (1.45, 1.03), (1.57, 1.17), (1.585, 1.36)], [(0.21, 0.47), (0.21, 1.0), (0.21, 1.6), (0.22, 2.02), (0.32, 2.085), (0.95, 2.08)]]
    door_foot = [(1.08, 0.47), (0.21, 0.47)]
    handles = [(0.34, 1.27)]
    bumper_f, bumper_r = Pickup.bumper_f, [(0.0, 0.52), (0.4, 0.52), (0.9, 0.52)]
    plate_f, plate_r = 0.58, 0.80
    belt = 1.405
    screen_bow = 0.06
    rows, dash = (0.70, None), (1.58, 1.12)
    reach = 2.4

    def setup(s):
        s.top = Curve([(-2.7, 2.05), (-0.6, 2.16), (0.75, 2.175), (1.06, 2.155), (1.20, 2.07), (1.38, 1.80), (1.56, 1.52), (1.655, 1.395), (1.80, 1.35), (2.1, 1.305), (2.36, 1.235), (2.54, 1.12), (2.66, 0.94)], 0.035)
        s.crown = Curve([(-2.6, 0.03), (0.2, 0.035), (0.9, 0.07), (1.5, 0.11), (2.1, 0.08), (2.6, 0.06)], 0.1)
        s.plan = Curve([(-2.65, -0.03), (-1.6, 0.0), (0.8, 0.0), (1.3, -0.008), (1.8, -0.025), (2.2, -0.055), (2.65, -0.12)], 0.12)
        s.sect = Curve([(0.25, 0.93), (0.38, 0.965), (0.5, 0.99), (0.7, 1.0), (0.95, 1.005), (1.2, 1.0), (1.42, 0.985), (1.75, 0.95), (2.0, 0.915), (2.2, 0.88)], 0.02)
        s.nose = Curve([(0.25, 2.50), (0.36, 2.57), (0.44, 2.645), (0.6, 2.66), (0.7, 2.645), (0.85, 2.635), (1.0, 2.605), (1.10, 2.54), (1.16, 2.50), (1.26, 2.38), (1.38, 2.15), (1.55, 2.05), (2.5, 2.05)], 0.02)
        s.tail = Curve([(0.25, -2.45), (0.38, -2.55), (0.6, -2.56), (1.2, -2.56), (2.3, -2.55)], 0.02)
        s.cf = Curve([(0, 0), (0.25, 0.006), (0.5, 0.03), (0.7, 0.07), (0.86, 0.135), (0.97, 0.25), (1.07, 0.45)], 0.03)
        s.cr = Curve([(0, 0), (0.7, 0.01), (1.07, 0.1)], 0.03)
        # Chevrons across the back doors, rising to the middle.
        s.panels = [Pickup.panels[0], ('black', [(0.10, 1.46, 0.04), (0.10, 1.98, 0.04), (0.70, 1.98, 0.04), (0.70, 1.46, 0.04)], -1)]
        for k in range(-5, 12):
            u0 = 0.55 + k * 0.17
            o = clip_y([(0.02, u0), (0.02, u0 + 0.17), (0.775, u0 + 0.17 - 0.755), (0.775, u0 - 0.755)], 0.65, 1.36)
            if len(o) > 2:
                s.panels.append(('lime' if k % 2 else 'red', [(a, b, 0) for a, b in o], -1))

    def __call__(s, x, y, z):
        f = Van.__call__(s, x, y, z)
        z0, z1, y0, y1, w = s.BOX
        ax = np.abs(x)
        k = 0.075
        side = ax - w - relief(z, y, s.PLATES)
        b = smax(smax(smax(side, y - y1, k), smax(z - z1, z0 - z - relief(ax, y, s.BACK), k), k), y0 - y, 0.03)
        return smin(f, b, 0.01)

    def extra(s, _):
        out = []
        step = Patch('plastic', 2)
        step.box((0.90, 0.375, 0.14), (1.0, 0.41, 1.04), 0.015)
        out.append(step)
        z0, z1, y0, y1, w = s.BOX
        t = Patch('satin', 2)
        # A drip rail along the box's top edge, the tread-plate step at its back, grab rails by the doors.
        t.box((w - 0.004, y1 - 0.10, z0 + 0.06), (w + 0.014, y1 - 0.078, z1 - 0.06), 0.003)
        t.box((-0.0, 0.42, z0 - 0.09), (0.90, 0.452, z0 + 0.06), 0.006)
        rail(t, [(0.055, 1.42, z0 + 0.012), (0.055, 1.42, z0 - 0.035), (0.055, 1.90, z0 - 0.035), (0.055, 1.90, z0 + 0.012)], 0.010)
        rail(t, [(w - 0.01, 1.22, -0.57), (w + 0.040, 1.22, -0.57), (w + 0.040, 1.86, -0.57), (w - 0.01, 1.86, -0.57)], 0.011)
        h = Patch('plastic', 1)
        # The step's rubber buffers, the hinges of the doors, a rub rail along the flank.
        h.box((0.90, 0.38, z0 - 0.095), (1.0, 0.50, z0 + 0.03), 0.018)
        h.box((-0.0, 0.40, z0 - 0.094), (0.90, 0.421, z0 + 0.04), 0.004)
        for y in (0.80, 1.42, 2.02):
            h.box((0.79, y - 0.05, z0 - 0.012), (0.835, y + 0.05, z0 + 0.02), 0.006)
        for a, b in ((z1 - 0.02, -s.a + 0.57), (-s.a - 0.57, z0 + 0.03)):
            h.box((w - 0.004, 0.945, b), (w + 0.020, 0.978, a), 0.008)
        out += flares(s, lambda y, z: w, 0.030, 0.075)
        # The lockers' latches; a vent low in the header; the unit on the roof.
        for z, y in ((-0.455, 1.36), (-2.245, 1.42), (-2.335, 0.75)):
            out += latch(w - 0.013, y, z)
        g = Patch('plastic', 1)
        for k in range(5):
            g.box((w + 0.006, 1.30 + k * 0.022, -2.02), (w + 0.018, 1.311 + k * 0.022, -1.82), 0.002)
        a = Patch('paint', 2)
        a.box((-0.0, y1 - 0.02, -2.05), (0.42, y1 + 0.065, -1.30), 0.03)
        # Side markers.
        m = Patch('amber', 1)
        for z in (-0.12, -2.52):
            m.box((w - 0.002, 0.862, z - 0.04), (w + 0.010, 0.890, z + 0.04), 0)
        # The wall between the cab and the module.
        wall = Patch('carpet', 2)
        wall.box((-0.0, 0.50, 0.03), (0.90, 2.02, 0.07), 0)
        return out + [wall] + arm_mirror(s, 1.40, 1.36) + [t, h, g, a, m]


class SwatVan(Slab):
    """An armoured truck: flat plates, a bonnet, small thick windows, ports in its flanks and a ram on its nose."""
    spec, WIDTH = 'swat', 2.3
    L, HW, H, R = 5.8, 1.14, 2.6, 0.45
    BOTTOM = 0.42
    ARCH = 0.075
    clad = None
    bars, bar_step = 'plastic', 0.045
    # Armour plates bolted to its flank (z, z, y, y, out): over the lockers, along the body, behind the back wheel.
    PLATES = [(-1.10, 0.80, 0.60, 1.40, 0.016), (-2.80, 0.80, 1.47, 2.36, 0.016), (-2.80, -2.37, 0.66, 1.40, 0.016), (-0.95, 0.30, 0.70, 1.30, -0.012)]

    def build(s):
        taper = lambda y, z: 1.098 - 0.13 * np.clip((y - 1.42) / 1.05, 0, 1) + relief(z, y, s.PLATES)
        hood = lambda y, z: 1.09 - 0.05 * np.clip((z - 1.6) / 1.3, 0, 1) - 0.05 * np.clip((y - 1.05) / 0.35, 0, 1)
        return [Solid([(-2.89, 0.46), (-2.89, 1.40), (-2.80, 2.42), (-2.74, 2.475), (1.54, 2.475), (2.04, 1.44), (2.08, 1.2), (2.08, 0.42), (-2.7, 0.42)], taper, 0.05, 0.05),
                Solid([(1.6, 0.46), (1.6, 1.445), (2.15, 1.42), (2.62, 1.29), (2.82, 1.10), (2.82, 0.62), (2.70, 0.46)], hood, 0.07, 0.07, 0.05, 1.5)]

    dlo = [(1.84, 1.55, 0.03), (1.58, 2.10, 0.03), (0.98, 2.10, 0.04), (0.98, 1.55, 0.04)]
    screen = [(0.0, 2.20, 0), (0.86, 2.20, 0.04), (0.90, 1.62, 0.04), (0.0, 1.62, 0)]
    screen_post = 0.035
    back = None
    belt = 1.55
    head = [(0.68, 0.90, 0.03), (0.68, 1.08, 0.03), (0.97, 1.08, 0.03), (0.97, 0.90, 0.03)]
    tail_lamp = [(0.93, 0.85, 0.02), (0.93, 1.25, 0.02), (1.06, 1.25, 0.02), (1.06, 0.85, 0.02)]
    grille = [(-1, 1.10), (0.0, 1.10, 0), (0.56, 1.10, 0.03), (0.56, 0.80, 0.03), (0.0, 0.80, 0), (-1, 0.80)]
    intake = None
    fog = None
    panels = [('plastic', [(-1, 0.72, 0), (1.5, 0.72, 0), (1.5, 0.40, 0), (-1, 0.40, 0)], 1), ('plastic', [(-1, 0.62, 0), (1.5, 0.62, 0), (1.5, 0.40, 0), (-1, 0.40, 0)], -1),
              ('black', [(0.20, 1.70, 0.03), (0.20, 2.05, 0.03), (0.66, 2.05, 0.03), (0.66, 1.70, 0.03)], -1)]
    # (The gun port behind the cab, where the crew fires from: GUN_PORT in src/sim/specs.ts.)
    side_panels = [('black', [(-1.392, 1.56, 0.02), (-1.392, 2.08, 0.02), (-0.406, 2.08, 0.02), (-0.406, 1.56, 0.02)])]
    bonnet_edge = [(0, 1.17), (0.5, 1.17), (1.0, 1.17)]
    bonnet_side = [(0.90, 2.62), (0.92, 2.35), (0.94, 2.10)]
    cowl, cowl_x = None, 0
    doors = [[(1.12, 0.62), (1.13, 0.80), (1.26, 1.06), (1.50, 1.16), (1.96, 1.18), (1.97, 1.45), (1.64, 2.18)], [(0.88, 0.62), (0.88, 1.4), (0.88, 2.18)]]
    door_foot = [(1.12, 0.62), (0.88, 0.62)]
    hinged = 2
    side_lines = [[(0.88, 2.18), (1.64, 2.18)], [(-0.93, 0.72), (-0.93, 1.0), (-0.93, 1.28)], [(0.28, 0.72), (0.28, 1.0), (0.28, 1.28)], [(-0.325, 0.72), (-0.325, 1.0), (-0.325, 1.28)], [(-0.93, 0.72), (0.28, 0.72)], [(-0.93, 1.28), (0.28, 1.28)]]
    gate = [[(0.008, 0.66), (0.008, 1.4), (0.008, 2.30)], [(0.84, 0.66), (0.84, 1.4), (0.82, 2.30)], [(0.0, 0.66), (0.84, 0.66)], [(0.0, 2.30), (0.82, 2.30)]]
    handles = [(1.02, 1.40)]
    bumper_f = [(0.0, 0.73), (0.6, 0.73), (1.3, 0.73)]
    bumper_r = [(0.0, 0.625), (0.6, 0.625), (1.1, 0.625)]
    plate_f, plate_r, plate_z = 0.56, 0.98, 2.89
    mirror = None
    exhausts = []
    rows, dash = (1.0, None), (1.86, 1.46)

    def extra(s, _):
        flank = lambda y, z: s.side_pt(z, y)[0]
        g, st, hooks = Patch('plastic', 2), Patch('satin', 1), Patch('plastic', 0)
        # The bumper: a folded steel beam with its ends cut back, the ram's uprights and two bars on it, tow hooks.
        z = 2.90
        g.box((-0.0, 0.50, z - 0.14), (0.80, 0.70, z - 0.03), 0.018)
        g.box((0.78, 0.52, z - 0.26), (1.10, 0.68, z - 0.08), 0.018)
        g.box((0.38, 0.52, z - 0.06), (0.46, 1.17, z - 0.004), 0.012)
        for y in (0.86, 1.13):
            g.box((-0.0, y - 0.028, z - 0.055), (0.62, y + 0.028, z - 0.009), 0.014)
        rail(hooks, [(0.60, 0.56, z - 0.04), (0.60, 0.535, z + 0.005), (0.60, 0.60, z + 0.012), (0.60, 0.625, z - 0.04)], 0.013)
        # Bars over the lamps.
        for y in (0.945, 1.035):
            q = s.end_pt(0.82, y, 1)
            hooks.box((0.665, y - 0.007, q[2] + 0.012), (0.99, y + 0.007, q[2] + 0.026), 0.003)
        # Running boards on brackets, their tread bright; the step at the back.
        g.box((1.00, 0.385, -0.98), (1.135, 0.425, 0.90), 0.010)
        for z0 in np.arange(-0.85, 0.9, 0.42):
            g.box((0.96, 0.40, z0 - 0.02), (1.05, 0.50, z0 + 0.02), 0.004)
        st.box((1.045, 0.424, -0.94), (1.125, 0.432, 0.86), 0)
        g.box((-0.0, 0.44, -2.935), (0.80, 0.485, -2.80), 0.010)
        # Hinges.
        for z0, y in ((1.945, 1.24), (1.925, 1.47)):
            x = flank(y, z0)
            g.box((x - 0.01, y - 0.055, z0 - 0.025), (x + 0.024, y + 0.055, z0 + 0.03), 0.007)
        for y in (0.85, 1.45, 2.05):
            q = s.end_pt(0.875, y, -1)
            g.box((0.835, y - 0.055, q[2] - 0.026), (0.90, y + 0.055, q[2] + 0.02), 0.007)
        # Grab rails: by the back doors' middle, behind the cab's doors, and along the roof's edge on stanchions.
        q = s.end_pt(0.08, 1.35, -1)
        rail(st, [(0.07, 1.14, q[2]), (0.07, 1.14, q[2] - 0.05), (0.07, 1.58, q[2] - 0.05), (0.07, 1.58, q[2])], 0.012)
        rail(st, [(flank(1.52, 0.70), 1.52, 0.70), (flank(1.52, 0.70) + 0.05, 1.52, 0.70), (flank(2.2, 0.70) + 0.05, 2.20, 0.70), (flank(2.2, 0.70), 2.20, 0.70)], 0.012)
        rail(g, [(0.88, 2.47, 0.62), (0.88, 2.535, 0.55), (0.88, 2.535, -2.55), (0.88, 2.47, -2.62)], 0.015, 5)
        for z0 in (-1.7, -0.75):
            rail(g, [(0.88, 2.46, z0), (0.88, 2.535, z0)], 0.011, 6)
        # The roof: a hatch on its coaming, the vent of its fans.
        hatch = Patch('paint', 1)
        hatch.box((-0.0, 2.465, -1.95), (0.36, 2.495, -1.15), 0.010)
        hatch.box((-0.0, 2.492, -1.92), (0.33, 2.522, -1.18), 0.014)
        hatch.box((-0.0, 2.465, -0.55), (0.30, 2.545, 0.10), 0.03)
        # Bolts round the armour plates.
        b = Patch('plastic', 0)
        spots = []
        for z0, z1, y0, y1, d in s.PLATES:
            if d < 0:
                continue
            for y in (y0 + 0.035, y1 - 0.035):
                spots += [(z, y) for z in np.linspace(z0 + 0.05, z1 - 0.05, max(2, round((z1 - z0) / 0.30)))]
            for z in (z0 + 0.035, z1 - 0.035):
                spots += [(z, y) for y in np.linspace(y0 + 0.2, y1 - 0.2, max(1, round((y1 - y0 - 0.4) / 0.28) + 1))]
        clear = lambda z, y: math.hypot(y - s.R, abs(z) - s.a) > s.R + s.ARCH + 0.11
        bolts(b, flank, [q for q in spots if clear(*q)], 0.012, 0.009)
        # Armoured frames: round the ports, the cab's window and the back's.
        f = Patch('plastic', 1)
        x = lambda y: s.side_pt(-0.9, y)[0]
        for y in (1.53, 2.11):
            f.box((x(y) - 0.02, y - 0.026, -1.435), (x(y) + 0.026, y + 0.026, -0.365), 0.007)
        for z0 in (-1.412, -0.388):
            f.box((x(2.1) - 0.02, 1.53, z0 - 0.026), (x(1.55) + 0.024, 2.11, z0 + 0.026), 0.007)
        w = [(z, y) for z, y, _ in s.dlo]
        for (za, ya), (zb, yb) in zip(w, w[1:] + w[:1]):
            rail(f, [(flank(ya, za) + 0.004, ya, za), (flank(yb, zb) + 0.004, yb, zb)], 0.020, 4)
        o = [s.end_pt(px, py, -1) for px, py, _ in ((0.20, 1.70, 0), (0.20, 2.05, 0), (0.66, 2.05, 0), (0.66, 1.70, 0))]
        for a, c in zip(o, o[1:] + o[:1]):
            rail(f, [a, c], 0.017, 4)
        # Latches of the lockers under the body.
        out = latch(flank(1.0, -0.33) - 0.002, 1.02, -0.27) + latch(flank(1.0, -0.33) - 0.002, 1.02, -0.38)
        # Side markers.
        m = Patch('amber', 1)
        for z0 in (0.70, -2.70):
            m.box((flank(0.72, z0) - 0.004, 0.705, z0 - 0.045), (flank(0.72, z0) + 0.010, 0.735, z0 + 0.045), 0)
        # Its word, on both flanks behind the ports.
        word = Patch('white', 1)
        word.whole = True
        V, T = glyphs('POLICE', 0.21, 3)
        for sg in (1, -1):
            word.tris(np.array([(sg * (flank(1.72 + y, -2.08) + 0.004), 1.72 + y, -2.08 - sg * x) for x, y in V])[T])
        return [g, st, hooks, hatch, b, f, m, word] + out + flares(s, lambda y, z: 1.094, 0.044, 0.085, square=0.05) + arm_mirror(s, 1.90, 1.32, 0.19, 0.36, 0.10, 0.10, 0.24, 0.10)


class FireEngine(Slab):
    """A city pumper, its cab over the engine: a flat upright front under a deep screen, the front doors ahead of the wheels and the
    crew's behind them, then the pump panel, lockers behind shutters and a ladder."""
    spec, WIDTH = 'firetruck', 2.45
    L, HW, H, R = 8.2, 1.215, 2.9, 0.5
    BOTTOM = 0.42
    ARCH = 0.08
    bars, bar_step = 'chrome', 0.07
    clad = None
    grille_to = 0.60
    join = 0.012
    zmid = 2.4  # in the cab: the glass's foot is looked for from here on, past the gap behind it

    def build(s):
        cab = lambda y, z: 1.205 - 0.055 * np.clip((y - 1.55) / 1.0, 0, 1) ** 1.4
        return [Solid([(0.98, 0.46), (0.98, 2.50), (1.06, 2.565), (3.66, 2.565), (3.80, 2.50), (3.898, 1.30), (3.5, 0.46)], cab, 0.075, 0.10),
                # (Its front below the screen stands a little proud. Both are flat, as such cabs' two-piece screens are.)
                Solid([(3.2, 0.46), (3.2, 1.385), (3.90, 1.385), (3.945, 1.34), (3.945, 0.54), (3.89, 0.46)], cab, 0.03, 0.10),
                Solid([(-4.08, 0.50), (-4.08, 2.33), (0.93, 2.33), (0.93, 0.42), (-3.9, 0.42)], 1.215, 0.03, 0.035)]

    dlo = [(3.665, 1.70, 0.05), (3.60, 2.34, 0.07), (1.14, 2.34, 0.06), (1.14, 1.70, 0.05)]
    bpillar = [(2.64, 1.5), (2.50, 1.5), (2.50, 2.5), (2.64, 2.5)]
    quarter = [(2.00, 1.5), (1.86, 1.5), (1.86, 2.5), (2.00, 2.5)]
    screen = [(0.0, 2.40, 0), (1.03, 2.385, 0.08), (1.09, 1.46, 0.08), (0.0, 1.42, 0)]
    screen_bow = 0.0
    back = None
    belt = 1.70
    screen_post = 0.022
    head = [(0.74, 0.80, 0.03), (0.74, 1.00, 0.03), (1.16, 1.00, 0.04), (1.16, 0.80, 0.04)]
    tail_lamp = [(1.00, 0.95, 0.02), (1.00, 1.38, 0.02), (1.15, 1.38, 0.02), (1.15, 0.95, 0.02)]
    grille = [(-1, 1.13), (0.0, 1.13, 0), (0.60, 1.13, 0.05), (0.60, 0.78, 0.05), (0.0, 0.78, 0), (-1, 0.78)]
    intake = fog = None
    # The white band along the cab, and the chevrons on the back in red and lime.
    side_panels = [('white', [(0.95, 1.115), (0.95, 1.255), (3.80, 1.255), (3.80, 1.115)]), ('satin', [(0.98, 0.40), (0.98, 0.60), (1.86, 0.60), (1.86, 0.40)]), ('satin', [(3.08, 0.40), (3.08, 0.60), (4.0, 0.60), (4.0, 0.40)])]
    bonnet_edge = None
    bonnet_side = None
    cowl, cowl_x = None, 0
    doors = [[(3.66, 0.62), (3.66, 1.2), (3.655, 1.6), (3.60, 2.40)], [(3.09, 0.62), (3.03, 0.82), (2.86, 1.03), (2.68, 1.14), (2.58, 1.20), (2.57, 1.5), (2.57, 2.40)]]
    door_foot = [(3.66, 0.62), (3.09, 0.62)]
    hinged = 2
    side_lines = [[(2.57, 2.40), (3.60, 2.40)], [(1.83, 0.62), (1.83, 1.5), (1.83, 2.40)], [(1.07, 0.62), (1.07, 1.5), (1.07, 2.40)], [(1.07, 2.40), (1.83, 2.40)], [(1.07, 0.62), (1.83, 0.62)]]
    gate = []
    handles = [(2.70, 1.50), (1.20, 1.50)]
    bumper_f = [(0.0, 0.70), (0.6, 0.70), (1.2, 0.70)]
    bumper_r = [(0.0, 0.60), (0.6, 0.60), (1.1, 0.60)]
    plate_f, plate_r, plate_z = 0.54, 0.78, 4.10
    mirror = None
    exhausts = []
    rows, dash, shelf = (2.72, 1.40), (3.80, 3.24), None

    def setup(s):
        Slab.setup(s)
        # Chevrons: stripes 15 cm wide rising to the ladder in the middle.
        s.panels = []
        for k in range(-4, 16):
            u0 = 0.70 + k * 0.17
            o = [(0.30, u0 + 0.30), (0.30, u0 + 0.47), (0.96, u0 + 0.47 - 0.66), (0.96, u0 + 0.30 - 0.66)]
            o = clip_y(o, 1.02, 2.24)
            if len(o) > 2:
                s.panels.append(('lime' if k % 2 else 'red', [(a, b, 0) for a, b in o], -1))

    def extra(s, _):
        out = []
        w = 1.215
        # A deep chromed bumper on a short extension, its siren and tow eyes.
        b = Patch('chrome', 2)
        G = []
        # (Seen from above: a shallow bow, then round corners of 22 cm back along the wings.)
        path = [(x, 4.10 - 0.05 * (x / 0.97) ** 2, 0.0) for x in np.linspace(0, 0.97, 7)]
        path += [(0.97 + 0.22 * math.sin(t), 3.83 + 0.22 * math.cos(t), t) for t in np.linspace(0.2, math.pi / 2, 7)] + [(1.19, 3.745, math.pi / 2)]
        for x, z, t in path:
            G.append([(x - d * math.sin(t), y, z - d * math.cos(t)) for d, y in ((0.20, 0.40), (0.03, 0.40), (0.008, 0.408), (0, 0.43), (0, 0.65), (0.008, 0.672), (0.03, 0.68), (0.20, 0.68))])
        b.grid(np.array(G))
        out.append(two_sided(b))
        tread = Patch('satin', 2)
        tread.box((-0.0, 0.672, 3.80), (1.02, 0.688, 3.99), 0)
        # (The frame's extension, which fills the bumper out.)
        k = Patch('plastic', 2)
        k.box((-0.0, 0.41, 3.74), (0.95, 0.672, 4.0), 0.004)
        k.box((0.90, 0.41, 3.74), (1.172, 0.672, 3.83), 0.004)
        # A hose tray let into its deck, with a folded line in it.
        k.box((-0.0, 0.686, 3.84), (0.36, 0.715, 3.99), 0.006)
        h = Patch('cloth', 0)
        for n in range(3):
            h.box((-0.0, 0.713 + n * 0.022, 3.855 + n * 0.006), (0.33 - n * 0.02, 0.734 + n * 0.022, 3.975 - n * 0.006), 0.009)
        # (Its ends.)
        tread.box((1.0, 0.402, 3.735), (1.188, 0.678, 3.755), 0.006)
        # Its siren, and the air horns.
        c = Patch('chrome', 1)
        rail(c, [(0.71, 0.765, 3.90), (0.71, 0.765, 4.02)], 0.062, 8)
        rail(c, [(0.71, 0.765, 4.01), (0.71, 0.765, 4.04)], 0.070, 8)
        d0 = Patch('black', 1)
        d0.disc((0.71, 0.765, 4.042), (0, 0, 1), 0.056, 12)
        c.disc((0.71, 0.765, 4.045), (0, 0, 1), 0.026, 8)
        out += [tread, k, h, c, d0]
        # The grille's bright surround and the bar down its middle.
        g = Patch('chrome', 2)
        o = [s.end_pt(x, y, 1) + [0, 0, 0.004] for x, y in ((0, 1.145), (0.3, 1.145), (0.58, 1.145), (0.615, 1.11), (0.615, 0.95), (0.615, 0.80), (0.58, 0.765), (0.3, 0.765), (0, 0.765))]
        rail(g, smooth_line(o, 0.055), 0.024, 6)
        out.append(g)
        # Bright trim round the wheel arches.
        out += flares(s, lambda y, z: 1.200 if z > 0 else 1.208, 0.016, 0.055, 'chrome', lod=1, n=20)
        # The wipers, standing in the screen's lower corners.
        wiper = Patch('plastic', 1)
        for x0, x1 in ((0.95, 0.42), (0.30, -0.22)):
            p0, p1 = s.end_pt(x0, 1.38, 1), s.end_pt(max(x1, 0.0), 1.56, 1)
            rail(wiper, [p0 + [0, 0, 0.012], (x1, 1.56, p1[2] + 0.024)], 0.009, 4)
        # A light panel under the screen: its frame, and a grab rail over the grille.
        g = Patch('chrome', 1)
        q = s.end_pt(0.4, 1.31, 1)
        rail(g, [(0, 1.31, q[2] + 0.05), (0.84, 1.31, q[2] + 0.045), (0.86, 1.31, q[2] - 0.02)], 0.013, 6)
        out += [wiper, g]
        # Warning lights on the wings.
        a = Patch('amber', 1)
        q = s.side_pt(3.76, 1.02)
        a.box((q[0] - 0.012, 0.99, 3.71), (q[0] + 0.012, 1.05, 3.79), 0.006)
        out.append(a)
        out += arm_mirror(s, 3.70, 1.66, 0.20, 0.46, 0.10, 0.09, 0.30, 0.10)
        # The pump panel: brushed steel with gauges, valves and hose caps.
        p = Patch('satin', 2)
        p.box((w - 0.05, 0.70, 0.36), (w + 0.012, 2.20, 0.90), 0.006)
        out.append(p)
        d = Patch('black', 1)
        c = Patch('chrome', 1)
        for y, z, r in ((1.95, 0.76, 0.07), (1.95, 0.50, 0.07), (1.72, 0.78, 0.045), (1.72, 0.63, 0.045), (1.72, 0.48, 0.045)):
            c.disc((w + 0.016, y, z), (1, 0, 0), r + 0.012, 12)
            d.disc((w + 0.02, y, z), (1, 0, 0), r, 12)
        for y, z, r in ((1.02, 0.76, 0.075), (1.02, 0.50, 0.075), (1.32, 0.76, 0.05), (1.32, 0.50, 0.05)):
            rail(c, [(w, y, z), (w + 0.075, y, z)], r, 8)
            c.disc((w + 0.076, y, z), (1, 0, 0), r, 8)
        c2 = Patch('chrome', 0)
        for k in range(6):
            c2.box((w + 0.008, 1.50, 0.40 + k * 0.08), (w + 0.05, 1.53, 0.42 + k * 0.08), 0)
        out += [d, c, c2]
        # Lockers.
        out += shutter(s, -0.72, 0.28, 0.74, 2.20, w, 0.08)
        out += shutter(s, -1.80, -0.80, 0.74, 2.20, w, 0.08)
        out += shutter(s, -3.00, -1.90, 1.20, 2.20, w, 0.08)
        out += shutter(s, -3.98, -3.10, 1.20, 2.20, w, 0.08)
        k = Patch('satin', 2)
        # Tread plate along the sills and a step at the tail.
        k.box((w - 0.03, 0.42, -1.86), (w + 0.008, 0.66, 0.92), 0)
        k.box((w - 0.03, 0.42, -4.05), (w + 0.008, 0.66, -3.12), 0)
        k.box((-0.0, 0.40, -4.14), (1.10, 0.46, -3.95), 0.008)
        k.box((w - 0.10, 0.36, 3.10), (w - 0.005, 0.41, 3.68), 0.008)
        k.box((w - 0.10, 0.36, 1.02), (w - 0.005, 0.41, 1.84), 0.008)
        # Grab rails by the doors and along the hose bed.
        g = Patch('satin', 1)
        out.append(g)
        for z in (2.50, 1.90):
            rail(g, [(1.19, 1.35, z), (w + 0.03, 1.37, z), (w + 0.02, 2.08, z), (s.side_pt(z, 2.10)[0] - 0.01, 2.10, z)], 0.014, 5)
        rail(k, [(w - 0.06, 2.46, -4.0), (w - 0.06, 2.46, -0.68)], 0.02, 4)
        for z in (-3.98, -3.2, -2.4, -1.52, -0.7):
            rail(k, [(w - 0.06, 2.32, z), (w - 0.06, 2.46, z)], 0.014, 4)
        # The ladder up the back.
        rail(k, [(0.20, 0.98, -4.13), (0.20, 2.42, -4.13)], 0.018, 5)
        for y in np.arange(1.08, 2.4, 0.28):
            rail(k, [(0, y, -4.13), (0.20, y, -4.13)], 0.012, 4)
        out.append(k)
        # The ladder on the roof: two rails and rungs, over dark hose.
        l = Patch('satin', 2)
        l.box((0.34, 2.44, -4.0), (0.40, 2.54, -0.62), 0)
        for z in np.arange(-3.9, -0.7, 0.32):
            rail(l, [(0, 2.49, z), (0.36, 2.49, z)], 0.016, 4)
        out.append(l)
        h = Patch('dash', 2)
        h.box((-0.0, 2.32, -3.95), (1.05, 2.40, -0.60), 0)
        out.append(h)
        # The foot of the water cannon, on the body's roof over the pump.
        f = Patch('satin', 2)
        f.lathe([(2.31, 0.20), (2.36, 0.19), (2.375, 0.11), (2.62, 0.085)], 14, (0, 0, -0.05), 1)
        f.whole = True
        out.append(two_sided(f))
        out[-1].whole = True
        # Marker lamps on the cab's brow.
        a = Patch('amber', 1)
        for x in (0.0, 0.30, 0.85):
            q = s.top_pt(x, 3.74)
            a.box((x - (0.05 if x else 0.0), q[1] - 0.015, 3.72), (x + 0.05, q[1] + 0.025, 3.76), 0)
        out.append(a)
        return out


class Bus(Slab):
    """A low-floor city bus: a deep windscreen under its sign, a black band of windows, the engine's grille behind."""
    spec, WIDTH = 'bus', 2.6
    L, HW, H, R = 11.5, 1.285, 3.2, 0.5
    BOTTOM = 0.27
    ARCH = 0.07
    MESH = 0.02
    clad = None
    reach = 3.4
    bars, bar_step = 'black', 0.05
    mirror = None

    def build(s):
        w = lambda y, z: 1.285 - 0.075 * np.clip((y - 1.3) / 1.7, 0, 1) ** 2
        roof = lambda y, z: 1.03
        return [Solid([(-5.72, 0.32), (-5.735, 1.0), (-5.70, 2.75), (-5.58, 2.96), (5.52, 2.96), (5.66, 2.70), (5.735, 1.30), (5.735, 0.40), (5.66, 0.28), (-5.55, 0.28)], w, 0.16, 0.17, 0.13, 3.6),
                # Pods on the roof: the air conditioning and the batteries.
                Solid([(-4.6, 2.90), (-4.45, 3.17), (-1.7, 3.17), (-1.5, 2.90)], roof, 0.06, 0.08), Solid([(0.6, 2.90), (0.8, 3.12), (3.0, 3.12), (3.2, 2.90)], roof, 0.06, 0.08)]

    dlo = [(5.28, 1.22, 0.10), (5.24, 2.50, 0.12), (-5.30, 2.50, 0.12), (-5.30, 1.22, 0.10)]
    posts = [4.18, 2.72, 1.26, -0.20, -1.66, -3.12, -4.42]
    bpillar = quarter = None
    screen = [(0.0, 2.80, 0), (1.06, 2.78, 0.12), (1.13, 1.05, 0.14), (0.0, 0.98, 0)]
    back = [(0.0, 2.55, 0), (0.92, 2.53, 0.10), (0.96, 1.72, 0.10), (0.0, 1.70, 0)]
    belt = 1.25
    head = [(0.72, 0.70, 0.04), (0.74, 0.86, 0.05), (1.02, 0.94, 0.08), (1.30, 0.97, 0.04), (1.31, 0.84, 0.05), (1.12, 0.70, 0.08)]
    tail_lamp = [(1.02, 0.90, 0.04), (1.02, 1.50, 0.05), (1.20, 1.50, 0.05), (1.22, 0.90, 0.04)]
    grille = None
    intake = [(-1, 0.52), (0.0, 0.52, 0), (0.70, 0.52, 0.04), (0.74, 0.38, 0.04), (0.0, 0.37, 0), (-1, 0.37)]
    fog = [(0.86, 0.56, 0.03), (1.08, 0.58, 0.03), (1.08, 0.46, 0.03), (0.88, 0.45, 0.03)]
    panels = [('mesh', [(-1, 1.42, 0), (0.86, 1.42, 0.04), (0.86, 0.84, 0.04), (-1, 0.84, 0)], -1)]
    # The band in a second colour sweeping down along the flank.
    side_panels = [('white', [(5.40, 0.98), (5.40, 1.08), (-5.60, 1.08), (-5.60, 0.98)])]
    bonnet_edge = bonnet_side = None
    cowl, cowl_x = None, 0
    doors = [[(4.0, 0.36), (4.0, 0.7), (4.0, 1.0)], [(2.0, 0.36), (2.0, 0.7), (2.0, 1.0)]]
    door_foot = [(4.0, 0.96), (2.0, 0.96)]
    hinged = 0
    # The front door's two leaves (on the kerb side alone), each hinged at its own outer edge.
    hinges = [[[z, 0.32], [z, 1.3], [z, 2.27]] for z in (5.21, 4.78, 4.35)]
    side_lines = [[(z, 0.36), (z, 0.7), (z, 0.96)] for z in (0.4, -1.2, -2.4, -4.5)] + [[(0.4, 0.96), (-2.4, 0.96)], [(-4.5, 0.96), (-5.5, 0.96)]]
    gate = []
    handles = []
    bumper_f = [(0.0, 0.62), (0.7, 0.62), (1.6, 0.66)]
    bumper_r = [(0.0, 0.60), (0.7, 0.60), (1.5, 0.60)]
    plate_f, plate_r = 0.56, 0.72
    exhausts = []
    rows = None

    def extra(s, _):
        out = []
        f = Patch('mesh', 1)
        # Slats over the engine.
        sl = Patch('plastic', 1)
        z = s.end_pt(0.3, 1.1, -1)[2]
        for y in np.arange(0.90, 1.40, 0.075):
            sl.box((-0.0, y - 0.008, z - 0.018), (0.84, y + 0.016, z + 0.006), 0)
        out.append(sl)
        # The kerb side's doors (-x): two leaves of dark glass in black frames, front and middle.
        for z0, z1 in ((4.36, 5.20), (-0.50, 0.68)):
            x0 = lambda y: -(s.side_pt((z0 + z1) / 2, y)[0] + 0.008)
            k, g = Patch('plastic', 2), Patch('black', 2)
            m = (z0 + z1) / 2
            ys = (0.34, 0.98, 1.62, 2.24)
            for a, b in ((z0, m - 0.012), (m + 0.012, z1)):
                g_ = np.array([[[x0(y), y, z] for z in np.linspace(a, b, 3)] for y in ys])
                g.grid(g_)
                for za in (a, b - 0.035):
                    for y_a, y_b in zip(ys, ys[1:]):
                        k.box((min(x0(y_a), x0(y_b)) - 0.014, y_a, za), (max(x0(y_a), x0(y_b)) + 0.02, y_b, za + 0.035), 0)
                for y in (0.34, 1.04, 2.22):
                    k.box((x0(y) - 0.014, y - 0.02, a), (x0(y) + 0.03, y + 0.02, b), 0)
                rail(k, [(x0(1.0) - 0.03, 0.95, (a + b) / 2), (x0(1.5) - 0.03, 1.5, (a + b) / 2)], 0.012, 6)
            for p in (k, g):
                p.whole = True
            out += [k, outward(g)]
        # Mirrors hung forward from the screen's top corners.
        m = Patch('plastic', 2)
        rail(m, smooth_line([(1.12, 2.62, 5.50), (1.30, 2.58, 5.74), (1.36, 2.36, 5.80)], 0.08), 0.018, 7)
        m.box((1.27, 1.86, 5.72), (1.47, 2.36, 5.84), 0.03)
        r = Patch('mirror', 1)
        r.box((1.29, 1.89, 5.712), (1.45, 2.33, 5.722), 0)
        out += [m, r]
        # Wipers.
        w = Patch('plastic', 1)
        for a, b in (((0.10, 1.05), (0.75, 1.22)),):
            p, q = s.end_pt(*a, 1), s.end_pt(*b, 1)
            rail(w, [p + [0, 0, 0.015], q + [0, 0, 0.02]], 0.009, 5)
        out.append(w)
        # The saloon: a dark floor, rows of seats, the driver's cab and yellow poles.
        c, d, y_ = Patch('cloth', 1), Patch('dash', 1), Patch('amber', 1)
        for z0, z1 in ((-5.3, -s.a - 0.66), (-s.a + 0.66, s.a - 0.66), (s.a + 0.66, 5.3)):
            d.box((-0.0, 0.40, z0), (1.22, 0.44, z1), 0)
        for z in (-s.a, s.a):
            d.box((-0.0, 0.40, z - 0.66), (0.80, 0.44, z + 0.66), 0)
            d.box((0.80, 0.40, z - 0.66), (0.84, 1.10, z + 0.66), 0)
            d.box((0.80, 1.07, z - 0.66), (1.22, 1.10, z + 0.66), 0)
        for z in np.arange(-4.6, 3.6, 0.80):
            if 1.0 > z > -0.9:
                continue
            for x in (0.55, 0.99):
                c.box((x - 0.20, 0.86, z - 0.02), (x + 0.20, 0.96, z + 0.42), 0.03)
                c.box((x - 0.20, 0.92, z - 0.10), (x + 0.20, 1.58, z), 0.035)
            d.box((0.40, 0.44, z), (1.10, 0.86, z + 0.30), 0)
        for z in (3.4, 0.9, -0.9, -2.6, -4.2):
            rail(y_, [(0.36, 0.44, z), (0.36, 2.60, z)], 0.017, 6)
        rail(y_, [(0.36, 2.30, -4.4), (0.36, 2.30, 3.4)], 0.014, 6)
        d.box((-0.0, 0.44, 5.05), (1.12, 1.18, 5.45), 0.03)
        wall = Patch('dash', 1)
        over = lambda z: 1.08 if min(abs(z - s.a), abs(z + s.a)) < 0.66 else 0.42  # clear of the wheels
        zs = sorted([*np.linspace(-5.4, 5.4, 7), *(k * s.a + d for k in (-1, 1) for d in (-0.661, -0.659, 0.659, 0.661)), *(z for z, _ in (h[0] for h in s.hinges))])
        wall.grid(np.array([[[s.side_pt(z, y)[0] - 0.05, y, z] for y in (over(z), (over(z) + 1.24) / 2, 1.24)] for z in zs]), smooth=False)
        out.append(two_sided(wall))
        cab = Patch('dash', 1)
        cab.box((0.30, 0.44, 3.72), (1.12, 1.95, 3.78), 0.01)
        cab.box((0.36, 0.80, 4.10), (0.82, 0.95, 4.60), 0.04)
        cab.box((0.36, 0.90, 4.02), (0.82, 1.72, 4.13), 0.05)
        cab.whole = True
        return out + [c, d, y_, cab]



class Tractor(Slab):
    """A farm tractor: a narrow bonnet, a tall glass cab between big rear wheels, mudguards, weights and a stack."""
    spec, WIDTH = 'tractor', 2.3
    L, HW, H, R = 4.2, 1.14, 2.9, 0.42
    rear_r, arches = 0.78, False
    cab_half = 0.66
    BOTTOM = 0.5
    view_y = 1.22
    zmid = -0.6
    bars, bar_step = 'plastic', 0.05
    mirror_size, mirror_tall, mirror_cap = 1.0, 1.7, False
    clad = None

    def build(s):
        hood = lambda y, z: 0.40 - 0.05 * np.clip((z - 0.6) / 1.4, 0, 1) - 0.06 * np.clip((y - 1.1) / 0.5, 0, 1) ** 2
        cab = lambda y, z: 0.70 - 0.05 * np.clip((y - 1.9) / 0.8, 0, 1) - 0.12 * np.clip((1.35 - y) / 0.4, 0, 1)
        return [Solid([(2.02, 0.80), (2.08, 1.02), (2.06, 1.30), (1.90, 1.50), (1.5, 1.58), (-0.2, 1.68), (-0.2, 0.80)], hood, 0.12, 0.13, 0.10, 0.8),
                Solid([(0.10, 0.95), (0.16, 1.4), (0.02, 2.66), (-1.70, 2.66), (-1.84, 1.5), (-1.66, 0.95)], cab, 0.06, 0.07, 0.06, -0.6),
                Solid([(0.20, 2.62), (0.24, 2.70), (0.10, 2.85), (-1.76, 2.85), (-1.92, 2.70), (-1.88, 2.62)], 0.76, 0.06, 0.09, 0.05, -0.6)]

    dlo = [(0.08, 1.12, 0.08), (0.08, 1.5, 0.3), (-0.03, 2.56, 0.06), (-1.63, 2.56, 0.06), (-1.74, 1.72, 0.10), (-1.10, 1.62, 0.25), (-0.72, 1.12, 0.12)]
    bpillar = [(-1.02, 1.0), (-1.08, 1.0), (-1.08, 2.6), (-1.02, 2.6)]
    screen = [(0.0, 2.56, 0), (0.56, 2.56, 0.05), (0.58, 1.74, 0.08), (0.0, 1.74, 0)]
    back = [(0.0, 2.56, 0), (0.56, 2.56, 0.05), (0.58, 1.68, 0.08), (0.0, 1.68, 0)]
    belt = 1.52
    head = [(0.10, 1.26, 0.03), (0.12, 1.36, 0.03), (0.34, 1.40, 0.05), (0.40, 1.34, 0.03), (0.34, 1.26, 0.03)]
    tail_lamp = [(0.44, 1.42, 0.02), (0.44, 1.52, 0.02), (0.60, 1.52, 0.02), (0.60, 1.42, 0.02)]
    grille = [(-1, 1.20), (0.0, 1.20, 0), (0.24, 1.20, 0.05), (0.24, 0.88, 0.05), (0.0, 0.88, 0), (-1, 0.88)]
    intake = fog = None
    side_panels = [('black', [(0.20, 1.00, 0.04), (0.20, 1.66, 0.02), (0.12, 2.64, 0.02), (-1.95, 2.64, 0.02), (-1.95, 0.90, 0.02), (0.20, 0.90, 0.02)]),
                   ('mesh', [(1.80, 1.02, 0.06), (1.72, 1.36, 0.08), (0.95, 1.42, 0.08), (0.80, 1.02, 0.06)])]
    panels = [('black', [(-1, 0.9, 0), (0.9, 0.9, 0), (0.9, 2.63, 0), (-1, 2.63, 0)], -1)]
    bonnet_edge = bonnet_side = None
    cowl, cowl_x = None, 0
    doors, side_lines, gate, handles, exhausts = [], [], [], [(-0.30, 1.30)], []
    door_foot = [(0.02, 1.02), (-0.6, 1.02)]
    hinged = 0
    # The cab's door, its rear edge up over the mudguard.
    hinges = [[[0.10, 1.02], [0.12, 1.5], [0.0, 2.58]], [[-0.42, 1.02], [-0.45, 1.34], [-0.72, 1.62], [-1.03, 1.80], [-1.05, 2.58]]]
    bumper_f, bumper_r = [(0.0, 1.225), (0.2, 1.225)], [(0.0, 1.30), (0.4, 1.30)]
    plate_f, plate_r = 1.24, 1.38
    mirror = None
    rows, dash, seat_x = (-0.55, None), (0.02, -0.12), 0

    def extra(s, _):
        a, r = s.a, s.rear_r
        out = []
        # The frame, gearbox and axles.
        u = Patch('under', 2)
        u.box((-0.0, 0.52, -1.75), (0.27, 0.98, 1.55), 0.04)
        u.box((-0.0, 0.36, a - 0.10), (0.78, 0.50, a + 0.10), 0.03)
        u.box((-0.0, 0.62, -a - 0.16), (0.80, 0.94, -a + 0.16), 0.05)
        out.append(u)
        g = Patch('plastic', 2)
        # Weights on the nose, steps up to the cab, the tank beside the frame, mirrors on arms, the drawbar.
        for k in range(5):
            g.box((k * 0.078 + 0.004, 0.52, 1.98), (k * 0.078 + 0.072, 0.84, 2.15), 0.012)
        g.box((-0.0, 0.60, 1.5), (0.20, 0.78, 2.0), 0.01)
        for y, x in ((0.50, 0.86), (0.76, 0.82)):
            g.box((x - 0.20, y, -0.30), (x + 0.02, y + 0.035, 0.12), 0.008)
        g.box((0.84, 0.48, -0.31), (0.87, 1.00, -0.28), 0)
        g.box((0.84, 0.48, 0.09), (0.87, 1.00, 0.12), 0)
        g.box((0.29, 0.52, -0.42), (0.62, 0.92, 0.55), 0.05)
        rail(g, [(0.70, 2.40, 0.06), (0.95, 2.36, 0.20), (0.97, 2.20, 0.20)], 0.013)
        g.box((0.88, 1.86, 0.185), (1.06, 2.22, 0.225), 0.02)
        g.box((-0.0, 0.46, -2.08), (0.05, 0.52, -1.7), 0)
        rail(g, [(0.42, 0.60, -1.75), (0.40, 0.56, -2.08)], 0.022)
        out.append(g)
        m = Patch('mirror', 1)
        m.box((0.895, 1.88, 0.18), (1.045, 2.20, 0.186), 0)
        rail(m, [(0.735, 1.20, 0.13), (0.735, 1.85, 0.08)], 0.012)
        out.append(m)
        # Mudguards round the rear wheels, with a lip turned down outside.
        R = r + 0.15
        f = Patch('paint', 2)
        G = []
        for t in np.linspace(0.62, 2.75, 22):
            c_, s_ = math.cos(t), math.sin(t)
            G.append([(x, r + (R + d) * s_, -a + (R + d) * c_) for x, d in ((0.60, 0.0), (1.08, 0.0), (1.125, -0.012), (1.14, -0.05))])
        f.grid(np.array(G))
        out.append(two_sided(f))
        lamp = Patch('amber', 1)
        lamp.box((0.98, r + R - 0.01, -a - 0.03), (1.08, r + R + 0.05, -a + 0.03), 0.01)
        out.append(lamp)
        # Work lamps on the roof's front, and the exhaust stack at the right of the bonnet.
        w = Patch('chrome', 1)
        w.box((0.50, 2.71, 0.20), (0.66, 2.80, 0.235), 0.01)
        out.append(w)
        st = Patch('chrome', 2)
        st.tube(np.array([(-0.52, 1.30, 0.42), (-0.52, 2.48, 0.42), (-0.52, 2.58, 0.38)]), 0.032, 10)
        st.whole = True
        sh = Patch('plastic', 2)
        sh.tube(np.array([(-0.52, 1.40, 0.42), (-0.52, 1.95, 0.42)]), 0.058, 12)
        sh.whole = True
        return out + [st, sh]


KINDS = {'ambulance': Ambulance, 'swat': SwatVan, 'firetruck': FireEngine, 'bus': Bus, 'tractor': Tractor}
