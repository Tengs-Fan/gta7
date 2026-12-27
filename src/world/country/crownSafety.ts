// Pacific Way. Stations run east from the Narrows, side +1 is the
// eastbound shoulder. Leave breaks in the steel at the forest paths.
import type { StaticGrid } from '../colliders';
import { frameAt, toWorld } from '../frame';
import { mkRect } from '../layout';
import { crownGround } from './crown';
import { CROWN_HALF, CROWN_LENGTH, crownPoint, OPAL_LOOKOUT, OPAL_STATION, opalApron } from './crownRoute';
import { addFallsSigns, lakeSigns } from './fallsSigns';
import { bridgeLevel, bridgeSpot, FALLS_FRAME, FALLS_HALF, FALLS_SPAN } from './fallsWalk';
import { addScopeColliders } from './kestrelTrail';
import { OPAL_SCOPE } from './opalScope';
import {
  addRoadsideColliders, guardrails, SIGN_SIZES, type RoadPost, type Roadside, type RoadSign, type RoadSpans, type Side, type SignFace,
} from './mountainSafety';

const OFFSET = CROWN_HALF + 1.2;
const spans: RoadSpans = [
  [-1, 205, 267], [-1, 489, 560], [-1, 665, 794], [-1, 875, 1075],
  [1, 308, 427], [1, 441, 575], [1, 677, 747], [1, 763, 806],
];

function shoulder(s: number, offset: number): RoadPost {
  const p = crownPoint(s, offset);
  p.y = crownGround(p.x, p.z);
  return p;
}

function delineators(boards: RoadSign[]): RoadPost[] {
  const posts: RoadPost[] = [];
  for (const side of [-1, 1] as const) for (let s = 15; s < CROWN_LENGTH - 67; s += 25) {
    if (spans.some(([bank, a, b]) => side === bank && s >= a - 5 && s <= b + 5)) continue;
    if (side < 0 && opalApron(s) > 0) continue;
    // The westbound shoulder crosses the Highline Trail at station
    // 287.5. Set the nearest reflector beyond the turnout, off the gravel.
    const p = shoulder(side < 0 && s === 290 ? 295 : s, side * OFFSET);
    if (!boards.some(b => (b.frame.x - p.x) ** 2 + (b.frame.z - p.z) ** 2 < 3 ** 2)) posts.push(p);
  }
  return posts;
}

const { frame: deck, rect, y: floor } = OPAL_LOOKOUT;
export const OPAL_RAIL = 1.07;
export const OPAL_POST = 0.142;

function signs(): RoadSign[] {
  const signs: RoadSign[] = [];
  function board(s: number, dir: Side, face: SignFace): void {
    const p = shoulder(s, dir * (SIGN_SIZES[face].width > 2 ? 7.4 : 6.78));
    const eye = crownPoint(s - dir * 30, dir * 2.25);
    const heading = Math.atan2(eye.x - p.x, eye.z - p.z);
    signs.push({ face, frame: frameAt(0, 0, p.x, p.z, heading), y: p.y });
  }
  board(42, 1, 'crown');
  board(1152, -1, 'crown');
  board(488, 1, 'opalLeft');
  board(737, -1, 'opalRight');
  board(546, -1, 'grade13');
  board(671, 1, 'grade13');

  function bend(side: Side, stations: number[]): void {
    for (const s of stations) {
      const p = shoulder(s, side * 6.98);
      signs.push({
        face: side < 0 ? 'right' : 'left', back: side < 0 ? 'left' : 'right',
        frame: frameAt(0, 0, p.x, p.z, p.heading + Math.PI), y: p.y,
      });
    }
  }
  bend(1, [116, 132, 148, 164, 180, 196]);
  bend(-1, [313, 331, 349, 367, 385, 403, 421]);
  bend(-1, [497, 515, 533]);
  bend(1, [763, 781, 799, 817, 835, 853]);
  bend(1, [922, 940, 958, 976, 994, 1012]);

  // Read the guide looking across the lake.
  const p = toWorld(deck, 0, rect.maxZ - 0.49);
  signs.push({ face: 'opal', frame: frameAt(0, 0, p.x, p.z, deck.rot + Math.PI), y: floor });
  return signs;
}

export function crownRoadside(): Roadside {
  const benches = [-3.45, 3.45].map(x => {
    const p = toWorld(deck, x, -1.1);
    return { frame: frameAt(0, 0, p.x, p.z, deck.rot), y: floor };
  });
  const bumpers = [-10.7, -7.85, -5, -2.15, 2.15, 5, 7.85, 10.7].map(ds => {
    const p = shoulder(OPAL_STATION + ds, -16.5);
    return { frame: frameAt(0, 0, p.x, p.z, p.heading + Math.PI / 2), y: p.y };
  });
  const boards = signs();
  return {
    rails: guardrails(spans, OFFSET, shoulder), delineators: delineators(boards), signs: boards,
    benches, bumpers, foot: (face, x, z) => face === 'opal' ? floor : crownGround(x, z),
  };
}

export function addCrownSafetyColliders(grid: StaticGrid, road = crownRoadside()): void {
  addRoadsideColliders(grid, road);
  addScopeColliders(grid, OPAL_SCOPE);
  addFallsCrossing(grid);
  addFallsSigns(grid);
  addFallsSigns(grid, lakeSigns());
  // The rock-filled crib is flush with the graded shoulder at the back.
  grid.addPlanBox(deck, rect, floor - 11, floor - 0.03, 'wall');
  const { minX, maxX, minZ, maxZ } = rect;
  for (const x of [minX, maxX - OPAL_POST]) {
    grid.addPlanBox(deck, mkRect(x, minZ, x + OPAL_POST, maxZ), floor, floor + OPAL_RAIL, 'wall');
  }
  grid.addPlanBox(deck, mkRect(minX, maxZ - OPAL_POST, maxX, maxZ), floor, floor + OPAL_RAIL, 'wall');
}

// Two steps per hanger bay. The feet follow the continuous sag in fallsFloor.
// Keep the slab's top below the downhill edge so a stride never hits its riser.
function addFallsCrossing(grid: StaticGrid): void {
  const f = FALLS_FRAME;
  const steps = 72;
  for (let i = 0; i < steps; i++) {
    const x = i * FALLS_SPAN / steps, end = (i + 1) * FALLS_SPAN / steps;
    const a = bridgeLevel(x), b = bridgeLevel(end);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    grid.addPlanBox(f, mkRect(x, -FALLS_HALF, end, FALLS_HALF), lo - 0.26, lo - 0.03, 'planks');
    for (const side of [-1, 1]) {
      const z = side * FALLS_HALF;
      grid.addPlanBox(f, mkRect(x, z - 0.06, end, z + 0.06), lo - 0.18, hi + 1.2, 'wall');
    }
  }
  for (const x of [0, FALLS_SPAN]) {
    const y = bridgeLevel(x);
    grid.addPlanBox(f, mkRect(x - 0.29, -1.69, x + 0.29, 1.69), y + 5.38, y + 7.75, 'wall');
    for (const side of [-1, 1]) {
      const z = 1.69 * side;
      grid.addPlanBox(f, mkRect(x - 0.415, z - 0.415, x + 0.415, z + 0.415), y - 1.2, y + 0.7, 'wall');
      grid.addPlanBox(f, mkRect(x - 0.27, z - 0.27, x + 0.27, z + 0.27), y + 0.7, y + 7.75, 'pillar');
      const u = x === 0 ? -6 : x + 6, v = 2.7 * side;
      const anchor = bridgeSpot(u, v);
      const h = crownGround(anchor.x, anchor.z);
      grid.addPlanBox(f, mkRect(u - 0.51, v - 0.44, u + 0.51, v + 0.44), h - 0.6, h + 0.95, 'wall');
    }
  }
}
