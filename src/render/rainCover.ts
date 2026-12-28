// Rain streaks stop and puddles disappear below the highest roof at each spot. The big roofs, piers and bridges
// use a two-metre grid. Awnings need finer edges to shelter someone at a counter while the kerb stays wet.

import { GARAGE_EAVE, GARAGE_ROOF, type StaticWorld } from '../world/staticWorld';
import { stationsWithDecks } from '../world/serviceBays';
import { CANOPY as PUMP_ROOF, CANOPY_Y as PUMP_EAVE } from '../world/energy';
import { FALLS_BRIDGE, bridgeLevel } from '../world/country/fallsWalk';
import { GROTTO_BOX, GROTTO_MOUTH } from '../world/country/grotto';
import { NARROWS, narrowsRise } from '../world/country/narrows';
import { CREEK_BRIDGE, GULL_PORTALS, GULL_X, creekHeight } from '../world/country/creekBridges';
import { bridgeHeight, KESTREL_BRIDGE } from '../world/country/kestrelBridge';
import { HALL, PLATFORMS } from '../world/country/kestrelVenues';
import { LODGE } from '../world/country/kestrelRoute';
import { BATH_HOUSE, FREIGHT, WHARF_HALLS } from '../world/country/southPlaces';
import { WEST_BUILDINGS } from '../world/country/westBlocks';
import { CAPSTAN, CAPSTAN_WINGS, MARINER } from '../world/country/inletRow';
import { harbourBuildings } from '../world/country/harbour';
import { CANOPY, ROOF_Y } from '../world/country/windward';
import { MERIDIAN } from '../world/country/meridian';
import { LANE, NOODLES } from '../world/country/lanternLane';
import { FERRY_EAVES } from '../world/country/southCove';
import { KILN_STALLS, SILOS, TIDEGLASS, WORKSHOPS } from '../world/country/inlet';
import { CURB_H } from '../world/constants';
import { IDENTITY, localX, type Frame } from '../world/frame';
import type { Rect } from '../world/layout';
import { COURT_ROOFS, GATE, PENDER_CAFE, PENDER_SHOPS, shopTop } from '../world/country/pender';
import { STRAIT } from '../world/country/straitPark';
import type { Overhang, Overhangs } from './overhangs';
import { squaresOfRect } from './planGrid';

/** Cell size of the cover map in metres. */
export const COVER_CELL = 2;
/** Height stored where nothing covers a cell: far below any ground, so nothing counts as under it. */
export const COVER_NONE = -1000;
const SUB = 10; // 20 cm cells keep the worst error on a diagonal under 15 cm.
const TILE = SUB + 2; // One neighbouring sample all around, for a soft wet/dry boundary.

export interface CoverMap {
  /** Row-major heights, followed by close-up tiles. Values below COVER_NONE point into those tiles. */
  data: Float32Array;
  width: number;
  height: number;
  minX: number;
  minZ: number;
  cell: number;
}

export function buildCoverMap(world: StaticWorld, cell = COVER_CELL, overhangs?: Overhangs): CoverMap {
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
  const edges = overhangs ? [...overhangs] : [];
  const edge = (frame: Frame, r: Rect, y0: number) => edges.push({ frame, ...r, y0 });
  for (const g of L.garages) {
    const r = g.rect;
    edge(g.frame, { minX: r.minX - GARAGE_EAVE, minZ: r.minZ - GARAGE_EAVE, maxX: r.maxX + GARAGE_EAVE, maxZ: r.maxZ + GARAGE_EAVE }, g.height + GARAGE_ROOF);
  }
  const { canopy, canopyY } = L.country.places.town;
  if (!overhangs) edge(IDENTITY, canopy, canopyY[0]);
  for (const { frame, ground } of stationsWithDecks(L.plan.name)) edge(frame, PUMP_ROOF, ground + PUMP_EAVE);
  if (L.plan.name === 'lakefront') {
    // The stream above the grotto remains exposed. Below it, use the rock
    // as a rain shield without adding flat boxes to camera collision.
    cover(IDENTITY, { ...GROTTO_BOX, maxZ: GROTTO_MOUTH.z }, 19);
    cover(HALL, { minX: -16, minZ: -9, maxX: 16, maxZ: 9 }, LODGE.y + 8);
    for (const p of PLATFORMS) cover(p.frame, { minX: -7.48, maxX: 7.48, minZ: -5.7, maxZ: 5.7 }, p.y + 8.65);
    for (const b of harbourBuildings) cover(b.frame ?? IDENTITY, b, b.h);
    for (const b of CAPSTAN_WINGS) cover(IDENTITY, b, CAPSTAN.h);
    cover(IDENTITY, MARINER, MARINER.h);
    edge(IDENTITY, CANOPY, ROOF_Y);
    for (const r of WHARF_HALLS) cover(r.frame, r, r.h);
    for (const r of [...FREIGHT, BATH_HOUSE]) cover(IDENTITY, r, r.h);
    for (const b of WEST_BUILDINGS) {
      cover(b.frame, b, b.h);
      for (const step of b.tiers) cover(b.frame, step, step.h);
    }
    edge(IDENTITY, NOODLES.canopy, NOODLES.clearance + 0.55);
    edge(IDENTITY, LANE.loftRoof, CURB_H + 3.37);
    edge(IDENTITY, FERRY_EAVES, 3.65);
    for (const w of WORKSHOPS) cover(IDENTITY, w, w.height);
    for (const stall of KILN_STALLS) edge(IDENTITY, stall, 3.2);
    for (const z of GULL_PORTALS) edge(IDENTITY, { minX: GULL_X - 10.9, maxX: GULL_X + 10.9, minZ: z - 1, maxZ: z + 1 }, 15.8);
    const drum = (cx: number, cz: number, r: number, y: number) => {
      squaresOfRect(grid, IDENTITY, { minX: cx - r, minZ: cz - r, maxX: cx + r, maxZ: cz + r }, k => {
        const x = map.minX + (k % width + 0.5) * cell;
        const z = map.minZ + (Math.floor(k / width) + 0.5) * cell;
        if ((x - cx) ** 2 + (z - cz) ** 2 <= r * r) map.data[k] = Math.max(map.data[k]!, y);
      });
    };
    for (const shop of PENDER_SHOPS) edge(IDENTITY, shop, shopTop(shop));
    for (const { canopy } of PENDER_CAFE) edge(IDENTITY, canopy, 3.3);
    for (const roof of COURT_ROOFS) edge(IDENTITY, roof, 5.02);
    edge(IDENTITY, { minX: GATE.x - 1.83, maxX: GATE.x + 1.83, minZ: GATE.z - 7.1, maxZ: GATE.z + 7.1 }, GATE.clearance);
    drum(STRAIT.x, STRAIT.z, STRAIT.roof, 24.5);
    drum(TIDEGLASS.x, TIDEGLASS.z, TIDEGLASS.r, CURB_H + 9.2);
    drum(CAPSTAN.x, CAPSTAN.z, CAPSTAN.radius, CAPSTAN.h);
    drum(MERIDIAN.x, MERIDIAN.z, MERIDIAN.eave, MERIDIAN.ceiling + 1.4);
    for (let k = 0; k < SILOS.count; k++) drum(SILOS.x + (2 * k + 1 - SILOS.count) * SILOS.r, SILOS.z, SILOS.r, 32);
  }
  for (const d of L.decks) {
    if (d.name === NARROWS || d.name === CREEK_BRIDGE || d.name === KESTREL_BRIDGE || d.name === FALLS_BRIDGE) {
      squaresOfRect(grid, d.frame, d.rect, (k) => {
        const x = map.minX + (k % width + 0.5) * cell, z = map.minZ + (Math.floor(k / width) + 0.5) * cell;
        const y = d.name === FALLS_BRIDGE ? bridgeLevel(localX(d.frame, x, z))
          : d.y + (d.name === NARROWS ? narrowsRise(x) : d.name === CREEK_BRIDGE ? creekHeight(z) : bridgeHeight(z));
        map.data[k] = Math.max(map.data[k]!, y);
      });
    } else cover(d.frame, d.rect, d.y);
  }
  detailEaves(map, edges);
  return map;
}

/** One 20 cm sample grid per partial cell, packed after the ordinary map in the same R32F texture.
 * Only cells crossing an edge need tiles. Large solid roofs take one height each. */
function detailEaves(map: CoverMap, overhangs: Overhang[]): void {
  const { width, height, minX, minZ, cell, data } = map;
  const grid = { minX, minZ, cell: cell / SUB, nx: width * SUB, nz: height * SUB };
  const tiles = new Map<number, Float32Array>();
  for (const o of overhangs) squaresOfRect(grid, o.frame, o, i => {
    const x = i % grid.nx, z = Math.floor(i / grid.nx);
    const k = Math.floor(z / SUB) * width + Math.floor(x / SUB);
    if (o.y0 <= data[k]!) return;
    let tile = tiles.get(k);
    if (!tile) tiles.set(k, tile = new Float32Array(SUB * SUB).fill(data[k]!));
    const sub = (z % SUB) * SUB + x % SUB;
    tile[sub] = Math.max(tile[sub]!, o.y0);
  });
  for (const [k, tile] of tiles) {
    if (tile.every(y => y === tile[0])) {
      data[k] = tile[0]!;
      tiles.delete(k);
    }
  }
  if (!tiles.size) return;
  // A negative index points to the first centre sample, one row and column inside a tile.
  const across = Math.floor(width / TILE);
  const rows = Math.ceil(tiles.size / across);
  map.data = new Float32Array(data.length + rows * TILE * width);
  map.data.set(data);
  let i = 0;
  for (const [k, tile] of tiles) {
    const start = data.length + (Math.floor(i / across) * width + i % across) * TILE + width + 1;
    map.data[k] = COVER_NONE - start;
    for (let z = -1; z <= SUB; z++) {
      for (let x = -1; x <= SUB; x++) {
        const other = k + Math.floor(z / SUB) * width + Math.floor(x / SUB);
        const src = other === k ? tile : tiles.get(other);
        map.data[start + z * width + x] = src ? src[((z + SUB) % SUB) * SUB + (x + SUB) % SUB]! : data[other]!;
      }
    }
    i++;
  }
}

/** The cover height of the cell holding (x, z); COVER_NONE outside the map. */
export function coverAt(map: CoverMap, x: number, z: number): number {
  const u = (x - map.minX) / map.cell, v = (z - map.minZ) / map.cell;
  const i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= map.width || j >= map.height) return COVER_NONE;
  const roof = map.data[j * map.width + i]!;
  if (roof >= COVER_NONE) return roof;
  return map.data[COVER_NONE - roof + Math.floor((v - j) * SUB) * map.width + Math.floor((u - i) * SUB)]!;
}

/** The same lookup for falling drops and puddles. Only a partial cell needs the second read. */
export const RAIN_COVER_GLSL = /* glsl */ `
uniform highp sampler2D uCover;
uniform vec4 uCoverRect;
float roofCell(vec2 grid) {
  ivec2 size = ivec2(textureSize(uCover, 0).x, int(uCoverRect.w));
  return texelFetch(uCover, clamp(ivec2(grid), ivec2(0), size - 1), 0).r;
}
ivec2 roofTile(float ref) {
  int w = textureSize(uCover, 0).x;
  int k = ${COVER_NONE} - int(ref);
  return ivec2(k % w, k / w);
}
float rainRoof(vec2 p) {
  vec2 grid = (p - uCoverRect.xy) * uCoverRect.z;
  float roof = roofCell(grid);
  if (roof >= ${COVER_NONE.toFixed(1)}) return roof;
  return texelFetch(uCover, roofTile(roof) + ivec2(fract(grid) * ${SUB.toFixed(1)}), 0).r;
}`;

/** Interpolate the four exposure tests, never the heights. A drop stops at the edge, but the
 * paving gets a little damp under the lip, even on diagonals or across a tile seam. */
export const RAIN_EXPOSURE_GLSL = /* glsl */ `
${RAIN_COVER_GLSL}
float rainExposure(vec2 p, float y) {
  vec2 grid = (p - uCoverRect.xy) * uCoverRect.z;
  float roof = roofCell(grid);
  if (roof >= ${COVER_NONE.toFixed(1)}) return step(roof, y);
  vec2 pos = fract(grid) * ${SUB.toFixed(1)} - 0.5;
  ivec2 at = roofTile(roof) + ivec2(floor(pos));
  vec4 heights = vec4(texelFetch(uCover, at, 0).r, texelFetchOffset(uCover, at, 0, ivec2(1, 0)).r,
                      texelFetchOffset(uCover, at, 0, ivec2(0, 1)).r, texelFetchOffset(uCover, at, 0, ivec2(1, 1)).r);
  vec4 exposed = step(heights, vec4(y));
  vec2 w = fract(pos);
  vec2 row = mix(exposed.xz, exposed.yw, w.x);
  return mix(row.x, row.y, w.y);
}`;
