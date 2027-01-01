# blender -b --factory-startup -P crags.py -- <folder of Poly Haven glTF scans> <out.glb>: scanned cliffs cut down to sheets the mountains wear
# (render/country/crags.ts). Each scan is laid flat: x along the face, y up it, z out of it, in metres, its mean plane at z = 0. Red of the
# colour is how open the stone lies (dark in the cracks), green how far a corner is from the sheet's edge: 0 there, where it is sunk.
import sys
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
# name, scan, triangles of its three levels
SCANS = [('blocks', 'namaqualand_cliff_02', (1800, 600, 160)), ('boulders', 'namaqualand_cliff_01', (1200, 420, 110)), ('slate', 'mountainside', (1800, 600, 160)),
         ('ledges', 'rock_face_01', (900, 340, 90)), ('face', 'rock_face_02', (900, 340, 90)), ('coast', 'coastal_cliff_02', (2400, 800, 210))]
bpy.ops.wm.read_factory_settings(use_empty=True)
done = []
for name, scan, levels in SCANS:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{src}/{scan}/{scan}.gltf')
    new = [o for o in bpy.data.objects if o not in before]
    whole = next(o for o in new if o.type == 'MESH')
    whole.data.transform(whole.matrix_world)
    whole.matrix_world = Matrix()
    me = whole.data
    # The scan is split along its picture's seams: closed, or the cut sheets come apart there.
    b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-4); b.to_mesh(me); b.free()
    n = len(me.vertices)
    p = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', p); p = p.reshape(-1, 3).astype(float)
    fn = np.empty(len(me.polygons) * 3, np.float32); me.polygons.foreach_get('normal', fn); fn = fn.reshape(-1, 3).astype(float)
    fa = np.empty(len(me.polygons), np.float32); me.polygons.foreach_get('area', fa)
    z = (fn * fa[:, None]).sum(0); z /= np.linalg.norm(z)
    up = np.array([0, 0, 1.0]); y = up - z * z.dot(up); y /= np.linalg.norm(y); x = np.cross(y, z)
    q = p @ np.stack([x, y, z]).T
    q -= np.array([(q[:, 0].min() + q[:, 0].max()) / 2, (q[:, 1].min() + q[:, 1].max()) / 2, np.median(q[:, 2])])
    me.vertices.foreach_set('co', q.astype(np.float32).ravel())
    size = q.max(0) - q.min(0)
    # How far each corner is from the outline of the sheet: a raster of what it covers.
    from math import ceil
    cell = 2.2 * (size[0] * size[1] / n) ** 0.5 if n < 60000 else size[:2].max() / 160
    g = np.zeros((ceil(size[1] / cell) + 4, ceil(size[0] / cell) + 4), bool)
    ij = ((q[:, :2] - q[:, :2].min(0)) / cell).astype(int) + 2
    g[ij[:, 1], ij[:, 0]] = True
    for _ in range(3): g[1:-1, 1:-1] |= (g[:-2, 1:-1] & g[2:, 1:-1]) | (g[1:-1, :-2] & g[1:-1, 2:])
    far = np.zeros(g.shape); inside = g.copy()
    while inside.any():
        far += inside
        k = np.zeros_like(inside); k[1:-1, 1:-1] = inside[1:-1, 1:-1] & inside[:-2, 1:-1] & inside[2:, 1:-1] & inside[1:-1, :-2] & inside[1:-1, 2:]
        inside = k
    edge = np.clip(far[ij[:, 1], ij[:, 0]] * cell / (0.16 * size[:2].min()), 0, 1)
    # How open: its height over the mean of what lies within a twentieth of the sheet.
    pick = np.random.default_rng(3).choice(n, min(n, 24000), replace=False)
    tree = KDTree(len(pick))
    for i, k in enumerate(pick): tree.insert(Vector((q[k, 0], q[k, 1], 0)), i)
    tree.balance()
    r = 0.045 * size[:2].max()
    rough = np.array([q[k, 2] - np.mean([q[pick[j], 2] for _, j, _ in tree.find_range(Vector((q[k, 0], q[k, 1], 0)), r)] or [q[k, 2]]) for k in pick[:9000]])
    spread = rough.std()
    near = KDTree(9000)
    for i, k in enumerate(pick[:9000]): near.insert(Vector(q[k]), i)
    near.balance()
    at = KDTree(len(pick))
    for i, k in enumerate(pick): at.insert(Vector(q[k]), i)
    at.balance()
    print(name, 'size', size.round(1), 'median edge', np.median(edge).round(2), 'spread', round(spread, 2))
    for level, count in enumerate(levels):
        o = whole.copy(); o.data = me.copy(); bpy.context.scene.collection.objects.link(o)
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = count / (len(me.polygons)); m.use_collapse_triangulate = True
        bpy.context.view_layer.update()
        low = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(o)
        low.materials.clear()
        while low.uv_layers: low.uv_layers.remove(low.uv_layers[0])
        while low.color_attributes: low.color_attributes.remove(low.color_attributes[0])
        col = low.color_attributes.new('Color', 'BYTE_COLOR', 'POINT')
        for i, v in enumerate(low.vertices):
            a = np.mean([rough[j] for _, j, _ in near.find_n(v.co, 5)]) / spread
            _, j, _ = at.find(v.co)
            col.data[i].color = (float(np.clip(0.62 + 0.3 * a, 0.12, 1)), float(edge[pick[j]]), 0, 1)
        for f in low.polygons: f.use_smooth = True
        o = bpy.data.objects.new(f'{name}_{level}', low); bpy.context.scene.collection.objects.link(o)
        # glTF turns z up into y up: laid down here, so that the file's axes are the sheet's.
        low.transform(Matrix.Rotation(1.5707963267948966, 4, 'X'))
        done.append(o)
        print('  ', o.name, len(low.polygons), len(low.vertices))
    for o in new: bpy.data.objects.remove(o)
# Loose blocks: each turned into a box of 1 m either way, its foot at -0.35, as tall as 0.75.
for scan, pick in (('rock_moss_set_01', ('rock01', 'rock04', 'rock06')), ('boulder_01', ('boulder_01',))):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{src}/{scan}/{scan}.gltf')
    new = [o for o in bpy.data.objects if o not in before]
    for o in [o for o in new if o.type == 'MESH' and o.name.endswith(pick)]:
        me = o.data
        b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-4); b.to_mesh(me); b.free()
        p = np.array([v.co for v in me.vertices]); lo, hi = p.min(0), p.max(0)
        half = (hi - lo) / 2
        k = 0.5 / half[0] + 0.5 / half[1]
        tall = min(1.0, 1.1 / (2 * half[2] * k))
        me.transform(Matrix.Diagonal((k, k, k * tall, 1)) @ Matrix.Translation(Vector((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -hi[2]))))
        me.transform(Matrix.Translation((0, 0, 0.75)))
        for level, count in enumerate((560, 150)):
            c = o.copy(); c.data = me.copy(); c.matrix_world = Matrix(); bpy.context.scene.collection.objects.link(c)
            m = c.modifiers.new('d', 'DECIMATE'); m.ratio = count / len(me.polygons)
            bpy.context.view_layer.update()
            low = bpy.data.meshes.new_from_object(c.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            bpy.data.objects.remove(c)
            low.materials.clear()
            while low.uv_layers: low.uv_layers.remove(low.uv_layers[0])
            while low.color_attributes: low.color_attributes.remove(low.color_attributes[0])
            for f in low.polygons: f.use_smooth = True
            c = bpy.data.objects.new(f'stone{sum(q.name.startswith("stone") and q.name.endswith("_0") for q in done) - (level > 0)}_{level}', low)
            bpy.context.scene.collection.objects.link(c)
            done.append(c)
            print('  ', o.name, c.name, len(low.polygons), [round(v, 2) for v in c.dimensions])
    for o in new: bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT')
for o in done: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format='GLB', export_normals=False, export_texcoords=False, export_materials='NONE', export_vertex_color='ACTIVE', export_yup=True)
