// What lies on the ground of the city's parks and Civic Plaza, from the layout alone: the paved cross and the ring round
// each fountain, gravel paths that bend round the trees to the park's corners, flower beds, the bark pit of a playground
// and the ground worn bare beside them. The ground's shader reads it as a map (PARK_STEP m a texel, all the parks in one
// texture), the grass blades keep off what is not lawn, and parks.ts plants the beds and furnishes the pits. No collider,
// spawn or prop comes from here.

import { cemeteryWall } from '../../world/cemeteryWall';
import { inPlanRect, localX, localZ, toWorld, type Frame } from '../../world/frame';
import { toPlan } from '../placed';
import { hashInts, type CityLayout, type Rect } from '../../world/layout';
import { attractionOf } from '../../world/attractions';
import { hillSignLetters } from '../../world/terrain';
import { inRing } from './shapes';
import { wedgesOf } from './verges';

export const PARK_STEP = 0.25;
/** Half the width (m) of the paved cross (world/layout.ts buildPark), and the paving's radius round a park's fountain. */
export const CROSS = 2.5;
export const RING = 9.4;
/** Half the width (m) of a gravel path. */
const GRAVEL = 1.05;
/** The map's margin (m) round each park's box. */
export const PARK_MARGIN = 1;
/** The playground pit's radius (m). */
export const PIT = 6.2;

export type P2 = readonly [number, number];

/** A bed: an arc round the fountain, or a straight strip; both as a centre line and a half width. */
export interface Bed {
  line: P2[];
  half: number;
  /** Which planting it takes. */
  kind: number;
  /** A clipped hedge along the edge away from the path (the plaza's). */
  hedge: boolean;
}

export interface ParkArea {
  zone: string;
  /** Paved in slabs from edge to edge, but for its lawns. */
  square: boolean;
  /** Where its plan stands; everything below lies in the plan. */
  frame: Frame;
  box: Rect;
  cx: number;
  cz: number;
  trees: Array<{ x: number; z: number; r: number }>;
  bushes: Array<{ x: number; z: number; r: number }>;
  paths: P2[][];
  beds: Bed[];
  lawns: Rect[];
  /** The castle's ground, all paving. */
  court: Rect | null;
  pit: { x: number; z: number } | null;
  /** A cemetery's headstones: it has no paved cross, and the grass before each is worn. */
  graves?: Array<{ x: number; z: number }>;
}

/** An area the map draws: its corner in the map and the whole map's size, in texels. */
export interface MapArea extends ParkArea {
  u: number;
  v: number;
  map: { readonly w: number; readonly h: number };
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v));

/** Distance (m) from (x, z) to the line. */
export function lineDist(line: readonly P2[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [[ax, az], [bx, bz]] = [line[i - 1]!, line[i]!];
    const [dx, dz] = [bx - ax, bz - az];
    const t = clamp(((x - ax) * dx + (z - az) * dz) / Math.max(dx * dx + dz * dz, 1e-9));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

/** A path from a to b, a gentle bow that then gives way to the trees. */
function wander(a: P2, b: P2, trees: ParkArea['trees'], bow: number): P2[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(6, Math.round(len / 1.5));
  const [nx, nz] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  const p = Array.from({ length: n + 1 }, (_, i): [number, number] => {
    const t = i / n;
    const o = bow * Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI) * len;
    return [a[0] + (b[0] - a[0]) * t + nx * o, a[1] + (b[1] - a[1]) * t + nz * o];
  });
  for (let pass = 0; pass < 120; pass++) {
    // At the end the trees have the last word.
    const taut = pass < 90 ? 0.45 : 0.12;
    for (let i = 1; i < n; i++) {
      const q = p[i]!;
      for (const t of trees) {
        const [dx, dz] = [q[0] - t.x, q[1] - t.z];
        const d = Math.hypot(dx, dz) || 1e-3;
        const need = GRAVEL + t.r + 0.35;
        if (d < need) {
          q[0] += (dx / d) * (need - d) * 0.5;
          q[1] += (dz / d) * (need - d) * 0.5;
        }
      }
      q[0] += ((p[i - 1]![0] + p[i + 1]![0]) / 2 - q[0]) * taut;
      q[1] += ((p[i - 1]![1] + p[i + 1]![1]) / 2 - q[1]) * taut;
    }
  }
  return p;
}

const arc = (cx: number, cz: number, r: number, a0: number, a1: number): P2[] => Array.from({ length: 9 }, (_, i) => {
  const a = a0 + ((a1 - a0) * i) / 8;
  return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] as const;
});

const plans = new WeakMap<CityLayout, ParkArea[]>();

/** The parks as they are laid out, the same for everyone who asks of a layout. */
export function parkPlan(layout: CityLayout): ParkArea[] {
  const known = plans.get(layout);
  if (known) return known;
  const out: ParkArea[] = [];
  // The hyphen stands over the cross path on struts: the path runs under it.
  const letters = hillSignLetters(layout.rises).filter((l) => l.char !== '-').map((l) => l.box);
  for (const block of layout.blocks) {
    const square = block.zone === 'Civic Plaza';
    if (square ? layout.sights.some((s) => s.id === 'hall') : block.district !== 'park') continue;
    const [cx, cz] = [(block.lot.minX + block.lot.maxX) / 2, (block.lot.minZ + block.lot.maxZ) / 2];
    const box = square ? { minX: cx - 34, minZ: block.lot.minZ, maxX: cx + 34, maxZ: block.lot.maxZ } : block.lot;
    const inside = (p: { x: number; z: number }) => p.x > box.minX && p.x < box.maxX && p.z > box.minZ && p.z < box.maxZ;
    const growing = (kind: 'tree' | 'bush', r: number) => layout.props.filter((p) => p.kind === kind).map((p) => ({ x: localX(block.frame, p.x, p.z), z: localZ(block.frame, p.x, p.z), r: r * p.scale })).filter(inside);
    const trees = growing('tree', 0.32);
    const bushes = growing('bush', 0.85);
    const lawns = layout.ground.filter((g) => g.kind === 'grass' && g.frame === block.frame && g.rect.minX >= box.minX && g.rect.maxX <= box.maxX && g.rect.minZ >= box.minZ && g.rect.maxZ <= box.maxZ).map((g) => g.rect);
    const area: ParkArea = { zone: block.zone, square, frame: block.frame, box, cx, cz, trees, bushes, paths: [], beds: [], lawns, court: layout.sights.find((s) => s.ground.frame === block.frame)?.ground ?? null, pit: null };
    const inCourt = (x: number, z: number, by: number) => !!area.court && x > area.court.minX - by && x < area.court.maxX + by && z > area.court.minZ - by && z < area.court.maxZ + by;
    const salt = Math.round(cx * 7 + cz);
    if (square) {
      // Planted along each lawn's long sides, in runs with gaps to walk through.
      for (const l of lawns) {
        for (const [z, k] of [[l.minZ + 1, 0], [l.maxZ - 1, 1]] as const) {
          const run = (l.maxX - l.minX) / 3;
          for (let i = 0; i < 3; i++) area.beds.push({ line: [[l.minX + i * run + 1.6, z], [l.minX + (i + 1) * run - 1.6, z]], half: 0.8, kind: i + k * 2, hedge: true });
        }
      }
    } else {
      for (let q = 0; q < 4; q++) {
        const [sx, sz] = [q === 0 || q === 3 ? 1 : -1, q < 2 ? 1 : -1];
        const corner: P2 = [sx > 0 ? box.maxX : box.minX, sz > 0 ? box.maxZ : box.minZ];
        const quad: Rect = { minX: Math.min(cx, corner[0]), maxX: Math.max(cx, corner[0]), minZ: Math.min(cz, corner[1]), maxZ: Math.max(cz, corner[1]) };
        // Hillcrest's letters stand where two of its paths would run.
        const barred = letters.some((l) => l.minX < quad.maxX && l.maxX > quad.minX && l.minZ < quad.maxZ && l.maxZ > quad.minZ);
        if (!barred) area.paths.push(wander([cx + sx * RING * 0.68, cz + sz * RING * 0.68], corner, trees, (q % 2 ? 1 : -1) * 0.16));
        // Two beds a quarter round the ring, the path between them.
        const mid = (Math.atan2(sz, sx) + Math.PI * 2) % (Math.PI * 2);
        const r = RING + 1.5;
        for (const side of [-1, 1]) area.beds.push({ line: arc(cx, cz, r, mid + side * (barred ? 0.02 : 0.19), mid + side * 0.45), half: 1.15, kind: q + (side > 0 ? 1 : 0), hedge: false });
      }
      // Narrow beds along the cross, on both its sides, every so often.
      for (const [dx, dz, reach] of [[1, 0, (box.maxX - box.minX) / 2], [-1, 0, (box.maxX - box.minX) / 2], [0, 1, (box.maxZ - box.minZ) / 2], [0, -1, (box.maxZ - box.minZ) / 2]] as const) {
        for (let k = 0, d = RING + 7; d + 7 < reach; k++, d += 14) {
          for (const side of [-1, 1]) {
            const o = side * (CROSS + 0.85);
            const at = (t: number): P2 => [cx + dx * t - dz * o, cz + dz * t + dx * o];
            const line = [at(d), at(d + 6)];
            const clear = trees.every((t) => lineDist(line, t.x, t.z) > 1.2) && letters.every((l) => at(d + 3)[0] < l.minX - 5 || at(d + 3)[0] > l.maxX + 5 || Math.abs(at(d + 3)[1] - (l.minZ + l.maxZ) / 2) > 7);
            if (clear) area.beds.push({ line, half: 0.5, kind: k + (dx || dz ? 2 : 0), hedge: false });
          }
        }
      }
      // The playground where fewest trees stand, off the paths.
      let best = Infinity;
      for (let x = box.minX + PIT + 2; x <= box.maxX - PIT - 2; x += 2) {
        for (let z = box.minZ + PIT + 2; z <= box.maxZ - PIT - 2; z += 2) {
          if (Math.abs(x - cx) < PIT + CROSS + 2.2 || Math.abs(z - cz) < PIT + CROSS + 2.2 || Math.hypot(x - cx, z - cz) < RING + PIT + 4) continue;
          if (area.paths.some((p) => lineDist(p, x, z) < PIT + GRAVEL + 0.4)) continue;
          if (letters.some((l) => x > l.minX - PIT - 4 && x < l.maxX + PIT + 4 && z > l.minZ - PIT - 4 && z < l.maxZ + PIT + 4)) continue;
          if (inCourt(x, z, PIT + 4)) continue;
          // Level ground.
          const crowd = trees.reduce((n, t) => n + Math.max(0, 1 - Math.hypot(t.x - x, t.z - z) / (PIT + 1)), 0);
          const slope = layout.rises.length && area.zone === 'Hillcrest Green' ? Math.max(0, 70 - Math.hypot(x - cx, z - cz)) * 0.05 : 0;
          const score = crowd + slope + (hashInts(x, z, salt) >>> 0) / 4294967296 / 20;
          if (score < best) {
            best = score;
            area.pit = { x, z };
          }
        }
      }
    }
    area.beds = area.beds.filter((b) => !b.line.some(([x, z]) => inCourt(x, z, b.half + 0.3)));
    out.push(area);
  }
  plans.set(layout, out);
  return out;
}


const grounds = new WeakMap<CityLayout, MapArea[]>();

/** The areas whose ground the map draws: the parks, and Eternal Rest Cemetery, which takes nothing else of theirs. */
export function groundPlan(layout: CityLayout): MapArea[] {
  const known = grounds.get(layout);
  if (known) return known;
  const parks = parkPlan(layout);
  const { frame, rect: box, anchors } = attractionOf(layout, 'cemetery');
  const inside = (r: Rect) => r.minX >= box.minX && r.maxX <= box.maxX && r.minZ >= box.minZ && r.maxZ <= box.maxZ;
  const [cx, cz] = [(box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2];
  // On a block that bends a lawn lies between the wall and the pavement: it is the cemetery's too, and has its paths where the wall is open.
  const mid = toWorld(frame, cx, cz);
  const lawn = wedgesOf(layout).find((w) => inRing(w.ring, mid.x, mid.z));
  const round = lawn ? Array.from({ length: lawn.ring.length / 2 }, (_, i) => toPlan(frame, { x: lawn.ring[2 * i]!, z: lawn.ring[2 * i + 1]! })) : [];
  const [xs, zs] = [round.map((p) => p.x), round.map((p) => p.z)];
  const all: Rect = { minX: Math.min(box.minX, ...xs), minZ: Math.min(box.minZ, ...zs), maxX: Math.max(box.maxX, ...xs), maxZ: Math.max(box.maxZ, ...zs) };
  const wall = cemeteryWall(layout);
  const open = (x: number, z: number) => !wall.some(({ rect: r }) => x > r.minX - 0.5 && x < r.maxX + 0.5 && z > r.minZ - 0.5 && z < r.maxZ + 0.5);
  // Gravel down the middle of every paved strip of the layout, and from the nearest of them to each vault's door.
  const strips = layout.ground.filter((g) => g.kind === 'plaza' && g.frame === frame && inside(g.rect)).map((g) => g.rect);
  const paths: P2[][] = strips.map((r) => {
    const [x, z] = [(r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2];
    /** Where one ends that runs to `edge`: 2 m on; with a lawn outside the lot, from an open side at the pavement and at a wall within it. */
    const end = (way: number, edge: number, lot: number, far: number, free: boolean) => (!lawn || Math.abs(edge - lot) > 0.5 ? edge + 2 * way : free ? far + 2 * way : edge - 1.6 * way);
    if (r.maxX - r.minX > r.maxZ - r.minZ) return [[end(-1, r.minX, box.minX, all.minX, open(box.minX, z)), z], [end(1, r.maxX, box.maxX, all.maxX, open(box.maxX, z)), z]];
    return [[x, end(-1, r.minZ, box.minZ, all.minZ, open(x, box.minZ))], [x, end(1, r.maxZ, box.maxZ, all.maxZ, open(x, box.maxZ))]];
  });
  for (const m of anchors.mausoleums) {
    const [x, z] = [(m.rect.minX + m.rect.maxX) / 2, m.rect.minZ];
    const to = Math.max(...strips.filter((r) => r.maxX - r.minX > 50 && r.maxZ < z).map((r) => r.maxZ));
    paths.push([[x, z], [x, to - 1]]);
  }
  const at = (kind: string, r: number) => layout.props.filter((p) => p.kind === kind && inPlanRect(frame, box, p.x, p.z)).map((p) => ({ ...toPlan(frame, p), r }));
  const area: ParkArea = { zone: 'Eternal Rest Cemetery', square: false, frame, box: all, cx, cz, trees: [...at('cypress', 0.25), ...at('palm', 0.25)], bushes: [], paths, beds: [], lawns: [], court: null, pit: null, graves: at('headstone', 0) };
  // Side by side: the first in a column of its own, the others over each other beside it, the cemetery where the map stays lowest.
  const spots = [...parks, area].map((a) => ({ a, w: Math.ceil((a.box.maxX - a.box.minX + 2 * PARK_MARGIN) / PARK_STEP), h: Math.ceil((a.box.maxZ - a.box.minZ + 2 * PARK_MARGIN) / PARK_STEP), u: 0, v: 0 }));
  const [big, last] = [spots[0]!, spots[spots.length - 1]!];
  let v = 0;
  for (const s of spots.slice(1)) {
    if (s === last && big.h < v) s.v = big.h + 2;
    else [s.u, s.v] = [big.w + 2, v];
    v += s.h + 2;
  }
  const map = { w: Math.max(...spots.map((s) => s.u + s.w)), h: Math.max(...spots.map((s) => s.v + s.h)) };
  const out = spots.map((s) => ({ ...s.a, u: s.u, v: s.v, map }));
  grounds.set(layout, out);
  return out;
}

const maps = new WeakMap<CityLayout, Uint8Array>();

/** How far (m) round a park's features the map says anything of them. */
const REACH = 3;

/** Every park's surfaces: R paving, G gravel, B planted or bark (each 0.5 at its edge and a metre from 0 to 1), A worn ground. */
export function parkMapData(layout: CityLayout): Uint8Array {
  const known = maps.get(layout);
  if (known) return known;
  const plan = groundPlan(layout);
  const { map } = plan[0]!;
  const data = new Uint8Array(map.w * map.h * 4);
  for (const a of plan) {
    const [x0, z0] = [a.box.minX - PARK_MARGIN, a.box.minZ - PARK_MARGIN];
    const [w, h] = [Math.ceil((a.box.maxX - x0 + PARK_MARGIN) / PARK_STEP), Math.ceil((a.box.maxZ - z0 + PARK_MARGIN) / PARK_STEP)];
    /** Over the texels within `r` m of the box (ax, az, bx, bz): `f` gives a channel's value there, kept if it is more. */
    const paint = (ax: number, az: number, bx: number, bz: number, r: number, ch: number, f: (x: number, z: number, k: number) => number): void => {
      const [i0, i1] = [Math.max(0, Math.floor((Math.min(ax, bx) - r - x0) / PARK_STEP)), Math.min(w - 1, Math.ceil((Math.max(ax, bx) + r - x0) / PARK_STEP))];
      const [j0, j1] = [Math.max(0, Math.floor((Math.min(az, bz) - r - z0) / PARK_STEP)), Math.min(h - 1, Math.ceil((Math.max(az, bz) + r - z0) / PARK_STEP))];
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = ((a.v + j) * map.w + a.u + i) * 4;
          const v = 255 * clamp(f(x0 + (i + 0.5) * PARK_STEP, z0 + (j + 0.5) * PARK_STEP, k));
          if (v > data[k + ch]!) data[k + ch] = v;
        }
      }
    };
    const along = (line: readonly P2[], r: number, ch: number, f: (d: number, x: number, z: number) => number): void => {
      for (let i = 1; i < line.length; i++) {
        const seg = [line[i - 1]!, line[i]!];
        paint(...seg[0]!, ...seg[1]!, r, ch, (x, z) => f(lineDist(seg, x, z), x, z));
      }
    };
    const { box, cx, cz } = a;
    if (!a.graves) paint(box.minX, box.minZ, box.maxX, box.maxZ, PARK_MARGIN, 0, (x, z) => {
      if (!a.square) return 0.5 + Math.max(CROSS - Math.min(Math.abs(x - cx), Math.abs(z - cz)), RING - Math.hypot(x - cx, z - cz));
      return 0.5 + Math.min(...a.lawns.map((l) => -Math.min(x - l.minX, l.maxX - x, z - l.minZ, l.maxZ - z)));
    });
    if (a.court) {
      const { minX, minZ, maxX, maxZ } = a.court;
      paint(minX, minZ, maxX, maxZ, 1, 0, (x, z) => 0.5 + Math.min(x - minX, maxX - x, z - minZ, maxZ - z));
    }
    for (const b of a.beds) along(b.line, b.half + 1, 2, (d) => 0.5 + b.half - d);
    if (a.square) {
      for (const t of a.trees) paint(t.x, t.z, t.x, t.z, 2, 2, (x, z, k) => (data[k]! < 128 ? 1.4 - Math.hypot(t.x - x, t.z - z) : 0));
      continue;
    }
    for (const p of a.paths) {
      // The gravel stops short of a trunk that stands in its way.
      const crowding = a.trees.filter((t) => lineDist(p, t.x, t.z) < GRAVEL + t.r + 1);
      along(p, GRAVEL + 1, 1, (d, x, z) => crowding.reduce((v, t) => Math.min(v, Math.hypot(t.x - x, t.z - z) - t.r), 0.5 + GRAVEL - d));
      along(p, GRAVEL + REACH, 3, (d) => 0.75 * clamp(1 + (GRAVEL - d) / 1.4));
    }
    // Worn along the paving, at the trees' feet, round the pit and on the way to it.
    for (const g of a.graves ?? []) paint(g.x, g.z, g.x, g.z, 3, 3, (x, z) => 0.62 * clamp(1.5 - Math.hypot((x - g.x) / 0.75, (z - g.z + 0.9) / 1.35)));
    if (!a.graves) paint(cx, box.minZ, cx, box.maxZ, CROSS + 1, 3, (x) => 0.7 * clamp(1 + (CROSS - Math.abs(x - cx)) / 0.9));
    if (!a.graves) paint(box.minX, cz, box.maxX, cz, CROSS + 1, 3, (_x, z) => 0.7 * clamp(1 + (CROSS - Math.abs(z - cz)) / 0.9));
    for (const t of a.trees) {
      paint(t.x, t.z, t.x, t.z, 4, 3, (x, z) => 0.5 * clamp(1 - (Math.hypot(t.x - x, t.z - z) - 1) / 2.2));
      if (!a.graves) paint(t.x, t.z, t.x, t.z, 2.4, 2, (x, z, k) => (data[k]! < 180 && data[k + 1]! < 100 ? 1.25 + t.r - Math.hypot(t.x - x, t.z - z) : 0));
    }
    // The shrubs' feet stand in bark too.
    for (const b of a.bushes) paint(b.x, b.z, b.x, b.z, 2.4, 2, (x, z, k) => (data[k]! < 180 && data[k + 1]! < 100 ? 0.3 + b.r - Math.hypot(b.x - x, b.z - z) : 0));
    if (!a.pit) continue;
    const { x: px, z: pz } = a.pit;
    paint(px, pz, px, pz, PIT + 1, 2, (x, z) => 0.5 + PIT - Math.hypot(x - px, z - pz));
    paint(px, pz, px, pz, PIT + REACH, 3, (x, z) => 0.9 * clamp(1 + (PIT - Math.hypot(x - px, z - pz)) / 3));
    // To the nearer arm of the cross, slanting towards the fountain as people do.
    const [dx, dz] = [px - cx, pz - cz];
    const to: P2 = Math.abs(dx) < Math.abs(dz) ? [cx, pz - Math.sign(dz) * Math.min(8, Math.abs(dz))] : [px - Math.sign(dx) * Math.min(8, Math.abs(dx)), cz];
    along([[px, pz], to], REACH, 3, (d) => 0.9 * clamp(1.35 - d / 0.9));
  }
  maps.set(layout, data);
  return data;
}

/** The map at the world's (wx, wz), its four channels from 0 to 255, or null outside the parks. */
export function parkAt(layout: CityLayout, wx: number, wz: number): Uint8Array | null {
  const a = groundPlan(layout).find((q) => inPlanRect(q.frame, q.box, wx, wz));
  if (!a) return null;
  const [x, z] = [localX(a.frame, wx, wz), localZ(a.frame, wx, wz)];
  const k = ((a.v + Math.floor((z - a.box.minZ + PARK_MARGIN) / PARK_STEP)) * a.map.w + a.u + Math.floor((x - a.box.minX + PARK_MARGIN) / PARK_STEP)) * 4;
  return parkMapData(layout).subarray(k, k + 4);
}

/** Whether (x, z) lies in a park on something other than its lawn. */
export function offLawn(layout: CityLayout, x: number, z: number): boolean {
  const s = parkAt(layout, x, z);
  return !!s && (Math.max(s[0]!, s[1]!, s[2]!) > 110 || s[3]! > 150);
}
