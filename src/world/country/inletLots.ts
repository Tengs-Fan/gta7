// Smaller apartment towers fold round the head of the inlet. Keep the two
// slipways, the western entry to Tideglass and the water between them in view.
export const INLET_TOWERS = ([
  [-3347, 359, 27, 34, 41, 'THE SHIPYARD'],
  [-3295, 361, 29, 32, 48, 'OLYMPIC'],
  [-3259, 357, 27, 33, 35, 'STILLWATER'],
  [-3394, 418, 29, 28, 59, 'KEEL HOUSE'],
  [-3352, 419, 32, 30, 74, 'FOUNDRY'],
  [-3409, 464, 31, 29, 46, 'THE ANCHOR'],
  [-3348, 456, 28, 28, 39, 'TRACKSIDE'],
  [-3296, 418, 30, 28, 52, 'THE MILL'],
  [-3261, 455, 28, 29, 57, 'EXCHANGE'],
  [-3208, 429, 23, 30, 38, 'REEF HOUSE'],
  [-3208, 469, 31, 30, 49, 'PETREL'],
] as const).map(([x, z, w, d, h, name]) => ({ minX: x, minZ: z, maxX: x + w, maxZ: z + d, h, name, kind: 'glass' as const }));
// Shorter brick fronts mark the quieter side of the mill and the slip road
// at Expo. Leave a sight line into the rail court between the two shops.
export const INLET_BRICKS = ([
  [-3255, 177, 34, 27, 12, 'PORT HOTEL'],
  [-3215, 179, 27, 26, 8, 'WHALE WATCH'],
  [-3596, 419, 20, 41, 14, 'CERAMICS'],
  [-3654, 474, 33, 25, 10, 'SHIPWRIGHT'],
  [-3544, 513, 34, 24, 11, 'BROOM WORKS'],
  [-3480, 521, 38, 17, 13, 'TYPE HOUSE'],
  [-3409, 521, 34, 17, 9, 'NOODLE CLUB'],
  [-3274, 509, 38, 28, 16, 'HARBOUR LAUNDRY'],
] as const).map(([x, z, w, d, h, name]) => ({ minX: x, minZ: z, maxX: x + w, maxZ: z + d, h, name, kind: 'brick' as const }));
