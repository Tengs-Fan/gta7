// Ground: sidewalks, lots, promenade.

import * as THREE from 'three';
import { CROSSWALK_W, CURB_H, SIDEWALK_W } from '../../world/constants';
import { cellBlock, mkRect, rectContains, rectsMinus, rectsOverlap, waterAt, type Block, type CityLayout, type GroundKind, type Rect } from '../../world/layout';
import type { RoadNetwork } from '../../world/roads';
import { riseAt, riseBounds } from '../../world/terrain';
import { GeoBuilder, type UvMode } from '../geo';
import type { CityView } from './index';
import { dockLight } from './dockLight';
import { dockYards } from './dockPlan';
import { dockYardMaterial, pavedSides, yardAt, yardKind } from './dockYard';
import { PAINT_BAY } from './groundDetail';
import { paintLine } from './roads';
import { addParkGround, parkOf } from './parkGround';
import { groundPlan } from './parkMap';
import { louYardRect } from './louYard';
import { promenadeMaterial, promenadePlan, strips } from './promenade';
import { LAWN_OVERHANG, NO_RECT, padKerb, rectRange, setGroundAttribute, type GroundDetail, type GroundRange } from './surfaces';
import { KERBSTONE_W, vergesOf, type Rect4 } from './verges';

const GROUND_TEX: Record<GroundKind, 'grass' | 'plaza' | 'asphalt' | 'dirt'> = {
  grass: 'grass',
  yard: 'grass',
  plaza: 'plaza',
  parking: 'asphalt',
  dirt: 'dirt',
};

const DETAIL: Record<'grass' | 'plaza' | 'asphalt' | 'dirt', GroundDetail> = { grass: 'grass', plaza: 'paving', asphalt: 'lot', dirt: 'plain' };

const rect4 = (r: Rect): Rect4 => [r.minX, r.minZ, r.maxX, r.maxZ];

/** A lawn's corner this near (m) a path or a plaza is where people cut across it. */
const PATH_NEAR = 1;
/**
 * Which corners of a lawn meet a path (a plaza or dirt patch within PATH_NEAR): 1 or 0 for (minX, minZ), (maxX, minZ),
 * (minX, maxZ), (maxX, maxZ). High wears those to earth.
 */
export function lawnPathCorners(r: Rect, ground: ReadonlyArray<{ kind: GroundKind; rect: Rect }>): Rect4 {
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

export interface TactilePad {
  rect: Rect;
  /** The kerb rectangle of the sidewalk it lies on (a block's, or the city's for the promenade ring). */
  kerb: Rect4;
}

/** A tactile pad on the sidewalk at both ends of every zebra crossing that lands on one (not a bridge's or the sea's side). */
export function tactilePads(layout: CityLayout, roads: RoadNetwork): TactilePad[] {
  const b = layout.bounds;
  const city: Rect4 = [b.cityMinX, b.cityMinZ, b.cityMaxX, b.cityMaxZ];
  const kerbAt = (x: number, z: number): Rect4 | null => {
    const blk = layout.blocks.find((k) => rectContains(k.rect, x, z));
    if (blk) return Math.min(x - blk.rect.minX, blk.rect.maxX - x, z - blk.rect.minZ, blk.rect.maxZ - z) < SIDEWALK_W ? rect4(blk.rect) : null;
    const out = Math.max(b.cityMinX - x, x - b.cityMaxX, b.cityMinZ - z, z - b.cityMaxZ);
    return out > 0 && out < SIDEWALK_W && !waterAt(layout, x, z) && !roads.mouths.some((m) => rectContains(m, x, z)) ? city : null;
  };
  const out: TactilePad[] = [];
  for (const n of roads.gridNodes) {
    for (let d = 0; d < 4; d++) {
      // A gateway's arm out to the county crosses the promenade, not a sidewalk (as the sidewalk graph has it).
      if (n.neighbors[d]! < 0 || n.neighbors[d]! >= roads.gridNodeCount) continue;
      // As the zebra in roads.ts: CROSSWALK_W along the road beyond the junction box, across the road's full width.
      const vertical = d === 0 || d === 2;
      const sign = d === 0 || d === 3 ? -1 : 1;
      const halfAlong = vertical ? n.halfZ : n.halfX;
      const halfAcross = vertical ? n.halfX : n.halfZ;
      const a0 = sign * (halfAlong + TACTILE_INSET);
      const a1 = sign * (halfAlong + CROSSWALK_W - TACTILE_INSET);
      for (const side of [-1, 1]) {
        const c0 = side * (halfAcross + TACTILE_FROM);
        const c1 = side * (halfAcross + TACTILE_TO);
        const rect = vertical
          ? mkRect(n.x + Math.min(c0, c1), n.z + Math.min(a0, a1), n.x + Math.max(c0, c1), n.z + Math.max(a0, a1))
          : mkRect(n.x + Math.min(a0, a1), n.z + Math.min(c0, c1), n.x + Math.max(a0, a1), n.z + Math.max(c0, c1));
        const kerb = kerbAt((rect.minX + rect.maxX) / 2, (rect.minZ + rect.maxZ) / 2);
        if (kerb) out.push({ rect, kerb });
      }
    }
  }
  return out;
}

/** The kerbstone strip along each side of a county road's mouth through the promenade: the band and its joint. */
const MOUTH_BAND = KERBSTONE_W + 0.04;
/** A quay's sides that meet no road are pushed this far (m) out of its kerb rectangle, so only its road sides are kerbs. */
const QUAY_FAR = 1e4;

/**
 * The kerb rectangle of a quay strip: its own, with each side that meets no road pushed QUAY_FAR out, so the kerbstones
 * and grime follow the coast road's kerb and not the water's edge or the seams where strips abut.
 */
export function quayKerb(r: Rect, roadRects: readonly Rect[]): Rect4 {
  const touches = (along: 'x' | 'z', at: number, lo: number, hi: number) =>
    roadRects.some((q) => (along === 'z' ? (Math.abs(q.maxX - at) < 0.01 || Math.abs(q.minX - at) < 0.01) && Math.min(q.maxZ, hi) - Math.max(q.minZ, lo) > 0.01 : (Math.abs(q.maxZ - at) < 0.01 || Math.abs(q.minZ - at) < 0.01) && Math.min(q.maxX, hi) - Math.max(q.minX, lo) > 0.01));
  return [
    touches('z', r.minX, r.minZ, r.maxZ) ? r.minX : r.minX - QUAY_FAR,
    touches('x', r.minZ, r.minX, r.maxX) ? r.minZ : r.minZ - QUAY_FAR,
    touches('z', r.maxX, r.minZ, r.maxZ) ? r.maxX : r.maxX + QUAY_FAR,
    touches('x', r.maxZ, r.minX, r.maxX) ? r.maxZ : r.maxZ + QUAY_FAR,
  ];
}

export function buildGround(view: CityView): void {
  const layout = view.world.layout;
  const surfaces = view.ground;
  const walk = new GeoBuilder(false);
  const walkRanges: GroundRange[] = [];
  const curbs = new GeoBuilder(false);
  // `lawn`: each lawn's own rectangle (a verge's reversed), aLawn, for High's mown stripes, worn corners and weeds.
  const patches = new Map<string, { g: GeoBuilder; ranges: GroundRange[]; lawn: GroundRange[]; corners: GroundRange[] }>();
  const patch = (k: string) => {
    let p = patches.get(k);
    if (!p) {
      p = { g: new GeoBuilder(false), ranges: [], lawn: [], corners: [] };
      patches.set(k, p);
    }
    return p;
  };
  const y = CURB_H;
  const sw = SIDEWALK_W;
  const rises = layout.rises;
  // A patch on a rise follows it (a grid on the shared lattice); every other one is a flat quad.
  const patchSurface = (g: GeoBuilder, minX: number, minZ: number, maxX: number, maxZ: number, uv: UvMode) => {
    if (rises.some((r) => rectsOverlap(riseBounds(r), mkRect(minX, minZ, maxX, maxZ)))) g.heightGrid(minX, minZ, maxX, maxZ, RISE_STEP, (x, z) => y + 0.004 + riseAt(rises, x, z), uv);
    else g.flat(minX, minZ, maxX, maxZ, y + 0.004, uv);
  };
  const walkUv = { kind: 'world', scale: surfaces.tile('kerb') } as const;
  const curbUv = { kind: 'world', scale: surfaces.tile('curb') } as const;
  // Each sidewalk strip carries the rectangle whose sides are its kerbs (the shader darkens the paving along them).
  const strip = (minX: number, minZ: number, maxX: number, maxZ: number, kerb: Rect4) => {
    const start = walk.vertexCount;
    walk.flat(minX, minZ, maxX, maxZ, y, walkUv);
    walkRanges.push(rectRange(start, walk.vertexCount, kerb));
  };
  for (const blk of layout.blocks) {
    const r = blk.rect;
    const kerb = rect4(r);
    // Sidewalk ring (4 non-overlapping strips).
    strip(r.minX, r.minZ, r.maxX, r.minZ + sw, kerb);
    strip(r.minX, r.maxZ - sw, r.maxX, r.maxZ, kerb);
    strip(r.minX, r.minZ + sw, r.minX + sw, r.maxZ - sw, kerb);
    strip(r.maxX - sw, r.minZ + sw, r.maxX, r.maxZ - sw, kerb);
    // Curb faces, except where the sidewalk meets the canal (its quay wall runs on down there).
    const cz = (r.minZ + r.maxZ) / 2;
    const cx = (r.minX + r.maxX) / 2;
    if (!waterAt(layout, cx, r.maxZ + 0.5)) curbs.wall(r.minX, r.maxZ, r.maxX, r.maxZ, 0, y, curbUv);
    if (!waterAt(layout, r.maxX + 0.5, cz)) curbs.wall(r.maxX, r.maxZ, r.maxX, r.minZ, 0, y, curbUv);
    if (!waterAt(layout, cx, r.minZ - 0.5)) curbs.wall(r.maxX, r.minZ, r.minX, r.minZ, 0, y, curbUv);
    if (!waterAt(layout, r.minX - 0.5, cz)) curbs.wall(r.minX, r.minZ, r.minX, r.maxZ, 0, y, curbUv);
  }
  // The parks' own ground, lawns and paving in one (parkGround.ts); the software tier keeps the plain patches.
  const plan = view.software ? [] : groundPlan(layout);
  const park = new GeoBuilder(false);
  const parkSpans: Parameters<typeof addParkGround>[2][number][] = [];
  const louGarage = layout.garages.find((g) => g.poi === 'lou')!.rect;
  const louYard = louYardRect(view.world);
  // The docks' yards are paved in a material of their own (dockYard.ts).
  const docks = view.software ? [] : dockYards(layout);
  const dock = new GeoBuilder(false);
  const dockAt: GroundRange[] = [];
  const dockKind: GroundRange[] = [];
  for (const gp of layout.ground) {
    const yard = docks.find((d) => d.rect === gp.rect);
    if (yard) {
      const start = dock.vertexCount;
      patchSurface(dock, gp.rect.minX, gp.rect.minZ, gp.rect.maxX, gp.rect.maxZ, { kind: 'world', scale: surfaces.tile('lot') });
      dockAt.push({ start, end: dock.vertexCount, fill: yardAt(yard) });
      dockKind.push({ start, end: dock.vertexCount, fill: yardKind(yard, pavedSides(yard, layout)) });
      continue;
    }
    // Lou's yard and garage floor are laid with the promenade.
    if (!view.software && gp.kind === 'plaza' && (gp.rect === louYard || rectsOverlap(gp.rect, louGarage))) continue;
    const tex = GROUND_TEX[gp.kind];
    const detail = DETAIL[tex];
    const scale = detail === 'plain' ? 8 : surfaces.tile(detail);
    const area = parkOf(plan, gp.rect);
    const p = area ? { g: park, ranges: [], lawn: [], corners: [] } : patch(tex);
    const start = p.g.vertexCount;
    if (tex === 'grass') {
      // A lawn meeting a sidewalk spills a frayed strip onto the paving; the shader works its edge out from the
      // sidewalk's inner rectangle.
      const blk = layout.blocks.find((bl) => gp.rect.minX >= bl.rect.minX - 0.01 && gp.rect.maxX <= bl.rect.maxX + 0.01 && gp.rect.minZ >= bl.rect.minZ - 0.01 && gp.rect.maxZ <= bl.rect.maxZ + 0.01);
      const inner: Rect4 = blk ? [blk.rect.minX + sw, blk.rect.minZ + sw, blk.rect.maxX - sw, blk.rect.maxZ - sw] : [...NO_RECT];
      const out = (a: number, edge: number) => (Math.abs(a - edge) < 0.01 ? LAWN_OVERHANG : 0);
      const minX = gp.rect.minX - out(gp.rect.minX, inner[0]);
      const minZ = gp.rect.minZ - out(gp.rect.minZ, inner[1]);
      const maxX = gp.rect.maxX + out(gp.rect.maxX, inner[2]);
      const maxZ = gp.rect.maxZ + out(gp.rect.maxZ, inner[3]);
      patchSurface(p.g, minX, minZ, maxX, maxZ, { kind: 'world', scale });
      if (area) parkSpans.push({ start, end: park.vertexCount, area, inner, lawn: true });
      p.ranges.push(rectRange(start, p.g.vertexCount, inner));
      p.lawn.push(rectRange(start, p.g.vertexCount, rect4(gp.rect)));
      // A private yard keeps its corners: only a park's are cut across.
      if (gp.kind === 'grass') p.corners.push(rectRange(start, p.g.vertexCount, lawnPathCorners(gp.rect, layout.ground)));
    } else {
      patchSurface(p.g, gp.rect.minX, gp.rect.minZ, gp.rect.maxX, gp.rect.maxZ, { kind: 'world', scale: area ? surfaces.tile('grass') : scale });
      if (area) parkSpans.push({ start, end: park.vertexCount, area, inner: [...NO_RECT], lawn: false });
      // A car park carries its rectangle: High lays its bays out from it (groundDetail.lotBays).
      if (tex === 'asphalt') p.ranges.push(rectRange(start, p.g.vertexCount, rect4(gp.rect)));
    }
  }
  if (parkSpans.length) addParkGround(view, park, parkSpans);
  if (docks.length) {
    const paved = dockYardMaterial(surfaces.patch(view.wet.patch(surfaces.material('lot', 'asphalt')), 'lot'), dockLight(layout));
    paved.polygonOffset = true;
    paved.polygonOffsetFactor = -1;
    paved.polygonOffsetUnits = -1;
    const geo = setGroundAttribute(setGroundAttribute(dock.build(), dockAt, [0, 0, 0, 0], 'aYard'), dockKind, [0, 0, 0, 0], 'aYardIn');
    view.add(setGroundAttribute(geo, [], NO_RECT), paved, { name: 'ground-docks' });
  }
  for (const v of vergesOf(layout)) {
    const p = patch('grass');
    const start = p.g.vertexCount;
    p.g.flat(v.rect.minX, v.rect.minZ, v.rect.maxX, v.rect.maxZ, y + 0.004, { kind: 'world', scale: surfaces.tile('grass') });
    p.ranges.push(rectRange(start, p.g.vertexCount, v.edge));
    p.lawn.push(rectRange(start, p.g.vertexCount, [v.rect.maxX, v.rect.maxZ, v.rect.minX, v.rect.minZ]));
  }
  // Parking bay lines.
  const lines = new GeoBuilder(false);
  const lineRanges: GroundRange[] = [];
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
      const ax = cx - fx * 2.5;
      const az = cz - fz * 2.5;
      const bx = cx + fx * 2.5;
      const bz = cz + fz * 2.5;
      paintLine(lines, lineRanges, ax, az, bx, bz, 0.12, y + 0.012, () => 0, 0, PAINT_BAY);
    }
  }

  // Outer land around the city, short of the sea where it comes in: sidewalk ring + promenade strips + boardwalk.
  const b = layout.bounds;
  const water = layout.water.flatMap((w) => w.rects);
  const prom = view.software ? patch('plaza').g : new GeoBuilder(false);
  const wood = new GeoBuilder(false);
  const city: Rect4 = [b.cityMinX, b.cityMinZ, b.cityMaxX, b.cityMaxZ];
  const ring = [
    mkRect(b.cityMinX - sw, b.cityMinZ - sw, b.cityMaxX + sw, b.cityMinZ),
    mkRect(b.cityMinX - sw, b.cityMaxZ, b.cityMaxX + sw, b.cityMaxZ + sw),
    mkRect(b.cityMinX - sw, b.cityMinZ, b.cityMinX, b.cityMaxZ),
    mkRect(b.cityMaxX, b.cityMinZ, b.cityMaxX + sw, b.cityMaxZ),
  ];
  // Las Lomas County's links run through the west promenade at road level (render/country/roads.ts draws their mouths).
  const mouths = view.world.roads.mouths;
  for (const r of rectsMinus(ring, [...water, ...mouths])) strip(r.minX, r.minZ, r.maxX, r.maxZ, city);
  const promenade = [
    mkRect(b.landMinX, b.landMinZ, b.cityMinX - sw, b.landMaxZ),
    mkRect(b.cityMinX - sw, b.landMinZ, b.beachStartX, b.cityMinZ - sw),
    mkRect(b.cityMinX - sw, b.cityMaxZ + sw, b.beachStartX, b.landMaxZ),
  ];
  const ways = strips(view.world);
  const promRanges: GroundRange[] = [];
  for (const r of rectsMinus(promenade, [...water, ...mouths])) {
    const start = prom.vertexCount;
    prom.flat(r.minX, r.minZ, r.maxX, r.maxZ, y, { kind: 'world', scale: view.software ? 6 : surfaces.tile(DETAIL.plaza) });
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
    const mid = (louGarage.minX + louGarage.maxX) / 2;
    promRanges.push({ start, end: prom.vertexCount, fill: (x, _y, z, out) => {
      out[0] = x - mid;
      out[1] = z - louGarage.minZ;
      out[2] = 0;
      out[3] = 1;
    } });
  }
  if (!view.software) for (const p of promenadePlan(view.world).panels) {
    // Its lawns, and the soil of its beds, a little over the paving inside their kerbs.
    const g = patch(p.kind === 'lawn' ? 'grass' : 'dirt');
    const start = g.g.vertexCount;
    const r = p.rect;
    g.g.flat(r.minX, r.minZ, r.maxX, r.maxZ, y + (p.kind === 'lawn' ? 0.03 : 0.06), { kind: 'world', scale: p.kind === 'lawn' ? surfaces.tile('grass') : 8 });
    if (p.kind === 'lawn') g.lawn.push(rectRange(start, g.g.vertexCount, rect4(r)));
  }
  // The quays between the coast roads and the water: what the sea's cells keep inside the ring road.
  const roads = view.world.roads;
  const roadRects: Rect[] = [...roads.segments, ...roads.live.map((nd) => mkRect(nd.x - nd.halfX, nd.z - nd.halfZ, nd.x + nd.halfX, nd.z + nd.halfZ))];
  const paved: Rect[] = [...roadRects, ...layout.blocks.map((bl) => bl.rect)];
  for (const w of layout.water) {
    const inside = w.area.map((r) => mkRect(Math.max(r.minX, b.cityMinX), Math.max(r.minZ, b.cityMinZ), Math.min(r.maxX, b.cityMaxX), Math.min(r.maxZ, b.cityMaxZ)));
    for (const r of rectsMinus(inside, [...w.rects, ...paved])) strip(r.minX, r.minZ, r.maxX, r.maxZ, quayKerb(r, roadRects));
  }
  // Tactile pads a centimetre over the paving, their kerb rectangle reversed (the shader's flag for buff domed slabs).
  for (const t of tactilePads(layout, roads)) {
    const start = walk.vertexCount;
    walk.flat(t.rect.minX, t.rect.minZ, t.rect.maxX, t.rect.maxZ, y + 0.01, walkUv);
    walkRanges.push(rectRange(start, walk.vertexCount, padKerb(t.kerb)));
  }
  // Kerbs along every road edge with no block beside it: the ring road's outer edge, the coast roads, the bridges.
  const n = layout.n;
  const cell = (bi: number, bj: number) => (bi >= 0 && bi < n && bj >= 0 && bj < n ? cellBlock(layout, bi, bj) : null);
  for (const sg of roads.segments) {
    const a = roads.nodes[sg.a]!;
    if (sg.vertical) {
      if (!cell(a.i - 1, a.j)) curbs.wall(sg.minX, sg.maxZ, sg.minX, sg.minZ, 0, y, curbUv);
      if (!cell(a.i, a.j)) curbs.wall(sg.maxX, sg.minZ, sg.maxX, sg.maxZ, 0, y, curbUv);
    } else {
      if (!cell(a.i, a.j - 1)) curbs.wall(sg.minX, sg.minZ, sg.maxX, sg.minZ, 0, y, curbUv);
      if (!cell(a.i, a.j)) curbs.wall(sg.maxX, sg.maxZ, sg.minX, sg.maxZ, 0, y, curbUv);
    }
  }
  for (const nd of roads.live) {
    const x0 = nd.x - nd.halfX;
    const x1 = nd.x + nd.halfX;
    const z0 = nd.z - nd.halfZ;
    const z1 = nd.z + nd.halfZ;
    // A side with no road leaving it meets the pavement, unless one block runs on across it (inside a superblock).
    const open = (p: Block | null, q: Block | null) => !(p && p === q);
    if (nd.neighbors[0]! < 0 && open(cell(nd.i - 1, nd.j - 1), cell(nd.i, nd.j - 1))) curbs.wall(x0, z0, x1, z0, 0, y, curbUv);
    if (nd.neighbors[2]! < 0 && open(cell(nd.i - 1, nd.j), cell(nd.i, nd.j))) curbs.wall(x1, z1, x0, z1, 0, y, curbUv);
    if (nd.neighbors[3]! < 0 && open(cell(nd.i - 1, nd.j - 1), cell(nd.i - 1, nd.j))) curbs.wall(x0, z1, x0, z0, 0, y, curbUv);
    if (nd.neighbors[1]! < 0 && open(cell(nd.i, nd.j - 1), cell(nd.i, nd.j))) curbs.wall(x1, z0, x1, z1, 0, y, curbUv);
  }
  // The promenade's kerbs either side of each mouth, facing into it, and their kerbstones: a strip of the sidewalk a
  // centimetre over the promenade, its kerb the mouth's rectangle.
  for (const m of mouths) {
    curbs.wall(m.minX, m.minZ, m.maxX, m.minZ, 0, y, curbUv);
    curbs.wall(m.maxX, m.maxZ, m.minX, m.maxZ, 0, y, curbUv);
    for (const [z0, z1] of [[m.minZ - MOUTH_BAND, m.minZ], [m.maxZ, m.maxZ + MOUTH_BAND]] as const) {
      const start = walk.vertexCount;
      walk.flat(m.minX, z0, m.maxX, z1, y + 0.01, walkUv);
      walkRanges.push(rectRange(start, walk.vertexCount, rect4(m)));
    }
  }
  wood.flat(b.cityMaxX + sw, b.cityMinZ - sw, b.beachStartX, b.cityMaxZ + sw, y, { kind: 'world', scale: 4 });

  const wet = view.wet;
  // The city's beach, its promenade along the west edge: High's trodden sand and footprint trails.
  surfaces.uniforms.uGroundBeach.value.set(b.beachStartX, b.landMinZ, b.beachEndX, b.landMaxZ);
  view.add(setGroundAttribute(walk.build(), walkRanges, NO_RECT), surfaces.patch(wet.patch(surfaces.material('kerb'), false, false), 'kerb'), { name: 'sidewalks' });
  view.add(setGroundAttribute(curbs.build(), []), surfaces.patch(wet.patch(surfaces.material('curb')), 'curb'), { name: 'curbs' });
  if (!view.software) {
    const paved = promenadeMaterial(view, surfaces.patch(wet.patch(surfaces.material(DETAIL.plaza, 'plaza')), DETAIL.plaza));
    paved.polygonOffset = true;
    paved.polygonOffsetFactor = -1;
    paved.polygonOffsetUnits = -1;
    const geo = setGroundAttribute(prom.build(), promRanges, [0, 0, 0, 0], 'aStrip');
    view.add(setGroundAttribute(geo, [], NO_RECT), paved, { name: 'ground-promenade' });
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
    const geo = setGroundAttribute(p.g.build(), p.ranges, NO_RECT);
    if (k === 'grass') {
      setGroundAttribute(geo, p.lawn, [0, 0, 0, 0], 'aLawn');
      setGroundAttribute(geo, p.corners, [0, 0, 0, 0], 'aLawnPaths');
    }
    view.add(geo, m, { name: `ground-${k}` });
  }
  const lineMat = surfaces.paint(wet.patch(new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  view.add(setGroundAttribute(lines.build(), lineRanges), lineMat, { name: 'parking-lines' });
}
