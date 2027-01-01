// Directed lane graph built on top of the road grid: lanes, turn curves through
// intersections, traffic signal phases and A* routing between intersections.
// Les Collines County's roads (world/country) follow the grid's nodes, lanes and turns, which keep their ids: chains of
// straight lanes through bend nodes, joined to the grid at two gateways (docs/map.md).

import { pointSegDist } from '../core/math';
import { Rng } from '../core/rng';
import { CROSSWALK_W, KERB_LANE_W, LANE_W } from './constants';
import { COUNTRY_SPEED, laneEnd, slotOf, STOP_SIGNS, type CountryGraph, type CountryRoad, type CountyJunction } from './country';
import { DIR_VECTORS, hashInts, mkRect, rectContains, roadFrom, type CityLayout, type Rect, type RoadLine } from './layout';
import { lineCum, lineLength, nearestOnLine, offsetLine, reversed, simplify, subLine } from './outline';
import type { Street } from './streets';
import { parksAtKerb } from './country/harbour';
import { WEST_BOX, onWestStreet } from './country/westCity';

export type Dir = 0 | 1 | 2 | 3; // N E S W
export type Axis = 'NS' | 'EW';
export type TurnKind = 'straight' | 'left' | 'right';
export type SignalState = 'green' | 'yellow' | 'red';

export const SIGNAL_GREEN = 11;
export const SIGNAL_YELLOW = 3;
export const SIGNAL_ALL_RED = 2;
export const SIGNAL_HALF = SIGNAL_GREEN + SIGNAL_YELLOW + SIGNAL_ALL_RED;
export const SIGNAL_CYCLE = SIGNAL_HALF * 2;
/** Pedestrians may start across a road in the first PED_WALK seconds of the green beside them. */
export const PED_WALK = SIGNAL_GREEN - 5;

/** The county's signal offsets draw from their own generator, never the grid's. */
const OUTER_SALT = 0x1a5;
/** How near a gateway (m) a point in the city may find a county lane its nearest. */
const GATEWAY_REACH = 40;
/** nearestLane's squares (m) on a plan that bends, and how far (m) round one its lanes are looked for. */
const LANE_CELL = 32;
const LANE_REACH = 48;

export function axisOf(dir: Dir): Axis {
  return dir === 0 || dir === 2 ? 'NS' : 'EW';
}

export function reverseDir(dir: Dir): Dir {
  return ((dir + 2) % 4) as Dir;
}

export interface RoadNode {
  id: number;
  i: number;
  j: number;
  x: number;
  z: number;
  /** Half extents of the intersection box. */
  halfX: number;
  halfZ: number;
  neighbors: [number, number, number, number];
  degree: number;
  signal: boolean;
  offset: number;
  /** A junction without lights: bit d is set when traffic coming in from slot d (neighbors[d]) must stop (stopsAt). */
  stops: number;
}

export interface Turn {
  kind: TurnKind;
  from: Lane;
  to: Lane;
  /** Polyline from the end of `from` to the start of `to` as x,z pairs. */
  pts: Float64Array;
  length: number;
  /** Respects lane discipline (inner lane turns left, outer lane turns right). */
  legal: boolean;
  /** Its tightest radius (m), on a plan that bends. */
  radius?: number;
}

export interface Lane {
  id: number;
  from: number;
  to: number;
  dir: Dir;
  index: number;
  lanesInDir: number;
  line: RoadLine;
  /** How wide (m) each lane of its road is (see laneW). */
  width: number;
  sx: number;
  sz: number;
  ex: number;
  ez: number;
  /** Which way it runs (a unit) and its heading: from end to end where it bends (laneDX, laneDZ and laneHeading say how it runs at a place). */
  dx: number;
  dz: number;
  length: number;
  heading: number;
  /** A lane that bends: its points from start to end (x, z pairs) and the metres to each; null on a straight one. */
  pts: Float64Array | null;
  cum: Float64Array | null;
  turns: Turn[];
  speedLimit: number;
}

/** How wide the lanes of a road are: LANE_W, or where cars park along its kerbs what those leave of it, shared out. */
export function laneW(road: { readonly width: number; readonly lanes: number }, kerbside = false): number {
  return kerbside ? (road.width / 2 - KERB_LANE_W) / road.lanes : LANE_W;
}

/** How far (m) from the middle of its road a lane's own middle runs. */
export function laneOffset(l: Lane): number {
  return l.width * (l.index + 0.5);
}

/** Which piece of a lane that bends holds the point s metres along it: the index of its first point. */
function piece(cum: Float64Array, s: number): number {
  let k = 0;
  while (k < cum.length - 2 && cum[k + 1]! <= s) k++;
  return k;
}

/** The point `s` metres along a lane; before its start and past its end, straight on. */
export function laneX(l: Lane, s: number): number {
  const { pts, cum } = l;
  if (!pts || !cum) return l.sx + l.dx * s;
  const k = piece(cum, s);
  return pts[k * 2]! + ((pts[k * 2 + 2]! - pts[k * 2]!) * (s - cum[k]!)) / (cum[k + 1]! - cum[k]!);
}

export function laneZ(l: Lane, s: number): number {
  const { pts, cum } = l;
  if (!pts || !cum) return l.sz + l.dz * s;
  const k = piece(cum, s);
  return pts[k * 2 + 1]! + ((pts[k * 2 + 3]! - pts[k * 2 + 1]!) * (s - cum[k]!)) / (cum[k + 1]! - cum[k]!);
}

/** The way a lane runs `s` metres along it (a unit), and its heading there. */
export function laneDX(l: Lane, s: number): number {
  const { pts, cum } = l;
  if (!pts || !cum) return l.dx;
  const k = piece(cum, s);
  return (pts[k * 2 + 2]! - pts[k * 2]!) / (cum[k + 1]! - cum[k]!);
}

export function laneDZ(l: Lane, s: number): number {
  const { pts, cum } = l;
  if (!pts || !cum) return l.dz;
  const k = piece(cum, s);
  return (pts[k * 2 + 3]! - pts[k * 2 + 1]!) / (cum[k + 1]! - cum[k]!);
}

export function laneHeading(l: Lane, s: number): number {
  return l.pts ? Math.atan2(laneDX(l, s), laneDZ(l, s)) : l.heading;
}

/** Metres along a lane to the point of it nearest (x, z): below 0 before its start, more than its length past its end. */
export function laneAlong(l: Lane, x: number, z: number): number {
  const { pts, cum } = l;
  if (!pts || !cum) return (x - l.sx) * l.dx + (z - l.sz) * l.dz;
  let best = Infinity;
  let at = 0;
  const last = cum.length - 2;
  for (let k = 0; k <= last; k++) {
    const len = cum[k + 1]! - cum[k]!;
    const ux = (pts[k * 2 + 2]! - pts[k * 2]!) / len;
    const uz = (pts[k * 2 + 3]! - pts[k * 2 + 1]!) / len;
    const px = x - pts[k * 2]!;
    const pz = z - pts[k * 2 + 1]!;
    const t = Math.min(k === last ? Infinity : len, Math.max(k === 0 ? -Infinity : 0, px * ux + pz * uz));
    const d = (px - ux * t) ** 2 + (pz - uz * t) ** 2;
    if (d < best) {
      best = d;
      at = cum[k]! + t;
    }
  }
  return at;
}

/** How far (m) to the right of a lane's middle (x, z) lies: below 0 to its left. */
export function laneRight(l: Lane, x: number, z: number): number {
  if (!l.pts) return (z - l.sz) * l.dx - (x - l.sx) * l.dz;
  const s = laneAlong(l, x, z);
  return (z - laneZ(l, s)) * laneDX(l, s) - (x - laneX(l, s)) * laneDZ(l, s);
}

/** The distance (m) from (x, z) to a lane. */
export function laneDist(l: Lane, x: number, z: number): number {
  return l.pts ? nearestOnLine(l.pts, x, z).d : pointSegDist(x, z, l.sx, l.sz, l.ex, l.ez);
}

export interface RoadSegment {
  a: number;
  b: number;
  vertical: boolean;
  line: RoadLine;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export class RoadNetwork {
  /** Every junction of the grid by id (j * (n + 1) + i); one with no road left (degree 0) is dead. */
  readonly nodes: RoadNode[] = [];
  /** The junctions some road reaches. */
  readonly live: RoadNode[] = [];
  readonly lanes: Lane[] = [];
  readonly segments: RoadSegment[] = [];
  private readonly lanesByEdge = new Map<number, Lane[]>();
  /** distanceField() results by goal node. */
  private readonly fields = new Map<number, Float64Array>();
  /** Junctions held green along one axis (see holdSignal). */
  private readonly holds = new Map<number, Axis>();
  private readonly n: number;
  /** The grid's nodes and lanes, ids 0 to gridNodeCount - 1 and gridLaneCount - 1; the county's come after them. */
  readonly gridNodeCount: number;
  readonly gridLaneCount: number;
  readonly gridNodes: readonly RoadNode[];
  readonly gridLanes: readonly Lane[];
  /** Les Collines County's roads, each with its nodes in order along it (grid ids at the gateways), for the renderers. */
  readonly outerRoads: ReadonlyArray<{ road: CountryRoad; nodes: readonly number[] }>;
  private readonly outerLanes: readonly Lane[];
  private readonly junctions: Readonly<Record<CountyJunction, number>>;
  /** The grid junctions the county's roads leave from, and the links' mouths through the promenade beside them. */
  private readonly gateways: readonly RoadNode[];
  readonly mouths: readonly Rect[];
  /** The county's road surface: each stretch as its centre line and half width, each junction's box as a disc. */
  /** On a plan that bends: the lanes near each LANE_CELL m square of the city, for nearestLane. */
  private readonly laneCells = new Map<number, Lane[]>();
  private readonly outerSurface: { segs: Float64Array; discs: Float64Array; bounds: Rect };

  constructor(readonly layout: CityLayout) {
    const { vLines, hLines } = layout;
    this.n = layout.n;
    const n = this.n;
    const rng = new Rng((layout.seed * 31337) >>> 0);

    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const neighbors: [number, number, number, number] = [
          roadFrom(layout, i, j, 0) ? this.id(i, j - 1) : -1,
          roadFrom(layout, i, j, 1) ? this.id(i + 1, j) : -1,
          roadFrom(layout, i, j, 2) ? this.id(i, j + 1) : -1,
          roadFrom(layout, i, j, 3) ? this.id(i - 1, j) : -1,
        ];
        const degree = neighbors.filter((v) => v >= 0).length;
        const at = layout.shape?.node(this.id(i, j));
        this.nodes.push({
          id: this.id(i, j),
          i,
          j,
          x: at ? at.x : vLines[i]!.pos,
          z: at ? at.z : hLines[j]!.pos,
          halfX: vLines[i]!.width / 2,
          halfZ: hLines[j]!.width / 2,
          neighbors,
          degree,
          signal: degree >= 3,
          offset: rng.range(0, SIGNAL_CYCLE),
          stops: 0,
        });
      }
    }
    for (const node of this.nodes) if (node.degree > 0) this.live.push(node);

    // Segments (undirected) and lanes (directed).
    if (layout.shape) this.addBent();
    else for (const a of this.nodes) {
      for (let d = 0; d < 4; d++) {
        const bId = a.neighbors[d]!;
        if (bId < 0) continue;
        const b = this.nodes[bId]!;
        const dir = d as Dir;
        const vertical = dir === 0 || dir === 2;
        const line = vertical ? vLines[a.i]! : hLines[a.j]!;
        if (dir === 1 || dir === 2) {
          // Record each undirected segment once.
          if (vertical) {
            this.segments.push({ a: a.id, b: b.id, vertical, line, minX: line.pos - line.width / 2, maxX: line.pos + line.width / 2, minZ: a.z + a.halfZ, maxZ: b.z - b.halfZ });
          } else {
            this.segments.push({ a: a.id, b: b.id, vertical, line, minX: a.x + a.halfX, maxX: b.x - b.halfX, minZ: line.pos - line.width / 2, maxZ: line.pos + line.width / 2 });
          }
        }
        const u = DIR_VECTORS[dir]!;
        const rx = -u.z;
        const rz = u.x;
        const halfA = vertical ? a.halfZ : a.halfX;
        const halfB = vertical ? b.halfZ : b.halfX;
        const list: Lane[] = [];
        for (let k = 0; k < line.lanes; k++) {
          const off = LANE_W * (k + 0.5);
          const sx = a.x + u.x * (halfA + CROSSWALK_W) + rx * off;
          const sz = a.z + u.z * (halfA + CROSSWALK_W) + rz * off;
          const ex = b.x - u.x * (halfB + CROSSWALK_W) + rx * off;
          const ez = b.z - u.z * (halfB + CROSSWALK_W) + rz * off;
          const lane: Lane = {
            id: this.lanes.length,
            from: a.id,
            to: b.id,
            dir,
            index: k,
            lanesInDir: line.lanes,
            line,
            width: LANE_W,
            sx,
            sz,
            ex,
            ez,
            dx: u.x,
            dz: u.z,
            length: Math.hypot(ex - sx, ez - sz),
            heading: Math.atan2(u.x, u.z),
            pts: null,
            cum: null,
            turns: [],
            speedLimit: line.avenue ? 17 : 12.5,
          };
          this.lanes.push(lane);
          list.push(lane);
        }
        this.lanesByEdge.set(a.id * 4 + dir, list);
      }
    }

    // Turns.
    for (const lane of this.lanes) {
      const node = this.nodes[lane.to]!;
      const options: Array<[TurnKind, Dir]> = [
        ['straight', lane.dir],
        ['left', ((lane.dir + 3) % 4) as Dir],
        ['right', ((lane.dir + 1) % 4) as Dir],
      ];
      for (const [kind, od] of options) {
        if (node.neighbors[od]! < 0) continue;
        const outs = this.lanesByEdge.get(node.id * 4 + od);
        if (!outs || outs.length === 0) continue;
        const outIndex = kind === 'straight' ? Math.min(lane.index, outs.length - 1) : kind === 'left' ? 0 : outs.length - 1;
        const to = outs[outIndex]!;
        const legal = lane.lanesInDir === 1 || kind === 'straight' || (kind === 'left' ? lane.index === 0 : lane.index === lane.lanesInDir - 1);
        lane.turns.push(layout.shape ? bentTurn(kind, lane, to, legal) : makeTurn(kind, lane, to, legal));
      }
      // Corner nodes may have no legal turn for some lanes: allow everything there.
      if (lane.turns.length > 0 && !lane.turns.some((t) => t.legal)) for (const t of lane.turns) t.legal = true;
    }

    this.gridNodeCount = this.nodes.length;
    this.gridLaneCount = this.lanes.length;
    this.gridNodes = this.nodes.slice();
    this.gridLanes = this.lanes.slice();
    const graph = layout.country.graph;
    this.junctions = graph.junctions;
    this.outerRoads = layout.country.roads.map((road, k) => ({ road, nodes: graph.roadNodes[k]! }));
    this.addOuter(graph);
    this.outerLanes = this.lanes.slice(this.gridLaneCount);
    this.gateways = [...new Set(graph.gateways.map((g) => this.nodes[g.node]!))];
    const b = layout.bounds;
    this.mouths = this.gateways.map((g) => mkRect(b.landMinX, g.z - hLines[g.j]!.width / 2, layout.shape ? g.x : b.cityMinX, g.z + hLines[g.j]!.width / 2));
    this.outerSurface = outerSurface(this.nodes, graph);
  }

  /**
   * Les Collines County's roads (world/country), after the grid's nodes, lanes and turns, which keep their ids and order.
   * A node per vertex, signalled where three roads meet and a bend where two do; each link in the slot of its bearing
   * at its first node and in the opposite one at its second, so a lane's reverse is laneFrom(lane.to,
   * reverseDir(lane.dir), 0) as on the grid; lanes straight along each link; the turns at a bend its one continuation,
   * at a junction the grid's. A gateway gains its link in the empty west slot, and its approaches the one turn into it,
   * after their own.
   */
  private addOuter(graph: CountryGraph): void {
    const rng = new Rng(hashInts(this.layout.seed, OUTER_SALT));
    const stopped = new Set(STOP_SIGNS.map((name) => graph.junctions[name]));
    const { kerbside } = this.layout.plan;
    for (const v of graph.vertices) {
      const degree = v.links.length;
      this.nodes.push({ id: v.id, i: -1, j: -1, x: v.x, z: v.z, halfX: v.half, halfZ: v.half, neighbors: [-1, -1, -1, -1], degree, signal: degree >= 3 && !stopped.has(v.id), offset: rng.range(0, SIGNAL_CYCLE), stops: 0 });
    }
    for (const link of graph.links) {
      const a = this.nodes[link.a]!;
      const b = this.nodes[link.b]!;
      const slot = slotOf(b.x - a.x, b.z - a.z);
      a.neighbors[slot] = b.id;
      b.neighbors[(slot + 2) % 4] = a.id;
    }
    // At a stop sign, every arm below the junction's highest priority stops.
    for (const id of stopped) {
      const node = this.nodes[id]!;
      const arms = graph.vertices[id - this.gridNodeCount]!.links.map((l) => graph.links[l]!);
      const top = Math.max(...arms.map((l) => l.road.priority));
      for (const l of arms) if (l.road.priority < top) node.stops |= 1 << node.neighbors.indexOf(l.a === id ? l.b : l.a);
    }
    for (const g of graph.gateways) this.nodes[g.node]!.degree = this.nodes[g.node]!.neighbors.filter((v) => v >= 0).length;
    const lines = new Map(this.layout.country.roads.map((r): [CountryRoad, RoadLine] => [r, { index: -1, vertical: false, pos: NaN, width: r.width, lanes: r.lanes, avenue: false, name: r.name }]));
    for (const link of graph.links) {
      for (const [from, to] of [[link.a, link.b], [link.b, link.a]] as const) {
        const a = this.nodes[from]!;
        const b = this.nodes[to]!;
        const dir = a.neighbors.indexOf(b.id) as Dir;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const ux = (b.x - a.x) / len;
        const uz = (b.z - a.z) / len;
        const endA = this.laneEndAt(a, dir);
        const endB = this.laneEndAt(b, reverseDir(dir));
        const line = lines.get(link.road)!;
        const wide = laneW(line, kerbside && parksAtKerb(link.road, a, b));
        const list: Lane[] = [];
        for (let k = 0; k < line.lanes; k++) {
          const off = wide * (k + 0.5);
          const sx = a.x + ux * endA - uz * off;
          const sz = a.z + uz * endA + ux * off;
          const ex = b.x - ux * endB - uz * off;
          const ez = b.z - uz * endB + ux * off;
          const lane: Lane = {
            id: this.lanes.length,
            from: a.id,
            to: b.id,
            dir,
            index: k,
            lanesInDir: line.lanes,
            line,
            width: wide,
            sx,
            sz,
            ex,
            ez,
            dx: ux,
            dz: uz,
            length: Math.hypot(ex - sx, ez - sz),
            heading: Math.atan2(ux, uz),
            pts: null,
            cum: null,
            turns: [],
            speedLimit: Math.min(COUNTRY_SPEED[link.road.kind], Math.sqrt(4.5 * link.radius)),
          };
          this.lanes.push(lane);
          list.push(lane);
        }
        this.lanesByEdge.set(a.id * 4 + dir, list);
      }
    }
    for (const lane of this.lanes.slice(this.gridLaneCount)) {
      const node = this.nodes[lane.to]!;
      if (this.isBend(node)) {
        const back = reverseDir(lane.dir);
        const on = node.neighbors.findIndex((nb, d) => nb >= 0 && d !== back);
        const outs = this.lanesByEdge.get(node.id * 4 + on)!;
        lane.turns.push(outerTurn('straight', lane, outs[Math.min(lane.index, outs.length - 1)]!, true));
        continue;
      }
      for (const od of [lane.dir, (lane.dir + 3) % 4, (lane.dir + 1) % 4] as Dir[]) {
        const t = this.junctionTurn(lane, od);
        if (t) lane.turns.push(t);
      }
      if (lane.turns.length > 0 && !lane.turns.some((t) => t.legal)) for (const t of lane.turns) t.legal = true;
    }
    for (const g of graph.gateways) {
      const node = this.nodes[g.node]!;
      const slot = node.neighbors.findIndex((nb) => nb >= this.gridNodeCount) as Dir;
      for (const lane of this.lanes.slice(0, this.gridLaneCount)) {
        if (lane.to !== node.id) continue;
        const t = this.junctionTurn(lane, slot);
        if (t) lane.turns.push(t);
      }
    }
  }

  /** Where a lane ends short of a node along slot `dir`: past a junction's box and crosswalk, half a metre from a bend. */
  private laneEndAt(node: RoadNode, dir: Dir): number {
    if (node.i >= 0) return (dir === 1 || dir === 3 ? node.halfX : node.halfZ) + CROSSWALK_W;
    return laneEnd(node.halfX);
  }

  /**
   * The turn from `lane` into slot `od` of the junction it reaches, as the grid makes them: straight on, left or right
   * (none back), the inner lane turning left and the outer right. Null when no road leaves there.
   */
  private junctionTurn(lane: Lane, od: Dir): Turn | null {
    const node = this.nodes[lane.to]!;
    const kind: TurnKind | null = od === lane.dir ? 'straight' : od === (lane.dir + 3) % 4 ? 'left' : od === (lane.dir + 1) % 4 ? 'right' : null;
    if (!kind || node.neighbors[od]! < 0) return null;
    const outs = this.lanesByEdge.get(node.id * 4 + od);
    if (!outs || outs.length === 0) return null;
    const outIndex = kind === 'straight' ? Math.min(lane.index, outs.length - 1) : kind === 'left' ? 0 : outs.length - 1;
    const legal = lane.lanesInDir === 1 || kind === 'straight' || (kind === 'left' ? lane.index === 0 : lane.index === lane.lanesInDir - 1);
    return (this.layout.shape && lane.id < this.gridLaneCount ? bentTurn : outerTurn)(kind, lane, outs[outIndex]!, legal);
  }

  /**
   * The streets of a plan that bends (layout.streets), their lanes in the grid's order: every lane runs beside its
   * street's centre line from one junction's end to the other's (Street.trimA, trimB). A junction's half extents are how
   * far it reaches along its arms.
   */
  private addBent(): void {
    const { streets } = this.layout;
    const byArm = new Map<number, Street>();
    for (const s of streets) {
      const vertical = s.line.vertical;
      byArm.set(s.a * 4 + (vertical ? 2 : 1), s);
      byArm.set(s.b * 4 + (vertical ? 0 : 3), s);
    }
    for (const node of this.nodes) {
      const reach = (d: number) => {
        const s = byArm.get(node.id * 4 + d);
        return s ? (s.a === node.id ? s.trimA : s.trimB) : 0;
      };
      node.halfX = Math.max(reach(1), reach(3)) || node.halfX;
      node.halfZ = Math.max(reach(0), reach(2)) || node.halfZ;
    }
    for (const a of this.nodes) {
      for (const dir of [0, 1, 2, 3] as const) {
        const s = byArm.get(a.id * 4 + dir);
        if (!s) continue;
        const away = s.a === a.id;
        const { line } = s;
        if (away) {
          const box = mkRect(Infinity, Infinity, -Infinity, -Infinity);
          for (let k = 0; k < s.pts.length; k += 2) {
            box.minX = Math.min(box.minX, s.pts[k]! - s.width / 2);
            box.maxX = Math.max(box.maxX, s.pts[k]! + s.width / 2);
            box.minZ = Math.min(box.minZ, s.pts[k + 1]! - s.width / 2);
            box.maxZ = Math.max(box.maxZ, s.pts[k + 1]! + s.width / 2);
          }
          this.segments.push({ a: s.a, b: s.b, vertical: line.vertical, line, ...box });
        }
        const [t0, t1] = away ? [s.trimA, s.trimB] : [s.trimB, s.trimA];
        const way = away ? s.pts : reversed(s.pts);
        const wide = laneW(line, this.layout.plan.kerbside);
        const mid = Float64Array.from(subLine(way, t0 + CROSSWALK_W, lineLength(way) - t1 - CROSSWALK_W));
        const list: Lane[] = [];
        for (let k = 0; k < line.lanes; k++) {
          const pts = Float64Array.from(simplify(offsetLine(mid, wide * (k + 0.5)), 0.01));
          const [sx, sz, ex, ez] = [pts[0]!, pts[1]!, pts[pts.length - 2]!, pts[pts.length - 1]!];
          const chord = Math.hypot(ex - sx, ez - sz);
          const [dx, dz] = [(ex - sx) / chord, (ez - sz) / chord];
          const cum = lineCum(pts);
          const lane: Lane = {
            id: this.lanes.length,
            from: a.id,
            to: away ? s.b : s.a,
            dir,
            index: k,
            lanesInDir: line.lanes,
            line,
            width: wide,
            sx,
            sz,
            ex,
            ez,
            dx,
            dz,
            length: cum[cum.length - 1]!,
            heading: Math.atan2(dx, dz),
            pts: pts.length > 4 ? pts : null,
            cum: pts.length > 4 ? cum : null,
            turns: [],
            speedLimit: line.avenue ? 17 : 12.5,
          };
          this.lanes.push(lane);
          list.push(lane);
          const cells = new Set<number>();
          for (let q = 0; q <= lane.length + 8; q += 8) {
            const x = laneX(lane, Math.min(q, lane.length));
            const z = laneZ(lane, Math.min(q, lane.length));
            for (let cz = Math.floor((z - LANE_REACH) / LANE_CELL); cz <= Math.floor((z + LANE_REACH) / LANE_CELL); cz++) {
              for (let cx = Math.floor((x - LANE_REACH) / LANE_CELL); cx <= Math.floor((x + LANE_REACH) / LANE_CELL); cx++) cells.add(cz * 4096 + cx);
            }
          }
          for (const c of cells) this.laneCells.set(c, [...(this.laneCells.get(c) ?? []), lane]);
        }
        this.lanesByEdge.set(a.id * 4 + dir, list);
      }
    }
  }

  /** A county node where its road just bends: two links and no junction. */
  isBend(node: RoadNode): boolean {
    return node.i < 0 && node.degree === 2 && node.halfX === 0;
  }

  /** One of the county's named junctions. */
  junction(name: CountyJunction): RoadNode {
    return this.nodes[this.junctions[name]]!;
  }

  /** Whether traffic on `lane` stops at a stop sign where it ends (RoadNode.stops). */
  stopsAt(lane: Lane): boolean {
    const node = this.nodes[lane.to]!;
    return (node.stops & (1 << node.neighbors.indexOf(lane.from))) !== 0;
  }

  id(i: number, j: number): number {
    return j * (this.n + 1) + i;
  }

  node(i: number, j: number): RoadNode {
    return this.nodes[this.id(i, j)]!;
  }

  lanesBetween(a: number, b: number): Lane[] {
    const na = this.nodes[a]!;
    const d = na.neighbors.indexOf(b);
    if (d < 0) return [];
    return this.lanesByEdge.get(a * 4 + d) ?? [];
  }

  laneFrom(a: number, dir: Dir, index: number): Lane | null {
    const list = this.lanesByEdge.get(a * 4 + dir);
    if (!list || list.length === 0) return null;
    return list[Math.min(index, list.length - 1)]!;
  }

  /**
   * Holds a signalised junction green for `axis` (the cross axis red, pedestrians kept off the held road) until
   * released. Drivers, pedestrians and the signal heads all read signalState/pedCanCross, so they all see the hold.
   * The road network belongs to a world that outlives a Sim (the title and each new game share it): whoever holds a
   * junction releases it, and a new Sim clears what a discarded one left behind.
   */
  holdSignal(nodeId: number, axis: Axis): void {
    if (this.nodes[nodeId]?.signal) this.holds.set(nodeId, axis);
  }

  releaseSignal(nodeId: number): void {
    this.holds.delete(nodeId);
  }

  clearSignalHolds(): void {
    this.holds.clear();
  }

  /** The axis a junction is held green for, or null when it runs its normal cycle. */
  signalHold(nodeId: number): Axis | null {
    return this.holds.get(nodeId) ?? null;
  }

  get heldSignals(): ReadonlyMap<number, Axis> {
    return this.holds;
  }

  signalState(nodeId: number, axis: Axis, t: number): SignalState {
    const hold = this.holds.get(nodeId);
    if (hold !== undefined) return axis === hold ? 'green' : 'red';
    return this.cycleSignalState(nodeId, axis, t);
  }

  /** Pedestrians may start crossing a road carrying `crossedAxis` traffic. */
  pedCanCross(nodeId: number, crossedAxis: Axis, t: number): boolean {
    const hold = this.holds.get(nodeId);
    if (hold !== undefined) return crossedAxis !== hold;
    return this.cyclePedCanCross(nodeId, crossedAxis, t);
  }

  /**
   * Seconds until the light `axis` traffic sees at a signalised junction changes (red counts down to green, green to
   * yellow, yellow to red), or null while the junction is held: nobody knows when a hold ends.
   */
  signalTimeLeft(nodeId: number, axis: Axis, t: number): number | null {
    if (this.holds.has(nodeId)) return null;
    const c = this.cycleTime(nodeId, t);
    const inA = c < SIGNAL_HALF;
    const local = inA ? c : c - SIGNAL_HALF;
    const active: Axis = inA ? 'NS' : 'EW';
    // The other axis's red ends with this half; this axis's own red runs on through the next half.
    if (axis !== active) return SIGNAL_HALF - local;
    return local < SIGNAL_GREEN ? SIGNAL_GREEN - local : local < SIGNAL_GREEN + SIGNAL_YELLOW ? SIGNAL_GREEN + SIGNAL_YELLOW - local : SIGNAL_CYCLE - local;
  }

  /** Where a junction is in its normal cycle (0 to SIGNAL_CYCLE): its first half is NS's. */
  private cycleTime(nodeId: number, t: number): number {
    return (((t + this.nodes[nodeId]!.offset) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  }

  /** The junction's normal signal cycle, ignoring any hold. */
  cycleSignalState(nodeId: number, axis: Axis, t: number): SignalState {
    if (!this.nodes[nodeId]!.signal) return 'green';
    const c = this.cycleTime(nodeId, t);
    const inA = c < SIGNAL_HALF;
    const local = inA ? c : c - SIGNAL_HALF;
    const active: Axis = inA ? 'NS' : 'EW';
    if (axis !== active) return 'red';
    return local < SIGNAL_GREEN ? 'green' : local < SIGNAL_GREEN + SIGNAL_YELLOW ? 'yellow' : 'red';
  }

  /** Pedestrian crossings in the junction's normal signal cycle, ignoring any hold. */
  cyclePedCanCross(nodeId: number, crossedAxis: Axis, t: number): boolean {
    if (!this.nodes[nodeId]!.signal) return true;
    const c = this.cycleTime(nodeId, t);
    const inA = c < SIGNAL_HALF;
    const local = inA ? c : c - SIGNAL_HALF;
    const active: Axis = inA ? 'NS' : 'EW';
    return active !== crossedAxis && local < PED_WALK;
  }

  /** The nearest node: the grid's own answer in the city; off it, a county node when one is strictly nearer. */
  nearestNode(x: number, z: number): RoadNode {
    const grid = this.nearestGridNode(x, z);
    const b = this.layout.bounds;
    if (x >= b.cityMinX && x <= b.cityMaxX && z >= b.cityMinZ && z <= b.cityMaxZ) return grid;
    let best = grid;
    let bd = (grid.x - x) ** 2 + (grid.z - z) ** 2;
    for (let i = this.gridNodeCount; i < this.nodes.length; i++) {
      const n = this.nodes[i]!;
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  private nearestGridNode(x: number, z: number): RoadNode {
    const node = this.node(nearestIndex(this.layout.vLines, x), nearestIndex(this.layout.hLines, z));
    if (node.degree > 0 && !this.layout.shape) return node;
    // The nearest crossing of the lines is dead (by the sea or inside a superblock): the nearest live one.
    let best = this.live[0]!;
    let bd = Infinity;
    for (const n of this.live) {
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  /**
   * Nearest lane to a point. When `heading` is given, lanes pointing the
   * opposite way are penalised so that a vehicle keeps its travel direction.
   */
  nearestLane(x: number, z: number, heading?: number): { lane: Lane; s: number; dist: number } {
    const { vLines, hLines } = this.layout;
    const candidates: Lane[] = [];
    if (this.layout.shape) {
      candidates.push(...(this.laneCells.get(Math.floor(z / LANE_CELL) * 4096 + Math.floor(x / LANE_CELL)) ?? []));
    } else {
      const vi = nearestIndex(vLines, x);
      const hj = nearestIndex(hLines, z);
      // Vertical segment around z on line vi.
      const sj = segmentIndex(hLines, z);
      const sv = this.lanesBetween(this.id(vi, sj), this.id(vi, sj + 1));
      const sv2 = this.lanesBetween(this.id(vi, sj + 1), this.id(vi, sj));
      candidates.push(...sv, ...sv2);
      const si = segmentIndex(vLines, x);
      const sh = this.lanesBetween(this.id(si, hj), this.id(si + 1, hj));
      const sh2 = this.lanesBetween(this.id(si + 1, hj), this.id(si, hj));
      candidates.push(...sh, ...sh2);
    }
    // No road round the point (by the sea or inside a superblock): every lane of the grid.
    if (candidates.length === 0) candidates.push(...this.gridLanes);
    // Off the city or by a gateway, the county's lanes too, after the grid's: a tie stays on the grid.
    if (this.nearOuter(x, z)) candidates.push(...this.outerLanes);

    let best: Lane = candidates[0]!;
    let bestScore = Infinity;
    let bestS = 0;
    let bestDist = Infinity;
    for (const lane of candidates) {
      const s = Math.max(0, Math.min(lane.length, laneAlong(lane, x, z)));
      const px = laneX(lane, s);
      const pz = laneZ(lane, s);
      const dist = Math.hypot(x - px, z - pz);
      let score = dist;
      if (heading !== undefined) {
        const align = Math.sin(heading) * laneDX(lane, s) + Math.cos(heading) * laneDZ(lane, s);
        score += (1 - align) * 6;
      }
      if (score < bestScore) {
        bestScore = score;
        best = lane;
        bestS = s;
        bestDist = dist;
      }
    }
    return { lane: best, s: bestS, dist: bestDist };
  }

  /**
   * A* over intersections. Returns the node id sequence (inclusive) or null. `notFirst` is a
   * neighbour of `from` the route may not lead to first (the node a car came from: no U-turns).
   */
  findRoute(from: number, to: number, notFirst = -1): number[] | null {
    if (from === to) return [from];
    const nodes = this.nodes;
    const open = new Set<number>([from]);
    const came = new Map<number, number>();
    const g = new Map<number, number>([[from, 0]]);
    const target = nodes[to]!;
    const h = (id: number) => Math.hypot(nodes[id]!.x - target.x, nodes[id]!.z - target.z);
    const f = new Map<number, number>([[from, h(from)]]);
    while (open.size > 0) {
      let cur = -1;
      let bestF = Infinity;
      for (const id of open) {
        const v = f.get(id) ?? Infinity;
        if (v < bestF) {
          bestF = v;
          cur = id;
        }
      }
      if (cur === to) {
        const path = [cur];
        while (came.has(cur)) {
          cur = came.get(cur)!;
          path.push(cur);
        }
        return path.reverse();
      }
      open.delete(cur);
      const nc = nodes[cur]!;
      for (const nb of nc.neighbors) {
        if (nb < 0 || (cur === from && nb === notFirst)) continue;
        const nn = nodes[nb]!;
        const tentative = (g.get(cur) ?? Infinity) + Math.hypot(nn.x - nc.x, nn.z - nc.z);
        if (tentative < (g.get(nb) ?? Infinity)) {
          came.set(nb, cur);
          g.set(nb, tentative);
          f.set(nb, tentative + h(nb));
          open.add(nb);
        }
      }
    }
    return null;
  }

  /**
   * Shortest road distance from every intersection to `goal` (Dijkstra over node neighbours,
   * Infinity where unreachable). Memoised per goal; callers must not modify the array.
   */
  distanceField(goal: number): Float64Array {
    let field = this.fields.get(goal);
    if (field) return field;
    const nodes = this.nodes;
    field = new Float64Array(nodes.length).fill(Infinity);
    const done = new Uint8Array(nodes.length);
    field[goal] = 0;
    // Plain O(n^2) selection: the grid has about a hundred intersections.
    for (;;) {
      let cur = -1;
      let best = Infinity;
      for (let i = 0; i < nodes.length; i++) {
        if (!done[i] && field[i]! < best) {
          best = field[i]!;
          cur = i;
        }
      }
      if (cur < 0) break;
      done[cur] = 1;
      const nc = nodes[cur]!;
      for (const nb of nc.neighbors) {
        if (nb < 0 || done[nb]) continue;
        const nn = nodes[nb]!;
        const d = best + Math.hypot(nn.x - nc.x, nn.z - nc.z);
        if (d < field[nb]!) field[nb] = d;
      }
    }
    this.fields.set(goal, field);
    return field;
  }

  /** Turn from `lane` towards the neighbouring node `next`, or null if not adjacent. */
  turnTowards(lane: Lane, next: number): Turn | null {
    for (const t of lane.turns) if (t.to.to === next) return t;
    return null;
  }

  /** Whether nearestLane looks at the county's lanes from (x, z): off the city rectangle, or near a gateway. */
  private nearOuter(x: number, z: number): boolean {
    const b = this.layout.bounds;
    if (x < b.cityMinX || x > b.cityMaxX || z < b.cityMinZ || z > b.cityMaxZ) return true;
    return this.gateways.some((g) => Math.hypot(g.x - x, g.z - z) < GATEWAY_REACH);
  }

  /** True if the point lies on any road surface (lanes, shoulders, intersections). */
  isOnRoad(x: number, z: number): boolean {
    const { vLines, hLines, bounds: b, shape } = this.layout;
    if (shape) return x >= b.landMinX ? shape.isRoad(x, z) || this.mouths.some((r) => rectContains(r, x, z)) : this.isOnOuterRoad(x, z);
    if (x < b.cityMinX || x > b.cityMaxX || z < b.cityMinZ || z > b.cityMaxZ) return this.isOnOuterRoad(x, z);
    const i = nearestIndex(vLines, x);
    const j = nearestIndex(hLines, z);
    const inV = Math.abs(x - vLines[i]!.pos) <= vLines[i]!.width / 2;
    const inH = Math.abs(z - hLines[j]!.pos) <= hLines[j]!.width / 2;
    if (inV && inH) return this.node(i, j).degree > 0;
    if (inV) return roadFrom(this.layout, i, segmentIndex(hLines, z), 2);
    if (inH) return roadFrom(this.layout, segmentIndex(vLines, x), j, 1);
    return false;
  }

  /** Off the city: on the land, the links' mouths through the promenade; beyond it, the county's roads. */
  private isOnOuterRoad(x: number, z: number): boolean {
    const b = this.layout.bounds;
    if (rectContains(WEST_BOX, x, z) && this.layout.plan.name === 'lakefront') {
      return onWestStreet(x, z);
    }
    if (x >= b.landMinX && x <= b.beachEndX && z >= b.landMinZ && z <= b.landMaxZ) return this.mouths.some((r) => rectContains(r, x, z));
    const { segs, discs, bounds } = this.outerSurface;
    if (!rectContains(bounds, x, z)) return false;
    for (let k = 0; k < segs.length; k += 5) {
      const ax = segs[k]!;
      const az = segs[k + 1]!;
      const dx = segs[k + 2]! - ax;
      const dz = segs[k + 3]! - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      if ((x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 <= segs[k + 4]! ** 2) return true;
    }
    for (let k = 0; k < discs.length; k += 3) if ((x - discs[k]!) ** 2 + (z - discs[k + 1]!) ** 2 <= discs[k + 2]! ** 2) return true;
    return false;
  }
}

/** The county's road surface for isOnRoad: each link's centre line and half width, each junction's box as a disc. */
function outerSurface(nodes: readonly RoadNode[], graph: CountryGraph): { segs: Float64Array; discs: Float64Array; bounds: Rect } {
  const segs: number[] = [];
  const discs: number[] = [];
  const bounds = mkRect(Infinity, Infinity, -Infinity, -Infinity);
  for (const link of graph.links) {
    const a = nodes[link.a]!;
    const b = nodes[link.b]!;
    // The southern island has its own segment index. Keep the approaches from the north in both.
    if (rectContains(WEST_BOX, a.x, a.z)) continue;
    const half = link.road.width / 2;
    segs.push(a.x, a.z, b.x, b.z, half);
    bounds.minX = Math.min(bounds.minX, a.x - half, b.x - half);
    bounds.minZ = Math.min(bounds.minZ, a.z - half, b.z - half);
    bounds.maxX = Math.max(bounds.maxX, a.x + half, b.x + half);
    bounds.maxZ = Math.max(bounds.maxZ, a.z + half, b.z + half);
  }
  for (const v of graph.vertices) if (v.half > 0 && !rectContains(WEST_BOX, v.x, v.z)) discs.push(v.x, v.z, v.half);
  return { segs: Float64Array.from(segs), discs: Float64Array.from(discs), bounds };
}

/**
 * A turn between any two lanes (the county's, and a gateway's into them): a quadratic Bezier with its control point
 * where the two lane lines cross, as the grid's turns have, or a straight join where they run parallel or cross behind
 * the first lane's end or beyond the second's start (the inside of a bend).
 */
function outerTurn(kind: TurnKind, from: Lane, to: Lane, legal: boolean): Turn {
  const pts: number[] = [];
  const den = from.dx * to.dz - from.dz * to.dx;
  const ox = to.sx - from.ex;
  const oz = to.sz - from.ez;
  const t = (ox * to.dz - oz * to.dx) / den;
  const u = (ox * from.dz - oz * from.dx) / den;
  if (Math.abs(den) > 1e-9 && t > 0 && u < 0) {
    const cx = from.ex + from.dx * t;
    const cz = from.ez + from.dz * t;
    const steps = kind === 'straight' ? 4 : 10;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const a = (1 - f) * (1 - f);
      const b = 2 * (1 - f) * f;
      const c = f * f;
      pts.push(a * from.ex + b * cx + c * to.sx, a * from.ez + b * cz + c * to.sz);
    }
  } else {
    pts.push(from.ex, from.ez, to.sx, to.sz);
  }
  const arr = new Float64Array(pts);
  let length = 0;
  for (let i = 2; i < arr.length; i += 2) length += Math.hypot(arr[i]! - arr[i - 2]!, arr[i + 1]! - arr[i - 1]!);
  return { kind, from, to, pts: arr, length, legal };
}

/** About the radius (m) of a right turn on a plan that bends. */
const RIGHT_R = 6.4;

/** A right turn as wide as the junction lets it be, for what runs on rails: no lane has it among its own. */
export function wideRight(from: Lane, to: Lane): Turn {
  return bentTurn('right', from, to, false, Infinity);
}

/** A turn between two lanes at any angle: a cubic Bezier that leaves the one and meets the other as they run there. */
function bentTurn(kind: TurnKind, from: Lane, to: Lane, legal: boolean, most = RIGHT_R): Turn {
  const [ax, az] = [laneDX(from, from.length), laneDZ(from, from.length)];
  const [bx, bz] = [laneDX(to, 0), laneDZ(to, 0)];
  const [ox, oz] = [to.sx - from.ex, to.sz - from.ez];
  // Round a corner, a circle that touches both lanes' lines, as wide as the nearer lane's end lets it be; to the right
  // it is RIGHT_R at the most, for a wider one would cut the corner.
  const den = ax * bz - az * bx;
  const t0 = (ox * bz - oz * bx) / den;
  const u0 = (ox * az - oz * ax) / den;
  const corner = kind !== 'straight' && Math.abs(den) > 0.1 && t0 > 0 && u0 < 0;
  if (corner) {
    const turn = Math.acos(Math.max(-1, Math.min(1, ax * bx + az * bz)));
    const m = Math.min(t0, -u0, kind === 'right' ? most * Math.tan(turn / 2) : Infinity);
    const radius = m / Math.tan(turn / 2);
    const [p0, p1] = [t0 - m, -u0 - m];
    const [sx, sz] = [from.ex + ax * p0, from.ez + az * p0];
    // The circle's middle lies to the right of the way in, or to its left.
    const side = Math.sign(den);
    const [cx, cz] = [sx - az * radius * side, sz + ax * radius * side];
    const line = p0 > 0.01 ? [from.ex, from.ez] : [];
    for (let i = 0; i <= 10; i++) {
      const [c, s] = [Math.cos((turn * i) / 10), Math.sin((turn * i) / 10) * side];
      line.push(cx + (sx - cx) * c - (sz - cz) * s, cz + (sx - cx) * s + (sz - cz) * c);
    }
    if (p1 > 0.01) line.push(to.sx, to.sz);
    return { kind, from, to, pts: Float64Array.from(line), length: lineLength(line), legal, radius };
  }
  const h = Math.hypot(ox, oz) * 0.35;
  const pts = new Float64Array(22);
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const u = 1 - t;
    const [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    pts[i * 2] = p * from.ex + q * (from.ex + ax * h) + r * (to.sx - bx * h) + s * to.sx;
    pts[i * 2 + 1] = p * from.ez + q * (from.ez + az * h) + r * (to.sz - bz * h) + s * to.sz;
  }
  let radius = Infinity;
  for (let i = 2; i < 20; i += 2) {
    const [ux, uz, vx, vz] = [pts[i]! - pts[i - 2]!, pts[i + 1]! - pts[i - 1]!, pts[i + 2]! - pts[i]!, pts[i + 3]! - pts[i + 1]!];
    radius = Math.min(radius, (Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2 / Math.max(1e-6, Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz))));
  }
  return { kind, from, to, pts, length: lineLength(pts), legal, radius };
}

function makeTurn(kind: TurnKind, from: Lane, to: Lane, legal: boolean): Turn {
  const pts: number[] = [];
  if (kind === 'straight') {
    pts.push(from.ex, from.ez, to.sx, to.sz);
  } else {
    // Quadratic Bezier with the control point at the crossing of both lane lines.
    const verticalIn = from.dir === 0 || from.dir === 2;
    const cx = verticalIn ? from.ex : to.sx;
    const cz = verticalIn ? to.sz : from.ez;
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = (1 - t) * (1 - t);
      const b = 2 * (1 - t) * t;
      const c = t * t;
      pts.push(a * from.ex + b * cx + c * to.sx, a * from.ez + b * cz + c * to.sz);
    }
  }
  const arr = new Float64Array(pts);
  let length = 0;
  for (let i = 2; i < arr.length; i += 2) length += Math.hypot(arr[i]! - arr[i - 2]!, arr[i + 1]! - arr[i - 1]!);
  return { kind, from, to, pts: arr, length, legal };
}

function nearestIndex(lines: RoadLine[], v: number): number {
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

/** Index i such that v lies between lines i and i+1 (clamped). */
function segmentIndex(lines: RoadLine[], v: number): number {
  for (let i = 0; i < lines.length - 1; i++) if (v < lines[i + 1]!.pos) return i;
  return lines.length - 2;
}
