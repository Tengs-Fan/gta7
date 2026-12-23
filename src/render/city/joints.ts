// Where two neighbours in a row that bends stand a hand's breadth or two apart, a strip of wall closes the slit a little
// behind their fronts, with a downpipe before it. Wider gaps stay open: they are passages.

import { CURB_H } from '../../world/constants';
import { inPlanRect, worldBounds, worldX, worldZ } from '../../world/frame';
import type { Building, CityLayout } from '../../world/layout';
import { entry } from '../../world/wedges';

/** The widest slit that is closed (m): nobody walks into one of these. */
const SLIT = 0.9;
/** How far behind the front the strip stands (m), the first that meets the neighbour. */
const BACK = [0.3, 0.8, 1.5, 2.5, 4];

export interface Joint {
  /** The strip's two ends, in the world: the street is on the right of the way from b to a. */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** The way out to the street (a unit). */
  nx: number;
  nz: number;
  y1: number;
  /** The lower of the two, whose wall it takes after. */
  building: Building;
  other: Building;
}

export function joints(layout: CityLayout): Joint[] {
  const out: Joint[] = [];
  const rows = layout.buildings.filter((b) => b.parcel);
  const byBlock = new Map<number, Building[]>();
  for (const b of rows) (byBlock.get(b.parcel!.block) ?? byBlock.set(b.parcel!.block, []).get(b.parcel!.block)!).push(b);
  for (const b of rows) {
    const { minX, maxX, minZ, maxZ } = b.rect;
    const f = b.frame;
    const near = byBlock.get(b.parcel!.block)!.filter((o) => {
      if (o === b) return false;
      const [p, q] = [worldBounds(f, b.rect), worldBounds(o.frame, o.rect)];
      return p.minX < q.maxX + 1 && q.minX < p.maxX + 1 && p.minZ < q.maxZ + 1 && q.minZ < p.maxZ + 1;
    });
    for (const side of b.parcel!.fronts) {
      const [nx, nz] = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[side] as [number, number];
      // The end of its front, looking out, on either hand; each slit is found from one side at least.
      for (const hand of [1, -1]) {
        const [ux, uz] = [-nz * hand, nx * hand];
        const [ox, oz] = [f.cos * nx + f.sin * nz, f.cos * nz - f.sin * nx];
        const [wx, wz] = [f.cos * ux + f.sin * uz, f.cos * uz - f.sin * ux];
        // As near the front as the neighbour's wall is there to close it against: his front may stand back.
        for (const back of BACK) {
          const x = (ux ? (ux > 0 ? maxX : minX) : nx > 0 ? maxX : minX) - nx * back;
          const z = (uz ? (uz > 0 ? maxZ : minZ) : nz > 0 ? maxZ : minZ) - nz * back;
          const [px, pz] = [worldX(f, x, z), worldZ(f, x, z)];
          let d = SLIT;
          let to: Building | null = null;
          for (const o of near) {
            const e = entry(o.frame, o.rect, px, pz, wx, wz);
            if (e < d) [d, to] = [e, o];
          }
          if (!to) continue;
          if (d < 0.02 || out.some((j) => (j.building === b || j.other === b) && (j.building === to || j.other === to) && Math.hypot(j.ax + j.bx - 2 * px - wx * d, j.az + j.bz - 2 * pz - wz * d) < 2 * BACK[BACK.length - 1]!)) break;
          // Hidden behind a third building there is nothing to close.
          const [cx, cz] = [px + (wx * d) / 2 + ox * 1.5, pz + (wz * d) / 2 + oz * 1.5];
          if (near.some((o) => o !== to && inPlanRect(o.frame, o.rect, cx, cz))) break;
          const lower = to.tiers[0]!.y1 < b.tiers[0]!.y1 ? to : b;
          const [qx, qz] = [px + wx * d, pz + wz * d];
          out.push({
            ...(hand > 0 ? { ax: px, az: pz, bx: qx, bz: qz } : { ax: qx, az: qz, bx: px, bz: pz }),
            nx: ox, nz: oz, y1: Math.max(CURB_H + 2, lower.tiers[0]!.y1), building: lower, other: lower === b ? to : b,
          });
          break;
        }
      }
    }
  }
  return out;
}
