// Les Collines County's roads: asphalt ribbons along each road's centre line, mitred at its bends, gravel shoulders either
// side of them, a pad on every junction, and the links' mouths through the promenade (the causeway's and the highway's
// ribbons run on to the gateways' boxes); white edge lines, the highway's dashed lane lines, a dashed yellow centre line
// (a double solid one round the highway's bends) and stop lines at the signals. Flush with the ground, so the paint sits
// just over the asphalt, the asphalt just over the gravel and the gravel just over the grass. A few thousand triangles in
// all: one mesh each, as the city's roads and paint.

import * as THREE from 'three';
import { CROSSWALK_W, LANE_W } from '../../world/constants';
import { onCountyLand } from '../../world/country';
import { CROWN_EAST } from '../../world/country/crownRoute';
import { CREEK_NORTH, CREEK_SOUTH, CREEK_STEP, CREEK_X, creekRise } from '../../world/country/creekBridges';
import { narrowsRise, SPAN, SPAN_STEP } from '../../world/country/narrows';
import { DOWNTOWN_ROADS, onDowntown } from '../../world/country/downtown';
import { INLET_JUNCTIONS, INLET_ROADS } from '../../world/country/inletRoads';
import { WEST_BOX, WEST_ROADS } from '../../world/country/westCity';
import { mkRect, rectContains } from '../../world/layout';
import type { RoadNode } from '../../world/roads';
import { quadLine } from '../city/shared';
import { Rng } from '../../core/rng';
import { PASS_STATION } from '../../world/energy';
import { setGroundAttribute, type GroundRange } from '../city/surfaces';
import { GeoBuilder } from '../geo';
import { COUNTRY_CELL } from '../quality';
import type { CountryView } from './index';
import { SPILL, withDirtScan } from './dirt';
import { serviceMarkings } from './gasGrits';
import { withHighway, withWornPaint } from './highway';
import { spillOf } from './kit';
import { SHOULDER } from './land';
import { downtownPaint } from './harbour';
import { southbankPaint } from './westCity';

/** Heights (m) of the asphalt and the paint over the flush ground. */
const ASPHALT_Y = 0.012;
const PAINT_Y = 0.024;
/**
 * The gravel shoulders' height over the ground, and how far out (m) from the asphalt they are laid: SHOULDER m of gravel, then
 * SPILL m that the ground's shader frays into the grass (dirt.ts).
 */
const SHOULDER_Y = 0.006;
const SHOULDER_OUT = SHOULDER + SPILL;
/** ...and how far in over the asphalt's edge and its white line, frayed there too, at its inner edge this high. */
const SHOULDER_LAP = 0.8;
const LAP_Y = 0.03;
/** Crushed limestone, paler and greyer than the yards' earth. */
const GRAVEL_TONE = [1.02, 1.13, 1.28, 2.7] as const;
/** The longest straight piece (m) of a curve as it is drawn. */
const ARC_STEP = 4;
/** A shoulder's longest piece (m) along the road: short enough to stop near where the land does. */
const SHOULDER_STEP = 12;
/** A dashed line's dash and gap (m). */
const DASH = 3;
const GAP = 6;

interface Vertex {
  x: number;
  z: number;
  /** The unit right normal of the line through it, lengthened to keep the width at a mitred bend. */
  rx: number;
  rz: number;
  /** Distance along the road from the run's first vertex. */
  s: number;
  /** The radius of the curve the stretch after it lies on. */
  radius: number;
}

export function buildCountryRoads(view: CountryView): void {
  const roads = view.world.roads;
  const surfaces = view.city.ground;
  // Keep the extra city blocks and road markings out of the draws for the rest of the county.
  const batch = () => ({ asphalt: new GeoBuilder(false), ranges: [] as GroundRange[], white: new GeoBuilder(false), yellow: new GeoBuilder(false) });
  const county = batch(), southbank = batch();
  const uv = { kind: 'world', scale: surfaces.tile('road') } as const;
  const gravel = new GeoBuilder(false);
  // For each vertex how far in it lies from the gravel's outer edge and from the one over the asphalt.
  const gravelIn: number[] = [];
  const lap = spillOf(view) ? SHOULDER_LAP : 0.05;
  const dirtUv = { kind: 'world', scale: surfaces.tile('plain') } as const;
  const land = (x: number, z: number) => onCountyLand(view.world.layout.country, x, z);
  const outer = (n: RoadNode) => n.i < 0;
  // A gateway's own box in the city reaches as far west as the avenue it stands on is wide.
  const avenue = view.world.layout.vLines[0]!.width / 2;
  for (const { road, nodes } of roads.outerRoads) {
    const urban = WEST_ROADS.includes(road) || INLET_ROADS.includes(road) || DOWNTOWN_ROADS.includes(road);
    const { asphalt, ranges, white, yellow } = urban ? southbank : county;
    const half = road.width / 2;
    // The road in runs between its junctions (and gateways), each a chain of straight stretches through bends.
    let run: RoadNode[] = [roads.nodes[nodes[0]!]!];
    const runs: RoadNode[][] = [];
    for (let k = 1; k < nodes.length; k++) {
      const n = roads.nodes[nodes[k]!]!;
      run.push(n);
      if (!roads.isBend(n)) {
        runs.push(run);
        run = [n];
      }
    }
    for (const r of runs) {
      // Match Southbank's mitred kerbs at every bend. The rural roads have rounded gravel shoulders.
      const city = urban || (road.name === 'Pacific Way' && r[r.length - 1]!.x <= SPAN.minX);
      const pts = runVertices(r, city ? [] : road.radii.slice(nodes.indexOf(r[0]!.id)), roads.isBend.bind(roads));
      const first = r[0]!;
      const last = r[r.length - 1]!;
      // Start and end at a junction's box: a county junction's pad, a gateway's own box in the city.
      const box = (n: RoadNode) => (outer(n) ? n.halfX : avenue);
      const s0 = box(first);
      const total = pts[pts.length - 1]!.s;
      const s1 = total - box(last);
      // The climbing part of Pacific Way is painted directly on the mountain triangles.
      // Stop the flat ribbons at the two tangent joints, leaving both junctions intact.
      const pass = road.name === 'Pacific Way' && first.x < SPAN.minX && last.x > CROWN_EAST;
      const west = SPAN.maxX - first.x, east = total - (last.x - CROWN_EAST);
      const pieces = pass ? [[s0, west], [east, s1]] as const : [[s0, s1]] as const;
      for (const [a, b] of pieces) {
        ribbon(asphalt, ranges, pts, a, b, -half, half, ASPHALT_Y, uv);
        if (!city) for (const [o0, o1] of [[-half - SHOULDER_OUT, -half + lap], [half - lap, half + SHOULDER_OUT]] as const) shoulder(gravel, gravelIn, land, pts, a, b, o0, o1, dirtUv.scale);
        for (const o of [-(half - 0.35), half - 0.35]) line(white, pts, a, b, o, 0.1, false);
      }
      const centre = s0 + CROSSWALK_W;
      const stop = s1 - CROSSWALK_W;
      if (road.lanes === 2) {
        for (const o of [-LANE_W, LANE_W]) line(white, pts, centre, stop, o, 0.1, true);
        // Double solid round the bends, dashed along the straights.
        for (const o of [-0.18, 0.18]) line(yellow, pts, centre, stop, o, 0.12, false, (v) => v.radius < Infinity);
        line(yellow, pts, centre, stop, 0, 0.13, true, (v) => v.radius === Infinity);
      } else {
        for (const [a, b] of pieces) line(yellow, pts, Math.max(centre, a), Math.min(stop, b), 0, 0.13, true);
      }
      // Stop lines at a county junction's signal or stop sign, across the half coming in.
      const stopFrom = (n: RoadNode, from: RoadNode) => n.signal || (n.stops & (1 << n.neighbors.indexOf(from.id))) !== 0;
      if (stopFrom(last, r[r.length - 2]!) && outer(last)) line(white, pts, stop - 0.3, stop + 0.15, half / 2 - 0.1, half - 0.7, false, undefined, true);
      if (stopFrom(first, r[1]!) && outer(first)) line(white, pts, centre - 0.15, centre + 0.3, -(half / 2 - 0.1), half - 0.7, false, undefined, true);
    }
  }
  // A pad on every county junction.
  for (const n of roads.nodes.slice(roads.gridNodeCount)) {
    if (roads.isBend(n)) continue;
    const urban = rectContains(WEST_BOX, n.x, n.z) || onDowntown(n.x, n.z) || INLET_JUNCTIONS.some(p => n.x === p.x && n.z === p.z);
    (urban ? southbank : county).asphalt.flat(n.x - n.halfX, n.z - n.halfZ, n.x + n.halfX, n.z + n.halfZ, ASPHALT_Y, uv);
    if (!urban) padShoulders(gravel, gravelIn, land, n, dirtUv.scale);
  }
  passApron(county.asphalt, gravel, gravelIn, 1 / uv.scale, 1 / dirtUv.scale);
  const roadMat = withHighway(surfaces.patch(view.city.wet.patch(surfaces.material('road')), 'road'));
  roadMat.polygonOffset = true;
  roadMat.polygonOffsetFactor = -1;
  roadMat.polygonOffsetUnits = -1;
  const gravelMat = withDirtScan(surfaces.patch(view.city.wet.patch(surfaces.material('plain', 'dirt'), true), 'plain'), true, GRAVEL_TONE);
  gravelMat.polygonOffset = true;
  gravelMat.polygonOffsetFactor = -1;
  gravelMat.polygonOffsetUnits = -1;
  view.add(setGroundAttribute(gravel.build(), [{ start: 0, end: gravelIn.length / 2, fill: (() => { let i = 0; return (_x, _y, _z, out) => { out[0] = gravelIn[i++]!; out[1] = gravelIn[i++]!; out[2] = out[3] = 99; }; })() }]), gravelMat, { name: 'country-shoulders', split: false });
  const paint = (color: number) => withWornPaint(view.city.wet.patch(new THREE.MeshStandardMaterial({ color, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  const whiteMat = paint(0xe6e6e0), yellowMat = paint(0xe8b923);
  serviceMarkings(county.yellow);
  southbankPaint(southbank.white);
  if (view.world.layout.plan.name === 'lakefront') downtownPaint(county.white);
  for (const [key, { asphalt, ranges, white, yellow }] of [['country', county], ['southbank', southbank]] as const) {
    view.add(setGroundAttribute(asphalt.build(), ranges), roadMat, { name: key + '-roads', split: false });
    view.add(white.build(), whiteMat, { name: key + '-markings-white', split: false });
    view.add(yellow.build(), yellowMat, { name: key + '-markings-yellow', split: false });
  }
}

/** A run's vertices with their mitred right normals and distances along it, and the curves' own between them; `radii` from the run's first stretch on. */
function runVertices(run: RoadNode[], radii: number[], isBend: (n: RoadNode) => boolean): Vertex[] {
  const out: Vertex[] = [];
  let s = 0;
  for (let k = 0; k < run.length; k++) {
    const n = run[k]!;
    const prev = run[k - 1];
    const next = run[k + 1];
    const dir = (p: RoadNode, q: RoadNode) => {
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      return { x: (q.x - p.x) / l, z: (q.z - p.z) / l };
    };
    const din = prev ? dir(prev, n) : dir(n, next!);
    const dout = next && isBend(n) ? dir(n, next) : din;
    const ux = din.x + dout.x;
    const uz = din.z + dout.z;
    const l = Math.hypot(ux, uz);
    // The mitre: the mean direction's normal, longer by 1 / cos(half the turn).
    const stretch = 1 / Math.sqrt((din.x * dout.x + din.z * dout.z + 1) / 2);
    if (prev) s += Math.hypot(n.x - prev.x, n.z - prev.z);
    const radius = radii[k] ?? Infinity;
    out.push({ x: n.x, z: n.z, rx: (-uz / l) * stretch, rz: (ux / l) * stretch, s, radius });
    if (!next || radius === Infinity) continue;
    // On a curve: the arc through both ends, on the side the road turns to, not its chord, so that neither the edge nor the
    // lines have corners. (The lanes run along the chords, up to 0.6 m inside it.)
    const chord = Math.hypot(next.x - n.x, next.z - n.z);
    const d = dir(n, next);
    const after = run[k + 2];
    const turn = (p: { x: number; z: number }, q: { x: number; z: number }) => p.x * q.z - p.z * q.x;
    const way = Math.sign((prev ? turn(din, d) : 0) + (after ? turn(d, dir(next, after)) : 0));
    const steps = Math.ceil(chord / ARC_STEP);
    if (way === 0 || chord >= radius) continue;
    const reach = Math.asin(chord / 2 / radius);
    const [cx, cz] = [(n.x + next.x) / 2 - d.z * way * radius * Math.cos(reach), (n.z + next.z) / 2 + d.x * way * radius * Math.cos(reach)];
    for (let i = 1; i < steps; i++) {
      const a = reach * ((2 * i) / steps - 1);
      // Out from the middle of the circle, and the right of the way along it.
      const [ox, oz] = [d.z * way * Math.cos(a) + d.x * Math.sin(a), -d.x * way * Math.cos(a) + d.z * Math.sin(a)];
      out.push({ x: cx + ox * radius, z: cz + oz * radius, rx: -ox * way, rz: -oz * way, s: s + (chord * i) / steps, radius });
    }
  }
  return out;
}

/** The point `s` along the run, offset `o` to its right (mitred at the vertices, straight between them). */
function at(pts: Vertex[], s: number, o: number): { x: number; y: number; z: number; k: number } {
  let k = 0;
  while (k < pts.length - 2 && pts[k + 1]!.s < s) k++;
  const a = pts[k]!;
  const b = pts[k + 1]!;
  const t = (s - a.s) / (b.s - a.s);
  const x = a.x + (b.x - a.x) * t + (a.rx + (b.rx - a.rx) * t) * o;
  const z = a.z + (b.z - a.z) * t + (a.rz + (b.rz - a.rz) * t) * o;
  return { x, y: z >= SPAN.minZ && z <= SPAN.maxZ ? narrowsRise(x) : creekRise(x, z), z, k };
}

/**
 * The run's surface from s0 to s1 between offsets o0 and o1 (to its right), a quad per stretch and per CountryView
 * cell it crosses, with lane wear.
 */
function ribbon(g: GeoBuilder, ranges: GroundRange[], pts: Vertex[], s0: number, s1: number, o0: number, o1: number, y: number, uv: { kind: 'world'; scale: number }): void {
  const cuts = [s0, s1, ...pts.map((p) => p.s).filter((s) => s > s0 && s < s1)];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1]!;
    const b = pts[k]!;
    if (a.s >= s1 || b.s <= s0) continue;
    // Pacific Way crosses in a single straight stretch. Follow the curved deck between the two ends.
    if (a.x <= SPAN.minX && b.x >= SPAN.maxX && a.z === b.z && a.z >= SPAN.minZ && a.z <= SPAN.maxZ) {
      for (let x = SPAN.minX; x <= SPAN.maxX; x += SPAN_STEP) cuts.push(a.s + x - a.x);
    } else if (a.x === b.x && a.z <= CREEK_NORTH && b.z >= CREEK_SOUTH && CREEK_X.some(x => x === a.x)) {
      for (let z = CREEK_NORTH; z <= CREEK_SOUTH; z += CREEK_STEP) cuts.push(a.s + z - a.z);
    }
    for (const [p, q] of [[a.x, b.x], [a.z, b.z]] as const) {
      for (let c = Math.ceil(Math.min(p, q) / COUNTRY_CELL) * COUNTRY_CELL; c < Math.max(p, q); c += COUNTRY_CELL) {
        const s = a.s + ((b.s - a.s) * (c - p)) / (q - p);
        if (s > s0 && s < s1) cuts.push(s);
      }
    }
  }
  cuts.sort((p, q) => p - q);
  const half = (o1 - o0) / 2;
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1]!;
    const b = cuts[i]!;
    if (b - a < 1e-6) continue; // A grade sample can also be a cell boundary.
    const al = at(pts, a, o0);
    const ar = at(pts, a, o1);
    const bl = at(pts, b, o0);
    const br = at(pts, b, o1);
    const s = 1 / uv.scale;
    const start = g.vertexCount;
    g.quad(ar.x, ar.y + y, ar.z, br.x, br.y + y, br.z, bl.x, bl.y + y, bl.z, al.x, al.y + y, al.z, [ar.x * s, -ar.z * s, br.x * s, -br.z * s, bl.x * s, -bl.z * s, al.x * s, -al.z * s]);
    // Lane wear: across from the centre line, along from either end of the run, and the half width.
    const across = [half, half, -half, -half];
    const along = [a, b, b, a];
    let v = 0;
    ranges.push({
      start,
      end: g.vertexCount,
      fill: (_x, _y, _z, out) => {
        out[0] = across[v]!;
        out[1] = along[v]! - s0;
        out[2] = s1 - along[v]!;
        out[3] = half;
        v++;
      },
    });
  }
}

/**
 * Gravel along the run from s0 to s1 between offsets o0 and o1, in pieces from vertex to vertex of SHOULDER_STEP m at most,
 * each laid only where all of it is on the county's `land`: none on the links' spans over the water or through the city's
 * promenade. `inside` gets how far in from its two edges each vertex lies. A piece that runs off the land is laid metre by metre up to its edge.
 */
function shoulder(g: GeoBuilder, inside: number[], land: (x: number, z: number) => boolean, pts: Vertex[], s0: number, s1: number, o0: number, o1: number, tile: number): void {
  const on = (p: { x: number; z: number }) => land(p.x, p.z);
  const k = 1 / tile;
  const across = Math.abs(o1 - o0);
  const wide = across - SPILL;
  const right = Math.abs(o1) > Math.abs(o0);
  const laps = across > SHOULDER_OUT + 0.1;
  const [y0, y1] = !laps ? [SHOULDER_Y, SHOULDER_Y] : right ? [LAP_Y, SHOULDER_Y] : [SHOULDER_Y, LAP_Y];
  // The fray eats as far as SPILL: over the asphalt that is no more than the lap.
  const over = laps ? (across * SPILL) / (across - SHOULDER_OUT) - SPILL : 99;
  // Cut at every vertex of the run, so a piece never chords across a bend, and every SHOULDER_STEP m between.
  const cuts = [s0, s1, ...pts.map((p) => p.s).filter((s) => s > s0 && s < s1)].sort((p, q) => p - q);
  const at0 = [...cuts];
  for (let i = 1; i < at0.length; i++) for (let s = at0[i - 1]! + SHOULDER_STEP; s < at0[i]! - 1; s += SHOULDER_STEP) cuts.push(s);
  cuts.sort((p, q) => p - q);
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1]!;
    const b = cuts[i]!;
    const piece = (a: number, b: number): boolean => {
      const q = [at(pts, a, o1), at(pts, b, o1), at(pts, b, o0), at(pts, a, o0)] as const;
      if (!q.every(on)) return false;
      g.quad(q[0].x, y1, q[0].z, q[1].x, y1, q[1].z, q[2].x, y0, q[2].z, q[3].x, y0, q[3].z, q.flatMap((p) => [p.x * k, -p.z * k]));
      const [outer, inner] = [[-SPILL, over], [wide, laps ? -SPILL : 99]] as const;
      const [i0, i1] = right ? [inner, outer] : [outer, inner];
      inside.push(...i1, ...i1, ...i0, ...i0);
      return true;
    };
    if (piece(a, b)) continue;
    for (let s = a; s < b - 1e-6; s += 1) piece(s, Math.min(b, s + 1));
  }
}

/**
 * Gravel round a junction's pad on the sides no road leaves it by (the far side of a T), as wide as the roads' and running on
 * past the pad's corners to meet the roads' shoulders, laid only where it is on the county's `land`.
 */
function padShoulders(g: GeoBuilder, inside: number[], land: (x: number, z: number) => boolean, n: RoadNode, tile: number): void {
  const k = 1 / tile;
  const { x, z, halfX: hx, halfZ: hz } = n;
  const w = SHOULDER_OUT;
  // By the node's slots: north (-z), east, south, west.
  const sides = [
    mkRect(x - hx - w, z - hz - w, x + hx + w, z - hz),
    mkRect(x + hx, z - hz - w, x + hx + w, z + hz + w),
    mkRect(x - hx - w, z + hz, x + hx + w, z + hz + w),
    mkRect(x - hx - w, z - hz - w, x - hx, z + hz + w),
  ];
  sides.forEach((r, slot) => {
    if (n.neighbors[slot]! >= 0) return;
    if (![[r.minX, r.minZ], [r.maxX, r.minZ], [r.maxX, r.maxZ], [r.minX, r.maxZ]].every(([px, pz]) => land(px!, pz!))) return;
    g.quad(r.minX, SHOULDER_Y, r.maxZ, r.maxX, SHOULDER_Y, r.maxZ, r.maxX, SHOULDER_Y, r.minZ, r.minX, SHOULDER_Y, r.minZ, [r.minX * k, -r.maxZ * k, r.maxX * k, -r.maxZ * k, r.maxX * k, -r.minZ * k, r.minX * k, -r.minZ * k]);
    // In from the outer side: the vertices go round from the south-west corner.
    const out = [[1, 1, 0, 0], [0, 1, 1, 0], [0, 0, 1, 1], [1, 0, 0, 1]][slot]!;
    inside.push(...out.flatMap((inner) => [inner ? SHOULDER : -SPILL, 99]));
  });
}

/** Valley Cross's apron: asphalt with a crumbled edge, and the gravel it has shed trodden out over the grass. */
function passApron(asphalt: GeoBuilder, g: GeoBuilder, inside: number[], k: number, kg: number): void {
  const [x0, z0, x1, z1] = [PASS_STATION.x - 11.3, PASS_STATION.z - 13.2, PASS_STATION.x + 18, PASS_STATION.z + 13.2];
  const rng = new Rng(4471);
  const rim: Array<[number, number]> = [];
  const side = (ax: number, az: number, bx: number, bz: number) => {
    const l = Math.hypot(bx - ax, bz - az), n = Math.round(l / 0.45);
    for (let i = 0; i < n; i++) {
      // Out by a wandering hand's breadth, with a bite out of it here and there.
      const t = i / n, s = t * l;
      const out = 0.16 * Math.sin(s * 0.83) + 0.1 * Math.sin(s * 2.3 + ax) + rng.range(-0.09, 0.09) - (rng.chance(0.07) ? 0.32 : 0);
      rim.push([ax + (bx - ax) * t + ((bz - az) / l) * out, az + (bz - az) * t - ((bx - ax) / l) * out]);
    }
  };
  side(x0, z0, x1, z0);
  side(x1, z0, x1, z1);
  side(x1, z1, x0, z1);
  side(x0, z1, x0, z0);
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const y = 0.029;
  rim.forEach(([ax, az], i) => {
    const [bx, bz] = rim[(i + 1) % rim.length]!;
    asphalt.quad(cx, y, cz, bx, y, bz, ax, y, az, ax, y, az, [cx * k, -cz * k, bx * k, -bz * k, ax * k, -az * k, ax * k, -az * k]);
  });
  // The gravel under it, out past its edge as the roads' shoulders go; the road's own lies along the fourth side.
  const [r, w] = [0.8, SHOULDER_OUT];
  const band = (minX: number, minZ: number, maxX: number, maxZ: number, out: readonly number[]) => {
    const gy = 0.019;
    g.quad(minX, gy, maxZ, maxX, gy, maxZ, maxX, gy, minZ, minX, gy, minZ, [minX * kg, -maxZ * kg, maxX * kg, -maxZ * kg, maxX * kg, -minZ * kg, minX * kg, -minZ * kg]);
    inside.push(...out.flatMap((v) => [v ? SHOULDER : -SPILL, 99]));
  };
  band(x0 - w, z0 - w, x1, z0 + r, [1, 1, 0, 0]);
  band(x0 - w, z1 - r, x1, z1 + w, [0, 0, 1, 1]);
  band(x0 - w, z0 + r, x0 + r, z1 - r, [0, 1, 1, 0]);
}

/**
 * A line of paint `width` m wide `o` m right of the run's centre line from s0 to s1 (dashed, or only along the stretches
 * `where` holds); `across` turns it into a bar across the road from offset o - width / 2 to o + width / 2, s0 to s1 deep.
 */
function line(g: GeoBuilder, pts: Vertex[], s0: number, s1: number, o: number, width: number, dashed: boolean, where?: (v: Vertex) => boolean, across = false): void {
  if (across) {
    const half = width / 2;
    const p = at(pts, (s0 + s1) / 2, o - half);
    const q = at(pts, (s0 + s1) / 2, o + half);
    quadLine(g, p.x, p.z, q.x, q.z, s1 - s0, PAINT_Y);
    return;
  }
  const step = dashed ? DASH + GAP : 2;
  for (let s = s0; s < s1 - 0.01; s += step) {
    const e = Math.min(s1, s + (dashed ? DASH : step));
    const p = at(pts, s, o);
    if (where && !where(pts[p.k]!)) continue;
    const q = at(pts, e, o);
    quadLine(g, p.x, p.z, q.x, q.z, width, PAINT_Y + p.y, PAINT_Y + q.y);
  }
}
