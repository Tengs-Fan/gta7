// Southbank's edge against the sea. Both surveys meet on the old quay line.
// This geometry is also needed by the tidal shelf before any streets are built.
import { shoreCurve, type Shore } from '../outline';
import { YARD_LINE } from './inletRoads';

const shore: Shore[] = [
  [YARD_LINE.east, YARD_LINE.z, 'quay', 'cut'], [-3310, 582, 'quay', 'cut'], [-3326, 594, 'quay', 'cut'],
  [-3326, 614, 'quay', 'cut'], [-3303, 625, 'quay', 'cut'], [-3303, 663, 'quay', 'cut'],
  [-3316, 675, 'rock'], [-3314, 699, 'rock'],
  [-3303, 711, 'quay'], [-3281, 716, 'quay', 'cut'], [-3204, 716, 'quay', 'cut'],
  [-3190, 734, 'quay', 'cut'], [-3166, 734, 'quay', 'cut'], [-3152, 726, 'rock'],
  [-3088, 713, 'rock'], [-3046, 729, 'rock'], [-3027, 773, 'rock'], [-3038, 811, 'rock'],
  [-3026, 848, 'quay', 'cut'], [-3026, 920, 'quay', 'cut'], [-3040, 952, 'rock'],
  [-3033, 994, 'rock'], [-3049, 1043, 'rock'], [-3090, 1064, 'rock'], [-3140, 1060, 'rock'],
  [-3176, 1045, 'quay'], [-3216, 1064, 'quay'], [-3319, 1071, 'quay', 'cut'],
  [-3339, 1061, 'quay', 'cut'], [-3393, 1061, 'quay', 'cut'], [-3421, 1074, 'quay', 'cut'],
  [-3517, 1074, 'quay', 'cut'], [-3565, 1059, 'rock'], [-3607, 1062, 'rock'],
  [-3658, 1075, 'rock'], [-3717, 1053, 'rock'], [-3744, 1006, 'rock'], [-3738, 967, 'rock'],
  [-3721, 927, 'rock'], [-3730, 884, 'rock'], [-3745, 847, 'rock'], [-3732, 785, 'rock'],
  [-3705, 747, 'rock'], [-3665, 735, 'rock'], [-3630, 718, 'quay', 'cut'],
  [-3624, 686, 'quay', 'cut'], [-3624, 660, 'quay', 'cut'], [-3636, 650, 'quay', 'cut'],
  [-3636, 617, 'quay', 'cut'], [-3627, 606, 'quay', 'cut'], [-3627, 578, 'rock'],
  [YARD_LINE.west, YARD_LINE.z, 'quay', 'cut'],
];
const coast = shoreCurve(shore, 6);
// The polygon closes across the yard. The sea wall and foam stop at its ends.
export const WEST_EDGE = Float64Array.from([...coast.pts, YARD_LINE.west, YARD_LINE.z]);
export const WEST_BANK = coast.edge;
