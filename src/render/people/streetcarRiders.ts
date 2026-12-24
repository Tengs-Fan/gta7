// The people in a streetcar's seats, as drawn: the simulation has none of its own in there but whoever drives and the
// players who ride (it takes those who got on away once they are up the step, as in the buses). Near the camera each section
// has a few, the same ones on every screen, by the section's number; someone who got on walks to a seat and stays in it.

import { Rng } from '../../core/rng';
import { clamp, moveTowards, wrapAngle } from '../../core/math';
import { randomAppearance } from '../../sim/appearance';
import { Character, type Vehicle } from '../../sim/entities';
import { STREETCAR_DOORS } from '../../sim/specs';
import { inStreetcar, nextTo, seatOf, STREETCAR_FLOOR, STREETCAR_SEATS, STREETCAR_SIT, type StreetcarSeat } from '../streetcarSeats';
import { BENCH_SIT } from '../../sim/streetLife';

/** Drawn within this far of the camera (m), and kept a little further: past it the panes have closed (GLASS_FAR). */
const NEAR = 36;
const KEPT = 40;
/** How many a section has at first, at most. */
const SOME = { high: 6, medium: 4, low: 2 } as const;
/** To his seat at this pace (m/s), and as long to sit down (s). */
const PACE = 1.15;
const SITS = 0.9;
/** Their numbers start here: nobody of the simulation has one so high. */
const FIRST_ID = 0x40000000;

interface Rider {
  readonly c: Character;
  readonly seat: StreetcarSeat;
  x: number;
  z: number;
  yaw: number;
  way: Array<readonly [number, number]>;
}

interface Section {
  readonly v: Vehicle;
  readonly riders: Rider[];
  /** Those of the simulation on its step now. */
  readonly step: Map<Character, boolean>;
}

/** Whether `seat` of `v` is a player's, or one of those next to it. */
const kept = (v: Vehicle, seat: StreetcarSeat): boolean =>
  v.passengers.some((p, k) => {
    const his = p && seatOf(v.kind, k + 1);
    return !!his && nextTo(his, seat);
  });

export class StreetcarRiders {
  /** Whom CrowdView draws whole at once: they do not come into the street, they were in there. */
  readonly people = new Set<Character>();
  private readonly sections = new Map<number, Section>();
  private readonly all: Character[] = [];

  reset(): void {
    this.people.clear();
    this.sections.clear();
  }

  /** Everyone to draw: `chars` and the riders of the streetcars near (camX, camZ). */
  update(chars: readonly Character[], vehicles: readonly Vehicle[], camX: number, camZ: number, dt: number, tier: 'high' | 'medium' | 'low'): readonly Character[] {
    for (const v of vehicles) {
      if (!inStreetcar(v)) continue;
      const d = Math.hypot(v.pos.x - camX, v.pos.z - camZ);
      let s = this.sections.get(v.id);
      if (!s && d < NEAR && !v.removed && !v.destroyed) this.sections.set(v.id, (s = this.fill(v, SOME[tier])));
      else if (s && (s.v !== v || d > KEPT)) this.empty(s);
    }
    if (this.sections.size === 0) return chars;
    this.all.length = 0;
    for (const c of chars) {
      this.all.push(c);
      const v = c.state === 'inVehicle' ? c.vehicle : null;
      if (v && !c.isPlayer && c !== v.driver && !c.removed) this.sections.get(v.id)?.step.set(c, true);
    }
    for (const s of this.sections.values()) {
      const { v } = s;
      if (v.removed || v.destroyed || v.burning) {
        this.empty(s);
        continue;
      }
      for (const [c, now] of s.step) {
        if (now) {
          s.step.set(c, false);
          continue;
        }
        s.step.delete(c);
        // Gone from the step inside: he is on his way to a seat. Out on the street: one fewer in here.
        if (c.removed || !chars.includes(c)) this.boards(s, c);
        else if (c.vehicle !== v) this.leaves(s);
      }
      // (A player's seat is his, and nobody sits at his shoulder, before his window or in his neck.)
      for (let i = s.riders.length - 1; i >= 0; i--) {
        const r = s.riders[i]!;
        if (kept(v, r.seat)) this.drop(s, i);
        else this.move(v, r, dt);
      }
    }
    return this.all;
  }

  private fill(v: Vehicle, most: number): Section {
    const s: Section = { v, riders: [], step: new Map() };
    const rng = new Rng((v.id * 7919 + 17) | 0);
    const seats = [...STREETCAR_SEATS[v.kind]!];
    const n = Math.min(seats.length, rng.int(Math.ceil(most / 2), most));
    for (let i = 0; i < n; i++) {
      const seat = seats.splice(rng.int(0, seats.length - 1), 1)[0]!;
      const c = new Character(FIRST_ID + v.id * 32 + i, 'civilian', 0, 0, 0, randomAppearance(rng, 'civilian'));
      this.add(s, { c, seat, x: seat.x, z: seat.z, yaw: seat.way > 0 ? 0 : Math.PI, way: [] });
    }
    return s;
  }

  private add(s: Section, r: Rider): void {
    r.c.owner = 'ped';
    r.c.sit = r.way.length ? 0 : 1;
    r.c.seatLift = STREETCAR_SIT - BENCH_SIT.hipY;
    s.riders.push(r);
    this.people.add(r.c);
    this.move(s.v, r, 0);
  }

  private boards(s: Section, c: Character): void {
    const seat = STREETCAR_SEATS[s.v.kind]!.find((q) => !kept(s.v, q) && !s.riders.some((r) => r.seat === q));
    if (!seat) return;
    // (The same number, so that he is the same man.)
    const door = STREETCAR_DOORS[s.v.kind]!;
    const r: Rider = { c: new Character(c.id, c.role, 0, 0, 0, c.appearance), seat, x: -0.05, z: door, yaw: Math.PI / 2, way: [[0, seat.z + seat.way * 0.3], [seat.x, seat.z]] };
    this.add(s, r);
  }

  private leaves(s: Section): void {
    const door = STREETCAR_DOORS[s.v.kind]!;
    let best = -1;
    for (let i = 0; i < s.riders.length; i++) if (best < 0 || Math.abs(s.riders[i]!.z - door) < Math.abs(s.riders[best]!.z - door)) best = i;
    if (best >= 0) this.drop(s, best);
  }

  private move(v: Vehicle, r: Rider, dt: number): void {
    const { c } = r;
    let [vx, vz] = [0, 0];
    const to = r.way[0];
    if (to) {
      const d = Math.hypot(to[0] - r.x, to[1] - r.z);
      const go = Math.min(d, PACE * dt);
      if (d > 1e-4) {
        [vx, vz] = [((to[0] - r.x) / d) * PACE, ((to[1] - r.z) / d) * PACE];
        r.x += (vx * go) / PACE;
        r.z += (vz * go) / PACE;
      }
      if (go >= d) r.way.shift();
    } else c.sit = moveTowards(c.sit, 1, dt / SITS);
    const want = to ? Math.atan2(vx, vz) : r.seat.way > 0 ? 0 : Math.PI;
    r.yaw = wrapAngle(r.yaw + clamp(wrapAngle(want - r.yaw), -5 * dt, 5 * dt));
    const [sin, cos] = [Math.sin(v.heading), Math.cos(v.heading)];
    c.pos.x = v.pos.x + r.x * cos + r.z * sin;
    c.pos.z = v.pos.z - r.x * sin + r.z * cos;
    c.pos.y = v.pos.y + STREETCAR_FLOOR;
    c.heading = v.heading + r.yaw;
    c.vel.x = vx * cos + vz * sin;
    c.vel.z = -vx * sin + vz * cos;
    c.speed = Math.hypot(vx, vz);
    this.all.push(c);
  }

  private drop(s: Section, i: number): void {
    const [r] = s.riders.splice(i, 1);
    r!.c.removed = true;
    this.people.delete(r!.c);
  }

  private empty(s: Section): void {
    while (s.riders.length) this.drop(s, 0);
    this.sections.delete(s.v.id);
  }
}
