// Coast: the sloped beach, quay walls, the headland's cliffs and piers.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import { CURB_H, DECK_SLAB, SAND_DROP, SEABED_Y, SIDEWALK_W, WATER_Y } from '../../world/constants';
import { NARROWS } from '../../world/country/narrows';
import { CREEK_BRIDGE } from '../../world/country/creekBridges';
import { KESTREL_BRIDGE } from '../../world/country/kestrelBridge';
import { frameAt, IDENTITY, inPlanRect, type Frame, localX, localZ, rectCentre, toWorld, worldBounds, worldX, worldZ } from '../../world/frame';
import { PARAPET_H, PARAPET_T, rectContains, type CityLayout, type Rect, type RoadLine } from '../../world/layout';
import { foreshoreReach, shores, type Shore } from '../../world/shore';
import { bluffsOf } from '../../world/bluffs';
import { bluffRise, HEAD_BROW, lookoutRails, riseAt, type Rise } from '../../world/terrain';
import type { StaticWorld } from '../../world/staticWorld';
import type { Street } from '../../world/streets';
import { PropBatch } from '../passRange';
import { spatialKey } from '../spatial';
import { assets } from '../assets';
import { GeoBuilder, type RGB } from '../geo';
import { pilingCentres, PILING_RADIUS } from '../sea';
import { face, type V } from '../setPieceModels';
import { buildBridge } from '../country/bridge';
import type { CityView } from './index';
import { underBluff } from './bluffs';
import { withRockScan } from './rockScan';
import { Curve, type P } from './shapes';
import { setGroundAttribute } from './surfaces';

export function buildCoast(view: CityView): void {
  const { layout } = view.world;
  const { top, foot } = layout.beach;
  const sand = new GeoBuilder(false);
  const walls = new GeoBuilder(false);
  const steps = 10;
  /** The sand's place at the k-th point of its lines, i of `steps` down its slope. */
  const at = (k: number, i: number): V => [top[2 * k]! + ((foot[2 * k]! - top[2 * k]!) * i) / steps, CURB_H - (SAND_DROP * i) / steps, top[2 * k + 1]!];
  const rows = top.length / 2;
  const u = 1 / view.ground.tile('sand');
  // Sloped beach in strips so the slope reads well under shadows, then the drop-off into deep water.
  for (let k = 0; k + 1 < rows; k++) {
    for (let i = 0; i < steps; i++) {
      const q = [at(k + 1, i), at(k + 1, i + 1), at(k, i + 1), at(k, i)] as const;
      sand.quad(...q[0], ...q[1], ...q[2], ...q[3], q.flatMap((p) => [p[0] * u, -p[2] * u]));
    }
    const [n, m] = [at(k, steps), at(k + 1, steps)];
    sand.quad(...m, m[0] + 25, SEABED_Y, m[2], n[0] + 25, SEABED_Y, n[2], ...n, [0, 0, 1, 0, 1, 1, 0, 1]);
  }
  // Quay walls wherever the land meets the sea, and the beach's north and south edges.
  const shore = shores(view.world);
  const bluff = bluffRise(layout.rises);
  // On a plan every shore of rock is one down to its foot; on the grid the bluff's alone.
  const rocky = (s: Shore) => (layout.shape ? s.headland : onBluff(bluff, s));
  quayWalls(view.world, shore.filter((s) => !rocky(s)), walls);
  revetments(view, shore);
  // (A bluff's own face is drawn with it, bluffs.ts.)
  const onto = bluffsOf(layout);
  cliffs(view, shore.filter((s) => rocky(s) && !(onto && underBluff(onto, s))));
  for (let i = 0; i < steps; i++) {
    for (const [p, q] of [[at(0, i + 1), at(0, i)], [at(rows - 1, i), at(rows - 1, i + 1)]] as const) walls.quad(p[0], SEABED_Y, p[2], q[0], SEABED_Y, q[2], ...q, ...p, [0, 0, 1, 0, 1, 1, 0, 1]);
  }
  // Wet sand along the waterline, ripples and the surf's lace (the detail patch); the sand stays dry under rain.
  const sandMat = view.ground.patch(view.ground.material('sand'), 'sand');
  view.add(setGroundAttribute(sand.build(), []), sandMat, { name: 'beach' });
  view.add(walls.build(), waterline(view.surface('concrete', 1, 3)), { name: 'quay' });

  // The bridges over the canal and the bays: concrete slabs (the road's asphalt is drawn on the carriageway), each
  // footway's parapet a balustrade on its collider (bridgeParapet), the lookout's rail the same. One mesh to each bridge
  // name in each 512 m cell, drawn only where it is in view. Split by x alone, the canal's and Loon Harbour's against
  // the rest, the two meshes spanned the whole city (the "north" one held Cedar Bay on the south shore and the lookout,
  // the "west" one the county's Southgate Bridge) and nearly every view drew both, 21,000 triangles.
  const groups = new Map<string, GeoBuilder>();
  const cell = (map: Map<string, GeoBuilder>, name: string, x: number, z: number) => {
    const key = `${name}@${Math.floor(x / BRIDGE_CELL)},${Math.floor(z / BRIDGE_CELL)}`;
    let g = map.get(key);
    if (!g) map.set(key, (g = new GeoBuilder(true)));
    return g;
  };
  // On a plan the city's bridges follow their streets; the county's, and all of the grid's, lie along the axes.
  const own = (r: Rect) => layout.shape === null || r.minX < layout.bounds.landMinX;
  // Trail decks and the high road bridges have their own structures.
  const decks = layout.decks.filter((d) => d.bridge && !d.dirt && d.name !== NARROWS && d.name !== CREEK_BRIDGE && d.name !== KESTREL_BRIDGE && own(worldBounds(d.frame, d.rect)));
  const group = (r: Rect) => {
    // A parapet goes with the deck it lies along; the lookout's rail, on no deck, with its own cell.
    const deck = decks.find((d) => r.minX < d.rect.maxX + 0.5 && r.maxX > d.rect.minX - 0.5 && r.minZ < d.rect.maxZ + 0.5 && r.maxZ > d.rect.minZ - 0.5);
    const q = deck?.rect ?? r;
    return cell(groups, deck?.name ?? 'lookout', (q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2);
  };
  const concrete = { uv: { kind: 'world', scale: 3 }, bottom: true, color: [1, 1, 1] } as const;
  for (const d of decks) {
    // The carriageway's top stays just under the asphalt; a footway's top is its paving.
    group(d.rect).box(d.rect.minX, d.y - 0.7, d.rect.minZ, d.rect.maxX, d.y > 0 ? d.y : d.y - 0.02, d.rect.maxZ, concrete);
  }
  for (const r of layout.parapets) if (own(worldBounds(r.frame, r))) bridgeParapet(group(r), r, CURB_H);
  const spans = layout.shape ? streetBridges(layout, (name, x, z) => cell(groups, name, x, z)) : [];
  for (const rail of lookoutRails(layout)) bridgeParapet(group(rail), rail, rail.y);
  const bridgeMat = view.surface('concrete', 1, 3);
  bridgeMat.vertexColors = true;
  const wetBridges = view.wet.patch(bridgeMat);
  for (const g of groups.values()) view.add(g.build(), wetBridges, { shadow: true, name: 'bridges', split: false });
  // High tier: piers with cutwaters under each bridge and arches on its fascias (bridgePiers).
  const piers = new Map<string, GeoBuilder>();
  for (const s of [...spans, ...bridgeChains(decks).map((c) => ({ name: c.name, ...straightSpan(c.rect, c.y) }))]) {
    // The county's Southgate Bridge carries its deck on a steel arch, with no pier under its span.
    if (STEEL_ARCH.includes(s.name)) continue;
    const m = s.at((s.s0 + s.s1) / 2, 0);
    bridgePiers(cell(piers, s.name, m.x, m.z), s, (x, z) => view.world.baseGround(x, z), !NAVIGABLE.includes(s.name));
  }
  const pierMat = view.surface('concrete', 1, 3);
  pierMat.vertexColors = true;
  pierMat.visible = false;
  view.highDetail.push(pierMat);
  const wetPiers = view.wet.patch(pierMat);
  for (const g of piers.values()) view.add(g.build(), wetPiers, { shadow: true, name: 'bridge-piers', split: false });

  for (const a of layout.arches) buildBridge(view, a);

  // Piers.
  const deck = new GeoBuilder(false);
  const pillars: THREE.Vector3[] = [];
  for (const d of view.world.layout.decks) {
    if (d.bridge || d.dirt) continue;
    deck.box(d.rect.minX, d.y - DECK_SLAB, d.rect.minZ, d.rect.maxX, d.y, d.rect.maxZ, { uv: { kind: 'world', scale: 4 }, bottom: true });
    deck.stand(d.frame);
    for (const p of pilingCentres(d.rect, (x, z) => view.world.baseGround(worldX(d.frame, x, z), worldZ(d.frame, x, z)))) pillars.push(new THREE.Vector3(worldX(d.frame, p.x, p.z), d.y, worldZ(d.frame, p.x, p.z)));
  }
  view.add(deck.build(), view.wet.patch(view.surface('wood', 1, 2)), { shadow: true, name: 'piers' });
  if (pillars.length > 0) {
    const pg = new THREE.CylinderGeometry(PILING_RADIUS, PILING_RADIUS, 1, 6);
    pg.translate(0, -0.5, 0);
    const pm = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.9 }), pillars.length);
    const m = new THREE.Matrix4();
    pillars.forEach((p, i) => {
      const h = p.y - SEABED_Y;
      m.makeScale(1, h, 1);
      m.setPosition(p.x, p.y - DECK_SLAB, p.z);
      pm.setMatrixAt(i, m);
    });
    pm.instanceMatrix.needsUpdate = true;
    pm.computeBoundingSphere();
    view.group.add(pm);
  }
}

/** The size (m) of the cells a bridge's mesh is split into. */
const BRIDGE_CELL = 512;

/** A bridge: the decks of one name that touch each other, as one rect, and the highest of their tops. */
export function bridgeChains(decks: ReadonlyArray<{ name: string; rect: Rect; y: number }>): Array<{ name: string; rect: Rect; y: number }> {
  const chains: Array<{ name: string; rect: Rect; y: number }> = [];
  for (const d of decks) {
    const touching = chains.filter((c) => c.name === d.name && d.rect.minX <= c.rect.maxX + 0.5 && d.rect.maxX >= c.rect.minX - 0.5 && d.rect.minZ <= c.rect.maxZ + 0.5 && d.rect.maxZ >= c.rect.minZ - 0.5);
    const merged = { name: d.name, rect: { ...d.rect }, y: d.y };
    for (const c of touching) {
      merged.rect = { minX: Math.min(merged.rect.minX, c.rect.minX), minZ: Math.min(merged.rect.minZ, c.rect.minZ), maxX: Math.max(merged.rect.maxX, c.rect.maxX), maxZ: Math.max(merged.rect.maxZ, c.rect.maxZ) };
      merged.y = Math.max(merged.y, c.y);
      chains.splice(chains.indexOf(c), 1);
    }
    chains.push(merged);
  }
  return chains;
}

/** A bridge as its piers and fascias see it: from s0 to s1 m along it, c0 to c1 across; `at` gives the place, `y` the highest of its decks' tops. */
export interface Span {
  s0: number;
  s1: number;
  c0: number;
  c1: number;
  y: number;
  at: (s: number, c: number) => P;
}

/** A bridge along an axis: its decks' rect, along its longer side. */
export function straightSpan(r: Rect, y: number): Span {
  const alongX = r.maxX - r.minX >= r.maxZ - r.minZ;
  return alongX ? { s0: r.minX, s1: r.maxX, c0: r.minZ, c1: r.maxZ, y, at: (x, z) => ({ x, z }) } : { s0: r.minZ, s1: r.maxZ, c0: r.minX, c1: r.maxX, y, at: (z, x) => ({ x, z }) };
}

interface EdgeRun {
  /** Outside edge, signed across the curve. */
  c: number;
  from: number;
  to: number;
}

interface StreetSpan extends Span {
  name: string;
  /** Where a crossing lowers the footway, and where a physical parapet stands. */
  cuts: EdgeRun[];
  rails: { c: number; to: number; a: P; b: P }[];
}

/** Draw each continuous road deck, keeping its side openings, and return the spans for the piers. */
export function streetBridges(layout: CityLayout, group: (name: string, x: number, z: number) => GeoBuilder): Array<Span & { name: string }> {
  const out: StreetSpan[] = [];
  // Each line's streets in a row, as one curve to a run without a gap.
  const runs = new Map<RoadLine, Street[][]>();
  for (const s of layout.streets) {
    const of = runs.get(s.line) ?? runs.set(s.line, []).get(s.line)!;
    const last = of.find((r) => r[r.length - 1]!.b === s.a);
    if (last) last.push(s);
    else of.push([s]);
  }
  // Carriageways straddle local x = 0. A levelled sidewalk also has y = 0.
  const roads = layout.decks.filter(d => d.bridge && d.y === 0 && d.rect.minX < 0 && d.rect.maxX > 0).map(({ frame, name, rect }) => ({
    frame, name, half: (rect.maxZ - rect.minZ) / 2, ...rectCentre(frame, rect), width: rect.maxX - rect.minX,
  }));
  for (const [line, of] of runs) for (const run of of) {
    const curve = new Curve(Float64Array.from(run.flatMap((s, k) => [...s.pts.slice(k ? 2 : 0)])));
    const over = roads.flatMap((d) => {
      if (Math.abs(d.width - line.width) > 0.01) return [];
      const n = curve.near(d.x, d.z);
      return Math.abs(n.right) < 0.5 ? [{ name: d.name, frame: d.frame, s: n.s, from: n.s - d.half, to: n.s + d.half }] : [];
    }).sort((a, b) => a.from - b.from);
    const c = line.width / 2 + SIDEWALK_W;
    // shapeCity gives a deck, its footways and parapets the same local frame.
    // Join overlapping pieces on bends without filling the gaps at side streets.
    let span: StreetSpan | undefined;
    for (const o of over) {
      if (!span || o.from >= span.s1 + 1) {
        span = { name: o.name, s0: Math.max(0, o.from), s1: o.to, c0: -c, c1: c, y: CURB_H, at: (s, r) => curve.at(s, r), cuts: [], rails: [] };
        out.push(span);
      } else span.s1 = Math.max(span.s1, o.to);

      for (const { frame, rect: r, y } of layout.decks) {
        if (frame !== o.frame || y !== 0 || (r.minX < 0 && r.maxX > 0)) continue;
        // Local x points left where Curve's positive offset points right.
        const edge = r.minX < 0 ? c : -c;
        const from = Math.max(0, o.s + r.minZ), to = o.s + r.maxZ;
        if (to <= from) continue;
        const last = span.cuts.find(q => q.c === edge && q.to >= from && q.from <= to);
        if (last) {
          last.from = Math.min(last.from, from);
          last.to = Math.max(last.to, to);
        } else span.cuts.push({ c: edge, from, to });
      }
      for (const r of layout.parapets) if (r.frame === o.frame) {
        const x = (r.minX + r.maxX) / 2;
        const rail = { c: -x, to: o.s + r.maxZ, a: toWorld(r.frame, x, r.minZ), b: toWorld(r.frame, x, r.maxZ) };
        const from = o.s + r.minZ;
        const prev = span.rails.find(q => q.c === -x && q.to >= from);
        // Colliders overlap at bends. Split the overlap between the two piers,
        // and continue a straight run through the joint (including short stubs).
        if (prev && Math.abs(localX(r.frame, prev.a.x, prev.a.z) - x) < 0.01) {
          prev.b = rail.b;
          prev.to = rail.to;
        } else {
          if (prev) prev.b = rail.a = { x: (prev.b.x + rail.a.x) / 2, z: (prev.b.z + rail.a.z) / 2 };
          span.rails.push(rail);
        }
      }
    }
  }
  for (const s of out) {
    const m = s.at((s.s0 + s.s1) / 2, 0);
    curvedDeck(group(s.name, m.x, m.z), s);
  }
  return out;
}

/** Metres between the places a bent bridge's deck is laid by. */
const DECK_STEP = 3;

/** A bridge that follows its street: the slab under the carriageway, the footways over it and a balustrade along each. */
function curvedDeck(g: GeoBuilder, { s0, s1, c0, c1, y, at, cuts, rails }: StreetSpan): void {
  // Give each kerb end its own station so a kerb or sloping triangle can't extend across the road paint.
  const n = Math.max(1, Math.ceil((s1 - s0) / DECK_STEP));
  // Keep the surveyed endpoints exact when a cut and the deck end together.
  const steps = Array.from({ length: n }, (_, i) => s0 + ((s1 - s0) * i) / n);
  const stations = [...new Set([...steps, s1, ...cuts.flatMap(q => [q.from, q.to])])].sort((a, b) => a - b);
  const pt = (k: number, c: number, h: number): V => { const p = at(stations[k]!, c); return [p.x, h, p.z]; };
  const quad = (a: V, b: V, c: V, d: V, toward: V, uv: number[]) => face(g, a, b, c, d, toward, [1, 1, 1], uv);
  for (let k = 0; k + 1 < stations.length; k++) {
    const start = stations[k]!, end = stations[k + 1]!;
    const [u0, u1] = [(start - s0) / 3, (end - s0) / 3];
    const strip = (p: number, q: number, h: number, up: number) => quad(pt(k, p, h), pt(k + 1, p, h), pt(k + 1, q, h), pt(k, q, h), [0, up, 0], [p / 3, u0, p / 3, u1, q / 3, u1, q / 3, u0]);
    strip(c0 + SIDEWALK_W, c1 - SIDEWALK_W, -0.02, 1);
    strip(c0, c1, -0.7, -1);
    const [m, o] = [pt(k, (c0 + c1) / 2, 0), pt(k, c1, 0)];
    const out: V = [o[0] - m[0], 0, o[2] - m[2]];
    const side = (c: number, low: number, high: number, sign: number) => quad(pt(k, c, low), pt(k + 1, c, low), pt(k + 1, c, high), pt(k, c, high), [out[0] * sign, 0, out[2] * sign], [u0, low / 3, u1, low / 3, u1, high / 3, u0, high / 3]);
    for (const edge of [c0, c1]) {
      const sign = Math.sign(edge), inner = edge - sign * SIDEWALK_W;
      const lowered = cuts.some(q => q.c === edge && q.from < end && q.to > start);
      const top = lowered ? -0.02 : y;
      strip(Math.min(inner, edge), Math.max(inner, edge), top, 1);
      side(edge, -0.7, top, sign);
      if (lowered) continue;
      side(inner, -0.02, y, -sign);
      const cap = (j: number, other: number) => {
        const a = pt(j, inner, y), b = pt(other, inner, y);
        quad(a, pt(j, edge, y), pt(j, edge, -0.02), pt(j, inner, -0.02), [a[0] - b[0], 0, a[2] - b[2]], [0, y, 1, y, 1, 0, 0, 0]);
      };
      if (cuts.some(q => q.c === edge && q.to === start)) cap(k, k + 1);
      if (cuts.some(q => q.c === edge && q.from === end)) cap(k + 1, k);
    }
  }
  g.stand(IDENTITY);
  for (const { a, b } of rails) {
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    bridgeParapet(g, { minX: 0, minZ: -PARAPET_T / 2, maxX: long, maxZ: PARAPET_T / 2 }, y);
    g.stand(frameAt(0, 0, a.x, a.z, Math.atan2(a.z - b.z, b.x - a.x)));
  }
}

/** The bridge that stands on a steel arch, and the bridges over a channel boats sail (the canal): a pier there would be a hazard with no collider. */
export const STEEL_ARCH: readonly string[] = ['Southgate Bridge', 'Les Collines County'];
export const NAVIGABLE: readonly string[] = ['Cartier Canal'];
/**
 * A bridge's piers stand about this far apart (m), a cutwater's half-width at the fascia and its reach out (m: the piers
 * have no colliders, so a boat's bow, which stops at the deck's edge, sinks no further than this into one), and its tip's half-width.
 */
export const PIERS = { span: 18, half: 1.1, reach: 0.3, tip: 0.12 } as const;
const PIER_TINT: RGB = [0.86, 0.86, 0.84];
const RING_TINT: RGB = [1, 1, 1];
const OPENING_TINT: RGB = [0.3, 0.31, 0.33];

/**
 * A bridge's piers and arches, drawn only (boats cannot pass under a bridge, so nothing about its colliders changes):
 * a pier under the deck at every PIERS.span m along its length, a wall as wide as the deck from the seabed to the slab,
 * with a cutwater at each fascia (a prism of four sides pointed out over the water, PIERS.reach, rising from the seabed to a
 * sloped cap against the parapet's plinth), and between the piers on both fascias a shallow arch: a light ring 5 cm
 * proud of the face over a darker opening, rising from the slab's underside (0.7 m under `y`) at a pier to 0.55 m over the
 * middle of the span. Where the ground is not
 * under the sea at a pier's place (`ground`), or `piers` is false (a channel boats sail: arches only), the pier is left out. About 300 triangles a pier.
 */
export function bridgePiers(g: GeoBuilder, { s0, s1, c0, c1, y, at }: Span, ground: (x: number, z: number) => number, piers = true): void {
  const pt = (s: number, h: number, c: number): V => { const p = at(s, c); return [p.x, h, p.z]; };
  /** Which way is along it at s, and which across. */
  const along = (s: number): V => { const [p, q] = [at(s - 0.05, 0), at(s + 0.05, 0)]; return [(q.x - p.x) * 10, 0, (q.z - p.z) * 10]; };
  const across = (s: number): V => { const [p, q] = [at(s, c0), at(s, c1)]; const l = Math.hypot(q.x - p.x, q.z - p.z); return [(q.x - p.x) / l, 0, (q.z - p.z) / l]; };
  const mix = (a: V, f: number, b: V, h: number, up = 0): V => [a[0] * f + b[0] * h, up, a[2] * f + b[2] * h];
  /** A concrete quad: its uvs the world's, at the concrete's 3 m scale, in the plane it faces. */
  const quad = (a: V, b: V, c: V, d: V, toward: V, color: RGB) => {
    const flat = Math.abs(toward[1]) > Math.abs(toward[0]) && Math.abs(toward[1]) > Math.abs(toward[2]);
    const uv = [a, b, c, d].flatMap((p) => (flat ? [p[0] / 3, p[2] / 3] : Math.abs(toward[0]) > Math.abs(toward[2]) ? [p[2] / 3, p[1] / 3] : [p[0] / 3, p[1] / 3]));
    face(g, a, b, c, d, toward, color, uv);
  };
  const n = Math.max(2, Math.round((s1 - s0) / PIERS.span));
  const stations: number[] = [s0];
  for (let i = 1; i < n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const m = at(s, (c0 + c1) / 2);
    if (piers && ground(m.x, m.z) < WATER_Y - 0.5) stations.push(s);
  }
  stations.push(s1);
  const under = y - 0.7;
  const top = y + 0.4;
  for (let i = 1; i + 1 < stations.length; i++) {
    const s = stations[i]!;
    // The pier under the deck, from the seabed to the slab's underside.
    const [a, e] = [s - PIERS.half, s + PIERS.half];
    for (const [p, r, toward] of [[a, a, -1], [e, e, 1]] as const) quad(pt(p, SEABED_Y, c0), pt(r, SEABED_Y, c1), pt(r, under, c1), pt(p, under, c0), mix(along(s), toward, across(s), 0), PIER_TINT);
    for (const [c, toward] of [[c0, -1], [c1, 1]] as const) quad(pt(a, SEABED_Y, c), pt(e, SEABED_Y, c), pt(e, under, c), pt(a, under, c), mix(across(s), toward, across(s), 0), PIER_TINT);
    // The cutwaters.
    for (const [c, toward] of [[c0, -1], [c1, 1]] as const) {
      const tip = c + toward * PIERS.reach;
      const lift = top - 0.45;
      const [ta, te] = [s - PIERS.tip, s + PIERS.tip];
      const out = (ds: number): V => mix(along(s), ds, across(s), toward);
      quad(pt(a, SEABED_Y, c), pt(ta, SEABED_Y, tip), pt(ta, lift, tip), pt(a, top, c), out(-1), PIER_TINT);
      quad(pt(te, SEABED_Y, tip), pt(e, SEABED_Y, c), pt(e, top, c), pt(te, lift, tip), out(1), PIER_TINT);
      quad(pt(ta, SEABED_Y, tip), pt(te, SEABED_Y, tip), pt(te, lift, tip), pt(ta, lift, tip), mix(across(s), toward, across(s), 0), PIER_TINT);
      quad(pt(a, top, c), pt(e, top, c), pt(te, lift, tip), pt(ta, lift, tip), mix(across(s), toward * 0.6, across(s), 0, 1), PIER_TINT);
    }
  }
  // The arches, on both fascias between the piers (and the abutments at the ends).
  const arcs = 12;
  for (let i = 0; i + 1 < stations.length; i++) {
    const a = stations[i]! + (i > 0 ? PIERS.half : 0);
    const e = stations[i + 1]! - (i + 2 < stations.length ? PIERS.half : 0);
    if (e - a < 3) continue;
    const rise = Math.min(0.55, (e - a) * 0.04);
    const spring = under + 0.06;
    const arc = (t: number) => spring + rise * (1 - (2 * t - 1) ** 2);
    for (const [c, toward] of [[c0, -1], [c1, 1]] as const) {
      for (let j = 0; j < arcs; j++) {
        const [ta, tb] = [j / arcs, (j + 1) / arcs];
        const [sa, sb] = [a + (e - a) * ta, a + (e - a) * tb];
        const nrm = mix(across((sa + sb) / 2), toward, across(sa), 0);
        quad(pt(sa, under + 0.02, c + toward * 0.02), pt(sb, under + 0.02, c + toward * 0.02), pt(sb, arc(tb), c + toward * 0.02), pt(sa, arc(ta), c + toward * 0.02), nrm, OPENING_TINT);
        quad(pt(sa, arc(ta), c + toward * 0.05), pt(sb, arc(tb), c + toward * 0.05), pt(sb, arc(tb) + 0.26, c + toward * 0.05), pt(sa, arc(ta) + 0.26, c + toward * 0.05), nrm, RING_TINT);
        quad(pt(sa, arc(ta), c + toward * 0.05), pt(sb, arc(tb), c + toward * 0.05), pt(sb, arc(tb), c + toward * 0.02), pt(sa, arc(ta), c + toward * 0.02), [0, -1, 0], RING_TINT);
      }
    }
  }
}

/** A balustrade's piers stand at most this far apart (m), and its parts' heights over its foot. */
export const BALUSTRADE = { pierGap: 5, plinth: 0.6, coping: 0.7, pier: 1.2, rail: [0.84, 0.99] } as const;
const RAIL_PAINT: RGB = [0.16, 0.26, 0.3];
const COPING: RGB = [0.9, 0.9, 0.88];

/**
 * A parapet on its collider `r` (PARAPET_H tall from `y`, its length along its long side): a concrete plinth under a
 * coping 5 cm proud of it, square piers with caps at both ends and at most BALUSTRADE.pierGap apart, and between them two
 * painted steel rails up to the collider's height, so the water shows through over the plinth. About 10 triangles a
 * metre, all within 5 cm of the collider and no higher than it.
 */
export function bridgeParapet(g: GeoBuilder, r: Rect, y: number): void {
  const uv = { kind: 'world', scale: 3 } as const;
  const alongX = r.maxX - r.minX >= r.maxZ - r.minZ;
  const len = alongX ? r.maxX - r.minX : r.maxZ - r.minZ;
  const a0 = alongX ? r.minX : r.minZ;
  const c0 = alongX ? r.minZ : r.minX;
  const c1 = alongX ? r.maxZ : r.maxX;
  const cm = (c0 + c1) / 2;
  /** A box from (a, c) to (b, d) along and across the parapet, y0 to y1. */
  const box = (a: number, c: number, b: number, d: number, y0: number, y1: number, color: RGB, opts: { top?: boolean; bottom?: boolean } = {}) =>
    alongX ? g.box(a, y0, c, b, y1, d, { uv, color, ...opts }) : g.box(c, y0, a, d, y1, b, { uv, color, ...opts });
  box(a0, c0, a0 + len, c1, y, y + BALUSTRADE.plinth, [1, 1, 1], { top: false });
  box(a0 - 0.02, c0 - 0.05, a0 + len + 0.02, c1 + 0.05, y + BALUSTRADE.plinth, y + BALUSTRADE.coping, COPING, { bottom: true });
  const bays = Math.max(1, Math.ceil(len / BALUSTRADE.pierGap - 1e-6));
  const top = y + PARAPET_H;
  for (let i = 0; i <= bays; i++) {
    const at = a0 + (len * i) / bays;
    const p0 = Math.max(a0, at - 0.25);
    const p1 = Math.min(a0 + len, at + 0.25);
    box(p0, c0, p1, c1, y + BALUSTRADE.coping, top - 0.06, [1, 1, 1], { top: false });
    box(p0 - 0.03, c0 - 0.03, p1 + 0.03, c1 + 0.03, top - 0.06, top, COPING, { bottom: true });
    if (i === bays) continue;
    const next = a0 + (len * (i + 1)) / bays;
    for (const h of BALUSTRADE.rail) box(p1, cm - 0.04, Math.max(a0, next - 0.25), cm + 0.04, y + h - 0.04, y + h + 0.04, RAIL_PAINT, { bottom: true, top: h === BALUSTRADE.rail[1] });
  }
}

/** A stretch of Azur Point's shore, round the bluff: a cliff. Smuggler's Isle, a headland at the curb's height, has quay walls. */
function onBluff(bluff: Rise, s: Shore): boolean {
  return s.headland && bluff.within.some((r) => rectContains(r, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 1));
}

/** What the water leaves on a wall that stands in it: black weed up to the waterline, a green-brown stain over it, a pale line of salt. */
function waterline(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vStain;').replace('#include <project_vertex>', '#include <project_vertex>\nvStain = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vStain;').replace('#include <map_fragment>', `#include <map_fragment>
  {
    float along = vStain.x + vStain.z;
    // How high over the water, by a tide mark that wanders and runs down the wall in streaks.
    float up = vStain.y - ${WATER_Y.toFixed(1)} - 0.07 * sin( along * 0.9 ) - 0.05 * sin( along * 2.7 + 1.3 ) - 0.04 * sin( along * 9.1 );
    diffuseColor.rgb *= mix( vec3( 0.16, 0.19, 0.12 ), vec3( 1.0 ), smoothstep( 0.05, 0.42, up ) );
    diffuseColor.rgb *= 1.0 - 0.35 * ( 1.0 - smoothstep( 0.35, 0.95, up ) ) * ( 0.6 + 0.4 * sin( along * 5.3 ) * sin( along * 1.7 ) );
  }`);
  };
  mat.customProgramCacheKey = () => 'gta7-waterline';
  return mat;
}

/** Where a road crosses the shore, and this much (m) round it, the shore's wall ends under the road... */
const LANDING = 1;
/** The step (m) in which a slanting landing's sides are felt out. */
const SLANT_STEP = 0.2;
/** ...by this much (m), clear of a bridge's slab. */
const UNDER_ROAD = 0.05;

/** Where roads cross the shore: the bridges' carriageways and the county's two mouths. */
const landings = (world: StaticWorld): Array<{ frame: Frame; rect: Rect; y: number }> =>
  [...world.layout.decks.filter((d) => d.bridge && d.y < CURB_H / 2), ...world.roads.mouths.map((rect) => ({ frame: IDENTITY, rect, y: 0 }))];

/** How high a wall of the shore may stand at (x, z): under the road that crosses it there. */
function landingY(world: StaticWorld, x: number, z: number): number {
  const road = landings(world).find((d) => inPlanRect(d.frame, d.rect, x, z, LANDING));
  // A bridge over green banks lands at a slant, on a street that bends.
  return road ? road.y - UNDER_ROAD : world.layout.shape?.valley && world.roads.isOnRoad(x, z) ? -UNDER_ROAD : Infinity;
}

/** Where a street's sides cross a stretch of a green bank, to SLANT_STEP: m along it, on the road and off it. */
function roadEdges(world: StaticWorld, s: Shore): Array<[on: number, off: number]> {
  const out: Array<[number, number]> = [];
  if (!world.layout.shape?.valley) return out;
  const long = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
  const on = (t: number) => world.roads.isOnRoad(s.x0 + ((s.x1 - s.x0) * t) / long, s.z0 + ((s.z1 - s.z0) * t) / long);
  for (let t = 0; t < long; t += SLANT_STEP) {
    const next = Math.min(long, t + SLANT_STEP);
    if (on(t) !== on(next)) out.push(on(t) ? [t, next] : [next, t]);
  }
  return out;
}

/** How far (m) along a stretch of shore the sides of those roads cross it. */
function landingSides(world: StaticWorld, s: Shore): number[] {
  const long = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
  return roadEdges(world, s).map(([, off]) => off).concat(landings(world).flatMap(({ frame: f, rect: r }) => {
    const [px, qx, pz, qz] = [localX(f, s.x0, s.z0), localX(f, s.x1, s.z1), localZ(f, s.x0, s.z0), localZ(f, s.x1, s.z1)];
    return ([[px, qx, r.minX - LANDING], [px, qx, r.maxX + LANDING], [pz, qz, r.minZ - LANDING], [pz, qz, r.maxZ + LANDING]] as const).flatMap(([a, b, at]) => ((a < at) !== (b < at) ? [(long * (at - a)) / (b - a)] : []));
  }));
}

/** The quay walls along every stretch of shore but the rocks', each facing out over the water. */
function quayWalls(world: StaticWorld, shore: Shore[], walls: GeoBuilder): void {
  const uv = { kind: 'world', scale: 3 } as const;
  for (const s of shore) {
    // GeoBuilder.wall faces (-dz, dx) of the direction it runs in.
    const forward = -(s.z1 - s.z0) * s.nx + (s.x1 - s.x0) * s.nz > 0;
    const long = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
    const ts = [0, ...landingSides(world, s).filter((t) => t < long - 0.01).sort((p, q) => p - q), long].filter((t, i, all) => i === 0 || t > all[i - 1]! + 0.01);
    for (let i = 0; i + 1 < ts.length; i++) {
      const at = (t: number): [number, number] => [s.x0 + ((s.x1 - s.x0) * t) / long, s.z0 + ((s.z1 - s.z0) * t) / long];
      const y = Math.min(CURB_H, landingY(world, ...at((ts[i]! + ts[i + 1]!) / 2)));
      const [a, b] = forward ? [at(ts[i]!), at(ts[i + 1]!)] : [at(ts[i + 1]!), at(ts[i]!)];
      walls.wall(...a, ...b, SEABED_Y, y, uv);
    }
  }
}

/**
 * The rocky foreshore's boulders: per metre of shore, from `out` m off the wall across the band foreshoreReach gives,
 * their size (m), and the icosahedron detail of their shape. Bigger and higher round a headland.
 */
const RIPRAP = { perMetre: 1, out: 0.3, size: [0.9, 2.4], rise: 0, climb: 0, detail: 1 } as const;
/** Round a headland the heap also climbs `climb` m against the cliff for every metre the cliff stands over the curb. */
const HEADLAND_RIPRAP = { perMetre: 1.4, out: 0.2, size: [1.4, 3.6], rise: 0.5, climb: 0.15, detail: 1 } as const;
/** Before the sign that forbids to dive off the Bend's spur the water is free of them this far (m) to either side. */
const DIVE_CLEAR = 7;

/**
 * A scanned stone (scripts/assets/bake/crags.py), about a metre to each side and settled as `boulder` is; `fine` has 560 triangles,
 * the other 150. Undefined without the models.
 */
function scannedStone(seed: number, fine: boolean): THREE.BufferGeometry | undefined {
  const from = (assets.model('street.crags')?.scene.getObjectByName(`stone${seed % 4}_${fine ? 0 : 1}`) as THREE.Mesh | undefined)?.geometry;
  if (!from) return undefined;
  const pos = from.getAttribute('position');
  const at = new Float32Array(pos.count * 3);
  const [c, n] = [Math.cos(seed * 1.9), Math.sin(seed * 1.9)];
  for (let i = 0; i < pos.count; i++) at.set([c * pos.getX(i) + n * pos.getZ(i), pos.getY(i), c * pos.getZ(i) - n * pos.getX(i)], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setIndex(Array.from(from.index!.array));
  g.computeVertexNormals();
  return g;
}

/** A lumpy boulder: a scanned stone from detail 1 up, or else an icosahedron pushed in and out by a few seeded bumps, flat-shaded (Coyote Pass's walls take them too). */
export function boulder(seed: number, detail: number): THREE.BufferGeometry {
  const stone = detail > 0 ? scannedStone(seed, detail > 1) : undefined;
  if (stone) return stone;
  const rng = new Rng(seed);
  const bumps = Array.from({ length: 5 }, () => new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize().multiplyScalar(rng.range(0.15, 0.35)));
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    let r = 1;
    for (const b of bumps) r += b.length() * Math.max(0, p.dot(b) / b.length()) ** 3 - 0.08;
    // Finer knocks where the mesh has the points to carry them.
    if (detail > 1) r += 0.05 * Math.sin(p.x * 7.1 + seed) * Math.sin(p.y * 8.3 + seed * 1.7) + 0.045 * Math.abs(Math.sin(p.z * 5.7 + p.y * 4.1 + seed));
    p.multiplyScalar(r);
    // Flatter than tall, as boulders settle.
    p.y *= 0.62;
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  if (detail > 1) {
    // Rounded: its faces share their corners' normals.
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    const smooth = mergeVertices(g, 1e-4);
    smooth.computeVertexNormals();
    g.dispose();
    return smooth;
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Riprap: a rocky foreshore at the foot of the open coast's quay walls and round the headlands, so the shore reads as
 * a ragged line of rock and water rather than a ruled one. The harbour basin and the canal keep their plain stone
 * walls. Drawn only: the rocks stand in the water off the walls, where nothing walks.
 */
function revetments(view: CityView, shore: Shore[]): void {
  const rng = new Rng(0x7e55e1);
  const specs = [RIPRAP, HEADLAND_RIPRAP];
  const variants = specs.map((spec, k) => [boulder(11 + k, spec.detail), boulder(23 + k, spec.detail), boulder(37 + k, spec.detail)]);
  const placed: THREE.Matrix4[][][] = specs.map(() => [[], [], []]);
  const tints: THREE.Color[][][] = specs.map(() => [[], [], []]);
  const decks = view.world.layout.decks.filter((d) => d.bridge);
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const onto = bluffsOf(view.world.layout);
  const { spur } = view.world.layout.plan;
  for (const s of shore) {
    // None where the water is deep right under a bluff's brink.
    if (s.built || (onto && underBluff(onto, s) === 'deep')) continue;
    const len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
    const k = s.headland ? 1 : 0;
    const spec = specs[k]!;
    const reachAt = foreshoreReach(s);
    const count = Math.max(1, Math.round(len * spec.perMetre));
    for (let n = 0; n < count; n++) {
      const t = (n + rng.next()) / count;
      // Heaped: most boulders hug the wall, fewer reach the band's far edge.
      const f = rng.next() ** 1.5;
      const out = spec.out + reachAt(t * len) * f;
      const x = s.x0 + (s.x1 - s.x0) * t + s.nx * out;
      const z = s.z0 + (s.z1 - s.z0) * t + s.nz * out;
      const size = rng.range(spec.size[0], spec.size[1]) * (1 - 0.4 * f);
      const tall = Math.max(0, cliffTop(view.world, s, s.x0 + (s.x1 - s.x0) * t, s.z0 + (s.z1 - s.z0) * t) - CURB_H);
      const y = WATER_Y + rng.range(-0.35, 0.45) * size + (spec.rise + spec.climb * tall) * (1 - f);
      e.set(rng.range(-0.3, 0.3), rng.range(0, Math.PI * 2), rng.range(-0.3, 0.3));
      q.setFromEuler(e);
      const v = rng.int(0, 2);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(size * rng.range(0.9, 1.4), size, size * rng.range(0.9, 1.3)));
      const tint = new THREE.Color(0x7d766c).multiplyScalar(rng.range(0.75, 1.15)).lerp(new THREE.Color(0x5e564b), rng.next() * 0.5);
      // None under a bridge, whose deck lies lower than most of them stand, nor on the land where the shore turns in on itself.
      if (decks.some((d) => inPlanRect(d.frame, d.rect, x, z, size * 1.4)) || view.world.baseGround(x, z) > WATER_Y) continue;
      // Nor where one dives off the Bend's spur.
      if (spur && Math.abs(x - spur[0]) < DIVE_CLEAR + size && z < spur[1] + HEAD_BROW) continue;
      placed[k]![v]!.push(m);
      tints[k]![v]!.push(tint);
    }
  }
  const mat = withRockScan(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }));
  specs.forEach((spec, k) => {
    variants[k]!.forEach((near, v) => {
      const far = spec.detail > 0 ? boulder([11, 23, 37][v]! + k, 0) : near;
      // By cells, so that only the shore in view is drawn.
      const cells = new Map<string, number[]>();
      placed[k]![v]!.forEach((m, i) => {
        const key = spatialKey(m.elements[12]!, m.elements[14]!, view.chunkSize * 3);
        cells.set(key, [...(cells.get(key) ?? []), i]);
      });
      for (const list of cells.values()) {
        const mesh = new PropBatch(near, mat, list.length);
        list.forEach((i, n) => {
          mesh.setMatrixAt(n, placed[k]![v]![i]!);
          mesh.setColorAt(n, tints[k]![v]![i]!);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.receiveShadow = true;
        mesh.name = 'riprap';
        view.group.add(mesh);
        if (far !== near) view.rocks.push({ mesh, near, far });
      }
    });
  });
}

/**
 * The ground at the land's edge of shore `s` at (x, z): the top of its wall or cliff. (Not groundHeight: a millimetre in from one
 * side of a sharp corner is past the other, where that is the seabed.)
 */
function cliffTop(world: StaticWorld, s: Shore, x: number, z: number): number {
  return Math.min(CURB_H + riseAt(world.layout.rises, x - s.nx * 1e-3, z - s.nz * 1e-3), landingY(world, x, z));
}

/**
 * The cliff face's columns along the shore are the ground's lattice (ground.ts RISE_STEP), so its top meets the edge of
 * the ground drawn over the bluff vertex for vertex; its rows are at most CLIFF_ROW m tall, and between the columns at
 * either end and under its top edge it is pushed out over the water by up to CLIFF_RAG m, a ragged rock face.
 */
const CLIFF_STEP = 2;
const CLIFF_ROW = 2.5;
const CLIFF_RAG = 0.6;
/** The cliff rock: darker than the boulders heaped at its foot. */
const CLIFF_ROCK = 0x544c43;

/**
 * Azur Point's sides: rock from the seabed up to the ground at its edge, which climbs with the bluff, flat shaded like
 * the boulders (their material, in a darker rock) and batched in cells like the city's other shadow casters.
 */
function cliffs(view: CityView, shore: Shore[]): void {
  const g = new GeoBuilder(false);
  const rng = new Rng(0xc11ff5);
  for (const s of shore) {
    const long = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
    const [dx, dz] = [(s.x1 - s.x0) / long, (s.z1 - s.z0) / long];
    // Its columns stand where it crosses the lattice's lines, as the corners of the ground's edge do (shoreLand.ts): elsewhere
    // the sea showed through between the two.
    const at = [0, long, ...roadEdges(view.world, s).flat()];
    for (const [p, d] of [[s.x0, dx], [s.z0, dz]] as const) if (Math.abs(d) > 1e-6) {
      const [lo, hi] = [Math.min(p, p + d * long), Math.max(p, p + d * long)];
      for (let v = (Math.floor(lo / CLIFF_STEP) + 1) * CLIFF_STEP; v < hi; v += CLIFF_STEP) at.push((v - p) / d);
    }
    const ts = at.sort((p, q) => p - q).filter((t, i, all) => i === 0 || t - all[i - 1]! > 1e-4);
    ts[ts.length - 1] = long;
    // GeoBuilder.wall's winding: the face looks to (-dz, dx) of the way the columns run; turn them to face the water.
    if (-dz * s.nx + dx * s.nz < 0) ts.reverse();
    const cols = ts.map((t) => {
      const [x, z] = [s.x0 + dx * t, s.z0 + dz * t];
      return { x, z, top: cliffTop(view.world, s, x, z) };
    });
    const rows = Math.ceil((Math.max(...cols.map((c) => c.top)) - SEABED_Y) / CLIFF_ROW);
    const pts = cols.map((c, i) =>
      Array.from({ length: rows + 1 }, (_, k) => {
        const rag = i === 0 || i === cols.length - 1 || k === rows ? 0 : rng.next() * CLIFF_RAG;
        return [c.x + s.nx * rag, SEABED_Y + ((c.top - SEABED_Y) * k) / rows, c.z + s.nz * rag] as const;
      }),
    );
    for (let i = 0; i + 1 < pts.length; i++) {
      for (let k = 0; k < rows; k++) g.quad(...pts[i]![k]!, ...pts[i + 1]![k]!, ...pts[i + 1]![k + 1]!, ...pts[i]![k + 1]!, [0, 0, 1, 0, 1, 1, 0, 1]);
    }
  }
  view.add(g.build(), withRockScan(new THREE.MeshStandardMaterial({ color: CLIFF_ROCK, roughness: 0.95, flatShading: true }), true), { shadow: true, name: 'cliffs' });
}
