// The old shop lots are narrow and deep. Larger lots bought in pairs carry
// the new towers. Keep the alleys continuous from one kerb to the other.
import { Rng } from '../../core/rng';
import { localX, localZ, planRect, type Frame, type PlanRect } from '../frame';
import type { StaticGrid } from '../colliders';
import { addProp, mkRect, type CityLayout, type Rect, type Side } from '../layout';
import { lineLength, pointsOn } from '../outline';
import { WEST_BLOCKS, SOUTH_APRON, type WestParcel } from './southParcels';
import { WEST_PARKING, WEST_SIDES, westRoadDistance } from './westCity';
import { addSouthPlaces, addSouthSeats } from './southPlaces';
import { addPlazaColliders, addPlazaProps } from './westPlaza';

export type WestStyle = 'masonry' | 'cedar' | 'apartment' | 'loft' | 'office' | 'condo';
export interface WestRoof extends Rect {
  /** Height in metres above sea-level datum, including all floors below. */
  h: number;
}
export interface WestBuilding extends WestRoof {
  id: number;
  frame: Frame;
  block: number;
  style: WestStyle;
  front: Side;
  corner?: Side;
  /** Roofs above the main block, in ascending order. */
  tiers: WestRoof[];
  /** Building name on the street-level canopy of a tower. */
  name?: string;
}
export const WEST_BUILDINGS: WestBuilding[] = [];
export const WEST_ALLEYS: PlanRect[] = [];

/** Address lots by street frontage. Adding a row elsewhere must never move a shop or a mailbox. */
export function westFrontage(name: WestParcel, face: Side) {
  return WEST_BUILDINGS.filter(b => WEST_BLOCKS[b.block]!.name === name && b.front === face);
}

// The residential shore stays low. The landmark crowns frame the clock along Cordage.
// A second, lower cluster climbs the diagonal to Kingsway.
type Tower = [lot: WestParcel, corner: 'NW' | 'NE' | 'SE' | 'SW', height: number, style: 'office' | 'condo', name: string];
const skyline: Tower[] = [
  ['surf', 'SE', 47, 'condo', 'BIRCH'],
  ['foreshore', 'NE', 56, 'condo', 'STILLWATER'],
  ['gallery', 'SE', 112, 'office', 'CROSSCUT'],
  ['gallery', 'NW', 67, 'condo', 'LANTERN'],
  ['cypress', 'NE', 61, 'condo', 'ALDER COURT'],
  ['forge', 'NE', 64, 'condo', 'OSPREY'],
  ['civic', 'NW', 86, 'condo', 'CYPRESS'],
  ['mural', 'NE', 118, 'condo', 'PENDULUM'],
  ['wren', 'SW', 153, 'office', 'WREN'],
  ['sounder', 'NW', 94, 'condo', 'SIENNA'],
  ['sounder', 'SE', 179, 'office', 'SOUNDER'],
  ['pacific', 'NW', 138, 'office', 'SOUTH PACIFIC'],
  ['pacific', 'SE', 107, 'condo', 'DIVIDE'],
  ['civic', 'SE', 88, 'office', 'RELAY'],
  ['breaker', 'NE', 52, 'condo', 'THE TANNERY'],
  ['foreshore', 'SW', 48, 'condo', 'FORESHORE'],
  ['seaward', 'NE', 80, 'condo', 'SEAWARD'],
  ['iron', 'SW', 92, 'condo', 'MOONRISE'],
  ['kingsway', 'NW', 102, 'office', 'MERIDIAN'],
  ['farrier', 'SE', 54, 'condo', 'SPINDRIFT'],
  ['howe', 'SW', 83, 'condo', 'RIPTIDE'],
  ['howe', 'NE', 55, 'condo', 'PIPER'],
  ['press', 'SE', 48, 'condo', 'THE LANDING'],
  ['studios', 'SW', 71, 'office', 'RIVETER'],
];

function stepped(r: Rect, h: number, offset: number, side: Side, extra: number): WestRoof {
  return {
    minX: r.minX + offset + (side === 'W' ? extra : 0), maxX: r.maxX - offset - (side === 'E' ? extra : 0),
    minZ: r.minZ + offset + (side === 'N' ? extra : 0), maxZ: r.maxZ - offset - (side === 'S' ? extra : 0), h,
  };
}

function terrace(b: WestBuilding, peak: number): void {
  const office = b.style === 'office';
  const setback = peak > 120 ? 27 : peak > 80 ? 17 : 10;
  const shaft = stepped(b, peak - setback, office ? 1.3 : 1.7, b.front, 0.85);
  // The last setback leaves the machinery house under a canopy or
  // louvre screen. The three tallest tops have larger outdoor decks.
  const crown = b.name === 'SOUNDER' ? 19 : b.name === 'WREN' ? 15 : b.name === 'SOUTH PACIFIC' ? 11 : 5;
  const cap = stepped(shaft, peak - crown, 0.38, b.corner!, office ? 3.2 : 2.1);
  const plant = stepped(cap, peak, crown > 5 ? 3 : 0.64, b.front, crown > 5 ? 1.3 : 2.6);
  b.tiers.push(shaft, cap, plant);
}

for (const { build: r, id: block, name, frame, alongX, profile, seed } of WEST_BLOCKS) {
  const rng = new Rng(33241 + seed * 173);
  const begin = alongX ? r.minX : r.minZ;
  const end = alongX ? r.maxX : r.maxZ;
  const low = alongX ? r.minZ : r.minX;
  const high = alongX ? r.maxZ : r.maxX;
  const mid = (low + high) / 2 + rng.range(-0.8, 0.8);
  const alley = rng.range(3, 4);
  const rect = (a: number, b: number, u: number, v: number) => alongX ? mkRect(a, u, b, v) : mkRect(u, a, v, b);
  WEST_ALLEYS.push(planRect(frame, rect(begin, end, mid - alley, mid + alley)));
  for (const near of [true, false]) {
    const front: Side = alongX ? near ? 'N' : 'S' : near ? 'W' : 'E';
    const first: Side = alongX ? 'W' : 'N', last: Side = alongX ? 'E' : 'S';
    const tall = (side: Side) => skyline.find(([id, at]) => id === name && at.includes(front) && at.includes(side));
    const start = tall(first), finish = tall(last);
    const span = end - begin;
    // Whole floors of a converted mill share one loading bay. On the old shopping streets
    // the same length of pavement has many more small shop fronts.
    const pitch = profile === 'mill' ? rng.range(19, 23) : profile === 'quay' ? rng.range(15, 19) : rng.range(12.4, 15);
    const count = Math.max(3, Math.round((span - (start || finish ? 8 : 0)) / pitch));
    const gap = span > 60 && rng.chance(0.55) ? rng.range(3.4, 5.1) : 0;
    const at = rng.int(1, count - 1);
    const highRise = start || finish ? Math.min(rng.range(20.5, 24.8), span - gap - (count - 1) * 10.8) : 0;
    const weights = Array.from({ length: count }, (_, i) => (i === 0 && start || i === count - 1 && finish) ? 0 : rng.range(0.8, 1.25));
    const unit = (span - gap - highRise) / weights.reduce((a, b) => a + b);
    let u = begin;
    for (let i = 0; i < count; i++) {
      if (at === i) u += gap;
      const v = i === count - 1 ? end : u + (weights[i]! * unit || highRise);
      const corner = i === 0 ? first : i === count - 1 ? last : undefined;
      const tower = corner && tall(corner);
      const back = mid + (near ? -1 : 1) * (alley + rng.range(0, 1.4));
      const setback = tower ? 0 : rng.pick([0, 0, 0.4, 0.75, 1.5]);
      const box = near ? rect(u, v, low + setback, back) : rect(u, v, back, high - setback);
      const style: WestStyle = tower?.[3] ?? (profile === 'beach'
        ? rng.pick(['cedar', 'cedar', 'apartment', 'masonry'] as const)
        : profile === 'mill' || profile === 'quay'
          ? rng.pick(['loft', 'loft', 'masonry', 'apartment'] as const)
          : rng.pick(['cedar', 'masonry', 'masonry', 'apartment', 'apartment'] as const));
      const floors = tower ? rng.int(2, 4) : style === 'cedar' ? rng.int(2, 3)
        : profile === 'beach' || profile === 'mill' ? rng.int(2, 4) : style === 'apartment' ? rng.int(4, 8) : rng.int(2, 5);
      const b: WestBuilding = { ...box, id: WEST_BUILDINGS.length, block, frame, style, front, corner, name: tower?.[4],
        h: 4.8 + floors * (style === 'loft' ? 3.9 : 3.22), tiers: [] };
      if (tower) terrace(b, tower[2]);
      else if (style === 'apartment' && (corner || floors > 5)) b.tiers.push(stepped(b, b.h + 6.44, 0.84, front, 2.1));
      WEST_BUILDINGS.push(b);
      u = v;
    }
  }
}

interface StreetTree { x: number; z: number; size: number }
export const WEST_STREET_TREES: StreetTree[] = [];
const lights: Array<{ x: number; z: number; heading: number }> = [];
const furniture: Array<{ x: number; z: number; kind: 'bin' | 'hydrant' }> = [];
// Lamps and smaller street trees alternate on the road side of each walk.
// Leave both ends of the mill court and the service lanes open to vehicles.
const shade = new Rng(629757);
for (const { path } of WEST_SIDES) {
  const length = lineLength(path);
  const at = pointsOn(path);
  const count = Math.max(2, Math.round((length - 16) / 13) + 1);
  for (let i = 0; i < count; i++) {
    const { x, z, dx, dz } = at(8 + (length - 16) * i / (count - 1));
    const px = x + dz * 1.42, pz = z - dx * 1.42;
    if (pz < 550 || westRoadDistance(px, pz) < 5.8) continue;
    if (pz < 700 && Math.abs(px + 3496) < 9) continue;
    // Cars can approach the forecourt both from Cambie and from Cordage.
    if (px >= SOUTH_APRON.minX - 6 && px <= SOUTH_APRON.maxX + 1 && pz >= SOUTH_APRON.minZ && pz <= SOUTH_APRON.maxZ + 10) continue;
    if (WEST_ALLEYS.some(a => {
      const east = a.maxX - a.minX > a.maxZ - a.minZ;
      const u = east ? 20 : 1.2, v = east ? 1.2 : 20;
      const x = localX(a.frame, px, pz), z = localZ(a.frame, px, pz);
      return x > a.minX - u && x < a.maxX + u && z > a.minZ - v && z < a.maxZ + v;
    })) continue;
    // Frame the view of the market clock from the wharf. Its centreline
    // is also the foot traffic cut through both rows of trees.
    if (px === -3496 && pz < 765) {
      for (const x of [-3503, -3489]) lights.push({ x, z: pz, heading: Math.atan2(-dz, dx) });
    } else if (i % 2 === 0) lights.push({ x: px, z: pz, heading: Math.atan2(-dz, dx) });
    else if (shade.chance(0.72)) WEST_STREET_TREES.push({ x: px, z: pz, size: shade.range(0.64, 0.91) });
    // Give bins and hydrants a little more setback than narrow lamp poles.
    // A bin on the outside of Wren's kerb blocks the market’s southern approach.
    else furniture.push({ x: x + dz * 1.12, z: z - dx * 1.12, kind: shade.pick(['bin', 'hydrant']) });
  }
}

export function addWestProps(layout: CityLayout): void {
  // Traffic picks parked vehicles by bay index. Append once, after the city's original bays.
  layout.parking.push(...WEST_PARKING);
  addPlazaProps(layout);
  addSouthSeats(layout);
  for (const t of WEST_STREET_TREES) addProp(layout, 'tree', t.x, t.z, t.x * 3, t.size);
  for (const p of lights) addProp(layout, 'lamp', p.x, p.z, p.heading, 1);
  for (const p of furniture) addProp(layout, p.kind, p.x, p.z, 0, 1);
}

export function addWestBuildings(grid: StaticGrid): void {
  addPlazaColliders(grid);
  addSouthPlaces(grid);
  for (const b of WEST_BUILDINGS) {
    grid.addPlanBox(b.frame, b, 0, b.h, 'building');
    let y = b.h;
    for (const t of b.tiers) {
      grid.addPlanBox(b.frame, t, y, t.h, 'building');
      y = t.h;
    }
  }
}
