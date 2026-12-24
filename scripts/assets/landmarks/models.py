# The city's landmarks as meshes, in metres: x to the right as one stands before it, y away from the street, z up, the middle of the
# footprint at the origin. Every face carries a surface (LAYERS) and a tint. `near` picks the level of detail: the near model for the
# streets round it, the far one for the skyline. Run by preview.py (looks) in Blender; no modifiers, so the numbers here are the model.
import math
PI = math.pi
LAYERS = ['concrete', 'paving', 'glass', 'metal', 'plain', 'water', 'light', 'beacon', 'brick', 'copper', 'stone', 'slate', 'paint']
TILE = dict(concrete=4.0, paving=3.0, glass=3.1, metal=3.0, plain=4.0, water=6.0, light=1.0, beacon=1.0, brick=1.0, copper=3.0, stone=2.2, slate=2.0, paint=1.0)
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

    def post(s, x, y, ang, out, half, z0, z1, layer='metal', tint=DARK, lean=0, foot=False):
        """A thin upright that stands `out` before a wall facing `ang`: its front and two sides. lean: how much further out its head is."""
        c, d = math.cos(ang), math.sin(ang); g = lambda o, a, z: (x + c * o - d * a, y + d * o + c * a, z)
        if foot: s.face([g(0, half, z0), g(out, half, z0), g(out, -half, z0), g(0, -half, z0)], layer, tint)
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
    s = 96 if near else 13; p = POD; G = (.42, .52, .58); m.pane = (1.35, 3.3, 0, False); arc = [(12.0 + 2.9 * math.sin(q), p + 1.6 - 3.1 * math.cos(q)) for q in [PI * (.02 + .74 * k / (9 if near else 2)) for k in range((10 if near else 3))]]
    m.turn([(4.4, p - 13), (6.6, p - 9), (9.2, p - 3.2), (11.7, p - 1.6)] + [(r - .3, z, 'concrete', PALE) for r, z in arc] + [(13.75, arc[-1][1], 'plain', WHITE), (13.75, arc[-1][1] + .3), (13.3, arc[-1][1] + .3, 'glass', G), (15.9, p + 8.2, 'plain', WHITE), (16.5, p + 8.2), (16.5, p + 8.5, 'light', (1., 1., 1.)), (16.5, p + 8.75, 'plain', WHITE), (16.5, p + 9.1), (15.7, p + 9.1, 'glass', G), (15.7, p + 12.4, 'plain', WHITE), (16.4, p + 12.4), (16.4, p + 13.1), (12.4, p + 13.1, 'glass', G), (12.4, p + 16.4, 'plain', WHITE), (13.1, p + 16.4), (13.1, p + 17), (5.2, p + 20.6, 'concrete', WARM), (4.4, p + 20.6)], s)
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

# --- Helpers for the masonry ones ---------------------------------------------------------------------------------------------------
BRICK, STONE, CREAM, VERDE = (.47, .20, .135), (.44, .395, .325), (.80, .75, .64), (.34, .54, .46)
def lerp(a, b, t): return tuple(p + (q - p) * t for p, q in zip(a, b))
def ngon(r, n, x=0, y=0, a0=0): return disc(r, n, x, y, a0)

def pierce(m, A, B, z0, z1, u0, u1, v0, v1, rise=0, depth=.35, layer='brick', tint=BRICK, trim=None, bars=(1, 1), glass=(.40, .48, .52), seg=6, door=False, off=0):
    """A stretch of wall from A to B (counter-clockwise round the house) with one opening in it, u0..u1 along it and v0..v1 high (its head an
    arch of `rise`): the wall, the reveal, the glass set back, its bars and a trim round it."""
    L = math.dist(A, B); d = ((B[0] - A[0]) / L, (B[1] - A[1]) / L); n = (d[1], -d[0]); P = lambda u, z, o=0: (A[0] + d[0] * u + n[0] * o, A[1] + d[1] * u + n[1] * o, z)
    Q = lambda pts, la=layer, ti=tint, o=0: m.face([P(u, z, o) for u, z in pts], la, ti, [(off + u, z) for u, z in pts])
    if v0 > z0: Q([(u0, z0), (u1, z0), (u1, v0), (u0, v0)])
    if u0 > 1e-3: Q([(0, z0), (u0, z0), (u0, z1), (0, z1)])
    if u1 < L - 1e-3: Q([(u1, z0), (L, z0), (L, z1), (u1, z1)])
    c, r = (u0 + u1) / 2, (u1 - u0) / 2; head = [(c + r * math.cos(PI * i / seg), v1 - rise + rise * math.sin(PI * i / seg)) for i in range(seg + 1)] if rise else [(u1, v1), (u0, v1)]
    for a, b in zip(head, head[1:]):
        if z1 - max(a[1], b[1]) > 1e-3 or rise: Q([b, a, (a[0], z1), (b[0], z1)])
    loop = [(u0, v0), (u1, v0)] + head
    for a, b in zip(loop, loop[1:] + loop[:1]):
        if math.dist(a, b) > 1e-4: m.face([P(*a), P(*b), P(*b, -depth), P(*a, -depth)], layer, tint)
    Q(loop[:-1] if math.dist(loop[0], loop[-1]) < 1e-4 else loop, 'glass', glass, -depth)
    if trim:  # a stone sill and a stone head
        if not door: box_on(m, P, u0 - .15, u1 + .15, v0 - .18, v0, .14, 'plain', trim)
        if rise:
            ring = [(c + (r + .28) * math.cos(PI * i / seg), v1 - rise + (rise + .28) * math.sin(PI * i / seg)) for i in range(seg + 1)]
            for i in range(seg): Q([head[i], ring[i], ring[i + 1], head[i + 1]], 'plain', trim, .05); m.face([P(*ring[i], .05), P(*ring[i], 0), P(*ring[i + 1], 0), P(*ring[i + 1], .05)], 'plain', trim); m.face([P(*head[i + 1], .05), P(*head[i + 1], 0), P(*head[i], 0), P(*head[i], .05)], 'plain', trim)
        else: box_on(m, P, u0 - .15, u1 + .15, v1, v1 + .3, .08, 'plain', trim)
    if bars:
        nx, nz = bars; w = .035; o = -depth
        for i in range(1, nx + 1): u = u0 + (u1 - u0) * i / (nx + 1); top = v1 - rise + (rise * math.sqrt(max(0, 1 - ((u - c) / r) ** 2)) if rise else 0); box_on(m, P, u - w, u + w, v0, top, o + .06, 'plain', CREAM, o)
        for i in range(1, nz + 1): z = v0 + (v1 - rise - v0) * i / (nz + (0 if rise else 1)); box_on(m, P, u0, u1, z - w, z + w, o + .06, 'plain', CREAM, o)

def box_on(m, P, u0, u1, z0, z1, o1, layer, tint, o0=0):
    """A box on a wall given by its point P(u, z, out)."""
    F = lambda *q: m.face([P(*a) for a in q], layer, tint)
    F((u0, z0, o1), (u1, z0, o1), (u1, z1, o1), (u0, z1, o1)); F((u0, z1, o1), (u1, z1, o1), (u1, z1, o0), (u0, z1, o0)); F((u0, z0, o0), (u1, z0, o0), (u1, z0, o1), (u0, z0, o1)); F((u0, z0, o0), (u0, z0, o1), (u0, z1, o1), (u0, z1, o0)); F((u1, z0, o1), (u1, z0, o0), (u1, z1, o0), (u1, z1, o1))

def on(A, B):
    L = math.dist(A, B); d = ((B[0] - A[0]) / L, (B[1] - A[1]) / L); return lambda u, z, o=0: (A[0] + d[0] * u + d[1] * o, A[1] + d[1] * u - d[0] * o, z)

def sheet(m, P, layer, tint, flip=False):
    """Rows of points, their quads; metres along them for the surface."""
    for i in range(len(P) - 1):
        u = 0
        for j in range(len(P[0]) - 1):
            a, b, c, d = P[i][j], P[i][j + 1], P[i + 1][j + 1], P[i + 1][j]; w = math.dist(a, b); h = math.dist(a, d); q = [(a, (u, i * h)), (b, (u + w, i * h)), (c, (u + w, i * h + h)), (d, (u, i * h + h))]; u += w
            k = [q[0]] + [y for x, y in zip(q, q[1:]) if math.dist(x[0], y[0]) > 1e-4]
            if math.dist(k[0][0], k[-1][0]) < 1e-4: k.pop()
            if len(k) > 2: k = k[::-1] if flip else k; m.face([x for x, _ in k], layer, tint, [y for _, y in k])

def crown(m, poly, z, layer, tint, tooth=1.0, gap=.8, high=.9, thick=.45, out=.25):
    """Battlements along a closed outline (counter-clockwise), on a course that stands out a little."""
    n = len(poly)
    for i in range(n):
        A, B = poly[i], poly[(i + 1) % n]; L = math.dist(A, B); P = on(A, B); box_on(m, P, -.02, L + .02, z - .9, z, out, layer, tint); k = max(1, round((L + gap) / (tooth + gap))); w = (L - (k - 1) * gap) / k
        m.face([P(0, z, 0), P(L, z, 0), P(L, z, -thick), P(0, z, -thick)], layer, tint); m.face([P(L, z - .9, -thick), P(0, z - .9, -thick), P(0, z, -thick), P(L, z, -thick)], layer, tint)
        for j in range(k): u = j * (w + gap); box_on(m, P, u, u + w, z, z + high, out, layer, tint, -thick); m.face([P(u + w, z, -thick), P(u, z, -thick), P(u, z + high, -thick), P(u + w, z + high, -thick)], layer, tint)

def roof(m, x0, x1, y0, y1, z, h, axis='x', over=.4, layer='slate', tint=(.36, .37, .40), walls=None):
    """A gable roof whose ridge runs along `axis`; walls: the layer and tint of its two gables."""
    T = (lambda a, b, c: (a, b, c)) if axis == 'x' else (lambda a, b, c: (b, a, c)); a0, a1, b0, b1 = (x0, x1, y0, y1) if axis == 'x' else (y0, y1, x0, x1); mid = (b0 + b1) / 2; k = h / (mid - b0); lo = z - over * k; F = lambda *q: m.face(list(q) if axis == 'x' else list(q)[::-1], layer, tint)
    for s, e in ((-1, b0 - over), (1, b1 + over)):
        q = [T(a0 - over, e, lo), T(a1 + over, e, lo), T(a1 + over, mid, z + h), T(a0 - over, mid, z + h)]; w = math.dist(q[1], q[2]); f = q if (s < 0) == (axis == 'x') else q[::-1]; uv = [(0, 0), (a1 - a0, 0), (a1 - a0, w), (0, w)]; m.face(f, layer, tint, uv if f is q else uv[::-1])
        g = [(x, y, c - .22) for x, y, c in q]; m.face(g[::-1] if f is q else g, 'plain', DARK); e2 = [q[0], q[1], g[1], g[0]]; m.face(e2[::-1] if f is q else e2, 'plain', DARK)
        for i, j, w_ in ((0, 3, 1), (1, 2, -1)): r = [q[i], q[j], g[j], g[i]]; r = r if (w_ > 0) == (f is q) else r[::-1]; m.face(r, 'plain', DARK)
    if walls:
        for a, sg in ((a0, 1), (a1, -1)): t = [T(a, b0, z), T(a, mid, z + h), T(a, b1, z)]; t = t if (sg > 0) == (axis == 'x') else t[::-1]; m.face(t, *walls)

FONT = {'A': [(0, 0, 2, 6), (2, 6, 4, 0), (.8, 2, 3.2, 2)], 'Z': [(0, 6, 4, 6), (4, 6, 0, 0), (0, 0, 4, 0)], 'U': [(0, 6, 0, 1), (0, 1, 1, 0), (1, 0, 3, 0), (3, 0, 4, 1), (4, 1, 4, 6)], 'R': [(0, 0, 0, 6), (0, 6, 3, 6), (3, 6, 4, 5), (4, 5, 4, 4), (4, 4, 3, 3), (3, 3, 0, 3), (2, 3, 4, 0)],
        'M': [(0, 0, 0, 6), (0, 6, 2, 2.6), (2, 2.6, 4, 6), (4, 6, 4, 0)], 'K': [(0, 0, 0, 6), (4, 6, 0, 2.4), (1.4, 3.6, 4, 0)], 'E': [(4, 0, 0, 0), (0, 0, 0, 6), (0, 6, 4, 6), (0, 3, 3.2, 3)], 'T': [(0, 6, 4, 6), (2, 6, 2, 0)], 'H': [(0, 0, 0, 6), (4, 0, 4, 6), (0, 3, 4, 3)], 'L': [(0, 6, 0, 0), (0, 0, 4, 0)], 'C': [(4, 5, 3, 6), (3, 6, 1, 6), (1, 6, 0, 5), (0, 5, 0, 1), (0, 1, 1, 0), (1, 0, 3, 0), (3, 0, 4, 1)], 'Y': [(0, 6, 2, 3), (4, 6, 2, 3), (2, 3, 2, 0)], 'N': [(0, 0, 0, 6), (0, 6, 4, 0), (4, 0, 4, 6)],
        'O': [(1, 0, 3, 0), (3, 0, 4, 1), (4, 1, 4, 5), (4, 5, 3, 6), (3, 6, 1, 6), (1, 6, 0, 5), (0, 5, 0, 1), (0, 1, 1, 0)], 'D': [(0, 0, 0, 6), (0, 6, 2.6, 6), (2.6, 6, 4, 4.6), (4, 4.6, 4, 1.4), (4, 1.4, 2.6, 0), (2.6, 0, 0, 0)]}
def letters(m, P, text, mid, z, high, out, tint, layer='plain'):
    """Sign writing in strokes, `high` tall about u = mid on the wall P."""
    k = high / 6; adv = 5.7 * k; u = mid - (len(text) * adv - 1.7 * k) / 2; w = .42 * k * 1.15
    for ch in text:
        for x0, y0, x1, y1 in FONT.get(ch, []):
            L = math.hypot(x1 - x0, y1 - y0); dx, dy = (x1 - x0) / L, (y1 - y0) / L; a, b = (u + x0 * k - dx * w, z + y0 * k - dy * w), (u + x1 * k + dx * w, z + y1 * k + dy * w); m.face([P(a[0] + dy * w, a[1] - dx * w, out), P(b[0] + dy * w, b[1] - dx * w, out), P(b[0] - dy * w, b[1] + dx * w, out), P(a[0] - dy * w, a[1] + dx * w, out)], layer, tint)
        u += adv

# --- The domed stadium --------------------------------------------------------------------------------------------------------------
DOME_A, DOME_B, SHELL = 48.0, 31.5, (.62, .635, .63)
def dome(near=True):
    """A drum of ribbed concrete with a ring of glass under its eaves, and over it a white roof of ribbed shells that slide one under the other."""
    m = Mesh(); n = 144 if near else 28; e = 2 / 2.7; se = lambda c: math.copysign(abs(c) ** e, c)
    out = lambda k, z: [(DOME_A * k * se(math.cos(2 * PI * i / n)), DOME_B * k * se(math.sin(2 * PI * i / n)), z) for i in range(n)]
    G = (.40, .50, .55); m.pane = (3.2, 4.4, 0, False); T = lambda a, b, la, ti=PALE: m.sweep([out(*a), out(*b)], la, ti)
    T((.955, 0), (.955, 4.6), 'glass', G); T((.955, 4.6), (1, 4.6), 'concrete', PALE); T((1, 4.6), (1, 6.4), 'concrete', PALE); T((1, 6.4), (.985, 6.4), 'concrete', PALE); T((.985, 6.4), (.985, 13.6), 'concrete', WARM); T((.985, 13.6), (.965, 13.6), 'concrete', PALE)
    m.pane = (2.1, 3, 13.6, False); T((.965, 13.6), (.965, 16.8), 'glass', G); T((.965, 16.8), (1.0, 17.1), 'plain', WHITE); T((1.0, 17.1), (1.0, 18.4), 'plain', WHITE); T((1.0, 18.4), (.93, 18.7), 'plain', WHITE); T((.93, 18.7), (.78, 18.3), 'plain', (.45, .46, .47))
    if near:
        a, b = out(.985, 0), out(1, 0)
        for i in range(n):  # upright fins on the drum; every third stands on a column
            p, q = a[i], a[(i + 1) % n]; x, y = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2; an = math.atan2(q[0] - p[0], -(q[1] - p[1])); an = math.atan2(-(q[0] - p[0]), q[1] - p[1]); w = math.dist(p, q)
            m.post(x, y, an, .55, .22, 6.4, 13.6, 'concrete', PALE); m.face([(x + .55 * math.cos(an) - s * .22 * math.sin(an), y + .55 * math.sin(an) + s * .22 * math.cos(an), 13.6) for s in (-1, 1)] + [(x - s * .22 * math.sin(an), y + s * .22 * math.cos(an), 13.6) for s in (1, -1)], 'concrete', PALE)
            m.post(x * .98, y * .98, an, .12, .05, 13.6, 16.8, 'metal', DARK)
            if i % 3 == 0: m.post(x * .97, y * .97, an, 1.0, .4, 0, 4.6, 'concrete', PALE)
    # Four round stair towers at the shoulders, banded.
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * DOME_A * .845, sy * DOME_B * .80; k = 28 if near else 10; m.pane = (1.6, 3, 0, False)
            m.turn([(5.2, 0, 'concrete', PALE), (5.2, 4.2), (4.9, 4.2, 'glass', G), (4.9, 5.4, 'concrete', PALE), (5.2, 5.4), (5.2, 8.6), (4.9, 8.6, 'glass', G), (4.9, 9.8, 'concrete', PALE), (5.2, 9.8), (5.2, 13), (4.9, 13, 'glass', G), (4.9, 14.2, 'concrete', PALE), (5.2, 14.2), (5.2, 19.6), (4.7, 19.6), (4.7, 19), (0, 19)] if near else [(5.2, 0, 'concrete', PALE), (5.2, 19.6), (0, 19.6)], k, x=x, y=y)
    # The roof: a vault in the middle that rides highest, one lower to either side of it, and the two ends rounded off. Ribs run over every shell.
    H, A, B = 24.5, 45.4, 29.6; nv = 40 if near else 10
    def wide(x): return max(0, 1 - abs(x / A) ** 2.5) ** (1 / 2.5)
    def arc(x, k): w = wide(x); return [(x, k * B * w * se(math.cos(PI * j / nv - 0)) * 1.0, 18.2 + k * H * w ** .9 * math.sin(PI * j / nv) ** .86) for j in range(nv + 1)]
    shells = [(-A, -29, .87), (-29, -13.5, .94), (-13.5, 13.5, 1.01), (13.5, 29, .94), (29, A, .87)]
    for x0, x1, k in shells:
        end = abs(x0 + x1) > 60; k0 = (9 if end else 6) if near else (3 if end else 1); xs = [x0 + (x1 - x0) * i / k0 for i in range(k0 + 1)]
        if end: xs = [math.copysign(A * math.sin(PI / 2 * (.44 + .56 * i / k0)), x0 + x1) for i in range(k0 + 1)]; xs = sorted(xs); xs[0], xs[-1] = (x0, xs[-1]) if x0 < 0 else (xs[0], x1); xs = [x0 if x0 < 0 and i == 0 else v for i, v in enumerate(xs)]
        sheet(m, [arc(x, k) for x in xs], 'plain', SHELL)
        if near:  # ribs, and gutters lengthwise
            ribs = [x0 + (x1 - x0) * (i + .5) / max(1, round((x1 - x0) / 2.7)) for i in range(max(1, round((x1 - x0) / 2.7)))] if not end else [q for q in [math.copysign(29 + 2.7 * (i + .5), x0 + x1) for i in range(6)] if abs(q) < A - 1.2]
            for x in ribs:
                lo, hi = arc(x, k), arc(x, k); mid = (0, 0, 18.2); up = lambda p, h: (p[0], p[1] * (1 + h / 30), p[2] + h * max(.2, (p[2] - 18.2) / (H * k)))
                sheet(m, [[up(p, .03) for p in arc(x + o, k)] for o in (-.62, .62)], 'plain', tuple(c * .8 for c in SHELL))  # the dirt that gathers along it
                for p, q in zip(lo, lo[1:]):
                    a, b, c, d = up(p, .3), up(q, .3), (p[0], p[1], p[2] - .05), (q[0], q[1], q[2] - .05); f = lambda t, o: (t[0] + o, t[1], t[2]); W = .16
                    [m.face(q, 'plain', (.70, .71, .70)) for q in ([f(a, -W), f(b, -W), f(b, W), f(a, W)], [f(a, W), f(b, W), f(d, W), f(c, W)], [f(c, -W), f(d, -W), f(b, -W), f(a, -W)])]
        for xe, sg in ((x0, -1), (x1, 1)):  # the lip where a shell rides over its neighbour
            if abs(xe) >= A or (abs(xe) > 20) == end and end: continue
            lo = .87 if abs(xe) > 20 else .94
            if k <= lo: continue
            a, b = arc(xe, k), arc(xe, lo - .02); sheet(m, [a, b] if sg > 0 else [b, a], 'plain', (.45, .46, .47))
    if near:  # the way in, on the street: a slab on fins, and lamps on masts at the shoulders of the roof
        m.box(-13, 13, -36.2, -28.5, 5.0, 5.5, 'plain', WHITE, True)
        m.box(-13, 13, -35.8, -35.5, 5.5, 7.9, 'metal', (.05, .06, .075), True)
        letters(m, on((-13, -36.0), (13, -36.0)), 'HALCYON DOME', 13, 5.75, 1.75, 0, (.95, .95, .95), 'light'); [m.box(x - .05, x + .05, -35.95, -35.85, 5.5, 7.5, 'metal', DARK) for x in (-9.5, -5.7, -1.9, 1.9, 5.7, 9.5)]
        for x in (-12.4, -6.2, 0, 6.2, 12.4): m.box(x - .2, x + .2, -35.6, -33.9, 0, 5.0, 'concrete', PALE)
        for i in range(12): x = -11 + 2 * i; m.box(x - .06, x + .06, -31.3, -30.6, 0, 4.6, 'metal', DARK)
    m.box(-DOME_A - .6, DOME_A + .6, -36.5, 32.4, -.3, .02, 'paving', PALE)
    return m

# --- The flatiron -------------------------------------------------------------------------------------------------------------------
FLAT_H = math.radians(23.2)
def flatiron(near=True):
    """A wedge of red brick on a corner of 46 degrees: its round nose to the junction, shops below, arched windows under a copper roof, and a
    great painted wall at its blunt end."""
    m = Mesh(); h = FLAT_H; r = 2.8; L = 28.5; cy = -15.0; T = (math.cos(h), math.sin(h)); up = (math.sin(h), math.cos(h))
    # From the nose's middle: the right wall runs back from its tangent point, the left one comes forward to its own.
    R0 = (r * T[0], cy - r * T[1]); R1 = (R0[0] + L * up[0], R0[1] + L * up[1]); L1, L0 = (-R0[0], R0[1]), (-R1[0], R1[1]); FL = [0, 4.7, 8.5, 12.3, 16.1, 20.0]; top = FL[-1]
    def outline(o, k=8 if near else 3):  # counter-clockwise from the nose's left, `o` further out
        q = [((r + o) * math.cos(a), cy + (r + o) * math.sin(a)) for a in [PI + h + (PI - 2 * h) * i / k for i in range(k + 1)]]; e = (R1[0] + o * T[0] + o * .1, R1[1] - o * T[1] + o); return q + [e, (-e[0], e[1])]
    n = 9
    for A, B in (((R0), (R1)), ((L0), (L1))):
        w = L / n; P = on(A, B)
        for s in range(5):
            z0, z1 = FL[s], FL[s + 1]; m.pane = (w, z1 - z0, z0, False)
            if not near:
                pierce(m, A, B, z0, z1, 1.0, L - 1.0, z0 + 1.0, z1 - .7, 0, .12, 'brick' if s else 'plain', BRICK if s else (.20, .28, .24), None, None); continue
            for i in range(n):
                a, b = P(w * i, 0)[:2], P(w * (i + 1), 0)[:2]; kw = dict(off=w * i)
                if s == 0: pierce(m, a, b, z0, z1 - .55, .28, w - .28, .55 if i % 3 != 1 else .1, 3.7, 0, .3, 'plain', (.16, .24, .21), None, (1, 0), (.5, .55, .55), **kw)
                elif s == 4: pierce(m, a, b, z0, z1, .62, w - .62, z0 + .9, z1 - .75, (w - 1.24) / 2, .32, trim=CREAM, bars=(1, 1), **kw)
                else: pierce(m, a, b, z0, z1, .72, w - .72, z0 + .85, z1 - .75, 0, .32, trim=CREAM, bars=(1, 1), **kw)
            if s == 0:
                box_on(m, P, 0, L, 4.15, 4.7, .22, 'plain', (.16, .24, .21))
                for i in range(n + 1): u = max(.0, min(L - .36, w * i - .18)); box_on(m, P, u, u + .36, 0, 4.15, .1, 'plain', CREAM)
        if near:
            for i in range(0, n + 1, 3): u = max(0, min(L - .7, w * i - .35)); box_on(m, P, u, u + .7, 4.7, FL[4] + 3.1, .13, 'brick', BRICK)  # pilasters
            for z in (FL[2] - .2, FL[4] - .15): box_on(m, P, 0, L, z, z + .28, .16, 'plain', CREAM)
            for i in range(n):  # an awning over every bay, with cheeks and a flap, the three shops of a side each in its own shade of one red
                red = ((.36, .075, .06), (.29, .06, .05), (.40, .10, .075))[i // 3]; a = w * i + .3; b = w * (i + 1) - .3; q = [P(a, 3.75, .1), P(b, 3.75, .1), P(b, 3.05, 1.4), P(a, 3.05, 1.4)]
                m.face(q[::-1], 'plain', red); m.face([(x, y, z - .03) for x, y, z in q], 'plain', tuple(c * .6 for c in red)); f = [P(a, 2.8, 1.4), P(b, 2.8, 1.4), P(b, 3.05, 1.4), P(a, 3.05, 1.4)]; m.face(f, 'plain', red); m.face(f[::-1], 'plain', red); m.face([P(a, 2.8, 1.41), P(b, 2.8, 1.41), P(b, 2.86, 1.41), P(a, 2.86, 1.41)], 'plain', CREAM)
                for u in (a, b): c = [P(u, 3.75, .1), P(u, 3.05, 1.4), P(u, 3.05, .1)]; m.face(c, 'plain', red); m.face(c[::-1], 'plain', red); box_on(m, P, u - .02, u + .02, 3.03, 3.07, 1.4, 'metal', DARK, .1)
    # The nose, all windows, and the shop's door under them.
    k = 5; an = [PI + h + (PI - 2 * h) * i / k for i in range(k + 1)]; pts = [(r * math.cos(a), cy + r * math.sin(a)) for a in an]
    for s in range(5):
        z0, z1 = FL[s], FL[s + 1]
        for i in range(k if near else 0):
            A, B = pts[i], pts[i + 1]; w = math.dist(A, B); m.pane = (w, z1 - z0, z0, False)
            if s == 0: pierce(m, A, B, z0, z1 - .55, .16, w - .16, .1 if i == 2 else .55, 3.7, 0, .22, 'plain', (.16, .24, .21), None, None, (.5, .55, .55))
            else: pierce(m, A, B, z0, z1, .26, w - .26, z0 + .85, z1 - .75, (w - .52) / 2 if s == 4 else 0, .25, trim=CREAM if s < 4 else None, bars=(0, 1))
        if near and s == 0:
            for i in range(k): box_on(m, on(pts[i], pts[i + 1]), -.05, math.dist(pts[i], pts[i + 1]) + .05, 4.15, 4.7, .22, 'plain', (.16, .24, .21))
        if near and s in (2, 4):
            for i in range(k): box_on(m, on(pts[i], pts[i + 1]), -.03, math.dist(pts[i], pts[i + 1]) + .03, FL[s] - .2, FL[s] + .08, .16, 'plain', CREAM)
    if not near:
        o = [(r * math.cos(a), cy + r * math.sin(a)) for a in [PI + h + (PI - 2 * h) * i / 3 for i in range(4)]]; m.pane = (1.6, 3.8, FL[1], False); m.sweep([[(*p, z) for p in o] for z in (0, FL[1])], 'plain', (.16, .24, .21), closed=False)
        for s in range(1, 5): m.sweep([[(*p, z) for p in o] for z in (FL[s], FL[s] + .9)], 'brick', BRICK, closed=False); m.sweep([[(*p, z) for p in o] for z in (FL[s] + .9, FL[s + 1] - .6)], 'glass', (.4, .48, .52), closed=False); m.sweep([[(*p, z) for p in o] for z in (FL[s + 1] - .6, FL[s + 1])], 'brick', BRICK, closed=False)
    # The cornice on brackets, then a steep copper roof with dormers, flat on top; the nose carries its own cone.
    c0 = outline(0); C = [(outline(0), top - .02), (outline(.1), top + .3), (outline(.75), top + .55), (outline(.75), top + .95)]; m.sweep([[(*p, z) for p in q] for q, z in C], 'copper', VERDE)
    rf = [(outline(.55), top + .95), (outline(-.5), top + 4.4), (outline(-.9), top + 4.5)]; m.sweep([[(*p, z) for p in q] for q, z in rf], 'copper', VERDE); m.face([(*p, top + .95) for p in outline(.75)], 'copper', VERDE); m.face([(*p, top + 4.5) for p in outline(-.9)], 'paving', (.30, .30, .31))
    N = 24 if near else 8; m.turn([(r + .75, top + .95), (r + .55, top + 1.1), (r + .35, top + 4.6), (r + .7, top + 4.7), (r + .7, top + 5.0), (.12, top + 10.4), (.12, top + 12.2), (0, top + 12.3)] if near else [(r + .5, top + .9), (r + .5, top + 5), (0, top + 11)], N, 'copper', VERDE, 0, cy)
    if near:
        for A, B in ((R0, R1), (L0, L1)):
            P = on(A, B); w = L / n
            for i in range(n * 3): u = w * (i + .5) / 3; box_on(m, P, u - .09, u + .09, top + .02, top + .52, .62, 'copper', (.26, .42, .36))
            for i in range(1, n, 2):  # dormers
                u = w * (i + .5); m.pane = (1.7, 3, top, False); box_on(m, P, u - .85, u + .85, top + 1.1, top + 3.5, .3, 'copper', VERDE, -1.6); m.face([P(u - .55, top + 1.35, .33), P(u + .55, top + 1.35, .33), P(u + .55, top + 3.2, .33), P(u - .55, top + 3.2, .33)], 'glass', (.4, .48, .52)); box_on(m, P, u - .03, u + .03, top + 1.35, top + 3.2, .37, 'plain', CREAM, .33)
                a, b, t = P(u - 1.0, top + 3.5, .45), P(u + 1.0, top + 3.5, .45), P(u, top + 4.3, .45); a1, b1, t1 = P(u - 1.0, top + 3.5, -1.6), P(u + 1.0, top + 3.5, -1.6), P(u, top + 4.3, -1.6); m.face([a, b, t], 'copper', VERDE); m.face([b, b1, t1, t], 'copper', VERDE); m.face([a1, a, t, t1], 'copper', VERDE); m.face([a, a1, b1, b], 'copper', VERDE)
        for x, y in ((-7.0, 7.5), (7.0, 7.5), (0, 1)): m.box(x - .7, x + .7, y - .5, y + .5, top + 4.4, top + 6.6, 'brick', BRICK); m.box(x - .85, x + .85, y - .65, y + .65, top + 6.4, top + 6.7, 'plain', CREAM, True)
    # The blunt end, painted: a heron over the lake before a low sun, on the bare brick.
    A, B = R1, L0; W = math.dist(A, B); P = on(A, B); m.face([P(0, 0), P(W, 0), P(W, top), P(0, top)], 'brick', BRICK, [(0, 0), (W, 0), (W, top), (0, top)]); wall = [0]
    def paint(pts, tint): wall[0] += 1; o = .012 * wall[0]; m.face([P(u, z, o) for u, z in pts], 'paint', tint, pts)
    x0, x1, z0, z1 = 1.0, W - 1.0, 3.4, top - .7; mid = W / 2; paint([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], (.86, .56, .24)); hz = 8.6; k = 40 if near else 14
    sun = (W * .64, hz + 1.9)
    for i, (R, t) in enumerate(((8.6, (.88, .44, .16)), (6.6, (.84, .31, .11)), (4.7, (.74, .17, .07)), (3.0, (.98, .66, .28)))):
        q = []
        for j in range(k): a = 2 * PI * j / k; q.append((min(x1, max(x0, sun[0] + R * math.cos(a))), min(z1, max(hz - .2, sun[1] + R * math.sin(a)))))
        paint([p for j, p in enumerate(q) if math.dist(p, q[j - 1]) > 1e-3], t)
    for i, t in enumerate(((.20, .44, .50), (.13, .34, .43), (.09, .25, .35), (.06, .17, .27))):  # waves
        zz = hz - 1.3 * i; g = 24 if near else 8; paint([(x0, z0), (x1, z0)] + [(x1 + (x0 - x1) * j / g, zz + (.34 + .1 * i) * math.sin(j * 2 * PI / g * (3 + i) + i * 1.9)) for j in range(g + 1)], t)
    # The heron: one leg, body, folded wing, neck in an S, bill and crest.
    H = lambda q, t: paint([(W * .30 + a * 1.18, 5.0 + b * 1.18) for a, b in q], t); ink, grey, pale = (.10, .14, .20), (.36, .46, .56), (.88, .89, .86)
    H([(.30, 0), (.48, 0), (.62, 4.4), (.40, 4.4)], ink); H([(.72, .1), (.88, .1), (1.18, 2.5), (.85, 4.4), (.66, 4.4), (.98, 2.5)], ink)
    H([(-3.0, 3.1), (-1.4, 3.6), (.6, 3.9), (2.0, 4.9), (2.5, 6.0), (2.2, 6.9), (1.2, 7.1), (-.3, 6.5), (-1.7, 5.2)], grey); H([(-3.7, 2.4), (-1.6, 3.5), (.4, 4.3), (1.5, 5.5), (.9, 6.5), (-.6, 6.0), (-2.0, 4.6)], ink)
    H([(2.0, 5.2), (2.6, 6.1), (2.95, 7.1), (2.55, 7.9), (1.75, 8.6), (1.65, 9.3), (2.05, 9.9), (1.5, 10.0), (1.0, 9.4), (1.05, 8.4), (1.85, 7.6), (2.1, 7.0), (1.6, 6.4), (1.3, 5.6)], pale)
    H([(1.15, 9.5), (1.7, 9.15), (2.5, 9.45), (2.75, 9.75), (2.4, 10.1), (1.7, 10.2)], pale); H([(2.5, 9.3), (5.3, 9.42), (2.6, 10.0)], (.86, .55, .16)); H([(1.3, 10.0), (2.35, 10.05), (1.6, 10.35), (.1, 10.1), (-.7, 9.6), (.9, 9.85)], ink)
    if near: H([(2.18, 9.7), (2.34, 9.7), (2.34, 9.86), (2.18, 9.86)], ink)
    m.sweep([[(*p, z) for p in outline(1.2)] for z in (-.3, .02)], 'paving', PALE); m.face([(*p, .02) for p in outline(1.2)], 'paving', PALE)
    return m

# --- The market hall ----------------------------------------------------------------------------------------------------------------
def market(near=True):
    """A long hall of red brick with a glazed lantern along its ridge; gables with a great arched window to the north and the south, awnings of glass along its sides."""
    m = Mesh(); X, Y = 14.2, 32.0; EAVE, RIDGE = 8.6, 15.6; n = 10; w = 2 * Y / n; pale = CREAM
    for A, B in (((X, -Y), (X, Y)), ((-X, Y), (-X, -Y))):
        P = on(A, B)
        for i in range(n):
            a, b = P(w * i, 0)[:2], P(w * (i + 1), 0)[:2]; m.pane = (w / 3, 3, 0, False)
            if near: pierce(m, a, b, 0, 4.2, .9, w - .9, .1 if i % 3 == 1 else .8, 3.3, 0, .35, trim=None, bars=(3, 0), off=w * i, door=True, glass=(.5, .54, .54)); pierce(m, a, b, 4.2, EAVE, 1.1, w - 1.1, 4.9, 8.0, 1.5, .4, trim=pale, bars=(3, 1), seg=10, off=w * i)
            else: pierce(m, a, b, 0, EAVE, 1.0, w - 1.0, .8, 7.8, 0, .3, trim=None, bars=None, off=w * i)
        if near:
            for i in range(n + 1): u = max(0, min(2 * Y - .8, w * i - .4)); box_on(m, P, u, u + .8, 0, EAVE, .28, 'brick', BRICK); box_on(m, P, u - .06, u + .86, 0, .7, .36, 'plain', pale); box_on(m, P, u - .06, u + .86, EAVE - .5, EAVE - .2, .36, 'plain', pale)
            box_on(m, P, 0, 2 * Y, 4.15, 4.4, .12, 'plain', pale); box_on(m, P, 0, 2 * Y, EAVE - .2, EAVE + .15, .45, 'plain', pale)
            for i in range(n):  # awnings of steel and glass
                a, b = w * i + .5, w * (i + 1) - .5; q = [P(a, 3.9, .1), P(b, 3.9, .1), P(b, 3.45, 2.4), P(a, 3.45, 2.4)]; m.pane = (1, 1, 0, False); m.face(q[::-1], 'plain', (.24, .34, .30)); m.face([(x, y, z - .05) for x, y, z in q], 'plain', (.24, .34, .30)); box_on(m, P, a, b, 3.3, 3.48, 2.46, 'metal', DARK, 2.36)
                for u in (a, b - .08): m.face([P(u, 3.8, .1), P(u, 3.3, 2.4), P(u, 3.2, 2.4), P(u, 3.2, .1)], 'metal', DARK); m.face([P(u, 3.8, .1), P(u, 3.3, 2.4), P(u, 3.2, 2.4), P(u, 3.2, .1)][::-1], 'metal', DARK)
    # The two gables: a parapet over the roof's slope, an arch as wide as the nave, three doors under it.
    k = (RIDGE - EAVE) / X
    for A, B in (((-X, -Y), (X, -Y)), ((X, Y), (-X, Y))):
        P = on(A, B); W = 2 * X; c = W / 2; ro = 6.4; seg = 24 if near else 8; base = 5.2; m.pane = (1.6, 2.2, base, False)
        Q = lambda pts, la='brick', ti=BRICK, o=0: m.face([P(u, z, o) for u, z in pts], la, ti, pts)
        line = lambda u: EAVE + 1.4 + (c - abs(u - c)) * k; arch = [(c + ro * math.cos(PI * i / seg), base + ro * math.sin(PI * i / seg)) for i in range(seg + 1)]
        # Under the arch: the wall with its doors; beside it, and over it up to the slope.
        for i, (u0, u1) in enumerate(((c - ro, c - 2.2), (c - 2.2, c + 2.2), (c + 2.2, c + ro))):
            a, b = P(u0, 0)[:2], P(u1, 0)[:2]; d = u1 - u0; m.pane = (1.5, 3, 0, False); pierce(m, a, b, 0, base, .7, d - .7, .06, 3.45, (d - 1.4) / 2 * .45, .5, trim=pale if near else None, bars=(1, 1) if near else None, off=u0, door=True)
        m.pane = (1.6, 2.2, base, False); Q([(0, 0), (c - ro, 0), (c - ro, line(c - ro)), (0, line(0))]); Q([(c + ro, 0), (W, 0), (W, line(W)), (c + ro, line(c + ro))])
        for a, b in zip(arch, arch[1:]): Q([b, a, (a[0], line(a[0])), (b[0], line(b[0]))]); m.face([P(*a), P(*b), P(*b, -.6), P(*a, -.6)], 'brick', BRICK)
        Q(arch, 'glass', (.42, .50, .54), -.45); m.face([P(c - ro, base), P(c + ro, base), P(c + ro, base, -.6), P(c - ro, base, -.6)], 'plain', pale)
        if near:
            for i in range(seg):
                a0, a1 = PI * i / seg, PI * (i + 1) / seg; f = lambda r_, a: (c + r_ * math.cos(a), base + r_ * math.sin(a)); Q([f(ro, a0), f(ro + .55, a0), f(ro + .55, a1), f(ro, a1)], 'plain', pale, .1); m.face([P(*f(ro + .55, a0), .1), P(*f(ro + .55, a0)), P(*f(ro + .55, a1)), P(*f(ro + .55, a1), .1)], 'plain', pale); m.face([P(*f(ro, a1), .1), P(*f(ro, a1), 0), P(*f(ro, a0), 0), P(*f(ro, a0), .1)], 'plain', pale)
                b0, b1 = PI * i / seg, PI * (i + 1) / seg; Q([f(3.1, b0), f(3.25, b0), f(3.25, b1), f(3.1, b1)], 'plain', pale, -.38)
            for i in range(1, 8): a = PI * i / 8; s, d = math.sin(a), math.cos(a); Q([(c + d * .9 + s * .06, base + s * .9 - d * .06), (c + d * ro + s * .06, base + s * ro - d * .06), (c + d * ro - s * .06, base + s * ro + d * .06), (c + d * .9 - s * .06, base + s * .9 + d * .06)], 'plain', pale, -.38)
            box_on(m, P, c - ro - .7, c + ro + .7, base - .15, base + .12, .16, 'plain', pale); box_on(m, P, c - 5.4, c + 5.4, 3.98, 4.92, .14, 'plain', (.045, .105, .085)); letters(m, P, 'AZURA MARKET HALL', c, 4.18, .54, .15, (.80, .66, .36))
            for u in (c - 11.0, c - 7.6, c + 7.6, c + 11.0): box_on(m, P, u - .45, u + .45, 0, line(u) - .75, .32, 'brick', BRICK); box_on(m, P, u - .55, u + .55, 0, .8, .4, 'plain', pale); box_on(m, P, u - .55, u + .55, line(u) - .95, line(u) - .65, .42, 'plain', pale)
            for a, b in ((1.4, c - ro - .75), (c + ro + .75, W - 1.4)): box_on(m, P, a, b, EAVE - .15, EAVE + .25, .2, 'plain', pale); box_on(m, P, a, b, 4.2, 4.45, .14, 'plain', pale)
            for uc in (c - 9.3, c + 9.3):  # beside the great arch: a blind one with louvres above, a banner of the market below
                r_, sp, GR = .92, 6.7, (.10, .19, .155); ar = lambda r, a: (uc + r * math.cos(a), sp + r * math.sin(a)); hs = [PI * i / 10 for i in range(11)]
                Q([(uc - r_, 4.85), (uc + r_, 4.85)] + [ar(r_, a) for a in hs], 'plain', tuple(v * .45 for v in GR), .03)
                for i in range(9): z = 4.95 + .3 * i; d = r_ if z < sp else math.sqrt(max(.01, r_ ** 2 - (z - sp) ** 2)); box_on(m, P, uc - d, uc + d, z, z + .15, .1, 'plain', GR)
                for a0, a1 in zip(hs, hs[1:]): Q([ar(r_, a0), ar(r_ + .24, a0), ar(r_ + .24, a1), ar(r_, a1)], 'plain', pale, .16); m.face([P(*ar(r_ + .24, a0), .16), P(*ar(r_ + .24, a0)), P(*ar(r_ + .24, a1)), P(*ar(r_ + .24, a1), .16)], 'plain', pale)
                for sg in (-1, 1): e = uc + sg * (r_ + .12); box_on(m, P, e - .12, e + .12, 4.85, sp, .16, 'plain', pale)
                box_on(m, P, uc - 1.25, uc + 1.25, 4.6, 4.85, .24, 'plain', pale)
                box_on(m, P, uc - .85, uc + .85, 3.92, 3.98, .42, 'metal', DARK, .36); [box_on(m, P, u - .02, u + .02, 3.92, 3.98, .42, 'metal', DARK) for u in (uc - .7, uc + .7)]
                for hw, z0, z1, o, t in ((.72, 1.5, 3.94, .39, (.045, .105, .085)), (.6, 1.62, 3.82, .395, (.80, .66, .36)), (.56, 1.66, 3.78, .40, (.045, .105, .085))): Q([(uc - hw, z0), (uc + hw, z0), (uc + hw, z1), (uc - hw, z1)], 'plain', t, o)
                Q([(uc + .72, 1.5), (uc - .72, 1.5), (uc - .72, 3.94), (uc + .72, 3.94)], 'plain', (.045, .105, .085), .38)
                Q([(uc + .36 * math.cos(2 * PI * i / 16), 2.62 + .34 * math.sin(2 * PI * i / 16)) for i in range(16)], 'plain', (.62, .16, .06), .405); Q([(uc + .02, 2.92), (uc + .3, 3.12), (uc + .2, 3.3), (uc + .02, 3.12)], 'plain', (.30, .42, .12), .405)
            q = [(c + 1.25 * math.cos(2 * PI * i / 24), 13.55 + 1.25 * math.sin(2 * PI * i / 24)) for i in range(24)]; Q([(c + (u - c) * 1.18, 13.55 + (z - 13.55) * 1.18) for u, z in q], 'plain', (.2, .28, .25), .06); Q(q, 'plain', (.93, .92, .86), .1)  # a clock
            Q([(c - .05, 13.4), (c + .05, 13.4), (c + .04, 14.55), (c - .04, 14.55)], 'metal', DARK, .13); Q([(c - .1, 13.5), (c + .02, 13.42), (c + .8, 13.95), (c + .75, 14.03)], 'metal', DARK, .13)
        for a, b in ((0, c), (c, W)):  # the coping
            q = [(a, line(a)), (b, line(b))]; f = [P(*q[0], .2), P(*q[1], .2), P(q[1][0], q[1][1] + .35, .2), P(q[0][0], q[0][1] + .35, .2)]; m.face(f, 'plain', pale); m.face([P(*q[0]), P(*q[1]), P(*q[1], .2), P(*q[0], .2)], 'plain', pale); m.face([P(q[0][0], q[0][1] + .35, .2), P(q[1][0], q[1][1] + .35, .2), P(q[1][0], q[1][1] + .35, -.5), P(q[0][0], q[0][1] + .35, -.5)], 'plain', pale); m.face([P(*q[1], -.5), P(*q[0], -.5), P(q[0][0], q[0][1] + .35, -.5), P(q[1][0], q[1][1] + .35, -.5)], 'brick', BRICK); m.face([P(*q[1], -.5), P(*q[0], -.5), P(q[0][0], EAVE, -.5), P(q[1][0], EAVE, -.5)][::-1], 'brick', BRICK)
        for u in (0, W):  # turrets with copper caps at the corners
            x, y, _ = P(u, 0); m.turn([(1.55, 0, 'brick', BRICK), (1.55, 11.2, 'plain', pale), (1.85, 11.5), (1.85, 11.9), (1.5, 11.9, 'copper', VERDE), (1.45, 12.6), (1.15, 13.4), (.6, 14.1), (.12, 14.5), (.08, 16.0), (0, 16.1)] if near else [(1.55, 0, 'brick', BRICK), (1.55, 11.7, 'copper', VERDE), (0, 15)], 8, x=x, y=y, a0=PI / 8, a1=PI / 8 + 2 * PI)
    # The roof, sheet copper gone green-grey, and the lantern on it: louvres and glass under a roof of its own.
    t = (.40, .46, .44); hw = 3.0; z1 = EAVE + (X - hw) * k
    for sg in (-1, 1):
        q = [(sg * (X + .3), -Y + .5, EAVE - .1), (sg * (X + .3), Y - .5, EAVE - .1), (sg * hw, Y - .5, z1), (sg * hw, -Y + .5, z1)]; d = math.dist(q[1], q[2]); uv = [(0, 0), (2 * Y, 0), (2 * Y, d), (0, d)]; m.face(q if sg > 0 else q[::-1], 'copper', t, uv if sg > 0 else uv[::-1]); A, B = ((hw, -Y + 4), (hw, Y - 4)) if sg > 0 else ((-hw, Y - 4), (-hw, -Y + 4)); P = on(A, B); L = 2 * Y - 8; m.pane = (1.4, 2, 0, False)
        m.face([P(0, z1 - .4), P(L, z1 - .4), P(L, z1 + .5), P(0, z1 + .5)], 'copper', t); m.face([P(0, z1 + .5), P(L, z1 + .5), P(L, z1 + 2), P(0, z1 + 2)], 'glass', (.42, .5, .54), [(0, 0), (L, 0), (L, 1.5), (0, 1.5)]); q = [(sg * (hw + .5), -Y + 3.5, z1 + 1.85), (sg * (hw + .5), Y - 3.5, z1 + 1.85), (0, Y - 3.5, z1 + 3.4), (0, -Y + 3.5, z1 + 3.4)]; m.face(q if sg > 0 else q[::-1], 'copper', t); q = [(x, y, z - .08) for x, y, z in q]; m.face(q[::-1] if sg > 0 else q, 'copper', t)
        if near:
            for i in range(41): u = L * i / 40; box_on(m, P, max(0, u - .06), min(L, u + .06), z1 + .5, z1 + 2, .08, 'plain', pale)
            R = on((sg * (X + .3), -Y + .4), (sg * (X + .3), Y - .4))
            for i in range(65):  # standing seams
                y = -Y + .6 + (2 * Y - 1.2) * i / 64; a, b = (sg * (X + .3), y, EAVE - .1), (sg * hw, y, z1); f = lambda p, dy, dz: (p[0], p[1] + dy, p[2] + dz); g = [f(a, -.03, .07), f(a, .03, .07), f(b, .03, .07), f(b, -.03, .07)]; m.face(g if sg > 0 else g[::-1], 'copper', t)
                for dy in (-.03, .03): g = [f(a, dy, 0), f(b, dy, 0), f(b, dy, .07), f(a, dy, .07)]; m.face(g if (dy > 0) == (sg > 0) else g[::-1], 'copper', t)
    m.face([(-hw, -Y + .5, z1), (hw, -Y + .5, z1), (hw, Y - .5, z1), (-hw, Y - .5, z1)], 'copper', t)
    for y, sg in ((-Y + 4, 1), (Y - 4, -1)): q = [(-hw, y, z1), (hw, y, z1), (hw, y, z1 + 2), (0, y, z1 + 3.3), (-hw, y, z1 + 2)]; m.face(q if sg > 0 else q[::-1], 'plain', pale)
    m.box(-15, 15, -33, 33, -.3, .02, 'paving', PALE)
    return m

# --- The castle ---------------------------------------------------------------------------------------------------------------------
def castle(near=True):
    """A rich man's castle on the ridge: rubble walls and red tiles, a round tower with a pointed roof, a taller one with battlements, a gatehouse one drives under, a glass house at its end."""
    m = Mesh(); S, D, TILES = STONE, (.70, .65, .55), (.115, .092, .086); LA = 'stone'
    def house(x0, x1, y0, y1, h, floors, wins, skip=()):
        c = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]; fh = h / floors; z = 0
        for s in range(4):
            A, B = c[s], c[(s + 1) % 4]; L = math.dist(A, B); n = wins[s % 2]
            for f in range(floors):
                for i in range(n if near else 1):
                    a, b = on(A, B)(L * i / (n if near else 1), 0)[:2], on(A, B)(L * (i + 1) / (n if near else 1), 0)[:2]; w = math.dist(a, b); z = f * fh; m.pane = (w / 2 if near else 1.6, fh, 0, False)
                    if s in skip and f < 1 or s == 2 and not near: m.face([(*a, z), (*b, z), (*b, z + fh), (*a, z + fh)], LA, S, [(L * i / n, z), (L * i / n + w, z), (L * i / n + w, z + fh), (L * i / n, z + fh)]); continue
                    ww = min(1.0, w * .3); pierce(m, a, b, z, z + fh, w / 2 - ww if near else w * .2, w / 2 + ww if near else w * .8, z + 1.1, z + fh - .7, ww * .7 if near and f == floors - 1 else 0, .4 if near else .15, LA, S, CREAM if near else None, (1, 1) if near else None, seg=6, off=L * i / n)
        for s in range(4): box_on(m, on(c[s], c[(s + 1) % 4]), -.1, math.dist(c[s], c[(s + 1) % 4]) + .1, h - .35, h, .18, 'plain', CREAM)
        if near:
            for x, y in c:
                for i in range(int(h / .7)): q = .42 if i % 2 else .3; m.box(x - q, x + q, y - q, y + q, i * .7 + .02, i * .7 + .66, 'plain', D) if False else None
        m.face([(*p, h) for p in c], 'paving', DARK)
    def tower(x, y, r, n, h, floors, a0=0, battle=True, slit=False):
        k = n if near else max(6, n // 3); poly = ngon(r, k, x, y, a0); fh = h / floors
        for f in range(floors):
            z = f * fh
            for i in range(k):
                a, b = poly[i], poly[(i + 1) % k]; w = math.dist(a, b); m.pane = (w, fh, 0, False)
                if near and (i + f) % (4 if n > 12 else 2) == 0 and f: g = min(.45, w * .27); pierce(m, a, b, z, z + fh, w / 2 - g, w / 2 + g, z + 1.0, z + fh - 1.0, g, .45, LA, S, CREAM, (0, 1), seg=5, off=w * i)
                else: m.face([(*a, z), (*b, z), (*b, z + fh), (*a, z + fh)], LA, S, [(w * i, z), (w * i + w, z), (w * i + w, z + fh), (w * i, z + fh)])
        if near:
            for f in range(1, floors): m.turn([(r, f * fh - .12, 'plain', CREAM), (r + .12, f * fh - .06), (r + .12, f * fh + .12), (r, f * fh + .18)], n, x=x, y=y, a0=a0, a1=a0 + 2 * PI)
        if battle:
            m.turn([(r, h - .2, LA, S), (r + .55, h + .7), (r + .55, h + 1.7), (r + .1, h + 1.7), (r + .1, h + .9, 'paving', DARK), (0, h + .9)], k, x=x, y=y, a0=a0, a1=a0 + 2 * PI); teeth = 2 * k if n <= 12 else k
            if near:
                for i in range(teeth): a = a0 + 2 * PI * (i + .5) / teeth; rr = (r + .33) * (math.cos(PI / k) if n <= 12 else 1); c, d = math.cos(a), math.sin(a); hw = PI * rr / teeth * .56; q = [(x + c * (rr + u) - d * v, y + d * (rr + u) + c * v) for u, v in ((-.22, -hw), (.22, -hw), (.22, hw), (-.22, hw))]; m.prism(q, h + 1.7, h + 2.6, LA, S)
                for i in range(n * 2): a = a0 + 2 * PI * (i + .5) / (n * 2); q = r * math.cos(PI / k) / math.cos((a - a0) % (2 * PI / k) - PI / k) - .05; m.post(x + q * math.cos(a), y + q * math.sin(a), a, .1, .16, h - .9, h + .45, 'plain', CREAM, .42, True)
        return poly
    def cone(x, y, r, z, h, n): m.turn([(r - .55, z - .3, 'plain', CREAM), (r + .1, z - .1), (r + .1, z), (r, z + .02, 'slate', TILES), (r * .52, z + h * .5), (.1, z + h), (.05, z + h + 1.6, 'metal', DARK), (0, z + h + 1.6)], n if near else 9, x=x, y=y)
    RT = dict(layer='slate', tint=TILES, walls=(LA, S))
    # The great house in the middle and its two wings.
    house(-9, 13, -1, 12, 11.4, 3, (6, 4)); roof(m, -9, 13, -1, 12, 11.4, 7.6, 'x', **RT)
    house(13, 21.5, 1.5, 13.5, 8.6, 2, (3, 4)); roof(m, 13, 21.5, 1.5, 13.5, 8.6, 5.4, 'y', **RT)
    house(-18.5, -9, 1.5, 13, 8.0, 2, (3, 4)); roof(m, -18.5, -9, 1.5, 13, 8.0, 5.2, 'x', **RT)
    # A gabled bay on the front, the towers either side of the gate.
    house(6.2, 12.4, -4.6, -1, 11.4, 3, (2, 1)); roof(m, 6.2, 12.4, -4.6, 3, 11.4, 4.8, 'y', **RT)
    tower(-11.2, -3.2, 3.9, 24, 15.6, 4, battle=False); cone(-11.2, -3.2, 4.4, 15.6, 7.6, 32)
    tower(15.2, -2.2, 4.0, 8, 20.6, 5, PI / 8); tower(18.6, -3.9, 1.35, 12, 21.6, 6, battle=False); cone(18.6, -3.9, 1.65, 21.6, 3.6, 16)
    if near: tower(-7.0, -2.0, 1.1, 10, 14.6, 4, battle=False); cone(-7.0, -2.0, 1.35, 14.6, 4.2, 14)
    # The gatehouse: open arches to three sides, battlements over them.
    gx0, gx1, gy0, gy1, gh = -4.6, 4.0, -11.6, -1, 6.2; g = [(gx0, gy0), (gx1, gy0), (gx1, gy1), (gx0, gy1)]
    for s in (0, 1, 3):
        A, B = g[s], g[(s + 1) % 4]; L = math.dist(A, B); P = on(A, B); u0, u1 = (1.6, L - 1.6) if s == 0 else (2.6, L - 2.8); rise = 1.8; v1 = 4.9; sg = 12 if near else 5; c, r = (u0 + u1) / 2, (u1 - u0) / 2; hd = [(c + r * math.cos(PI * i / sg), v1 - rise + rise * math.sin(PI * i / sg) ** .8) for i in range(sg + 1)]
        for o, fl in ((0, False), (-.8, True)):
            Q = lambda pts: m.face([P(u, z, o) for u, z in (pts[::-1] if fl else pts)], LA, S, pts[::-1] if fl else pts); Q([(0, 0), (u0, 0), (u0, gh), (0, gh)]); Q([(u1, 0), (L, 0), (L, gh), (u1, gh)])
            for a, b in zip(hd, hd[1:]): Q([b, a, (a[0], gh), (b[0], gh)])
        lp = [(u1, 0)] + hd + [(u0, 0)]
        for a, b in zip(lp, lp[1:]): m.face([P(*a), P(*b), P(*b, -.8), P(*a, -.8)], 'plain', CREAM)
        if near:
            for i in range(sg): f = lambda k, e: (c + (r + e) * math.cos(PI * k / sg), v1 - rise + (rise + e) * math.sin(PI * k / sg) ** .8); m.face([P(*f(i, 0), .06), P(*f(i, .45), .06), P(*f(i + 1, .45), .06), P(*f(i + 1, 0), .06)], 'plain', CREAM); m.face([P(*f(i, .45), .06), P(*f(i, .45)), P(*f(i + 1, .45)), P(*f(i + 1, .45), .06)], 'plain', CREAM)
    m.face([(x, y, 5.2) for x, y in g][::-1], 'plain', (.4, .37, .32)); m.face([(x, y, gh) for x, y in g], 'paving', DARK); m.box(gx0, gx1, gy1 - .06, gy1, 0, gh, LA, S)
    if near: crown(m, g, gh + .3, LA, S); m.box(-1.6, 1.0, -1.25, -.98, 0, 3.5, 'plain', (.24, .13, .07)); m.pane = (1.4, 2, 0, False)
    else: m.box(gx0 - .2, gx1 + .2, gy0 - .2, gy1, gh, gh + .9, LA, S)
    # The glass house at the west end: a ring of tall windows under a ribbed copper dome.
    k = 20 if near else 8; x, y = -18.0, 1.2; m.pane = (1.0, 2.4, .8, False); m.turn([(4.0, 0, LA, S), (4.0, .8, 'glass', (.45, .53, .55)), (4.0, 5.2, 'plain', CREAM), (4.25, 5.3), (4.25, 5.8), (3.9, 5.8, 'glass', (.45, .53, .55)), (3.2, 7.6), (1.9, 8.8), (.9, 9.2, 'copper', VERDE), (.9, 10), (.5, 10.6), (0, 11.2)] if near else [(4, 0, 'glass', (.45, .53, .55)), (4, 5.6), (2.6, 8.4, 'copper', VERDE), (0, 10.6)], k, x=x, y=y)
    if near:
        for i in range(k): a = 2 * PI * i / k; m.post(x + 4 * math.cos(a), y + 4 * math.sin(a), a, .14, .08, .8, 5.2, 'plain', CREAM)
        # Chimneys, dormers, and a terrace with a balustrade before the west wing.
        for cx, cy_, h0, h1 in ((-5.5, 5.5, 15, 21), (9.5, 7.5, 15, 21.6), (17.2, 10.2, 11, 16.2), (-14, 10.5, 9, 15.2)):
            m.box(cx - .9, cx + .9, cy_ - .55, cy_ + .55, h0, h1, LA, S); m.box(cx - 1.05, cx + 1.05, cy_ - .7, cy_ + .7, h1 - .5, h1 - .15, 'plain', CREAM, True)
            for d in (-.45, .45): m.turn([(.26, h1), (.2, h1 + .9), (0, h1 + .9)], 10, 'brick', BRICK, cx + d, cy_)
        for u in (-4.5, .5): zf = 13.4; yf = -.6; m.box(u - .9, u + .9, yf, yf + 3.5, zf - 2, zf + 1.4, LA, S); m.face([(u - .5, yf - .03, zf - .3), (u + .5, yf - .03, zf - .3), (u + .5, yf - .03, zf + 1.1), (u - .5, yf - .03, zf + 1.1)], 'glass', (.4, .48, .52)); roof(m, u - .9, u + .9, yf, yf + 4.2, zf + 1.4, 1.5, 'y', .2, **RT)
    m.box(-22, 22, -15, 15, -.6, .02, 'paving', (.60, .56, .50))
    if near:
        for A, B in (((-22, -15), (-7.5, -15)), ((6.9, -15), (22, -15)), ((22, -15), (22, 0)), ((-22, -4), (-22, -15))):
            P = on(A, B); L = math.dist(A, B); box_on(m, P, 0, L, 0, .22, 0, 'plain', CREAM, -.35); box_on(m, P, 0, L, .85, 1.02, .03, 'plain', CREAM, -.38); [m.face([P(L, a, o), P(0, a, o), P(0, b, o), P(L, b, o)], 'plain', CREAM) for a, b, o in ((.85, 1.02, -.38), (0, .22, -.35))]; q = int(L / .42)
            for i in range(q): X, Y_, _ = P(L * (i + .5) / q, 0, -.17); m.turn([(.06, .22), (.11, .42), (.05, .7), (.08, .85)], 6, 'plain', CREAM, X, Y_)
            for u in (0, L): X, Y_, _ = P(u, 0, -.17); m.box(X - .28, X + .28, Y_ - .28, Y_ + .28, 0, 1.25, LA, S, top='plain')
    return m

ALL = dict(tower=tower, hall=hall, dome=dome, flatiron=flatiron, market=market, castle=castle)

# How much of the building's own light falls on a point of its concrete after dark: the shaft beside its lines of light, the pod's bowl
# from below, the crescents' backs from their feet, the saucer from under its lip, the arches from the pool.
def glow(kind, x, y, z, layer):
    r = math.hypot(x, y)
    if layer in ('glass', 'water', 'beacon', 'light'): return 0
    if kind == 'tower':
        if z < POD - 6:
            c = min(abs((math.atan2(y, x) - q + PI) % (2 * PI) - PI) for q in (-PI / 2, PI / 6, 5 * PI / 6)); return .8 * math.exp(-((r * math.sin(min(c, PI / 2)) / 1.7) ** 2)) * smooth((z - 8) / 14)
        return 0
    # The others: which walls the lamps light; how that falls off up and down from the lamps is the shader's (sightView.ts LAMPS), so that no triangle shows.
    if kind == 'hall' and layer == 'paving' and z > POD_H - .1: return .5
    if layer in ('paving', 'copper', 'slate', 'metal'): return 0
    if kind == 'hall':
        q = math.hypot(x, y - HALL_Y)
        return .35 if y < -17 else .5 if q < 15 and z < 19 else .5 if q > 24 and z > POD_H - .1 else .25
    if kind == 'dome': return .8 if z > 18.3 and layer == 'plain' else .7 if layer == 'concrete' and math.hypot(x / 48, y / 31.5) < 1.06 else 0
    if kind == 'market': return .75 if abs(y) > 31.9 else .4
    return .7
