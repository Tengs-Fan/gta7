// Boats (class 'boat'): they float at WATER_Y, push with a propeller and steer with a rudder that needs way on, and
// run aground where the water gets shallower than their draft (beaches, quays, the piers, which are decks over the
// water). The sim's sea is flat: the waves drawn on it are presentation only (render/boatView.ts bobs the hull on
// them), so a boat's simulated height never depends on the sea state. Under sail it takes the wind from sim/weather.ts.

import { clamp, moveTowards, smoothstep, wrapAngle } from '../core/math';
import { WATER_Y } from '../world/constants';
import type { StaticWorld } from '../world/staticWorld';
import type { Vehicle } from './entities';
import { updateDerived, type VehiclePhysicsHost } from './vehiclePhysics';

/** Water drag on a moving hull: a constant part and one growing with the square of speed (m/s^2). */
const DRAG = 0.1;
const DRAG_SQ = 0.0004;
/** Extra drag with nobody aboard: a drifting boat comes to rest within a few metres. */
const ADRIFT_DRAG = 2.5;
/** Below this forward speed (m/s) the rudder loses its grip on the water; the outboard still swings the stern a little. */
const STEERAGE = 5;
const PIVOT = 0.3;
/** Extra drag (m/s^2) as the hull's shallowest point nears its draft: a boat slows before it grounds. */
const SHALLOW_DRAG = 8;
/** A boat whose centre stands in less than this share of its draft is on land: it does not move under its own power. */
const BEACHED = 0.5;

/** A boat that is fast works itself off at this speed (m/s), towards the deepest water this far (m) off. */
const OFF_SPEED = 0.8;
const OFF_LOOK = 0.7;

/** Against a pier or a quay the hull glances off along it: turned by the least of these (rad) that is clear, its bow brought round at this rate (rad/s per rad). */
const GLANCE = [0.35, -0.35, 0.8, -0.8, 1.2, -1.2, 1.5, -1.5];
const GLANCE_TURN = 1.2;
/** Lying alongside, it is fended off at up to this speed (m/s) as it turns. */
const FEND = 0.7;

/** What its sails are set for (m/s): a wind of this much drives a sailing boat with all its `sails`, up to this speed on top of its engine's. */
const FRESH = 6;
const SAIL_SPEED = 5;

/**
 * What the wind (m/s, the way it blows) does for a sailing boat heading along (fx, fz), 0..1: nothing within some 40 degrees of its eye, most
 * across it, less right before it. To whole metres a second, so a client whose weather came over the wire feels the same.
 */
export function sailDrive(wind: { x: number; z: number }, fx: number, fz: number): number {
  const wx = Math.round(wind.x);
  const wz = Math.round(wind.z);
  const w = Math.hypot(wx, wz);
  if (w < 1) return 0;
  const along = (fx * wx + fz * wz) / w;
  return Math.min(1, w / FRESH) * smoothstep(-0.85, -0.4, along) * (1 - 0.35 * smoothstep(0.55, 1, along));
}

/** Whether its mast would meet a bridge at (x, z): the deck is under its head. */
function mastBlocked(v: Vehicle, world: StaticWorld, x: number, z: number): boolean {
  const mast = v.spec.boat?.mast;
  return mast !== undefined && world.waterDepth(x, z, WATER_Y + mast) < 0;
}

/** Points of the hull checked for depth, in half lengths along and half widths across: bow, stern, corners, sides. */
const ALONG = [1, 0.7, 0.7, -1, -1, 0, 0, 0];
const ACROSS = [0, 1, -1, 1, -1, 1, -1, 0];

/** The shallowest water under the hull of `v` placed at (x, z) facing h (m; negative over land or a deck). */
export function hullDepth(v: Vehicle, world: StaticWorld, x: number, z: number, h: number): number {
  const fx = Math.sin(h);
  const fz = Math.cos(h);
  let min = Infinity;
  for (let i = 0; i < ALONG.length; i++) {
    const a = ALONG[i]! * v.halfL;
    const b = ACROSS[i]! * v.halfW;
    min = Math.min(min, world.waterDepth(x + fx * a - fz * b, z + fz * a + fx * b, WATER_Y));
  }
  return min;
}

/** Whether a boat may float at (x, z): deep enough under its centre that it is not on land. */
export function afloatAt(v: Vehicle, world: StaticWorld, x: number, z: number): boolean {
  return world.waterDepth(x, z, WATER_Y) >= (v.spec.boat?.draft ?? 0) * BEACHED;
}

/** The part of velocity `v` that carries on turned by `a` (rad, to its left), along x and along z. */
const turnedX = (v: { x: number; z: number }, a: number): number => (v.x * Math.cos(a) + v.z * Math.sin(a)) * Math.cos(a);
const turnedZ = (v: { x: number; z: number }, a: number): number => (v.z * Math.cos(a) - v.x * Math.sin(a)) * Math.cos(a);

export function stepBoat(v: Vehicle, dt: number, host: VehiclePhysicsHost, throttle: number, brake: number): void {
  const s = v.spec;
  const draft = s.boat?.draft ?? 0.4;
  const world = host.world;
  v.airborne = false;
  v.skid = 0;
  v.braking = false;
  v.reversing = false;
  if (v.destroyed) {
    // A wreck goes down like a car: the sinking path in stepVehicle takes it from the next step.
    v.inWater = true;
    v.sinkTimer = 0;
    updateDerived(v, dt, 0);
    return;
  }
  const oldX = v.pos.x;
  const oldZ = v.pos.z;
  const oldH = v.heading;
  if (!v.driver && v.vel.x === 0 && v.vel.z === 0 && v.angVel === 0 && v.pos.y === WATER_Y && throttle < 0.01 && brake < 0.01) {
    // Lying at its mooring: nothing moves it until something does.
    v.pitch = 0;
    v.roll = 0;
    updateDerived(v, dt, 0);
    return;
  }
  if (!afloatAt(v, world, oldX, oldZ)) {
    // On land (placed there, or a beach): it sits where it is.
    v.vel.x = 0;
    v.vel.z = 0;
    v.angVel = 0;
    v.pos.y = Math.max(WATER_Y, world.groundHeight(oldX, oldZ, WATER_Y));
    v.pitch = 0;
    v.roll = 0;
    updateDerived(v, dt, 0);
    return;
  }

  let fx = Math.sin(v.heading);
  let fz = Math.cos(v.heading);
  let vF = v.vel.x * fx + v.vel.z * fz;

  // Rudder: it bites in proportion to the way on (and backwards when going astern); at a standstill the outboard's
  // thrust still swings the boat a little.
  const way = clamp(Math.abs(vF) / STEERAGE, 0, 1);
  const turnRate = s.boat?.turnRate ?? 0.8;
  const yawTarget = -v.steer * turnRate * (way * Math.sign(vF || 1) + (1 - way) * (s.boat?.oars ? 0.48 : (s.boat?.pivot ?? PIVOT) * Math.max(throttle, brake)));
  v.angVel += (yawTarget - v.angVel) * Math.min(1, 2.5 * dt);
  // (Under power only: brought in to a pier with the engine off, it stays where it touches.)
  const pushing = throttle > 0.01 || (brake > 0.01 && vF < 0.1);
  v.heading = wrapAngle(v.heading + v.angVel * dt);
  if (hullBlocked(v, world, oldX, oldZ, oldH, oldX, oldZ, v.heading, draft)) {
    // Its stern or bow swings against the pier: whoever drives it fends off to the free side.
    const side = pushing ? [1, -1].find((k) => !hullBlocked(v, world, oldX, oldZ, oldH, oldX - fz * k * FEND * dt, oldZ + fx * k * FEND * dt, v.heading, draft)) : undefined;
    if (side === undefined) {
      v.heading = oldH;
      v.angVel = 0;
    } else {
      v.pos.x -= fz * side * FEND * dt;
      v.pos.z += fx * side * FEND * dt;
    }
  }

  fx = Math.sin(v.heading);
  fz = Math.cos(v.heading);
  const rx = -fz;
  const rz = fx;
  vF = v.vel.x * fx + v.vel.z * fz;
  let vR = v.vel.x * rx + v.vel.z * rz;

  let accel = 0;
  if (throttle > 0.01) accel += vF >= -0.5 ? throttle * s.accel * Math.max(0, 1 - (vF / s.maxSpeed) ** 2) : throttle * s.accel;
  if (brake > 0.01) {
    if (vF > 0.5) {
      accel -= brake * s.accel * 0.8;
      v.braking = true;
    } else {
      accel -= brake * s.accel * 0.5 * Math.max(0, 1 - (-vF / s.reverseSpeed) ** 2);
      v.reversing = vF < 0.3;
    }
  }
  if (v.burning) accel *= 0.7;
  if (s.boat?.sails && host.wind && throttle > 0.01) {
    const most = s.maxSpeed + SAIL_SPEED;
    accel += throttle * s.boat.sails * sailDrive(host.wind, fx, fz) * Math.max(0, 1 - (Math.max(0, vF) / most) ** 2);
  }
  vF += accel * dt;
  // Shallowing water drags at a hull heading into it (not at one backing out of it).
  const here = hullDepth(v, world, v.pos.x, v.pos.z, v.heading);
  const dir = vF >= 0 ? 0.5 : -0.5;
  const ahead = hullDepth(v, world, v.pos.x + fx * dir, v.pos.z + fz * dir, v.heading);
  const shallow = ahead < here ? clamp(1 - (here - draft) / draft, 0, 1) : 0;
  let drag = DRAG + DRAG_SQ * vF * vF + shallow * SHALLOW_DRAG;
  if (throttle < 0.01 && brake < 0.01) drag += s.brake;
  if (!v.driver) drag += ADRIFT_DRAG;
  vF = moveTowards(vF, 0, drag * dt);
  vR = moveTowards(vR, 0, (s.grip + (v.driver ? 0 : ADRIFT_DRAG)) * dt);
  v.vel.x = fx * vF + rx * vR;
  v.vel.z = fz * vF + rz * vR;

  let nx = v.pos.x + v.vel.x * dt;
  let nz = v.pos.z + v.vel.z * dt;
  const meets = (x: number, z: number): boolean => hullBlocked(v, world, v.pos.x, v.pos.z, v.heading, x, z, v.heading, draft) || mastBlocked(v, world, x, z);
  if (meets(nx, nz)) {
    // Aground, or against a quay or a pier: it slides along it where it can, or stops there and can back off into deeper water.
    const sp = Math.hypot(v.vel.x, v.vel.z);
    const turn = !pushing ? undefined : GLANCE.find((a) => !meets(v.pos.x + turnedX(v.vel, a) * dt, v.pos.z + turnedZ(v.vel, a) * dt));
    const into = turn === undefined ? sp : sp * Math.abs(Math.sin(turn));
    if (into > 4) host.onVehicleImpact(v, null, into * 0.5, oldX + (v.vel.x / sp) * v.halfL, oldZ + (v.vel.z / sp) * v.halfL);
    if (turn === undefined) {
      nx = v.pos.x;
      nz = v.pos.z;
      v.vel.x *= -0.1;
      v.vel.z *= -0.1;
    } else {
      const [vx, vz] = [turnedX(v.vel, turn), turnedZ(v.vel, turn)];
      nx = v.pos.x + vx * dt;
      nz = v.pos.z + vz * dt;
      v.vel.x = vx;
      v.vel.z = vz;
      const h = wrapAngle(v.heading + turn * Math.sign(vF || 1) * GLANCE_TURN * dt);
      if (!hullBlocked(v, world, v.pos.x, v.pos.z, v.heading, nx, nz, h, draft)) v.heading = h;
    }
  }
  if (vF === 0 && (throttle > 0.01 || brake > 0.01)) {
    // Fast along a beach or across a narrow channel, where the shallows hold it whichever way the engine pushes: the sea
    // lifts it off sideways, bit by bit.
    let most = here;
    for (let a = 0; a < 8; a++) {
      const [ox, oz] = [Math.sin((a * Math.PI) / 4), Math.cos((a * Math.PI) / 4)];
      const d = hullDepth(v, world, oldX + ox * OFF_LOOK, oldZ + oz * OFF_LOOK, v.heading);
      if (d <= most) continue;
      most = d;
      nx = oldX + ox * OFF_SPEED * dt;
      nz = oldZ + oz * OFF_SPEED * dt;
    }
  }
  const b = world.bounds;
  v.pos.x = clamp(nx, b.worldMinX + 5, b.worldMaxX - 5);
  v.pos.z = clamp(nz, b.worldMinZ + 5, b.worldMaxZ - 5);
  v.pos.y = WATER_Y;
  v.vy = 0;
  v.pitch = 0;
  v.roll = 0;
  updateDerived(v, dt, throttle);
}

/**
 * Moving the hull from (x0, z0, h0) to (x1, z1, h1) takes it into water shallower than its draft (or onto land or under a
 * deck): its shallowest point there is under the draft and shallower than before. Into deeper water it always goes.
 */
function hullBlocked(v: Vehicle, world: StaticWorld, x0: number, z0: number, h0: number, x1: number, z1: number, h1: number, draft: number): boolean {
  const d1 = hullDepth(v, world, x1, z1, h1);
  if (d1 >= draft) return false;
  return d1 < hullDepth(v, world, x0, z0, h0) - 1e-6;
}
