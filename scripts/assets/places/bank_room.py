# The bank's hall, office, counter, corridor and vault: part of rooms.py, which reads it into itself for the kind 'bank'. Its floor stands
# over the pavement (plan 'rise'); every wall comes from the plan's solids. Its vault door and its gate go into meshes of their own.
SLAB, BLACK, COURSES = 10, 11, 12
BRONZE, BRASS, WALNUT, IVORY, STONE = 0x4a3520, 0xb08d4a, 0x6b4a32, 0xe4ddcc, 0xd9d0c0
MGATE, MVAULT, MLOAD = Mesh(), Mesh(), Mesh()  # the gate, x from its left post; the vault's door, from its hinge; one load of money, from its corner

EMPTY = [[]] * 5
def binders(fr, L, zs, seed):
    """Files on the office's shelves: black, navy, green and red backs in runs of one colour, a pale label on each, here and there a gap."""
    r = random.Random(seed)
    for z in zs:
        a = .04
        while a < L - .1:
            tint = r.choice([0x1d2024, 0x1d2024, 0x22324e, 0x27402f, 0x5a2226, 0x8a8478])
            for _ in range(r.randint(3, 8)):
                if a > L - .1: break
                if r.random() > .06:
                    o = .35 - r.uniform(0, .012); box(fr, a, a + .064, .1, o, z + .003, z + .305, PLAIN, tint, .25, 'bu', mesh=MG)
                    quad(fr, [(a + .012, o + .002, z + .17), (a + .052, o + .002, z + .17), (a + .052, o + .002, z + .265), (a + .012, o + .002, z + .265)], (0, 1, 0), PLAIN, 0xe6e0d0, .1, mesh=MG)
                a += .067
def tiles_of(L, n): return [(L * k / n, L * (k + 1) / n) for k in range(n)]
def plane(fr, a0, a1, z0, z1, layer, tint=0xffffff, gloss=0, o=0, step=5.5):
    """A wall in pieces, none longer than `step`, so that each finds its place on the light map."""
    if a1 - a0 < .02 or z1 - z0 < .02: return
    n = math.ceil((a1 - a0) / step)
    for k in range(n): a, b = a0 + (a1 - a0) * k / n, a0 + (a1 - a0) * (k + 1) / n; quad(fr, [(a, o, z0), (b, o, z0), (b, o, z1), (a, o, z1)], (0, 1, 0), layer, tint, gloss)
def floor_(x0, x1, y0, y1, layer, tint=0xffffff, gloss=.7, z=0, step=5.5):
    for i in range(nx := math.ceil((x1 - x0) / step)):
        for j in range(ny := math.ceil((y1 - y0) / step)):
            a, b, c, d = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx, y0 + (y1 - y0) * j / ny, y0 + (y1 - y0) * (j + 1) / ny
            quad(WORLD, [(a, -c, z), (b, -c, z), (b, -d, z), (a, -d, z)], (0, 0, 1), layer, tint, gloss)
def ceiling(x0, x1, y0, y1, z, tint=0xf2ede0, step=5.5, layer=PLASTER):
    for i in range(nx := math.ceil((x1 - x0) / step)):
        for j in range(ny := math.ceil((y1 - y0) / step)):
            a, b, c, d = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx, y0 + (y1 - y0) * j / ny, y0 + (y1 - y0) * (j + 1) / ny
            quad(WORLD, [(a, -d, z), (b, -d, z), (b, -c, z), (a, -c, z)], (0, 0, -1), layer, tint)
def south(x1, y): return Frame(x1, y, 0, 1)      # faces the back; a runs from x1 down
def north(x0, y): return Frame(x0, y, 0, -1)     # faces the street; a runs from x0 up
def east(x, y0): return Frame(x, y0, 1, 0)       # faces +x; a runs from y0 up
def west(x, y1): return Frame(x, y1, -1, 0)      # faces -x; a runs from y1 down

def hall_wall(fr, L, H1=None, z0=0, cornice=True):
    """The hall's wall: black skirting, walnut to the shoulder, travertine over it, a cornice under the ceiling."""
    h = H1 or H
    if z0 < .3: box(fr, 0, L, 0, .03, 0, .22, BLACK, 0xffffff, .6, 'blru')
    plane(fr, 0, L, max(.22, z0), h, COURSES, STONE, .12)
    if cornice: box(fr, 0, L, 0, .1, h - .42, h - .34, PLASTER, IVORY, .05, 'blr'); box(fr, 0, L, 0, .3, h - .2, h, PLASTER, IVORY, .05, 'blrt'); box(fr, 0, L, 0, .18, h - .3, h - .2, PLASTER, IVORY, .05, 'blrt')
def round_column(x, y, r0=.3):
    f = Frame(x, y, 0, -1); box(f, -.36, .36, -.36, .36, 0, .2, BLACK, 0xffffff, .7, 'u'); box(f, -.42, .42, -.42, .42, H - .34, H - .16, PLASTER, IVORY, .05)
    n = 14; m = MG; prof = [(r0 + .06, .2), (r0 + .05, .3), (r0, .36), (r0, 1.9), (r0 - .015, 3.6), (r0 - .035, H - .62), (r0 + .02, H - .58), (r0 + .02, H - .52), (r0 - .02, H - .48), (r0 + .09, H - .34)]
    pts, nr = [], []
    for rad, z in prof:
        for k in range(n): q = 2 * math.pi * k / n; pts.append(f.at(math.sin(q) * rad, math.cos(q) * rad, z)); nr.append(f.dir(math.sin(q), math.cos(q), 0))
    # (Marble round a column: the surface's own layer, its light at the corners.)
    b = len(m.p); m.p += pts; m.n += nr; m.uv += [((k * 2 * math.pi * r0 / n) / TILE[SLAB], z / TILE[SLAB]) for _, z in prof for k in range(n)]; m.t += [lin(0xcfc2ae)] * len(pts); m.m += [(SLAB, .55, 0)] * len(pts)
    m.f += [(b + i * n + k, b + i * n + (k + 1) % n, b + i * n + n + (k + 1) % n, b + i * n + n + k) for i in range(len(prof) - 1) for k in range(n)]
def pendant(x, y, drop=1.7, e=1.0):
    """A bronze ring with a bowl of opal glass."""
    f = Frame(x, y, 0, -1); z = H - drop; lathe(f, 0, 0, z + .5, [(.012, 0), (.012, drop - .5)], BRONZE, seg=5, arc=math.pi); lathe(f, 0, 0, H - .16, [(.12, 0), (.09, .08)], BRONZE, seg=10, arc=math.pi)
    for q in range(3): t = q * 2.094; box(Frame(x, y, math.sin(t), -math.cos(t)), -.01, .01, .02, .36, z + .2, z + .215, PLAIN, BRONZE, .5, 'bu', mesh=MG)
    lathe(f, 0, 0, z + .14, [(.38, 0), (.4, .03), (.38, .06)], BRASS, gloss=.7, seg=20, arc=math.pi); m = MG; n = 18; prof = [(.02, -.1), (.2, -.07), (.32, .02), (.375, .14)]
    pts = [f.at(math.sin(2 * math.pi * k / n) * r, math.cos(2 * math.pi * k / n) * r, z + h) for r, h in prof for k in range(n)]
    m.add(pts, [f.dir(math.sin(2 * math.pi * k / n) * .5, math.cos(2 * math.pi * k / n) * .5, -.8) for _ in prof for k in range(n)], [cell_uv('plain', .5, .5)] * len(pts), lin(0xffedcc), GOODS, .2, .62, [(i * n + k, i * n + (k + 1) % n, i * n + n + (k + 1) % n, i * n + n + k) for i in range(len(prof) - 1) for k in range(n)])
    disc_under(x, y, z - .1, .03); PANELS.append((x, y, z - .13, .55, .55, e, (1, .9, .74))); PANELS.append((x, y, z + .3, .5, .5, e * 9, (1, .92, .8), 'up'))
def spot(x, y, z, e=.5, col=(1, .93, .82)): disc_under(x, y, z - .004, .07); PANELS.append((x, y, z - .02, .2, .2, e * 5, col))
def rope(x0, x1, y):
    n = round((x1 - x0) / 1.6); f = north(x0, y)
    for k in range(n + 1): lathe(f, (x1 - x0) * k / n, 0, 0, [(.16, 0), (.15, .025), (.03, .05), (.024, .9), (.045, .92), (.045, .97), (.001, 1.0)], BRASS, gloss=.85, seg=10, arc=math.pi)
    for k in range(n):
        a0, L = (x1 - x0) * k / n + .03, (x1 - x0) / n - .06; pts, nr = [], []; m = MG; s = 8
        for i in range(s + 1):
            u = i / s; z = .88 - .2 * (1 - (2 * u - 1) ** 2)
            for q in range(5): t = q * 2 * math.pi / 5; pts.append(f.at(a0 + L * u, math.cos(t) * .019, z + math.sin(t) * .019)); nr.append(f.dir(0, math.cos(t), math.sin(t)))
        m.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(0x6e1620), GOODS, .05, 0, [(i * 5 + q, i * 5 + 5 + q, i * 5 + 5 + (q + 1) % 5, i * 5 + (q + 1) % 5) for i in range(s) for q in range(5)])
def plant(x, y, h, turn):
    """The scanned plant in its pot, the pot dark."""
    b = len(MG.p); model('potted_plant_02', x, y, 0, turn, h, 1400, None, 0x46603a, .15)
    for k in range(b, len(MG.p)):
        p = MG.p[k]
        if p[2] < h * .37 and math.hypot(p[0] - x, p[1] - y) < h * .4: MG.t[k] = lin(0x2c2622)
def desk(x0, x1, y0, y1, h=.76, top=WALNUT):
    f = north(x0, y0); L, dp = x1 - x0, y1 - y0; box(f, 0, L, -dp, 0, h - .05, h, LAM, top, .5); [box(f, a, a + .5, -dp + .06, -.06, 0, h - .05, LAM, 0x54392a, .3, 'tu') for a in (.04, L - .54)]; box(f, .5, L - .5, -.14, -.12, .15, h - .05, LAM, 0x54392a, .3)
def monitor(x, y, z, face):
    """A flat screen on its foot, looking along `face`."""
    f = Frame(x, y, math.sin(face), -math.cos(face), z); box(f, -.1, .1, -.08, .08, 0, .015, PLAIN, 0x1a1b1d, .4, 'u', mesh=MG); box(f, -.02, .02, -.02, .0, .015, .16, PLAIN, 0x1a1b1d, .4, 'u', mesh=MG); box(f, -.26, .26, 0, .03, .13, .46, PLAIN, 0x1a1b1d, .4, '', mesh=MG); quad(f, [(-.245, .032, .145), (.245, .032, .145), (.245, .032, .445), (-.245, .032, .445)], (0, 1, 0), cell='screen', emit=.45, gloss=.5)
def chair(x, y, face, tint=0x2a2624):
    f = Frame(x, y, math.sin(face), -math.cos(face)); lathe(f, 0, 0, 0, [(.24, 0), (.22, .05), (.03, .08), (.03, .44)], 0x2a2b2d, gloss=.5, seg=10, arc=math.pi); box(f, -.24, .24, -.24, .24, .43, .52, PLAIN, tint, .3, 'u', mesh=MG); box(f, -.22, .22, -.27, -.2, .56, 1.05, PLAIN, tint, .3, '', mesh=MG); [box(f, a - .02, a + .02, -.2, .14, .66, .69, PLAIN, 0x2a2b2d, .4, '', mesh=MG) for a in (-.27, .27)]
def sofa(fr, L, tint=0x4a2f24):
    box(fr, 0, L, 0, .85, .1, .4, PLAIN, tint, .35, 'bu', mesh=MG); box(fr, 0, L, 0, .2, .4, .85, PLAIN, tint, .35, 'b', mesh=MG); [box(fr, a, a + .16, 0, .85, .1, .6, PLAIN, tint, .35, 'bu', mesh=MG) for a in (0, L - .16)]; n = max(1, round((L - .32) / .7)); [box(fr, .17 + (L - .34) * k / n, .15 + (L - .34) * (k + 1) / n, .2, .84, .4, .5, PLAIN, tint, .45, 'bu', mesh=MG) for k in range(n)]; [box(fr, a, a + .05, .1, .15, 0, .1, PLAIN, 0x1a1512, .3, 'u', mesh=MG) for a in (.05, L - .1)]
def sign(fr, a, z, w, h, cell, o=.05): box(fr, a - w / 2 - .02, a + w / 2 + .02, 0, o, z - h / 2 - .02, z + h / 2 + .02, PLAIN, 0x2a2b2c, .3, 'b', mesh=MG); quad(fr, [(a - w / 2, o + .003, z - h / 2), (a + w / 2, o + .003, z - h / 2), (a + w / 2, o + .003, z + h / 2), (a - w / 2, o + .003, z + h / 2)], (0, 1, 0), cell=cell, emit=.75)
def bundles(x, y, z, cols, rows, high, r, m):
    """Banknotes in straps, stacked."""
    for i in range(cols):
        for j in range(rows):
            for k in range(max(1, high - (r.random() < .3))):
                f = Frame(x + i * .175 + r.uniform(-.004, .004), y + j * .083, 0, -1, z + k * .03); box(f, 0, .165, -.075, 0, 0, .029, GOODS, 0xffffff, .1, 'btu', front='noteEdge', mesh=m, side='noteEdge'); quad(f, [(0, 0, .029), (.165, 0, .029), (.165, -.075, .029), (0, -.075, .029)], (0, 0, 1), cell='note', mesh=m)

def bank():
    s = SOL; r = random.Random(61); G = P['gate']; V = P['vault']; B = P['back']; cx = P['door']['x']; yb = 14.9; ys = 15.4; low = 3.1
    # --- the floor: cream slabs in black bands that lead from the doors to the gate.
    band = 1.45; x0, x1 = cx - band, cx + band; w = .22
    floor_(5.6, x0 - w, .36, ys, SLAB, 0xffffff, .72); floor_(x1 + w, W, .36, yb, SLAB, 0xffffff, .72); floor_(x0, x1, 0, yb, SLAB, 0xfff6e8, .72)
    for x in (x0 - w, x1): floor_(x, x + w, .36, yb, BLACK, 0xffffff, .8)
    floor_(0, 5.6, .36, 6.2, WOOD, 0x9a7a5c, .3); floor_(x0 - w, x0, yb, ys, SLAB, 0xffffff, .6)
    floor_(G['x0'], G['x1'], yb, ys, SLAB, 0xffffff, .72); floor_(13.5, 22.9, ys, 17.7, SLAB, 0xe8e0d4, .6); floor_(13.5, 15.1, 17.7, D, LINO, 0xb8b2a6, .35); floor_(17.2, 24.1, 17.7, D, SLAB, 0xd0ccc4, .6)
    # --- the ceiling: deep beams from column to column, plaster between them.
    ceiling(0, W, .36, ys, H); xs = [9.4, 13.5, 17.6, 23.7]
    for y in (4, 8.4, 12.35): box(WORLD, 5.6, W, -y - .28, -y + .28, H - .34, H, PLASTER, IVORY, .05, 'tlr')
    for x in xs:
        for a, b in ((.36, 3.72), (4.28, 8.12), (8.68, 12.07), (12.63, 14.9)): box(WORLD, x - .28, x + .28, -b, -a, H - .34, H, PLASTER, IVORY, .05, 'tfb')
    # --- walls. The front: stone between the windows, a sill of black marble, bronze round the glass.
    y0 = .36; f = south(W, y0); A = lambda x: W - x; bulk, top = F['bulk'], F['top']; at = 0; dl, dr = cx - 1.95, cx + 1.95
    for a, b in [*P['windows'], (W, W)]:
        for p, q in ([(at, a)] if not (at < cx < a) else [(at, dl), (dr, a)]):
            if q - p > .02: plane(f, A(q), A(p), .22, H, COURSES, STONE, .12); box(f, A(q), A(p), 0, .03, 0, .22, BLACK, 0xffffff, .6, 'blru')
        at = b
    for a, b in P['windows']:
        plane(f, A(b), A(a), 0, bulk, LAM, WALNUT, .4); box(f, A(b) - .04, A(a) + .04, -.3, .06, bulk, bulk + .05, BLACK, 0xffffff, .7, 'b'); plane(f, A(b), A(a), top, H, COURSES, STONE, .12); [quad(f, c, n, COURSES, STONE, .1) for c, n in (([(A(b), 0, bulk), (A(b), -.34, bulk), (A(b), -.34, top), (A(b), 0, top)], (1, 0, 0)), ([(A(a), -.34, bulk), (A(a), 0, bulk), (A(a), 0, top), (A(a), -.34, top)], (-1, 0, 0)))]
        n = max(1, round((b - a) / 1.15)); [box(f, A(a + (b - a) * k / n) - .03, A(a + (b - a) * k / n) + .03, -.2, -.06, bulk + .05, top, PLAIN, BRONZE, .45, 'btu') for k in range(n + 1)]; [box(f, A(b), A(a), -.2, -.07, z, z + .08, PLAIN, BRONZE, .45, 'blr') for z in (top - .95, top - .08)]
    # The doors' bay: a porch of black marble that stands into the hall, glass over the doors.
    p = P['door']; h = p['half']; g = south(W, .74); dt = p['h']
    for a, b in ((dl, cx - h), (cx + h, dr)): plane(g, A(b), A(a), 0, 3.5, BLACK, 0xffffff, .7)
    plane(g, A(cx + h), A(cx - h), dt + .06, 3.5, BLACK, 0xffffff, .7); box(g, A(dr) - .05, A(dl) + .05, -.4, .08, 3.5, 3.66, PLAIN, BRONZE, .5, 'b'); quad(WORLD, [(dl, -.36, 3.66), (dl, -.74, 3.66), (dr, -.74, 3.66), (dr, -.36, 3.66)][::-1], (0, 0, 1), PLAIN, BRONZE, .3)
    for x, n in ((dl, -1), (dr, 1)): fr = west(x, .74) if n < 0 else east(x, .36); plane(fr, 0, .38, 0, 3.5, BLACK, 0xffffff, .7)
    for x, n in ((cx - h, 1), (cx + h, -1)): fr = east(x, 0) if n > 0 else west(x, .74); plane(fr, 0, .74, 0, dt + .06, BLACK, 0xffffff, .5)
    quad(WORLD, [(cx - h, -.74, dt + .06), (cx + h, -.74, dt + .06), (cx + h, 0, dt + .06), (cx - h, 0, dt + .06)], (0, 0, -1), PLAIN, BRONZE, .3); plane(f, A(dr), A(dl), 3.6, H, COURSES, STONE, .12); box(WORLD, cx - 1.2, cx + 1.2, -2.5, -.95, .002, .016, PLAIN, 0x241f1c, 0, 'u'); picture(g, A(cx), 3.12, 2.9, .22, 'bankName', .02, BRONZE, .1)
    # The long walls, the office's, the wall behind the tellers and the one of the gate, with the vault's own beyond it.
    hall_wall(west(W, yb), yb - .36); fo = east(0, .36); plane(fo, 0, 5.84, 0, H, PLASTER, 0xcfc4b0); fb = north(0, 6.2); plane(fb, 0, 5.6, 0, H, LAM, 0x7a573c, .3)
    hall_wall(east(5.6, 6.2), ys - 6.2); fs = north(5.6, ys); L = 18.2 - 5.6; hall_wall(fs, L); ww = west(18.2, ys); plane(ww, 0, .5, 0, H, COURSES, STONE, .12)
    fg = north(18.2, yb); gl, gr = G['x0'] - 18.2, G['x1'] - 18.2; Lg = W - 18.2; plane(fg, 0, gl, 0, H, COURSES, STONE, .12); plane(fg, gr, Lg, 0, H, COURSES, STONE, .12); plane(fg, gl, gr, 2.5, H, COURSES, STONE, .12)
    for a0, a1 in ((0, gl - .22), (gr + .22, Lg)): box(fg, a0, a1, 0, .03, 0, .22, BLACK, 0xffffff, .6, 'blru')
    [box(fg, a, a + .22, -.0, .1, 0, 2.5, BLACK, 0xffffff, .7, 'bu') for a in (gl - .22, gr)]; box(fg, gl - .3, gr + .3, 0, .14, 2.5, 2.78, BLACK, 0xffffff, .7, 'b'); box(fg, 0, Lg, 0, .3, H - .2, H, PLASTER, IVORY, .05, 'bt')
    for x, n in ((G['x0'], 1), (G['x1'], -1)): plane(east(x, yb) if n > 0 else west(x, ys), 0, .5, 0, 2.5, BLACK, 0xffffff, .6)
    quad(WORLD, [(G['x0'], -ys, 2.5), (G['x1'], -ys, 2.5), (G['x1'], -yb, 2.5), (G['x0'], -yb, 2.5)], (0, 0, -1), BLACK, 0xffffff, .5)
    # The name over the tellers, big enough to read from the street.
    picture(fs, 6.4, 3.9, 8.6, .74, 'bankName', .07, BRONZE, .16); PANELS.append((12, ys - .5, 4.75, 7.5, .1, 1.5, (1, .88, .7))); PANELS.append((12, ys - .3, 3.4, 9, .12, 9, (1, .88, .7), 'up'))
    box(fs, 1.6, 11.2, .0, .06, 1.0, 1.06, LAM, WALNUT, .3, 'b'); plane(fs, 0, L - 1.2, .22, 3.2, LAM, WALNUT, .4, .02); box(fs, 0, L - 1.2, 0, .06, 3.2, 3.28, PLAIN, BRASS, .6, 'b'); door(shift(fs, 0, .02), L - .68, .85, 2.1, 0x54392a)
    # --- the counter: black marble with a brass rail, its glass in bronze posts, a lamp and a number to each window.
    c = s['counter']; f = north(c['x0'], c['d0']); L = c['x1'] - c['x0']; dp = c['d1'] - c['d0']; h = c['h']; e = s['counterEnd']
    for a, b in tiles_of(L, 5): plane(f, a, b, .12, h - .06, BLACK, 0xffffff, .75); box(f, a + .1, b - .1, 0, .025, .24, h - .18, LAM, WALNUT, .45, 'b')
    box(f, 0, L, -.05, 0, 0, .12, PLAIN, BRASS, .6, 'btlr'); box(f, -.02, L + .06, -dp - .04, .1, h - .06, h, BLACK, 0xffffff, .85); quad(f, [(L, 0, 0), (L, -dp, 0), (L, -dp, h - .06), (L, 0, h - .06)], (1, 0, 0), BLACK, 0xffffff, .7)
    fi = south(c['x1'], c['d1']); plane(fi, 0, L, 0, h - .06, LAM, 0x8a6a4c, .2); go = .31; box(f, 0, L, -go - .03, -go + .03, 2.28, 2.4, PLAIN, BRONZE, .6)
    xs_ = P['windowsAt']; posts = [c['x0'] + .02] + [(a + b) / 2 for a, b in zip(xs_, xs_[1:])] + [c['x1'] - .02]
    for x in posts: box(f, x - c['x0'] - .03, x - c['x0'] + .03, -go - .03, -go + .03, h, 2.28, PLAIN, BRONZE, .6, 'tu')
    for k, x in enumerate(xs_):
        a = x - c['x0']; l, q = posts[k] - c['x0'] + .03, posts[k + 1] - c['x0'] - .03
        for a0, a1, z0, z1 in ((l, a - .24, h, 2.28), (a + .24, q, h, 2.28), (a - .24, a + .24, h + .2, 2.28)): glass(shift(f, 0, -go), a0, a1, 0, z0, z1)
        box(f, a - .25, a + .25, -go - .012, -go + .012, h + .19, h + .205, PLAIN, BRASS, .7); lathe(shift(f, a, -go + .12), 0, 0, 2.5, [(.1, 0), (.1, .1), (.02, .13)], BRASS, gloss=.7, seg=10, arc=math.pi); box(f, a - .14, a + .14, -go + .03, -go + .05, 2.27, 2.55, PLAIN, BRONZE, .4, '', mesh=MG); quad(f, [(a - .12, -go + .053, 2.33), (a + .12, -go + .053, 2.33), (a + .12, -go + .053, 2.53), (a - .12, -go + .053, 2.53)], (0, 1, 0), cell=f'num{k}', emit=.35)
        # (The alarm: a red button on a steel plate by the teller's right hand; crowd.ts puts it there.)
        lathe(shift(f, a - .36, -dp + .08), 0, 0, h, [(.055, 0), (.055, .012), (.04, .016)], 0xb8bcc0, gloss=.7, seg=12, arc=2 * math.pi); lathe(shift(f, a - .36, -dp + .08), 0, 0, h + .012, [(.032, 0), (.032, .022), (.022, .032), (.001, .034)], 0xd01810, gloss=.6, seg=12, arc=2 * math.pi)
        monitor(x + .5, c['d1'] - .12, h, math.pi); box(f, a - .22, a + .2, -dp + .04, -go - .08, h, h + .1, PLAIN, 0x3a3c3e, .4, 'u'); PANELS.append((x, c['d0'] - .1, 2.9, .3, .2, .9, (1, .9, .74))) if k < 4 else None
    box(north(e['x0'], e['d0']), 0, 1.0, -.7, 0, 0, 2.35, LAM, WALNUT, .35, 'blu'); [chair(q['x'] + .1, q['d'] + .5, 0) for q in P['tellers']]; box(fs, 2, 4.4, .02, .5, 0, 1.0, LAM, 0x54392a, .3, 'bu'); box(fs, 5.4, 6.3, .02, .55, 0, 1.4, METAL, 0x6a6e70, .4, 'bu')
    # --- the hall's furniture: columns, lamps, ropes, the high desk, sofas, the loan desk, machines, plants.
    for k in range(8): q = s[f'column{k}']; round_column((q['x0'] + q['x1']) / 2, (q['d0'] + q['d1']) / 2)
    for x, y in ((7.5, 6.2), (11.45, 6.2), (15.55, 6.2), (cx, 6.2), (25.5, 6.2), (11.45, 10.4), (cx, 10.8), (25.5, 11), (11.45, 2.2), (cx, 2.6)): pendant(x, y, e=1.35)
    q = s['ropeA']; rope(q['x0'], q['x1'], 9.5); q = s['ropeB']; rope(q['x0'], q['x1'], 10.6); q = s['desk']; f = north(q['x0'], q['d0']); box(f, 0, 1.8, -.6, 0, 1.04, 1.1, BLACK, 0xffffff, .8); [box(f, a, a + .3, -.5, -.1, 0, 1.04, LAM, WALNUT, .4, 'tu') for a in (.1, 1.4)]; [box(f, a, a + .21, -.36, -.08, 1.1, 1.104, PLAIN, 0xf0ece0, .1, 'u') for a in (.2, .8, 1.35)]; picture(Frame(13.5, 6.17, 0, -1, 1.1), 0, .2, .5, .22, 'bankLoans', .03, BRONZE); picture(Frame(13.5, 6.23, 0, 1, 1.1), 0, .2, .5, .22, 'bankSave', .03, BRONZE)
    q = s['sofaA']; sofa(west(W, q['d1']), q['d1'] - q['d0']); q = s['sofaB']; sofa(south(q['x1'], q['d0'] - .02), .8); q = s['lowTable']; box(north(q['x0'], q['d0']), 0, .7, -1, 0, .36, .42, BLACK, 0xffffff, .8); box(north(q['x0'], q['d0']), .1, .6, -.9, -.1, 0, .36, PLAIN, BRONZE, .4, 'tu'); [quad(WORLD, [(x, -y, .424), (x + .2, -y, .424), (x + .2, -y + .27, .424), (x, -y + .27, .424)], (0, 0, 1), cell=c_) for x, y, c_ in ((25.1, 3.0, 'mag0'), (25.4, 3.4, 'mag2'))]
    q = s['loanDesk']; f = west(q['x1'], q['d1']); L = q['d1'] - q['d0']; box(f, 0, L, 0, .8, .7, .76, LAM, WALNUT, .5); [box(f, a, a + .45, .1, .7, 0, .7, LAM, 0x54392a, .3, 'tu') for a in (.05, L - .5)]; monitor(25.0, 12.7, .76, math.pi / 2); chair(26.1, 12.3, -math.pi / 2, 0x5a2a1c); chair(24.1, 12.0, math.pi / 2, 0x5a2a1c)
    q = s['machines']; f = west(W, q['d1']); L = q['d1'] - q['d0']; box(f, 0, L, 0, .4, 0, 2.1, LAM, WALNUT, .35, 'bu'); [box(f, a, a + .8, .4, .54, .7, 1.9, METAL, 0x9a9ea0, .5, 'b', front='atm', mesh=MG) for a in (.35, 1.65)]; picture(shift(f, 0, .4), L / 2, 2.32, 2.2, .3, 'bankName', .03, BRONZE, .25)
    fw = west(W, yb); [picture(shift(fw, 0, .02), a, 2.0, 1.1, .48, c_, .03, BRASS) for a, c_ in ((3.6, 'bankLoans'), (9.6, 'bankSave'))]; picture(shift(east(5.6, 6.2), 0, .03), 3.0, 2.1, 1.3, .56, 'bankLoans', .03, BRASS)
    for x, y, hh in ((6.2, .95, 1.5), (18.2, 1.0, 1.5), (23.2, 1.0, 1.5), (26.8, 14.4, 1.4), (6.1, 11.4, 1.2)): plant(x, y, hh + .3, 40 * x)
    # --- the manager's office behind its glass.
    f = east(5.56, 0)
    for a, b in ((.36, 4.3), (5.3, 6.2)):
        n = max(1, round((b - a) / 1.3)); [box(f, a + (b - a) * k / n - .025, a + (b - a) * k / n + .025, -.03, .03, 0, 2.7, PLAIN, BRONZE, .5, 'tu') for k in range(n + 1)]; box(f, a, b, -.03, .03, 0, .1, PLAIN, BRONZE, .5, 'u'); glass(f, a + .02, b - .02, 0, .1, 2.65)
    box(f, .36, 6.2, -.05, .05, 2.65, 2.78, PLAIN, BRONZE, .5); q = s['officeDesk']; desk(q['x0'], q['x1'], q['d0'], q['d1']); monitor(2.1, 3.2, .76, math.pi); chair(2.6, 4.25, 0, 0x5a2a1c); [chair(x, 1.9, math.pi, 0x3a2a22) for x in (2.1, 3.2)]; q = s['officeShelf']; shelves(east(0, q['d0']), 2.2, .4, [.16, .56, .96, 1.36, 1.7], 2, EMPTY, 7, back=LAM, tint=0x6a4a30, frame=0x54392a, tickets=False); shelves(east(0, q['d0'] + 2.2), 2.2, .4, [.16, .56, .96, 1.36, 1.7], 2, EMPTY, 8, back=LAM, tint=0x6a4a30, frame=0x54392a, tickets=False); [binders(east(0, q['d0'] + 2.2 * k), 2.2, [.16, .56, .96, 1.36, 1.7], 7 + k) for k in (0, 1)]; picture(north(0, 6.17), 2.8, 2.0, 1.5, .64, 'bankSave', .03, BRASS); pendant(2.8, 3.2, 2.6, .7)
    # --- behind the gate: the passage, the corridor to the bay, their low ceiling and the signs that show the way out.
    ceiling(13.5, 22.9, ys, 17.7, low, 0xe6e2d8); ceiling(13.5, 15.1, 17.7, D, low, 0xe6e2d8, layer=CEIL); ceiling(17.2, 24.1, 18.2, D, low, 0xb8b6b0)
    vl, vr = V['x'] - V['half'], V['x'] + V['half']; fi = south(22.9, ys); plane(fi, 0, 22.9 - G['x1'], 0, low, COURSES, 0xcfc8ba, .1); plane(fi, 22.9 - G['x0'], 9.4, 0, low, COURSES, 0xcfc8ba, .1); plane(fi, 22.9 - G['x1'], 22.9 - G['x0'], 2.5, low, COURSES, 0xcfc8ba, .1); plane(north(vr + 1.0, 17.7), 0, 22.9 - vr - 1.0, 0, low, COURSES, 0xcfc8ba, .1); plane(west(22.9, 17.7), 0, 2.3, 0, low, COURSES, 0xcfc8ba, .1)
    plane(north(15.1, 17.7), 0, vl - 15.1 - 1.0, 0, low, COURSES, 0xcfc8ba, .1); plane(east(13.5, ys), 0, D - ys, 0, low, PLASTER, 0xc9c2b2); plane(west(15.1, D), 0, D - 17.7, 0, low, PLASTER, 0xc9c2b2);
    fd = north(13.5, D); bl, br = B['x'] - B['half'] - 13.5, B['x'] + B['half'] - 13.5; plane(fd, 0, bl, 0, low, PLASTER, 0xc9c2b2); plane(fd, br, 1.6, 0, low, PLASTER, 0xc9c2b2); plane(fd, bl, br, B['h'], low, PLASTER, 0xc9c2b2); [box(fd, a, a + .07, 0, .04, 0, B['h'] + .07, METAL, 0x6a6e70, .4, 'bu') for a in (bl - .07, br)]; box(fd, bl - .07, br + .07, 0, .04, B['h'], B['h'] + .07, METAL, 0x6a6e70, .4, 'b')
    sign(fd, .8, 2.45, .62, .28, 'exit'); PANELS.append((14.3, D - .3, 2.6, .5, .1, .8, (1, .5, .42))); sign(south(G['x0'], ys), .55, 1.85, .84, .38, 'exitRight'); sign(east(13.5, ys), 1.15, 2.4, .84, .38, 'exitRight'); spot(cx, 16.3, low, .8); spot(17, 16.3, low, .6); spot(14.3, 16.4, low, .5); spot(14.3, 19, low, .5); spot(14.3, 21.6, low, .5); box(east(13.5, 18.4), 0, 1.6, 0, .02, .9, 1.0, PLAIN, 0x7a2a22, .1, 'b'); door(east(13.5, 17.6), 2.6, .85, 2.05)
    # --- the vault: steel round its door, walls of boxes, trolleys of money, a table.
    m = MG; n = 28; R = V['half'] * 1.12; zc = 1.13; fv = north(vl - 1.0, 17.7); wv = V['half'] * 2 + 2.0; c0 = wv / 2
    ring = sorted([2 * math.pi * k / n for k in range(n)] + [math.atan2(sx * c0, sz) % (2 * math.pi) for sx in (-1, 1) for sz in (low - zc, -zc)]); n = len(ring); ring = [(math.sin(q), math.cos(q)) for q in ring]
    def edge(sx, sz):  # from the ring out to the frame's edge
        k = min((c0 / abs(sx)) if abs(sx) > 1e-6 else 99, ((low - zc) if sz > 0 else zc) / abs(sz) if abs(sz) > 1e-6 else 99); return (c0 + sx * k, zc + sz * k)
    def plate(fr, tint, gloss, loops=6):  # the steel round the hole, in rings, so that the light at its corners lies evenly
        pts = [fr.at(c0 + sx * R + (e_[0] - c0 - sx * R) * j / (loops - 1), 0, max(0, zc + sz * R) + (e_[1] - max(0, zc + sz * R)) * j / (loops - 1)) for j in range(loops) for (sx, sz), e_ in ((q, edge(*q)) for q in ring)]
        m.add(pts, [fr.dir(0, 1, 0)] * (loops * n), [cell_uv('plain', .5, .5)] * (loops * n), lin(tint), GOODS, gloss, 0, [(j * n + k, j * n + (k + 1) % n, j * n + n + (k + 1) % n, j * n + n + k) for j in range(loops - 1) for k in range(n)])
    plate(fv, 0x8d9296, .6)
    for o0, o1, tint, gl in ((0, -.35, 0xa4a8aa, .75), (-.35, -.5, 0x74787a, .6)):
        m.add([fv.at(c0 + sx * R * (1 if o0 == 0 or i else .97), o, max(0, zc + sz * R)) for i, o in enumerate((o0, o1)) for sx, sz in ring], [fv.dir(-sx, 0, -sz) for _ in (0, 1) for sx, sz in ring], [cell_uv('plain', .5, .5)] * (2 * n), lin(tint), GOODS, gl, 0, [(k, n + k, n + (k + 1) % n, (k + 1) % n) for k in range(n)])
    for sx, sz in ((math.sin(q), math.cos(q)) for q in (2 * math.pi * k / 16 for k in range(16))): lathe_x(fv.at(c0 + sx * R * 1.1, .0, max(.05, zc + sz * R * 1.1)), .035)
    fk = south(24.1, 18.2); plane(fk, 0, 24.1 - vr - 1, 0, low, METAL, 0x9a9ea2, .3); plane(fk, 24.1 - vl + 1, 6.9, 0, low, METAL, 0x9a9ea2, .3); fk = south(vr + 1.0, 18.2)
    plate(fk, 0x7c8084, .5); sign(fk, c0, 2.6, .84, .38, 'exitRight', .06); plane(north(17.2, D), 0, 6.9, 0, low, METAL, 0x9a9ea2, .3)
    for fr in (east(17.6, 18.2), west(23.7, D)):
        n_ = 9; Lb = (D - 18.2) / n_
        for k in range(n_): quad(fr, [(k * Lb + .014, .004, .11), ((k + 1) * Lb - .014, .004, .11), ((k + 1) * Lb - .014, .004, 1.2), (k * Lb + .014, .004, 1.2)], (0, 1, 0), cell='boxes', gloss=.6); quad(fr, [(k * Lb + .014, .004, 1.2), ((k + 1) * Lb - .014, .004, 1.2), ((k + 1) * Lb - .014, .004, 2.33), (k * Lb + .014, .004, 2.33)], (0, 1, 0), cell='boxes', gloss=.6); box(fr, k * Lb - .012, k * Lb + .012, 0, .02, 0, 2.4, METAL, 0x8a7a54, .6, 'bu')
        plane(fr, 0, D - 18.2, 2.3, low, METAL, 0x9a9ea2, .3); box(fr, 0, D - 18.2, 0, .03, 0, .1, PLAIN, 0x3a3c3e, .3, 'b'); box(fr, 0, D - 18.2, 0, .03, 2.3, 2.42, PLAIN, 0x3a3c3e, .3, 'b')
    fz = north(17.6, D - .02); [quad(fz, [(.5 + k * .62, 0, z), (1.12 + k * .62, 0, z), (1.12 + k * .62, 0, z + 1.1), (.5 + k * .62, 0, z + 1.1)], (0, 1, 0), cell='boxes', gloss=.6) for k in range(8) for z in (.1, 1.2)]
    for id_ in ('trolleyA', 'trolleyB'):
        q = s[id_]; f = north(q['x0'], q['d0']); [box(f, 0, 1, -.8, 0, z - .03, z, METAL, 0xb8bcbe, .6) for z in (.3, .72)]; [box(f, a, a + .03, o - .03, o, .08, 1.0, METAL, 0xb8bcbe, .7, 'u') for a in (0, .97) for o in (0, -.77)]; [box(f, a, a + .06, o - .06, o, 0, .08, PLAIN, 0x1a1a1a, .2, 'u', mesh=MG) for a in (0, .94) for o in (0, -.74)]
    q = s['cashTable']; f = north(q['x0'], q['d0']); box(f, 0, .9, -.6, 0, .76, .8, METAL, 0xb8bcbe, .6); [box(f, a, a + .04, o - .04, o, 0, .76, METAL, 0xb8bcbe, .6, 'tu') for a in (0, .86) for o in (0, -.56)]; bundles(0, 0, 0, 5, 4, 3, r, MLOAD)
    for x, y in ((19.0, 19.4), (22.3, 19.4), (19.4, 21.3), (21.9, 21.3), (20.65, 22.5)): spot(x, y, low, 1.7, (.96, .98, 1))
    # --- what moves: the gate's bars; the vault's door, round, with its wheel and bolts, hung on its right.
    fg = Frame(0, 0, 0, -1); wg = G['x1'] - G['x0']; k_ = dict(mesh=MGATE)
    for k in range(15): a = .04 + (wg - .08) * k / 14; box(fg, a - .013, a + .013, -.013, .013, .02, 2.48, PLAIN, BRASS, .7, 'tu', **k_)
    for z in (.02, .95, 2.42): box(fg, 0, wg, -.02, .02, z, z + .06, PLAIN, BRONZE, .6, '', **k_)
    box(fg, wg / 2 - .12, wg / 2 + .12, -.04, .04, .9, 1.2, PLAIN, BRONZE, .5, '', **k_)
    m = MVAULT; t = .42; n = 32; Q = [(math.sin(2 * math.pi * k / n), math.cos(2 * math.pi * k / n)) for k in range(n)]; cu = cell_uv('plain', .5, .5)
    def disc_(rad, o, tint, gl, face, r1=0): pts = [(-R + sx * rad, -o, sz * rad + zc) for sx, sz in Q] + [(-R + sx * r1, -o, sz * r1 + zc) for sx, sz in Q]; m.add([(p_[0], p_[1], max(.01, p_[2])) for p_ in pts], [(0, -face, 0)] * 2 * n, [cu] * 2 * n, lin(tint), GOODS, gl, 0, [((k, (k + 1) % n, n + (k + 1) % n, n + k) if face > 0 else (k, n + k, n + (k + 1) % n, (k + 1) % n)) for k in range(n)])
    def drum(rad, o0, o1, tint, gl): m.add([(-R + sx * rad, -o, max(.01, sz * rad + zc)) for o in (o0, o1) for sx, sz in Q], [(sx, 0, sz) for _ in (0, 1) for sx, sz in Q], [cu] * 2 * n, lin(tint), GOODS, gl, 0, [(k, n + k, n + (k + 1) % n, (k + 1) % n)[::-1] for k in range(n)])
    disc_(R * .98, 0, 0xb4b8ba, .8, 1, R * .8); drum(R * .8, 0, .05, 0x8a8e90, .8); disc_(R * .8, .05, 0xc6cacc, .85, 1); drum(R * .98, -t, 0, 0xa0a4a6, .8); disc_(R * .98, -t, 0x9a9ea0, .7, -1)
    drum(.13, .05, .2, 0xb0b4b6, .85); disc_(.13, .2, BRASS, .8, 1)
    fw = Frame(-R, -.2, 0, -1, zc)
    for k in range(5): q = 2 * math.pi * k / 5; pts = [(-.018, .08), (.018, .08), (.018, .4), (-.018, .4)]; c_, s_ = math.cos(q), math.sin(q); quad(fw, [(a * c_ + z * s_, .02, z * c_ - a * s_) for a, z in pts], (0, 1, 0), PLAIN, 0xc8ccce, .85, mesh=m); lathe(fw, .4 * s_, .03, .4 * c_ - .03, [(.03, 0), (.036, .03), (.03, .06)], BRASS, gloss=.8, seg=8, arc=math.pi)if False else box(fw, .4 * s_ - .03, .4 * s_ + .03, 0, .06, .4 * c_ - .03, .4 * c_ + .03, PLAIN, BRASS, .8, '', mesh=m)
    for k in range(12): sx, sz = Q[(k * n // 12 + 1) % n]; a, z = sx * R * .9, sz * R * .9; box(fw, a - .035, a + .035, -.24, -.17, z - .035, z + .035, PLAIN, 0xd0d4d6, .85, 'b', mesh=m) if zc + z > .1 else None
def lathe_x(p, r): f = Frame(p[0], p[1], 0, -1); q = 8; MG.add([f.at(math.sin(t) * r, .025, p[2] + math.cos(t) * r) for t in (2 * math.pi * k / q for k in range(q))], [f.dir(0, 1, 0)] * q, [cell_uv('plain', .5, .5)] * q, lin(0xc8ccce), GOODS, .8, 0, [tuple(range(q))[::-1]])
