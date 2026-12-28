// Pedestrian navigation graph: a walking loop around every block, an outer
// loop along the promenade (broken where the sea comes in), crosswalk edges at
// every intersection, and the path out along Azur Point. Les Collines County's
// verges and footpaths come after all of these, apart from them.

import { pointSegDist } from '../core/math';
import type { Rng } from '../core/rng';
import type { CityShape, Face } from './cityShape';
import { PED_INSET, WATER_Y } from './constants';
import { INLET_BOX } from './country/inlet';
import { KESTREL_BOX } from './country/kestrel';
import { INLET_ROADS } from './country/inletRoads';
import { QUAY } from './country/harbour';
import { WEST_BOX, WEST_ROADS } from './country/westCity';
import { countryGround } from './country';
import { inPlanRect } from './frame';
import { headlandAt, rectContains, rectCX, waterAt, type CityLayout } from './layout';
import { insetLoop, lineLength, nearestOnLine, offsetLine, pointAt, simplify, subLine } from './outline';
import type { Axis, RoadNetwork } from './roads';
import { squareWays, type SquareUse } from './squares';

/** The county's verges: a footpath this far (m) outside the road's edge, a node at least every VERGE_STEP m. */
const VERGE_OUT = 1.5;
const VERGE_STEP = 30;

export interface WalkEdge {
  to: number;
  length: number;
  crosswalk: boolean;
  /** Traffic axis of the road being crossed (crosswalks only). */
  axis: Axis | null;
  /** Road node whose signal controls this crosswalk, or -1. */
  roadNode: number;
}

export interface WalkNode {
  id: number;
  x: number;
  z: number;
  edges: WalkEdge[];
}

export class SidewalkGraph {
  readonly nodes: WalkNode[] = [];
  private readonly keys = new Map<string, number>();
  /** Non-crosswalk edges as [a, b] pairs, used for spawning. */
  readonly walkEdges: Array<[number, number]> = [];
  /** Those of them along a street, where a cab or an ambulance gets to: not the ways over the squares and round the quays. */
  private readonly streetEdges: Array<[number, number]> = [];
  /** Les Collines County's: its footpaths' edges pedestrians spawn on there (the verges are not among them). */
  readonly countyWalkEdges: Array<[number, number]> = [];
  readonly westWalkEdges: Array<[number, number]> = [];
  /** A search spanning the shipyards can reach both sides of the district line. */
  private readonly harbourWalkEdges: Array<[number, number]> = [];
  /** Keep the isolated high trail out of the county's random edge pool. */
  private readonly summitWalkEdges: Array<[number, number]> = [];
  /** The nodes of the ways off the street, over the squares and round the quays (squares.ts): what the place is. */
  readonly squareNodes = new Map<number, SquareUse>();
  private readonly county: CityLayout['country'];

  constructor(layout: CityLayout, roads: RoadNetwork) {
    this.county = layout.country;
    if (layout.shape) {
      this.buildBent(layout, layout.shape, roads);
      this.buildCounty(layout, roads);
      if (this.westWalkEdges.length) {
        this.harbourWalkEdges.push(...this.westWalkEdges, ...this.countyWalkEdges.filter(([a]) => this.nodes[a]!.x <= WEST_BOX.maxX));
      }
      return;
    }
    const I = PED_INSET;
    for (const block of layout.blocks) {
      const r = block.rect;
      const nw = this.addNode(r.minX + I, r.minZ + I);
      const ne = this.addNode(r.maxX - I, r.minZ + I);
      const se = this.addNode(r.maxX - I, r.maxZ - I);
      const sw = this.addNode(r.minX + I, r.maxZ - I);
      this.link(nw, ne);
      this.link(ne, se);
      this.link(se, sw);
      this.link(sw, nw);
    }

    const b = layout.bounds;
    const west = b.cityMinX - I;
    const east = b.cityMaxX + I;
    const north = b.cityMinZ - I;
    const south = b.cityMaxZ + I;
    for (const [x, z] of [[west, north], [east, north], [east, south], [west, south]] as const) if (!waterAt(layout, x, z)) this.addNode(x, z);
    // The path out to the lighthouse leaves the promenade loop here.
    const point = layout.headlands.find((h) => h.name === 'Azur Point');
    const pointX = point ? rectCX(point.rects[1]!) : 0;
    const pointFoot = point ? this.addNode(pointX, north) : -1;

    for (const node of roads.gridNodes) {
      for (let d = 0; d < 4; d++) {
        // A gateway's arm out to the county crosses the promenade, not a sidewalk: its crosswalk is the promenade's edge (below).
        if (node.neighbors[d]! < 0 || node.neighbors[d]! >= roads.gridNodeCount) continue;
        let ax: number;
        let az: number;
        let bx: number;
        let bz: number;
        let axis: Axis;
        if (d === 0 || d === 2) {
          const z = d === 0 ? node.z - node.halfZ - I : node.z + node.halfZ + I;
          ax = node.x - node.halfX - I;
          bx = node.x + node.halfX + I;
          az = z;
          bz = z;
          axis = 'NS';
        } else {
          const x = d === 1 ? node.x + node.halfX + I : node.x - node.halfX - I;
          az = node.z - node.halfZ - I;
          bz = node.z + node.halfZ + I;
          ax = x;
          bx = x;
          axis = 'EW';
        }
        const a = this.addNode(ax, az);
        const c = this.addNode(bx, bz);
        this.link(a, c, true, axis, node.id);
      }
      // A junction over the water is a bridge: its footways join the sidewalks either side of it.
      if (node.degree > 0 && waterAt(layout, node.x, node.z)) {
        for (const z of [node.z - node.halfZ - I, node.z + node.halfZ + I]) this.link(this.addNode(node.x - node.halfX - I, z), this.addNode(node.x + node.halfX + I, z));
      }
    }

    // Connect consecutive nodes along the four promenade lines.
    const eps = 0.05;
    const lines: Array<{ pick: (n: WalkNode) => boolean; key: (n: WalkNode) => number }> = [
      { pick: (n) => Math.abs(n.x - west) < eps, key: (n) => n.z },
      { pick: (n) => Math.abs(n.x - east) < eps, key: (n) => n.z },
      { pick: (n) => Math.abs(n.z - north) < eps, key: (n) => n.x },
      { pick: (n) => Math.abs(n.z - south) < eps, key: (n) => n.x },
    ];
    for (const line of lines) {
      const list = this.nodes.filter(line.pick).sort((p, q) => line.key(p) - line.key(q));
      for (let i = 1; i < list.length; i++) if (!this.crossesWater(layout, list[i - 1]!, list[i]!)) this.link(list[i - 1]!.id, list[i]!.id);
    }
    // Where a gateway's arm leaves for the county, the promenade's edge across its mouth becomes the crosswalk, obeying
    // the junction's light, and keeps its place among the walking edges.
    for (const node of roads.gridNodes) {
      if (!node.neighbors.some((nb) => nb >= roads.gridNodeCount)) continue;
      const a = this.addNode(node.x - node.halfX - I, node.z - node.halfZ - I);
      const c = this.addNode(node.x - node.halfX - I, node.z + node.halfZ + I);
      for (const e of [this.edge(a, c)!, this.edge(c, a)!]) {
        e.crosswalk = true;
        e.axis = 'EW';
        e.roadNode = node.id;
      }
    }
    if (point) {
      const tip = point.rects[1]!;
      const neck = this.addNode(pointX, b.landMinZ);
      const end = this.addNode(pointX, tip.minZ + 24);
      this.link(pointFoot, neck);
      this.link(neck, end);
    }
    this.buildCounty(layout, roads);
  }

  /**
   * A city on a plan that bends: a loop along the pavement of every face of its streets (cityShape.ts), each block's and
   * the promenade's, with a node wherever a crosswalk, a bridge's footway or the path to the lighthouse meets it.
   */
  private buildBent(layout: CityLayout, shape: CityShape, roads: RoadNetwork): void {
    const I = PED_INSET;
    // Each face's walk, and the metres along it to the points that must be nodes with the ids they get.
    const walks = new Map(shape.faces.map((f) => [f, { line: closedLine(insetLoop(f.pts, I)), at: [] as Array<{ s: number; use: (id: number) => void }> }]));
    const join = (f: Face, x: number, z: number, use: (id: number) => void) => {
      const w = walks.get(f)!;
      w.at.push({ s: nearestOnLine(w.line, x, z).s, use });
    };
    const links: Array<() => void> = [];
    /** Two points on two faces' walks, joined once both are nodes; `via` lies between them. */
    const across = (f: Face, a: readonly [number, number], g: Face, b: readonly [number, number], node: number, axis: Axis | null, via: readonly number[] = []) => {
      let from = -1;
      let to = -1;
      join(f, a[0], a[1], (id) => (from = id));
      join(g, b[0], b[1], (id) => (to = id));
      links.push(() => {
        for (let k = 0; k < via.length; k += 2) {
          const id = this.addNode(via[k]!, via[k + 1]!);
          this.link(from, id);
          from = id;
        }
        this.link(from, to, axis !== null, axis, axis === null ? -1 : node);
      });
    };
    for (const s of layout.streets) {
      const dir = s.line.vertical ? 2 : 1;
      const right = shape.faceRight(s.a, dir);
      const left = shape.faceRight(s.b, (dir + 2) % 4);
      const out = s.width / 2 + I;
      for (const [node, t] of [[s.a, s.trimA + I], [s.b, lineLength(s.pts) - s.trimB - I]] as const) {
        const p = pointAt(s.pts, t);
        across(right, [p.x - p.dz * out, p.z + p.dx * out], left, [p.x + p.dz * out, p.z - p.dx * out], node, s.line.vertical ? 'NS' : 'EW');
      }
    }
    // The canal's bridges: on the sides where no walk crosses with them, a footway from bank to bank.
    for (const w of layout.streets) {
      const e = layout.streets.find((q) => q.a === w.b && !q.line.vertical);
      if (w.line.vertical || !e) continue;
      for (const [arm, side] of [[0, -1], [2, 1]] as const) {
        if (!shape.isCanalArm(w.b, arm)) continue;
        const line = Float64Array.from([...w.pts, ...e.pts.slice(2)]);
        const mid = lineLength(w.pts);
        const path = offsetLine(Float64Array.from(subLine(line, mid - w.trimB - I, mid + e.trimA + I)), side * (w.width / 2 + I));
        const n = path.length;
        const [f, g] = side > 0 ? [shape.faceRight(w.a, 1), shape.faceRight(e.a, 1)] : [shape.faceRight(w.b, 3), shape.faceRight(e.b, 3)];
        across(f, [path[0]!, path[1]!], g, [path[n - 2]!, path[n - 1]!], -1, null, simplify(path, 0.1).slice(2, -2));
      }
    }
    const point = layout.headlands.find((h) => h.name === 'Azur Point');
    if (point) {
      const x = rectCX(point.rects[1]!);
      const ring = shape.faces.find((f) => f.cell < 0)!;
      join(ring, x, point.rects[0]!.maxZ, (foot) => {
        links.push(() => this.link(foot, this.addNode(x, point.rects[1]!.minZ + 24)));
      });
    }
    // Off the street: over the squares and round the quays, each way joined to the pavement nearest to its end.
    for (const { use, pts, from, to } of squareWays(layout)) {
      const foot = [-1, -1];
      for (const [k, [x, z]] of [[0, pts[0]!], [1, pts[pts.length - 1]!]] as const) {
        if (!(k ? to : from)) continue;
        const near = [...walks].reduce((m, w) => (nearestOnLine(w[1].line, x, z).d < nearestOnLine(m[1].line, x, z).d ? w : m));
        join(near[0], x, z, (id) => (foot[k] = id));
      }
      links.push(() => {
        const way = pts.map(([x, z]) => this.addNode(x, z));
        for (const id of way) this.squareNodes.set(id, use);
        const all = [foot[0]!, ...way, foot[1]!].filter((id) => id >= 0);
        for (let k = 1; k < all.length; k++) this.link(all[k - 1]!, all[k]!);
      });
    }
    for (const { line, at } of walks.values()) {
      const len = lineLength(line);
      at.sort((a, b) => a.s - b.s);
      const ids: number[] = [];
      let from = 0;
      for (const stop of [...at, { s: len, use: () => {} }]) {
        if (stop.s > from + 0.1) for (const id of this.stretch(simplify(subLine(line, from, stop.s), 0.2))) if (ids[ids.length - 1] !== id) ids.push(id);
        from = Math.max(from, stop.s);
        const p = pointAt(line, Math.min(stop.s, len));
        const id = this.addNode(p.x, p.z);
        if (ids[ids.length - 1] !== id) ids.push(id);
        stop.use(id);
      }
      for (let k = 1; k < ids.length; k++) {
        const [a, b] = [this.nodes[ids[k - 1]!]!, this.nodes[ids[k]!]!];
        if (this.crossesWater(layout, a, b)) continue;
        // Over a county road's mouth the walk is a crosswalk on its junction's light.
        const gate = roads.isOnRoad((a.x + b.x) / 2, (a.z + b.z) / 2) ? roads.nearestNode((a.x + b.x) / 2, (a.z + b.z) / 2).id : -1;
        this.link(a.id, b.id, gate >= 0, gate >= 0 ? 'EW' : null, gate);
      }
    }
    for (const l of links) l();
  }

  private stretch(p: readonly number[]): number[] {
    const out: number[] = [];
    for (let k = 0; k < p.length; k += 2) out.push(this.addNode(p[k]!, p[k + 1]!));
    return out;
  }

  /**
   * Les Collines County, after every older node and edge: a verge along one side of each road (the right of its centre
   * line, VERGE_OUT m off the edge), broken where the road is over water or on the city's land, its pieces joined round
   * each junction, none of it to spawn on and none touching the city's graph; then the content passes' footpaths.
   */
  private buildCounty(layout: CityLayout, roads: RoadNetwork): void {
    const b = layout.bounds;
    const country = layout.country;
    const ground = (x: number, z: number) => x < b.landMinX && (!!headlandAt(layout, x, z) || countryGround(country, x, z) > WATER_Y);
    const ends = new Map<number, number[]>();
    for (const { road, nodes } of roads.outerRoads) {
      if (road.pts[0]! <= QUAY.maxX || WEST_ROADS.includes(road) || INLET_ROADS.includes(road)) continue; // The harbour has pavements on both sides.
      const side = road.width / 2 + VERGE_OUT;
      const pts: Array<{ x: number; z: number; junction: number }> = [];
      for (let k = 0; k < nodes.length; k++) {
        const node = roads.nodes[nodes[k]!]!;
        const prev = roads.nodes[nodes[k - 1] ?? -1];
        const next = roads.nodes[nodes[k + 1] ?? -1];
        // Each stretch's direction, and the right of the line through the node (their mean at a bend).
        const dir = (p: { x: number; z: number }, q: { x: number; z: number }) => {
          const l = Math.hypot(q.x - p.x, q.z - p.z);
          return { x: (q.x - p.x) / l, z: (q.z - p.z) / l };
        };
        const din = prev ? dir(prev, node) : null;
        const dout = next ? dir(node, next) : null;
        if (roads.isBend(node)) {
          const ux = din!.x + dout!.x;
          const uz = din!.z + dout!.z;
          const l = Math.hypot(ux, uz);
          const cos = (din!.x * dout!.x + din!.z * dout!.z + 1) / 2;
          // Mitred: the offset grows as the line turns, so both stretches' verges keep their distance.
          const out = side / Math.sqrt(cos);
          pts.push({ x: node.x - (uz / l) * out, z: node.z + (ux / l) * out, junction: -1 });
          continue;
        }
        // A junction (or a road's end at one): the verge stops at the corner past its box, either side of it.
        const along = node.halfX + VERGE_OUT;
        if (din) pts.push({ x: node.x - din.x * along - din.z * side, z: node.z - din.z * along + din.x * side, junction: node.id });
        if (dout) pts.push({ x: node.x + dout.x * along - dout.z * side, z: node.z + dout.z * along + dout.x * side, junction: node.id });
      }
      let last = -1;
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k]!;
        const q = pts[k - 1];
        // From one corner of a junction to the next is across a road: a new piece starts.
        const across = !q || (q.junction >= 0 && q.junction === p.junction);
        if (across) last = -1;
        const steps = across ? 1 : Math.ceil(Math.hypot(p.x - q.x, p.z - q.z) / VERGE_STEP);
        for (let s = 1; s <= steps; s++) {
          const x = across ? p.x : q.x + ((p.x - q.x) * s) / steps;
          const z = across ? p.z : q.z + ((p.z - q.z) * s) / steps;
          if (!ground(x, z)) {
            last = -1;
            continue;
          }
          const id = this.addNode(x, z);
          if (last >= 0) this.link(last, id, false, null, -1, null);
          last = id;
        }
        if (p.junction >= 0 && last >= 0 && roads.nodes[p.junction]!.i < 0) {
          const list = ends.get(p.junction) ?? [];
          list.push(last);
          ends.set(p.junction, list);
        }
      }
    }
    // Round each junction, its verges' ends in turn by their bearing from it, but for the longest step (across the box);
    // a step over one of its roads is a crosswalk on its light.
    for (const [junction, list] of ends) {
      const j = roads.nodes[junction]!;
      const ring = [...new Set(list)].sort((p, q) => Math.atan2(this.nodes[p]!.z - j.z, this.nodes[p]!.x - j.x) - Math.atan2(this.nodes[q]!.z - j.z, this.nodes[q]!.x - j.x));
      if (ring.length < 2) continue;
      const steps = ring.map((id, k) => [this.nodes[id]!, this.nodes[ring[(k + 1) % ring.length]!]!] as const);
      const len = (s: (typeof steps)[number]) => Math.hypot(s[1].x - s[0].x, s[1].z - s[0].z);
      const longest = steps.reduce((m, s) => (len(s) > len(m) ? s : m));
      for (const s of steps) {
        if (s === longest && ring.length > 2) continue;
        const [p, q] = s;
        if (roads.isOnRoad((p.x + q.x) / 2, (p.z + q.z) / 2)) this.link(p.id, q.id, true, Math.abs(q.x - p.x) > Math.abs(q.z - p.z) ? 'NS' : 'EW', junction);
        else this.link(p.id, q.id, false, null, -1, null);
      }
    }
    for (const w of country.walks) {
      const a = this.addNode(w.ax, w.az);
      const b = this.addNode(w.bx, w.bz);
      const mx = (w.ax + w.bx) / 2;
      const mz = (w.az + w.bz) / 2;
      // A footpath over a road is a crosswalk on the light of the junction nearest it (a town's arms).
      if (roads.isOnRoad(mx, mz)) this.link(a, b, true, Math.abs(w.bx - w.ax) > Math.abs(w.bz - w.az) ? 'NS' : 'EW', roads.nearestNode(mx, mz).id);
      else this.link(a, b, false, null, -1, w.spawn ? this.countryEdges(mx, mz) : null);
    }
  }

  /** Whether a straight walk from a to b would step into the sea (a bridge's footway keeps it dry). */
  private crossesWater(layout: CityLayout, a: WalkNode, b: WalkNode): boolean {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2);
    for (let k = 0; k <= steps; k++) {
      const x = a.x + ((b.x - a.x) * k) / steps;
      const z = a.z + ((b.z - a.z) * k) / steps;
      if (waterAt(layout, x, z) && !layout.decks.some((d) => inPlanRect(d.frame, d.rect, x, z))) return true;
    }
    return false;
  }

  private addNode(x: number, z: number): number {
    const key = `${Math.round(x * 10)},${Math.round(z * 10)}`;
    const existing = this.keys.get(key);
    if (existing !== undefined) return existing;
    const id = this.nodes.length;
    this.nodes.push({ id, x, z, edges: [] });
    this.keys.set(key, id);
    return id;
  }

  /** Joins a and b once. A walking edge goes to `spawn`, the city's walking edges unless another list or none is given. */
  private link(a: number, b: number, crosswalk = false, axis: Axis | null = null, roadNode = -1, spawn: Array<[number, number]> | null = this.walkEdges): void {
    if (a === b) return;
    const na = this.nodes[a]!;
    const nb = this.nodes[b]!;
    if (na.edges.some((e) => e.to === b)) return;
    const length = Math.hypot(nb.x - na.x, nb.z - na.z);
    na.edges.push({ to: b, length, crosswalk, axis, roadNode });
    nb.edges.push({ to: a, length, crosswalk, axis, roadNode });
    if (crosswalk || !spawn) return;
    spawn.push([a, b]);
    if (spawn === this.walkEdges && !this.squareNodes.has(a) && !this.squareNodes.has(b)) this.streetEdges.push([a, b]);
  }

  edge(a: number, b: number): WalkEdge | null {
    return this.nodes[a]?.edges.find((e) => e.to === b) ?? null;
  }

  nearestNode(x: number, z: number): number {
    let best = 0;
    let bd = Infinity;
    for (const n of this.nodes) {
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = n.id;
      }
    }
    return best;
  }

  private countryEdges(x: number, z: number, reach = 0): Array<[number, number]> {
    if (reach > 0 && this.harbourWalkEdges.length && x <= WEST_BOX.maxX && Math.abs(z - WEST_BOX.minZ) <= reach) return this.harbourWalkEdges;
    if (rectContains(WEST_BOX, x, z)) return this.westWalkEdges;
    return rectContains(KESTREL_BOX, x, z) ? this.summitWalkEdges : this.countyWalkEdges;
  }

  private outside(x: number, z: number): boolean {
    return x <= INLET_BOX.maxX || rectContains(WEST_BOX, x, z) || rectContains(this.county.bounds, x, z);
  }

  /** The pavement (no crossing) nearest to (x, z), by its ends; null when none is within `reach` m. */
  nearestWalk(x: number, z: number, reach: number): readonly [number, number] | null {
    let best: readonly [number, number] | null = null;
    let bd = reach;
    for (const e of this.outside(x, z) ? this.countryEdges(x, z, reach) : this.walkEdges) {
      const [a, b] = [this.nodes[e[0]]!, this.nodes[e[1]]!];
      const d = pointSegDist(x, z, a.x, a.z, b.x, b.z);
      if (d >= bd) continue;
      bd = d;
      best = e;
    }
    return best;
  }

  /**
   * Random point on a walking edge whose distance to (px, pz) is within [minD, maxD]: the city's along its streets, or round Les Collines
   * County its own (none there, none drawn, where none of its footpaths is in reach).
   */
  randomPointNear(rng: Rng, px: number, pz: number, minD: number, maxD: number): { a: number; b: number; t: number; x: number; z: number } | null {
    const pool = this.outside(px, pz) ? this.countryEdges(px, pz, maxD) : this.streetEdges;
    if (pool.length === 0) return null;
    const near = ([a, b]: readonly [number, number]) => pointSegDist(px, pz, this.nodes[a]!.x, this.nodes[a]!.z, this.nodes[b]!.x, this.nodes[b]!.z) <= maxD;
    if (pool !== this.streetEdges && !pool.some(near)) return null;
    for (let tries = 0; tries < 40; tries++) {
      const [a, b] = rng.pick(pool);
      const na = this.nodes[a]!;
      const nb = this.nodes[b]!;
      const t = rng.next();
      const x = na.x + (nb.x - na.x) * t;
      const z = na.z + (nb.z - na.z) * t;
      const d = Math.hypot(x - px, z - pz);
      if (d >= minD && d <= maxD) return { a, b, t, x, z };
    }
    // Fallback: pick uniformly (by length) from the exact parts of every walking edge inside the band.
    // On one edge those are up to two pieces either side of the point closest to (px, pz).
    const pieces: number[] = []; // edge index, start, end (metres along the edge)
    let total = 0;
    const addPiece = (edge: number, s0: number, s1: number) => {
      if (s1 <= s0) return;
      pieces.push(edge, s0, s1);
      total += s1 - s0;
    };
    for (let i = 0; i < pool.length; i++) {
      const [a, b] = pool[i]!;
      const na = this.nodes[a]!;
      const nb = this.nodes[b]!;
      const len = Math.hypot(nb.x - na.x, nb.z - na.z);
      if (len < 1e-9) continue;
      const along = ((px - na.x) * (nb.x - na.x) + (pz - na.z) * (nb.z - na.z)) / len;
      const off2 = Math.max(0, (px - na.x) ** 2 + (pz - na.z) ** 2 - along * along);
      if (off2 > maxD * maxD) continue;
      const outer = Math.sqrt(maxD * maxD - off2);
      const inner = Math.sqrt(Math.max(0, minD * minD - off2));
      addPiece(i, Math.max(0, along - outer), Math.min(len, along - inner));
      addPiece(i, Math.max(0, along + inner), Math.min(len, along + outer));
    }
    if (total <= 0) return null;
    let u = rng.next() * total;
    for (let k = 0; k < pieces.length; k += 3) {
      const s0 = pieces[k + 1]!;
      const span = pieces[k + 2]! - s0;
      if (u > span && k + 3 < pieces.length) {
        u -= span;
        continue;
      }
      const [a, b] = pool[pieces[k]!]!;
      const na = this.nodes[a]!;
      const nb = this.nodes[b]!;
      const t = (s0 + Math.min(u, span)) / Math.hypot(nb.x - na.x, nb.z - na.z);
      return { a, b, t, x: na.x + (nb.x - na.x) * t, z: na.z + (nb.z - na.z) * t };
    }
    return null;
  }
}

/** A loop as a line that ends where it begins. */
function closedLine(p: Float64Array): Float64Array {
  return Float64Array.from([...p, p[0]!, p[1]!]);
}
