# blender -b --factory-startup -P export.py -- people <rocketbox dir> <out dir> <avatar>...
# blender -b --factory-startup -P export.py -- moves  <rocketbox dir> <out dir> <clip>...
# Takes Microsoft Rocketbox avatars and motions (MIT) apart into plain arrays in the game's frame (metres, +Y up, +Z
# forward, +X left) for build.mjs: meshes at three levels of detail on BONES, one texture atlas a person, and every
# motion as each bone's turn in the world, which fits any avatar whatever pose it rests in.
import bpy, glob, json, os, sys
import numpy as np
from mathutils import Matrix, Vector

mode, root, out, *names = sys.argv[sys.argv.index('--') + 1:]
os.makedirs(out, exist_ok=True)
BONES = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [f'{s} {b}' for s in 'LR' for b in ('Clavicle', 'UpperArm', 'Forearm', 'Hand')] + [f'{s} {b}' for s in 'LR' for b in ('Thigh', 'Calf', 'Foot', 'Toe0')]
# Bones only a person seen close has: the eyes, their lids and the jaw, turned with the pose; the lips, brows and cheeks,
# which only shift a little in the head's frame (SOFT; the lower lip in the jaw's); and the fingers, which take a hand's pose from a table (src/render/people/hands.ts). Further off (the second and third level) they go with the
# head, and from the third level the hands are whole.
FACE = ['LEye', 'REye', 'LEyeBlinkTop', 'REyeBlinkTop', 'LEyeBlinkBottom', 'REyeBlinkBottom', 'MJaw']
SOFT = ['MUpperLip', 'MBottomLip', 'LMouthCorner', 'RMouthCorner', 'LInnerEyebrow', 'RInnerEyebrow', 'LOuterEyebrow', 'ROuterEyebrow', 'LCheek', 'RCheek']
# The bones that go with one of those, and how much with each.
WITH = {'LUpperlip': ('MUpperLip',), 'RUpperlip': ('MUpperLip',), 'LMouthBottom': ('MBottomLip',), 'RMouthBottom': ('MBottomLip',), 'MMiddleEyebrow': ('LInnerEyebrow', 'RInnerEyebrow')}
FINGERS = [f'{s} Finger{f}{j}' for s in 'LR' for f in range(5) for j in ('', '1', '2')]
ALL = BONES + FACE + SOFT + FINGERS
# The bones each level of detail keeps.
KEEP = (ALL, BONES + FINGERS, BONES)
UP = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))
LODS = (1, 0.28, 0.07)
ATLAS = (2048, 1024)
# Where each of an avatar's textures goes in the atlas: x, y (from the bottom), size.
# (Glasses, which few wear, lie above the head, clear of the hair's cards.)
CELL = {'body': (0, 0, 1024), 'head': (1024, 0, 768), 'opacity': (1792, 0, 256), 'glasses_opacity': (1024, 768, 256)}
# ...and where what else he wears goes, each with a texture of its own: a helmet, a cap, a belt of tools, a stethoscope.
MORE = [(1280, 768, 256), (1536, 768, 256), (1792, 768, 256), (1792, 512, 256), (1792, 256, 256), (1024, 768, 256)]
# What a policeman's model has in its hands or on its back: the game's own guns are drawn there.
LEFT_OUT = ('machinegun', 'shotgun', 'combat_knife')


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    return next(o for o in bpy.data.objects if o.type == 'ARMATURE')


def short(name):
    return name.replace('Bip01 ', '')


def turn(m):
    """The rotation of a world matrix, in the game's frame."""
    q = (UP @ m.to_3x3().normalized()).to_quaternion()
    return [q.x, q.y, q.z, q.w]


def turn_from(a, b):
    q = (a.to_3x3().normalized().inverted() @ b.to_3x3().normalized()).to_quaternion()
    return [q.x, q.y, q.z, q.w]


def place(v):
    return list(UP @ v)


def kept(bone, keep=ALL):
    while short(bone.name) not in keep:
        bone = bone.parent
        if bone is None:
            return 0
    return ALL.index(short(bone.name))


def shares(bone, keep):
    """What of the bones kept a vertex on `bone` follows, and how much of each."""
    to = [n for n in WITH.get(short(bone.name), ()) if n in keep]
    return [(ALL.index(n), 1 / len(to)) for n in to] or [(kept(bone, keep), 1)]


def pixels(path, size):
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color'
    img.scale(size, size)
    a = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(size, size, 4)


def person(name):
    d = glob.glob(f'{root}/Assets/Avatars/*/{name}')[0]
    arm = load(f'{d}/Export/{name}.fbx')
    W = arm.matrix_world
    bones = {short(b.name): b for b in arm.data.bones}
    rest = [{'name': n, 'parent': kept(bones[n].parent) if bones[n].parent else -1, 'q': turn(W @ bones[n].matrix_local), 'p': place((W @ bones[n].matrix_local).to_translation())} for n in ALL]
    files = {os.path.basename(p).lower(): p for p in glob.glob(f'{d}/Textures/*.tga')}
    # (Some name the colour of the clothes after it: m154_body_color_blue.tga.)
    find = lambda k: next((p for f, p in sorted(files.items()) if (f.endswith(k + '.tga') or f'{k}_' in f) and ('glasses' in k) == ('glasses' in f)), None)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    what = lambda m: m.material.name.lower().split('_', 1)[-1].replace('equpiment', 'equipment')
    cell = dict(CELL)
    spare = iter(MORE)
    for m in sorted({what(m) for o in meshes for m in o.material_slots if m.material}):
        if 'head' not in m and 'opacity' not in m and m not in cell and m not in LEFT_OUT:
            cell[m] = next(spare)
    # (With no textures downloaded build.mjs keeps the atlas the person already has.)
    for kind in ('color', 'normal') if files else ():
        atlas = np.zeros((ATLAS[1], ATLAS[0], 4), np.float32)
        atlas[..., :] = (0.5, 0.5, 1, 1) if kind == 'normal' else (0, 0, 0, 1)
        for at, (x, y, s) in cell.items():
            p = find(f'{at}_{kind}')
            if not p:
                continue
            a = pixels(p, s)
            if 'opacity' not in at or kind == 'normal':
                a[..., 3] = 1
            atlas[y:y + s, x:x + s] = a
        (atlas[::-1] * 255 + 0.5).astype(np.uint8).tofile(f'{out}/{name}.{kind}.rgba')
    lods = []
    for level, ratio in enumerate(LODS):
        P, N, U, J, Wt = [], [], [], [], []
        for o in meshes:
            o.modifiers.clear()
            if ratio < 1:
                m = o.modifiers.new('less', 'DECIMATE')
                m.ratio = ratio
            t = o.modifiers.new('tri', 'TRIANGULATE')
            t.keep_custom_normals = True
            e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
            me = e.to_mesh()
            nm = (UP @ o.matrix_world.to_3x3().inverted().transposed()).normalized()
            group = {g.index: shares(arm.data.bones[g.name], KEEP[level]) for g in o.vertex_groups if g.name in arm.data.bones}
            skin = []
            for v in me.vertices:
                w = {}
                for g in v.groups:
                    if g.group in group:
                        for b, share in group[g.group]:
                            w[b] = w.get(b, 0) + g.weight * share
                top = sorted(w.items(), key=lambda x: -x[1])[:4] or [(0, 1)]
                s = sum(x[1] for x in top) or 1
                top = [(b, x / s) for b, x in top] + [(0, 0)] * (4 - len(top))
                skin.append(top)
            at = [place(o.matrix_world @ v.co) for v in me.vertices]
            uv = me.uv_layers[0].data
            for t in me.polygons:
                mat = what(o.material_slots[t.material_index]) if o.material_slots else 'body'
                if mat in LEFT_OUT:
                    continue
                x, y, s = cell['head' if 'head' in mat else 'glasses_opacity' if 'glasses' in mat else 'opacity' if 'opacity' in mat else mat]
                for i in t.loop_indices:
                    v = me.loops[i].vertex_index
                    P += at[v]
                    N += list((nm @ me.corner_normals[i].vector).normalized())
                    u = uv[i].uv
                    # (Half a texel in from the cell's edge: the next cell must not bleed over it.)
                    cu, cv = (min(max(c - np.floor(c) if not 0 <= c <= 1 else c, 0.5 / s), 1 - 0.5 / s) for c in u)
                    U += [(x + cu * s) / ATLAS[0], 1 - (y + cv * s) / ATLAS[1]]
                    J += [b for b, _ in skin[v]]
                    Wt += [w for _, w in skin[v]]
            e.to_mesh_clear()
        np.concatenate([np.array(a, np.float32) for a in (P, N, U, J, Wt)]).tofile(f'{out}/{name}.{level}.f32')
        lods.append(len(P) // 3)
    json.dump({'name': name, 'rest': rest, 'lods': lods, 'atlas': ATLAS}, open(f'{out}/{name}.json', 'w'))
    top = max(P[1::3])
    print('PERSON', name, [n // 3 for n in lods], 'tall %.2f' % top, 'hip %.3f' % rest[BONES.index('L Thigh')]['p'][1], [(r['name'], r['parent']) for r in rest if r['name'] in ('L Thigh', 'L Clavicle', 'Neck')])


def move(clip):
    path = glob.glob(f'{root}/Assets/Animations/*/{clip}.max.fbx')[0]
    arm = load(path)
    act = arm.animation_data.action
    a, b = (int(round(v)) for v in act.frame_range)
    Q, P = [], []
    for f in range(a, b + 1):
        bpy.context.scene.frame_set(f)
        pb = {short(x.name): x for x in arm.pose.bones}
        Q.append([turn(arm.matrix_world @ pb[n].matrix) for n in BONES])
        P.append([place((arm.matrix_world @ pb[n].matrix).to_translation()) for n in BONES])
    # How he holds his fingers half way through: each one's turn seen from its hand.
    bpy.context.scene.frame_set((a + b) // 2)
    pb = {short(x.name): arm.matrix_world @ x.matrix for x in arm.pose.bones}
    hands = {n: turn_from(pb[n[0] + ' Hand'], pb[n]) for n in FINGERS if n in pb}
    json.dump({'clip': clip, 'hands': hands, 'fps': bpy.context.scene.render.fps, 'q': Q, 'p': P}, open(f'{out}/{clip}.json', 'w'))
    p = np.array(P)
    fwd = p[:, 0, 2]
    print('MOVE', clip, len(Q), 'frames', bpy.context.scene.render.fps, 'fps, pelvis z %.2f to %.2f, height %.3f..%.3f' % (fwd[0], fwd[-1], p[:, 0, 1].min(), p[:, 0, 1].max()), 'seam %.3f' % np.abs(np.abs((np.array(Q[0]) * np.array(Q[-1])).sum(1)) - 1).max())


for n in names:
    (person if mode == 'people' else move)(n)
