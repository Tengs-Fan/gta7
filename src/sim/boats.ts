// The boats at their moorings, streamed like the parked cars: a speedboat and a dinghy along the Marina's finger pier nearest
// the shore, yachts, sailing boats and lobster boats at the other fingers, at Cedar Harbour's and in Port Basin, and small
// boats at Lake Collines, the harbour's jetties and Pilot Rock. Every one of them can be boarded and driven. One appears
// at its mooring once the player is within MOOR_RANGE of it (the first time even in view; after that, a mooring left
// empty is filled again out of his sight); an untouched one goes with the traffic streaming once he is far away (from there
// on render/mooredFleet.ts draws one, so a harbour across the bay is not empty). Only in sims with ambient life.

import { WATER_Y } from '../world/constants';
import { CEDAR_LANDING, CEDAR_PIER, CEDAR_PIER_HEAD } from '../world/country/harbour';
import { toWorld, worldHeading } from '../world/frame';
import { PILOT_DINGHY, PILOT_HEAD } from '../world/country/pilotRock';
import type { Deck, Rect } from '../world/layout';
import type { StaticWorld } from '../world/staticWorld';
import type { Vehicle } from './entities';
import type { Sim } from './sim';
import { VEHICLE_SPECS, type VehicleKind } from './specs';
import type { SimSystem } from './systems';

/** A place with moorings, as the map names it. */
export type BerthPlace = 'Marina' | 'Port Basin' | 'Cedar Pier' | 'Marine Works' | 'Lake Collines' | 'Harbourfront' | 'Pilot Rock';

export interface Mooring {
  kind: VehicleKind;
  place: BerthPlace;
  x: number;
  z: number;
  heading: number;
  color: number;
}

/** Within this distance (m) of a mooring its boat is there (traffic streaming removes boats left alone past 200 m). */
export const MOOR_RANGE = 180;
/** Gap between a moored hull and its pier (m): close enough to step aboard. */
const PIER_GAP = 1.0;
/** How often (s) the moorings are checked. */
const CHECK_EVERY = 0.5;

/**
 * The Marina's moorings: along the west side of the finger pier nearest the Marina's POI, the dinghy near the main deck
 * and the speedboat further out, both pointing out to sea (+z). The larger boats lie on the piers' east sides (fleetMoorings).
 */
export function marinaMoorings(world: StaticWorld): Mooring[] {
  const poi = world.layout.pois.find((p) => p.kind === 'marina');
  if (!poi) return [];
  let pier: Deck | null = null;
  let best = Infinity;
  for (const d of world.layout.decks) {
    const r = d.rect;
    if (d.name !== 'Marina' || r.maxX - r.minX > 8 || r.maxZ - r.minZ < 20) continue;
    const end = toWorld(d.frame, (r.minX + r.maxX) / 2, r.minZ);
    const dd = Math.hypot(end.x - poi.x, end.z - poi.z);
    if (dd < best) {
      best = dd;
      pier = d;
    }
  }
  if (!pier) return [];
  const at = (kind: VehicleKind, along: number): Mooring => {
    const s = VEHICLE_SPECS[kind];
    const { frame, rect } = pier!;
    return { kind, place: 'Marina', ...toWorld(frame, rect.minX - PIER_GAP - s.width / 2, rect.minZ + along), heading: worldHeading(frame, 0), color: s.colors[0]! };
  };
  return [at('dinghy', 8), at('speedboat', 21)];
}

/**
 * Lake Collines's moorings: two dinghies along the west side of the dock's T-head, bow to the north, one in orange (the
 * Puffin's first colour) and one in red.
 */
export function lakeMoorings(world: StaticWorld): Mooring[] {
  const head = world.layout.country.lakeland.dock.head;
  const s = VEHICLE_SPECS.dinghy;
  const at = (along: number, color: number): Mooring => ({ kind: 'dinghy', place: 'Lake Collines', x: head.minX - PIER_GAP - s.width / 2, z: head.minZ + along, heading: Math.PI, color });
  return [at(6, s.colors[0]!), at(16, s.colors[2]!)];
}

/** The plan's jetties' moorings: a boat along the west side of each. */
export function jettyMoorings(world: StaticWorld): Mooring[] {
  return (world.layout.plan.jetties ?? []).map(({ rect, boat }) => {
    const s = VEHICLE_SPECS[boat];
    return { kind: boat, place: 'Harbourfront', x: rect.minX - PIER_GAP - s.width / 2, z: (rect.minZ + rect.maxZ) / 2, heading: 0, color: s.colors[0]! };
  });
}

// Clear of the fishing boats between the fingers. A straight run north leads past the west beach of Raven Head.
function cedarMooring(): Mooring {
  const s = VEHICLE_SPECS.speedboat;
  // Leave space for fenders and land the driver a full step onto the timber on exit.
  return { kind: 'speedboat', place: 'Cedar Pier', x: CEDAR_PIER_HEAD.minX - 0.65 - s.width / 2, z: CEDAR_LANDING.z, heading: Math.PI, color: s.colors[2]! };
}

// The south end of the east face is left clear for a visiting Muskie.
function pilotMooring(): Mooring {
  const s = VEHICLE_SPECS.dinghy;
  return { kind: 'dinghy', place: 'Pilot Rock', x: PILOT_HEAD.maxX + 0.65 + s.width / 2, z: PILOT_DINGHY.z, heading: 0, color: s.colors[0]! };
}

/** What lies where the layout has its larger boats ('boat' props), in the order it lays them: the Marina's three, Port Basin's four, Cedar Harbour's five, the Marine Works' two. */
const FLEET: readonly VehicleKind[] = ['cruiser', 'sloop', 'cruiser', 'cruiser', 'lobster', 'sloop', 'lobster', 'lobster', 'sloop', 'cruiser', 'lobster', 'sloop', 'lobster', 'lobster'];
/** Between a large hull and its pier (m): the fenders' room. */
const FENDERS = 0.55;

/**
 * The larger boats' moorings, where the layout has them, drawn in alongside their piers so one can step across, their bows out to
 * sea; Port Basin's lie at anchor. On the other sides of the piers the smaller ones: jet skis, a rowing boat, the harbour
 * police's launch.
 */
export function fleetMoorings(world: StaticWorld): Mooring[] {
  const { layout } = world;
  const out: Mooring[] = [];
  const put = (kind: VehicleKind, place: BerthPlace, x: number, z: number, heading: number): void => {
    const { colors } = VEHICLE_SPECS[kind];
    out.push({ kind, place, x, z, heading, color: colors[out.length % colors.length]! });
  };
  const half = (kind: VehicleKind): number => VEHICLE_SPECS[kind].width / 2;
  const fingers: Rect[] = [];
  let n = 0;
  for (const p of layout.props) {
    if (p.kind !== 'boat') continue;
    const kind = FLEET[n++ % FLEET.length]!;
    const pier = layout.decks.find((d) => !d.bridge && p.x > d.rect.minX - 8 && p.x < d.rect.maxX + 8 && p.z > d.rect.minZ && p.z < d.rect.maxZ);
    if (!pier) {
      put(kind, 'Port Basin', p.x, p.z, p.rot);
      continue;
    }
    const r = pier.rect;
    const x = p.x > r.maxX ? r.maxX + FENDERS + half(kind) : r.minX - FENDERS - half(kind);
    if (pier.name === 'Marina') {
      put(kind, 'Marina', x, p.z, 0);
    } else if (pier.name === CEDAR_PIER) {
      fingers.push(r);
      // (Off the walkway by the boat's stern.)
      put(kind, 'Cedar Pier', x, p.z, Math.PI);
    } else {
      put(kind, 'Marine Works', x, p.z, 0);
    }
  }
  const west = (kind: VehicleKind, r: Rect, along: number, place: BerthPlace, heading: number): void => put(kind, place, r.minX - FENDERS - half(kind), r.minZ + along, heading);
  const east = (kind: VehicleKind, r: Rect, along: number, place: BerthPlace, heading: number): void => put(kind, place, r.maxX + FENDERS + half(kind), r.minZ + along, heading);
  const free = marinaMoorings(world)[0];
  // (The Marina's other fingers, from the sea inwards.)
  const open = layout.decks.filter((d) => d.name === 'Marina' && d.rect.maxX - d.rect.minX < 8 && !(free && Math.abs(d.rect.minX - free.x) < 6)).map((d) => d.rect).reverse();
  if (open[0]) {
    west('jetski', open[0], 9, 'Marina', 0);
    west('jetski', open[0], 14, 'Marina', 0);
  }
  if (open[1]) west('policeboat', open[1], 15, 'Marina', 0);
  // Cedar's fingers run north from the walkway: the small boats lie by it.
  if (fingers[0]) east('policeboat', fingers[0], 13, 'Cedar Pier', Math.PI);
  if (fingers[1]) east('rowboat', fingers[1], 20, 'Cedar Pier', Math.PI);
  if (fingers[2]) east('jetski', fingers[2], 20, 'Cedar Pier', Math.PI);
  const { head } = layout.country.lakeland.dock;
  if (head.maxX > head.minX) {
    east('rowboat', head, 6, 'Lake Collines', Math.PI);
    east('jetski', head, 15, 'Lake Collines', Math.PI);
  }
  // The long jetty's other side.
  const jetty = layout.plan.jetties?.find((j) => j.rect.maxZ - j.rect.minZ > 40);
  if (jetty) {
    east('sloop', jetty.rect, 9, 'Harbourfront', Math.PI);
    east('jetski', jetty.rect, 22, 'Harbourfront', Math.PI);
  }
  return out;
}

const all = new WeakMap<StaticWorld, readonly Mooring[]>();

/** Every mooring of the map. */
export function moorings(world: StaticWorld): readonly Mooring[] {
  let list = all.get(world);
  if (!list) {
    const m = [...marinaMoorings(world), ...lakeMoorings(world), ...jettyMoorings(world)];
    if (world.layout.plan.name === 'lakefront') m.push(cedarMooring(), pilotMooring());
    all.set(world, (list = [...m, ...fleetMoorings(world)]));
  }
  return list;
}

/** A place with boats one can walk to: where one boards the first of them, and what lies there. */
export interface Berth {
  x: number;
  z: number;
  detail: string;
  moorings: Mooring[];
}

const marks = new WeakMap<StaticWorld, readonly Berth[]>();

/** Boats of one place further apart than this (m) get a mark each. */
const APART = 75;

/** Where one stands to board the boat of mooring `m`: on the pier beside it, or null at anchor. */
export function landing(world: StaticWorld, m: Mooring): { x: number; z: number } | null {
  const out = VEHICLE_SPECS[m.kind].width / 2 + 1.65;
  for (const side of [1, -1]) {
    const x = m.x + Math.cos(m.heading) * side * out;
    const z = m.z - Math.sin(m.heading) * side * out;
    if (world.waterDepth(x, z) < 0) return { x, z };
  }
  return null;
}

/** The places with boats one can walk to, for the map. */
export function berths(world: StaticWorld): readonly Berth[] {
  let out = marks.get(world);
  if (!out) {
    const groups: (Berth & { place: BerthPlace })[] = [];
    for (const m of moorings(world)) {
      const at = landing(world, m);
      if (!at) continue;
      const g = groups.find((o) => o.place === m.place && Math.hypot(o.x - at.x, o.z - at.z) < APART);
      if (g) g.moorings.push(m);
      else groups.push({ place: m.place, ...at, detail: '', moorings: [m] });
    }
    for (const g of groups) g.detail = `${g.place} · ${[...new Set(g.moorings.map((m) => VEHICLE_SPECS[m.kind].name))].join(', ')}`;
    marks.set(world, (out = groups));
  }
  return out;
}

/** Whether there is a boat to take at `b`: seen to be one from near by, taken on trust from further off. */
export function boatsAt(b: Berth, vehicles: readonly Vehicle[], me: { x: number; z: number }): boolean {
  return b.moorings.some((m) => Math.hypot(m.x - me.x, m.z - me.z) > MOOR_RANGE || vehicles.some((v) => v.spec.class === 'boat' && !v.removed && !v.driver && v.drivable && v.speed <= 3 && inBerth(v, m)));
}

interface MarinaState {
  moorings: readonly Mooring[];
  boats: (Vehicle | null)[];
  filled: boolean[];
  next: number;
}

const states = new WeakMap<Sim, MarinaState>();

/** Whether `o` lies where the boat of mooring `m` would: their hulls' outlines meet, seen along the berth. */
export function inBerth(o: Pick<Vehicle, 'pos' | 'heading' | 'halfL' | 'halfW'>, m: Mooring): boolean {
  const s = VEHICLE_SPECS[m.kind];
  const sin = Math.sin(m.heading);
  const cos = Math.cos(m.heading);
  const dx = o.pos.x - m.x;
  const dz = o.pos.z - m.z;
  const turn = Math.abs(Math.cos(o.heading - m.heading));
  const long = o.halfL * turn + o.halfW * (1 - turn);
  const wide = o.halfW * turn + o.halfL * (1 - turn);
  return Math.abs(dx * sin + dz * cos) < s.length / 2 + long && Math.abs(dx * cos - dz * sin) < s.width / 2 + wide;
}

/** The boat now at each of `sim`'s moorings (null where there is none), for tests and the debug surface. */
export function mooredBoats(sim: Sim): (Vehicle | null)[] {
  return states.get(sim)?.boats.slice() ?? [];
}

export const MARINA_SYSTEM: SimSystem = {
  id: 'marina',
  slot: 'afterTraffic',
  update(sim) {
    if (!sim.ambient) return;
    let st = states.get(sim);
    if (!st) {
      const list = moorings(sim.world);
      st = { moorings: list, boats: list.map(() => null), filled: list.map(() => false), next: 0 };
      states.set(sim, st);
    }
    if (sim.time < st.next) return;
    st.next = sim.time + CHECK_EVERY;
    const pp = sim.playerPos();
    // With several players any of them near the Marina brings its boats (slot 0 may be parked or across town).
    const multi = sim.players.length > 1;
    for (let i = 0; i < st.moorings.length; i++) {
      const m = st.moorings[i]!;
      const b = st.boats[i];
      // Taken (by the player: no longer moored), sunk or streamed away: the mooring is free again.
      if (b && (b.removed || b.owner !== 'moored')) st.boats[i] = null;
      if (st.boats[i]) continue;
      if ((multi ? sim.distToPlayer(m.x, m.z) : Math.hypot(m.x - pp.x, m.z - pp.z)) > MOOR_RANGE) continue;
      if (st.filled[i] && sim.isVisible(m.x, WATER_Y + 0.5, m.z)) continue;
      if (sim.vehicles.some((o) => !o.removed && inBerth(o, m))) continue;
      const v = sim.spawnVehicle(m.kind, m.x, m.z, m.heading, m.color);
      v.pos.y = WATER_Y;
      v.owner = 'moored';
      st.boats[i] = v;
      st.filled[i] = true;
    }
  },
  reset(sim) {
    states.delete(sim);
  },
};
