"""What shows through a car's windows: seats, dashboard, door cards, floor and shelf, kept inside the body's own skin."""
import math
import numpy as np
from carkit import Patch, mat, xf, rot

RECLINE = 0.36


def cushion(p, w, h, d, m, n=2.6, nu=9, nv=14):
    """A padded block w x h x d (a squared egg) placed by m."""
    sg = lambda t: math.copysign(abs(t) ** (2 / n), t)
    G = np.zeros((nu, nv, 3))
    for i, u in enumerate(np.linspace(0.03, math.pi - 0.03, nu)):
        for j in range(nv):
            v = 2 * math.pi * j / nv
            G[i, j] = [sg(math.sin(u)) * sg(math.cos(v)) * w / 2, sg(math.cos(u)) * h / 2, sg(math.sin(u)) * sg(math.sin(v)) * d / 2]
    q = Patch('')
    q.grid(G, closed_v=True)
    P, N, _ = q.arrays()
    if ((P.mean(1)) * N.mean(1)).sum(1).mean() < 0:
        P, N = P[:, ::-1], -N[:, ::-1]
    p.tris(xf(m, P), rot(m, N))


def inside(c, P, gap=0.035, sink=0.0):
    """Points moved towards the middle of the car until they lie `gap` within its skin, first down by up to `sink` (under a bonnet)."""
    P = P.copy()
    y0 = P[:, 1].copy()
    for _ in range(10 if sink else 0):
        f = c(P[:, 0], P[:, 1], P[:, 2])
        P[:, 1] = np.maximum(P[:, 1] - np.maximum(f + gap, 0) * 1.05, y0 - sink)
    for _ in range(14):
        f = c(P[:, 0], P[:, 1], P[:, 2])
        out = f > -gap
        if not out.any():
            break
        P[out, 0] *= 1 - np.clip((f[out] + gap) * 1.1 / np.maximum(np.abs(P[out, 0]), 0.05), 0.004, 0.5)
    return P


def interior(c):
    """Pieces for the left half (mirrored). Rows sit where the game seats people: c.rows, m ahead of the middle."""
    belt = c.belt
    floor = max(belt - 0.62, c.BOTTOM + 0.05)
    hw = c.cab_half or c.WIDTH / 2
    side = c.seat_x * c.WIDTH / 2
    out = []
    cloth, dash = Patch('cloth', 1), Patch('dash', 1)
    front, rear = c.rows
    for k, z in enumerate(q for q in c.rows if q is not None):
        bench = k == 1
        # The seat's back starts behind the hips and leans with the rider.
        lean = RECLINE
        foot = z - 0.13
        h = 0.62
        width = 0.50 if not bench else 0.66
        x = side if not bench else width / 2 - 0.01
        y0 = belt - 0.46
        m = mat((x, y0, foot), -lean)
        up = lambda t, back=0.0: mat((x, y0 + t * math.cos(lean) - back * math.sin(lean), foot - t * math.sin(lean) - back * math.cos(lean)), -lean)
        cushion(cloth, width, h, 0.15, up(h / 2, 0.05))
        if not bench:
            for s in (-1, 1):
                b = up(h * 0.42, 0.0)
                b[0, 3] += s * (width / 2 - 0.045)
                cushion(cloth, 0.085, h * 0.72, 0.17, b, nu=7, nv=10)
        # (A back seat's headrests are low ones: a tall rider's head leans back over them, under the rear window.)
        rest = up(h + (0.02 if bench else c.REST), 0.075)
        if bench:
            rest[0, 3] = side
        cushion(cloth, 0.27, 0.12 if bench else 0.17, 0.10, rest, nu=7, nv=12)
        for s in (-1, 1):
            q = up(h - 0.01, 0.075)
            q[0, 3] = rest[0, 3]
            dash.tube([xf(q, np.array([s * 0.05, 0, 0])), xf(q, np.array([s * 0.05, 0.05, 0]))], 0.006, 5, cap=False)
        cushion(cloth, width, 0.16, 0.52, mat((x, y0 - 0.02, z + 0.12), -0.12), nu=7, nv=14)
    # The dashboard: a swept top from the windscreen's foot to a rounded edge over the instruments.
    zf, zb = c.dash
    xs = np.linspace(0, hw, 9)
    prof = [(zf, belt - 0.03), (zb + 0.12, belt + 0.035), (zb + 0.05, belt + 0.03), (zb, belt - 0.01), (zb + 0.015, belt - 0.10), (zb + 0.09, belt - 0.22), (zb + 0.15, floor)]
    G = np.array([[[x, y, z] for z, y in prof] for x in xs])
    G = inside(c, G.reshape(-1, 3), sink=0.14).reshape(G.shape)
    dash.grid(G, flip=True)
    # The cowl over the driver's instruments, a centre screen and the console between the seats.
    cushion(dash, 0.40, 0.09, 0.22, mat((side, belt + 0.035, zb + 0.10)), nu=7, nv=12)
    con = Patch('dash', 1)
    if side:
        con.box((-0.11, floor, front - 0.45), (0.11, belt - 0.33, zb + 0.10), 0.02)
    con.box((-0.13, belt - 0.02, zb + 0.005), (0.13, belt + 0.10, zb + 0.03), 0.008)
    con.whole = True
    # Door cards: the skin's own shape, set in 6 cm, with an armrest.
    # (In a piece for each door, a hair apart: the game swings the doors open with their cards.)
    zr = (rear if rear is not None else front) - 0.55
    ys = np.array([floor, floor + (belt - 0.30 - floor) * 0.33, floor + (belt - 0.30 - floor) * 0.67, belt - 0.30, belt - 0.27, belt - 0.2, belt - 0.04, belt + 0.012])
    # (Close-set low down too, and the floor well in from the sills: a dented door must not meet them.)
    ins = np.array([0.10, 0.10, 0.09, 0.075, 0.13, 0.085, 0.07, 0.075])
    edges = [zr, *sorted(z for z in (float(np.mean([p[0] for p in d])) for d in c.hinges or c.doors[:c.hinged]) if zr + 0.1 < z < zf - 0.15), zf - 0.05]
    card = Patch('dash', 1)
    for z0, z1 in zip(edges, edges[1:]):
        zs = np.linspace(z0 + 0.002, z1 - 0.002, max(2, round((z1 - z0) / 0.2) + 1))
        G = np.zeros((len(zs), len(ys), 3))
        for i, z in enumerate(zs):
            for j, y in enumerate(ys):
                if z > zb and c.cabin:
                    y = min(y, float(c.top(z)) - 0.09)  # under the bonnet's edge, ahead of the door
                p = c.side_pt(z, y)
                G[i, j] = [max(0.2, (p[0] if p is not None else 0.7) - ins[j]), y, z]
        q = Patch('')
        q.grid(G)
        P, N, _ = q.arrays()
        flip = N[..., 0].mean() > 0
        card.tris(P[:, ::-1] if flip else P, -N[:, ::-1] if flip else N)
    # The floor, and behind the last row a shelf (or the load floor) up under the rear window.
    pan = Patch('carpet', 1)
    pan.add_quads(*[np.array(q) for q in ([0, floor, zr - 0.3], [0, floor, zf], [hw - 0.22, floor, zf], [hw - 0.22, floor, zr - 0.3])])
    if c.shelf:
        z0, z1 = c.shelf
        G = np.array([[[x, y, z] for z, y in ((z0, belt - 0.02), (z1, belt - 0.02), (z1 + 0.02, floor))] for x in np.linspace(0, hw, 7)])
        G = inside(c, G.reshape(-1, 3), 0.03).reshape(G.shape)
        q = Patch('')
        q.grid(G)
        P, N, _ = q.arrays()
        flip = N[..., 1].mean() < 0
        pan.tris(P[:, ::-1] if flip else P, -N[:, ::-1] if flip else N)
    for p in (cloth, dash):
        P, N, U = p.arrays()
        P = inside(c, P.reshape(-1, 3), sink=0.14 if p is dash else 0.0).reshape(P.shape)
        P[..., 1] = np.maximum(P[..., 1], floor)
        p.P = [P]
    return [cloth, dash, con, card, pan]
