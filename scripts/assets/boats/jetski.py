"""The Otter: a 3.1 m sit-astride jet ski. Its deck, bonnet, footwells, two-up seat and bars. Seats, bars, lamps and waterline
are where render/boatModels.ts has them. No maker's shape."""
import math

import numpy as np

from boatkit import Boat, Curve, Hull, Part, Slab, Solid, letters, mat, middle, poly_sdf, rounded, side, smooth_line, step01
from decks import rub, share, skin


def build():
    b = Boat()
    h = Hull(3.1, 1.14, 0.28, (0.34, 0.52), math.radians(20), chine=0.86, transom=0.96, full=(2.6, 0.72), stem=0.42, rise=(0.45, 2.2, 0.42), rail=0.02, shoulder=0.45)
    skin(b, h, [('black', 0, 0.45, 3), ('white', 0.45, 1, 4)], bottom='black', stern=('black', 0), n=34)
    # The deck's edge turns in to the footwells, their floors with grip; a swim step across the stern.
    L = h.L / 2
    zs = np.concatenate([np.linspace(-L, 0.55, 14), h.stations(0.62, L, 12)])
    well = Curve([(-L, 0.30), (-1.2, 0.30), (0.45, 0.30), (0.75, 0.36), (0.95, 0.47), (L, 0.52)], 0.05)
    G, F = [], []
    for z in zs:
        sx, sy = float(h.sx(z)), float(h.sy(z))
        fl = 0.235 if z < 0.5 else 0.235 + (sy + 0.02 - 0.235) * float(step01(z, 0.5, 0.85))
        w = lambda q: max(0.0, sx - q * min(1, sx / 0.3))
        G.append([(w(-0.004), sy - 0.03, z), (w(0.006), sy - 0.005, z), (w(0.03), sy + 0.004, z), (w(0.07), sy, z), (w(0.095), (sy * 2 + fl) / 3, z), (w(0.115), fl + 0.01, z), (w(0.13), fl, z)])
        F.append([(w(0.13) * q, fl, z) for q in (1, 0.8, 0.6, 0.4, 0.2, 0)])
    b.add(Part('white').grid(np.array(G), flip=True))
    lip = Part('black')
    lip.box((-0.02, 0.20, -L + 0.002), (float(h.sx(-L)) - 0.05, float(h.sy(-L)) + 0.002, -L + 0.022), 0.006)
    b.add(lip)
    n = int(np.searchsorted(zs, 0.52))
    b.add(middle(Part('hypalon').grid(np.array(F)[:n + 1], flip=True)), middle(Part('white').grid(np.array(F)[n:], flip=True)))
    # The body from the seat's base forward over the engine to the nose.
    W = Curve([(-1.50, 0.17), (-1.2, 0.20), (-0.5, 0.185), (0.05, 0.20), (0.45, 0.31), (0.85, 0.37), (1.15, 0.29), (1.40, 0.12), (1.50, 0.05)], 0.06)
    flare = lambda y: 1 + 0.35 * np.clip((0.50 - y) / 0.30, 0, 1) ** 1.5
    body = Slab([(-1.44, 0.20, 0.03), (-1.40, 0.50, 0.05), (-0.95, 0.585, 0.15), (-0.10, 0.56, 0.18), (0.18, 0.70, 0.12), (0.34, 0.93, 0.05), (0.50, 0.94, 0.05), (0.86, 0.77, 0.25), (1.30, 0.58, 0.12), (1.47, 0.47, 0.03), (1.38, 0.36, 0.05), (0.9, 0.20, 0.05)], lambda z, y: np.minimum(W(z) * flare(y) * (1 - 0.35 * np.clip((y - 0.62) / 0.35, 0, 1)), np.maximum(h.sx(z) * (0.55 + 0.55 * np.clip((y - 0.25) / 0.3, 0, 1)) - 0.05, 0.02)), 0.11, p=2.5, blur=0.02, step=0.012)
    s = Solid(body, (0, 0.16, -1.50), (0.56, 0.99, 1.52), 0.0125, 'paint')
    out = lambda P: P[:, 0] > 0.03
    # Black along its foot and under the bars, a white slash down the flank, a vent.
    s.region_fn('black', lambda P: P[:, 1] - (0.33 + 0.12 * step01(P[:, 2], 0.3, 1.2) - 0.02 * step01(P[:, 2], -0.4, -1.2)), lambda P: P[:, 0] > -1, ('paint',))
    s.region('white', side, rounded([(-1.1, 0.44, 0.01), (-0.1, 0.43, 0.03), (0.62, 0.62, 0.05), (1.12, 0.57, 0.01), (0.66, 0.68, 0.04), (-0.1, 0.475, 0.03)]), out, ('paint',))
    s.region('gap', side, rounded([(0.30, 0.53, 0.015), (0.56, 0.60, 0.015), (0.52, 0.535, 0.015), (0.34, 0.47, 0.015)]), out, ('paint', 'white', 'black'))
    s.stroke(side, np.array([(0.14, 0.64), (0.30, 0.44), (0.9, 0.52), (1.4, 0.50)]), 0.007, out, over=('paint', 'white', 'black'))
    s.region_fn('black', lambda P: poly_sdf(P[:, 2], P[:, 1], rounded([(0.20, 0.72, 0.02), (0.34, 0.99, 0.02), (0.60, 0.99, 0.02), (0.56, 0.86, 0.03)])), lambda P: P[:, 0] > -1, ('paint',))
    b.add(s)
    # The seat: a stepped saddle for two.
    S = Curve([(-1.34, 0.15), (-1.1, 0.19), (-0.6, 0.185), (-0.2, 0.155), (0.12, 0.115), (0.24, 0.09)], 0.05)
    seat = Slab([(-1.36, 0.60, 0.03), (-1.33, 0.755, 0.04), (-1.05, 0.765, 0.15), (-0.70, 0.735, 0.08), (-0.58, 0.685, 0.08), (-0.20, 0.675, 0.25), (0.10, 0.725, 0.12), (0.27, 0.79, 0.04), (0.24, 0.64, 0.05), (-0.2, 0.52, 0.1), (-1.0, 0.54, 0.05)], lambda z, y: S(z) * (1 + 0.15 * np.clip((0.68 - y) / 0.15, 0, 1)), 0.065, p=2.3, blur=0.012, step=0.01)
    s = Solid(seat, (0, 0.50, -1.42), (0.27, 0.82, 0.32), 0.0105, 'leather')
    s.stroke(side, np.array([(-1.30, 0.66), (-0.62, 0.635), (-0.15, 0.62), (0.22, 0.71)]), 0.007, lambda P: P[:, 0] > 0.05, over=('leather',))
    b.add(s)
    # The bars on their mast, grips, mirrors, a screen of gauges, a grab rail, a boarding step, the jet's nozzle.
    k = Part('black')
    k.hose([(-0.01, 1.005, 0.30), (0.10, 1.005, 0.30), (0.20, 1.035, 0.26), (0.36, 1.03, 0.16)], 0.014, 8, 0.05)
    k.oval([(0.235, 1.036, 0.240), (0.365, 1.030, 0.155)], 0.0195, 0.0195, 10)
    k.box((-0.01, 0.93, 0.27), (0.075, 1.03, 0.37), 0.02)
    k.hose([(0.24, 0.80, 0.66), (0.33, 0.87, 0.62), (0.37, 0.90, 0.60)], 0.013, 7, 0.04)
    k.oval([(0.30, 0.905, 0.60), (0.46, 0.905, 0.57)], 0.042, 0.022, 12, 3)
    b.add(k)
    m = Part('chrome')
    m.box((0.315, 0.872, 0.560), (0.445, 0.938, 0.566), 0.002, mat())
    b.add(m)
    d = Part('window')
    d.whole = True
    d.put(Part('').box((-0.085, -0.004, -0.055), (0.085, 0.01, 0.055), 0.004), mat((0, 0.955, 0.46), rx=-0.55))
    b.add(d)
    g = Part('black')
    g.hose([(0.155, 0.61, -1.28), (0.17, 0.66, -1.40), (0.13, 0.68, -1.47), (-0.01, 0.68, -1.47)], 0.014, 7, 0.05)
    b.add(g)
    j = Part('steel')
    j.whole = True
    j.lathe([(-1.66, 0.045), (-1.66, 0.058), (-1.54, 0.078), (-1.50, 0.078)], 14, (0, -0.06, 0), 2)
    j.hose([(-0.20, 0.10, -1.54), (-0.20, -0.20, -1.60), (0.20, -0.20, -1.60), (0.20, 0.10, -1.54)], 0.011, 6, 0.05)
    b.add(j)
    rub(b, h, 'black', None, (0.022, 0.026), 0.035)
    for sg in (1, -1):
        def on(x, y, sg=sg):
            z = (0.55 - x) if sg > 0 else (-0.02 + x)
            H = float(h.sy(z)) - h.rail - float(h.chine(z)[1])
            px, py = h.side(z, 0.56 + y / H)
            return sg * (float(px) + 0.004), float(py), z
        b.add(letters('black', 'OTTER', 0.115, on))
    b.line = [(z, h.half(z, 0.0)) for z in np.linspace(-h.L / 2, h.L / 2, 21)]
    b.hull = h
    return b
