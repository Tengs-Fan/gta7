// Roads: asphalt, gutters, ironwork, lane markings, crosswalks, and tyre marks at the junctions.

import * as THREE from 'three';
import { CROSSWALK_W, CURB_H, KERB_LANE_W, SIDEWALK_W } from '../../world/constants';
import { hashInts, type CityLayout } from '../../world/layout';
import { laneDX, laneDZ, laneOffset, laneW, laneX, laneZ, type RoadNetwork } from '../../world/roads';
import { KERB_PLACE, kerbParking, type KerbRun } from '../../world/kerbParking';
import { streetcarLine, trackNear } from '../../world/streetcar';
import type { Street } from '../../world/streets';
import { GeoBuilder, type RGB } from '../geo';
import { manhole } from '../cityArchitecture';
import { tyreMarkTexture } from '../textures';
import { Flats } from './flats';
import { tactilePads } from './ground';
import { KERBSTONE_W, vergesOf } from './verges';
import type { CityView } from './index';
import { boxW, PAINT_LANE, PAINT_STOP, PAINT_ZEBRA, roadW } from './groundDetail';
import { acrossSign, armAt, blockRound, junctionPad, kerbOf, streetArms, streetAt, streetCurve, streetFrom, streetTo, type P, type PadPoint } from './shapes';
import { outerKerbs } from './shoreLand';

/** Manhole cover radius as drawn (cityArchitecture.manhole). */
export const MANHOLE_R = 0.48;
/** About one service cover per this many metres of each road segment (at least one per segment). */
const MANHOLE_SPACING = 40;
/** Junctions with a signal get skid marks unless their hash says otherwise (about this share skipped). */
const TYRE_MARK_SKIP = 0.25;
/** Tyre-mark strips: width (m), height above the asphalt (under the paint), and darkest opacity. */
export const TYRE_MARK_W = 0.22;
const TYRE_MARK_Y = 0.006;

const hash = (...xs: number[]): number => hashInts(...xs) >>> 0;

export interface Manhole {
  x: number;
  z: number;
  segment: number;
}

export interface TyreMark {
  node: number;
  /** The strip's centreline points (x, z), each at least TYRE_MARK_W / 2 inside the asphalt. */
  points: Array<{ x: number; z: number }>;
}

/** A storm drain's grate (cityArchitecture.stormDrain): half its length along the kerb and half its depth across. */
export const DRAIN_HALF_LONG = 0.48;
export const DRAIN_HALF_SHORT = 0.19;

/**
 * The storm drains of a street: against both kerbs, 1.5 m past the end of each crosswalk band (clear of the zebra and
 * the stop line), where the gutter takes the water running down to the junction; `dir` is the way the kerb runs.
 */
export function drainsOf(st: Street): Array<P & { dir: P }> {
  const c = streetCurve(st);
  const out: Array<P & { dir: P }> = [];
  for (const side of [-1, 1]) {
    for (const s of [streetFrom(st) + CROSSWALK_W + 1.5, streetTo(st) - CROSSWALK_W - 1.5]) out.push({ ...streetAt(st, s, side * (st.width / 2 - 0.22)), dir: c.dir(s) });
  }
  return out;
}

/** Where along a street (from its first crosswalk band to its last) and in which lane the covers go. */
export function manholesOf(st: Street, kerbside = false): Manhole[] {
  const a0 = streetFrom(st) + CROSSWALK_W;
  const a1 = streetTo(st) - CROSSWALK_W;
  const len = a1 - a0;
  if (len < 8) return [];
  const count = Math.max(1, Math.round(len / MANHOLE_SPACING));
  const out: Manhole[] = [];
  for (let k = 0; k < count; k++) {
    const h = hash(st.a, st.b, k + 7);
    // Spread evenly with a deterministic jitter, clear of the stop lines and drains at the ends.
    const t = (k + 0.5) / count + (((h % 1000) / 1000) - 0.5) * (0.5 / count);
    const s = Math.min(a1 - 3, Math.max(a0 + 3, a0 + t * len));
    const lane = st.line.lanes === 2 ? ((h >> 10) & 1) : 0;
    const side = (h >> 11) & 1 ? 1 : -1;
    out.push({ ...streetAt(st, s, side * laneW(st.line, kerbside) * (lane + 0.5)), segment: st.id });
  }
  return out;
}

/**
 * Skid marks at a junction: braking marks in the wheel tracks of some incoming lanes, ending at the stop line, and on
 * some junctions an arc of a hard turn inside the junction box. All lie on asphalt clear of the crosswalk stripes
 * and the lane paint.
 */
export function tyreMarksOf(layout: CityLayout, roads: RoadNetwork, nodeId: number): TyreMark[] {
  const n = roads.nodes[nodeId]!;
  const arms = streetArms(layout)[nodeId];
  if (!n.signal || !arms) return [];
  const h0 = hash(nodeId, 9137);
  if ((h0 % 1000) / 1000 < TYRE_MARK_SKIP) return [];
  const out: TyreMark[] = [];
  arms.forEach((arm, d) => {
    if (!arm) return;
    const h = hash(nodeId, d, 433);
    if (h % 3 === 0) return;
    // The lanes that arrive along an arm are on the half its stop line covers (see buildRoads).
    const lane = arm.street.line.lanes === 2 ? (h >> 8) & 1 : 0;
    const centre = inHalf(d) * laneW(arm.street.line, layout.plan.kerbside) * (lane + 0.5);
    const stop = arm.trim + CROSSWALK_W + 0.9;
    const length = 5 + ((h >>> 4) % 9);
    const wobble = (((h >>> 12) % 100) / 100 - 0.5) * 0.5;
    for (const track of [-0.8, 0.8]) {
      out.push({ node: nodeId, points: Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        return armAt(arm, stop + t * length, centre + track + wobble * t * t);
      }) });
    }
  });
  // A hard turn's arc inside the junction box, on about half of the marked junctions.
  if ((h0 >> 6) & 1) {
    const [hx, hz] = junctionHalf(arms);
    const least = Math.min(hx, hz);
    const r = least - 1.6;
    if (r > 1.5) {
      const a0 = (((h0 >>> 8) % 4) * Math.PI) / 2 + 0.3;
      const span = 1.1 + ((h0 >>> 10) % 5) * 0.15;
      for (const dr of [-0.75, 0.75]) {
        const rr = (r + dr * 0.5) * 0.999;
        const points: P[] = [];
        for (let i = 0; i <= 10; i++) {
          const a = a0 + (span * i) / 10;
          points.push({ x: n.x + Math.cos(a) * rr * (hx / least), z: n.z + Math.sin(a) * rr * (hz / least) });
        }
        out.push({ node: nodeId, points });
      }
    }
  }
  return out;
}

/** Which half of an arm (N, E, S, W) its incoming traffic drives on, across the street as streetAt measures: it keeps to its right. */
const inHalf = (d: number): 1 | -1 => (d < 2 ? -1 : 1);

/** How far (m) a junction reaches from its middle along the streets that run west to east and north to south: to the nearer arm. */
function junctionHalf(arms: ReturnType<typeof streetArms>[number]): [number, number] {
  const least = (p: number, q: number) => Math.min(arms[p]?.trim ?? Infinity, arms[q]?.trim ?? Infinity);
  const wide = (p: number, q: number) => Math.max(arms[p]?.half ?? 0, arms[q]?.half ?? 0);
  const [x, z] = [least(1, 3), least(0, 2)];
  return [Number.isFinite(x) ? x : wide(0, 2), Number.isFinite(z) ? z : wide(1, 3)];
}

/** Half side (m) of a street tree's cast-iron grate, and the half side of its opening round the trunk. */
export const TREE_GRATE_HALF = 0.6;
const TREE_GRATE_OPEN = 0.24;

/**
 * The sidewalk trees that stand in a grate: broadleaf trees and palms whose grate lies on a block's sidewalk behind the
 * kerbstones (KERBSTONE_W to SIDEWALK_W from the kerb), except those in a grass verge (verges.ts) and those whose grate
 * would overlap a tactile pad (a superblock's mid-side T-junction can bring a crossing to a street tree).
 */
export function gratedTrees(layout: CityLayout, roads: RoadNetwork): TreeGrate[] {
  const out: TreeGrate[] = [];
  const verges = vergesOf(layout);
  const pads = tactilePads(layout, roads);
  for (const p of layout.props) {
    if (p.kind !== 'tree' && p.kind !== 'palm') continue;
    const b = blockRound(layout, p.x, p.z);
    if (!b) continue;
    const line = kerbOf(b);
    const { s, right } = line.near(p.x, p.z);
    if (right - TREE_GRATE_HALF < KERBSTONE_W || right + TREE_GRATE_HALF > SIDEWALK_W) continue;
    if (verges.some((v) => v.contains(p.x, p.z)) || pads.some((t) => t.contains(p.x, p.z, TREE_GRATE_HALF))) continue;
    out.push({ x: p.x, z: p.z, dir: line.dir(s) });
  }
  return out;
}

/** A street tree's grate, square to the kerb, which runs along `dir`. */
export interface TreeGrate extends P {
  dir: P;
}

/** A flat rectangle about (x, z) turned to run along `dir`: from a0 to a1 along it and c0 to c1 to its right. */
function plate(g: GeoBuilder, o: P, dir: P, a0: number, a1: number, c0: number, c1: number, y: number, color: RGB): void {
  const at = (a: number, c: number): [number, number, number] => [o.x + dir.x * a - dir.z * c, y, o.z + dir.z * a + dir.x * c];
  g.quad(...at(a0, c1), ...at(a1, c1), ...at(a1, c0), ...at(a0, c0), [0, 0, 1, 0, 1, 1, 0, 1], color);
}

/** Four plates framing the square of half side `inner` out to `outer`, centred on o. */
function squareRing(g: GeoBuilder, o: P, dir: P, inner: number, outer: number, y: number, color: RGB): void {
  plate(g, o, dir, -outer, outer, -outer, -inner, y, color);
  plate(g, o, dir, -outer, outer, inner, outer, y, color);
  plate(g, o, dir, -outer, -inner, -inner, inner, y, color);
  plate(g, o, dir, inner, outer, -inner, inner, y, color);
}

/**
 * A street tree's grate, flush on the paving at height y: dark soil round the trunk, a cast-iron plate with two rings of
 * slots, and a paler worn frame (17 quads).
 */
export function treeGrate(g: GeoBuilder, t: TreeGrate, y: number): void {
  plate(g, t, t.dir, -TREE_GRATE_OPEN, TREE_GRATE_OPEN, -TREE_GRATE_OPEN, TREE_GRATE_OPEN, y + 0.009, [0.06, 0.045, 0.032]);
  squareRing(g, t, t.dir, TREE_GRATE_OPEN, TREE_GRATE_HALF - 0.04, y + 0.01, [0.05, 0.05, 0.052]);
  for (const r of [0.34, 0.46]) squareRing(g, t, t.dir, r - 0.014, r + 0.014, y + 0.012, [0.012, 0.011, 0.01]);
  squareRing(g, t, t.dir, TREE_GRATE_HALF - 0.04, TREE_GRATE_HALF, y + 0.012, [0.12, 0.118, 0.112]);
}

/** A storm drain's grate, its bars across the kerb that runs along `dir`. */
function stormDrain(g: GeoBuilder, d: P & { dir: P }): void {
  plate(g, d, d.dir, -DRAIN_HALF_LONG, DRAIN_HALF_LONG, -DRAIN_HALF_SHORT, DRAIN_HALF_SHORT, 0.009, [0.03, 0.032, 0.034]);
  for (let k = -3; k <= 3; k++) plate(g, d, d.dir, k * 0.12 - 0.024, k * 0.12 + 0.024, -DRAIN_HALF_SHORT, DRAIN_HALF_SHORT, 0.013, [0.07, 0.07, 0.068]);
}

/**
 * A painted stripe from a to b whose four vertices carry the paint's aGround: across from the road's centre, the road's
 * half width, the stripe's own -1..1 from one long edge to the other, and the paint's kind.
 */
export function paintLine(f: Flats, a: P, b: P, width: number, y: number, acrossA: number, acrossB: number, half: number, kind: number, tone: readonly number[] = []): void {
  const l = Math.hypot(b.x - a.x, b.z - a.z);
  const [nx, nz] = [(-(b.z - a.z) / l) * (width / 2), ((b.x - a.x) / l) * (width / 2)];
  const at = (p: P, side: number, across: number) => ({ x: p.x + nx * side, z: p.z + nz * side, a: [across, half, side, kind, ...tone] });
  f.face([at(a, -1, acrossA), at(b, -1, acrossB), at(b, 1, acrossB), at(a, 1, acrossA)], y);
}

/** A stripe along a street from s0 to s1 (m along it), its middle `across` m from the centre line, bending as the street does. */
function paintAlong(f: Flats, st: Street, s0: number, s1: number, across: number, width: number, y: number): void {
  const v = (s: number, side: number) => ({ ...streetAt(st, s, across + (side * width) / 2), a: [across + (side * width) / 2, st.width / 2, side, PAINT_LANE] });
  const line = streetCurve(st).stations(s0, s1);
  for (let k = 0; k + 1 < line.length; k++) f.face([v(line[k]!, -1), v(line[k + 1]!, -1), v(line[k + 1]!, 1), v(line[k]!, 1)], y);
}

/** How long a T's bar is along the lane, how far its stem reaches towards the kerb, and how wide both are painted (m). */
const MARK_BAR = 0.9;
const MARK_STEM = 1.1;
const MARK_W = 0.1;

/**
 * The marks between the places of a stretch of kerb that has them marked out: a T at the edge of the lane between two
 * places, its stem towards the kerb, and an L at either end. `across`: how far from the middle of the road.
 */
export function kerbMarks({ lane, s, places, marked }: KerbRun): Array<{ a: P; b: P; width: number; across: number }> {
  if (!marked) return [];
  const edge = lane.line.width / 2 - KERB_LANE_W - laneOffset(lane);
  const at = (d: number, right: number): P => ({ x: laneX(lane, d) - laneDZ(lane, d) * right, z: laneZ(lane, d) + laneDX(lane, d) * right });
  const out: ReturnType<typeof kerbMarks> = [];
  for (let k = 0; k <= places; k++) {
    const d = s + k * KERB_PLACE;
    const [from, to] = [k === 0 ? 0 : -MARK_BAR / 2, k === places ? 0 : MARK_BAR / 2];
    out.push({ a: at(d + from, edge), b: at(d + to, edge), width: MARK_W, across: edge + laneOffset(lane) });
    out.push({ a: at(d, edge + MARK_W / 2), b: at(d, edge + MARK_STEM), width: MARK_W, across: edge + laneOffset(lane) + MARK_STEM / 2 });
  }
  return out;
}

/** A strip of quads along a polyline (y up), fading in and out at its ends through vertex alpha. */
function stripGeometry(marks: readonly TyreMark[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  for (const m of marks) {
    const pts = m.points;
    let v = 0;
    const base = pos.length / 3;
    const strength = 0.55 + (hash(Math.round(pts[0]!.x * 10), Math.round(pts[0]!.z * 10)) % 40) / 100;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const q = pts[Math.min(i + 1, pts.length - 1)]!;
      const o = pts[Math.max(i - 1, 0)]!;
      let dx = q.x - o.x;
      let dz = q.z - o.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      if (i > 0) v += Math.hypot(p.x - pts[i - 1]!.x, p.z - pts[i - 1]!.z);
      const t = i / (pts.length - 1);
      const a = strength * Math.min(1, t * 4) * Math.min(1, (1 - t) * 2.5 + 0.25);
      for (const s of [-1, 1]) {
        pos.push(p.x - dz * s * TYRE_MARK_W * 0.5, TYRE_MARK_Y, p.z + dx * s * TYRE_MARK_W * 0.5);
        uv.push(s < 0 ? 0 : 1, v / 2);
        col.push(1, 1, 1, a);
        nrm.push(0, 1, 0);
      }
      if (i > 0) {
        const k = base + i * 2;
        // Counter-clockwise from above whichever way the strip runs: checked per quad.
        const ax = pos[(k - 2) * 3]!;
        const az = pos[(k - 2) * 3 + 2]!;
        const bx = pos[(k - 1) * 3]!;
        const bz = pos[(k - 1) * 3 + 2]!;
        const cx = pos[k * 3]!;
        const cz = pos[k * 3 + 2]!;
        const cross = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        if (cross > 0) idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
        else idx.push(k - 2, k, k - 1, k - 1, k, k + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** A junction's outline with the kerbs' own points between its corners: on a plan that bends a kerb runs in a curve from one arm to the next. */
function alongKerbs(layout: CityLayout, pad: PadPoint[]): PadPoint[] {
  if (!layout.shape) return pad;
  const lines = [...layout.blocks.map(kerbOf), ...outerKerbs(layout).kerbs.map((k) => k.line)];
  return pad.flatMap((p, k) => {
    const q = pad[(k + 1) % pad.length]!;
    // The kerb nearest both corners. A street ends a little short of where its kerb begins to turn.
    let best = KERB_NEAR;
    let on: PadPoint[] = [];
    for (const line of lines) {
      const [a, b] = [line.near(p.x, p.z), line.near(q.x, q.z)];
      const off = Math.max(Math.abs(a.right), Math.abs(b.right));
      if (off >= best) continue;
      best = off;
      let way = b.s - a.s;
      if (line.closed && Math.abs(way) > line.length / 2) way -= Math.sign(way) * line.length;
      const m = Math.max(1, Math.ceil(Math.abs(way)));
      on = Array.from({ length: m + 1 }, (_, i): PadPoint => {
        const c = line.at((a.s + (way * i) / m + line.length) % line.length);
        return { x: c.x, z: c.z, u: p.u + ((q.u - p.u) * i) / m, v: p.v + ((q.v - p.v) * i) / m };
      });
    }
    return [p, ...on];
  });
}

/** A street's asphalt over a canal and its green banks, whose junction reaches from block to block: its edges bend as the street does. */
function overBanks(layout: CityLayout, [n, e, s, w]: ReturnType<typeof streetArms>[number]): PadPoint[] | null {
  if (!layout.shape?.valley || n || s || !e || !w) return null;
  const edge = (side: 1 | -1): PadPoint[] => {
    // From the west arm's end over the middle to the east one's.
    const out: PadPoint[] = [];
    for (const [arm, sign] of [[w, -1], [e, 1]] as const) {
      const m = Math.ceil(arm.trim / 2);
      for (let k = 0; k <= m; k++) {
        const f = sign < 0 ? 1 - k / m : k / m;
        if (sign > 0 && k === 0) continue;
        out.push({ ...armAt(arm, arm.trim * f, side * (arm.half + 0.3)), u: sign * f, v: side });
      }
    }
    return out;
  };
  return [...edge(-1), ...edge(1).reverse()];
}

/** How near (m) a kerb runs by a corner of a junction it bounds. */
const KERB_NEAR = 2;

/** How far (m) a street runs on under its kerbs on a plan that bends: they turn into the corner a little before it ends, by a curve of their own. */
const UNDER_KERB = 2;

export function buildRoads(view: CityView): void {
  const { layout, roads } = view.world;
  const surfaces = view.ground;
  // aRoadSide: which half of a street comes in at its start (-1 on those from north to south), for the oil at the stop lines; 0 on a junction.
  const asphalt = new Flats(surfaces.tile('road'), [['aGround', 4], ['aRoadSide', 1]]);
  const gutters = new Flats(surfaces.tile('curb'));
  const ironwork = new GeoBuilder(true);
  const white = new Flats(1);
  const yellow = new Flats(1);
  const yM = 0.02;
  const arms = streetArms(layout);
  const rails = streetcarLine(roads);
  // A junction carries how far a point lies from the middle of the two streets that cross there, and half their widths,
  // the second negated (the shader's mark of a junction).
  for (const n of roads.gridNodes) {
    const pad = overBanks(layout, arms[n.id]!) ?? alongKerbs(layout, junctionPad(arms[n.id]!));
    if (pad.length < 3) continue;
    const [hx, hz] = junctionHalf(arms[n.id]!).map((h) => Math.max(1, Math.round(h * 2) / 2)) as [number, number];
    const z = boxW(hx, Math.round(n.x), Math.round(n.z));
    const v = (p: P, u: number, w: number) => ({ x: p.x, z: p.z, a: [u * hx, w * hz, z, -hz, 0] });
    if (pad.length === 4 && isBox(pad)) asphalt.face(pad.map((p) => v(p, p.u, p.v)), 0);
    else pad.forEach((p, k) => {
      const q = pad[(k + 1) % pad.length]!;
      asphalt.face([v(n, 0, 0), v(p, p.u, p.v), v(q, q.u, q.v)], 0);
    });
  }
  for (const st of layout.streets) {
    const curve = streetCurve(st);
    const hw = st.width / 2;
    const [from, to] = [streetFrom(st), streetTo(st)];
    const side = acrossSign(st);
    const w = roadW(st);
    const run = curve.stations(from, to);
    // Lane wear needs the distance across from the centre line, along from either end and the half width.
    const edge = layout.shape ? hw + UNDER_KERB : hw;
    for (let k = 0; k + 1 < run.length; k++) {
      const v = (s: number, c: number) => ({ ...streetAt(st, s, c), a: [c, s - from, to - s, w, side] });
      asphalt.face([v(run[k]!, -edge), v(run[k + 1]!, -edge), v(run[k + 1]!, edge), v(run[k]!, edge)], 0);
      // Narrow concrete gutters make the asphalt meet the raised pavement cleanly.
      // Grates and service covers are flush finishes, below all road paint.
      const g = (s: number, c: number) => ({ ...streetAt(st, s, c), a: [0, 0, 0, 0] });
      for (const o of [-1, 1]) gutters.face([g(run[k]!, o * (hw - 0.3)), g(run[k + 1]!, o * (hw - 0.3)), g(run[k + 1]!, o * edge), g(run[k]!, o * edge)], 0.004);
    }
    // Markings run between the crosswalk bands.
    const a0 = from + CROSSWALK_W;
    const a1 = to - CROSSWALK_W;
    for (const d of drainsOf(st)) stormDrain(ironwork, d);
    for (const m of manholesOf(st, layout.plan.kerbside)) {
      // (The streetcar's bed has none.)
      if (rails?.some((t) => trackNear(t, m.x, m.z).d < 1.9)) continue;
      manhole(ironwork, m.x, m.z);
      surfaces.manholes.push(m);
    }
    // Centre line(s).
    if (st.line.lanes === 2) {
      for (const o of [-0.16, 0.16]) paintAlong(yellow, st, a0, a1, o, 0.12, yM);
      // Dashed lane dividers.
      const lane = laneW(st.line, layout.plan.kerbside);
      for (const o of [-lane, lane]) for (let a = a0 + 2; a + 3 <= a1; a += 9) paintAlong(white, st, a, a + 3, o, 0.12, yM);
    } else for (let a = a0 + 1; a + 4 <= a1; a += 7) paintAlong(yellow, st, a, a + 4, 0, 0.13, yM);
    // Edge lines, but where cars park along the kerbs.
    if (!layout.plan.kerbside) for (const o of [-(hw - 0.35), hw - 0.35]) paintAlong(white, st, a0, a1, o, 0.1, yM);
  }
  for (const run of kerbParking(view.world).runs) {
    if (run.lane.line.index < 0) continue;
    const half = run.lane.line.width / 2;
    for (const m of kerbMarks(run)) paintLine(white, m.a, m.b, m.width, yM, m.across, m.across, half, PAINT_LANE);
  }
  // Stop lines and zebra crossings (Les Collines County's junctions draw their own, render/country/roads.ts).
  const marks: TyreMark[] = [];
  for (const n of roads.gridNodes) {
    arms[n.id]!.forEach((arm, d) => {
      if (!arm) return;
      const { half, trim } = arm;
      // Zebra: stripes parallel to the road.
      for (let o = -half + 0.6; o <= half - 0.6; o += 1.2) paintLine(white, armAt(arm, trim + 0.4, o), armAt(arm, trim + CROSSWALK_W - 0.4, o), 0.55, yM, o, o, half, PAINT_ZEBRA);
      // Stop line across the incoming half.
      const at = trim + CROSSWALK_W + 0.3;
      const [c0, c1] = [inHalf(d) * 0.3, inHalf(d) * (half - 0.2)];
      paintLine(white, armAt(arm, at, c0), armAt(arm, at, c1), 0.45, yM, c0, c1, half, PAINT_STOP);
    });
    marks.push(...tyreMarksOf(layout, roads, n.id));
  }
  // And where the county's links leave by the west avenue, which is no street's arm.
  for (const m of roads.mouths) {
    const [x, z, half] = [layout.bounds.cityMinX, (m.minZ + m.maxZ) / 2, (m.maxZ - m.minZ) / 2];
    for (let o = -half + 0.6; o <= half - 0.6; o += 1.2) paintLine(white, { x: x - 0.4, z: z + o }, { x: x - CROSSWALK_W + 0.4, z: z + o }, 0.55, yM, o, o, half, PAINT_ZEBRA);
    const at = x - CROSSWALK_W - 0.3;
    paintLine(white, { x: at, z: z + 0.3 }, { x: at, z: z + half - 0.2 }, 0.45, yM, 0.3, half - 0.2, half, PAINT_STOP);
  }
  const grated = gratedTrees(layout, roads);
  for (const t of grated) treeGrate(ironwork, t, CURB_H);
  surfaces.setPits(grated, TREE_GRATE_HALF, cityBox(layout));
  surfaces.tyreMarks.push(...marks);
  const wet = view.wet;
  view.add(asphalt.build(), surfaces.patch(wet.patch(surfaces.material('road')), 'road', true), { name: 'roads' });
  view.add(gutters.build(), surfaces.patch(wet.patch(surfaces.material('curb')), 'curb'), { name: 'road-gutters' });
  view.add(ironwork.build(), wet.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.15 })), { name: 'street-ironwork' });
  const mk = (color: number) => surfaces.paint(wet.patch(new THREE.MeshStandardMaterial({ color, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  view.add(white.build(), mk(0xe6e6e0), { name: 'markings-white' });
  view.add(yellow.build(), mk(0xe8b923), { name: 'markings-yellow' });
  if (marks.length > 0) {
    // Rubber laid on the asphalt: a dark, slightly glossy film that the rain wets like the road under it.
    const tyreMat = wet.patch(
      new THREE.MeshStandardMaterial({
        color: 0x0c0c0d,
        map: tyreMarkTexture(),
        vertexColors: true,
        roughness: 0.62,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    tyreMat.name = 'tyre-marks';
    view.add(stripGeometry(marks), tyreMat, { name: 'road-decals' });
  }
}

/** Whether a junction's pad is a rectangle (its place on the plain crossing then runs evenly over it). */
function isBox(p: readonly P[]): boolean {
  return Math.hypot(p[0]!.x + p[2]!.x - p[1]!.x - p[3]!.x, p[0]!.z + p[2]!.z - p[1]!.z - p[3]!.z) < 0.01;
}

/** The box round every block, with a sidewalk's width more: where the street trees stand. */
function cityBox(layout: CityLayout): { minX: number; minZ: number; maxX: number; maxZ: number } {
  const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const { outline } of layout.blocks) for (let i = 0; i < outline.length; i += 2) {
    b.minX = Math.min(b.minX, outline[i]! - SIDEWALK_W);
    b.maxX = Math.max(b.maxX, outline[i]! + SIDEWALK_W);
    b.minZ = Math.min(b.minZ, outline[i + 1]! - SIDEWALK_W);
    b.maxZ = Math.max(b.maxZ, outline[i + 1]! + SIDEWALK_W);
  }
  return b;
}
