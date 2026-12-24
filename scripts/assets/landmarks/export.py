# blender -b --factory-startup -P export.py -- <out dir> <kind...>: a landmark's near and far models as the game gets them. Corners take
# their normals (smooth under 28 degrees), what of the sky they see (baked: the pod's underside, the recesses, the feet of the walls) and how
# much of the building's own light. Writes <kind>-<near|far>.bin: a count, then for each corner of each triangle 16 floats (POSITION 3,
# NORMAL 3, metres of its surface 2, tint 3, layer, sky, light, floors, 0). pack.mjs makes the GLB.
import bpy, sys, os, math, struct
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True
import models
OUT, *KINDS = sys.argv[sys.argv.index('--') + 1:]
for kind in KINDS:
    for near in (True, False):
        bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; M = models.ALL[kind](near)
        me = bpy.data.meshes.new(kind); me.from_pydata(M.v, [], M.f); n = len(me.loops)
        put = lambda name, size, vals: me.attributes.new(name, 'FLOAT' if size == 1 else 'FLOAT_COLOR', 'CORNER').data.foreach_set('value' if size == 1 else 'color', np.asarray(vals, np.float32).ravel())
        per = [(i, c) for i, f in enumerate(M.f) for c in range(len(f))]; layer = [models.LAYERS.index(l) for l in M.layer]
        def metres(i, c): u, v = M.uv[i][c]; t = 1 if M.layer[i] == 'glass' else models.TILE[M.layer[i]]; return u * t, v * t
        put('uvtint', 4, [(*metres(i, c), M.tint[i][0], M.tint[i][1]) for i, c in per])
        put('kind', 4, [(M.tint[i][2], layer[i], models.glow(kind, *M.v[M.f[i][c]], M.layer[i]), float(M.floors[i])) for i, c in per])
        ob = bpy.data.objects.new(kind, me); scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(28))
        # What of the sky each corner sees, the street before it a floor.
        g = bpy.data.meshes.new('ground'); g.from_pydata([(-300, -300, -.02), (300, -300, -.02), (300, 300, -.02), (-300, 300, -.02)], [], [(0, 1, 2, 3)]); scene.collection.objects.link(bpy.data.objects.new('ground', g))
        sky = me.color_attributes.new('sky', 'FLOAT_COLOR', 'CORNER'); me.color_attributes.active_color = sky; w = bpy.data.worlds.new('w'); scene.world = w; w.light_settings.distance = 14
        mt = bpy.data.materials.new('m'); mt.use_nodes = True; me.materials.append(mt); scene.render.engine = 'CYCLES'; scene.cycles.samples = 256; scene.render.bake.target = 'VERTEX_COLORS'; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
        me = ob.data; n = len(me.loops); assert all(p.loop_total == 3 for p in me.polygons)
        get = lambda a, name, k: (lambda b: (a.foreach_get(name, b), b.reshape(-1, k))[1])(np.empty(n * k, np.float32))
        vi = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', vi); co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)[vi]
        nr = np.empty(n * 3, np.float32); me.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3).copy()
        a = get(me.attributes['uvtint'].data, 'color', 4); b = get(me.attributes['kind'].data, 'color', 4); s = get(me.attributes['sky'].data, 'color', 4)[:, :1]
        # A warning lamp's corners look away from its middle, so that the game can blow it up with the distance.
        lamp = np.round(b[:, 1]) == models.LAYERS.index('beacon')
        if lamp.any():
            p = co[lamp]; mid = np.zeros_like(p); seen = []
            for i, q in enumerate(p):
                for m in seen:
                    if np.abs(q - m).max() < .7: mid[i] = m; break
                else: m = p[np.abs(p - q).max(axis=1) < .9]; m = (m.min(axis=0) + m.max(axis=0)) / 2; seen.append(m); mid[i] = m
            d = p - mid; nr[lamp] = d / np.linalg.norm(d, axis=1, keepdims=True)
        rows = np.hstack([co, nr, a[:, :2], a[:, 2:4], b[:, :1], np.round(b[:, 1:2]), s, b[:, 2:3], b[:, 3:4], np.zeros((n, 1), np.float32)]).astype('<f4')
        assert np.isfinite(rows).all(); os.makedirs(OUT, exist_ok=True); open(f'{OUT}/{kind}-{"near" if near else "far"}.bin', 'wb').write(struct.pack('<I', n) + rows.tobytes())
        print(f'{kind} {"near" if near else "far"}: {n // 3} triangles, sky {s.min():.2f}..{s.mean():.2f}..{s.max():.2f}, light up to {b[:, 2].max():.2f}, uv {a[:, :2].min():.0f}..{a[:, :2].max():.0f}')
