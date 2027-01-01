// The Lakefront: Saint-Azur's Bend moved towards a city on a lake, by geometry alone. The junctions, their names and
// their arms are the Bend's, so everything that names a place by them moves along.
//
// The models. The south shore is a harbour front: quays and slips, green islands with lagoons off it, a long spit in
// the east. Cartier Canal winds through a green valley. Azur Ave is the straight main street from the ferry dock to the
// Green, and Bellevue Ave runs round a circle west of the valley. Southgate's blocks are long and narrow.

import { BEND, drawPlan, type CityPlan, type Corner, type Drawing } from './streetPlan';
import { closedCurve, type Shore } from './outline';
import { mkRect } from './layout';

/** The circle on Bellevue Ave and Central Ave: its middle and its radius. Its four junctions stand on its diagonals. */
export const CIRCLE = { x: -374, z: -98, r: 60 } as const;
/** A quarter of the circle from one junction to the next: the two junctions and the corner between them. */
const D = CIRCLE.r * Math.SQRT1_2;
const NW: Corner = [CIRCLE.x - D, CIRCLE.z - D];
const NE: Corner = [CIRCLE.x + D, CIRCLE.z - D];
const SE: Corner = [CIRCLE.x + D, CIRCLE.z + D];
const SW: Corner = [CIRCLE.x - D, CIRCLE.z + D];
const side = (x: number, z: number): Corner => [CIRCLE.x + 2 * D * x, CIRCLE.z + 2 * D * z, CIRCLE.r];

/** Central Ave's slope through downtown, as on the Bend, and the two streets beside it. */
const slant = (z0: number) => (x: number) => z0 + 0.53 * (x + 180);
const central = slant(-88);
const market = slant(-22);
const canalSt = slant(77);

const v = BEND.v.map((line) => [...line]);
const h = BEND.h.map((line) => [...line]);

v[1] = [[-385, -402], [-380, -268, 60], [-406, -205, 60], [-421, -172, 40], NW, side(-1, 0), SW, [-425, -27, 40], [-402, 90, 90], [-366, 230, 120], [-350, 392]];
v[2] = [[-290, -488], [-275, -375, 100], [-286, -268, 80], [-322, -183, 60], NE, side(1, 0), SE, [-321, -20, 60], [-322, 60, 200], [-308, 262, 300], [-268, 520]];
// The river.
v[3] = [[-131, -590], [-160, -450, 110], [-206, -330, 100], [-172, -225, 90], [-222, -110, 90], [-196, -5, 90], [-232, 100, 90], [-184, 215, 90], [-212, 330, 90], [-164, 440, 90], [-172, 600]];
v[4] = [[-32, -520], [-70, -438, 45], [-42, -355, 45], [-72, -272, 60], [-75, -190, 100], [-92, -42, 100], [-118, 74, 60], [-124, 130, 100], [-112, 205, 100], [-106, 300, 100], [-82, 530]];
// Azur Ave, the main street: one straight line.
v[5] = [[26, -520], [-10, 540]];
// Its next neighbour meets Central Ave at a sharp corner.
v[6] = [[165, -520], [102, -255, 60], [78, -165, 60], [64, -60, 50], [97, 58, 40], [97, 104, 40], [66, 185, 60], [54, 300, 60], [90, 540]];
v[7] = [[222, -520], [270, -400, 70], [190, -246, 70], [152, -165, 60], [152, 62, 60], [139, 176, 60], [124, 299, 60], [176, 535]];

h[2] = [[-480, -268], [-292, -268, 200], [-225, -284, 150], [-140, -286, 150], [-60, -272, 200], [85, -262, 200], [294, -234, 200], [380, -222, 200], [490, -192]];
h[3] = [[-505, -200], [-406, -203, 80], [-320, -208, 60], [-196, -210, 60], [-75, -207, 60], [120, -184, 100], [238, -156, 60], [380, -146, 60], [470, -138]];
h[4] = [[-510, -92], [-450, -160, 30], NW, side(0, -1), NE, [-285, -158, 60], [-150, -142, 80], [40, -110, 100], [232, -86, 60], [316, -80, 60], [440, -80]];
h[5] = [[-512, -14], [-452, -52, 60], SW, side(0, 1), SE, [-262, -44, 60], [-150, central(-150), 100], [215, central(215), 150], [300, 148, 150], [420, 144]];
h[6] = [[-510, 80], [-396, 60, 60], [-322, 6, 60], [-180, market(-180), 60], [205, market(205), 100], [310, 212, 100], [440, 204]];
// (Seven metres south of the Bend's: the city hall's square needs the room.)
h[7] = [[-492, 160], [-380, 142, 60], [-300, 84, 60], [-256, 74, 60], [-165, canalSt(-165), 60], [196, canalSt(196), 60], [324, 296, 100], [460, 268]];
h[8] = [[-480, 268], [-300, 268, 180], [-225, 280, 200], [-120, 306, 200], [-30, 306, 200], [104, 314, 200], [228, 334, 200], [342, 354, 200], [490, 322]];
h[9] = [[-480, 388], [-350, 392, 100], [-200, 398, 100], [-105, 416, 100], [0, 428, 100], [100, 420, 100], [262, 422, 100], [378, 432, 100], [540, 405]];
h[10] = [[-268, 516], [-165, 526, 200], [-48, 526, 200], [74, 516, 200], [220, 532, 200], [340, 530, 200], [430, 514, 200], [566, 492]];

const cut = (...p: [number, number][]): Shore[] => p.map(([x, z]) => [x, z, 'quay', 'cut']);

const south: Shore[] = [
  // The spit, half a kilometre of rubble out into the lake.
  [636, 566, 'rock'], [704, 634, 'rock'], [700, 690, 'rock'], [723, 742, 'rock'], [728, 812, 'rock'], [708, 866, 'rock'], [732, 926, 'rock'], [704, 984, 'rock'], [654, 1016, 'rock'], [632, 1008, 'rock'], [654, 984, 'rock'], [674, 940, 'rock'], [654, 908, 'rock'], [674, 872, 'rock'], [684, 818, 'rock'], [648, 796, 'rock'], [656, 762, 'rock'], [643, 700, 'rock'], [653, 652, 'rock'], [628, 604, 'rock'], [584, 588, 'rock'],
  // Cedar Bay.
  [510, 546, 'rock'], [414, 550, 'rock'], [400, 520, 'quay'], [380, 482, 'quay'], [344, 466, 'quay'], [312, 480, 'quay'], [322, 524, 'quay'],
  // The harbour front, from the east: a long pier, a broad quay round a basin that opens to the south, the short one of the
  // boats, the ferry's at the foot of Azur Ave, a wide one cut at a slant and a stub by the river.
  ...cut([322, 590], [296, 592], [294, 562], [274, 562], [276, 636], [246, 636], [244, 560]),
  ...cut([222, 560], [224, 628], [186, 630], [184, 580], [138, 582], [140, 620], [108, 622], [106, 560]),
  ...cut([84, 560], [86, 592], [62, 594], [60, 560]),
  ...cut([28, 562], [30, 634], [-26, 636], [-28, 564]),
  ...cut([-50, 564], [-48, 598], [-104, 624], [-120, 622], [-122, 560]),
  [-205, 562, 'quay'],
  // Port Basin.
  ...cut([-296, 542], [-312, 424], [-344, 424], [-346, 510], [-374, 510], [-376, 424], [-414, 424], [-416, 535], [-442, 535], [-444, 424], [-505, 424], [-512.2, 290], [-512.2, 246]),
  // Loon Harbour, as on the Bend.
  ...BEND.south.slice(BEND.south.findIndex((p) => p[1] === 180)),
];

/** The islands: a crescent open to the city, its outer side one long bar, the lagoons between. */
const ISLANDS: ReadonlyArray<{ name: string; sandy: number; shore: readonly (readonly [number, number])[] }> = [
  // Broad and ragged in the west, with two inlets, and a bar of sand no wider than a football pitch in the east.
  { name: 'Halfmoon Island', sandy: 0.5, shore: [[-176, 742], [-128, 716], [-86, 728], [-74, 762], [-104, 786], [-86, 808], [-54, 808], [-38, 832], [-40, 854], [6, 862], [40, 846], [72, 858], [96, 882], [160, 878], [236, 872], [308, 846], [366, 806], [410, 768], [446, 754], [466, 768], [446, 800], [394, 844], [322, 886], [236, 914], [130, 930], [20, 926], [-72, 900], [-146, 854], [-190, 796]] },
  { name: 'Ferry Island', sandy: 0.35, shore: [[-42, 736], [6, 714], [56, 722], [92, 714], [116, 736], [100, 766], [106, 790], [74, 808], [38, 800], [12, 808], [0, 780], [-30, 760]] },
  { name: 'Willow Island', sandy: 0.3, shore: [[158, 752], [188, 732], [222, 746], [264, 734], [282, 754], [268, 784], [230, 798], [206, 828], [168, 836], [146, 814], [156, 784]] },
  { name: 'Heron Island', sandy: 0.1, shore: [[334, 722], [366, 700], [396, 712], [390, 740], [362, 760], [336, 766], [324, 746]] },
  { name: 'Gull Island', sandy: 0.6, shore: [[-78, 682], [-46, 672], [-20, 684], [-40, 698], [-70, 700]] },
];

/** Azur Point: two horns of bluff, and between them a cove whose water is deep right under the lookout. */
const COVE: Shore[] = [[24, -545, 'cliff'], [40, -590, 'cliff'], [43, -626, 'cliff'], [51, -652, 'cliff'], [66, -657, 'cliff'], [76, -642, 'cliff'], [88, -637, 'cliff'], [100, -642, 'cliff'], [110, -657, 'cliff'], [125, -652, 'cliff'], [133, -628, 'cliff'], [134, -604, 'cliff']];
const at = (x: number, z: number) => BEND.north.findIndex((p) => p[0] === x && p[1] === z);
const north: Shore[] = [...BEND.north.slice(0, at(24, -545)), ...COVE, ...BEND.north.slice(at(160, -562))];

export const LAKEFRONT: Drawing = {
  ...BEND,
  name: 'lakefront',
  v,
  h,
  // Southgate's street behind the gun shop is open: two narrow blocks for one square one.
  superblocks: BEND.superblocks.filter((s) => !(s.bi === 5 && s.bj === 7)),
  north,
  south,
  extras: {
    north: true,
    kerbside: true,
    // Broad and high enough for the castle on its top: 32% at its steepest.
    hill: { rx: 74, rz: 100, plateau: 25, height: 10 },
    bluffs: {
      from: [28, -560],
      to: [172, -553],
      deep: [[72, -648], [104, -648]],
      gullies: [[24, 6, 5], [39, 10, 6], [54, 7, 4], [67, 9, 6], [82, 6, 4], [193, 9, 6], [208, 7, 5], [222, 11, 6], [238, 6, 4]],
      knolls: [[62, -636, 17, 2.4], [116, -636, 18, 1.8]],
      leaning: [47, 62, 96, 110, 182, 201],
    },
    valley: 36,
    arches: [{ j: 5, half: 27, rise: 14 }],
    southSea: 480,
    sights: [{ id: 'tower', bi: 6, bj: 9, front: 'W' }, { id: 'hall', bi: 5, bj: 6, front: 'W' }, { id: 'dome', bi: 6, bj: 9, front: 'S' }, { id: 'flatiron', bi: 5, bj: 4, front: 'S' }, { id: 'market', bi: 4, bj: 9, front: 'S' }, { id: 'castle', bi: 5, bj: 0, front: 'S' }],
    // Narrow brick houses in and below the circle, and the market street that leads to it.
    quarters: [{ bi: 1, bj: 4 }, { bi: 1, bj: 5 }, { bi: 0, bj: 2, market: 'Bouleau St' }, { bi: 1, bj: 2, market: 'Bouleau St', lot: { x: -333, z: -214 } }, { bi: 0, bj: 3, market: 'Bouleau St' }],
    distillery: { bi: 2, bj: 8 },
    courts: true,
    // From the foot of Azur Ave across the harbour to Ferry Island.
    jetties: [
      { rect: mkRect(0, 634, 4, 660), boat: 'speedboat' },
      { rect: mkRect(16, 674, 20, 722), boat: 'dinghy' },
      // The small boats' own quay.
      { rect: mkRect(66, 591, 69, 614), boat: 'dinghy' },
      { rect: mkRect(77, 590, 80, 618), boat: 'speedboat' },
    ],
    // Up Azur Ave from the ferry past the city hall, round by Bellevue Ave's circle and the gabled houses, and along the harbour.
    streetcar: [[5, 10], [5, 2], [2, 2], [2, 10]],
    quays: [
      { use: 'market', rect: mkRect(-124, 563, -48, 628), lane: { x: -88, z0: 570, z1: 606 }, stroll: [-1.1, 1.1].flatMap((d) => [554, 566.8, 579.6, 592.4, 605.2, 611].map((z): [number, number] => [-88 + d, d < 0 ? z : 1165 - z])) },
      { use: 'boats', rect: mkRect(54, 552, 94, 600), stroll: [[65, 557], [65, 573], [67.5, 587.5], [78.5, 587.5], [80, 573], [79.5, 557]] },
      { use: 'sand', rect: mkRect(108, 564, 136, 622), stroll: [[113.5, 556], [113.5, 586], [113.5, 616], [137.4, 616], [137.4, 586], [137.4, 556]] },
    ],
    // The spit, from the end of Shore Dr to its tip.
    wild: Float64Array.of(606, 556, 640, 588, 676, 628, 672, 690, 686, 740, 700, 800, 692, 850, 682, 880, 692, 925, 684, 960, 664, 995),
    mountainsFrom: (150 * Math.PI) / 180,
    islands: ISLANDS.map(({ name, sandy, shore }) => ({ name, sandy, pts: closedCurve(shore, 3) })),
  },
};

let plan: CityPlan | null = null;

/** The plan of the lakefront, drawn once. */
export function lakePlan(): CityPlan {
  return (plan ??= drawPlan(LAKEFRONT));
}
