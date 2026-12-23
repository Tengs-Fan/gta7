// Somebody of a job's who walks where the script says: told here, done where pedestrians move (a mission's own turn
// comes after everybody has moved, too late to steer anyone).

import type { Character, Vehicle } from '../entities';
import type { Sim } from '../sim';
import { registerSystem } from '../systems';

interface Walk {
  x: number;
  z: number;
  speed: number;
}
const walks = new WeakMap<Sim, Map<Character, Walk>>();
const THERE = 0.35;
/** He keeps this much (m) of room to a standing vehicle he walks round: past its sides, and at the corners he makes for. */
const PAST = 0.4;
const CORNER = 0.6;

/** Where (x, z) is seen from `v`: across to its left, and along it. */
function seen(v: Vehicle, x: number, z: number): [number, number] {
  const [s, c] = [Math.sin(v.heading), Math.cos(v.heading)];
  const [dx, dz] = [x - v.pos.x, z - v.pos.z];
  return [dx * c - dz * s, dx * s + dz * c];
}

/** Whether the straight way from a to b (as `seen`) goes through a box of half sizes (w, l). */
function through(a: readonly [number, number], b: readonly [number, number], w: number, l: number): boolean {
  let [from, to] = [0, 1];
  for (const [p, q, h] of [[a[0], b[0], w], [a[1], b[1], l]] as const) {
    const d = q - p;
    if (Math.abs(d) < 1e-6) {
      if (Math.abs(p) >= h) return false;
      continue;
    }
    const [near, far] = [(-Math.sign(d) * h - p) / d, (Math.sign(d) * h - p) / d];
    from = Math.max(from, near);
    to = Math.min(to, far);
  }
  return from < to;
}

type At = readonly [number, number];
const CORNERS: readonly At[] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Whether somebody has room to stand at (x, z): no wall there and no vehicle. */
export function standing(sim: Sim, x: number, z: number): boolean {
  if (!sim.world.isFree(x, z, 0.35)) return false;
  return !sim.vehicles.some((v) => {
    const [a, b] = seen(v, x, z);
    return !v.removed && Math.abs(a) < v.halfW + PAST && Math.abs(b) < v.halfL + PAST;
  });
}

/** The shortest way from a to b (as `seen`) round `v` by its corners: its length and the first corner, null where it is straight. */
function round(v: Vehicle, a: At, b: At, corners = 2): { len: number; by: At | null } {
  if (!through(a, b, v.halfW + PAST, v.halfL + PAST)) return { len: Math.hypot(b[0] - a[0], b[1] - a[1]), by: null };
  let best: { len: number; by: At | null } = { len: Infinity, by: null };
  if (corners === 0) return best;
  for (const [i, k] of CORNERS) {
    const by: At = [i * (v.halfW + CORNER), k * (v.halfL + CORNER)];
    const off = Math.hypot(by[0] - a[0], by[1] - a[1]);
    if (off < 1e-3 || through(a, by, v.halfW + PAST * 0.5, v.halfL + PAST * 0.5)) continue;
    const len = off + round(v, by, b, corners - 1).len;
    if (len < best.len) best = { len, by };
  }
  return best;
}

/** The next bit of his way: straight there, or to a corner of the nearest standing vehicle in between. */
function wayRound(sim: Sim, c: Character, w: Walk): { x: number; z: number } {
  let first: { x: number; z: number } = w;
  let nearest = Infinity;
  for (const v of sim.vehicles) {
    const d = Math.hypot(v.pos.x - c.pos.x, v.pos.z - c.pos.z);
    if (v.removed || v.speed > 1.5 || d > nearest || d > v.halfL + 6) continue;
    const { by } = round(v, seen(v, c.pos.x, c.pos.z), seen(v, w.x, w.z));
    if (!by) continue;
    nearest = d;
    const [s, co] = [Math.sin(v.heading), Math.cos(v.heading)];
    first = { x: v.pos.x + by[0] * co + by[1] * s, z: v.pos.z - by[0] * s + by[1] * co };
  }
  return first;
}

/** Sends `c` to (x, z) at `speed` m/s, until told otherwise (stopWalk). He is to be on `stand`, or his own mind decides. */
export function walkTo(sim: Sim, c: Character, x: number, z: number, speed: number): void {
  let all = walks.get(sim);
  if (!all) walks.set(sim, (all = new Map()));
  all.set(c, { x, z, speed });
}

export function stopWalk(sim: Sim, c: Character): void {
  if (walks.get(sim)?.delete(c)) c.moveSpeed = 0;
}

registerSystem({
  id: 'missionWalks',
  slot: 'afterTraffic',
  update(sim, dt) {
    const all = walks.get(sim);
    if (!all) return;
    for (const [c, w] of all) {
      if (c.removed || !c.alive || c.vehicle) all.delete(c);
      else if (c.state === 'normal' && c.brain?.mode === 'stand' && Math.hypot(w.x - c.pos.x, w.z - c.pos.z) > THERE) {
        const to = wayRound(sim, c, w);
        sim.peds.steerTo(c, to.x, to.z, w.speed, dt);
      }
      // (A contact's own legs are nobody else's to stop: PedSystem leaves them alone.)
      else c.moveSpeed = 0;
    }
  },
});
