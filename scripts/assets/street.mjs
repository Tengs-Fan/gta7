// The street kit: scanned walls, road and pavement (Poly Haven and ambientCG, CC0), and atlases baked from Poly Haven models with the
// Blender scripts in scripts/assets/bake (their outputs go in the source cache under baked/). Built by add.mjs.
const ph = (set, size = 1024) => ({
  set, license: `ph-${set}`, size,
  maps: { albedo: `polyhaven/${set}/diff_1k.jpg`, normal: `polyhaven/${set}/nor_gl_1k.jpg`, orm: `polyhaven/${set}/arm_1k.jpg` },
});
const acg = (id, size = 1024) => ({
  set: id.toLowerCase(), license: `acg-${id}`, size,
  maps: { albedo: `ambientcg/${id}/${id}_1K-PNG_Color.png`, normal: `ambientcg/${id}/${id}_1K-PNG_NormalGL.png`, rough: `ambientcg/${id}/${id}_1K-PNG_Roughness.png`, ao: `ambientcg/${id}/${id}_1K-PNG_AmbientOcclusion.png` },
});

const shingles = { set: 'shingles', license: 'bake-shingles', size: 1024, ormSize: 512, maps: { albedo: 'baked/shingles_diff.png', normal: 'baked/shingles_nor_gl.png', orm: 'baked/shingles_arm.png' } };

export const streetSets = [{ ...acg('Ground054'), ormSize: 512 }, ph('red_brick'), ph('red_brick_03'), acg('Bricks105'), { ...acg('WoodSiding009'), ormSize: 512 }, ph('concrete_wall_008'), ph('plastered_wall'), { ...ph('castle_wall_slates'), ormSize: 512 }, ph('asphalt_04'), shingles];

/** Single maps: window joinery (albedo with a joinery mask in alpha; normal xy with occlusion in blue), rooms and shops seen through glass. */
export const bakedMaps = [
  // Sea foam's threads, ranked so that a threshold leaves a known share white (bake/foam.py).
  { set: 'shore_foam', map: 'orm', src: 'baked/foam.png', quality: 80, license: 'bake-foam' },
  // The tide's ripples, laid over the damp sand by its normals alone.
  { set: 'sand_ripples', map: 'normal', src: 'ambientcg/Ground055S/Ground055S_1K-PNG_NormalGL.png', size: 512, quality: 88, license: 'acg-Ground055S' },
  { set: 'window_atlas', map: 'albedo', src: 'baked/windows_albedo.png', quality: 88, license: 'bake-windows' },
  { set: 'window_atlas', map: 'normal', src: 'baked/windows_normal.png', quality: 90, license: 'bake-windows' },
  { set: 'room_atlas', map: 'albedo', src: 'baked/rooms.png', quality: 82, license: 'bake-rooms' },
  { set: 'leaf_atlas', map: 'albedo', src: 'baked/leaves_small.png', quality: 86, license: 'bake-leaves' },
  { set: 'palm_frond', map: 'albedo', src: 'baked/palm_frond.png', quality: 84, license: 'bake-palmfrond' },
  { set: 'palm_bark', map: 'albedo', src: 'polyhaven/palm_bark/diff_1k.jpg', size: 512, quality: 84, license: 'ph-palm_bark' },
  { set: 'palm_bark', map: 'normal', src: 'polyhaven/palm_bark/nor_gl_1k.jpg', size: 512, quality: 86, license: 'ph-palm_bark' },
  // The trees (bake/sprays.py, then bake/packsprays.py): the conifers' boughs, the broadleaves' sprays, and a bark for each side by side.
  { set: 'conifer', map: 'albedo', src: 'baked/conifer_boughs.png', quality: 78, license: 'bake-conifer' },
  { set: 'tree_leaves', map: 'albedo', src: 'baked/tree_leaves.png', quality: 82, license: 'bake-treeleaves' },
  { set: 'tree_bark', map: 'albedo', src: 'baked/tree_bark.png', quality: 82, license: 'bake-treebark' },
  { set: 'tree_bark', map: 'normal', src: 'baked/tree_bark_nor.png', quality: 84, license: 'bake-treebark' },
  { set: 'tufts', map: 'albedo', src: 'baked/tufts.png', quality: 84, license: 'bake-tufts' },
  // The mountains across the bay (bake/ranges.py): slope, height, and the colour of the ground.
  { set: 'ranges', map: 'normal', src: 'baked/ranges_slope.png', quality: 80, license: 'bake-ranges' },
  { set: 'ranges', map: 'orm', src: 'baked/ranges_height.png', quality: 98, license: 'bake-ranges' },
  { set: 'ranges', map: 'albedo', src: 'baked/ranges_diff.png', quality: 80, license: 'bake-ranges' },
  // The county's bare ground: dirt, rock and the pines' floor, a channel each.
  { set: 'land', map: 'orm', src: 'baked/land.png', quality: 80, license: 'bake-land' },
  // The mountains' ground (bake/alpine.py): seven scans on top of one another, their colour and their relief.
  { set: 'alpine', map: 'albedo', src: 'baked/alpine_diff.png', quality: 80, license: 'bake-alpine' },
  { set: 'alpine', map: 'normal', src: 'baked/alpine_relief.png', quality: 84, license: 'bake-alpine' },
  { set: 'rock_face_03', map: 'albedo', src: 'polyhaven/rock_face_03/diff_1k.jpg', size: 1024, quality: 82, license: 'ph-rock_face_03' },
  { set: 'shop_atlas', map: 'albedo', src: 'baked/shop_windows.png', quality: 80, license: 'bake-shops' },
];

export const streetModels = [
  { id: 'street.hydrant', src: 'baked/hydrant.glb', license: 'bake-hydrant' },
  // Past the distance level and below High: the same hydrant in 260 triangles (its own texture is not used).
  { id: 'street.hydrant_far', src: 'baked/hydrant_far.glb', license: 'bake-hydrant' },
  // Scanned cliffs cut down to sheets, and loose blocks (bake/crags.py).
  { id: 'street.crags', src: 'baked/crags.glb', license: 'bake-crags' },
];
