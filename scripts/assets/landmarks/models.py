# The city's landmarks as meshes, in metres: x to the right as one stands before it, y away from the street, z up, the middle of the
# footprint at the origin. Every face carries a surface (LAYERS) and a tint. `near` picks the level of detail: the near model for the
# streets round it, the far one for the skyline. Run by preview.py (looks) in Blender; no modifiers, so the numbers here are the model.
import math
PI = math.pi
LAYERS = ['concrete', 'paving', 'glass', 'metal', 'plain', 'water', 'light', 'beacon', 'brick', 'copper']
TILE = dict(concrete=4.0, paving=3.0, glass=3.1, metal=3.0, plain=4.0, water=6.0, light=1.0, beacon=1.0, brick=2.0, copper=3.0)
WARM, PALE, DARK, WHITE = (.66, .625, .57), (.82, .79, .74), (.34, .34, .35), (.90, .90, .88)

class Mesh:
    def __init__(s): s.v, s.f, s.uv, s.layer, s.tint, s.floors = [], [], [], [], [], []; s.pane = (1.6, 3.15, 0, False)
    def face(s, pts, layer, tint=WARM, uv=None):
        b = len(s.v); s.v += [tuple(p) for p in pts]; s.f.append(tuple(range(b, b + len(pts)))); s.layer.append(layer); s.tint.append(tint)
        if uv is None:
            (ax, ay, az), (bx, by, bz), (cx, cy, cz) = pts[0], pts[1], pts[2]; u, w = (bx - ax, by - ay, bz - az), (cx - bx, cy - by, cz - bz)
            n = [abs(u[1] * w[2] - u[2] * w[1]), abs(u[2] * w[0] - u[0] * w[2]), abs(u[0] * w[1] - u[1] * w[0])]; k = n.index(max(n)); i, j = [(1, 2), (0, 2), (0, 1)][k]; uv = [(p[i], p[j]) for p in pts]
        # Glass counts its bays and storeys from the first (pane: a bay's width, a storey's height, the first floor, whether the far model paints the floors' edges).
        w, h, z0, edges = s.pane; t = TILE[layer]; s.uv.append([(a / w, (c - z0) / h) for a, c in uv] if layer == 'glass' else [(a / t, c / t) for a, c in uv]); s.floors.append(edges and layer == 'glass')
    def tris(s): return sum(len(f) - 2 for f in s.f)

    def sweep(s, rings, layers, tints=WARM, closed=True):
        """rings: lists of as many points, counter-clockwise from above, from the bottom up; layers: one, or one for each side."""
        n = len(rings[0]); sides = n if closed else n - 1; mid = rings[len(rings) // 2]; at = [0]
        for i in range(sides): at.append(at[-1] + math.dist(mid[i], mid[(i + 1) % n]))
        for lo, hi in zip(rings, rings[1:]):
            for i in range(sides):
                j = (i + 1) % n; la = layers if isinstance(layers, str) else layers[i]; ti = tints if isinstance(tints[0], float) else tints[i]
                q = [(lo[i], (at[i], lo[i][2])), (lo[j], (at[i + 1], lo[j][2])), (hi[j], (at[i + 1], hi[j][2])), (hi[i], (at[i], hi[i][2]))]
                k = [q[0]] + [b for a, b in zip(q, q[1:]) if math.dist(a[0], b[0]) > 1e-4]
                if math.dist(k[0][0], k[-1][0]) < 1e-4: k.pop()
                if len(k) > 2: s.face([p for p, _ in k], la, ti, [w for _, w in k])

    def turn(s, prof, seg, layer='concrete', tint=WARM, x=0, y=0, a0=0, a1=2 * PI):
        """prof: (r, z[, layer[, tint]]) from the bottom's middle round the outside to the top's; what a point names holds from it on."""
        whole = abs(a1 - a0 - 2 * PI) < 1e-6; m = seg if whole else seg + 1; an = [a0 + (a1 - a0) * k / seg for k in range(m)]
        for p, q in zip(prof, prof[1:]):
            layer = p[2] if len(p) > 2 else layer; tint = p[3] if len(p) > 3 else tint; rm = max(p[0], q[0]); run = math.dist(p[:2], q[:2]); flat = abs(p[1] - q[1]) < abs(p[0] - q[0]) * .5
            for k in range(seg):
                a, b = an[k], an[(k + 1) % m]; bb = b if b > a else b + 2 * PI
                pts, uv = [], []
                for r, z, w, v in ((p[0], p[1], a, 0), (p[0], p[1], b, 0), (q[0], q[1], b, 1), (q[0], q[1], a, 1)):
                    c = (x + r * math.cos(w), y + r * math.sin(w), z)
                    if pts and math.dist(c, pts[-1]) < 1e-4 or pts and math.dist(c, pts[0]) < 1e-4: continue
                    pts.append(c); uv.append((c[0], c[1]) if flat else (rm * (w if w >= a else bb), z if not flat else run * v))
                if len(pts) > 2: s.face(pts, layer, tint, uv)

    def prism(s, poly, z0, z1, layer='concrete', tint=WARM, top=None, under=False, ttint=None):
        s.sweep([[(x, y, z) for x, y in poly] for z in (z0, z1)], layer, tint)
        if top != 0: s.face([(x, y, z1) for x, y in poly], top or layer, ttint or tint)
        if under: s.face([(x, y, z0) for x, y in poly][::-1], layer, tint)

    def box(s, x0, x1, y0, y1, z0, z1, layer='concrete', tint=WARM, under=False, top=None): s.prism([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, layer, tint, top, under)

    def post(s, x, y, ang, out, half, z0, z1, layer='metal', tint=DARK, lean=0):
        """A thin upright that stands `out` before a wall facing `ang`: its front and two sides. lean: how much further out its head is."""
        c, d = math.cos(ang), math.sin(ang); g = lambda o, a, z: (x + c * o - d * a, y + d * o + c * a, z)
        for a, b in (((0, -half), (out, -half)), ((out, -half), (out, half)), ((out, half), (0, half))): s.face([g(*a, z0), g(*b, z0), g(b[0] + lean, b[1], z1), g(a[0] + lean, a[1], z1)], layer, tint)

def disc(r, seg, x=0, y=0, a0=0): return [(x + r * math.cos(a0 + 2 * PI * k / seg), y + r * math.sin(a0 + 2 * PI * k / seg)) for k in range(seg)]
def smooth(t): t = max(0, min(1, t)); return t * t * (3 - 2 * t)

# --- The tower --------------------------------------------------------------------------------------------------------------------
TOWER_H, POD = 330.0, 203.0
def tower(near=True):
    m = Mesh(); fins = [PI / 2, PI / 2 + 2 * PI / 3, PI / 2 + 4 * PI / 3]
    tip = lambda z: 6.6 + 10.6 * math.exp(-z / 27) + 3.0 * (1 - z / POD); half = lambda z: 1.75 + .95 * (1 - z / POD) + .5 * math.exp(-z / 27); core = lambda z: 3.9 + .8 * (1 - z / POD)
    # The shaft: three fins about a core, their sides ribbed as the boards left them, a glazed lift in each recess with a line of light down either side.
    def ring(z):
        pts, la = [], []
        for a in fins:
            d, n = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a)); R, t, c = tip(z), half(z), core(z); s0 = (c - .866 * t) / .5; put = lambda s, o, l='concrete': (pts.append((d[0] * s + n[0] * o, d[1] * s + n[1] * o, z)), la.append(l))
            ribs = 4 if near else 0; e = .34; g = R - .7
            put(s0, -t)
            for k in range(ribs):
                w = (g - s0) / ribs; u = s0 + w * k + w * .3
                put(u, -t); put(u + .12, -t + e); put(u + w * .4 - .12, -t + e); put(u + w * .4, -t)
            put(g, -t); put(R, -t + .7)
            if near: put(R, -.55); put(R - .45, -.4); put(R - .45, .4); put(R, .55)
            put(R, t - .7); put(g, t)
            for k in range(ribs - 1, -1, -1):
                w = (g - s0) / ribs; u = s0 + w * k + w * .3
                put(u + w * .4, t); put(u + w * .4 - .12, t - e); put(u + .12, t - e); put(u, t)
            put(s0, t)
            # The recess: concrete, light, glass, light, concrete.
            b = a + PI / 3; q = (math.cos(b), math.sin(b)); r = (-q[1], q[0]); w = abs(d[0] * s0 * r[0] + d[1] * s0 * r[1] + n[0] * t * r[0] + n[1] * t * r[1])
            for f, l in ((-.72, 'light'), (-.6, 'glass'), (.6, 'light'), (.72, 'concrete')): pts.append((q[0] * c + r[0] * w * f, q[1] * c + r[1] * w * f, z)); la[-1 if f == -.72 else len(la) - 1] = la[-1]; la.append(l)
        return pts, la
    zs = [0, 4, 9, 15, 22, 30, 40, 52, 66, 84, 104, 126, 150, 176, POD - 6] if near else [0, 9, 22, 42, 75, 120, POD - 6]
    rs = [ring(z) for z in zs]; m.sweep([r[0] for r in rs], rs[0][1], [dict(glass=(.5, .58, .62), light=(1., 1., 1.)).get(l, WARM) for l in rs[0][1]])
    # The pod: a corbelled cone, a white ring like a tyre, a leaning band of glass, a second one, an open terrace, a smaller drum, a shallow roof.
    s = 96 if near else 14; p = POD; G = (.42, .52, .58); m.pane = (1.35, 3.3, 0, False); arc = [(12.0 + 2.9 * math.sin(q), p + 1.6 - 3.1 * math.cos(q)) for q in [PI * (.02 + .74 * k / (9 if near else 2)) for k in range((10 if near else 3))]]
    m.turn([(4.4, p - 13), (6.6, p - 9), (9.2, p - 3.2), (11.7, p - 1.6)] + [(r - .3, z, 'concrete', PALE) for r, z in arc] + [(13.75, arc[-1][1], 'plain', WHITE), (13.75, arc[-1][1] + .3), (13.3, arc[-1][1] + .3, 'glass', G), (15.9, p + 8.2, 'plain', WHITE), (16.5, p + 8.2), (16.5, p + 9.1), (15.7, p + 9.1, 'glass', G), (15.7, p + 12.4, 'plain', WHITE), (16.4, p + 12.4), (16.4, p + 13.1), (12.4, p + 13.1, 'glass', G), (12.4, p + 16.4, 'plain', WHITE), (13.1, p + 16.4), (13.1, p + 17), (5.2, p + 20.6, 'concrete', WARM), (4.4, p + 20.6)], s)
    if near:
        for k in range(24):  # corbels under the pod
            a = 2 * PI * (k + .5) / 24; c, d = math.cos(a), math.sin(a); g = lambda r, o, z: (c * r - d * o, d * r + c * o, z); P = [(6.3, p - 9.4), (11.6, p - 2.3), (11.9, p - 1.4), (6.3, p - 6)]
            for o, sgn in ((-.22, 1), (.22, -1)): m.face([g(r, o, z) for r, z in (P if sgn > 0 else P[::-1])], 'concrete')
            m.face([g(P[0][0], .22, P[0][1]), g(P[0][0], -.22, P[0][1]), g(P[1][0], -.22, P[1][1]), g(P[1][0], .22, P[1][1])][::-1], 'concrete', PALE)
        for k in range(48):  # the bowl's ribs, from the corbels up to the sill
            a = 2 * PI * (k + .25) / 48; c, d = math.cos(a), math.sin(a); g = lambda r, o, z: (c * r - d * o, d * r + c * o, z); I, O = [(r - .35, z) for r, z in arc], [(r + .12, z - .1 * (1 - i / 9)) for i, (r, z) in enumerate(arc)]
            for i in range(len(arc) - 1): m.face([g(*q) for q in ((I[i][0], -.24, I[i][1]), (O[i][0], -.24, O[i][1]), (O[i + 1][0], -.24, O[i + 1][1]), (I[i + 1][0], -.24, I[i + 1][1]))], 'concrete', PALE); m.face([g(*q) for q in ((O[i][0], -.24, O[i][1]), (O[i][0], .24, O[i][1]), (O[i + 1][0], .24, O[i + 1][1]), (O[i + 1][0], -.24, O[i + 1][1]))], 'concrete', PALE); m.face([g(*q) for q in ((O[i][0], .24, O[i][1]), (I[i][0], .24, I[i][1]), (I[i + 1][0], .24, I[i + 1][1]), (O[i + 1][0], .24, O[i + 1][1]))], 'concrete', PALE)
        for r, z0, z1, n, lean in ((13.3, arc[-1][1] + .3, p + 8.2, 72, 2.6), (15.7, p + 9.1, p + 12.4, 72, 0), (12.4, p + 13.1, p + 16.4, 48, 0)):
            for k in range(n): a = 2 * PI * k / n; m.post(r * math.cos(a), r * math.sin(a), a, .16, .07, z0, z1, 'metal', WHITE, lean)
        m.turn([(16.1, p + 14.15, 'metal', DARK), (16.22, p + 14.15), (16.22, p + 14.25), (16.1, p + 14.25)], 72)
        for k in range(72): a = 2 * PI * k / 72; m.post(16.1 * math.cos(a), 16.1 * math.sin(a), a, .06, .03, p + 13.1, p + 14.15)
    # Above it a six-sided shaft, a lookout like a collar, and the mast.
    up = [p + 20.6, 240, 262] if near else [p + 20.6, 262]; hx = lambda z: 4.3 - 1.2 * (z - p - 20) / 40
    def hexa(z):
        r = hx(z); o = []
        for k in range(6):
            a, b = PI / 6 + PI / 3 * k, PI / 6 + PI / 3 * (k + 1); A, B = (r * math.cos(a), r * math.sin(a)), (r * math.cos(b), r * math.sin(b)); L = lambda t, i=1.0: ((A[0] + (B[0] - A[0]) * t) * i, (A[1] + (B[1] - A[1]) * t) * i, z)
            o += [L(0), L(.28), L(.34, .93), L(.66, .93), L(.72)] if near else [L(0)]
        return o
    m.sweep([hexa(z) for z in up], 'concrete')
    m.turn([(3.2, 261), (5.2, 264, 'plain', WHITE), (6.3, 265.2), (6.6, 266, 'glass', G), (6.2, 268.6, 'plain', WHITE), (6.6, 268.6), (6.6, 269.1), (2.2, 271.4, 'metal', PALE), (1.7, 272)], 48 if near else 8)
    RED = (.62, .07, .05); z = 271.5
    for i, (r, h) in enumerate(((1.75, 13), (1.4, 13), (1.05, 12), (.72, 11), (.36, TOWER_H - 320.5))): m.turn([(r, z, 'metal', RED if i % 2 else WHITE), (r * .9, z + h), (r * .9 if i < 4 else 0, z + h + (0 if i < 4 else .01))] + ([(0, z + h)] if i < 4 else []), 16 if near else 4); z += h
    for z, r, n in ((268.9, 6.7, 6), (p + 13, 16.5, 6), (284.5, 1.8, 3), (309.5, 1.0, 3)):  # red warning lamps
        n = n if near else max(1, n // 2 - (n == 3))
        for k in range(n): a = 2 * PI * k / n; x, y = r * math.cos(a), r * math.sin(a); q = .28 if near else .4; m.box(x - q, x + q, y - q, y + q, z, z + .7, 'beacon', (1., .05, .03))
    # The base: a round hall of glass between the fins under a wide concrete roof; its door faces the street.
    b = 72 if near else 11
    m.pane = (1.75, 3.1, 1.0, False)
    m.turn([(15.2, 0, 'concrete', DARK), (15.2, .5, 'glass', G), (15.2, 7.2, 'concrete', PALE), (18.6, 7.6), (18.9, 7.8), (18.9, 9.3), (18.5, 9.3), (18.5, 8.8, 'paving', PALE), (9, 9.9), (6, 9.9)], b)
    if near:
        for k in range(54): a = 2 * PI * (k + .5) / 54; m.post(15.2 * math.cos(a), 15.2 * math.sin(a), a, .22, .06, .5, 7.25)
        m.turn([(15.2, 4.0, 'metal', DARK), (15.36, 4.0), (15.36, 4.14), (15.2, 4.14)], b)
        for k in range(36): a = 2 * PI * (k + .5) / 36; m.post(15.4 * math.cos(a), 15.4 * math.sin(a), a, 3.1, .14, 6.75, 7.5, 'concrete', PALE)
        m.box(-3.4, 3.4, -18.6, -14.6, 3.9, 4.25, 'plain', WHITE, True); m.box(-3.2, -2.9, -18.3, -18.0, 0, 3.9, 'metal', DARK); m.box(2.9, 3.2, -18.3, -18.0, 0, 3.9, 'metal', DARK)
        for x in (-2.7, -.9, .9): m.box(x + .08, x + 1.72, -15.75, -15.6, .05, 3.5, 'glass', (.25, .3, .32)); m.box(x, x + .08, -15.85, -15.5, 0, 3.6, 'metal', DARK)
        m.box(-2.8, 2.8, -15.9, -15.4, 3.5, 3.9, 'metal', DARK, True)
    return m

# --- The city hall ----------------------------------------------------------------------------------------------------------------
HALL_Y, POD_H, STAIR = 21.0, 7.6, (-22.5, -12.5, -17.2, -3.4)
def hall(near=True):
    m = Mesh(); cy = HALL_Y; G = (.40, .50, .55); FL = 3.15
    # The square, paved in light fields between dark bands.
    if near:
        cut = lambda a, b, n: [v for i in range(n) for v in (a + (b - a) * i / n, a + (b - a) * i / n + .55)] + [b]; X, Y = cut(-33, 33, 8), cut(-46.5, 46.5, 11); m.prism([(-33, -46.5), (33, -46.5), (33, 46.5), (-33, 46.5)], -.3, .02, 'paving', PALE, top=0)
        for i, (x0, x1) in enumerate(zip(X, X[1:])):
            for j, (y0, y1) in enumerate(zip(Y, Y[1:])):
                if y0 < 6: m.face([(x0, y0, .02), (x1, y0, .02), (x1, y1, .02), (x0, y1, .02)], 'paving', PALE if i % 2 and j % 2 else (.42, .40, .38))
        m.face([(-33, Y[11], .02), (33, Y[11], .02), (33, 46.5, .02), (-33, 46.5, .02)], 'paving', PALE)
    else: m.box(-33, 33, -46.5, 46.5, -.3, .02, 'paving', PALE)
    # The podium: a deep concrete band on columns, the ground floor's glass set back under it.
    def rnd(x0, x1, y0, y1, r, k):
        o = []
        for x, y, a in ((x1 - r, y0 + r, -PI / 2), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, PI / 2), (x0 + r, y0 + r, PI)): o += [(x + r * math.cos(a + PI / 2 * i / k), y + r * math.sin(a + PI / 2 * i / k)) for i in range(k + 1)]
        return o
    k = 8 if near else 2; P0, P1 = rnd(-31.5, 31.5, -3.5, 45.5, 8, k), rnd(-30.6, 30.6, -2.6, 44.6, 7.4, k); m.pane = (1.8, 5.2, 0, False)
    m.prism(P1, 0, 4.9, 'glass', G, top=0); m.prism(P0, 4.8, POD_H, 'concrete', PALE, top=0, under=True); In = rnd(-31, 31, -3, 45, 7.5, k)
    # Its parapet, open where the stair comes up.
    def rail(a, b, c, d):
        z, t = POD_H, POD_H + 1; m.face([(*a, z), (*b, z), (*b, t), (*a, t)], 'concrete', PALE); m.face([(*a, t), (*b, t), (*c, t), (*d, t)], 'concrete', PALE); m.face([(*d, t), (*c, t), (*c, z), (*d, z)], 'concrete', PALE)
    for i in range(len(P0) - 1): rail(P0[i], P0[i + 1], In[i + 1], In[i])
    S0, S1 = STAIR[0] - .4, STAIR[1] + .4; rail(P0[-1], (S0, -3.5), (S0, -3), In[-1]); rail((S1, -3.5), P0[0], In[0], (S1, -3)); m.face([(S0, -3.5, POD_H), (S1, -3.5, POD_H), (S1, -3, POD_H), (S0, -3, POD_H)], 'paving', WARM)
    for x, sg in ((S0, 1), (S1, -1)): q = [(x, -3.5, POD_H), (x, -3, POD_H), (x, -3, POD_H + 1), (x, -3.5, POD_H + 1)]; m.face(q if sg > 0 else q[::-1], 'concrete', PALE)
    m.face([(x, y, POD_H) for x, y in In], 'paving', WARM)
    if near:
        L = 0; per = [(a, b, math.dist(a, b)) for a, b in zip(P1, P1[1:] + P1[:1])]; tot = sum(d for *_, d in per); n = 120; step = tot / n; at = 0; it = iter(per); a, b, d = next(it)
        for i in range(n):
            while i * step - at > d: at += d; a, b, d = next(it)
            t = (i * step - at) / max(d, 1e-6); x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t; an = math.atan2(b[1] - a[1], b[0] - a[0]) - PI / 2; m.post(x, y, an, .12, .05, 0, 4.85)
            if i % 5 == 0: m.post(x, y, an, .75, .3, 0, 4.85, 'concrete', PALE)
        # The way in, under a thin slab that reaches out over the steps; three poles and stone benches on the square.
        m.box(-9, 9, -9.4, -3.0, 3.9, 4.25, 'plain', WHITE, True)
        for x in (-8.4, 8.0): m.box(x, x + .4, -9.0, -8.6, 0, 3.9, 'concrete', WARM)
        for i in range(6): m.box(-4.8 + 1.6 * i + .06, -3.2 + 1.6 * i - .06, -3.0, -2.85, .05, 3.1, 'glass', (.55, .6, .62)); m.box(-4.8 + 1.6 * i - .06, -4.8 + 1.6 * i + .06, -3.1, -2.6, 0, 3.3, 'metal', DARK)
        m.box(-5, 5, -3.1, -2.6, 3.1, 3.4, 'metal', DARK, True)
        for i in range(3): m.turn([(.11, 0), (.05, 15), (.12, 15), (.12, 15.2), (0, 15.25)], 8, 'metal', WHITE, 20 + 3.2 * i, -11); m.turn([(.5, 0), (.5, .35), (0, .35)], 12, 'concrete', PALE, 20 + 3.2 * i, -11)
        for x, y in ((-28, -41), (-28, -34), (-28, -27), (-19, -42), (-19, -35), (-19, -28)): m.box(x - .3, x + .3, y - 2, y + 2, .34, .5, 'concrete', PALE, True); m.box(x - .2, x + .2, y - 1.5, y - 1.1, 0, .34); m.box(x - .2, x + .2, y + 1.1, y + 1.5, 0, .34)
    # The two towers: crescents that turn their glass to one another and their ribbed concrete backs to the city; their heads rise to the back.
    def crescent(a0, a1, floors, head):
        ri = 22.0; n = 40 if near else 10; an = [a0 + (a1 - a0) * i / n for i in range(n + 1)]; z0 = POD_H; top = z0 + floors * FL
        deep = lambda t: 3.2 + 4.6 * math.sin(PI * t) ** .8 if 0 < t < 1 else 3.2
        back = (lambda a: (a - a0) / (a1 - a0)) if a0 < PI / 2 and a1 < PI else (lambda a: (a1 - a) / (a1 - a0)); crown = lambda a: top + 1.2 + head * smooth(back(a)) ** 1.2
        pt = lambda r, a, z: (r * math.cos(a), cy + r * math.sin(a), z)
        # The back: upright ribs, a little apart from floor to floor by the joints of the casting.
        bn = 72 if near else 10; sec = []
        for i in range(bn + 1):
            t = i / bn; a = a0 + (a1 - a0) * t; r = ri + deep(t)
            sec += [(r, a)] if not near or i == bn else [(r, a), (r, a + (a1 - a0) / bn * .55), (r - .38, a + (a1 - a0) / bn * .62), (r - .38, a + (a1 - a0) / bn * .93)]
        lv = [z0 + (top - z0) * f for f in ((0, .34, .67, 1) if near else (0, 1))]
        m.sweep([[pt(r, a, z) for r, a in sec] for z in lv] + [[pt(r, a, crown(a)) for r, a in sec]], 'concrete', PALE, closed=False)
        # Its glass, floor by floor, each floor's edge a thin shelf before it; fins between every window.
        back_in = [pt(ri + .5, a, 0) for a in an][::-1]; m.pane = (sum(math.dist(p, q) for p, q in zip(back_in, back_in[1:])) / 20, FL, z0, not near)
        m.sweep([[(x, y, z) for x, y, _ in back_in] for z in (z0, top)], 'glass', G, closed=False)
        for e, sg in ((0, 1), (n, -1)):  # the ends, blank
            a = an[e]; r0, r1 = ri, ri + 3.2; c = [pt(r0, a, z0), pt(r1, a, z0), pt(r1, a, crown(a)), pt(r0, a, crown(a))]; m.face(c if sg > 0 else c[::-1], 'concrete', PALE)
        if near:
            for f in range(floors + 1):
                z = z0 + f * FL
                for i in range(n):
                    a, b = an[i], an[i + 1]; ro = ri - .15; h = .42
                    m.face([pt(ro, b, z - h), pt(ro, a, z - h), pt(ro, a, z), pt(ro, b, z)], 'plain', WHITE); m.face([pt(ro, b, z), pt(ro, a, z), pt(ri + .5, a, z), pt(ri + .5, b, z)], 'plain', WHITE); m.face([pt(ri + .5, b, z - h), pt(ri + .5, a, z - h), pt(ro, a, z - h), pt(ro, b, z - h)], 'plain', PALE)
            for i in range(n * 2 + 1): a = a0 + (a1 - a0) * i / n / 2; x, y, _ = pt(ri + .5, a, 0); m.post(x, y, a + PI, .34 if i % 4 else .62, .045 if i % 4 else .12, z0, top, 'metal' if i % 4 else 'plain', DARK if i % 4 else WHITE)
        # The head: a blank band with a slot of louvres, the roof behind it.
        for i in range(n):
            a, b = an[i], an[i + 1]; ta, tb = i / n, (i + 1) / n; ro = ri - .15; m.face([pt(ro, b, top), pt(ro, a, top), pt(ro, a, crown(a)), pt(ro, b, crown(b))], 'concrete', PALE)
            m.face([pt(ro, b, crown(b)), pt(ro, a, crown(a)), pt(ri + deep(ta), a, crown(a)), pt(ri + deep(tb), b, crown(b))], 'concrete', WARM)
    crescent(math.radians(-54), math.radians(62), 26, 5.0); crescent(math.radians(118), math.radians(234), 19, 4.0); m.pane = (1.7, 2, 0, False)
    # The council's chamber: a saucer on a stem between them, ribbed below, a ring of glass under its lid.
    s = 72 if near else 18; z = POD_H; k = 9 if near else 3; z += 1.4; bowl = [(4.2 + 9.2 * math.sin(PI / 2 * i / k), z + 1.6 + 4.2 * (1 - math.cos(PI / 2 * i / k)) ** 1.0) for i in range(k + 1)]; lid = [(13.2 * math.cos(PI / 2 * i / k), z + 7.3 + 3.9 * math.sin(PI / 2 * i / k)) for i in range(k + 1)]
    m.turn([(4.6, z - 1.4), (4.2, z + 1.6)] + bowl + [(13.9, z + 5.8), (13.9, z + 6.3), (13.0, z + 6.3, 'glass', G), (13.0, z + 7.1, 'concrete', PALE), (13.7, z + 7.1), (13.7, z + 7.3)] + lid, s, 'concrete', PALE, 0, cy)
    if near:
        for i in range(36):
            a = 2 * PI * i / 36; c, d = math.cos(a), math.sin(a); g = lambda r, o, h: (c * r - d * o, cy + d * r + c * o, h)
            e = lambda r: .5 * max(0, (r - 6) / 7.4)
            for (r0, h0), (r1, h1) in zip(bowl[2:], bowl[3:]):
                for q in ([g(r0, .13, h0), g(r0, .13, h0 - e(r0)), g(r1, .13, h1 - e(r1)), g(r1, .13, h1)], [g(r1, -.13, h1), g(r1, -.13, h1 - e(r1)), g(r0, -.13, h0 - e(r0)), g(r0, -.13, h0)], [g(r0, .13, h0 - e(r0)), g(r0, -.13, h0 - e(r0)), g(r1, -.13, h1 - e(r1)), g(r1, .13, h1 - e(r1))]): m.face(q, 'concrete', PALE)
        for i in range(48): a = 2 * PI * i / 48; m.post(13 * math.cos(a), cy + 13 * math.sin(a), a, .1, .05, z + 6.3, z + 7.1)
    # A broad stair from the square up to the podium's roof, on the left.
    n = 44 if near else 1; x0, x1, y0, y1 = STAIR
    for i in range(n):
        a, b = y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n; u, w = POD_H * i / n, POD_H * (i + 1) / n
        if near: m.face([(x0, a, u), (x1, a, u), (x1, a, w), (x0, a, w)], 'concrete', WARM); m.face([(x0, a, w), (x1, a, w), (x1, b, w), (x0, b, w)], 'concrete', PALE)
        else: m.face([(x0, a, u), (x1, a, u), (x1, b, w), (x0, b, w)], 'concrete', PALE)
    for x in (x0 - .4, x1): m.face([(x, y0, 0), (x, y1, 0), (x, y1, POD_H + 1), (x, y0, 1)][::-1], 'concrete', PALE); m.face([(x + .4, y0, 0), (x + .4, y1, 0), (x + .4, y1, POD_H + 1), (x + .4, y0, 1)], 'concrete', PALE); m.face([(x, y0, 1), (x + .4, y0, 1), (x + .4, y1, POD_H + 1), (x, y1, POD_H + 1)], 'concrete', PALE); m.face([(x, y0, 0), (x + .4, y0, 0), (x + .4, y0, 1), (x, y0, 1)], 'concrete', PALE)
    # The square's pool, and three thin arches that fan out over it, the middle one the highest.
    X0, X1, Y0, Y1 = -11.0, 27.0, -39.0, -21.0; w = .5
    for a in ((X0 - w, X1 + w, Y0 - w, Y0), (X0 - w, X1 + w, Y1, Y1 + w), (X0 - w, X0, Y0, Y1), (X1, X1 + w, Y0, Y1)): m.box(*a, 0, .45, 'concrete', PALE)
    m.face([(X0, Y0, .3), (X1, Y0, .3), (X1, Y1, .3), (X0, Y1, .3)], 'water', (.2, .33, .36))
    for (ya, yb, h) in ((-34.6, -36.4, 8.2), (-30.0, -30.0, 10.6), (-25.4, -23.6, 8.2)):
        n = 28 if near else 7; pts = []
        for i in range(n + 1): t = i / n; x = X0 - 1.4 + (X1 - X0 + 2.8) * t; q = 1 - (2 * t - 1) ** 2; pts.append((x, ya + (yb - ya) * t, h * q ** .82, 1.05 - .5 * q, .85 - .5 * q))
        for e in (0, n): x, y = pts[e][:2]; m.box(x - 1.5, x + 1.5, y - 1.45, y + 1.45, 0, .75, 'concrete', PALE)
        rows = []
        for i, (x, y, z, hw, th) in enumerate(pts):
            a, b = pts[max(0, i - 1)], pts[min(n, i + 1)]; dx, dz = b[0] - a[0], b[2] - a[2]; L = math.hypot(dx, dz); nx, nz = -dz / L, dx / L; rows.append([(x, y - hw, max(0, z)), (x, y + hw, max(0, z)), (x + nx * th, y + hw, z + nz * th), (x + nx * th, y - hw, z + nz * th)])
        for p, q in zip(rows, rows[1:]):
            for i in range(4): j = (i + 1) % 4; m.face([p[i], q[i], q[j], p[j]][::-1], 'concrete', WHITE)
    return m

ALL = dict(tower=tower, hall=hall)

# How much of the building's own light falls on a point of its concrete after dark: the shaft beside its lines of light, the pod's bowl
# from below, the crescents' backs from their feet, the saucer from under its lip, the arches from the pool.
def glow(kind, x, y, z, layer):
    r = math.hypot(x, y)
    if layer in ('glass', 'water', 'beacon', 'light'): return 0
    if kind == 'tower':
        if z < POD - 6:
            c = min(abs((math.atan2(y, x) - q + PI) % (2 * PI) - PI) for q in (-PI / 2, PI / 6, 5 * PI / 6)); return (.16 + .84 * math.exp(-((r * math.sin(min(c, PI / 2)) / 3.0) ** 2))) * smooth((z - 8) / 14)
        if z < POD + 5: return .75 * (1 - .6 * smooth((z - POD + 6) / 11)) + .1
        return .5 if POD + 19 < z < POD + 26 else .28 if z < 262 else .4 if z > 271 else .1
    if kind == 'hall':
        q = math.hypot(x, y - HALL_Y)
        if y < -17: return .5 if z > .8 else 0
        if q < 15 and z < 19: return .7 if z < 15 else .15
        return .75 * math.exp(-(z - POD_H) / 16) if q > 24 and z > POD_H - .1 else 0
    return 0
