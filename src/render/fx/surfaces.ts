// What a round struck, for how its impact and its mark are drawn: brick, concrete, plaster, glass, metal, wood, asphalt,
// dirt or leaves, read off the world at the hit point (render only; the simulation knows only world, vehicle or flesh).
// A building's face is its facade style (a ground floor of shops or a lobby is glass on its storefront sides); a container, a boat, a garden
// wall or a hedge is its own; the ground is asphalt on a road, dirt in the county and on the beach, paving elsewhere. A
// car is glass in its cabin's band and metal elsewhere.

import type { Building, District, FacadeStyle, Side } from '../../world/layout';
import { colliderDist, type StaticCollider } from '../../world/colliders';
import { inPlanRect, worldBounds, type Frame } from '../../world/frame';

export type Surface = 'brick' | 'concrete' | 'plaster' | 'glass' | 'metal' | 'wood' | 'asphalt' | 'dirt' | 'leaves';
export const SURFACES: readonly Surface[] = ['brick', 'concrete', 'plaster', 'glass', 'metal', 'wood', 'asphalt', 'dirt', 'leaves'];

/** What the classification reads from the world (StaticWorld has it all; tests may pass less). */
export interface SurfaceWorld {
  groundHeight(x: number, z: number): number;
  isOnRoad?(x: number, z: number): boolean;
  districtAt?(x: number, z: number): District | 'beach' | 'sea';
  layout?: { buildings: readonly Building[] };
  grid?: { query(minX: number, minZ: number, maxX: number, maxZ: number, fn: (c: StaticCollider) => void): void };
}

const FACADE: Readonly<Record<FacadeStyle, Surface>> = {
  brick: 'brick',
  glassBlue: 'glass',
  glassTeal: 'glass',
  office: 'concrete',
  hotel: 'plaster',
  stucco: 'plaster',
  house: 'wood',
  warehouse: 'metal',
};

/**
 * A car's glass runs from the waistline to the roof: hits this high over the ground under it (m) and facing more
 * sideways than up are on glass.
 */
const CAR_GLASS_LOW = 0.95;
const CAR_GLASS_HIGH = 1.75;

/** Buildings by 32 m cell, built once per world on its first hit. */
const CELL = 32;
const index = new WeakMap<object, Map<number, Building[]>>();
const key = (cx: number, cz: number): number => (cx + 4096) * 8192 + (cz + 4096);

function buildingAt(w: SurfaceWorld, x: number, z: number): Building | null {
  const layout = w.layout;
  if (!layout) return null;
  let cells = index.get(layout);
  if (!cells) {
    cells = new Map();
    for (const b of layout.buildings) {
      const r = worldBounds(b.frame, b.rect);
      for (let cx = Math.floor(r.minX / CELL); cx <= Math.floor(r.maxX / CELL); cx++) {
        for (let cz = Math.floor(r.minZ / CELL); cz <= Math.floor(r.maxZ / CELL); cz++) {
          const k = key(cx, cz);
          let l = cells.get(k);
          if (!l) cells.set(k, (l = []));
          l.push(b);
        }
      }
    }
    index.set(layout, cells);
  }
  const l = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!l) return null;
  for (const b of l) if (inPlanRect(b.frame, b.rect, x, z, 0.08)) return b;
  return null;
}

/** The collider found at a point (one query at a time, its callback made once: nothing allocated per round). */
const probe = {
  hit: null as StaticCollider | null,
  x: 0,
  y: 0,
  z: 0,
  fn: (c: StaticCollider): void => {
    const { x, y, z } = probe;
    if (probe.hit || y < c.y0 - 0.1 || y > c.y1 + 0.1) return;
    if (colliderDist(c, x, z) > 0.1) return;
    probe.hit = c;
  },
};

/** The side of a building standing by `f` that a face looking along the world's (wx, wz) is on (N faces -z, E +x: layout.ts sideHeading). */
function sideOf(f: Frame, wx: number, wz: number): Side {
  const nx = f.cos * wx - f.sin * wz;
  const nz = f.sin * wx + f.cos * wz;
  return Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 'E' : 'W') : nz > 0 ? 'S' : 'N';
}

/** The surface a round that hit the world (`vehicle` false) or a vehicle struck at (x, y, z), facing (nx, ny, nz). */
export function surfaceAt(w: SurfaceWorld | null, x: number, y: number, z: number, nx: number, ny: number, nz: number, vehicle: boolean): Surface {
  if (!w) return vehicle ? 'metal' : 'concrete';
  const ground = w.groundHeight(x, z);
  if (vehicle) {
    const h = y - ground;
    return h > CAR_GLASS_LOW && h < CAR_GLASS_HIGH && ny < 0.6 ? 'glass' : 'metal';
  }
  // Into the surface a little, to find what it belongs to.
  const px = x - nx * 0.05;
  const pz = z - nz * 0.05;
  if (ny > 0.6 && y - ground < 0.3) {
    const d = w.districtAt?.(x, z);
    if (w.isOnRoad?.(x, z)) return 'asphalt';
    if (d === 'country' || d === 'beach') return 'dirt';
    return 'concrete';
  }
  probe.hit = null;
  probe.x = px;
  probe.y = y;
  probe.z = pz;
  w.grid?.query(px - 0.05, pz - 0.05, px + 0.05, pz + 0.05, probe.fn);
  const tag = (probe.hit as StaticCollider | null)?.tag;
  if (tag === 'container') return 'metal';
  if (tag === 'fitting') return 'wood';
  if (tag === 'boat' || tag === 'planks') return 'wood';
  if (tag === 'hedge' || tag === 'crop') return 'leaves';
  if (tag === 'terrain' || tag === 'rock') return 'dirt';
  if (tag === 'wall' || tag === 'pillar') return 'concrete';
  const b = buildingAt(w, px, pz);
  if (b) {
    if ((b.ground === 'shops' || b.ground === 'lobby') && y - ground < b.groundH + 0.3 && b.groundSides.includes(sideOf(b.frame, nx, nz))) return 'glass';
    if (ny > 0.6) return 'concrete';
    return FACADE[b.style] ?? 'concrete';
  }
  return 'concrete';
}
