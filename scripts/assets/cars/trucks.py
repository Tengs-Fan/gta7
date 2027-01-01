"""Vehicles for work and the road west: a cab-over box truck, a camper made of the panel van, and a fifties stepside pickup."""
import math

import numpy as np

from bodies import Pickup, Van, two_sided
from carkit import Curve, Patch, smax, smin, smooth_line, step01
from more import blade, circle, faced, frame, lamp, ring, squared, strip
from service import Slab, Solid, arm_mirror, flares, latch, outward, rail
from shape import front_view


class BoxTruck(Slab):
    """A city delivery truck: a flat-faced cab over its front wheels and a tall square box with a roller door."""
    spec, WIDTH = 'boxtruck', 2.3
    L, HW, H, R = 6.6, 1.13, 3.0, 0.42
    BOTTOM = 0.44
    ARCH = 0.07
    MESH = 0.02
    bars, bar_step = 'black', 0.05
    grille_to = 0.55
    zmid = 1.9
    reach = 3.0

    def build(s):
        cab = lambda y, z: 1.045 - 0.075 * np.clip((y - 1.35) / 0.95, 0, 1) ** 1.3
        return [Solid([(1.32, 0.52), (1.32, 2.20), (1.44, 2.30), (2.72, 2.30), (2.88, 2.235), (3.185, 1.28), (3.215, 0.95), (3.215, 0.52)], cab, 0.075, 0.10, bow=0.05, bow_from=2.2),
                # The bumper stands proud of the cab; behind, the frame, and the box on it.
                Solid([(2.6, 0.44), (2.6, 0.70), (3.275, 0.70), (3.285, 0.66), (3.285, 0.48), (3.25, 0.44)], 1.06, 0.03, 0.10, bow=0.08, bow_from=2.6),
                Solid([(-3.05, 0.56), (-3.05, 0.80), (1.5, 0.80), (1.5, 0.56)], 0.42, 0.02, 0.02),
                Solid([(-3.25, 0.80), (-3.25, 2.995), (1.16, 2.995), (1.16, 0.80)], 1.135, 0.02, 0.025)]

    dlo = [(2.955, 1.43, 0.05), (2.745, 2.08, 0.07), (1.72, 2.085, 0.06), (1.70, 1.40, 0.05)]
    bpillar = quarter = None
    screen = [(0.0, 2.155, 0), (0.84, 2.135, 0.07), (0.925, 1.345, 0.07), (0.0, 1.30, 0)]
    back = None
    belt = 1.41
    head = [(0.66, 0.80, 0.03), (0.66, 0.985, 0.03), (0.90, 1.0, 0.05), (1.08, 1.0, 0.04), (1.08, 0.80, 0.04)]
    tail_lamp = [(0.93, 0.85, 0.015), (0.93, 1.10, 0.015), (1.065, 1.10, 0.015), (1.065, 0.85, 0.015)]
    grille = [(-1, 1.085), (0.0, 1.085, 0), (0.56, 1.085, 0.04), (0.53, 0.84, 0.04), (0.0, 0.83, 0), (-1, 0.83)]
    intake = [(-1, 0.63), (0.0, 0.63, 0), (0.50, 0.63, 0.03), (0.50, 0.53, 0.03), (0.0, 0.53, 0), (-1, 0.53)]
    fog = [(0.70, 0.64, 0.03), (0.92, 0.64, 0.03), (0.92, 0.53, 0.03), (0.70, 0.53, 0.03)]
    panels = [('plastic', [(-1, 0.72, 0), (0, 0.72, 0), (0.9, 0.72, 0.02), (1.8, 0.72, 0.02), (1.8, 0.40, 0.02), (0, 0.40, 0), (-1, 0.40, 0)], 1),
              ('satin', [(-1, 2.88, 0), (0, 2.88, 0), (1.0, 2.88, 0.02), (1.0, 1.18, 0.02), (0, 1.18, 0), (-1, 1.18, 0)], -1)]
    side_panels = [('satin', [(-3.3, 0.78), (-3.3, 0.90), (1.2, 0.90), (1.2, 0.78)]), ('satin', [(-3.3, 2.90), (-3.3, 3.02), (1.2, 3.02), (1.2, 2.90)]), ('plastic', [(1.28, 0.40), (1.28, 0.60), (3.4, 0.60), (3.4, 0.40)])]
    bonnet_edge = [(0, 1.20), (0.4, 1.20), (0.8, 1.20), (1.0, 1.21)]
    bonnet_side = None
    cowl, cowl_x = None, 0
    doors = [[(3.0, 0.62), (3.0, 1.2), (2.975, 1.43), (2.76, 2.135)], [(2.52, 0.62), (2.46, 0.78), (2.28, 0.94), (2.0, 1.01), (1.74, 1.04), (1.635, 1.12), (1.635, 1.6), (1.645, 2.135)]]
    door_foot = [(3.0, 0.62), (2.52, 0.62)]
    hinged = 2
    side_lines = [[(1.645, 2.135), (2.76, 2.135)]]
    # The roller door's slats.
    gate = [[(0.0, y), (0.5, y), (0.99, y)] for y in np.arange(1.28, 2.86, 0.155)]
    handles = [(1.76, 1.24)]
    bumper_f = [(0.0, 0.715), (0.6, 0.715), (1.3, 0.715)]
    bumper_r = []
    plate_f, plate_r = 0.58, 0.95
    mirror = None
    exhausts = []
    rows, dash, shelf = (2.12, None), (2.96, 2.50), None

    def extra(s, _):
        x, z0, z1 = 1.135, -3.25, 1.16
        t = Patch('satin', 2)
        # The box's corner posts, its rear step and the rail guards under the flanks.
        for z in (z0, z1 - 0.05):
            t.box((x - 0.03, 0.82, z - 0.004), (x + 0.008, 2.985, z + 0.054), 0.004)
        t.box((0.0, 0.50, z0 - 0.05), (1.06, 0.575, z0 + 0.06), 0.01)
        t.box((0.60, 0.55, z0 + 0.02), (0.66, 0.82, z0 + 0.08), 0)
        for y in (0.56, 0.68):
            t.box((1.05, y, -1.36), (1.08, y + 0.05, 1.10), 0.006)
        for z in (-1.2, 0.0, 0.95):
            t.box((1.02, 0.55, z), (1.05, 0.82, z + 0.05), 0)
        r = Patch('plastic', 2)
        # Mudguards behind the rear wheels, the fuel tank, steps into the cab.
        r.box((0.66, 0.24, z0 + 0.42), (1.08, 0.80, z0 + 0.44), 0)
        r.box((0.50, 0.42, 0.35), (1.0, 0.72, 1.05), 0.06)
        r.box((0.90, 0.40, 2.54), (1.055, 0.44, 2.98), 0.01)
        h = Patch('chrome', 1)
        h.box((0.0, 1.04, z0 - 0.022), (0.09, 1.075, z0 + 0.004), 0.004)
        rail(h, [(1.03, 1.18, 1.40), (1.075, 1.18, 1.40), (1.065, 1.72, 1.40), (1.02, 1.72, 1.40)], 0.010)
        m = Patch('amber', 1)
        for z in (z0 + 0.08, -1.0, z1 - 0.12):
            m.box((x - 0.002, 0.925, z - 0.05), (x + 0.012, 0.955, z + 0.05), 0)
        for q in (0.0, 0.30, 0.95):
            m.box((max(0, q - 0.05), 2.935, z1 - 0.002), (q + 0.05, 2.962, z1 + 0.014), 0)
        w = Patch('red', 1)
        for q in (0.0, 0.30, 0.95):
            w.box((max(0, q - 0.05), 2.935, z0 - 0.014), (q + 0.05, 2.962, z0 + 0.002), 0)
        # A wind deflector over the cab.
        d = Patch('paint', 2)
        G = []
        for u in np.linspace(0, 0.80, 6):
            e = 0.05 * (u / 0.8) ** 2
            G.append([[u, 2.29, 2.52 - e], [u, 2.50, 2.28 - e], [u, 2.72 - e, 1.90 - e], [u, 2.74 - e, 1.84 - e]])
        d.grid(np.array(G))
        out = [t, r, h, m, w, two_sided(d)]
        out += flares(s, lambda y, z: 1.03 if z > 0 else x - 0.02, 0.028, 0.06)
        return out + arm_mirror(s, 2.84, 1.50, 0.18, 0.34)


class Camper(Van):
    """The panel van as a holiday home: a moulded high roof with its own windows, a stripe, an awning, a ladder and the spare on the back."""
    spec = 'camper'
    H = 2.76
    bars = 'chrome'
    gate = Van.gate + []
    side_panels = [('black', [(0.10, 1.36, 0.07), (0.10, 1.94, 0.07), (-0.90, 1.94, 0.07), (-0.90, 1.36, 0.07)]), ('black', [(-1.20, 1.36, 0.07), (-1.20, 1.94, 0.07), (-2.25, 1.92, 0.07), (-2.25, 1.36, 0.07)]),
                   ('tan', [(1.30, 1.06, 0), (1.30, 1.11, 0), (-2.7, 1.20, 0), (-2.7, 1.10, 0)]), ('leather', [(1.30, 0.98, 0), (1.30, 1.04, 0), (-2.7, 1.08, 0), (-2.7, 0.86, 0)])]
    MESH = 0.018

    def setup(s):
        Van.setup(s)
        s.hat = Solid([(-2.41, 2.0), (-2.37, 2.62), (-2.20, 2.72), (0.55, 2.755), (0.85, 2.68), (1.13, 2.28), (1.13, 2.0)], lambda y, z: 0.90 - 0.10 * np.clip((y - 2.3) / 0.45, 0, 1) ** 1.6, 0.11, 0.13, bow=0.16, bow_from=0.3)

    def __call__(s, x, y, z):
        return smin(Van.__call__(s, x, y, z), s.hat(np.abs(x), y, z), 0.022)

    def roof(s, z):
        return s.top(z)

    def extra(s, _):
        out = Van.extra(s, _)
        # The awning in its case along the right edge; a skylight, a vent and a solar panel; the ladder and the spare behind.
        a = Patch('satin', 2)
        a.box((-1.02, 2.30, -2.05), (-0.90, 2.43, 0.70), 0.03)
        a.whole = True
        k = Patch('black', 1)
        k.box((0.0, 2.74, -1.15), (0.42, 2.775, -0.05), 0.008)
        k.box((0.0, 2.74, -1.95), (0.26, 2.80, -1.45), 0.02)
        l = Patch('satin', 2)
        for x in (0.42, 0.72):
            l.tube(smooth_line([(x, 0.72, -2.56), (x, 1.4, -2.57), (x, 2.45, -2.49), (x, 2.80, -2.34), (x, 2.80, -2.16)], 0.1), 0.013, 6)
        for y in np.arange(0.9, 2.5, 0.27):
            z = -2.57 + 0.05 * max(0, y - 1.4) / 1.0
            l.tube([(0.42, y, z), (0.72, y, z)], 0.011, 5)
        l.mirrored = False
        l.whole = True
        w = Patch('plastic', 2)
        w.lathe([(-2.50, 0.345), (-2.60, 0.35), (-2.622, 0.325), (-2.626, 0.0005)], 24, (-0.54, 0.98, 0), 2, flip=True)
        w.whole = True
        # Windows high in the moulded roof.
        v = Patch('black', 1)
        for z0, z1 in ((-0.35, 0.35), (-1.9, -1.2)):
            y0, y1 = 2.42, 2.58
            G = [[s.side_pt(z, y) + [0.004, 0, 0] for y in (y0, y1)] for z in np.linspace(z0, z1, 4)]
            v.grid(np.array(G))
        v = faced(v, np.array([0.0, 2.4, -0.7]))
        return out + [a, k, l, faced(w, np.array([-0.45, 0.98, -2.3])), v]


class OldPickup(Pickup):
    """A fifties stepside: a tall round bonnet between wings of its own, a small cab, running boards, and a narrow bed between bulging rear wings."""
    spec, WIDTH = 'oldpickup', 1.95
    L, HW, H, R = 4.95, 0.86, 1.78, 0.37
    span = 0.97
    BOTTOM = 0.36
    ARCH = 0.045
    k_nose, k_top, k_end, k_belt = 0.09, 0.14, 0.10, 0.03
    k_screen, k_roof = 0.07, 0.13
    screen_bow, back_bow = 0.12, 0.05
    flare = 0
    clad = None
    bars, bar_step = 'chrome', 0.05
    mirror_size, mirror_tall, mirror_cap = 0.9, 1.0, False
    grille_to = 0.40
    fog = fog_lamp = None
    intake = None
    side_lines = [[(-0.72, 0.44), (-0.72, 0.8), (-0.72, 1.14)]]

    def setup(s):
        s.top = Curve([(-2.48, 1.10), (-0.80, 1.10), (-0.70, 1.15), (0.4, 1.17), (0.95, 1.18), (1.4, 1.165), (1.8, 1.12), (2.05, 1.05), (2.2, 0.97), (2.3, 0.88)], 0.05)
        s.crown = Curve([(-2.5, 0.0), (-0.9, 0.0), (-0.5, 0.05), (0.9, 0.09), (1.4, 0.13), (2.3, 0.14)], 0.1)
        s.plan = Curve([(-2.48, -0.13), (-0.85, -0.13), (-0.72, -0.02), (-0.4, 0.0), (0.6, 0.0), (0.95, -0.03), (1.3, -0.14), (1.8, -0.24), (2.3, -0.36)], 0.06)
        s.sect = Curve([(0.3, 0.80), (0.45, 0.85), (0.7, 0.868), (0.95, 0.865), (1.08, 0.85), (1.2, 0.82), (1.35, 0.77)], 0.03)
        s.nose = Curve([(0.3, 2.14), (0.5, 2.20), (0.8, 2.235), (1.0, 2.215), (1.1, 2.13), (1.2, 1.95)], 0.03)
        s.tail = Curve([(0.3, -2.33), (0.45, -2.38), (1.2, -2.385)], 0.02)
        s.cf = Curve([(0, 0), (0.15, 0.008), (0.3, 0.035), (0.45, 0.09), (0.6, 0.19), (0.8, 0.40)], 0.03)
        s.cr = Curve([(0, 0), (0.55, 0.0), (0.68, 0.015), (0.8, 0.10)], 0.02)
        s.roof = Curve([(-0.92, 0.95), (-0.80, 1.25), (-0.70, 1.48), (-0.56, 1.64), (-0.36, 1.735), (-0.08, 1.775), (0.15, 1.765), (0.36, 1.69), (0.56, 1.50), (0.78, 1.27), (0.98, 1.05), (1.2, 0.84)], 0.06)
        s.rcrown = 0.05
        s.side = Curve([(1.0, 0.83), (1.15, 0.80), (1.3, 0.765), (1.45, 0.715), (1.6, 0.65), (1.72, 0.57), (1.9, 0.42)], 0.04)
        s.cplan = Curve([(-1.0, -0.10), (-0.6, -0.03), (-0.2, 0.0), (0.3, -0.005), (0.6, -0.04), (1.0, -0.14)], 0.1)
        s.creases = []
        s.wings = [(Curve([(0.45, 0.40), (0.68, 0.46), (0.92, 0.70), (1.18, 0.91), (1.48, 0.985), (1.85, 0.985), (2.10, 0.955), (2.26, 0.89), (2.36, 0.77), (2.415, 0.60), (2.43, 0.40)], 0.05),
                    Curve([(0.5, 0.86), (0.9, 0.925), (1.4, 0.955), (1.9, 0.94), (2.2, 0.87), (2.38, 0.76), (2.45, 0.66)], 0.08), 0.34),
                   (Curve([(-2.25, 0.34), (-2.20, 0.60), (-2.02, 0.83), (-1.65, 0.945), (-1.42, 0.95), (-1.16, 0.87), (-0.95, 0.68), (-0.80, 0.42), (-0.7, 0.3)], 0.07),
                    Curve([(-2.25, 0.86), (-1.9, 0.945), (-1.48, 0.965), (-1.0, 0.94), (-0.75, 0.88)], 0.08), 0.60)]

    def deck(s, ax, z):
        return 0.0

    def __call__(s, x, y, z):
        f = Pickup.__call__(s, x, y, z)
        ax = np.abs(x)
        for top, out, inner in s.wings:
            up = (y - top(z)) / np.sqrt(1 + top.d(z) ** 2)
            w = smax(smax(ax - out(z), up, 0.20), s.BOTTOM - y, 0.05)
            f = smin(f, smax(w, inner - ax, 0.05), 0.035)
        # Running boards between the wings.
        board = smax(smax(np.abs(y - 0.425) - 0.028, ax - 0.925, 0.02), np.abs(z - 0.05) - 0.95, 0.02)
        return smin(f, board, 0.02)

    # (Round the nose, a ray from the middle would pass the gap between the bonnet and a wing: the ends are seen straight on.)
    def end_view(s, end):
        return front_view

    def end_at(s, end, x, y):
        return s.end_pt(x, y, end)

    dlo = [(0.66, 1.215, 0.04), (0.40, 1.50, 0.25), (0.26, 1.62, 0.12), (-0.05, 1.645, 0.4), (-0.38, 1.60, 0.12), (-0.50, 1.44, 0.15), (-0.51, 1.225, 0.06), (0.1, 1.205, 0.8)]
    bpillar = quarter = None
    screen = [(0.0, 1.675, 0), (0.46, 1.645, 0.09), (0.59, 1.45, 0.3), (0.69, 1.215, 0.08), (0.0, 1.185, 0)]
    back = [(0.0, 1.60, 0), (0.42, 1.58, 0.10), (0.50, 1.42, 0.3), (0.50, 1.285, 0.09), (0.0, 1.275, 0)]
    view_y = 0.72
    head = circle(0.60, 0.765, 0.088)
    tail_lamp = circle(0.825, 0.66, 0.05, 16)
    grille = [(-1, 0.98), (0.0, 0.98, 0), (0.18, 0.97, 0.05), (0.29, 0.90, 0.06), (0.31, 0.72, 0.08), (0.24, 0.58, 0.06), (0.0, 0.57, 0), (-1, 0.57)]
    panels = []
    bonnet_edge = None
    bonnet_side = [(0.36, 2.05), (0.49, 1.8), (0.58, 1.4), (0.70, 1.0)]
    cowl, cowl_x = None, 0
    doors = [
        [(0.90, 0.50), (0.93, 0.66), (0.90, 0.95), (0.80, 1.18)],
        [(-0.55, 0.50), (-0.56, 0.8), (-0.565, 1.0), (-0.57, 1.22)],
    ]
    door_foot = [(0.90, 0.50), (-0.55, 0.50)]
    handles = [(-0.43, 1.02)]
    gate = [[(0.66, 0.56), (0.66, 0.8), (0.66, 1.09)], [(0.0, 0.565), (0.35, 0.565), (0.66, 0.56)]]
    bumper_f = []
    bumper_r = []
    plate_f, plate_r, plate_z = 0.47, 0.72, 2.474
    mirror = (0.66, 1.25)
    belt = 1.21
    bed = (0.64, -2.30, -0.82, 0.44)
    rows, dash, shelf = (0.06, None), (0.86, 0.36), None

    def extra(s, _):
        out = [ring(s, 1, 0.60, 0.765, 0.088, 0.013), ring(s, -1, 0.825, 0.66, 0.05, 0.007, n=16)]
        # Chrome blades on brackets, the hinge line of the bonnet, a badge, hub-high steps in rubber, side boards in timber on the bed.
        for end, z, w, y in ((1, 2.46, 0.86, 0.47), (-1, -2.44, 0.80, 0.47)):
            G = []
            for x in np.linspace(0, w, 12):
                zz = z - end * 0.10 * (x / w) ** 3
                G.append([[x, y - 0.06, zz - end * 0.03], [x, y - 0.055, zz], [x, y, zz + end * 0.012], [x, y + 0.055, zz], [x, y + 0.06, zz - end * 0.03]])
            b = Patch('chrome', 2)
            b.grid(np.array(G))
            out.append(two_sided(b))
            k = Patch('plastic', 1)
            k.box((0.40, y - 0.03, min(z - end * 0.35, z - end * 0.02)), (0.46, y + 0.03, max(z - end * 0.35, z - end * 0.02)), 0)
            out.append(k)
        c = Patch('chrome', 1)
        zs = np.linspace(1.05, 2.02, 8)
        c.tube(np.array([s.top_pt(0, z) + [0, 0.004, 0] for z in zs]), 0.007, 5)
        c.whole = True
        r = Patch('rubber', 1)
        r.box((0.72, 0.452, -0.80), (0.915, 0.459, 0.62), 0)
        t = Patch('tan', 2)
        for y in (1.15, 1.27):
            t.box((0.665, y, -2.34), (0.69, y + 0.085, -0.86), 0.004)
        for z in (-2.28, -1.6, -0.92):
            t.box((0.645, 1.02, z - 0.025), (0.667, 1.36, z + 0.025), 0)
        return out + [c, r, t, frame(s, s.dlo, 0.007)]


KINDS = {'boxtruck': BoxTruck, 'camper': Camper, 'oldpickup': OldPickup}
