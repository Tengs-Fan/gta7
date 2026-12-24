# blender -b --factory-startup -P preview.py -- <kind> <near|far> <polyhaven dir> <out prefix>: path-traced looks at a landmark by day, before
# anything of it is built in. VIEWS (environment): [(eye, target, vertical fov)], CONTEXT=1 stands plain blocks of the city's heights about it.
import bpy, sys, os, math, random
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import models
KIND, LOD, PH, OUT = sys.argv[sys.argv.index('--') + 1:][:4]
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
M = models.ALL[KIND](LOD == 'near'); xs, ys, zs = zip(*M.v); print(f'{KIND} {LOD}: {M.tris()} triangles, x {min(xs):.1f}..{max(xs):.1f} y {min(ys):.1f}..{max(ys):.1f} z {min(zs):.1f}..{max(zs):.1f}')
me = bpy.data.meshes.new(KIND); me.from_pydata(M.v, [], M.f); uv = me.uv_layers.new(name='uv'); uv.data.foreach_set('uv', np.array([c for f in M.uv for c in f], np.float32).ravel())
t = me.color_attributes.new('tint', 'FLOAT_COLOR', 'CORNER'); t.data.foreach_set('color', np.array([(*q, 1) for f, q in zip(M.f, M.tint) for _ in f], np.float32).ravel())
SCAN = dict(concrete=('concrete_wall_008', .62), paving=('concrete_pavement', .5), brick=('red_brick_03', 1), paint=('red_brick_03', 1), stone=('castle_wall_slates', 1), slate=('roof_slates_03', 1), metal=(None, .8), plain=(None, .8), copper=(None, .8), glass=(None, .1), water=(None, .3), light=(None, .8), beacon=(None, .5))
for l in models.LAYERS:
    mt = bpy.data.materials.new(l); mt.use_nodes = True; nt = mt.node_tree; bs = nt.nodes['Principled BSDF']; a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'tint'; scan, gain = SCAN[l]; col = a.outputs['Color']
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1; nt.links.new(col, mix.inputs[6]); mix.inputs[7].default_value = (gain, gain, gain, 1)
    if scan:
        im = nt.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(f'{PH}/{scan}/diff_1k.jpg'); px = np.empty(len(im.image.pixels), np.float32); im.image.pixels.foreach_get(px); mean = float((px.reshape(-1, 4)[:, :3] ** 2.2).mean()); g = nt.nodes.new('ShaderNodeRGBToBW'); nt.links.new(im.outputs[0], g.inputs[0])
        k = nt.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = gain / mean; nt.links.new(g.outputs[0], k.inputs[0]); nt.links.new(k.outputs[0], mix.inputs[7])
        nm = nt.nodes.new('ShaderNodeTexImage'); nm.image = bpy.data.images.load(f'{PH}/{scan}/nor_gl_1k.jpg'); nm.image.colorspace_settings.name = 'Non-Color'; nn = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(nm.outputs[0], nn.inputs['Color']); nt.links.new(nn.outputs[0], bs.inputs['Normal'])
    if l == 'brick': [nt.links.remove(k) for k in (*mix.inputs[6].links, *mix.inputs[7].links)]; nt.links.new(im.outputs[0], mix.inputs[6]); mix.inputs[7].default_value = (1.55, 1.5, 1.45, 1)  # the scan's own colour, as the street's houses have it
    out = mix.outputs[2]
    if l in ('concrete', 'glass'):
        # What the game's shader will do as well. Concrete: a joint every casting (6 m), boards, rain's streaks. Glass: a blind or a lit room here and there.
        N, L = nt.nodes.new, nt.links.new; ge = N('ShaderNodeNewGeometry'); uvn = N('ShaderNodeUVMap'); uvn.uv_map = 'uv'
        def op(o, a, b=None):
            q = N('ShaderNodeMath'); q.operation = o
            for i, v in enumerate((a, b)):
                if v is None: continue
                if isinstance(v, (int, float)): q.inputs[i].default_value = v
                else: L(v, q.inputs[i])
            return q.outputs[0]
        sx = N('ShaderNodeSeparateXYZ'); L(uvn.outputs[0], sx.inputs[0]); u_, v_ = sx.outputs[0], sx.outputs[1]
        def noise(su, sv, detail=3):
            c_ = N('ShaderNodeCombineXYZ'); L(op('MULTIPLY', u_, su), c_.inputs[0]); L(op('MULTIPLY', v_, sv), c_.inputs[1]); q = N('ShaderNodeTexNoise'); q.inputs['Detail'].default_value = detail; q.inputs['Scale'].default_value = 1; L(c_.outputs[0], q.inputs['Vector']); return q.outputs[0]
        if l == 'concrete':
            joint = op('SUBTRACT', 1, op('MULTIPLY', op('LESS_THAN', op('FRACT', op('MULTIPLY', v_, 4 / 6)), .012), .35)); cast = N('ShaderNodeTexWhiteNoise'); cast.noise_dimensions = '1D'; L(op('FLOOR', op('MULTIPLY', v_, 4 / 6)), cast.inputs['W'])
            f = op('MULTIPLY', joint, op('ADD', .93, op('MULTIPLY', cast.outputs[0], .12))); f = op('MULTIPLY', f, op('ADD', .62, op('MULTIPLY', noise(5, .12), .74))); f = op('MULTIPLY', f, op('ADD', .72, op('MULTIPLY', noise(.35, .2), .56)))
        else:
            w_ = N('ShaderNodeTexWhiteNoise'); c_ = N('ShaderNodeCombineXYZ'); L(op('FLOOR', op('MULTIPLY', u_, 3)), c_.inputs[0]); L(op('FLOOR', v_), c_.inputs[1]); L(c_.outputs[0], w_.inputs['Vector']); f = op('ADD', .7, op('MULTIPLY', op('GREATER_THAN', w_.outputs[0], .72), 1.0))
        m2 = N('ShaderNodeMix'); m2.data_type = 'RGBA'; m2.blend_type = 'MULTIPLY'; m2.inputs[0].default_value = 1; L(out, m2.inputs[6]); cc = N('ShaderNodeCombineColor'); [L(f, cc.inputs[i]) for i in range(3)]; L(cc.outputs[0], m2.inputs[7]); out = m2.outputs[2]
    nt.links.new(out, bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = dict(glass=.06, water=.03, metal=.35, plain=.45).get(l, .85); bs.inputs['Metallic'].default_value = dict(glass=.55, metal=.6).get(l, 0)
    if l == 'beacon': bs.inputs['Emission Color'].default_value = (1, .04, .02, 1); bs.inputs['Emission Strength'].default_value = 2
    # What the game would not draw, the back of a face, shows as magenta.
    if not os.environ.get('CLEAN'): ge, em, mx, ou = (nt.nodes.new(f'ShaderNode{q}') for q in ('NewGeometry', 'Emission', 'MixShader', 'OutputMaterial')); em.inputs[0].default_value = (1, 0, 1, 1); em.inputs[1].default_value = 3; nt.links.new(ge.outputs['Backfacing'], mx.inputs[0]); nt.links.new(bs.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], ou.inputs[0]); ou.is_active_output = True
    me.materials.append(mt)
me.polygons.foreach_set('material_index', [models.LAYERS.index(l) for l in M.layer]); me.validate(); me.update()
ob = bpy.data.objects.new(KIND, me); scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(28))
def block(x0, x1, y0, y1, z, mat):
    b = models.Mesh(); b.box(x0, x1, y0, y1, 0, z); q = bpy.data.meshes.new('b'); q.from_pydata(b.v, [], b.f); q.materials.append(mat); o = bpy.data.objects.new('b', q); scene.collection.objects.link(o)
def flat(name, c):
    m = bpy.data.materials.new(name); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*c, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .9; return m
g = bpy.data.meshes.new('ground'); g.from_pydata([(-3e3, -3e3, -.15), (3e3, -3e3, -.15), (3e3, 3e3, -.15), (-3e3, 3e3, -.15)], [], [(0, 1, 2, 3)]); g.materials.append(flat('road', (.11, .11, .115))); scene.collection.objects.link(bpy.data.objects.new('ground', g))
if os.environ.get('CONTEXT'):  # the skyline's heights as they are: up to 142 m
    grey = flat('grey', (.42, .43, .45)); r = random.Random(5)
    for i in range(-5, 6):
        for j in range(-3, 6):
            if abs(i) < 1 and j < 1: continue
            x, y = i * 62 + r.uniform(-5, 5), j * 66 + r.uniform(-5, 5); w, d = r.uniform(15, 22), r.uniform(15, 22); far = max(0, 1 - math.hypot(x, y - 80) / 420); h = 14 + far * r.uniform(30, 142 - 14)
            if j < 0: h = min(h, 22)
            block(x - w, x + w, y - d, y + d, h, grey)
person = flat('person', (.5, .08, .05))
for x, y in eval(os.environ.get('PEOPLE', '[]')): block(x - .25, x + .25, y - .15, y + .15, 1.8, person)
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 4.2; sun.angle = math.radians(.6); sun.color = (1, .95, .87); so = bpy.data.objects.new('sun', sun); so.rotation_euler = Vector((float(os.environ.get('SUNX', '.55')), .62, -.75)).to_track_quat('-Z', 'Y').to_euler(); scene.collection.objects.link(so)
w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']; tc = nt.nodes.new('ShaderNodeTexCoord'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); ra = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tc.outputs['Generated'], sp.inputs[0]); nt.links.new(sp.outputs[2], ra.inputs[0]); nt.links.new(ra.outputs[0], bg.inputs[0]); e = ra.color_ramp.elements; e[0].color = (.62, .72, .82, 1); e[1].color = (.12, .27, .58, 1); e[1].position = .75; bg.inputs[1].default_value = 1.0
scene.render.engine = 'CYCLES'; c = scene.cycles; c.samples = int(os.environ.get('SPP', '96')); c.use_denoising = True; c.max_bounces = 5
try:
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices(); [setattr(d, 'use', d.type == 'OPTIX') for d in pr.devices]; c.device = 'GPU'
except Exception as err: print('on the processor:', err)
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'; scene.view_settings.exposure = float(os.environ.get('EXP', '0'))
cam = bpy.data.cameras.new('c'); cam.lens_unit = 'FOV'; cam.sensor_fit = 'VERTICAL'; cam.clip_end = 5e3; co = bpy.data.objects.new('c', cam); scene.collection.objects.link(co); scene.camera = co
for i, (a, b, fov, rw, rh) in enumerate(eval(os.environ['VIEWS'])):
    scene.render.resolution_x, scene.render.resolution_y = rw, rh; cam.angle = math.radians(fov); co.location = a; co.rotation_euler = (Vector(b) - Vector(a)).to_track_quat('-Z', 'Y').to_euler(); scene.render.filepath = f'{OUT}{i}.png'; bpy.ops.render.render(write_still=True)
