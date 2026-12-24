# blender -b --factory-startup -P rooms.py -- <plans.json> <baked places dir> <models dir> <kind> [samples]
# Builds the room of one kind of shop from its plan (src/world/shopRooms.json) in metres (x across the front from the left, y in from
# the street, z up), lights it with its own lamps and, apart, with the day from its window, and bakes both: into a light map for the
# room and its fittings, into the corners of what stands on the shelves. Writes <kind>.json + <kind>.bin (pack.mjs makes the model of
# them) and <kind>_light.png (the lamps' light over the day's).
import bpy, sys, os, json, math, random
import numpy as np
from mathutils import Vector
A = sys.argv[sys.argv.index('--') + 1:]
PLANS, OUT, MODELS, KIND = A[:4]; SPP = int(A[4]) if len(A) > 4 else 768
P = json.load(open(PLANS))[KIND]; CELLS = json.load(open(f'{OUT}/goods.json'))
W, D, H = P['w'], P['d'], P['h']; F = P['front']
SOL = {s['id']: s for s in P['solids']}
# Layers of surfaces.png, the metres one square covers and its mean colour (linear), for the light it throws back.
PLAIN, LINO, TILES, WOOD, PLASTER, CEIL, METAL, LAM, WTILE, PEG = range(10); GOODS = 32
TILE = [2, 1.22, 1.6, 1.6, 2.4, 1.22, 1.5, 1.2, .8, .4, 1.8, 1.9, 2.2]; MEAN = [.83, .42, .16, .12, .74, .7, .6, .58, .76, .62, .54, .04, .57]
def lin(h):
    return [(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in (((h >> k) & 255) / 255 for k in (16, 8, 0))]

class Mesh:
    """Quads and triangles: kind 'S' takes a light map, 'G' its light at the corners, 'V' is glass."""
    def __init__(s): s.p, s.n, s.uv, s.t, s.m, s.f, s.quads = [], [], [], [], [], [], []
    def add(s, pts, nrm, uvs, tint, layer, gloss, emit, faces):
        b = len(s.p); s.p += pts; s.n += nrm; s.uv += uvs; s.t += [tint] * len(pts); s.m += [(layer, gloss, emit)] * len(pts); s.f += [tuple(b + i for i in f) for f in faces]; return b
MS, MG, MV = Mesh(), Mesh(), Mesh()

def cell_uv(name, u, v):
    x, y, w, h = CELLS[name]; return ((x + .5 + u * (w - 1)) / 2048, (y + .5 + (1 - v) * (h - 1)) / 2048)

class Frame:
    """a along (left to right as one looks at it), o out towards the looker, z up; from (x, y), facing (ox, oy)."""
    def __init__(s, x, y, ox, oy, z=0): s.x, s.y, s.ox, s.oy, s.z = x, y, ox, oy, z
    def at(s, a, o, z): return (s.x - s.oy * a + s.ox * o, s.y + s.ox * a + s.oy * o, s.z + z)
    def dir(s, a, o, z): return (-s.oy * a + s.ox * o, s.ox * a + s.oy * o, z)
WORLD = Frame(0, 0, 0, -1)  # a = x, o = -y

def quad(fr, c, n, layer=PLAIN, tint=0xffffff, gloss=0, emit=0, uv=None, cell=None, mesh=None, light=None):
    """c: four corners (a, o, z), counter-clockwise from the side seen."""
    pts = [fr.at(*q) for q in c]; nn = fr.dir(*n)
    if layer == GOODS and not cell: cell = 'plain'
    if cell: uvs = [cell_uv(cell, u, v) for u, v in (uv or [(0, 0), (1, 0), (1, 1), (0, 1)])]; layer = GOODS
    elif uv: uvs = [(u, v) for u, v in uv]
    else:
        t = TILE[layer]; ax = max(range(3), key=lambda i: abs(nn[i])); i, j = [(1, 2), (0, 2), (0, 1)][ax]; uvs = [(q[i] / t, q[j] / t) for q in pts]
    m = mesh or (MG if cell else MS); b = m.add(pts, [nn] * 4, uvs, lin(tint) if isinstance(tint, int) else tint, layer, gloss, emit, [(0, 1, 2, 3)])
    if m is MS: m.quads.append(b)

def box(fr, a0, a1, o0, o1, z0, z1, layer=PLAIN, tint=0xffffff, gloss=0, skip='', emit=0, front=None, mesh=None, side=None, lie=None):
    """skip: f(ront) b(ack) l(eft) r(ight) t(op) u(nder). front: a goods cell on its front."""
    k = dict(layer=layer, tint=tint, gloss=gloss, emit=emit, mesh=mesh)
    if 'f' not in skip: quad(fr, [(a0, o1, z0), (a1, o1, z0), (a1, o1, z1), (a0, o1, z1)], (0, 1, 0), **{**k, **(dict(cell=front, tint=0xffffff) if front else {})})
    if 'b' not in skip: quad(fr, [(a1, o0, z0), (a0, o0, z0), (a0, o0, z1), (a1, o0, z1)], (0, -1, 0), **k)
    if side: k.update(cell=side)
    if 'l' not in skip: quad(fr, [(a0, o0, z0), (a0, o1, z0), (a0, o1, z1), (a0, o0, z1)], (-1, 0, 0), **k)
    if 'r' not in skip: quad(fr, [(a1, o1, z0), (a1, o0, z0), (a1, o0, z1), (a1, o1, z1)], (1, 0, 0), **k)
    if 't' not in skip: quad(fr, [(a0, o1, z1), (a1, o1, z1), (a1, o0, z1), (a0, o0, z1)], (0, 0, 1), **k)
    if 'u' not in skip and z0 > .02: quad(fr, [(a0, o0, z0), (a1, o0, z0), (a1, o1, z0), (a0, o1, z0)], (0, 0, -1), **k)

def lathe(fr, a, o, z, prof, tint=0xffffff, cell=None, gloss=.5, seg=8, arc=1.25, band=None, turn=0):
    """prof: (r, z) up the side; only the side seen (arc: how far round). band: (i, cell): the label on the profile's i-th part."""
    m = MG; pts, nrm, uvs, fs = [], [], [], []; tc = lin(tint) if isinstance(tint, int) else tint
    for i in range(len(prof) - 1):
        (r0, z0), (r1, z1) = prof[i], prof[i + 1]; lab = band and band[0] == i; c = band[1] if lab else cell; b = len(m.p); sl = math.atan2(r0 - r1, max(1e-4, z1 - z0))
        P2, N2, U2, F2 = [], [], [], []
        for k in range(seg + 1):
            q = -arc + 2 * arc * k / seg; s_, c_ = math.sin(q), math.cos(q); u = min(1, max(0, .25 + q / (2 * math.pi) + turn)) if (lab or cell) else .5
            for r, zz, v in ((r0, z0, 0), (r1, z1, 1)): P2.append(fr.at(a + s_ * r, o + c_ * r, z + zz)); N2.append(fr.dir(s_ * math.cos(sl), c_ * math.cos(sl), math.sin(sl))); U2.append(cell_uv(c or 'plain', u, v))
            if k: F2.append((2 * k - 2, 2 * k, 2 * k + 1, 2 * k - 1))
        m.add(P2, N2, U2, [1, 1, 1] if (lab or cell) else tc, GOODS, gloss, 0, F2)

def disc(fr, a, o, z, r, cell='lid', tint=0xffffff, seg=8, gloss=.6):
    P2 = [fr.at(a + math.sin(q) * r, o + math.cos(q) * r, z) for q in (2 * math.pi * k / seg for k in range(seg))]; U2 = [cell_uv(cell, .5 + .48 * math.sin(2 * math.pi * k / seg), .5 + .48 * math.cos(2 * math.pi * k / seg)) for k in range(seg)]
    MG.add(P2, [(0, 0, 1)] * seg, U2, lin(tint), GOODS, gloss, 0, [tuple(range(seg))])

# --- goods ------------------------------------------------------------------------------------------------------------------
def packet(fr, a, o, z, w, h, d, cell, r):
    j = r.uniform(-.004, .004); box(Frame(*fr.at(a + w / 2, o + r.uniform(-.012, 0), 0)[:2], fr.ox + j * 4 * -fr.oy, fr.oy + j * 4 * fr.ox, fr.z), -w / 2, w / 2, -d, 0, z, z + h, GOODS, SIDE.get(cell, 0xe8e2d4), .12, 'bu', front=cell, mesh=MG, side='plain')
SIDE = {f'box{i}': c for i, c in enumerate([0xf2b632, 0xc9812a, 0x2f62b8, 0x17456e, 0x1f4d9a, 0x1b6b3c, 0xe4572e, 0x2aa6b8, 0xa5281f, 0x7a5230, 0x0f5f8a, 0xbfd8e4, 0xeaf4f2, 0x203a2c, 0x3b2015, 0xd9d2c0, 0xd94f1e, 0x1f3f9a, 0x4f7a34, 0x8a2f2a])}
SIDE.update({f'carton{i}': c for i, c in enumerate([0xe9e9e4, 0x5a3420, 0xf08a1c, 0x7fae3a])}); SIDE.update({f'bar{i}': c for i, c in enumerate([0xc8201c, 0x15324a, 0x5a3420, 0x1c7a5a, 0x1c5fb0, 0xb87a2a, 0x8ad0c0, 0x9ad03a, 0x3b2015, 0xb02a6a, 0xe8d8b0, 0xf07818])})
def bag(fr, a, o, z, w, h, cell, r):
    t = r.uniform(.05, .1); d = .045; m = MG; pts, nrm, uv = [], [], []
    for i, (u, out) in enumerate(((0, 0), (.28, d), (.72, d), (1, 0))):
        for v, k, back in ((0, .25, 0), (.5, 1, t * .5), (1, .1, t)): pts.append(fr.at(a + u * w, o - .03 + out * k - back, z + v * h)); nrm.append(fr.dir((u - .5) * 1.4, .8, .15 + (v - .5) * .5)); uv.append(cell_uv(cell, u, v))
    m.add(pts, nrm, uv, [1, 1, 1], GOODS, .55, 0, [(3 * i + j, 3 * i + 3 + j, 3 * i + 4 + j, 3 * i + 1 + j) for i in range(3) for j in range(2)])
def can(fr, a, o, z, cell, r, rad=.033, h=.12, seg=6, arc=1.25): lathe(fr, a, o, z, [(rad, 0), (rad, h - .01), (rad * .84, h)], cell=cell, seg=seg, arc=arc, turn=r.uniform(-.06, .06)); disc(fr, a, o, z + h, rad * .84, seg=max(6, seg))
def bottle(fr, a, o, z, h, rad, tint, label, r, neck=.34, cap=0xc8c8c4, seg=6, arc=1.25):
    n = rad * neck; s = h * .6
    if seg == 3: lathe(fr, a, o, z, [(rad, 0), (rad, s), (n, h * .78), (n, h)], tint, gloss=.8, seg=3); return
    lathe(fr, a, o, z, [(rad, 0), (rad, h * .16), (rad * 1.01, h * .5), (rad, s), (n * 1.25, h * .74), (n, h * .9)], tint, gloss=.8, seg=seg, arc=arc, band=(1, label), turn=r.uniform(-.05, .05)); lathe(fr, a, o, z, [(n * 1.15, h * .9), (n * 1.15, h), (0.001, h + .001)], cap, gloss=.4, seg=4, arc=arc)

DRY = [('packet', [f'box{i}' for i in (0, 1, 2, 3, 8, 9, 14, 15, 18)], .17, .245, .06), ('packet', [f'box{i}' for i in (4, 5, 16, 17)], .1, .2, .05), ('can', [f'can{i}' for i in range(8, 16)], .038, .11), ('bottle', ['label13', 'label14'], .034, .2)]
HOME = [('packet', [f'box{i}' for i in (6, 7, 11, 12, 13, 19)], .15, .21, .07), ('bottle', ['label15'], .042, .27), ('can', ['can15', 'can9'], .038, .11)]
SNACK = [('bag', [f'bag{i}' for i in range(12)], .2, .27)]
SWEET = [('packet', [f'bar{i}' for i in range(12)], .13, .036, .05)]
COLD = [('can', [f'can{i}' for i in range(8)], .033, .122), ('bottle', ['label0', 'label1', 'label2', 'label3'], .033, .23), ('packet', [f'carton{i}' for i in range(4)], .085, .2, .08)]
BOOZE = [('bottle', [f'label{i}' for i in (4, 5, 6, 7, 8, 9, 12)], .038, .3)]
BEER = [('bottle', ['label10', 'label11'], .031, .23), ('can', ['can6', 'can7'], .033, .122)]
TINT = {'label0': 0xbfd6e0, 'label1': 0x24120c, 'label2': 0xb8702a, 'label3': 0x3a86d8, 'label4': 0x1a1012, 'label5': 0xa8b070, 'label6': 0x6a3412, 'label7': 0xcfdadd, 'label8': 0x5a2a10, 'label9': 0xb8c8b8, 'label10': 0x4a2a10, 'label11': 0x3a2010, 'label12': 0x7aa890, 'label13': 0xa01c14, 'label14': 0xd8a818, 'label15': 0x3aa86a}
def row(fr, a0, a1, z, deep, room, kinds, r, thin=.06):
    """One shelf's goods from a0 to a1, each a few facings wide; now and then a gap where one sold out."""
    a = a0 + .01; last = None
    while kinds and a < a1 - .05:
        k = r.choice(kinds); cell = r.choice(k[1])
        if cell == last: continue
        last = cell; w = k[2] * (2 if k[0] in ('can', 'bottle') else 1) + .008; h = min(k[3] * r.uniform(.94, 1.04), room - .02); n = r.randint(2, 4) if w < .15 else r.randint(1, 3)
        if k[0] == 'packet' and k[3] < .06:
            n = 1; stack = max(1, min(5, int((room - .04) / h)))
            for s in range(r.randint(max(1, stack - 2), stack)): packet(fr, a, 0, z + s * h, w - .008, h - .002, deep * .8, cell, r)
            a += w; continue
        for _ in range(n):
            if a + w > a1: break
            if r.random() > thin:
                if k[0] == 'packet': packet(fr, a, 0, z, w - .008, h, max(k[4], deep - .06), cell, r)
                elif k[0] == 'bag': bag(fr, a, 0, z, w - .006, h, cell, r)
                else:
                    rad = k[2]
                    for q in range(2 if deep > .2 else 1):
                        if q and r.random() < .15: continue
                        o = -rad - .006 - q * (rad * 2 + .006)
                        if k[0] == 'can': can(fr, a + w / 2, o, z, cell, r, rad, h, 3 if q else 6)
                        else: bottle(fr, a + w / 2, o, z, h * (1 if h < room else .95), rad, TINT[cell], cell, r, seg=3 if q else 6)
            a += w
        a += r.uniform(0, .02)
def shelves(fr, L, deep, zs, top, kinds, seed, back=PEG, tint=0xd9d6cc, frame=0xb9b6ac, ends=True, tickets=True):
    """Shelving L wide, standing out from the frame's line, its boards at zs; kinds: what is on each (or one for all)."""
    r = random.Random(seed); quad(fr, [(0, .02, .06), (L, .02, .06), (L, .02, top), (0, .02, top)], (0, 1, 0), back, tint)
    for i, z in enumerate(zs):
        d = deep - (.0 if i == 0 else .06)
        box(fr, .0, L, .02, d, z - .035, z, PLAIN, frame, .1, 'bf' + ('u' if z < .3 else '')); quad(fr, [(0, d, z - .035), (L, d, z - .035), (L, d, z + .004), (0, d, z + .004)], (0, 1, 0), **(dict(cell='tickets', uv=[(0, 0), (min(1, L / 1.3), 0), (min(1, L / 1.3), 1), (0, 1)]) if tickets and L < 1.31 else dict(tint=0x9c9a92)))
        if tickets and L >= 1.31:
            n = math.ceil(L / 1.25)
            for k in range(n): a = L * k / n; quad(fr, [(a, d + .002, z - .035), (a + L / n, d + .002, z - .035), (a + L / n, d + .002, z + .004), (a, d + .002, z + .004)], (0, 1, 0), cell='tickets', mesh=MG)
        up = zs[i + 1] - .035 if i + 1 < len(zs) else top + .12; row(Frame(*fr.at(0, d - .015, 0), fr.ox, fr.oy) if False else shift(fr, 0, d - .02), .02, L - .02, z + .003, d - .03, up - z, kinds[i] if isinstance(kinds[0], list) else kinds, r)
    if zs[0] > .08: box(fr, 0, L, .02, deep - .03, 0, zs[0] - .035, PLAIN, 0x5a5853, 0, 'bt')
    if ends:
        for a in (0, L): box(fr, a - .015, a + .015, .0, deep - .02, 0, top, PLAIN, frame, .1, 'bu')
def shift(fr, a, o, z=0): q = fr.at(a, o, z); return Frame(q[0], q[1], fr.ox, fr.oy, q[2])

def model(name, x, y, z, face=0, size=None, tris=1500, cell=None, tint=0xffffff, gloss=.3):
    """A scanned model stood at (x, y, z), turned `face` degrees, in the goods' mesh, with its colours from a cell of the sheet."""
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{MODELS}/{name}/{name}.gltf'); new = [o for o in bpy.data.objects if o not in before]; ms = [o for o in new if o.type == 'MESH' and 'glass' not in o.name.lower()]
    bpy.ops.object.select_all(action='DESELECT')
    for o in ms: o.select_set(True); bpy.context.view_layer.objects.active = o
    if len(ms) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > tris: md = o.modifiers.new('d', 'DECIMATE'); md.ratio = tris / n; bpy.ops.object.modifier_apply(modifier='d')
    me = o.data; me.calc_loop_triangles(); co = np.array([v.co for v in me.vertices]); lo, hi = co.min(0), co.max(0); s = size / (hi[2] - lo[2]) if size else 1; mid = (lo + hi) / 2; ca, sa = math.cos(math.radians(face)), math.sin(math.radians(face)); uvl = me.uv_layers.active.data; seen = {}; pts, nrm, uv, fs = [], [], [], []
    for t in me.loop_triangles:
        f = []
        for li, vi in zip(t.loops, t.vertices):
            u = uvl[li].uv; nn = me.corner_normals[li].vector; k = (vi, round(u[0], 4), round(u[1], 4), round(nn[0], 1), round(nn[1], 1), round(nn[2], 1))
            if k not in seen:
                q = (co[vi] - mid) * s; seen[k] = len(pts); pts.append((x + q[0] * ca - q[1] * sa, y + q[0] * sa + q[1] * ca, z + (co[vi][2] - lo[2]) * s)); nrm.append((nn[0] * ca - nn[1] * sa, nn[0] * sa + nn[1] * ca, nn[2])); uv.append(cell_uv(cell or 'plain', u[0] % 1.0 if cell else .5, u[1] % 1.0 if cell else .5))
            f.append(seen[k])
        fs.append(tuple(f))
    MG.add(pts, nrm, uv, lin(tint), GOODS, gloss, 0, fs)
    for q in list(bpy.data.objects):
        if q not in before: bpy.data.objects.remove(q, do_unlink=True)
    print('MODEL', name, len(fs), 'triangles', [round(float(v), 2) for v in (hi - lo) * s])

# --- the shell -----------------------------------------------------------------------------------------------------------------
PANELS = []
def shell(floor=LINO, ftint=0xffffff, wall=PLASTER, wtint=0xd9d2be, dado=None, ceil=CEIL, ctint=0xffffff, skirt=0x3a3833, header=0xc9c2b0, frame=0x2a2b2c, fgloss=.42):
    dx, dh = P['door']['x'], P['door']['half']; y0 = .1; top = F['top']; bulk = F['bulk']; a0, a1 = P.get('window') or ((0, dx - dh - .16) if dx > W / 2 else (dx + dh + .16, W))  # the window's run, left or right of the door
    quad(WORLD, [(0, 0, 0), (W, 0, 0), (W, -D, 0), (0, -D, 0)], (0, 0, 1), floor, ftint, fgloss); quad(WORLD, [(0, -D, H), (W, -D, H), (W, 0, H), (0, 0, H)], (0, 0, -1), ceil, ctint)
    for fr, L in ((Frame(0, 0, 1, 0), D), (Frame(W, D, -1, 0), D), (Frame(0, D, 0, -1), W)):
        z0 = 0
        if dado: quad(fr, [(0, 0, 0), (L, 0, 0), (L, 0, dado[0]), (0, 0, dado[0])], (0, 1, 0), dado[1], dado[2], .25); box(fr, 0, L, 0, .02, dado[0], dado[0] + .05, PLAIN, dado[3], .2, 'blr'); z0 = dado[0]
        quad(fr, [(0, 0, z0), (L, 0, z0), (L, 0, H), (0, 0, H)], (0, 1, 0), wall, wtint); box(fr, 0, L, 0, .015, 0, .1, PLAIN, skirt, .1, 'blru')
    # The front from within: under the window, its frame, the piers, and the wall over it.
    f = Frame(W, y0, 0, 1)  # a runs from the right end
    A = lambda x: W - x
    quad(f, [(A(a1), 0, 0), (A(a0), 0, 0), (A(a0), 0, bulk), (A(a1), 0, bulk)], (0, 1, 0), wall, wtint); box(f, A(a1), A(a0), -.1, .06, bulk, bulk + .04, PLAIN, frame, .3, 'b')
    for x0, x1 in ((0, a0), (a1, dx - dh), (dx + dh, W)) if dx > W / 2 else ((0, dx - dh), (dx + dh, a0)): quad(f, [(A(x1), 0, 0), (A(x0), 0, 0), (A(x0), 0, H), (A(x1), 0, H)], (0, 1, 0), wall, wtint)
    quad(f, [(A(a1), 0, top), (A(a0), 0, top), (A(a0), 0, H), (A(a1), 0, H)], (0, 1, 0), wall, header); quad(f, [(A(dx + dh), 0, top), (A(dx - dh), 0, top), (A(dx - dh), 0, H), (A(dx + dh), 0, H)], (0, 1, 0), wall, header)
    for x in (dx - dh, dx + dh): s = 1 if x < dx else -1; quad(WORLD, [(x, .06 if s > 0 else -y0, 0), (x, -y0 if s > 0 else .06, 0), (x, -y0 if s > 0 else .06, top), (x, .06 if s > 0 else -y0, top)], (s, 0, 0), PLAIN, frame, .2)
    n = F['bays']
    for i in range(n + 1): x = a0 + (a1 - a0) * i / n; box(f, A(min(a1, x + .025)), A(max(a0, x - .025)), -.1, .0, bulk, top, PLAIN, frame, .3, 'btu')
    box(f, A(a1), A(a0), -.1, .0, top - .05, top, PLAIN, frame, .3, 'bt'); box(f, A(dx + dh), A(dx - dh), -.1, .0, 2.18, 2.25, PLAIN, frame, .3, 'b')
def lights(rows, cols, sx=1.2, sy=.3, y0=1.1, y1=None, x0=1.2, x1=None, e=1.0, col=(1, .94, .84)):
    y1 = y1 or D - 1.2; x1 = x1 or W - 1.2
    for j in range(rows):
        for i in range(cols):
            x = (x0 + x1) / 2 if cols == 1 else x0 + (x1 - x0) * i / (cols - 1); y = (y0 + y1) / 2 if rows == 1 else y0 + (y1 - y0) * j / (rows - 1); z = H - .012
            box(WORLD, x - sx / 2 - .03, x + sx / 2 + .03, -(y + sy / 2 + .03), -(y - sy / 2 - .03), z, H, PLAIN, 0xe8e6e0, .2, 't'); quad(WORLD, [(x - sx / 2, -(y + sy / 2), z - .002), (x + sx / 2, -(y + sy / 2), z - .002), (x + sx / 2, -(y - sy / 2), z - .002), (x - sx / 2, -(y - sy / 2), z - .002)], (0, 0, -1), PLAIN, 0xfffaf0, 0, 1); PANELS.append((x, y, z - .01, sx, sy, e, col))
def glass(fr, a0, a1, o, z0, z1): quad(fr, [(a0, o, z0), (a1, o, z0), (a1, o, z1), (a0, o, z1)], (0, 1, 0), PLAIN, 0xffffff, 1, 0, uv=[(0, 0), (1, 0), (1, 1), (0, 1)], mesh=MV)
def picture(fr, a, z, w, h, cell, o=.012, frame=None, emit=0):
    if frame is not None: box(fr, a - w / 2 - .025, a + w / 2 + .025, .0, o, z - h / 2 - .025, z + h / 2 + .025, PLAIN, frame, .2, 'b')
    quad(fr, [(a - w / 2, o + .003, z - h / 2), (a + w / 2, o + .003, z - h / 2), (a + w / 2, o + .003, z + h / 2), (a - w / 2, o + .003, z + h / 2)], (0, 1, 0), cell=cell, mesh=MG, emit=emit, gloss=.25)
def fridges(s, n, seed, kinds=COLD, board='boardDrinks', body=0x1d2022):
    """Glass-doored coolers against the back wall."""
    r = random.Random(seed); fr = Frame(s['x0'], s['d1'], 0, -1); L = s['x1'] - s['x0']; deep = s['d1'] - s['d0']; h = s['h']; top = h - .28; w = L / n
    quad(fr, [(0, .06, .12), (L, .06, .12), (L, .06, top), (0, .06, top)], (0, 1, 0), PLAIN, 0xe6ecee); quad(fr, [(0, .06, .12), (0, deep, .12), (L, deep, .12), (L, .06, .12)], (0, 0, 1), PLAIN, 0xd8dee0); quad(fr, [(0, deep, top), (0, .06, top), (L, .06, top), (L, deep, top)], (0, 0, -1), PLAIN, 0xe6ecee)
    box(fr, 0, L, 0, deep, top, h, PLAIN, body, .3, 'bu'); picture(shift(fr, 0, deep), L / 2, (top + h) / 2, 2.0, .235, board, .004, emit=.55); box(fr, 0, L, 0, deep, 0, .12, PLAIN, body, .3, 'bt')
    for a in (0, L): box(fr, a - (.04 if a else 0), a + (0 if a else .04), 0, deep, .12, top, PLAIN, body, .3, 'btu')
    for i in range(n):
        a = w * i
        for z in (.14, .5, .84, 1.17, 1.5):
            box(fr, a + .02, a + w - .02, .08, deep - .12, z - .015, z, METAL, 0xd0d4d6, .3, 'blr'); row(shift(fr, a, deep - .14), .05, w - .05, z + .002, .3, .32, kinds, r, .03)
        for q in (a + .05, a + w - .05): quad(fr, [(q - .015, deep - .07, .2), (q + .015, deep - .07, .2), (q + .015, deep - .07, top - .05), (q - .015, deep - .07, top - .05)], (0, -1, 0) if False else (0, 1, 0), PLAIN, 0xf2f8ff, 0, 1)
        PANELS.append((s['x0'] + a + w / 2, s['d1'] - deep + .16, (top + .12) / 2 + .1, w * .7, top * .8, .16, (.9, .97, 1), 'back'))
        box(fr, a + .005, a + .045, deep - .05, deep, .13, top - .005, PLAIN, body, .4, 'b'); box(fr, a + w - .045, a + w - .005, deep - .05, deep, .13, top - .005, PLAIN, body, .4, 'b'); box(fr, a + .045, a + w - .045, deep - .05, deep, .13, .18, PLAIN, body, .4, 'blr'); box(fr, a + .045, a + w - .045, deep - .05, deep, top - .055, top - .005, PLAIN, body, .4, 'blr')
        box(fr, a + (w - .085 if i % 2 == 0 else .06), a + (w - .06 if i % 2 == 0 else .085), deep, deep + .04, .85, 1.4, METAL, 0xc4c8ca, .6, 'b'); glass(fr, a + .045, a + w - .045, deep - .02, .18, top - .055)
def door(fr, a, w, h, tint=0x6a675f):
    box(fr, a - w / 2 - .07, a + w / 2 + .07, 0, .03, 0, h + .07, PLAIN, 0x8f8b80, .15, 'bu'); box(fr, a - w / 2, a + w / 2, .02, .045, .01, h, PLAIN, tint, .25, 'bu'); box(fr, a - w / 2, a + w / 2, .045, .049, .02, .25, METAL, 0xb0b2b4, .5, 'bu'); box(fr, a + w / 2 - .14, a + w / 2 - .06, .045, .1, 1.0, 1.03, METAL, 0xc0c2c4, .6, 'b')
def crates(x, y, z, seed):
    r = random.Random(seed)
    for k in range(3): t = r.uniform(-.12, .12); fr = Frame(x, y, math.sin(t), -math.cos(t), z + k * .27); box(fr, -.22, .22, -.17, .17, 0, .26, PLAIN, [0xa9814f, 0xb08a58, 0x9c7546][k], .02, 'u'); quad(fr, [(-.03, .171, 0), (.03, .171, 0), (.03, .171, .26), (-.03, .171, .26)], (0, 1, 0), PLAIN, 0xc8b48a, .2)

def deli():
    shell(); lights(4, 2, x0=1.9, x1=4.9); s = SOL
    # The counter: laminate under a steel edge, sweets along its front, the till, and what a counter gathers.
    c = s['counter']; fr = Frame(c['x1'], c['d0'], 1, 0); L = c['d1'] - c['d0']; dp = c['x1'] - c['x0']; h = c['h']
    box(fr, 0, L, -dp, -.12, 0, h - .04, LAM, 0x8a5a34, .15, 'tu'); box(fr, -.02, L + .02, -dp, .02, h - .04, h, PLAIN, 0x4b4a46, .5); box(shift(fr, 0, 0), 0, L, -.12, -.1, 0, .1, PLAIN, 0x2a2a2a, 0, 'b')
    r = random.Random(3)
    for j, z in enumerate((.14, .34, .54, .74)): box(fr, .05, L - .05, -.12, .06 - j * .035, z - .02, z, METAL, 0xc4c6c6, .3, 'b'); row(shift(fr, 0, .05 - j * .035), .07, L - .07, z, .12, .17, SWEET, r, .02)
    ce = s['counterEnd']; fe = Frame(ce['x0'], ce['d0'], 0, -1); box(fe, 0, ce['x1'] - ce['x0'] + dp, -(ce['d1'] - ce['d0']), 0, 0, h - .04, LAM, 0x8a5a34, .15, 'u'); box(fe, 0, ce['x1'] - ce['x0'] + dp + .02, -(ce['d1'] - ce['d0']), .02, h - .04, h, PLAIN, 0x4b4a46, .5)
    t = P['till']; model('CashRegister_01', t['x'], t['d'], h, 90, .36, 2200, 'till')
    box(fr, .05, .45, -.42, -.05, h, h + .3, PLAIN, 0xd8d8d2, .8, 'u', front='posterLotto', mesh=MG); [box(shift(fr, 2.95 + k * .16, -.2), 0, .13, -.13, 0, h, h + .17 + .02 * (k % 2), GOODS, 0xf0ece0, .2, 'u', front=f'bar{k + 3}', mesh=MG, side='plain') for k in range(3)]
    [bottle(shift(fr, 2.5 + k * .09, -.3), 0, 0, h, .2, .03, TINT[l], l, r) for k, l in enumerate(('label3', 'label3', 'label2'))]; box(fr, .5, .78, -.3, -.06, h, h + .012, PLAIN, 0x1c3f7a, .1)
    # Behind him: cigarettes in their rack, spirits over it, a card on the wall.
    b = s['backbar']; fb = Frame(b['x0'], b['d0'], 1, 0); Lb = b['d1'] - b['d0']; box(fb, 0, Lb, 0, .3, 0, .9, LAM, 0x6a4a30, .15, 'bu'); box(fb, 0, Lb, 0, .3, .9, .93, PLAIN, 0x4b4a46, .4, 'b')
    for k in range(2): a = .1 + k * 1.05; box(fb, a, a + 1.0, 0, .14, 1.1, 1.62, PLAIN, 0x2a2a2e, .3, 'b', front='cigs')
    shelves(shift(fb, 2.25, 0), 1.2, .24, [.96, 1.3, 1.64], 2.05, BOOZE, 6, back=PLAIN, tint=0x3a2c20, frame=0x4a3826, tickets=False); box(fb, .1, 2.15, 0, .22, 1.72, 1.75, LAM, 0x4a3826, .2, 'b'); row(shift(fb, 0, .2), .12, 2.12, 1.752, .16, .4, BOOZE, r, .1)
    picture(fb, 1.1, 2.42, .52, .33, 'signCard', frame=0x222222); picture(fb, 2.8, 2.45, .5, .31, 'signRefund')
    # Shelves down the middle, back to back, a rack across each end.
    g = s['gondola']; y0, y1 = g['d0'] + .3, g['d1'] - .3; m = (g['x0'] + g['x1']) / 2; dg = (g['x1'] - g['x0']) / 2; zs = [.16, .56, .94]; n = 3; seg = (y1 - y0) / n
    for k in range(n):
        shelves(Frame(m, y0 + k * seg, 1, 0), seg, dg, zs + [1.24], 1.45, [HOME, DRY, DRY, SNACK] if k != 1 else [DRY, DRY, DRY, DRY], 20 + k); shelves(Frame(m, y1 - k * seg, -1, 0), seg, dg, zs + [1.24], 1.45, [DRY, DRY, SNACK, SNACK] if k != 2 else [HOME, HOME, HOME, DRY], 30 + k)
    shelves(Frame(g['x0'], y0 - .02, 0, -1), g['x1'] - g['x0'], .28, [.16, .52, .86, 1.18], 1.45, SNACK, 41); shelves(Frame(g['x1'], y1 + .02, 0, 1), g['x1'] - g['x0'], .28, [.16, .52, .86, 1.18], 1.45, [DRY, SNACK, SNACK, DRY], 42)
    # The long wall: shelves to the shoulder, posters and the cash machine by the door.
    w = s['wallShelf']; Lw = w['d1'] - w['d0']; n = 4
    for k in range(n): shelves(Frame(w['x1'], w['d1'] - k * Lw / n, -1, 0), Lw / n, w['x1'] - w['x0'], [.16, .56, .94, 1.3, 1.66], 2.05, [[HOME, HOME, DRY, DRY, DRY], [DRY] * 5, [DRY, DRY, DRY, SNACK, SNACK], [SNACK] * 5][k], 50 + k)
    box(Frame(W, 1.75, -1, 0), 0, .5, 0, .42, 0, 1.5, PLAIN, 0x3c4046, .3, 'b', front='atm', mesh=MG)
    # Coffee, rolls and the microwave down the other wall.
    q = s['coffee']; fc = Frame(0, q['d0'], 1, 0); Lc = q['d1'] - q['d0']; box(fc, 0, Lc, 0, .6, 0, .91, LAM, 0x8a5a34, .15, 'bu'); box(fc, -.02, Lc + .02, 0, .62, .91, .95, PLAIN, 0x4b4a46, .5, 'b'); quad(fc, [(0, .004, .95), (Lc, .004, .95), (Lc, .004, 1.6), (0, .004, 1.6)], (0, 1, 0), WTILE, 0xffffff, .4)
    box(fc, .25, .75, .1, .5, .95, 1.6, PLAIN, 0x2c2e30, .4, 'bu', front='coffee', mesh=MG); [lathe(fc, .95 + k * .1, .4, .95, [(.03, 0), (.04, .11 + .012 * j)], 0xf0ece2, seg=6, gloss=.1) for k in range(3) for j in range(3)]
    box(fc, 1.35, 2.25, .1, .5, .95, .99, METAL, 0xd0d2d4, .6, 'b'); [model('croissant', .3, q['d0'] + 1.48 + k * .16, .995, 20 * k, None, 260, None, 0xb8742c, .15) for k in range(5)]; glass(fc, 1.35, 2.25, .5, .99, 1.3); box(fc, 1.35, 2.25, .1, .5, 1.3, 1.315, METAL, 0xd0d2d4, .6, 'b'); [box(fc, a - .008, a + .008, .48, .5, .99, 1.3, METAL, 0xd0d2d4, .6, 'b') for a in (1.35, 2.25)]
    picture(fc, 1.3, 2.05, 2.0, .24, 'boardCoffee', .05, 0x3a2416); picture(Frame(0, 4.7, 1, 0), .1, 1.75, .5, .67, 'posterDeli', frame=0x222222)
    fridges(s['fridges'], 7, 60); door(Frame(5.75, D, 0, -1), .45, .82, 2.05); crates(6.4, 7.95, 0, 5)
    pp = s['papers']; fp = Frame(pp['x0'], pp['d1'], 0, 1); fp = Frame(pp['x1'], pp['d0'] + .12, 0, 1); Lp = pp['x1'] - pp['x0']; box(fp, 0, Lp, -.05, .26, 0, .24, METAL, 0x8a8c8e, .2, 'u')
    for k in range(6): cell = ['paper0', 'mag0', 'mag1', 'paper1', 'mag3', 'mag5'][k]; a = .03 + k * .225; quad(fp, [(a, .24, .25), (a + .2, .24, .25), (a + .2, .1, .52), (a, .1, .52)], (0, .9, .4), cell=cell, mesh=MG, gloss=.3)
    box(fp, 0, Lp, .06, .1, .24, .55, METAL, 0x8a8c8e, .2); box(WORLD, 5.1, 6.34, -1.35, -.25, .002, .014, PLAIN, 0x2b2a28, 0, 'u'); picture(Frame(W, 8.05, -1, 0), 0, 1.6, .45, .6, 'posterCola')

def lamp(x, y, drop=1.0, tint=0x2c4a3c, e=.5, col=(1, .82, .58)):
    """A shade on a cord."""
    f = Frame(x, y, 0, -1); z = H - drop; lathe(f, 0, 0, z, [(.17, 0), (.13, .08), (.05, .15), (.03, .2)], tint, gloss=.5, seg=14, arc=math.pi); lathe(f, 0, 0, z + .2, [(.006, 0), (.006, drop - .2)], 0x1a1a1a, seg=4, arc=math.pi); q = disc_under(x, y, z + .015, .14); PANELS.append((x, y, z - .02, .2, .2, e * 6, col))
def disc_under(x, y, z, r, seg=12):
    MG.add([(x + math.sin(2 * math.pi * k / seg) * r, y + math.cos(2 * math.pi * k / seg) * r, z) for k in range(seg)], [(0, 0, -1)] * seg, [cell_uv('plain', .5, .5)] * seg, lin(0xffe2b0), GOODS, 0, 1, [tuple(range(seg))])
def till(t, face): model('CashRegister_01', t['x'], t['d'], t['h'], face, .36, 2200, 'till')

def liquor():
    s = SOL; shell(floor=WOOD, ftint=0xc4bcb2, wall=PLASTER, wtint=0xc2b79e, dado=(1.05, LAM, 0x94694a, 0x6a4a32), header=0xb0a68e, frame=0x33271c, fgloss=.3); lights(2, 2, x0=1.9, x1=4.9, y0=1.6, y1=4.6, e=1.9, col=(1, .9, .76)); r = random.Random(17)
    c = s['counter']; fr = Frame(c['x0'], c['d0'], 0, -1); L = c['x1'] - c['x0']; dp = c['d1'] - c['d0']; h = c['h']
    box(fr, 0, L, -dp, 0, 0, h - .05, LAM, 0x7e6650, .25, 'tu'); box(fr, 0, L + .03, -dp, .03, h - .05, h, LAM, 0xa88868, .55)
    for k in range(5): box(fr, .06 + k * .79, .74 + k * .79, 0, .015, .14, h - .16, LAM, 0x907456, .3, 'b')
    till(P['till'], 0); [bottle(shift(fr, .3 + k * .1, -.25), 0, 0, h, .22, .03, TINT[l], l, r) for k, l in enumerate(('label6', 'label8', 'label9', 'label7'))]
    box(fr, 1.1, 1.5, -.35, -.05, h, h + .28, PLAIN, 0xd8d8d2, .8, 'u', front='posterLotto', mesh=MG); box(fr, 2.1, 2.5, -.4, -.1, h, h + .012, PLAIN, 0x6a1a14, .1)
    b = s['backbar']; fb = Frame(b['x0'], b['d1'], 0, -1); Lb = b['x1'] - b['x0']; box(fb, 0, Lb, 0, .32, 0, .9, LAM, 0x7e6650, .2, 'bu'); box(fb, 0, Lb, 0, .33, .9, .94, LAM, 0xa88868, .5, 'b')
    for k in range(3): shelves(shift(fb, k * Lb / 3, 0), Lb / 3, .24, [.98, 1.34, 1.7], 2.1, BOOZE, 70 + k, back=LAM, tint=0x6a4a30, frame=0x80684e, tickets=False)
    picture(fb, Lb / 2, 2.6, 2.5, .3, 'boardWine', .04, 0x2a1810, emit=.35); picture(Frame(0, 5.75, 1, 0), 0, 1.9, .5, .31, 'signCard', frame=0x222222)
    for id_, fx, ox, seeds in (('shelfL', 0, 1, 80), ('shelfR', W, -1, 90)):
        w = s[id_]; Lw = w['d1'] - w['d0']; n = 3 if ox > 0 else 4
        for k in range(n): shelves(Frame(fx, w['d0'] + k * Lw / n if ox > 0 else w['d1'] - k * Lw / n, ox, 0), Lw / n, w['x1'] - w['x0'], [.16, .54, .92, 1.3, 1.67], 2.05, [BEER, BOOZE, BOOZE, BOOZE, BOOZE] if (k + (ox < 0)) % 3 else [BEER, BEER, SNACK, SNACK, BOOZE], seeds + k, back=LAM, tint=0x7e5c3e, frame=0x9c8268)
    # The island: wine lying in a rack of crates, bottles standing on it.
    g = s['island']; f0 = Frame(g['x0'], g['d0'], 0, -1)
    for face, fx, fy, ox, oy, Lg in ((0, g['x0'], g['d1'], -1, 0, g['d1'] - g['d0']), (1, g['x1'], g['d0'], 1, 0, g['d1'] - g['d0'])):
        f = Frame(fx, fy, ox, oy) if face else Frame(fx, g['d1'], ox, oy)
        quad(f, [(0, -.3, 0), (Lg, -.3, 0), (Lg, -.3, .98), (0, -.3, .98)], (0, 1, 0), LAM, 0x6a4a30)
        n = 9
        for i in range(n + 1): box(f, Lg * i / n - .01, Lg * i / n + .01, -.3, 0, 0, .98, LAM, 0x9c8060, .1, 'bu')
        for j in range(4): box(f, 0, Lg, -.3, 0, .08 + j * .3 - .02, .08 + j * .3, LAM, 0x9c8060, .1, 'b')
        for j in range(3):
            for i in range(n):
                for q in range(2):
                    if r.random() < .88:
                        a, z = Lg * (i + .3 + q * .42) / n, .12 + j * .3 + (q * .03); c0 = f.at(a, .0, z)
                        MG.add([(c0[0] + f.dir(math.sin(t) * .036, -.02, math.cos(t) * .036)[0], c0[1] + f.dir(math.sin(t) * .036, -.02, math.cos(t) * .036)[1], z + math.cos(t) * .036) for t in (2 * math.pi * k / 7 for k in range(7))], [f.dir(0, 1, 0)] * 7, [cell_uv('plain', .5, .5)] * 7, lin(r.choice([0x5a1420, 0x1c3a24, 0x7a1a24, 0xb89a4a, 0x24201c])), GOODS, .5, 0, [tuple(range(7))[::-1]])
    for sy, oy in ((g['d0'], -1), (g['d1'], 1)): f = Frame(g['x0'] if oy < 0 else g['x1'], sy, 0, oy); box(f, 0, g['x1'] - g['x0'], -.02, 0, 0, .98, LAM, 0x9c8268, .15, 'bu')
    box(f0, -.02, g['x1'] - g['x0'] + .02, -(g['d1'] - g['d0']) - .02, .02, .98, 1.01, LAM, 0xa88868, .35)
    for k in range(3): row(Frame(g['x1'], g['d0'] + .1, 1, 0) if k == 0 else Frame(g['x0'], g['d1'] - .1, -1, 0) if k == 1 else Frame(g['x0'] + .1, g['d0'], 0, -1), .05, (g['d1'] - g['d0'] - .3) if k < 2 else .7, 1.012, .12, .4, BOOZE, r, .25)
    fridges(s['fridges'], 2, 61, BEER + COLD[:1])
    q = s['cases']
    for i in range(2):
        for k in range(3):
            t = r.uniform(-.05, .05); f = Frame(q['x0'] + .25 + i * .5, (q['d0'] + q['d1']) / 2, math.sin(t), -math.cos(t), k * .26); box(f, -.21, .21, -.17, .17, 0, .25, PLAIN, [0x9a6a3a, 0xa87a48, 0x8a5c34][k], .02, 'u'); quad(f, [(-.14, .172, .05), (.14, .172, .05), (.14, .172, .2), (-.14, .172, .2)], (0, 1, 0), cell=['label10', 'label11'][(i + k) % 2], uv=[(0, 0), (.5, 0), (.5, 1), (0, 1)])
    picture(Frame(W, 1.2, -1, 0), 0, 1.65, .5, .67, 'posterCola', frame=0x222222); box(WORLD, 5.1, 6.34, -1.35, -.25, .002, .014, PLAIN, 0x2b2a28, 0, 'u')

def stool(x, y, tint):
    f = Frame(x, y, 0, -1); lathe(f, 0, 0, 0, [(.2, 0), (.19, .02), (.035, .05), (.035, .62)], 0xc8cccf, gloss=.9, seg=12, arc=math.pi); lathe(f, 0, 0, .62, [(.17, 0), (.185, .03), (.185, .08), (.15, .115), (.001, .12)], tint, gloss=.45, seg=14, arc=math.pi)
def bench(fr, L, tint, wood=(0xa87c54, 0x8a5c40)):
    """A booth's seat: L long, its back against the frame's line."""
    box(fr, 0, L, 0, .1, 0, 1.12, LAM, wood[0], .2, 'u'); box(fr, 0, L, .1, .52, 0, .12, PLAIN, 0x4a4644, .1, 'bu'); box(fr, 0, L, .1, .5, .12, .34, PLAIN, wood[1], .2, 'bu')
    n = max(1, round(L / .3))
    for i in range(n):
        a0, a1 = L * i / n, L * (i + 1) / n; m = MG; pts, nr = [], []
        prof = [(.5, .34, 1, 0), (.54, .4, .9, .4), (.52, .46, .3, 1), (.2, .47, 0, 1), (.19, .5, .6, .7), (.2, .75, 1, .1), (.17, 1.02, .9, .3), (.1, 1.08, 0, 1)]
        for (o, z, no, nz) in prof:
            for k in range(4): u = k / 3; bulge = math.sin(math.pi * u) * .025; pts.append(fr.at(a0 + (a1 - a0) * u, o + no * bulge, z + nz * bulge * .7)); nr.append(fr.dir((u - .5) * .9, no, nz))
        m.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(tint), GOODS, .42, 0, [(4 * j + k, 4 * j + k + 4, 4 * j + k + 5, 4 * j + k + 1)[::-1] for j in range(len(prof) - 1) for k in range(3)])
def plate(x, y, z, r):
    f = Frame(x, y, 0, -1); lathe(f, 0, 0, z, [(.07, 0), (.125, .012), (.13, .016)], 0xf2f0ea, gloss=.6, seg=12, arc=math.pi); disc(f, 0, 0, z + .008, .12, 'plain', 0xeeece6, 12)
    k = r.random()
    if k < .5: lathe(f, -.02, .01, z + .01, [(.05, 0), (.058, .02), (.05, .04), (.03, .055), (.001, .06)], 0xc07a34, gloss=.2, seg=9, arc=math.pi); lathe(f, -.02, .01, z + .026, [(.064, 0), (.064, .008)], 0x5a8a34, gloss=.1, seg=9, arc=math.pi)
    else: disc(f, .0, .0, z + .014, .07, 'plain', 0xf4f0e4, 9); disc(f, .015, 0, z + .018, .026, 'plain', 0xf0a020, 7)
def mug(x, y, z, tint=0xf0ece2): f = Frame(x, y, 0, -1); lathe(f, 0, 0, z, [(.036, 0), (.04, .01), (.04, .09)], tint, gloss=.6, seg=9, arc=math.pi); disc(f, 0, 0, z + .08, .037, 'plain', 0x24140a, 9)
def caddy(x, y, z, r):
    f = Frame(x, y, 0, -1); box(f, -.055, .055, -.045, .045, z, z + .13, METAL, 0xc0c4c6, .7, 'u'); bottle(shift(f, .1, .0), 0, 0, z, .17, .026, TINT['label13'], 'label13', r, seg=10, arc=math.pi); bottle(shift(f, .16, .02), 0, 0, z, .17, .026, TINT['label14'], 'label14', r, seg=10, arc=math.pi); [lathe(f, -.1 - k * .05, .01, z, [(.018, 0), (.016, .06), (.014, .08)], 0xe6e8ea, gloss=.6, seg=7, arc=math.pi) for k in range(2)]

def jukebox(j):
    fj = Frame(j['x0'], j['d1'], 0, -1); w = j['x1'] - j['x0']; box(fj, 0, w, 0, .5, 0, 1.1, PLAIN, 0x5a2a18, .5, 'bu')
    m = MG; n = 10; P0 = [(w / 2 + math.cos(math.pi * k / n) * w / 2, .5, 1.1 + math.sin(math.pi * k / n) * .4) for k in range(n + 1)]; quadring = [fj.at(*q) for q in P0] + [fj.at(q[0], 0, q[2]) for q in P0]
    m.add([fj.at(w / 2, .5, 1.1)] + [fj.at(*q) for q in P0], [fj.dir(0, 1, 0)] * (n + 2), [cell_uv('plain', .5, .5)] * (n + 2), lin(0xffa040), GOODS, .5, .5, [(0, k + 1, k + 2) for k in range(n)])
    m.add(quadring, [fj.dir(math.cos(math.pi * k / n), 0, math.sin(math.pi * k / n)) for k in range(n + 1)] * 2, [cell_uv('plain', .5, .5)] * (2 * n + 2), lin(0x6a3018), GOODS, .5, 0, [(k, k + 1, n + 2 + k, n + 1 + k)[::-1] for k in range(n)])
    box(fj, .08, w - .08, .5, .52, .15, .6, METAL, 0xd0d4d6, .8, 'b'); [box(fj, .06 + k * (w - .16), .1 + k * (w - .16), .5, .53, .1, 1.1, PLAIN, 0xff5a3a if k == 0 else 0x40b0ff, 0, 'b', emit=.8) for k in (0, 1)]; picture(shift(fj, 0, .5), w / 2, .9, w - .25, .2, 'tickets', .01)
def diner():
    s = SOL; red = 0x9a241e; shell(floor=TILES, ftint=0xffffff, wall=PLASTER, wtint=0xd8cdb4, dado=(1.02, WTILE, 0xffffff, 0x9a241e), header=0xcfc4aa, frame=0x8f9496, fgloss=.6); lights(2, 1, sx=1.2, sy=.3, x0=3.9, x1=3.9, y0=2.4, y1=6.2, e=2.6, col=(1, .93, .83)); r = random.Random(23)
    c = s['counter']; fr = Frame(c['x1'], c['d0'], 1, 0); L = c['d1'] - c['d0']; dp = c['x1'] - c['x0']; h = c['h']
    box(fr, 0, L, -dp, -.12, 0, h - .06, METAL, 0xb8bcbe, .7, 'tu'); [box(fr, 0, L, -.12, -.11, z, z + .05, PLAIN, red, .5, 'b') for z in (.2, .5, .8)]; box(fr, -.02, L + .02, -dp - .02, .1, h - .06, h, PLAIN, 0xd8d4c8, .6); box(fr, -.025, L + .025, -dp - .02, .108, h - .05, h - .012, METAL, 0xd8dcde, .85, 'tu'); box(fr, 0, L, -.12, .12, .14, .17, METAL, 0xb0b4b6, .7)
    ce = s['counterEnd']; fe = Frame(ce['x0'], ce['d0'], 0, -1); box(fe, 0, ce['x1'] - ce['x0'] + dp, -.3, 0, 0, h - .06, METAL, 0xb8bcbe, .7, 'u'); box(fe, 0, ce['x1'] - ce['x0'] + dp + .1, -.3, .03, h - .06, h, PLAIN, 0xd8d4c8, .6)
    till(P['till'], 90)
    for k in range(5): stool(s[f'stool{k}']['x0'] + .16, s[f'stool{k}']['d0'] + .16, red)
    for k in range(5):
        y = c['d0'] + 1.5 + k * .8
        if k in (1, 3, 4): plate(2.05, y, h, r); mug(2.12, y + .2, h)
        if k % 2 == 0: caddy(1.88, y + .4, h, r)
    lathe(Frame(2.0, 2.45, 1, 0), 0, 0, h, [(.12, 0), (.02, .02), (.02, .1), (.15, .12)], 0xe0e4e6, gloss=.8, seg=12, arc=math.pi); model('carrot_cake', 2.0, 2.45, h + .12, 0, .1, 700, None, 0xb87a3e, .15)
    # Behind the counter: the back bar with its coffee machines, cups, and the menu.
    b = s['backbar']; fb = Frame(0, b['d0'], 1, 0); Lb = b['d1'] - b['d0']; box(fb, 0, Lb, 0, .58, 0, .91, METAL, 0xb4b8ba, .6, 'bu'); box(fb, 0, Lb, 0, .6, .91, .95, METAL, 0xccd0d2, .8, 'b'); quad(fb, [(0, .005, .95), (Lb, .005, .95), (Lb, .005, 1.62), (0, .005, 1.62)], (0, 1, 0), WTILE, 0xffffff, .5)
    for a in (.5, 1.15): box(fb, a, a + .5, .12, .5, .95, 1.55, PLAIN, 0x2c2e30, .4, 'bu', front='coffee', mesh=MG)
    box(fb, 1.9, 3.1, .08, .52, .95, 1.12, METAL, 0xc4c8ca, .8, 'b'); box(fb, 3.3, 3.85, .1, .5, .95, 1.27, PLAIN, 0xc8ccce, .6, 'b')
    box(fb, .3, Lb - .3, 0, .26, 1.7, 1.73, METAL, 0xc8ccce, .7, 'b')
    for k in range(15): q = .45 + k * .28; [lathe(shift(fb, q, .13), 0, 0, 1.73 + j * .075, [(.036, 0), (.042, .07)], 0xf2efe6 if k % 4 else 0xc8504a, gloss=.6, seg=7, arc=math.pi) for j in range(r.randint(1, 3))]
    picture(fb, Lb / 2, 2.32, 2.3, .9, 'menu', .03, 0x5a3a24, emit=.12); picture(fb, .55, 2.35, .55, .74, 'posterCoffee', frame=0x222222)
    # Booths against the wall, a lamp over each table.
    for k in range(3):
        b = s[f'booth{k}']; y0, y1 = b['d0'], b['d1']; Lb = b['x1'] - b['x0']; bench(Frame(b['x1'], y0, 0, 1), Lb, red); bench(Frame(b['x0'], y1, 0, -1), Lb, red); m = (y0 + y1) / 2
        f = Frame(b['x0'] + .05, m, 0, -1); box(f, 0, Lb - .05, -.34, .34, .72, .76, PLAIN, 0xd8d4c8, .6); box(f, -.006, Lb - .05, -.346, .346, .728, .752, METAL, 0xd0d4d6, .85, 'tu'); box(f, .6, .68, -.04, .04, 0, .72, METAL, 0xb0b4b6, .7, 'tu')
        caddy(6.45, m, .76, r); lamp(5.95, m, 1.25, red, .28)
        if k != 1: plate(5.75, m - .17, .76, r); mug(5.95, m - .2, .76); plate(5.8, m + .18, .76, r)
        picture(Frame(W, m, -1, 0), 0, 1.75, .8, .6, ['mag0', 'mag2', 'posterCola'][k] if k < 2 else 'posterCola', frame=0x3a2a20) if k == 2 else picture(Frame(W, m, -1, 0), 0, 1.75, .45, .6, ['mag0', 'mag5'][k], frame=0x3a2a20)
    # The hatch to the kitchen, its door, the jukebox.
    fw = Frame(0, D, 0, -1)
    box(fw, 1.3, 3.3, .0, .02, 1.1, 1.95, PLAIN, 0x1a1816, 0, 'b'); [box(fw, 1.25, 3.35, .0, .06, z, z + .05, METAL, 0xc4c8ca, .7, 'b') for z in (1.05, 1.95)]; [box(fw, x - .025, x + .025, 0, .06, 1.05, 2.0, METAL, 0xc4c8ca, .7, 'b') for x in (1.27, 3.33)]
    for k in range(5): plate(1.6 + k * .33, D - .1, 1.1, r) if k in (0, 2, 3) else None
    quad(fw, [(1.35, .025, 1.62), (3.25, .025, 1.62), (3.25, .025, 1.94), (1.35, .025, 1.94)], (0, 1, 0), PLAIN, 0xffd8a0, 0, .35)
    door(fw, .62, .8, 2.05, 0x9a9c9a); jukebox(s['juke'])
    box(WORLD, 5.1, 6.34, -1.35, -.25, .002, .014, PLAIN, 0x2b2a28, 0, 'u')

def wall_ring(fr, a, z, r0, r1, o, tint, seg=20, k0=0, step=1, gloss=.1, emit=0):
    """A ring (a disc with r0 = 0) on a wall, every `step`-th of its `seg` parts."""
    for k in range(k0, seg, step):
        q = [2 * math.pi * (k + e - .5) / seg for e in (0, 1)]; c = [(a - math.sin(q[i]) * r, o, z + math.cos(q[i]) * r) for i, r in ((0, r0), (0, r1), (1, r1), (1, r0))]
        MG.add([fr.at(*v) for v in c], [fr.dir(0, 1, 0)] * 4, [cell_uv('plain', .5, .5)] * 4, lin(tint), GOODS, gloss, emit, [(0, 1, 2, 3)])
def neon(fr, pts, tint, w=.011, o=.05, emit=1.0):
    """A bent tube along pts (a, z) in front of a wall."""
    for (a0, z0), (a1, z1) in zip(pts, pts[1:]):
        L = math.hypot(a1 - a0, z1 - z0); ta, tz = (a1 - a0) / L, (z1 - z0) / L; n = (-tz * w, ta * w); a0, z0, a1, z1 = a0 - ta * w, z0 - tz * w, a1 + ta * w, z1 + tz * w
        quad(fr, [(a0 - n[0], o, z0 - n[1]), (a1 - n[0], o, z1 - n[1]), (a1 + n[0], o, z1 + n[1]), (a0 + n[0], o, z0 + n[1])], (0, 1, 0), GOODS, tint, 0, emit)
def pint(x, y, z, full=1.0):
    f = Frame(x, y, 0, -1); h = .145 * full
    if full > .1: lathe(f, 0, 0, z, [(.029, .006), (.03 + .009 * full, h)], 0xc8821e, gloss=.8, seg=9, arc=math.pi); lathe(f, 0, 0, z + h, [(.039, 0), (.04, .016), (.034, .021), (.001, .022)], 0xf0e6cc, gloss=.1, seg=9, arc=math.pi)
    else: lathe(f, 0, 0, z, [(.029, 0), (.039, .15)], 0x8a8f90, gloss=.9, seg=9, arc=math.pi)
def beermat(x, y, z, tint): f = Frame(x, y, 0, -1); box(f, -.047, .047, -.047, .047, z, z + .003, PLAIN, tint, .05, 'u')

def bar():
    s = SOL; oak, dark, brass, hide = 0x7c4c2c, 0x4c2e1c, 0xb98a42, 0x5a1c18; warm = (1, .66, .36); r = random.Random(31)
    shell(floor=WOOD, ftint=0x94785e, wall=PLASTER, wtint=0x7c5c46, dado=(1.18, LAM, 0x6a4028, 0x3c2416), ceil=PLASTER, ctint=0xb4a48e, skirt=0x24170f, header=0x4a3429, frame=0x22160f, fgloss=.5)
    # Beams under the ceiling.
    for y in (2.4, 4.75, 7.1): box(WORLD, 0, W, -y - .09, -y + .09, H - .16, H, LAM, dark, .15, 'tlr')
    # The bar: panelled oak, a thick worn top with a rounded edge, a brass rail for the feet.
    c = s['counter']; fr = Frame(c['x1'], c['d0'], 1, 0); L = c['d1'] - c['d0']; dp = c['x1'] - c['x0']; h = c['h']
    box(fr, 0, L, -dp, -.14, 0, h - .06, LAM, dark, .25, 'tu'); n = 6
    for k in range(n): a = .06 + k * (L - .12) / n; w = (L - .12) / n; box(fr, a + .05, a + w - .05, -.14, -.12, .22, h - .2, LAM, oak, .35, 'b'); box(fr, a + .11, a + w - .11, -.12, -.108, .28, h - .26, LAM, 0x643c22, .35, 'b')
    box(fr, -.03, L + .03, -dp - .02, .06, h - .06, h, LAM, 0x8e5a34, .75); box(fr, -.03, L + .03, .06, .085, h - .05, h + .012, LAM, dark, .7); box(fr, -.02, L + .02, -.14, -.05, h - .1, h - .06, LAM, dark, .4, 'tb')
    lathe_h(fr, .05, L - .05, -.02, .2, .02, brass); [box(fr, a - .012, a + .012, -.14, -.02, .188, .212, METAL, brass, .7, 'b') for a in (.3, 1.6, 3.0, 4.3)]
    ce = s['counterEnd']; fe = Frame(ce['x0'], ce['d0'], 0, -1); Le = ce['x1'] - ce['x0'] + dp; box(fe, 0, Le, -.3, 0, 0, h - .06, LAM, dark, .25, 'u'); box(fe, -.0, Le + .085, -.3, .05, h - .06, h, LAM, 0x8e5a34, .75); [box(fe, .08 + k * .72, .72 + k * .72, 0, .016, .22, h - .2, LAM, oak, .35, 'b') for k in range(3)]
    till(P['till'], 90)
    # The taps: a brass column across a drip tray, four handles.
    t = Frame(c['x0'] + .2, 3.35, 1, 0); box(t, -.05, .75, -.1, .14, h, h + .015, METAL, 0x8c9092, .6, 'u')
    for a in (.08, .62): lathe(t, a, 0, h, [(.045, 0), (.03, .03), (.026, .3)], brass, gloss=.9, seg=10, arc=math.pi)
    box(t, 0, .7, -.045, .045, h + .3, h + .38, METAL, brass, .85)
    for k, q in enumerate((0x9a1f1a, 0x1f4d7a, 0xd8b04a, 0x24452e)): a = .08 + k * .18; lathe(t, a, .06, h + .22, [(.009, 0), (.012, .1)], 0xc8cccf, gloss=.9, seg=7, arc=math.pi); lathe(t, a, 0, h + .38, [(.01, 0), (.01, .03), (.02, .05), (.026, .2), (.012, .23), (.001, .235)], q, gloss=.7, seg=9, arc=math.pi)
    # What stands on it.
    for y in (2.99, 3.79, 4.59, 5.39): beermat(2.1, y, h, 0xe6dcc0)  # where whoever sits there sets his glass down (crowd.ts COUNTER)
    for y, k in ((2.28, .05), (5.78, .35)): beermat(2.0, y, h, 0xe6dcc0); pint(2.0, y, h + .003, k)
    for y in (2.72, 4.95): lathe(Frame(1.86, y, 1, 0), 0, 0, h, [(.05, 0), (.085, .045), (.08, .045), (.001, .03)], 0x3a2416, gloss=.5, seg=10, arc=math.pi)
    [lathe(Frame(1.72 + (k % 3) * .085, 5.45 + (k // 3) * .085, 1, 0), 0, 0, h, [(.028, 0), (.037, .13)], 0xaab2b4, gloss=.95, seg=8, arc=math.pi) for k in range(9)]
    box(Frame(1.9, 5.82, 1, 0), -.1, .1, -.06, .06, h, h + .11, METAL, 0x303234, .5, 'u')
    # Behind it: cupboards, a mirror, three lit shelves of bottles between posts, a carved head.
    b = s['backbar']; fb = Frame(b['x0'], b['d0'], 1, 0); Lb = b['d1'] - b['d0']; box(fb, 0, Lb, 0, .52, 0, .9, LAM, dark, .25, 'bu'); box(fb, -.0, Lb, 0, .55, .9, .95, LAM, 0x8e5a34, .7, 'b'); n = 6
    for k in range(n): a = k * Lb / n; box(fb, a + .05, a + Lb / n - .05, .52, .54, .1, .82, LAM, oak, .35, 'b'); box(fb, a + Lb / n - .13, a + Lb / n - .1, .54, .57, .55, .7, METAL, brass, .8, 'b')
    top = 2.36; quad(fb, [(.12, .02, .95), (Lb - .12, .02, .95), (Lb - .12, .02, top), (.12, .02, top)], (0, 1, 0), PLAIN, 0x54483c, .95)
    for a in (0, Lb / 3 - .05, 2 * Lb / 3 - .05, Lb - .12): box(fb, a, a + (.12 if a in (0, Lb - .12) else .1), 0, .3, .95, top, LAM, oak, .35, 'bu')
    box(fb, -.0, Lb, 0, .34, top, top + .2, LAM, dark, .35, 'b'); box(fb, 0, Lb, 0, .4, top + .2, top + .25, LAM, 0x8e5a34, .5, 'b'); picture(shift(fb, 0, .34), Lb / 2, top + .1, 1.35, .16, 'boardWine', .004, emit=.25)
    for k in range(3):
        a0, a1 = k * Lb / 3 + (.12 if k == 0 else .05), (k + 1) * Lb / 3 - (.12 if k == 2 else .05)
        for j, z in enumerate((.97, 1.38, 1.8)):
            if j: box(fb, a0, a1, .02, .25, z - .025, z, LAM, 0x5e3a22, .4, 'blr')
            quad(fb, [(a0, .024, z + .0), (a1, .024, z + .0), (a1, .024, z + .1), (a0, .024, z + .1)], (0, 1, 0), PLAIN, 0xffa04a, 0, .5); PANELS.append(((.14), b['d0'] + (a0 + a1) / 2, z + .36, .08, a1 - a0, 1.5, warm))
            row(shift(fb, 0, .22), a0 + .05, a1 - .05, z, .1, .36, BOOZE, r, .18)
    # The booths, a low lamp over each table, prints between them.
    for k in range(2):
        q = s[f'booth{k}']; y0, y1 = q['d0'], q['d1']; Lq = q['x1'] - q['x0']; bench(Frame(q['x1'], y0, 0, 1), Lq, hide, (0x74492e, dark)); bench(Frame(q['x0'], y1, 0, -1), Lq, hide, (0x74492e, dark)); m = (y0 + y1) / 2
        f = Frame(q['x0'] + .05, m, 0, -1); box(f, 0, Lq - .05, -.33, .33, .71, .76, LAM, 0x8e5a34, .7); box(f, .55, .67, -.06, .06, 0, .71, LAM, dark, .3, 'tu'); box(f, .36, .86, -.2, .2, .0, .05, LAM, dark, .3, 'u')
        lamp(5.95, m, 1.3, 0x6a3a18, .62, warm); beermat(5.7, m - .16, .76, 0xe6dcc0); pint(5.7, m - .16, .763, .7 if k else .05); beermat(6.05, m + .15, .76, 0x9a2a20); pint(6.05, m + .15, .763, .3); lathe(Frame(6.4, m, 1, 0), 0, 0, .76, [(.04, 0), (.04, .07), (.034, .09)], 0xb05a20, gloss=.7, seg=9, arc=math.pi)
        if k: g = Frame(W, m, -1, 0); box(g, -.5, .5, 0, .03, 1.42, 2.12, METAL, brass, .8, 'b'); quad(g, [(-.45, .034, 1.47), (.45, .034, 1.47), (.45, .034, 2.07), (-.45, .034, 2.07)], (0, 1, 0), PLAIN, 0x4a4640, 1)
        else: picture(Frame(W, m, -1, 0), 0, 1.78, .62, .83, 'posterCola', frame=0x1c120c)
        g = Frame(W, y1 + .05, -1, 0); box(g, -.25, .25, 0, .012, 1.64, 2.08, METAL, 0x8c8a84, .4, 'b'); quad(g, [(-.24, .014, 1.65), (.24, .014, 1.65), (.24, .014, 2.07), (-.24, .014, 2.07)], (0, 1, 0), gloss=.5, cell=['label10', 'label11'][k], uv=[(0, 0), (.5, 0), (.5, 1), (0, 1)])
    for k in range(4): stool(s[f'stool{k}']['x0'] + .16, s[f'stool{k}']['d0'] + .16, hide)
    # Lamps along the bar, and small ones let into the ceiling.
    for x, y, e in ((3.9, 1.35, 5), (3.95, 3.5, 5), (3.95, 5.7, 5), (1.05, 2.6, 3.6), (1.05, 5.0, 3.6), (1.1, 8.1, 4.5), (5.6, 8.1, 4.5)): lathe(Frame(x, y, 0, -1), 0, 0, H - .014, [(.095, 0), (.095, .014)], brass, gloss=.6, seg=12, arc=math.pi); disc_under(x, y, H - .012, .085); PANELS.append((x, y, H - .03, .26, .26, e, (1, .78, .52)))
    for y in (2.3, 3.7, 5.1): lamp(1.9, y, 1.08, 0x6a3a18, .5, warm)
    # (Their shades are open at the top, and a strip on the back bar shines up the wall.)
    PANELS.extend((x, y, H - .75, .16, .16, 16, (1, .74, .48), 'up') for x, y in ((1.9, 2.3), (1.9, 3.7), (1.9, 5.1), (5.95, 2.6), (5.95, 4.6), (4.0, 6.2))); PANELS.append((.3, 3.7, 2.45, .1, 3.6, 2.6, (1, .74, .48), 'up'))
    # The pool table under its long shade, a game left standing on it.
    p = s['pool']; f = Frame(p['x0'], p['d1'], 0, -1); Lp, dq, hp = p['x1'] - p['x0'], p['d1'] - p['d0'], p['h']
    for a in (.12, Lp - .3):
        for o in (.12, dq - .3): box(f, a, a + .18, o, o + .18, 0, .5, LAM, dark, .35, 'tu')
    box(f, .04, Lp - .04, .04, dq - .04, .48, hp - .05, LAM, oak, .4, 't'); rail_ = .12
    for a0, a1, o0, o1 in ((0, Lp, 0, rail_), (0, Lp, dq - rail_, dq), (0, rail_, rail_, dq - rail_), (Lp - rail_, Lp, rail_, dq - rail_)): box(f, a0, a1, o0, o1, hp - .06, hp, LAM, 0x7a4526, .7)
    green = 0x1f6b4a; box(f, rail_, Lp - rail_, rail_, dq - rail_, hp - .07, hp - .045, PLAIN, green, 0, 'fblru')
    for a0, a1, o0, o1 in ((rail_, Lp - rail_, rail_, rail_ + .04), (rail_, Lp - rail_, dq - rail_ - .04, dq - rail_), (rail_, rail_ + .04, rail_ + .04, dq - rail_ - .04), (Lp - rail_ - .04, Lp - rail_, rail_ + .04, dq - rail_ - .04)): box(f, a0, a1, o0, o1, hp - .045, hp - .008, PLAIN, 0x1a5a3e, 0, 'u')
    for a in (rail_ + .01, Lp / 2, Lp - rail_ - .01):
        for o in (rail_ + .01, dq - rail_ - .01): disc(f, a, o, hp + .002, .058, 'plain', 0x0a0806, 12, .1)
    for a, o, q in ((.62, .42, 0xf2eee2), (1.02, .8, 0xd8b020), (1.3, .5, 0x1c3f9a), (1.62, .72, 0xc02018), (1.72, .36, 0x18181a), (1.9, .85, 0x5a2a7a), (1.46, .93, 0xe07018)): lathe(f, a, o, hp - .045, [(.012, 0), (.026, .012), (.03, .03), (.026, .046), (.014, .057), (.001, .06)], q, gloss=.95, seg=9, arc=math.pi)
    cue = Frame(*f.at(.2, dq - .16, 0)[:2], .34, -.94, hp); box(cue, 0, 1.45, -.011, .011, .004, .026, PLAIN, 0xc89a5c, .7)
    ax, ay = (p['x0'] + p['x1']) / 2, (p['d0'] + p['d1']) / 2; g = Frame(ax, ay, 0, -1); zl = 1.72
    for o, no in ((.2, 1), (-.2, -1)): quad(g, [(-.62, o, zl), (.62, o, zl), (.55, o * .4, zl + .2), (-.55, o * .4, zl + .2)][:: no], (0, no, .5), PLAIN, 0x17513a, .5)
    for a, no in ((.62, 1), (-.62, -1)): quad(g, [(a, .2, zl), (a, -.2, zl), (a * .887, -.08, zl + .2), (a * .887, .08, zl + .2)][:: no], (no, 0, .4), PLAIN, 0x17513a, .5)
    box(g, -.55, .55, -.08, .08, zl + .19, zl + .21, METAL, brass, .8); quad(g, [(-.58, -.17, zl + .012), (.58, -.17, zl + .012), (.58, .17, zl + .012), (-.58, .17, zl + .012)], (0, 0, -1), PLAIN, 0xffe6bc, 0, 1); PANELS.append((ax, ay, zl - .02, 1.1, .32, 1.35, (1, .84, .6))); [box(g, a - .006, a + .006, -.006, .006, zl + .2, H, METAL, brass, .6, 'tu') for a in (-.45, .45)]
    # The back wall: the way to the yard, cues in their rack, a glass in neon, the jukebox.
    fw = Frame(0, D, 0, -1); door(fw, .75, .85, 2.05, 0x4a2c1a); picture(fw, .75, 2.38, .36, .16, 'exit', .03, emit=.5)
    box(fw, 1.75, 2.75, 0, .05, .55, .62, LAM, oak, .4, 'b'); box(fw, 1.75, 2.75, 0, .05, 1.62, 1.69, LAM, oak, .4, 'b')
    for k in range(6): a = 1.85 + k * .16; k != 2 and (box(fw, a - .013, a + .013, .05, .076, .6, 1.2, PLAIN, 0x2c1a12, .6, 'bu'), box(fw, a - .009, a + .009, .054, .072, 1.2, 2.02, PLAIN, 0xc89a5c, .6, 'bu'))
    nx, nz = 3.95, 2.02; pink, blue = 0xff4a6a, 0x48c8ff; neon(fw, [(nx - .33, nz + .3), (nx + .33, nz + .3), (nx, nz - .06), (nx - .33, nz + .3)], blue); neon(fw, [(nx, nz - .06), (nx, nz - .42)], blue); neon(fw, [(nx - .2, nz - .42), (nx + .2, nz - .42)], blue); neon(fw, [(nx + .06, nz + .12), (nx + .3, nz + .5)], pink); n = 10; neon(fw, [(nx + .02 + math.sin(2 * math.pi * k / n) * .055, nz + .14 + math.cos(2 * math.pi * k / n) * .055) for k in range(n + 1)], pink)
    PANELS.append((nx, D - .16, nz + .1, .7, .1, .5, (.55, .6, 1))); jukebox(s['juke']); PANELS.append(((s['juke']['x0'] + s['juke']['x1']) / 2, s['juke']['d0'] - .12, 1.35, .6, .12, 1.0, (1, .5, .25)))
    # Darts on the wall by the table.
    w = Frame(W, 7.55, -1, 0); z = 1.73; box(w, -.42, .42, 0, .03, z - .45, z + .45, LAM, dark, .2, 'b'); wall_ring(w, 0, z, 0, .235, .045, 0x121212, 20); wall_ring(w, 0, z, .02, .17, .05, 0xe6dcc0, 20, 0, 2); wall_ring(w, 0, z, .02, .17, .05, 0x1a1a1a, 20, 1, 2)
    for r0, r1 in ((.095, .107), (.16, .172)): wall_ring(w, 0, z, r0, r1, .053, 0xb02a20, 20, 0, 2); wall_ring(w, 0, z, r0, r1, .053, 0x1f6b3a, 20, 1, 2)
    wall_ring(w, 0, z, 0, .02, .054, 0x1f6b3a, 10); wall_ring(w, 0, z, 0, .01, .056, 0xb02a20, 8); picture(w, .85, 1.75, .5, .31, 'signCard', frame=0x1c120c); PANELS.append((W - .5, 7.55, 2.75, .3, .3, 1.1, warm))
    box(WORLD, 5.1, 6.34, -1.35, -.25, .002, .014, PLAIN, 0x2b2a28, 0, 'u')

CLOTH = [0x24262b, 0x3a4658, 0x6a5a48, 0x8a8478, 0xb8ae9c, 0x5a2c28, 0x2f4238, 0x7a8a98, 0xd8d2c4, 0x46382c, 0x9a4a34, 0x2a3a5a, 0xc8a468, 0x50545a]
def garment(fr, a, z, r, L=.72, wide=.42, tint=None, face=False):
    """A garment on a hanger from a rail at z: seen edge on (or, `face`, its front): shoulders, folds, an uneven hem."""
    t = lin(tint or r.choice(CLOTH)); L *= r.uniform(.85, 1.15); m = MG; n = 5; rows = [(0, .18, .3), (.06, .92, .8), (.35, .9, 1), (.7, .97, 1), (1, 1.06, 1)]
    for side in (-1, 1):
        pts, nr, uv = [], [], []; ph = r.uniform(0, 6)
        for v, w, th in rows:
            for k in range(n):
                u = (k / (n - 1) - .5) * wide * w; fold = (math.sin(k * 2.1 + ph) * .012 * v + .016 * th) * side; pts.append(fr.at(a + u, fold, z - .05 - v * L) if face else fr.at(a + fold, u - .0, z - .05 - v * L)); q = math.cos(k * 2.1 + ph) * .5 * v; nr.append(fr.dir(q, side, .15) if face else fr.dir(side, q, .15)); uv.append(cell_uv('plain', .5, .5))
        m.add(pts, nr, uv, t, GOODS, .02, 0, [(i * n + k, i * n + k + 1, i * n + n + k + 1, i * n + n + k)[:: (1 if (side > 0) != face else -1)] for i in range(len(rows) - 1) for k in range(n - 1)])
def rail(fr, wide, z, r, step=.055, deep=.24, **k):
    L = wide; lathe_h(fr, 0, L, deep, z)
    a = .05
    while a < L - .05:
        tint = r.choice(CLOTH)
        for _ in range(r.randint(2, 6)):
            if a > L - .05: break
            garment(shift(fr, 0, deep), a, z, r, tint=tint, **k); a += step * r.uniform(.8, 1.3)
        a += r.uniform(0, .1)
def lathe_h(fr, a0, a1, o, z, rad=.014, tint=0xc4c8ca): box(fr, a0, a1, o - rad, o + rad, z - rad, z + rad, METAL, tint, .8)
def stack(fr, a, o, z, r, n=None, w=.27):
    t = r.choice(CLOTH)
    for k in range(n or r.randint(2, 6)):
        if r.random() < .3: t = r.choice(CLOTH)
        j = r.uniform(-.012, .012); q = shift(fr, a + j, o); h = .032; pts, nr = [], []; prof = [(-.02, 0), (.0, .008), (.006, .016), (0, .026), (-.02, h)]
        for (oo, zz) in prof:
            for x in (0, .02, w - .02, w): e = .012 if x in (0, w) else 0; pts.append(q.at(x, oo - e, z + k * h + zz)); nr.append(q.dir(-.7 if x == 0 else .7 if x == w else 0, 1, (zz - .016) * 40))
        MG.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(t), GOODS, .02, 0, [(4 * i + x, 4 * i + x + 1, 4 * i + x + 5, 4 * i + x + 4) for i in range(4) for x in range(3)])
    box(shift(fr, a, o), .004, w - .004, -.32, -.02, z, z + (k + 1) * h, GOODS, t, .02, 'u', mesh=MG)
def figure(x, y, face, tint, legs, r):
    """A shop's dummy on its stand, dressed."""
    f = Frame(x, y, math.sin(face), -math.cos(face)); m = MG
    def tube(prof, c, gl=.1, sq=.62, dx=0):
        n = 12; pts, nr = [], []
        for i, (rad, z) in enumerate(prof):
            for k in range(n): q = 2 * math.pi * k / n; w = 1 + (.03 * math.sin(q * 5 + z * 9) if gl < .1 else 0); pts.append(f.at(dx + math.sin(q) * rad * w, math.cos(q) * rad * sq * w, z)); nr.append(f.dir(math.sin(q) * sq, math.cos(q), .1))
        m.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(c), GOODS, gl, 0, [(i * n + k, i * n + (k + 1) % n, i * n + n + (k + 1) % n, i * n + n + k) for i in range(len(prof) - 1) for k in range(n)])
    skin = 0xe8e4da; disc(f, 0, 0, .012, .19, 'plain', 0xb8bcbe, 14); tube([(.09, .0), (.1, .06), (.062, .1), (.075, .4), (.095, .78), (.1, .9)], legs, .05, 1, -.095); tube([(.09, .0), (.1, .06), (.062, .1), (.075, .4), (.095, .78), (.1, .9)], legs, .05, 1, .095); tube([(.175, .84), (.17, .95), (.155, 1.05), (.19, 1.3), (.2, 1.4), (.13, 1.47), (.06, 1.5)], tint, .05)
    for q in (-1, 1): tube([(.045, .84), (.055, 1.05), (.065, 1.36), (.05, 1.42)], tint, .05, 1, q * .225); tube([(.03, .74), (.036, .84)], skin, .4, .7, q * .225)
    tube([(.05, 1.46), (.05, 1.54), (.075, 1.59), (.092, 1.67), (.088, 1.75), (.05, 1.8), (.001, 1.81)], skin, .4, 1.15)

def clothes():
    s = SOL; shell(floor=WOOD, ftint=0xffffff, wall=PLASTER, wtint=0xe2ddd2, header=0xd8d2c6, frame=0x1c1d1e, fgloss=.35); r = random.Random(31)
    for a, b in ((1.7, 1.8), (4.7, 1.8), (1.7, 4.6), (4.7, 4.6), (3.2, 6.6)): PANELS.append((a, b, H - .02, .5, .5, 2.5, (1, .92, .8))); [lathe(Frame(a + q * .25, b, 0, -1), 0, 0, H - .16, [(.05, 0), (.05, .12), (.02, .16)], 0x1c1d1e, gloss=.3, seg=10, arc=math.pi) or disc_under(a + q * .25, b, H - .155, .045) for q in (-1, 1)]
    for y in (1.8, 4.6): box(WORLD, .4, W - .4, -y - .012, -y + .012, H - .03, H - .005, PLAIN, 0x1c1d1e, .2)
    w = s['railL']; fl = Frame(0, w['d0'], 1, 0); L = w['d1'] - w['d0']; quad(fl, [(0, .01, .0), (L, .01, .0), (L, .01, 2.15), (0, .01, 2.15)], (0, 1, 0), LAM, 0xb8966e, .1)
    n = 3
    for k in range(n):
        q = shift(fl, k * L / n, 0); rail(q, L / n - .05, 1.98, r, deep=.3); rail(q, L / n - .05, 1.02, r, deep=.3, L=.66) if k != 1 else [stack(q, .06 + i * .33, .42, .5 + j * .36, r) for i in range(4) for j in range(2)]
        for a in (0, L / n - .05): box(q, a, a + .03, .02, .45, 0, 2.1, LAM, 0xb48e66, .15, 'bu')
        if k == 1: [box(q, 0, L / n - .03, .02, .45, z - .03, z, LAM, 0xb48e66, .15, 'b') for z in (.5, .86, 1.16)]
    w = s['shelfR']; L = w['d1'] - w['d0']; fr = Frame(W, w['d1'], -1, 0); n = 4
    for k in range(n):
        q = shift(fr, k * L / n, 0); quad(q, [(0, .01, 0), (L / n, .01, 0), (L / n, .01, 2.1), (0, .01, 2.1)], (0, 1, 0), LAM, 0xb8966e, .1)
        for z in (.2, .58, .96, 1.34, 1.72): box(q, 0, L / n, .01, .42, z - .03, z, LAM, 0xb48e66, .2, 'b'); [stack(q, .05 + i * .31, .4, z, r, w=.27) for i in range(3) if r.random() < .93]
        box(q, -.015, .015, 0, .43, 0, 2.1, LAM, 0xb48e66, .15, 'bu')
    box(shift(fr, L, 0), -.015, .015, 0, .43, 0, 2.1, LAM, 0xb48e66, .15, 'bu')
    a = s['rackA']; f = Frame((a['x0'] + a['x1']) / 2, a['d0'], 1, 0); L = a['d1'] - a['d0']; rail(f, L, 1.36, r, deep=0, L=.8)
    for q in (0.0, L): lathe_v = [box(f, q - .012, q + .012, -.012, .012, .05, 1.37, METAL, 0xc4c8ca, .8, 'u'), box(f, q - .014, q + .014, -.28, .28, .03, .058, METAL, 0xc4c8ca, .8)]
    t = s['table']; f = Frame(t['x0'], t['d0'], 0, -1); tw, tl = t['x1'] - t['x0'], t['d1'] - t['d0']; box(f, 0, tw, -tl, 0, .74, .8, LAM, 0xa07a52, .35); [box(f, x, x + .06, -y - .06, -y, 0, .74, LAM, 0xb48e66, .2, 'tu') for x in (.03, tw - .09) for y in (.03, tl - .09)]; [stack(Frame(t['x0'], t['d0'], 0, -1), .05 + i * .31, -.04, .8, r, w=.28) for i in range(3)]; [stack(Frame(t['x1'], t['d1'], 0, 1), .05 + i * .31, -.04, .8, r, w=.28) for i in range(3)]; [stack(Frame(t['x1'], t['d0'] + .4, 1, 0), .02 + i * .4, -.03, .8, r, w=.3) for i in range(2)]
    c = s['counter']; f = Frame(c['x0'], c['d0'], 0, -1); L = c['x1'] - c['x0']; dp = c['d1'] - c['d0']; h = c['h']; box(f, 0, L, -dp, 0, 0, h - .05, LAM, 0x8a6a48, .2, 'tu'); box(f, 0, L + .03, -dp, .03, h - .05, h, PLAIN, 0xe4e0d8, .6); till(P['till'], 0); stack(f, .5, -.12, h, r, 3); box(f, 1.0, 1.24, -.3, -.1, h, h + .3, PLAIN, 0xc8a878, .1, 'u')
    fw = Frame(0, D, 0, -1); [garment(shift(fw, .6 + k * .62, .07), 0, 2.35, r, L=.78, wide=.52, face=True) for k in range(4)]
    for k in range(4): box(fw, .45 + k * .62, .75 + k * .62, .0, .08, 2.34, 2.355, METAL, 0x1c1d1e, .3)
    # Fitting rooms: walls, curtains on rings, a long mirror between them.
    q = s['fitting']; f = Frame(q['x0'], q['d0'], 0, -1); L = q['x1'] - q['x0']; hh = q['h']; [box(f, a, b, -(q['d1'] - q['d0']), 0, 0, hh, PLAIN, 0xd8d2c6, .1, 'b') for a, b in ((0, .08), (.95, 1.85), (2.72, L))]; box(f, 0, L, -.04, 0, 2.1, hh, PLAIN, 0xd8d2c6, .1, 'u')
    for a0, a1 in ((.1, .93), (1.87, 2.7)):
        lathe_h(f, a0, a1, .0, 2.08); m = MG; n = 26; pts, nr = [], []
        for v in (0, 1):
            for k in range(n + 1): u = k / n; pts.append(f.at(a0 + (a1 - a0) * u, -.02 + .035 * math.sin(u * 38), 2.06 - v * 1.86)); nr.append(f.dir(-math.cos(u * 38) * .9, .6, 0))
        m.add(pts, nr, [cell_uv('plain', .5, .5)] * len(pts), lin(0x6a2f2a), GOODS, .02, 0, [(k, n + 1 + k, n + 2 + k, k + 1) for k in range(n)])
    box(f, 1.08, 1.72, 0, .03, .25, 2.0, LAM, 0x5a4028, .3, 'b'); quad(f, [(1.13, .032, .3), (1.67, .032, .3), (1.67, .032, 1.95), (1.13, .032, 1.95)], (0, 1, 0), PLAIN, 0x20262a, 1)
    for x, y, a, t, l in ((1.25, .62, .15, 0x7a2f28, 0x24262b), (2.25, .6, -.1, 0x2a3a5a, 0xb0a184), (3.2, .64, -.3, 0xc8c0ae, 0x3a4658)): figure(x, y, a, t, l, r)
    box(WORLD, 5.1, 6.34, -1.35, -.25, .002, .014, PLAIN, 0x2b2a28, 0, 'u')

ARMS = None
def arm(kind, f, a, o, z, left=True, up=False, tint=1):
    """One of the game's own weapons (arms.ts), its side to the looker: its muzzle to the left (or right), or `up`; or lying flat on a shelf."""
    global ARMS
    ARMS = ARMS or json.load(open(f'{OUT}/arms.json')); g = ARMS[kind]; p, q, c = (np.array(g[k]).reshape(-1, 3) for k in 'pnc')
    def turn(v):  # the weapon's (x to its left, y up, z along the barrel) to (a, o, z)
        x, y, zz = v[:, 0], v[:, 1], v[:, 2]; s = -1 if left else 1
        if up == 'flat': return np.stack([s * zz, y, x * s], 1)
        if up: return np.stack([-y, x, zz], 1)
        return np.stack([s * zz, -x * s, y], 1)
    P3, N3 = turn(p), turn(q); b = len(MG.p); MG.p += [f.at(a + v[0], o + v[1], z + v[2]) for v in P3]; MG.n += [f.dir(*v) for v in N3]; MG.uv += [cell_uv('plain', .5, .5)] * len(p); MG.t += [[float(k) for k in np.minimum(1, v * tint)] for v in c]; MG.m += [(GOODS, .55, 0)] * len(p)
    for t in np.array(g['i']).reshape(-1, 3):
        w = np.cross(P3[t[1]] - P3[t[0]], P3[t[2]] - P3[t[0]]); MG.f.append(tuple(b + int(k) for k in (t if np.dot(w, N3[t].sum(0)) < 0 else t[::-1])))  # (a, o, z is left-handed)

def guns():
    s = SOL; shell(floor=LINO, ftint=0xb0a898, wall=PLASTER, wtint=0xc2b69c, dado=(1.05, LAM, 0x5e4630, 0x2a2420), header=0x8f836c, frame=0x1c1d1e, fgloss=.3); r = random.Random(41); lights(2, 1, sx=1.3, sy=.32, x0=2.5, x1=2.5, y0=1.9, y1=4.5, e=2.3, col=(1, .93, .82))
    # The wall he stands before: long guns on pegs over a run of drawers, lit from above.
    fw = Frame(0, D, 0, -1); quad(fw, [(.1, .02, .95), (W - .1, .02, .95), (W - .1, .02, 2.55), (.1, .02, 2.55)], (0, 1, 0), PEG, 0x8a7a64, .1); box(fw, .06, W - .06, .0, .05, 2.55, 2.6, LAM, 0x3e2c1e, .3, 'b')
    rows = [(2.32, ['sniper', 'rifle', 'rifle', 'rifle']), (2.02, ['rifle', 'shotgun', 'shotgun', 'rifle']), (1.74, ['shotgun', 'rifle', 'sniper', 'shotgun']), (1.46, ['smg', 'smg', 'smg', 'smg', 'smg', 'smg', 'smg']), (1.16, ['pistol'] * 10)]
    for z, ks in rows:
        w = (W - .5) / len(ks)
        for k, kind in enumerate(ks):
            a = .25 + w * (k + .5); lo = {'sniper': .37, 'rifle': .22, 'shotgun': .25, 'smg': .16, 'pistol': .09}[kind]; arm(kind, fw, a + lo, .075, z, tint=.42)
            for q in ((-.2, .2) if len(ks) < 5 else (0,)): box(fw, a + q - .006, a + q + .006, .02, .1, z - .045, z - .033, METAL, 0xc8ccce, .5, 'b')
            quad(fw, [(a - .05, .026, z - .15), (a + .03, .026, z - .15), (a + .03, .026, z - .11), (a - .05, .026, z - .11)], (0, 1, 0), cell='tickets', uv=[(.1, 0), (.2, 0), (.2, 1), (.1, 1)], mesh=MG)
    PANELS.append((W / 2, D - .95, H - .08, 4.2, .12, 2.6, (1, .9, .74))); box(fw, .4, W - .4, .68, .82, H - .06, H, PLAIN, 0x1c1d1e, .2, 't')
    b = s['backbar']; box(fw, 0, W, 0, .4, 0, b['h'] - .04, LAM, 0x4a3422, .2, 'bu'); box(fw, 0, W, 0, .42, b['h'] - .04, b['h'], LAM, 0x6b4a30, .45, 'b')
    for k in range(6):
        for z in (.08, .34, .6): a = .04 + k * (W - .08) / 6; box(fw, a + .02, a + (W - .08) / 6 - .02, .4, .415, z, z + .23, LAM, 0x5e432c, .3, 'b'); box(fw, a + .34, a + .46, .415, .435, z + .11, z + .125, METAL, 0xb8bcbe, .6, 'b')
    for k in range(13):
        a = .2 + k * .36
        for j in range(r.randint(1, 4)): box(shift(fw, a + r.uniform(-.01, .01), .3), 0, .17, -.1, 0, b['h'] + j * .078, b['h'] + .075 + j * .078, GOODS, 0x2a2a2a, .2, 'bu', front=f'ammo{r.randrange(6)}', mesh=MG, side='plain')
    picture(fw, W / 2, 2.84, 2.6, .3, 'boardGuns', .04, 0x141414, emit=.5)
    # The counter: a glass case with pistols on felt, lit within.
    c = s['counter']; f = Frame(c['x0'], c['d0'], 0, -1); L, dp, h = c['x1'] - c['x0'], c['d1'] - c['d0'], c['h']; box(f, 0, L, -dp, 0, 0, .42, LAM, 0x4a3422, .2, 'u'); quad(f, [(0, -.02, .43), (L, -.02, .43), (L, -dp + .04, .43), (0, -dp + .04, .43)], (0, 0, 1), PLAIN, 0x3a1c1c, 0); quad(f, [(0, -dp + .04, .42), (L, -dp + .04, .42), (L, -dp + .04, h - .05), (0, -dp + .04, h - .05)], (0, 1, 0), PLAIN, 0x6a5a48, .1); box(f, 0, L, -dp + .04, -.12, .72, .73, PLAIN, 0x9ab0b0, .8, 'b')
    for z, o in ((.45, -.26), (.75, -.34)):
        for k in range(9): arm('pistol' if (k + int(z > .5)) % 4 else 'smg', f, .3 + k * .43, o, z, up='flat', tint=.5)
    for a in (0, L / 3, 2 * L / 3, L): box(f, max(0, a - .012), min(L, a + .012), -.03, 0, .42, h - .05, METAL, 0xb8bcbe, .6, 'btu')
    box(f, 0, L, -dp, .02, h - .05, h, PLAIN, 0x24211e, .75, ''); box(f, L - .02, L, -dp, 0, .42, h, LAM, 0x4a3422, .2, 'btu'); glass(f, .012, L - .012, -.008, .43, h - .055); quad(f, [(.05, -.05, h - .055), (.05, -.08, h - .055), (L - .05, -.08, h - .055), (L - .05, -.05, h - .055)], (0, 0, -1), PLAIN, 0xfff2dc, 0, 1); PANELS.append((L / 2, c['d0'] + .1, h - .075, L - .2, .05, 1.6, (1, .92, .78)))
    till(P['till'], 0); box(f, 1.6, 2.5, -.45, -.08, h, h + .006, PLAIN, 0x1f3a2a, .02); arm('rifle', f, 2.1, -.24, h + .035, up='flat', tint=.42); [box(shift(f, .5 + k * .2, -.2), 0, .17, -.1, 0, h, h + .076, GOODS, 0x2a2a2a, .2, 'u', front=f'ammo{k}', mesh=MG, side='plain') for k in range(3)]
    # Long guns stood in a rack along the wall, a chain across them.
    w = s['rackL']; fl = Frame(0, w['d0'], 1, 0); L = w['d1'] - w['d0']; quad(fl, [(0, .01, 0), (L, .01, 0), (L, .01, 2.0), (0, .01, 2.0)], (0, 1, 0), LAM, 0x5e432c, .2); box(fl, 0, L, 0, .34, .0, .32, LAM, 0x4a3422, .2, 'bu'); box(fl, 0, L, 0, .16, 1.12, 1.17, LAM, 0x6b4a30, .3, 'b'); [box(fl, a, a + .03, 0, .34, 0, 2.05, LAM, 0x4a3422, .2, 'bu') for a in (0, L - .03)]; box(fl, 0, L, 0, .34, 2.0, 2.05, LAM, 0x4a3422, .2, 'b')
    for k in range(13): arm(['shotgun', 'rifle', 'sniper', 'shotgun'][k % 4], fl, .18 + k * .2, .19, .32 + {'shotgun': .26, 'rifle': .26, 'sniper': .28}[['shotgun', 'rifle', 'sniper', 'shotgun'][k % 4]], up=True, tint=.42)
    lathe_h(fl, .03, L - .03, .26, .95, .006, 0xd0d4d6)
    # Cartridges by the shelf-full, boots and bags under them.
    w = s['shelfR']; L = w['d1'] - w['d0']; fr = Frame(W, w['d1'], -1, 0); n = 3; dw = w['x1'] - w['x0']
    for k in range(n):
        shelves(shift(fr, k * L / n, 0), L / n, dw, [.16, .56, .92, 1.26, 1.6], 2.05, [('packet', [f'ammo{i}' for i in range(6)], .16, .1, .1)], 140 + k, back=PEG, tint=0x8a7a64, frame=0x3a3c3e)
        for z in (.16, .56, .92, 1.26, 1.6): [packet(shift(fr, k * L / n, dw - .1), .04 + j * .168, 0, z + .105, .16, .095, .1, f'ammo{r.randrange(6)}', r) for j in range(6) if r.random() < .55]
    # The case in the middle: knives and grenades under glass.
    t = s['case']; tw, tl = t['x1'] - t['x0'], t['d1'] - t['d0']; h = t['h']; f = Frame(t['x0'], t['d0'], 0, -1); box(f, 0, tw, -tl, 0, 0, .7, LAM, 0x4a3422, .2, 'tu'); quad(f, [(0, 0, .7), (tw, 0, .7), (tw, -tl, .7), (0, -tl, .7)], (0, 0, 1), PLAIN, 0x24382c, .02)
    for a in (0, tw - .025):
        for o in (0, -tl + .025): box(f, a, a + .025, o - .025, o, .7, h, METAL, 0xb8bcbe, .6, 'tu')
    for a0, a1, o0, o1 in ((0, tw, -.025, 0), (0, tw, -tl, -tl + .025), (0, .025, -tl, 0), (tw - .025, tw, -tl, 0)): box(f, a0, a1, o0, o1, h - .025, h, METAL, 0xb8bcbe, .6)
    fs = Frame(t['x0'], t['d1'], -1, 0); q = Frame(t['x1'], t['d0'], 1, 0)
    for k in range(7): arm('knife', shift(q, .2 + k * .24, -.2), 0, 0, .73, up='flat', tint=.42) if k % 2 else arm('pistol', shift(q, .2 + k * .24, -.2), 0, 0, .73, up='flat', tint=.5)
    for k in range(5): arm('grenade', fs, .3 + k * .28, -.25, .71, tint=.45)
    for fg, a in ((f, tw), (Frame(t['x1'], t['d1'], 0, 1), tw), (fs, tl), (q, tl)): glass(fg, .02, a - .02, -.005, .7, h - .025)
    quad(f, [(.02, -.02, h - .008), (tw - .02, -.02, h - .008), (tw - .02, -tl + .02, h - .008), (.02, -tl + .02, h - .008)], (0, 0, 1), PLAIN, 0xffffff, 1, 0, uv=[(0, 0), (1, 0), (1, 1), (0, 1)], mesh=MV)
    # Paper targets, bars inside the window, a mat at the door.
    for k, x in enumerate((.62, 1.02, 1.42)): picture(Frame(0, 0, 1, 0), 5.4 + k * .52 if k < 1 else 5.4 + k * .52, 1.75, .44, .66, 'target')
    picture(Frame(W, 5.6, -1, 0), 0, 1.8, .5, .67, 'target', frame=0x222222); picture(Frame(W, 6.5, -1, 0), 0, 1.9, .5, .31, 'signCard', frame=0x222222)
    a0 = P['door']['x'] + P['door']['half'] + .16; n = 17
    for i in range(n + 1): x = a0 + .04 + (W - a0 - .08) * i / n; box(WORLD, x - .008, x + .008, -.17, -.154, F['bulk'] + .05, F['top'] - .05, PLAIN, 0x1a1b1c, .3, 'tu')
    for z in (1.4, 2.2): box(WORLD, a0, W, -.176, -.15, z, z + .025, PLAIN, 0x1a1b1c, .3, 'lr')
    box(WORLD, .28, 1.22, -1.25, -.25, .002, .014, PLAIN, 0x2b2a28, 0, 'u')

MOVING = []  # (part, its mesh, where it stands while it is shut): what is drawn apart from the room
if KIND == 'flat':
    exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'flat_room.py')).read()); flat(); MOVING = [(f'T{i}', m, (0, 0, 0)) for i, m in enumerate(TROPHIES)]
elif KIND == 'bank':
    exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bank_room.py')).read()); bank(); V = P['vault']; MOVING = [('D', MVAULT, (V['x'] + V['half'] * 1.12, 17.75, 0)), ('E', MGATE, (P['gate']['x0'], P['gate']['d'], 0)), ('F', MLOAD, tuple(P['loads'][2]))]
else: {'deli': deli, 'liquor': liquor, 'diner': diner, 'clothes': clothes, 'guns': guns, 'bar': bar}[KIND]()
for m in (MS, MG, *(m for _, m, _ in MOVING)) if MOVING else ():  # every face looks the way its corners' normals do
    for i, f in enumerate(m.f):
        a, b, c = (np.array(m.p[k]) for k in f[:3]); w = np.cross(b - a, c - a)
        if np.dot(w, np.sum([m.n[k] for k in f], 0)) < 0: m.f[i] = f[::-1]

# --- the light ------------------------------------------------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
def pack(size):
    """Every flat face its own place on the map, as large as the room allows."""
    q = [(MS.p[b], MS.p[b + 1], MS.p[b + 3]) for b in MS.quads]; dims = [(math.dist(a, b), math.dist(a, c)) for a, b, c in q]
    for dens in np.arange(90, 20, -1.5):
        cells = sorted(((max(2, math.ceil(max(w, h) * dens)), max(2, math.ceil(min(w, h) * dens)), h > w, i) for i, (w, h) in enumerate(dims)), key=lambda c: (-c[1], -c[0])); x = y = rowh = 0; out = {}; ok = True
        for w, h, turned, i in cells:
            if w + 2 > size: ok = False; break
            if x + w + 2 > size: y += rowh; x = rowh = 0
            if y + h + 2 > size: ok = False; break
            out[i] = (x + 1, y + 1, w, h, turned); x += w + 2; rowh = max(rowh, h + 2)
        if ok: print('light map', dens, 'texels a metre'); return out
SIZE = {'bank': 1536, 'flat': 768}.get(KIND, 1024); place = pack(SIZE); lm = [(0, 0)] * len(MS.p)
for i, b in enumerate(MS.quads):
    x, y, w, h, turned = place[i]; c = [(x + .5, y + .5), (x + w - .5, y + .5), (x + w - .5, y + h - .5), (x + .5, y + h - .5)]
    if turned: c = [c[0], c[3], c[2], c[1]]
    for k in range(4): lm[b + k] = (c[k][0] / SIZE, c[k][1] / SIZE)
if KIND == 'flat': MS.p[:] = [(x, min(y, -.05), z) for x, y, z in MS.p]  # its walls end behind the house's own face, or their edges show in it as lines
def build(name, m, uv=None):
    me = bpy.data.meshes.new(name); me.from_pydata(m.p, [], m.f); alb = me.color_attributes.new('alb', 'FLOAT_COLOR', 'POINT'); em = me.attributes.new('em', 'FLOAT', 'POINT')
    alb.data.foreach_set('color', np.array([[*(c * (MEAN[int(l)] if l < 32 else .55) for c in t), 1] for t, (l, _, _) in zip(m.t, m.m)], np.float32).ravel()); em.data.foreach_set('value', np.array([e for _, _, e in m.m], np.float32))
    if uv: u = me.uv_layers.new(name='lm'); u.data.foreach_set('uv', np.array([uv[l.vertex_index] for l in me.loops], np.float32).ravel())
    mt = bpy.data.materials.new(name); mt.use_nodes = True; nt = mt.node_tree; bs = nt.nodes['Principled BSDF']; at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'alb'; nt.links.new(at.outputs['Color'], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = 1; bs.inputs['Specular IOR Level'].default_value = 0; me.materials.append(mt)
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); return o
os_, og = build('S', MS, lm), build('G', MG); moving = []
for k, m, at in MOVING: o = build(k, m); o.location = at; o.hide_render = True; moving.append((k, m, o))
# What keeps the day out: the building round the room, and the pavement before it, lit by the sky.
def slab(c, col):
    me = bpy.data.meshes.new('w'); me.from_pydata(c, [], [(0, 1, 2, 3)]); mt = bpy.data.materials.new('w'); mt.use_nodes = True; mt.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (col, col, col, 1); me.materials.append(mt); scene.collection.objects.link(bpy.data.objects.new('w', me))
e = .12
for c in ([(-e, -e, -e), (W + e, -e, -e), (W + e, D + e, -e), (-e, D + e, -e)], [(-e, -e, H + e), (W + e, -e, H + e), (W + e, D + e, H + e), (-e, D + e, H + e)], [(-e, -e, -e), (-e, D + e, -e), (-e, D + e, H + e), (-e, -e, H + e)], [(W + e, -e, -e), (W + e, D + e, -e), (W + e, D + e, H + e), (W + e, -e, H + e)], [(-e, D + e, -e), (W + e, D + e, -e), (W + e, D + e, H + e), (-e, D + e, H + e)]): slab(c, .5)
slab([(-40, -.12, -.02), (40, -.12, -.02), (40, -30, -.02), (-40, -30, -.02)], .22); slab([(-40, -26, 0), (40, -26, 0), (40, -26, 18), (-40, -26, 18)], .3); slab([(-e, -.12, F['top']), (W + e, -.12, F['top']), (W + e, -.12, 40), (-e, -.12, 40)], .4)
lampobs = []
for L in PANELS:
    x, y, z, sx, sy, e, col = L[:7]; l = bpy.data.lights.new('l', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.color = col; l.energy = 62 * e * (sx * sy / .36 if len(L) == 7 else sx * sy); o = bpy.data.objects.new('l', l); o.location = (x, y, z)
    if len(L) > 7: o.rotation_euler = L[7] if isinstance(L[7], tuple) else (math.pi, 0, 0) if L[7] == 'up' else (math.pi / 2, 0, 0)  # shines in (+y), or up
    scene.collection.objects.link(o); lampobs.append(o)
wd = bpy.data.worlds.new('w'); scene.world = wd; wd.use_nodes = True; bg = wd.node_tree.nodes['Background']; bg.inputs[0].default_value = (1, 1, 1, 1)
scene.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices(); [setattr(d, 'use', d.type != 'CPU') for d in pr.devices]; scene.cycles.device = 'GPU'
scene.cycles.samples = SPP; scene.cycles.use_denoising = False; scene.cycles.max_bounces = 8; scene.cycles.diffuse_bounces = 8; scene.cycles.sample_clamp_indirect = 4; scene.render.bake.use_pass_direct = True; scene.render.bake.use_pass_indirect = True; scene.render.bake.use_pass_color = False; scene.render.bake.margin = 2
def bake(o, img):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    if img:
        nt = o.data.materials[0].node_tree; n = nt.nodes.new('ShaderNodeTexImage'); n.image = img; nt.nodes.active = n; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='IMAGE_TEXTURES'); a = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(img.size[1], img.size[0], 4)[..., :3].copy()
    c = o.data.color_attributes.new('bake', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS'); a = np.empty(len(o.data.vertices) * 4, np.float32); c.data.foreach_get('color', a); o.data.color_attributes.remove(c); return a.reshape(-1, 4)[:, :3].copy()
res = {}; SKY = 7.0 if KIND == 'flat' else 1.0  # (the flat has one window, and no other room stands behind it to make it look dark)
for what in ('lamps', 'day'):
    bg.inputs[1].default_value = SKY if what == 'day' else 0
    for o in lampobs: o.hide_render = what == 'day'
    img = bpy.data.images.new(what, SIZE, SIZE, float_buffer=True); res[what] = (bake(os_, img), bake(og, None), []); print('BAKED', what, [round(float(np.percentile(res[what][0], q)), 3) for q in (5, 50, 95)], [round(float(np.percentile(res[what][1], q)), 3) for q in (5, 50, 95)])
for what in ('lamps', 'day') if MOVING else ():
    bg.inputs[1].default_value = SKY if what == 'day' else 0
    for o in lampobs: o.hide_render = what == 'day'
    for _, _, o in moving: o.hide_render = False; res[what][2].append(bake(o, None)); o.hide_render = True
def smooth(a):
    """The bake's grain taken out: a small median, then a light blur kept off sharp edges."""
    s = np.stack([np.roll(a, (dy, dx), (0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]); return .5 * np.median(s, 0) + .5 * a
def fill(a, times=3):
    """Texels that lie wholly inside something else are black: they take their neighbours' light, so that no dark line shows beside them."""
    for _ in range(times):
        lit = a.max(axis=2, keepdims=True) > 1e-5; s = np.zeros_like(a); n = np.zeros_like(lit, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): s += np.roll(a * lit, (dy, dx), (0, 1)); n += np.roll(lit, (dy, dx), (0, 1))
        a = np.where(lit, a, s / np.maximum(n, 1))
    return a
def enc(a, top): return np.clip(np.sqrt(np.clip(a / top, 0, 1)) * 255 + .5, 0, 255).astype(np.uint8)
LAMP, DAY = 2.0, .5
both = np.concatenate([enc(smooth(fill(res['day'][0])), DAY), enc(smooth(fill(res['lamps'][0])), LAMP)])[::-1]  # the lamps' half on top, each upright
im = bpy.data.images.new('out', SIZE, SIZE * 2); im.colorspace_settings.name = 'Non-Color'; px = np.ones((SIZE * 2, SIZE, 4), np.float32); px[..., :3] = both[::-1] / 255; im.pixels.foreach_set(px.ravel()); im.filepath_raw = f'{OUT}/{KIND}_light.png'; im.file_format = 'PNG'; im.save()
def out(m, light):
    n = len(m.p); tri = np.array([t for f in m.f for t in [(f[0], f[i], f[i + 1]) for i in range(1, len(f) - 1)]], np.uint32)
    return dict(p=np.array(m.p, np.float32), n=np.array(m.n, np.float32), uv=np.array(m.uv, np.float32), t=np.clip(np.array(m.t), 0, 1).astype(np.float32), m=np.array(m.m, np.float32), l=light, i=tri)
zero = np.zeros((len(MS.p), 4), np.float32); g = np.concatenate([enc(res['lamps'][1], LAMP), enc(res['day'][1].mean(1, keepdims=True), DAY)], 1).astype(np.float32) / 255
parts = {'S': {**out(MS, zero), 'lm': np.array(lm, np.float32)}, 'G': {**out(MG, g), 'lm': np.zeros((len(MG.p), 2), np.float32)}, 'V': {**out(MV, np.zeros((len(MV.p), 4), np.float32)), 'lm': np.zeros((len(MV.p), 2), np.float32)}}
if not MV.p: del parts['V']
for i, (k, m, _) in enumerate(moving): parts[k] = {**out(m, np.concatenate([enc(res['lamps'][2][i], LAMP), enc(res['day'][2][i].mean(1, keepdims=True), DAY)], 1).astype(np.float32) / 255), 'lm': np.zeros((len(m.p), 2), np.float32)}
head, blob = {}, b''
for k, v in parts.items():
    head[k] = {}
    for a, arr in v.items(): arr = np.ascontiguousarray(arr); head[k][a] = [len(blob), arr.dtype.name, list(arr.shape)]; blob += arr.tobytes()
json.dump(dict(parts=head, w=W, d=D, h=H, panels=[[round(float(v), 3) for v in p[:5]] for p in PANELS if len(p) == 7]), open(f'{OUT}/{KIND}.json', 'w')); open(f'{OUT}/{KIND}.bin', 'wb').write(blob)
print('DONE', KIND, 'S', len(MS.p), 'G', len(MG.p), 'tris', sum(len(f) - 2 for f in MS.f), sum(len(f) - 2 for f in MG.f))
