"""The Loon: a 4.2 m clinker rowing boat in varnished wood with a painted top strake, three thwarts, floorboards, ribs and
knees. Its oars are drawn by render/boatModels.ts, which swings them. Seats, rowlocks and waterline are where it has them."""
import math

import numpy as np

from boatkit import Boat, Hull, Part, letters, middle, step01

STRAKES = 6


def build():
    b = Boat()
    h = Hull(4.2, 1.46, 0.17, (0.44, 0.66), math.radians(9), chine=0.66, transom=0.74, shoulder=0.50, full=(2.0, 0.78), stem=0.52, rise=(0.40, 2.0, 0.40), run=(0.25, 1.0, 2.0, 0.85), rail=0.0)
    L = h.L / 2
    zs = h.stations(-L, L - 0.02, 34)

    def point(z, v, off=0.0):
        """The skin from the keel (v 0) round the bilge to the gunwale (1), `off` metres further out."""
        cx, cy = (float(c) for c in h.chine(z))
        sx, sy, k = float(h.sx(z)), float(h.sy(z)), float(h.keel(z))
        # A soft bilge: a curve from the keel by way of the chine to the gunwale.
        t = np.asarray(v, float)
        bx, by = cx * 1.28, k + (cy - k) * 0.35
        x = 3 * t * (1 - t) ** 2 * bx * 0.72 + 3 * t * t * (1 - t) * max(cx * 1.22, sx * 0.98) + t ** 3 * sx
        y = (1 - t) ** 3 * k + 3 * t * (1 - t) ** 2 * by + 3 * t * t * (1 - t) * (cy + 0.25 * (sy - cy)) + t ** 3 * sy
        if off:
            n = np.stack([np.gradient(y), -np.gradient(x)], -1)
            n /= np.maximum(np.linalg.norm(n, axis=-1), 1e-9)[..., None]
            x, y = x + n[..., 0] * off, y + n[..., 1] * off
        return np.maximum(x, 0.004 if off >= 0 else 0.0), y
    # Planks that lap: each strake's lower edge stands out over the one below.
    fine = np.linspace(0, 1, 61)
    for i in range(STRAKES):
        v0, v1 = i / STRAKES, (i + 1) / STRAKES
        row = []
        for z in zs:
            x, y = point(z, fine)
            xo, yo = point(z, fine, 0.011)
            at = lambda v, a, c: (float(np.interp(v, fine, a)), float(np.interp(v, fine, c)))
            e = min(1.0, float(h.sx(z)) / 0.25)
            lo, mi, hi_ = at(v0, x + (xo - x) * e, y + (yo - y) * e), at((v0 + v1) / 2, x + (xo - x) * 0.5 * e, y + (yo - y) * 0.5 * e), at(v1, x, y)
            row.append([(*at(v0, x, y), z), (*lo, z), (*mi, z), (*hi_, z)])
        R = np.array(row)
        name = 'paint' if i == STRAKES - 1 else 'wood'
        b.add(Part(name).grid(R[:, 1:], flip=True), Part(name).grid(R[:, :2], flip=True))
    # Inside: the same skin set in, darker by its shade, ribs on it.
    G = []
    vi = np.linspace(0, 1, 13)
    for z in zs[:-2]:
        x, y = point(z, fine, -0.016)
        G.append([(max(0.0, float(np.interp(v, fine, x))), float(np.interp(v, fine, y)) + (0.016 if v < 0.05 else 0), z) for v in vi])
    b.add(middle(Part('wood').grid(np.array(G))))
    r = Part('teak', 1)
    for z in np.arange(-1.85, 1.75, 0.30):
        x, y = point(z, fine, -0.028)
        P = [(max(0.0, float(np.interp(v, fine, x))), float(np.interp(v, fine, y)) + (0.02 if v < 0.05 else 0), z) for v in np.linspace(0.02, 0.97, 11)]
        r.oval(P, 0.011, 0.014, 6, 4, up=(0, 0, 1))
    b.add(r)
    # The gunwale, a transom with a sculling notch, the stem and the keel.
    g = Part('teak')
    e = [(float(h.sx(z)) + 0.004, float(h.sy(z)) + 0.004, z) for z in h.stations(-L + 0.005, L - 0.03, 40)]
    g.oval(e, 0.024, 0.016, 8, 4)
    e = [(max(0.0, float(h.sx(z)) - 0.045), float(h.sy(z)) - 0.012, z) for z in h.stations(-L + 0.03, L - 0.18, 34)]
    g.oval(e, 0.014, 0.020, 8, 4)
    b.add(g)
    x, y = point(-L, fine)
    t = Part('wood')
    for z, fl in ((-L - 0.004, False), (-L + 0.028, True)):
        t.grid(np.array([[(a * q, c, z) for q in np.linspace(0, 1, 6)] for a, c in zip(x[::3], y[::3])]), flip=fl)
    b.add(middle(t))
    t = Part('teak')
    t.oval([(a, c, -L + 0.012) for a, c in zip(x[30::3], y[30::3])], 0.016, 0.022, 7, 4, up=(0, 0, 1))
    t.box((-0.02, float(h.sy(-L)) - 0.01, -L - 0.008), (float(h.sx(-L)) + 0.008, float(h.sy(-L)) + 0.022, -L + 0.034), 0.008)
    t.box((-0.01, -0.1, -L), (float(h.sx(-L)) * 0.6, 0.02, -L + 0.05), 0.0) if False else None
    b.add(t)
    k = Part('teak')
    k.whole = True
    kz = h.stations(-L, L - 0.01, 30)
    k.oval([(0, float(h.keel(z)) - 0.018, z) for z in kz], 0.019, 0.026, 7, 4)
    k.oval([(0, 0.44, L - 0.06), (0, 0.56, L - 0.01), (0, float(h.sy(L)) + 0.05, L + 0.01)], 0.022, 0.034, 8, 4, up=(0, 0, 1))
    b.add(k)
    # Floorboards over the bilge, clear of the water outside (the game draws the sea right through a boat lower than it),
    # three thwarts on their risers with knees, a stretcher for the feet, rowlocks.
    SOLE = 0.05
    wide = lambda z, y_: float(np.interp(y_, *reversed(point(z, fine, -0.02))))
    zz = [z for z in np.linspace(-L + 0.03, 1.62, 26) if float(h.keel(z)) < SOLE - 0.02]
    b.add(middle(Part('wood').grid(np.array([[(wide(z, SOLE) * q, SOLE, z) for q in (1, 0.66, 0.33, 0)] for z in zz]), flip=True)))
    f = Part('teak')
    for i in range(5):
        x0, x1 = i * 0.105 + 0.006, i * 0.105 + 0.099
        ok = [z for z in zz if wide(z, SOLE) > x1 + 0.01 and z < 1.45]
        if len(ok) > 2:
            f.box((x0, SOLE - 0.002, ok[0]), (x1, SOLE + 0.014, ok[-1]), 0.004)
    b.add(f)
    th = Part('wood')
    for z, w, yt in ((-1.55, 0.19, 0.27), (-0.10, 0.125, 0.285), (1.02, 0.12, 0.33)):
        xe = float(np.interp(yt, *reversed(point(z, fine, -0.02)))) - 0.01
        xa = float(np.interp(yt, *reversed(point(z + w, fine, -0.02)))) - 0.01
        xe = min(xe, xa)
        for a in np.arange(-w, w - 0.02, 0.0 + 2 * w / 2):
            th.box((-0.02, yt - 0.024, z + a + 0.002), (xe, yt, z + a + w - 0.002), 0.006)
        kn = Part('')
    b.add(th)
    kn = Part('teak')
    for z, yt in ((-0.10, 0.285), (1.02, 0.33)):
        xe = float(np.interp(yt, *reversed(point(z, fine, -0.02))))
        xs, ys = float(h.sx(z)), float(h.sy(z))
        kn.oval([(xe - 0.20, yt + 0.004, z), (xe - 0.05, yt + 0.02, z), (xs - 0.045, ys - 0.03, z)], [0.012, 0.016, 0.010], [0.018, 0.022, 0.018], 7, 4, up=(0, 0, 1))
    kn.box((-0.02, SOLE + 0.01, -0.96), (0.34, SOLE + 0.075, -0.90), 0.008)
    b.add(kn)
    rl = Part('satin')
    zr = -0.38
    xr, yr = float(h.sx(zr)) - 0.005, float(h.sy(zr)) + 0.015
    rl.box((xr - 0.022, yr, zr - 0.05), (xr + 0.022, yr + 0.012, zr + 0.05), 0.003)
    rl.rod((xr, yr, zr), (xr, yr + 0.035, zr), 0.009, 7)
    rl.hose([(xr, yr + 0.105, zr + 0.040), (xr, yr + 0.06, zr + 0.038), (xr, yr + 0.033, zr), (xr, yr + 0.06, zr - 0.038), (xr, yr + 0.105, zr - 0.040)], 0.007, 7, 0.02)
    b.add(rl)
    rp = Part('rope', 1)
    rp.whole = True
    for i in range(3):
        rp.tube([((0.13 - 0.02 * i) * math.cos(a), 0.09 + 0.022 * i, 1.36 + (0.13 - 0.02 * i) * math.sin(a)) for a in np.arange(16) * 2 * math.pi / 16], 0.011, 5, closed=True)
    rp.hose([(0.12, 0.11, 1.36), (0.05, 0.3, 1.72), (0, 0.55, L - 0.10)], 0.010, 5, 0.06)
    b.add(rp)
    b.add(letters('white', 'LOON', 0.085, lambda x, y: (0.13 - x, 0.315 + y, -L - 0.010)))
    b.line = [(z, float(np.interp(0.0, point(z, fine)[1], point(z, fine)[0])) if float(h.keel(z)) < 0 else 0.0) for z in np.linspace(-h.L / 2, h.L / 2, 21)]
    b.hull = h
    print('rowlock', round(xr, 3), round(yr + 0.06, 3), zr)
    return b
