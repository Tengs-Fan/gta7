// Getting into and out of cars, as drawn. The simulation seats someone the moment he is at the door and stands him beside
// it the moment he leaves: here he walks up to it at a person's pace, opens it, goes in hips first with his legs after
// him, and shuts it, a second or so behind the simulation; the same backwards to get out. Someone dragged out goes the
// same way, faster. CrowdView draws him from the Passage; the doors swing here (VehicleView.setDoors).
import { clamp, lerp, moveTowards, smoothstep, wrapAngle } from '../../core/math';
import type { Character, Vehicle } from '../../sim/entities';
import { seatSide } from '../../sim/pose';
import { WATER_Y } from '../../world/constants';
import type { BoatExit } from './boatBoarding';
import { bikeModel } from '../bikeModels';
import { DOOR_OPEN, type DoorPlace } from '../carDoors';
import { BUS_GRAB, BUS_SLIDE } from '../busDoors';
import { inStreetcar, seatOf, STREETCAR_FLOOR } from '../streetcarSeats';
import { cabinLayout, drawnView } from '../vehicleView';
import { STREETCAR_DOORS } from '../../sim/specs';
import { BESIDE } from './riding';

/** Going in: the door is open and he waits for whoever holds the seat (s); all of it. */
const IN_OPEN = 0.42;
const IN_ALL = 1.5;
const OUT_ALL = 1.3;
/** He is on his feet outside, and may walk off (s). */
const OUT_STOOD = 0.82;
/** He walks up to the door at this pace (m/s), or faster to be there this long (s) after the simulation has him seated. */
const PACE = 4.4;
const LAG = 0.35;
/** The same up the steps of a bus or a tractor (climbed): all of it in and out, and on his feet outside. */
const CLIMB_IN = 2.3;
const CLIMB_OUT = 1.6;
const CLIMB_STOOD = 1.28;
/** Lead-ins and durations of the step animation, to and from the driver's seat. */
const CLIMB_ON = 0.38;
const CLIMB_UP = 1.45;
const CLIMB_OFF = 0.12;
const CLIMB_DOWN = 1.15;
/** Its front door is as much as half a bus away from where the simulation has him get in: there within this (s), unless it drives off first. */
const BUS_LAG = 1.3;
/** Onto a motorbike and off it, a leg over the tail (riding.ts), and how far he is before the simulation has him seated. */
const BIKE_IN = 1.45;
const BIKE_OUT = 1.2;
const BIKE_WAIT = 0.12;
/** Into a streetcar and out of it he walks, at this pace (m/s): up the step, and through the car to his seat; so long (s) out. */
const ABOARD = 1.5;
const STEP_OUT = 1.15;
/** Passages are drawn within this far of the camera (m). */
const RANGE = 45;
/** A door left open is drawn so within this far of the camera (m), and falls shut once the car goes this fast (m/s). */
const LEFT_RANGE = 120;
const FALLS_SHUT = 5;
/** How fast a door swings (rad/s). */
const SWING = 5.5;
/** Pneumatic door, about three eighths of a second between its stops. */
const BUS_SWING = 4;

export interface Passage {
  readonly v: Vehicle;
  readonly seat: number;
  /** Which door: its side (+1 the car's left) and place in the row (0 front). */
  side: 1 | -1;
  readonly k: number;
  place: DoorPlace;
  /** Going in (1) or out (-1), for how long, and since when the simulation has him in the seat. */
  readonly dir: 1 | -1;
  t: number;
  seated: number;
  /** Walking up to the door: where he is, how fast he goes and which way, in the car's frame. */
  walking: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  /** How high he walks over the street (m), and whether he is past a streetcar's door. */
  y: number;
  inside: boolean;
  readonly trail: Array<[number, number]>;
  /** At the bus's middle, and on his way to its door. */
  round: boolean;
  /** Dragged out. */
  readonly pulled: boolean;
  /** 0 on his feet outside .. 1 in the seat: his hips (all of him, evenly, where he climbs), and the foot nearer the seat and the other. */
  hips: number;
  inner: number;
  outer: number;
  /** How far the door stands open (rad). */
  open: number;
  /** How long whoever sat there has been on his way out by his hand (s), 0 before; -1 with nobody to pull out. */
  pull: number;
  frame: number;
}

interface Swing {
  v: Vehicle;
  k: number;
  side: 1 | -1;
  angle: number;
  want: number;
  most: number;
  /** Stands open by itself for this long yet (s). */
  stay: number;
}

interface Last {
  v: Vehicle | null;
  exit?: BoatExit;
  seat: number;
  x: number;
  z: number;
  frame: number;
}

/** Got into and out of as drawn here; a boat is stepped into. */
const passable = (v: Vehicle): boolean => v.spec.class === 'car' || v.spec.class === 'bike';

/** (x, z) in the car's frame. */
function local(v: Vehicle, x: number, z: number): [number, number] {
  const [dx, dz] = [x - v.pos.x, z - v.pos.z];
  const [s, c] = [Math.sin(v.heading), Math.cos(v.heading)];
  return [dx * c - dz * s, dx * s + dz * c];
}

export class Boarding {
  /** Pneumatics and latch timed to the actual travel of the paired leaves. */
  onBusDoor?: (v: Vehicle, cue: 'open' | 'close' | 'latch') => void;
  private readonly passages = new Map<Character, Passage>();
  private readonly last = new Map<Character, Last>();
  private readonly swings = new Map<string, Swing>();
  private readonly doors = new Map<Vehicle, Swing[]>();
  private frame = 0;
  private dt = 0;
  /** The other cars, for doors that would open into one; and whether a point is in a wall. */
  cars: readonly Vehicle[] = [];
  blocked: ((x: number, y: number, z: number) => boolean) | null = null;

  begin(dt: number): void {
    this.frame++;
    this.dt = dt;
    for (const s of this.swings.values()) {
      s.stay = Math.max(0, s.stay - dt);
      s.want = s.stay > 0 ? s.most : 0;
    }
  }

  reset(): void {
    this.passages.clear();
    this.last.clear();
    for (const s of this.swings.values()) drawnView(s.v)?.setDoors([]);
    this.swings.clear();
    this.doors.clear();
  }

  boatExit(c: Character): BoatExit | undefined {
    return this.last.get(c)?.exit;
  }

  /** Follows `c` for a frame, seen or not; how he goes in or out, or null when he does neither. */
  follow(c: Character, camX: number, camZ: number): Passage | null {
    const was = this.last.get(c);
    const v = c.state === 'inVehicle' ? c.vehicle : null;
    const now: Last = was ?? { v: null, seat: 0, x: 0, z: 0, frame: -1 };
    const [px, pz, pv, ps] = [now.x, now.z, now.v, now.seat];
    const fresh = now.frame !== this.frame - 1;
    now.frame = this.frame;
    now.v = v;
    now.seat = c.seat;
    now.x = c.pos.x;
    now.z = c.pos.z;
    if (!was) this.last.set(c, now);
    let p = this.passages.get(c);
    if (p && (p.v.removed || p.v.destroyed || c.state === 'dead' || c.state === 'swimming' || p.v.pos.y - c.pos.y > 2)) p = this.stop(c);
    if ((c.pos.x - camX) ** 2 + (c.pos.z - camZ) ** 2 > RANGE * RANGE) {
      if (now.exit) delete now.exit;
      return this.stop(c) ?? null;
    }
    // The simulation puts him safely beside the boat immediately. Draw the step across from his old seat.
    if (!fresh && pv?.spec.class === 'boat' && !pv.destroyed && !pv.removed && (c.state === 'normal' || c.state === 'swimming')) {
      const [x, z] = local(pv, c.pos.x, c.pos.z);
      const distance = Math.hypot(x, z);
      if (distance <= pv.halfL + 3.3) {
        const wet = (c.pos.y <= WATER_Y && !c.onGround) || c.state === 'swimming';
        now.exit = { v: pv, seat: ps, wet, yaw: Math.atan2(x, z), t: 0, duration: wet ? 0.56 : 0.58 + 0.065 * distance };
      }
    }
    if (now.exit) {
      const e = now.exit;
      e.t += this.dt / e.duration;
      if (e.t >= 1 || e.v.removed || e.v.destroyed || (c.state !== 'normal' && c.state !== 'swimming') || c.aiming) delete now.exit;
    }
    if (c.state === 'entering') {
      const to = c.enterTarget;
      if (!to || !passable(to)) return null;
      if (!p || p.dir < 0 || p.v !== to) p = this.start(c, to, 0, 1, c.pos.x, c.pos.z, false);
      if (p) this.approach(p, c);
    } else if (v) {
      if (!passable(v)) p = this.stop(c);
      else if (p && (p.dir < 0 || p.v !== v)) p = this.stop(c);
      // (The player is seated without 'entering' only by the game itself: there he sits, with no way to have come.)
      else if (!p && !fresh && !pv && c.role !== 'player' && Math.hypot(px - v.pos.x, pz - v.pos.z) < v.halfL + 2.5 && v.speed < 3) p = this.start(c, v, c.seat, 1, px, pz, false);
      if (p?.walking && (v.kind === 'bus' ? v.speed > 2 : inStreetcar(v) && !p.inside && v.speed > 1)) p = this.stop(c);
      if (p) {
        p.seated += this.dt;
        this.approach(p, c);
      }
    } else if (p && p.dir > 0) {
      const { v: car, seat, t, walking, seated, hips } = p;
      p = this.stop(c);
      // Out again before he was quite in: back the way he came.
      if (car.kind === 'bus' || inStreetcar(car)) this.leaves(car, 0.5);
      else if (car.spec.class === 'bike') {
        if (seated > 0 && !walking && hips > 0.12 && c.state === 'normal' && !car.toppled) {
          p = this.start(c, car, seat, -1, c.pos.x, c.pos.z, false);
          p.t = (1 - hips) * BIKE_OUT;
        }
      }
      else if (seated > 0 && !walking && t > IN_OPEN && c.state === 'normal') {
        p = this.start(c, car, seat, -1, c.pos.x, c.pos.z, false);
        p.t = lerp(climbed(car) ? 1.27 : 0.8, 0.2, hips);
      }
    } else if (!p && !fresh && pv && !pv.removed && !pv.destroyed && passable(pv) && (c.state === 'normal' || (c.state === 'knocked' && pv.spec.class === 'car')) && !pv.toppled && pv.speed < 4.5) {
      const [x, z] = local(pv, c.pos.x, c.pos.z);
      // (Out beside the car: with both doors blocked he is put behind it or in front.)
      if (Math.abs(x) > pv.halfW && Math.abs(x) < pv.halfW + 2.5 && Math.abs(z) < pv.halfL) {
        // (Its driver is set down by a bus's middle, far from its door: that shuts behind him. Its passengers are by the door.)
        if (pv.kind === 'bus' && z < pv.halfL - 1.6) this.leaves(pv, 0.8);
        else p = this.start(c, pv, ps, -1, c.pos.x, c.pos.z, c.state === 'knocked');
      }
    }
    if (p && p.dir < 0) p = this.leave(p, c);
    if (p) this.pose(p);
    return p ?? null;
  }

  private stop(c: Character): undefined {
    this.passages.delete(c);
    return undefined;
  }

  private start(c: Character, v: Vehicle, seat: number, dir: 1 | -1, x: number, z: number, pulled: boolean): Passage {
    const [lx, lz] = local(v, x, z);
    const tram = inStreetcar(v);
    const side = v.kind !== 'bus' && !tram && lx >= 0 ? 1 : -1;
    const k = (seat >= 2 && !tram) || (seat && v.spec.class === 'bike') ? 1 : 0;
    const place = this.place(v, k);
    const p: Passage = { v, seat, side, k, place, dir, t: 0, seated: 0, walking: dir > 0, x: lx, z: lz, vx: 0, vz: 0, yaw: wrapAngle(c.heading - v.heading), y: 0, inside: false, trail: [], round: false, pulled, hips: dir > 0 ? 0 : 1, inner: dir > 0 ? 0 : 1, outer: dir > 0 ? 0 : 1, open: 0, pull: -1, frame: this.frame };
    if (tram && dir < 0) Object.assign(p, { walking: true, x: -0.3, z: STREETCAR_DOORS[v.kind]!, y: STREETCAR_FLOOR, yaw: -Math.PI / 2 });
    this.passages.set(c, p);
    return p;
  }

  /** The door as the car drawn has it, or about where one would be. */
  private place(v: Vehicle, k: number): DoorPlace {
    const own = drawnView(v)?.doorPlace(k);
    if (own) return own;
    const z = k ? -0.55 : 0.35;
    return { hingeX: v.halfW - 0.05, hingeZ: z + 0.5, frontZ: z + 0.5, rearZ: z - 0.5, outX: v.halfW, sillY: 0.32, beltY: 0.95, handleY: 0.8, wide: DOOR_OPEN, turn: 1 };
  }

  /** Where he stands to open it: behind its edge, out of its way. */
  static stand(p: Passage): [number, number] {
    if (p.v.spec.class === 'bike') return [p.side * BESIDE, bikeModel(p.v.kind).seats[p.k]!.hip.z + 0.1];
    if (inStreetcar(p.v)) return [p.side * (p.v.halfW + 0.45), STREETCAR_DOORS[p.v.kind]!];
    if (climbed(p.v)) {
      const [, x, , z] = CLIMBS[p.v.kind === 'bus' ? 'bus' : 'tractor'].hips[0]!;
      return [p.side * x, z];
    }
    return [p.side * (p.place.outX + 0.4), p.place.rearZ - 0.14];
  }

  /** Up to the door on his feet, then in. */
  private approach(p: Passage, c: Character): void {
    const { v, trail } = p;
    const dt = this.dt;
    if (p.inside) {
      this.throughStreetcar(p, c);
      return;
    }
    if (p.walking) {
      const [cx, cz] = local(v, c.pos.x, c.pos.z);
      const there = p.seated > 0 || Math.abs(Math.abs(cx) - v.halfW - 0.55) < 0.25 && Math.abs(cz - (STREETCAR_DOORS[v.kind] ?? 0.35)) < 0.25;
      if (p.seated === 0) {
        if (v.kind !== 'bus' && !inStreetcar(v)) p.side = cx >= 0 ? 1 : -1;
        const tail = trail[trail.length - 1];
        if (!tail || Math.hypot(tail[0] - cx, tail[1] - cz) > 0.15) trail.push([cx, cz]);
      } else if (!inStreetcar(v) && !trail.length && p.x * p.side < v.halfW * 0.5) p.side = p.x >= 0 ? 1 : -1;
      const door = Boarding.stand(p);
      // (Alongside already, he goes straight to it.)
      if (there && p.x * p.side > v.halfW + 0.2) trail.length = 0;
      if (there && v.kind === 'bus' && !p.round) {
        // From the driver's side, round its front.
        p.round = true;
        if (p.x > 0) trail.push([v.halfW + 0.6, v.halfL + 0.6], [-v.halfW - 0.6, v.halfL + 0.6]);
      }
      let left = 0;
      let [x1, z1] = [p.x, p.z];
      for (const [x, z] of [...trail, door]) {
        left += Math.hypot(x - x1, z - z1);
        [x1, z1] = [x, z];
      }
      let step = Math.max(PACE, p.seated > 0 ? left / Math.max(0.05, (v.kind === 'bus' ? BUS_LAG : LAG) - p.seated) : 0) * dt;
      const [x0, z0] = [p.x, p.z];
      while (step > 0) {
        const to = trail[0] ?? (there ? door : null);
        if (!to) break;
        const d = Math.hypot(to[0] - p.x, to[1] - p.z);
        const go = Math.min(d, step);
        if (d > 1e-6) {
          p.x += ((to[0] - p.x) / d) * go;
          p.z += ((to[1] - p.z) / d) * go;
        }
        step -= go;
        if (go < d - 1e-6) break;
        if (!trail.length) break;
        trail.shift();
      }
      p.vx = dt > 0 ? (p.x - x0) / dt : 0;
      p.vz = dt > 0 ? (p.z - z0) / dt : 0;
      left = Math.hypot(door[0] - p.x, door[1] - p.z);
      const to = left < 0.6 ? -p.side * (v.spec.class === 'bike' ? 0.5 : Math.PI / 2 - 0.25) : Math.hypot(p.vx, p.vz) > 0.3 ? Math.atan2(p.vx, p.vz) : p.yaw;
      p.yaw = wrapAngle(p.yaw + clamp(wrapAngle(to - p.yaw), -11 * dt, 11 * dt));
      if (there && left < 0.04) {
        p.t = 0;
        if (!inStreetcar(v)) p.walking = false;
        else if (p.seated > 0) {
          // In by the open door, along the middle, and to his place (the driver's in his cab).
          p.inside = true;
          const door = STREETCAR_DOORS[v.kind]!;
          const seat = seatOf(v.kind, p.seat);
          trail.length = 0;
          trail.push([0, door]);
          if (c === v.driver) trail.push([0, 2.3]);
          else if (v.passengers[p.seat - 1] === c && seat) trail.push([0, seat.z], [seat.x * 0.7, seat.z]);
        }
      }
      return;
    }
    if (v.spec.class === 'bike') {
      // (Off already, he hurries.)
      p.t += dt * (1 + Math.min(2, v.speed * 0.4));
      if (p.seated === 0) p.t = Math.min(p.t, BIKE_WAIT);
      if (p.t >= BIKE_IN) this.passages.delete(c);
      return;
    }
    p.t += dt * (1 + Math.min(1.5, v.speed * 0.25));
    if (p.seated === 0) p.t = Math.min(p.t, IN_OPEN);
    if (v.driver && v.driver !== c) p.pull = 0;
    else if (p.pull >= 0) p.pull += dt;
    if (p.t >= (climbed(v) ? CLIMB_IN : IN_ALL)) this.passages.delete(c);
  }

  /** On through a streetcar on his feet. One the simulation has no seat for stays by the door, till it takes him away. */
  private throughStreetcar(p: Passage, c: Character): void {
    const { trail, v } = p;
    const to = trail[0];
    [p.vx, p.vz] = [0, 0];
    if (to) {
      const d = Math.hypot(to[0] - p.x, to[1] - p.z);
      const go = Math.min(d, ABOARD * this.dt);
      if (d > 1e-5) {
        [p.vx, p.vz] = [((to[0] - p.x) / d) * ABOARD, ((to[1] - p.z) / d) * ABOARD];
        p.x += (p.vx * go) / ABOARD;
        p.z += (p.vz * go) / ABOARD;
        p.yaw = wrapAngle(p.yaw + clamp(wrapAngle(Math.atan2(p.vx, p.vz) - p.yaw), -8 * this.dt, 8 * this.dt));
      }
      if (go >= d) trail.shift();
    } else if (c === v.driver || v.passengers.includes(c)) this.passages.delete(c);
    p.y = STREETCAR_FLOOR * smoothstep(-v.halfW - 0.25, -v.halfW + 0.1, p.x);
  }

  /** Out, and the door shut behind him if he does not walk off. */
  private leave(p: Passage, c: Character): Passage | undefined {
    const armed = c.aiming || c.shotTimer > 0;
    p.t += this.dt * (p.pulled ? 2.4 : armed ? 2.2 : 1 + Math.min(2, c.speed * 0.4));
    const [x, z] = local(p.v, c.pos.x, c.pos.z);
    if (inStreetcar(p.v)) {
      // From inside the door to where the simulation has him, and on with him from there.
      const u = clamp(p.t / STEP_OUT, 0, 1);
      const [x0, z0] = [p.x, p.z];
      p.x = lerp(-0.3, x, u);
      p.z = lerp(STREETCAR_DOORS[p.v.kind]!, z, u);
      p.y = STREETCAR_FLOOR * smoothstep(-p.v.halfW - 0.3, -p.v.halfW, p.x);
      if (this.dt > 0) [p.vx, p.vz] = [(p.x - x0) / this.dt, (p.z - z0) / this.dt];
      p.yaw = -Math.PI / 2 + wrapAngle(c.heading - p.v.heading + Math.PI / 2) * smoothstep(0.6, 1, u);
      return u >= 1 || c.state === 'knocked' ? this.stop(c) : p;
    }
    p.x = x;
    p.z = z;
    p.yaw = wrapAngle(c.heading - p.v.heading);
    const [stood, all] = p.v.spec.class === 'bike' ? [BIKE_OUT * 0.96, BIKE_OUT] : climbed(p.v) ? [CLIMB_STOOD, CLIMB_OUT] : [OUT_STOOD, OUT_ALL];
    if (p.pulled ? p.t > stood - 0.2 : p.t > stood && (armed || c.speed > 0.4 || p.t > all)) return this.stop(c);
    if (!p.pulled && c.state === 'knocked') return this.stop(c);
    return p;
  }

  /** How far he and the door are at his time. */
  private pose(p: Passage): void {
    const t = p.t;
    if (p.v.spec.class === 'bike') {
      const u = clamp(t / (p.dir > 0 ? BIKE_IN : BIKE_OUT), 0, 1);
      p.hips = p.dir > 0 ? u : 1 - u;
      return;
    }
    let want: number;
    if (inStreetcar(p.v)) {
      // (Pushed shut behind him once he is in.)
      const s = this.swing(p.v, 0, -1, p.place);
      if (p.dir < 0 || (p.x < -0.3 && Math.hypot(p.x + p.v.halfW, p.z - STREETCAR_DOORS[p.v.kind]!) < 1.6)) s.want = s.most;
      return;
    }
    // By the door across from his seat he slides over: his legs are in before he is there, and out after he has come back.
    const over = seatSide(p.seat) !== p.side;
    if (climbed(p.v)) {
      p.hips = p.dir > 0 ? clamp((t - CLIMB_ON) / CLIMB_UP, 0, 1) : 1 - clamp((t - CLIMB_OFF) / CLIMB_DOWN, 0, 1);
      want = p.dir > 0 ? (p.walking || t < 0.1 || t > 1.85 ? 0 : 1) : t > 1.3 ? 0 : 1;
    } else if (p.dir > 0) {
      p.hips = over ? smoothstep(0.36, 1.16, t) : smoothstep(0.36, 0.96, t);
      p.inner = over ? smoothstep(0.4, 0.68, t) : smoothstep(0.44, 0.82, t);
      p.outer = over ? smoothstep(0.56, 0.86, t) : smoothstep(0.82, 1.12, t);
      // (Drawn in to where his hand has it, then shut.)
      want = p.walking || t < 0.12 || t > 1.14 ? 0 : t > 0.96 ? 0.62 : 1;
    } else {
      p.outer = 1 - (over ? smoothstep(0.34, 0.56, t) : smoothstep(0.12, 0.42, t));
      p.hips = 1 - (over ? smoothstep(0.06, 0.82, t) : smoothstep(0.26, 0.82, t));
      p.inner = 1 - (over ? smoothstep(0.56, 0.82, t) : smoothstep(0.46, 0.8, t));
      want = t > 0.95 ? 0 : 1;
    }
    const s = this.swing(p.v, p.k, p.side, p.place);
    s.want = Math.max(s.want, want * s.most);
    p.open = s.angle;
    if (p.v.kind === 'bus') {
      const other = this.swing(p.v, 1, p.side, this.place(p.v, 1));
      other.want = Math.max(other.want, want * other.most);
    }
  }

  private swing(v: Vehicle, k: number, side: 1 | -1, place: DoorPlace): Swing {
    const key = `${v.id}:${k}:${side}`;
    let s = this.swings.get(key);
    if (!s) this.swings.set(key, (s = { v, k, side, angle: 0, want: 0, most: this.room(v, side, place), stay: 0 }));
    return s;
  }

  /** The front door of the bus `v` stands open for `time` more. */
  private leaves(v: Vehicle, time: number): void {
    for (const k of [0, 1]) {
      const s = this.swing(v, k, -1, this.place(v, k));
      s.stay = time;
      s.want = s.most;
    }
  }

  /** How far the door may open before it meets a wall or another car (rad). */
  private room(v: Vehicle, side: 1 | -1, place: DoorPlace): number {
    const l = place.hingeZ - place.rearZ;
    const [s, c] = [Math.sin(v.heading), Math.cos(v.heading)];
    for (let a = place.wide; a > 0.35; a -= 0.13) {
      let free = true;
      const angle = v.kind === 'bus' ? place.wide * smoothstep(0, place.wide, a) : a;
      const slide = v.kind === 'bus' ? BUS_SLIDE * place.turn * angle / place.wide : 0;
      for (const share of [1, 0.6]) {
        // The bus's rear leaf is reverse hung (negative l), but also swings out towards the pavement.
        const x = side * (place.hingeX + 0.05 + Math.sin(angle) * l * place.turn * share);
        const z = place.hingeZ - Math.cos(angle) * l * share + slide;
        const [wx, wz] = [v.pos.x + x * c + z * s, v.pos.z - x * s + z * c];
        if (this.blocked?.(wx, v.pos.y + 0.7, wz)) free = false;
        for (const o of this.cars) {
          if (o === v || o.removed || Math.abs(o.pos.x - wx) + Math.abs(o.pos.z - wz) > 9) continue;
          const [ox, oz] = local(o, wx, wz);
          if (Math.abs(ox) < o.halfW + 0.03 && Math.abs(oz) < o.halfL) free = false;
        }
      }
      if (free) return a;
    }
    return 0.35;
  }

  /** A bus's front door at a stop (Vehicle.atStop), and the driver's someone ran from and left (Vehicle.doorOpen), stand open, unless the car is off with it: then it falls shut. */
  private left(camX: number, camZ: number): void {
    for (const v of this.cars) {
      if ((!v.doorOpen && v.atStop < 0) || v.removed || v.destroyed || v.spec.class !== 'car' || v.speed > FALLS_SHUT || (v.pos.x - camX) ** 2 + (v.pos.z - camZ) ** 2 > LEFT_RANGE * LEFT_RANGE) continue;
      const side = v.kind === 'bus' || inStreetcar(v) ? -1 : 1;
      const s = this.swing(v, 0, side, this.place(v, 0));
      s.want = s.most;
      // Both of a police car's: its crew stands behind them (sim/police.ts).
      if (v.owner === 'police' && v.kind !== 'bus' && v.doorOpen) {
        const mate = this.swing(v, 0, -1, this.place(v, 0));
        mate.want = mate.most;
      }
      if (v.kind !== 'bus') continue;
      const other = this.swing(v, 1, side, this.place(v, 1));
      other.want = other.most;
      // The opening shot starts with the bus already unloading. Normal stops play the full stroke.
      if (v.doorOpen && v.driver) {
        s.angle = s.most;
        other.angle = other.most;
      }
    }
  }

  /** Swings the doors, once everyone has been followed. */
  end(camX = 0, camZ = 0): void {
    this.left(camX, camZ);
    for (const list of this.doors.values()) list.length = 0;
    for (const [key, s] of this.swings) {
      const before = s.angle;
      s.angle = moveTowards(before, s.want, (s.v.kind === 'bus' ? BUS_SWING : SWING) * this.dt);
      if (s.v.kind === 'bus' && s.k === 0 && !s.v.removed && !s.v.destroyed) {
        if (before === 0 && s.angle > 0) this.onBusDoor?.(s.v, 'open');
        if (before === s.most && s.angle < before) this.onBusDoor?.(s.v, 'close');
        if (before > 0.01 && s.angle <= 0.01) this.onBusDoor?.(s.v, 'latch');
      }
      let list = this.doors.get(s.v);
      if (!list) this.doors.set(s.v, (list = []));
      if (s.angle > 0.01) list.push(s);
      else if (s.want === 0) this.swings.delete(key);
    }
    for (const [v, list] of this.doors) {
      drawnView(v)?.setDoors(list);
      if (!list.length) this.doors.delete(v);
    }
    for (const [c, l] of this.last) if (l.frame !== this.frame) this.last.delete(c);
    for (const c of this.passages.keys()) if (!this.last.has(c)) this.passages.delete(c);
  }
}

/** When (0 outside .. 1 in the seat) and where, in the car's frame: x out from its middle on the door's side, y up from the ground he stands on (hips: from their height standing), z ahead. */
type Key = readonly [u: number, x: number, y: number, z: number];
export interface Climb {
  readonly hips: readonly Key[];
  /** The foot ahead and the one behind, each set down at its times; from the last of these it goes to where he sits. */
  readonly ahead: readonly Key[];
  readonly behind: readonly Key[];
  /** The upright his hand ahead takes, and between which heights. */
  readonly rail: readonly [x: number, z: number, low: number, high: number];
}

/** Measured off the two bodies (scripts/assets/cars/service.py): the bus's floor at 0.44; the tractor's steps at 0.54 and 0.80, its floor at 0.95. */
export const CLIMBS: Readonly<Record<'bus' | 'tractor', Climb>> = {
  bus: {
    hips: [[0, 1.8, 0, 4.76], [0.14, 1.5, 0, 4.76], [0.26, 1.24, 0.06, 4.75], [0.42, 0.86, 0.4, 4.72], [0.6, 0.4, 0.43, 4.66], [0.8, -0.2, 0.4, 4.5]],
    ahead: [[0, 1.8, 0, 4.86], [0.20, 1.46, 0.25, 4.84], [0.60, 0.39, 0.44, 4.68]],
    behind: [[0, 1.8, 0, 4.66], [0.40, 1.01, 0.446, 4.66], [0.8, -0.12, 0.44, 4.5]],
    rail: BUS_GRAB,
  },
  tractor: {
    hips: [[0, 1.72, 0, -0.2], [0.14, 1.32, 0, -0.16], [0.27, 1.12, 0.07, -0.14], [0.46, 0.95, 0.46, -0.14], [0.64, 0.7, 0.72, -0.18], [0.82, 0.36, 0.6, -0.36]],
    ahead: [[0, 1.72, 0, -0.1], [0.27, 0.8, 0.535, -0.02], [0.64, 0.42, 0.96, -0.1]],
    behind: [[0, 1.72, 0, -0.3], [0.13, 1.34, 0, -0.26], [0.46, 0.78, 0.795, -0.2]],
    rail: [0.735, 0.11, 1.2, 1.85],
  },
};

/** Facing the kerb, plant on the mat before reaching over the lip for the lower tread.
 * Reversing the driver's long stride slides the leading shoe through the raised floor. */
export const BUS_ALIGHT: Climb = {
  ...CLIMBS.bus,
  ahead: [[0, 1.8, 0, 4.86], [0.20, 1.46, 0.25, 4.84], [0.40, 0.84, 0.446, 4.82], [0.57, 0.38, 0.44, 4.72]],
  behind: [[0, 1.8, 0, 4.66], [0.36, 1.01, 0.446, 4.66], [0.8, -0.12, 0.44, 4.5]],
};

/**
 * StreetLife puts a bus passenger in seat 1 while getting on or off. There is no chair
 * there: follow the rounded corner past the driver's box, on through the aisle. With
 * no passage yet, the next person off is standing in the aisle, facing the door.
 */
export function busAisle(v: Vehicle, p?: Passage): Pick<Passage, 'v' | 'x' | 'y' | 'z' | 'vx' | 'vz' | 'yaw'> | null {
  const threshold = 0.55;
  if (p && (p.walking || p.hips < threshold)) return null;
  const boarding = p?.dir === 1;
  const speed = boarding ? 1.65 : 1.85;
  const time = boarding ? p.t - CLIMB_ON - threshold * CLIMB_UP : CLIMB_OFF + (1 - threshold) * CLIMB_DOWN - (p?.t ?? 0);
  const along = speed * time;
  const radius = 0.48;
  const turn = Math.min(Math.PI / 2, along / radius);
  const x = -0.54 + radius * Math.sin(turn);
  const z = 4.67 - radius * (1 - Math.cos(turn)) - (along - radius * turn);
  const yaw = turn + (boarding ? Math.PI / 2 : -Math.PI / 2);
  return { v, x, y: 0.44, z, vx: p ? speed * Math.sin(yaw) : 0, vz: p ? speed * Math.cos(yaw) : 0, yaw };
}

/** Those climbed into on foot, up steps, and not let down into: the bus by its front door, on the kerb's side, and the tractor. */
export const climbed = (v: Vehicle): boolean => v.kind === 'bus' || v.kind === 'tractor';

/** Which hand is nearer the door (0 left). */
export const doorHand = (p: Passage): 0 | 1 => (p.side > 0 ? 0 : 1);
export const seatX = (p: Passage): number => seatSide(p.seat) * (cabinLayout(p.v.kind)?.seatX ?? p.v.halfW * 0.45);
