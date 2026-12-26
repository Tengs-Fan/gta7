// The rain cover map: for every COVER_CELL square over the world, the height of the highest roof over its centre
// (buildings, garage roofs, pier and marina decks). Rain streaks below it are not drawn and the ground under it stays
// dry. Pure data, built once from the static world, so tests can read it without a GPU.

import { GARAGE_EAVE, GARAGE_ROOF, type StaticWorld } from '../world/staticWorld';
import { NARROWS, narrowsRise } from '../world/country/narrows';
import { bridgeHeight, KESTREL_BRIDGE } from '../world/country/kestrelBridge';
import { HALL, PLATFORMS } from '../world/country/kestrelVenues';
import { LODGE } from '../world/country/kestrelRoute';
import { harbourBuildings } from '../world/country/harbour';
import { LANE, NOODLES } from '../world/country/lanternLane';
import { FERRY_EAVES } from '../world/country/southCove';
import { SILOS, TIDEGLASS, WORKSHOPS } from '../world/country/inlet';
import { CURB_H } from '../world/constants';
import { IDENTITY, type Frame } from '../world/frame';
import type { Rect } from '../world/layout';
import { squaresOfRect } from './planGrid';

/** Cell size of the cover map in metres. */
export const COVER_CELL = 2;
/** Height stored where nothing covers a cell: far below any ground, so nothing counts as under it. */
export const COVER_NONE = -1000;

export interface CoverMap {
  /** Row-major heights, `width` cells along x per row, `height` rows along z. */
  data: Float32Array;
  width: number;
  height: number;
  minX: number;
  minZ: number;
  cell: number;
}

export function buildCoverMap(world: StaticWorld, cell = COVER_CELL): CoverMap {
  const L = world.layout;
  const b = L.bounds;
  const width = Math.ceil((b.worldMaxX - b.worldMinX) / cell);
  const height = Math.ceil((b.worldMaxZ - b.worldMinZ) / cell);
  const map: CoverMap = { data: new Float32Array(width * height).fill(COVER_NONE), width, height, minX: b.worldMinX, minZ: b.worldMinZ, cell };
  const grid = { minX: map.minX, minZ: map.minZ, cell, nx: width, nz: height };
  /** Raises every cell whose centre lies inside r to at least y. */
  const cover = (f: Frame, r: Rect, y: number): void => squaresOfRect(grid, f, r, (k) => {
    if (map.data[k]! < y) map.data[k] = y;
  });
  for (const bld of L.buildings) for (const t of bld.tiers) cover(bld.frame, t, t.y1);
  for (const s of L.sights) for (const q of s.solids) cover(q.frame, q.rect, q.y1);
  for (const g of L.garages) {
    const r = g.rect;
    cover(g.frame, { minX: r.minX - GARAGE_EAVE, minZ: r.minZ - GARAGE_EAVE, maxX: r.maxX + GARAGE_EAVE, maxZ: r.maxZ + GARAGE_EAVE }, g.height + GARAGE_ROOF);
  }
  if (L.plan.name === 'lakefront') {
    cover(HALL, { minX: -16, minZ: -9, maxX: 16, maxZ: 9 }, LODGE.y + 8);
    for (const p of PLATFORMS) cover(p.frame, { minX: -7.48, maxX: 7.48, minZ: -5.7, maxZ: 5.7 }, p.y + 8.65);
    for (const b of harbourBuildings) cover(IDENTITY, b, b.h);
    cover(IDENTITY, NOODLES.canopy, NOODLES.clearance + 0.55);
    cover(IDENTITY, LANE.loftRoof, CURB_H + 3.37);
    cover(IDENTITY, FERRY_EAVES, 3.65);
    for (const w of WORKSHOPS) cover(IDENTITY, w, w.height);
    const drum = (cx: number, cz: number, r: number, y: number) => {
      squaresOfRect(grid, IDENTITY, { minX: cx - r, minZ: cz - r, maxX: cx + r, maxZ: cz + r }, k => {
        const x = map.minX + (k % width + 0.5) * cell;
        const z = map.minZ + (Math.floor(k / width) + 0.5) * cell;
        if ((x - cx) ** 2 + (z - cz) ** 2 <= r * r) map.data[k] = Math.max(map.data[k]!, y);
      });
    };
    drum(TIDEGLASS.x, TIDEGLASS.z, TIDEGLASS.r, CURB_H + 9.2);
    for (let k = 0; k < SILOS.count; k++) drum(SILOS.x + (2 * k + 1 - SILOS.count) * SILOS.r, SILOS.z, SILOS.r, 32);
  }
  for (const d of L.decks) {
    if (d.name === NARROWS || d.name === KESTREL_BRIDGE) {
      squaresOfRect(grid, d.frame, d.rect, (k) => {
        const rise = d.name === NARROWS ? narrowsRise(map.minX + (k % width + 0.5) * cell)
          : bridgeHeight(map.minZ + (Math.floor(k / width) + 0.5) * cell);
        map.data[k] = Math.max(map.data[k]!, d.y + rise);
      });
    } else cover(d.frame, d.rect, d.y);
  }
  return map;
}

/** The cover height of the cell holding (x, z); COVER_NONE outside the map. */
export function coverAt(map: CoverMap, x: number, z: number): number {
  const i = Math.floor((x - map.minX) / map.cell);
  const j = Math.floor((z - map.minZ) / map.cell);
  if (i < 0 || j < 0 || i >= map.width || j >= map.height) return COVER_NONE;
  return map.data[j * map.width + i]!;
}
