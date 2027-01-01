// How many people belong on which pavement (single player, with sim.streetCrime.crowd, not on a clock): a street of shops
// at noon is full, one of houses in the hills is not, the promenade is for sunny days. Every pavement is cut into
// stretches of some CELL m; each wants so many people a metre, by what stands along it, the hour and the rain, and more
// of them where the player looks than behind his back. PedSystem lets those over a stretch's number go where nobody sees
// it, and puts new ones round the corner from where they are wanted, walking that way: nobody appears before his eyes.

import { clamp } from '../core/math';
import { harbourBuildings } from '../world/country/harbour';
import { WEST_BUILDINGS } from '../world/country/westBlocks';
import { isRavenHead } from '../world/country/raven';
import { inSecondCity } from '../world/country/westCity';
import { IDENTITY, inPlanRect } from '../world/frame';
import type { Building } from '../world/layout';
import { nearestOnLine, OutlineIndex } from '../world/outline';
import type { SquareUse } from '../world/squares';
import type { StaticWorld } from '../world/staticWorld';

export type PavementKind = 'shops' | 'offices' | 'homes' | 'works' | 'park' | 'beach' | 'coast' | 'quay' | 'square' | 'lane' | 'market';

export interface Cell {
  /** The pavement's edge (walk graph nodes a to b), the middle of the stretch and its length (m). */
  readonly a: number;
  readonly b: number;
  readonly x: number;
  readonly z: number;
  readonly length: number;
  readonly kind: PavementKind;
  /** People a metre at its busiest. */
  readonly full: number;
}

export interface Wanted {
  cell: Cell;
  /** m from the middle of things. */
  d: number;
  seen: boolean;
  want: number;
  have: number;
  /** On their way to it. */
  due: number;
}

/** How many people `w` is short of, most of those on their way taken as there. */
export function lack(w: Wanted): number {
  return Math.max(0, w.want - w.have - 0.6 * w.due);
}

/** The walk edge between nodes `a` and `b`, either way round. */
export function edgeKey(a: number, b: number): number {
  return a < b ? a * 65536 + b : b * 65536 + a;
}

const CELL = 14;
/** The stretches this near (m) count. */
export const REACH = 105;
/** Of the number a stretch in full view has: one further off in view, one out of sight close by, one out of sight further off. */
const NEAR_VIEW = 60;
const FAR_SHARE = 0.5;
const HIDDEN_NEAR = 0.33;
const HIDDEN_FAR = 0.08;
/** At most this many people in all, and at least this many. */
export const MOST = 80;
const LEAST = 6;

/** Shares of the day (hours, value), joined by straight lines. */
type Day = ReadonlyArray<readonly [number, number]>;
const DAY: Record<PavementKind, Day> = {
  shops: [[0, 0.3], [2, 0.22], [5, 0.22], [8, 0.5], [11, 0.95], [12, 1], [18, 1], [20, 0.75], [24, 0.3]],
  offices: [[0, 0.2], [5, 0.2], [7.5, 0.8], [9, 0.7], [12, 1], [14, 0.85], [17.5, 1], [19, 0.35], [22, 0.24], [24, 0.2]],
  homes: [[0, 0.25], [5, 0.2], [8, 1], [12, 0.8], [18, 1], [21, 0.6], [24, 0.25]],
  works: [[0, 0.25], [5, 0.35], [7, 1], [17, 1], [19, 0.4], [24, 0.25]],
  park: [[0, 0.05], [6, 0.05], [9, 0.7], [12, 1], [18, 1], [21, 0.3], [24, 0.05]],
  beach: [[0, 0.12], [2, 0.07], [6, 0.07], [9, 0.6], [12, 1], [19, 1], [21, 0.6], [24, 0.12]],
  coast: [[0, 0.05], [6, 0.08], [9, 0.8], [18, 1], [21, 0.4], [24, 0.05]],
  quay: [[0, 0], [7, 0], [9, 0.7], [11, 1], [17, 1], [20, 0], [24, 0]],
  square: [[0, 0.2], [2, 0.08], [6, 0.08], [9, 0.7], [12, 1], [21, 1], [23, 0.5], [24, 0.2]],
  lane: [[0, 0.5], [2, 0.1], [9, 0.1], [11, 0.7], [12, 0.85], [17, 0.85], [19, 1], [22.5, 1], [24, 0.5]],
  market: [[0, 0.05], [6, 0.05], [8, 0.6], [10, 1], [18, 1], [20, 0.1], [24, 0.05]],
};
const RAIN: Record<PavementKind, number> = { shops: 0.55, offices: 0.7, homes: 0.5, works: 0.8, park: 0.12, beach: 0.06, coast: 0.1, quay: 0, square: 0.2, lane: 0.3, market: 0.35 };

/** The places off the street (world/squares.ts): what each counts as, and the people a metre of its ways at its busiest. */
const SQUARES: Record<SquareUse, readonly [PavementKind, number]> = {
  plaza: ['square', 0.014], lane: ['lane', 0.036], hall: ['market', 0.055], market: ['quay', 0.025], sand: ['quay', 0.025], boats: ['quay', 0.035],
};

/** How busy such a place is at `hour` in the `rain`, 0 to 1. */
export const bustle = (use: SquareUse, hour: number, rain: number): number => share(SQUARES[use][0], hour, rain);

function level(day: Day, h: number): number {
  for (let i = 1; i < day.length; i++) {
    const [h1, v1] = day[i]!;
    if (h > h1) continue;
    const [h0, v0] = day[i - 1]!;
    return v0 + ((v1 - v0) * (h - h0)) / (h1 - h0);
  }
  return day[day.length - 1]![1];
}

/** The people a metre a stretch of `kind` has at `hour`, of its busiest, in the `rain` (0 to 1). */
export function share(kind: PavementKind, hour: number, rain: number): number {
  return level(DAY[kind], hour) * (1 + (RAIN[kind] - 1) * clamp(rain * 2, 0, 1));
}

/** Which building (x, z) is in. */
function built(among: readonly Building[], x: number, z: number): Building | undefined {
  return among.find((b) => inPlanRect(b.frame, b.rect, x, z));
}

const cache = new WeakMap<StaticWorld, Cell[]>();

/** Both cities' pavements in stretches (Les Collines County's footpaths are not among them). */
export function pavementCells(world: StaticWorld): Cell[] {
  let cells = cache.get(world);
  if (cells) return cells;
  cells = [];
  cache.set(world, cells);
  const { layout, walk } = world;
  const blocks = layout.blocks.map((b) => ({ district: b.district, bi: b.bi, bj: b.bj, within: new OutlineIndex([b.outline]) }));
  // The market streets of the old quarters, and the block of the distillery.
  const { quarters, distillery } = layout.plan;
  const markets = new Set(quarters?.flatMap((q) => q.market ?? []));
  const stalls = layout.streets.filter((s) => markets.has(s.line.name));
  // Before the market hall's doors.
  const hall = layout.sights.find((s) => s.id === 'market')?.frame;
  const front = { minX: -26, maxX: 30, minZ: 30, maxZ: 48 };
  for (const [a, b] of walk.walkEdges) {
    const p = walk.nodes[a]!;
    const q = walk.nodes[b]!;
    const l = Math.hypot(q.x - p.x, q.z - p.z);
    if (l < 1) continue;
    const ux = (q.x - p.x) / l;
    const uz = (q.z - p.z) / l;
    const n = Math.max(1, Math.round(l / CELL));
    for (let k = 0; k < n; k++) {
      const x = p.x + ux * l * ((k + 0.5) / n);
      const z = p.z + uz * l * ((k + 0.5) / n);
      // What stands behind the pavement, on either side of the line.
      const ground = [8, -8].map((o) => built(layout.buildings, x - uz * o, z + ux * o)?.ground).find((g) => g !== undefined && g !== 'none');
      const block = blocks.find((o) => o.within.contains(x, z));
      const district = block?.district;
      let kind: PavementKind = 'homes';
      let full = 0.03;
      const use = walk.squareNodes.get(a) ?? walk.squareNodes.get(b);
      if (use) [kind, full] = SQUARES[use];
      else if (hall && inPlanRect(hall, front, x, z)) [kind, full] = ['market', 0.13];
      else if (block && distillery && block.bi === distillery.bi && block.bj === distillery.bj) [kind, full] = ['lane', 0.03];
      else if (block && ground === 'shops' && quarters?.some((q) => q.market && q.bi === block.bi && q.bj === block.bj) && stalls.some((s) => nearestOnLine(s.pts, x, z).d < s.width / 2 + 6)) [kind, full] = ['shops', 0.18];
      else if (!district) [kind, full] = world.districtAt(x, z) === 'beach' ? ['beach', 0.34] : ['coast', 0.035];
      else if (district === 'docks') [kind, full] = ['works', 0.05];
      else if (district === 'park') [kind, full] = ['park', 0.07];
      else if (district === 'hillcrest') [kind, full] = ground === 'shops' ? ['shops', 0.045] : ['homes', 0.024];
      else if (ground === 'shops') [kind, full] = ['shops', district === 'midtown' ? 0.135 : district === 'beachfront' ? 0.13 : district === 'southgate' ? 0.12 : 0.09];
      else if (district === 'downtown') [kind, full] = ['offices', ground === 'lobby' ? 0.14 : 0.11];
      else if (district === 'beachfront') [kind, full] = ['beach', 0.08];
      else if (district === 'midtown') [kind, full] = ['shops', 0.08];
      cells.push({ a, b, x, z, length: l / n, kind, full });
    }
  }
  if (layout.plan.name === 'lakefront') secondCity(world, cells);
  return cells;
}

/** Where its two markets draw people from all over (the public market and Kiln Point's hall, and Southbank's round the clock), and how near (m). */
const WEST_MARKETS = [{ x: -3578, z: 85, near: 34 }, { x: -3496, z: 803, near: 72 }] as const;
/** A pavement this far (m) or nearer from a wall runs along it. */
const FRONTAGE = [5, 9, 13];

/** Cedar Harbour's, Kiln Point's and Southbank's: shops where a building stands by the pavement, a promenade where none does. */
function secondCity(world: StaticWorld, cells: Cell[]): void {
  const { nodes, westWalkEdges, countyWalkEdges } = world.walk;
  const towers = harbourBuildings.map((b) => ({ frame: b.frame ?? IDENTITY, rect: b }));
  const lots = WEST_BUILDINGS.map((b) => ({ frame: b.frame, rect: b }));
  for (const [a, b] of [...countyWalkEdges, ...westWalkEdges]) {
    const [p, q] = [nodes[a]!, nodes[b]!];
    const l = Math.hypot(q.x - p.x, q.z - p.z);
    const [mx, mz] = [(p.x + q.x) / 2, (p.z + q.z) / 2];
    if (l < 1 || !inSecondCity(mx, mz) || isRavenHead(mx, mz)) continue;
    const [ux, uz] = [(q.x - p.x) / l, (q.z - p.z) / l];
    const n = Math.max(1, Math.round(l / CELL));
    for (let k = 0; k < n; k++) {
      const x = p.x + ux * l * ((k + 0.5) / n);
      const z = p.z + uz * l * ((k + 0.5) / n);
      const fronts = FRONTAGE.some((d) => [d, -d].some((o) => [...towers, ...lots].some((w) => inPlanRect(w.frame, w.rect, x - uz * o, z + ux * o))));
      const market = WEST_MARKETS.some((m) => Math.hypot(x - m.x, z - m.z) < m.near);
      const [kind, full]: [PavementKind, number] = market ? ['market', 0.28] : fronts ? ['shops', x > -3230 && z > 550 ? 0.12 : 0.22] : ['coast', 0.14];
      cells.push({ a, b, x, z, length: l / n, kind, full });
    }
  }
}

/**
 * The stretches round (x, z) and how many people each should have now; their sum is the crowd's number, MOST at most.
 * `seen` tells whether the player has a place in view.
 */
export function wantedRound(world: StaticWorld, x: number, z: number, hour: number, rain: number, scale: number, seen: (x: number, z: number) => boolean): Wanted[] {
  const out: Wanted[] = [];
  let sum = 0;
  for (const cell of pavementCells(world)) {
    const dx = cell.x - x;
    const dz = cell.z - z;
    if (dx > REACH || dx < -REACH || dz > REACH || dz < -REACH) continue;
    const d = Math.hypot(dx, dz);
    if (d > REACH) continue;
    const view = seen(cell.x, cell.z);
    const part = view ? (d < NEAR_VIEW ? 1 : FAR_SHARE) : d < NEAR_VIEW ? HIDDEN_NEAR : HIDDEN_FAR;
    const want = cell.full * cell.length * share(cell.kind, hour, rain) * part * scale;
    sum += want;
    out.push({ cell, d, seen: view, want, have: 0, due: 0 });
  }
  const k = sum > MOST ? MOST / sum : sum < LEAST && sum > 0 ? LEAST / sum : 1;
  if (k !== 1) for (const w of out) w.want *= k;
  return out;
}

/** How much a walker is drawn to go on by a pavement: its people a metre, at that hour. */
export function pull(world: StaticWorld, a: number, b: number, hour: number, rain: number): number {
  const c = cellOf(world, a, b);
  return c ? c.full * share(c.kind, hour, rain) : 0;
}

/** Whether nobody turns into the pavement a-b now: a quay's in the rain and at night. */
export function shut(world: StaticWorld, a: number, b: number, hour: number, rain: number): boolean {
  const c = cellOf(world, a, b);
  return c?.kind === 'quay' && share(c.kind, hour, rain) === 0;
}

/** Whether the pavement a-b is the docks'. */
export function atWork(world: StaticWorld, a: number, b: number): boolean {
  return cellOf(world, a, b)?.kind === 'works';
}

function cellOf(world: StaticWorld, a: number, b: number): Cell | undefined {
  let byEdge = edges.get(world);
  if (!byEdge) {
    edges.set(world, (byEdge = new Map()));
    for (const c of pavementCells(world)) {
      const key = edgeKey(c.a, c.b);
      if (!byEdge.has(key)) byEdge.set(key, c);
    }
  }
  return byEdge.get(edgeKey(a, b));
}
const edges = new WeakMap<StaticWorld, Map<number, Cell>>();
