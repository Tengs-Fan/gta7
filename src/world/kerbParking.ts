// The places along the kerbs where cars stand parked, on a plan that leaves them a strip there (KERB_LANE_W): which stretches
// take them, the places marked out on those, and which of these are taken and by what. All of it comes from the layout and from
// hashes, so the sim (sim/traffic.ts) and the paint on the road (render/city/roads.ts) agree, and no stream of random numbers moves.

import { places } from '../sim/activities/places';
import { chapter2Spots, harbourSpots, missionSpots } from '../sim/missions/spots';
import { PARKED_MIX, parkedBike, VEHICLE_SPECS, type VehicleKind } from '../sim/specs';
import { allStreetRunCourses } from '../sim/streetRuns';
import { busStops } from './busStops';
import { cedarLoop } from './cedarLoop';
import { makeRayHit, type StaticCollider } from './colliders';
import { WATER_Y } from './constants';
import { MARKET, PRODUCE_STANDS } from './country/harbour';
import { energyStations } from './energy';
import { rectCentre, toWorld } from './frame';
import { hashInts, type District } from './layout';
import { laneDX, laneDZ, laneHeading, laneOffset, laneX, laneZ, type Lane } from './roads';
import type { StaticWorld } from './staticWorld';

/** How long (m) a place is along the kerb. */
export const KERB_PLACE = 6.2;
/** How far (m) a parked car's side stands off the kerb. */
const OFF_KERB = 0.1;
/** No place nearer than this (m) to the end of a lane, where its traffic stops for a junction or a crosswalk, nor to its start. */
const BEFORE_JUNCTION = 9;
const AFTER_JUNCTION = 8;
/** ... and on the west coast's narrow streets a bus (sim/cedarLoop.ts) swings wide as it comes out of its turn. */
const AFTER_BUS_TURN = 13.5;
/** A bus draws in to its stop over this stretch before the sign, and pulls out past it (m). */
const STOP_BEFORE = 21;
const STOP_AFTER = 12;
/** Where only the streetcar calls, in the middle of the road, its riders need a way to the pavement. */
const TRAM_BEFORE = 15;
const TRAM_AFTER = 3;
/** Free of cars round a crosswalk's ends, a hydrant and a door that somebody has business at (m). */
const ROUND_CROSSING = 6;
const ROUND_HYDRANT = 2.9;
const ROUND_DOOR = 6;
const ROUND_DEPOT = 9;
const ROUND_STAND = 7;
const ROUND_SPOT = 8;
const ROUND_STATION = 24;
/** Wide enough (m) for a car to come out of a lot. */
const MOUTH = 5.5;
/** An alley: from one of these depths (m) in from the kerb on, and ALLEY_ON farther, walls no farther off than this to either side. */
const ALLEY_IN = [7, 10, 13, 16] as const;
const ALLEY_ON = 3;
/** A car comes out of one on an arc: no place this near (m) its middle. */
const ALLEY_TURN = 2;
const ALLEY_HALF = 4.5;
/** A kerb that turns more than this (rad) over a place's length is too tight to park along. */
const BEND = 0.12;
/** Side (m) of the squares the things to keep clear of are looked up by. */
const CELL = 24;

/** A stretch of kerb that takes cars: places of KERB_PLACE m one after another along a lane from `s`. */
export interface KerbRun {
  lane: Lane;
  s: number;
  places: number;
  /** Whether the places are marked out on the road: in the busy quarters, not along the houses. */
  marked: boolean;
}

/** A car that stands parked at a kerb. */
export interface KerbCar {
  x: number;
  z: number;
  heading: number;
  kind: VehicleKind;
  color: number;
}

export interface KerbParking {
  runs: readonly KerbRun[];
  cars: readonly KerbCar[];
  /** Calls `visit` with the number of each car within r m of (x, z). */
  near(x: number, z: number, r: number, visit: (i: number) => void): void;
}

/** How many of a quarter's places are taken, of 100, and whether they are marked out. */
const TAKEN: Readonly<Record<District, readonly [number, boolean]>> = {
  downtown: [92, true],
  midtown: [92, true],
  beachfront: [88, true],
  westside: [82, false],
  southgate: [82, false],
  hillcrest: [60, false],
  docks: [60, false],
  park: [78, true],
  country: [82, true],
};

/** What stands at the kerbs of the docks and the works besides the usual. */
const WORKADAY: readonly VehicleKind[] = ['van', 'pickup', 'van', 'pickup', 'sedan'];
const MIX = PARKED_MIX.flatMap(([kind, n]) => Array.from({ length: n }, () => kind));

const cache = new WeakMap<StaticWorld, KerbParking>();

export function kerbParking(world: StaticWorld): KerbParking {
  let p = cache.get(world);
  if (!p) cache.set(world, (p = layOut(world)));
  return p;
}

/** Circles no parked car may reach into. */
class Clear {
  private readonly cells = new Map<number, Array<{ x: number; z: number; r: number }>>();

  add(p: { x: number; z: number }, r: number): void {
    const o = { x: p.x, z: p.z, r };
    for (let i = Math.floor((p.x - r) / CELL); i <= Math.floor((p.x + r) / CELL); i++) for (let j = Math.floor((p.z - r) / CELL); j <= Math.floor((p.z + r) / CELL); j++) {
      const k = i * 8192 + j;
      const at = this.cells.get(k);
      if (at) at.push(o);
      else this.cells.set(k, [o]);
    }
  }

  has(x: number, z: number): boolean {
    return !this.cells.get(Math.floor(x / CELL) * 8192 + Math.floor(z / CELL))?.some((o) => Math.hypot(o.x - x, o.z - z) < o.r);
  }
}

function keptClear(world: StaticWorld): Clear {
  const { layout, walk } = world;
  const clear = new Clear();
  for (const n of walk.nodes) for (const e of n.edges) {
    if (!e.crosswalk || e.to < n.id) continue;
    const m = walk.nodes[e.to]!;
    for (const t of [0.1, 0.5, 0.9]) clear.add({ x: n.x + (m.x - n.x) * t, z: n.z + (m.z - n.z) * t }, ROUND_CROSSING);
  }
  for (const p of layout.props) if (p.kind === 'hydrant') clear.add(p, ROUND_HYDRANT);
  for (const p of layout.pois) {
    clear.add(p, ROUND_DOOR);
    if (p.bay) clear.add(rectCentre(p.frame, p.bay), ROUND_DOOR);
  }
  for (const g of layout.garages) clear.add(rectCentre(g.frame, g.rect), ROUND_DOOR);
  const { depots, hospitalDrop, courier, exportBoard, garageMarker, customsBay } = places(world);
  for (const p of [...depots, hospitalDrop, courier, exportBoard, rectCentre(customsBay.frame, customsBay)]) clear.add(p, ROUND_DEPOT);
  clear.add(garageMarker, ROUND_DOOR);
  // Who eats at a stand on the pavement steps back into the road, and a market run starts from a car at the kerb.
  for (const { frame, stands } of world.eastElm.values()) for (const [, x] of stands) clear.add(toWorld(frame, x, 1.45), ROUND_STAND);
  clear.add(MARKET, ROUND_DEPOT);
  for (const x of PRODUCE_STANDS) clear.add({ x, z: MARKET.z }, ROUND_STAND);
  // Where the stories' cars stand and stop, and people wait to be picked up.
  const told = (o: unknown): void => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach(told);
    const p = o as { x?: unknown; z?: unknown };
    if (typeof p.x === 'number' && typeof p.z === 'number') clear.add({ x: p.x, z: p.z }, ROUND_SPOT);
  };
  for (const spots of [missionSpots(world), chapter2Spots(world), harbourSpots(world)]) Object.values(spots).forEach(told);
  for (const s of energyStations(layout.plan.name)) clear.add(s, ROUND_STATION);
  for (const c of allStreetRunCourses(world.roads)) clear.add(c.start, 8);
  for (const r of layout.ramps) clear.add(r, r.length / 2 + 14);
  for (const p of layout.parking) clear.add(p, 4.5);
  // A lot is left by the middle of each side of it, and a bay at the street straight ahead.
  for (const g of layout.ground) {
    if (g.kind !== 'parking') continue;
    const { minX, minZ, maxX, maxZ } = g.rect;
    const [x, z] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
    for (const [px, pz] of [[minX - 5, z], [maxX + 5, z], [x, minZ - 5], [x, maxZ + 5]] as const) clear.add(rectCentre(g.frame, { minX: px, maxX: px, minZ: pz, maxZ: pz }), MOUTH);
  }
  return clear;
}

/** How far (m) from a bend between two straight lanes of a road the places keep: farther where a bus cuts the corner. */
function offBend(a: Lane | undefined, b: Lane | undefined, bus: boolean): number {
  const turn = a && b ? b.heading - a.heading : 0;
  return 0.5 + Math.min(bus ? 12 : 4, 40 * Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))));
}

/** Whether cars park along this lane: the one at the kerb, of a road that leaves them the strip. */
function takesCars(lane: Lane): boolean {
  return lane.index === lane.lanesInDir - 1 && laneOffset(lane) + lane.width / 2 < lane.line.width / 2 - 1;
}

function layOut(world: StaticWorld): KerbParking {
  const { layout, roads } = world;
  const runs: KerbRun[] = [];
  const cars: KerbCar[] = [];
  const lanes = roads.lanes.filter(takesCars);
  if (!lanes.length) return { runs, cars, near: () => {} };
  const clear = keptClear(world);
  const local = cedarLoop(world);
  const stops = [...busStops(world), ...local.stops];
  const buses = new Set([...local.ways[0], ...local.ways[1]]);
  const hit = makeRayHit();
  const wall = (c: StaticCollider) => c.tag === 'building';
  /** Whether an alley between two houses comes out at the kerb beside p, (dx, dz) being the way along it. */
  const alley = (at: (d: number) => { x: number; z: number }, dx: number, dz: number): boolean =>
    ALLEY_IN.some((from) => [from, from + ALLEY_ON].every((d) => {
      const { x, z } = at(d);
      return world.isFree(x, z, 1.2) && [1, -1].every((side) => world.grid.raycast(x, 1.5, z, dx * side, 0, dz * side, ALLEY_HALF, hit, wall));
    }));
  for (const lane of lanes) {
    const kerb = lane.line.width / 2 - laneOffset(lane);
    const at = (s: number, right: number) => ({ x: laneX(lane, s) - laneDZ(lane, s) * right, z: laneZ(lane, s) + laneDX(lane, s) * right });
    const calls = stops.filter((b) => b.lane.from === lane.from && b.lane.to === lane.to);
    const before = roads.lanesBetween(roads.nodes[lane.from]!.neighbors.find((n) => n >= 0 && n !== lane.to) ?? -1, lane.from).at(-1);
    const from = roads.isBend(roads.nodes[lane.from]!) ? offBend(before, lane, buses.has(lane)) : buses.has(lane) ? AFTER_BUS_TURN : AFTER_JUNCTION;
    const to = lane.length - (roads.isBend(roads.nodes[lane.to]!) ? offBend(lane, lane.turns[0]?.to, buses.has(lane)) : BEFORE_JUNCTION);
    const alleys: number[] = [];
    for (let s = 0; s < lane.length; s += 0.8) if (alley((d) => at(s, kerb + d), laneDX(lane, s), laneDZ(lane, s))) alleys.push(s);
    const fits = (s: number): boolean => {
      if (calls.some((b) => s + KERB_PLACE > b.s - (b.streetcarOnly ? TRAM_BEFORE : STOP_BEFORE) && s < b.s + (b.streetcarOnly ? TRAM_AFTER : STOP_AFTER))) return false;
      const turn = laneHeading(lane, s + KERB_PLACE) - laneHeading(lane, s);
      if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > BEND) return false;
      for (const d of [0.4, KERB_PLACE / 2, KERB_PLACE - 0.4]) {
        const p = at(s + d, kerb - 1.1);
        if (!clear.has(p.x, p.z) || !roads.isOnRoad(p.x, p.z) || !world.isFree(p.x, p.z, 0.9) || Math.abs(world.groundHeight(p.x, p.z)) > 0.05) return false;
        // Not on a bridge, over whose rail there is water.
        const side = at(s + d, kerb + 6);
        if (world.baseGround(side.x, side.z) < WATER_Y) return false;
      }
      return !alleys.some((a) => a > s - ALLEY_TURN && a < s + KERB_PLACE + ALLEY_TURN);
    };
    let run: KerbRun | null = null;
    for (let s = from; s + KERB_PLACE <= to; ) {
      if (!fits(s)) {
        run = null;
        s += 1;
        continue;
      }
      const mid = at(s + KERB_PLACE / 2, kerb + 6);
      const district = world.districtAt(mid.x, mid.z);
      const [taken, marked] = TAKEN[district === 'sea' || district === 'beach' ? 'beachfront' : district];
      if (!run) runs.push((run = { lane, s, places: 0, marked }));
      const k = run.places++;
      const h = hashInts(layout.seed, 0x9a54, lane.id, Math.round(run.s), k) >>> 0;
      // Cars come in rows with gaps: the share taken swings from one stretch of five places to the next.
      const swing = ((hashInts(layout.seed, 0x51d3, lane.id, Math.floor((k + (lane.id % 5)) / 5)) >>> 0) % 56) - 32;
      if (h % 100 < taken + swing) cars.push(car(lane, s, kerb, h, district === 'docks'));
      s += KERB_PLACE;
    }
  }
  return { runs, cars, near: finder(cars) };
}

/** KerbParking.near over `cars`, by squares of CELL m. */
function finder(cars: readonly KerbCar[]): KerbParking['near'] {
  const cells = new Map<number, number[]>();
  const key = (i: number, j: number) => i * 8192 + j;
  cars.forEach((c, i) => {
    const k = key(Math.floor(c.x / CELL), Math.floor(c.z / CELL));
    const at = cells.get(k);
    if (at) at.push(i);
    else cells.set(k, [i]);
  });
  return (x, z, r, visit) => {
    for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (let b = Math.floor((z - r) / CELL); b <= Math.floor((z + r) / CELL); b++) {
      for (const i of cells.get(key(a, b)) ?? []) if ((cars[i]!.x - x) ** 2 + (cars[i]!.z - z) ** 2 < r * r) visit(i);
    }
  };
}

/** What stands at the place from `s` along a lane whose kerb is `kerb` m to its right. */
function car(lane: Lane, s: number, kerb: number, h: number, works: boolean): KerbCar {
  const pick = hashInts(h, 1) >>> 0;
  const usual = works && pick % 3 > 0 ? WORKADAY[(pick >>> 8) % WORKADAY.length]! : MIX[(pick >>> 8) % MIX.length]!;
  // (Now and then a motorbike: far fewer than stand in the lots.)
  const kind = pick % 5 === 0 ? parkedBike(usual, pick >>> 4) : usual;
  const spec = VEHICLE_SPECS[kind];
  const part = (k: number) => ((hashInts(h, k) >>> 0) % 1000) / 1000 - 0.5;
  const along = s + KERB_PLACE / 2 + part(2) * Math.max(0, KERB_PLACE - spec.length - 0.7);
  const right = kerb - spec.width / 2 - OFF_KERB - (part(3) + 0.5) * Math.max(0, 2.04 - spec.width);
  return {
    x: laneX(lane, along) - laneDZ(lane, along) * right,
    z: laneZ(lane, along) + laneDX(lane, along) * right,
    heading: laneHeading(lane, along) + part(4) * 0.03,
    kind,
    color: spec.colors[(hashInts(h, 5) >>> 0) % spec.colors.length]!,
  };
}
