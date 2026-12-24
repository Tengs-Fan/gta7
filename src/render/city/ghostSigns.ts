// Painted advertisements of long ago on the free ends of two of the narrow houses' rows (gables.ts): white lead on the red brick
// and black on the pale, gone thin, the bricks' joints through it; all in one draw.

import * as THREE from 'three';
import { partyOf } from '../../world/backs';
import { worldX, worldZ } from '../../world/frame';
import { hashInts, type Building, type CityLayout, type Side } from '../../world/layout';
import { entry } from '../../world/wedges';
import { tierWalls, wallPoint } from '../cityArchitecture';
import { GeoBuilder } from '../geo';
import { ghostSignTexture, GHOST_SIGNS } from '../textures/signs';
import { withBuildingFog, type BuildingUniforms } from './facadeShader';
import type { OpenEnd } from './gables';

const OUT: Record<Side, readonly [number, number]> = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const ACROSS: Record<Side, readonly Side[]> = { N: ['E', 'W'], S: ['E', 'W'], E: ['N', 'S'], W: ['N', 'S'] };
/** Open ground (m) an advertisement needs before it, and the distance from one to the next. */
const VIEW = 10;
const APART = 70;
/** Its size, and its foot over the pavement (m). */
const SIZE = { w: 6.6, h: 4.4, y: 2.7 } as const;

/** By a gabled house's id: its sides that stand free, and which of them carry an advertisement. */
export function openEnds(layout: CityLayout, party: ReadonlyMap<number, ReadonlySet<Side>>): Map<number, OpenEnd[]> {
  const out = new Map<number, OpenEnd[]>();
  const fit: Array<{ b: Building; end: OpenEnd; x: number; z: number; rank: number }> = [];
  for (const b of layout.buildings) {
    if (!b.gabled) continue;
    const { minX, maxX, minZ, maxZ } = b.rect;
    for (const side of ACROSS[b.parcel!.fronts[0]!]) {
      if (partyOf(party, b).has(side)) continue;
      const end: OpenEnd = { side, advert: false };
      out.set(b.id, [...(out.get(b.id) ?? []), end]);
      const [nx, nz] = OUT[side];
      const f = b.frame;
      const [px, pz] = [nx ? (nx > 0 ? maxX : minX) : (minX + maxX) / 2, nz ? (nz > 0 ? maxZ : minZ) : (minZ + maxZ) / 2];
      const [x, z] = [worldX(f, px, pz), worldZ(f, px, pz)];
      const [dx, dz] = [worldX(f, nx, nz) - f.x, worldZ(f, nx, nz) - f.z];
      const deep = nx ? maxZ - minZ : maxX - minX;
      if (b.gabled.form === 0 || b.gabled.painted || b.gabled.wall === 1 || deep < 13 || layout.buildings.some((o) => o !== b && entry(o.frame, o.rect, x, z, dx, dz) < VIEW)) continue;
      fit.push({ b, end, x, z, rank: hashInts(b.id, 0x6057) });
    }
  }
  const taken: typeof fit = [];
  for (const c of fit.sort((p, q) => p.rank - q.rank)) {
    if (taken.length === GHOST_SIGNS.length) break;
    if (taken.some((t) => Math.hypot(t.x - c.x, t.z - c.z) < APART)) continue;
    c.end.advert = true;
    taken.push(c);
  }
  return out;
}

/** The advertisements on the walls `openEnds` keeps for them; null where there are none. */
export function ghostSigns(layout: CityLayout, ends: ReadonlyMap<number, readonly OpenEnd[]>, bu: BuildingUniforms): { geometry: THREE.BufferGeometry; material: THREE.Material } | null {
  const g = new GeoBuilder(true);
  let n = 0;
  for (const b of layout.buildings) {
    const end = ends.get(b.id)?.find((e) => e.advert);
    if (!end) continue;
    const t = b.tiers[b.tiers.length - 1]!;
    const f = tierWalls(t).find((q) => q.side === end.side)!;
    const y = b.tiers[0]!.y0 + SIZE.y;
    const p = (s: number, h: number) => wallPoint(f, f.len / 2 + (s - 0.5) * SIZE.w, 0.012, y + h * SIZE.h);
    const [v0, v1] = [1 - (n + 1) / GHOST_SIGNS.length, 1 - n / GHOST_SIGNS.length];
    g.quad(...p(0, 0), ...p(1, 0), ...p(1, 1), ...p(0, 1), [0, v0, 1, v0, 1, v1, 0, v1], b.gabled!.wall === 2 ? [0.035, 0.045, 0.07] : [0.8, 0.76, 0.66]);
    g.stand(b.frame);
    n++;
  }
  if (!n) return null;
  const material = withBuildingFog(new THREE.MeshStandardMaterial({ map: ghostSignTexture(), vertexColors: true, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'gta7-ghost-signs', bu);
  return { geometry: g.build(), material };
}
