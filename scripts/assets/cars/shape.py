"""One car body: its field from a handful of curves, and the views its outlines are drawn in."""
import math
import numpy as np
from carkit import Curve, Patch, Surface, bump, line_sdf, mat, poly_sdf, rounded, smax, smin, smooth_line, step01, xf


class Shape:
    """Curves (all metres): see bodies.py for what each kind sets."""
    L = 4.7
    WIDTH = 1.9        # the sim's width
    HW = 0.92          # half width of the body at its widest
    well = 0.45        # how deep the wheel wells go in from the flank
    span = None        # the same with wings that stand out from it
    H = 1.45
    R = 0.335          # wheel radius
    ARCH = 0.05       # gap between tyre and arch
    BOTTOM = 0.19
    REST = 0.10  # the front headrests' middle over the seat backs
    k_top = 0.10       # rounding between flank and bonnet/deck
    k_end = 0.11       # rounding between flank and nose/tail
    k_nose = 0.07      # rounding between bonnet and nose, deck and tail
    k_belt = 0.028     # rounding between body and cabin
    k_roof = 0.10
    k_screen = 0.07
    flare = 0.012
    crown_p = 2.2
    cabin = True
    creases = ()
    bonnet_front = None  # the bonnet's front edge from above, where it lies on a flat top: seen from the front, its line tears there
    screen_from = 0.25  # how far ahead of zmid the windscreen is looked for: behind its top edge everywhere, or triangles tear there
    screen_bow = 0.13  # how far the windscreen's edges sit behind its middle
    back_bow = 0.09

    side_lines, gate, panels, side_panels = (), (), (), ()
    padded = None      # a finish over part of the roof: its name and the region's field
    frames = ()        # panels of the nose that lie under its lamps and grille: (finish, outline)
    hinged = 3         # how many of the shut lines in `doors` (front to back) are hinged doors' edges
    seat_x = 0.45      # the front seats, of the half width out from the middle; 0 is one seat in the middle
    hinges = None      # the hinged doors' edges themselves, where they are not shut lines
    plate_z = plate_zr = None  # the front and rear plates stand upright here (on a bumper of their own)
    livery, bed, clad, boot_side, shelf = 0, None, None, None, None
    bars, bar_step = 'plastic', 0.034
    mirror_size, mirror_tall, mirror_cap = 1.0, 1.0, True
    fog_lamp, grille_to, bulkhead = True, 9.0, None
    bpillar = quarter = None
    posts, screen_post = (), 0  # bars across the side windows (z), and half the width of one down the windscreen's middle
    MESH = 0.016       # the surface's grid
    view_y = 0.6
    cab_half = None    # the cab's half width where it is narrower than the car's
    arches, rear_r = True, None  # whether the wheels stand in arches; the rear ones' radius when bigger
    reach = 2.2        # how far out the rays round an end start

    def extra(self, s):
        return []

    def __init__(self):
        self.a = 0.3 * self.L
        self.setup()

    # Curves every kind sets: top(z), crown(z), plan(z), sect(y), nose(y), tail(y), cf(x), cr(x), roof(z), rcrown, side(y), cplan(z)

    def flank(self, y, z):
        """The flank's half width at (y, z), before the arches."""
        W = self.plan(z) + self.sect(y)
        for line, amp, w in self.creases:
            # A crisp fold along the flank: it stands out by amp and falls away either side over w.
            d = np.sqrt((y - line(z)) ** 2 + 0.005 ** 2)
            W = W + np.maximum(amp(z), 0) * np.exp(-d / w)
        return W

    def lower(self, ax, y, z):
        W = self.flank(y, z)
        if self.flare:
            for zc in (self.a, -self.a):
                r = np.hypot(y - self.R, z - zc)
                W = W + self.flare * np.exp(-((r - self.R - self.ARCH - 0.02) / 0.075) ** 2) * step01(y, 0.12, 0.3)
        side = ax - W
        T = self.top(z) - self.crown(z) * (ax / self.HW) ** self.crown_p + self.deck(ax, z)
        up = (y - T) / np.sqrt(1 + self.top.d(z) ** 2)
        cf, cfd = self.cf(ax), self.cf.d(ax)
        cr, crd = self.cr(ax), self.cr.d(ax)
        fr = (z - self.nose(y) + cf) / np.sqrt(1 + cfd ** 2 + self.nose.d(y) ** 2)
        re = (self.tail(y) + cr - z) / np.sqrt(1 + crd ** 2 + self.tail.d(y) ** 2)
        ends = np.where(z > 0, smax(up, fr, self.k_nose), smax(up, re, self.k_tail if hasattr(self, 'k_tail') else self.k_nose))
        kk = np.where(up > np.maximum(fr, re), self.k_top, self.k_end)
        # The rounding widths blend from the bonnet's to the nose's.
        w = step01(up - np.maximum(fr, re), -0.08, 0.08)
        kk = self.k_end + (self.k_top - self.k_end) * w
        f = smax(side, ends, kk)
        return smax(f, self.BOTTOM - y, 0.05)

    def deck(self, ax, z):
        return 0.0

    def upper(self, ax, y, z):
        wc = self.side(y) + self.cplan(z)
        s = (ax - wc) / math.sqrt(1.12)
        m = self.zmid
        q = (ax / 0.7) ** 2
        zz = np.where(z > m, z + self.screen_bow * q * step01(z, m, m + 0.5), z - self.back_bow * q * step01(-z, -m, -m + 0.5))
        T = self.roof(zz) - self.rcrown * q
        t = (y - T) / np.sqrt(1 + self.roof.d(zz) ** 2)
        fl = np.abs(self.roof.d(zz))
        k = self.k_roof + (self.k_screen - self.k_roof) * step01(fl, 0.15, 0.45)
        # (Only its part above the body's shoulders counts.)
        return smax(smax(s, t, k), self.top(z) - 0.16 - y, 0.01)

    def __call__(self, x, y, z):
        ax = np.abs(x)
        f = self.lower(ax, y, z)
        if self.cabin:
            f = smin(f, self.upper(ax, y, z), self.k_belt)
        return f

    # ---- finding the surface ------------------------------------------------------------------------------------------
    def ray(self, o, d, t0=0.0, t1=3.0, n=600):
        """First surface point along a ray from o in direction d (from outside)."""
        o, d = np.asarray(o, float), np.asarray(d, float)
        t = np.linspace(t0, t1, n)
        P = o + d * t[:, None]
        f = self(P[:, 0], P[:, 1], P[:, 2])
        i = np.nonzero(f <= 0)[0]
        if len(i) == 0:
            return None
        k = i[0]
        if k == 0:
            return P[0]
        a, b = t[k - 1], t[k]
        for _ in range(30):
            m = (a + b) / 2
            p = o + d * m
            if self(p[0:1], p[1:2], p[2:3])[0] <= 0:
                b = m
            else:
                a = m
        return o + d * b

    def n_at(self, p, e=0.003):
        p = np.asarray(p, float)
        g = []
        for k in range(3):
            q = np.zeros(3)
            q[k] = e
            a, b = p + q, p - q
            g.append(self(a[0:1], a[1:2], a[2:3])[0] - self(b[0:1], b[1:2], b[2:3])[0])
        g = np.array(g)
        return g / np.linalg.norm(g)

    def normal_x(self, P, e=0.004):
        """The skin's lean outwards at each point (its unit normal's x)."""
        g = []
        for k in range(3):
            d = np.zeros(3)
            d[k] = e
            a, b = P + d, P - d
            g.append(self(a[:, 0], a[:, 1], a[:, 2]) - self(b[:, 0], b[:, 1], b[:, 2]))
        return g[0] / np.maximum(np.sqrt(g[0] ** 2 + g[1] ** 2 + g[2] ** 2), 1e-9)

    def side_pt(self, z, y):
        return self.ray((1.6, y, z), (-1, 0, 0), 0, 1.6)

    def top_pt(self, x, z):
        return self.ray((x, 2.2 if self.H < 2 else self.H + 0.5, z), (0, -1, 0), 0, 3)

    def end_pt(self, x, y, end):
        return self.ray((x, y, end * (self.L / 2 + 0.6)), (0, 0, -end), 0, 3)

    # ---- views ----------------------------------------------------------------------------------------------------------
    def unroll(self, end):
        """Arc length round the nose (or tail) at height `view_y`, from the middle, as a function of the angle about z = zc."""
        zc, y = end * (self.a - 0.35), self.view_y
        phi = np.linspace(0, math.pi * 0.62, 220)
        pts = []
        for f in phi:
            d = np.array([math.sin(f), 0, end * math.cos(f)])
            p = self.ray(np.array([0, y, zc]) + d * self.reach, -d, 0, self.reach, 500)
            pts.append(p if p is not None else [np.nan] * 3)
        pts = np.array(pts)
        ok = ~np.isnan(pts[:, 0])
        pts, phi = pts[ok], phi[ok]
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        return zc, phi, s, pts

    def end_view(self, end):
        zc, phi, s, _ = self._mk(end)

        def view(P):
            f = np.arctan2(np.abs(P[:, 0]), end * (P[:, 2] - zc))
            return np.interp(f, phi, s, right=s[-1] + 1), P[:, 1]
        return view

    def _mk(self, end):
        if not hasattr(self, '_un'):
            self._un = {}
        if end not in self._un:
            self._un[end] = self.unroll(end)
        return self._un[end]

    def end_at(self, end, s, y):
        """The surface point at arc length s round an end, at height y."""
        self.end_view(end)
        zc, phi, S, _ = self._un[end]
        f = np.interp(s, S, phi)
        d = np.array([math.sin(f), 0, end * math.cos(f)])
        return self.ray(np.array([0, y, zc]) + d * self.reach, -d, 0, self.reach, 700)


def side_view(P):
    return P[:, 2], P[:, 1]


def top_view(P):
    return np.abs(P[:, 0]), P[:, 2]


def front_view(P):
    return np.abs(P[:, 0]), P[:, 1]
