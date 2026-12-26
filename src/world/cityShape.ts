// The city on a plan that bends (streets.ts StreetPlan): the streets' centre lines, the corners where their kerbs meet,
// the outline of every block, the largest lot that fits in it, the kerbs of no block and the coast, and what the sim asks
// of them: asphalt, land, sand and which cell a point is in. The streets are a planar graph, and every block is a face of
// it: walked with the block on the right, turning into the first street clockwise of the way back at each junction.

import { wrapAngle } from '../core/math';
import { BEACH_W, BOARDWALK_W, CANAL_RUN, PROMENADE_W, SIDEWALK_W } from './constants';
import { frameAt, toWorld, type Frame } from './frame';
import { insetRect, mkRect, type Block, type CityLayout, type Rect, type Side } from './layout';
import { crossing, insetLoop, largestBox, LineIndex, lineLength, loopArea2, nearestOnLine, nearness, offsetLine, OutlineIndex, pointAt, reversed, simplify, subLine, traceField } from './outline';
import { streetKey, type Beach, type Coast, type CoastEdge, type Kerb, type Street, type StreetPlan } from './streets';

/** The kerb's radius (m) at a corner of a block and at the ring road's outer corners, and the longest its rounding may be along a kerb. */
const CORNER_R = 5;
const OUTER_R = 12;
const CORNER_MAX = 11;
const CORNER_STEPS = 6;
/** How far (m) a street's kerb lines run on past its ends, to cross the next street's. */
const RUN_ON = 45;
/** Between these angles (rad) from one arm to the next the kerb runs straight past: no corner. */
const PAST = [2.62, 3.67] as const;

/** One street or canal stretch leaving a junction. */
interface Arm {
  /** The junction it leaves, and by which arm (0 N, 1 E, 2 S, 3 W). */
  node: number;
  dir: number;
  to: number;
  street: Street | null;
  half: number;
  canal: boolean;
  /** The centre line away from the junction, and its kerb lines to the right and to the left, run on RUN_ON m at both ends. */
  line: Float64Array;
  right: Float64Array;
  left: Float64Array;
}

/** Where the kerb of arm `b` runs into the kerb of arm `a`, the next street counter-clockwise of it: metres along b's left kerb line and a's right one, and the rounding between. */
interface Corner {
  sb: number;
  sa: number;
  pts: number[];
}

/** One side of a face: the kerb along one street between the roundings, walked with the face on its right. */
export interface FaceSide {
  dir: number;
  node: number;
  street: Street | null;
  pts: Float64Array;
}

export interface Face {
  /** Closed, clockwise round a block, counter-clockwise round the whole city. */
  pts: Float64Array;
  sides: FaceSide[];
  /** The cell to the right of its first side (bj * n + bi), -1 outside the grid. */
  cell: number;
}

/** What a junction's corner is to a sign or a signal: the kerb's middle there, and the way in from it (a unit). */
export interface CornerSpot {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

export class CityShape {
  readonly n: number;
  readonly faces: Face[] = [];
  readonly streets: Street[] = [];
  readonly beach: Beach;
  /** The least x of the boardwalk's edge. */
  private readonly sandWest: number;
  readonly coast: Coast[];
  readonly kerbs: Kerb[] = [];
  /** Cartier Canal's middle line from beyond the north shore to beyond the south shore, and its half width. */
  readonly canal: Float64Array;
  readonly canalHalf: number;
  private readonly nearCanal: ReturnType<typeof nearness>;
  /** From the canal's middle to the blocks' kerbs: at its water, or beyond its green banks. */
  readonly valleyHalf: number;
  /** Whether the canal has green banks, and then what lies between the blocks and the streets along each of its stretches. */
  readonly valley: boolean;
  readonly banks: readonly Float64Array[] = [];
  /** The centre line of every grid street, closed ones too, by streetKey. */
  readonly lines = new Map<string, Float64Array>();
  /** Junctions' corners by node * 4 + the arm clockwise of the corner. */
  private readonly corners = new Map<number, Corner>();
  private readonly arms = new Map<number, Arm>();
  /** The ring road's middle line on each side of the city, from west to east or north to south, run on past its corners. */
  private readonly ring: Record<Side, Float64Array>;
  private readonly asphalt: OutlineIndex;
  private land: OutlineIndex;
  private readonly cellLoops: OutlineIndex[] = [];
  private readonly centres: { x: number; z: number }[] = [];
  private readonly faceOf = new Map<number, Face>();

  constructor(
    readonly layout: CityLayout,
    readonly plan: StreetPlan,
    /** The straight grid's: corners not rounded, and a coast that has its canal already. */
    private readonly square = false,
  ) {
    const { n, vLines, hLines, roadH, roadV } = layout;
    this.n = n;
    for (const j of [2, 8]) {
      const [p, x, z] = [this.node(this.id(0, j)), vLines[0]!.pos, hLines[j]!.pos];
      if (Math.hypot(p.x - x, p.z - z) > 0.01) throw new Error(`${plan.name}: the county's gateway (0, ${j}) has moved from (${x}, ${z})`);
    }
    this.layLines();
    const canalLine = vLines.findIndex((l) => l.name === 'Cartier Canal');
    this.canalHalf = vLines[canalLine]!.width / 2;
    this.valleyHalf = Math.max(this.canalHalf, plan.valley ?? 0);
    const addArms = (vertical: boolean, i: number, j: number, street: Street | null) => {
      const a = this.id(i, j);
      const b = vertical ? this.id(i, j + 1) : this.id(i + 1, j);
      const line = this.lines.get(streetKey(vertical, i, j))!;
      const half = street ? street.width / 2 : this.valleyHalf;
      const dir = vertical ? 2 : 1;
      this.arms.set(a * 4 + dir, arm(a, dir, b, street, half, line));
      this.arms.set(b * 4 + ((dir + 2) % 4), arm(b, (dir + 2) % 4, a, street, half, reversed(line)));
    };
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        for (const vertical of [false, true]) {
          if (!(vertical ? j < n && roadV[j * (n + 1) + i] : i < n && roadH[j * n + i])) continue;
          const line = vertical ? vLines[i]! : hLines[j]!;
          const street: Street = { id: this.streets.length, a: this.id(i, j), b: vertical ? this.id(i, j + 1) : this.id(i + 1, j), line, width: line.width, pts: this.lines.get(streetKey(vertical, i, j))!, trimA: 0, trimB: 0 };
          this.streets.push(street);
          addArms(vertical, i, j, street);
        }
        if (i === canalLine && j < n && this.cellAlive(i - 1, j) && this.cellAlive(i, j)) addArms(true, i, j, null);
      }
    }
    for (const s of this.streets) {
      const { half } = this.armOf(s.a, s);
      s.trimA = this.trim(this.armOf(s.a, s));
      s.trimB = this.trim(this.armOf(s.b, s));
      if (s.trimA + s.trimB + 2 * half > lineLength(s.pts)) throw new Error(`${plan.name}: ${s.line.name} is too short between junctions ${s.a} and ${s.b}`);
    }
    this.walkFaces();
    const canal = Array.from({ length: n }, (_, j) => this.lines.get(streetKey(true, canalLine, j))!);
    this.canal = runOn(Float64Array.from([...canal[0]!, ...canal.slice(1).flatMap((p) => [...p.slice(2)])]), CANAL_RUN);
    this.nearCanal = nearness(this.canal);
    this.valley = this.valleyHalf > this.canalHalf;
    // Green banks run on past a junction no street crosses them at: one loop from bridge to bridge.
    const crossed = (j: number) => [1, 3].every((d) => this.arms.get(this.id(canalLine, j) * 4 + d)?.street);
    const canalLoops: Float64Array[] = [];
    for (let j = 0; j < n; j++) {
      const from = j;
      while (this.valley && j + 1 < n && !crossed(j + 1)) j++;
      const loop = this.canalLoop(canalLine, from, j);
      if (loop) canalLoops.push(loop);
    }
    if (this.valley) this.banks = canalLoops;
    this.asphalt = new OutlineIndex([...this.faces.map((f) => f.pts), ...canalLoops], true);
    for (let bj = 0; bj < n; bj++) {
      for (let bi = 0; bi < n; bi++) {
        this.cellLoops.push(new OutlineIndex([this.loopRound(bi, bj, bi, bj)]));
        this.centres.push(this.cellCentre(bi, bj));
      }
    }
    const side = (vertical: boolean, l: number) => runOn(Float64Array.from(Array.from({ length: n }, (_, k) => [...this.lines.get(streetKey(vertical, vertical ? l : k, vertical ? k : l))!]).flat()), 80);
    this.ring = { N: side(false, 0), S: side(false, n), W: side(true, 0), E: side(true, n) };
    this.beach = plan.beach ?? this.beachByRing();
    this.sandWest = Math.min(...this.beach.top.filter((_, k) => k % 2 === 0)) - 0.01;
    this.coast = this.square ? [...plan.coast!] : this.cutCanal(plan.coast ?? this.coastByRing());
    this.land = new OutlineIndex(this.coast.map((c) => c.pts), true);
    this.layKerbs();
  }

  private id(i: number, j: number): number {
    return j * (this.n + 1) + i;
  }

  node(id: number): { x: number; z: number } {
    return { x: this.plan.nodes[id * 2]!, z: this.plan.nodes[id * 2 + 1]! };
  }

  private cellAlive(bi: number, bj: number): boolean {
    return this.layout.cells[bj * this.n + bi] !== null;
  }

  /** The centre line of every street, closed or not, and of the canal: through the plan's points, or a smooth line along each whole grid line. */
  private layLines(): void {
    const { n, plan } = this;
    for (const vertical of [false, true]) {
      for (let l = 0; l <= n; l++) {
        const at: number[] = [];
        const ends: number[] = [];
        for (let k = 0; k <= n; k++) {
          const p = this.node(vertical ? this.id(l, k) : this.id(k, l));
          ends.push(at.length / 2);
          at.push(p.x, p.z);
          if (k < n) at.push(...(plan.bends?.[streetKey(vertical, vertical ? l : k, vertical ? k : l)] ?? []));
        }
        for (let k = 0; k < n; k++) {
          const pts = plan.smooth ? spline(at, ends[k]!, ends[k + 1]!) : at.slice(ends[k]! * 2, ends[k + 1]! * 2 + 2);
          this.lines.set(streetKey(vertical, vertical ? l : k, vertical ? k : l), Float64Array.from(simplify(pts, 0.004)));
        }
      }
    }
  }

  private armOf(node: number, s: Street): Arm {
    for (let d = 0; d < 4; d++) {
      const a = this.arms.get(node * 4 + d);
      if (a?.street === s) return a;
    }
    throw new Error('no arm');
  }

  /** The way an arm runs over its first metres (a unit). */
  armDir(node: number, dir: number): { x: number; z: number } | null {
    const a = this.arms.get(node * 4 + dir);
    if (!a) return null;
    const p = pointAt(a.line, Math.min(10, lineLength(a.line) / 3));
    const o = this.node(node);
    const l = Math.hypot(p.x - o.x, p.z - o.z);
    return { x: (p.x - o.x) / l, z: (p.z - o.z) / l };
  }

  /** The next arm of a junction `turn` (1 clockwise, 3 counter-clockwise) of the arm `dir`. */
  private nextArm(node: number, dir: number, turn: 1 | 3): Arm {
    for (let k = 1; k <= 4; k++) {
      const a = this.arms.get(node * 4 + ((dir + turn * k) % 4));
      if (a) return a;
    }
    throw new Error('no arm');
  }

  /** The corner between arm `b` and the next arm counter-clockwise of it. */
  private corner(b: Arm): Corner {
    const key = b.node * 4 + b.dir;
    let c = this.corners.get(key);
    if (c) return c;
    const a = this.nextArm(b.node, b.dir, 3);
    const da = this.armDir(a.node, a.dir)!;
    const db = this.armDir(b.node, b.dir)!;
    // How far clockwise from a to b.
    let turn = Math.atan2(db.x, -db.z) - Math.atan2(da.x, -da.z);
    if (turn <= 1e-6) turn += Math.PI * 2;
    const past = turn > PAST[0] && turn < PAST[1];
    const hit = past ? null : crossing(b.left, a.right);
    if (!hit) {
      // Straight past, from one width to the other over a few metres; a canal's green banks run on without a gap where no street crosses it.
      const by = a.canal && b.canal && this.valleyHalf > this.canalHalf ? 0 : Math.abs(a.half - b.half) > 0.5 ? 6 : 1.5;
      c = { sb: RUN_ON + by, sa: RUN_ON + by, pts: [] };
    } else {
      const canal = a.canal || b.canal;
      const r = canal || this.square ? 0 : turn > Math.PI ? OUTER_R : CORNER_R;
      const inner = turn > Math.PI ? Math.PI * 2 - turn : turn;
      const t = Math.min(r / Math.tan(inner / 2), CORNER_MAX);
      const p = pointAt(b.left, hit.sa + t);
      const q = pointAt(a.right, hit.sb + t);
      const pts: number[] = [];
      for (let k = 1; k < CORNER_STEPS && t > 0; k++) {
        const f = k / CORNER_STEPS;
        const [u, v, w] = [(1 - f) * (1 - f), 2 * (1 - f) * f, f * f];
        pts.push(u * p.x + v * hit.x + w * q.x, u * p.z + v * hit.z + w * q.z);
      }
      c = { sb: hit.sa + t, sa: hit.sb + t, pts };
    }
    this.corners.set(key, c);
    return c;
  }

  /**
   * How far (m) along an arm its junction reaches: past where its kerbs meet those of the streets that cross it, and most
   * of the way round their rounding. A street straight across counts for nothing.
   */
  private trim(a: Arm): number {
    let out = 2;
    const count = (c: Corner, s: number, kerb: Float64Array) => {
      if (!c.pts.length) return;
      const p = pointAt(kerb, s);
      out = Math.max(out, nearestOnLine(a.line, p.x, p.z).s - 3);
    };
    const left = this.corner(a);
    count(left, left.sb, a.left);
    const right = this.corner(this.nextArm(a.node, a.dir, 1));
    count(right, right.sa, a.right);
    // At the canal the bridge runs from bank to bank.
    for (let d = 0; d < 4; d++) if (this.arms.get(a.node * 4 + d)?.canal) out = Math.max(out, this.valleyHalf);
    return out;
  }

  /** The middle of the kerb at the right of the traffic coming in by the arm `dir`, and the way in from it. */
  cornerSpot(node: number, dir: number): CornerSpot {
    const b = this.arms.get(node * 4 + dir)!;
    const c = this.corner(b);
    const o = this.node(node);
    if (c.pts.length) {
      const m = Math.floor(c.pts.length / 4) * 2;
      const [x, z] = [c.pts[m]!, c.pts[m + 1]!];
      const n = c.pts.length;
      const [tx, tz] = [c.pts[n - 2]! - c.pts[0]!, c.pts[n - 1]! - c.pts[1]!];
      const l = Math.hypot(tx, tz);
      return { x, z, nx: -tz / l, nz: tx / l };
    }
    const at = pointAt(b.left, RUN_ON + this.trim(b));
    const mid = pointAt(b.line, this.trim(b));
    const l = Math.hypot(at.x - mid.x, at.z - mid.z) || Math.hypot(at.x - o.x, at.z - o.z);
    return { x: at.x, z: at.z, nx: (at.x - mid.x) / l, nz: (at.z - mid.z) / l };
  }

  private walkFaces(): void {
    const { n } = this;
    const done = new Set<number>();
    for (const [key, first] of this.arms) {
      if (done.has(key)) continue;
      const pts: number[] = [];
      const sides: FaceSide[] = [];
      let a = first;
      do {
        done.add(a.node * 4 + a.dir);
        const back = this.arms.get(a.to * 4 + ((a.dir + 2) % 4))!;
        const from = this.corner(this.nextArm(a.node, a.dir, 1));
        const to = this.corner(back);
        const kerb = subLine(a.right, from.sa, lineLength(a.right) - to.sb);
        sides.push({ dir: a.dir, node: a.node, street: a.street, pts: Float64Array.from(kerb) });
        pts.push(...kerb, ...to.pts);
        a = this.nextArm(a.to, back.dir, 3);
      } while (a !== first);
      const [i, j] = [first.node % (n + 1), Math.floor(first.node / (n + 1))];
      const [bi, bj] = first.dir === 0 ? [i, j - 1] : first.dir === 1 ? [i, j] : first.dir === 2 ? [i - 1, j] : [i - 1, j - 1];
      const loop = Float64Array.from(simplifyLoop(pts));
      const inner = loopArea2(loop) > 0;
      const face: Face = { pts: loop, sides, cell: inner && bi >= 0 && bi < n && bj >= 0 && bj < n ? bj * n + bi : -1 };
      this.faces.push(face);
      for (const s of sides) this.faceOf.set(s.node * 4 + s.dir, face);
    }
  }

  /** The face a block fills. */
  faceOfBlock(b: Block): Face {
    // Its north side's first street, else its west side's last: the face lies to the right of both walks.
    for (let bi = b.bi; bi <= b.bi2; bi++) {
      const f = this.faceOf.get(this.id(bi, b.bj) * 4 + 1);
      if (f && f.cell >= 0) return f;
    }
    for (let bj = b.bj; bj <= b.bj2; bj++) {
      const f = this.faceOf.get(this.id(b.bi, bj + 1) * 4);
      if (f && f.cell >= 0) return f;
    }
    throw new Error(`${this.plan.name}: no face for block ${b.id}`);
  }

  /** The face to the right of a street walked away from a junction by the arm `dir`. */
  faceRight(node: number, dir: number): Face {
    return this.faceOf.get(node * 4 + dir)!;
  }

  /** Whether Cartier Canal leaves a junction by the arm `dir`. */
  isCanalArm(node: number, dir: number): boolean {
    return this.arms.get(node * 4 + dir)?.canal ?? false;
  }

  /** The water of the canal between two bridges, over its stretches from `j` to `last`. */
  private canalLoop(i: number, j: number, last: number): Float64Array | null {
    const down = this.arms.get(this.id(i, j) * 4 + 2);
    const up = this.arms.get(this.id(i, last + 1) * 4);
    if (!down?.canal || !up) return null;
    if (last > j) {
      const [first, rest] = [this.canalSides(i, j), Array.from({ length: last - j }, (_, q) => this.canalSides(i, j + 1 + q))];
      return this.closeCanal(down.node, up.node, [...first.west, ...rest.flatMap((r) => r.west.slice(2))], [...rest.reverse().flatMap((r) => r.east.slice(0, -2)), ...first.east]);
    }
    const { west, east } = this.canalSides(i, j);
    return this.closeCanal(down.node, up.node, west, east);
  }

  /** The two edges of the canal along one stretch: the west one southwards, the east one northwards. */
  private canalSides(i: number, j: number): { west: number[]; east: number[] } {
    const down = this.arms.get(this.id(i, j) * 4 + 2)!;
    const up = this.arms.get(this.id(i, j + 1) * 4)!;
    const west = subLine(down.right, this.corner(this.nextArm(down.node, 2, 1)).sa, lineLength(down.right) - this.corner(up).sb);
    const east = subLine(up.right, this.corner(this.nextArm(up.node, 0, 1)).sa, lineLength(up.right) - this.corner(down).sb);
    return { west, east };
  }

  /** The loop of the canal's two edges and the bridges at its ends. */
  private closeCanal(top: number, foot: number, west: number[], east: number[]): Float64Array {
    // The bridges at its ends bend with their street: `side` 1 the south kerb of the north one, -1 the north kerb of the south one.
    const kerb = (node: number, side: 1 | -1, a: readonly number[], b: readonly number[]): number[] => {
      const [w, e] = [this.arms.get(node * 4 + 3), this.arms.get(node * 4 + 1)];
      if (!w?.street || !e?.street) return [];
      const line = offsetLine(Float64Array.from([...reversed(w.line), ...e.line.slice(2)]), side * w.half);
      const [s0, s1] = [nearestOnLine(line, a[0]!, a[1]!).s, nearestOnLine(line, b[0]!, b[1]!).s];
      return s1 - s0 > 0.1 ? subLine(line, s0, s1).slice(2, -2) : [];
    };
    const south = kerb(foot, -1, west.slice(-2), east.slice(0, 2));
    const north = kerb(top, 1, west.slice(0, 2), east.slice(-2));
    return Float64Array.from([...west, ...south, ...east, ...reversed(north)]);
  }

  /** The sand's top a boardwalk's width off Shore Dr, over the land's whole depth. */
  private beachByRing(): Beach {
    const b = this.layout.bounds;
    const { n } = this;
    const out = this.layout.vLines[n]!.width / 2 + BOARDWALK_W;
    const top: number[] = [];
    const foot: number[] = [];
    for (let k = 0, z = b.landMinZ; k <= 200; k++, z += (b.landMaxZ - b.landMinZ) / 200) {
      const x = xAtZ(this.ring.E, z) + out;
      top.push(x, z);
      foot.push(x + BEACH_W, z);
    }
    return { top: Float64Array.from(top), foot: Float64Array.from(foot) };
  }

  /** Today's coast about a ring road that bends: a promenade's width off it, the sea cells' water let in as far as their streets' quays, and Azur Point. */
  private coastByRing(): Coast[] {
    const { n, layout } = this;
    const b = layout.bounds;
    const side = (vertical: boolean, l: number) => Float64Array.from(Array.from({ length: n }, (_, k) => [...this.lines.get(streetKey(vertical, vertical ? l : k, vertical ? k : l))!]).flat());
    const ring = [side(false, 0), side(true, n), reversed(side(false, n)), reversed(side(true, 0))].flatMap((p) => [...p]);
    const ringIndex = new OutlineIndex([Float64Array.from(ring)]);
    const ringLine = new LineIndex([Float64Array.from([...ring, ring[0]!, ring[1]!])], 60);
    const out = layout.vLines[0]!.width / 2 + PROMENADE_W;
    const top = this.beach.top;
    const foot = this.beach.foot;
    const heads = layout.headlands.flatMap((h) => h.rects.map((r) => mkRect(r.minX, r.minZ, r.maxX, r.maxZ >= b.landMinZ ? r.maxZ + 60 : r.maxZ)));
    const inRect = (r: Rect, x: number, z: number) => Math.min(x - r.minX, r.maxX - x, z - r.minZ, r.maxZ - z);
    const quay = new Map((this.plan.sea ?? []).flatMap((s) => s.cells.map(([bi, bj]) => [bj * n + bi, s.quay ?? SIDEWALK_W] as const)));
    // The way over the plan's bridges is no land.
    const bridged = new Set((this.plan.sea ?? []).flatMap((s) => s.bridges ?? []));
    const dry = [...new Set(this.streets.map((s) => s.width))].map((width) => ({ half: width / 2, lines: new LineIndex(this.streets.filter((s) => s.width === width && !bridged.has(this.keyOf(s))).map((s) => s.pts), 40) }));
    const f = (x: number, z: number): number => {
      const inside = ringIndex.contains(x, z);
      // Off the ring road: the promenade; the sand runs from it to its foot.
      let v = inside ? 60 : out - ringLine.dist(x, z);
      if (x > xAtZ(top, z) - 30) v = Math.max(v, Math.min(xAtZ(foot, z) - x, z - b.landMinZ, b.landMaxZ - z));
      const at = this.cellNear(x, z);
      const q = quay.get(at);
      if (q !== undefined) v = Math.min(v, Math.max(...dry.map((d) => d.half + q - d.lines.dist(x, z))));
      for (const h of heads) v = Math.max(v, inRect(h, x, z));
      return v;
    };
    const xs = [...foot, ...ring].filter((_, k) => k % 2 === 0);
    const zs = ring.filter((_, k) => k % 2 === 1);
    const box = mkRect(Math.min(...xs) - out - 4, Math.min(b.landMinZ - 4, Math.min(...zs) - out - 4, ...heads.map((h) => h.minZ - 4)), Math.max(...xs) + 4, Math.max(b.landMaxZ, Math.max(...zs) + out) + 4);
    const loops = traceField(f, box.minX, box.minZ, box.maxX, box.maxZ, 2);
    return loops.filter((p) => loopArea2(p) > 400).map((pts) => ({ pts, edge: this.edges(pts) }));
  }

  private keyOf(s: Street): string {
    const m = this.n + 1;
    return streetKey(s.line.vertical, s.a % m, Math.floor(s.a / m));
  }

  /** Beach along the sand, quay elsewhere. */
  private edges(pts: Float64Array): CoastEdge[] {
    return Array.from({ length: pts.length / 2 }, (_, k) => {
      const m = (k + 1) % (pts.length / 2);
      const x = (pts[k * 2]! + pts[m * 2]!) / 2;
      const z = (pts[k * 2 + 1]! + pts[m * 2 + 1]!) / 2;
      return x > xAtZ(this.beach.top, z) ? 'beach' : 'quay';
    });
  }

  /** The coast with Cartier Canal cut through the curve its two banks cross, and a curve of land on either side of it. */
  private cutCanal(coast: readonly Coast[]): Coast[] {
    const west = offsetLine(this.canal, this.canalHalf);
    const east = offsetLine(this.canal, -this.canalHalf);
    return coast.flatMap((c) => {
      const w = loopCrossings(c.pts, west);
      const e = loopCrossings(c.pts, east);
      if (w.length < 2 || e.length < 2) return [c];
      const piece = (from: { s: number; t: number }, to: { s: number; t: number }, bank: Float64Array, down: boolean): Coast => {
        const shore = loopPart(c, from.s, to.s);
        const [t0, t1] = [Math.min(from.t, to.t), Math.max(from.t, to.t)];
        const edge = subLine(bank, t0, t1);
        const run = down ? edge : [...reversed(edge)];
        const pts = [...shore.pts, ...run.slice(2, -2)];
        return { pts: Float64Array.from(pts), edge: [...shore.edge, ...Array.from({ length: run.length / 2 - 1 }, (): CoastEdge => (this.valley ? 'rock' : 'quay'))] };
      };
      // Round the west: from where the west bank leaves the south shore to where it leaves the north one.
      return [piece(w[w.length - 1]!, w[0]!, west, true), piece(e[0]!, e[e.length - 1]!, east, false)];
    });
  }

  /** The kerbs round the outside of the city and round the sea cells, broken where they run over water or meet a county road's mouth. */
  private layKerbs(): void {
    const { layout } = this;
    const b = layout.bounds;
    const coast = new LineIndex(this.coast.map((c) => Float64Array.from([...c.pts, c.pts[0]!, c.pts[1]!])), 30);
    // The county's roads leave by the west arms of (0, 2) and (0, 8).
    const mouths = [2, 8].map((j) => ({ ...this.node(this.id(0, j)), half: layout.hLines[j]!.width / 2 }));
    const inMouth = (x: number, z: number) => mouths.some((m) => x < m.x + 1 && x > b.landMinX && Math.abs(z - m.z) < m.half + 0.01);
    const bare = this.faces.filter((face) => face.cell < 0 || layout.cells[face.cell] === null).map((face) => ({ pts: face.pts, kind: face.cell >= 0 ? 'quay' as const : 'ring' as const, bank: false }));
    for (const loop of this.banks) bare.push({ pts: loopArea2(loop) > 0 ? loop : reversed(loop), kind: 'quay', bank: true });
    for (const face of bare) {
      const { kind } = face;
      // Points at most 3 m apart, one where the land ends and one on each edge of a mouth: a break falls there.
      const p: number[] = [];
      for (let k = 0; k < face.pts.length; k += 2) {
        const [ax, az, bx, bz] = [face.pts[k]!, face.pts[k + 1]!, face.pts[(k + 2) % face.pts.length]!, face.pts[(k + 3) % face.pts.length]!];
        const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
        const at = Array.from({ length: m }, (_, q) => q / m);
        for (const n of mouths) for (const z of [n.z - n.half - 0.02, n.z + n.half + 0.02]) if (az < z !== bz < z && ax < n.x) at.push((z - az) / (bz - az));
        const dry = (t: number) => this.isLand(ax + (bx - ax) * t, az + (bz - az) * t);
        for (let q = 0; q < m; q++) {
          let [on, off] = [q / m, (q + 1) / m];
          if (dry(on) === dry(off)) continue;
          if (!dry(on)) [on, off] = [off, on];
          for (let i = 0; i < 9; i++) {
            const t = (on + off) / 2;
            if (dry(t)) on = t;
            else off = t;
          }
          at.push(on);
        }
        for (const t of at.sort((a, b) => a - b)) p.push(ax + (bx - ax) * t, az + (bz - az) * t);
      }
      const paved = insetLoop(Float64Array.from(p), SIDEWALK_W);
      const len = p.length / 2;
      const byBlock = face.bank ? Array.from({ length: len }, (_, k) => nearestOnLine(this.canal, p[k * 2]!, p[k * 2 + 1]!).d > this.valleyHalf - 0.4) : null;
      const ok = Array.from({ length: len }, (_, k) => {
        const [x, z] = [p[k * 2]!, p[k * 2 + 1]!];
        if (inMouth(x, z) || !this.isLand(x, z) || byBlock?.[k]) return false;
        // The water's edge, where it is nearer than the pavement is wide.
        const [ox, oz] = [paved[k * 2]! - x, paved[k * 2 + 1]! - z];
        if (coast.dist(x, z) < Math.hypot(ox, oz) + 0.6) {
          const l = Math.hypot(ox, oz) + 0.6;
          const hit = coast.hit(x, z, x + (ox * (l + 1)) / l, z + (oz * (l + 1)) / l);
          if (hit !== null) {
            paved[k * 2] = x + (ox * (l + 1) * hit) / l;
            paved[k * 2 + 1] = z + (oz * (l + 1) * hit) / l;
          }
        }
        return true;
      });
      const run = (from: number, count: number, closed: boolean, pave = p, back = paved, as: Kerb['kind'] = kind) => {
        const pts: number[] = [];
        const far: number[] = [];
        for (let k = 0; k < count; k++) {
          const q = (from + k) % len;
          pts.push(pave[q * 2]!, pave[q * 2 + 1]!);
          far.push(back[q * 2]!, back[q * 2 + 1]!);
        }
        if (count > 1) this.kerbs.push({ pts: Float64Array.from(pts), back: Float64Array.from(far), kind: as, closed });
      };
      if (ok.every(Boolean)) {
        run(0, len, true);
        continue;
      }
      const runs = (on: readonly boolean[], each: (from: number, count: number) => void) => {
        for (let k = 0; k < len; k++) {
          if (!on[k] || on[(k + len - 1) % len]) continue;
          let count = 1;
          while (on[(k + count) % len]) count++;
          each(k, count);
        }
      };
      if (byBlock) {
        // Along a canal's banks a street's pavement ends against the block's, both its edges on the block's edge.
        const pt = (k: number) => [p[((k + len) % len) * 2]!, p[((k + len) % len) * 2 + 1]!] as const;
        const meet = (first: number, way: 1 | -1): number => {
          for (let q = first, n = 0; n < 3; q += way, n++) {
            const [[ax, az], [x, z], [bx, bz]] = [pt(q - way), pt(q), pt(q + way)];
            const [l, m] = [Math.hypot(x - ax, z - az), Math.hypot(bx - x, bz - z)];
            const sin = Math.abs((x - ax) * (bz - z) - (z - az) * (bx - x)) / (l * m);
            if (sin < 0.5) continue;
            const to = SIDEWALK_W / sin / m;
            const at = ((q + len) % len) * 2;
            paved[at] = x + (bx - x) * to;
            paved[at + 1] = z + (bz - z) * to;
            return n + 1;
          }
          return 0;
        };
        // At the water, which lies at a slant to the street, its inner edge runs on to the shore.
        const ashore = (q: number, way: 1 | -1): number => {
          const [[x, z], [bx, bz]] = [pt(q), pt(q - way)];
          const l = Math.hypot(x - bx, z - bz);
          const at = ((q + len) % len) * 2;
          const last = ((q - way + len) % len) * 2;
          const [ix, iz] = [paved[last]!, paved[last + 1]!];
          let far = 0;
          while (far < l + SIDEWALK_W && this.isLand(ix + ((x - bx) / l) * (far + 0.1), iz + ((z - bz) / l) * (far + 0.1))) far += 0.1;
          paved[at] = ix + ((x - bx) / l) * far;
          paved[at + 1] = iz + ((z - bz) / l) * far;
          return 0;
        };
        runs(ok, (k, count) => {
          const before = byBlock[(k + len - 1) % len] ? meet(k - 1, -1) : ashore(k, -1);
          const after = byBlock[(k + count) % len] ? meet(k + count, 1) : ashore(k + count - 1, 1);
          run((k + len - before) % len, count + before + after, false);
        });
      } else runs(ok, (k, count) => run(k, count, false));
      if (byBlock) runs(byBlock, (k, count) => run(k, count, false, [...insetLoop(Float64Array.from(p), -SIDEWALK_W)], Float64Array.from(p), 'bank'));
    }
  }

  /** Whether (x, z) is dry: the city's land with its bays and the canal cut out, its beach down to the end of the slope, and Azur Point. */
  isLand(x: number, z: number): boolean {
    return this.land.contains(x, z);
  }

  /** Whether the land's edge there is a quay of the open shore: neither a bank of the canal nor within `clear` m of a street. */
  openQuay(x: number, z: number, clear: number): boolean {
    if (nearestOnLine(this.canal, x, z).d < this.canalHalf + 1) return false;
    return this.streets.every((s) => nearestOnLine(s.pts, x, z).d > s.width / 2 + clear);
  }

  /** Whether (x, z) is asphalt, over the water on the bridges too. */
  isRoad(x: number, z: number): boolean {
    return this.asphalt.contains(x, z);
  }

  /** How far down the sand (x, z) lies: 0 at the boardwalk's edge, 1 at the end of the slope, less than 0 short of it and beyond the beach's two ends. */
  sandAt(x: number, z: number): number {
    const [north, south] = this.sandEnds();
    if (z < north || z > south) return -1;
    // West of all of it (most of the city): short of it, by how much is all one.
    if (x < this.sandWest) return -1;
    const x0 = xAtZ(this.beach.top, z);
    return (x - x0) / (xAtZ(this.beach.foot, z) - x0);
  }

  /**
   * The spot `out` m seaward of the ring road's kerb on one of the city's sides, where that side's street passes `at` (x on
   * the north and south sides, z on the others), and the way out to sea from there (a unit).
   */
  ringAt(side: Side, at: number, out: number): { x: number; z: number; nx: number; nz: number } {
    const p = this.ring[side];
    const axis = side === 'N' || side === 'S' ? 0 : 1;
    let k = 2;
    while (k + 2 < p.length && p[k + axis]! < at) k += 2;
    const [dx, dz] = [p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!];
    const f = (at - p[k - 2 + axis]!) / (axis ? dz : dx);
    const l = Math.hypot(dx, dz) * (side === 'N' || side === 'E' ? 1 : -1);
    const [nx, nz] = [dz / l, -dx / l];
    const { vLines, hLines } = this.layout;
    const by = (side === 'N' ? hLines[0]! : side === 'S' ? hLines[this.n]! : side === 'W' ? vLines[0]! : vLines[this.n]!).width / 2 + out;
    return { x: p[k - 2]! + dx * f + nx * by, z: p[k - 1]! + dz * f + nz * by, nx, nz };
  }

  /** The sand's top and foot (x) at z. */
  sandTop(z: number): number {
    return xAtZ(this.beach.top, z);
  }

  sandFoot(z: number): number {
    return xAtZ(this.beach.foot, z);
  }

  /** The heights between which the beach runs. */
  sandEnds(): readonly [number, number] {
    const { top } = this.beach;
    return [top[1]!, top[top.length - 1]!];
  }

  /** Whether (x, z) lies seaward of Shore Dr: the boardwalk and the beach. */
  isEast(x: number, z: number): boolean {
    return x > xAtZ(this.ring.E, z) + this.layout.vLines[this.n]!.width / 2;
  }

  onCanal(x: number, z: number): boolean {
    return this.nearCanal(x, z, this.canalHalf);
  }

  /** The sea body whose cell is under (x, z) or, off the ring road, nearest it. */
  seaName(x: number, z: number): string | undefined {
    const at = this.cellNear(x, z);
    return this.plan.sea?.find((s) => s.cells.some(([bi, bj]) => bj * this.n + bi === at))?.name;
  }

  /** The box round a body of water: the canal within the land's depth, or a sea body's cells. */
  waterBounds(name: string): Rect {
    const b = this.layout.bounds;
    const cells = this.plan.sea?.find((s) => s.name === name)?.cells;
    const pts = cells ? cells.flatMap(([bi, bj]) => [...this.cellLoops[bj * this.n + bi]!.loops[0]!]) : [...this.canal];
    const by = cells ? 0 : this.canalHalf;
    const xs = pts.filter((_, k) => k % 2 === 0);
    const zs = pts.filter((_, k) => k % 2 === 1);
    return mkRect(Math.min(...xs) - by, Math.max(b.landMinZ, Math.min(...zs)), Math.max(...xs) + by, Math.min(b.landMaxZ, Math.max(...zs)));
  }

  /** The most a street turns where it goes on past a junction at either end. */
  private kink(s: Street): number {
    const d = s.line.vertical ? 2 : 1;
    const at = (node: number) => {
      const [a, b] = [this.armDir(node, d), this.armDir(node, (d + 2) % 4)];
      return a && b ? Math.PI - Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.z * b.z))) : 0;
    };
    return Math.max(at(s.a), at(s.b));
  }

  /**
   * Where a street with its pavements is not wholly on land: straight pieces, each with a frame at its middle whose z
   * axis runs along the street, and half its length.
   */
  overWater(s: Street): Array<{ x: number; z: number; frame: Frame; half: number }> {
    const out: Array<{ x: number; z: number; frame: Frame; half: number }> = [];
    const len = lineLength(s.pts);
    // A quay's pavement ends at the water: short of its edge.
    const reach = s.width / 2 + SIDEWALK_W - 0.6;
    const across = [-reach, -s.width / 2, 0, s.width / 2, reach];
    const wet = (t: number) => {
      const p = pointAt(s.pts, t);
      return across.some((o) => !this.isLand(p.x - p.dz * o, p.z + p.dx * o));
    };
    const piece = (s0: number, s1: number) => {
      const line = simplify(subLine(s.pts, s0, s1), 0.15);
      for (let k = 2; k < line.length; k += 2) {
        const [dx, dz] = [line[k]! - line[k - 2]!, line[k + 1]! - line[k - 1]!];
        const [x, z] = [(line[k]! + line[k - 2]!) / 2, (line[k + 1]! + line[k - 1]!) / 2];
        // A bend's pieces overlap by what opens between them on its outside, at the street's ends with the next street's.
        const turn = Math.max(...[k - 2, k + 2].filter((q) => q > 0 && q < line.length).map((q) => Math.abs(wrapAngle(Math.atan2(line[q]! - line[q - 2]!, line[q + 1]! - line[q - 1]!) - Math.atan2(dx, dz)))), s0 <= 0 || s1 >= len ? this.kink(s) : 0);
        const bend = (s.width / 2 + SIDEWALK_W) * Math.tan(turn / 2) + 0.05;
        out.push({ x, z, frame: frameAt(0, 0, x, z, Math.atan2(dx, dz)), half: Math.hypot(dx, dz) / 2 + bend });
      }
    };
    const steps = Math.ceil(len / 0.5);
    let from = -1;
    for (let k = 0; k <= steps; k++) {
      const is = wet((len * k) / steps);
      if (is && from < 0) from = k;
      if (from >= 0 && (!is || k === steps)) {
        piece(Math.max(0, (len * (from - 1)) / steps), (len * k) / steps);
        from = -1;
      }
    }
    return out;
  }

  /** Whether another street that meets `s` runs over (x, z), its pavements but for their edge included. */
  crossed(s: Street, x: number, z: number): boolean {
    return this.streets.some((o) => o !== s && [o.a, o.b].some((q) => q === s.a || q === s.b) && nearestOnLine(o.pts, x, z).d < o.width / 2 + SIDEWALK_W - 0.7);
  }

  /** Land off the city's own, an island. */
  addLand(c: Coast): void {
    this.coast.push(c);
    this.land = new OutlineIndex(this.coast.map((q) => q.pts), true);
  }

  /**
   * The point of land that reaches north over (x, z): how far west, north and east it comes, and south as far as the
   * ring road's promenade leaves it.
   */
  pointAt(x: number, z: number): Rect {
    const north = this.kerbs.flatMap((k) => (k.kind === 'ring' ? [k.back] : []));
    let box = mkRect(x, z, x, z);
    let foot = z;
    // The promenade's northernmost under the point, which is as wide as it is there.
    for (let pass = 0; pass < 3; pass++) {
      for (const c of this.coast) {
        const n = c.pts.length / 2;
        let top = -1;
        for (let k = 0; k < n; k++) if (Math.abs(c.pts[k * 2]! - x) < 40 && c.pts[k * 2 + 1]! < foot && (top < 0 || c.pts[k * 2 + 1]! < c.pts[top * 2 + 1]!)) top = k;
        if (top < 0) continue;
        const reach = (step: number) => {
          let k = top;
          while (c.pts[((k + step + n) % n) * 2 + 1]! < foot) k = (k + step + n) % n;
          return c.pts[k * 2]!;
        };
        const [a, b] = [reach(-1), reach(1)];
        box = mkRect(Math.min(a, b), c.pts[top * 2 + 1]!, Math.max(a, b), foot);
      }
      for (const p of north) for (let k = 0; k < p.length; k += 2) if (p[k]! > box.minX && p[k]! < box.maxX && Math.abs(p[k + 1]! - z) < 80) foot = Math.min(foot, p[k + 1]!);
      box.maxZ = foot;
    }
    return box;
  }

  /** The middles of the streets round the cells bi..bi2 by bj..bj2, clockwise. */
  loopRound(bi: number, bj: number, bi2: number, bj2: number): Float64Array {
    const pts: number[] = [];
    const add = (v: boolean, i: number, j: number, back: boolean) => {
      const l = this.lines.get(streetKey(v, i, j))!;
      pts.push(...(back ? reversed(l) : l));
    };
    for (let i = bi; i <= bi2; i++) add(false, i, bj, false);
    for (let j = bj; j <= bj2; j++) add(true, bi2 + 1, j, false);
    for (let i = bi2; i >= bi; i--) add(false, i, bj2 + 1, true);
    for (let j = bj2; j >= bj; j--) add(true, bi, j, true);
    return Float64Array.from(pts);
  }

  /** The cell under (x, z) (bj * n + bi), between the middles of the streets round it; -1 outside the ring road. */
  cellAt(x: number, z: number): number {
    for (let k = 0; k < this.cellLoops.length; k++) if (this.cellLoops[k]!.contains(x, z)) return k;
    return -1;
  }

  /** The cell under (x, z), or off the ring road the one whose middle is nearest. */
  cellNear(x: number, z: number): number {
    const at = this.cellAt(x, z);
    if (at >= 0) return at;
    let best = 0;
    let bd = Infinity;
    for (let k = 0; k < this.cellLoops.length; k++) {
      const c = this.centres[k]!;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    return best;
  }

  cellCentre(bi: number, bj: number): { x: number; z: number } {
    const c = [this.id(bi, bj), this.id(bi + 1, bj), this.id(bi + 1, bj + 1), this.id(bi, bj + 1)].map((k) => this.node(k));
    return { x: c.reduce((a, p) => a + p.x, 0) / 4, z: c.reduce((a, p) => a + p.z, 0) / 4 };
  }

  /** The largest lot within a block's pavements, its longest street's way or another's, and the frame it stands in. */
  lotOf(face: Face): { frame: Frame; rect: Rect; lot: Rect } {
    const inner = insetLoop(face.pts, SIDEWALK_W);
    let best: { rot: number; box: Rect; score: number } | null = null;
    const longest = Math.max(...face.sides.map((s) => lineLength(s.pts)));
    for (const s of face.sides) {
      const p = s.pts;
      const len = lineLength(p);
      if (len < 15) continue;
      // The chord's bearing, brought within an eighth of a turn of the plan's axes, so that a block's sides keep their names.
      let rot = Math.atan2(-(p[p.length - 1]! - p[1]!), p[p.length - 2]! - p[0]!) % (Math.PI / 2);
      if (rot > Math.PI / 4) rot -= Math.PI / 2;
      if (rot < -Math.PI / 4) rot += Math.PI / 2;
      if (Math.abs(rot) < 1e-4) rot = 0;
      const box = largestBox(inner, rot);
      const score = (box.maxX - box.minX) * (box.maxZ - box.minZ) * (len === longest ? 1.05 : 1);
      if (!best || score > best.score) best = { rot, box, score };
    }
    const { rot, box } = best!;
    // The box in the frame's axes about the world's origin; its middle keeps its place in the plan.
    const mid = toWorld(frameAt(0, 0, 0, 0, rot), (box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2);
    const [hw, hd] = [(box.maxX - box.minX) / 2, (box.maxZ - box.minZ) / 2];
    const lot = mkRect(mid.x - hw, mid.z - hd, mid.x + hw, mid.z + hd);
    return { frame: frameAt(mid.x, mid.z, mid.x, mid.z, rot), rect: insetRect(lot, -SIDEWALK_W), lot };
  }
}

function arm(node: number, dir: number, to: number, street: Street | null, half: number, line: Float64Array): Arm {
  const long = runOn(line, RUN_ON);
  return { node, dir, to, street, half, canal: street === null, line, right: offsetLine(long, half), left: offsetLine(long, -half) };
}

/** A line run on straight `by` m past both its ends. */
export function runOn(p: Float64Array, by: number): Float64Array {
  const a = pointAt(p, -by);
  const b = pointAt(p, lineLength(p) + by);
  return Float64Array.from([a.x, a.z, ...p, b.x, b.z]);
}

/** A line's x where it passes z: lines that run from north to south, or on straight beyond their ends. */
function xAtZ(p: Float64Array, z: number): number {
  let k = 2;
  while (k + 2 < p.length && p[k + 1]! < z) k += 2;
  const dz = p[k + 1]! - p[k - 1]!;
  return Math.abs(dz) < 1e-9 ? p[k]! : p[k - 2]! + ((p[k]! - p[k - 2]!) * (z - p[k - 1]!)) / dz;
}

/** Centripetal Catmull-Rom through the control points, from control `a` to control `b`. */
function spline(at: readonly number[], a: number, b: number): number[] {
  const m = at.length / 2;
  const p = (k: number): [number, number] => {
    if (k < 0) return [2 * at[0]! - at[2]!, 2 * at[1]! - at[3]!];
    if (k >= m) return [2 * at[2 * m - 2]! - at[2 * m - 4]!, 2 * at[2 * m - 1]! - at[2 * m - 3]!];
    return [at[k * 2]!, at[k * 2 + 1]!];
  };
  const out: number[] = [...p(a)];
  for (let k = a; k < b; k++) {
    const [p0, p1, p2, p3] = [p(k - 1), p(k), p(k + 1), p(k + 2)];
    const gap = (u: readonly number[], v: readonly number[]) => Math.sqrt(Math.hypot(v[0]! - u[0]!, v[1]! - u[1]!)) || 1e-3;
    const [d1, d2, d3] = [gap(p0, p1), gap(p1, p2), gap(p2, p3)];
    const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 3));
    for (let q = 1; q <= steps; q++) {
      const t = q / steps;
      const [t2, t3] = [t * t, t * t * t];
      for (const c of [0, 1] as const) {
        const m1 = d2 * ((p1[c] - p0[c]) / d1 - (p2[c] - p0[c]) / (d1 + d2) + (p2[c] - p1[c]) / d2);
        const m2 = d2 * ((p2[c] - p1[c]) / d2 - (p3[c] - p1[c]) / (d2 + d3) + (p3[c] - p2[c]) / d3);
        out.push(q === steps ? p2[c] : (2 * t3 - 3 * t2 + 1) * p1[c] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2[c] + (t3 - t2) * m2);
      }
    }
  }
  return out;
}

/** A loop without points that repeat or lie on the way between their neighbours. */
function simplifyLoop(p: number[]): number[] {
  const out: number[] = [];
  for (let k = 0; k < p.length; k += 2) if (!out.length || Math.hypot(p[k]! - out[out.length - 2]!, p[k + 1]! - out[out.length - 1]!) > 0.01) out.push(p[k]!, p[k + 1]!);
  if (Math.hypot(out[0]! - out[out.length - 2]!, out[1]! - out[out.length - 1]!) <= 0.01) out.length -= 2;
  return out;
}

/** Where a line crosses a loop, in the line's order: metres round the loop from its first point (s) and along the line (t). */
function loopCrossings(loop: Float64Array, line: Float64Array): Array<{ s: number; t: number }> {
  const out: Array<{ s: number; t: number }> = [];
  let s = 0;
  for (let k = 0; k < loop.length; k += 2) {
    const e = [loop[k]!, loop[k + 1]!, loop[(k + 2) % loop.length]!, loop[(k + 3) % loop.length]!];
    let t = 0;
    for (let q = 2; q < line.length; q += 2) {
      const c = crossing(e, [line[q - 2]!, line[q - 1]!, line[q]!, line[q + 1]!]);
      if (c) out.push({ s: s + c.sa, t: t + c.sb });
      t += Math.hypot(line[q]! - line[q - 2]!, line[q + 1]! - line[q - 1]!);
    }
    s += Math.hypot(e[2]! - e[0]!, e[3]! - e[1]!);
  }
  return out.sort((a, b) => a.t - b.t);
}

/** The stretch of a coast from s0 on round to s1 (metres from its first point): its points and what each edge between them is. */
function loopPart(c: Coast, s0: number, s1: number): { pts: number[]; edge: CoastEdge[] } {
  const p = c.pts;
  const m = p.length / 2;
  const cum = [0];
  for (let k = 0; k < m; k++) cum.push(cum[k]! + Math.hypot(p[((k + 1) % m) * 2]! - p[k * 2]!, p[((k + 1) % m) * 2 + 1]! - p[k * 2 + 1]!));
  const total = cum[m]!;
  const end = s1 > s0 ? s1 : s1 + total;
  const at = (s: number) => {
    const u = s % total;
    let k = 0;
    while (k < m - 1 && cum[k + 1]! < u) k++;
    const f = (u - cum[k]!) / (cum[k + 1]! - cum[k]! || 1);
    const q = (k + 1) % m;
    return { x: p[k * 2]! + (p[q * 2]! - p[k * 2]!) * f, z: p[k * 2 + 1]! + (p[q * 2 + 1]! - p[k * 2 + 1]!) * f, k };
  };
  const a = at(s0);
  const pts = [a.x, a.z];
  const edge: CoastEdge[] = [c.edge[a.k]!];
  for (let lap = 0; lap < 2; lap++) {
    for (let k = 0; k < m; k++) {
      const s = cum[k]! + lap * total;
      if (s <= s0 + 0.01 || s >= end - 0.01) continue;
      pts.push(p[k * 2]!, p[k * 2 + 1]!);
      edge.push(c.edge[k]!);
    }
  }
  const b = at(end);
  pts.push(b.x, b.z);
  return { pts, edge: edge };
}
