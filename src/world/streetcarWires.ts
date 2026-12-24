// What holds the streetcar's contact wires up: every so often a wire across the street from a lamp post, a house front or,
// where neither is near, a pole of its own. From the layout alone.

import { makeRayHit, type StaticCollider } from './colliders';
import type { StaticWorld } from './staticWorld';
import { streetcarLine, trackAt, trackNear, WIRE_Y, type StreetcarTrack } from './streetcar';

export interface Anchor {
  x: number;
  y: number;
  z: number;
  kind: 'lamp' | 'front' | 'pole';
}

export interface Span {
  /** From the kerb on the first track's right over both tracks to the other kerb; in a bend the far end may be missing: the wires are pulled one way. */
  points: Array<{ x: number; y: number; z: number }>;
}

export interface StreetcarWires {
  spans: Span[];
  /** Each track's contact wire: closed, x, z pairs. */
  contact: readonly [Float64Array, Float64Array];
  poles: Anchor[];
}

/** Span wires stand this far apart (m) on the straight, and in a bend so near that the contact wire leaves the track's middle by OFF (m) at most. */
const APART = 30;
const LEAST = 6;
const OFF = 0.3;
/** A lamp post this far (m) up or down the street still serves: they stand 26 m apart, each side for itself. */
const SKEW = 13.5;
/** Straight over a junction, where nothing stands beside the tracks, the wires hang free for so long (m). */
const FREE = 46;
/** The wires' height on a post and on a wall, and how far (m) from the track a wall may be. */
const LAMP_Y = 6.05;
const POLE_Y = 6.7;
const FRONT_Y = 7.2;
const REACH = 17;
/** A pole of its own stands so far (m) from the track: 0.6 m behind the kerb. */
const NEAR_KERB = 6.6;
/** The span wire over the contact wire (m): the hangers' length. */
const HANGER = 0.22;

/** The track's radius (m) about s, Infinity on the straight. */
function radius(t: StreetcarTrack, s: number): number {
  const [a, b] = [trackAt(t, s - 3), trackAt(t, s + 3)];
  const turn = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));
  return turn < 1e-3 ? Infinity : 6 / turn;
}

export function streetcarWires(world: StaticWorld): StreetcarWires | null {
  const line = streetcarLine(world.roads);
  if (!line) return null;
  const [a, b] = line;
  const lamps = world.layout.props.filter((p) => p.kind === 'lamp').flatMap((p) => {
    const at = trackNear(a, p.x, p.z);
    if (at.d > 15) return [];
    const m = trackAt(a, at.s);
    return [{ x: p.x, z: p.z, s: at.s, right: (p.z - m.z) * m.dx - (p.x - m.x) * m.dz }];
  });
  const hit = makeRayHit();
  const wall = (c: StaticCollider) => c.tag === 'building';
  const poles: Anchor[] = [];
  /** What stands on one side (1 the first track's right, -1 its left) of the first track about s. */
  const anchor = (s: number, side: 1 | -1, slack: number): Anchor => {
    const m = trackAt(a, s);
    let best: Anchor | null = null;
    let near = slack;
    for (const l of lamps) {
      const off = Math.abs(((l.s - s + a.length * 1.5) % a.length) - a.length / 2);
      if (Math.sign(l.right) !== side || off >= near) continue;
      near = off;
      best = { x: l.x, y: LAMP_Y, z: l.z, kind: 'lamp' };
    }
    if (best) return best;
    const [dx, dz] = [-m.dz * side, m.dx * side];
    if (world.grid.raycast(m.x, FRONT_Y, m.z, dx, 0, dz, REACH + (side < 0 ? 4 : 0), hit, wall)) return { x: m.x + dx * hit.t, y: FRONT_Y, z: m.z + dz * hit.t, kind: 'front' };
    // Behind the kerb: out of the road, though the corner be round.
    let d = NEAR_KERB + (side < 0 ? 4 : 0);
    while (d < REACH + 12 && world.isOnRoad(m.x + dx * d, m.z + dz * d)) d += 0.5;
    const at: Anchor = { x: m.x + dx * d, y: POLE_Y, z: m.z + dz * d, kind: 'pole' };
    const old = poles.find((p) => Math.hypot(p.x - at.x, p.z - at.z) < 8);
    if (old) return old;
    poles.push(at);
    return at;
  };
  /** Whether the street's kerbs are both missing beside the first track at s: a junction. */
  const crossing = (s: number): boolean => {
    const m = trackAt(a, s);
    return [NEAR_KERB + 1, -NEAR_KERB - 5].some((d) => world.isOnRoad(m.x - m.dz * d, m.z + m.dx * d));
  };
  const spans: Span[] = [];
  let last = -Infinity;
  for (let s = 0; s < a.length; s += 1) {
    const r = Math.min(radius(a, s), radius(a, s + 4), radius(a, s - 4));
    const want = Math.max(LEAST, Math.min(APART, Math.sqrt(8 * r * OFF)));
    const straight = want >= APART;
    if (s - last < want) continue;
    if (straight && s - last < FREE && crossing(s)) continue;
    // On the straight, at a lamp post where one is coming up.
    const post = straight ? lamps.find((l) => l.right > 0 && l.s >= s - 3 && l.s <= s + 6) : undefined;
    const at = post ? post.s : s;
    last = at;
    const m = trackAt(a, at);
    const o = trackAt(b, trackNear(b, m.x, m.z).s);
    if (Math.hypot(o.x - m.x, o.z - m.z) > 9) continue;
    const y = WIRE_Y + HANGER;
    spans.push({ points: [anchor(at, 1, straight ? SKEW : 8), { x: m.x, y, z: m.z }, { x: o.x, y, z: o.z }, anchor(at, -1, straight ? SKEW : 8)] });
  }
  return { spans, contact: [a.pts, b.pts], poles };
}
