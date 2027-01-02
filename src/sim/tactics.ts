// How the police drive a chase (with sim.streetCrime.pursuit): who does what among the cars after a player on wheels,
// and where the next one comes from. PoliceSystem asks it about each pursuit.
//
// The player looks ahead, so that is where they work: one comes up beside him and leans on him or goes on past, into
// his line and onto the brakes; one coming towards him swings round on the handbrake as he goes by; one sits on his
// tail, and the rest string out behind. Each keeps his speed to the player's rather than flat out, picks his line
// through the traffic (weave.ts), and now and then takes a corner too fast. New cars come from roads out of his sight,
// round a corner behind him or timed to reach a junction as he does. A car that shakes them off all the same has
// GRACE s before the next one finds him: long enough to turn off and be gone.
//
// Everything is drawn from its own random generator.

import { kerbRoom } from './buses';
import { clamp } from '../core/math';
import { Rng } from '../core/rng';
import { type Lane, laneDist, laneDX, laneDZ, laneX, laneZ } from '../world/roads';
import type { DriverAI } from './driver';
import type { Vehicle } from './entities';
import { Manoeuvre, spinSide } from './panicDriving';
import type { PlayerSlot } from './playerSlot';
import type { Sim } from './sim';
import { policeForce } from './wanted';
import { Weave } from './weave';

/** Police cars wanted within NEAR m of a player driving away, per level. */
const WANTED_NEAR = [0, 1, 2, 3, 4, 5] as const;
const NEAR = 60;
/** At least this long (s) between two of them joining, and after he has shaken off the last one before another finds him. */
const JOIN_GAP = [0, 9, 4, 4, 3, 2.2] as const;
const GRACE = [0, 14, 12, 12, 4, 2] as const;
/**
 * Below four stars each car he has shaken off since he got the level puts the next one off by this share more: driving
 * well pays. Not at first: they come at him with all they have for PRESS s (per level), and that wears
 * off over EASE s.
 */
const SHAKEN_GAP = 1.1;
const SHAKEN_GRACE = 0.5;
const PRESS = [0, 10, 10, 16] as const;
const EASE = 18;
/** A car that was with him and is this far (m) from him again has been shaken off. */
const SHAKEN_AT = 95;
/** With him: this near (m). */
const WITH = 45;
/** A car beside him this long (s) turns in on him for PIT_TIME s, then goes on past him. */
const PIT_AFTER = 1.1;
const PIT_TIME = 0.9;
/** Going on past him to get in front takes at most this long (s). */
const PASS_TIME = 4;
/** In front of him: this far (m), for this long (s) between one stamp on the brakes and the next. */
const LEAD_GAP = 14;
const LEAD_FOR = 7;
/**
 * From BOX_LEVEL stars (with streetCrime.gunfights) they close him in together on a road wide enough for it: BOX_FIRST s after
 * he got there, and again BOX_EVERY s after the last. Those behind him seldom get past him through the traffic, so two come out
 * ahead of him, side by side down his road and slower than he is (abreast), and let him run up to them while the others keep
 * on his tail. Three or four near him then take a place each, in front, at either side and behind (boxIn), for FORM_TIME s at
 * most; once it is shut the one in front brakes the lot of them down for BOX_TIME s.
 * The way out: they keep to the pace he had a moment ago (PACE_LAG), so the brakes put those beside him past him; the one at
 * his shoulder can be shoved off; and when nothing of it holds for BOX_LOOSE s, or the time is up, they let go.
 */
const BOX_LEVEL = 4;
const BOX_FIRST = 9;
const BOX_EVERY = 15;
const FORM_TIME = 11;
const BOX_TIME = 6.5;
const BOX_LOOSE = 1.3;
/** Driving at least this fast (m/s), on a road at least this wide (m), with this many of them within BOX_REACH m. */
const BOX_PACE = 8;
const BOX_ROAD = 11;
const BOX_CARS = 3;
const BOX_REACH = 60;
/** The two ahead: at least and at most this far (m) off when they come out, at this pace (m/s), until he is this near (m); they wait for him AHEAD_FOR s at most, and the next two come AHEAD_AGAIN s after them. */
const AHEAD_MIN = 95;
const AHEAD_MAX = 340;
const AHEAD_PACE = 11;
const AHEAD_MET = 48;
const AHEAD_FOR = 24;
const AHEAD_AGAIN = 30;
/** How fast (m/s^2) those round him take up a change of his pace, and how hard the one in front brakes. */
const PACE_LAG = 7;
const BOX_BRAKE = 4.5;
/** Looking for a place to join in front of him this long (s) before one behind him will do. */
const AHEAD_TRIES = 2.5;
/** One coming towards him pulls the handbrake this long (s) before they meet. */
const SPIN_LEAD = 1.2;
/** The helicopter at three stars: on the scene this long (s), then away to refuel this long. */
export const HELI_SHIFT = 22;
export const HELI_AWAY = 55;

/** Times a lane's speed limit, and the sideways pull (m/s^2) taken in corners (the tyres hold about 25). */
const STREET = 3;
const CORNER = 17;

export type Role = 'tail' | 'flank' | 'lead' | 'side' | 'oncoming' | 'back' | 'box';

/** A place round him when they close him in. */
export type BoxPlace = 'front' | 'left' | 'right' | 'rear';

/** What one car after him is up to. */
interface Unit {
  role: Role;
  since: number;
  /** It has been with him, and since then been shaken off. */
  met: boolean;
  lost: boolean;
  leadAt: number;
  /** Seconds beside him, and until when he turns in on him or goes on past. */
  beside: number;
  pitUntil: number;
  restUntil: number;
  side: 1 | -1 | 0;
  /** When he next gets a corner wrong, and until when. */
  slipAt: number;
  slipUntil: number;
}

/** One player's chase. */
export class Chase {
  /** When the last car joined, and when one was last with him. */
  joinedAt = -Infinity;
  withAt = -Infinity;
  /** Since when the next one looks for a place to join (-Infinity: not looking). */
  seekFrom = -Infinity;
  /** Cars he has shaken off since he got to `level`. */
  shaken = 0;
  level = 0;
  since = 0;
  /** Seconds the helicopter has been on the scene. */
  heliOn = 0;
  /**
   * Closing him in: taking their places, or shut round him; until when, when they next try, who has which place, the speed
   * they bring him down to by now, his pace as they have it, and for how long it has not held.
   */
  box: 'off' | 'forming' | 'shut' = 'off';
  boxUntil = -Infinity;
  boxAt = Infinity;
  readonly places = new Map<Vehicle, BoxPlace>();
  boxSpeed = 0;
  pace = 0;
  loose = 0;
  /** The two sent out ahead of him, side by side, until when they wait for him, when the next two may go, and where down his road they make for. */
  readonly ahead = new Map<Vehicle, { x: number; z: number }>();
  aheadUntil = -Infinity;
  aheadAt = -Infinity;
  goal = { x: 0, z: 0 };
  /** Times it was shut round him. */
  boxes = 0;

  /** They are closing him in, or about to: no roadblock across that road now. */
  get boxing(): boolean {
    return this.box !== 'off' || this.ahead.size > 0;
  }
}

/** One of those after him as he sees it: how far off, how far along his way and to his left, and how much it goes his way. */
interface Seen {
  v: Vehicle;
  d: number;
  along: number;
  side: number;
  facing: number;
}

export interface Spot {
  lane: Lane;
  s: number;
  speed: number;
}

export class Tactics {
  private readonly rng: Rng;
  private readonly units = new WeakMap<Vehicle, Unit>();

  constructor(private readonly sim: Sim) {
    this.rng = new Rng(((sim.seed * 2654435789) ^ 0x74616374) >>> 0);
  }

  roleOf(v: Vehicle): Role | null {
    return this.units.get(v)?.role ?? null;
  }

  private unit(v: Vehicle): Unit {
    let u = this.units.get(v);
    if (!u) {
      const now = this.sim.time;
      u = { role: 'back', since: now, met: false, lost: false, leadAt: now, beside: 0, pitUntil: -1, restUntil: -1, side: 0, slipAt: now + this.rng.range(5, 14), slipUntil: -1 };
      this.units.set(v, u);
    }
    return u;
  }

  /**
   * Gives each of `cars` (the units driving after the player in `pv`) his part and his speed. Called every frame, the
   * parts dealt out by where each of them is. The player looks ahead, so that is where they go: up beside him, past
   * him and across his way with the brakes on; one coming towards him swings round on the handbrake as he goes by.
   */
  drive(chase: Chase, cars: readonly Vehicle[], pv: Vehicle, level: number, dt: number): void {
    const now = this.sim.time;
    const speed = Math.max(pv.speed, 0.1);
    const fx = pv.speed > 3 ? pv.vel.x / speed : Math.sin(pv.heading);
    const fz = pv.speed > 3 ? pv.vel.z / speed : Math.cos(pv.heading);
    const where: Seen[] = cars.map((v) => {
      const dx = v.pos.x - pv.pos.x;
      const dz = v.pos.z - pv.pos.z;
      return { v, d: Math.hypot(dx, dz), along: dx * fx + dz * fz, side: dx * fz - dz * fx, facing: Math.sin(v.heading) * fx + Math.cos(v.heading) * fz };
    });
    where.sort((a, b) => a.d - b.d || a.v.id - b.v.id);
    // How many come up beside him, and how many may be in front.
    let flanks = level >= 3 ? 2 : level >= 2 ? 1 : 0;
    // Never two in front: with others beside him that is a box he does not get out of, and no chase.
    let leads = 1;
    const beside = where.some((w) => w.d < 12 && Math.abs(w.along) < 6);
    const taken = new Set<number>();
    let tail = false;
    this.boxIn(chase, where, pv, fx, fz, level, dt);
    let k = 0;
    for (const w of where) {
      const { v } = w;
      const ai = v.ai!;
      const u = this.unit(v);
      if (w.d < WITH) {
        chase.withAt = now;
        u.met = true;
        u.lost = false;
      } else if (w.d > SHAKEN_AT && u.met && !u.lost) {
        u.lost = true;
        chase.shaken++;
      }
      if (ai.manoeuvre) continue;
      const place = chase.places.get(v);
      if (place) {
        u.role = 'box';
        u.beside = 0;
        u.pitUntil = u.restUntil = -1;
        this.takePlace(chase, w, place);
        this.tune(ai, v, w.d < 40 ? 45 : 26);
        ai.slip = false;
        continue;
      }
      // Down a side street in front of him, making for his road.
      const across = Math.sin(v.heading) * fz - Math.cos(v.heading) * fx;
      if (w.along > 12 && Math.abs(w.side) > 7 && across * w.side < 0 && Math.abs(w.facing) < 0.6) u.role = 'side';
      else if (w.facing < -0.35) u.role = 'oncoming';
      else if (w.along > (u.role === 'lead' ? 1 : 6) && w.facing > 0.35 && leads > 0) {
        if (u.role !== 'lead') u.leadAt = now;
        u.role = 'lead';
        leads--;
      } else if (flanks > 0 && w.d < 70 && (level >= 3 || (now - u.since) % 14 > 4)) {
        u.role = 'flank';
        flanks--;
      } else if (!tail) {
        u.role = 'tail';
        tail = true;
      } else u.role = 'back';
      const top = v.spec.maxSpeed * 0.96;
      let want: number;
      ai.station = null;
      ai.team = null;
      if (u.role === 'oncoming') {
        const meet = w.along / Math.max(1, speed - v.speed * w.facing);
        if (w.along < 0 ? w.d < 60 : meet < SPIN_LEAD && w.d < 45) {
          if (w.d < 26 && v.speed > 6.5 && spinSide(this.sim, v) !== null) ai.manoeuvre = new Manoeuvre(this.sim, v, 'spin', true);
          else if (w.along < 0) ai.manoeuvre = new Manoeuvre(this.sim, v, 'turn', true);
          if (ai.manoeuvre) continue;
        }
        want = w.d < 80 ? 12 : 26;
        // Down his own side of the road, not nose to nose.
        ai.station = { ahead: 0, side: w.side >= 0 ? 3.4 : -3.4 };
      } else if (u.role === 'side') {
        // Out of the side street as he gets there, and across in front of him: waiting for him if need be.
        const eta = w.along / speed - 1;
        want = clamp((Math.abs(w.side) - 5) / Math.max(0.4, eta), 2, 20);
        ai.station = { ahead: w.along + 8, side: 0 };
      } else if (u.role === 'lead') {
        // In front of him: into his line, a few lengths ahead, and after a while hard on the brakes. From further off
        // he lets him come.
        const check = (now - u.leadAt) % LEAD_FOR > LEAD_FOR - 1.2 && w.along < 25 && !beside;
        ai.station = { ahead: w.along + 14, side: w.along < 9 ? w.side : 0 };
        want = check ? speed - 12 : w.along < 45 ? speed + clamp((LEAD_GAP - w.along) * 0.6, -7, 5) : speed * 0.35;
      } else if (u.role === 'flank') {
        if (u.pitUntil > now) {
          // Leans in on his rear wheel.
          ai.station = { ahead: -1.4, side: 0 };
          want = speed + 3;
        } else {
          if (w.d > 14 || u.side === 0) u.side = taken.has(1) ? -1 : taken.has(-1) ? 1 : w.side >= 0 ? 1 : -1;
          taken.add(u.side);
          // Beside him for a moment, then either turns in on him or goes on past to get in front.
          const pass = u.restUntil > now;
          ai.station = { ahead: pass ? 16 : 2, side: 2.8 * u.side };
          want = speed + (pass ? 11 : clamp(4 + (2 - w.along) * 1.2, -3, 18));
          u.beside = Math.abs(w.along) < 4 && Math.abs(w.side) < 4.4 ? u.beside + dt : 0;
          if (u.beside > PIT_AFTER) {
            u.beside = 0;
            if (!pass && this.rng.chance(0.5)) u.pitUntil = now + PIT_TIME;
            u.restUntil = now + PIT_TIME + PASS_TIME;
          }
        }
      } else {
        // On his tail a car length or two off, closing up to nudge him now and then; the others strung out behind.
        const nudge = u.role === 'tail' && level >= 2 && (now + (v.id % 7)) % 9 < 1.3;
        const gap = u.role === 'tail' ? (nudge ? 3 : 10) : 16 + 8 * k++;
        want = speed + clamp((w.d - gap) * 0.7, -5, 15);
      }
      ai.maxSpeed = clamp(want, u.role === 'lead' ? 4 : u.role === 'side' ? 2 : 9, top);
      // Straight at him only from close up: further back the road is full of cars, and the way is round them.
      this.tune(ai, v, u.role === 'lead' || u.role === 'side' ? 45 : u.role === 'oncoming' ? 40 : 26);
      if (now >= u.slipAt && v.speed > 14) {
        u.slipUntil = now + 1.6;
        u.slipAt = now + this.rng.range(9, 24);
      }
      ai.slip = now < u.slipUntil;
    }
  }

  /** Down a street as fast as he needs, and round a corner on what the tyres hold (CORNER m/s^2), not beyond it; straight at him from `direct` m. */
  private tune(ai: DriverAI, v: Vehicle, direct: number): void {
    if (v.ai === ai && (ai.speedMul !== STREET || ai.cornering !== CORNER / (STREET * STREET))) {
      ai.speedMul = STREET;
      ai.cornering = CORNER / (STREET * STREET);
      ai.weave = new Weave();
      ai.replan();
    }
    ai.directFrom = direct;
  }

  /** Runs the box round him: when they set about it, who takes which place, when it is shut and when they let go. */
  private boxIn(chase: Chase, where: readonly Seen[], pv: Vehicle, fx: number, fz: number, level: number, dt: number): void {
    const now = this.sim.time;
    if (level < BOX_LEVEL || !this.sim.streetCrime.gunfights) {
      chase.box = 'off';
      chase.boxAt = Infinity;
      chase.places.clear();
      chase.ahead.clear();
      return;
    }
    if (chase.boxAt === Infinity) chase.boxAt = now + BOX_FIRST;
    chase.pace += clamp(pv.speed - chase.pace, -PACE_LAG * dt, PACE_LAG * 1.5 * dt);
    const fit = (w: Seen) => !w.v.ai!.manoeuvre && !w.v.destroyed && w.facing > 0.5 && w.d < BOX_REACH;
    if (chase.box === 'off') {
      if (now < chase.boxAt || pv.speed < BOX_PACE || !this.roomToBox(pv, fx, fz) || where.filter(fit).length < BOX_CARS) return;
      chase.box = 'forming';
      chase.boxUntil = now + FORM_TIME;
      chase.pace = pv.speed;
      chase.loose = 0;
    }
    for (const [v] of chase.places) if (!where.some((w) => w.v === v && fit(w))) chase.places.delete(v);
    // The one furthest up takes the front, the next ones the sides they are on, the last one his tail.
    const open = where.filter((w) => fit(w) && !chase.places.has(w.v));
    const has = (p: BoxPlace) => [...chase.places.values()].includes(p);
    const take = (p: BoxPlace, cost: (w: Seen) => number) => {
      if (has(p) || !open.length) return;
      let best = 0;
      for (let i = 1; i < open.length; i++) if (cost(open[i]!) < cost(open[best]!)) best = i;
      chase.places.set(open.splice(best, 1)[0]!.v, p);
    };
    take('front', (w) => Math.abs(w.along - 9) + Math.abs(w.side) * 0.5);
    take('left', (w) => Math.abs(w.along) + Math.abs(w.side - 2.7));
    take('right', (w) => Math.abs(w.along) + Math.abs(w.side + 2.7));
    take('rear', (w) => w.d);
    const at = (p: BoxPlace) => where.find((w) => chase.places.get(w.v) === p);
    const [front, left, right, rear] = [at('front'), at('left'), at('right'), at('rear')];
    const before = !!front && front.along > 3.5 && front.along < 15 && Math.abs(front.side) < 3.2;
    const by = (w: Seen | undefined) => !!w && Math.abs(w.along) < 5.5 && Math.abs(w.side) < 4.6;
    const behind = !!rear && rear.along < 0 && rear.d < 14;
    const holds = before && ((by(left) && by(right)) || ((by(left) || by(right)) && behind));
    if (chase.box === 'forming' && holds) {
      chase.box = 'shut';
      chase.boxes++;
      chase.boxUntil = now + BOX_TIME;
      chase.boxSpeed = pv.speed;
      chase.loose = 0;
      const caller = front!.v.driver;
      if (caller) this.sim.events.emit('callOut', { speaker: caller, line: 'boxed' });
    }
    if (chase.box === 'shut') {
      chase.boxSpeed = Math.max(2, Math.min(chase.boxSpeed, pv.speed + 3) - BOX_BRAKE * dt);
      chase.loose = holds ? 0 : chase.loose + dt;
    }
    if (now < chase.boxUntil && chase.loose < BOX_LOOSE) return;
    chase.box = 'off';
    chase.boxAt = now + BOX_EVERY;
    chase.places.clear();
  }

  /** Whether the road he is on is wide enough to close him in on, and leads on the way he goes. */
  private roomToBox(pv: Vehicle, fx: number, fz: number): boolean {
    const { lane, s, dist } = this.sim.roads.nearestLane(pv.pos.x, pv.pos.z, Math.atan2(fx, fz));
    return dist < 9 && lane.line.width >= BOX_ROAD && laneDX(lane, s) * fx + laneDZ(lane, s) * fz > 0.85;
  }

  /**
   * Two places side by side on his road ahead, out of his sight, for two that go the way he does until he comes up to them;
   * null while it is not time for it, or there is no such road.
   */
  abreast(chase: Chase, slot: PlayerSlot, level: number): [Spot, Spot] | null {
    const { sim } = this;
    const pv = slot.character.vehicle;
    if (level < BOX_LEVEL || !sim.streetCrime.gunfights || !pv || pv.speed < BOX_PACE || chase.boxing || sim.time < chase.boxAt || sim.time < chase.aheadAt) return null;
    // Not with a roadblock across the same road.
    const fx = pv.vel.x / pv.speed;
    const fz = pv.vel.z / pv.speed;
    if (!this.roomToBox(pv, fx, fz) || sim.roadblocks.roadblocks.some((rb) => rb.slot === slot.id && (rb.x - pv.pos.x) * fx + (rb.z - pv.pos.z) * fz > 0)) return null;
    for (const { lane, s } of this.onwards(pv, AHEAD_MIN, AHEAD_MAX)) {
      if (lane.lanesInDir < 2 || lane.line.width < BOX_ROAD || s < 8 || s > lane.length - 8) continue;
      const pair = sim.roads.lanesBetween(lane.from, lane.to).filter((l) => l.index < 2);
      if (pair.length < 2) continue;
      if (!pair.every((l) => this.free(slot, laneX(l, s), laneZ(l, s), AHEAD_MIN))) continue;
      const end = pair[0]!;
      const on = this.onwards(pv, AHEAD_MAX + 260, AHEAD_MAX + 260)[0] ?? { lane: end, s: end.length };
      chase.goal = { x: laneX(on.lane, on.s), z: laneZ(on.lane, on.s) };
      return [{ lane: pair[0]!, s, speed: AHEAD_PACE }, { lane: pair[1]!, s, speed: AHEAD_PACE }];
    }
    return null;
  }

  /** The two are out: they go on ahead of him until he is up with them. */
  sent(chase: Chase, cars: readonly Vehicle[]): void {
    chase.aheadUntil = this.sim.time + AHEAD_FOR;
    chase.aheadAt = this.sim.time + AHEAD_AGAIN;
    for (const v of cars) chase.ahead.set(v, chase.goal);
  }

  /** Drives one of the two ahead of him, if `v` is one: true while it is to keep on down the road. */
  goAhead(chase: Chase, v: Vehicle, pv: Vehicle | null): boolean {
    const goal = chase.ahead.get(v);
    if (!goal) return false;
    const ai = v.ai!;
    const d = pv ? Math.hypot(v.pos.x - pv.pos.x, v.pos.z - pv.pos.z) : 0;
    const before = pv ? (v.pos.x - pv.pos.x) * pv.vel.x + (v.pos.z - pv.pos.z) * pv.vel.z > 0 : false;
    if (!pv || d < AHEAD_MET || (!before && pv.speed > 4) || this.sim.time > chase.aheadUntil) {
      chase.ahead.delete(v);
      return false;
    }
    ai.target = null;
    ai.dest = goal;
    ai.station = null;
    ai.maxSpeed = AHEAD_PACE;
    ai.hold = false;
    return true;
  }

  /** Places down the road the player drives, straight on (or by the one turn there is), every 15 m from `from` to `to` m ahead of him. */
  private onwards(pv: Vehicle, from: number, to: number): Array<{ lane: Lane; s: number }> {
    const { roads } = this.sim;
    const on = roads.nearestLane(pv.pos.x, pv.pos.z, Math.atan2(pv.vel.x, pv.vel.z));
    const out: Array<{ lane: Lane; s: number }> = [];
    let lane: Lane | null = on.lane;
    let gone = -on.s;
    let next = from;
    for (let n = 0; lane && n < 14 && next <= to; n++) {
      for (; next <= to && next - gone <= lane.length; next += 15) out.push({ lane, s: next - gone });
      gone += lane.length;
      const turns: Lane['turns'] = lane.turns;
      lane = (turns.find((t) => t.kind === 'straight') ?? (turns.length === 1 ? turns[0] : undefined))?.to ?? null;
    }
    return out;
  }

  /** Where one of those closing him in goes, and how fast: at his place by the pace the player had a moment ago. */
  private takePlace(chase: Chase, w: Seen, place: BoxPlace): void {
    const ai = w.v.ai!;
    const shut = chase.box === 'shut';
    const top = w.v.spec.maxSpeed * 0.96;
    const keep = (along: number, hard: number) => chase.pace + clamp((along - w.along) * hard, -7, along - w.along > 12 ? 20 : 11);
    let want: number;
    if (place === 'front') {
      // Past him with room to spare, then into his line, and then down to a crawl.
      const past = w.along < 7;
      ai.station = { ahead: Math.max(w.along, 0) + 13, side: past ? (w.side >= 0 ? 3.4 : -3.4) : 0 };
      want = shut ? (w.along > 9 ? Math.min(chase.boxSpeed, chase.pace - 4) : chase.boxSpeed) : keep(9, 1.2);
    } else if (place === 'rear') {
      ai.station = { ahead: -7, side: 0 };
      want = keep(shut ? -6.5 : -9, 0.9);
    } else {
      // Beside him, a little back while they close up and shoulder to shoulder once it is shut.
      const sg = place === 'left' ? 1 : -1;
      const crossing = w.side * sg < 0.5 && w.along > -6;
      ai.station = { ahead: crossing ? -9 : 1.5, side: (shut ? 2.5 : 3.1) * sg };
      want = keep(crossing ? -9 : 0.5, 1.5);
    }
    ai.maxSpeed = clamp(want, 2, top);
    ai.team = chase.places;
  }

  /** Whether another car should join now, for a player driving away with `near` of them within NEAR m. */
  wantsJoin(chase: Chase, near: number, level: number): boolean {
    const now = this.sim.time;
    if (chase.level !== level) {
      if (level > chase.level) {
        chase.shaken = 0;
        chase.since = now;
      }
      chase.level = level;
    }
    const n = level < 4 ? chase.shaken * clamp((now - chase.since - PRESS[level]!) / EASE, 0, 1) : 0;
    if (near >= WANTED_NEAR[level]! || now - chase.joinedAt < (JOIN_GAP[level]! * (1 + SHAKEN_GAP * n)) / policeForce(level)) return false;
    // Shaken off (once there was one with him): nobody for a while.
    const since = now - chase.withAt;
    return since < 1 || since > (GRACE[level]! * (1 + SHAKEN_GRACE * n)) / policeForce(level);
  }

  /** One of those with him, as far as sending another goes: near him, and not falling back behind him for good. */
  static near(v: Vehicle, pv: Vehicle): boolean {
    const dx = v.pos.x - pv.pos.x;
    const dz = v.pos.z - pv.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > NEAR) return false;
    const behind = (dx * pv.vel.x + dz * pv.vel.z) / Math.max(1, pv.speed) < 0;
    return !behind || d < 30 || v.speed > pv.speed;
  }

  /** Where the next car joins, by turns from behind him and from a side street ahead; null when no place is out of sight. */
  joinAt(chase: Chase, slot: PlayerSlot, level: number): Spot | null {
    // At one star they come up from behind. From two they come at him from in front, where he sees them and where they
    // meet him (of those behind, most never catch up); only when nowhere there will do for AHEAD_TRIES s, from behind.
    const now = this.sim.time;
    if (level < 2) chase.seekFrom = -Infinity;
    else if (chase.seekFrom === -Infinity) chase.seekFrom = now;
    const spot = level < 2 ? (this.behind(slot) ?? this.crossing(slot)) : (this.crossing(slot) ?? (now - chase.seekFrom > AHEAD_TRIES ? this.behind(slot) : null));
    if (spot) {
      chase.joinedAt = now;
      chase.seekFrom = -Infinity;
    }
    return spot;
  }

  private free(slot: PlayerSlot, x: number, z: number, min: number): boolean {
    const sim = this.sim;
    const pp = slot.pos();
    if (Math.hypot(x - pp.x, z - pp.z) < min || sim.roadVisible(x, z)) return false;
    if (sim.players.length > 1 && sim.distToPlayer(x, z) < min) return false;
    // Not in the open behind his back either: round a corner, or a good way off.
    if (Math.hypot(x - pp.x, z - pp.z) < 95 && sim.world.lineOfSight(pp.x, 1.5, pp.z, x, 1.2, z)) return false;
    return sim.traffic.isClear(x, z, 9);
  }

  /** On a road behind him or beside him whose way on leads after him. */
  private behind(slot: PlayerSlot): Spot | null {
    const sim = this.sim;
    const pp = slot.pos();
    const pv = slot.character.vehicle;
    if (!pv) return null;
    const speed = Math.max(pv.speed, 1);
    const fx = pv.vel.x / speed;
    const fz = pv.vel.z / speed;
    const lanes = (pp.x < sim.world.bounds.landMinX ? sim.roads.lanes : sim.roads.gridLanes).filter((l) => laneDist(l, pp.x, pp.z) < 110);
    let best: Spot | null = null;
    let bd = Infinity;
    for (let tries = 0; tries < 40 && lanes.length > 0; tries++) {
      const lane = this.rng.pick(lanes);
      const s = this.rng.range(5, Math.max(6, lane.length - 8));
      const x = laneX(lane, s);
      const z = laneZ(lane, s);
      const dx = pp.x - x;
      const dz = pp.z - z;
      const d = Math.hypot(dx, dz);
      if (d < 45 || d > 130) continue;
      // Behind him, and its lane leading the way he goes or towards him.
      if (dx * fx + dz * fz < 12 || (laneDX(lane, s) * dx + laneDZ(lane, s) * dz) / d < 0.25) continue;
      if (d >= bd || !this.free(slot, x, z, 45)) continue;
      bd = d;
      const turn = laneDX(lane, s) * fx + laneDZ(lane, s) * fz < 0.7;
      const left = lane.length - s;
      best = { lane, s, speed: Math.min(speed + 5, 38, turn ? Math.sqrt(100 + 12 * left) : 99) };
    }
    return best;
  }

  /** On a side street of a junction ahead of him, as far from it as gets it there when he does. */
  private crossing(slot: PlayerSlot): Spot | null {
    const sim = this.sim;
    const roads = sim.roads;
    const pp = slot.pos();
    const pv = slot.character.vehicle;
    if (!pv || pv.speed < 6) return null;
    const ux = pv.vel.x / pv.speed;
    const uz = pv.vel.z / pv.speed;
    const on = roads.nearestLane(pp.x, pp.z, Math.atan2(ux, uz));
    let lane: Lane | null = on.lane;
    if (laneDX(lane, on.s) * ux + laneDZ(lane, on.s) * uz < 0.7) return null;
    const spots: Spot[] = [];
    for (let n = 0; n < 6 && lane; n++) {
      const node = roads.nodes[lane.to]!;
      const ahead = (node.x - pp.x) * ux + (node.z - pp.z) * uz;
      const t = ahead / pv.speed;
      if (t > 11 || ahead > 260) break;
      if (t > 1.6 && ahead > 30 && !roads.isBend(node)) {
        for (const turn of [1, 3]) {
          const side = node.neighbors[(lane.dir + turn) % 4]!;
          if (side < 0) continue;
          for (const l of roads.lanesBetween(side, node.id)) {
            for (const back of [16, 28, 42, 60]) if (l.length - back > 5 && back < (t - 0.5) * 18) spots.push({ lane: l, s: l.length - back, speed: Math.min(13, back / Math.max(1, t - 1)) });
          }
        }
      }
      lane = lane.turns.find((u) => u.kind === 'straight')?.to ?? null;
    }
    while (spots.length > 0) {
      const i = this.rng.int(0, spots.length - 1);
      const c = spots.splice(i, 1)[0]!;
      const x = laneX(c.lane, c.s);
      const z = laneZ(c.lane, c.s);
      if (this.free(slot, x, z, 30)) return c;
    }
    return null;
  }

  /** Everyday traffic makes room for a siren coming up behind it or towards it: over to the kerb, at a crawl. */
  makeWay(): void {
    const sim = this.sim;
    const sirens = sim.vehicles.filter((v) => !v.removed && v.siren && v.driver && v.speed > 7);
    for (const v of sim.vehicles) {
      const ai = v.ai;
      if (!ai || v.removed || v.owner !== 'traffic') continue;
      let near = false;
      for (const s of sirens) {
        const dx = v.pos.x - s.pos.x;
        const dz = v.pos.z - s.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 50 || d < 1) continue;
        // On its way: ahead of it, on its road.
        const along = (dx * s.vel.x + dz * s.vel.z) / s.speed;
        if (along > -3 && Math.sqrt(Math.max(0, d * d - along * along)) < 11) near = true;
      }
      const lane = near && ai.policy === 'traffic' ? ai.currentLane() : null;
      if (!lane) {
        // (A bus drawing up at its stop has an ease of its own.)
        if (!sim.buses.calls.has(v)) ai.ease = null;
        continue;
      }
      // Out of the middle lanes there is nowhere to pull over to: slower, and to the side of the lane.
      const outer = lane.index === lane.lanesInDir - 1;
      ai.ease = { cap: outer ? 3 : 6, shift: outer ? Math.max(0, kerbRoom(lane, v) - 0.15) : 0.5 };
    }
  }
}
