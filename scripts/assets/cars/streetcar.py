"""The streetcar: a low-floor articulated tram of our own, in three sections that hang together at their joints.

A section's body ends JOINT short of the joint itself, so that two sections can stand at the angle of the tightest rail (11 m);
the bellows between them is drawn by the game, which bends it."""
import math

import numpy as np
from bodies import two_sided
from carkit import Patch, mat
from interior import cushion
from service import Slab, Solid, outward, rail

JOINT = 0.4
W = 1.25
FLOOR = 0.36
ROOF = 3.22
DOOR = 1.36  # a door's width: two leaves, which the game draws (render/streetcarParts.ts), as it does the bellows
LINTEL = 2.56
HEAD = 2.52  # the windows' upper edge
SILL = 1.02

FOOT = 0.13
NOSE = [(3.90, 0.90), (3.89, 0.50), (3.76, FOOT), (-3.90, FOOT), (-3.90, ROOF), (2.45, ROOF), (3.05, 3.03), (3.66, 1.60)]


def width(y, z):
    return W - 0.055 * np.clip((y - 1.0) / 2.1, 0, 1) ** 2 - 0.03 * np.clip((0.6 - y) / 0.4, 0, 1)


class Section(Slab):
    """What the three have in common. `at`: its doors' middles (m ahead of its own middle), on the kerb side alone (-x)."""
    WIDTH, HW, H, R = 2.5, W, 3.30, 0.30
    BOTTOM = 0.09
    ARCH = 0.05
    MESH = 0.02
    arches = False
    reach = 3.4
    mirror = grille = intake = cowl = rows = bpillar = quarter = fog = None
    cowl_x = 0
    clad = None
    # (Lamps an end has not got lie under the road.)
    head = tail_lamp = [(0.5, -1.0, 0), (0.6, -1.0, 0), (0.6, -0.9, 0)]
    screen = back = None
    belt = SILL
    bonnet_edge = bonnet_side = None
    doors, door_foot, hinged, hinges = [], [(0.0, -1.0), (0.1, -1.0)], 0, None
    gate = handles = exhausts = []
    plate_f = plate_r = None
    bumper_f = bumper_r = [(0.0, 0.42), (0.7, 0.42), (1.6, 0.42)]
    at = ()
    trucks = ()
    arches = ()
    seats = ()
    poles = ()

    def __init__(s):
        super().__init__()
        s.a = s.truck
        s.doorways = [(z - DOOR / 2, z + DOOR / 2, 0.20, LINTEL) for z in s.at]

    def saloon(s, z0, z1):
        """Floor, seats, poles and grab rails between z0 and z1 (the left half; mirrored)."""
        d, c, y = Patch('dash', 1), Patch('cloth', 1), Patch('amber', 1)
        d.box((0, FLOOR - 0.04, z0), (W - 0.055, FLOOR, z1), 0)
        for z in s.trucks:
            # Over the wheels the floor has a box on it, with seats back to back.
            d.box((0.50, FLOOR, z - 0.55), (W - 0.10, 0.62, z + 0.55), 0.03)
        for z in s.arches:
            d.box((0.84, FLOOR, z - 0.42), (W - 0.055, 0.70, z + 0.42), 0)
        for z, way in s.seats:
            b = z - way * 0.22
            for x in (0.56, 0.98):
                cushion(c, 0.40, 0.09, 0.44, mat((x, 0.80, z), 0), nu=7, nv=12)
                cushion(c, 0.40, 0.66, 0.08, mat((x, 1.12, b), -way * 0.14), n=3.4, nu=7, nv=12)
            # A grip on the aisle's corner of each seat back.
            rail(y, [(0.365, 1.22, b - way * 0.02), (0.345, 1.36, b - way * 0.04), (0.40, 1.45, b - way * 0.05), (0.48, 1.43, b - way * 0.05)], 0.012, 5)
            d.box((0.50, FLOOR, z - 0.10), (1.04, 0.77, z + 0.10), 0.02)
        for z in s.poles:
            rail(y, [(0.40, FLOOR, z), (0.40, 2.70, z)], 0.017, 6)
        rail(y, [(0.40, 2.06, z0 + 0.3), (0.40, 2.06, z1 - 0.3)], 0.014, 6)
        # The walls below the windows, seen from the other side of the car; and the ceiling with its two lines of light.
        w = Patch('dash', 1)
        ends = [z0, *(q for z in sorted(s.at) for q in (z - DOOR / 2, z + DOOR / 2)), z1]
        for q0, q1 in zip(ends[::2], ends[1::2]):
            w.grid(np.array([[[float(width(v, q)) - 0.05, v, q] for v in (FLOOR, 0.7, SILL)] for q in np.linspace(q0, q1, 3)]), smooth=False)
        # The same over the windows and beside them, and on the end walls round the gangways.
        strip = lambda q0, q1, v0, v1: w.grid(np.array([[[float(width(v, q)) - 0.05, v, q] for v in (v0, v1)] for q in (q0, q1)]), smooth=False)
        strip(z0, z1, LINTEL, 2.72)
        for q0, q1 in ((z0, min(p[0] for p in s.dlo)), (max(p[0] for p in s.dlo), z1)):
            if q1 > q0:
                strip(q0, q1, SILL, LINTEL)
        for end, x, _, top in s.gangways:
            q = z0 if end < 0 else z1
            for x0, x1, v0, v1 in ((x, W - 0.055, FLOOR, 2.72), (0, x, top, 2.72)):
                w.grid(np.array([[[a, v, q] for v in (v0, v1)] for a in (x0, x1)]), smooth=False)
        d.box((0, 2.72, z0), (1.08, 2.76, z1), 0)
        return [d, c, y, two_sided(w)]

    def roof_gear(s, pods, z0, z1):
        """Boxes on the roof behind a low screen along each edge."""
        w, m, k = Patch('white', 1), Patch('mesh', 0), Patch('plastic', 1)
        # (The screen leans in, and slopes down to the roof towards an end of the car.)
        f0, f1 = z0 + (0.9 if z0 < 0 and s.L > 7 and s.at[0] < 0 else 0), z1 - (0.9 if s.L > 7 and s.at[0] > 0 else 0)
        foot, top = [(1.07, ROOF - 0.05, z0), (1.07, ROOF - 0.05, z1)], [(0.98, 3.43, f0), (0.98, 3.43, f1)]
        back = [(0.95, 3.41, f0), (0.95, 3.41, f1)]
        w.add_quads(*np.array([foot[1], foot[0], top[0], top[1]])[:, None])
        w.add_quads(*np.array([top[1], top[0], back[0], back[1]])[:, None])
        w.add_quads(*np.array([back[1], back[0], (0.95, ROOF - 0.05, z0), (0.95, ROOF - 0.05, z1)])[:, None])
        for a, b, h in pods:
            w.box((0, ROOF - 0.03, a), (0.86, ROOF + h, b), 0.05)
            n = max(1, round((b - a) / 0.9))
            for i in range(n):
                q0, q1 = a + (b - a) * (i + 0.18) / n, a + (b - a) * (i + 0.82) / n
                m.box((0, ROOF + h - 0.002, q0), (0.62, ROOF + h + 0.006, q1), 0)
        return [w, m, k]


class Cab(Section):
    """The front section: the driver's cab under a deep raked screen, a door behind it."""
    spec, L = 'streetcar', 7.8
    gangways = ((-1, 0.72, FLOOR - 0.02, 2.36),)
    truck = 1.75
    trucks = (1.75 - 2.2, 1.75 - 2.2 - 1.8)
    at = (0.95,)
    seats = ((-0.98, 1), (-1.72, -1), (-2.42, 1), (-3.12, 1))
    poles = (1.75, 0.15, -1.35, -3.5)

    def build(s):
        return [Solid(NOSE, width, 0.20, 0.13, 0.52, 1.9)]

    dlo = [(2.62, 1.16, 0.12), (2.42, HEAD, 0.14), (-3.72, HEAD, 0.08), (-3.72, SILL, 0.08), (1.9, SILL, 0.2)]
    posts = [1.72, 0.20, -1.35, -2.55]
    screen = [(0.0, 2.92, 0), (0.90, 2.90, 0.10), (1.06, 1.10, 0.14), (0.0, 1.00, 0)]
    head = [(0.62, 0.74, 0.03), (0.60, 0.82, 0.04), (1.18, 1.02, 0.03), (1.34, 1.04, 0.02), (1.22, 0.88, 0.05)]
    fog = None
    panels = [('black', [(-1, 0.62, 0), (0.50, 0.62, 0.06), (0.58, 0.38, 0.08), (-1, 0.38, 0)], 1),
              ('black', [(-1, 2.86, 0), (0.95, 2.86, 0.1), (1.9, HEAD, 0.1), (2.6, HEAD, 0), (2.6, SILL, 0), (1.75, 1.10, 0.15), (-1, 1.0, 0)], 1)]
    side_panels = [('white', [(3.2, 0.80), (3.0, 0.92), (-4.2, 0.92), (-4.2, 0.80)])]
    side_lines = [[(z, 0.15), (z, 0.45), (z, 0.78)] for z in (2.55, 0.1, -1.4, -2.9)]

    def extra(s, _):
        out = s.saloon(-3.86, 2.0) + s.roof_gear(((-3.3, -0.9, 0.24), (-0.4, 1.3, 0.18)), -3.8, 2.2)
        # The cab: its back wall with a window, the desk, and the driver's chair in the middle.
        d, c, g = Patch('dash', 1), Patch('cloth', 1), Patch('plastic', 1)
        d.box((0.42, FLOOR, 1.98), (W - 0.09, 2.72, 2.03), 0)
        d.box((0, FLOOR, 2.96), (0.98, 1.02, 3.22), 0.05)
        d.box((0, 0.98, 2.86), (0.92, 1.05, 3.34), 0.03)
        c.box((0, 0.74, 2.28), (0.24, 0.84, 2.70), 0.04)
        c.box((0, 0.82, 2.18), (0.23, 1.52, 2.29), 0.05)
        out += [d, c]
        # One wiper from the foot of the screen; cameras on short arms in place of mirrors.
        w = Patch('plastic', 1)
        a, b = s.end_pt(0.02, 1.06, 1), s.end_pt(0.10, 2.25, 1)
        rail(w, [a + [0, 0, 0.03], b + [0, 0, 0.03]], 0.010, 5)
        w.whole = True
        m = Patch('plastic', 2)
        f = s.side_pt(2.72, 2.42)
        rail(m, [(f[0] - 0.02, 2.42, 2.72), (f[0] + 0.17, 2.45, 2.82), (f[0] + 0.20, 2.42, 2.86)], 0.020, 6)
        m.box((f[0] + 0.14, 2.34, 2.80), (f[0] + 0.25, 2.44, 2.98), 0.02)
        # The coupler's flap and the lifeguard under the nose.
        g.box((0, 0.07, 3.30), (0.80, 0.16, 3.62), 0.02)
        return out + [w, m, g]


class Middle(Section):
    """The middle one, hung between the other two: a wide door, and the pantograph on its roof."""
    spec, L = 'streetcarmid', 5.2
    gangways = ((-1, 0.72, FLOOR - 0.02, 2.36), (1, 0.72, FLOOR - 0.02, 2.36))
    truck = 1.2
    at = (0.0,)
    arches = (1.2, -1.2)
    seats = ((1.62, -1), (2.28, -1), (-1.62, 1), (-2.28, 1))
    poles = (0.95, -0.95)

    def build(s):
        return [Solid([(-2.6, FOOT), (2.6, FOOT), (2.6, ROOF), (-2.6, ROOF)], width, 0.04, 0.13)]

    dlo = [(2.42, SILL, 0.08), (2.42, HEAD, 0.08), (-2.42, HEAD, 0.08), (-2.42, SILL, 0.08)]
    posts = [0.75, -0.75]
    side_panels = [('white', [(4, 0.80), (4, 0.92), (-4, 0.92), (-4, 0.80)])]
    side_lines = [[(z, 0.15), (z, 0.45), (z, 0.78)] for z in (0.8, -0.8)]

    def extra(s, _):
        out = s.saloon(-2.56, 2.56) + s.roof_gear(((-2.3, -1.35, 0.2),), -2.5, 2.5)
        # The pantograph: a frame on insulators, one arm with a knee, and the pan with its two carbon strips against the wire.
        f, k, b = Patch('satin', 2), Patch('plastic', 1), Patch('red', 1)
        for z in (-1.0, 0.75):
            for x in (-0.42, 0.42):
                b.lathe([(ROOF - 0.01, 0.06), (ROOF + 0.05, 0.035), (ROOF + 0.09, 0.06), (ROOF + 0.13, 0.035), (ROOF + 0.17, 0.05)], 8, (x, 0, z), 1)
            f.tube([(-0.5, 3.42, z), (0.5, 3.42, z)], 0.028, 7)
        for x in (-0.42, 0.42):
            f.tube([(x, 3.42, -1.05), (x, 3.42, 0.80)], 0.028, 7)
        knee, pan = np.array([0, 4.42, 1.15]), np.array([0, 5.50, -0.35])
        for x in (-0.06, 0.06):
            f.tube([(x * 4, 3.46, -0.85), tuple(knee + [x, 0, 0])], 0.026, 7)
        f.tube([tuple(knee), tuple(pan)], 0.024, 7)
        f.tube([(0.10, 3.50, -0.55), (0.03, 4.36, 0.98)], 0.012, 5)
        f.tube([(-0.35, 4.42, 1.15), (0.35, 4.42, 1.15)], 0.02, 6)
        for z in (-0.17, 0.17):
            c = pan + [0, 0.05, z]
            path = [(-0.86, -0.20), (-0.78, -0.06), (-0.62, 0.0), (0.62, 0.0), (0.78, -0.06), (0.86, -0.20)]
            f.tube(np.array([(x, c[1] + y, c[2]) for x, y in path]), 0.014, 6)
            k.box((-0.55, c[1] + 0.012, c[2] - 0.025), (0.55, c[1] + 0.05, c[2] + 0.025), 0)
        f.tube([(0, pan[1] + 0.03, pan[2] - 0.17), (0, pan[1] + 0.03, pan[2] + 0.17)], 0.014, 6)
        for p in (f, k, b):
            p.whole = True
        return out + [f, k, b]


class Tail(Section):
    """The rear section: the front one the other way round, with its door on the same kerb."""
    spec, L = 'streetcarrear', 7.8
    gangways = ((1, 0.72, FLOOR - 0.02, 2.36),)
    truck = 1.75
    trucks = (-1.75 + 2.2, -1.75 + 2.2 + 1.8)
    at = (-0.95,)
    seats = tuple((-z, -w) for z, w in Cab.seats)
    poles = tuple(-z for z in Cab.poles)

    def build(s):
        class Back(Solid):
            def __call__(self, ax, y, z):
                return super().__call__(ax, y, -z)
        return [Back(NOSE, lambda y, z: width(y, z), 0.20, 0.13, 0.52, 1.9)]

    dlo = [(-z, y, *r) for z, y, *r in Cab.dlo]
    posts = [-z for z in Cab.posts]
    back = [(0.0, 2.92, 0), (0.90, 2.90, 0.10), (1.06, 1.10, 0.14), (0.0, 1.00, 0)]
    back_bow = 0.0
    tail_lamp = Cab.head
    panels = [(n, o, -1) for n, o, _ in Cab.panels]
    side_panels = [('white', [(4.2, 0.80), (4.2, 0.92), (-3.0, 0.92), (-3.2, 0.80)])]
    side_lines = [[(-z[0][0], y) for _, y in z] for z in Cab.side_lines]

    def extra(s, _):
        out = s.saloon(-2.0, 3.86) + s.roof_gear(((0.9, 3.3, 0.24), (-1.3, 0.4, 0.18)), -2.2, 3.8)
        d, c, g = Patch('dash', 1), Patch('cloth', 1), Patch('plastic', 1)
        d.box((0.42, FLOOR, -2.03), (W - 0.09, 2.72, -1.98), 0)
        d.box((0, FLOOR, -3.22), (0.98, 1.02, -2.96), 0.05)
        d.box((0, 0.98, -3.34), (0.92, 1.05, -2.86), 0.03)
        c.box((0, 0.74, -2.70), (0.24, 0.84, -2.28), 0.04)
        c.box((0, 0.82, -2.29), (0.23, 1.52, -2.18), 0.05)
        g.box((0, 0.07, -3.62), (0.80, 0.16, -3.30), 0.02)
        return out + [d, c, g]


KINDS = {'streetcar': Cab, 'streetcarmid': Middle, 'streetcarrear': Tail}
