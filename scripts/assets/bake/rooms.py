# blender -b --factory-startup -P rooms.py -- <downloads> <outdir> <samples> [names...]
# Rooms seen through a window, rendered from f = depth in front of the glass so that the glass rectangle fills the frame.
import bpy, sys, os, math, random
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]
DL, OUT, SPP, ONLY = A[0], A[1], int(A[2]), A[3:]
scene = None; cache = {}

def reset():
    global scene, cache
    bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; cache = {}

def model(name):
    if name in cache: return cache[name]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{DL}/{name}/{name}.gltf')
    new = [o for o in bpy.data.objects if o not in before]
    ms = [o for o in new if o.type == 'MESH']
    pts = [o.matrix_world @ Vector(c) for o in ms for c in o.bound_box]
    mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
    org = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))
    parts = [(o.data, Matrix.Translation(-org) @ o.matrix_world.copy()) for o in ms]
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
    cache[name] = (parts, mx - mn); print('MODEL', name, [round(v, 2) for v in mx - mn]); return cache[name]

def put(name, x, y, z=0, rot=0, s=1, top=False):
    parts, dim = model(name)
    if top: z = z - dim.z * s
    M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Scale(s, 4)
    for d, m in parts:
        o = bpy.data.objects.new(name, d); o.matrix_world = M @ m; scene.collection.objects.link(o)
    return dim * s

def lin(h): 
    c = [((h >> k) & 255) / 255 for k in (16, 8, 0)]; return [(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in c] + [1]
mats = {}
def mat(col, rough=.6, metal=0, emit=0, tex=None, tile=1, mix=0):
    m = bpy.data.materials.new('m'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = lin(col); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = lin(col); b.inputs['Emission Strength'].default_value = emit
    if tex:
        co = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / tile,) * 3
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{DL}/tex_{tex}/diff.jpg', check_existing=True); t.projection = 'BOX'
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
        nt.links.new(co.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], t.inputs[0]); nt.links.new(t.outputs[0], mx.inputs[6]); mx.inputs[7].default_value = lin(col)
        g = nt.nodes.new('ShaderNodeVectorMath'); g.operation = 'SCALE'; g.inputs[3].default_value = 1.6 + mix; nt.links.new(mx.outputs[2], g.inputs[0]); nt.links.new(g.outputs[0], b.inputs['Base Color'])
    return m
def box(x0, y0, z0, x1, y1, z1, m, bevel=0):
    me = bpy.data.meshes.new('b')
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); me.materials.append(m)
    o = bpy.data.objects.new('b', me); scene.collection.objects.link(o)
    if bevel: md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = 2
    return o
def cyl(x, y, z, r, h, m, axis='Z', seg=32):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=(x, y, z), vertices=seg, rotation={'Z': (0, 0, 0), 'Y': (math.pi / 2, 0, 0), 'X': (0, math.pi / 2, 0)}[axis])
    o = bpy.context.object; o.data.materials.append(m); bpy.ops.object.shade_smooth_by_angle(angle=.6); return o
def torus(x, y, z, R, r, m):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=(x, y, z), rotation=(math.pi / 2, 0, 0)); o = bpy.context.object; o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
def lamp(x, y, z, power, col=(1, .8, .55), size=.12):
    l = bpy.data.lights.new('l', 'POINT'); l.energy = power; l.color = col; l.shadow_soft_size = size; o = bpy.data.objects.new('l', l); o.location = (x, y, z); scene.collection.objects.link(o)
def panel(x, y, z, sx, sy, power, col=(1, .97, .92)):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = power; l.color = col; l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; o = bpy.data.objects.new('l', l); o.location = (x, y, z - .02); scene.collection.objects.link(o)
    box(x - sx / 2, y - sy / 2, z - .015, x + sx / 2, y + sy / 2, z + .02, mat(0xffffff, emit=5))
def shell(W, H, D, wall, floor, ceil=0xe8e4da, wtex='painted_plaster_wall', ftex='wood_floor', skirt=0xe6e2d8):
    w = mat(wall, .85, tex=wtex, tile=2) if wtex else mat(wall, .85)
    f = mat(floor, .45, tex=ftex, tile=1.6) if ftex else mat(floor, .4)
    box(-.1, 0, -.1, W + .1, D + .1, 0, f); box(-.1, 0, H, W + .1, D + .1, H + .1, mat(ceil, .9)); box(-.1, D, 0, W + .1, D + .1, H, w); box(-.1, 0, 0, 0, D, H, w); box(W, 0, 0, W + .1, D, H, w)
    if skirt:
        s = mat(skirt, .5); box(0, D - .02, 0, W, D, .11, s); box(0, 0, 0, .02, D, .11, s); box(W - .02, 0, 0, W, D, .11, s)
def picture(x, D, z, w, h, frame, seed, on='back', W=0):
    r = random.Random(seed); 
    def b(u0, v0, u1, v1, d, m):
        if on == 'back': box(x + u0, D - d, z + v0, x + u1, D, z + v1, m)
        elif on == 'left': box(0, x + u0, z + v0, d, x + u1, z + v1, m)
        else: box(W - d, x + u0, z + v0, W, x + u1, z + v1, m)
    b(-w / 2, -h / 2, w / 2, h / 2, .03, mat(frame, .4)); b(-w / 2 + .04, -h / 2 + .04, w / 2 - .04, h / 2 - .04, .034, mat(0xe9e3d3))
    pal = [0x37505c, 0xa9593c, 0xc9a45a, 0x5b6b4a, 0x2b2b30, 0x8a9aa5]
    for _ in range(6):
        a, c = sorted((r.uniform(-w / 2 + .09, w / 2 - .09), r.uniform(-w / 2 + .09, w / 2 - .09))); e, g = sorted((r.uniform(-h / 2 + .09, h / 2 - .09), r.uniform(-h / 2 + .09, h / 2 - .09)))
        b(a, e, c, g, .036 + .001 * _, mat(r.choice(pal), .8))
def goods(x0, x1, y0, y1, z, hmax, seed, pal, wmin=.07, wmax=.2, fill=.95):
    r = random.Random(seed); x = x0
    ms = [mat(c, .45) for c in pal]; lab = mat(0xe8e2d2, .6)
    while x < x1 - wmin:
        w = min(r.uniform(wmin, wmax), x1 - x); h = r.uniform(.5, .95) * hmax
        n = max(1, int((y1 - y0) / .16))
        if r.random() < fill:
            m = r.choice(ms); g = r.random()
            if g < .4 and w < .13:
                cyl(x + w / 2, y0 + w / 2 + .01, z + h * .35, w * .45, h * .7, m, seg=14); cyl(x + w / 2, y0 + w / 2 + .01, z + h * .82, w * .17, h * .3, m, seg=10); cyl(x + w / 2, y0 + w / 2 + .008, z + h * .32, w * .455, h * .3, lab, seg=14)
            else:
                box(x + .005, y0 + r.uniform(0, .03), z, x + w - .005, y1, z + h, m)
                if g < .8: box(x + w * .2, y0 - .002, z + h * .35, x + w * .8, y0 + .02, z + h * .75, lab if r.random() < .5 else r.choice(ms))
        x += w
def rack(x0, x1, y0, depth, levels, seed, pal, z0=.12, step=.4, back=None, frame=0x8b8d8e):
    m = mat(frame, .4, .3)
    for x in (x0, x1 - .03): box(x, y0, 0, x + .03, y0 + depth, z0 + levels * step, m)
    if back: box(x0, y0 + depth - .02, 0, x1, y0 + depth, z0 + levels * step, mat(back))
    for k in range(levels):
        box(x0, y0, z0 + k * step - .03, x1, y0 + depth, z0 + k * step, m); goods(x0 + .04, x1 - .04, y0 + .03, y0 + depth - .03, z0 + k * step, step - .08, seed * 31 + k, pal)
GROC = [0x9c2f27, 0xc98f2c, 0x2f5a7a, 0x3f6b3c, 0xd9d2c0, 0x7a3f22, 0x2a2a2e, 0xb8562c, 0x6f8fa0, 0xe0c878]
BOT = [0x2b3a1e, 0x4a2412, 0x1c2a1c, 0x7a5a28, 0x8a9a98, 0x5a1a1a, 0x30383c, 0xa87838]
WARM = (1, .72, .42); NEUT = (1, .93, .82); COOL = (.92, .97, 1)

def curtain(x0, x1, z0, z1, y, col, amp=.035, waves=9, a=1):
    n = 90; vs = []; fs = []
    for i in range(n + 1):
        t = i / n; x = x0 + (x1 - x0) * t; d = amp * math.sin(t * waves * 2 * math.pi + math.sin(t * 7) * 1.2)
        vs += [(x, y + d * .7, z1), (x, y + d * 1.4 + .01 * math.sin(t * 23), z0)]
        if i: k = 2 * i; fs.append((k - 2, k, k + 1, k - 1))
    me = bpy.data.meshes.new('c'); me.from_pydata(vs, [], fs); m = mat(col, .95); me.materials.append(m)
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new('c', me); scene.collection.objects.link(o)

# --- rooms: fn(), W, H, D
def r_living():
    shell(3.2, 2.9, 3.8, 0xb9ad94, 0xd8c4a4); put('sofa_02', 1.45, 3.2); picture(1.1, 3.8, 1.75, .9, .62, 0x2a211a, 3); picture(2.1, 3.8, 1.8, .5, .7, 0x2a211a, 4)
    put('potted_plant_01', 2.75, 3.3, s=1); put('side_table_01', .35, 3.3); put('modern_ceiling_lamp_01', 1.6, 1.9, 2.9, top=True); lamp(1.6, 1.9, 1.8, 60, WARM); panel(1.6, 1.4, 2.89, .3, .3, 25, WARM); lamp(.35, 3.2, 1.25, 14, WARM)
    picture(1.6, 0, 1.7, .6, .8, 0x3a3029, 8, 'right', 3.2)
def r_books():
    shell(3.2, 2.9, 3.6, 0x7d8a86, 0xd0b898); put('wooden_bookshelf_worn', .85, 3.35); [goods(.32, 1.38, 3.12, 3.35, .1 + k * .41, .3, 5 + k, [0x6b2f24, 0x2f4a5a, 0x8a7a4a, 0x2a2a2a, 0xc8bfa8], .025, .06) for k in range(5)]
    put('GreenChair_01', 2.35, 2.6, rot=-25); picture(2.3, 3.6, 1.75, .8, 1.0, 0x1d1d1d, 11); put('modern_ceiling_lamp_01', 1.6, 1.7, 2.9, top=True); lamp(1.6, 1.7, 1.8, 75, WARM); panel(1.6, 1.0, 2.89, .3, .3, 25, WARM); picture(1.8, 0, 1.7, .9, .6, 0x4a3a2a, 17, 'left')
def r_dining():
    shell(3.2, 2.9, 4.2, 0xc9b9a0, 0xd8c4a4); put('round_wooden_table_01', 1.5, 2.1); put('dining_chair_02', 1.5, 2.95, rot=0); put('dining_chair_02', .75, 2.1, rot=90); put('dining_chair_02', 2.25, 2.1, rot=-90)
    put('vintage_cabinet_01', 2.4, 3.9); put('hanging_industrial_lamp', 1.5, 2.1, 2.9, top=True); lamp(1.5, 2.1, 1.5, 60, WARM); panel(1.6, .9, 2.89, .3, .3, 30, WARM); panel(1.6, 3.4, 2.89, .3, .3, 25, WARM); picture(1.0, 4.2, 1.7, 1.0, .7, 0x2a211a, 21); put('ceramic_vase_01', 1.5, 2.1, .76)
def r_kitchen():
    shell(3.2, 2.9, 3.4, 0xd5d2c4, 0xb9b0a0, ftex='floor_tiles_06'); c = mat(0xdad6cb, .4); t = mat(0x3c3a38, .25)
    box(.0, 2.8, 0, 3.2, 3.4, .88, c); box(0, 2.76, .88, 3.2, 3.4, .92, t); h = mat(0x9a9a98, .3, 1)
    for k in range(5): box(.03 + k * .64, 2.785, .1, .61 + k * .64, 2.8, .84, mat(0xe6e2d6, .4)); box(.5 + k * .64, 2.76, .6, .52 + k * .64, 2.785, .78, h)
    for k in (0, 1, 3, 4): box(.02 + k * .64, 3.05, 1.5, .62 + k * .64, 3.4, 2.25, mat(0xe6e2d6, .4))
    put('vintage_microwave', .45, 3.1, .92); put('pot_enamel_01', 1.6, 3.1, .92) if os.path.exists(f'{DL}/pot_enamel_01') else None; box(1.3, 2.98, 1.65, 1.9, 3.4, 1.8, h); put('wicker_basket_01', 2.5, 3.1, .92)
    panel(1.6, 1.6, 2.88, .9, .3, 70, NEUT); put('bar_chair_round_01', 2.2, 1.9)
def r_bed():
    shell(3.2, 2.9, 3.6, 0xa79a9c, 0xd0b898); put('painted_wooden_cabinet', .7, 3.3); put('ornate_mirror_01', 1.6, 3.58, 1.95, s=1); put('drawer_cabinet', 1.9, 3.3); put('ceramic_vase_03', 1.65, 3.3, .8); lamp(2.6, 3.0, 1.2, 25, WARM); lamp(1.6, 1.6, 2.5, 22, WARM)
    put('side_table_01', 2.75, 3.2); put('vintage_suitcase', .7, 3.3, 1.19, s=.55); cyl(2.75, 3.2, .9, .13, .22, mat(0xffd9a0, emit=2.2))
def r_office():
    shell(3.4, 2.9, 5, 0xc4c6c2, 0x6e7072, ftex=None, skirt=0x3a3c3e); put('metal_office_desk', 1.2, 3.0, rot=0); put('classic_laptop', 1.2, 3.0, .79, s=.6); put('steel_frame_shelves_01', 2.7, 4.7, s=.1); put('drawer_cabinet', .5, 4.7)
    picture(1.3, 5, 1.7, 1.2, .8, 0x2b2b2b, 31)
    for y in (1.2, 3.4): panel(1.7, y, 2.88, 1.2, .3, 55, COOL)
def r_openoffice():
    shell(3.4, 2.9, 7, 0xb8bbb8, 0x565a5e, ftex=None, skirt=0x2f3133)
    for y in (2.4, 4.2, 6.0): put('metal_office_desk', .95, y); put('metal_office_desk', 2.6, y); put('classic_laptop', .95, y, .79, s=.75); put('classic_laptop', 2.6, y, .79, s=.75); box(1.7, y - .5, 0, 1.76, y + .7, 1.35, mat(0x7a828a, .9))
    for y in (.9, 2.7, 4.5, 6.3): panel(1.7, y, 2.88, 1.3, .3, 45, COOL)
    put('potted_plant_04', .35, 6.7)
def r_hall():
    shell(3.2, 2.9, 5, 0xc2b18a, 0xccb494); box(1.1, 4.96, 0, 2.1, 5, 2.1, mat(0x5a3a26, .4)); box(1.0, 4.95, 0, 1.1, 5, 2.2, mat(0xe6e2d8)); box(2.1, 4.95, 0, 2.2, 5, 2.2, mat(0xe6e2d8)); box(1.0, 4.95, 2.1, 2.2, 5, 2.2, mat(0xe6e2d8))
    picture(1.5, 0, 1.7, .7, .9, 0x1d1d1d, 41, 'left'); picture(3.2, 0, 1.7, .7, .5, 0x4a3a2a, 42, 'left'); picture(2.4, 0, 1.7, .8, 1.1, 0x4a3a2a, 43, 'right', 3.2); put('potted_plant_02', 2.8, 4.6); put('modern_ceiling_lamp_01', 1.6, 2.2, 2.9, top=True); lamp(1.6, 2.2, 1.8, 90, WARM); panel(1.6, 3.6, 2.89, .3, .3, 30, WARM)

def s_laundry():
    shell(6, 3.2, 5, 0xc9d0cd, 0xa8a8a0, ftex='floor_tiles_06', skirt=0x4a5558); w = mat(0xdfe0dc, .3); ch = mat(0xb9bcbd, .15, 1); g = mat(0x0c1114, .05); k = mat(0x30383d, .4)
    for i in range(8):
        for r in range(2):
            x = .15 + i * .72; z = .06 + r * .98; box(x, 4.3, z, x + .7, 5, z + .95, w, .015); torus(x + .35, 4.28, z + .42, .22, .035, ch); cyl(x + .35, 4.29, z + .42, .2, .05, g, 'Y'); box(x + .05, 4.285, z + .76, x + .65, 4.3, z + .9, k); box(x + .45, 4.28, z + .8, x + .58, 4.29, z + .86, mat(0x5ad0e0, emit=1.5))
    box(0, 4.9, 2.15, 6, 5, 2.7, mat(0x2f6f86, .5))
    m = mat(0x44729a, .5)
    for i in range(5): box(.12, 1.2 + i * .55, .4, .55, 1.68 + i * .55, .46, m, .02); box(.06, 1.2 + i * .55, .46, .12, 1.68 + i * .55, .85, m, .02)
    box(2.6, 2.2, .85, 4.6, 3.0, .9, mat(0xd8d6cf, .3)); box(2.7, 2.3, 0, 2.76, 2.9, .85, ch); box(4.44, 2.3, 0, 4.5, 2.9, .85, ch); put('wicker_basket_01', 3.1, 2.6, .9, s=1.5); put('wicker_basket_01', 4.0, 2.6, .9, s=1.3)
    for y in (1.2, 3.2):
        for x in (1.5, 4.5): panel(x, y, 3.18, 1.4, .28, 70, COOL)
def s_salon():
    shell(6, 3.2, 5, 0xcdbfb4, 0xe0d4c0, ftex='wood_floor')
    for i in range(3): put('BarberShopChair_01', 1.1 + i * 1.9, 3.3, rot=20 - i * 15); box(.55 + i * 1.9, 4.93, 1.0, 1.65 + i * 1.9, 4.97, 2.3, mat(0xd8dcdc, .03, 1)); box(.5 + i * 1.9, 4.6, .85, 1.7 + i * 1.9, 5, .9, mat(0x3a2a20, .3)); goods(.6 + i * 1.9, 1.6 + i * 1.9, 4.7, 4.85, .9, .22, 50 + i, [0xc07a8a, 0xe6ddcf, 0x4a5a6a, 0xb89a5a], .04, .08, .7)
    for i in range(3): lamp(1.1 + i * 1.9, 4.5, 2.6, 45, NEUT); cyl(1.1 + i * 1.9, 4.6, 2.5, .07, .16, mat(0xfff0d8, emit=6))
    rack(.0, .02 + 1.3, 1.6, .3, 4, 5, [0xb03a5a, 0xc98aa0, 0x7a2a4a, 0xe0c0b0, 0x5a4a7a, 0xd8b04a]); put('potted_plant_02', 5.6, 4.4); panel(3, 1.6, 3.18, 2, .3, 90, NEUT)
def s_grocery():
    shell(6, 3.2, 6, 0xd2ccba, 0xb0a898, ftex='old_linoleum_flooring_01'); rack(.05, 4.0, 5.5, .45, 6, 11, GROC, back=0x9a978c); 
    for x, sd in ((.9, 3), (2.9, 4)): rack(x, x + 1.5, 3.2, .5, 4, sd, GROC); 
    rack(.05, 1.6, 1.3, .4, 2, 77, GROC)
    fr = mat(0x24282b, .3); box(4.1, 5.35, 0, 5.95, 6, 2.2, fr); lit = mat(0xf4f8ff, emit=2.0)
    for i in range(3): box(4.16 + i * .6, 5.33, .15, 4.68 + i * .6, 5.36, 2.0, mat(0x9fb2ba, .4)); [goods(4.18 + i * .6, 4.66 + i * .6, 5.25, 5.33, .2 + k * .36, .28, 200 + i * 7 + k, BOT + GROC, .05, .08) for k in range(5)]; box(4.18 + i * .6, 5.2, 2.0, 4.66 + i * .6, 5.3, 2.04, lit)
    c = mat(0x6a5038, .4); box(4.7, 1.8, 0, 5.4, 4.0, .95, c); box(4.65, 1.75, .95, 5.45, 4.05, 1.0, mat(0xc8c0ae, .3)); put('CashRegister_01', 5.05, 2.7, 1.0, rot=-90); goods(4.72, 5.38, 1.8, 1.95, 1.0, .2, 8, GROC, .05, .1)
    for y in (1.2, 3.0, 4.8):
        for x in (1.5, 4.4): panel(x, y, 3.18, 1.3, .22, 55, NEUT)
def s_cafe():
    shell(6, 3.2, 5.5, 0x6d6a5c, 0xd0bca0); box(0, 5.42, 1.0, 6, 5.5, 2.2, mat(0xd8d4c8, .3)); c = mat(0x4a3020, .5); box(1.2, 3.7, 0, 5.9, 4.3, 1.02, c); box(1.15, 3.65, 1.02, 5.95, 4.35, 1.07, mat(0xb8a68c, .25))
    for i in range(3): box(1.3 + i * 1.5, 5.36, 2.25, 2.6 + i * 1.5, 5.42, 3.0, mat(0x16181a, .7)); [box(1.4 + i * 1.5, 5.35, 2.35 + k * .1, 1.4 + i * 1.5 + random.Random(i * 9 + k).uniform(.5, 1.05), 5.362, 2.375 + k * .1, mat(0xd8d2c0, .8)) for k in range(6)]
    for i in range(4): put('bar_chair_round_01', 1.8 + i * 1.05, 3.2)
    rack(1.3, 5.8, 5.05, .3, 2, 13, [0xd8d2c4, 0x7a4a2a, 0x3a3a3a, 0xc8a878], z0=1.25, step=.42); box(2.9, 3.75, 1.07, 4.2, 4.2, 1.5, mat(0xbfc8c8, .1)); put('croissant', 3.2, 3.9, 1.5, s=1.4); put('carrot_cake', 3.8, 3.95, 1.5); put('CashRegister_01', 5.2, 4.0, 1.07)
    put('round_wooden_table_01', .8, 1.9); put('dining_chair_02', .8, 2.75); put('dining_chair_02', 1.6, 1.9, rot=-90)
    for i in range(4): put('hanging_industrial_lamp', 1.7 + i * 1.15, 3.9, 3.2, top=True); lamp(1.7 + i * 1.15, 3.9, 2.0, 38, WARM)
    lamp(1.0, 1.9, 2.5, 80, WARM); lamp(4.5, 1.2, 2.8, 80, WARM); lamp(3.5, 4.9, 2.9, 60, NEUT); picture(2.4, 0, 1.8, .8, 1.0, 0x1d1d1d, 61, 'left'); picture(1.6, 0, 1.8, 1.2, .8, 0x1d1d1d, 62, 'right', 6)
def s_pawn():
    shell(6, 3.2, 5, 0x9a9484, 0x7a7468, ftex='old_linoleum_flooring_01'); P = [0x2a2a2e, 0x55585a, 0x8a6a3a, 0x3f4a55, 0x7a2f26, 0xb8b2a4]; rack(.05, 5.95, 4.5, .45, 5, 21, P, back=0x6a655a, step=.44)
    for i, (n, x, z) in enumerate((('boombox', .8, 1.0), ('Television_01', 1.9, 1.0), ('boombox', 3.2, 1.44), ('cassette_player', 4.0, 1.0), ('Camera_01', 4.6, 1.44), ('Television_01', 5.2, 1.0))): put(n, x, 4.55, z)
    gl = mat(0xaab8b8, .08); fr = mat(0x2c2c2c, .4); box(.8, 2.9, 0, 5.2, 3.5, .5, fr); box(.8, 2.9, .5, 5.2, 3.5, .98, gl); box(.78, 2.88, .98, 5.22, 3.52, 1.02, fr); goods(.9, 5.1, 2.86, 2.9, .55, .2, 71, [0xc9a24a, 0xb8b8b8, 0x2a2a2a, 0x7a3a2a], .04, .1)
    for i in range(5):
        x = .8 + i * 1.05; col = mat([0x7a3a1a, 0x1c1c1e, 0x8a5a22, 0x5a1a18, 0xc09a5a][i], .25); cyl(x, 4.4, 2.35, .16, .08, col, 'Y'); cyl(x, 4.4, 2.58, .12, .08, col, 'Y'); box(x - .025, 4.38, 2.6, x + .025, 4.42, 3.1, mat(0x3a2414, .4))
    put('CashRegister_01', 4.6, 3.2, 1.02)
    for y in (1.2, 3.2):
        for x in (1.6, 4.4): panel(x, y, 3.18, 1.3, .25, 65, NEUT)
def s_office():
    shell(6, 3.2, 5, 0xc0b8a4, 0x67625a, ftex=None, skirt=0x3a3632); put('metal_office_desk', 3.6, 3.4); put('classic_laptop', 3.6, 3.4, .79, s=.6); put('GreenChair_01', 1.0, 2.8, rot=60); put('GreenChair_01', 1.0, 1.7, rot=90); put('drawer_cabinet', 5.4, 4.7); put('drawer_cabinet', 4.8, 4.7); put('potted_plant_01', .5, 4.4)
    for i in range(4): picture(1.4 + i * .95, 5, 1.8, .7, .95, 0x1d1d1d, 80 + i)
    put('desk_lamp_arm_01', 4.2, 3.6, .79, s=.7)
    for y in (1.3, 3.3):
        for x in (1.6, 4.4): panel(x, y, 3.18, 1.2, .3, 60, NEUT)
def s_bar():
    shell(6, 3.2, 6, 0x4a3426, 0x5a3e28); c = mat(0x33200f, .3); box(1.0, 4.0, 0, 5.9, 4.6, 1.08, c); box(.95, 3.92, 1.08, 5.95, 4.65, 1.14, mat(0x5a3a1e, .15)); box(.8, 5.9, .9, 5.8, 5.95, 2.7, mat(0x9aa0a0, .05, 1))
    for k in range(3): box(.8, 5.65, 1.2 + k * .5, 5.8, 5.9, 1.23 + k * .5, mat(0x3a2412, .4)); goods(.9, 5.7, 5.68, 5.85, 1.23 + k * .5, .38, 90 + k, BOT, .06, .1); box(.9, 5.88, 1.19 + k * .5, 5.7, 5.9, 1.2 + k * .5, mat(0xffc070, emit=8))
    for i in range(4): put('bar_chair_round_01', 1.6 + i * 1.1, 3.4)
    for i in range(3): put('hanging_industrial_lamp', 1.6 + i * 1.6, 4.2, 3.2, top=True); lamp(1.6 + i * 1.6, 4.2, 2.0, 40, WARM)
    put('round_wooden_table_01', .8, 2.0); put('dining_chair_02', .8, 2.8); lamp(3.5, 5.4, 2.6, 40, WARM); lamp(1, 1.6, 2.6, 70, WARM); lamp(4.8, 1.4, 2.7, 70, WARM); lamp(3.5, 4.9, 2.9, 60, WARM); picture(2.2, 0, 1.8, 1.0, .7, 0x1d1d1d, 95, 'left'); picture(2.4, 0, 1.8, .7, .9, 0x1d1d1d, 96, 'right', 6)
def s_lobby():
    shell(6, 3.2, 6, 0xb8ab93, 0x9c9488, wtex='plastered_wall', ftex='floor_tiles_06', skirt=0x3a342c); d = mat(0x4a3624, .35); box(2.0, 4.3, 0, 4.4, 4.9, 1.1, d); box(1.95, 4.25, 1.1, 4.45, 4.95, 1.15, mat(0xd2c8b4, .15)); box(1.5, 5.9, 0, 4.9, 6, 3.2, mat(0x6a5038, .4))
    st = mat(0xa8aaac, .25, 1)
    for x in (.15, 5.05): box(x, 5.9, 0, x + .8, 5.97, 2.2, st); box(x + .395, 5.88, 0, x + .405, 5.9, 2.2, mat(0x222222))
    put('mid_century_lounge_chair', .75, 3.3, rot=70); put('mid_century_lounge_chair', .75, 2.0, rot=110); put('side_table_01', .45, 2.65); put('potted_plant_01', 5.4, 4.4); put('potted_plant_01', .5, 4.4)
    for y in (1.4, 3.2, 5.0):
        for x in (1.5, 3, 4.5): lamp(x, y, 3.05, 30, NEUT); cyl(x, y, 3.19, .07, .02, mat(0xfff0d8, emit=12))

def s_lobby2():
    # An apartment house: a runner over tiles, letter boxes, a mirror and two chairs under a pendant.
    shell(6, 3.2, 6, 0x8f9a92, 0xb9ae9c, wtex='painted_plaster_wall', ftex='floor_tiles_06', skirt=0x2f2a24); br = mat(0xa8854a, .3, 1); wd = mat(0x4a3020, .4)
    box(2.3, .1, 0, 3.7, 5.9, .012, mat(0x5a2420, .95)); box(2.36, .1, .012, 2.42, 5.9, .014, mat(0xb08a4a, .9)); box(3.58, .1, .012, 3.64, 5.9, .014, mat(0xb08a4a, .9))
    for k in range(6):
        for j in range(4): box(5.96, 2.2 + k * .36, 1.0 + j * .2, 5.985, 2.52 + k * .36, 1.17 + j * .2, br)
    box(5.985, 2.1, .9, 6, 4.5, 1.9, wd); box(2.35, 5.94, 0, 3.65, 6, 2.25, wd); box(2.45, 5.92, .1, 2.98, 5.95, 2.15, mat(0x6a4a30, .35)); box(3.02, 5.92, .1, 3.55, 5.95, 2.15, mat(0x6a4a30, .35))
    put('mid_century_lounge_chair', .7, 4.0, rot=75); put('mid_century_lounge_chair', .7, 2.4, rot=105); put('side_table_01', .45, 3.2); put('potted_plant_02', 5.4, 5.2); put('potted_plant_01', .6, 5.3)
    picture(3.2, 0, 1.8, 1.1, .8, 0x2a211a, 101, 'left')
    for y in (1.6, 4.2): put('modern_ceiling_lamp_01', 3, y, 3.2, top=True); lamp(3, y, 2.1, 110, WARM)
    for x in (1.2, 4.8):
        for y in (1.2, 3, 4.8): lamp(x, y, 3.05, 14, WARM); cyl(x, y, 3.19, .06, .02, mat(0xffe2b8, emit=9))
def s_bank():
    # A banking hall: a marble floor, a teller counter under glass screens across the back, a desk to the right, rope posts.
    shell(6, 3.2, 6, 0xcfc6b2, 0xcfc8ba, wtex='plastered_wall', ftex='floor_tiles_06', skirt=0x3a2f26); wd = mat(0x4b2f1c, .3); br = mat(0xb08d4c, .25, 1); mar = mat(0xd8d2c6, .12); dk = mat(0x241a14, .4)
    box(.3, 4.4, 0, 4.6, 4.95, 1.05, wd); box(.22, 4.32, 1.05, 4.68, 5.0, 1.11, mar)
    for k in range(4): box(.42 + k * 1.05, 4.385, .15, 1.3 + k * 1.05, 4.4, .92, mat(0x5e3d26, .3)); box(.3 + k * 1.075, 4.62, 1.11, .34 + k * 1.075, 4.66, 2.15, br); box(.62 + k * 1.05, 4.6, 1.11, 1.1 + k * 1.05, 4.61, 1.13, br); put('classic_laptop', .86 + k * 1.05, 4.82, 1.11, rot=180, s=.6)
    box(4.6, 4.62, 1.11, 4.64, 4.66, 2.15, br); box(.28, 4.6, 2.15, 4.66, 4.68, 2.24, br)
    box(.0, 5.94, 0, 6, 6, 2.5, wd); [box(.1 + k * .98, 5.92, .2, .98 + k * .98, 5.95, 2.35, mat(0x5e3d26, .3)) for k in range(6)]; put('wall_clock', 2.45, 5.9, 2.62) if os.path.exists(f'{DL}/wall_clock') else None
    for x in (1.4, 2.5, 3.6): cyl(x, 3.1, .5, .022, 1, br); cyl(x, 3.1, .015, .16, .03, br); cyl(x, 3.1, 1.0, .035, .05, br)
    for a, b in ((1.4, 2.5), (2.5, 3.6)):
        n = 14
        for i in range(n):
            t = (i + .5) / n; cyl(a + (b - a) * t, 3.1, .92 - .22 * (1 - (2 * t - 1) ** 2), .018, (b - a) / n * 1.15, mat(0x5a1420, .9), axis='X', seg=10)
    put('metal_office_desk', 5.2, 2.5, rot=90); put('classic_laptop', 5.2, 2.5, .79, rot=90, s=.6); put('modern_arm_chair_01', 4.3, 2.5, rot=-90); put('potted_plant_01', 5.5, 4.6); put('potted_plant_02', .4, 1.4)
    picture(2.6, 0, 1.8, 1.2, .8, 0x3a2a18, 111, 'left'); picture(2.6, 0, 1.8, 1.2, .8, 0x3a2a18, 112, 'right', 6)
    for y in (1.5, 3.4):
        for x in (1.5, 4.5): lamp(x, y, 2.9, 70, NEUT); cyl(x, y, 3.17, .22, .05, mat(0xfff0d0, emit=5))
    for x in (.9, 2.0, 3.0, 4.1): lamp(x, 4.7, 2.7, 16, WARM)

ROOMS = {f.__name__: (f, W, H, D) for f, W, H, D in [
    (r_living, 3.2, 2.9, 3.8), (r_books, 3.2, 2.9, 3.6), (r_dining, 3.2, 2.9, 4.2), (r_kitchen, 3.2, 2.9, 3.4), (r_bed, 3.2, 2.9, 3.6), (r_office, 3.4, 2.9, 5), (r_openoffice, 3.4, 2.9, 7), (r_hall, 3.2, 2.9, 5),
    (s_laundry, 6, 3.2, 5), (s_salon, 6, 3.2, 5), (s_grocery, 6, 3.2, 6), (s_cafe, 6, 3.2, 5.5), (s_pawn, 6, 3.2, 5), (s_office, 6, 3.2, 5), (s_bar, 6, 3.2, 6), (s_lobby, 6, 3.2, 6), (s_lobby2, 6, 3.2, 6), (s_bank, 6, 3.2, 6)]}
def render(name):
    f, W, H, D = ROOMS[name]; reset(); random.seed(name); f()
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); scene.collection.objects.link(co); scene.camera = co
    co.location = (W / 2, -D, H / 2); co.rotation_euler = (math.pi / 2, 0, 0); cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36; cam.lens = 36 * D / W; cam.clip_start = D - .001
    w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.75, .85, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .6
    scene.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'OPTIX'; p.get_devices(); [setattr(d, 'use', d.type != 'CPU') for d in p.devices]; scene.cycles.device = 'GPU'
    scene.cycles.samples = SPP; scene.cycles.use_denoising = True; scene.view_settings.view_transform = 'Standard'; scene.view_settings.exposure = 0
    px = 1024 if name[0] == 's' else 768
    scene.render.resolution_x = px; scene.render.resolution_y = round(px * H / W); scene.render.filepath = f'{OUT}/{name}.png'; bpy.ops.render.render(write_still=True)
for n in (ONLY or ROOMS): render(n); print('DONE', n)
