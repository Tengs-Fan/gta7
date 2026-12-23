// The fireworks in Dex's stolen vans (Heatwave). For show only: nobody is hurt by one and nothing is lit by one. The
// simulation says where each rocket starts and bursts; the renderer and the sound draw the rest from the event.

import type { Helicopter, Vehicle } from '../entities';
import type { MissionCtx } from './runner';

export const ROCKET = { red: 0xff3326, green: 0x2fd65a, blue: 0x3a86ff, gold: 0xffb920, pink: 0xff4fc3, violet: 0x9a5bff } as const;

/** How fast a rocket climbs (m/s, on average), and its shortest and longest flight (s). */
const CLIMB = 42;
const FLIGHT = [0.45, 2.4] as const;
/** The burst is no farther than this (m) from the van it came out of. */
const REACH = 130;

/** A number 0..1 out of a count, so that no rocket draws the simulation's own dice. */
const roll = (n: number, salt: number) => {
  const s = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function launch(m: MissionCtx, from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, color: number, size: number): void {
  const flight = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / CLIMB;
  m.sim.events.emit('firework', { x: from.x, y: from.y, z: from.z, tx: to.x, ty: to.y, tz: to.z, flight: Math.min(FLIGHT[1], Math.max(FLIGHT[0], flight)), color, size });
}

/**
 * What a burnt van had in it goes up: `rockets` of them, most of them high over the street in front of the player,
 * wherever he looks from by then, and every sixth low and wild.
 */
export function goUp(m: MissionCtx, v: Vehicle, rockets: number, colors: readonly number[]): void {
  const { sim } = m;
  const from = { x: v.pos.x, y: v.pos.y + 1.2, z: v.pos.z };
  let n = 0;
  let wait = 1.1;
  const id = m.watch((dt) => {
    wait -= dt;
    if (wait > 0) return;
    n++;
    // Four close together, then a breath.
    wait = n % 4 === 0 ? 1.4 + roll(n, 1) * 0.6 : 0.2 + roll(n, 2) * 0.35;
    const color = colors[n % colors.length]!;
    if (n % 6 === 0) {
      const a = roll(n, 3) * Math.PI * 2;
      const d = 10 + roll(n, 4) * 12;
      launch(m, from, { x: from.x + Math.cos(a) * d, y: from.y + 9 + roll(n, 5) * 7, z: from.z + Math.sin(a) * d }, color, 0.6);
    } else {
      const p = sim.player.vehicle ?? sim.player;
      const way = p !== sim.player ? p.heading : Math.atan2(from.x - p.pos.x, from.z - p.pos.z);
      const [dx, dz] = [Math.sin(way), Math.cos(way)];
      // (Low enough for the windscreen: from the wheel the view ends some 25 degrees up.)
      const ahead = 80 + roll(n, 6) * 40;
      const aside = (roll(n, 7) - 0.5) * 40;
      let [x, z] = [p.pos.x + dx * ahead + dz * aside, p.pos.z + dz * ahead - dx * aside];
      const far = Math.hypot(x - from.x, z - from.z);
      if (far > REACH) [x, z] = [from.x + ((x - from.x) * REACH) / far, from.z + ((z - from.z) * REACH) / far];
      launch(m, from, { x, y: from.y + 17 + roll(n, 8) * 14, z }, color, 1);
    }
    if (n >= rockets) m.unwatch(id);
  });
}

/** Dex's crate (Last Call): this many rockets, all of them at the helicopter. */
const CRATE_ROCKETS = 26;
const HIT_BY = 4;

/** What is in the crate goes up at `h`: it bursts all round the helicopter, wherever that has got to; `hit` at the fourth of it. */
export function crateUp(m: MissionCtx, from: { x: number; y: number; z: number }, h: Helicopter, colors: readonly number[], hit: () => void): void {
  let n = 0;
  let wait = 0;
  let first = Infinity;
  const id = m.watch((dt) => {
    first -= dt;
    if (first <= 0) {
      first = Infinity;
      hit();
    }
    wait -= dt;
    if (n >= CRATE_ROCKETS) {
      if (first === Infinity) m.unwatch(id);
      return;
    }
    if (wait > 0) return;
    wait = 0.08 + roll(n, 21) * 0.16;
    n++;
    const flight = Math.min(FLIGHT[1], Math.max(FLIGHT[0], Math.hypot(h.pos.x - from.x, h.pos.y - from.y, h.pos.z - from.z) / CLIMB));
    if (n === HIT_BY) first = flight;
    const a = roll(n, 22) * Math.PI * 2;
    const d = 5 + roll(n, 23) * 9;
    launch(m, from, { x: h.pos.x + h.vel.x * flight + Math.cos(a) * d, y: h.pos.y + (roll(n, 24) - 0.45) * 12, z: h.pos.z + h.vel.z * flight + Math.sin(a) * d }, colors[n % colors.length]!, n % 5 === 0 ? 1 : 0.6);
  });
}

/** Within this far (m) of the player the last van's load goes off out of its back. */
const CHASED_WITHIN = 85;

/**
 * The van on the run loses its load at whoever is after it: from the first hit on it, or once he is close, rockets out of
 * its back burst over the road between them. Returns whether any has gone off yet.
 */
export function outOfTheBack(m: MissionCtx, v: Vehicle, colors: readonly number[]): () => boolean {
  const { sim } = m;
  const whole = v.health;
  let n = 0;
  let wait = 0;
  const id = m.watch((dt) => {
    if (v.destroyed || v.removed || v.inWater) {
      m.unwatch(id);
      return;
    }
    wait -= dt;
    const d = sim.distToPlayer(v.pos.x, v.pos.z);
    if (wait > 0 || !v.driver || d > CHASED_WITHIN || (n === 0 && v.health >= whole && d > 45)) return;
    n++;
    wait = 0.8 + roll(n, 11) * 1.1;
    const [fx, fz] = [Math.sin(v.heading), Math.cos(v.heading)];
    const half = v.spec.length / 2;
    const back = { x: v.pos.x - fx * half, y: v.pos.y + 1.5, z: v.pos.z - fz * half };
    // Nearer the van than him, so that it goes off before his eyes and not over his roof.
    const away = Math.min(32, d * (0.2 + roll(n, 12) * 0.3));
    const aside = (roll(n, 13) - 0.5) * 16;
    launch(m, back, { x: back.x - fx * away + fz * aside, y: back.y + 4 + roll(n, 14) * 6, z: back.z - fz * away - fx * aside }, colors[n % colors.length]!, 0.35);
  });
  return () => n > 0;
}
