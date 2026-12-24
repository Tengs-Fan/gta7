# blender -b --factory-startup -P shopwalls.py -- <models> <outdir> <samples> [names...]
# What one sees of a shop along its glass: sixteen side walls (w_*, 3.2 m of wall by 3 m, from 0.2 m up, seen straight on from the
# room) and the things that stand in the first metre behind the pane (i_*, 1 m by 1.5 m or less, on nothing). <outdir> holds
# goods.png/.json (../places/goods.py) and shopart.png/.json (shopart.py); pack.py lays all of it out on the shops' atlas.
import bpy, sys, os, math, random, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rooms as R
from rooms import mat, box, cyl, torus, lamp, panel, put, lin, OUT, SPP, ONLY, WARM, NEUT, COOL
G, S = json.load(open(f'{OUT}/goods.json')), json.load(open(f'{OUT}/shopart.json'))
cards = {}

def sheet(name, emit=0, rough=.5):
    """The material of one of the two sheets, by its picture's own coordinates."""
    k = (name, emit, rough)
    if k in cards: return cards[k]
    m = bpy.data.materials.new('sheet'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{OUT}/{name}.png', check_existing=True); t.interpolation = 'Cubic'
    nt.links.new(t.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = rough
    if name == 'shopart': nt.links.new(t.outputs[1], b.inputs['Alpha'])
    if emit: nt.links.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = emit
    cards[k] = m; return m
def cell(name, half=False):
    n, (x, y, w, h) = ('goods', G[name]) if name in G else ('shopart', S[name])
    if half: w /= 2
    e = 1.5; return n, ((x + e) / 2048, 1 - (y + h - e) / 2048, (x + w - e) / 2048, 1 - (y + e) / 2048)
def mesh(v, f, uv, m, smooth=False):
    me = bpy.data.meshes.new('c'); me.from_pydata(v, [], f); l = me.uv_layers.new()
    for i, lo in enumerate(me.loops): l.data[i].uv = uv[lo.vertex_index]
    me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    o = bpy.data.objects.new('c', me); R.scene.collection.objects.link(o); return o
def card(name, x0, z0, x1, z1, y, emit=0, lean=0, rough=.5):
    """A picture facing the room."""
    n, (u0, v0, u1, v1) = cell(name)
    return mesh([(x0, y, z0), (x1, y, z0), (x1, y + lean, z1), (x0, y + lean, z1)], [(0, 1, 2, 3)], [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], sheet(n, emit, rough))
def wrap(name, x, y, z, r, h, seg=16):
    """A label round the side of a tin or a bottle that faces the room."""
    n, (u0, v0, u1, v1) = cell(name, True); v, uv = [], []
    for i in range(seg + 1):
        a = math.pi * (1 + i / seg); q = (x + r * math.cos(a), y + r * math.sin(a)); t = u0 + (u1 - u0) * i / seg; v += [(*q, z), (*q, z + h)]; uv += [(t, v0), (t, v1)]
    return mesh(v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(seg)], uv, sheet(n, 0, .3), True)
def lathe(x, y, z, prof, m, seg=20):
    v = [(x + r * math.cos(a), y + r * math.sin(a), z + h) for r, h in prof for a in [2 * math.pi * i / seg for i in range(seg)]]; n = len(prof)
    me = bpy.data.meshes.new('l'); me.from_pydata(v, [], [(k * seg + i, k * seg + (i + 1) % seg, (k + 1) * seg + (i + 1) % seg, (k + 1) * seg + i) for k in range(n - 1) for i in range(seg)]); me.materials.append(m); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    o = bpy.data.objects.new('l', me); R.scene.collection.objects.link(o); return o

GLASSC = [0x23331a, 0x3d2010, 0x182418, 0x86602c, 0x9aaaa8, 0x4a1414, 0x2a5a4a, 0xa87838]
mm = {}
def m_(c, rough=.45, metal=0, emit=0):
    k = (c, rough, metal, emit)
    if k not in mm: mm[k] = mat(c, rough, metal, emit)
    return mm[k]
def bottle(x, y, z, label, seed, s=1):
    q = random.Random(seed); c = m_(q.choice(GLASSC), .08); r = .037 * s; h = q.uniform(.27, .32) * s
    lathe(x, y, z, [(r * .9, 0), (r, .01), (r, h * .58), (r * .8, h * .68), (r * .36, h * .78), (r * .34, h), (0, h)], c); cyl(x, y, z + h, r * .42, h * .1, m_(q.choice([0x8a1c1c, 0xb08d3c, 0x1c1c1c, 0xd8d2c0]), .3), seg=10); wrap(label, x, y, z + h * .14, r * 1.02, h * .36)
def can(x, y, z, label, s=1): r = .034 * s; h = .115 * s; cyl(x, y, z + h / 2, r, h, m_(0xb8bcbe, .25, 1), seg=16); wrap(label, x, y, z + .006, r * 1.02, h - .012)
def packet(name, x, z, w, y, d=.12, side=0xb8ab90, lean=0): h = w * (1.4 if name.startswith(('box', 'carton')) else 1.224); box(x, y, z, x + w, y + d, z + h, m_(side, .6)) if not name.startswith('bag') else None; card(name, x, z, x + w, z + h, y - .002, lean=lean or (.03 if name.startswith('bag') else 0)); return h
def row(x0, x1, z, y, hmax, seed, kinds='bcg'):
    """One shelf of goods, each kind faced up in twos and threes as shops do."""
    q = random.Random(seed); x = x0
    while x < x1 - .05:
        k = q.choice(kinds); n = q.randint(2, 4)
        if k == 'b':
            nm = f'box{q.randrange(20)}'; w = min(hmax * .92 / 1.4, q.uniform(.15, .19))
            for _ in range(n):
                if x + w > x1: break
                packet(nm, x, z, w, y + q.uniform(0, .015)); x += w + .006
        elif k == 'g':
            nm = f'bag{q.randrange(12)}'; w = min(hmax * .95 / 1.224, .2)
            for _ in range(n):
                if x + w > x1: break
                packet(nm, x, z, w, y + q.uniform(0, .02)); x += w - .008
        elif k == 'm':
            nm = f'carton{q.randrange(4)}'; w = min(hmax * .92 / 1.4, .1)
            for _ in range(n + 1):
                if x + w > x1: break
                packet(nm, x, z, w, y); x += w + .006
        elif k == 'c':
            nm = f'can{q.randrange(16)}'
            for _ in range(n + 1):
                if x + .075 > x1: break
                for t in range(2 if hmax > .25 else 1): can(x + .037, y + .04, z + t * .117, nm)
                x += .075
        elif k == 'w':
            nm = f'label{q.choice([4, 5, 6, 7, 8, 9, 10, 11, 12])}'; sd = q.random()
            for _ in range(n + 1):
                if x + .085 > x1: break
                bottle(x + .042, y + .045, z, nm, sd, min(1, hmax / .37)); x += .085
        elif k == 'p':
            nm = f'label{q.choice([0, 1, 2, 3, 10, 11])}'; sd = q.random()
            for _ in range(n + 1):
                if x + .08 > x1: break
                bottle(x + .04, y + .045, z, nm, sd, min(.95, hmax / .37)); x += .08
        x += .012
def shelves(x0, x1, z0, step, n, seed, kinds, body=0x8b8d8e, back=0xb5b2a8, y0=.0, depth=.36, tags=True, wood=None):
    m = wood or m_(body, .4, .2)
    box(x0, y0 + depth - .02, 0, x1, y0 + depth, z0 + n * step, m_(back, .7))
    for x in (x0, x1 - .03): box(x, y0, 0, x + .03, y0 + depth, z0 + n * step, m)
    box(x0, y0 + .03, 0, x1, y0 + depth, z0 - .03, m)
    for k in range(n + 1):
        z = z0 + k * step; box(x0, y0, z - .03, x1, y0 + depth, z, m)
        if k < n:
            if tags: box(x0 + .03, y0 - .006, z - .034, x1 - .03, y0, z + .002, m_(0xe8e4d8, .5)); [card('tickets', x0 + .1 + j * .5, z - .03, x0 + .55 + j * .5, z - .008, y0 - .008) for j in range(int((x1 - x0 - .1) / .5))]
            row(x0 + .04, x1 - .04, z, y0 + .03, step - .05, seed * 37 + k, kinds)
def frame(name, x, z, w, h, col=0x1a1512, y=.36, mount=.04, emit=0): box(x - w / 2 - mount, y - .03, z - h / 2 - mount, x + w / 2 + mount, y, z + h / 2 + mount, m_(col, .35)); card(name, x - w / 2, z - h / 2, x + w / 2, z + h / 2, y - .034, emit, rough=.25)
def back(col, tex='painted_plaster_wall', y=.36, tile=2, x0=-.6, x1=3.8, z0=0, z1=3.2, mix=0): box(x0, y, z0, x1, y + .05, z1, mat(col, .8, tex=tex, tile=tile, mix=mix))
def dado(col, h, y=.36, rail=None): box(-.6, y - .02, 0, 3.8, y, h, m_(col, .5)); box(-.6, y - .04, h, 3.8, y, h + .04, m_(rail or col, .4))

# --- walls: 3.2 m wide; y = 0 is the plane the shader puts the wall in, things stand between it and 0.36
def w_dryers():
    back(0xc9d0cd); w, ch, g, k = m_(0xe4e5e1, .3), m_(0xb9bcbd, .15, 1), m_(0x10161a, .05), m_(0x30383d, .4)
    for i in range(4):
        for r in range(2):
            x, z = .02 + i * .8, .08 + r * 1.0; box(x, 0, z, x + .77, .36, z + .97, w, .015); torus(x + .385, -.02, z + .43, .27, .04, ch); cyl(x + .385, -.01, z + .43, .25, .05, g, 'Y'); box(x + .05, -.012, z + .8, x + .72, 0, z + .93, k); box(x + .5, -.016, z + .83, x + .66, -.012, z + .9, m_(0x5ad0e0, .4, 0, 1.2)); q = random.Random(i * 3 + r)
            if q.random() < .6: [lathe(x + .385 + q.uniform(-.1, .1), .01, z + .3 + q.uniform(-.05, .1), [(0, 0), (.09, .02), (.1, .08), (0, .13)], m_(q.choice([0xb8452f, 0x3f6b8a, 0xd8cfb8, 0x6a7a4a]), .9), 9) for _ in range(3)]
    box(-.1, .1, 2.12, 3.3, .36, 2.2, k); card('washPrices', .15, 2.32, 1.65, 3.0, .34, .5); card('posterCola', 2.05, 2.3, 2.58, 3.02, .34)
def w_nails():
    back(0xd9b9b4, mix=.3); pal = [0xb3223d, 0xc94f7c, 0x7c2a5e, 0xe0a0a8, 0xd8502e, 0x3a2a4a, 0xe8c8b8, 0x9a1c2c, 0x5a7aa0, 0xd8a02e]; q = random.Random(4); wh = m_(0xf1ece6, .3)
    for x0 in (.05, 1.65):
        box(x0, .2, 1.0, x0 + 1.05, .36, 2.55, wh)
        for k in range(7):
            z = 1.05 + k * .21; box(x0 + .03, .08, z - .015, x0 + 1.02, .2, z, wh)
            for i in range(20): x = x0 + .06 + i * .048; c = m_(q.choice(pal) if i % 5 else pal[(i // 5 + k) % 10], .15); cyl(x, .13, z + .035, .018, .07, c, seg=10); cyl(x, .13, z + .095, .009, .055, m_(0x17171a, .3), seg=8)
    for x in (1.38, 2.95): frame('hands', x, 1.85, .4, .6, 0xe8d8c8)
    box(-.6, .0, .72, 3.8, .36, .78, wh); [box(x, .0, 0, x + .72, .36, .72, m_(0xc98f9a, .4)) for x in (.03, .83, 1.63, 2.43)]; [put('ceramic_vase_03', x, .15, .78, s=.6) for x in (.5, 2.3)]; box(-.6, .3, 2.75, 3.8, .36, 2.79, m_(0xffc8d8, .4, 0, 5))
def w_flash():
    back(0x5a2320, 'red_brick', tile=1.6, mix=1.4); q = random.Random(2); box(-.6, .06, 0, 3.8, .36, .9, m_(0x2a2b2e, .4)); [(box(.02 + i * .4, .045, .1 + k * .26, .39 + i * .4, .06, .34 + k * .26, m_(0xa8231c if i in (2, 3) else 0x4a4c50, .3, .3)), box(.1 + i * .4, .025, .29 + k * .26, .31 + i * .4, .045, .31 + k * .26, m_(0xc4c8ca, .2, 1))) for i in range(8) for k in range(3)]
    xs = [.28, .82, 1.36, 1.9, 2.44, 2.98]
    for i, x in enumerate(xs): frame(f'flash{i}', x, 2.42, .4, .53, 0x14110f) if i not in (2, 3) else None; frame(f'flash{(i * 2 + 3) % 6}', x, 1.72, .4, .53, 0x14110f) if i not in (2, 3) else None
    box(1.13, .3, 1.3, 2.13, .36, 2.08, m_(0x0f0f10, .3)); box(1.18, .29, 1.35, 2.08, .3, 2.03, m_(0xdfe6e6, .02, 1)); box(-.6, .02, .9, 3.8, .36, .95, m_(0x3a3c40, .3, .6)); row(.1, .9, .95, .1, .2, 5, 'p'); row(2.3, 3.0, .95, .1, .2, 6, 'p'); card('nInk', 1.33, 2.3, 1.93, 3.2, .28, 6)
def w_grocery(): back(0xd2ccba); shelves(0, 1.6, .24, .37, 6, 3, 'bbcg'); shelves(1.6, 3.2, .24, .37, 6, 8, 'bcgm'); card('boardCoffee', .1, 2.62, 1.55, 2.79, .0, .4); card('boardDrinks', 1.65, 2.62, 3.1, 2.79, .0, .4)
def w_fridge():
    back(0xd8d4c8); f = m_(0x1c2024, .3)
    for i in range(4):
        x = .0 + i * .8; box(x, .02, 0, x + .8, .1, .2, f); box(x, .02, 2.2, x + .8, .1, 2.6, f); [box(a, -.02, .1, a + .04, .1, 2.3, f) for a in (x, x + .76)]; box(x, .5, .1, x + .8, .55, 2.3, m_(0xe8eef0, .5)); box(x + .7, -.05, .8, x + .73, -.02, 1.5, m_(0xc0c4c6, .2, 1)); box(x + .045, .1, .2, x + .06, .12, 2.2, m_(0xf4f8ff, .4, 0, 4))
        for k in range(5): box(x + .04, .12, .27 + k * .385, x + .76, .5, .285 + k * .385, m_(0xd0d4d4, .3)); row(x + .07, x + .74, .285 + k * .385, .14, .36, 50 + i * 7 + k, 'pcm' if k < 4 else 'cc')
    card('boardDrinks', .05, 2.27, 1.55, 2.53, .015, 1.4); card('boardDrinks', 1.65, 2.27, 3.15, 2.53, .015, 1.4); [box(x, .05, 2.6, x + .5, .4, 2.62 + .25, m_(c, .6)) for x, c in ((.2, 0x9a7a50), (.9, 0xa88a5c), (2.2, 0x8a6a44))]
def w_liquor():
    wd = mat(0x6a4326, .45, tex='wood_floor', tile=1.1); back(0x7a5a3c, 'wood_floor', tile=1.3); shelves(0, 1.6, .24, .4, 6, 13, 'www', back=0x4a2f1c, tags=True, wood=wd); shelves(1.6, 3.2, .24, .4, 6, 19, 'wwwp', back=0x4a2f1c, tags=True, wood=wd); box(-.1, -.02, 2.66, 3.3, .1, 2.98, m_(0x2a1a10, .4)); card('boardWine', .9, 2.7, 2.3, 2.94, -.03, .7); [box(0, .02, .2 + k * .4, 3.2, .035, .208 + k * .4, m_(0xffc880, .4, 0, 5)) for k in range(1, 7)]
def w_pharmacy():
    back(0xe2e8e4); shelves(0, 1.6, .24, .3, 7, 23, 'bbb', body=0xeef0ee, back=0xdfe6e2); shelves(1.6, 3.2, .24, .3, 7, 29, 'bpbb', body=0xeef0ee, back=0xdfe6e2); box(-.1, -.02, 2.4, 3.3, .3, 2.75, m_(0x2c9a5c, .4)); wh = m_(0xf4f8f4, .4, 0, 1.6)
    for x in (.8, 2.4): box(x - .11, -.03, 2.55, x + .11, -.02, 2.6, wh); box(x - .025, -.031, 2.465, x + .025, -.021, 2.685, wh)
def w_cafe():
    back(0x55645a); q = random.Random(9); box(-.6, .33, 0, 3.8, .36, 1.15, mat(0x7a5636, .5, tex='wood_floor', tile=.9)); box(-.6, .28, 1.15, 3.8, .36, 1.19, m_(0x4a3220, .4)); frame('menuCafe', .85, 2.3, 1.45, .66, 0x7a5636, emit=.12)
    wd = m_(0x6a4628, .4)
    for z in (1.62, 2.14, 2.66): box(1.75, .1, z - .035, 3.15, .36, z, wd)
    row(1.8, 3.1, 1.62, .14, .32, 4, 'g'); [(lathe(1.86 + i * .15, .22, 2.14, [(.03, 0), (.045, .03), (.047, .09), (.043, .09), (.03, .02)], m_(q.choice([0xf0ece2, 0x3f6b7a, 0xc8743a]), .25)), lathe(1.86 + i * .15, .22, 2.24, [(.03, 0), (.045, .03), (.047, .09), (.043, .09), (.03, .02)], m_(0xf0ece2, .25))) for i in range(9)]
    put('potted_plant_04', 2.05, .22, 2.66, s=.45); put('wicker_basket_01', 2.75, .22, 2.66, s=1.0); frame('photo1', .35, 1.52, .4, .3); frame('photo0', .95, 1.52, .4, .3); frame('photo2', 1.45, 1.52, .26, .2); box(-.6, -.1, .0, 3.8, .3, .46, m_(0x5a3c24, .5)); box(-.6, -.1, .46, 3.8, .3, .52, m_(0x31493c, .9)); [box(x, .16, .53, x + .42, .3, .9, m_(c, .9), .05) for x, c in ((.1, 0xb87a3c), (.95, 0x8a9a8c), (1.7, 0xc8b99a), (2.6, 0xb87a3c))]
def w_booths():
    back(0xe4d8bc); red, trim, ch = m_(0x9a1f1c, .28), m_(0xe9e2d0, .3), m_(0xc4c8ca, .15, 1); dado(0x9fb8b0, 1.2, rail=0xc4c8ca)
    for x in (0, 1.6):
        for a in (x - .13, x + 1.47):  # The benches' ends and tall padded backs, to the aisle.
            box(a, -.1, .05, a + .26, .3, 1.12, red, .04); box(a - .01, -.115, 1.1, a + .27, .3, 1.16, trim, .015); box(a + .05, -.11, .2, a + .21, -.1, 1.0, trim)
        for a in (x + .13, x + 1.02): box(a, -.1, .38, a + .45, .3, .5, red, .04); box(a, -.08, 0, a + .45, .3, .38, m_(0x2a2a2c, .5))
        box(x + .42, -.12, .74, x + 1.18, .3, .78, m_(0xe8e4da, .2)); box(x + .42, -.13, .735, x + 1.18, -.12, .785, ch); cyl(x + .8, .1, .37, .04, .74, ch)
        can(x + .62, .2, .78, 'label13', 1.3); can(x + .72, .2, .78, 'label14', 1.3); box(x + .86, .12, .78, x + .98, .24, .92, ch, .01); lathe(x + 1.06, .15, .78, [(.03, 0), (.042, .05), (.042, .1), (0, .1)], m_(0xf0ece2, .3))
        frame('eggs' if x else 'photo3', x + .8, 1.72, .5 if x else .72, .75 if x else .54, 0xc4c8ca)
    frame('photo4', .0, 1.75, .4, .3, 0xc4c8ca); frame('photo5', 1.6, 1.75, .4, .3, 0xc4c8ca); frame('photo4', 3.2, 1.75, .4, .3, 0xc4c8ca)
    for z, c in ((2.55, 0xff4a3a), (2.62, 0x4ac8ff)): box(-.6, .3, z, 3.8, .33, z + .025, m_(c, .4, 0, 7))
    [(put('hanging_industrial_lamp', x, .0, 3.2, top=True), lamp(x, -.05, 2.0, 12, WARM)) for x in (.8, 2.4)]
def w_tiles():
    back(0xf0ece2, None) if False else box(-.6, .36, 0, 3.8, .4, 3.2, m_(0xb9b4a8, .7)); t = [m_(0xf0ece0, .15), m_(0xe6e1d2, .15), m_(0xf4f1e8, .15)]; r_ = m_(0xa8322a, .2); q = random.Random(3)
    for k in range(14):
        for i in range(17): x = -.1 + i * .2 + (k % 2) * .1; box(x, .345, .2 + k * .102, x + .194, .36, .296 + k * .102, r_ if k in (9, 11) else q.choice(t))
    frame('menuPizza', .8, 2.25, 1.42, .64, 0x2a2a2a, emit=1.0, y=.34); frame('slice', 1.9, 2.2, .46, .69, 0x2a2a2a, y=.34); frame('photo1', 2.65, 2.4, .56, .42, 0x2a2a2a); frame('photo2', 2.65, 1.85, .56, .42, 0x2a2a2a)
    st = m_(0xb4b8ba, .2, 1); box(-.6, -.12, .72, 3.8, .34, .77, st); [box(x, -.1, .02, x + .78, .3, .72, m_(0xcfd2d2, .3, .4)) for x in (.01, .81, 1.61, 2.41)]
    for i in range(6): box(.15 + .004 * (i % 3), -.02, .77 + i * .045, .6 + .004 * (i % 2), .33, .812 + i * .045, m_(0xc9b48e, .8))
    row(1.0, 1.7, .77, .12, .33, 77, 'p'); put('vintage_microwave', 2.2, .12, .77, s=.9); put('CashRegister_01', 2.85, .12, .77, s=.9)
def w_pawn():
    back(0xb39a72, None, mix=0); pg = m_(0xb39a72, .8); [box(x, .355, z, x + .012, .36, z + .012, m_(0x4a3a24, .9)) for x in [i * .16 for i in range(21)] for z in [1.5 + j * .16 for j in range(10)]]
    for i, c in enumerate((0x7a3a1a, 0x1c1c1e, 0xb8822e, 0x7a1a18, 0xd0a868)):
        x, z, w = .28 + i * .42, 1.95, m_(c, .18); cyl(x, .26, z, .17, .08, w, 'Y'); cyl(x, .26, z + .25, .13, .08, w, 'Y'); box(x - .09, .22, z + .06, x + .09, .3, z + .2, w); cyl(x, .215, z + .14, .05, .01, m_(0x0c0a08, .6), 'Y'); box(x - .025, .2, z + .3, x + .025, .24, z + .86, m_(0x3a2414, .4)); box(x - .04, .2, z + .84, x + .04, .24, z + .98, m_(0x241509, .4))
    for z in (1.5,): box(2.3, .06, z - .03, 3.2, .36, z, m_(0x55585a, .4)); box(2.3, .06, 1.97, 3.2, .36, 2.0, m_(0x55585a, .4)); box(2.3, .06, 2.47, 3.2, .36, 2.5, m_(0x55585a, .4))
    put('Television_01', 2.6, .2, 1.5, s=.8); put('Camera_01', 3.02, .2, 1.5); put('boombox', 2.72, .2, 2.0, s=1); put('cassette_player', 2.55, .2, 2.5); put('vintage_suitcase', 2.95, .24, 2.5, s=.55)
    fr = m_(0x2c2c2c, .4); box(-.6, 0, .1, 3.8, .36, .5, fr); box(-.6, .34, .5, 3.8, .36, 1.2, m_(0xd8d4c8, .6)); box(-.6, .0, 1.2, 3.8, .36, 1.24, fr); box(-.6, .06, .84, 3.8, .36, .855, m_(0xaab8b8, .1)); [box(x, -.01, .5, x + .03, .02, 1.24, m_(0xc0c4c6, .2, 1)) for x in (0, .8, 1.6, 2.4, 3.17)]; box(-.6, .04, 1.17, 3.8, .06, 1.2, m_(0xfff0d0, .4, 0, 6)); q = random.Random(6)
    for z in (.5, .855): [(torus(.12 + i * .2, .12, z + .1, .045, .012, m_(0xd0a040, .2, 1)) if q.random() < .5 else box(.06 + i * .2, .1, z, .06 + i * .2 + q.uniform(.08, .15), .24, z + q.uniform(.05, .2), m_(q.choice([0x2a2a2e, 0x7a2f26, 0x3f4a55, 0xb8b2a4, 0x223a66]), .3))) for i in range(16)]
def w_vinyl():
    back(0x2f3b45); wd = mat(0xa87a4a, .5, tex='wood_floor', tile=.9)
    for k in range(4):
        z = 1.2 + k * .42; box(0, .24, z - .025, 3.2, .36, z, m_(0x1a1c1e, .5)); [card(f'sleeve{(k * 9 + i) % 32}', .05 + i * .345, z, .05 + i * .345 + .315, z + .315, .25, lean=.05) for i in range(9)]
    box(-.6, -.12, .1, 3.8, .36, .72, wd)
    for i in range(8):
        x = .02 + i * .4; box(x, -.12, .72, x + .385, .3, .78, m_(0x2a1c12, .6)); [box(x + .04, -.06 + j * .035, .72, x + .355, -.053 + j * .035, 1.0 + .012 * (j % 3), m_([0xe0d8c4, 0x2d5f73, 0xc8452f, 0x1d2430][(i + j) % 4], .5)) for j in range(9)]; card(f'sleeve{(i * 5 + 3) % 32}', x + .035, .74, x + .355, 1.04, -.075, lean=.02)
    card('gig', .3, 2.88, .52, 3.2, .34) if False else None
def w_surf():
    back(0xd9e2dd, mix=.4); cols = [(0xf2ead8, 0xd8452f), (0x3f9aa0, 0xf2ead8), (0xe8b84a, 0x2d5f73), (0xf4f1ea, 0x223a66)]
    for i, (a, b) in enumerate(cols):
        x = .24 + i * .42; v = []; n = 24
        for j in range(n + 1): t = j / n; w = .235 * (math.sin(math.pi * min(1, t * .93 + .055)) ** .62); v.append((w, .12 + t * 2.35))
        me = [(x - w, .1, z) for w, z in v] + [(x + w, .1, z) for w, z in v]; o = mesh(me, [(j, j + n + 1, j + n + 2, j + 1) for j in range(n)], [(0, 0)] * len(me), m_(a, .12)); md = o.modifiers.new('s', 'SOLIDIFY'); md.thickness = -.05
        [box(x - .012 + k, .085, .3, x + .012 + k, .098, 2.25, m_(b, .15)) for k in ((0,) if i % 2 else (-.06, 0, .06))]
    ch = m_(0xb8bcbe, .2, 1); cyl(2.5, .15, 1.72, .014, 1.35, ch, 'X'); [cyl(x, .15, .86, .014, 1.72, ch) for x in (1.85, 3.15)]; q = random.Random(5)
    for i in range(13): c = m_(q.choice([0xc8452f, 0xe0a53a, 0x2d7f8c, 0xf2ead8, 0x1d2430, 0xe07a8c, 0x5a9a6a]), .9); x = 1.92 + i * .095; box(x, -.02, .95 + q.uniform(-.03, .03), x + .07, .33, 1.66, c, .02); box(x + .01, -.08, 1.38, x + .06, .0, 1.62, c, .02)
    frame('wave', 2.15, 2.36, .46, .69, 0xe8e0cc); frame('photo0', 2.85, 2.36, .6, .45, 0xe8e0cc); box(1.8, .0, .0, 3.2, .36, .16, m_(0xb89a6a, .6)); [box(1.9 + i * .3, .02, .16, 2.02 + i * .3, .28, .24, m_(q.choice([0x2d7f8c, 0xc8452f, 0xe0a53a]), .8), .02) for i in range(4)]
def w_arcade():
    back(0x241a3a); q = random.Random(8); names = ['STAR GULL', 'TURBO', 'KNOCKOUT', 'DOCK RAID']
    for i in range(4):
        x = .03 + i * .8; body = m_([0x1c2a6a, 0x6a1c2a, 0x17171c, 0x1c5a3a][i], .3); e = [0x38c8ff, 0xff5a2a, 0xffd23e, 0xff3a8a][i]
        box(x, .0, .05, x + .74, .36, .9, body, .01); box(x + .02, -.14, .9, x + .72, .36, 1.02, m_(0x101014, .3), .01); [box(a, -.1, .9, a + .03, .36, 2.05, body) for a in (x, x + .71)]; box(x + .05, .2, 1.05, x + .69, .22, 1.62, m_(0x0a0c12, .1)); box(x + .11, .185, 1.1, x + .63, .2, 1.56, m_(0x101430, .2, 0, .6)); box(x + .03, -.06, 1.7, x + .71, .3, 1.98, m_(e, .4, 0, 2.2))
        for _ in range(26): a, b = q.uniform(x + .13, x + .58), q.uniform(1.12, 1.5); box(a, .18, b, a + q.choice([.02, .04, .08]), .186, b + .025, m_(q.choice([e, 0xffffff, 0x3aff6a, 0xff3a3a]), .4, 0, 4))
        cyl(x + .2, -.06, 1.06, .012, .09, m_(0x111111, .4)); lathe(x + .2, -.06, 1.09, [(0, 0), (.024, .015), (.024, .035), (0, .05)], m_(0xd82a1c, .2)); [cyl(x + .4 + k * .07, -.05, 1.025, .022, .02, m_(c, .3, 0, 1.5)) for k, c in enumerate((0xff3a2a, 0xffd23e, 0x38c8ff))]; box(x + .27, -.012, .35, x + .47, 0, .65, m_(0x2a2c30, .3, .8)); [box(x + .31 + k * .08, -.02, .5, x + .35 + k * .08, -.012, .55, m_(0xff7a2a, .4, 0, 3)) for k in range(2)]
    box(-.6, .3, 2.35, 3.8, .34, 2.4, m_(0xff2a8a, .4, 0, 8)); box(-.6, .3, 2.9, 3.8, .34, 2.95, m_(0x2ad8ff, .4, 0, 8)); [torus(x, .32, 2.65, .13, .015, m_(c, .4, 0, 8)) for x, c in ((.5, 0xffd23e), (1.6, 0x3aff8a), (2.7, 0xffd23e))]
def w_phones():
    back(0xe9ecee, None); [box(-.6, .34, .9 + k * .15, 3.8, .36, 1.035 + k * .15, m_(0xf2f4f5, .4)) for k in range(10)]; q = random.Random(12)
    for k in range(6):
        for i in range(17):
            if (k, i // 6) in ((0, 2), (1, 2), (2, 2)): continue
            x, z = .06 + i * .186, 1.0 + k * .25; box(x, .29, z, x + .125, .31, z + .2, m_(0xf4f4f2, .5)); box(x + .028, .275, z + .02, x + .097, .29, z + .165, m_(q.choice([0x1a1a1e, 0xc8452f, 0x2d6f9a, 0xe0a0b0, 0x4a9a6a, 0xe0b83a, 0x7a4a9a, 0xd8d8d4]), .25), .008)
    frame('phone', 2.68, 1.42, .5, .72, 0x14161a, emit=.6); box(-.6, -.05, .1, 3.8, .36, .82, m_(0xdfe3e6, .3)); box(-.6, -.07, .82, 3.8, .36, .87, m_(0x2a6fd0, .3)); [(box(x, .1, .87, x + .09, .13, 1.04, m_(0x14161a, .15)), box(x + .006, .095, .885, x + .084, .1, 1.03, m_(c, .2, 0, 1.2))) for x, c in [(.2 + i * .33, [0x3f8fd0, 0xe07a3c, 0x5ab06a][i % 3]) for i in range(9)]]; box(-.6, .1, 2.66, 3.8, .36, 2.95, m_(0x2a6fd0, .4, 0, .7))
def w_office():
    back(0xc6bda6); dado(0x6a4a30, 1.0, rail=0x4a3220); [frame(f'photo{i}', .35 + i * .62, 2.1, .44, .33, 0x1d1712) for i in range(3)]; fc = m_(0x8a8c80, .4, .3)
    for i in range(3):
        x = 2.0 + i * .4; box(x, .0, .02, x + .385, .36, 1.36, fc, .008); [(box(x + .015, -.012, .06 + k * .325, x + .37, 0, .365 + k * .325, m_(0x969888, .4, .3)), box(x + .13, -.03, .27 + k * .325, x + .255, -.012, .29 + k * .325, m_(0x3a3a38, .3, .8))) for k in range(4)]
    put('potted_plant_04', 2.2, .2, 1.36, s=.7); put('desk_lamp_arm_01', 2.95, .2, 1.36, s=.7); [box(2.42 + i * .05, .08, 1.36, 2.46 + i * .05, .3, 1.66, m_([0x7a2f26, 0x2f4a5a, 0x2a2a2a, 0x7a2f26, 0x3f5a3a][i % 5], .6)) for i in range(6)]; put('wall_clock', 1.0, .3, 2.6); [box(a, .335, .1, a + .5, .345, .88, m_(0x7a5838, .4)) for a in (.05, .65, 1.25)]; put('GreenChair_01', .5, -.05, 0, rot=0, s=.95); put('GreenChair_01', 1.35, -.05, 0, rot=0, s=.95); box(2.5, .335, 1.95, 3.15, .36, 2.65, m_(0xb08a58, .9)); q = random.Random(3); [box(2.55 + q.random() * .4, .325, 2.0 + q.random() * .45, 2.7 + q.random() * .4, .335, 2.15 + q.random() * .45, m_(q.choice([0xf2eee2, 0xf4e08a, 0xe8c8c0]), .8)) for _ in range(7)] if False else [box(2.55 + (i % 3) * .19, .325, 2.02 + (i // 3) * .2, 2.7 + (i % 3) * .19, .335, 2.18 + (i // 3) * .2, m_([0xf2eee2, 0xf4e08a, 0xe8c8c0][(i * 2) % 3], .8)) for i in range(9)]

WALLS = ['dryers', 'nails', 'flash', 'grocery', 'fridge', 'liquor', 'pharmacy', 'cafe', 'booths', 'tiles', 'pawn', 'vinyl', 'surf', 'arcade', 'phones', 'office']

# --- things behind the glass: about x = 0, y = 0, on z = 0, within 1 m by 1.5 m
def ball(x, y, z, r, c, rough=.4): bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z), segments=16, ring_count=10); o = bpy.context.object; o.data.materials.append(m_(c, rough)); bpy.ops.object.shade_smooth()
def riser(w, d, h, c=0xe8e2d4): box(-w / 2, -d / 2, 0, w / 2, d / 2, h, m_(c, .5), .01)
def i_plant(): put('potted_plant_02', 0, 0, s=1.25)
def i_fern(): put('potted_plant_01', 0, 0, s=1.1)
def i_mannequin():
    sk, t = m_(0xe6ddd0, .3), m_(0x2d7f8c, .9); cyl(0, 0, .01, .17, .02, m_(0xb8bcbe, .2, 1)); cyl(0, 0, .35, .015, .7, m_(0xb8bcbe, .2, 1))
    o = lathe(0, 0, .66, [(.0, 0), (.15, .0), (.17, .08), (.155, .25), (.17, .4), (.2, .52), (.17, .6), (.07, .645), (.05, .66)], t, 28); o.scale = (1.12, .68, 1); lathe(0, 0, 1.3, [(.05, 0), (.045, .1), (.05, .14), (.0, .15)], sk, 24)
    for s in (-1, 1): a = lathe(0, 0, 0, [(.03, -.3), (.075, -.3), (.075, -.12), (.06, 0), (0, .03)], t, 16); a.location = (s * .23, 0, 1.23); a.rotation_euler = (0, -s * .32, 0); b = lathe(0, 0, 0, [(.0, -.62), (.03, -.6), (.035, -.4), (.042, -.28)], sk, 12); b.location = (s * .23, 0, 1.23); b.rotation_euler = (0, -s * .32, 0)
    card('wave', -.09, .98, .09, 1.2, -.15); box(-.19, -.12, .3, .19, .12, .68, m_(0xe07a3c, .9), .04)
def i_cans():
    for k in range(6):
        n = 7 - k
        for i in range(n): can((i - (n - 1) / 2) * .118, 0, k * .19, ['can8', 'can13', 'can11'][k // 2], 1.65)
def i_crates():
    q = random.Random(1)
    for z, cs in ((0, (0xe07a1c, 0xc8301f)), (.38, (0x5a9a2c, 0xe8c030))):
        for s, c in zip((-1, 1), cs):
            x = s * .235; [box(x - .22, -.21 + z * .3, z + .02 + k * .07, x + .22, -.195 + z * .3, z + .075 + k * .07, m_(0xb08a58, .8)) for k in range(3)]; [box(x + a * .215 - .01, -.2 + z * .3, z, x + a * .215 + .01, .2, z + .23, m_(0x9a7646, .8)) for a in (-1, 1)]
            for i in range(5):
                for j in range(4): ball(x - .16 + i * .08 + q.uniform(-.01, .01), -.14 + z * .3 + j * .09, z + .22 + j * .03 + q.uniform(0, .02), .046, c, .35)
    card('signRefund', -.12, .78, .12, .93, -.02) if False else None; box(-.17, .0, .72, .17, .01, .92, m_(0x1d2420, .8)); card('tickets', -.15, .79, .15, .83, -.004)
def i_bottles():
    box(-.42, -.18, 0, .42, .18, .3, mat(0x8a6038, .6, tex='wood_floor', tile=.7)); box(-.26, -.12, .3, .26, .14, .55, mat(0x8a6038, .6, tex='wood_floor', tile=.7)); [bottle(-.36 + i * .12, -.12, .3, f'label{[6, 9, 12, 7, 8, 5, 6][i]}', i, 1.05) for i in range(7)]; [bottle(-.2 + i * .1, -.02, .55, f'label{[4, 5, 6, 9, 12][i]}', 20 + i, 1.25) for i in range(5)]
def i_barrel(): lathe(0, 0, 0, [(.0, 0), (.24, 0), (.29, .2), (.31, .38), (.29, .56), (.24, .76), (.0, .76)], mat(0x8a5a30, .5, tex='wood_floor', tile=.5), 28); [torus_z(0, 0, z, r) for z, r in ((.1, .268), (.24, .3), (.52, .3), (.66, .268))]; [bottle(math.cos(a) * .15, math.sin(a) * .13, .76, f'label{4 + i}', 40 + i, 1.2) for i, a in enumerate((3.4, 4.3, 5.2, 6.1, 1.5))]
def torus_z(x, y, z, r): bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=.013, location=(x, y, z)); bpy.context.object.data.materials.append(m_(0x3a3c3e, .4, .8))
def i_cakes():
    for z, r in ((.12, .36), (.46, .27), (.76, .19)): cyl(0, 0, z, r, .012, m_(0xf4f1ea, .15)); 
    cyl(0, 0, .45, .02, .9, m_(0xc9a24a, .2, 1)); cyl(0, 0, .01, .14, .02, m_(0xc9a24a, .2, 1)); q = random.Random(3)
    for z, r, n in ((.13, .28, 10), (.47, .2, 7), (.77, .12, 4)):
        for i in range(n): a = i * 6.283 / n; x, y = math.cos(a) * r, math.sin(a) * r * .9; bpy.ops.mesh.primitive_torus_add(major_radius=.05, minor_radius=.03, location=(x, y, z + .028)); bpy.context.object.data.materials.append(m_(q.choice([0xe88aa8, 0x5a2e18, 0xf2e2b8, 0xc8803c]), .3))
    put('carrot_cake', 0, 0, .9, s=1.0)
def i_boxes():
    for i in range(9): box(-.24 + .008 * (i % 3), -.2, i * .05, .24 + .008 * (i % 2), .24, i * .05 + .046, m_([0xd8c8a4, 0xe8e0cc][i % 5 == 2], .8)); 
    cyl(0, .1, .74, .25, .03, m_(0xb87430, .7), 'Y'); cyl(0, .085, .74, .225, .02, m_(0xe9b84a, .5), 'Y'); [cyl(math.cos(a) * r, .07, .74 + math.sin(a) * r, .035, .01, m_(0xa82a1c, .4), 'Y') for a, r in ((0, .05), (1, .16), (2.2, .15), (3.3, .16), (4.4, .14), (5.5, .16))]; row(-.42, -.26, 0, -.1, .4, 3, 'p'); row(.28, .44, 0, -.1, .4, 4, 'p')
def i_table(): h = put('round_wooden_table_01', 0, 0, s=.7).z; can(-.12, -.05, h, 'label13', 1.5); can(-.02, -.08, h, 'label14', 1.5); box(.08, -.03, h, .2, .08, h + .15, m_(0xc4c8ca, .15, 1), .01); put('dining_chair_02', .02, .42, rot=0, s=1.05)
def i_decks():
    wd = mat(0x9a6a3c, .5, tex='wood_floor', tile=.8); box(-.4, -.2, 0, .4, .22, .42, wd); box(-.36, -.22, .04, .36, -.2, .38, m_(0x1a1410, .7)); [box(-.34 + i * .028, -.225, .05, -.325 + i * .028, -.21, .36, m_([0xe0d8c4, 0x2d5f73, 0xc8452f, 0x1d2430, 0xe0a53a][i % 5], .6)) for i in range(25)]; box(-.24, -.17, .42, .24, .2, .5, m_(0x1c1c1e, .3), .01); cyl(-.04, .0, .508, .15, .012, m_(0x0c0c0e, .15)); cyl(-.04, .0, .516, .05, .004, m_(0xc8452f, .4)); card('sleeve4', -.4, .5, -.08, .82, .1, lean=.06); card('sleeve11', .06, .5, .4, .84, .12, lean=.06); card('sleeve22', -.16, .52, .16, .84, .18, lean=.05)
def i_guitar():
    w = m_(0xa8481c, .12); cyl(0, 0, .36, .2, .09, w, 'Y'); cyl(0, 0, .66, .155, .09, w, 'Y'); box(-.115, -.045, .42, .115, .045, .62, w); cyl(0, -.048, .54, .055, .006, m_(0x0c0a08, .6), 'Y'); box(-.028, -.07, .7, .028, -.04, 1.2, m_(0x2a170b, .4)); box(-.045, -.065, 1.18, .045, -.035, 1.36, m_(0x1c1008, .4)); box(-.07, -.065, .24, .07, -.045, .28, m_(0x1c1008, .4)); [box(-.018 + i * .0072, -.073, .27, -.0165 + i * .0072, -.071, 1.2, m_(0xd8d8d8, .2, 1)) for i in range(6)]; [cyl(s * .16, .05, .16, .011, .34, m_(0x17171a, .4)) for s in (-1, 1)]; cyl(0, .13, .35, .011, .7, m_(0x17171a, .4)); box(-.2, -.1, .13, .2, .06, .15, m_(0x17171a, .4))
def i_sets(): box(-.42, -.2, 0, .42, .2, .32, m_(0x55585a, .5)); put('Television_01', -.08, 0, .32, s=1.05); put('boombox', .0, .02, .32 + .5, s=1.0); put('Camera_01', .34, -.08, .32, s=1.1); put('cassette_player', .33, .1, .32, s=1.0)
def i_handsets():
    for z, y, w in ((0, -.12, .84), (.16, .04, .7), (.32, .18, .56)):
        box(-w / 2, y - .08, 0, w / 2, y + .1, z + .12, m_(0xf4f4f2, .3), .01); n = int(w / .15)
        for i in range(n): x = (i - (n - 1) / 2) * .15; box(x - .045, y - .02, z + .12, x + .045, y, z + .3, m_(0x14161a, .15), .008); box(x - .039, y - .024, z + .13, x + .039, y - .02, z + .29, m_([0x3f8fd0, 0xe07a3c, 0x5ab06a, 0xd85a8a, 0xf4d35a][(i + int(z * 9)) % 5], .2, 0, 1.0))
    box(-.2, .22, .6, .2, .235, 1.12, m_(0x2a6fd0, .4)); card('phone', -.185, .62, .185, 1.1, .218, .6)
def i_boards():
    for x, r, a, b in ((-.2, -.05, 0xf2ead8, 0xd8452f), (.02, .02, 0x2f8f98, 0xf2ead8), (.24, .07, 0xe8b84a, 0x7a2f26)):
        v = []; n = 24
        for j in range(n + 1): t = j / n; v.append((.135 * (math.sin(math.pi * min(1, t * .93 + .055)) ** .62), .02 + t * 1.42))
        me = [(-w, 0, z) for w, z in v] + [(w, 0, z) for w, z in v]; o = mesh(me, [(j, j + n + 1, j + n + 2, j + 1) for j in range(n)], [(0, 0)] * len(me), m_(a, .12)); md = o.modifiers.new('s', 'SOLIDIFY'); md.thickness = .04; o.location = (x, .05 * (x > 0), 0); o.rotation_euler = (0, r, 0); s = box(-.02, -.012, .1, .02, -.004, 1.36, m_(b, .2)); s.location = o.location; s.rotation_euler = o.rotation_euler
def i_soap(): put('wicker_basket_01', -.2, 0, 0, s=1.9); [lathe(-.2 + q[0], q[1], .2, [(0, 0), (.1, .02), (.11, .08), (0, .13)], m_(q[2], .9), 10) for q in ((-.06, 0, 0xd8cfb8), (.07, .03, 0x3f6b8a), (.0, -.05, 0xb8452f))]; [packet(f'box{[6, 7, 6][k]}', .02 + .02 * k, .0 + k * .3, .21, -.1, .16, 0xc8743a) for k in range(3)]; [packet(f'box{[7, 6][k]}', .25, .0 + k * .3, .21, -.06, .16, 0x3a9aa8) for k in range(2)]
def i_polish():
    q = random.Random(2); pal = [0xb3223d, 0xc94f7c, 0x7c2a5e, 0xe0a0a8, 0xd8502e, 0x3a2a4a, 0xe8c8b8, 0xd8a02e]
    for k in range(6): r = .38 - k * .055; z = k * .17; cyl(0, 0, z + .01, r, .02, m_(0xf4f1ec, .2)); n = int(r * 40); [(cyl(math.cos(a) * (r - .035), math.sin(a) * (r - .035), z + .055, .024, .07, m_(q.choice(pal), .12), seg=10), cyl(math.cos(a) * (r - .035), math.sin(a) * (r - .035), z + .12, .012, .06, m_(0x17171a, .3), seg=8)) for a in [i * 6.283 / n for i in range(n)]]
    cyl(0, 0, .5, .03, 1.0, m_(0xc9a24a, .2, 1)); put('ceramic_vase_03', 0, 0, 1.02, s=.7)
def i_remedy():
    for k in range(4): n = 4 - k; [packet(['box8', 'box12', 'box11', 'box7'][k], (i - n / 2) * .205, k * .262, .185, -.08, .14, 0xe8ece8) for i in range(n)]
    cyl(0, .05, 1.08, .012, .12, m_(0x8a8c8e, .3)); g = m_(0x1fae62, .4, 0, 1.2); box(-.13, .04, 1.18, .13, .06, 1.27, g); box(-.045, .04, 1.095, .045, .06, 1.355, g)
def i_easel(): wd = m_(0x5a3c22, .5); [box(s * .26 - .015, .05, 0, s * .26 + .015, .08, 1.4, wd) for s in (-1, 1)]; box(-.3, -.03, .42, .3, .08, .45, wd); box(-.31, .02, .45, .31, .045, 1.32, m_(0x14110f, .3)); card('flash2', -.28, .5, .28, 1.27, .015, rough=.2); put('ceramic_vase_01', -.33, -.12, 0, s=1.0)
def i_cabinet():
    body, e = m_(0x1c2a6a, .3), 0x38c8ff; box(-.34, -.3, .0, .34, .3, .85, body, .01); box(-.33, -.36, .85, .33, .3, .95, m_(0x101014, .3), .01); [box(s * .33 - .015, -.3, .85, s * .33 + .015, .3, 1.42, body) for s in (-1, 1)]; box(-.3, -.02, .95, .3, .0, 1.28, m_(0x14204a, .2, 0, 1.0)); box(-.32, -.28, 1.24, .32, .28, 1.42, m_(0xff5a2a, .4, 0, 1.6)); q = random.Random(4)
    for _ in range(20): a, b = q.uniform(-.28, .22), q.uniform(.97, 1.18); box(a, -.03, b, a + q.choice([.02, .04, .07]), -.02, b + .02, m_(q.choice([e, 0xffffff, 0x3aff6a, 0xffd23e]), .4, 0, 4))
    [cyl(x, -.33, .955, .022, .02, m_(c, .3, 0, 1.5)) for x, c in ((.05, 0xff3a2a), (.13, 0xffd23e), (.21, 0x38c8ff))]; lathe(-.18, -.33, .95, [(.01, 0), (.01, .06), (.026, .08), (.026, .1), (0, .12)], m_(0xd82a1c, .2)); [box(-.3 + .05 * i, -.31, .1 + .06 * i, .3 - .05 * i, -.3, .13 + .06 * i, m_(0xffd23e, .4)) for i in range(5)]
def i_lamp(): cyl(0, 0, .015, .15, .03, m_(0x2a2622, .4)); cyl(0, 0, .6, .012, 1.2, m_(0xa8854a, .25, 1)); o = lathe(0, 0, 1.12, [(.23, 0), (.17, .3)], m_(0xffe6bc, .8, 0, 1.6), 28); put('potted_plant_04', .0, .25, 0, s=.9)
def i_chair(): put('mid_century_lounge_chair', 0, 0, 0, rot=-30, s=.95)
def i_stools(): h = put('round_wooden_table_01', 0, .05, 0, s=.8).z; put('bar_chair_round_01', -.34, -.1, 0, s=.75); put('bar_chair_round_01', .35, 0, 0, s=.75); lathe(.0, -.02, h, [(.03, 0), (.045, .03), (.047, .09), (0, .08)], m_(0xf0ece2, .25)); put('potted_plant_04', .16, .1, h, s=.8)

THINGS = ['plant', 'fern', 'mannequin', 'cans', 'crates', 'bottles', 'barrel', 'cakes', 'boxes', 'table', 'decks', 'guitar', 'sets', 'handsets', 'boards', 'soap', 'polish', 'remedy', 'easel', 'cabinet', 'lamp', 'chair', 'stools']

def render(name):
    R.reset(); cards.clear(); mm.clear(); random.seed(name); wall = name in WALLS
    globals()[('w_' if wall else 'i_') + name]()
    sc = R.scene; cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; co.rotation_euler = (math.pi / 2, 0, 0); cam.sensor_width = 36
    if wall:
        # The room before the wall, for its light: floor, ceiling, the other wall.
        box(-3, -6, -.1, 6, .4, 0, m_(0xa89878, .6)); box(-3, -6, 3.2, 6, .4, 3.3, m_(0xe8e4da, .9)); box(-3, -6.1, 0, 6, -6, 3.2, m_(0xb8b0a0, .9))
        dim = name in ('arcade', 'cafe', 'booths', 'flash', 'liquor'); [panel(x, y, 3.18, 1.2, .25, (38 if dim else 58), WARM if name in ('cafe', 'booths', 'liquor') else COOL if name in ('dryers', 'phones', 'pharmacy') else NEUT) for x in (.4, 2.8) for y in (-1.3, -3.6)]
        co.location = (1.6, -5.8, 1.7); cam.lens = 36 * 5.8 / 3.2; cam.sensor_fit = 'HORIZONTAL'; cam.shift_y = 0; sc.render.resolution_x, sc.render.resolution_y = 1024, 960
    else:
        co.location = (0, -6, 1.15); cam.sensor_fit = 'HORIZONTAL'; cam.lens = 36 * 6; cam.shift_y = (.75 - 1.15); sc.render.resolution_x, sc.render.resolution_y = 512, 768; sc.render.film_transparent = True
        panel(-1.2, -1.6, 3.0, 1.2, .6, 70, NEUT); panel(1.4, -.6, 3.0, 1, .6, 45, WARM); o = R.bpy.data.objects.new('f', bpy.data.lights.new('f', 'AREA')); o.data.energy = 30; o.data.size = 2; o.location = (0, -4, 1.4); o.rotation_euler = (math.pi / 2, 0, 0); sc.collection.objects.link(o)
        for ob in sc.objects:
            if ob.type == 'MESH' and ob.name.startswith('b') and ob.location.length == 0 and max(v.co.z for v in ob.data.vertices) > 2.9: ob.visible_camera = False
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; b = w.node_tree.nodes['Background']; b.inputs[0].default_value = (.8, .88, 1, 1); b.inputs[1].default_value = .5
    sc.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices(); [setattr(d, 'use', d.type != 'CPU') for d in p.devices]; sc.cycles.device = 'GPU'
    sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.filepath = f'{OUT}/{"wall" if wall else "thing"}_{name}.png'; bpy.ops.render.render(write_still=True)
for n in (ONLY or WALLS + THINGS): render(n); print('DONE', n)
