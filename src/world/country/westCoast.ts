// Southbank, clockwise from the head of the inlet to the ferry landing.
// The ground, stone coping, high water mark and both charts use this survey.
import { shoreCurve, type Shore } from '../outline';
import { YARD_LINE } from './inletRoads';

const shore: Shore[] = [
  // Gantry slips. Keep the narrows open all the way out to the Crown.
  [YARD_LINE.east, YARD_LINE.z, 'quay', 'cut'], [-3150, 579, 'quay', 'cut'],
  [-3120, 598, 'quay', 'cut'], [-3120, 638, 'quay', 'cut'], [-3126, 650, 'quay', 'cut'],
  [-3126, 680, 'quay', 'cut'], [-3010, 680, 'quay', 'cut'], [-3010, 715, 'quay', 'cut'],
  [-2968, 715, 'quay', 'cut'], [-2968, 680, 'rock', 'cut'], [-2925, 678, 'rock'],
  [-2885, 695, 'rock'], [-2840, 682, 'rock'], [-2800, 698, 'quay', 'cut'],
  // Breaker Point. Two loading fingers on the leeward face of the headland.
  [-2780, 715, 'quay', 'cut'], [-2780, 767, 'quay', 'cut'], [-2820, 767, 'quay', 'cut'],
  [-2820, 790, 'quay', 'cut'], [-2777, 790, 'quay', 'cut'], [-2777, 806, 'quay', 'cut'],
  [-2820, 806, 'quay', 'cut'], [-2820, 830, 'quay', 'cut'], [-2781, 830, 'quay', 'cut'],
  [-2781, 848, 'quay', 'cut'], [-2820, 848, 'quay', 'cut'], [-2820, 866, 'quay', 'cut'],
  [-2788, 886, 'quay', 'cut'], [-2788, 963, 'rock', 'cut'], [-2824, 1030, 'rock'],
  [-2884, 1037, 'rock'], [-2965, 1047, 'rock'], [-3056, 1075, 'quay'],
  [-3133, 1058, 'quay'], [-3196, 1068, 'rock'],
  // The two south-facing neighbourhoods wrap around a sheltered cove.
  [-3244, 1055, 'rock'], [-3254, 1022, 'rock'], [-3258, 992, 'rock'], [-3287, 966, 'rock'],
  [-3333, 954, 'rock'], [-3370, 970, 'rock'], [-3398, 1014, 'rock'], [-3402, 1050, 'quay'],
  [-3421, 1074, 'quay', 'cut'], [-3517, 1074, 'quay', 'cut'], [-3565, 1059, 'rock'],
  // Alder Beach and the baths. The rescue stations follow the sand on the seaward side.
  [-3607, 1062, 'rock'], [-3658, 1075, 'rock'], [-3717, 1053, 'rock'], [-3744, 1006, 'rock'],
  [-3738, 967, 'rock'], [-3721, 927, 'rock'], [-3730, 884, 'rock'], [-3745, 847, 'rock'],
  [-3732, 785, 'rock'], [-3739, 745, 'quay'], [-3733, 701, 'quay', 'cut'],
  [-3698, 685, 'quay', 'cut'], [-3650, 685, 'quay', 'cut'], [-3624, 676, 'quay', 'cut'],
  [-3624, 660, 'quay', 'cut'], [-3636, 650, 'quay', 'cut'], [-3636, 617, 'quay', 'cut'],
  [-3627, 606, 'quay', 'cut'], [-3627, 578, 'rock'], [YARD_LINE.west, YARD_LINE.z, 'quay', 'cut'],
];
const coast = shoreCurve(shore, 6);
export const WEST_EDGE = Float64Array.from([...coast.pts, YARD_LINE.west, YARD_LINE.z]);
export const WEST_BANK = coast.edge;

// A real saltwater pool cut through both ground layers. Swimmers use normal sea-level physics.
export const ALDER_POOL = { minX: -3718, minZ: 710, maxX: -3643, maxZ: 735 };
const { minX: x0, minZ: z0, maxX: x1, maxZ: z1 } = ALDER_POOL;
export const POOL_LANE = 2.9;
export const POOL_LANES = Array.from({ length: 6 }, (_, i) => z0 + (i + 0.5) * POOL_LANE);
export const POOL_RING = Float64Array.of(x0, z0, x1, z0, x1, z1, x0, z1);
