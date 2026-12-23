"""Quick Cycles pictures of a built bike, to judge its shape before the game sees it (materials: ../cars/preview.py)."""
import importlib.util
import os

import bpy
import numpy as np

from bikekit import Patch, Solid, rot, xf

spec = importlib.util.spec_from_file_location('carpreview', os.path.join(os.path.dirname(os.path.abspath(__file__)), '../cars/preview.py'))
cars = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cars)
cars.LOOK.update({
    'paint': ((0.42, 0.012, 0.012), 0.0, 0.35, 1), 'gold': ((0.48, 0.27, 0.06), 1, 0.3, 0), 'alloy': ((0.27, 0.29, 0.31), 0.9, 0.42, 0), 'graphite': ((0.062, 0.067, 0.074), 0.8, 0.42, 0),
    'engine': ((0.02, 0.022, 0.024), 0.55, 0.55, 0), 'leather': ((0.009, 0.0095, 0.0105), 0, 0.6, 0), 'steel': ((0.48, 0.47, 0.44), 1, 0.22, 0), 'titan': ((0.28, 0.19, 0.13), 1, 0.3, 0), 'tan': ((0.10, 0.042, 0.016), 0, 0.6, 0),
    'rubber': ((0.0065, 0.009, 0.011), 0, 0.85, 0),
})


def render(b, out, views, eyes=None, floor=0.0):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    s = np.array([-1, 1, 1.0])
    for i, t in enumerate(b.items):
        M = b.place(t.group)
        if isinstance(t, Solid):
            V, N, _, F, L, names = t.arrays()
            sets = [(names[k].split(':')[-1], V[F[L == k]], N[F[L == k]]) for k in range(len(names))]
        else:
            P, N, _ = t.arrays()
            sets = [(t.name, P, N)]
        for name, P, N in sets:
            if not len(P):
                continue
            for flip in (False, True) if not getattr(t, 'whole', False) else (False,):
                p, n = (P[:, ::-1] * s, N[:, ::-1] * s) if flip else (P, N)
                cars.mesh(f'{name}.{i}', xf(M, p), rot(M, n)).data.materials.append(cars.material(name))
    for m in bpy.data.materials:
        m.use_backface_culling = True
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, floor))
    g = bpy.data.materials.new('road')
    g.use_nodes = True
    g.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.09, 0.09, 0.09, 1)
    bpy.context.object.data.materials.append(g)
    sc = bpy.context.scene
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    e = w.node_tree.nodes.new('ShaderNodeTexEnvironment')
    e.image = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../src/assets/env/sky_1k.hdr'))
    w.node_tree.links.new(e.outputs[0], w.node_tree.nodes['Background'].inputs[0])
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1100, 780
    sc.view_settings.view_transform = 'AgX'
    V = {'front': ((1.75, 1.25, 2.35), (0, 0.62, 0.05), 45), 'rear': ((1.75, 1.35, -2.35), (0, 0.62, -0.05), 45), 'side': ((4.6, 0.95, 0), (0, 0.62, 0), 66), 'other': ((-4.6, 0.95, 0), (0, 0.62, 0), 66), 'nose': ((0.25, 1.0, 3.4), (0, 0.65, 0), 60), 'tail': ((-0.4, 1.1, -3.2), (0, 0.65, 0), 60),
         'cockpit': ((0.12, 1.62, -0.15), (0, 1.0, 0.55), 40), 'fork': ((1.1, 0.75, 1.75), (0.05, 0.5, 0.65), 60), 'hind': ((-1.3, 0.7, -1.7), (-0.05, 0.45, -0.55), 55), 'chain': ((1.5, 0.6, -1.0), (0.05, 0.45, -0.45), 60), 'lamp': ((0.35, 1.0, 1.9), (0, 0.88, 0.6), 90)}
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.collection.objects.link(cam)
    sc.camera = cam
    from mathutils import Vector
    for v in views:
        p, t, f = (eyes or V)[v]
        p, t = Vector((p[0], -p[2], p[1])), Vector((t[0], -t[2], t[1]))
        cam.location, cam.data.lens = p, f
        cam.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{out}-{v}.png'
        bpy.ops.render.render(write_still=True)
