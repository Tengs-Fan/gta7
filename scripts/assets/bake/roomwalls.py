# blender -b --factory-startup -P roomwalls.py -- <models> <outdir> <samples> [names...]
# The side walls of the eight rooms behind the homes' and the offices' windows (rooms.py), each seen straight on from the room:
# r_*_l and r_*_r, a room's depth of wall by its height. Seen along the street nearly all one sees through a window is a
# side wall, so each has its own furniture; nothing stands within 0.6 m of the far corner, where the room's own picture shows its things.
# A wall is built as the back wall of a room as wide as the real one is deep: n below counts from the glass, whichever hand.
import bpy, sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rooms as R
from rooms import mat, box, cyl, lamp, panel, put, picture, goods, OUT, SPP, ONLY, WARM, NEUT, COOL
H, B = 2.9, 3.2
BOOKS = [0x6b2f24, 0x2f4a5a, 0x8a7a4a, 0x2a2a2a, 0xc8bfa8]

def at(name, x, z=0, s=1, rot=0, gap=.03):
    """A model with its back to the wall."""
    d = R.model(name)[1]; deep = (d.x if rot % 180 else d.y) * s
    put(name, x, B - gap - deep / 2, z, rot, s)
def pic(x, w, h, seed, z=1.7, frame=0x2a211a): picture(x, B, z, w, h, frame, seed)
def shelf(x, w, z, seed, things=True):
    box(x - w / 2, B - .22, z, x + w / 2, B, z + .035, mat(0x5a3d28, .5))
    if things: goods(x - w / 2 + .03, x + w / 2 - .03, B - .2, B - .03, z + .035, .27, seed, BOOKS, .025, .06)
def shade(x, z): cyl(x, B - .25, z + .12, .13, .22, mat(0xffd9a0, emit=2.2)); cyl(x, B - .25, z + .005, .05, .01, mat(0x2a2a2a)); lamp(x, B - .45, z + .2, 9, WARM)
def rail(x0, x1, z=.95): box(x0, B - .03, z, x1, B, z + .07, mat(0xe6e2d8, .5))
def door(x, col=0xe6e2d8):
    t = mat(0xe6e2d8); box(x - .42, B - .03, 0, x + .42, B, 2.05, mat(col, .4)); box(x - .52, B - .045, 0, x - .42, B, 2.05, t); box(x + .42, B - .045, 0, x + .52, B, 2.05, t); box(x - .52, B - .045, 2.05, x + .52, B, 2.15, t)
    for z0, z1 in ((.2, .95), (1.1, 1.9)): box(x - .3, B - .036, z0, x + .3, B - .03, z1, mat(col, .35), .004)
    cyl(x + .34, B - .06, 1.0, .03, .06, mat(0xb08d4c, .25, 1), axis='X')

# Each: depth, wall, floor, walls' scan, floor's scan, skirting, light; then what stands by the wall on either hand.
def living_l(n): at('drawer_cabinet', n(1.75)); pic(n(.75), .55, .75, 103, 1.65)
def living_r(n):
    x = n(1.8); box(x - .8, B - .45, .12, x + .8, B, .58, mat(0x5a3d28, .45), .008); [box(x - .78 + k * .53, B - .465, .15, x - .27 + k * .53, B - .45, .55, mat(0x6b4a31, .4), .003) for k in range(3)]
    at('Television_01', x, .58); at('potted_plant_02', n(.6)); pic(x + .55, .4, .5, 104, 1.7)
def books_l(n):
    for k in range(5): box(n(1.55) - .85, B - .3, .08 + k * .46, n(1.55) + .85, B, .115 + k * .46, mat(0x4f3422, .5)); goods(n(1.55) - .8, n(1.55) + .8, B - .24, B - .03, .115 + k * .46, .36, 60 + k, BOOKS, .025, .06)
    for x in (-.85, 0, .83): box(n(1.55) + x, B - .3, 0, n(1.55) + x + .035, B, 2.0, mat(0x4f3422, .5))
def books_r(n): at('side_table_01', n(1.7)); shade(n(1.7), .58); pic(n(1.7), .9, .65, 117, 1.75, 0x4a3a2a); at('potted_plant_02', n(.7))
def dining_l(n): pic(n(1.3), .6, .8, 121); pic(n(2.2), .6, .8, 122); at('side_table_01', n(1.75)); at('ceramic_vase_01', n(1.75), .58, gap=.12); rail(0, 4.2)
def dining_r(n): door(n(2.3), 0x5a3a26); rail(min(n(0), n(1.78)), max(n(0), n(1.78))); rail(min(n(2.82), n(4.2)), max(n(2.82), n(4.2))); pic(n(1.0), .7, .55, 124)
def kitchen_l(n):
    f = mat(0xd9dad6, .25); x = n(1.9); box(x - .33, B - .62, .05, x + .33, B, 1.25, f, .015); box(x - .33, B - .62, 1.27, x + .33, B, 1.8, f, .015); h = mat(0x9a9a98, .3, 1); box(x + .24, B - .66, .85, x + .27, B - .62, 1.2, h); box(x + .24, B - .66, 1.32, x + .27, B - .62, 1.6, h)
    pic(n(.85), .5, .7, 131)
def kitchen_r(n): shelf(n(1.5), 1.3, 1.35, 133); shelf(n(1.5), 1.3, 1.75, 134); at('round_wooden_table_01', n(1.5), s=.62); at('bar_chair_round_01', n(.6))
def bed_l(n):
    w = mat(0x5a3d28, .45); x = n(1.55); box(x - .75, B - .5, .05, x + .75, B, 2.15, w, .01)
    for k in (0, 1): box(x - .72 + k * .73, B - .52, .12, x - .01 + k * .73, B - .5, 2.08, mat(0x6b4a31, .4), .004); cyl(x - .06 + k * .12, B - .54, 1.1, .012, .16, mat(0xb08d4c, .25, 1))
def bed_r(n):
    x = n(1.55); c = mat(0x7f8b93, .95); box(x - 1.0, B - .95, .18, x + 1.0, B, .42, mat(0x4f3422, .5), .02); box(x - .98, B - .93, .42, x + .98, B - .02, .62, c, .06); box(x - .9, B - .8, .6, x - .45, B - .15, .74, mat(0xe2ded4, .95), .05); pic(x, 1.0, .6, 142, 1.65)
def office_l(n): at('steel_frame_shelves_01', n(2.9), s=.1); at('potted_plant_01', n(1.2)); pic(n(1.9), .7, .9, 151, 1.65, 0x2b2b2b)
def office_r(n):
    box(n(2.5) - .9, B - .03, 1.0, n(2.5) + .9, B, 2.0, mat(0xf0f0ec, .2)); box(n(2.5) - .9, B - .06, .97, n(2.5) + .9, B, 1.0, mat(0x9a9a98, .3, 1)); q = random.Random(5)
    for k in range(9): a = n(2.5) - .8 + q.random() * 1.1; z = 1.15 + q.random() * .7; box(a, B - .034, z, a + .2 + q.random() * .35, B - .03, z + .018, mat(q.choice([0x2f5a9a, 0xa02f27, 0x2a2a2e])))
    at('drawer_cabinet', n(1.0))
def open_l(n):
    for k in range(4): x = n(1.5 + k * .5); box(x - .23, B - .6, .02, x + .23, B, 1.32, mat(0x8b9092, .4, .3), .006); [box(x - .2, B - .615, .08 + j * .31, x + .2, B - .6, .36 + j * .31, mat(0x9aa0a2, .4, .3)) for j in range(4)]
    at('potted_plant_02', n(4.6)); pic(n(4.0), .9, .7, 161, 1.75, 0x2b2b2b)
def open_r(n):
    for k in range(3): box(n(1.5 + k * 1.6) - .6, B - .02, 1.1, n(1.5 + k * 1.6) + .6, B, 1.9, mat(0xa98a5c, .95)); q = random.Random(70 + k); [box(a := n(1.5 + k * 1.6) - .5 + q.random() * .8, B - .024 - .002 * j, z := 1.18 + q.random() * .45, a + .15, B - .02, z + .2, mat(q.choice([0xf0ece0, 0xe8d98a, 0xbcd0dc]))) for j in range(6)]
    at('potted_plant_01', n(.6))
def hall_l(n): pic(n(1.5), .7, .9, 41, 1.7, 0x1d1d1d); pic(n(3.2), .7, .5, 42, 1.7, 0x4a3a2a); at('side_table_01', n(2.35)); shade(n(2.35), .58)
def hall_r(n): door(n(2.9)); pic(n(1.5), .8, 1.1, 43, 1.7, 0x4a3a2a)
W, F, PL, T = 'wood_floor', 'floor_tiles_06', 'painted_plaster_wall', 0xe6e2d8
ROOMS = {'living': (3.8, 0xb9ad94, 0xd8c4a4, PL, W, T, WARM, 85), 'books': (3.6, 0x7d8a86, 0xd0b898, PL, W, T, WARM, 100), 'dining': (4.2, 0xc9b9a0, 0xd8c4a4, PL, W, T, WARM, 90), 'kitchen': (3.4, 0xd5d2c4, 0xb9b0a0, PL, F, T, NEUT, 75),
         'bed': (3.6, 0xa79a9c, 0xd0b898, PL, W, T, WARM, 60), 'office': (5, 0xc4c6c2, 0x6e7072, PL, None, 0x3a3c3e, COOL, 110), 'open': (7, 0xb8bbb8, 0x565a5e, PL, None, 0x2f3133, COOL, 170), 'hall': (5, 0xc2b18a, 0xccb494, PL, W, T, WARM, 120)}
def render(room, hand):
    D, wall, floor, wtex, ftex, skirt, col, power = ROOMS[room]; R.reset(); random.seed(room + hand); s = R.scene
    R.shell(D, H, B, wall, floor, wtex=wtex, ftex=ftex, skirt=skirt)
    for k in range(3): x = D * (k + .5) / 3; lamp(x, B - 1.6, 2.3, power / 3, col, .3)
    globals()[f'{room}_{hand}'](lambda n: n if hand == 'l' else D - n)
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); s.collection.objects.link(co); s.camera = co
    cam.type = 'ORTHO'; cam.ortho_scale = D; co.location = (D / 2, .6, H / 2); co.rotation_euler = (math.pi / 2, 0, 0); cam.sensor_fit = 'HORIZONTAL'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; b = w.node_tree.nodes['Background']; b.inputs[0].default_value = (.75, .85, 1, 1); b.inputs[1].default_value = .35
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = SPP; s.cycles.use_denoising = True; s.view_settings.view_transform = 'Standard'
    s.render.resolution_x = 1024; s.render.resolution_y = round(1024 * H / D); s.render.pixel_aspect_x = 1; s.render.filepath = f'{OUT}/r_{room}_{hand}.png'; bpy.ops.render.render(write_still=True)
if __name__ == '__main__':
    for r in ROOMS:
        for h in 'lr':
            if not ONLY or f'{r}_{h}' in ONLY: render(r, h); print('DONE', r, h)
