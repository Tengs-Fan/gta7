# blender -b --factory-startup -P sprays.py -- <source folder> <out folder> [tile ...]
# The trees' sprays, modelled twig by twig and rendered straight from above (and the conifers' boughs from the side as well) under an
# even white sky, so a texel holds the leaf's own colour darkened by what lies over it. packsprays.py lays the pictures out as the atlases.
# Conifers: boughs of Poly Haven's fir_tree_01 twigs, scaled down until their needles are 5 cm. Broadleaves: single scanned leaves
# (ambientCG LeafSet010 maple, 014 hornbeam, 024) on twigs grown here, and Poly Haven's jacaranda sprays.
import bpy, sys, math, random, os
from mathutils import Vector, Matrix
SRC, OUT, *ONLY = sys.argv[sys.argv.index('--') + 1:]
PH, ACG = f'{SRC}/polyhaven/models', f'{SRC}/ambientcg'

def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.samples = 48; s.cycles.use_denoising = False
    s.cycles.transparent_max_bounces = 64; s.cycles.max_bounces = 3
    s.render.film_transparent = True; s.render.threads_mode = 'FIXED'; s.render.threads = 10
    s.view_settings.view_transform = 'Standard'
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
    s.world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    return s

def take(blend, names):
    """Objects out of a Poly Haven scene, their modifiers applied, as meshes."""
    with bpy.data.libraries.load(blend) as (src, dst): dst.objects = list(names)
    out = []
    for o in dst.objects:
        bpy.context.scene.collection.objects.link(o)
        bpy.context.view_layer.update()
        out.append(bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()), preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get()))
        bpy.context.scene.collection.objects.unlink(o)
    # Plain diffuse: a sheen would bake the sky into the leaves.
    for m in bpy.data.materials:
        if m.node_tree:
            for n in m.node_tree.nodes:
                if n.type == 'BSDF_PRINCIPLED':
                    for k in ('Specular IOR Level', 'Transmission Weight', 'Subsurface Weight', 'Coat Weight', 'Sheen Weight'):
                        for l in list(n.inputs[k].links): m.node_tree.links.remove(l)
                        n.inputs[k].default_value = 0
    return out

def put(mesh, m):
    o = bpy.data.objects.new('i', mesh); o.matrix_world = m; bpy.context.scene.collection.objects.link(o); return o

def frame(at, along, up=Vector((0, 0, 1)), scale=1.0, roll=0.0):
    """Model axes (x right, y along, z up) to the given ones."""
    y = along.normalized(); x = y.cross(up).normalized(); z = x.cross(y)
    return Matrix.Translation(at) @ Matrix((x, y, z)).transposed().to_4x4() @ Matrix.Rotation(roll, 4, 'Y') @ Matrix.Scale(scale, 4)

def paint(name, rgb):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Specular IOR Level'].default_value = 0; b.inputs['Roughness'].default_value = 1
    return m

def stick(pts, r0, r1, mat):
    c = bpy.data.curves.new('s', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = 1; c.bevel_resolution = 2; c.materials.append(mat)
    s = c.splines.new('POLY'); s.points.add(len(pts) - 1)
    for i, p in enumerate(pts): s.points[i].co = (*p, 1); s.points[i].radius = r0 + (r1 - r0) * i / (len(pts) - 1)
    o = bpy.data.objects.new('s', c); bpy.context.scene.collection.objects.link(o)

def shoot(name, x0, x1, c0, c1, ppm, side=False):
    """x across the picture; its height is y (from above) or z (from the side)."""
    s = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(x1 - x0, c1 - c0); cam.data.clip_end = 100
    if side: cam.location = ((x0 + x1) / 2, -20, (c0 + c1) / 2); cam.rotation_euler = (math.pi / 2, 0, 0)
    else: cam.location = ((x0 + x1) / 2, (c0 + c1) / 2, 20)
    s.render.resolution_x = round((x1 - x0) * ppm); s.render.resolution_y = round((c1 - c0) * ppm)
    s.render.filepath = f'{OUT}/{name}.png'; s.render.image_settings.color_mode = 'RGBA'; s.render.image_settings.color_depth = '16'
    bpy.ops.render.render(write_still=True)

# ---- conifers: a bough along +x, 3.05 m long in a picture of 3.6 m ----
T = 'fir_tree_01_twig_'
def conifer(name, seed, pairs, reach, droop, curl, bare, gaps):
    """`pairs` side branches a side, `reach` m at the widest, hanging `droop` rad under level; `bare` of the foot without any; `gaps` of them missing."""
    fresh(); random.seed(seed)
    twigs = take(f'{PH}/fir_tree_01/fir_tree_01.blend', [T + k for k in ('main_a', 'main_b', 'main_c', 'tip_a', 'tip_b', 'tip_d')])
    size = [2.14, 1.51, 2.16, .52, .81, 1.88]
    wood = paint('wood', (.085, .06, .042))
    L = 3.05
    spine = lambda t: Vector((L * t, .05 * math.sin(t * 5 + seed), .16 * t - .34 * t * t + .1 * t ** 4))
    stick([spine(i / 20) for i in range(21)], .016, .003, wood)
    def sprig(at, along, l, roll, heavy):
        """A side branch of length l: a stem, twigs either side of it and one at its end, every needle 4 to 6 cm."""
        along = along.normalized(); side = along.cross(Vector((0, 0, 1))).normalized()
        q = lambda f: at + along * l * f + Vector((0, 0, -.16 * l * f * f * heavy))
        stick([q(i / 6) for i in range(7)], .005 * (l + .4), .0015, wood)
        n = max(2, round(l / .1))
        for i in range(n):
            f = .12 + .8 * i / n
            k = random.choice((0, 1, 2, 5)); s = (.34 * (1 - .55 * f) * min(1, l / .5) + .07) * random.uniform(.85, 1.15)
            w = (-1) ** i
            d = along + side * w * random.uniform(.75, 1.15) + Vector((0, 0, random.uniform(-.35, .12) - .25 * heavy))
            put(twigs[k], frame(q(f), d, scale=s / size[k], roll=random.uniform(-.5, .5)))
        put(twigs[random.choice((0, 2))], frame(q(.86), along + Vector((0, 0, -.25 * heavy)), scale=.34 * random.uniform(.8, 1.1) * min(1, l / .45 + .3) / 2.15, roll=roll))
    for i in range(pairs):
        for w in (-1, 1):
            t = bare + (.97 - bare) * (i + random.uniform(-.3, .3)) / pairs
            if t < bare * .8 or random.random() < gaps: continue
            # Longest past the middle, short at the foot and at the tip.
            l = reach * (.35 + .65 * math.sin(min(1, t * 1.5) * math.pi / 2)) * (1 - max(0, t - .35) ** 1.3 * 1.55) * random.uniform(.72, 1.12)
            a = math.radians(62) - math.radians(30) * t + random.uniform(-.14, .14)
            h = droop * random.uniform(.55, 1.3)
            d = Vector((math.cos(a), w * math.sin(a) * math.cos(h), -math.sin(a) * math.sin(h)))
            sprig(spine(t), d, max(.16, l), random.uniform(-.4, .4), curl)
    sprig(spine(.93), Vector((1, .05, -.1)), .3, 0, curl)
    # Twigs on the bough's own back, which hide most of its wood from above.
    for i in range(int(pairs * 1.3)):
        t = bare + (.95 - bare) * i / (pairs * 1.3)
        put(twigs[random.choice((0, 2, 5))], frame(spine(t) + Vector((0, 0, .015)), Vector((1, random.uniform(-.7, .7), .12)), scale=.3 * random.uniform(.7, 1.1) / 2.15, roll=random.uniform(-.4, .4)))
    shoot(f'{name}_top', 0, 3.6, -.9, .9, 2048 / 3.6)
    shoot(f'{name}_side', 0, 3.6, -1.07, .28, 2048 / 3.6, side=True)

def dead(name, seed):
    fresh(); random.seed(seed)
    wood = paint('grey', (.16, .135, .11))
    def grow(p, a, l, r, deep):
        pts = [p]
        for k in range(9):
            a = a * .93 + random.uniform(-.1, .1); p = p + Vector((math.cos(a) * l / 9, math.sin(a) * l / 9, 0)); pts.append(p)
            if deep and k > 0 and random.random() < .8: grow(p, a * .5 + random.choice((-1, 1)) * random.uniform(.45, .9), l * random.uniform(.13, .27) * (1 - k / 14), r * .45, deep - 1)
        stick(pts, r, r * .25, wood)
    grow(Vector((0, 0, 0)), 0, 1.45, .012, 3)
    shoot(name, 0, 1.6, -.2, .2, 640)

# ---- broadleaves ----
def leaves(set_, boxes_min=12000):
    """One bent card for each leaf of the scanned set: its stem at the origin, 1 long along +y."""
    d = f'{ACG}/{set_}'; col = bpy.data.images.load(f'{d}/{set_}_1K-JPG_Color.jpg'); op = bpy.data.images.load(f'{d}/{set_}_1K-JPG_Opacity.jpg')
    op.colorspace_settings.name = 'Non-Color'
    import numpy as np
    W, H = op.size; a = np.array(op.pixels[:]).reshape(H, W, 4)[..., 0] > .5
    # The leaves' boxes, by filling each from a seed (row runs; the sets are laid out with clear gaps).
    lab = np.zeros((H, W), int); n = 0; boxes = []
    small = a[::4, ::4]; seen = np.zeros_like(small)
    for y0, x0 in zip(*np.nonzero(small)):
        if seen[y0, x0]: continue
        st = [(y0, x0)]; seen[y0, x0] = True; ys, xs = [], []
        while st:
            y, x = st.pop(); ys.append(y); xs.append(x)
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                yy, xx = y + dy, x + dx
                if 0 <= yy < small.shape[0] and 0 <= xx < small.shape[1] and small[yy, xx] and not seen[yy, xx]: seen[yy, xx] = True; st.append((yy, xx))
        if len(ys) * 16 > boxes_min: boxes.append((min(xs) * 4 - 2, min(ys) * 4 - 2, max(xs) * 4 + 6, max(ys) * 4 + 6, float(np.mean([x * 4 for y, x in zip(ys, xs) if y < min(ys) + 4]))))
    m = bpy.data.materials.new(set_); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']
    b.inputs['Specular IOR Level'].default_value = 0; b.inputs['Roughness'].default_value = 1
    c = t.nodes.new('ShaderNodeTexImage'); c.image = col; o = t.nodes.new('ShaderNodeTexImage'); o.image = op
    hue = t.nodes.new('ShaderNodeHueSaturation'); info = t.nodes.new('ShaderNodeObjectInfo'); mr = t.nodes.new('ShaderNodeMapRange')
    mr.inputs[3].default_value = .68; mr.inputs[4].default_value = 1.14
    t.links.new(info.outputs['Random'], mr.inputs[0]); t.links.new(mr.outputs[0], hue.inputs['Value'])
    t.links.new(c.outputs[0], hue.inputs['Color']); t.links.new(hue.outputs[0], b.inputs['Base Color']); t.links.new(o.outputs[0], b.inputs['Alpha'])
    out = []
    for x0, y0, x1, y1, stem in boxes:
        h = y1 - y0; me = bpy.data.meshes.new('leaf'); vs, fs, uv = [], [], []
        N = 4
        for i in range(N + 1):
            f = i / N
            # Folded along its rib and bent down to its tip.
            for xx, lift in ((x0, .07), (stem, 0), (x1, .07)): vs.append(((xx - stem) / h, f, lift * math.sin(f * 3) - .13 * f * f)); uv.append((xx / W, (y0 + f * h) / H))
        for i in range(N):
            for j in (0, 1): fs.append((i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3))
        me.from_pydata(vs, [], fs); l = me.uv_layers.new()
        for p in me.polygons:
            for li in p.loop_indices: l.data[li].uv = uv[me.loops[li].vertex_index]
        me.materials.append(m); out.append(me)
    print(set_, len(out), 'leaves'); return out

def branch(kinds, wood, foot, ang, L, z0, leaf, gap, twigs, spread):
    """A branch from `foot` in the plane, twigs alternating along it, leaves alternating along those."""
    bend = random.uniform(-.25, .25); dz = random.uniform(-.06, .05)
    p = lambda f: Vector((foot[0] + math.cos(ang + bend * f) * L * f, foot[1] + math.sin(ang + bend * f) * L * f, z0 + dz * f + .1 * f - .2 * f * f))
    stick([p(i / 8) for i in range(9)], .0045 * (L + .3), .0015, wood)
    def twig(at, a, l):
        c = random.uniform(-.5, .5); pts = [at]; up = random.uniform(-.25, .3)
        for k in range(6): pts.append(pts[-1] + Vector((math.cos(a + c * k / 6) * l / 6, math.sin(a + c * k / 6) * l / 6, (up - .09 * k) * l / 6)))
        stick(pts, .0026, .0011, wood)
        n = max(2, round(l / gap))
        for i in range(n + 1):
            f = .14 + .86 * i / n; k = min(5, int(f * 6)); q = pts[k].lerp(pts[k + 1], f * 6 - k)
            b = a + c * f + (random.uniform(-.25, .25) if i == n else (-1) ** i * random.uniform(.6, 1.25))
            d = Vector((math.cos(b), math.sin(b), random.uniform(-.75, .15)))
            up_ = Vector((random.uniform(-.55, .55), random.uniform(-.55, .55), 1))
            put(random.choice(kinds), frame(q, d, up_, leaf * random.uniform(.7, 1.15)))
    for i in range(twigs):
        f = .13 + .8 * i / (twigs - 1)
        twig(p(f), ang + bend * f + (-1) ** i * random.uniform(.6, 1.05), L * spread * random.uniform(.75, 1.1) * (1.1 - .62 * f) * min(1, .75 + f * 1.6))
    twig(p(.93), ang + bend, L * .17)

def broad(name, set_, seed, leaf, gap, size, dense=False, twigs=11, spread=.44):
    """A square spray `size` m across, its foot at the middle of its lower edge; `dense`: several across one another from all round."""
    fresh(); random.seed(seed); k = leaves(set_); wood = paint('twig', (.11, .085, .06))
    if not dense: branch(k, wood, (0, 0), math.pi / 2 + random.uniform(-.12, .12), size * .87, 0, leaf, gap, twigs, spread)
    else:
        for i in range(7):
            a = i * 0.8976 + random.uniform(-.25, .25)
            branch(k, wood, (-math.cos(a) * size * .16, size * .5 - math.sin(a) * size * .16), a, size * .56, -.1 * i, leaf, gap, 12, .6)
    shoot(name, -size / 2, size / 2, 0, size, 1024 / size)

def locust(name, seed, size, dense=False):
    fresh(); random.seed(seed)
    k = take(f'{PH}/jacaranda_tree/jacaranda_tree.blend', [f'jacaranda_tree_leaves_{c}_LOD0' for c in 'abcde'])
    L = [1.61, 1.42, .49, .87, .8]
    wood = paint('twig', (.07, .055, .04))
    def at(x, y, z, a, s, i): put(k[i], frame(Vector((x, y, z)), Vector((math.cos(a), math.sin(a), random.uniform(-.2, .1))), scale=s / L[i], roll=random.uniform(-.35, .35)))
    if not dense:
        y1 = size * .58; stick([Vector((.02 * math.sin(i), .01 + y1 * i / 8, .03 * math.sin(i * .6))) for i in range(9)], .008, .003, wood)
        at(0, y1 * .3, 0, math.pi / 2 - .1, size * .55, 0); at(0, y1 * .12, -.06, math.pi / 2 + .5, size * .5, 1); at(0, y1, .03, math.pi / 2 + .05, size * .36, 1)
        for i in range(13):
            f = .12 + .88 * i / 12; w = (-1) ** i
            at(.0, y1 * f, random.uniform(-.1, .08), math.pi / 2 + w * random.uniform(.5, 1.15), size * random.uniform(.24, .4), random.choice((2, 3, 4)))
    else:
        for i in range(26):
            a = i * 2.39996; r = size * .3 * math.sqrt(i / 26); b = random.uniform(0, 6.28); q = random.uniform(.3, .44)
            at(math.cos(a) * r - math.cos(b) * size * q * .5, size / 2 + math.sin(a) * r - math.sin(b) * size * q * .5, -.03 * i, b, size * q, random.choice((0, 1, 3, 3, 4, 4)))
    shoot(name, -size / 2, size / 2, 0, size, 1024 / size)

JOBS = {
    # A spruce's bough with its side branches hanging, a Douglas fir's broad and level, a young tree's close one, an old one's, thin and gapped.
    'spruce': lambda: conifer('spruce', 3, 21, .82, .75, 1.0, .05, .04),
    'fir': lambda: conifer('fir', 8, 20, .9, .28, .55, .07, .08),
    'young': lambda: conifer('young', 14, 25, .74, .42, .35, .0, .0),
    'old': lambda: conifer('old', 23, 15, .8, .55, .9, .2, .24),
    'dead0': lambda: dead('dead0', 5), 'dead1': lambda: dead('dead1', 9),
    'leaf3': lambda: broad('leaf3', 'LeafSet024', 74, .07, .034, 1.15, dense=True),
    'maple3': lambda: broad('maple3', 'LeafSet010', 44, .15, .08, 1.5, dense=True),
    'elm3': lambda: broad('elm3', 'LeafSet014', 54, .09, .038, 1.3, dense=True),
    'locust3': lambda: locust('locust3', 64, 1.5, dense=True),
}
for i in range(3):
    JOBS[f'maple{i}'] = lambda i=i: broad(f'maple{i}', 'LeafSet010', 41 + i, .15, .072, 1.5, twigs=14)
    JOBS[f'elm{i}'] = lambda i=i: broad(f'elm{i}', 'LeafSet014', 51 + i, .09, .036, 1.3, twigs=16)
    JOBS[f'leaf{i}'] = lambda i=i: broad(f'leaf{i}', 'LeafSet024', 71 + i, .07, .032, 1.15, twigs=16)
    JOBS[f'locust{i}'] = lambda i=i: locust(f'locust{i}', 61 + i, 1.5)
for k, j in JOBS.items():
    if not ONLY or k in ONLY: j()
