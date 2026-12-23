"""The kinds' bodies: curves, then the outlines cut into them."""
import math
import numpy as np
from carkit import Curve, Patch, Surface, bump, line_sdf, mat, poly_sdf, rounded, smax, smin, smooth_line, step01, xf
from interior import interior
from shape import Shape, front_view, side_view, top_view


class Sedan(Shape):
    spec = 'sedan'
    L, HW, H, R = 4.7, 0.915, 1.45, 0.335
    zmid = -0.15

    def setup(s):
        s.top = Curve([(-2.36, 1.0), (-2.2, 1.055), (-1.9, 1.07), (-1.5, 1.06), (-0.6, 1.0), (0.4, 0.985), (1.0, 0.975), (1.4, 0.935), (1.8, 0.875), (2.1, 0.80), (2.25, 0.745), (2.36, 0.69)], 0.05)
        s.crown = Curve([(-2.4, 0.03), (-1.5, 0.055), (0, 0.05), (1.0, 0.055), (1.8, 0.075), (2.35, 0.09)], 0.1)
        s.plan = Curve([(-2.35, -0.085), (-2.0, -0.04), (-1.41, -0.006), (-0.5, 0.0), (0.6, 0.0), (1.41, -0.008), (1.9, -0.045), (2.35, -0.12)], 0.12)
        # Section: tucked sill, a crisp lower crease, a hollow door, a shoulder line, then leaning in to the glass.
        s.sect0 = Curve([(0.1, 0.835), (0.22, 0.865), (0.30, 0.892), (0.42, 0.896), (0.56, 0.903), (0.68, 0.913), (0.735, 0.915), (0.80, 0.902), (0.90, 0.868), (1.0, 0.822), (1.1, 0.77)], 0.018)
        s.sect = s.sect0
        s.nose = Curve([(0.1, 2.16), (0.2, 2.245), (0.27, 2.31), (0.36, 2.335), (0.46, 2.35), (0.56, 2.345), (0.66, 2.315), (0.74, 2.26), (0.82, 2.17), (0.9, 2.05)], 0.025)
        s.tail = Curve([(0.1, -2.13), (0.22, -2.21), (0.32, -2.30), (0.42, -2.335), (0.56, -2.35), (0.64, -2.345), (0.76, -2.315), (0.9, -2.285), (1.0, -2.29), (1.06, -2.30), (1.15, -2.3)], 0.022)
        s.cf = Curve([(0, 0), (0.2, 0.008), (0.4, 0.04), (0.6, 0.115), (0.75, 0.225), (0.86, 0.38), (0.95, 0.60)], 0.03)
        s.cr = Curve([(0, 0), (0.2, 0.004), (0.4, 0.022), (0.6, 0.07), (0.75, 0.15), (0.86, 0.29), (0.95, 0.5)], 0.03)
        s.roof = Curve([(-2.1, 0.80), (-1.75, 0.975), (-1.45, 1.115), (-1.1, 1.27), (-0.8, 1.372), (-0.5, 1.428), (-0.2, 1.449), (0.05, 1.443), (0.28, 1.405), (0.55, 1.27), (0.85, 1.08), (1.1, 0.915), (1.4, 0.72)], 0.055)
        s.rcrown = 0.026
        s.side = Curve([(0.8, 0.855), (0.95, 0.805), (1.1, 0.745), (1.25, 0.675), (1.35, 0.62), (1.45, 0.555), (1.6, 0.44)], 0.03)
        s.cplan = Curve([(-2.0, -0.17), (-1.5, -0.07), (-0.9, -0.015), (-0.3, 0.0), (0.2, -0.005), (0.7, -0.04), (1.2, -0.12)], 0.12)

    def deck(self, ax, z):
        # The bonnet's two ridges and the shallow valley between them and the wings.
        on = step01(z, 0.85, 1.25)
        return on * (0.010 * bump(ax, 0.56, 0.12) - 0.006 * bump(ax, 0.22, 0.22))

    # Outlines -----------------------------------------------------------------------------------------------------------
    dlo = [(0.80, 0.995, 0.03), (0.40, 1.215, 0.3), (0.13, 1.338, 0.16), (-0.25, 1.372, 0.6), (-0.66, 1.335, 0.35), (-1.02, 1.20, 0.25), (-1.33, 1.06, 0.035), (-0.3, 1.012, 0.8)]
    bpillar = [(-0.20, 0.9), (-0.31, 0.9), (-0.345, 1.45), (-0.255, 1.45)]
    quarter = [(-0.98, 0.9), (-1.005, 0.9), (-1.005, 1.45), (-0.98, 1.45)]
    screen = [(0.0, 1.402, 0), (0.50, 1.375, 0.05), (0.60, 1.20, 0.4), (0.705, 1.005, 0.05), (0.0, 0.94, 0)]
    back = [(0.0, 1.385, 0), (0.47, 1.36, 0.06), (0.555, 1.22, 0.4), (0.635, 1.10, 0.06), (0.0, 1.075, 0)]
    head = [(0.50, 0.665, 0.012), (0.545, 0.725, 0.02), (0.80, 0.765, 0.25), (1.03, 0.785, 0.05), (1.13, 0.77, 0.02), (1.03, 0.70, 0.08), (0.86, 0.655, 0.12), (0.62, 0.64, 0.05)]
    tail_lamp = [(0.42, 0.80, 0.015), (0.43, 0.905, 0.02), (0.72, 0.93, 0.2), (0.98, 0.945, 0.05), (1.12, 0.93, 0.02), (1.05, 0.86, 0.06), (0.90, 0.79, 0.06), (0.70, 0.775, 0.1)]
    grille = [(-1, 0.715), (0.0, 0.715, 0), (0.47, 0.70, 0.03), (0.44, 0.625, 0.03), (0.30, 0.565, 0.1), (0.0, 0.555, 0), (-1, 0.555)]
    intake = [(-1, 0.42), (0.0, 0.42, 0), (0.42, 0.42, 0.04), (0.56, 0.31, 0.03), (0.50, 0.265, 0.03), (0.0, 0.255, 0), (-1, 0.255)]
    fog = [(0.64, 0.42, 0.03), (0.86, 0.455, 0.04), (0.90, 0.40, 0.03), (0.80, 0.315, 0.03), (0.68, 0.315, 0.03)]
    bonnet_edge = [(0, 0.735), (0.30, 0.735), (0.47, 0.742), (0.60, 0.758), (0.80, 0.785), (0.90, 0.797)]
    bonnet_side = [(0.745, 1.93), (0.75, 1.75), (0.752, 1.5), (0.748, 1.25), (0.735, 1.03)]
    cowl, cowl_x = 0.045, 0.70
    doors = [
        [(0.90, 0.255), (0.945, 0.40), (0.935, 0.62), (0.90, 0.82), (0.835, 0.985)],
        [(-0.235, 0.255), (-0.235, 0.5), (-0.24, 0.8), (-0.255, 1.01)],
        [(-0.985, 0.255), (-1.005, 0.38), (-1.05, 0.55), (-1.18, 0.72), (-1.325, 0.86), (-1.36, 0.97), (-1.35, 1.055)],
    ]
    door_foot = [(0.90, 0.255), (-0.985, 0.255)]
    handles = [(-0.135, 0.845), (-1.08, 0.87)]
    boot_side = [(0.655, -1.70), (0.66, -1.9), (0.655, -2.1), (0.645, -2.34)]
    boot_foot, boot_lip = 0.655, 0.985
    bumper_f = [(1.08, 0.70), (1.22, 0.655), (1.40, 0.62)]
    bumper_r = [(0.0, 0.655), (0.5, 0.655), (0.70, 0.67), (0.9, 0.70), (1.10, 0.715), (1.42, 0.70)]
    plate_f, plate_r = 0.485, 0.755
    mirror = (0.70, 1.03)
    exhausts = [0.56]
    belt = 0.998
    rows, dash, shelf = (0.15, -0.635), (1.0, 0.50), (-1.52, -1.0)


KINDS = {'sedan': Sedan}


def build(c, h=0.016):
    """The body's surface cut into parts, and the loose pieces."""
    s = Surface(c, (0, 0.05, -c.L / 2 - 0.06), (c.HW + 0.09, c.H + 0.06, c.L / 2 + 0.06), h)
    pieces = []
    a, R = c.a, c.R
    fv, rv = c.end_view(1), c.end_view(-1)
    half = c.L / 2

    # Wheel arches: openings in the flank.
    Ra = R + c.ARCH
    for zc in (a, -a):
        fn = lambda P, zc=zc: np.hypot(P[:, 1] - R, P[:, 2] - zc) - Ra
        s.region_fn('hole', fn, lambda P, zc=zc: (np.abs(P[:, 2] - zc) < Ra + 0.1) & (P[:, 0] > 0.52))
    # Underside.
    s.region_fn('under', lambda P: P[:, 1] - (c.BOTTOM + 0.035), lambda P: P[:, 1] < c.BOTTOM + 0.1, over=('paint',))

    # Glass ------------------------------------------------------------------------------------------------------------------
    flankside = lambda P: (P[:, 0] > 0.40) & (P[:, 1] > c.top(P[:, 2]) - 0.12)
    dlo = rounded(c.dlo)
    s.region_fn('black', lambda P: poly_sdf(P[:, 2], P[:, 1], dlo) - 0.016, flankside)
    s.region('glass', side_view, dlo, flankside, over=('black',))
    for q in (c.bpillar, c.quarter):
        if q:
            s.region('black', side_view, np.array(q), flankside, over=('glass',))
    for name, pts, end in (('screen', c.screen, 1), ('back', c.back, -1)):
        if not pts:
            continue
        p = rounded(pts, True)
        foot = pts[-1][1]
        # Where the glasshouse's own slope comes down to the outline's foot: nothing beyond it (the bonnet, the boot lid).
        zs = np.linspace(c.zmid + end * 0.3, end * half, 800)
        zf = zs[np.nonzero(c.roof(zs) < foot - 0.012)[0][0]] if (c.roof(zs) < foot - 0.012).any() else end * half
        bow = c.screen_bow if end > 0 else c.back_bow
        where = lambda P: (end * (P[:, 2] - c.zmid) > 0.25) & (P[:, 1] > foot - 0.05) & (end * (P[:, 2] - zf) < -bow * (P[:, 0] / 0.7) ** 2 * (1 if end > 0 else -1) + 0.03)
        # The outline is drawn for the left half: its middle edge runs past x = 0.
        p = np.vstack([p, [[-0.2, pts[-1][1]], [-0.2, pts[0][1]]]])
        s.region_fn('black', lambda P: poly_sdf(P[:, 0], P[:, 1], p) - 0.012, where)
        s.region_fn(name, lambda P: poly_sdf(P[:, 0], P[:, 1], p) + 0.018, where, over=('black',))
        if end > 0 and c.cowl:
            # The black tray between the bonnet's edge and the glass.
            edge = lambda P: P[:, 2] - (zf + c.cowl - bow * (P[:, 0] / 0.7) ** 2)
            s.region_fn('black', edge, lambda P: (P[:, 2] > zf - 0.35) & (P[:, 2] < zf + 0.2) & (P[:, 0] < c.cowl_x) & (P[:, 1] < foot + 0.05) & (P[:, 1] > c.top(P[:, 2]) - 0.09), over=('paint',))

    # Nose --------------------------------------------------------------------------------------------------------------------
    front = lambda P: P[:, 2] > a - 0.1
    rear = lambda P: P[:, 2] < -a + 0.1
    lens_f, lens_r = rounded(c.head), rounded(c.tail_lamp)
    s.region_fn('gap', lambda P: poly_sdf(*fv(P), lens_f) - 0.004, front)
    s.region('head', fv, lens_f, front, over=('gap',))
    s.region_fn('gap', lambda P: poly_sdf(*rv(P), lens_r) - 0.004, rear)
    s.region('tail', rv, lens_r, rear, over=('gap',))
    if c.grille:
        g = rounded(c.grille)
        s.region_fn('chrome', lambda P: poly_sdf(*fv(P), g) - 0.011, front, over=('paint',))
        s.region('mesh', fv, g, front, over=('chrome',))
    if c.intake:
        s.region('mesh', fv, rounded(c.intake), front, over=('paint',))
    if c.fog:
        s.region('pocket', fv, rounded(c.fog), front, over=('paint',))
    # Lower lip, sills and rear valance in black plastic.
    s.region_fn('plastic', lambda P: P[:, 1] - (c.BOTTOM + 0.045), lambda P: P[:, 1] < c.BOTTOM + 0.12, over=('paint',))
    s.region_fn('plastic', lambda P: P[:, 1] - 0.335 + 0.10 * step01(P[:, 0], 0.5, 0.75), lambda P: (P[:, 2] < -half + 0.35) & (P[:, 1] < 0.42), over=('paint',))

    # Shut lines ---------------------------------------------------------------------------------------------------------------
    W = 0.006
    outer = lambda P: P[:, 0] > 0.45
    for d in c.doors:
        s.stroke(side_view, smooth_line(d), W, outer)
    s.stroke(side_view, smooth_line(c.door_foot), W, outer)
    s.stroke(fv, smooth_line(c.bonnet_edge), W, front)
    s.stroke(top_view, smooth_line(c.bonnet_side), W, lambda P: (P[:, 1] > 0.7))
    s.stroke(fv, smooth_line(c.bumper_f), W * 0.8, front)
    s.stroke(rv, smooth_line(c.bumper_r), W, rear)
    if c.boot_side:
        s.stroke(top_view, smooth_line(c.boot_side), W, lambda P: (P[:, 1] > c.boot_lip) & (P[:, 2] < -1.2))
        s.stroke(front_view, np.array([(c.boot_side[-1][0], c.boot_foot), (c.boot_side[-1][0], c.boot_lip + 0.05)]), W, lambda P: (P[:, 2] < -half + 0.3) & (P[:, 1] <= c.boot_lip) & (P[:, 1] > c.boot_foot - 0.01))

    # The cups behind the door handles.
    for z, y in c.handles:
        s.region_fn('cup', lambda P: np.hypot((P[:, 2] - z) / 1.9, P[:, 1] - y + 0.002) - 0.031, lambda P: (P[:, 0] > 0.5) & (np.abs(P[:, 2] - z) < 0.12) & (np.abs(P[:, 1] - y) < 0.08), over=('paint',))
    pieces += recesses(c, s, fv, rv)
    s.keep(~s.is_('hole'))
    pieces += fittings(c, s)
    pieces += interior(c)
    return s, pieces


def recesses(c, s, fv, rv):
    """What is set back from the skin: grille, intakes, fog lamp pockets, the arches' lips."""
    out = []
    back = lambda d: (lambda V, N: np.stack([-V[:, 0] * 0.0, 0 * V[:, 1], np.full(len(V), -d)], 1))
    if s.is_('mesh').any():
        out.append(s.inset(('mesh',), back(0.045), 'plastic'))
    if s.is_('pocket').any():
        out.append(s.inset(('pocket',), back(0.04), 'plastic'))
    if s.is_('cup').any():
        out.append(s.inset(('cup',), lambda V, N: -N * 0.016, 'shade'))
    # Arch lips: the flank turned in 35 mm round each opening.
    h = s.inset(('hole',), lambda V, N: np.stack([np.full(len(V), -0.04), 0 * V[:, 1], 0 * V[:, 2]], 1), 'shade')
    out.append(h)
    return out


def fittings(c, s):
    out = []
    a, R, half = c.a, c.R, c.L / 2
    # Wheel wells: a liner over each wheel, open to the flank.
    for zc in (a, -a):
        p = Patch('under')
        r = R + c.ARCH + 0.004
        w = c.HW - 0.075
        p.lathe([(w - 0.45, 0.02), (w - 0.45, r - 0.03), (w - 0.3, r), (w, r)], 18, (0, R, zc), 0, (-0.6 * math.pi, 0.6 * math.pi), flip=True)
        out.append(p)
    # Grille bars.
    g = Patch('chrome' if getattr(c, 'chrome_bars', False) else 'satin', 1)
    if c.grille:
        poly = rounded(c.grille)
        y0, y1 = min(p[1] for p in c.grille), max(p[1] for p in c.grille)
        nb = max(2, int(round((y1 - y0) / 0.034)))
        for k in range(1, nb):
            y = y0 + (y1 - y0) * k / nb
            bar(c, g, poly, y, 0.007, 0.014)
        out.append(g)
    if c.intake:
        g = Patch('plastic', 1)
        poly = rounded(c.intake)
        y0, y1 = min(p[1] for p in c.intake), max(p[1] for p in c.intake)
        for k in range(1, 4):
            bar(c, g, poly, y0 + (y1 - y0) * k / 4, 0.008, 0.016)
        out.append(g)
    if c.fog:
        f = np.array([q[:2] for q in c.fog])
        cs, cy = f.mean(0)
        p = c.end_at(1, cs, cy)
        n = c.n_at(p)
        n = n * [1, 0, 1]
        n /= np.linalg.norm(n)
        q = Patch('chrome', 1)
        q.disc(p - n * 0.022, n, 0.043, 16)
        out.append(q)
    # Number plates.
    for end, y in ((1, c.plate_f), (-1, c.plate_r)):
        out.append(plate(c, end, y))
    # Mirrors.
    out += mirror(c)
    # Door handles.
    for z, y in c.handles:
        p = c.side_pt(z, y)
        n = c.n_at(p)
        m = mat(p + n * 0.017, 0, math.atan2(-n[2], n[0]), math.atan2(n[1], math.hypot(n[0], n[2])))
        q = Patch('paint', 1)
        q.box((-0.007, -0.012, -0.098), (0.011, 0.012, 0.098), 0.0085, m)
        for e in (-0.083, 0.083):
            q.box((-0.03, -0.009, e - 0.011), (0.0, 0.009, e + 0.011), 0.0, m)
        out.append(q)
    # Exhausts.
    for x in c.exhausts:
        e = Patch('chrome', 1)
        z = c.end_pt(x, 0.25, -1)
        z = (z[2] if z is not None else -half + 0.1)
        e.lathe([(z + 0.18, 0.032), (z - 0.025, 0.036), (z - 0.028, 0.034), (z - 0.02, 0.031), (z + 0.1, 0.030)], 14, (x, 0.235, 0), 2, flip=True)
        out.append(e)
        b = Patch('under', 1)
        b.disc((x, 0.235, z + 0.06), (0, 0, -1), 0.031, 12)
        out.append(b)
    return out


def bar(c, g, poly, y, hh, depth):
    """A horizontal bar across an opening outlined in the nose's (s, y) view."""
    xs = np.linspace(0, 1.2, 241)
    ins = poly_sdf(xs, np.full_like(xs, y), poly) < 0.004
    if not ins.any():
        return
    s1 = xs[ins].max()
    n = 9
    pts = np.array([c.end_at(1, t, y) for t in np.linspace(0, s1, n)])
    pts[0, 0] = 0
    z = np.array([0, 0, 1.0])
    prof = [(-depth - 0.02, -hh), (-depth, -hh * 0.8), (-depth + 0.004, 0), (-depth, hh * 0.8), (-depth - 0.02, hh)]
    G = np.array([[p + z * d + np.array([0, e, 0]) for d, e in prof] for p in pts])
    g.grid(G, flip=False)


def plate(c, end, y, w=0.36, h=0.13):
    p = Patch('plate')
    xs = [0, w / 2]
    # On the plane through the surface at the plate's middle, leaning with it.
    lo, mid, hi = (c.end_pt(0.0, y + k * h / 2, end) for k in (-1, 0, 1))
    sl = (hi[2] - lo[2]) / h
    out = max((q[2] - (mid[2] + sl * (q[1] - y))) * end for q in [c.end_pt(x, y + k * h / 2, end) for x in (0, w / 2) for k in (-1, 0, 1)])
    z0 = mid[2] + end * (max(out, 0) + 0.012)
    f = lambda x, yy: np.array([x, yy, z0 + sl * (yy - y)])
    a, b, cc, d = f(-w / 2, y - h / 2), f(w / 2, y - h / 2), f(w / 2, y + h / 2), f(-w / 2, y + h / 2)
    uv = [(0, 0), (1, 0), (1, 1), (0, 1)] if end > 0 else [(1, 0), (0, 0), (0, 1), (1, 1)]
    T, U = np.array([[a, b, cc], [a, cc, d]]), np.array([[uv[0], uv[1], uv[2]], [uv[0], uv[2], uv[3]]], float)
    if end < 0:
        T, U = T[:, ::-1], U[:, ::-1]
    p.tris(T, None, U)
    p.whole = True
    b0 = Patch('plastic', 1)
    zb = lambda x, yy: f(x, yy) - np.array([0, 0, end * 0.004])
    q = [zb(-w / 2 - 0.012, y - h / 2 - 0.012), zb(w / 2 + 0.012, y - h / 2 - 0.012), zb(w / 2 + 0.012, y + h / 2 + 0.012), zb(-w / 2 - 0.012, y + h / 2 + 0.012)]
    if end < 0:
        q = q[::-1]
    b0.add_quads(*[np.array(k) for k in q])
    p.extra = b0
    b0.whole = True
    return p


def mirror(c):
    z, y = c.mirror
    foot = c.side_pt(z, y - 0.02)
    cen = np.array([foot[0] + 0.155, y + 0.045, z + 0.02])
    out = []
    # The shell: a squared egg, its back cut flat for the glass.
    nu, nv = 13, 22
    G = np.zeros((nu, nv, 3))
    p = 2.6
    for i, u in enumerate(np.linspace(0.02, math.pi - 0.02, nu)):
        for j in range(nv):
            v = 2 * math.pi * j / nv
            sg = lambda t: math.copysign(abs(t) ** (2 / p), t)
            q = np.array([sg(math.cos(u)) * 0.115, sg(math.sin(u)) * sg(math.sin(v)) * 0.072, sg(math.sin(u)) * sg(math.cos(v)) * 0.085])
            q[2] -= 0.30 * max(0, q[0] + 0.03) * 1.0
            q[1] *= 1 - 0.25 * (q[0] / 0.115) * 0.5
            G[i, j] = q
    back = -0.045
    G[..., 2] = np.where(G[..., 2] < back - 0.30 * np.maximum(0, G[..., 0] + 0.03), back - 0.30 * np.maximum(0, G[..., 0] + 0.03), G[..., 2])
    for lo, name in ((True, 'plastic'), (False, 'paint')):
        # The cap painted, the foot black.
        k = Patch(name, 2)
        A = Patch('')
        A.grid(G + cen, closed_v=True)
        P, N, _ = A.arrays()
        cy = P[:, :, 1].mean(1) - cen[1]
        m = (cy < -0.03) if lo else (cy >= -0.03)
        P, N = P[m], N[m]
        # Outward.
        o = ((P.mean(1) - cen) * N.mean(1)).sum(1)
        if (o < 0).mean() > 0.5:
            P, N = P[:, ::-1], -N[:, ::-1]
        k.tris(P, N)
        out.append(k)
    g = Patch('mirror', 1)
    ring = []
    for j in range(20):
        v = 2 * math.pi * j / 20
        sg = lambda t: math.copysign(abs(t) ** (2 / 3.2), t)
        qx, qy = sg(math.cos(v)) * 0.098, sg(math.sin(v)) * 0.058
        ring.append(cen + np.array([qx, qy, back - 0.30 * max(0, qx + 0.03) - 0.002]))
    ring = np.array(ring)
    m0 = ring.mean(0)
    T = np.array([[m0, ring[(j + 1) % 20], ring[j]] for j in range(20)])
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    T[n[:, 2] > 0] = T[n[:, 2] > 0][:, ::-1]
    g.tris(T)
    out.append(g)
    arm = Patch('plastic', 2)
    arm.box((foot[0] - 0.03, y - 0.03, z - 0.02), (cen[0] - 0.03, y + 0.005, z + 0.05), 0.012)
    out.append(arm)
    return out
