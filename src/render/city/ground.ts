// Ground: sidewalks, lots, promenade.

import * as THREE from 'three';
import { CROSSWALK_W, CURB_H, SIDEWALK_W } from '../../world/constants';
import { IDENTITY, inPlanRect, rectCentre, toWorld, worldBounds, worldX, worldZ, type Frame } from '../../world/frame';
import { cellBlock, mkRect, rectContains, rectsMinus, rectsOverlap, waterAt, type Block, type CityLayout, type GroundKind, type GroundPatch, type Rect } from '../../world/layout';
import { crossing, offsetLine } from '../../world/outline';
import type { RoadNetwork } from '../../world/roads';
import type { PlanDrive } from '../../world/streets';
import { riseAt, riseBounds } from '../../world/terrain';
import { GeoBuilder } from '../geo';
import { Flats, type FlatVertex } from './flats';
import type { CityView } from './index';
import { dockLight } from './dockLight';
import { dockYards } from './dockPlan';
import { DOCK_GROUND, dockYardMaterial, yardValues } from './dockYard';
import { lotSeed, PAINT_BAY } from './groundDetail';
import { paintLine } from './roads';
import { addParkGround, parkOf, parkValues, PARK_GROUND } from './parkGround';
import { groundPlan } from './parkMap';
import { louYardRect } from './louYard';
import { promenadeMaterial, promenadePlan, strips } from './promenade';
import { armAt, Band, courseAt, Curve, inRing, kerbOf, KerbLine, streetArms, blockRound, type P } from './shapes';
import { kerbCode, LAWN_OVERHANG, NO_EDGE, setGroundAttribute, type GroundDetail, type GroundRange } from './surfaces';
import { KERBSTONE_W, vergesOf, wedgesOf, type Wedge } from './verges';

type Four = readonly [number, number, number, number];

const GROUND_TEX: Record<GroundKind, 'grass' | 'plaza' | 'asphalt' | 'dirt'> = {
  grass: 'grass',
  yard: 'grass',
  plaza: 'plaza',
  parking: 'asphalt',
  dirt: 'dirt',
};

const DETAIL: Record<'grass' | 'plaza' | 'asphalt' | 'dirt', GroundDetail> = { grass: 'grass', plaza: 'paving', asphalt: 'lot', dirt: 'plain' };

/** How far (m) a point of a plan lies in from the four sides of `r`: minX, maxX, minZ, maxZ. */
const insideOf = (r: Rect, x: number, z: number): Four => [x - r.minX, r.maxX - x, z - r.minZ, r.maxZ - z];

/** A lawn's corner this near (m) a path or a plaza is where people cut across it. */
const PATH_NEAR = 1;
/**
 * Which corners of a lawn meet a path (a plaza or dirt patch within PATH_NEAR): 1 or 0 for (minX, minZ), (maxX, minZ),
 * (minX, maxZ), (maxX, maxZ). High wears those to earth.
 */
export function lawnPathCorners(r: Rect, ground: ReadonlyArray<{ kind: GroundKind; rect: Rect }>): Four {
  const meets = (x: number, z: number) =>
    ground.some((q) => (q.kind === 'plaza' || q.kind === 'dirt') && x >= q.rect.minX - PATH_NEAR && x <= q.rect.maxX + PATH_NEAR && z >= q.rect.minZ - PATH_NEAR && z <= q.rect.maxZ + PATH_NEAR) ? 1 : 0;
  return [meets(r.minX, r.minZ), meets(r.maxX, r.minZ), meets(r.minX, r.maxZ), meets(r.maxX, r.maxZ)];
}

/** Lattice (m) of the ground drawn over a rise: the sim's cosine slopes stay within a centimetre of its triangles. */
const RISE_STEP = 2;

/** A tactile pad runs from just behind the kerbstones to this far (m) from the kerb, along the crossing short of its stripes' ends. */
export const TACTILE_TO = 0.95;
const TACTILE_FROM = KERBSTONE_W + 0.04;
const TACTILE_INSET = 0.4;

/** A tactile pad on the sidewalk at both ends of every zebra crossing that lands on one (not a bridge's or the sea's side). */
export function tactilePads(layout: CityLayout, roads: RoadNetwork): Band[] {
  const out: Band[] = [];
  const ring = outerRing(layout);
  const arms = streetArms(layout);
  for (const n of roads.gridNodes) {
    for (const arm of arms[n.id]!) {
      if (!arm) continue;
      // As the zebra in roads.ts: CROSSWALK_W along the road from where the junction ends, across the road's full width.
      const [e0, e1] = [arm.trim + TACTILE_INSET, arm.trim + CROSSWALK_W - TACTILE_INSET];
      for (const side of [-1, 1]) {
        const on = armAt(arm, (e0 + e1) / 2, side * (arm.half + (TACTILE_FROM + TACTILE_TO) / 2));
        const line = layout.blocks.map(kerbOf).find((k) => inRing(k.pts, on.x, on.z) && k.near(on.x, on.z).right < SIDEWALK_W) ?? (onRing(layout, roads, on) ? ring : null);
        if (!line) continue;
        const a = armAt(arm, e0, side * arm.half);
        const b = armAt(arm, e1, side * arm.half);
        const [sa, sb] = [line.near(a.x, a.z).s, line.near(b.x, b.z).s];
        out.push(new Band(line, Math.min(sa, sb), Math.max(sa, sb), TACTILE_FROM, TACTILE_TO));
      }
    }
  }
  return out;
}

const rings = new WeakMap<CityLayout, KerbLine>();
/** The ring road's outer kerb, its pavement outside. */
function outerRing(layout: CityLayout): KerbLine {
  let k = rings.get(layout);
  if (!k) {
    const b = layout.bounds;
    rings.set(layout, (k = new KerbLine(Float64Array.of(b.cityMinX, b.cityMinZ, b.cityMinX, b.cityMaxZ, b.cityMaxX, b.cityMaxZ, b.cityMaxX, b.cityMinZ))));
  }
  return k;
}

/** Whether there is pavement at p outside the ring road: short of the water and the county roads' mouths. */
function onRing(layout: CityLayout, roads: RoadNetwork, p: P): boolean {
  const b = layout.bounds;
  const out = Math.max(b.cityMinX - p.x, p.x - b.cityMaxX, b.cityMinZ - p.z, p.z - b.cityMaxZ);
  return out > 0 && out < SIDEWALK_W && !waterAt(layout, p.x, p.z) && !roads.mouths.some((m) => rectContains(m, p.x, p.z));
}

/** The kerbstone strip along each side of a county road's mouth through the promenade: the band and its joint. */
const MOUTH_BAND = KERBSTONE_W + 0.04;
/** Paving with no kerb near it lies this far (m) in from one. */
const NO_KERB = 50;

/** Which of a quay strip's sides run along a road: only those are kerbs, not the water's edge or the seams where strips abut. minX, minZ, maxX, maxZ. */
export function quayKerbs(r: Rect, roadRects: readonly Rect[]): [boolean, boolean, boolean, boolean] {
  const touches = (along: 'x' | 'z', at: number, lo: number, hi: number) =>
    roadRects.some((q) => (along === 'z' ? (Math.abs(q.maxX - at) < 0.01 || Math.abs(q.minX - at) < 0.01) && Math.min(q.maxZ, hi) - Math.max(q.minZ, lo) > 0.01 : (Math.abs(q.maxZ - at) < 0.01 || Math.abs(q.minZ - at) < 0.01) && Math.min(q.maxX, hi) - Math.max(q.minX, lo) > 0.01));
  return [touches('z', r.minX, r.minZ, r.maxZ), touches('x', r.minZ, r.minX, r.maxX), touches('z', r.maxX, r.minZ, r.maxZ), touches('x', r.maxZ, r.minX, r.maxX)];
}

/** Lays a kerb's pavement (`id`: its own number, for the slabs' tones): slabs counted from its corners, each quad's distance from its own piece of the kerb. */
export function paveKerb(walk: Flats, line: KerbLine, y: number, walled: boolean, id: number): void {
  for (const c of line.courses()) {
    const code = kerbCode({ seed: 8 * id + c.seed, into: c.into, walled, pad: false });
    const st = line.stations(c.from, c.to);
    for (let k = 0; k + 1 < st.length; k++) {
      const [sa, sb] = [st[k]!, st[k + 1]!];
      const [a, b, bi, ai] = [line.at(sa), line.at(sb), line.backAt(sb), line.backAt(sa)];
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l < 1e-6) continue;
      const vertex = (p: P, s: number): FlatVertex => {
        const d = ((p.z - a.z) * (b.x - a.x) - (p.x - a.x) * (b.z - a.z)) / l;
        const { u, v } = courseAt(c, s, p.x, p.z, d);
        return { ...p, a: [d, u, v, code] };
      };
      walk.face([vertex(a, sa), vertex(b, sb), vertex(bi, sb), vertex(ai, sa)], y);
    }
  }
}

/** Lays a band of a pavement, `at` giving each corner's values from how far along it and how far in from the kerb it is. */
function layBand(f: Flats, b: Band, y: number, at: (along: number, d: number) => readonly number[]): void {
  const st = b.line.stations(b.from, b.to);
  for (let k = 0; k + 1 < st.length; k++) {
    const v = (s: number, d: number): FlatVertex => ({ ...b.line.at(s, d), a: at(s - b.from, d) });
    f.face([v(st[k]!, b.near), v(st[k + 1]!, b.near), v(st[k + 1]!, b.far), v(st[k]!, b.far)], y);
  }
}

export function buildGround(view: CityView): void {
  const layout = view.world.layout;
  const surfaces = view.ground;
  const walk = new Flats(surfaces.tile('kerb'));
  const curbs = new Flats(surfaces.tile('curb'));
  // aLawn: how far in from each of a lawn's own four sides (all below 0 on a verge); aLawnPaths: which of its corners meet a path, and which way its plan's x runs, for
  // High's mown stripes, worn corners and weeds. aLot: a car park's own number, for its oil.
  const patches = new Map<string, Flats>();
  const patch = (k: string) => {
    let p = patches.get(k);
    if (!p) {
      const tex = k as 'grass' | 'plaza' | 'asphalt' | 'dirt';
      const detail = DETAIL[tex];
      p = new Flats(detail === 'plain' ? 8 : surfaces.tile(detail), [['aGround', 4], ...(k === 'grass' ? [['aLawn', 4], ['aLawnPaths', 4]] as const : k === 'asphalt' ? [['aLot', 2]] as const : [])]);
      patches.set(k, p);
    }
    return p;
  };
  const y = CURB_H;
  const sw = SIDEWALK_W;
  const rises = layout.rises;
  // A patch on a rise follows it (a grid on the plan's lattice); every other one is a flat quad.
  const lay = (f: Flats, frame: Frame, r: Rect, h: number, a: (x: number, z: number) => readonly number[]) => {
    const at = (x: number, z: number): FlatVertex => ({ ...toWorld(frame, x, z), a: a(x, z) });
    if (rises.some((q) => rectsOverlap(riseBounds(q), worldBounds(frame, r)))) {
      f.grid(lattice(r.minX, r.maxX), lattice(r.minZ, r.maxZ), at, (x, z) => h + riseAt(rises, worldX(frame, x, z), worldZ(frame, x, z)), RISE_STEP / 2, (gx, gz) => ({ x: frame.cos * gx + frame.sin * gz, z: frame.cos * gz - frame.sin * gx }));
    } else f.face([at(r.minX, r.minZ), at(r.maxX, r.minZ), at(r.maxX, r.maxZ), at(r.minX, r.maxZ)], h);
  };
  // The parks' own ground, lawns and paving in one (parkGround.ts); the software tier keeps the plain patches.
  const plan = view.software ? [] : groundPlan(layout);
  const park = new Flats(surfaces.tile('grass'), PARK_GROUND);
  const louGarage = layout.garages.find((g) => g.poi === 'lou')!;
  const louYard = louYardRect(view.world);
  // The docks' yards are paved in a material of their own (dockYard.ts).
  const docks = view.software ? [] : dockYards(layout);
  const dock = new Flats(surfaces.tile('lot'), DOCK_GROUND);
  for (const gp of layout.ground) {
    const yard = docks.find((d) => d.rect === gp.rect);
    if (yard) {
      const values = yardValues(yard, layout);
      lay(dock, gp.frame, gp.rect, y + 0.004, (x, z) => [...NO_EDGE, ...values(x, z)]);
      continue;
    }
    const mid = rectCentre(gp.frame, gp.rect);
    const blk = blockRound(layout, mid.x, mid.z);
    // Lou's yard and garage floor are laid with the promenade.
    if (!view.software && gp.kind === 'plaza' && (gp.rect === louYard || rectsOverlap(gp.rect, louGarage.rect))) continue;
    const r = gp.rect;
    const tex = GROUND_TEX[gp.kind];
    const area = parkOf(plan, gp);
    const f = area ? park : patch(tex);
    if (tex === 'grass') {
      // A lawn meeting a sidewalk spills a frayed strip onto the paving; the shader works its edge out from how far it is
      // to the sidewalk on each side that meets one.
      const meets = blk ? meetsSidewalk(blk, gp) : [false, false, false, false];
      const out = meets.map((m) => (m ? LAWN_OVERHANG : 0));
      const edge = (x: number, z: number) => insideOf(r, x, z).map((d, k) => (meets[k] ? d : NO_EDGE[k]!));
      // A private yard keeps its corners: only a park's are cut across.
      const corners = gp.kind === 'grass' && !area ? lawnPathCorners(r, layout.ground.filter((q) => q.frame === gp.frame)).reduce((n, c, k) => n + c * 2 ** k, 0) : 0;
      lay(f, gp.frame, mkRect(r.minX - out[0]!, r.minZ - out[2]!, r.maxX + out[1]!, r.maxZ + out[3]!), y + 0.004, (x, z) =>
        area ? [...edge(x, z), ...parkValues(area, x, z, true)] : [...edge(x, z), ...insideOf(r, x, z), corners, gp.frame.cos, -gp.frame.sin, 0]);
    } else {
      const seed = tex === 'asphalt' ? lotSeed(gp.frame, r) : [];
      lay(f, gp.frame, r, y + 0.004, (x, z) => (area ? [...NO_EDGE, ...parkValues(area, x, z, false)] : tex === 'asphalt' ? [...insideOf(r, x, z), ...seed] : NO_EDGE));
    }
  }
  if (park.vertexCount) addParkGround(view, park);
  if (dock.vertexCount) {
    const paved = dockYardMaterial(surfaces.patch(view.wet.patch(surfaces.material('lot', 'asphalt')), 'lot'), dockLight(layout));
    paved.polygonOffset = true;
    paved.polygonOffsetFactor = -1;
    paved.polygonOffsetUnits = -1;
    view.add(dock.build(), paved, { name: 'ground-docks' });
  }
  for (const blk of layout.blocks) {
    const line = kerbOf(blk);
    paveKerb(walk, line, y, true, blk.id);
    // The kerb's face, except where the sidewalk meets the canal (its quay wall runs on down there).
    const n = line.n;
    for (let i = 0; i < n; i++) {
      const [s0, s1] = [line.s[i]!, line.s[i + 1]!];
      const out = line.at((s0 + s1) / 2, -0.5);
      if (!waterAt(layout, out.x, out.z)) kerbFace(curbs, line.at(s0), line.at(s1), s0, s1, y);
    }
  }
  for (const w of wedgesOf(layout)) {
    const tex = GROUND_TEX[w.kind];
    layWedge(patch(tex), w, tex === 'grass' ? [...NO_EDGE, 0, 0, 0, 0, 0, 1, 0, 0] : tex === 'asphalt' ? [...NO_EDGE, 0, 0] : NO_EDGE, y);
    for (const d of w.drives) layDrive(patch('asphalt'), d, w.block.outline, y + 0.008);
  }
  for (const v of vergesOf(layout)) {
    // Frayed on the footpath's side only.
    layBand(patch('grass'), v, y + 0.004, (along, d) => [d - v.near + 1, v.far - LAWN_OVERHANG - d, along + 1, v.to - v.from - along + 1, -1, -1, -1, -1, 0, 1, 0, 0]);
  }
  // Parking bay lines.
  const lines = new Flats(1);
  for (const s of layout.parking) {
    // Nobody paints lines on a farmyard's dirt; the town paints its own (country/town.ts).
    if (s.x < layout.bounds.landMinX) continue;
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const sx = Math.cos(s.heading);
    const sz = -Math.sin(s.heading);
    for (const side of [-1, 1]) {
      const cx = s.x + sx * side * 1.6;
      const cz = s.z + sz * side * 1.6;
      paintLine(lines, { x: cx - fx * 2.5, z: cz - fz * 2.5 }, { x: cx + fx * 2.5, z: cz + fz * 2.5 }, 0.12, y + 0.012, 0, 0, 0, PAINT_BAY);
    }
  }

  // Outer land around the city, short of the sea where it comes in: sidewalk ring + promenade strips + boardwalk.
  const b = layout.bounds;
  const water = layout.water.flatMap((w) => w.rects);
  const plaza = patch('plaza');
  const prom = new GeoBuilder(false);
  const wood = new GeoBuilder(false);
  // Paving in a rectangle whose sides `kerbs` (minX, minZ, maxX, maxZ) are kerbs: each part of it goes with the kerb it is nearest.
  const strip = (r: Rect, kerbs: readonly boolean[], from: Rect = r, h = y) => {
    const sides = [
      { d: (p: P) => p.x - from.minX, u: (p: P) => p.z - from.minZ },
      { d: (p: P) => p.z - from.minZ, u: (p: P) => p.x - from.minX },
      { d: (p: P) => from.maxX - p.x, u: (p: P) => p.z - from.minZ },
      { d: (p: P) => from.maxZ - p.z, u: (p: P) => p.x - from.minX },
    ].map((q) => ({ u: q.u, d: (p: P) => Math.abs(q.d(p)) }));
    const on = sides.filter((_, k) => kerbs[k]);
    const box: P[] = [{ x: r.minX, z: r.minZ }, { x: r.maxX, z: r.minZ }, { x: r.maxX, z: r.maxZ }, { x: r.minX, z: r.maxZ }];
    const code = kerbCode({ seed: Math.abs(Math.round(r.minX + r.minZ)) % 997, into: false, walled: false, pad: false });
    if (!on.length) walk.face(box.map((p) => ({ ...p, a: [NO_KERB, sides[1]!.u(p), sides[0]!.u(p) + NO_KERB, code] })), h);
    for (const side of on) {
      const part = on.reduce((ring, o) => (o === side ? ring : clip(ring, (p) => o.d(p) - side.d(p))), box);
      walk.face(part.map((p) => ({ ...p, a: [side.d(p), side.u(p), side.d(p), code] })), h);
    }
  };
  const ring = [
    mkRect(b.cityMinX - sw, b.cityMinZ - sw, b.cityMaxX + sw, b.cityMinZ),
    mkRect(b.cityMinX - sw, b.cityMaxZ, b.cityMaxX + sw, b.cityMaxZ + sw),
    mkRect(b.cityMinX - sw, b.cityMinZ, b.cityMinX, b.cityMaxZ),
    mkRect(b.cityMaxX, b.cityMinZ, b.cityMaxX + sw, b.cityMaxZ),
  ];
  const cityBox = mkRect(b.cityMinX, b.cityMinZ, b.cityMaxX, b.cityMaxZ);
  // Las Lomas County's links run through the west promenade at road level (render/country/roads.ts draws their mouths).
  const mouths = view.world.roads.mouths;
  for (const r of rectsMinus(ring, [...water, ...mouths])) strip(r, [r.maxX <= b.cityMinX, r.maxZ <= b.cityMinZ, r.minX >= b.cityMaxX, r.minZ >= b.cityMaxZ], cityBox);
  const promenade = [
    mkRect(b.landMinX, b.landMinZ, b.cityMinX - sw, b.landMaxZ),
    mkRect(b.cityMinX - sw, b.landMinZ, b.beachStartX, b.cityMinZ - sw),
    mkRect(b.cityMinX - sw, b.cityMaxZ + sw, b.beachStartX, b.landMaxZ),
  ];
  const ways = strips(view.world);
  const promRanges: GroundRange[] = [];
  for (const r of rectsMinus(promenade, [...water, ...mouths])) {
    if (view.software) {
      lay(plaza, IDENTITY, r, y, () => NO_EDGE);
      continue;
    }
    const start = prom.vertexCount;
    prom.flat(r.minX, r.minZ, r.maxX, r.maxZ, y, { kind: 'world', scale: surfaces.tile(DETAIL.plaza) });
    // How far along its strip and out from the sidewalk, for the promenade's bands and paths (promenade.ts).
    const way = ways.find((w) => rectContains(w.rect, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2))!;
    promRanges.push({ start, end: prom.vertexCount, fill: (x, _y, z, out) => {
      const [a, d] = way.to(x, z);
      out[0] = a;
      out[1] = d;
      out[2] = way.deep;
      out[3] = 0;
    } });
  }
  if (!view.software) {
    const start = prom.vertexCount;
    prom.flat(louYard.minX, louYard.minZ, louYard.maxX, louYard.maxZ, y + 0.004, { kind: 'world', scale: surfaces.tile(DETAIL.plaza) });
    const mid = (louGarage.rect.minX + louGarage.rect.maxX) / 2;
    promRanges.push({ start, end: prom.vertexCount, fill: (x, _y, z, out) => {
      out[0] = x - mid;
      out[1] = z - louGarage.rect.minZ;
      out[2] = 0;
      out[3] = 1;
    } });
  }
  if (!view.software) for (const p of promenadePlan(view.world).panels) {
    // Its lawns, and the soil of its beds, a little over the paving inside their kerbs.
    const r = p.rect;
    if (p.kind === 'lawn') lay(patch('grass'), IDENTITY, r, y + 0.03, (x, z) => [...NO_EDGE, ...insideOf(r, x, z), 0, 1, 0, 0]);
    else lay(patch('dirt'), IDENTITY, r, y + 0.06, () => NO_EDGE);
  }
  // The quays between the coast roads and the water: what the sea's cells keep inside the ring road.
  const roads = view.world.roads;
  const roadRects: Rect[] = [...roads.segments, ...roads.live.map((nd) => mkRect(nd.x - nd.halfX, nd.z - nd.halfZ, nd.x + nd.halfX, nd.z + nd.halfZ))];
  const paved: Rect[] = [...roadRects, ...layout.blocks.map((bl) => bl.rect)];
  for (const w of layout.water) {
    const inside = w.area.map((r) => mkRect(Math.max(r.minX, b.cityMinX), Math.max(r.minZ, b.cityMinZ), Math.min(r.maxX, b.cityMaxX), Math.min(r.maxZ, b.cityMaxZ)));
    for (const r of rectsMinus(inside, [...w.rects, ...paved])) strip(r, quayKerbs(r, roadRects));
  }
  // Tactile pads a centimetre over the paving.
  const pad = kerbCode({ seed: 0, into: false, walled: false, pad: true });
  for (const t of tactilePads(layout, roads)) layBand(walk, t, y + 0.01, (along, d) => [d, along, d, pad]);
  // Kerbs along every road edge with no block beside it: the ring road's outer edge, the coast roads, the bridges.
  const face = (x0: number, z0: number, x1: number, z1: number) => kerbFace(curbs, { x: x1, z: z1 }, { x: x0, z: z0 }, 0, Math.hypot(x1 - x0, z1 - z0), y);
  const n = layout.n;
  const cell = (bi: number, bj: number) => (bi >= 0 && bi < n && bj >= 0 && bj < n ? cellBlock(layout, bi, bj) : null);
  for (const sg of roads.segments) {
    const a = roads.nodes[sg.a]!;
    if (sg.vertical) {
      if (!cell(a.i - 1, a.j)) face(sg.minX, sg.maxZ, sg.minX, sg.minZ);
      if (!cell(a.i, a.j)) face(sg.maxX, sg.minZ, sg.maxX, sg.maxZ);
    } else {
      if (!cell(a.i, a.j - 1)) face(sg.minX, sg.minZ, sg.maxX, sg.minZ);
      if (!cell(a.i, a.j)) face(sg.maxX, sg.maxZ, sg.minX, sg.maxZ);
    }
  }
  for (const nd of roads.live) {
    const x0 = nd.x - nd.halfX;
    const x1 = nd.x + nd.halfX;
    const z0 = nd.z - nd.halfZ;
    const z1 = nd.z + nd.halfZ;
    // A side with no road leaving it meets the pavement, unless one block runs on across it (inside a superblock).
    const open = (p: Block | null, q: Block | null) => !(p && p === q);
    if (nd.neighbors[0]! < 0 && open(cell(nd.i - 1, nd.j - 1), cell(nd.i, nd.j - 1))) face(x0, z0, x1, z0);
    if (nd.neighbors[2]! < 0 && open(cell(nd.i - 1, nd.j), cell(nd.i, nd.j))) face(x1, z1, x0, z1);
    if (nd.neighbors[3]! < 0 && open(cell(nd.i - 1, nd.j - 1), cell(nd.i - 1, nd.j))) face(x0, z1, x0, z0);
    if (nd.neighbors[1]! < 0 && open(cell(nd.i, nd.j - 1), cell(nd.i, nd.j))) face(x1, z0, x1, z1);
  }
  // The promenade's kerbs either side of each mouth, facing into it, and their kerbstones: a strip of the sidewalk a
  // centimetre over the promenade.
  for (const m of mouths) {
    face(m.minX, m.minZ, m.maxX, m.minZ);
    face(m.maxX, m.maxZ, m.minX, m.maxZ);
    strip(mkRect(m.minX, m.minZ - MOUTH_BAND, m.maxX, m.minZ), [false, true, false, false], m, y + 0.01);
    strip(mkRect(m.minX, m.maxZ, m.maxX, m.maxZ + MOUTH_BAND), [false, false, false, true], m, y + 0.01);
  }
  wood.flat(b.cityMaxX + sw, b.cityMinZ - sw, b.beachStartX, b.cityMaxZ + sw, y, { kind: 'world', scale: 4 });

  const wet = view.wet;
  // The city's beach, its promenade along the west edge: High's trodden sand and footprint trails.
  surfaces.uniforms.uGroundBeach.value.set(b.beachStartX, b.landMinZ, b.beachEndX, b.landMaxZ);
  view.add(walk.build(), surfaces.patch(wet.patch(surfaces.material('kerb'), false, false), 'kerb'), { name: 'sidewalks' });
  view.add(curbs.build(), surfaces.patch(wet.patch(surfaces.material('curb')), 'curb'), { name: 'curbs' });
  if (!view.software) {
    const paved = promenadeMaterial(view, surfaces.patch(wet.patch(surfaces.material(DETAIL.plaza, 'plaza')), DETAIL.plaza));
    paved.polygonOffset = true;
    paved.polygonOffsetFactor = -1;
    paved.polygonOffsetUnits = -1;
    const geo = setGroundAttribute(prom.build(), promRanges, [0, 0, 0, 0], 'aStrip');
    view.add(setGroundAttribute(geo, [], NO_EDGE), paved, { name: 'ground-promenade' });
  }
  // Boards gone grey in the sun and salt.
  const boards = wet.patch(view.surface('wood'));
  boards.color.setRGB(0.62, 0.78, 0.98);
  view.add(wood.build(), boards, { name: 'boardwalk' });
  for (const [k, p] of patches) {
    const tex = k as 'grass' | 'plaza' | 'asphalt' | 'dirt';
    const detail = DETAIL[tex];
    const m = surfaces.material(detail, tex);
    // Grass soaks the rain up rather than shining.
    if (k !== 'grass') wet.patch(m, k === 'dirt');
    // The lawns and car parks are the city's own: their High detail reads the attributes only these carry.
    surfaces.patch(m, detail, k === 'grass' || k === 'asphalt');
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -1;
    view.add(p.build(), m, { name: `ground-${k}` });
  }
  const lineMat = surfaces.paint(wet.patch(new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  view.add(lines.build(), lineMat, { name: 'parking-lines' });
}

/** The lattice RISE_STEP m apart between a and b, and both of them. */
function lattice(a: number, b: number): number[] {
  const out = [a];
  for (let v = (Math.floor(a / RISE_STEP) + 1) * RISE_STEP; v < b - 1e-6; v += RISE_STEP) if (v > a + 1e-6) out.push(v);
  out.push(b);
  return out;
}

/** What of a convex ring lies where f is 0 or more. */
function clip(ring: readonly P[], f: (p: P) => number): P[] {
  const out: P[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const [fa, fb] = [f(a), f(b)];
    if (fa >= 0) out.push(a);
    if (fa < 0 !== fb < 0) out.push({ x: a.x + ((b.x - a.x) * fa) / (fa - fb), z: a.z + ((b.z - a.z) * fa) / (fa - fb) });
  });
  return out;
}

/** A kerb's face from a to b, the pavement on the right; its stones' joints count along the kerb (s). */
function kerbFace(curbs: Flats, a: P, b: P, s0: number, s1: number, y: number): void {
  curbs.wall({ ...b, a: [s1, 0, 0, 0] }, { ...a, a: [s0, 0, 0, 0] }, 0, y);
}

/** Which of a patch's sides (minX, maxX, minZ, maxZ) run along its block's sidewalk with nothing between. */
function meetsSidewalk(blk: Block, gp: GroundPatch): boolean[] {
  const { minX, minZ, maxX, maxZ } = gp.rect;
  const line = kerbOf(blk);
  const at = (x: number, z: number) => {
    const p = toWorld(gp.frame, x, z);
    return Math.abs(line.near(p.x, p.z).right - SIDEWALK_W) < 0.01;
  };
  const [cx, cz] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  return [
    Math.abs(minX - blk.lot.minX) < 0.01 && at(minX, cz),
    Math.abs(maxX - blk.lot.maxX) < 0.01 && at(maxX, cz),
    Math.abs(minZ - blk.lot.minZ) < 0.01 && at(cx, minZ),
    Math.abs(maxZ - blk.lot.maxZ) < 0.01 && at(cx, maxZ),
  ];
}

/** The ground a block's lot leaves free inside its sidewalk: a lawn's comes over the sidewalk's edge as any lawn does. */
const WEDGE_LIP = 0.45;
/** How much lower than the parcels a block's own ground lies under them (m). */
const UNDER = 0.02;

/** Lays a block's private drive in asphalt, from its kerb over the sidewalk to the circle at its end. */
function layDrive(f: Flats, d: PlanDrive, outline: Float64Array, y: number): void {
  const p = d.pts;
  const n = p.length;
  const a = [...NO_EDGE, 0, 0];
  const [right, left] = [offsetLine(p, d.width / 2), offsetLine(p, -d.width / 2)];
  const at = (l: Float64Array, k: number): FlatVertex => ({ x: l[k]!, z: l[k + 1]!, a });
  // The street's asphalt meets it at the kerb.
  const mouth = crossing(p, [...outline, outline[0]!, outline[1]!])?.sa ?? 0;
  let s = 0;
  for (let k = 0; k + 2 < n; k += 2) {
    const l = Math.hypot(p[k + 2]! - p[k]!, p[k + 3]! - p[k + 1]!);
    const from = (mouth - s) / l;
    s += l;
    if (from >= 1) continue;
    const start = (q: Float64Array): FlatVertex => (from <= 0 ? at(q, k) : { x: q[k]! + (q[k + 2]! - q[k]!) * from, z: q[k + 1]! + (q[k + 3]! - q[k + 1]!) * from, a });
    f.face([start(left), at(left, k + 2), at(right, k + 2), start(right)], y);
  }
  f.face(Array.from({ length: 32 }, (_, k) => ({ x: p[n - 2]! + Math.cos((k * Math.PI) / 16) * d.circle, z: p[n - 1]! + Math.sin((k * Math.PI) / 16) * d.circle, a })), y + 0.002);
}

/** Lays a wedge between a block's sidewalk and its lot, each corner with the values `a`. */
export function layWedge(f: Flats, { block, kind, ring, laid, rows }: Wedge, a: readonly number[], y: number): void {
  const contour = Array.from({ length: ring.length / 2 }, (_, i) => new THREE.Vector2(ring[2 * i]!, ring[2 * i + 1]!));
  const { minX, minZ, maxX, maxZ } = block.lot;
  const hole = ([[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]] as const).map(([x, z]) => {
    const p = toWorld(block.frame, x, z);
    return new THREE.Vector2(p.x, p.z);
  });
  // Rows leave slits and corners all over the block: the ground runs on under their parcels, a little lower.
  const faces = THREE.ShapeUtils.triangulateShape(contour, rows ? [] : [hole]);
  f.mesh([...contour, ...(rows ? [] : hole)].map((p) => ({ x: p.x, z: p.y, a })), faces, y + (rows ? -UNDER : 0.004));
  if (GROUND_TEX[kind] !== 'grass') return;
  const edge = new Curve(ring, true);
  const st = edge.stations(0, edge.length).flatMap((s, i, all) => {
    const run = i + 1 < all.length ? Math.ceil((all[i + 1]! - s) / 3) : 1;
    return Array.from({ length: run }, (_, k) => s + (k * ((all[i + 1] ?? s) - s)) / run);
  });
  for (let k = 0; k + 1 < st.length; k++) {
    // Where the lot comes near the sidewalk its own ground lies there.
    const at = (s: number, d: number): FlatVertex => ({ ...edge.at(s, d), a: [d, ...a.slice(1)] });
    const free = [st[k]!, (st[k]! + st[k + 1]!) / 2, st[k + 1]! - 1e-6].every((s) => {
      const p = edge.at(s, WEDGE_LIP);
      return !laid.some((r) => inPlanRect(r.frame, r, p.x, p.z));
    });
    if (free) f.face([at(st[k]!, -LAWN_OVERHANG), at(st[k + 1]!, -LAWN_OVERHANG), at(st[k + 1]!, WEDGE_LIP), at(st[k]!, WEDGE_LIP)], y + 0.006);
  }
}
