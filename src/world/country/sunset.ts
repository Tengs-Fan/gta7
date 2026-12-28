// The public shore continues around the end of the peninsula from Glass Inlet
// to the gate into Raven Head. Inland bends leave space for the landings.
import type { StaticGrid } from '../colliders';
import { frameAt } from '../frame';
import { CURB_H } from '../constants';
import { addProp, type CityLayout } from '../layout';
import { offsetLine, shoreCurve } from '../outline';

export const SOUNDING = { x: -3695, z: 122, radius: 3.4, yaw: -0.57, name: 'Sounding' };
const turns: [number, number][] = [
  [-3655.53, 257], [-3655.75, 249], [-3651.3, 236], [-3651.3, 180], [-3651.7, 169],
  [-3656, 159], [-3669, 155], [-3697, 150], [-3727, 136], [-3749, 110],
  [-3766, 101], [-3797, 94], [-3818, 83], [-3824.5, 69], [-3824.5, 10],
  [-3824.5, -66], [-3826.5, -95], [-3820, -112], [-3792, -127], [-3767, -139],
  [-3745, -131], [-3716, -100], [-3703, -69], [-3685, -42], [-3658, -20],
  [-3642, -16], [-3622, -16], [-3616, -7], [-3615.5, 8.5],
];
export const STRAND = Float64Array.from([...shoreCurve(turns.map(([x, z]) => [x, z, 'quay']), 3.6).pts, ...turns.at(-1)!]);
export const STRAND_FOOT = offsetLine(STRAND, -1.64);
export const STRAND_CYCLE = offsetLine(STRAND, 1.59);

// Each row is a chord across a lawn. The gaps are the paved shortcuts from the
// street, including the space on all sides of Sounding for a crowd to gather.
export const STRAND_TURF = [
  [[-3650, 127, 128], [-3654, 123, 145], [-3660, 119, 149], [-3674, 113, 148], [-3679, 110, 145], [-3683, 114, 138]],
  [[-3712, 100, 102], [-3717, 100, 132], [-3721, 99, 130], [-3730, 96, 124], [-3742, 89, 107], [-3751, 86, 101], [-3755, 89, 96]],
  [[-3762, 81, 93], [-3771, 73, 93], [-3782, 70, 91], [-3794, 70, 89], [-3799, 72, 86], [-3801, 77, 82]],
  [[-3807, 70, 80], [-3811, 70, 80], [-3816, 69, 75]],
  [[-3809, 17, 41], [-3810, 12, 45], [-3813, 10, 48], [-3817, 10, 46], [-3819, 13, 43]],
  [[-3809, -29, -18], [-3811, -35, -13], [-3817, -36, -10], [-3819, -32, -15]],
  [[-3809, -85, -63], [-3814, -96, -56], [-3818, -98, -55], [-3820, -92, -63]],
  [[-3814, -105, -103], [-3807, -112, -102], [-3784, -121, -116], [-3778, -126, -119], [-3775, -128, -124]],
  [[-3768, -132, -122], [-3762, -132, -122], [-3747, -123, -117], [-3743, -118, -117]],
  [[-3707, -53, -39], [-3701, -48, -35], [-3687, -31, -27], [-3684, -28, -27]],
  [[-3679, -23, -22], [-3665, -18, -11], [-3656, -13, -7], [-3646, -11, -5], [-3631, -10, -1], [-3626, -7, -1]],
] as const;

export const SHORE_TREES = [
  [-3660, 127], [-3669, 135], [-3670, 122], [-3678, 141], [-3718, 108], [-3724, 119],
  [-3731, 103], [-3744, 97], [-3771, 87], [-3785, 78], [-3794, 83], [-3812, 75],
  [-3815, 17], [-3814, 32], [-3813, 43], [-3815, -19], [-3814, -29],
  [-3816, -62], [-3814, -72], [-3818, -81], [-3816, -89], [-3805, -107], [-3783, -119],
  [-3760, -129], [-3753, -122], [-3702, -42], [-3698, -39], [-3657, -10], [-3635, -5],
] as const;

export function laySunset(layout: CityLayout) {
  const walk = (ax: number, az: number, bx: number, bz: number) =>
    layout.country.walks.push({ ax, az, bx, bz, spawn: true });
  const line = STRAND_FOOT;
  for (let i = 2; i < line.length; i += 2) walk(line[i - 2]!, line[i - 1]!, line[i]!, line[i + 1]!);
  function branch(x: number, z: number, ...via: [number, number][]) {
    let best = Infinity, hit = 0;
    for (let i = 0; i < line.length; i += 2) {
      const d = (x - line[i]!) ** 2 + (z - line[i + 1]!) ** 2;
      if (d < best) { best = d; hit = i; }
    }
    let ax = line[hit]!, az = line[hit + 1]!;
    for (const [bx, bz] of via) {
      walk(ax, az, bx, bz);
      ax = bx; az = bz;
    }
  }
  branch(-3657, 257, [-3621, 251], [-3615.5, 256]);
  branch(-3705, 148, [-3704, 130], [-3713.5, 95.5]);
  branch(-3759, 103, [-3759, 86], [-3790.5, 63.5]);
  branch(-3826, 63, [-3805.5, 63.5]);
  branch(-3826, -44, [-3831, -44]);
  branch(-3826, -51, [-3805.5, -51.5]);
  branch(-3704, -72, [-3712.5, -52], [-3712.5, -29.5]);
  branch(-3617, 8, [-3615.5, 8.5]);
}

export function addSunsetProps(layout: CityLayout) {
  SHORE_TREES.forEach(([x, z], i) => {
    const p = addProp(layout, i % 4 === 0 ? 'tree' : 'pine', x, z, 0.84 * i, 0.93 + 0.19 * Math.sin(i));
    if (p.kind === 'tree') p.maple = true;
  });
  for (const [x, z, rot] of [
    [-3663, 151, 0], [-3689, 143, 0], [-3711, 138, -0.6], [-3733, 113, -0.8],
    [-3766, 96, 0], [-3783, 92, 0], [-3803, 84, -0.5], [-3819, 7, -1.57],
    [-3819, -58, -1.57], [-3813, -102, -2], [-3767, -117, Math.PI], [-3643, -11, Math.PI],
  ] as const) addProp(layout, 'bench', x, z, rot, 1);
  for (const [x, z] of [
    [-3667, 160], [-3693, 156], [-3719, 145], [-3742, 125], [-3755, 112], [-3777, 104],
    [-3807, 96], [-3820, 73], [-3820, 51], [-3820, 25], [-3820, 2], [-3820, -24],
    [-3820, -53], [-3820, -78], [-3821, -101], [-3801, -117], [-3781, -127],
    [-3754, -130], [-3730, -123], [-3709, -99], [-3693, -62], [-3679, -43], [-3655, -24], [-3631, -21],
  ] as const) addProp(layout, 'lamp', x, z, Math.atan2(-3730 - x, -z), 1);
}

export function addSounding(grid: StaticGrid) {
  const { x, z, radius } = SOUNDING;
  grid.addCircle(x, z, radius, CURB_H, CURB_H + 0.62, 'wall');
  grid.addCircle(x, z, 1.62, CURB_H, 6.6, 'pillar');
  grid.addPlanBox(frameAt(0, 0, x, z, SOUNDING.yaw), { minX: -11, maxX: 11, minZ: -1.4, maxZ: 1.4 }, 6.5, 10.1, 'wall');
}
