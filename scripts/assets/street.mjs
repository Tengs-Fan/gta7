// The street kit: scanned walls, road and pavement (Poly Haven, CC0), and atlases baked from Poly Haven models with the
// Blender scripts in scripts/assets/bake (their outputs go in the source cache under baked/). Built by add.mjs.
const ph = (set, size = 1024) => ({
  set, license: `ph-${set}`, size,
  maps: { albedo: `polyhaven/${set}/diff_1k.jpg`, normal: `polyhaven/${set}/nor_gl_1k.jpg`, orm: `polyhaven/${set}/arm_1k.jpg` },
});

export const streetSets = [ph('red_brick'), ph('red_brick_03'), ph('yellow_brick'), ph('concrete_wall_008'), ph('plastered_wall'), ph('asphalt_04')];

/** Single maps: window joinery (albedo with a joinery mask in alpha; normal xy with occlusion in blue), rooms and shops seen through glass. */
export const bakedMaps = [
  { set: 'window_atlas', map: 'albedo', src: 'baked/windows_albedo.png', quality: 88, license: 'bake-windows' },
  { set: 'window_atlas', map: 'normal', src: 'baked/windows_normal.png', quality: 90, license: 'bake-windows' },
  { set: 'room_atlas', map: 'albedo', src: 'baked/rooms.png', quality: 82, license: 'bake-rooms' },
  { set: 'leaf_atlas', map: 'albedo', src: 'baked/leaves.png', quality: 86, license: 'bake-leaves' },
  { set: 'shop_atlas', map: 'albedo', src: 'baked/shop_rooms.png', quality: 82, license: 'bake-rooms' },
];

export const streetModels = [
  { id: 'street.hydrant', src: 'baked/hydrant.glb', license: 'bake-hydrant' },
  // Past the distance level and below High: the same hydrant in 260 triangles (its own texture is not used).
  { id: 'street.hydrant_far', src: 'baked/hydrant_far.glb', license: 'bake-hydrant' },
];
