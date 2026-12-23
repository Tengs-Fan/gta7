"""What the boats are built from: a planing hull's skin and deck from a few curves, cushions, rails, cleats, letters and
an outboard. Built on the bikes' kit (../bikes/bikekit.py).

Frame: +x the boat's left, +y up from the waterline at rest, +z forward, the hull's middle at z 0, metres. Pieces are the
left half, which the game mirrors, unless they are marked `whole`.
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../bikes'))
from bikekit import Curve, Part, Slab, Solid, bevelled, capsule, front, mat, minus, poly_sdf, rounded, side, smooth_line, step01, union, xf  # noqa: E402,F401

E = 1e-9


class Boat:
    def __init__(self):
        self.items = []

    def add(self, *things):
        for t in things:
            t.group = 'body'
            self.items.append(t)

    def place(self, group):
        return np.eye(4)


def middle(p):
    """The half piece with the normals of its points on the centreline turned into it, so the mirrored half joins smoothly."""
    for P, N in zip(p.P, p.N):
        m = np.abs(P[..., 0]) < 1e-6
        N[m] *= [0, 1, 1]
        N[m] /= np.maximum(np.linalg.norm(N[m], axis=1), E)[:, None]
    return p


class Hull:
    """A vee bottom from the keel to a chine, topsides flared to the sheer towards the bow, a raked stem."""

    def __init__(self, L, beam, draft, sheer, dead, chine=0.84, transom=0.92, shoulder=0.42, full=(2.2, 0.8), keel=(0.50, 2.9), stem=0.9, rise=(0.45, 2.2, 0.62), run=(0.30, 0.90, 2.4, 0.9), rail=0.07):
        self.L, self.hb, self.draft, self.sheer, self.rail = L, beam / 2, draft, sheer, rail
        self.chine_x, self.transom, self.shoulder, self.full = self.hb * chine, transom, shoulder, full
        self.keel_at, self.stem, self.rise, self.run = keel, stem, rise, run
        self.cy0 = -draft + self.chine_x * math.tan(dead)

    def t(self, z):
        return np.clip((np.asarray(z, float) + self.L / 2) / self.L, 0, 1)

    def sx(self, z):
        t = self.t(z)
        u = np.clip((t - self.shoulder) / (1 - self.shoulder), 0, 1)
        aft = 1 - (1 - self.transom) * np.clip(1 - t / self.shoulder, 0, 1) ** 2
        return self.hb * aft * np.maximum(1 - u ** self.full[0], 0) ** self.full[1]

    def sy(self, z):
        return self.sheer[0] + (self.sheer[1] - self.sheer[0]) * self.t(z) ** 2

    def keel(self, z):
        w = np.clip((self.t(z) - self.keel_at[0]) / (1 - self.keel_at[0]), 0, 1)
        return -self.draft + (self.draft + self.stem) * w ** self.keel_at[1]

    def chine(self, z):
        t = self.t(z)
        w = np.clip((t - self.rise[0]) / (1 - self.rise[0]), 0, 1)
        y = self.cy0 + self.rise[2] * w ** self.rise[1]
        a, b, p, q = self.run
        x = self.chine_x * (1 - (1 - self.transom) * np.clip(1 - t / self.shoulder, 0, 1) ** 2) * np.maximum(1 - np.clip((t - a) / (b - a), 0, 1) ** p, 0) ** q
        return x, np.maximum(y, self.keel(z))

    def side(self, z, v):
        """The topsides' point at height share v from the chine (0) to the sheer (1): (x, y)."""
        cx, cy = self.chine(z)
        sx, sy = self.sx(z), self.sy(z) - self.rail
        t = self.t(z)
        k = step01(t, 0.35, 0.8)
        # A bent line: full amidships, hollow under the bow's flare.
        a, b = 0.72 - 0.50 * k, 0.46 + 0.10 * k
        px, py = cx + (sx - cx) * a, cy + (sy - cy) * b
        v = np.asarray(v, float)
        x = (1 - v) ** 2 * cx + 2 * v * (1 - v) * px + v * v * sx
        y = (1 - v) ** 2 * cy + 2 * v * (1 - v) * py + v * v * sy
        return x, y

    def half(self, z, y):
        """The skin's half breadth at height y."""
        v = np.linspace(0, 1, 60)
        x, yy = self.side(z, v)
        cx, cy = self.chine(z)
        if y < cy:
            k = float(self.keel(z))
            return float(cx) * max(0.0, (y - k) / max(float(cy) - k, E))
        return float(np.interp(y, yy, x))

    def stations(self, z0, z1, n, p=1.35):
        s = np.linspace(0, 1, n)
        return z0 + (z1 - z0) * (1 - (1 - s) ** p)

    def band(self, name, z, v0, v1, n=5, lod=9, lift=0.0):
        """The topsides between two height shares (numbers, or functions of z)."""
        f0, f1 = (q if callable(q) else (lambda _, q=q: q) for q in (v0, v1))
        G = []
        for q in z:
            v = np.linspace(f0(q), f1(q), n)
            x, y = self.side(q, v)
            if lift:
                n_ = np.stack([np.gradient(y), -np.gradient(x)], 1)
                n_ /= np.maximum(np.linalg.norm(n_, axis=1), E)[:, None]
                x, y = x + n_[:, 0] * lift, y + n_[:, 1] * lift
            G.append(np.stack([np.maximum(x, 0), y, np.full(n, q)], 1))
        return Part(name, lod).grid(np.array(G), flip=True)

    def bottom(self, name, z, n=5):
        G, R = [], []
        for q in z:
            cx, cy = (float(c) for c in self.chine(q))
            k = float(self.keel(q))
            v = np.linspace(0, 1, n)
            flat = min(0.045, 0.3 * cx)
            x = v * (cx - flat)
            y = k + (cy - k) * (0.12 * np.sin(v * math.pi) + v) * 0.97
            G.append(np.stack([x, y, np.full(n, q)], 1))
            R.append([(cx - flat, y[-1], q), (cx, cy, q)])
        return Part(name).grid(np.array(G), flip=True), Part(name).grid(np.array(R), flip=True)


# ---- upholstery ---------------------------------------------------------------------------------------------------------
def cushion(p, M, w, d, t, nu=15, nv=15, pleats=0, bolster=0.0, crown=0.0, e=5.0, cut=0.010, across=False, under=0.0):
    """A stuffed cushion w by d (half sizes, x and z) and t thick, its face up (+y), its seams `pleats` sunk lines."""
    a = np.linspace(-1, 1, nu * (1 + (pleats > 0)))
    b = np.linspace(-1, 1, nv)
    if across:
        a, b = np.linspace(-1, 1, nu), np.linspace(-1, 1, nv * (1 + (pleats > 0)))
    ease = lambda s: np.sign(s) * (1 - (1 - np.abs(s)) ** 1.7)
    U, V = np.meshgrid(ease(a), ease(b), indexing='ij')
    f = (np.maximum(1 - np.abs(U) ** e, 0) * np.maximum(1 - np.abs(V) ** e, 0)) ** (1 / 2.6)
    y = t * f + bolster * np.abs(U) ** 3 * f + crown * (1 - U ** 2) * (1 - V ** 2)
    if pleats:
        s = (V if across else U) * 0.5 + 0.5
        k = np.abs((s * (pleats + 1)) % 1.0 - 0.5) * 2
        y -= cut * np.maximum(0, 1 - (1 - k) / 0.22) ** 1.5 * f * (s > 0.5 / (pleats + 1)) * (s < 1 - 0.5 / (pleats + 1))
    # (The rim is a rounded square in plan.)
    m = np.maximum((np.abs(U) ** 7 + np.abs(V) ** 7) ** (1 / 7), 1)
    G = np.stack([U / m * w, y - under, V / m * d], 2)
    q = Part('')
    q.grid(G.transpose(1, 0, 2))
    return p.put(q, M)


def shell(p, M, w, h, t, e=4.0, n=20):
    """A moulded shell: a rounded box of half sizes w, h (x and y) and t deep (z), bulging back."""
    R = []
    for z, k in ((0, 0.97), (-0.25, 1.0), (-0.6, 0.98), (-0.85, 0.90), (-0.97, 0.74), (-1.0, 0.45)):
        a = np.arange(n) * 2 * math.pi / n
        c, s = np.cos(a), np.sin(a)
        R.append(np.stack([np.sign(c) * np.abs(c) ** (2 / e) * w * k, np.sign(s) * np.abs(s) ** (2 / e) * h * k, np.full(n, z * t)], 1))
    q = Part('')
    q.loft(np.array(R)[:, ::-1])
    return p.put(q, M)


def rails(b, pts, h, posts, r=0.0125, name='chrome', lean=0.0):
    """A rail h over the points `pts` on posts at the points numbered `posts`, its ends turned down to the deck."""
    p = Part(name)
    P = np.array(pts, float)
    top = P + [0, h, 0]
    p.hose([P[0], P[0] + [0, 0.8 * h, 0.0]] + list(top) , r, 7, 0.09)
    for i in posts:
        p.rod(P[i], top[i], r * 0.9, 6)
        p.turn(P[i] - [0, 0.002, 0], P[i] + [0, 1, 0], [(0, 0), (0, 0.026), (0.010, 0.022), (0.014, 0.0)], 8)
    b.add(p)
    return p


def cleat(p, at, along=(0, 0, 1), s=1.0):
    """A horn cleat."""
    at, u = np.array(at, float), np.array(along, float) / np.linalg.norm(along)
    p.oval([at + [0, 0.036 * s, 0] - u * 0.09 * s, at + [0, 0.038 * s, 0] - u * 0.03 * s, at + [0, 0.038 * s, 0] + u * 0.03 * s, at + [0, 0.036 * s, 0] + u * 0.09 * s], [0.005 * s, 0.010 * s, 0.010 * s, 0.005 * s], [0.004 * s, 0.008 * s, 0.008 * s, 0.004 * s], 8)
    for k in (-1, 1):
        p.rod(at + u * k * 0.024 * s, at + u * k * 0.024 * s + [0, 0.036 * s, 0], 0.009 * s, 7)
    p.oval([at - u * 0.05 * s, at + u * 0.05 * s], 0.014 * s, 0.005, 10, 3)


def letters(name, text, size, place, depth_axis=None):
    """Flat letters `size` high, set along x from 0; `place(x, y)` puts their points on the boat."""
    c = bpy.data.curves.new('t', 'FONT')
    c.body, c.size, c.resolution_u, c.space_character = text, size / 0.70, 2, 1.12
    o = bpy.data.objects.new('t', c)
    bpy.context.collection.objects.link(o)
    m = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    m.calc_loop_triangles()
    V = np.array([v.co[:2] for v in m.vertices]) if len(m.vertices) else np.zeros((0, 2))
    T = np.array([t.vertices[:] for t in m.loop_triangles])
    V[:, 0] -= (V[:, 0].min() + V[:, 0].max()) / 2
    P = np.array([place(x, y) for x, y in V])
    p = Part(name, 0)
    p.whole = True
    p.tris(P[T])
    bpy.data.objects.remove(o)
    return p


# ---- the outboard ---------------------------------------------------------------------------------------------------------
def outboard(b, z0, y0, s, prop, cowl='white', trim='black', text=None):
    """An outboard clamped to a transom at z0, its bracket's top at y0, `s` its size (1: some 150 hp), its propeller at height prop."""
    q = lambda pts: [(z0 + s * z, y0 + s * y, r * s) for z, y, r in pts]
    head = Slab(q([(-0.10, 0.02, 0.03), (-0.05, 0.16, 0.05), (-0.07, 0.42, 0.08), (-0.16, 0.57, 0.08), (-0.38, 0.60, 0.12), (-0.60, 0.50, 0.10), (-0.66, 0.30, 0.10), (-0.60, 0.10, 0.08), (-0.50, 0.00, 0.05)]),
                lambda z, y: s * (0.215 - 0.05 * np.clip(((z0 - z) / s - 0.40) / 0.30, 0, 1) ** 2 - 0.035 * np.clip(((y - y0) / s - 0.35) / 0.25, 0, 1) ** 2), 0.15 * s, p=2.6, blur=0.010 * s, step=0.008)
    m = Solid(head, (0, y0 - 0.05 * s, z0 - 0.72 * s), (0.25 * s, y0 + 0.66 * s, z0 + 0.0), 0.0115 * max(s, 0.7), cowl)
    out = lambda P: P[:, 0] > 0.03 * s
    m.region_fn(trim, lambda P: P[:, 1] - (y0 + s * (0.115 + 0.10 * np.clip((z0 - P[:, 2]) / s - 0.25, 0, 1))), lambda P: P[:, 0] > -1, (cowl,))
    m.region(trim, side, rounded(q([(-0.17, 0.47, 0.02), (-0.44, 0.50, 0.03), (-0.58, 0.40, 0.03), (-0.40, 0.42, 0.03)])), out, (cowl,))
    m.stroke(side, np.array([(z0 - 0.02 * s, y0 + 0.125 * s), (z0 - 0.70 * s, y0 + 0.165 * s)]), 0.008 * s, lambda P: P[:, 0] > -1, over=(trim, cowl))
    b.add(m)
    k = Part(trim)
    # The swivel and its clamps, the steering arm, the leg with its plates, the gearcase, skeg and exhaust hub.
    k.whole = False
    k.box((0.075 * s, y0 - 0.30 * s, z0 - 0.09 * s), (0.105 * s, y0 + 0.03 * s, z0 + 0.012), 0.006 * s)
    k.box((-0.0, y0 - 0.26 * s, z0 - 0.15 * s), (0.075 * s, y0 + 0.0 * s, z0 - 0.02 * s), 0.012 * s)
    b.add(k)
    l = y0 - prop
    # (An aerofoil of a leg: rings from the cowling's foot down to the gearcase.)
    leg = Part(cowl if cowl != 'white' else 'white')
    leg.whole = True
    R = []
    for f, c0, c1, w in ((0.00, -0.12, -0.52, 0.115), (0.10, -0.13, -0.50, 0.085), (0.28, -0.15, -0.44, 0.062), (0.55, -0.17, -0.44, 0.052), (0.78, -0.17, -0.45, 0.046), (0.93, -0.16, -0.46, 0.050), (1.0, -0.15, -0.46, 0.052)):
        y = y0 + 0.03 * s - (l + 0.03 * s) * f
        a = np.arange(18) * 2 * math.pi / 18
        x = np.sin(a)
        z = np.cos(a)
        R.append(np.stack([s * w * x * (1 - 0.35 * np.clip(-z, 0, 1)), np.full(18, y), z0 + s * ((c0 + c1) / 2 + (c0 - c1) / 2 * z)], 1))
    leg.loft(np.array(R)[:, ::-1])
    leg.lathe([(z0 + s * z, s * r) for z, r in ((-0.52, 0.0), (-0.52, 0.050), (-0.45, 0.062), (-0.30, 0.070), (-0.17, 0.062), (-0.07, 0.034), (-0.03, 0.0))], 14, (0, prop, 0), 2)
    fin = np.array([(-0.17, -0.05), (-0.42, -0.05), (-0.45, -0.21), (-0.36, -0.22)])
    for w in (1, -1):
        F = np.array([(w * 0.010 * s, prop + s * y, z0 + s * z) for z, y in fin])
        leg.tris(np.array([F[[0, 1, 2]], F[[0, 2, 3]]])[:, ::w])
    F = np.array([(0.010 * s, prop + s * y, z0 + s * z) for z, y in fin])
    for i in range(4):
        a_, c_ = F[i], F[(i + 1) % 4]
        f = [-1, 1, 1]
        leg.tris(np.array([[a_, a_ * f, c_], [c_, a_ * f, c_ * f]]))
        leg.tris(np.array([[c_, a_ * f, a_], [c_ * f, a_ * f, c_]]))
    b.add(leg)
    pl = Part(trim)
    pl.whole = True
    for y, w, a0, a1 in ((prop + 0.17 * s, 0.13, -0.10, -0.62), (prop + 0.26 * s, 0.10, -0.12, -0.50)):
        out_ = rounded([(z0 + s * a0, 0.0, 0.0), (z0 + s * (a0 - 0.10), s * w, 0.05 * s), (z0 + s * a1, s * w * 0.8, 0.04 * s), (z0 + s * a1, -s * w * 0.8, 0.04 * s), (z0 + s * (a0 - 0.10), -s * w, 0.05 * s)])
        for d in (1, -1):
            c = np.array([0, y + d * 0.006 * s, z0 + s * (a0 + a1) / 2])
            P = np.array([(x, y + d * 0.006 * s, z) for z, x in out_])
            for i in range(len(P)):
                t = np.array([[c, P[i], P[(i + 1) % len(P)]]])
                n = np.cross(t[0, 1] - t[0, 0], t[0, 2] - t[0, 0])
                pl.tris(t if n[1] * d > 0 else t[:, ::-1])
        P = np.array([(x, y, z) for z, x in out_])
        for i in range(len(P)):
            a_, c_ = P[i], P[(i + 1) % len(P)]
            h = np.array([0, 0.006 * s, 0])
            t = np.array([[a_ - h, c_ - h, c_ + h], [a_ - h, c_ + h, a_ + h]])
            n = np.cross(t[0, 1] - t[0, 0], t[0, 2] - t[0, 0])
            o = (a_ + c_) / 2 - [0, y, z0 + s * (a0 + a1) / 2]
            pl.tris(t if n @ o > 0 else t[:, ::-1])
    b.add(pl)
    w = Part('satin')
    w.whole = True
    w.lathe([(z0 - s * 0.66, 0.0), (z0 - s * 0.655, 0.028 * s), (z0 - s * 0.63, 0.046 * s), (z0 - s * 0.52, 0.050 * s)], 12, (0, prop, 0), 2)
    for i in range(3):
        a = 2 * math.pi * i / 3 + 0.4
        G = []
        for r, c, sk, pitch in ((0.045, 0.050, 0.0, 0.95), (0.085, 0.082, 0.02, 0.75), (0.13, 0.092, 0.06, 0.58), (0.165, 0.070, 0.13, 0.48), (0.185, 0.020, 0.24, 0.42)):
            row = []
            for u in np.linspace(-1, 1, 7):
                th = a + sk + u * c * math.cos(pitch) / r * 0.8
                row.append((s * r * math.sin(th), prop + s * r * math.cos(th), z0 - s * 0.585 + s * u * c * math.sin(pitch) - 0.05 * s * sk))
            G.append(row)
        w.grid(np.array(G))
        w.grid(np.array(G)[::-1] + [0, 0, 0.004 * s])
    b.add(w)
    if text:
        for sg in (1, -1):
            f = lambda x, y, sg=sg: (sg * (slab_half(head, y0 + s * 0.27 + y, z0 - s * 0.36 - sg * x) + 0.003), y0 + s * 0.27 + y, z0 - s * 0.36 - sg * x)
            b.add(letters(trim, text, 0.075 * s, f))


def slab_half(field, y, z, top=1.6):
    """A field's half width at (y, z)."""
    a, c = 0.0, top
    for _ in range(30):
        m = (a + c) / 2
        if field(np.array([m]), np.array([y]), np.array([z]))[0] < 0:
            a = m
        else:
            c = m
    return a
