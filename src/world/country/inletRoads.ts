// The roads on either side of Glass Inlet share their terminal junctions
// with the downtown and Southbank surveys. Keep this file free of layout data.
import { shoreCurve } from '../outline';
import { Centreline } from './centreline';
import { sweep } from './blockFaces';
import type { CountryRoad } from './index';

export const YARD_LINE = { west: -3630, east: -3150, z: 550 } as const;
export const GULL_X = -3608;
export const ORCA_X = -3408;
export const CREEK_X = [GULL_X, ORCA_X] as const;

export const CREEK_BRIDGE = 'Glass Inlet';
export const CREEK_NORTH = 256;
export const CREEK_SOUTH = 396;
export const CREEK_CHANNEL = { minZ: 288, maxZ: 364 };

const east = Math.PI / 2;
const gull = new Centreline(GULL_X, 216, 0).to(GULL_X, 406);
const orca = new Centreline(ORCA_X, 216, 0).to(ORCA_X, 406);
// Fir follows the water round the creek head. Expo sweeps behind the
// globe to the Soundline landing on the other side of the point.
const turn = 180 * Math.atan2(3, 4) / Math.PI;
const fir = new Centreline(-3308, 216, 0).to(-3308, 258)
  .arc(40, turn, 3).arc(40, -turn * 2, 6).arc(40, turn, 3)
  .to(-3308, 406).to(-3308, 496);
const expo = new Centreline(-3308, 216, east).to(-3222, 216).arc(44, -90, 7).to(-3178, 290);
sweep(expo, [-3178, 290], [-3220, 406], false, 22);

const foundry = new Centreline(GULL_X, 406, east).to(-3564, 406).to(ORCA_X, 406).to(-3308, 406).to(-3220, 406);
const dock = new Centreline(GULL_X, 406, 0).to(GULL_X, 468).arc(28, 90, 6)
  .to(-3564, 496).to(-3536, 496).arc(136, -18, 2).arc(136, 18, 2);
export const farZ = dock.pts.at(-1)!;
dock.to(-3428, farZ);
sweep(dock, [-3428, farZ], [-3308, 496], true);
dock.to(-3220, 496);
const kiln = new Centreline(-3564, 406, 0).to(-3564, 496);
const keel = new Centreline(ORCA_X, 406, 0);
sweep(keel, [ORCA_X, 406], [-3428, farZ], false, 22);
const cambie = new Centreline(-3220, 406, 0).to(-3220, 496);

const road = (name: string, { pts, radii }: Centreline): CountryRoad =>
  ({ name, pts, radii, kind: 'country', lanes: 1, width: 10, priority: 1 });
export const INLET_ROADS = [
  road('Gull Bridge', gull), road('Orca Bridge', orca), road('Fir St', fir), road('Expo Blvd', expo),
  road('Foundry Way', foundry), road('Dockside Dr', dock),
  road('Kiln Lane', kiln), road('Keel St', keel), road('Cambie Ave', cambie),
];

export const INLET_JUNCTIONS = [
  ...[GULL_X, -3564, ORCA_X, -3308, -3220].map(x => ({ x, z: 406, southern: false })),
  { x: -3564, z: 496, southern: true }, { x: -3428, z: farZ, southern: true },
  { x: -3308, z: 496, southern: false }, { x: -3220, z: 496, southern: true },
];

// Split at the signal boxes so the same tangents define the ground, kerbs
// and walk graph. Only the lanes continue into the adjacent surveys here.
export const INLET_SECTIONS: Float64Array[] = [];
for (const { pts } of INLET_ROADS) {
  let start = 0;
  for (let i = 2; i < pts.length; i += 2) {
    if (!INLET_JUNCTIONS.some(p => p.x === pts[i] && p.z === pts[i + 1])) continue;
    const path = Float64Array.from(pts.slice(start, i + 2));
    if (path[1] === 216) {
      if (path[3] === 216) path[0] = -3268;
      else path[1] = CREEK_NORTH;
    }
    INLET_SECTIONS.push(path);
    start = i;
  }
}
export const YARD_APPROACHES = INLET_JUNCTIONS.filter(j => j.southern)
  .map(({ x, z }) => Float64Array.of(x, z, x, YARD_LINE.z));

// Ride from the Sunset seawall around the inlet, under both ends of both
// bridges and around the market to Southbank. Keep the straight line across
// Glass Gap clear at both the ramp and the landing.
function cycleway(controls: [number, number][], finish?: Centreline): Float64Array {
  if (finish) controls.push([finish.pts[0]!, finish.pts[1]!]);
  const line = shoreCurve(controls.map(([x, z]) => [x, z, 'quay']), 1.25);
  return Float64Array.from([...line.pts, ...(finish?.pts ?? controls.at(-1)!)]);
}
// The last chord aligns with the cycle stripe on Southbank's shared strip.
const yardTurn = new Centreline(-3580.866, 537.594, east).arc(5, -180, 19);
export const INLET_CYCLE = [
  cycleway([
    [-3653.945, 256.868], [-3653.861, 257.868], [-3653.5, 260], [-3650, 265], [-3639, 274], [-3620, 291], [-3608, 293], [-3597, 291],
    [-3585, 281], [-3563, 271], [-3544, 275], [-3533, 287], [-3526, 292], [-3518, 286], [-3518, 256],
  ]),
  cycleway([
    [-3498, 257], [-3498, 278], [-3495, 287], [-3487, 290], [-3466, 272], [-3454, 267], [-3443, 268],
    [-3432, 277], [-3421, 290], [-3408, 293], [-3396, 290], [-3378, 272], [-3358, 264], [-3342, 259],
    [-3322, 266], [-3308, 282], [-3302.6, 300], [-3306.9, 322], [-3320.5, 340], [-3341, 353],
    [-3350, 355], [-3388, 355.4], [-3408, 356], [-3423, 355], [-3467, 355], [-3482, 351.5], [-3498, 348],
  ]),
  cycleway([
    [-3518, 348], [-3526, 350], [-3542, 358], [-3560, 358], [-3583, 357], [-3595, 358],
    [-3608, 358], [-3622, 358], [-3646, 347], [-3658, 343], [-3681, 343], [-3692, 347],
    [-3709, 357], [-3713, 364], [-3713, 382], [-3710, 392], [-3703, 412], [-3701, 421],
    [-3695, 425], [-3689, 425.2], [-3643, 425.2], [-3635, 425], [-3625, 430], [-3624, 445],
    [-3635, 454], [-3656, 461], [-3671, 465], [-3687, 473], [-3692, 484], [-3685, 496],
    [-3660, 508], [-3642, 514], [-3621, 528], [-3604, 537.7], [-3592, 538.5],
  ], yardTurn),
];
