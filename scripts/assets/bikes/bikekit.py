"""What both motorbikes are built from: solids drawn by their side outline and thickness, shells cut from them, turned and
swept pieces, wheels and tyres. Built on the cars' kit (../cars/carkit.py): implicit surfaces cut along outlines.

Frame: +x the bike's left, +y up from the ground, +z forward, metres. The parts that steer are built in the steering
head's frame (its -y down the fork), as the game turns them. Solids are built for x >= 0 and mirrored by the game;
pieces marked `whole` stand on one side or across the middle.
"""
import math
import os
import sys

import numpy as np

sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../cars'))
from carkit import Curve, Patch, Surface, bump, mat, poly_sdf, rounded, rot, smax, smin, smooth_line, step01, surface_nets, xf  # noqa: E402,F401


# ---- fields ----------------------------------------------------------------------------------------------------------
class Sheet:
    """A smooth function of (z, y) kept on a grid: a cubic B-spline over samples of `fn`, blurred by `blur` metres."""

    def __init__(self, fn, lo, hi, step=0.004, blur=0.0):
        pad = 6 * step + 3 * blur
        self.o = np.array(lo, float) - pad
        self.step = step
        n = np.ceil((np.array(hi) + pad - self.o) / step).astype(int) + 1
        Z, Y = np.meshgrid(self.o[0] + np.arange(n[0]) * step, self.o[1] + np.arange(n[1]) * step, indexing='ij')
        v = fn(Z.ravel(), Y.ravel()).reshape(Z.shape)
        if blur > 0:
            m = max(1, int(3 * blur / step))
            k = np.exp(-0.5 * (np.arange(-m, m + 1) * step / blur) ** 2)
            k /= k.sum()
            for ax in (0, 1):
                v = np.apply_along_axis(lambda a: np.convolve(np.pad(a, m, 'edge'), k, 'valid'), ax, v)
        self.v = v

    def __call__(self, z, y):
        u = np.clip((np.asarray(z) - self.o[0]) / self.step, 1, self.v.shape[0] - 3.001)
        w = np.clip((np.asarray(y) - self.o[1]) / self.step, 1, self.v.shape[1] - 3.001)
        i, j = u.astype(int), w.astype(int)

        def weights(t):
            return ((1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6)
        a, b = weights(u - i), weights(w - j)
        out = 0.0
        for p in range(4):
            for q in range(4):
                out = out + a[p] * b[q] * self.v[i + p - 1, j + q - 1]
        return out


def const(v):
    return lambda z, y: np.full(np.shape(z), float(v))


class Slab:
    """A solid with the side outline `out` [(z, y, corner radius)], `T(z, y)` thick either way of its middle `xc(z, y)`,
    its edges rounded over `r` metres of the outline (superellipse of power p). About x = 0 when xc is None."""

    def __init__(self, out, T, r, xc=None, p=2.3, blur=0.004, bow=None, step=0.004):
        self.poly = rounded(out)
        lo, hi = self.poly.min(0), self.poly.max(0)
        self.lo, self.hi = lo, hi
        self.T = T if callable(T) else const(T)
        self.xc = xc if xc is None or callable(xc) else const(xc)
        self.r, self.p, self.bow = r, p, bow
        self.d = Sheet(lambda z, y: np.clip(-poly_sdf(z, y, self.poly), -0.05, 1.3 * r + 0.02), lo, hi, step, blur)

    def __call__(self, x, y, z):
        ax = np.abs(x)
        if self.bow is not None:
            z = z + self.bow(ax, y)
        T = np.maximum(self.T(z, y), 0.002)
        a = ax if self.xc is None else np.abs(x - self.xc(z, y))
        q = np.maximum(self.r - self.d(z, y), 0) / self.r
        f = (q ** self.p + (a / T) ** self.p + 1e-12) ** (1 / self.p) - 1
        # (In metres, near enough; never by a thickness gone to nothing, whose field would lie at 0 far out along the middle.)
        return f * np.clip(T, 0.6 * self.r, self.r)


def capsule(p0, p1, r0, r1=None, sx=1.0):
    """A round-ended bar from p0 to p1 (sx: flattened across x)."""
    p0, p1 = np.array(p0, float), np.array(p1, float)
    r1 = r0 if r1 is None else r1
    d = p1 - p0
    l2 = float(d @ d)

    def f(x, y, z):
        t = np.clip(((x - p0[0]) * d[0] + (y - p0[1]) * d[1] + (z - p0[2]) * d[2]) / l2, 0, 1)
        return np.sqrt(((x - p0[0] - t * d[0]) / sx) ** 2 + (y - p0[1] - t * d[1]) ** 2 + (z - p0[2] - t * d[2]) ** 2) - (r0 + (r1 - r0) * t)
    return f


def union(k, *fs):
    def f(x, y, z):
        v = fs[0](x, y, z)
        for g in fs[1:]:
            v = smin(v, g(x, y, z), k)
        return v
    return f


def minus(k, a, b):
    return lambda x, y, z: smax(a(x, y, z), -b(x, y, z), k)


def both(k, a, b):
    return lambda x, y, z: smax(a(x, y, z), b(x, y, z), k)


# ---- views -----------------------------------------------------------------------------------------------------------
def side(P):
    return P[:, 2], P[:, 1]


def front(P):
    return np.abs(P[:, 0]), P[:, 1]


def above(P):
    return np.abs(P[:, 0]), P[:, 2]


# ---- solids and shells ------------------------------------------------------------------------------------------------
class Solid(Surface):
    """A field's surface: the half x >= 0 when it stands across the middle, or all of a part standing on the left."""

    def __init__(self, field, lo, hi, h=0.007, finish='paint', middle=True, lod=9):
        if middle:
            super().__init__(field, lo, hi, h)
        else:
            self.field, self.h = field, h
            V, F = surface_nets(field, lo, hi, h)
            self.V, self.F = self.project(V, 4), F
            self.names, self.label = ['paint'], np.zeros(len(F), int)
            self.locked, self.O = np.zeros(len(self.V), bool), None
        self.names[0] = finish
        self.lod = lod
        self.done = None

    def lens(self, name, view, poly, where, over, u=(0.0, 1.0), v=(0.0, 1.0)):
        """A lamp's lens: its place across (from the middle outwards) and up it goes to the shader as 0..1."""
        poly = rounded(poly)
        self.region(name, view, poly, where, over)
        lo, hi = poly.min(0), poly.max(0)
        # (Up the lens between its own edges there: what is drawn along v = const follows its outline.)
        grid = np.linspace(lo[0], hi[0], 121)
        y0, y1 = np.full(121, np.inf), np.full(121, -np.inf)
        for (ax, ay), (bx, by) in zip(poly, np.roll(poly, -1, 0)):
            if abs(bx - ax) < 1e-9:
                continue
            m = (grid >= min(ax, bx) - 1e-9) & (grid <= max(ax, bx) + 1e-9)
            y = ay + (by - ay) * (grid[m] - ax) / (bx - ax)
            y0[m], y1[m] = np.minimum(y0[m], y), np.maximum(y1[m], y)
        mid, tall = (y0 + y1) / 2, np.maximum(y1 - y0, 0.35 * (y1 - y0).max())

        def uv(P):
            a, b = view(P)
            s = np.clip((a - lo[0]) / (hi[0] - lo[0]), 0, 1)
            t = np.clip(0.5 + (b - np.interp(a, grid, mid)) / np.interp(a, grid, tall), 0, 1)
            return np.stack([u[0] + (u[1] - u[0]) * s, v[0] + (v[1] - v[0]) * t], 1)
        self.uv_of = getattr(self, 'uv_of', []) + [(name, uv)]
        return self

    # (The throats of lamps and intakes are cut under a name of their own, so they alone can be sunk.)
    SAME = {'throat': 'black'}

    def arrays(self):
        """(V, N, UV, F, label, names) of what is kept."""
        if self.done is None:
            self.finish()
        return self.done

    def finish(self, shell=0.0, back='plastic', backs=None):
        """What is kept of the surface; with `shell` (m) as a panel that thick, its back in `back` (or by finish: `backs`)."""
        on = self.V if self.O is None else self.O
        N = self.normals(on)
        UV = np.zeros((len(self.V), 2))
        for name, uv in getattr(self, 'uv_of', []):
            vid = np.unique(self.F[self.is_(name)])
            UV[vid] = uv(on[vid])
        keep = ~self.is_('hole')
        F, L = self.F[keep], self.label[keep]
        V = self.V
        if shell:
            n0 = len(V)
            m = {i: self.id('back:' + (backs or {}).get(n, back)) for i, n in enumerate(list(self.names))}
            edges = {}
            for a, b in np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]).tolist():
                if (b, a) in edges:
                    del edges[(b, a)]
                else:
                    edges[(a, b)] = 1
            FL = {}
            for t, l in zip(F.tolist(), L.tolist()):
                for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                    if (a, b) in edges:
                        FL[(a, b)] = l
            inner = V - N * shell
            inner[np.abs(V[:, 0]) < 1e-6, 0] = 0
            W, WN, WF, WL = [], [], [], []
            for a, b in edges:
                if V[a][0] < 1e-6 and V[b][0] < 1e-6:
                    continue
                d = V[b] - V[a]
                n = np.cross(d, inner[a] - V[a])
                l = np.linalg.norm(n)
                if l < 1e-12:
                    continue
                i = 2 * n0 + len(W)
                W += [V[a], V[b], inner[b], inner[a]]
                WN += [-n / l] * 4
                WF += [(i, i + 2, i + 1), (i, i + 3, i + 2)]
                WL += [m[FL[(a, b)]]] * 2
            Fi = F[:, ::-1] + n0
            V = np.vstack([V, inner] + ([np.array(W)] if W else []))
            N = np.vstack([N, -N] + ([np.array(WN)] if W else []))
            UV = np.vstack([UV, UV * 0] + ([np.zeros((len(W), 2))] if W else []))
            F = np.vstack([F, Fi] + ([np.array(WF)] if W else []))
            L = np.concatenate([L, np.array([m[l] for l in L]), np.array(WL, int)])
        used = np.unique(F)
        q = np.full(len(V), -1)
        q[used] = np.arange(len(used))
        self.done = (V[used], N[used], UV[used], q[F], L, [self.SAME.get(n, n) for n in self.names])
        return self

    def sunk(self, names, depth, wall, back=None):
        """Sinks the region of `names` by `depth` along the surface's normal; returns the walls round it."""
        return self.inset(names, lambda V, N: -N * depth, wall)


# ---- pieces -----------------------------------------------------------------------------------------------------------
def frame_on(p0, p1, up=(0, 1, 0)):
    """A frame at p0 whose +x runs to p1."""
    p0, d = np.array(p0, float), np.array(p1, float) - np.array(p0, float)
    l = np.linalg.norm(d)
    d = d / l
    u = np.array(up, float)
    if abs(d @ u) > 0.95:
        u = np.array([0, 0, 1.0])
    b = np.cross(d, u)
    b /= np.linalg.norm(b)
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = d, np.cross(b, d), b, p0
    return M, l


class Part(Patch):
    """Loose triangles with the helpers a bike's fittings need."""

    whole = False

    def put(self, q, M=None):
        P, N, U = q.arrays()
        if len(P):
            self.tris(P if M is None else xf(M, P), N if M is None else rot(M, N), U)
        return self

    def turn(self, p0, p1, prof, n=14, bevel=0.0012):
        """A turned bar from p0 towards p1: [(metres along, radius)], every corner a small bevel."""
        M, _ = frame_on(p0, p1)
        q = Patch('')
        q.lathe(bevelled(prof, bevel), n, (0, 0, 0), axis=0)
        return self.put(q, M)

    def rod(self, p0, p1, r, n=12, r1=None):
        l = float(np.linalg.norm(np.array(p1, float) - np.array(p0, float)))
        r1 = r if r1 is None else r1
        return self.turn(p0, p1, [(0, 0), (0, r), (l, r1), (l, 0)], n)

    def hose(self, pts, r, n=8, step=0.03):
        return self.tube(smooth_line(pts, step), r, n)

    def bolt(self, at, normal, r=0.006, h=0.004, n=8):
        at, normal = np.array(at, float), np.array(normal, float)
        return self.turn(at - normal * 0.002, at + normal, [(0, 0), (0, r), (h + 0.002, r), (h + 0.002, r * 0.55), (h * 0.4 + 0.002, r * 0.5), (h * 0.4 + 0.002, 0)], n, 0.0008)

    def loft(self, rings, cap=True, closed_u=False):
        """A skin over rings of points (each the same number, the way round that faces out)."""
        G = np.asarray(rings, float)
        self.grid(G, closed_v=True, closed_u=closed_u)
        if cap and not closed_u:
            for e, f in ((0, True), (len(G) - 1, False)):
                c = G[e].mean(0)
                m = len(G[e])
                T = [[c, G[e][i], G[e][(i + 1) % m]] for i in range(m)]
                self.tris(np.array([t[::-1] if f else t for t in T]))
        return self

    def oval(self, path, w, h, n=16, p=2.0, up=(0, 1, 0), cap=True):
        """A bar of superelliptic section (half sizes w across, h up, by station) along a path."""
        path = np.asarray(path, float)
        t = np.gradient(path, axis=0)
        t /= np.linalg.norm(t, axis=1)[:, None]
        w, h = np.broadcast_to(w, len(path)), np.broadcast_to(h, len(path))
        th = np.arange(n) * 2 * math.pi / n
        c, s = np.cos(th), np.sin(th)
        cu, su = np.sign(c) * np.abs(c) ** (2 / p), np.sign(s) * np.abs(s) ** (2 / p)
        R = []
        for i in range(len(path)):
            a = np.cross(up, t[i])
            a /= np.linalg.norm(a)
            b = np.cross(t[i], a)
            R.append(path[i] + np.outer(cu * w[i], a) + np.outer(su * h[i], b))
        return self.loft(R, cap)


def bevelled(prof, b):
    """A turned profile with each of its corners cut into two points b apart from it."""
    P = [np.array(p, float) for p in prof]
    out = [P[0]]
    for i in range(1, len(P) - 1):
        a, c = P[i - 1] - P[i], P[i + 1] - P[i]
        la, lc = np.linalg.norm(a), np.linalg.norm(c)
        if la < 1e-9 or lc < 1e-9 or b <= 0 or abs(a @ c) > 0.97 * la * lc:
            out.append(P[i])
            continue
        out += [P[i] + a / la * min(b, 0.45 * la), P[i] + c / lc * min(b, 0.45 * lc)]
    return np.array(out + [P[-1]])


def plate(at, tilt, w=0.178, h=0.104):
    """A number plate in its holder, facing back, leaning by `tilt`: (the enamel, the black holder)."""
    M = mat(at, rx=tilt)
    e = Part('plate')
    e.whole = True
    a = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
    P = xf(M, np.array([(x, y, -0.0035) for x, y in a]))
    U = np.array([[1, 0], [0, 0], [0, 1], [1, 1]], float)
    e.tris(np.array([[P[0], P[2], P[1]], [P[0], P[3], P[2]]]), None, np.array([[U[0], U[2], U[1]], [U[0], U[3], U[2]]]))
    b = Part('plastic')
    b.whole = True
    b.box((-w / 2 - 0.006, -h / 2 - 0.006, -0.003), (w / 2 + 0.006, h / 2 + 0.006, 0.003), 0.002, M)
    return e, b


# ---- wheels -----------------------------------------------------------------------------------------------------------
def tyre(R, rim, hw, grooves, name='rubber', seg=56):
    """The left half of a tyre R across the tread, hw half wide, on a rim of radius `rim`; `grooves` cuts a side."""
    h = R - rim
    wide = rim + 0.40 * h
    a = np.linspace(0, math.pi / 2, 9)
    e = 0.92
    crown = [(hw * math.sin(t) ** e, wide + (R - wide) * max(0.0, math.cos(t)) ** e) for t in a]
    wall = [(hw * 0.985, rim + 0.27 * h), (hw * 0.93, rim + 0.13 * h), (hw * 0.84, rim + 0.03 * h), (hw * 0.74, rim - 0.002)]
    prof = np.array(crown + wall)
    p = Part(name)
    th = np.arange(seg) * 2 * math.pi / seg
    G = np.stack([np.stack([np.full(seg, x), r * np.cos(th), r * np.sin(th)], 1) for x, r in prof])
    p.grid(G, closed_v=True, flip=True)
    # (Along the crown's middle the grid ends: its normals point straight out, as the mirrored half's do.)
    for P, N in zip(p.P, p.N):
        m = P[..., 0] < 1e-6
        N[m] *= [0, 1, 1]
        N[m] /= np.linalg.norm(N[m], axis=1)[:, None]
    q = Part('gap', 0)
    at = np.linspace(0, 1, 60)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))])
    X, Y = np.interp(at * s[-1], s, prof[:, 0]), np.interp(at * s[-1], s, prof[:, 1])
    n = np.stack([np.gradient(Y), -np.gradient(X)], 1)
    n /= -np.linalg.norm(n, axis=1)[:, None]
    if n[0][1] < 0:
        n = -n
    # Slashes from near the middle out to the shoulder, swept with the roll.
    for k in range(grooves):
        for t0, t1, d0, d1, w in ((0.02, 0.30, 0.0, 0.17, 0.0036), (0.20, 0.47, 0.20, 0.31, 0.0030)):
            f = np.linspace(0, 1, 7)
            u = t0 + (t1 - t0) * f
            ang = 2 * math.pi * k / grooves + (d0 + (d1 - d0) * f ** 1.4) * (14 / grooves)
            wid = w * np.sin(math.pi * np.clip(0.08 + 0.86 * f, 0, 1)) ** 0.5
            rows = []
            for i in range(7):
                j = u[i] * 59
                x, r = np.interp(j, np.arange(60), X), np.interp(j, np.arange(60), Y)
                nx, nr = np.interp(j, np.arange(60), n[:, 0]), np.interp(j, np.arange(60), n[:, 1])
                x, r = x + nx * 0.0009, r + nr * 0.0009
                rows.append([(x, r * math.cos(ang[i] + s_ * wid[i] / r), r * math.sin(ang[i] + s_ * wid[i] / r)) for s_ in (-1, 1)])
            q.grid(np.array(rows))
    q = outward(q)
    return p, q


def outward(p):
    """The patch with every triangle facing away from the x axis (or along +x)."""
    for i, (P, N) in enumerate(zip(p.P, p.N)):
        n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
        bad = (n * (P.mean(1) + [1.0, 0, 0])).sum(1) < 0
        P[bad], N[bad], p.UV[i][bad] = P[bad][:, ::-1].copy(), N[bad][:, ::-1].copy(), p.UV[i][bad][:, ::-1].copy()
        M = P.mean(1) + [0.3, 0, 0]
        N[(N * M[:, None]).sum(2) < 0] *= -1
    return p


def ring_section(poly, k=0.0):
    """A field turned about the x axis from a closed outline [(x, radius, corner)]."""
    P = rounded(poly)
    return lambda x, y, z: poly_sdf(np.abs(x), np.hypot(y, z), P) - k


def spokes(n, arms, k, phase=0.0):
    """n repeats of flat arms [((rho0, a0), (rho1, a1), w0, w1, t0, t1)]: from and to (radius, angle), half widths, half depths."""
    def f(x, y, z):
        rho, phi = np.hypot(y, z), np.arctan2(z, y) + phase
        step = 2 * math.pi / n
        phi = (phi + step / 2) % step - step / 2
        u, v = rho * np.cos(phi), rho * np.sin(phi)
        out = None
        for (r0, a0), (r1, a1), w0, w1, t0, t1 in arms:
            p, q = np.array([r0 * math.cos(a0), r0 * math.sin(a0)]), np.array([r1 * math.cos(a1), r1 * math.sin(a1)])
            d = q - p
            t = np.clip(((u - p[0]) * d[0] + (v - p[1]) * d[1]) / (d @ d), 0, 1)
            e = np.hypot(u - p[0] - t * d[0], v - p[1] - t * d[1]) - (w0 + (w1 - w0) * t)
            g = smax(e, np.abs(x) - (t0 + (t1 - t0) * t), 0.007)
            out = g if out is None else smin(out, g, k)
        return out
    return f


def brake_disc(x, r0, r1, holes, arms, hub, n=48, t=0.0024):
    """A drilled disc with its carrier at x: (the disc, its holes, the carrier)."""
    d = Part('steel')
    d.lathe(bevelled([(x - t, r0), (x - t, r1), (x + t, r1), (x + t, r0), (x - t, r0)], 0.0005), n, (0, 0, 0))
    q = Part('gap', 0)
    for i in range(holes):
        for j, r in enumerate(np.linspace(r0 + 0.007, r1 - 0.007, 3)):
            a = 2 * math.pi * (i + 0.33 * j) / holes
            c = np.array([0, r * math.cos(a), r * math.sin(a)])
            for s in (-1, 1):
                b = c + [x + s * (t + 0.0006), 0, 0]
                e = [b + 0.0036 * np.array([0, math.cos(g), math.sin(g)]) for g in np.arange(6) * math.pi / 3]
                T = [[b, e[k], e[(k + 1) % 6]] for k in range(6)]
                q.tris(np.array([u if s > 0 else u[::-1] for u in T]))
    c = Part('graphite', 1)
    c.lathe(bevelled([(x - 0.004, 0.0), (x - 0.004, hub), (x + 0.004, hub), (x + 0.004, 0.0)], 0.001), 20, (0, 0, 0))
    for i in range(arms):
        a = 2 * math.pi * i / arms
        e = lambda r, g: np.array([x, r * math.cos(g), r * math.sin(g)])
        c.oval([e(hub * 0.9, a), e(r0 + 0.004, a + 0.16)], 0.0032, [0.009, 0.0055], 6, 3, up=(1, 0, 0))
        c.turn(e(r0 + 0.002, a + 0.16) - [0.005, 0, 0], e(r0 + 0.002, a + 0.16) + [0.005, 0, 0], [(0, 0), (0, 0.0075), (0.010, 0.0075), (0.010, 0)], 8)
    return d, q, c


def guard(y, z, w, r, t0, t1):
    """A black mudguard over a rear wheel about (y, z), w half wide and r from the axle, from angle t0 (ahead of the top) back to t1."""
    rings = []
    for f in np.linspace(0, 1, 15):
        t = t0 + (t1 - t0) * f
        k = w * (1 - 0.35 * max(0, (f - 0.78) / 0.22) ** 2) * (1 - 0.30 * max(0, (0.14 - f) / 0.14) ** 2)
        prof = [(x * k, r - 0.012 * abs(x) ** 2.5 - 0.018 * abs(x) ** 6) for x in np.linspace(1, -1, 11)]
        rings.append([(x, y + q * math.cos(t), z + q * math.sin(t)) for x, q in prof + [(x, q - 0.004) for x, q in prof[::-1]]])
    m = Part('plastic', 1)
    m.whole = True
    return m.loft(np.array(rings))


# ---- the bike ----------------------------------------------------------------------------------------------------------
class Bike:
    """Everything one bike is made of, by group: body, steer (in the steering head's frame), wheelF, wheelR (about their
    axles)."""

    def __init__(self, kind, wheelR, rearZ, frontZ, headY, headZ):
        self.kind, self.R, self.rearZ, self.frontZ, self.headY, self.headZ = kind, wheelR, rearZ, frontZ, headY, headZ
        self.rake = math.atan2(frontZ - headZ, headY - wheelR)
        self.fork = (headY - wheelR) / math.cos(self.rake)
        c, s = math.cos(-self.rake), math.sin(-self.rake)
        self.H = np.array([[1, 0, 0, 0], [0, c, -s, headY], [0, s, c, headZ], [0, 0, 0, 1.0]])
        self.inv = np.linalg.inv(self.H)
        self.items = []
        self.lamps = {}

    def head(self, *p):
        """A point of the bike's frame in the steering head's."""
        return xf(self.inv, np.array(p, float))

    def add(self, *things, group='body'):
        for t in things:
            t.group = group
            self.items.append(t)

    def place(self, group):
        if group == 'steer':
            return self.H
        if group in ('wheelF', 'wheelR'):
            return mat((0, self.R, self.frontZ if group == 'wheelF' else self.rearZ))
        return np.eye(4)


# ---- the riders' legs ---------------------------------------------------------------------------------------------------
def legs(seats):
    """Capsules of every rider's shins [(ankle, knee)] and soles, left side, over builds and heights (render/crowd.ts, gait.ts)."""
    out = []
    for hip, foot in seats:
        for b in (0.88, 1, 1.18):
            for h in (0.9, 1, 1.08):
                H = np.array([0.11 * b, hip[1], hip[2]])
                A = np.array([foot[0], foot[1] + 0.075 * h, foot[2]])
                a, c = 0.43 * h, 0.39 * h
                d = A - H
                l = np.linalg.norm(d)
                u = d / l
                dc = min(max(l, abs(a - c) + 1e-5), a + c - 1e-5)
                ca = max(-1, min(1, (a * a + dc * dc - c * c) / (2 * a * dc)))
                w = np.array([0.35, 0, 1.0])
                w = w - (w @ u) * u
                w /= np.linalg.norm(w)
                K = H + a * (ca * u + math.sqrt(1 - ca * ca) * w)
                E = H + u * dc
                out.append((E, K, h))
    return out


def clearance(V, seats):
    """The least gap (m) between points and the riders' shins and soles."""
    V = V * [1, 1, 1] if len(V) else V
    V = np.abs(V) * [1, 0, 0] + V * [0, 1, 1]
    best = (9.0, None)
    for E, K, h in legs(seats):
        d = K - E
        t = np.clip(((V - E) @ d) / (d @ d), 0, 1)
        g = np.linalg.norm(V - E - t[:, None] * d, axis=1) - (0.053 + 0.011 * t)
        i = int(np.argmin(g))
        if g[i] < best[0]:
            best = (float(g[i]), ('shin', V[i].round(3).tolist()))
        lo, hi = E + [-0.04, -0.075 * h, -0.07 * h], E + [0.04, -0.075 * h, 0.19 * h]
        g = np.linalg.norm(np.maximum(np.maximum(lo - V, V - hi), 0), axis=1)
        i = int(np.argmin(g))
        if g[i] < best[0]:
            best = (float(g[i]), ('sole', V[i].round(3).tolist()))
    return best
