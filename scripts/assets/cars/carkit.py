"""Car bodies as smooth implicit solids, meshed and cut into panels (numpy only; run inside Blender's Python).

Frame: +x the car's left, +y up from the road, +z forward, metres. A body is one closed smooth surface (field(p) = 0),
built for x >= 0 and mirrored. Panels, windows, lamps and shut lines are regions of that surface: the mesh is split
exactly along their outlines and every vertex keeps the surface's own normal, so paint shades without a facet however
coarse the triangles are after simplification.
"""
import math
import bpy
import numpy as np

EPS = 1e-9


# ---- curves ---------------------------------------------------------------------------------------------------------
class Curve:
    """y(x) through points: monotone cubic, then smoothed by a Gaussian of `sm` metres; linear beyond its ends."""

    def __init__(self, pts, sm=0.03, step=0.004):
        p = np.array(sorted(pts), float)
        x, y = p[:, 0], p[:, 1]
        h = np.diff(x)
        d = np.diff(y) / h
        m = np.zeros_like(y)
        if len(x) > 2:
            for i in range(1, len(x) - 1):
                if d[i - 1] * d[i] > 0:
                    w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
                    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
        m[0], m[-1] = d[0], d[-1]
        pad = 4 * sm + 0.05
        g = np.arange(x[0] - pad, x[-1] + pad + step, step)
        i = np.clip(np.searchsorted(x, g, 'right') - 1, 0, len(x) - 2)
        t = (g - x[i]) / h[i]
        v = ((1 + 2 * t) * (1 - t) ** 2) * y[i] + t * (1 - t) ** 2 * h[i] * m[i] + t * t * (3 - 2 * t) * y[i + 1] + t * t * (t - 1) * h[i] * m[i + 1]
        lo, hi = g < x[0], g > x[-1]
        v[lo] = y[0] + m[0] * (g[lo] - x[0])
        v[hi] = y[-1] + m[-1] * (g[hi] - x[-1])
        if sm > 0:
            n = max(1, int(3 * sm / step))
            k = np.exp(-0.5 * (np.arange(-n, n + 1) * step / sm) ** 2)
            k /= k.sum()
            vp = np.concatenate([v[0] - (v[1] - v[0]) * np.arange(n, 0, -1), v, v[-1] + (v[-1] - v[-2]) * np.arange(1, n + 1)])
            v = np.convolve(vp, k, 'valid')
        self.x0, self.step, self.v = g[0], step, v

    def __call__(self, x):
        u = (np.asarray(x, float) - self.x0) / self.step
        i = np.clip(np.floor(u).astype(int), 1, len(self.v) - 3)
        t = u - i
        a, b, c, d = self.v[i - 1], self.v[i], self.v[i + 1], self.v[i + 2]
        inside = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
        return np.where((t >= 0) & (t <= 1), inside, b + (c - b) * t)

    def d(self, x, e=0.004):
        return (self(np.asarray(x) + e) - self(np.asarray(x) - e)) / (2 * e)


def smax(a, b, k):
    """Smooth maximum (C2), rounding over about k metres."""
    h = np.maximum(k - np.abs(a - b), 0) / np.maximum(k, EPS)
    return np.maximum(a, b) + h * h * h * k / 6


def smin(a, b, k):
    return -smax(-a, -b, k)


def step01(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * t * (t * (t * 6 - 15) + 10)


def bump(x, c, w):
    return np.exp(-((x - c) / w) ** 2)


# ---- outlines in two dimensions ----------------------------------------------------------------------------------------
def rounded(pts, closed=True, n=7):
    """A polygon [(u, v, r)] with its corners rounded by radius r."""
    P = [np.array(p[:2], float) for p in pts]
    R = [p[2] if len(p) > 2 else 0.0 for p in pts]
    out = []
    m = len(P)
    for i in range(m):
        if not closed and i in (0, m - 1):
            out.append(P[i])
            continue
        a, b, c = P[i - 1], P[i], P[(i + 1) % m]
        u, v = a - b, c - b
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        u, v = u / lu, v / lv
        ang = math.acos(max(-1, min(1, float(u @ v))))
        if R[i] <= 0 or ang > math.pi - 0.02:
            out.append(b)
            continue
        t = min(R[i] / math.tan(ang / 2), 0.48 * lu, 0.48 * lv)
        r = t * math.tan(ang / 2)
        cen = b + (u + v) / np.linalg.norm(u + v) * (r / math.sin(ang / 2))
        p0, p1 = b + u * t, b + v * t
        a0, a1 = math.atan2(*(p0 - cen)[::-1]), math.atan2(*(p1 - cen)[::-1])
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for k in range(n + 1):
            q = a0 + da * k / n
            out.append(cen + r * np.array([math.cos(q), math.sin(q)]))
    return np.array(out)


def smooth_line(pts, step=0.02):
    """An open line through points, as a centripetal Catmull-Rom curve."""
    P = np.array(pts, float)
    if len(P) == 2:
        n = max(2, int(np.linalg.norm(P[1] - P[0]) / 0.1))
        return P[0] + (P[1] - P[0]) * np.linspace(0, 1, n + 1)[:, None]
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = [P[0]]
    for i in range(1, len(Q) - 2):
        p0, p1, p2, p3 = Q[i - 1:i + 3]
        t = [0]
        for a, b in ((p0, p1), (p1, p2), (p2, p3)):
            t.append(t[-1] + max(1e-6, np.linalg.norm(b - a) ** 0.5))
        n = max(1, int(np.linalg.norm(p2 - p1) / step))
        for k in range(1, n + 1):
            s = t[1] + (t[2] - t[1]) * k / n
            a1 = p0 + (p1 - p0) * (s - t[0]) / (t[1] - t[0])
            a2 = p1 + (p2 - p1) * (s - t[1]) / (t[2] - t[1])
            a3 = p2 + (p3 - p2) * (s - t[2]) / (t[3] - t[2])
            b1 = a1 + (a2 - a1) * (s - t[0]) / (t[2] - t[0])
            b2 = a2 + (a3 - a2) * (s - t[1]) / (t[3] - t[1])
            out.append(b1 + (b2 - b1) * (s - t[1]) / (t[2] - t[1]))
    return np.array(out)


def poly_sdf(u, v, poly):
    """Signed distance to a closed polygon (negative inside)."""
    a = poly
    b = np.roll(poly, -1, axis=0)
    d2 = np.full(u.shape, np.inf)
    inside = np.zeros(u.shape, bool)
    for (ax, ay), (bx, by) in zip(a, b):
        ex, ey = bx - ax, by - ay
        l2 = ex * ex + ey * ey
        if l2 < 1e-14:
            continue
        t = np.clip(((u - ax) * ex + (v - ay) * ey) / l2, 0, 1)
        d2 = np.minimum(d2, (u - ax - t * ex) ** 2 + (v - ay - t * ey) ** 2)
        c = (ay > v) != (by > v)
        with np.errstate(divide='ignore', invalid='ignore'):
            inside ^= c & (u < ax + (v - ay) * ex / (ey if ey else 1e-12))
    d = np.sqrt(d2)
    return np.where(inside, -d, d)


def line_sdf(u, v, line):
    """Signed distance to an open line (sign by the side of its nearest piece) and whether its foot lies within the line."""
    best = np.full(u.shape, np.inf)
    sd = np.zeros(u.shape)
    within = np.zeros(u.shape, bool)
    n = len(line) - 1
    for i in range(n):
        (ax, ay), (bx, by) = line[i], line[i + 1]
        ex, ey = bx - ax, by - ay
        l2 = ex * ex + ey * ey
        if l2 < 1e-14:
            continue
        t0 = ((u - ax) * ex + (v - ay) * ey) / l2
        t = np.clip(t0, 0, 1)
        d2 = (u - ax - t * ex) ** 2 + (v - ay - t * ey) ** 2
        m = d2 < best - 1e-12
        best = np.where(m, d2, best)
        s = np.where(ex * (v - ay) - ey * (u - ax) >= 0, 1.0, -1.0)
        sd = np.where(m, s * np.sqrt(d2), sd)
        ok = ((t0 >= 0) | (i > 0)) & ((t0 <= 1) | (i < n - 1))
        within = np.where(m, ok, within)
    return sd, within


# ---- the surface ---------------------------------------------------------------------------------------------------------
class Surface:
    """The half body (x >= 0) of a field as triangles, cut along outlines; `label[i]` names what triangle i is."""

    def __init__(self, field, lo, hi, h=0.016):
        self.field = field
        V, F = surface_nets(field, (-1.5 * h, lo[1], lo[2]), hi, h)
        self.h = h
        self.V = self.project(V, 4)
        self.F = F
        self.names = ['paint']
        self.label = np.zeros(len(F), int)
        self.locked = np.zeros(len(self.V), bool)
        self.O = None  # where on the surface each vertex came from, once parts have been set back from it
        # The middle: cut at x = 0 and keep the left half.
        self.split(self.V[:, 0].copy(), lambda V: V[:, 0], plane=True)
        c = self.V[self.F][:, :, 0].mean(1)
        self.keep(c > 0)
        on = np.abs(self.V[:, 0]) < 1e-6
        self.V[on, 0] = 0
        self.locked |= on

    def grad(self, V, e=0.0015):
        g = np.empty_like(V)
        for k in range(3):
            d = np.zeros(3)
            d[k] = e
            a, b = V + d, V - d
            g[:, k] = (self.field(a[:, 0], a[:, 1], a[:, 2]) - self.field(b[:, 0], b[:, 1], b[:, 2])) / (2 * e)
        return g

    def project(self, V, n=2):
        V = V.copy()
        for _ in range(n):
            f = self.field(V[:, 0], V[:, 1], V[:, 2])
            g = self.grad(V)
            s = np.clip(f / np.maximum((g * g).sum(1), 1e-6), -0.02, 0.02)
            V -= g * s[:, None]
        return V

    def normals(self, V=None):
        g = self.grad(self.V if V is None else V, 0.003)
        return g / np.maximum(np.linalg.norm(g, axis=1), 1e-9)[:, None]

    def id(self, name):
        if name not in self.names:
            self.names.append(name)
        return self.names.index(name)

    def keep(self, mask):
        self.F, self.label = self.F[mask], self.label[mask]
        used = np.unique(self.F)
        m = np.full(len(self.V), -1)
        m[used] = np.arange(len(used))
        self.V, self.locked, self.F = self.V[used], self.locked[used], m[self.F]
        if self.O is not None:
            self.O = self.O[used]

    def split(self, g, fn, only=None, plane=False):
        """Splits every triangle (of `only`) the zero line of g crosses; vertices close to the line are moved onto it."""
        F, V = self.F, self.V
        cand = np.ones(len(F), bool) if only is None else only
        # Snap: a vertex nearer the line than a fifth of an edge moves onto it along the surface.
        near = (np.abs(g) < 0.2 * self.h) & ~self.locked
        touch = np.zeros(len(V), bool)
        touch[np.unique(F[cand])] = True
        near &= touch
        if near.any():
            idx = np.nonzero(near)[0]
            P = V[idx]
            for _ in range(2):
                val = fn(P)
                e = 0.001
                gr = np.stack([(fn(P + d) - fn(P - d)) / (2 * e) for d in np.eye(3) * e], 1)
                if not plane:
                    n = self.normals(P)
                    gr = gr - (gr * n).sum(1)[:, None] * n
                l2 = (gr * gr).sum(1)
                stepv = -gr * np.where(l2 > 0.05, val / np.maximum(l2, 1e-6), 0)[:, None]
                stepv *= np.minimum(1, 0.35 * self.h / np.maximum(np.linalg.norm(stepv, axis=1), 1e-9))[:, None]
                P = P + stepv
                if not plane:
                    P = self.project(P, 1)
            good = np.abs(fn(P)) < 0.0006
            V = V.copy()
            V[idx[good]] = P[good]
            g = g.copy()
            g[idx[good]] = 0
            self.locked[idx[good]] = True
        s = np.sign(g).astype(int)
        s[np.abs(g) < 2e-5] = 0
        fs = s[F]
        cross = cand & (fs.min(1) < 0) & (fs.max(1) > 0)
        if not cross.any():
            self.V = V
            return
        C, lab = F[cross], self.label[cross]
        newV, cache, newF, newL = [], {}, [], []
        base = len(V)

        def cut(a, b):
            k = (a, b) if a < b else (b, a)
            if k not in cache:
                t = g[k[0]] / (g[k[0]] - g[k[1]])
                cache[k] = base + len(newV)
                newV.append(V[k[0]] + (V[k[1]] - V[k[0]]) * t)
            return cache[k]

        for tri, l in zip(C.tolist(), lab.tolist()):
            st = [s[i] for i in tri]
            if 0 in st:
                k = st.index(0)
                a, b, c = tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]
                m = cut(b, c)
                newF += [(a, b, m), (a, m, c)]
                newL += [l, l]
            else:
                k = next(i for i in range(3) if st[i] != st[(i + 1) % 3] and st[i] != st[(i + 2) % 3])
                a, b, c = tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]
                p, q = cut(a, b), cut(a, c)
                newF += [(a, p, q)]
                if np.linalg.norm(self._at(V, newV, base, p) - V[c]) < np.linalg.norm(self._at(V, newV, base, q) - V[b]):
                    newF += [(p, b, c), (p, c, q)]
                else:
                    newF += [(p, b, q), (q, b, c)]
                newL += [l, l, l]
        N = np.array(newV)
        # The neighbours that were not candidates but share a cut edge are split too, so no T-junction opens.
        other = ~cross
        OF, OL = self.F[other], self.label[other]
        keys = {k for k in cache}
        keep_mask = np.ones(len(OF), bool)
        if only is not None:
            big = base + len(newV) + 1
            ek = np.array([k[0] * big + k[1] for k in keys])
            for e0, e1 in ((0, 1), (1, 2), (2, 0)):
                lo, hi = np.minimum(OF[:, e0], OF[:, e1]), np.maximum(OF[:, e0], OF[:, e1])
                keep_mask &= ~np.isin(lo * big + hi, ek)
            for tri, l in zip(OF[~keep_mask].tolist(), OL[~keep_mask].tolist()):
                ring = []
                for i in range(3):
                    a, b = tri[i], tri[(i + 1) % 3]
                    ring.append(a)
                    k = (a, b) if a < b else (b, a)
                    if k in cache:
                        ring.append(cache[k])
                # Fan from a cut point (it lies on an edge, so the fan has no flat triangle along that edge).
                j = next(i for i, r in enumerate(ring) if r >= base)
                ring = ring[j:] + ring[:j]
                for i in range(1, len(ring) - 1):
                    newF.append((ring[0], ring[i], ring[i + 1]))
                    newL.append(l)
        if not plane:
            N = self.project(N, 2)
        self.V = np.vstack([V, N])
        self.locked = np.concatenate([self.locked, np.ones(len(N), bool)])
        self.F = np.vstack([OF[keep_mask], np.array(newF, int)])
        self.label = np.concatenate([OL[keep_mask], np.array(newL, int)])

    @staticmethod
    def _at(V, newV, base, i):
        return V[i] if i < base else newV[i - base]

    def centroids(self):
        return self.V[self.F].mean(1)

    def face_normals(self):
        T = self.V[self.F]
        n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
        return n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]

    def region(self, name, view, poly, where, over=None):
        """Labels the surface inside a closed outline drawn in `view` (V -> u, v) where `where(V)` holds."""
        poly = np.asarray(poly)

        def fn(P):
            u, v = view(P)
            return poly_sdf(u, v, poly)
        return self.region_fn(name, fn, where, over)

    def region_fn(self, name, fn, where, over=None):
        only = where(self.centroids())
        if over is not None:
            only &= np.isin(self.label, [self.id(o) for o in over])
        self.split(fn(self.V), fn, only)
        c = self.centroids()
        ok = where(c) & (fn(c) < 0)
        if over is not None:
            ok &= np.isin(self.label, [self.id(o) for o in over])
        self.label[ok] = self.id(name)
        return ok

    def shut(self, view, line, w, where):
        """A panel's shut line: the dark gap, w wide, and along one side of it the panel's rolled edge."""
        self.stroke(view, line, w, where, 'seam')
        self.stroke(view, line, 0.003, where, 'lip', at=w / 2 + 0.0015)

    def stroke(self, view, line, w, where, name='gap', over=('paint',), at=0.0):
        """A stroke w wide along an open line drawn in `view`, its middle `at` off the line."""
        line = np.asarray(line)
        ids = [self.id(o) for o in over]

        lo, hi = line.min(0) - 0.08, line.max(0) + 0.08

        def sd(P):
            # (Only points near the line are measured.)
            u, v = view(P)
            m = (u > lo[0]) & (u < hi[0]) & (v > lo[1]) & (v < hi[1])
            d, w = np.full(len(P), 1.0), np.zeros(len(P), bool)
            d[m], w[m] = line_sdf(u[m], v[m], line)
            return d, w

        for off in (at - w / 2, at + w / 2):
            c = self.centroids()
            d, within = sd(c)
            only = where(c) & within & (np.abs(d) < 0.06) & np.isin(self.label, ids)
            fn = lambda P, off=off: sd(P)[0] - off
            self.split(fn(self.V), fn, only)
        c = self.centroids()
        d, within = sd(c)
        self.label[where(c) & within & (np.abs(d - at) < w / 2) & np.isin(self.label, ids)] = self.id(name)

    def is_(self, *names):
        return np.isin(self.label, [self.id(n) for n in names])

    def inset(self, names, move, wall, back=None):
        """Pushes the region of `names` by move(V, N) -> dV, and joins it to its surroundings by walls labelled `wall`.
        Returns wall triangles as a loose patch (V, F, N)."""
        m = self.is_(*names)
        R = self.F[m]
        edges = {}
        for a, b in np.concatenate([R[:, [0, 1]], R[:, [1, 2]], R[:, [2, 0]]]).tolist():
            if (b, a) in edges:
                del edges[(b, a)]
            else:
                edges[(a, b)] = 1
        vid = np.unique(R)
        N = self.normals(self.V[vid])
        if self.O is None:
            self.O = self.V.copy()
        newp = self.V[vid] + move(self.V[vid], N)
        rm = np.full(len(self.V), -1)
        rm[vid] = np.arange(len(vid)) + len(self.V)
        F = self.F.copy()
        F[m] = rm[R]
        quads = []
        for a, b in edges:
            if self.V[a][0] < 1e-6 and self.V[b][0] < 1e-6:
                continue
            quads.append((a, b, rm[b], rm[a]))
        self.V = np.vstack([self.V, newp])
        self.locked = np.concatenate([self.locked, np.ones(len(newp), bool)])
        self.F = F
        self.O = np.vstack([self.O, self.O[vid]])
        W = Patch(wall)
        W.wall = True
        if quads:
            q = np.array(quads)
            W.add_quads(self.V[q[:, 0]], self.V[q[:, 1]], self.V[q[:, 2]], self.V[q[:, 3]])
        return W


def surface_nets(field, lo, hi, h):
    nx, ny, nz = [int(math.ceil((hi[k] - lo[k]) / h)) + 1 for k in range(3)]
    xs, ys, zs = lo[0] + np.arange(nx) * h, lo[1] + np.arange(ny) * h, lo[2] + np.arange(nz) * h
    f = np.empty((nx, ny, nz), np.float32)
    Y, Z = np.meshgrid(ys, zs, indexing='ij')
    for i, x in enumerate(xs):
        f[i] = field(np.full(Y.size, x), Y.ravel(), Z.ravel()).reshape(Y.shape)
    neg = f < 0
    acc = np.zeros((nx - 1, ny - 1, nz - 1, 3), np.float32)
    cnt = np.zeros((nx - 1, ny - 1, nz - 1), np.int32)
    cr = []
    for ax in range(3):
        sl0 = [slice(None)] * 3
        sl1 = [slice(None)] * 3
        sl0[ax], sl1[ax] = slice(0, -1), slice(1, None)
        a, b = f[tuple(sl0)], f[tuple(sl1)]
        c = neg[tuple(sl0)] != neg[tuple(sl1)]
        I = np.argwhere(c)
        va, vb = a[c], b[c]
        t = va / (va - vb)
        P = I.astype(np.float32)
        P[:, ax] += t
        cr.append((I, va < 0))
        o = [k for k in range(3) if k != ax]
        for d0 in (0, -1):
            for d1 in (0, -1):
                J = I.copy()
                J[:, o[0]] += d0
                J[:, o[1]] += d1
                ok = (J >= 0).all(1) & (J[:, 0] < nx - 1) & (J[:, 1] < ny - 1) & (J[:, 2] < nz - 1)
                np.add.at(acc, tuple(J[ok].T), P[ok])
                np.add.at(cnt, tuple(J[ok].T), 1)
    has = cnt > 0
    ids = np.full(cnt.shape, -1)
    ids[has] = np.arange(has.sum())
    V = acc[has] / cnt[has][:, None] * h + np.array(lo)
    F = []
    for ax, (I, down) in enumerate(cr):
        o1, o2 = (ax + 1) % 3, (ax + 2) % 3
        q = []
        for d1, d2 in ((0, 0), (-1, 0), (-1, -1), (0, -1)):
            J = I.copy()
            J[:, o1] += d1
            J[:, o2] += d2
            q.append(J)
        ok = np.ones(len(I), bool)
        for J in q:
            ok &= (J >= 0).all(1) & (J[:, 0] < nx - 1) & (J[:, 1] < ny - 1) & (J[:, 2] < nz - 1)
        Q = np.stack([ids[tuple(J[ok].T)] for J in q], 1)
        d = down[ok]
        Q[~d] = Q[~d][:, ::-1]
        F.append(Q)
    Q = np.vstack(F)
    d02 = np.linalg.norm(V[Q[:, 0]] - V[Q[:, 2]], axis=1)
    d13 = np.linalg.norm(V[Q[:, 1]] - V[Q[:, 3]], axis=1)
    A = np.where((d02 <= d13)[:, None], Q[:, [0, 1, 2]], Q[:, [1, 2, 3]])
    B = np.where((d02 <= d13)[:, None], Q[:, [0, 2, 3]], Q[:, [1, 3, 0]])
    return V.astype(float), np.vstack([A, B])


# ---- loose pieces -----------------------------------------------------------------------------------------------------------
class Patch:
    """Triangles with a normal at every corner, and texture coordinates."""

    def __init__(self, name, lod=9):
        self.name, self.lod = name, lod
        self.P, self.N, self.UV = [], [], []

    def tris(self, P, N=None, UV=None):
        P = np.asarray(P, float).reshape(-1, 3, 3)
        if N is None:
            n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
            l = np.linalg.norm(n, axis=1)
            ok = l > 1e-10
            P, n, l = P[ok], n[ok], l[ok]
            if UV is not None:
                UV = np.asarray(UV)[ok]
            N = np.repeat((n / l[:, None])[:, None, :], 3, 1)
        self.P.append(P)
        self.N.append(np.asarray(N).reshape(-1, 3, 3))
        self.UV.append(np.zeros((len(P), 3, 2)) if UV is None else np.asarray(UV, float).reshape(-1, 3, 2))
        return self

    def add_quads(self, a, b, c, d):
        a, b, c, d = (np.asarray(q, float).reshape(-1, 3) for q in (a, b, c, d))
        self.tris(np.stack([a, b, c], 1))
        self.tris(np.stack([a, c, d], 1))
        return self

    def grid(self, G, closed_u=False, closed_v=False, flip=False, smooth=True, uv=None):
        """A smooth surface through a grid of points G[i, j]."""
        G = np.asarray(G, float)
        du = np.gradient(G, axis=0) if not closed_u else np.roll(G, -1, 0) - np.roll(G, 1, 0)
        dv = np.gradient(G, axis=1) if not closed_v else np.roll(G, -1, 1) - np.roll(G, 1, 1)
        N = np.cross(du, dv)
        l = np.linalg.norm(N, axis=2)
        N = N / np.maximum(l, 1e-12)[..., None]
        if flip:
            N = -N
        nu, nv = G.shape[:2]
        iu = np.arange(nu if closed_u else nu - 1)
        iv = np.arange(nv if closed_v else nv - 1)
        I, J = [q.ravel() for q in np.meshgrid(iu, iv, indexing='ij')]
        I1, J1 = (I + 1) % nu, (J + 1) % nv
        q = [(I, J), (I1, J), (I1, J1), (I, J1)]
        if flip:
            q = q[::-1]
        for t in ((0, 1, 2), (0, 2, 3)):
            P = np.stack([G[q[k]] for k in t], 1)
            NN = np.stack([N[q[k]] for k in t], 1)
            n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
            ok = np.linalg.norm(n, axis=1) > 1e-10
            U = None if uv is None else np.stack([uv[q[k]] for k in t], 1)[ok]
            self.tris(P[ok], NN[ok] if smooth else None, U)
        return self

    def box(self, lo, hi, bevel=0.0, m=None):
        lo, hi = np.array(lo, float), np.array(hi, float)
        c, s = (lo + hi) / 2, (hi - lo) / 2
        b = min(bevel, *(s * 0.95))
        if b <= 0:
            for ax in range(3):
                for sg in (-1, 1):
                    u, v = (ax + 1) % 3, (ax + 2) % 3
                    q = []
                    for a, d in ((-1, -1), (1, -1), (1, 1), (-1, 1)) if sg > 0 else ((-1, -1), (-1, 1), (1, 1), (1, -1)):
                        p = np.zeros(3)
                        p[ax], p[u], p[v] = sg * s[ax], a * s[u], d * s[v]
                        q.append(p + c)
                    q = np.array(q) if m is None else xf(m, np.array(q))
                    self.add_quads(*q)
            return self
        # Bevelled: a smooth superquadric-like shell of 3 bands a side.
        n = 4
        vals = [-1, -1, 1, 1]
        offs = [0, 1, 1, 0]
        for ax in range(3):
            for sg in (-1, 1):
                u, v = (ax + 1) % 3, (ax + 2) % 3
                G = np.zeros((n, n, 3))
                NN = np.zeros((n, n, 3))
                for i in range(n):
                    for j in range(n):
                        p = np.zeros(3)
                        p[u] = vals[i] * (s[u] - (b if offs[i] else 0))
                        p[v] = vals[j] * (s[v] - (b if offs[j] else 0))
                        nn = np.zeros(3)
                        nn[ax] = sg
                        e = 0
                        if not offs[i]:
                            nn[u] = vals[i]
                            e += 1
                        if not offs[j]:
                            nn[v] = vals[j]
                            e += 1
                        nn /= np.linalg.norm(nn)
                        core = np.zeros(3)
                        core[ax], core[u], core[v] = sg * (s[ax] - b), vals[i] * (s[u] - b), vals[j] * (s[v] - b)
                        G[i, j] = core + nn * b + c
                        NN[i, j] = nn
                if m is not None:
                    G, NN = xf(m, G), rot(m, NN)
                for i in range(n - 1):
                    for j in range(n - 1):
                        q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                        if sg < 0:
                            q = q[::-1]
                        for t in ((0, 1, 2), (0, 2, 3)):
                            P = np.array([G[q[k]] for k in t])
                            if np.linalg.norm(np.cross(P[1] - P[0], P[2] - P[0])) > 1e-10:
                                self.tris(P, np.array([NN[q[k]] for k in t]))
        return self

    def tube(self, path, r, n=8, cap=True, closed=False):
        path = np.asarray(path, float)
        m = len(path)
        r = np.broadcast_to(np.asarray(r, float), (m,))
        t = np.gradient(path, axis=0) if not closed else np.roll(path, -1, 0) - np.roll(path, 1, 0)
        t /= np.maximum(np.linalg.norm(t, axis=1), 1e-9)[:, None]
        ref = np.array([0, 1, 0.0]) if abs(t[:, 1]).max() < 0.9 else np.array([1.0, 0, 0]) if abs(t[:, 0]).max() < 0.9 else np.array([0, 0, 1.0])
        a = np.cross(t, ref)
        a /= np.maximum(np.linalg.norm(a, axis=1), 1e-9)[:, None]
        b = np.cross(t, a)
        th = np.arange(n) * 2 * math.pi / n
        G = path[:, None] + r[:, None, None] * (np.cos(th)[None, :, None] * a[:, None] + np.sin(th)[None, :, None] * b[:, None])
        self.grid(G, closed_u=closed, closed_v=True, flip=False)
        if cap and not closed:
            for e, f in ((0, True), (m - 1, False)):
                ring = G[e]
                for i in range(n):
                    tri = [path[e], ring[i], ring[(i + 1) % n]]
                    self.tris(np.array(tri[::-1] if f else tri)[None])
        return self

    def lathe(self, prof, n, centre, axis=0, sweep=(0, 2 * math.pi), flip=False):
        """Turns a profile [(along the axis, radius)] round an axis through `centre`."""
        prof = np.asarray(prof, float)
        full = abs(sweep[1] - sweep[0] - 2 * math.pi) < 1e-6
        th = sweep[0] + (sweep[1] - sweep[0]) * np.arange(n if full else n + 1) / n
        u, v = (axis + 1) % 3, (axis + 2) % 3
        G = np.zeros((len(prof), len(th), 3))
        G[..., axis] = prof[:, None, 0]
        G[..., u] = prof[:, None, 1] * np.cos(th)[None]
        G[..., v] = prof[:, None, 1] * np.sin(th)[None]
        self.grid(G + np.asarray(centre), closed_v=full, flip=not flip)
        return self

    def disc(self, centre, normal, r, n=16, r0=0.0):
        normal = np.asarray(normal, float) / np.linalg.norm(normal)
        a = np.cross(normal, [0, 1, 0] if abs(normal[1]) < 0.9 else [1, 0, 0])
        a /= np.linalg.norm(a)
        b = np.cross(normal, a)
        th = np.arange(n + 1) * 2 * math.pi / n
        ring = np.cos(th)[:, None] * a + np.sin(th)[:, None] * b
        G = np.stack([np.asarray(centre) + ring * r0, np.asarray(centre) + ring * r])
        P = Patch('')
        P.grid(G)
        T = np.concatenate(P.P)
        n0 = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
        bad = (n0 @ normal) < 0
        T[bad] = T[bad][:, ::-1]
        self.tris(T, np.broadcast_to(normal, T.shape))
        return self

    def arrays(self):
        if not self.P:
            return np.zeros((0, 3, 3)), np.zeros((0, 3, 3)), np.zeros((0, 3, 2))
        return np.concatenate(self.P), np.concatenate(self.N), np.concatenate(self.UV)

    def mirrored(self):
        P, N, U = self.arrays()
        q = Patch(self.name, self.lod)
        s = np.array([-1, 1, 1.0])
        q.P, q.N, q.UV = [P[:, ::-1] * s], [N[:, ::-1] * s], [U[:, ::-1]]
        return q


def xf(m, p):
    return p @ np.asarray(m)[:3, :3].T + np.asarray(m)[:3, 3]


def rot(m, n):
    return n @ np.asarray(m)[:3, :3].T


def mat(t=(0, 0, 0), rx=0.0, ry=0.0, rz=0.0):
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    M = np.eye(4)
    M[:3, :3] = Y @ X @ Z
    M[:3, 3] = t
    return M


def glyphs(text, size, curve=2):
    """Flat letters `size` high, their middle at x = 0 and their foot at y = 0: (points, triangles)."""
    c = bpy.data.curves.new('t', 'FONT')
    c.body, c.size, c.resolution_u, c.space_character = text, size / 0.70, curve, 1.12
    o = bpy.data.objects.new('t', c)
    bpy.context.collection.objects.link(o)
    m = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    m.calc_loop_triangles()
    V = np.array([v.co[:2] for v in m.vertices])
    T = np.array([t.vertices[:] for t in m.loop_triangles])
    V[:, 0] -= (V[:, 0].min() + V[:, 0].max()) / 2
    bpy.data.objects.remove(o)
    return V, T
