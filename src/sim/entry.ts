// Which vehicle F takes from where a character stands, and what the prompt says F will do there. The sim's player
// controller, the sim's Interactions and a multiplayer client's prompt all ask it, so the wording and the picking rules
// are one copy. In single player the prompt and the key are over the same vehicles and agree exactly. On a client the
// key is predicted over its own copies of the vehicles around the player and the prompt names what that prediction
// picks, so they agree as far as the prediction does; the server judges the press last, on its own state, and a car
// at the edge of reach or of the 7 m/s limit can still be refused there.

import { circleVsObb, makeContact, segmentHitsAabb } from '../core/collision';
import { SWIM_DEPTH, WATER_Y } from '../world/constants';
import type { StaticWorld } from '../world/staticWorld';
import { MAX_STEP } from './characterPhysics';
import type { Character, Vehicle } from './entities';
import { isOwnCar } from './ownCar';
import { isTrailer, STREETCAR_DOORS, streetcarFront } from './specs';
import { vehicleObb } from './vehiclePhysics';
import type { PlayerView } from './viewState';

const contact = makeContact();
const obb = { x: 0, z: 0, hw: 0, hl: 0, h: 0 };

/** Boats: how far from the hull he can board one or step off it (m), and how high a deck he can climb to. */
export const BOARD_REACH = 3.2;
export const BOARD_RISE = 3;

/** While boarding, the feet stay where the climb began. A swimmer has to pull up to the rail first. */
export function boardsFromWater(y: number): boolean {
  return y <= WATER_Y - SWIM_DEPTH;
}

export function boatBoardTime(y: number): number {
  return boardsFromWater(y) ? 0.95 : 0.72;
}

/** The reach test covers the whole hull, including the bow and its surroundings. Give him time
 * to swim round to the open cockpit before the pull on the rail, without slowing nearby entry. */
export function boatApproachTime(c: Pick<Character, 'pos'>, v: Vehicle): number {
  const dx = c.pos.x - v.pos.x;
  const dz = c.pos.z - v.pos.z;
  const sn = Math.sin(v.heading);
  const cs = Math.cos(v.heading);
  const out = Math.max(0, Math.abs(cs * dx - sn * dz) - v.halfW - 1);
  const along = Math.max(0, Math.abs(sn * dx + cs * dz) - 0.85);
  return Math.min(0.95, Math.hypot(out, along) / 4.1);
}

export function boatBoardProgress(c: Pick<Character, 'pos' | 'enterTimer'>, v: Vehicle): number {
  const base = boatBoardTime(c.pos.y);
  const extra = boatApproachTime(c, v);
  const approach = base * 0.34 + extra;
  return c.enterTimer < approach ? 0.34 * c.enterTimer / approach : Math.min(1, (c.enterTimer - extra) / base);
}

export interface EntryPoint { x: number; z: number }
export interface EntryRoute { side: 1 | -1; points: EntryPoint[]; length: number }

/** The ground a walk to a door crosses. */
export type EntryWorld = Pick<StaticWorld, 'groundHeight' | 'freeGround'>;

/** What a search for an enterable vehicle looks at: the vehicles about and the world they stand in. */
export interface EntryHost {
  readonly vehicles: readonly Vehicle[];
  readonly world: EntryWorld;
}

/** A point in a vehicle's local frame (x to its left, z ahead) as a point on the ground. */
export function entryWorld(v: Vehicle, point: EntryPoint): EntryPoint {
  const s = Math.sin(v.heading);
  const c = Math.cos(v.heading);
  return { x: v.pos.x + c * point.x + s * point.z, z: v.pos.z - s * point.x + c * point.z };
}

/** A short swept walk, including body width: a sight ray alone misses thin posts and wall corners. */
function entrySegmentClear(world: EntryWorld, p: Character, v: Vehicle, a: EntryPoint, b: EntryPoint): boolean {
  const s = Math.sin(v.heading);
  const c = Math.cos(v.heading);
  const ax = a.x - v.pos.x;
  const az = a.z - v.pos.z;
  const bx = b.x - v.pos.x;
  const bz = b.z - v.pos.z;
  // The tiny tolerance lets a character already touching the body's physics
  // margin move away; it never permits a path through the vehicle itself.
  const bodyMargin = p.radius - 0.05;
  if (segmentHitsAabb(ax * c - az * s, ax * s + az * c, bx * c - bz * s, bx * s + bz * c,
    { minX: -v.halfW - bodyMargin, maxX: v.halfW + bodyMargin, minZ: -v.halfL - bodyMargin, maxZ: v.halfL + bodyMargin })) return false;
  const distance = Math.hypot(b.x - a.x, b.z - a.z);
  const samples = Math.max(1, Math.ceil(distance / 0.2));
  let ground = world.groundHeight(a.x, a.z, p.pos.y);
  for (let i = 1; i <= samples; i++) {
    const x = a.x + (b.x - a.x) * i / samples;
    const z = a.z + (b.z - a.z) * i / samples;
    const nextGround = world.freeGround(x, z, p.radius, true, false, ground);
    if (nextGround === null || WATER_Y - nextGround > 1 || Math.abs(nextGround - ground) > MAX_STEP) return false;
    ground = nextGround;
  }
  return true;
}

/** Whether the walk from `p` through `points` (in `v`'s frame) is clear of the vehicle's body and of obstacles. */
export function entryRouteClear(world: EntryWorld, p: Character, v: Vehicle, points: readonly EntryPoint[]): boolean {
  let previous: EntryPoint = p.pos;
  for (const point of points) {
    const next = entryWorld(v, point);
    if (!entrySegmentClear(world, p, v, previous, next)) return false;
    previous = next;
  }
  return true;
}

/** Both doors, directly or around either end. No general city pathfinding for a nearby car. */
export function entryRoute(world: EntryWorld, p: Character, v: Vehicle): EntryRoute | null {
  let best: EntryRoute | null = null;
  // A streetcar's section has one door, on the kerb's side, and only its free end can be walked round.
  const kerb = STREETCAR_DOORS[v.kind];
  for (const side of kerb === undefined ? ([1, -1] as const) : ([-1] as const)) {
    const door = { x: (v.halfW + 0.55) * side, z: kerb ?? 0.35 };
    const paths = [[door]];
    for (const end of [1, -1]) {
      if (kerb !== undefined && end * kerb <= 0) continue;
      const corner = { x: (v.halfW + 0.7) * side, z: (v.halfL + 0.7) * end };
      paths.push([corner, door], [{ x: -corner.x, z: corner.z }, corner, door]);
    }
    for (const points of paths) {
      let previous: EntryPoint = p.pos;
      let length = 0;
      for (const point of points) {
        const next = entryWorld(v, point);
        length += Math.hypot(next.x - previous.x, next.z - previous.z);
        previous = next;
      }
      if (length > 24 || (best && length >= best.length) || !entryRouteClear(world, p, v, points)) continue;
      best = { side, points, length };
    }
  }
  return best;
}

/**
 * Nearest vehicle whose body is in reach and has a walkable approach to a door; or a boat whose hull is within
 * BOARD_REACH of him (from the quay, a pier or the water: he steps or climbs straight in). Only boats when `swimming`.
 */
export function findEnterable(host: EntryHost, p: Character, swimming = false): Vehicle | null {
  let best: Vehicle | null = null;
  let bd = Infinity;
  for (const v of host.vehicles) {
    if (v.spec.class === 'boat') {
      if (v.removed || !v.drivable || v.speed > 3 || (v.driver && v.driver.isPlayer)) continue;
      const d = Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z);
      if (d > 12 || Math.abs(v.pos.y - p.pos.y) > BOARD_RISE) continue;
      vehicleObb(v, obb);
      if (!circleVsObb(p.pos.x, p.pos.z, BOARD_REACH, obb, contact)) continue;
      // (By how near its side is, as a short hull can lie beside the middle of a long one.)
      const near = v.halfW + BOARD_REACH - contact.depth;
      if (near < bd) {
        bd = near;
        best = v;
      }
      continue;
    }
    if (swimming) continue;
    if (v.removed || !v.drivable || v.airborne || v.speed > 7 || v.cover > 0) continue;
    if (isTrailer(v) && !rideable(host, v)) continue;
    const d = Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z);
    if (d > 12 || Math.abs(v.pos.y - p.pos.y) > 2.5) continue;
    vehicleObb(v, obb);
    if (!circleVsObb(p.pos.x, p.pos.z, 2.0, obb, contact)) continue;
    if (v.driver && v.driver.isPlayer) continue;
    if (d < bd && entryRoute(host.world, p, v)) {
      bd = d;
      best = v;
    }
  }
  return best;
}

/** How far apart (m) two hulls may lie for a step from one to the other. */
const STEP_ACROSS = 1.8;
const ALONG = [1, 0.6, 0.2, -0.2, -0.6, -1];

/**
 * The free boat lying alongside boat `v`, which whoever drives it can step across to, and where on his own gunwale he stands
 * for it; null where there is none within STEP_ACROSS.
 */
export function boatAlongside(vehicles: readonly Vehicle[], v: Vehicle): { boat: Vehicle; x: number; z: number } | null {
  let best: { boat: Vehicle; x: number; z: number } | null = null;
  let deepest = 0;
  const fx = Math.sin(v.heading);
  const fz = Math.cos(v.heading);
  for (const o of vehicles) {
    if (o === v || o.spec.class !== 'boat' || o.removed || !o.drivable || o.driver || o.speed > 1.5) continue;
    if (Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) > v.halfL + o.halfL + STEP_ACROSS) continue;
    vehicleObb(o, obb);
    for (const a of ALONG) for (const side of [1, -1]) {
      const x = v.pos.x + fx * a * v.halfL + fz * side * v.halfW;
      const z = v.pos.z + fz * a * v.halfL - fx * side * v.halfW;
      if (!circleVsObb(x, z, STEP_ACROSS, obb, contact) || contact.depth <= deepest) continue;
      deepest = contact.depth;
      best = { boat: o, x, z };
    }
  }
  return best;
}

/** Another vehicle than `v` covers (x, z), give or take a person's width. */
export function vehicleAt(vehicles: readonly Vehicle[], x: number, z: number, v: Vehicle): boolean {
  for (const o of vehicles) {
    if (o === v || o.removed) continue;
    if (o.pos.y > v.pos.y + 2 || o.pos.y + o.spec.height < v.pos.y) continue;
    if (Math.hypot(o.pos.x - x, o.pos.z - z) > 8) continue;
    vehicleObb(o, obb);
    if (circleVsObb(x, z, 0.45, obb, contact)) return true;
  }
  return false;
}

/** The nearest dry footing within BOARD_REACH of boat `v`'s hull that he can climb up to: a pier, the Marina deck, a quay, the beach. */
export function boatLanding(world: EntryWorld, vehicles: readonly Vehicle[], v: Vehicle): EntryPoint | null {
  const fx = Math.sin(v.heading);
  const fz = Math.cos(v.heading);
  let best: EntryPoint | null = null;
  let bd = Infinity;
  const consider = (x: number, z: number, d: number): void => {
    if (d >= bd) return;
    const ground = world.freeGround(x, z, 0.38, false, false, v.pos.y);
    if (ground === null || ground < WATER_Y || ground > v.pos.y + BOARD_RISE || vehicleAt(vehicles, x, z, v)) return;
    bd = d;
    best = { x, z };
  };
  for (let out = 0.6; out <= BOARD_REACH + 0.01; out += 0.4) {
    for (const along of [0, 0.35, -0.35, 0.7, -0.7]) {
      for (const side of [1, -1]) {
        const r = v.halfW + out;
        consider(v.pos.x + fz * side * r + fx * along * v.halfL, v.pos.z - fx * side * r + fz * along * v.halfL, out + Math.abs(along) * 0.5);
      }
    }
    for (const end of [1, -1]) consider(v.pos.x + fx * end * (v.halfL + out), v.pos.z + fz * end * (v.halfL + out), out + 0.3);
  }
  return best;
}

/** The boat F takes whoever drives `v` across to, out on the water: one alongside, with no pier or beach beside him to step onto instead. */
export function stepAcross(world: EntryWorld, vehicles: readonly Vehicle[], v: Vehicle): ReturnType<typeof boatAlongside> {
  if (v.spec.class !== 'boat' || v.speed >= 1.5) return null;
  const next = boatAlongside(vehicles, v);
  return next && !boatLanding(world, vehicles, v) ? next : null;
}

/** What F does in the boat he drives, where it is not simply getting off. */
export function acrossPrompt(world: EntryWorld, vehicles: readonly Vehicle[], slot: PlayerView): string | null {
  const v = slot.character.vehicle;
  if (!v || v.driver !== slot.character || slot.down || slot.controlLock > 0) return null;
  const next = stepAcross(world, vehicles, v)?.boat;
  return next ? `Press F to ${stolenBoat(next) ? 'steal' : 'step across to'} the ${next.spec.name}` : null;
}

/** The rear sections of a streetcar are for riding: while it stands, somebody drives it and there is a seat. */
function rideable(host: EntryHost, v: Vehicle): boolean {
  const front = streetcarFront(v);
  return v.speed < 0.6 && v.passengers.includes(null) && host.vehicles.some((o) => o.id === front && !o.removed && o.driver !== null);
}

/** Whether F can take a vehicle for `slot` now: he is on foot or swimming, up, and not locked out of control (a ride on AzurLink, a countdown). */
export function canTakeVehicle(slot: PlayerView): boolean {
  return slot.character.onFoot && !slot.down && slot.controlLock <= 0;
}

/** Whether taking `v` from its mooring is a theft: somebody's own, or the police's. The boats for hire are free to take. */
export function stolenBoat(v: Vehicle): boolean {
  return v.owner === 'moored' && !v.driver && (v.spec.police || v.spec.boat?.owned === true);
}

/**
 * What F does on foot beside `v`, which findEnterable picked: one with someone at the wheel is a carjacking, an empty
 * police vehicle a theft.
 */
export function enterPromptFor(v: Vehicle): string {
  if (isOwnCar(v) && !v.driver) return 'Press F to get in your truck';
  const name = v.spec.name;
  if (isTrailer(v)) return `Press F to ride the ${name}`;
  if (v.driver) return `Press F to carjack the ${name}`;
  if (v.spec.class === 'boat') return `Press F to ${stolenBoat(v) ? 'steal' : 'board'} the ${name}`;
  if (v.spec.class === 'bike') return `Press F to get on the ${name}`;
  // The controller's own test for the theft: a cruiser the police still own (one left at a roadblock), not one he has taken and left.
  if (v.owner === 'police') return `Press F to steal the ${name}`;
  return `Press F to get in the ${name}`;
}
