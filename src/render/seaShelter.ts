// The sea's shelter and depth, baked once over the world for the waves (render/waves.ts): how much of the open sea's
// swell reaches each point, and the drawn water's depth and its slope there, which shoal the waves over the beaches.
// The waves die away towards the walls (quays, sea walls, the causeway, headlands, and decks standing in deep water)
// and inside the water cut into the land (the harbour basin, the coves, the bays, the canal and Lake Collines), but run on up the
// beaches, where the depth takes over. Render only: the sim's sea stays flat.

import { DECK_SLAB, WATER_Y } from '../world/constants';
import { LAKE_RECTS } from '../world/country';
import { CROWN_BOX, OPAL_BASIN } from '../world/country/crown';
import { CEDAR_PIER } from '../world/country/harbour';
import { CHANNEL, NARROWS } from '../world/country/narrows';
import { CREEK_BRIDGE, CREEK_CHANNEL } from '../world/country/creekBridges';
import { BRIDGE_CHANNEL, KESTREL_BRIDGE } from '../world/country/kestrelBridge';
import { inPlanRect, worldBounds } from '../world/frame';
import { waterAt } from '../world/layout';
import type { StaticWorld } from '../world/staticWorld';
import { seaDepthCpu, type CountyShore } from './sea';
import { seaShore } from './seaShore';
import { SURF_GAMMA, WAVES, type ShelterMap } from './waves';

/** The lattice's spacing (m), and how far (m) it reaches past the world's bounds into the open sea. */
export const SHELTER_CELL = 4;
const SHELTER_MARGIN = 120;
/**
 * A wall is land within WALL_REACH m of water deeper than WALL_DEPTH m: a quay, a sea wall, a headland's rocks. The
 * beaches shelve gently into the sea, so their sand is no wall.
 */
export const WALL_DEPTH = 2.5;
export const WALL_REACH = 8;
/**
 * A pier shelters the water under it only where the sea could reach its underside to within DECK_MARGIN m: a storm's
 * tallest crest (every wave's height together), or less where the depth caps the waves at SURF_GAMMA of it. So Azur
 * Pier's seaward half is calmed but the surf runs on under its shoreward half, where the water is under 2 m deep. Other
 * decks (bridges, the Marina) are walls wherever they stand in water deeper than DECK_WALL_DEPTH m.
 */
export const DECK_MARGIN = 0.3;
export const DECK_WALL_DEPTH = 1;
const STORM_CREST = WAVES.reduce((s, w) => s + w.amp, 0);
/** The waves grow from nothing at a wall or in the water cut into the land to their full height this far (m) out. */
export const SHELTER_RAMP = [4, 50] as const;
/**
 * ...and from a pier's pilings, which do not stop a swell, over this much shorter way (m): Azur Pier and the Isle's jetty.
 * Bridges stand on solid abutments and the Marina's slips stand for the breakwaters a marina has, so they shelter as
 * walls do.
 */
export const DECK_RAMP = [2, 15] as const;
/**
 * The lee: the swell comes from the east (it travels -x), so water with land east of it in its row is in that land's
 * shadow, which fills in from its edges as a diffracting wave does, over a penumbra the root of LEE_WAVE times the distance
 * behind the land wide (Fresnel's; LEE_WAVE is the onshore swell wave's length), softened LEE_SOFT m either way along z.
 * So Collines Sound, behind the city, keeps only what wraps round the city's ends, while behind a rock or the Isle the swell
 * closes in again within a few hundred metres.
 */
export const LEE_WAVE = 72;
export const LEE_SOFT = 12;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Bakes the shelter map over the world's bounds: per lattice point the shelter (SHELTER_RAMP over the distance to the
 * nearest wall or water cut into the land, DECK_RAMP over that to the nearest deck the sea could reach, times the lee of
 * the land to the east, leeOf), the drawn depth (seaDepthCpu with the county's shore; on land, how far the ground stands
 * over the sea, negated) and its gradient.
 */
export function bakeSeaShelter(world: StaticWorld, county: CountyShore): ShelterMap {
  const layout = world.layout;
  const b = layout.bounds;
  const pacific = layout.plan.name === 'lakefront';
  const shore = seaShore(layout);
  const cell = SHELTER_CELL;
  const minX = Math.floor((b.worldMinX - SHELTER_MARGIN) / cell) * cell;
  const minZ = Math.floor((b.worldMinZ - SHELTER_MARGIN) / cell) * cell;
  const nx = Math.ceil((b.worldMaxX + SHELTER_MARGIN - minX) / cell);
  const nz = Math.ceil((b.worldMaxZ + SHELTER_MARGIN - minZ) / cell);
  const n = nx * nz;
  const depth = new Float32Array(n);
  // Land; and the walls and water cut into the land the shelter is measured from.
  const land = new Uint8Array(n);
  const seed = new Uint8Array(n);
  const deckSeed = new Uint8Array(n);
  for (let j = 0; j < nz; j++) {
    const z = minZ + (j + 0.5) * cell;
    for (let i = 0; i < nx; i++) {
      const x = minX + (i + 0.5) * cell;
      const g = world.baseGround(x, z);
      const k = j * nx + i;
      if (g > WATER_Y) land[k] = 1;
      if (pacific && x < CROWN_BOX.maxX) {
        // A high mountain next to a 4 m water cell must not pull the shore
        // across that entire cell. Use the bank below Cathedral Reach here.
        depth[k] = Math.max(-1, WATER_Y - g);
      } else if (g > WATER_Y) {
        depth[k] = WATER_Y - g;
      } else {
        depth[k] = seaDepthCpu(shore, x, z, county);
      }
    }
  }
  // Every lattice point a deck covers any of, so a slip narrower than a cell still counts.
  const cells = (lo: number, hi: number, min: number, count: number): [number, number] => [Math.max(0, Math.floor((lo - min) / cell)), Math.min(count - 1, Math.floor((hi - min) / cell))];
  for (const d of layout.decks) {
    const box = worldBounds(d.frame, d.rect);
    const [i0, i1] = cells(box.minX, box.maxX, minX, nx);
    const [j0, j1] = cells(box.minZ, box.maxZ, minZ, nz);
    const clearance = d.y - DECK_SLAB - WATER_Y - DECK_MARGIN;
    const piers = !d.bridge && d.name !== 'Marina' && d.name !== CEDAR_PIER;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (d.name === NARROWS && minX + i * cell >= CHANNEL.minX && minX + (i + 1) * cell <= CHANNEL.maxX) continue;
        if (d.name === CREEK_BRIDGE && minZ + j * cell >= CREEK_CHANNEL.minZ && minZ + (j + 1) * cell <= CREEK_CHANNEL.maxZ) continue;
        if (d.name === KESTREL_BRIDGE && minZ + j * cell >= BRIDGE_CHANNEL.minZ && minZ + (j + 1) * cell <= BRIDGE_CHANNEL.maxZ) continue;
        if (d.frame.rot !== 0 && !inPlanRect(d.frame, d.rect, minX + (i + 0.5) * cell, minZ + (j + 0.5) * cell, cell / 2)) continue;
        if (piers ? Math.min(STORM_CREST, SURF_GAMMA * depth[k]!) > clearance : depth[k]! > DECK_WALL_DEPTH) (piers ? deckSeed : seed)[k] = 1;
      }
    }
  }
  // Land near deep water is a wall (the deep water dilated by WALL_REACH, a square).
  const reach = Math.ceil(WALL_REACH / cell);
  const deepRow = new Uint8Array(n);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let near = 0;
      for (let di = Math.max(0, i - reach); di <= Math.min(nx - 1, i + reach) && !near; di++) if (depth[j * nx + di]! > WALL_DEPTH) near = 1;
      deepRow[j * nx + i] = near;
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!land[k]) continue;
      for (let dj = Math.max(0, j - reach); dj <= Math.min(nz - 1, j + reach); dj++) {
        if (deepRow[dj * nx + i]) {
          seed[k] = 1;
          break;
        }
      }
    }
  }
  // The water cut into the land: the city's, and Lake Collines in the valley, which no swell reaches.
  const inland = [...layout.water.flatMap((w) => w.rects), ...LAKE_RECTS];
  if (pacific) inland.push(OPAL_BASIN);
  for (const r of inland) {
    const [i0, i1] = cells(r.minX + cell / 2, r.maxX - cell / 2, minX, nx);
    const [j0, j1] = cells(r.minZ + cell / 2, r.maxZ - cell / 2, minZ, nz);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) seed[j * nx + i] = 1;
  }
  // On a plan the city's water has no rectangles: every lattice point of it is asked for.
  if (layout.shape) for (const w of layout.water) {
    const [i0, i1] = cells(w.bounds.minX, w.bounds.maxX, minX, nx);
    const [j0, j1] = cells(w.bounds.minZ, w.bounds.maxZ, minZ, nz);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (waterAt(layout, minX + (i + 0.5) * cell, minZ + (j + 0.5) * cell) === w) seed[j * nx + i] = 1;
  }
  const dist = chamfer(seed, nx, nz, cell);
  const deckDist = chamfer(deckSeed, nx, nz, cell);
  const lee = leeOf(land, nx, nz, cell);
  const data = new Float32Array(n * 4);
  const clampDepth = (k: number) => Math.min(7.5, Math.max(-1, depth[k]!));
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const gx = (clampDepth(j * nx + Math.min(nx - 1, i + 1)) - clampDepth(j * nx + Math.max(0, i - 1))) / (2 * cell);
      const gz = (clampDepth(Math.min(nz - 1, j + 1) * nx + i) - clampDepth(Math.max(0, j - 1) * nx + i)) / (2 * cell);
      data[k * 4] = Math.min(smooth(SHELTER_RAMP[0], SHELTER_RAMP[1], dist[k]!), smooth(DECK_RAMP[0], DECK_RAMP[1], deckDist[k]!)) * lee[k]!;
      data[k * 4 + 1] = depth[k]!;
      data[k * 4 + 2] = gx;
      data[k * 4 + 3] = gz;
    }
  }
  return { minX, minZ, cell, nx, nz, data };
}

/**
 * The share of easterly swell getting past the land (LEE_WAVE, LEE_SOFT). Sweep from the east
 * a column at a time. For each row keep the distance to land in the columns already visited.
 * Both blurs run along the current column, so only the final field needs a full lattice.
 */
function leeOf(land: Uint8Array, nx: number, nz: number, cell: number): Float32Array {
  const out = new Float32Array(nx * nz);
  const behind = new Float32Array(nz).fill(Infinity);
  const lit = new Float64Array(nz + 1);
  const penumbra = new Float64Array(nz + 1);
  const maxR = Math.ceil(nz / 2);
  const soft = Math.round(LEE_SOFT / cell);
  const average = (sum: Float64Array, j: number, r: number) => {
    const lo = Math.max(0, j - r);
    const hi = Math.min(nz, j + r + 1);
    return (sum[hi]! - sum[lo]!) / (hi - lo);
  };
  for (let i = nx - 1; i >= 0; i--) {
    for (let j = 0; j < nz; j++) lit[j + 1] = lit[j]! + (behind[j] === Infinity ? 1 : 0);
    for (let j = 0; j < nz; j++) {
      const d = behind[j]!;
      const r = d === Infinity ? 0 : Math.min(maxR, Math.round(Math.sqrt(LEE_WAVE * d) / cell));
      // Preserve the single-precision penumbra values before summing the second blur.
      penumbra[j + 1] = penumbra[j]! + Math.fround(average(lit, j, r));
      // Only land farther east casts a shadow. Keep the beach lit at its own waterline.
      behind[j] = land[j * nx + i] ? 0 : d + cell;
    }
    for (let j = 0; j < nz; j++) out[j * nx + i] = average(penumbra, j, soft);
  }
  return out;
}

/** Distance (m) from each lattice point to the nearest seed: a two-pass chamfer over the eight neighbours. */
function chamfer(seed: Uint8Array, nx: number, nz: number, cell: number): Float32Array {
  const d = new Float32Array(nx * nz);
  for (let k = 0; k < d.length; k++) d[k] = seed[k] ? 0 : Infinity;
  const diag = cell * Math.SQRT2;
  // In each direction the previous row is complete, so take all four candidates
  // at once and update the current point once. A seed is already at distance zero.
  for (const step of [1, -1]) {
    const start = step > 0 ? 0 : nx - 1;
    const end = nx - 1 - start;
    const first = step > 0 ? 0 : nz - 1;
    for (let j = first; j >= 0 && j < nz; j += step) {
      for (let i = start; i >= 0 && i < nx; i += step) {
        const k = j * nx + i;
        if (d[k] === 0) continue;
        let best = d[k]!;
        if (i !== start) best = Math.min(best, d[k - step]! + cell);
        if (j !== first) {
          const prev = k - step * nx;
          best = Math.min(best, d[prev]! + cell);
          if (i !== start) best = Math.min(best, d[prev - step]! + diag);
          if (i !== end) best = Math.min(best, d[prev + step]! + diag);
        }
        d[k] = best;
      }
    }
  }
  return d;
}
