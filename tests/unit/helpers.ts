import * as THREE from 'three';
import type { V3 } from '../../src/core/math';
import type { Character, Vehicle } from '../../src/sim/entities';
import { neutralInput, type PlayerInput } from '../../src/sim/input';
import { Sim, type SimOptions } from '../../src/sim/sim';
import { laneHeading, laneX, laneZ, type Lane, type RoadNetwork, type RoadNode } from '../../src/world/roads';
import type { StaticCollider } from '../../src/world/colliders';
import type { RoadLine } from '../../src/world/layout';
import { ORBIT_TOP } from '../../src/world/orbit';
import { StaticWorld } from '../../src/world/staticWorld';

let shared: StaticWorld | null = null;
/** The city is immutable apart from broken props; share it between tests for speed. */
export function world(): StaticWorld {
  if (!shared) shared = new StaticWorld();
  return shared;
}

// Historical layout fingerprints predate vehicle-felled trees. tree_impacts.test.ts checks the new
// collision metadata against every trunk, while the fingerprints still cover the full geometry.
export function beforeTreeImpacts(c: StaticCollider): StaticCollider {
  return c.tag === 'tree' || c.tag === 'palm' ? { ...c, breakable: false, propIndex: -1 } : c;
}

/**
 * The world's colliders as they were before ten shops and the bank got a room to walk into (world/shops.ts) and the parks their lanterns
 * (world/parkLamps.ts), the cemetery its wall (world/cemeteryWall.ts) and the docks their fences (world/dockFence.ts): without their own, which follow every other, and with the ground floors over those rooms, which now
 * start at the ceiling, on the ground again.
 */
export function olderColliders(w: StaticWorld): StaticCollider[] {
  const all = w.grid.colliders;
  const ceilings = new Set(w.places.rooms.map((p) => p.ceiling));
  if (w.orbit) ceilings.add(ORBIT_TOP);
  const own = all.filter((c) => c.propIndex >= w.layout.firstQuaySignal && c.propIndex < w.layout.firstDockFence);
  return all.slice(0, all.indexOf(own[own.length - 1]!) + 1).map((c) => ({ ...beforeTreeImpacts(c), y0: c.tag === 'building' && ceilings.has(c.y0) ? 0 : c.y0 }));
}

export function freshWorld(): StaticWorld {
  return new StaticWorld();
}

export function makeSim(opts: SimOptions = {}): Sim {
  return new Sim({ world: freshWorld(), ambient: false, police: true, ...opts });
}

export function input(over: Partial<PlayerInput> = {}): PlayerInput {
  return { ...neutralInput(), ...over };
}

/** Steps the sim for `seconds` at 60 fps; `fn` may adjust input every frame. */
export function step(sim: Sim, seconds: number, inp: PlayerInput | ((t: number) => PlayerInput) = input(), dt = 1 / 60): void {
  const frames = Math.round(seconds / dt);
  for (let i = 0; i < frames; i++) {
    const cur = typeof inp === 'function' ? inp(i * dt) : inp;
    // Keep a plausible camera pose for visibility heuristics.
    if (cur.aimOrigin.x === 0 && cur.aimOrigin.z === 0 && cur.aimOrigin.y === 0) {
      const p = sim.playerPos();
      cur.aimOrigin = { x: p.x, y: p.y + 3, z: p.z - 6 };
    }
    sim.update(dt, cur);
  }
}

/** Input that aims from slightly behind the player at a target point. */
export function aimAt(sim: Sim, target: V3, over: Partial<PlayerInput> = {}): PlayerInput {
  const p = sim.playerPos();
  const o = { x: p.x, y: p.y + 1.6, z: p.z };
  let dx = target.x - o.x;
  let dy = target.y - o.y;
  let dz = target.z - o.z;
  const l = Math.hypot(dx, dy, dz) || 1;
  dx /= l;
  dy /= l;
  dz /= l;
  // Pull the camera origin back along the ray, like a third-person camera.
  return input({ aimOrigin: { x: o.x - dx * 3, y: o.y - dy * 3, z: o.z - dz * 3 }, aimDir: { x: dx, y: dy, z: dz }, cameraYaw: Math.atan2(dx, dz), ...over });
}

export function teleport(sim: Sim, x: number, z: number): void {
  const p = sim.player;
  if (p.vehicle) {
    const v = p.vehicle;
    v.pos.x = x;
    v.pos.z = z;
    v.pos.y = sim.world.groundHeight(x, z);
    v.vel.x = 0;
    v.vel.z = 0;
  } else {
    p.pos.x = x;
    p.pos.z = z;
    p.pos.y = sim.world.groundHeight(x, z);
    p.vel.x = 0;
    p.vel.z = 0;
  }
}

/** A point in the middle of a long straight lane, with its heading. */
/**
 * The lane that was roads.lanes[id] in the square city, before road segments could be missing (docs/map.md): the
 * fixtures that name lanes by number keep their places whatever the map closes elsewhere. That order was the
 * junctions by id, each one's directions N, E, S, W, and each direction's lanes from the centre line out.
 */
export function legacyLane(sim: { roads: RoadNetwork }, id: number): Lane {
  const roads = sim.roads;
  const { n, vLines, hLines } = roads.layout;
  const step = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
  let k = 0;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      for (let d = 0; d < 4; d++) {
        const ni = i + step[d]![0];
        const nj = j + step[d]![1];
        if (ni < 0 || ni > n || nj < 0 || nj > n) continue;
        const lanes = (d % 2 === 0 ? vLines[i]! : hLines[j]!).lanes;
        if (id < k + lanes) return roads.lanesBetween(roads.id(i, j), roads.id(ni, nj))[id - k]!;
        k += lanes;
      }
    }
  }
  throw new Error(`No lane ${id} in the square city`);
}

export function roadPoint(sim: Sim, laneIndex = 40, s = 20): { x: number; z: number; heading: number; lane: ReturnType<Sim['roads']['nearestLane']>['lane'] } {
  const lane = legacyLane(sim, laneIndex);
  return { x: laneX(lane, s), z: laneZ(lane, s), heading: laneHeading(lane, s), lane };
}

export function placeInCar(sim: Sim, v: Vehicle): void {
  sim.seat(sim.player, v, 0);
  v.usedByPlayer = true;
}

export function allFinite(sim: Sim): boolean {
  const ok = (v: V3) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
  return sim.vehicles.every((v: Vehicle) => ok(v.pos) && Number.isFinite(v.heading) && Number.isFinite(v.vel.x)) && sim.characters.every((c: Character) => ok(c.pos) && ok(c.vel));
}

/**
 * The shortest path from the first disc through every disc in order to the last, touching each anywhere in it (a race's
 * shortest line through its gates), and its corners. Each disc is sampled on rings of 48 points, so it comes out a hair
 * long.
 */
export function shortestThrough(discs: ReadonlyArray<{ x: number; z: number; r: number }>): { length: number; path: Array<{ x: number; z: number }> } {
  const points = discs.map((d) => {
    const out = [{ x: d.x, z: d.z }];
    for (let ring = 1; ring <= 4 && d.r > 0; ring++) {
      for (let k = 0; k < 48; k++) out.push({ x: d.x + Math.cos((k * Math.PI) / 24) * d.r * (ring / 4), z: d.z + Math.sin((k * Math.PI) / 24) * d.r * (ring / 4) });
    }
    return out;
  });
  let best = points[0]!.map(() => 0);
  const from: number[][] = [];
  for (let i = 1; i < points.length; i++) {
    const cost: number[] = [];
    const back: number[] = [];
    for (const p of points[i]!) {
      let c = Infinity;
      let m = 0;
      points[i - 1]!.forEach((q, j) => {
        const v = best[j]! + Math.hypot(p.x - q.x, p.z - q.z);
        if (v < c) {
          c = v;
          m = j;
        }
      });
      cost.push(c);
      back.push(m);
    }
    best = cost;
    from.push(back);
  }
  let k = best.indexOf(Math.min(...best));
  const length = best[k]!;
  const path = [points.at(-1)![k]!];
  for (let i = points.length - 1; i > 0; i--) {
    k = from[i - 1]![k]!;
    path.unshift(points[i - 1]![k]!);
  }
  return { length, path };
}

/** How far (x, z) is from the polyline through `pts`. */
export function distanceToLine(x: number, z: number, pts: ReadonlyArray<{ x: number; z: number }>): number {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(a.x + dx * t - x, a.z + dz * t - z));
  }
  return d;
}

// ---------------------------------------------------------------------------
// Frozen copies of the city's own lookups, as they were before Les Collines County joined the lane graph (docs/map.md):
// tests/unit/city_guard.test.ts holds the live ones to them. They see only the grid (nodes with i >= 0, lanes on a road
// line with index >= 0), which is all the city ever had.

const gridLaneCache = new WeakMap<RoadNetwork, Lane[]>();

function gridLanesOf(roads: RoadNetwork): Lane[] {
  let lanes = gridLaneCache.get(roads);
  if (!lanes) {
    lanes = roads.lanes.filter((l) => l.line.index >= 0);
    gridLaneCache.set(roads, lanes);
  }
  return lanes;
}

function frozenNearestIndex(lines: RoadLine[], v: number): number {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < lines.length; i++) {
    const d = Math.abs(lines[i]!.pos - v);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

function frozenSegmentIndex(lines: RoadLine[], v: number): number {
  for (let i = 0; i < lines.length - 1; i++) if (v < lines[i + 1]!.pos) return i;
  return lines.length - 2;
}

/** RoadNetwork.nearestNode as the city had it. */
export function frozenNearestNode(roads: RoadNetwork, x: number, z: number): RoadNode {
  const node = roads.node(frozenNearestIndex(roads.layout.vLines, x), frozenNearestIndex(roads.layout.hLines, z));
  if (node.degree > 0) return node;
  let best = roads.live[0]!;
  let bd = Infinity;
  for (const n of roads.live) {
    const d = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d < bd) {
      bd = d;
      best = n;
    }
  }
  return best;
}

/** RoadNetwork.nearestLane as the city had it. */
export function frozenNearestLane(roads: RoadNetwork, x: number, z: number, heading?: number): { lane: Lane; s: number; dist: number } {
  const { vLines, hLines } = roads.layout;
  const candidates: Lane[] = [];
  const vi = frozenNearestIndex(vLines, x);
  const hj = frozenNearestIndex(hLines, z);
  const sj = frozenSegmentIndex(hLines, z);
  candidates.push(...roads.lanesBetween(roads.id(vi, sj), roads.id(vi, sj + 1)), ...roads.lanesBetween(roads.id(vi, sj + 1), roads.id(vi, sj)));
  const si = frozenSegmentIndex(vLines, x);
  candidates.push(...roads.lanesBetween(roads.id(si, hj), roads.id(si + 1, hj)), ...roads.lanesBetween(roads.id(si + 1, hj), roads.id(si, hj)));
  if (candidates.length === 0) candidates.push(...gridLanesOf(roads));
  let best: Lane = candidates[0]!;
  let bestScore = Infinity;
  let bestS = 0;
  let bestDist = Infinity;
  for (const lane of candidates) {
    const s = Math.max(0, Math.min(lane.length, (x - lane.sx) * lane.dx + (z - lane.sz) * lane.dz));
    const dist = Math.hypot(x - (lane.sx + lane.dx * s), z - (lane.sz + lane.dz * s));
    const score = laneScore(lane, dist, heading);
    if (score < bestScore) {
      bestScore = score;
      best = lane;
      bestS = s;
      bestDist = dist;
    }
  }
  return { lane: best, s: bestS, dist: bestDist };
}

/** The score nearestLane ranks a lane by: its distance, plus a penalty for pointing away from `heading`. */
export function laneScore(lane: Lane, dist: number, heading?: number): number {
  if (heading === undefined) return dist;
  return dist + (1 - (Math.sin(heading) * lane.dx + Math.cos(heading) * lane.dz)) * 6;
}

/**
 * A camera at (x, y, z) looking along (dx, dy, dz), on the foot camera's resting lens (60 degrees, 16:9 unless given):
 * what MarkerView.syncMarkers takes as the camera.
 */
export function lensAt(x: number, y: number, z: number, dx: number, dy: number, dz: number, fov = 60, aspect = 16 / 9): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(fov, aspect, 0.1, 3000);
  c.position.set(x, y, z);
  c.lookAt(x + dx, y + dy, z + dz);
  c.updateMatrixWorld();
  return c;
}
