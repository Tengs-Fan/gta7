# blender -b --factory-startup -P hydrant.py -- <in.gltf> <out.glb> <name part to keep> <triangles> [texture size]
import bpy, sys
a=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=a[0])
keep=[o for o in bpy.data.objects if o.type=='MESH' and ((a[2] in o.name) if not a[2].startswith('!') else (a[2][1:] not in o.name)) and 'chain' not in o.name]
for o in list(bpy.data.objects):
    if o not in keep: bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT')
for o in keep: o.select_set(True)
bpy.context.view_layer.objects.active=keep[0]; bpy.ops.object.join(); o=bpy.context.object
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
# The barrel's axis on the origin, its foot on the ground.
xs=[v.co.x for v in o.data.vertices]; zs=[v.co.z for v in o.data.vertices]
o.location=(-(min(xs)+max(xs))/2,0,-min(zs)); bpy.ops.object.transform_apply(location=True)
o.data.calc_loop_triangles(); n=len(o.data.loop_triangles)
m=o.modifiers.new('d','DECIMATE'); m.ratio=float(a[3])/n; bpy.ops.object.modifier_apply(modifier='d')
bpy.ops.object.shade_smooth()
o.name='hydrant'; print('TRIS',n,len(o.data.polygons),[tuple(round(v,2) for v in o.dimensions)])
size=int(a[4]) if len(a)>4 else 512
for i in bpy.data.images:
    if i.size[0]>size: i.scale(size,size)
bpy.ops.export_scene.gltf(filepath=a[1],export_format='GLB',export_yup=True,export_image_format='WEBP',export_image_quality=82)
