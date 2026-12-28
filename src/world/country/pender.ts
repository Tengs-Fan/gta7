// Pender Street curls round a block of narrow shop-houses. The two arcades
// share a pedestrian courtyard. The southern portal spans the live road.
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import { frameAt, localX, localZ, toWorld } from '../frame';
import { addProp, type CityLayout, type Rect } from '../layout';

export const GATE = { x: -3286, z: 35, clearance: 6.55, main: 6.25, wing: 10.1 };
export const COURT = { x: -3270, z: 5, name: 'Pender Court' };

export interface Shop extends Rect {
  cn: string;
  en: string;
  floors: number;
  side: number;
  index: number;
}

// An address on the Inlet side faces south. On the inner bend it faces north.
export const PENDER_SHOPS: Shop[] = [];
function shop(x: number, w: number, front: number, depth: number, floors: number, cn: string, en: string): void {
  const back = front - depth;
  PENDER_SHOPS.push({
    minX: x, maxX: x + w, minZ: Math.min(front, back), maxZ: Math.max(front, back),
    side: Math.sign(depth), index: PENDER_SHOPS.length, floors, cn, en,
  });
}

shop(-3305, 11.8, 21.5, 17.2, 3, '朝陽餅家', 'SUNRISE BAKERY');
shop(-3293, 8.8, 21.5, 17, 5, '金星戲院', 'GOLD STAR CINEMA');
shop(-3284, 6.75, 21.5, 16.8, 4, '雅芳花店', 'ORCHID FLORIST');
shop(-3262.8, 10.8, 21.5, 17, 4, '海棠茶室', 'BEGONIA TEA');
shop(-3251.8, 11.8, 21.5, 17, 2, '廣記海味', 'KWONG KEE');
shop(-3304.8, 14, -11, -14.8, 4, '明月酒家', 'MOONRISE');
shop(-3290.5, 13.25, -11, -14.8, 3, '大同書局', 'COMMON GROUND');
shop(-3262.8, 11, -11, -14.9, 4, '順風旅社', 'FAIR WIND LODGE');
shop(-3251.4, 11.4, -11, -14.9, 3, '嘉禾藥房', 'HARVEST PHARMACY');
shop(-3296, 12.2, 47.5, -12.5, 3, '日新百貨', 'YAT SUN GOODS');
shop(-3283.5, 12.4, 47.5, -12.4, 4, '美都照相', 'METRO PHOTO');
shop(-3270.8, 13, 47.5, -12.25, 3, '龍舟會館', 'PADDLERS CLUB');

// The clubhouse faces north. Use the same local plan as the shop renderer,
// with the door at z = 0 and the far wall at negative z.
export const PADDLERS = PENDER_SHOPS[11]!;
export const CLUB_FRAME = frameAt(0, 0, (PADDLERS.minX + PADDLERS.maxX) / 2, PADDLERS.minZ, Math.PI);
export const CLUB_BACK = -11.2;
export const CLUB_TOP = 3.84;
export const CLUB_DOOR = 3.1;
const half = (PADDLERS.maxX - PADDLERS.minX) / 2;
export const CLUB_WALLS: Rect[] = [
  { minX: -half, minZ: PADDLERS.minZ - PADDLERS.maxZ, maxX: half, maxZ: CLUB_BACK },
  { minX: -half, minZ: CLUB_BACK, maxX: -6, maxZ: 0 },
  { minX: 6, minZ: CLUB_BACK, maxX: half, maxZ: 0 },
  { minX: -6, minZ: -0.47, maxX: -CLUB_DOOR, maxZ: -0.32 },
  { minX: CLUB_DOOR, minZ: -0.47, maxX: 6, maxZ: -0.32 },
];
export const RADIO_DESK = { minX: 0.38, minZ: -9.86, maxX: 4.95, maxZ: -8.81 };
export const DRAGON_X = -2;
export const CLUB_RECEIVER = toWorld(CLUB_FRAME, (RADIO_DESK.minX + RADIO_DESK.maxX) / 2, RADIO_DESK.maxZ);

export function insideClub(p: { x: number; y: number; z: number }): boolean {
  if (p.z < PADDLERS.minZ || p.z > PADDLERS.minZ - CLUB_BACK || p.y >= CLUB_TOP) return false;
  const z = localZ(CLUB_FRAME, p.x, p.z);
  return Math.abs(localX(CLUB_FRAME, p.x, p.z)) < (z > -0.47 ? CLUB_DOOR : 6);
}

export const PENDER_CAFE = [PENDER_SHOPS[0]!, PENDER_SHOPS[3]!].map(b => {
  const x = (b.minX + b.maxX) / 2, z = b.maxZ + 1.05;
  return {
    x, z, name: b.en,
    stand: { minX: x - 2.55, minZ: z + 0.62, maxX: x + 2.55, maxZ: z + 1.53 },
    canopy: { minX: x - 3.26, minZ: z - 1.05, maxX: x + 3.26, maxZ: z + 3.62 },
  };
});

export const COURT_ROOFS = [-6, 15.5].map(z => ({ minX: COURT.x - 7.35, maxX: COURT.x + 7.35, minZ: z - 3.6, maxZ: z + 3.6 }));
export const shopTop = (b: Shop) => 5.3 + b.floors * 3.12;

export function addPender(grid: StaticGrid) {
  for (const b of PENDER_SHOPS) {
    grid.addBox(b.minX, b.minZ, b.maxX, b.maxZ, b === PADDLERS ? CLUB_TOP : 0, shopTop(b), 'building');
  }
  for (const wall of CLUB_WALLS) grid.addPlanBox(CLUB_FRAME, wall, 0, CLUB_TOP, 'building');
  const solid = (minX: number, minZ: number, maxX: number, maxZ: number, h: number) =>
    grid.addPlanBox(CLUB_FRAME, { minX, minZ, maxX, maxZ }, CURB_H, h, 'wall');
  grid.addPlanBox(CLUB_FRAME, { minX: -CLUB_DOOR, minZ: -0.45, maxX: CLUB_DOOR, maxZ: 0 }, 3.25, CLUB_TOP, 'wall');
  solid(DRAGON_X - 0.94, -10.21, DRAGON_X + 0.94, -2.95, 1.32);
  solid(DRAGON_X - 0.56, -2.95, DRAGON_X + 0.56, -1.45, 2.06);
  solid(5.34, -7.66, 6, -2.68, 1.03);
  grid.addPlanBox(CLUB_FRAME, RADIO_DESK, CURB_H, 1.64, 'wall');
  for (const { stand: s, canopy: c } of PENDER_CAFE) {
    grid.addBox(s.minX, s.minZ, s.maxX, s.maxZ, CURB_H, 1.24, 'wall');
    grid.addBox(c.minX, c.minZ, c.maxX, c.maxZ, 3.3, 3.69, 'wall');
  }
  for (const s of COURT_ROOFS) grid.addBox(s.minX, s.minZ, s.maxX, s.maxZ, 5.02, 6, 'wall');
  const { x, z, main, wing, clearance } = GATE;
  for (const d of [-1, 1]) {
    grid.addCircle(x, z + d * main, 0.48, 0, 9.5, 'pillar');
    grid.addCircle(x, z + d * wing, 0.4, 0, 6.6, 'pillar');
    grid.addBox(x - 1.37, z + d * 8.4 - 2.55, x + 1.37, z + d * 8.4 + 2.55, 4.32, 6.9, 'wall');
  }
  grid.addBox(x - 1.83, z - 7.1, x + 1.83, z + 7.1, clearance, 10.6, 'wall');
}

export function layPender(layout: CityLayout) {
  const { x } = COURT;
  const walk = (...p: [number, number][]) => {
    for (let j = 1; j < p.length; j++) {
      const [ax, az] = p[j - 1]!, [bx, bz] = p[j]!;
      layout.country.walks.push({ ax, az, bx, bz, spawn: true });
    }
  };
  // Split the three existing sidewalk edges at the mouths of the arcade.
  for (const z of [-15.5, 27.5, 42.5]) {
    const edge = layout.country.walks.find(p => p.az === z && p.bz === z && (p.ax - x) * (p.bx - x) < 0)!;
    walk([x, z], [edge.bx, z]);
    edge.bx = x;
  }
  walk([x, 42.5], [x, 27.5], [x, 15.5], [x, -6], [x, -15.5]);
  // The promenade follows the inside of the wharf, clear of the bridge.
  const tangent = (z: number) => {
    const side = layout.country.walks.find(p => p.az === z && p.bz === z && Math.max(p.ax, p.bx) > x)!;
    return Math.max(side.ax, side.bx);
  };
  walk([tangent(42.5), 42.5], [-3236, 55], [-3224, 41], [-3205, 19], [-3208, -4], [-3229, -24], [tangent(-30.5), -30.5]);
  for (const [tx, z] of [[-3399, -48], [-3390, -52], [-3367, -50], [-3348, -48], [-3326, -42],
    [-3313, -38], [-3215, -18], [-3209, 2], [-3212, 31], [-3236, 47], [-3250, 57], [-3261, 65]]) {
    const tree = addProp(layout, 'tree', tx, z, z, 0.78 + 0.13 * Math.cos(tx));
    tree.maple = true;
  }
  for (const d of [-1, 1]) {
    addProp(layout, 'bench', x + d * 5, 6.05, -Math.PI * d / 2, 1);
    addProp(layout, 'bench', x + d * 5, 2.6, -Math.PI * d / 2, 1);
  }
}
