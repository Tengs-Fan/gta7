# blender -b --factory-startup -P windows.py -- <downloads> <outdir>
# Orthographic bakes of window joinery: <out>/<k>_{albedo,normal,ao,mask}.png, one 1024 px tile per design.
import bpy, sys, math, random, json
from mathutils import Matrix, Vector
A = sys.argv[sys.argv.index('--') + 1:]; DL, OUT = A[:2]
PH = f'{DL}/modular_urban_apartments_facade/modular_urban_apartments_facade.gltf'
bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(col, noise=.12, scale=9, tex=None, tile=1.2):
    m = bpy.data.materials.new('m'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    if tex:
        co = nt.nodes.new('ShaderNodeNewGeometry'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / tile,) * 3
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{DL}/tex_{tex}/diff.jpg', check_existing=True); t.projection = 'BOX'; nt.links.new(co.outputs['Position'], mp.inputs[0]); nt.links.new(mp.outputs[0], t.inputs[0])
        h = nt.nodes.new('ShaderNodeMix'); h.data_type = 'RGBA'; h.blend_type = 'MULTIPLY'; h.inputs[0].default_value = 1; nt.links.new(t.outputs[0], h.inputs[6]); h.inputs[7].default_value = (*col, 1); nt.links.new(h.outputs[2], b.inputs['Base Color'])
        return m
    co = nt.nodes.new('ShaderNodeNewGeometry'); n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 6; n.inputs['Roughness'].default_value = .7
    nt.links.new(co.outputs['Position'], n.inputs['Vector']); r = nt.nodes.new('ShaderNodeMix'); r.data_type = 'RGBA'; r.inputs[6].default_value = (*[c * (1 - 2.5 * noise) for c in col], 1); r.inputs[7].default_value = (*[c * (1 + 2.5 * noise) for c in col], 1)
    nt.links.new(n.outputs[0], r.inputs[0]); nt.links.new(r.outputs[2], b.inputs['Base Color']); return m
PAINT = lambda: mat((.62, .62, .6), .1); STONE = lambda: mat((1.15, 1.1, 1.0), tex='concrete_floor_02' if False else 'plastered_wall', tile=1.0); ALU = lambda: mat((.55, .56, .57), .04); STEEL = lambda: mat((.6, .6, .58), .2, 22)
col = None
def link(o): col.objects.link(o); return o
def box(x0, y0, z0, x1, y1, z1, m, bevel=.004):
    me = bpy.data.meshes.new('b'); v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); me.materials.append(m); o = link(bpy.data.objects.new('b', me))
    if bevel: md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = 2
    return o
def ph(name, hole, W, H, flip=False, keep=None):
    src = bpy.data.objects[name]; me = src.data.copy(); x0, z0, x1, z1 = hole
    base = {'window_centered_small': 12, 'window_centered_large': 8, 'window_centered_double': 16}[name[:-3]]; zb = {'1': 4, '2': 8, '3': 12}[name[-1]]
    M = Matrix.Scale(W / (x1 - x0), 4, (1, 0, 0)) @ Matrix.Scale(H / (z1 - z0), 4, (0, 0, 1)) @ Matrix.Translation((-base - x0, 0, -zb - z0)) @ src.matrix_world
    import bmesh; bm = bmesh.new(); bm.from_mesh(me); gl = [i for i, m in enumerate(me.materials) if m.name.endswith('glass')]
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in gl], context='FACES'); bm.to_mesh(me); o = link(bpy.data.objects.new(name, me)); o.matrix_world = M; return o
def sash(x0, z0, x1, z1, y, m, s=.045, bot=None, d=.035):
    bot = bot or s; box(x0, y, z0, x0 + s, y + d, z1, m); box(x1 - s, y, z0, x1, y + d, z1, m); box(x0 + s, y, z0, x1 - s, y + d, z0 + bot, m); box(x0 + s, y, z1 - s, x1 - s, y + d, z1, m)
def frame(W, H, y, m, f=.05, d=.09):
    box(0, y, 0, f, y + d, H, m); box(W - f, y, 0, W, y + d, H, m); box(0, y, H - f, W, y + d, H, m); box(0, y, 0, W, y + d, f, m)
def sill(W, m, h=.12, over=.1, out=.07): box(-over, -out, -h, W + over, .16, 0, m, .012)
SM2, SM3, LG3 = (1.0, .46, 2.0, 2.15), (1.11, .47, 1.89, 2.098), (.659, .47, 2.341, 2.098)
def d_hood(W, H): ph('window_centered_small_02', SM2, W, H)
def d_lintel(W, H, up=0):
    p = PAINT(); s = STONE(); box(-.13, -.025, H, W + .13, .1, H + .3, s, .01); box(-.13, -.045, H + .26, W + .13, .1, H + .3, s, .008); sill(W, s, .11, .1, .06); frame(W, H, .09, p, .055, .06)
    mid = H * .52; sash(.055, mid - .025, W - .055, H - .055, .105, p, .042, .05); sash(.055, .05 + up, W - .055, mid + .025 + up, .15, p, .042, .075)
def d_lintel_up(W, H): d_lintel(W, H, .42)
def d_arch(W, H):
    p = PAINT(); br = mat((.9, .85, .8), tex='red_brick_03', tile=.8); s = STONE(); n = 15
    for i in range(n):
        t = (i + .5) / n; x = -.06 + (W + .12) * t; a = (t - .5) * .5; o = box(-.036, -.012, 0, .036, .1, .3, br, .006); o.matrix_world = Matrix.Translation((x, 0, H - .005 + .05 * (1 - (2 * t - 1) ** 2))) @ Matrix.Rotation(a, 4, 'Y')
    sill(W, s, .1, .08, .05); frame(W, H, .1, p, .06, .06); mid = H * .5; sash(.06, mid - .025, W - .06, H - .06, .115, p, .042, .05); sash(.06, .06, W - .06, mid + .025, .155, p, .042, .075)
    for k in (1, 2): x = .06 + (W - .12) * k / 3; box(x - .011, .115, mid, x + .011, .14, H - .08, p)
    box(.08, .115, mid + (H - mid) * .5 - .011, W - .08, .14, mid + (H - mid) * .5 + .011, p)
def d_pair(W, H): ph('window_centered_large_03', LG3, W, H); sill(W, STONE(), .1, .08, .05)
def d_casement(W, H):
    a = PAINT(); s = STONE(); 
    for x0, x1 in ((-.12, 0), (W, W + .12)): box(x0, -.03, 0, x1, .1, H, s, .01)
    box(-.12, -.03, H, W + .12, .1, H + .14, s, .01); sill(W, s, .13, .14, .07); frame(W, H, .1, a, .045, .06); t = H * .7; box(0, .1, t - .025, W, .16, t + .025, a)
    for x in (W / 3, 2 * W / 3): box(x - .025, .1, 0, x + .025, .16, H, a)
    for k in (0, 2): sash(W * k / 3 + .03, .045, W * (k + 1) / 3 - .03, t - .025, .11, a, .035)
def d_ribbon(W, H):
    a = ALU(); box(0, .02, 0, W, .12, .06, a); box(0, .02, H - .06, W, .12, H, a); box(0, -.05, -.06, W, .1, 0, a, .006)
    for k in range(5): x = W * k / 4; box(max(x - .03, 0), .0, 0, min(x + .03, W), .12, H, a)
    z = H * .68; box(0, .03, z - .025, W, .12, z + .025, a); sash(W * .25 + .03, .06, W * .5 - .03, z - .025, .04, a, .04)
def d_punched(W, H):
    a = ALU(); box(0, .02, 0, W, .12, .06, a); box(0, .02, H - .06, W, .12, H, a); box(0, -.05, -.06, W, .1, 0, a, .006)
    for x in (0, W / 2, W): box(max(x - .04, 0), -.02, 0, min(x + .04, W), .12, H, a)
    z = H * .3; box(0, .03, z - .025, W, .12, z + .025, a)
def d_hotel(W, H):
    a = ALU(); s = STONE(); g = mat((.42, .42, .41), .1); frame(W, H, .05, a, .05, .08); box(W * .5 - .03, .05, .05, W * .5 + .03, .12, H - .05, a); sash(.05, .05, W * .5 + .02, H - .05, .07, a, .045); box(-.05, -.04, -.07, W + .05, .1, 0, s, .01)
    x0 = W * .5 - .5; box(x0, -.01, -.47, x0 + 1, .02, -.1, g, .01)
    for k in range(9): o = box(x0 + .04, -.03, -.43 + k * .036, x0 + .96, -.005, -.415 + k * .036, g, .002)
def d_house(W, H):
    p = PAINT()
    for x0, x1 in ((-.13, 0), (W, W + .13)): box(x0, -.035, -.05, x1, .05, H, p, .006)
    box(-.16, -.045, H, W + .16, .05, H + .16, p, .008); box(-.19, -.08, H + .16, W + .19, .05, H + .2, p, .01); box(-.17, -.08, -.1, W + .17, .05, -.05, p, .01); box(-.13, -.03, -.2, W + .13, .05, -.1, p, .006)
    frame(W, H, .04, p, .035, .06)
    for a, b in ((0, W / 2), (W / 2, W)):
        m = H * .5; sash(a + .02, m - .02, b - .02, H - .035, .05, p, .04); sash(a + .02, .035, b - .02, m + .02, .085, p, .04, .06); c = (a + b) / 2; box(c - .01, .055, m, c + .01, .08, H - .05, p)
        box(a + .05, .055, m + (H - m) * .5 - .01, b - .05, .08, m + (H - m) * .5 + .01, p)
def d_factory(W, H):
    m = STEEL(); frame(W, H, .06, m, .05, .06); s = STONE(); sill(W, s, .1, .06, .05); n = 10
    for k in range(1, n): x = W * k / n; box(x - .013, .06, 0, x + .013, .1, H, m, .002)
    box(0, .06, H / 2 - .013, W, .1, H / 2 + .013, m, .002); sash(W * .3, .06, W * .5, H - .06, .045, m, .03)
def d_curtain(W, H):
    a = ALU()
    for z in (0, H): box(0, -.03, z - .03, W, .1, z + .03, a)
    for x in (0, W / 2, W): box(x - .03, -.07, -.1, x + .03, .1, H + .1, a)
def d_curtain_tall(W, H):
    a = ALU(); 
    for z in (0, H * .3, H): box(0, -.03, z - .025, W, .1, z + .025, a)
    for x in (0, W / 2, W): box(x - .025, -.06, -.1, x + .025, .1, H + .1, a)
C = lambda v: v / 64
# fn, opening w, h, margins x, bottom, top, depth of the glass
TILES = [
 (d_hood, 1.3125, 1.959, .16, .2, .32, .2), (d_lintel, 1.3125, 1.959, .16, .2, .32, .2), (d_arch, 1.3125, 1.959, .16, .2, .42, .2), (d_lintel_up, 1.3125, 1.959, .16, .2, .32, .2),
 (d_pair, 1.8, 1.84, .2, .22, .22, .2), (d_casement, 1.8, 1.84, .2, .22, .22, .17), (d_ribbon, 3.4, 1.85, 0, .1, .02, .13), (d_punched, 3.4, 1.85, 0, .1, .02, .13),
 (d_hotel, 2.68, 1.9, .1, .52, .06, .13), (d_house, 1.575, 1.59, .22, .22, .24, .13), (d_factory, 3.75, .875, .1, .14, .06, .12), (d_curtain, 2.9, 2.256, .1, .08, .08, .1), (d_curtain_tall, 2.9, 3.2, .1, .08, .08, .1)]
bpy.ops.import_scene.gltf(filepath=PH); s = bpy.context.scene
srcs = list(bpy.data.objects)
for o in srcs:
    for c in list(o.users_collection): c.objects.unlink(o)
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); s.collection.objects.link(co); s.camera = co; cam.type = 'ORTHO'; co.rotation_euler = (math.pi / 2, 0, 0)
s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices(); [setattr(d, 'use', d.type != 'CPU') for d in p.devices]; s.cycles.device = 'GPU'
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0
s.render.resolution_x = s.render.resolution_y = 1024; s.cycles.use_denoising = False
def setpass(kind):
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        nt = m.node_tree; b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None); out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
        if not b or not out: continue
        for n in [n for n in nt.nodes if n.name.startswith('BK')]: nt.nodes.remove(n)
        e = nt.nodes.new('ShaderNodeEmission'); e.name = 'BK'; nt.links.new(e.outputs[0], out.inputs[0])
        if kind == 'albedo':
            l = b.inputs['Base Color'].links
            if l: nt.links.new(l[0].from_socket, e.inputs[0])
            else: e.inputs[0].default_value = b.inputs['Base Color'].default_value
        elif kind == 'mask': e.inputs[0].default_value = (0, 0, 0, 1) if m.name.startswith('back') else (1, 1, 1, 1)
        elif kind == 'ao':
            a = nt.nodes.new('ShaderNodeAmbientOcclusion'); a.name = 'BKa'; a.inputs['Distance'].default_value = .3; a.samples = 32; nt.links.new(a.outputs['AO'], e.inputs[0])
        else:
            l = b.inputs['Normal'].links
            if l: src = l[0].from_socket
            else: g = nt.nodes.new('ShaderNodeNewGeometry'); g.name = 'BKg'; src = g.outputs['Normal']
            sp = nt.nodes.new('ShaderNodeSeparateXYZ'); sp.name = 'BKs'; cb = nt.nodes.new('ShaderNodeCombineXYZ'); cb.name = 'BKc'; ml = nt.nodes.new('ShaderNodeVectorMath'); ml.name = 'BKm'; ml.operation = 'MULTIPLY_ADD'; ml.inputs[1].default_value = (.5, .5, -.5); ml.inputs[2].default_value = (.5, .5, .5)
            nt.links.new(src, sp.inputs[0]); nt.links.new(sp.outputs[0], cb.inputs[0]); nt.links.new(sp.outputs[2], cb.inputs[1]); nt.links.new(sp.outputs[1], cb.inputs[2]); nt.links.new(cb.outputs[0], ml.inputs[0]); nt.links.new(ml.outputs[0], e.inputs[0])
info = []
for k, (fn, W, H, mx, mb, mt, dep) in enumerate(TILES):
    col = bpy.data.collections.new(f't{k}'); s.collection.children.link(col); random.seed(k); fn(W, H)
    bk = bpy.data.materials.new('back'); bk.use_nodes = True; X0, X1, Z0, Z1 = -mx, W + mx, -mb, H + mt; e = 2
    for q in ((X0 - e, 0, Z0 - e, 0, 0, Z1 + e), (W, 0, Z0 - e, X1 + e, 0, Z1 + e), (0, 0, Z0 - e, W, 0, 0), (0, 0, H, W, 0, Z1 + e)):
        me = bpy.data.meshes.new('w'); me.from_pydata([(q[0], 0, q[2]), (q[3], 0, q[2]), (q[3], 0, q[5]), (q[0], 0, q[5])], [], [(0, 1, 2, 3)]); me.materials.append(bk); link(bpy.data.objects.new('w', me))
    me = bpy.data.meshes.new('g'); me.from_pydata([(0, dep, 0), (W, dep, 0), (W, dep, H), (0, dep, H), (0, 0, 0), (W, 0, 0), (W, 0, H), (0, 0, H)], [], [(0, 1, 2, 3)] + ([(0, 4, 5, 1), (4, 0, 3, 7), (1, 5, 6, 2), (3, 2, 6, 7)] if mx else [(0, 4, 5, 1), (3, 2, 6, 7)])); me.materials.append(bk); link(bpy.data.objects.new('g', me))
    w_, h_ = X1 - X0, Z1 - Z0; co.location = ((X0 + X1) / 2, -5, (Z0 + Z1) / 2); cam.ortho_scale = max(w_, h_ ) ; s.render.resolution_x = 1024; s.render.resolution_y = max(8, round(1024 * h_ / w_)); cam.sensor_fit = 'HORIZONTAL'; cam.ortho_scale = w_
    for kind in ('albedo', 'normal', 'ao', 'mask'):
        setpass(kind); s.view_settings.view_transform = 'Standard' if kind == 'albedo' else 'Raw'; s.cycles.samples = 48 if kind == 'ao' else 24
        s.render.filepath = f'{OUT}/{k}_{kind}.png'; bpy.ops.render.render(write_still=True)
    s.collection.children.unlink(col); info.append(dict(name=fn.__name__, w=W, h=H, mx=mx, mb=mb, mt=mt, depth=dep)); print('DONE', k, fn.__name__)
json.dump(info, open(f'{OUT}/tiles.json', 'w'), indent=1)
