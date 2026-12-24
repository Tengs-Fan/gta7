// Deterministic mission locations derived from the generated city.

import { rectCentre, toWorld, worldHeading, type Frame } from '../../world/frame';
import type { ParkingSpot, Poi } from '../../world/layout';
import { type Lane, laneDX, laneDZ, laneHeading, laneX, laneZ } from '../../world/roads';
import { COUNTY_JUNCTIONS, PASS_Z } from '../../world/country';
import type { StaticWorld } from '../../world/staticWorld';

export interface MissionSpots {
  lou: Poi;
  dex: Poi;
  bank: Poi;
  marina: Poi;
  louBay: { x: number; z: number };
  packagePickup: { x: number; z: number };
  packageDrop: { x: number; z: number };
  repoCar: ParkingSpot;
  repoGuards: Array<{ x: number; z: number }>;
  vans: ParkingSpot[];
  getaway: { x: number; z: number; heading: number; lane: Lane };
}

const cache = new WeakMap<StaticWorld, MissionSpots>();

/** The centre of cell (bi, bj) between its roads' kerbs: a one-cell block's centre, and a sea cell's too. */
function blockCenter(world: StaticWorld, bi: number, bj: number): { x: number; z: number } {
  if (world.layout.shape) return world.layout.shape.cellCentre(bi, bj);
  const { vLines, hLines } = world.layout;
  const v0 = vLines[bi]!;
  const v1 = vLines[bi + 1]!;
  const h0 = hLines[bj]!;
  const h1 = hLines[bj + 1]!;
  return { x: (v0.pos + v0.width / 2 + v1.pos - v1.width / 2) / 2, z: (h0.pos + h0.width / 2 + h1.pos - h1.width / 2) / 2 };
}

/**
 * The free parking spot nearest to (x, z), at least 30 m from those in `exclude`; optionally only in
 * `zone`, or only a street-side bay (within 15 m of a lane) that a car can pull out of.
 */
export function nearestParking(world: StaticWorld, x: number, z: number, opts: { exclude?: ParkingSpot[]; zone?: string; street?: boolean } = {}): ParkingSpot | null {
  let best: ParkingSpot | null = null;
  let bd = Infinity;
  for (const s of world.layout.parking) {
    // The distance first: a spot no nearer than the best so far is never chosen, and the free, zone and lane
    // tests have no side effects (run on every spot they cost the first mission of a page 12 to 15 ms).
    const d = Math.hypot(s.x - x, s.z - z);
    if (!(d < bd)) continue;
    if (opts.exclude?.some((e) => Math.hypot(e.x - s.x, e.z - s.z) < 30)) continue;
    if (!world.isFree(s.x, s.z, 1.6)) continue;
    if (opts.zone && world.zoneName(s.x, s.z) !== opts.zone) continue;
    if (opts.street && world.roads.nearestLane(s.x, s.z).dist > 15) continue;
    bd = d;
    best = s;
  }
  return best;
}

function found<T>(spot: T | null): T {
  if (!spot) throw new Error('No parking spot found');
  return spot;
}

/** The nearest place to `at`, within 16 m, that a car can be driven up to from all but one side of sixteen, or the one with the most such sides. */
function openLawn(world: StaticWorld, at: { x: number; z: number }): { x: number; z: number } {
  let best = { x: at.x, z: at.z };
  let most = -1;
  for (let r = 0; r <= 16 && most < 15; r += 2) {
    for (let k = 0; k < (r === 0 ? 1 : 24) && most < 15; k++) {
      const x = at.x + Math.sin((k / 24) * Math.PI * 2) * r;
      const z = at.z + Math.cos((k / 24) * Math.PI * 2) * r;
      let sides = 0;
      for (let a = 0; a < 16; a++) {
        const [dx, dz] = [Math.sin((a / 16) * Math.PI * 2), Math.cos((a / 16) * Math.PI * 2)];
        let d = 0;
        while (d <= 16 && world.isFree(x + dx * d, z + dz * d, 1.1)) d += 0.5;
        if (d > 16) sides++;
      }
      if (sides > most) [most, best] = [sides, { x, z }];
    }
  }
  return best;
}

/**
 * Where a parcel dropped at parking spot `s` lies: out in the lot's aisle, in front of the bay,
 * where no parked car can end up on top of it.
 */
function aisleSpot(world: StaticWorld, s: ParkingSpot): { x: number; z: number } {
  const x = s.x + Math.sin(s.heading) * 4.6;
  const z = s.z + Math.cos(s.heading) * 4.6;
  return world.isFree(x, z, 0.6) ? { x, z } : (world.findFreeSpot(x, z, 0.6, 3) ?? { x: s.x, z: s.z });
}

export function missionSpots(world: StaticWorld): MissionSpots {
  const cached = cache.get(world);
  if (cached) return cached;
  const poi = (id: string) => {
    const p = world.layout.pois.find((q) => q.id === id);
    if (!p) throw new Error(`Missing POI ${id}`);
    return p;
  };
  const lou = poi('lou');
  const dex = poi('dex');
  const bank = poi('bank');
  const marina = poi('marina');
  const bay = lou.bay!;

  const mid = blockCenter(world, 7, 3);
  // In Midtown, as Lou says: on the city that bends the block's nearest bays can lie across the zone line.
  const pickupSpot = found((world.layout.shape && nearestParking(world, mid.x, mid.z, { zone: 'Midtown' })) || nearestParking(world, mid.x, mid.z));
  const hill = blockCenter(world, 7, 1);
  const drop = world.layout.openSpots
    .filter((s) => s.district === 'hillcrest' && world.isFree(s.x, s.z, 0.8))
    .sort((a, b) => Math.hypot(a.x - hill.x, a.z - hill.z) - Math.hypot(b.x - hill.x, b.z - hill.z))[0];
  if (!drop) throw new Error('No package drop spot');

  const west = blockCenter(world, 1, 5);
  // Lou says the Nightjar is parked in Westside: the block's nearest lots can lie across the zone line.
  const repoCar = nearestParking(world, west.x, west.z, { zone: 'Westside' }) ?? found(nearestParking(world, west.x, west.z));
  const repoGuards: Array<{ x: number; z: number }> = [];
  for (const [ox, oz] of [[4, 3], [-4, 2.5], [0.5, -4.5], [5, -3]] as const) {
    const s = world.findFreeSpot(repoCar.x + ox, repoCar.z + oz, 0.5, 4);
    if (s && repoGuards.length < 3) repoGuards.push(s);
  }

  const vans: ParkingSpot[] = [];
  for (const [bi, bj] of [[0, 8], [8, 8], [2, 1]] as const) {
    const c = blockCenter(world, bi, bj);
    // Street-side, so the last one can make a run for it (see Heatwave).
    vans.push(found(nearestParking(world, c.x, c.z, { exclude: vans, street: true }) ?? nearestParking(world, c.x, c.z, { exclude: vans })));
  }

  const near = world.roads.nearestLane(bank.x + Math.sin(bank.heading) * 10, bank.z + Math.cos(bank.heading) * 10);
  const lane = near.lane;
  const s = Math.min(Math.max(near.s, 8), lane.length - 8);
  const getaway = { x: laneX(lane, s), z: laneZ(lane, s), heading: laneHeading(lane, s), lane };

  const spots: MissionSpots = {
    lou,
    dex,
    bank,
    marina,
    louBay: rectCentre(lou.frame, bay),
    packagePickup: aisleSpot(world, pickupSpot),
    packageDrop: world.layout.shape ? openLawn(world, drop) : { x: drop.x, z: drop.z },
    repoCar,
    repoGuards,
    vans,
    getaway,
  };
  cache.set(world, spots);
  return spots;
}

/** A point on a lane: `s` m along it, its position and heading. */
export interface LaneSpot {
  lane: Lane;
  s: number;
  x: number;
  z: number;
  heading: number;
}

/** Where Vera Salgado's chapter 2 missions happen. */
export interface Chapter2Spots {
  vera: Poi;
  /** The lane in front of Hotel Salgado: the car Vera leaves for a job, and where deliveries end. */
  curb: LaneSpot;
  /** Shadow Play: the courier waits here, drives to `tailMeet`, then on to `tailEnd`. */
  tailStart: LaneSpot;
  tailMeet: LaneSpot;
  tailEnd: LaneSpot;
  /** Shadow Play's retry from its checkpoint: the player on the sidewalk, his car on the lane, behind the meeting. */
  tailResume: { x: number; z: number; heading: number };
  tailResumeCar: LaneSpot;
  /** Showroom Condition: the yellow Nightjar (by Hillcrest), its two minders, and where a retry puts the player. */
  stealCar: ParkingSpot;
  stealGuards: Array<{ x: number; z: number }>;
  stealResume: { x: number; z: number; heading: number };
  /** Rush Hour: the three pickups, in order (the last stop is the curb). */
  pickupStops: LaneSpot[];
  /** Last Call: the evidence box in the impound lot by SAPD Central, and Vera's getaway car on the street outside it, pointing the way out west. */
  evidence: { x: number; z: number };
  getaway: LaneSpot;
  /**
   * Last Call: the Coyote Pass Road westbound just out of the pass's west mouth, in Les Collines Valley, where the getaway
   * leads and a retry from the pass starts (the player beside it, a car on it).
   */
  passMouth: LaneSpot;
  passResume: { x: number; z: number; heading: number };
  /**
   * Last Call's way there: where Lou's bus closes the Maple Causeway (the middle of the road), a car on the highway
   * past it for a retry, Dex's crate beside the highway before the Coyote T, and where they all wait at the end: the
   * pull-out by Lake Collines's dock (where Kai pulls up, and Vera's spot).
   */
  causeway: { x: number; z: number };
  overCauseway: LaneSpot;
  overResume: { x: number; z: number; heading: number };
  crate: { x: number; z: number; heading: number };
  lake: { x: number; z: number };
  lakeside: { x: number; z: number; heading: number };
  /**
   * Off the Road: the Collines Highway westbound past the Creek T, where the drive out from the Southgate Bridge ends and
   * the Requins' cars come the other way, and where a retry starts (the player beside it, the Dustrunner on it).
   */
  highwayMeet: LaneSpot;
  highwayResume: { x: number; z: number; heading: number };
}

const cache2 = new WeakMap<StaticWorld, Chapter2Spots>();

function laneSpot(lane: Lane, s: number): LaneSpot {
  const at = Math.min(Math.max(s, 8), lane.length - 8);
  return { lane, s: at, x: laneX(lane, at), z: laneZ(lane, at), heading: laneHeading(lane, at) };
}

/** The lane nearest (x, z) (travelling along `heading` when given), at the point nearest it. */
export function laneAt(world: StaticWorld, x: number, z: number, heading?: number): LaneSpot {
  const near = world.roads.nearestLane(x, z, heading);
  return laneSpot(near.lane, near.s);
}

/** A free spot `out` m to the side of a lane point, on the side away from the road (the kerb's). */
export function besideLane(world: StaticWorld, p: LaneSpot, out: number): { x: number; z: number; heading: number } {
  const sides = [1, -1].map((k) => ({ x: p.x + laneDZ(p.lane, p.s) * out * k, z: p.z - laneDX(p.lane, p.s) * out * k }));
  const off = (q: { x: number; z: number }) => world.roads.nearestLane(q.x, q.z).dist;
  const side = off(sides[0]!) >= off(sides[1]!) ? sides[0]! : sides[1]!;
  const at = world.findFreeSpot(side.x, side.z, 0.5, 6) ?? side;
  return { x: at.x, z: at.z, heading: p.heading };
}

export function chapter2Spots(world: StaticWorld): Chapter2Spots {
  const cached = cache2.get(world);
  if (cached) return cached;
  const vera = world.layout.pois.find((p) => p.id === 'vera');
  if (!vera) throw new Error('Missing POI vera');
  const out = laneAt(world, vera.x + Math.sin(vera.heading) * 8, vera.z + Math.cos(vera.heading) * 8);
  const curb = laneSpot(out.lane, out.s + 10);

  // The courier waits up the street from the hotel, meets his contact by the Midtown line and ends downtown.
  const ahead = { x: curb.x + laneDX(curb.lane, curb.s) * 75, z: curb.z + laneDZ(curb.lane, curb.s) * 75 };
  const tailStart = laneAt(world, ahead.x, ahead.z, curb.heading);
  const meet = world.roads.node(7, 6);
  const meetNext = world.roads.node(7, 7);
  const tailMeet = laneAt(world, (meet.x + meetNext.x) / 2, (meet.z + meetNext.z) / 2);
  const end = world.roads.node(4, 5);
  const endNext = world.roads.node(4, 6);
  const tailEnd = laneAt(world, (end.x + endNext.x) / 2, (end.z + endNext.z) / 2);
  const tailResumeCar = laneSpot(tailMeet.lane, tailMeet.s - 45);
  const tailResume = besideLane(world, tailResumeCar, 6.5);

  const hill = blockCenter(world, 3, 1);
  // Hillcrest has no lots: this is the street-side bay nearest to it (Vera names its district, see Showroom Condition).
  // On the city that bends most bays lie in courts behind the rows, each with its way out: the nearest of any kind.
  // (Vera's line is recorded with Midtown.)
  const stealCar = found(nearestParking(world, hill.x, hill.z, world.layout.shape ? { zone: 'Midtown' } : { street: true }));
  const stealGuards: Array<{ x: number; z: number }> = [];
  for (const [ox, oz] of [[3.5, 3], [-3.5, -3], [4, -3.5], [-4, 3.5]] as const) {
    const s = world.findFreeSpot(stealCar.x + ox, stealCar.z + oz, 0.5, 4);
    if (s && stealGuards.length < 2) stealGuards.push(s);
  }
  const sx = Math.cos(stealCar.heading);
  const sz = -Math.sin(stealCar.heading);
  const nextTo = world.findFreeSpot(stealCar.x + sx * 2.6, stealCar.z + sz * 2.6, 0.5, 5) ?? { x: stealCar.x + sx * 2.6, z: stealCar.z + sz * 2.6 };
  const stealResume = { x: nextTo.x, z: nextTo.z, heading: stealCar.heading };

  const pickupStops = ([[7, 7], [8, 4], [5, 6]] as const).map(([bi, bj]) => {
    const c = blockCenter(world, bi, bj);
    const spot = found(nearestParking(world, c.x, c.z, { street: true }));
    return laneAt(world, spot.x, spot.z);
  });

  const police = world.layout.pois.find((p) => p.id === 'police');
  if (!police) throw new Error('Missing POI police');
  const lot = found(nearestParking(world, police.x, police.z));
  const evidence = aisleSpot(world, lot);
  // The street along the lot's north side, westbound: the first leg of the way to the causeway.
  const causeway = { x: -768, z: COUNTY_JUNCTIONS.drycreek[1] };
  // (On the city that bends the street nearest to it, the way that leads there.)
  const getaway = world.layout.shape
    ? laneAt(world, evidence.x, evidence.z, Math.atan2(causeway.x - evidence.x, causeway.z - evidence.z))
    : laneAt(world, evidence.x - 12, evidence.z - 17, -Math.PI / 2);

  // 60 m on from the pass plot's west edge (x -1620), clear of the cut's walls and the boulders at its mouth.
  const passMouth = laneAt(world, -1680, PASS_Z, -Math.PI / 2);
  const passResume = besideLane(world, passMouth, 6.5);

  const [cx, cz] = COUNTY_JUNCTIONS.creek;
  const highwayMeet = laneAt(world, cx - 160, cz, -Math.PI / 2);
  const highwayResume = besideLane(world, highwayMeet, 6.5);

  const overCauseway = laneAt(world, -1000, COUNTY_JUNCTIONS.drycreek[1], -Math.PI / 2);
  const overResume = besideLane(world, overCauseway, 6.5);
  // On the inside of the highway's last bend, its bonnet to the road.
  const crate = { x: -1311, z: -58, heading: -Math.PI / 2 };
  const lake = { x: -1842, z: -274 };
  const lakeside = { x: -1858, z: -280, heading: Math.atan2(0.75, -0.66) };

  const spots: Chapter2Spots = { vera, curb, tailStart, tailMeet, tailEnd, tailResume, tailResumeCar, stealCar, stealGuards, stealResume, pickupStops, evidence, getaway, passMouth, passResume, highwayMeet, highwayResume, causeway, overCauseway, overResume, crate, lake, lakeside };
  cache2.set(world, spots);
  return spots;
}

/** Where The Angel's Share happens: the tower, the ferry dock, the bar of Halfmoon Island, the old distillery and the castle. */
export interface HarbourSpots {
  /** Lou, at the foot of the tower, the harbour and its islands behind her. */
  tower: { x: number; z: number; heading: number };
  /** The ferry dock's jetty, where he stands before the boats, and a boat on either side of it. */
  dock: { x: number; z: number; heading: number };
  boats: { fast: { x: number; z: number; heading: number }; quiet: { x: number; z: number; heading: number } };
  /** On the bar, with Willow Island right in front of the tower; and the water off it, where the boats lie on a retry. */
  cask: { x: number; z: number };
  landing: { x: number; z: number };
  /** The patrol boat's round: through the harbour, down the channel, across the lagoon and back round Willow Island. */
  course: ReadonlyArray<readonly [x: number, z: number]>;
  /** At the kerb by the foot of the ferry dock: who looks out for the cask. */
  lookout: LaneSpot;
  /** The paving there, for a retry. */
  quay: { x: number; z: number; heading: number };
  /** Lou, in the distillery's lane. */
  lane: { x: number; z: number; heading: number };
  /** Before the castle's gate. */
  gate: { x: number; z: number; heading: number };
}

const COURSE: HarbourSpots['course'] = [[36, 686], [100, 700], [131, 722], [131, 826], [142, 848], [172, 858], [205, 854], [265, 825], [303, 785], [303, 735], [262, 712], [190, 712], [132, 704], [80, 690]];
/** How far beyond Willow Island's middle he stands who has it before the tower, in the tower's distance from it. */
const BEYOND = 1.37;

const cache3 = new WeakMap<StaticWorld, HarbourSpots>();

/** On a plan with the tower (MissionDef.needs). */
export function harbourSpots(world: StaticWorld): HarbourSpots {
  const cached = cache3.get(world);
  if (cached) return cached;
  const { layout } = world;
  const sight = (id: string) => layout.sights.find((s) => s.id === id)!.frame;
  const facing = (f: Frame, out: number) => ({ ...toWorld(f, 0, out), heading: worldHeading(f, 0) });
  const tower = sight('tower');
  const { rect } = layout.plan.jetties![0]!;
  const mid = (rect.minX + rect.maxX) / 2;
  const willow = layout.plan.islands!.find((i) => i.name === 'Willow Island')!.pts;
  let [wx, wz] = [0, 0];
  for (let i = 0; i < willow.length; i += 2) {
    wx += willow[i]! / (willow.length / 2);
    wz += willow[i + 1]! / (willow.length / 2);
  }
  const at = { x: tower.x + (wx - tower.x) * BEYOND, z: tower.z + (wz - tower.z) * BEYOND };
  const cask = world.findFreeSpot(at.x, at.z, 0.6, 5) ?? at;
  // Straight in from the lagoon.
  let landing = cask.z;
  while (world.waterDepth(cask.x, landing) < 0.9) landing -= 0.5;
  const { lane, frame } = layout.distillery!;
  const lookout = laneAt(world, mid, rect.minZ - 100, -Math.PI / 2);
  const inLane = toWorld(frame, (lane.minX + lane.maxX) / 2, lane.minZ + (lane.maxZ - lane.minZ) * 0.62);
  const spots: HarbourSpots = {
    tower: { ...(world.findFreeSpot(tower.x + 2, tower.z + 29, 0.6, 5) ?? tower), heading: Math.PI },
    dock: { x: mid, z: rect.minZ + 4, heading: 0 },
    boats: {
      fast: { x: rect.minX - 2.3, z: rect.minZ + 14, heading: 0 },
      quiet: { x: rect.maxX + 2, z: rect.minZ + 12, heading: 0 },
    },
    cask,
    landing: { x: cask.x, z: landing },
    course: COURSE,
    lookout,
    quay: { x: mid, z: rect.minZ - 6, heading: Math.PI },
    lane: { ...inLane, heading: worldHeading(frame, 0) },
    gate: facing(sight('castle'), 22),
  };
  cache3.set(world, spots);
  return spots;
}
