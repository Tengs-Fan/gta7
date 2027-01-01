"""Quick Cycles pictures of a built car, to judge its shape before the game sees it."""
import math
import os

import bpy
import numpy as np

LOOK = {  # colour, metallic, roughness, clearcoat
    'cup': ((0.12, 0.13, 0.14), 0.5, 0.35, 1), 'shade': ((0.08, 0.09, 0.1), 0.5, 0.5, 1),
    'paint': ((0.23, 0.25, 0.27), 0.5, 0.35, 1), 'glass': ((0.01, 0.013, 0.014), 0, 0.02, 0), 'screen': ((0.01, 0.013, 0.014), 0, 0.02, 0), 'back': ((0.01, 0.013, 0.014), 0, 0.02, 0),
    'black': ((0.008, 0.008, 0.009), 0, 0.12, 0), 'seam': ((0.002, 0.002, 0.002), 0, 0.9, 0), 'gap': ((0.002, 0.002, 0.002), 0, 0.9, 0), 'plastic': ((0.02, 0.02, 0.022), 0, 0.6, 0), 'under': ((0.008, 0.008, 0.008), 0, 0.9, 0),
    'cloth': ((0.08, 0.075, 0.07), 0, 0.9, 0), 'dash': ((0.02, 0.02, 0.022), 0, 0.6, 0), 'carpet': ((0.015, 0.015, 0.015), 0, 0.9, 0),
    'tan': ((0.45, 0.32, 0.18), 0, 0.5, 0), 'leather': ((0.12, 0.06, 0.03), 0, 0.5, 0), 'rubber': ((0.02, 0.02, 0.02), 0, 0.8, 0),
    'red': ((0.35, 0.01, 0.01), 0, 0.3, 1), 'blue': ((0.01, 0.05, 0.3), 0, 0.3, 1), 'white': ((0.7, 0.7, 0.7), 0, 0.3, 1), 'lime': ((0.45, 0.6, 0.02), 0, 0.3, 1), 'amber': ((0.7, 0.3, 0.01), 0, 0.3, 1),
    'livery': ((0.7, 0.7, 0.7), 0, 0.35, 1), 'bed': ((0.015, 0.015, 0.016), 0, 0.7, 0),
    'chrome': ((0.75, 0.76, 0.78), 1, 0.08, 0), 'satin': ((0.3, 0.3, 0.31), 1, 0.35, 0), 'mesh': ((0.006, 0.006, 0.006), 0, 0.7, 0), 'pocket': ((0.01, 0.01, 0.01), 0, 0.5, 0),
    'head': ((0.6, 0.63, 0.66), 0.7, 0.08, 1), 'tail': ((0.35, 0.01, 0.01), 0, 0.08, 1), 'plate': ((0.8, 0.8, 0.75), 0, 0.4, 0), 'mirror': ((0.7, 0.75, 0.8), 1, 0.03, 0), 'tyre': ((0.012, 0.012, 0.012), 0, 0.85, 0),
}


def mesh(name, P, N):
    me = bpy.data.meshes.new(name)
    n = len(P)
    co = P.reshape(-1, 3)
    co = np.stack([co[:, 0], -co[:, 2], co[:, 1]], 1)
    me.from_pydata(co.tolist(), [], np.arange(n * 3).reshape(-1, 3).tolist())
    nn = N.reshape(-1, 3)
    nn = np.stack([nn[:, 0], -nn[:, 2], nn[:, 1]], 1)
    me.normals_split_custom_set(nn.tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    c, me, ro, cc = LOOK.get(name, ((0.5, 0, 0.5), 0, 0.5, 0))
    b.inputs['Base Color'].default_value = (*c, 1)
    b.inputs['Metallic'].default_value = me
    b.inputs['Roughness'].default_value = ro
    b.inputs['Coat Weight'].default_value = cc
    b.inputs['Coat Roughness'].default_value = 0.03
    return m


def render(c, skin, loose, out, views):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for k, (P, N) in skin.items():
        mesh(k, P, N).data.materials.append(material(k))
    for i, p in enumerate(loose):
        P, N, _ = p.arrays()
        if len(P):
            mesh(f'{p.name}.{i}', P, N).data.materials.append(material(p.name))
    for z in (c.a, -c.a):
        for x in (-1, 1):
            bpy.ops.mesh.primitive_torus_add(major_radius=c.R - 0.055, minor_radius=0.055, location=(x * (c.HW - 0.13), -z, c.R), rotation=(0, math.pi / 2, 0))
            o = bpy.context.object
            o.scale = (1, 1, 1.7)
            o.data.materials.append(material('tyre'))
            bpy.ops.mesh.primitive_cylinder_add(radius=c.R - 0.09, depth=0.13, location=(x * (c.HW - 0.13), -z, c.R), rotation=(0, math.pi / 2, 0))
            bpy.context.object.data.materials.append(material('satin'))
    bpy.ops.mesh.primitive_plane_add(size=60)
    g = bpy.data.materials.new('road')
    g.use_nodes = True
    g.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.09, 0.09, 0.09, 1)
    g.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.8
    bpy.context.object.data.materials.append(g)
    sc = bpy.context.scene
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    e = w.node_tree.nodes.new('ShaderNodeTexEnvironment')
    hdr = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../src/assets/env/sky_1k.hdr')
    e.image = bpy.data.images.load(hdr)
    w.node_tree.links.new(e.outputs[0], w.node_tree.nodes['Background'].inputs[0])
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1100, 620
    sc.view_settings.view_transform = 'AgX'
    L, H = c.L, c.H
    k = max(1.0, L / 5.2, H / 1.9)
    V = {'front': ((3.0 * k, 1.5 * k, L / 2 + 2.0 * k), (0.1, H * 0.42, 0.7 * k), 34), 'rear': ((3.0 * k, 1.5 * k, -L / 2 - 2.0 * k), (0.1, H * 0.45, -0.7 * k), 34), 'side': ((8.5, 1.3, 0), (0, H * 0.48, 0), 50), 'nose': ((0, 1.1, L / 2 + 4.4), (0, H * 0.45, 0), 45),
         'tail': ((0, 1.2, -L / 2 - 4.4), (0, H * 0.45, 0), 45), 'top': ((2.2, 4.4, -L / 2 - 3.0), (0, 0.6, 0.2), 34), 'headlamp': ((1.5, 1.0, L / 2 + 0.9), (0.6, H * 0.45, L / 2 - 0.3), 40), 'taillamp': ((1.5, 1.2, -L / 2 - 0.9), (0.6, H * 0.5, -L / 2 + 0.3), 40)}
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.collection.objects.link(cam)
    sc.camera = cam
    from mathutils import Vector
    for v in views:
        p, t, f = V[v]
        p, t = Vector((p[0], -p[2], p[1])), Vector((t[0], -t[2], t[1]))
        cam.location = p
        cam.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = f
        sc.render.filepath = f'{out}-{v}.png'
        bpy.ops.render.render(write_still=True)
