// Mesh building blocks for vehicle bodies: a bevelled prism extruded from a side profile whose sides and caps are
// finely subdivided (so dents can bend them), boxes and rings merged into the same geometry, and a vertex shade
// (colour) attribute that darkens interiors, window backings and wheel wells inside one draw call.

import * as THREE from 'three';
import { VEHICLE_SPECS, type VehicleKind } from '../sim/specs';

/** A point in a side profile: [s along the length (front +), t height above the ground]. */
export type Pt = [number, number];

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();

/** Collects non-indexed triangles with uvs and a grey shade, then builds one BufferGeometry with flat normals. */
export class GeoBuilder {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly col: number[] = [];

  /** Adds a triangle; corners are world positions [x, y, z] with uvs [u, v]. */
  tri(a: readonly number[], b: readonly number[], c: readonly number[], ua: readonly number[], ub: readonly number[], uc: readonly number[], shade: number): void {
    this.pos.push(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!, c[0]!, c[1]!, c[2]!);
    this.uv.push(ua[0]!, ua[1]!, ub[0]!, ub[1]!, uc[0]!, uc[1]!);
    for (let i = 0; i < 3; i++) this.col.push(shade, shade, shade);
  }

  /** Adds every triangle of `g` (indexed or not) transformed by `m`. */
  geometry(g: THREE.BufferGeometry, m: THREE.Matrix4, shade: number): void {
    const p = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    const index = g.getIndex();
    const n = index ? index.count : p.count;
    for (let i = 0; i < n; i += 3) {
      const ia = index ? index.getX(i) : i;
      const ib = index ? index.getX(i + 1) : i + 1;
      const ic = index ? index.getX(i + 2) : i + 2;
      _a.fromBufferAttribute(p, ia).applyMatrix4(m);
      _b.fromBufferAttribute(p, ib).applyMatrix4(m);
      _c.fromBufferAttribute(p, ic).applyMatrix4(m);
      const u = (k: number): number[] => (uv ? [uv.getX(k), uv.getY(k)] : [0, 0]);
      this.tri([_a.x, _a.y, _a.z], [_b.x, _b.y, _b.z], [_c.x, _c.y, _c.z], u(ia), u(ib), u(ic), shade);
    }
  }

  /** An axis-aligned box from (x0, y0, z0) to (x1, y1, z1), optionally tilted about X through its bottom centre. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, shade: number, tilt = 0, cell = Infinity): void {
    // (`cell`: split into pieces no longer than this, so a dent bends the box with the body round it.)
    const n = (d: number): number => Math.max(1, Math.ceil(Math.abs(d) / cell));
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0, n(x1 - x0), n(y1 - y0), n(z1 - z0));
    g.translate(0, (y1 - y0) / 2, 0);
    const m = new THREE.Matrix4().makeTranslation((x0 + x1) / 2, y0, (z0 + z1) / 2).multiply(new THREE.Matrix4().makeRotationX(tilt));
    this.geometry(g, m, shade);
    g.dispose();
  }

  /**
   * A bar along the profile edge p -> q (extended by `extend` at both ends) across x0..x1, `thickness` thick and
   * centred `offset` outward from the edge (outward for a counter-clockwise profile).
   */
  bar(x0: number, x1: number, p: Pt, q: Pt, thickness: number, offset: number, shade: number, extend = 0): void {
    const ds = q[0] - p[0];
    const dt = q[1] - p[1];
    const len = Math.hypot(ds, dt);
    if (len < 1e-6) return;
    const g = new THREE.BoxGeometry(x1 - x0, len + extend * 2, thickness);
    const ns = dt / len;
    const nt = -ds / len;
    const m = new THREE.Matrix4()
      .makeTranslation((x0 + x1) / 2, (p[1] + q[1]) / 2 + nt * offset, (p[0] + q[0]) / 2 + ns * offset)
      .multiply(new THREE.Matrix4().makeRotationX(Math.atan2(ds, dt)));
    this.geometry(g, m, shade);
    g.dispose();
  }

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

function signedArea(pts: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** Splits every edge of the closed polygon so that none is longer than `maxEdge`. */
export function resample(pts: readonly Pt[], maxEdge: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 1e-6) continue;
    const n = Math.max(1, Math.ceil(len / maxEdge - 1e-9));
    for (let k = 0; k < n; k++) out.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]);
  }
  return out;
}

export function pointInPolygon(s: number, t: number, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a[1] > t !== b[1] > t && s < ((b[0] - a[0]) * (t - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function distToPolygon(s: number, t: number, poly: readonly Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const k = l2 > 0 ? Math.max(0, Math.min(1, ((s - a[0]) * dx + (t - a[1]) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(s - a[0] - dx * k, t - a[1] - dy * k));
  }
  return best;
}

/**
 * Interior points on a grid of `spacing` (slightly jittered, so no four are cocircular), inside `outer`, outside every
 * hole and at least 0.4 spacing from every edge.
 */
function steinerPoints(outer: readonly Pt[], holes: readonly (readonly Pt[])[], spacing: number): Pt[] {
  let minS = Infinity;
  let maxS = -Infinity;
  let minT = Infinity;
  let maxT = -Infinity;
  for (const p of outer) {
    minS = Math.min(minS, p[0]);
    maxS = Math.max(maxS, p[0]);
    minT = Math.min(minT, p[1]);
    maxT = Math.max(maxT, p[1]);
  }
  const out: Pt[] = [];
  const clear = spacing * 0.4;
  let k = 0;
  for (let s = minS + spacing / 2; s < maxS; s += spacing) {
    for (let t = minT + spacing / 2; t < maxT; t += spacing) {
      // Deterministic jitter of up to 6% of the spacing.
      k++;
      const js = s + spacing * 0.06 * Math.sin(k * 12.9898);
      const jt = t + spacing * 0.06 * Math.sin(k * 78.233);
      if (!pointInPolygon(js, jt, outer) || distToPolygon(js, jt, outer) < clear) continue;
      if (holes.some((h) => pointInPolygon(js, jt, h) || distToPolygon(js, jt, h) < clear)) continue;
      out.push([js, jt]);
    }
  }
  return out;
}

function orient(a: Pt, b: Pt, c: Pt): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/** Positive when d lies inside the circumcircle of the counter-clockwise triangle abc. */
function inCircle(a: Pt, b: Pt, c: Pt, d: Pt): number {
  const ax = a[0] - d[0];
  const ay = a[1] - d[1];
  const bx = b[0] - d[0];
  const by = b[1] - d[1];
  const cx = c[0] - d[0];
  const cy = c[1] - d[1];
  return (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
}

/**
 * Constrained Delaunay triangulation of a polygon with holes plus interior points, keeping every outline vertex (no
 * T-junctions with the side walls built on the same outline). Earcut triangulates the outline, boundary points it
 * dropped as collinear are put back, then the interior points are inserted one by one with Lawson flips; outline and
 * hole edges never flip. Returns counter-clockwise index triples into [...outer, ...holes, ...inner].
 */
export function triangulateCDT(outer: readonly Pt[], holes: readonly (readonly Pt[])[], inner: readonly Pt[]): Array<[number, number, number]> {
  const pts: Pt[] = [...outer, ...holes.flat(), ...inner];
  const N = pts.length;
  const rings: number[][] = [];
  let base = 0;
  for (const ring of [outer, ...holes]) {
    rings.push(ring.map((_, i) => base + i));
    base += ring.length;
  }
  const constraint = new Set<number>();
  const ekey = (a: number, b: number): number => (a < b ? a * N + b : b * N + a);
  for (const r of rings) for (let i = 0; i < r.length; i++) constraint.add(ekey(r[i]!, r[(i + 1) % r.length]!));

  const tris: Array<[number, number, number]> = [];
  const edges = new Map<number, number>();
  const put = (t: [number, number, number], id = tris.length): void => {
    const [a, b, c] = t;
    tris[id] = t;
    edges.set(a * N + b, id);
    edges.set(b * N + c, id);
    edges.set(c * N + a, id);
  };
  const drop = (id: number): void => {
    const [a, b, c] = tris[id]!;
    for (const k of [a * N + b, b * N + c, c * N + a]) if (edges.get(k) === id) edges.delete(k);
  };
  const ccw = (a: number, b: number, c: number): [number, number, number] => (orient(pts[a]!, pts[b]!, pts[c]!) > 0 ? [a, b, c] : [a, c, b]);

  // Outline triangulation; restore outline vertices earcut skipped on straight runs.
  const faces = THREE.ShapeUtils.triangulateShape(
    outer.map((p) => new THREE.Vector2(p[0], p[1])),
    holes.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1]))),
  );
  const boundary = base;
  /**
   * Outline and hole vertices lying strictly inside the segment u-v, ordered from u: earcut drops vertices on straight
   * runs and next to the bridges it cuts to holes, which would leave T-junctions with the side walls.
   */
  const onSegment = (u: number, v: number): number[] => {
    const a = pts[u]!;
    const b = pts[v]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const out: Array<[number, number]> = [];
    for (let m = 0; m < boundary; m++) {
      if (m === u || m === v) continue;
      const p = pts[m]!;
      const k = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
      if (k <= 1e-9 || k >= 1 - 1e-9) continue;
      if (Math.abs(orient(a, b, p)) > 1e-9 * Math.max(1, l2)) continue;
      out.push([k, m]);
    }
    return out.sort((p, q) => p[0] - q[0]).map((e) => e[1]);
  };
  const queue: Array<[number, number, number]> = faces.map((f) => ccw(f[0]!, f[1]!, f[2]!));
  while (queue.length > 0) {
    const tri = queue.pop()!;
    if (Math.abs(orient(pts[tri[0]]!, pts[tri[1]]!, pts[tri[2]]!)) < 1e-12) continue;
    // Split along an edge that passes through skipped vertices (a fan from the opposite corner); the new triangles
    // are checked again for their other edges.
    let split = false;
    for (let e = 0; e < 3 && !split; e++) {
      const u = tri[e]!;
      const v = tri[(e + 1) % 3]!;
      const w = tri[(e + 2) % 3]!;
      const mids = onSegment(u, v);
      if (mids.length === 0) continue;
      const chain = [u, ...mids, v];
      for (let i = 0; i < chain.length - 1; i++) queue.push(ccw(chain[i]!, chain[i + 1]!, w));
      split = true;
    }
    if (!split) put(tri);
  }

  // Lawson flips: make every non-constraint edge locally Delaunay.
  const stack: Array<[number, number]> = [];
  const legalize = (): void => {
    let guard = 0;
    while (stack.length > 0 && guard++ < 200000) {
      const [a, b] = stack.pop()!;
      if (constraint.has(ekey(a, b))) continue;
      const t1 = edges.get(a * N + b);
      const t2 = edges.get(b * N + a);
      if (t1 === undefined || t2 === undefined) continue;
      const T1 = tris[t1]!;
      const T2 = tris[t2]!;
      const c = T1.find((x) => x !== a && x !== b)!;
      const d = T2.find((x) => x !== a && x !== b)!;
      const pa = pts[a]!;
      const pb = pts[b]!;
      const pc = pts[c]!;
      const pd = pts[d]!;
      // T1 = (a, b, c) and T2 = (b, a, d), both counter-clockwise.
      if (inCircle(pa, pb, pc, pd) <= 1e-12) continue;
      if (orient(pa, pd, pc) <= 1e-12 || orient(pd, pb, pc) <= 1e-12) continue;
      drop(t1);
      drop(t2);
      put([a, d, c], t1);
      put([d, b, c], t2);
      stack.push([a, d], [d, b], [b, c], [c, a]);
    }
  };
  for (let id = 0; id < tris.length; id++) {
    const [a, b, c] = tris[id]!;
    stack.push([a, b], [b, c], [c, a]);
  }
  legalize();

  // Insert the interior points.
  const first = outer.length + holes.reduce((n, h) => n + h.length, 0);
  for (let p = first; p < N; p++) {
    const P = pts[p]!;
    let best = -1;
    let bestMin = -Infinity;
    for (let id = 0; id < tris.length; id++) {
      const [a, b, c] = tris[id]!;
      const A = pts[a]!;
      const B = pts[b]!;
      const C = pts[c]!;
      const area = orient(A, B, C);
      const m = Math.min(orient(A, B, P), orient(B, C, P), orient(C, A, P)) / area;
      if (m > bestMin) {
        bestMin = m;
        best = id;
      }
    }
    if (best < 0 || bestMin < -1e-9) continue;
    const [a, b, c] = tris[best]!;
    drop(best);
    put([a, b, p], best);
    put([b, c, p]);
    put([c, a, p]);
    stack.push([a, b], [b, c], [c, a]);
    legalize();
  }
  return tris;
}

/** Triangulates a polygon (with holes, plus interior points every `spacing`) into counter-clockwise [s, t] triangles. */
function triangulate(outer: readonly Pt[], holes: readonly (readonly Pt[])[], spacing: number): Pt[][] {
  const inner = spacing > 0 ? steinerPoints(outer, holes, spacing) : [];
  const pts: Pt[] = [...outer, ...holes.flat(), ...inner];
  return triangulateCDT(outer, holes, inner).map((t) => t.map((i) => pts[i]!));
}

export interface PrismOptions {
  /** Total width across X; the caps sit at +-width/2. */
  width: number;
  /** Bevel size and thickness: the sides bulge out by this much, the caps keep the profile. */
  bevel: number;
  bevelSegments?: number;
  /** Layers across the inner width (between the bevels). */
  steps?: number;
  /** Extra layer positions across the inner width, e.g. the edges of a window, so faces can be shaded exactly. */
  extraX?: readonly number[];
  /** Longest profile edge after resampling. */
  maxEdge?: number;
  /** Spacing of interior cap vertices (0: outline only). */
  steiner?: number;
  /** Polygons cut out of both caps and filled with `holeShade` (window backings). */
  holes?: readonly (readonly Pt[])[];
  holeShade?: number;
  /**
   * How far in from the caps the hole fills stand (0: in the caps), the hole's edges walled back to them in the fill's
   * shade: a window open on a room behind it.
   */
  holeDepth?: number;
  /** Shade of the side face over profile segment (a -> b) at width position x (default 1). */
  sideShade?: (a: Pt, b: Pt, x: number) => number;
}

/**
 * Adds a bevelled prism: the counter-clockwise profile (s -> world +Z, t -> world +Y) extruded across X, centred.
 * Like THREE.ExtrudeGeometry with bevels, but the profile is resampled, the inner width split into steps and the
 * caps triangulated with interior points, so that every surface has vertices to displace.
 */
export function addPrism(b: GeoBuilder, profile: readonly Pt[], o: PrismOptions): void {
  const maxEdge = o.maxEdge ?? 0.3;
  let base = profile.slice();
  if (signedArea(base) < 0) base = base.reverse();
  const pts = maxEdge > 0 ? resample(base, maxEdge) : base;
  const n = pts.length;
  // Outward offset direction of each point (mitred, like ExtrudeGeometry's bevel vectors).
  const move: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n]!;
    const c = pts[i]!;
    const q = pts[(i + 1) % n]!;
    const l1 = Math.hypot(c[0] - p[0], c[1] - p[1]);
    const l2 = Math.hypot(q[0] - c[0], q[1] - c[1]);
    const n1: Pt = [(c[1] - p[1]) / l1, -(c[0] - p[0]) / l1];
    const n2: Pt = [(q[1] - c[1]) / l2, -(q[0] - c[0]) / l2];
    const d = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    let mx = d > 1e-6 ? (n1[0] + n2[0]) / d : n1[0];
    let my = d > 1e-6 ? (n1[1] + n2[1]) / d : n1[1];
    const l = mx * mx + my * my;
    if (l > 2) {
      const k = Math.sqrt(2 / l);
      mx *= k;
      my *= k;
    }
    move.push([mx, my]);
  }
  const half = o.width / 2;
  const bevel = Math.min(o.bevel, half * 0.45);
  const inner = half - bevel;
  const segs = o.bevelSegments ?? 2;
  const steps = o.steps ?? 4;
  const layers: Array<{ x: number; off: number }> = [];
  for (let k = 0; k < segs; k++) {
    const a = ((k / segs) * Math.PI) / 2;
    layers.push({ x: -(inner + bevel * Math.cos(a)), off: bevel * Math.sin(a) });
  }
  const xs = new Set<number>();
  for (let k = 0; k <= steps; k++) xs.add(-inner + (2 * inner * k) / steps);
  for (const x of o.extraX ?? []) if (Math.abs(x) < inner - 1e-4) xs.add(x);
  const sorted = [...xs].sort((p, q) => p - q);
  const inside: number[] = [];
  for (const x of sorted) if (inside.length === 0 || x - inside[inside.length - 1]! > 1e-4) inside.push(x);
  for (const x of inside) layers.push({ x, off: bevel });
  for (let k = segs - 1; k >= 0; k--) {
    const a = ((k / segs) * Math.PI) / 2;
    layers.push({ x: inner + bevel * Math.cos(a), off: bevel * Math.sin(a) });
  }
  const arc: number[] = [0];
  for (let i = 1; i <= n; i++) arc.push(arc[i - 1]! + Math.hypot(pts[i % n]![0] - pts[i - 1]![0], pts[i % n]![1] - pts[i - 1]![1]));
  const vert = (li: number, i: number): number[] => {
    const L = layers[li]!;
    const p = pts[i % n]!;
    const m = move[i % n]!;
    return [L.x, p[1] + m[1] * L.off, p[0] + m[0] * L.off];
  };
  for (let li = 0; li < layers.length - 1; li++) {
    const x0 = layers[li]!.x;
    const x1 = layers[li + 1]!.x;
    for (let i = 0; i < n; i++) {
      const shade = o.sideShade ? o.sideShade(pts[i]!, pts[(i + 1) % n]!, (x0 + x1) / 2) : 1;
      const A = vert(li, i);
      const B = vert(li, i + 1);
      const C = vert(li + 1, i + 1);
      const D = vert(li + 1, i);
      const uA = [arc[i]!, x0];
      const uB = [arc[i + 1]!, x0];
      const uC = [arc[i + 1]!, x1];
      const uD = [arc[i]!, x1];
      b.tri(A, C, B, uA, uC, uB, shade);
      b.tri(A, D, C, uA, uD, uC, shade);
    }
  }
  // Caps: the left one (-X) faces -X, which counter-clockwise (s, t) triangles do; the right one is mirrored.
  const holes = (o.holes ?? []).map((h) => (maxEdge > 0 ? resample(h, maxEdge) : h.slice()));
  const spacing = o.steiner ?? 0.3;
  const caps = triangulate(pts, holes, spacing);
  const fills = holes.map((h) => triangulate(h, [], spacing));
  const depth = o.holeDepth ?? 0;
  for (const side of [-1, 1]) {
    const put = (tris: Pt[][], shade: number, x: number): void => {
      for (const [p, q, r] of tris) {
        const P = [x, p![1], p![0]];
        const Q = [x, q![1], q![0]];
        const R = [x, r![1], r![0]];
        if (side < 0) b.tri(P, Q, R, p!, q!, r!, shade);
        else b.tri(P, R, Q, p!, r!, q!, shade);
      }
    };
    put(caps, 1, side * half);
    for (const f of fills) put(f, o.holeShade ?? 1, side * (half - depth));
    if (depth <= 0) continue;
    // The reveals: from each edge of the hole in the cap back to the fill, facing into the hole.
    for (const h of holes) {
      const ccw = signedArea(h) > 0;
      for (let i = 0; i < h.length; i++) {
        const p = h[i]!;
        const q = h[(i + 1) % h.length]!;
        const outer = side * half;
        const inner = side * (half - depth);
        const A = [outer, p[1], p[0]];
        const B = [outer, q[1], q[0]];
        const C = [inner, q[1], q[0]];
        const D = [inner, p[1], p[0]];
        // Into the hole is left of p -> q on a counter-clockwise outline (s, t); the side's mirror flips the turn.
        if (ccw !== side > 0) {
          b.tri(A, B, C, [0, 0], [1, 0], [1, 1], o.holeShade ?? 1);
          b.tri(A, C, D, [0, 0], [1, 1], [0, 1], o.holeShade ?? 1);
        } else {
          b.tri(A, C, B, [0, 0], [1, 1], [1, 0], o.holeShade ?? 1);
          b.tri(A, D, C, [0, 0], [0, 1], [1, 1], o.holeShade ?? 1);
        }
      }
    }
  }
}

/** A flat panel: a grid of nu x nv quads from `origin` spanning the world vectors `u` and `v`, facing u x v. */
export function addPanel(b: GeoBuilder, origin: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, nu: number, nv: number, shade: number): void {
  const p = (i: number, j: number): number[] => {
    const x = origin.x + (u.x * i) / nu + (v.x * j) / nv;
    const y = origin.y + (u.y * i) / nu + (v.y * j) / nv;
    const z = origin.z + (u.z * i) / nu + (v.z * j) / nv;
    return [x, y, z];
  };
  const lu = u.length();
  const lv = v.length();
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const A = p(i, j);
      const B = p(i + 1, j);
      const C = p(i + 1, j + 1);
      const D = p(i, j + 1);
      const uA = [(lu * i) / nu, (lv * j) / nv];
      const uB = [(lu * (i + 1)) / nu, (lv * j) / nv];
      const uC = [(lu * (i + 1)) / nu, (lv * (j + 1)) / nv];
      const uD = [(lu * i) / nu, (lv * (j + 1)) / nv];
      b.tri(A, B, C, uA, uB, uC, shade);
      b.tri(A, C, D, uA, uC, uD, shade);
    }
  }
}

/** Highest point of the polygon's outline over s (its top at that length position), or -Infinity outside it. */
export function topAt(poly: readonly Pt[], s: number): number {
  let best = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const c = poly[(i + 1) % poly.length]!;
    const lo = Math.min(a[0], c[0]);
    const hi = Math.max(a[0], c[0]);
    if (s < lo - 1e-9 || s > hi + 1e-9) continue;
    const t = hi - lo < 1e-9 ? Math.max(a[1], c[1]) : a[1] + ((c[1] - a[1]) * (s - a[0])) / (c[0] - a[0]);
    best = Math.max(best, t);
  }
  return best;
}

/** Range of s where the horizontal line at height t crosses the polygon (its first and last crossing). */
export function spanAt(poly: readonly Pt[], t: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const c = poly[(i + 1) % poly.length]!;
    if ((a[1] - t) * (c[1] - t) > 0 || a[1] === c[1]) continue;
    const s = a[0] + ((c[0] - a[0]) * (t - a[1])) / (c[1] - a[1]);
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  }
  return lo <= hi ? [lo, hi] : null;
}

/**
 * How far the body of a sedan (wheel radius 0.34, gains 1) may come down onto a planted wheel as it leans: the arch's
 * clearance over the tyre (about 4 cm once the body's bevel is counted) and 2 cm of the tyre tucking into its well as
 * the springs compress. Other classes travel in proportion to their wheels and how soft P42 makes them (leanRoomFor).
 */
const LEAN_ARCH_ROOM = 0.06;
const LEAN_WHEEL_R = 0.34;

/**
 * How far the body of a `kind` on wheels of radius `wheelR` may come down onto a planted wheel as it leans (m): a stiff
 * sports car on its low-profile tyres a few centimetres, a soft van, pickup or bus on its big wheels about twice a
 * sedan's. Long-travel classes so keep the extra lean P42 gives them (rollGain, pitchGain) in hard braking and
 * cornering instead of all meeting one limit, and no tyre comes up through the bodywork (or an arch's lip) over it.
 */
export function leanRoomFor(kind: VehicleKind, wheelR: number): number {
  const s = VEHICLE_SPECS[kind];
  return LEAN_ARCH_ROOM * (wheelR / LEAN_WHEEL_R) * Math.max(s.pitchGain, s.rollGain);
}

/**
 * What a lamp lens drawn in a car's fittings is (its vertices' `lamp` attribute: id, then across from its inner edge
 * to its outer one and up it, 0..1). 0 is no lamp.
 */
export const LAMP_ID = { headLeft: 1, headRight: 2, tailLeft: 3, tailRight: 4, reverse: 5, sideLeft: 6, sideRight: 7 } as const;
export const LAMP_IDS = 8;

export interface DentLike {
  lx: number;
  ly: number;
  lz: number;
  nx: number;
  nz: number;
  depth: number;
}

/** How far behind the box face the skin may curve away (a bowed nose) and still take the whole push (m). */
export const DENT_SLACK = 0.15;
/** Reach of a dent: no vertex further than this from its centre moves. */
export function dentRadius(d: DentLike): number {
  return 0.6 + d.depth + DENT_SLACK;
}

/**
 * How sheet metal takes a blow. A knock bows it in softly. From a depth of 10 cm (fully at 20 cm: `fold`) it is beaten in:
 * a hollow of uneven outline with steep walls and a raised lip, crossed by a few long curved creases that stand out of it,
 * and before a car's end the lid rises in one fold across it. It goes in by `amount`, 0.6 of the depth the simulation gives,
 * more and over a broader hollow for the hardest (from 20 cm, fully at 30: `wide`).
 * The paint's shader works the same function out at every pixel (carDents.ts), so its creases are as sharp as the metal's
 * whatever the mesh; a change here is one there.
 */
export const DENT = {
  amount: 0.6, more: 0.25, wobble: 1.1, wobbleK: 2.6, wall0: 0.2, wall1: 0.55, wall2: 0.17, bowl: 0.4, lip: 0.16, lipAt: 0.68, lipWide: 0.24,
  crease: 0.034, creaseUp: 0.05, creaseK: 7.5, creaseL: 2.3, round: 0.003, lift: 0.55, liftAt: 0.42, liftWide: 0.36,
} as const;

/** A dent as the skin is bent by it. */
export interface Blow {
  x: number;
  y: number;
  z: number;
  /** The way it pushes (0, -1, 0 for a roof), and the direction across that lies in the panel; the other is up (or z on a roof). */
  ix: number;
  iy: number;
  iz: number;
  r: number;
  amount: number;
  fold: number;
  wide: number;
  /** How high the lid's fold rises (0 but at a car's ends). */
  lift: number;
  /** The creases' run in the panel (cosine and sine), and the dent's own noise. */
  runX: number;
  runY: number;
  seed: number;
  /** A folded blow's (Medium and Low): its turn, and its sides' directions in the panel, FOLD_SIDES pairs (across, up). */
  turn?: number;
  sides?: Float32Array;
}

export function blowOf(d: DentLike): Blow {
  const roof = d.nx === 0 && d.nz === 0;
  const fold = Math.min(1, Math.max(0, (d.depth - 0.1) / 0.1));
  const wide = Math.min(1, Math.max(0, (d.depth - 0.2) / 0.1));
  // (To the centimetre, as dents cross to the other players.)
  const seed = (Math.round(d.lx * 100) * 7 + Math.round(d.lz * 100) * 13 + Math.round(d.ly * 100) * 29) & 1023;
  const turn = 0.5 + (seed % 17) * 0.13;
  return {
    x: d.lx, y: d.ly, z: d.lz, ix: d.nx, iy: roof ? -1 : 0, iz: d.nz, r: 0.6 + d.depth, amount: d.depth * (roof ? 1 : DENT.amount + DENT.more * wide), fold, wide,
    lift: Math.abs(d.nz) > 0.7 ? DENT.lift * d.depth * fold : 0, runX: Math.cos(turn), runY: Math.sin(turn), seed,
  };
}

function lattice(i: number, j: number, seed: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 0xffff) / 65535;
}
/** Smooth noise 0..1 on a unit lattice. */
function noise(x: number, y: number, seed: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  let u = x - i;
  let v = y - j;
  u *= u * (3 - 2 * u);
  v *= v * (3 - 2 * v);
  const a = lattice(i, j, seed);
  const c = lattice(i, j + 1, seed);
  return (a + (lattice(i + 1, j, seed) - a) * u) * (1 - v) + (c + (lattice(i + 1, j + 1, seed) - c) * u) * v;
}
function ease(k: number): number {
  return k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
}

let movedX = 0;
let movedY = 0;
let movedZ = 0;
/** How far `blows` move the point (x, y, z), into movedX, Y, Z; returns whether any reaches it. */
function move(x: number, y: number, z: number, blows: readonly Blow[]): boolean {
  if (blows.length > 0 && blows[0]!.sides) return moveFolded(x, y, z, blows);
  movedX = movedY = movedZ = 0;
  let any = false;
  for (let j = 0; j < blows.length; j++) {
    const b = blows[j]!;
    const dx = x - b.x;
    const dy = y - b.y;
    const dz = z - b.z;
    const along = dx * b.ix + dy * b.iy + dz * b.iz;
    const deep = along > DENT_SLACK ? along - DENT_SLACK : 0;
    const roof = b.iy !== 0;
    const across = roof ? dx : dx * b.iz - dz * b.ix;
    const up = roof ? dz : dy;
    const far = Math.sqrt(across * across + up * up + deep * deep) / b.r;
    if (far < 1) {
      // The hollow: round for a knock, its outline uneven for a blow.
      const at = far * (1 + DENT.wobble * b.fold * (1 - far) * (noise(across * DENT.wobbleK, (up + deep) * DENT.wobbleK, b.seed) - 0.5));
      const k = 1 - at;
      const wall = 1 - ease((at - DENT.wall0 - DENT.wall2 * b.wide) / (DENT.wall1 - DENT.wall0));
      const lip = ease(1 - Math.abs(at - DENT.lipAt) / DENT.lipWide);
      let push = b.amount * (k * k * (1 - b.fold * (1 - DENT.bowl)) + b.fold * ((1 - DENT.bowl) * wall - DENT.lip * lip));
      if (b.fold > 0) {
        // Creases: where stretched noise crosses its middle, sharp and curved.
        const p = across * b.runX + (up + deep) * b.runY;
        const q = (up + deep) * b.runX - across * b.runY;
        const n = 2 * noise(p * DENT.creaseL + 20, q * DENT.creaseK + 20, b.seed + 7) - 1;
        const c = b.fold * ease((k - 0.06) * 1.7) * (1 - 2 * Math.sqrt(n * n + DENT.round));
        push -= DENT.crease * c;
        movedY += DENT.creaseUp * c * Math.min(1, Math.max(0, along) / 0.2);
      }
      movedX += b.ix * push;
      movedY += b.iy * push;
      movedZ += b.iz * push;
      any = true;
    }
    // (The lid lies just over the blow: a van's nose rises further up, and stays.)
    if (b.lift > 0 && dy > -0.05 && dy < 0.6) {
      const ridge = ease(1 - Math.sqrt((along - DENT.liftAt) ** 2 + 0.0016) / DENT.liftWide);
      const wide = ease(1 - Math.abs(across) / (0.9 * b.r));
      if (ridge > 0 && wide > 0) {
        movedY += b.lift * ridge * wide * ease((dy + 0.05) / 0.15) * ease((0.6 - dy) / 0.25);
        any = true;
      }
    }
  }
  return any;
}

// ---- The dents of Medium and Low

/**
 * How a panel takes a blow on Medium and Low, whose paint has no time for the beaten metal's noise at every pixel: it is
 * pushed in as flat facets that meet in creases (a pyramid with its point beaten flat, its FOLD_SIDES sides turned by where it
 * was hit), folds along creases across the push from a depth of 10 cm on, and before a car's end the lid rises in one fold.
 * The paint's shader works the same function out (carDents.ts FOLDED); a change here is one there.
 */
export const FOLD_SIDES = 6;
/** Keeps the pyramid's corners within the reach (1 / cos of half the widest angle between two sides). */
export const FOLD_CORNER = 1.34;
export const FOLD = { rim: 0.15, flat: 1.3, round: 0.01, foldIn: 0.3, foldUp: 0.35, foldK: 11, foldLean: 2.5, ridgeK: 12, ridgeSkew: 3, lift: 0.55, liftAt: 0.42, liftWide: 0.36 } as const;

/** The dent as Medium and Low show it. */
export function foldedBlowOf(d: DentLike): Blow {
  const roof = d.nx === 0 && d.nz === 0;
  const fold = roof ? 0 : Math.min(1, Math.max(0, (d.depth - 0.1) / 0.17));
  const turn = Math.abs(d.lx * 37.7 + d.lz * 91.3 + d.ly * 13.1) % 6.28;
  const sides = new Float32Array(FOLD_SIDES * 2);
  for (let i = 0; i < FOLD_SIDES; i++) {
    const a = turn + (i * Math.PI * 2) / FOLD_SIDES + 0.2 * Math.sin(5 * turn + i * 2.4);
    sides[i * 2] = Math.cos(a);
    sides[i * 2 + 1] = Math.sin(a);
  }
  return {
    x: d.lx, y: d.ly, z: d.lz, ix: d.nx, iy: roof ? -1 : 0, iz: d.nz, r: 0.6 + d.depth, amount: roof ? d.depth : d.depth * (0.35 + 0.25 * fold), fold, wide: 0,
    lift: Math.abs(d.nz) > 0.7 ? FOLD.lift * d.depth * fold : 0, runX: 0, runY: 0, seed: 0, turn, sides,
  };
}

/** `dents` as High shows them (`beaten`) or as Medium and Low do. */
export function blowsOf(dents: readonly DentLike[], beaten: boolean): Blow[] {
  return dents.map(beaten ? blowOf : foldedBlowOf);
}

/** A row of folds as a height 0..1, its creases rounded so that a normal turns through them. */
function foldRow(sin: number): number {
  return Math.sqrt(sin * sin + 0.02);
}
/** 0 up to 0, then rising to 1 at 1, starting softly. */
function foldRise(k: number): number {
  return k <= 0 ? 0 : (k * k * (1 + FOLD.rim)) / (k + FOLD.rim);
}

/** As move, for folded blows. */
function moveFolded(x: number, y: number, z: number, blows: readonly Blow[]): boolean {
  movedX = movedY = movedZ = 0;
  let any = false;
  for (let j = 0; j < blows.length; j++) {
    const b = blows[j]!;
    const dx = x - b.x;
    const dy = y - b.y;
    const dz = z - b.z;
    const along = dx * b.ix + dy * b.iy + dz * b.iz;
    const deep = along > DENT_SLACK ? along - DENT_SLACK : 0;
    if (deep >= b.r || dx * dx + dy * dy + dz * dz >= 2.6 * b.r * b.r) continue;
    const roof = b.iy !== 0;
    const across = roof ? dx : dx * b.iz - dz * b.ix;
    const up = roof ? dz : dy;
    let side = 0;
    for (let i = 0; i < FOLD_SIDES; i++) {
      const s = across * b.sides![i * 2]! + up * b.sides![i * 2 + 1]!;
      if (s > side) side = s;
    }
    const k = 1 - Math.hypot(side * FOLD_CORNER, deep) / b.r;
    if (k > 0) {
      const t = foldRise(k) * FOLD.flat;
      const w = b.amount * 0.5 * (t + 1 - Math.sqrt((t - 1) * (t - 1) + FOLD.round));
      let push = w - b.amount * 0.5 * (1 - Math.sqrt(1 + FOLD.round));
      if (b.fold > 0) {
        push += w * b.fold * FOLD.foldIn * (foldRow(Math.cos(FOLD.foldK * across + FOLD.foldLean * up + b.turn!)) - 0.5);
        movedY += w * b.fold * FOLD.foldUp * foldRow(Math.sin(FOLD.ridgeK * along + FOLD.ridgeSkew * across));
      }
      movedX += b.ix * push;
      movedY += b.iy * push;
      movedZ += b.iz * push;
      any = true;
    }
    // (The lid lies just over the blow: a van's nose rises further up, and stays.)
    if (b.lift > 0 && dy > -0.05 && dy < 0.6) {
      const ridge = foldRise(1 - Math.sqrt((along - FOLD.liftAt) ** 2 + 0.0016) / FOLD.liftWide);
      const wide = foldRise(1 - Math.abs(across) / (0.9 * b.r));
      if (ridge > 0 && wide > 0) {
        const top = Math.min(1, (dy + 0.05) / 0.15, (0.6 - dy) / 0.25);
        movedY += b.lift * ridge * wide * top * top * (3 - 2 * top);
        any = true;
      }
    }
  }
  return any;
}

function displacePoint(x: number, y: number, z: number, blows: readonly Blow[], out: Float32Array, o: number): void {
  move(x, y, z, blows);
  out[o] = x + movedX;
  out[o + 1] = y + movedY;
  out[o + 2] = z + movedZ;
}

/** Writes `src` positions displaced by `dents` into `dst` (see blowOf: along each dent's inward normal, straight down for a roof dent, whose normal is zero). */
export function displace(src: ArrayLike<number>, dst: Float32Array, dents: readonly DentLike[], beaten: boolean): void {
  const blows = blowsOf(dents, beaten);
  for (let i = 0; i < src.length; i += 3) displacePoint(src[i]!, src[i + 1]!, src[i + 2]!, blows, dst, i);
}

/**
 * Writes the normal (nx, ny, nz) of the undented surface at (x, y, z) into out[o..o+2] turned as `blows` bend the
 * surface there: across where two short steps on the undented surface end up. It fades to nothing where the dent's reach
 * ends, so a dent meets the untouched shading at its edge, and corners that shared a normal still do.
 */
function bendNormal(x: number, y: number, z: number, nx: number, ny: number, nz: number, blows: readonly Blow[], out: Float32Array, o: number): void {
  let l = Math.hypot(nx, ny, nz);
  if (!(l > 1e-6)) {
    out[o] = 0;
    out[o + 1] = 1;
    out[o + 2] = 0;
    return;
  }
  nx /= l;
  ny /= l;
  nz /= l;
  // Two directions in the surface, a x b = n.
  let ax = nz;
  let ay = 0;
  let az = -nx;
  if (Math.abs(ny) > 0.9) {
    ax = 0;
    ay = -nz;
    az = ny;
  }
  l = Math.hypot(ax, ay, az);
  ax /= l;
  ay /= l;
  az /= l;
  const bx = ny * az - nz * ay;
  const by = nz * ax - nx * az;
  const bz = nx * ay - ny * ax;
  const h = 1e-3;
  move(x + ax * h, y + ay * h, z + az * h, blows);
  let [ux, uy, uz] = [movedX, movedY, movedZ];
  move(x - ax * h, y - ay * h, z - az * h, blows);
  ux = (ux - movedX) / (2 * h) + ax;
  uy = (uy - movedY) / (2 * h) + ay;
  uz = (uz - movedZ) / (2 * h) + az;
  move(x + bx * h, y + by * h, z + bz * h, blows);
  let [vx, vy, vz] = [movedX, movedY, movedZ];
  move(x - bx * h, y - by * h, z - bz * h, blows);
  vx = (vx - movedX) / (2 * h) + bx;
  vy = (vy - movedY) / (2 * h) + by;
  vz = (vz - movedZ) / (2 * h) + bz;
  const mx = uy * vz - uz * vy;
  const my = uz * vx - ux * vz;
  const mz = ux * vy - uy * vx;
  l = Math.hypot(mx, my, mz);
  // A normal bent to nothing (or past a float's range) keeps the undented one: a zero or NaN normal shades NaN, and
  // on High the bloom spreads that one pixel over a rectangle of the frame.
  const ok = l > 1e-6 && Number.isFinite(l);
  out[o] = ok ? mx / l : nx;
  out[o + 1] = ok ? my / l : ny;
  out[o + 2] = ok ? mz / l : nz;
}

/** Writes the normals `srcNormal` (of the points `src`) turned as `dents` bend them into `dst` (see bendNormal). */
export function bendNormals(src: ArrayLike<number>, srcNormal: ArrayLike<number>, dst: Float32Array, dents: readonly DentLike[], beaten: boolean): void {
  const blows = blowsOf(dents, beaten);
  for (let i = 0; i < src.length; i += 3) bendNormal(src[i]!, src[i + 1]!, src[i + 2]!, srcNormal[i]!, srcNormal[i + 1]!, srcNormal[i + 2]!, blows, dst, i);
}

/** Cells of the triangle grid (m). */
const CELL = 0.5;

/** Triangles of a non-indexed geometry bucketed by the grid cells their bounds overlap. */
interface TriangleGrid {
  cells: Map<number, number[]>;
  count: number;
}

const grids = new WeakMap<THREE.BufferGeometry, TriangleGrid>();

// The same corner occurs in several triangles of a non-indexed body. Remember a recent corner
// per slot for this update so the position and four probes used to bend the normal can serve adjoining faces.
const bentAt = new Int32Array(2048);

function cornerSlot(x: number, y: number, z: number): number {
  return ((x * 54061) ^ (y * 73829) ^ (z * 38069)) & (bentAt.length - 1);
}

function previousCorner(src: ArrayLike<number>, i: number): number {
  const x = src[i]!, y = src[i + 1]!, z = src[i + 2]!;
  const j = bentAt[cornerSlot(x, y, z)]!;
  return j >= 0 && src[j] === x && src[j + 1] === y && src[j + 2] === z ? j : -1;
}

const cellKey = (i: number, j: number, k: number): number => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);

function triangleGrid(g: THREE.BufferGeometry): TriangleGrid {
  let grid = grids.get(g);
  if (grid) return grid;
  const p = g.getAttribute('position').array as ArrayLike<number>;
  const count = p.length / 9;
  const cells = new Map<number, number[]>();
  for (let t = 0; t < count; t++) {
    let x0 = Infinity;
    let y0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let z1 = -Infinity;
    for (let v = 0; v < 3; v++) {
      const o = t * 9 + v * 3;
      x0 = Math.min(x0, p[o]!);
      x1 = Math.max(x1, p[o]!);
      y0 = Math.min(y0, p[o + 1]!);
      y1 = Math.max(y1, p[o + 1]!);
      z0 = Math.min(z0, p[o + 2]!);
      z1 = Math.max(z1, p[o + 2]!);
    }
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
      for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) {
        for (let k = Math.floor(z0 / CELL); k <= Math.floor(z1 / CELL); k++) {
          const key = cellKey(i, j, k);
          let list = cells.get(key);
          if (!list) cells.set(key, (list = []));
          list.push(t);
        }
      }
    }
  }
  grid = { cells, count };
  grids.set(g, grid);
  return grid;
}

/**
 * A per-view copy of a shared, flat-shaded (non-indexed) geometry that dents bend: its own positions (and normals,
 * unless `normals` is false: a shadow caster draws only depth), every other attribute shared with the source. A change
 * re-evaluates only the triangles within reach of the dents that changed since the last update (a grid finds them) and
 * turns their normals with the bend (bendNormal), instead of displacing every vertex against every dent and recomputing
 * every normal: a crash costs about a third to a sixth of what a full rebuild did (2-4 ms per change).
 *
 * The changed attributes are then uploaded whole, not in stretches. Chrome's WebGL on Vulkan (ANGLE) turns a partial
 * update of a buffer the GPU may still be reading into a copy outside the render pass, and a crash-heavy frame (a
 * chase, a blast that dents a row of cars) made dozens of them: past 15 in one render pass ANGLE splits it and warns
 * "Running out of reserved outsideRenderPass queueSerial". A whole upload lets it swap in a fresh buffer instead.
 */
export class DentedGeometry {
  readonly geometry: THREE.BufferGeometry;
  private readonly src: ArrayLike<number>;
  private readonly srcNormal: ArrayLike<number>;
  private readonly bendsNormals: boolean;
  private readonly grid: TriangleGrid;
  private readonly bounds: THREE.Box3;
  /** The dents shown, as of the last update. */
  private shown: DentLike[] = [];
  private beaten = true;
  /** Per-triangle stamp of the last pass that queued it. */
  private readonly stamp: Uint32Array;
  private pass = 0;
  private readonly queue: number[] = [];
  /** Triangles re-evaluated by the last update (the work a change cost). */
  touched = 0;

  constructor(readonly source: THREE.BufferGeometry, normals = true, rest = false) {
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(source.attributes)) {
      if (name === 'position' || (name === 'normal' && normals)) g.setAttribute(name, (a as THREE.BufferAttribute).clone());
      else g.setAttribute(name, a);
    }
    g.setIndex(source.index);
    g.boundingBox = source.boundingBox?.clone() ?? null;
    g.boundingSphere = source.boundingSphere?.clone() ?? null;
    g.userData.linerStart = source.userData.linerStart;
    // (Where each corner was: the paint's shader bends the skin from there, at every pixel. Shared, no copy.)
    if (rest) {
      g.setAttribute('aRest', source.getAttribute('position'));
      g.setAttribute('aRestNormal', source.getAttribute('normal'));
    }
    this.geometry = g;
    this.bendsNormals = normals;
    this.src = source.getAttribute('position').array as ArrayLike<number>;
    this.srcNormal = source.getAttribute('normal').array as ArrayLike<number>;
    this.grid = triangleGrid(source);
    if (!source.boundingBox) source.computeBoundingBox();
    this.bounds = source.boundingBox!.clone();
    this.stamp = new Uint32Array(this.grid.count);
  }

  /** Shows `dents`; returns whether any vertex may have moved. */
  update(dents: readonly DentLike[], beaten: boolean): boolean {
    const changed: DentLike[] = [];
    const n = Math.max(dents.length, this.shown.length);
    for (let i = 0; i < n; i++) {
      const a = this.shown[i];
      const b = dents[i];
      if (a && b && a.lx === b.lx && a.ly === b.ly && a.lz === b.lz && a.nx === b.nx && a.nz === b.nz && a.depth === b.depth && beaten === this.beaten) continue;
      if (a) changed.push(a);
      if (b) changed.push(b);
    }
    this.beaten = beaten;
    this.shown = dents.map((d) => ({ lx: d.lx, ly: d.ly, lz: d.lz, nx: d.nx, nz: d.nz, depth: d.depth }));
    this.touched = 0;
    if (changed.length === 0) return false;
    // Triangles within reach of a changed dent, before or after the change.
    this.pass = (this.pass + 1) >>> 0 || 1;
    const q = this.queue;
    q.length = 0;
    for (const d of changed) {
      const r = dentRadius(d);
      const b = this.bounds;
      if (d.lx + r < b.min.x || d.lx - r > b.max.x || d.ly + r < b.min.y || d.ly - r > b.max.y || d.lz + r < b.min.z || d.lz - r > b.max.z) continue;
      for (let i = Math.floor((d.lx - r) / CELL); i <= Math.floor((d.lx + r) / CELL); i++) {
        for (let j = Math.floor((d.ly - r) / CELL); j <= Math.floor((d.ly + r) / CELL); j++) {
          for (let k = Math.floor((d.lz - r) / CELL); k <= Math.floor((d.lz + r) / CELL); k++) {
            const list = this.grid.cells.get(cellKey(i, j, k));
            if (!list) continue;
            for (const t of list) {
              if (this.stamp[t] === this.pass) continue;
              this.stamp[t] = this.pass;
              q.push(t);
            }
          }
        }
      }
    }
    if (q.length === 0) return false;
    this.touched = q.length;
    const posAttr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const nAttr = this.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    const nor = nAttr.array as Float32Array;
    const src = this.src;
    const sn = this.srcNormal;
    const live = blowsOf(this.shown, beaten);
    bentAt.fill(-1);
    for (const t of q) {
      const o = t * 9;
      let moved = false;
      for (let i = o; i < o + 9; i += 3) {
        const j = previousCorner(src, i);
        if (j >= 0) {
          pos[i] = pos[j]!;
          pos[i + 1] = pos[j + 1]!;
          pos[i + 2] = pos[j + 2]!;
        } else displacePoint(src[i]!, src[i + 1]!, src[i + 2]!, live, pos, i);
        if (pos[i] !== src[i] || pos[i + 1] !== src[i + 1] || pos[i + 2] !== src[i + 2]) moved = true;
      }
      if (!this.bendsNormals) continue;
      if (!moved) {
        for (let v = 0; v < 9; v++) nor[o + v] = sn[o + v]!;
        continue;
      }
      for (let i = o; i < o + 9; i += 3) {
        const j = previousCorner(src, i);
        // A hard edge has two normals at the same point.
        if (j >= 0 && sn[j] === sn[i] && sn[j + 1] === sn[i + 1] && sn[j + 2] === sn[i + 2]) {
          nor[i] = nor[j]!;
          nor[i + 1] = nor[j + 1]!;
          nor[i + 2] = nor[j + 2]!;
        } else {
          const x = src[i]!, y = src[i + 1]!, z = src[i + 2]!;
          bentAt[cornerSlot(x, y, z)] = i;
          bendNormal(x, y, z, sn[i]!, sn[i + 1]!, sn[i + 2]!, live, nor, i);
        }
      }
    }
    // Uploaded whole (see the class comment).
    posAttr.needsUpdate = true;
    if (this.bendsNormals) nAttr.needsUpdate = true;
    return true;
  }

  /**
   * Frees the copy's own buffers. The shared attributes are detached first: three deletes the buffers of every
   * attribute a disposed geometry holds, and the source still draws with them.
   */
  dispose(): void {
    const g = this.geometry;
    const shared = new Set<unknown>(Object.values(this.source.attributes));
    for (const [name, a] of Object.entries(g.attributes)) if (shared.has(a)) g.deleteAttribute(name);
    g.setIndex(null);
    g.dispose();
  }
}

/**
 * A per-view copy of a shared, indexed, positions-only geometry (a car's shadow body) that dents bend: its own
 * positions, its index shared. A change moves only the points within reach of the dents that changed (a grid finds
 * them), each once, among the first `source.userData.dentable` (the rest never dent). Uploaded whole, as DentedGeometry.
 */
export class DentedPoints {
  readonly geometry: THREE.BufferGeometry;
  private readonly src: ArrayLike<number>;
  private readonly cells = new Map<number, number[]>();
  private readonly bounds: THREE.Box3;
  private shown: DentLike[] = [];
  private beaten = true;
  private readonly stamp: Uint32Array;
  private pass = 0;
  /** Points moved by the last update. */
  touched = 0;

  constructor(readonly source: THREE.BufferGeometry) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', (source.getAttribute('position') as THREE.BufferAttribute).clone());
    g.setIndex(source.index);
    g.boundingBox = source.boundingBox?.clone() ?? null;
    g.boundingSphere = source.boundingSphere?.clone() ?? null;
    this.geometry = g;
    this.src = source.getAttribute('position').array as ArrayLike<number>;
    const n = Math.min((source.userData.dentable as number | undefined) ?? Infinity, this.src.length / 3);
    for (let i = 0; i < n; i++) {
      const k = cellKey(Math.floor(this.src[i * 3]! / CELL), Math.floor(this.src[i * 3 + 1]! / CELL), Math.floor(this.src[i * 3 + 2]! / CELL));
      const list = this.cells.get(k);
      if (list) list.push(i);
      else this.cells.set(k, [i]);
    }
    if (!source.boundingBox) source.computeBoundingBox();
    this.bounds = source.boundingBox!.clone();
    this.stamp = new Uint32Array(n);
  }

  /** Shows `dents`; returns whether any point may have moved. */
  update(dents: readonly DentLike[], beaten: boolean): boolean {
    const changed: DentLike[] = [];
    const n = Math.max(dents.length, this.shown.length);
    for (let i = 0; i < n; i++) {
      const a = this.shown[i];
      const b = dents[i];
      if (a && b && a.lx === b.lx && a.ly === b.ly && a.lz === b.lz && a.nx === b.nx && a.nz === b.nz && a.depth === b.depth && beaten === this.beaten) continue;
      if (a) changed.push(a);
      if (b) changed.push(b);
    }
    this.beaten = beaten;
    this.shown = dents.map((d) => ({ lx: d.lx, ly: d.ly, lz: d.lz, nx: d.nx, nz: d.nz, depth: d.depth }));
    const blows = blowsOf(this.shown, beaten);
    this.touched = 0;
    if (changed.length === 0) return false;
    this.pass = (this.pass + 1) >>> 0 || 1;
    const attr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const pos = attr.array as Float32Array;
    const src = this.src;
    for (const d of changed) {
      const r = dentRadius(d);
      const b = this.bounds;
      if (d.lx + r < b.min.x || d.lx - r > b.max.x || d.ly + r < b.min.y || d.ly - r > b.max.y || d.lz + r < b.min.z || d.lz - r > b.max.z) continue;
      for (let i = Math.floor((d.lx - r) / CELL); i <= Math.floor((d.lx + r) / CELL); i++) {
        for (let j = Math.floor((d.ly - r) / CELL); j <= Math.floor((d.ly + r) / CELL); j++) {
          for (let k = Math.floor((d.lz - r) / CELL); k <= Math.floor((d.lz + r) / CELL); k++) {
            for (const v of this.cells.get(cellKey(i, j, k)) ?? []) {
              if (this.stamp[v] === this.pass) continue;
              this.stamp[v] = this.pass;
              displacePoint(src[v * 3]!, src[v * 3 + 1]!, src[v * 3 + 2]!, blows, pos, v * 3);
              this.touched++;
            }
          }
        }
      }
    }
    attr.needsUpdate = true;
    return this.touched > 0;
  }

  /** Frees the copy's own positions (the index stays with the source, which still draws with it). */
  dispose(): void {
    this.geometry.setIndex(null);
    this.geometry.dispose();
  }
}
