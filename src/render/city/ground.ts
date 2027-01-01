// Ground: sidewalks, lots, promenade.

import * as THREE from 'three';
import { CROSSWALK_W, CURB_H, SIDEWALK_W } from '../../world/constants';
import { inPlanRect, localX, localZ, rectCentre, toWorld, worldBounds, worldX, worldZ, type Frame } from '../../world/frame';
import { mkRect, rectsOverlap, waterAt, type Block, type CityLayout, type GroundKind, type GroundPatch, type Rect } from '../../world/layout';
import { greenPaths } from '../../world/greens';
import { wedgesOf as laidOf } from '../../world/wedges';
import { quayAt } from '../../world/quays';
import { crossing, offsetLine } from '../../world/outline';
import type { RoadNetwork } from '../../world/roads';
import type { PlanDrive } from '../../world/streets';
import { riseAt, riseBounds } from '../../world/terrain';
import { GeoBuilder } from '../geo';
import type { V } from '../setPieceModels';
import { Flats, type FlatVertex } from './flats';
import { paintCourts } from './courts';
import type { CityView } from './index';
import { dockLight } from './dockLight';
import { dockYards } from './dockPlan';
import { DOCK_GROUND, dockYardMaterial, yardValues } from './dockYard';
import { lotSeed, PAINT_BAY } from './groundDetail';
import { paintLine } from './roads';
import { addParkGround, parkOf, parkValues, PARK_GROUND } from './parkGround';
import { groundPlan } from './parkMap';
import { louYardRect } from './louYard';
import { promenadeMaterial, promenadePlan } from './promenade';
import { armAt, Band, blockRound, courseAt, Curve, kerbOf, KerbLine, streetArms, type P } from './shapes';
import { buildBluffs } from './bluffs';
import { isPointLawn, outerKerbs, shoreLand, type ShorePoint } from './shoreLand';
import { kerbCode, LAWN_OVERHANG, NO_EDGE, setGroundAttribute, type GroundDetail } from './surfaces';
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
  const arms = streetArms(layout);
  for (const n of roads.gridNodes) {
    for (const arm of arms[n.id]!) {
      if (!arm) continue;
      // As the zebra in roads.ts: CROSSWALK_W along the road from where the junction ends, across the road's full width.
      const [e0, e1] = [arm.trim + TACTILE_INSET, arm.trim + CROSSWALK_W - TACTILE_INSET];
      for (const side of [-1, 1]) {
        const on = armAt(arm, (e0 + e1) / 2, side * (arm.half + (TACTILE_FROM + TACTILE_TO) / 2));
        const line = kerbAt(layout, on);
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

/** The kerb whose pavement p lies on, or null. */
function kerbAt(layout: CityLayout, p: P): KerbLine | null {
  const b = blockRound(layout, p.x, p.z);
  if (b) return kerbOf(b).near(p.x, p.z).right < SIDEWALK_W ? kerbOf(b) : null;
  const { kerbs, index } = outerKerbs(layout);
  const n = index.near(p.x, p.z);
  if (!n || n.right < 0) return null;
  const { line } = kerbs[n.curve]!;
  const [k, back] = [line.at(n.s), line.backAt(n.s)];
  return n.right < Math.hypot(back.x - k.x, back.z - k.z) ? line : null;
}

/** The kerbstone strip along each side of a county road's mouth through the promenade: the band and its joint. */
const MOUTH_BAND = KERBSTONE_W + 0.04;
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

/** How wide and half how long (m) the grass is told a lawn by the water is (groundDetail.ts): large enough for a mower's stripes, longer than wide. */
const LAWN_W = 90;
const LAWN_L = 400;
/** The way a piece of such a lawn gets farther from its edge, a unit. */
function lawnWay(ring: readonly ShorePoint[]): P {
  const [cx, cz, c] = [0, 1, 2].map((k) => ring.reduce((n, p) => n + [p.x, p.z, p.lawn][k]!, 0) / ring.length) as [number, number, number];
  let [xx, xz, zz, xl, zl] = [0, 0, 0, 0, 0];
  for (const p of ring) {
    const [x, z, l] = [p.x - cx, p.z - cz, p.lawn - c];
    xx += x * x;
    xz += x * z;
    zz += z * z;
    xl += x * l;
    zl += z * l;
  }
  const [gx, gz] = [xl * zz - zl * xz, zl * xx - xl * xz];
  const l = Math.hypot(gx, gz);
  return l > 1e-6 ? { x: gx / l, z: gz / l } : { x: 1, z: 0 };
}

/** Lays a band of a pavement, `at` giving each corner's values from how far along it and how far in from the kerb it is. */
function layBand(f: Flats, b: Band, y: number, at: (along: number, d: number) => readonly number[]): void {
  const st = b.line.stations(b.from, b.to);
  for (let k = 0; k + 1 < st.length; k++) {
    const v = (s: number, d: number): FlatVertex => ({ ...b.line.at(s, d), a: at(s - b.from, d) });
    f.face([v(st[k]!, b.near), v(st[k + 1]!, b.near), v(st[k + 1]!, b.far), v(st[k]!, b.far)], y);
  }
}

/** Where on the promenade's pattern (m out from the pavement) the paths of the greens lie: slabs alone. */
const PATH_SLABS = 15;

const centreOf = (ring: readonly P[]): [number, number] => [ring.reduce((s, p) => s + p.x, 0) / ring.length, ring.reduce((s, p) => s + p.z, 0) / ring.length];

export function* buildGround(view: CityView, shore = shoreLand(view.world)): Generator<void> {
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
    if (!view.software && gp.kind === 'plaza' && (gp.rect === louYard || (gp.frame === louGarage.frame && rectsOverlap(gp.rect, louGarage.rect)))) continue;
    if (isPointLawn(layout, gp)) continue;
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
  if (dock.vertexCount) {
    // The yard's baked light and stencils leave room for the frame reflection only above 16 samplers.
    const wetLot = view.wet.patch(surfaces.material('lot', 'asphalt'), false, view.textureUnits > 16);
    const paved = dockYardMaterial(surfaces.patch(wetLot, 'lot'), dockLight(layout));
    paved.polygonOffset = true;
    paved.polygonOffsetFactor = -1;
    paved.polygonOffsetUnits = -1;
    view.add(dock.build(), paved, { name: 'ground-docks' });
  }
  yield;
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
  yield;
  for (const w of wedgesOf(layout)) {
    const tex = GROUND_TEX[w.kind];
    // The cemetery's lawn outside its wall is laid as the one inside.
    const area = plan.find((a) => a.graves && a.frame === w.block.frame);
    const values = tex === 'grass' ? [...NO_EDGE, 0, 0, 0, 0, 0, 1, 0, 0] : tex === 'asphalt' ? [...NO_EDGE, 0, 0] : NO_EDGE;
    layWedge(area ? park : patch(tex), w, (x, z) => (area ? [...NO_EDGE, ...parkValues(area, localX(area.frame, x, z), localZ(area.frame, x, z), false)] : values), y);
    for (const d of w.drives) layDrive(patch('asphalt'), d, w.block.outline, y + 0.008);
  }
  if (park.vertexCount) addParkGround(view, park);
  for (const v of vergesOf(layout)) {
    // Frayed on the footpath's side only.
    layBand(patch('grass'), v, y + 0.004, (along, d) => [d - v.near + 1, v.far - LAWN_OVERHANG - d, along + 1, v.to - v.from - along + 1, -1, -1, -1, -1, 0, 1, 0, 0]);
  }
  // Parking bay lines, and the yards' paint in its colours with them (courts.ts).
  const { courts } = laidOf(layout);
  const lines = new Flats(1, courts.length ? [['aGround', 4], ['color', 3]] : undefined);
  const white = courts.length ? [1, 1, 1] : [];
  paintCourts(lines, courts);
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
      paintLine(lines, { x: cx - fx * 2.5, z: cz - fz * 2.5 }, { x: cx + fx * 2.5, z: cz + fz * 2.5 }, 0.12, y + 0.012, 0, 0, 0, PAINT_BAY, white);
    }
  }

  yield;
  // The kerbs of no block (the ring road's outer one, those along the bays and docks) and their pavements.
  outerKerbs(layout).kerbs.forEach(({ line, kind }, k) => {
    if (kind === 'bank') return;
    paveKerb(walk, line, y, false, layout.blocks.length + k);
    for (let i = 0; i + 1 < line.s.length; i++) kerbFace(curbs, line.at(line.s[i]!), line.at(line.s[i + 1]!), line.s[i]!, line.s[i + 1]!, y);
  });
  yield;
  // What lies between them and the water: the promenade, the boardwalk, and lawns towards the rocks.
  const plaza = patch('plaza');
  const prom = new Flats(surfaces.tile(DETAIL.plaza), [['aGround', 4], ['aStrip', 4]]);
  const wood = new Flats(4, []);
  // A quay's small beach, of Sable Beach's sand (coast.ts).
  const sand = new GeoBuilder(false);
  const slope = (v: P): P => ({ x: (riseAt(rises, v.x + 1, v.z) - riseAt(rises, v.x - 1, v.z)) / 2, z: (riseAt(rises, v.x, v.z + 1) - riseAt(rises, v.x, v.z - 1)) / 2 });
  const face: ShorePoint[][] = [];
  for (const piece of shore) {
    if (piece.kind === 'bluff') {
      face.push(piece.ring);
      continue;
    }
    const put = (f: Flats, lift: number, a: (p: ShorePoint) => readonly number[], uv?: (p: ShorePoint) => readonly [number, number]) => f.face(piece.ring.map((p) => ({ ...p, a: a(p), ...(uv && { uv: uv(p) }) })), (v) => v.y + lift, piece.steep ? slope : undefined);
    if (piece.kind === 'lawn' && quayAt(layout.plan, ...centreOf(piece.ring))?.use === 'sand') {
      const u = 1 / surfaces.tile('sand');
      const [a, ...rest] = piece.ring.map((p) => [p.x, p.y + 0.004, p.z] as const) as [V, ...V[]];
      for (let k = 0; k + 1 < rest.length; k++) sand.tri(...a, ...rest[k + 1]!, ...rest[k]!, [a, rest[k + 1]!, rest[k]!].flatMap((p) => [p[0] * u, -p[2] * u]));
    } else if (piece.kind === 'boards') put(wood, 0, () => [], (p) => [p.d / 4, p.a / 4]);
    else if (piece.kind === 'lawn') {
      // Mown in stripes along its edges: a lawn of its own, wide and without ends, across which `inward` runs.
      const inward = lawnWay(piece.ring);
      put(patch('grass'), 0.004, (p) => [p.lawn, NO_EDGE[1]!, NO_EDGE[2]!, NO_EDGE[3]!, p.lawn, LAWN_W - p.lawn, LAWN_L, LAWN_L, 0, inward.x, inward.z, 0]);
    }
    else if (view.software) put(plaza, 0, () => NO_EDGE);
    // How far along its kerb and out from the pavement, for the promenade's bands and paths (promenade.ts).
    else put(prom, 0, (p) => [...NO_EDGE, p.a, p.d, p.d + p.left, 0]);
  }
  if (face.length) buildBluffs(view, face, slope);
  if (sand.vertexCount) view.add(setGroundAttribute(sand.build(), []), surfaces.patch(surfaces.material('sand'), 'sand'), { name: 'quay-sand' });
  // The paths over the greens by the bays, slabs as the walk they lead to.
  for (const { pts, width, track } of greenPaths(layout)) {
    const way = new Curve(pts);
    for (let k = 0; k + 1 < way.n; k++) {
      const v = (s: number, d: number): FlatVertex => ({ ...way.at(s, d), a: view.software ? NO_EDGE : [...NO_EDGE, s, PATH_SLABS + d, PATH_SLABS + 99, 0] });
      const [s0, s1] = [way.s[k]!, way.s[k + 1]!];
      if (track) {
        const e = (s: number, d: number): FlatVertex => ({ ...way.at(s, d), a: [d + width / 2, width / 2 - d, NO_EDGE[2]!, NO_EDGE[3]!] });
        patch('dirt').face([e(s0, -width / 2), e(s1, -width / 2), e(s1, width / 2), e(s0, width / 2)], y + 0.012);
        continue;
      }
      (view.software ? plaza : prom).face([v(s0, -width / 2), v(s1, -width / 2), v(s1, width / 2), v(s0, width / 2)], y + 0.012);
    }
  }
  if (!view.software) {
    // Lou's yard, from the middle of the garage's opening, over every parcel the garage stands on.
    const mid = (louGarage.rect.minX + louGarage.rect.maxX) / 2;
    const yards = layout.ground.filter((g) => g.kind === 'plaza' && g.frame === louGarage.frame && g.rect !== louYard && rectsOverlap(g.rect, louGarage.rect) && g.rect.maxX - g.rect.minX > louGarage.rect.maxX - louGarage.rect.minX + 1);
    for (const r of [louYard, ...yards.map((g) => g.rect)]) lay(prom, louGarage.frame, r, y + 0.004, (x, z) => [...NO_EDGE, x - mid, z - louGarage.rect.minZ, 0, 1]);
    // The promenade's lawns, and the soil of its beds, a little over the paving inside their kerbs.
    for (const { kind, band: q } of promenadePlan(view.world).panels) {
      if (kind === 'lawn') layBand(patch('grass'), q, y + 0.03, (along, d) => [...NO_EDGE, along, q.to - q.from - along, d - q.near, q.far - d, 0, 1, 0, 0]);
      else layBand(patch('dirt'), q, y + 0.06, () => NO_EDGE);
    }
  }
  // Tactile pads a centimetre over the paving.
  const roads = view.world.roads;
  const pad = kerbCode({ seed: 0, into: false, walled: false, pad: true });
  for (const t of tactilePads(layout, roads)) layBand(walk, t, y + 0.01, (along, d) => [d, along, d, pad]);
  // Les Collines County's links run through the west promenade at road level (render/country/roads.ts draws their mouths): the
  // kerbs either side of each, and their kerbstones, a strip of the sidewalk a centimetre over the promenade.
  const stones = kerbCode({ seed: 1, into: false, walled: false, pad: false });
  for (const m of roads.mouths) for (const line of [new KerbLine(Float64Array.of(m.maxX, m.minZ, m.minX, m.minZ), false), new KerbLine(Float64Array.of(m.minX, m.maxZ, m.maxX, m.maxZ), false)]) {
    for (const [s0, s1] of runs(line.length, (s) => {
      const p = line.at(s, MOUTH_BAND + 0.2);
      return !roads.isOnRoad(p.x, p.z) && view.world.baseGround(p.x, p.z) > 0;
    })) {
      kerbFace(curbs, line.at(s0), line.at(s1), s0, s1, y);
      layBand(walk, new Band(line, s0, s1, 0, MOUTH_BAND), y + 0.01, (along, d) => [d, along, d, stones]);
    }
  }

  const wet = view.wet;
  // The city's beach, its promenade along the west edge: High's trodden sand and footprint trails.
  const { top, foot } = layout.beach;
  const xs = (line: Float64Array) => line.filter((_, k) => k % 2 === 0);
  surfaces.uniforms.uGroundBeach.value.set(Math.min(...xs(top)), top[1]!, Math.max(...xs(foot)), top[top.length - 1]!);
  view.add(walk.build(), surfaces.patch(wet.patch(surfaces.material('kerb'), false, 'high'), 'kerb'), { name: 'sidewalks' });
  view.add(curbs.build(), surfaces.patch(wet.patch(surfaces.material('curb')), 'curb'), { name: 'curbs' });
  if (!view.software) {
    const paved = promenadeMaterial(view, surfaces.patch(wet.patch(surfaces.material(DETAIL.plaza, 'plaza')), DETAIL.plaza));
    paved.polygonOffset = true;
    paved.polygonOffsetFactor = -1;
    paved.polygonOffsetUnits = -1;
    view.add(prom.build(), paved, { name: 'ground-promenade' });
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
    // The lawns, car parks and paved courts are the city's own: the High detail of the first two reads the attributes only these carry.
    surfaces.patch(m, detail, k !== 'dirt');
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -1;
    view.add(p.build(), m, { name: `ground-${k}` });
  }
  const lineMat = surfaces.paint(wet.patch(new THREE.MeshStandardMaterial({ color: 0xe8e8e8, vertexColors: courts.length > 0, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  view.add(lines.build(), lineMat, { name: 'parking-lines' });
}

/** The lattice RISE_STEP m apart between a and b, and both of them. */
function lattice(a: number, b: number): number[] {
  const out = [a];
  for (let v = (Math.floor(a / RISE_STEP) + 1) * RISE_STEP; v < b - 1e-6; v += RISE_STEP) if (v > a + 1e-6) out.push(v);
  out.push(b);
  return out;
}

/** The stretches of 0 to `length` where `on` holds, to half a metre. */
function runs(length: number, on: (s: number) => boolean): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const n = Math.round(length / 0.5);
  for (let k = 0; k < n; k++) {
    if (!on(((k + 0.5) * length) / n)) continue;
    const last = out[out.length - 1];
    if (last && last[1] === (k * length) / n) last[1] = ((k + 1) * length) / n;
    else out.push([(k * length) / n, ((k + 1) * length) / n]);
  }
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

/** Lays a wedge between a block's sidewalk and its lot, each corner with the values `a` has for its place. */
export function layWedge(f: Flats, { block, kind, ring, laid, rows }: Wedge, a: (x: number, z: number) => readonly number[], y: number): void {
  const contour = Array.from({ length: ring.length / 2 }, (_, i) => new THREE.Vector2(ring[2 * i]!, ring[2 * i + 1]!));
  const { minX, minZ, maxX, maxZ } = block.lot;
  const hole = ([[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]] as const).map(([x, z]) => {
    const p = toWorld(block.frame, x, z);
    return new THREE.Vector2(p.x, p.z);
  });
  // Rows leave slits and corners all over the block: the ground runs on under their parcels, a little lower.
  const faces = THREE.ShapeUtils.triangulateShape(contour, rows ? [] : [hole]);
  f.mesh([...contour, ...(rows ? [] : hole)].map((p) => ({ x: p.x, z: p.y, a: a(p.x, p.y) })), faces, y + (rows ? -UNDER : 0.004));
  if (GROUND_TEX[kind] !== 'grass') return;
  const edge = new Curve(ring, true);
  const st = edge.stations(0, edge.length).flatMap((s, i, all) => {
    const run = i + 1 < all.length ? Math.ceil((all[i + 1]! - s) / 3) : 1;
    return Array.from({ length: run }, (_, k) => s + (k * ((all[i + 1] ?? s) - s)) / run);
  });
  for (let k = 0; k + 1 < st.length; k++) {
    // Where the lot comes near the sidewalk its own ground lies there.
    const at = (s: number, d: number): FlatVertex => {
      const p = edge.at(s, d);
      return { ...p, a: [d, ...a(p.x, p.z).slice(1)] };
    };
    const free = [st[k]!, (st[k]! + st[k + 1]!) / 2, st[k + 1]! - 1e-6].every((s) => {
      const p = edge.at(s, WEDGE_LIP);
      return !laid.some((r) => inPlanRect(r.frame, r, p.x, p.z));
    });
    if (free) f.face([at(st[k]!, -LAWN_OVERHANG), at(st[k + 1]!, -LAWN_OVERHANG), at(st[k + 1]!, WEDGE_LIP), at(st[k]!, WEDGE_LIP)], y + 0.006);
  }
}
