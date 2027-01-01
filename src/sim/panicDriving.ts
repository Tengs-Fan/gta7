// What a frightened driver does with his car that lane following does not: stand on the brakes and duck, reverse hard
// out of trouble, or swing the car round in the road in as many goes as it takes. DriverAI.update hands the wheel to
// the Manoeuvre it is given (DriverAI.manoeuvre) until it is over; sim/panic.ts decides who does which.
//
// Before each stretch the body is swept along the arc its wheels put it on (arcRoom), against walls, trees, vehicles,
// people, water and the edge of the road, and it stops short of whatever is there: nobody turns through a wall.

import { circleVsObb, makeContact, obbBounds, type AABB, type OBB } from '../core/collision';
import { lightProp, obbVsBox, type StaticCollider } from '../world/colliders';
import { clamp, wrapAngle } from '../core/math';
import { bodyGapAt, type DriverHost } from './driver';
import { LANE_W } from '../world/constants';
import { type Lane, laneDX, laneDZ, laneHeading, laneOffset, laneRight } from '../world/roads';
import type { Vehicle } from './entities';
import { steerLimit } from './vehiclePhysics';

const contact = makeContact();
const obb: OBB = { x: 0, z: 0, hw: 0, hl: 0, h: 0 };
const bounds: AABB = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };
/** Vehicles near enough to matter to the sweep under way. */
const near: Vehicle[] = [];
const gaps: number[] = [];

/** Spacing (m) of the poses the body is checked at along its arc. */
const ARC_STEP = 0.7;
/** Room (m) kept to other vehicles and to people. */
const CAR_ROOM = 0.25;
const PERSON_ROOM = 0.5;

/** The curve (1/m, positive to the right going forwards) full lock gives at `speed`, times `steer` (-1..1). */
function curveOf(v: Vehicle, steer: number, speed: number): number {
  return Math.tan(steer * steerLimit(v.spec, speed)) / (v.spec.length * 0.6);
}

/**
 * How far (m, `reach` at most) `v` can roll with the wheels turned `steer` (-1 left .. 1 right), forwards (`dir` 1) or
 * backwards (-1), before its body meets something: a wall or a tree (street furniture that breaks does not count), a
 * vehicle, someone on his feet or down, water, or, with `road`, before its middle leaves the road.
 */
export function arcRoom(host: DriverHost, v: Vehicle, steer: number, dir: 1 | -1, reach: number, road: boolean): number {
  const world = host.world;
  const curve = curveOf(v, steer, 3);
  const r = reach + v.halfL + v.halfW;
  near.length = 0;
  gaps.length = 0;
  for (const o of host.vehicles) {
    if (o === v || o.removed) continue;
    const span = r + o.halfL + o.halfW;
    if (Math.abs(o.pos.x - v.pos.x) > span || Math.abs(o.pos.z - v.pos.z) > span) continue;
    near.push(o);
    gaps.push(Math.min(CAR_ROOM, bodyGapAt(v, v.pos.x, v.pos.z, v.heading, o)) - 0.02);
  }
  obb.hw = v.halfW + 0.1;
  obb.hl = v.halfL + 0.1;
  const bottom = v.pos.y + 0.3;
  const top = v.pos.y + v.spec.height;
  const onRoad = road && world.isOnRoad(v.pos.x, v.pos.z);
  let x = v.pos.x;
  let z = v.pos.z;
  let h = v.heading;
  let blocked = false;
  const check = (c: StaticCollider) => {
    if (blocked || lightProp(c) || c.y1 < bottom || c.y0 > top) return;
    if (c.circle ? circleVsObb(c.cx, c.cz, c.r, obb, contact) : obbVsBox(obb, c, contact)) blocked = true;
  };
  for (let s = ARC_STEP; s <= reach + 1e-6; s += ARC_STEP) {
    x += Math.sin(h) * dir * ARC_STEP;
    z += Math.cos(h) * dir * ARC_STEP;
    h -= curve * dir * ARC_STEP;
    if ((onRoad && !world.isOnRoad(x, z)) || world.waterDepth(x, z) > -0.1) return s - ARC_STEP;
    obb.x = x;
    obb.z = z;
    obb.h = h;
    obbBounds(obb, bounds);
    world.grid.query(bounds.minX, bounds.minZ, bounds.maxX, bounds.maxZ, check);
    if (blocked) return s - ARC_STEP;
    for (let i = 0; i < near.length; i++) if (bodyGapAt(v, x, z, h, near[i]!) < gaps[i]!) return s - ARC_STEP;
    for (const c of host.characters) {
      if (c.removed || (c.state !== 'normal' && c.state !== 'knocked')) continue;
      const dx = c.pos.x - x;
      const dz = c.pos.z - z;
      if (dx * dx + dz * dz > 49 || !circleVsObb(c.pos.x, c.pos.z, PERSON_ROOM, obb, contact)) continue;
      return s - ARC_STEP;
    }
  }
  return reach;
}

/** The side (-1 left, 1 right) there is room on to swing the car round at speed; null when there is none. */
export function spinSide(host: DriverHost, v: Vehicle): 1 | -1 | null {
  const fx = Math.sin(v.heading);
  const fz = Math.cos(v.heading);
  const run = clamp(v.speed * 0.7, 4, 10);
  for (const side of [-1, 1] as const) {
    let ok = true;
    for (const [a, b] of [[run * 0.5, 1.5], [run, 3.5], [run * 0.8, 6]] as const) {
      const x = v.pos.x + fx * a - fz * b * side;
      const z = v.pos.z + fz * a + fx * b * side;
      if (!host.world.isFree(x, z, 1.6)) ok = false;
      for (const o of host.vehicles) if (ok && o !== v && !o.removed && !o.driver?.isPlayer && Math.hypot(o.pos.x - x, o.pos.z - z) < o.halfW + 2) ok = false;
    }
    if (ok) return side;
  }
  return null;
}

/** Works the pedals towards `target` m/s (negative: backwards). */
function pedals(v: Vehicle, target: number): void {
  const c = v.controls;
  const s = v.forwardSpeed;
  c.handbrake = false;
  c.throttle = 0;
  c.brake = 0;
  if (Math.abs(target) < 0.2) {
    if (Math.abs(s) < 0.7) c.handbrake = true;
    else if (s > 0) c.brake = clamp(0.35 + s * 0.12, 0, 1);
    else c.throttle = clamp(0.35 - s * 0.12, 0, 1);
    return;
  }
  // Going the other way still: the pedal for the way on brakes first.
  const err = (target - s) * Math.sign(target);
  const on = err > 0 ? clamp(err * 0.5 + 0.25, 0, 1) : 0;
  const off = err < -1 ? clamp(-err * 0.35, 0, 1) : 0;
  if (target > 0) {
    c.throttle = on;
    c.brake = off;
  } else {
    c.brake = on;
    c.throttle = off;
  }
}

/** `swerve` out of the way at speed, and back on his way; `aside` over to the kerb, and there he stops for a while. */
export type ManoeuvreKind = 'stop' | 'reverse' | 'turn' | 'spin' | 'swerve' | 'aside';
/** How far (m) to the left of the middle of `lane`'s road (x, z) is, going its way; on a country road too, whose line has no `pos`. */
export function leftOfMiddle(lane: Lane, x: number, z: number): number {
  return -laneRight(lane, x, z) - laneOffset(lane);
}

export type ManoeuvreResult = 'running' | 'done' | 'failed';

/** How often (s) the sweep is made afresh. */
const LOOK = 0.12;
/** A turn that takes more goes, or longer (s), than this is given up. */
const TURN_LEGS = 7;
const TURN_TIME = 13;
/** Reversing out: this far (m), at most this fast (m/s). */
export const REVERSE_OUT = 26;
const REVERSE_TOP = 8.5;

export class Manoeuvre {
  result: ManoeuvreResult = 'running';
  /** Seconds it has run, and metres covered since it began (reversing) or since the car last changed direction (turning). */
  t = 0;
  way = 0;
  private legs = 0;
  private dir: 1 | -1 = 1;
  private side: 1 | -1 = -1;
  private started = false;
  private room = 0;
  private look = 0;
  private still = 0;
  private readonly startHeading: number;
  /** Turning: the heading it is to end up on. */
  private readonly goal: number;

  /** `hurried`: a driver in fear of his life, who does not wait for a gap in the traffic and drives as fast as it goes. */
  constructor(
    private readonly host: DriverHost,
    private readonly v: Vehicle,
    readonly kind: ManoeuvreKind,
    private readonly hurried: boolean,
    /** Stopping: how long (s) he sits there after it. */
    private readonly wait = 0,
  ) {
    const lane = host.roads.nearestLane(v.pos.x, v.pos.z, v.heading);
    this.startHeading = lane.dist < 9 ? laneHeading(lane.lane, lane.s) : v.heading;
    this.goal = wrapAngle(this.startHeading + Math.PI);
  }

  update(dt: number): void {
    this.t += dt;
    this.look -= dt;
    this.still = Math.abs(this.v.forwardSpeed) < 0.25 ? this.still + dt : 0;
    this.way += Math.abs(this.v.forwardSpeed) * dt;
    this.room -= Math.abs(this.v.forwardSpeed) * dt;
    if (this.kind === 'stop') this.stop();
    else if (this.kind === 'reverse') this.reverse();
    else if (this.kind === 'spin') this.spin();
    else if (this.kind === 'swerve' || this.kind === 'aside') this.sideways();
    else this.turn();
  }

  /** The way his street runs where he is now: as where he began, unless it bends. */
  private streetWay(at: { lane: Lane; s: number; dist: number }): number {
    return at.lane.pts && at.dist < 9 ? laneHeading(at.lane, at.s) : this.startHeading;
  }

  private stop(): void {
    this.v.controls.steer = 0;
    pedals(this.v, 0);
    if (this.t >= this.wait && this.v.speed < 1) this.result = 'done';
    else if (this.t > this.wait + 6) this.result = 'failed';
  }

  /** Back the way he came, straight down his lane, as far as there is room. */
  private reverse(): void {
    const v = this.v;
    // Still rolling forwards: stopping first.
    if (v.forwardSpeed > 0.8) {
      v.controls.steer = 0;
      pedals(v, -1);
      this.way = 0;
      return;
    }
    // Back into line: the tail swings the way the wheels point, so the nose is turned to the side the car is out on.
    const at = this.host.roads.nearestLane(v.pos.x, v.pos.z, this.startHeading);
    const lane = at.lane;
    const out = -laneRight(lane, v.pos.x, v.pos.z);
    const err = wrapAngle(this.streetWay(at) + clamp(out * 0.14, -0.3, 0.3) - v.heading);
    const max = steerLimit(v.spec, v.forwardSpeed);
    const steer = clamp(Math.atan((err * 1.6 * v.spec.length * 0.6) / Math.max(2, Math.abs(v.forwardSpeed))) / max, -1, 1);
    v.controls.steer = steer;
    if (this.look <= 0) {
      this.look = LOOK;
      this.room = arcRoom(this.host, v, steer * 0.5, -1, 12, false);
    }
    const top = Math.min(REVERSE_TOP, v.spec.reverseSpeed * 0.9);
    const speed = this.room < 0.7 ? 0 : Math.min(top, Math.sqrt(2 * 6 * (this.room - 0.5)));
    pedals(v, -speed);
    if (this.way >= REVERSE_OUT) this.result = 'done';
    else if (this.still > 0.7 && this.t > 1) this.result = this.way > 5 ? 'done' : 'failed';
  }

  /** Across the road to a line of its own, at speed or slowing down to stand at the kerb. */
  private sideways(): void {
    const v = this.v;
    const at = this.host.roads.nearestLane(v.pos.x, v.pos.z, this.startHeading);
    const lane = at.lane;
    // Metres to the left of the middle of the road (the lanes of his way lie to its right).
    const mid = leftOfMiddle(lane, v.pos.x, v.pos.z);
    if (!this.started) {
      this.started = true;
      const half = lane.line.width / 2 - v.halfW - 0.5;
      this.room = this.kind === 'aside' ? this.besides(lane, at.s, half) : this.swerveTo(lane, at.s, mid, half);
    }
    const to = this.room;
    const err = wrapAngle(this.streetWay(at) + clamp((to - mid) * 0.16, -0.34, 0.34) - v.heading);
    v.controls.steer = clamp(-(Math.atan((err * 2.2 * v.spec.length * 0.6) / Math.max(3, v.speed)) / steerLimit(v.spec, v.forwardSpeed)) * 1.6, -1, 1);
    if (this.kind === 'swerve') {
      pedals(v, Math.max(v.forwardSpeed + 2, 10));
      if (Math.abs(to - mid) < 0.5 || this.t > 2.2) this.result = 'done';
      return;
    }
    const over = Math.abs(to - mid) < 0.6;
    pedals(v, over ? 0 : clamp(v.forwardSpeed - 2, 4, 14));
    if (v.speed > 0.8) this.legs = Math.round(this.t * 10);
    else if (this.t - this.legs / 10 > this.wait) this.result = 'done';
    if (this.t > 9) this.result = 'done';
  }

  /** The line he draws over to at the side of the road: the kerb, or the outer lane's edge where cars stand parked there. */
  private besides(lane: Lane, s: number, half: number): number {
    return lane.width < LANE_W && this.roomOn(lane, s, -half) < 30 ? -(laneOffset(lane) + lane.width / 2 - this.v.halfW) : -half;
  }

  /** How far (m, 60 at most) the line `to` m left of the middle of the road is clear of cars. */
  private roomOn(lane: Lane, s: number, to: number): number {
    const [dx, dz] = [laneDX(lane, s), laneDZ(lane, s)];
    let gap = 60;
    for (const o of this.host.vehicles) {
      if (o === this.v || o.removed || o.driver?.isPlayer) continue;
      const along = (o.pos.x - this.v.pos.x) * dx + (o.pos.z - this.v.pos.z) * dz;
      const across = leftOfMiddle(lane, o.pos.x, o.pos.z);
      if (Math.abs(across - to) < o.halfW + this.v.halfW + 0.4 && along > -8 && along < gap) gap = Math.max(0, along);
    }
    return gap;
  }

  /** The line (m to the left of the middle of the road) `v` swings over to: a lane's width to the side with more room. */
  private swerveTo(lane: Lane, s: number, mid: number, half: number): number {
    const free = (to: number) => (Math.abs(to) > half ? -1 : this.roomOn(lane, s, to));
    const left = free(mid + 3.2);
    const right = free(mid - 3.2);
    return Math.max(left, right) < 15 ? this.besides(lane, s, half) : left > right + 10 ? mid + 3.2 : right >= 0 ? mid - 3.2 : mid + 3.2;
  }

  /** Round at speed on the handbrake to face the other way: a police driver's, as the car he is after goes past. */
  private spin(): void {
    const v = this.v;
    if (!this.started) {
      this.started = true;
      this.side = spinSide(this.host, v) ?? -1;
    }
    const left = wrapAngle(this.goal - v.heading);
    const c = v.controls;
    // Positive steer turns right, which takes the heading down.
    c.steer = Math.abs(left) < 0.9 && Math.sign(left) === this.side ? 0.4 * this.side : this.side;
    c.handbrake = v.speed > 4 && Math.abs(left) > 0.9;
    c.brake = 0;
    c.throttle = Math.abs(left) < 1.6 ? 1 : 0.35;
    if (Math.abs(left) < 0.4) this.result = 'done';
    else if (this.t > 3 || (this.t > 0.6 && v.speed < 1.5)) this.result = 'failed';
  }

  /** Round in the road to face the other way: forwards on full lock, back on the other, and again, until he can drive off. */
  private turn(): void {
    const v = this.v;
    const host = this.host;
    if (!this.started) {
      v.controls.steer = 0;
      pedals(v, 0);
      if (v.speed > 2.2) return;
      if (this.look > 0) return;
      this.look = LOOK;
      if (!this.hurried && this.trafficComing()) {
        if (this.t > 6) this.result = 'failed';
        return;
      }
      // Towards the far side of the road, unless the car stands on it already; forwards unless something is right ahead.
      const lane = host.roads.nearestLane(v.pos.x, v.pos.z, this.startHeading).lane;
      const out = -laneRight(lane, v.pos.x, v.pos.z);
      this.side = out > lane.line.width * 0.45 ? 1 : -1;
      const ahead = arcRoom(host, v, this.side, 1, 6, true);
      const behind = arcRoom(host, v, -this.side, -1, 6, true);
      if (ahead < 1.2 && behind < 1.2) {
        this.result = 'failed';
        return;
      }
      this.dir = ahead >= 1.2 ? 1 : -1;
      this.room = this.dir > 0 ? ahead : behind;
      this.started = true;
      this.way = 0;
      this.still = 0;
      return;
    }
    const left = wrapAngle(this.goal - v.heading);
    if (Math.abs(left) < 0.5 && (this.dir > 0 || Math.abs(left) < 0.25)) {
      this.result = 'done';
      return;
    }
    if (this.t > TURN_TIME || this.legs > TURN_LEGS) {
      this.result = 'failed';
      return;
    }
    const steer = this.side * this.dir;
    v.controls.steer = steer;
    if (this.look <= 0) {
      this.look = LOOK;
      this.room = arcRoom(host, v, steer, this.dir, 9, true);
    }
    if (this.room < 0.6 || (this.still > 0.5 && this.way > 0.3)) {
      // As far as it goes this way: the other pedal, the other lock.
      if (Math.abs(v.forwardSpeed) > 0.4) {
        pedals(v, 0);
        v.controls.handbrake = false;
        return;
      }
      this.legs++;
      this.dir = this.dir > 0 ? -1 : 1;
      this.look = 0;
      this.room = 1;
      this.way = 0;
      this.still = 0;
      return;
    }
    // The wheels round before it rolls on.
    const set = Math.abs(v.steer - steer) < 0.5;
    const top = this.hurried ? 4.6 : 3;
    pedals(v, set ? this.dir * Math.min(top, Math.sqrt(2 * 5 * Math.max(0.1, this.room - 0.5))) : this.dir * 0.4);
  }

  /** Someone coming up either way fast enough to be here before the car is round. */
  private trafficComing(): boolean {
    const v = this.v;
    for (const o of this.host.vehicles) {
      if (o === v || o.removed || o.speed < 3) continue;
      const dx = v.pos.x - o.pos.x;
      const dz = v.pos.z - o.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 45 || d < 1) continue;
      if ((dx * o.vel.x + dz * o.vel.z) / d > d / 4) return true;
    }
    return false;
  }
}
