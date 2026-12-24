// The streetcars of a plan with a line for them (world/streetcar.ts; the grid and the Bend have none). One is three
// vehicles, a front, a middle and a rear section, each with its own body, so that whoever stands beside one, drives into
// one or shoots at one meets it as he would a bus. On the rails they stand where the track puts them and move as one, by
// the metres along it; the driver is not a DriverAI but `StreetcarSystem.drive`, which only ever goes and brakes.
// A front section somebody has stolen is off the rails: an ordinary heavy vehicle that pulls the other two behind it.

import { clamp, moveTowards, wrapAngle } from '../core/math';
import { makeBrain } from './brains';
import { hashInts } from '../world/layout';
import { axisOf, laneAlong } from '../world/roads';
import { streetcarStops, type StreetcarStop } from '../world/busStops';
import { streetcarLine, trackAt, trackNear, type StreetcarTrack } from '../world/streetcar';
import type { Character, Vehicle } from './entities';
import type { Sim } from './sim';
import { STREETCAR_DOORS, STREETCAR_KINDS } from './specs';
import type { SimSystem } from './systems';
import { updateDerived } from './vehiclePhysics';

/** From an end section's middle to its joint, and from joint to joint along the middle section (m). */
export const TO_JOINT = 4.3;
export const MIDDLE = 6;
/** An end section's two wheel sets stand this far either side of its middle (m). */
const TRUCK = 1.75;
/** From the nose to the front section's middle, to the rear one's, and to the tail (m). */
const FRONT = 3.9;
const REAR = FRONT + 2 * TO_JOINT + MIDDLE;
export const STREETCAR_L = REAR + FRONT;
/** What one weighs (kg): a car that runs into any of its sections runs into all of it. */
const MASS = 38000;
/** Pulled off the rails, a joint turns no further than this (rad). */
const JOINT_MOST = 0.9;

/** Its top speed (m/s), and how it starts, slows down and brakes in an emergency (m/s2). */
const TOP = 10.8;
const START = 1.0;
const SLOW = 1.15;
const HARD = 3.2;
/** What the people in it are leant over by in a bend (m/s2). */
const LEAN = 1.15;
/** It sees what stands in its way this far ahead (m), leaves this much room to it, and counts as its way so much either side of its middle. */
const SIGHT = 60;
const ROOM = 2.2;
const HALF = 1.25 + 0.3;
/** Its nose stops this far (m) short of the end of the lane at a red light. */
const LINE = 1.2;
/** At a stop its front door stands this far (m) short of the sign, as a bus's does. */
const SHORT = 1;
/** How long (s) it stands: at least, at most while somebody gets on or off, and at most to let the one ahead get away from it. */
const LEAST = 8;
const MOST = 16;
const SPACED = 30;
/** For a bus between it and the kerb it keeps its doors shut at most this long (s). */
const BUS_FIRST = 10;
/** Time (s) from its doors shutting to its moving off. */
const DOORS = 1.2;
/** Held at a crossing turn this long (s), it goes on the green with its bell and the others stop for it. */
const PATIENCE = 24;
/** Something nobody drives has stood on the rails this long (s): gone when nobody looks, and in view as far off (m) as a wreck may go. */
const TOWED = 40;
const TOWED_SEEN = 60;
/** The player's own car stays while he is this near it (m). */
const KEPT = 20;
/** A driver who has stood in its way this long (s) goes when nobody looks. */
const WEDGED = 45;
/** One out of service leaves the street as a wreck does, and this long (s) after there is another. */
const WRECK = 40;
const AGAIN = 25;
/** None appears nearer the player than this (m). */
const APPEARS = 90;
/** A player this near (m) to a stop waits at it: after SOON s one comes, from FROM[0] to FROM[1] m up the track. */
const WAITS = 14;
const SOON = 35;
const FROM = [110, 460] as const;
/** Cars in the lanes between its open doors and the kerb wait this far (m) behind its tail. */
const BEHIND = 1.5;

/** One streetcar: its sections from the front, and what holds them together. */
export class Train {
  /** Metres along the track of its nose and its speed (m/s); null once it is off the rails. */
  rails: { track: StreetcarTrack; way: 0 | 1; s: number; speed: number } | null;
  /** What the driver wants: this speed, by this rate (m/s2). */
  want = 0;
  rate = SLOW;
  /** The rear section's nearer place on the track in a bend, where the joints cut the corner (m). */
  private slack = 0;
  /** What the next stop is, how long it has stood there, and until when it waits after shutting its doors. */
  next = 0;
  stood = 0;
  leaves = 0;
  /** How long it has kept its doors shut at a stop for a bus beside it. */
  held = 0;
  /** How long it has stood short of a turn across others' way; what stands in its way and since when. */
  waited = 0;
  blocker: Vehicle | null = null;
  blockedSince = 0;
  rang = -Infinity;
  /** Out of service: on fire, blown up or without a driver, since when. */
  dead = -1;

  constructor(readonly cars: readonly [Vehicle, Vehicle, Vehicle], track: StreetcarTrack, way: 0 | 1, s: number) {
    this.rails = { track, way, s, speed: 0 };
    for (const v of cars) v.train = this;
  }

  get mass(): number {
    return MASS;
  }

  /** Someone of the streets' own at the controls: it stands for a reason and will go on. */
  get manned(): boolean {
    const d = this.cars[0].driver;
    return this.dead < 0 && !!d && d.alive;
  }

  /** One step of the whole of it: along the rails, or the rear ones after the front one, which has just moved by itself. */
  move(dt: number, sim: Sim): void {
    const r = this.rails;
    if (!r) {
      this.trail(dt, sim);
      return;
    }
    // What has run into any of its sections since the last step has pushed all of it.
    let pushed = 0;
    for (const v of this.cars) pushed += v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading) - v.forwardSpeed;
    r.speed = Math.max(0, moveTowards(r.speed + pushed, this.want, this.rate * dt));
    r.s = (r.s + r.speed * dt) % r.track.length;
    this.place(sim, dt);
  }

  /** Stands the sections on the track. */
  place(sim: Sim, dt = 0): void {
    const { track, s, speed } = this.rails!;
    const end = (at: number) => {
      const [a, b] = [trackAt(track, at + TRUCK), trackAt(track, at - TRUCK)];
      return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, h: Math.atan2(a.x - b.x, a.z - b.z) };
    };
    const f = end(s - FRONT);
    const ax = f.x - Math.sin(f.h) * TO_JOINT;
    const az = f.z - Math.cos(f.h) * TO_JOINT;
    let r = f;
    let [bx, bz] = [ax, az];
    for (let k = 0; k < 3; k++) {
      r = end(s - REAR + this.slack);
      bx = r.x + Math.sin(r.h) * TO_JOINT;
      bz = r.z + Math.cos(r.h) * TO_JOINT;
      this.slack = clamp(this.slack + Math.hypot(ax - bx, az - bz) - MIDDLE, -1, 2);
    }
    this.put(0, f.x, f.z, f.h, speed, dt, sim);
    this.put(1, (ax + bx) / 2, (az + bz) / 2, Math.atan2(ax - bx, az - bz), speed, dt, sim);
    this.put(2, r.x, r.z, r.h, speed, dt, sim);
  }

  private put(i: number, x: number, z: number, h: number, speed: number, dt: number, sim: Sim): void {
    const v = this.cars[i]!;
    v.angVel = dt > 0 ? clamp(wrapAngle(h - v.heading) / dt, -3, 3) : 0;
    v.pos.x = x;
    v.pos.z = z;
    v.pos.y = sim.world.groundHeight(x, z);
    v.heading = h;
    v.pitch = v.roll = 0;
    v.vel.x = Math.sin(h) * speed;
    v.vel.z = Math.cos(h) * speed;
    if (dt > 0) updateDerived(v, dt, this.want > speed + 0.1 ? 0.6 : 0);
    v.forwardSpeed = v.speed = speed;
    v.braking = this.want < speed - 0.05 || (speed < 0.05 && this.dead < 0);
  }

  /** Off the rails: each rear section's joint follows the one before it, and its wheels roll where it points. */
  private trail(dt: number, sim: Sim): void {
    for (let i = 1; i < 3; i++) {
      const v = this.cars[i]!;
      const { x, z, heading } = trailing(this.cars[i - 1]!, v, i as 1 | 2);
      v.angVel = clamp(wrapAngle(heading - v.heading) / dt, -3, 3);
      v.vel.x = clamp((x - v.pos.x) / dt, -30, 30);
      v.vel.z = clamp((z - v.pos.z) / dt, -30, 30);
      v.heading = heading;
      v.pos.x = x;
      v.pos.z = z;
      v.pos.y = sim.world.groundHeight(x, z);
      v.pitch = v.roll = 0;
      updateDerived(v, dt, 0);
      v.braking = this.cars[0].braking;
    }
  }

  /** Off the rails: a rear section something has pushed aside (a corner of a wall) holds the front one back. */
  tie(): void {
    if (this.rails) return;
    for (let i = 2; i > 0; i--) {
      const [before, v] = [this.cars[i - 1]!, this.cars[i]!];
      const back = i === 1 ? TO_JOINT : MIDDLE / 2;
      const mid = i === 1 ? MIDDLE / 2 : TO_JOINT;
      const ex = v.pos.x + Math.sin(v.heading) * mid - (before.pos.x - Math.sin(before.heading) * back);
      const ez = v.pos.z + Math.cos(v.heading) * mid - (before.pos.z - Math.cos(before.heading) * back);
      const e = Math.hypot(ex, ez);
      if (e < 0.002) continue;
      before.pos.x += ex / 2;
      before.pos.z += ez / 2;
      const against = Math.min(0, (before.vel.x * ex + before.vel.z * ez) / e);
      before.vel.x -= (ex / e) * against;
      before.vel.z -= (ez / e) * against;
    }
  }
}

interface Pose {
  readonly pos: { readonly x: number; readonly z: number };
  readonly heading: number;
}

/** Where a rear section `v` (the `i`th from the front) comes to behind the one `before` it: its joint on that one's end, and its wheels rolling where it points. */
export function trailing(before: Pose, v: Pose, i: 1 | 2): { x: number; z: number; heading: number } {
  const back = i === 1 ? TO_JOINT : MIDDLE / 2;
  const [jx, jz] = [before.pos.x - Math.sin(before.heading) * back, before.pos.z - Math.cos(before.heading) * back];
  // (From the joint to its middle, and to the wheels it rolls on.)
  const [mid, roll] = i === 1 ? [MIDDLE / 2, MIDDLE] : [TO_JOINT, TO_JOINT + TRUCK];
  const wx = v.pos.x - Math.sin(v.heading) * (roll - mid);
  const wz = v.pos.z - Math.cos(v.heading) * (roll - mid);
  const h = before.heading + clamp(wrapAngle(Math.atan2(jx - wx, jz - wz) - before.heading), -JOINT_MOST, JOINT_MOST);
  return { x: jx - Math.sin(h) * mid, z: jz - Math.cos(h) * mid, heading: wrapAngle(h) };
}

/** How fast it may go by the metres along a track: the bend its nose is in or comes to, and the one its tail is still in. */
const limits = new WeakMap<StreetcarTrack, Float32Array>();
function limitOf(track: StreetcarTrack): Float32Array {
  let out = limits.get(track);
  if (out) return out;
  const n = Math.ceil(track.length);
  const own = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [a, b] = [trackAt(track, i - 2), trackAt(track, i + 2)];
    const bend = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz)) / 4;
    own[i] = Math.min(TOP, Math.sqrt(LEAN / Math.max(1e-4, bend)));
  }
  out = own.map((_, i) => {
    let v = TOP;
    for (let k = 0; k <= STREETCAR_L; k++) v = Math.min(v, own[(i - k + 2 * n) % n]!);
    return v;
  });
  for (let round = 0; round < 2; round++) for (let i = n - 1; i >= 0; i--) out[i] = Math.min(out[i]!, Math.sqrt(out[(i + 1) % n]! ** 2 + 2 * SLOW * 0.85));
  limits.set(track, out);
  return out;
}

export class StreetcarSystem implements SimSystem {
  readonly id = 'streetcars';
  readonly slot = 'afterPlayers' as const;
  readonly trains: Train[] = [];
  readonly line: readonly [StreetcarTrack, StreetcarTrack] | null;
  readonly stops: readonly [readonly StreetcarStop[], readonly StreetcarStop[]] | null;
  /** When each track's missing one comes back. */
  private readonly again: [number, number] = [0, 0];
  private begun = false;
  private look = 0;
  /** Since when a player has waited at which of a track's stops. */
  private readonly waits = new Map<StreetcarStop, number>();
  /** Telemetry. */
  called = 0;

  constructor(private readonly sim: Sim) {
    this.line = streetcarLine(sim.world.roads);
    this.stops = this.line && streetcarStops(sim.world, sim.buses.stops);
  }

  reset(): void {
    this.trains.length = 0;
    this.begun = false;
    this.waits.clear();
  }

  update(sim: Sim, dt: number): void {
    if (!this.line) return;
    for (let i = this.trains.length - 1; i >= 0; i--) if (this.trains[i]!.cars.some((v) => v.removed)) this.drop(i);
    if (sim.ambient && sim.streetCrime.buses && sim.traffic.density > 0) this.keep(sim);
    this.look -= dt;
    const look = this.look <= 0;
    if (look) {
      this.look = 0.2;
      if (this.trains.length) this.send(sim);
    }
    for (const t of this.trains) {
      if (this.failed(sim, t)) continue;
      this.drive(sim, t, dt);
      if (look) this.holdOthers(sim, t);
    }
  }

  // ---------------------------------------------------------------------------
  // Which there are

  /** Two on each track at first, half of it apart; one that has gone comes back out of everyone's sight. */
  private keep(sim: Sim): void {
    const first = !this.begun;
    this.begun = true;
    this.line!.forEach((track, way) => {
      const here = this.trains.filter((t) => t.rails?.way === way);
      if (here.length >= 2 || (!first && sim.time < this.again[way as 0 | 1])) return;
      const from = (hashInts(sim.seed, 0x57ca, way) >>> 0) % track.length;
      for (let n = here.length; n < 2; n++) {
        const mates = this.trains.flatMap((t) => (t.rails?.way === way ? [t.rails.s] : []));
        let s = -1;
        for (let k = 0; k < track.length / 25 && s < 0; k++) {
          const at = (from + (n * track.length) / 2 + k * 25) % track.length;
          if (mates.every((m) => apart(track, m, at) > track.length / 5) && this.free(sim, track, at, first)) s = at;
        }
        if (s >= 0) this.put(way as 0 | 1, s);
      }
      this.again[way as 0 | 1] = sim.time + 2;
    });
  }

  /** Whoever waits on foot at a stop does not wait for half a round: one that nobody sees goes on from nearer by. */
  private send(sim: Sim): void {
    this.line!.forEach((track, way) => {
      for (const p of this.stops![way as 0 | 1]) {
        const at = trackAt(track, p.s);
        if (!sim.activePlayers().some((s) => !s.character.vehicle && Math.hypot(s.pos().x - at.x, s.pos().z - at.z) < WAITS)) {
          this.waits.delete(p);
          continue;
        }
        const since = this.waits.get(p) ?? sim.time;
        this.waits.set(p, since);
        const mine = this.trains.filter((t) => t.rails?.way === way && t.dead < 0);
        const to = (t: Train) => (noseAt(p) - t.rails!.s + track.length) % track.length;
        if (sim.time - since < SOON || mine.length === 0 || mine.some((t) => to(t) < FROM[1])) continue;
        const t = mine.reduce((a, b) => (to(a) > to(b) ? a : b));
        if (t.cars.some((v) => sim.distToPlayer(v.pos.x, v.pos.z) < APPEARS || sim.isVisible(v.pos.x, 2, v.pos.z) || v.occupants().some((c) => c.isPlayer))) continue;
        for (let d: number = FROM[0]; d < FROM[1]; d += 20) {
          const s = (noseAt(p) - d + track.length) % track.length;
          if (!this.free(sim, track, s, false)) continue;
          this.letGo(t);
          t.rails!.s = s;
          t.rails!.speed = 4;
          t.leaves = 0;
          t.place(sim);
          t.next = this.after(way as 0 | 1, s);
          break;
        }
      }
    });
  }

  /** The stop on a track that a nose at `s` comes to first. */
  private after(way: 0 | 1, s: number): number {
    return Math.max(0, this.stops![way].findIndex((p) => noseAt(p) > s + 5));
  }

  /** Nothing where one would stand, and nobody to see it come. */
  private free(sim: Sim, track: StreetcarTrack, s: number, first: boolean): boolean {
    for (let k = 0; k <= STREETCAR_L; k += STREETCAR_L / 3) {
      const p = trackAt(track, s - k);
      if (sim.distToPlayer(p.x, p.z) < APPEARS || (!first && sim.isVisible(p.x, 2, p.z)) || !sim.traffic.isClear(p.x, p.z, 9)) return false;
    }
    return true;
  }

  /** Puts one on a track, its nose `s` m along it. */
  put(way: 0 | 1, s: number): Train {
    const sim = this.sim;
    const track = this.line![way];
    // (Three in a row: a client knows by their numbers that they belong together, see streetcarFront.)
    const cars = STREETCAR_KINDS.map((k) => sim.spawnVehicle(k, 0, 0, 0)) as [Vehicle, Vehicle, Vehicle];
    const t = new Train(cars, track, way, ((s % track.length) + track.length) % track.length);
    for (const v of cars) {
      v.owner = 'traffic';
      v.persistent = true;
    }
    t.place(sim);
    sim.addDriver(cars[0], 'civilian', 'traffic').owner = 'traffic';
    cars[0].ai = null;
    t.next = this.after(way, t.rails!.s);
    this.trains.push(t);
    return t;
  }

  private drop(i: number): void {
    const t = this.trains[i]!;
    this.trains.splice(i, 1);
    this.letGo(t);
    for (const v of t.cars) this.sim.removeVehicle(v);
    this.again[t.rails?.way ?? this.short()] = this.sim.time + AGAIN;
  }

  private short(): 0 | 1 {
    const n = [0, 1].map((w) => this.trains.filter((t) => t.rails?.way === w).length);
    return n[0]! < n[1]! ? 0 : 1;
  }

  /** On fire, blown up, stolen or left standing: nobody drives it any more. It goes as a wreck does. */
  private failed(sim: Sim, t: Train): boolean {
    const front = t.cars[0];
    const d = front.driver;
    if (d?.isPlayer) {
      if (t.rails) this.letGo(t);
      t.rails = null;
      t.dead = -1;
      return true;
    }
    const broken = t.cars.some((v) => v.burning || v.destroyed);
    if (!broken && t.rails && d?.alive && d.state === 'inVehicle') return false;
    if (t.dead < 0) {
      t.dead = sim.time;
      this.letGo(t);
      t.want = 0;
      t.rate = HARD;
    }
    // Everyone gets out, once it stands: the driver, and whoever rides in it on foot from there.
    if (t.cars[0].speed < 0.5) {
      for (const v of t.cars) {
        for (const o of v.occupants()) {
          // (A player gets out when he likes.)
          if (!o.isPlayer) {
            const side = { x: v.pos.x - Math.cos(v.heading) * 2.1, z: v.pos.z + Math.sin(v.heading) * 2.1 };
            sim.unseat(o);
            const at = sim.world.findFreeSpot(side.x, side.z, 0.4, 6) ?? side;
            o.pos.x = at.x;
            o.pos.z = at.z;
            o.pos.y = sim.world.groundHeight(at.x, at.z);
            o.state = 'normal';
            o.owner = 'ped';
            o.brain ??= makeBrain('wander');
            if (broken) sim.peds.flee(o, v.pos.x, v.pos.z, null);
          }
        }
      }
    }
    if (sim.time - t.dead > WRECK) {
      const far = Math.min(...t.cars.map((v) => sim.distToPlayer(v.pos.x, v.pos.z)));
      if (far > 280 || (far > TOWED_SEEN && !t.cars.some((v) => sim.isVisible(v.pos.x, v.pos.y, v.pos.z)))) for (const v of t.cars) sim.removeVehicle(v);
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // Driving

  private drive(sim: Sim, t: Train, dt: number): void {
    const r = t.rails!;
    const { track } = r;
    const n = track.length;
    let want = limitOf(track)[Math.floor(r.s) % limitOf(track).length]!;
    let rate = SLOW;
    const stopIn = (d: number, most = SLOW) => {
      const v = d < 0.15 ? 0 : Math.sqrt(2 * most * 0.9 * Math.max(0, d));
      if (v >= want) return;
      want = v;
      rate = Math.max(rate, d > 0.3 ? Math.min(HARD, (r.speed * r.speed) / (2 * d) + 0.3) : HARD);
    };

    // The lights, and the turns across others' way.
    let turning = 0;
    let waits = false;
    for (let k = pieceAt(track, r.s), d = 0; d < SIGHT; k = (k + 1) % track.pieces.length) {
      const p = track.pieces[k]!;
      const left = (((p.to - r.s) % n) + n) % n;
      d = left;
      if (p.turn && p.turn.kind !== 'straight' && turning === 0 && left < 45) turning = p.turn.kind === 'left' ? -0.5 : 0.5;
      if (!p.lane) {
        if (left > n / 2) break;
        continue;
      }
      if (left > SIGHT) break;
      const turn = track.pieces[(k + 1) % track.pieces.length]!;
      const state = sim.roads.signalState(p.lane.to, axisOf(p.lane.dir), sim.time);
      const line = left - LINE;
      if (line < -LINE) continue;
      const red = state === 'red' || (state === 'yellow' && line > (r.speed * r.speed) / (2 * 2));
      const crosses = turn.turn !== null && turn.turn.kind !== 'straight';
      const shut = !red && line < 14 && (!this.exitClear(sim, t, turn.to) || (crosses && t.waited < PATIENCE && this.crossed(sim, t, k)));
      if (red || shut) stopIn(Math.max(0, line));
      if (shut && r.speed < 0.3) {
        waits = true;
        t.waited += dt;
      }
      break;
    }
    if (!waits && r.speed > 1.5) t.waited = 0;

    // Its next stop.
    const front = t.cars[0];
    const stops = this.stops![r.way];
    const stop = stops[t.next];
    if (stop) {
      const left = ((((noseAt(stop) - r.s) % n) + n * 1.5) % n) - n / 2;
      if (front.atStop >= 0) {
        t.stood += dt;
        const lead = Math.min(...this.trains.flatMap((o) => (o !== t && o.rails?.way === r.way ? [(o.rails.s - r.s + n) % n] : [])), n);
        const busy = t.cars.some((v) => sim.peds.life.boarding(v));
        if (this.trouble(sim, t) || (t.stood > LEAST && !(busy && t.stood < MOST) && !(lead < n / 4 && t.stood < SPACED))) {
          for (const v of t.cars) v.atStop = -1;
          t.leaves = sim.time + DOORS;
          t.next = (t.next + 1) % stops.length;
          this.letGo(t);
        }
        want = 0;
      } else if (left < -4 || sim.traffic.onTheClock) {
        // (Past it: a clock runs, or it came to life beyond it.)
        if (left < 3) t.next = (t.next + 1) % stops.length;
      } else {
        stopIn(Math.max(0, left));
        if (left < 0.6 && r.speed < 0.12) {
          // (A bus in the lane its people would cross goes first; but not for ever.)
          t.held += dt;
          if (t.held > BUS_FIRST || !this.busBeside(sim, t)) {
            for (const v of t.cars) v.atStop = stop.stop;
            t.stood = t.held = 0;
            this.called++;
          }
        }
      }
    }
    if (sim.time < t.leaves) want = 0;
    else if (t.leaves > 0) {
      t.leaves = 0;
      this.ring(sim, t, 0);
    }

    // What stands in its way.
    const ahead = front.atStop >= 0 ? null : this.wayAhead(sim, t);
    if (ahead) {
      const gap = ahead.d - ROOM;
      const v = Math.sqrt(2 * 1.6 * Math.max(0, gap) + ahead.v * ahead.v);
      if (gap < 0.2) {
        want = 0;
        rate = HARD;
      } else if (v < want) {
        want = v;
        rate = clamp((r.speed * r.speed - ahead.v * ahead.v) / (2 * gap) + 0.3, SLOW, HARD);
      }
      if (ahead.v < 1.5 && ahead.d < 8 + r.speed * 2.5) this.ring(sim, t, 'kind' in ahead.on ? 7 : 3.5);
    }
    // Somebody is getting in, at whichever door.
    if (sim.characters.some((c) => c.enterTarget?.train === t)) {
      want = 0;
      rate = HARD;
    }
    const o = ahead && r.speed < 0.3 && ahead.d < ROOM + 3 && 'kind' in ahead.on && !ahead.on.train ? ahead.on : null;
    if (o !== t.blocker) {
      t.blocker = o;
      t.blockedSince = sim.time;
    }
    if (o) this.clearWay(sim, t, o);
    t.want = want;
    t.rate = want > r.speed ? START : rate;
    for (const v of t.cars) v.steer = turning;
  }

  /** What is on its way within the distance it would need: how far off its nose, and how fast it goes the same way. */
  private wayAhead(sim: Sim, t: Train): { d: number; v: number; on: Vehicle | Character } | null {
    const r = t.rails!;
    const reach = Math.min(SIGHT, 9 + r.speed * 1.2 + (r.speed * r.speed) / (2 * SLOW));
    const nose = trackAt(r.track, r.s);
    let best: { d: number; v: number; on: Vehicle | Character } | null = null;
    let samples: Array<{ x: number; z: number; dx: number; dz: number }> | null = null;
    const path = () => (samples ??= Array.from({ length: Math.ceil(reach) + 1 }, (_, i) => trackAt(r.track, r.s + i)));
    for (const o of sim.vehicles) {
      if (o.removed || o.train === t) continue;
      const near = reach + o.halfL + 2;
      if ((o.pos.x - nose.x) ** 2 + (o.pos.z - nose.z) ** 2 > near * near) continue;
      const [sn, cs] = [Math.sin(o.heading), Math.cos(o.heading)];
      const p = path();
      for (let i = 0; i < p.length && (!best || i < best.d); i++) {
        const [x, z] = [p[i]!.x - o.pos.x, p[i]!.z - o.pos.z];
        if (Math.abs(x * cs - z * sn) > o.halfW + HALF - 0.1 || Math.abs(x * sn + z * cs) > o.halfL + 0.4) continue;
        best = { d: i, v: Math.max(0, o.vel.x * p[i]!.dx + o.vel.z * p[i]!.dz), on: o };
        break;
      }
    }
    for (const c of sim.characters) {
      if (c.removed || c.state === 'inVehicle' || !c.alive) continue;
      if ((c.pos.x - nose.x) ** 2 + (c.pos.z - nose.z) ** 2 > (reach + 3) ** 2) continue;
      const p = path();
      for (let i = 0; i < p.length && (!best || i < best.d); i++) {
        // (Where he is, and where he will be by the time it is there.)
        const w = clamp(i / Math.max(2, r.speed), 0, 1.4);
        const side = (k: number) => Math.abs((c.pos.x + c.vel.x * k - p[i]!.x) * p[i]!.dz - (c.pos.z + c.vel.z * k - p[i]!.z) * p[i]!.dx);
        if (Math.abs((c.pos.x - p[i]!.x) * p[i]!.dx + (c.pos.z - p[i]!.z) * p[i]!.dz) > 0.8 || Math.min(side(0), side(w)) > HALF + 0.05) continue;
        best = { d: i, v: 0, on: c };
        break;
      }
    }
    return best;
  }

  /** Room for all of it past a junction, whose far side is `to` m along its track: it does not stand across the others' way. */
  private exitClear(sim: Sim, t: Train, to: number): boolean {
    const { track } = t.rails!;
    for (const o of sim.vehicles) {
      if (o.removed || o.train === t || o.speed > 2) continue;
      const end = trackAt(track, to + STREETCAR_L / 2);
      if ((o.pos.x - end.x) ** 2 + (o.pos.z - end.z) ** 2 > (STREETCAR_L / 2 + 8) ** 2) continue;
      for (let k = 0; k <= STREETCAR_L + 1; k += 2) {
        const p = trackAt(track, to + k);
        const [x, z] = [p.x - o.pos.x, p.z - o.pos.z];
        if (Math.abs(x * Math.cos(o.heading) - z * Math.sin(o.heading)) < o.halfW + HALF && Math.abs(x * Math.sin(o.heading) + z * Math.cos(o.heading)) < o.halfL + 1) return false;
      }
    }
    return true;
  }

  /** Someone would come across it in the turn after piece `k`: from the other side, or in the lane it turns right over. */
  private crossed(sim: Sim, t: Train, k: number): boolean {
    const { track, s } = t.rails!;
    const at = track.pieces[k]!;
    const turn = track.pieces[(k + 1) % track.pieces.length]!;
    const lane = at.lane!;
    for (const o of sim.vehicles) {
      if (o.removed || o.train === t || o.destroyed) continue;
      const line = trackAt(track, at.to);
      const [dx, dz] = [o.pos.x - line.x, o.pos.z - line.z];
      if (dx * dx + dz * dz > 60 * 60) continue;
      const along = dx * line.dx + dz * line.dz;
      const right = -dx * line.dz + dz * line.dx;
      // Beside it at the light, about to go on where it turns right: they first.
      if (turn.turn!.kind === 'right' && o.driver && right > 1.8 && right < 1.8 + 3.7 * (lane.lanesInDir - 1) && along > -16 && along < 12 && Math.sin(o.heading) * line.dx + Math.cos(o.heading) * line.dz > 0.6) return true;
      if (o.speed < 1.5) continue;
      for (let time = 0; time <= 6; time += 0.5) {
        const [x, z] = [o.pos.x + o.vel.x * time, o.pos.z + o.vel.z * time];
        const nose = s + Math.min(3.8 * time, 0.5 * START * time * time + 1.5 * time);
        for (let m = Math.max(turn.from, nose - STREETCAR_L); m <= Math.min(turn.to, nose + 2); m += 2.5) {
          const p = trackAt(track, m);
          if ((p.x - x) ** 2 + (p.z - z) ** 2 < 3.2 * 3.2) return true;
        }
      }
    }
    return false;
  }

  /** What has stood on the rails for long goes as anything that blocks a junction does (TrafficSystem.towBlockers): not while somebody would see it from near by. */
  private clearWay(sim: Sim, t: Train, o: Vehicle): void {
    const since = sim.time - t.blockedSince;
    if (o.missionTag !== '' || o.owner === 'mission' || o.owner === 'police' || o.persistent || o.occupants().some((c) => c.isPlayer) || sim.characters.some((c) => c.enterTarget === o)) return;
    const d = sim.distToPlayer(o.pos.x, o.pos.z);
    const unseen = !sim.isVisible(o.pos.x, o.pos.y, o.pos.z);
    if (o.driver && !o.destroyed ? since > WEDGED && unseen && d > 25 : since > TOWED && (!o.usedByPlayer || d > KEPT) && (unseen || d > TOWED_SEEN)) sim.removeVehicle(o);
  }

  private trouble(sim: Sim, t: Train): boolean {
    const p = t.cars[0].pos;
    return sim.crowd.scenes.some((s) => s.kind === 'shots' && sim.time - s.last < 6 && Math.hypot(s.x - p.x, s.z - p.z) < 50);
  }

  /** Its bell, not again within `every` s. */
  private ring(sim: Sim, t: Train, every: number): void {
    if (sim.time - t.rang < Math.max(1, every)) return;
    t.rang = sim.time;
    sim.onHorn(t.cars[0]);
  }

  // ---------------------------------------------------------------------------
  // The others at its stops

  /** A bus stands or comes past between it and the kerb. */
  private busBeside(sim: Sim, t: Train): boolean {
    const r = t.rails!;
    const p = trackAt(r.track, r.s - STREETCAR_L / 2);
    return sim.vehicles.some((o) => {
      if (o.kind !== 'bus' || o.removed || o.destroyed || !o.driver) return false;
      const [x, z] = [o.pos.x - p.x, o.pos.z - p.z];
      const right = z * p.dx - x * p.dz;
      return right > 1 && right < 9 && Math.abs(x * p.dx + z * p.dz) < STREETCAR_L / 2 + o.halfL;
    });
  }

  /** While its doors stand open, whoever comes up in the lanes between it and the kerb waits behind it. */
  private holdOthers(sim: Sim, t: Train): void {
    const r = t.rails!;
    if (t.cars[0].atStop < 0) return;
    const piece = r.track.pieces[pieceAt(r.track, r.s)]!;
    const lane = piece.lane;
    if (!lane) return;
    const tail = trackAt(r.track, r.s - STREETCAR_L);
    for (const o of sim.vehicles) {
      const ai = o.ai;
      if (!ai || o.removed || o.train || !ai.obeyLights || (o.pos.x - tail.x) ** 2 + (o.pos.z - tail.z) ** 2 > 60 * 60) continue;
      // (By his own way: he may still have to come round a corner into the lane.)
      let left: number | null = null;
      for (const l of sim.roads.lanesBetween(lane.from, lane.to)) if (l.index > lane.index) left ??= ai.wayTo(l, laneAlong(l, tail.x, tail.z));
      if (left === null) continue;
      const gap = left - o.halfL - BEHIND;
      if (gap > 50 || (ai.behind?.train !== t && gap < (o.speed * o.speed) / (2 * 5) - 0.5)) continue;
      ai.behind = { cap: gap < 0.3 ? 0 : Math.sqrt(2 * 2.4 * gap), train: t };
    }
  }

  private letGo(t: Train): void {
    for (const v of t.cars) v.atStop = -1;
    for (const o of this.sim.vehicles) if (o.ai?.behind?.train === t) o.ai.behind = null;
  }
}

/** Where its nose stops for a stop (m along the track). */
export const noseAt = (p: StreetcarStop): number => p.s - SHORT + FRONT - STREETCAR_DOORS.streetcar!;

function apart(track: StreetcarTrack, a: number, b: number): number {
  const d = Math.abs(a - b) % track.length;
  return Math.min(d, track.length - d);
}

function pieceAt(track: StreetcarTrack, s: number): number {
  let [lo, hi] = [0, track.pieces.length - 1];
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (track.pieces[m]!.from <= s) lo = m;
    else hi = m - 1;
  }
  return lo;
}

/** Puts a streetcar's nose on the nearest track: for tests and tools. */
export function trackPlace(line: readonly [StreetcarTrack, StreetcarTrack], x: number, z: number): { way: 0 | 1; s: number } {
  const [a, b] = [trackNear(line[0], x, z), trackNear(line[1], x, z)];
  return a.d <= b.d ? { way: 0, s: a.s } : { way: 1, s: b.s };
}
