// What the streetcar's line (streetcar.ts) sets on the pavements: every so often a wire across the street that holds the
// contact wires up, from a lamp post, a signal's mast, a house front or, where none is near, a pole of its own; a stop of its own where
// the buses' lie too far apart; and a shelter at each stop. Poles and shelters are props, the last of the layout's.

import { pointSegDist } from '../core/math';
import { busStops, type BusStop } from './busStops';
import { makeRayHit, type StaticCollider } from './colliders';
import { CURB_H } from './constants';
import { laneAlong, laneDX, laneDZ, laneOffset, laneRight, laneX, laneZ, type Lane } from './roads';
import type { StaticWorld } from './staticWorld';
import { streetcarLine, trackAt, trackNear, WIRE_Y, type StreetcarTrack } from './streetcar';

export interface Anchor {
  x: number;
  y: number;
  z: number;
  kind: 'lamp' | 'signal' | 'front' | 'pole';
}

export interface StreetcarWires {
  /** From the kerb on the first track's right over both tracks to the other kerb. */
  spans: Array<readonly [Anchor, { x: number; y: number; z: number }, { x: number; y: number; z: number }, Anchor]>;
  /** Each track's contact wire: closed, x, z pairs. */
  contact: readonly [Float64Array, Float64Array];
}

/** A pole's height over the pavement (m). */
export const WIRE_POLE_H = 7.2;
/** A shelter: half its length, its height and how far its roof reaches from the back pane towards the road (m). */
export const SHELTER = { half: 1.8, h: 2.45, reach: 1.2 } as const;

/** Span wires stand this far apart (m) on the straight, and in a bend so near that the contact wire leaves the track's middle by OFF (m) at most. */
const APART = 30;
const LEAST = 6;
const OFF = 0.3;
/** A lamp post this far (m) up or down the street still serves: they stand 26 m apart, each side for itself. */
const SKEW = 13.5;
/** Straight over a junction, where nothing stands beside the tracks, the wires hang free for so long (m). */
const FREE = 46;
/** The wires' height on a post, on a pole and on a wall, and how far (m) from the track a wall may be. */
const LAMP_Y = 6.05;
const MAST_Y = 6.6;
const POLE_Y = 6.7;
const FRONT_Y = 7.2;
const REACH = 17;
/** The span wire over the contact wire (m): the hangers' length. */
const HANGER = 0.22;
/** The lamp posts stand this far (m) behind the kerb, and so do the poles. */
export const POST_IN = 0.9;
/** A pole keeps this far (m) from whatever else stands there, from a crossing's ends, and from where a car's doors open at a stop: three, so far behind its sign. */
const CLEAR = 0.55;
const CROSSING = 3;
/** ... and from the line walkers keep to (m): his half width, the post's, and a hand's breadth. */
const WALKER = 0.75;
const DOORS = [1, 9.25, 17.2] as const;
const DOOR_HALF = 1.2;
/** A shelter's middle stands so far (m) before its sign, between the first two doors, nearest the first of these that has room; its back pane so far behind the kerb. */
const SHELTER_AT = [5.2, 4.7, 5.7, 4.2, 6.2] as const;
const SHELTER_IN = 1.55;
/** Where the stops along a track lie farther apart than this (m), the streetcar has one of its own between them, this far from a junction and on a straight. */
const LONG_GAP = 500;
const STOP_FREE = 24;

/** The track's radius (m) about s, Infinity on the straight. */
function radius(t: StreetcarTrack, s: number): number {
  const [a, b] = [trackAt(t, s - 3), trackAt(t, s + 3)];
  const turn = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));
  return turn < 1e-3 ? Infinity : 6 / turn;
}

export type PutProp = (kind: 'wirePole' | 'tramShelter', x: number, z: number, rot: number, color: number) => void;

/** Sets the poles and shelters out through `put` and hangs the wires between them; null on a plan without a line. */
export function streetcarStreet(world: StaticWorld, put: PutProp): StreetcarWires | null {
  const line = streetcarLine(world.roads);
  if (!line) return null;
  const [a, b] = line;
  // From the first track's middle to the kerb on its right, and to that on its left (m).
  const own = a.pieces.find((p) => p.lane)!.lane!;
  const KERB = [own.line.width / 2 - laneOffset(own), own.line.width / 2 + laneOffset(own)] as const;
  const poles: Anchor[] = [];
  const crossings = world.walk.nodes.filter((n) => n.edges.some((e) => e.crosswalk));
  /** Nothing stands within r of (x, z), which is pavement at the kerb's height for as far. */
  const free = (x: number, z: number, r: number): boolean => {
    if (Math.abs(world.groundHeight(x, z) - CURB_H) > 0.01) return false;
    for (let k = 0; k < 12; k++) if (world.isOnRoad(x + Math.cos((k * Math.PI) / 6) * r, z + Math.sin((k * Math.PI) / 6) * r)) return false;
    let clear = true;
    world.grid.query(x - r, z - r, x + r, z + r, (c) => {
      if (c.y0 < 2.4) clear = false;
    });
    return clear;
  };
  /** Whether a post at (x, z) would stand in the walkers' way. */
  const inTheWay = (x: number, z: number): boolean => world.walk.walkEdges.some(([p, q]) => {
    const [m, n] = [world.walk.nodes[p]!, world.walk.nodes[q]!];
    return Math.abs(m.x - x) + Math.abs(n.x - x) < Math.abs(m.x - n.x) + 4 && pointSegDist(x, z, m.x, m.z, n.x, n.z) < WALKER;
  });
  const pole = (x: number, z: number, rot: number, stop: boolean): Anchor => {
    const p: Anchor = { x, y: POLE_Y, z, kind: 'pole' };
    poles.push(p);
    put('wirePole', x, z, rot, stop ? 1 : 0);
    return p;
  };

  // The streetcar's own stops first: each has its sign on a pole.
  const shared = busStops(world);
  for (const t of line) {
    const at = shared.filter((s) => alongside(t, s.lane)).map((s) => trackNear(t, s.x, s.z).s).sort((p, q) => p - q);
    at.forEach((from, k) => {
      const gap = k + 1 < at.length ? at[k + 1]! - from : at[0]! + t.length - from;
      if (gap <= LONG_GAP) return;
      for (let d = 0; d < gap / 2 - 100; d += 2) for (const s of d ? [from + gap / 2 - d, from + gap / 2 + d] : [from + gap / 2]) {
        const w = ((s % t.length) + t.length) % t.length;
        const piece = t.pieces.find((p) => p.lane && w > p.from + STOP_FREE && w < p.to - STOP_FREE);
        if (!piece || [-20, -10, 0, 10].some((o) => radius(t, w + o) < 150)) continue;
        const m = trackAt(t, w);
        const [rx, rz] = [-m.dz, m.dx];
        const [x, z] = [m.x + rx * (KERB[0] + POST_IN), m.z + rz * (KERB[0] + POST_IN)];
        // The way past behind the sign is open, and there is room for the shelter.
        if (!free(x, z, CLEAR) || !free(x + rx * 1.7, z + rz * 1.7, 0.6)) continue;
        const kerb = kerbLane(world, piece.lane!);
        if (!shelterAt(kerb, laneAlong(kerb, x, z), free)) continue;
        pole(x, z, Math.atan2(-rx, -rz), true);
        return;
      }
    });
  }
  const stops = busStops(world).filter((s) => line.some((t) => alongside(t, s.lane)));
  const doors = stops.flatMap((s) => DOORS.map((d) => ({ x: laneX(s.lane, s.s - d), z: laneZ(s.lane, s.s - d), dx: laneDX(s.lane, s.s - d), dz: laneDZ(s.lane, s.s - d) })));
  const atDoor = (x: number, z: number) => doors.some((d) => Math.abs((x - d.x) * d.dx + (z - d.z) * d.dz) < DOOR_HALF && Math.hypot(x - d.x, z - d.z) < 5);
  for (const s of stops) {
    const at = shelterAt(s.lane, s.s, free);
    if (at) put('tramShelter', at.x, at.z, at.rot, 0);
  }

  const posts = world.layout.props.flatMap((p) => {
    if (p.kind !== 'lamp' && p.kind !== 'signal') return [];
    const at = trackNear(a, p.x, p.z);
    if (at.d > 15) return [];
    const m = trackAt(a, at.s);
    return [{ x: p.x, z: p.z, kind: p.kind, s: at.s, right: (p.z - m.z) * m.dx - (p.x - m.x) * m.dz }];
  });
  const hit = makeRayHit();
  const wall = (c: StaticCollider) => c.tag === 'building';
  /** What stands on one side (1 the first track's right, -1 its left) of the first track about s; null where nothing does and nothing may. */
  const anchor = (s: number, side: 1 | -1, slack: number): Anchor | null => {
    let best: Anchor | null = null;
    let near = slack;
    for (const l of posts) {
      const off = Math.abs(((l.s - s + a.length * 1.5) % a.length) - a.length / 2);
      if (Math.sign(l.right) !== side || off >= near) continue;
      near = off;
      best = { x: l.x, y: l.kind === 'lamp' ? LAMP_Y : MAST_Y, z: l.z, kind: l.kind };
    }
    if (best) return best;
    const m = trackAt(a, s);
    const [dx, dz] = [-m.dz * side, m.dx * side];
    const kerb = side > 0 ? KERB[0] : KERB[1];
    const old = poles.find((p) => Math.hypot(p.x - m.x - dx * (kerb + 2), p.z - m.z - dz * (kerb + 2)) < 9);
    if (old) return old;
    if (world.grid.raycast(m.x, FRONT_Y, m.z, dx, 0, dz, REACH + side * -2 + 2, hit, wall)) return { x: m.x + dx * hit.t, y: FRONT_Y, z: m.z + dz * hit.t, kind: 'front' };
    // As far behind the kerb as the lamps, however round the corner is; a little up or down the street where something is in the way.
    for (const o of [0, 1.5, -1.5, 3, -3, 4.5, -4.5]) {
      const q = trackAt(a, s + o);
      const [ox, oz] = [-q.dz * side, q.dx * side];
      for (let d = kerb + POST_IN; d < REACH + 8; d += 0.25) {
        const [x, z] = [q.x + ox * d, q.z + oz * d];
        if ([...Array(16).keys()].some((k) => world.isOnRoad(x + Math.cos((k * Math.PI) / 8) * (POST_IN - 0.02), z + Math.sin((k * Math.PI) / 8) * (POST_IN - 0.02)))) continue;
        if (free(x, z, CLEAR) && !atDoor(x, z) && !inTheWay(x, z) && !crossings.some((n) => Math.hypot(n.x - x, n.z - z) < CROSSING)) return pole(x, z, Math.atan2(-ox, -oz), false);
        break;
      }
    }
    return null;
  };
  /** Whether the street's kerbs are both missing beside the first track at s: a junction. */
  const crossing = (s: number): boolean => {
    const m = trackAt(a, s);
    return [KERB[0] + 1.5, -KERB[1] - 1.5].some((d) => world.isOnRoad(m.x - m.dz * d, m.z + m.dx * d));
  };
  const spans: Array<StreetcarWires['spans'][number]> = [];
  let last = -Infinity;
  for (let s = 0; s < a.length; s += 1) {
    const r = Math.min(radius(a, s), radius(a, s + 4), radius(a, s - 4));
    const want = Math.max(LEAST, Math.min(APART, Math.sqrt(8 * r * OFF)));
    const straight = want >= APART;
    if (s - last < want) continue;
    if (straight && s - last < FREE && crossing(s)) continue;
    // On the straight, at a post where one is coming up.
    const post = straight ? posts.find((l) => l.right > 0 && l.s >= s - 3 && l.s <= s + 6) : undefined;
    const at = post ? post.s : s;
    const m = trackAt(a, at);
    const o = trackAt(b, trackNear(b, m.x, m.z).s);
    if (Math.hypot(o.x - m.x, o.z - m.z) > 9) continue;
    const [right, left] = [anchor(at, 1, straight ? SKEW : 8), anchor(at, -1, straight ? SKEW : 8)];
    if (!right || !left) continue;
    last = at;
    const y = WIRE_Y + HANGER;
    spans.push([right, { x: m.x, y, z: m.z }, { x: o.x, y, z: o.z }, left]);
  }
  return { spans, contact: [a.pts, b.pts] };
}

/** Whether a lane runs beside a track, the same way. */
function alongside(t: StreetcarTrack, lane: Lane): boolean {
  return t.pieces.some((p) => p.lane?.from === lane.from && p.lane.to === lane.to);
}

/** The lane by the kerb beside a track's own. */
function kerbLane(world: StaticWorld, lane: Lane): Lane {
  return world.roads.lanesBetween(lane.from, lane.to).reduce((p, q) => (q.index > p.index ? q : p));
}

/** Where a shelter stands for a sign `s` m down a lane by the kerb, and which way it faces; null where there is no room. */
function shelterAt(lane: Lane, s: number, free: (x: number, z: number, r: number) => boolean): { x: number; z: number; rot: number } | null {
  const out = lane.line.width / 2 - laneOffset(lane) + SHELTER_IN;
  for (const back of SHELTER_AT) {
    const m = s - back;
    if (m - SHELTER.half < 6) continue;
    const at = (o: number, d: number) => [laneX(lane, m + o) - laneDZ(lane, m + o) * d, laneZ(lane, m + o) + laneDX(lane, m + o) * d] as const;
    // Room for it, and for the walkers between it and the houses.
    if (![-1.8, -1.2, -0.6, 0, 0.6, 1.2, 1.8].every((o) => free(...at(o, out - 0.55), 0.6) && free(...at(o, out + 0.75), 0.6))) continue;
    const [x, z] = at(0, out);
    return { x, z, rot: Math.atan2(laneDZ(lane, m), -laneDX(lane, m)) };
  }
  return null;
}

/** The stops only the streetcar calls at: its poles with a sign, on the lanes by the kerb. */
export function ownStops(world: StaticWorld): Array<Pick<BusStop, 'prop' | 'x' | 'y' | 'z' | 'rot' | 'lane' | 's'>> {
  const line = streetcarLine(world.roads);
  if (!line) return [];
  return world.layout.props.flatMap((p, prop) => {
    if (p.kind !== 'wirePole' || p.color !== 1) return [];
    let best: Lane | null = null;
    let near = 5;
    for (const t of line) for (const { lane } of t.pieces) {
      if (!lane) continue;
      const kerb = kerbLane(world, lane);
      const [s, right] = [laneAlong(kerb, p.x, p.z), laneRight(kerb, p.x, p.z)];
      if (s < 0 || s > kerb.length || right <= 0 || right >= near) continue;
      near = right;
      best = kerb;
    }
    return best ? [{ prop, x: p.x, y: p.y, z: p.z, rot: p.rot, lane: best, s: laneAlong(best, p.x, p.z) }] : [];
  });
}
