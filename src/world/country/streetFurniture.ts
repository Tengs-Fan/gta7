// What stands on the pavements of Cedar Harbour, Kiln Point and Southbank besides the lamps and the trees: bicycle racks,
// bins and newspaper boxes by the kerb, benches and planters along the fronts, cafe tables where the pavement is deep
// enough, and raised beds with seats round them and terraces under parasols on the squares. The places are found once the rest of the city stands, so that
// nothing blocks a door, a crossing, a parked car or the lines people walk. Each piece is solid.
import { colliderDist } from '../colliders';
import { CURB_H } from '../constants';
import { frameAt, inPlanRect, worldX, worldZ } from '../frame';
import { hashInts, insetRect, mkRect, rectContains, type Rect } from '../layout';
import { lineLength, offsetLine, pointsOn } from '../outline';
import type { StaticWorld } from '../staticWorld';
import { DOWNTOWN_WALKS, MOTOR_COURTS, onDowntown } from './downtown';
import { MARKET_BAY } from './harbour';
import { HARBOUR_WALK, PIER_WALK } from './harbourWalk';
import { GLASS_GAP, INLET_LOTS, inletLawn, inletPavement, onInlet, YARD_LANES } from './inlet';
import { RIVET_X } from './rivetYard';
import { BOX_OFFICE, INLET_LAWNS } from './inletRow';
import { INLET_CYCLE, INLET_SECTIONS } from './inletRoads';
import { lanternWalk } from './lanternLane';
import { ENERGY_STATIONS } from '../energy';
import { MAIL_ROUND } from './mailRound';
import { PENDER_CAFE } from './pender';
import { GROVE_RECT, SOUTH_APRON } from './southParcels';
import { STRAND_CYCLE, STRAND_FOOT, STRAND_TURF } from './sunset';
import { SEAWALL_LINE } from './westSeawall';
import { MARKET as PUBLIC_MARKET, MARKET_ROOFS, MARKET_WALKS, PARK_PATHS } from './westPlaza';
import { WEST_ALLEYS } from './westBlocks';
import { BLUE_HOUR, HARBOUR_POLICE, SOUTH_CLINIC } from './westServices';
import { inSecondCity, onWestCity, WEST_SIDES } from './westCity';

export type PieceKind = 'rack' | 'bin' | 'papers' | 'bench' | 'planter' | 'table' | 'parasol' | 'bed';
/** A piece at (x, z), its front (local +z) turned by `rot` as a prop's. */
export interface Piece {
  kind: PieceKind;
  x: number;
  z: number;
  rot: number;
  /** 0..1, the piece's own. */
  hash: number;
}
/** Half extents (m) along local x and z, and the height that stops a body. */
export const PIECE: Record<PieceKind, { hx: number; hz: number; h: number }> = {
  rack: { hx: 1.15, hz: 0.28, h: 1 },
  bin: { hx: 0.3, hz: 0.3, h: 1.1 },
  papers: { hx: 0.72, hz: 0.24, h: 1.15 },
  bench: { hx: 0.95, hz: 0.33, h: 0.9 },
  planter: { hx: 1.1, hz: 0.38, h: 0.62 },
  table: { hx: 1.05, hz: 0.5, h: 0.78 },
  parasol: { hx: 1.05, hz: 0.5, h: 0.78 },
  bed: { hx: 2.6, hz: 1.45, h: 0.55 },
};

/** Kept open: where cars drive over the pavement, where stalls serve and where somebody takes off. */
const OPEN: readonly Rect[] = [
  ...MOTOR_COURTS.map((c, i) => insetRect(c, i ? -3 : -10)), ...YARD_LANES.map((c) => insetRect(c, -1.5)), ...INLET_LOTS, SOUTH_APRON, ...PENDER_CAFE.map((c) => c.canopy),
  mkRect(MARKET_BAY.x - 18, 100, MARKET_BAY.x + 18, 124),
  mkRect(GLASS_GAP.x - 9, -30, GLASS_GAP.x + 9, 14), mkRect(GLASS_GAP.x - 9, 222, GLASS_GAP.x + 9, 345), ...MARKET_ROOFS,
  // The passage through Rivet Yard, and where the letters' rider turns in to each of the three boxes.
  mkRect(RIVET_X - 7, 545, RIVET_X + 7, 712),
  mkRect(PUBLIC_MARKET.x - 9, PUBLIC_MARKET.job.z, PUBLIC_MARKET.x + 9, 858),
  ...MAIL_ROUND.map((m, i) => (i === 2 ? mkRect(m.x - 5, m.z - 10, m.x + 5, 758) : mkRect(m.x - 12, m.z - 12, m.x + 14, m.z + 12))),
  // From where the Crown, the market, the Narrows and Kiln Point are photographed for the postcards.
  ...[[-3712, 140], [-3720, 60.8], [-3578, 126], [-3458, 258], [-3251, 298]].map(([x, z]) => mkRect(x! - 3, z! - 3, x! + 3, z! + 3)),
];
/** The service lanes with their mouths: a car turns in over the pavement at either end. */
const ALLEYS = WEST_ALLEYS.map((r) => {
  const [u, v] = r.maxX - r.minX > r.maxZ - r.minZ ? [13, 1] : [1, 13];
  return { ...mkRect(r.minX - u, r.minZ - v, r.maxX + u, r.maxZ + v), frame: r.frame };
});
/** The doors one is served at. */
const SERVICES = [BLUE_HOUR, SOUTH_CLINIC, HARBOUR_POLICE, BOX_OFFICE, PUBLIC_MARKET.job];
/** Kept between a piece and the water (m). */
const EDGE = 2;
const share = (...ints: number[]) => hashInts(...ints) / 2 ** 32;

/** Whether grass lies at (x, z), or anything else that is not paved. */
function green(x: number, z: number): boolean {
  if (onDowntown(x, z)) {
    if (INLET_LAWNS.some(([x0, x1, z1]) => x > x0 - 1 && x < x1 + 1 && z < z1 + 1)) return true;
    if (z > 224 || (x > -3637 && x < -3619 && z > 131)) return true;
    return STRAND_TURF.some((rows) => {
      const xs = rows.map((r) => r[0]);
      return x > Math.min(...xs) - 1 && x < Math.max(...xs) + 1 && z > Math.min(...rows.map((r) => r[1])) - 1 && z < Math.max(...rows.map((r) => r[2])) + 1;
    });
  }
  if (onInlet(x, z)) return !inletPavement(x, z) || inletLawn(x, z) < 1;
  return !onWestCity(x, z) || rectContains(GROVE_RECT, x, z) || x < -3690;
}

export function streetFurniture(world: StaticWorld): Piece[] {
  const { layout, grid, walk } = world;
  const isOnRoad = (x: number, z: number) => world.isOnRoad(x, z);
  // The lines that stay open, by 16 m cells: what walks or drives along each, and how much wider (m) than a walking line it is.
  const cells = new Map<string, Array<[number, number, number, number, number]>>();
  const key = (x: number, z: number) => `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
  const line = (ax: number, az: number, bx: number, bz: number, wide = 0) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 8));
    const seen = new Set<string>();
    for (let i = 0; i <= steps; i++) for (const dx of [-11, 0, 11]) for (const dz of [-11, 0, 11]) seen.add(key(ax + ((bx - ax) * i) / steps + dx, az + ((bz - az) * i) / steps + dz));
    for (const k of seen) {
      const list = cells.get(k);
      if (list) list.push([ax, az, bx, bz, wide]);
      else cells.set(k, [[ax, az, bx, bz, wide]]);
    }
  };
  for (const n of walk.nodes) for (const e of n.edges) {
    const m = walk.nodes[e.to]!;
    if (e.to > n.id && inSecondCity(n.x, n.z)) line(n.x, n.z, m.x, m.z);
  }
  // The cycle tracks and the seawall beside them, and the ways through the market, a little past its ends.
  const along = (path: ArrayLike<number>, wide: number) => {
    for (let i = 2; i < path.length; i += 2) line(path[i - 2]!, path[i - 1]!, path[i]!, path[i + 1]!, wide);
  };
  for (const [path, wide] of [[STRAND_FOOT, 0.5], [STRAND_CYCLE, 0.9], [SEAWALL_LINE, 2.9], ...INLET_CYCLE.map((c) => [c, 1.1])] as Array<[Float64Array, number]>) along(path, wide);
  for (const path of PARK_PATHS) along(path.flatMap(({ x, z }) => [x, z]), 0.7);
  for (const { ax, az, bx, bz } of MARKET_WALKS) {
    const [ex, ez] = ax === bx ? [0, 14] : [14, 0];
    line(ax - ex, az - ez, bx + ex, bz + ez, 0.4);
  }
  // The cuts through to the Narrows' side of Inlet Street.
  for (const x of [-3560.5, -3436]) line(x, -18, x, 12);
  // The signed walks round the harbour, which cut the corners of the pavements.
  for (const path of [PIER_WALK, HARBOUR_WALK]) for (let i = 1; i < path.length; i++) line(path[i - 1]![0], path[i - 1]![1], path[i]![0], path[i]![1]);
  for (let i = 2; i < lanternWalk.length; i += 2) line(lanternWalk[i - 2]!, lanternWalk[i - 1]!, lanternWalk[i]!, lanternWalk[i + 1]!, 1.5);
  const offWalk = (x: number, z: number, d: number) => (cells.get(key(x, z)) ?? []).every(([ax, az, bx, bz, wide]) => {
    const [ux, uz] = [bx - ax, bz - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)));
    return Math.hypot(x - ax - t * ux, z - az - t * uz) >= d + wide;
  });
  const bays = layout.parking.filter((p) => inSecondCity(p.x, p.z));
  const out: Piece[] = [];

  /** The nearest solid to (x, z) within `reach` (m), or `reach`. */
  function room(x: number, z: number, reach: number): number {
    let d = reach;
    grid.query(x - reach, z - reach, x + reach, z + reach, (c) => {
      if (c.y0 < 2.4 && c.y1 > 0.3) d = Math.min(d, colliderDist(c, x, z));
    });
    return d;
  }

  /** Puts a piece down if `gap` m round it are free of solids, and it keeps off the roads, the grass and the walking lines. */
  function put(kind: PieceKind, x: number, z: number, rot: number, gap: number, aside = 1.05): boolean {
    // (Most places fail at the middle, and this is the cheapest test.)
    if (!offWalk(x, z, aside) || room(x, z, gap) < gap) return false;
    const { hx, hz, h } = PIECE[kind];
    const near = bays.filter((b) => Math.abs(b.x - x) < 7 && Math.abs(b.z - z) < 7);
    const f = frameAt(0, 0, x, z, rot);
    const nx = Math.max(1, Math.ceil(hx));
    const nz = Math.max(1, Math.ceil(hz));
    for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) {
      const [lx, lz] = [(i / nx) * hx, (j / nz) * hz];
      const [px, pz] = [worldX(f, lx, lz), worldZ(f, lx, lz)];
      if (!inSecondCity(px, pz) || !offWalk(px, pz, aside) || room(px, pz, gap) < gap || green(px, pz)) return false;
      if (OPEN.some((r) => rectContains(r, px, pz)) || ALLEYS.some((r) => inPlanRect(r.frame, r, px, pz))) return false;
      if (ENERGY_STATIONS.some((q) => Math.hypot(q.x - px, q.z - pz) < 27)) return false;
      if (SERVICES.some((q) => Math.hypot(q.x - px, q.z - pz) < 5.6)) return false;
      if (near.some((b) => Math.hypot(b.x - px, b.z - pz) < 3.9)) return false;
      if (isOnRoad(px, pz) || Math.abs(world.groundHeight(px, pz) - CURB_H) > 0.02) return false;
      // The edge of a quay, and the road round a corner.
      for (const [ex, ez] of [[EDGE, 0], [-EDGE, 0], [0, EDGE], [0, -EDGE]] as const) {
        if (kind !== 'rack' && kind !== 'bin' && kind !== 'papers' && isOnRoad(px + ex * 0.6, pz + ez * 0.6)) return false;
        if (!onDowntown(px + ex, pz + ez) && !onInlet(px + ex, pz + ez) && !onWestCity(px + ex, pz + ez)) return false;
      }
    }
    grid.addPlanBox(f, mkRect(-hx, -hz, hx, hz), CURB_H, CURB_H + h, 'bench');
    out.push({ kind, x, z, rot, hash: share(Math.round(x * 10), Math.round(z * 10), 0x57e) });
    return true;
  }

  const sides = [...DOWNTOWN_WALKS, ...INLET_SECTIONS.flatMap((s) => [offsetLine(s, -7.5), offsetLine(s, 7.5)]), ...WEST_SIDES.map((s) => s.path)];
  for (const path of sides) {
    const length = lineLength(path);
    if (length < 26) continue;
    const at = pointsOn(path);
    for (let d = 9; d < length - 9; d += 4.2) {
      const p = at(d);
      // Whoever takes a corner or a bend too fast runs wide over the kerb.
      const [back, on] = [at(Math.max(0, d - 14)), at(Math.min(length, d + 14))];
      if (d < 14 || d > length - 14 || back.dx * on.dx + back.dz * on.dz < 0.94) continue;
      // Away from the road.
      const s = isOnRoad(p.x - p.dz * 4, p.z + p.dx * 4) ? -1 : 1;
      const [nx, nz] = [-p.dz * s, p.dx * s];
      const pick = share(Math.round(p.x * 10), Math.round(p.z * 10), 0x3c1);
      const street = Math.atan2(-nx, -nz);
      // By the kerb, between the trees and the lamps: what people leave and throw away.
      const kerb = pick < 0.09 ? 'rack' : pick < 0.15 ? 'bin' : pick < 0.19 ? 'papers' : null;
      if (kerb) put(kerb, p.x - nx * 1.5, p.z - nz * 1.5, kerb === 'papers' ? street + Math.PI : street, 0.55, kerb === 'rack' ? 1.2 : 1.05);
      // Along the fronts, where the pavement is deep enough, in groups with the pavement open between them: tables before
      // a shop, or a bench between two planters.
      const group = Math.floor(d / 25.2);
      const slot = Math.round((d - 25.2 * group) / 4.2) - 1;
      if (slot < 0 || slot > 2) continue;
      let deep = 0;
      while (deep < 9 && room(p.x + nx * deep, p.z + nz * deep, 0.4) >= 0.4) deep += 0.4;
      if (deep < 3.4) continue;
      const cafe = deep > 4.2 && deep < 8.8 && share(Math.round(path[0]! * 10), Math.round(path[1]! * 10), group) < 0.45;
      const kind: PieceKind = cafe ? 'table' : slot === 1 ? 'bench' : 'planter';
      const off = Math.min(deep - 1.1, cafe ? 2.3 : 1.95);
      if (off < 1.5) continue;
      put(kind, p.x + nx * off, p.z + nz * off, street, 0.75);
    }
  }
  // On the squares and the broad corners, in rows: a raised bed with a seat along each side. Not in the courts behind the houses.
  const [step, span] = [14, { minX: -3850, maxX: -3060, minZ: -150, maxZ: 1060 }];
  for (let z = span.minZ; z < span.maxZ; z += step) for (let x = span.minX; x < span.maxX; x += step) {
    if (!inSecondCity(x, z) || offWalk(x, z, 11)) continue;
    const turn = share(Math.round(x), Math.round(z), 0x9b) < 0.5 ? 0 : Math.PI / 2;
    for (const [dx, dz] of [[0, 0], [2.4, 2.4], [-2.4, 2.4], [2.4, -2.4], [-2.4, -2.4]] as const) {
      if (put('bed', x + dx, z + dz, turn, 2.3, 2.1)) break;
    }
  }
  // What is still bare for 6 m round after that, away from the walking lines too: by the street a cafe's terrace under
  // parasols with a trough at either end, elsewhere a garden of two beds.
  for (let z = span.minZ; z < span.maxZ; z += 4) for (let x = span.minX; x < span.maxX; x += 4) {
    if (!inSecondCity(x, z) || offWalk(x, z, 30) || room(x, z, 6) < 6 || isOnRoad(x, z) || green(x, z)) continue;
    const pick = share(Math.round(x), Math.round(z), 0x7e4);
    const turn = (pick * 64) % 1 < 0.5 ? 0 : Math.PI / 2;
    const f = frameAt(0, 0, x, z, turn);
    const at = (kind: PieceKind, lx: number, lz: number, rot = 0, aside = 1.3) => put(kind, worldX(f, lx, lz), worldZ(f, lx, lz), turn + rot, 0.9, aside);
    if (pick < 0.42 && !offWalk(x, z, 13)) {
      let n = 0;
      for (const lx of [-1.9, 1.9]) for (const lz of [-1.7, 1.7]) if (at('parasol', lx, lz)) n++;
      if (n > 1) for (const lx of [-4.6, 4.6]) at('planter', lx, 0, Math.PI / 2);
    } else for (const lz of [-2.6, 2.6]) at('bed', 0, lz, 0, 2.1);
  }
  return out;
}
