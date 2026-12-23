// A driver a player pushes along with his own car. He leans on the horn at once, and after about a second does something
// about it, by his temperament (a hash of his id): stands on the brakes and has it out, swings out of the way, pulls over
// to the kerb, or puts his foot down and runs for it. Still being pushed a few seconds later, he tries something else.
//
// Runs only while sim.streetCrime.angryDrivers is on.

import { circleVsObb, makeContact } from '../core/collision';
import { hashInts } from '../world/layout';
import type { Character, Vehicle } from './entities';
import { Manoeuvre } from './panicDriving';
import type { Sim } from './sim';
import type { SimSystem } from './systems';
import { vehicleObb } from './vehiclePhysics';

/** The player's nose (or a corner of it) within this (m) of the other's body, his foot down, is pushing. */
const TOUCH = 0.45;
/** Slower than this (m/s) a nudge in a queue is no pushing. */
const SLOW = 2.5;
const HORN_AFTER = 0.3;
/** He acts after this long (s), up to ACT_SPREAD s later by who he is, and again AGAIN s after that. */
const ACT_AFTER = 0.8;
const ACT_SPREAD = 0.6;
const AGAIN = 3;

export type ShovedMove = 'brake' | 'swerve' | 'aside' | 'run';
const MOVES: readonly ShovedMove[] = ['brake', 'swerve', 'aside', 'run'];

interface Push {
  by: Character;
  /** Seconds pushed: it runs down again, slower, while they are apart. */
  t: number;
  honked: number;
  next: number;
  goes: number;
}

const contact = makeContact();
const obb = { x: 0, z: 0, hw: 0, hl: 0, h: 0 };

export class ShovedSystem implements SimSystem {
  readonly id = 'shoved';
  // Before the vehicle AI runs, so what he decides is what he drives this frame.
  readonly slot = 'afterPlayers' as const;
  private readonly pushes = new Map<Vehicle, Push>();
  /** Telemetry. */
  readonly counts: Record<ShovedMove, number> = { brake: 0, swerve: 0, aside: 0, run: 0 };

  constructor(private readonly sim: Sim) {}

  reset(): void {
    this.pushes.clear();
  }

  update(sim: Sim, dt: number): void {
    if (!sim.streetCrime.angryDrivers) return;
    for (const slot of sim.players) {
      const mine = slot.parked ? null : slot.character.vehicle;
      if (!mine || mine.driver !== slot.character || mine.speed < SLOW || mine.controls.throttle < 0.2 || mine.spec.class === 'boat') continue;
      const fx = Math.sin(mine.heading);
      const fz = Math.cos(mine.heading);
      for (const v of sim.vehicles) {
        if (v === mine || Math.abs(v.pos.x - mine.pos.x) > 14 || Math.abs(v.pos.z - mine.pos.z) > 14 || !this.driver(v)) continue;
        vehicleObb(v, obb);
        let touching = false;
        for (const side of [-0.6, 0.6]) {
          const x = mine.pos.x + fx * (mine.halfL - 0.3) + fz * side * mine.halfW;
          const z = mine.pos.z + fz * (mine.halfL - 0.3) - fx * side * mine.halfW;
          if (circleVsObb(x, z, 0.3 + TOUCH, obb, contact)) touching = true;
        }
        // Pushed along, not run into on the way past: they go the same way at much the same speed.
        if (!touching || Math.hypot(v.vel.x - mine.vel.x, v.vel.z - mine.vel.z) > 5) continue;
        const p = this.pushes.get(v) ?? { by: slot.character, t: 0, honked: -99, next: ACT_AFTER + (((hashInts(v.driver!.id, 0x5b0) >>> 0) % 100) / 100) * ACT_SPREAD, goes: 0 };
        p.by = slot.character;
        p.t += dt * 1.5;
        this.pushes.set(v, p);
      }
    }
    for (const [v, p] of this.pushes) {
      p.t -= dt * 0.5;
      const d = this.driver(v);
      if (!d || p.t <= 0) {
        this.pushes.delete(v);
        continue;
      }
      if (p.t > HORN_AFTER && sim.time - p.honked > 1.3) {
        p.honked = sim.time;
        sim.onHorn(v);
        // What he has to say is what one says who is rammed.
        if (p.goes === 0) sim.events.emit('driverShoved', { vehicle: v, by: p.by });
      }
      if (p.t < p.next || v.ai!.manoeuvre) continue;
      p.next = p.t + AGAIN;
      this.act(d, v, p);
    }
  }

  /** Someone in everyday traffic who can do something about it. */
  private driver(v: Vehicle): Character | null {
    const d = v.driver;
    if (!d || d.isPlayer || !d.alive || d.role !== 'civilian' || v.removed || v.owner !== 'traffic' || v.persistent || v.missionTag !== '' || !v.ai || !v.drivable || this.sim.panic.frightened(d)) return null;
    return d;
  }

  private act(d: Character, v: Vehicle, p: Push): void {
    const sim = this.sim;
    const h = (hashInts(d.id, 0x7e39) >>> 0) % 100;
    const first = h < 30 ? 0 : h < 62 ? 1 : h < 82 ? 2 : 3;
    let move = MOVES[(first + p.goes) % MOVES.length]!;
    // A bus does not swerve, and nobody on two wheels stands on his brakes with a car at his back.
    if (v.kind === 'bus' || v.spec.length > 7) move = 'brake';
    else if (v.spec.class === 'bike' && move === 'brake') move = 'aside';
    p.goes++;
    this.counts[move]++;
    if (move === 'run') sim.panic.chased(d, v, p.by);
    else v.ai!.manoeuvre = new Manoeuvre(sim, v, move === 'brake' ? 'stop' : move, true, move === 'swerve' ? 0 : 1.5);
    // Once he stands he may get out and say it to the player's face (angryDrivers.ts).
    if (move === 'brake') sim.angryDrivers.provoke(v, p.by);
  }
}
