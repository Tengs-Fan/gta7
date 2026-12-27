// Leaf survey shared by the two banks. Keep the crossing positions out of the layout import cycle.
import { Centreline } from './centreline';
import type { CountryRoad } from './index';

// The two waterfront surveys meet here. Only the two endpoints touch water.
export const YARD_LINE = { west: -3630, east: -3310, z: 550 } as const;

// Keep the long approaches to the signals on the axes, even where the road sweeps
// around the two ends. The two bends on Foundry Crescent take it out to the bay.
const west = -Math.PI / 2;
const south = new Centreline(-3308, 216, 0).to(-3308, 406);
const crescent = new Centreline(-3308, 406, west).to(-3428, 406).to(-3564, 406)
  .to(-3599, 406).arc(45, 180, 18).to(-3564, 496)
  .to(-3536, 496).arc(136, -18, 2).arc(136, 18, 2);
export const farZ = crescent.pts.at(-1)!;
crescent.to(-3428, farZ).to(-3282, farZ).arc((farZ - 406) / 2, 180, 18).to(-3308, 406);
const spoke = new Centreline(-3428, 406, 0).to(-3428, farZ);
const kiln = new Centreline(-3564, 406, 0).to(-3564, 496);
export const INLET_JUNCTIONS = [
  ...[south, spoke, kiln].map(r => ({ x: r.pts[0]!, z: 406, north: r === south })),
  { x: -3428, z: farZ, north: true }, { x: -3564, z: 496, north: true },
];

const road = (name: string, { pts, radii }: Centreline): CountryRoad =>
  ({ name, pts, radii, kind: 'country', lanes: 1, width: 10, priority: 1 });
export const INLET_ROADS = [
  road('Fir St', south), road('Foundry Crescent', crescent), road('Keel St', spoke), road('Kiln Lane', kiln),
];
