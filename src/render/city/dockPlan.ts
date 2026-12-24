// Where the docks' yards are and what stands about in them, from the layout alone: the drawing (dockYard.ts, container.ts) and
// the masts' light (dockLight.ts) both go by it.

import { CURB_H } from '../../world/constants';
import { BAY, containerYards, docksBlock, type ContainerYard } from '../../world/dockFence';
import { inPlanRect, planRect, toWorld, type Frame } from '../../world/frame';
import { hashInts, type CityLayout } from '../../world/layout';
import { toPlan, turned } from '../placed';
import type { YardThing } from './louYard';

/** The container the model is built at (m): its length along local z, width along x, height; the yard's are all this size. */
export const CONTAINER = { len: 12.2, wid: 2.45, h: 2.6 } as const;
/** The floodlight masts' height (m). */
export const MAST = 13;

/** A container yard, or with no bays the apron round a shed. */
export type DockYard = ContainerYard;

/** The docks' unbuilt parcels and the ground round their sheds. */
export function dockYards(layout: CityLayout): DockYard[] {
  const yards = containerYards(layout);
  return layout.ground.filter((g) => g.kind === 'dirt' && docksBlock(layout, planRect(g.frame, g.rect)))
    .map(({ frame, rect: r }) => yards.find((y) => y.rect === r) ?? { frame, rect: r, alongX: r.maxX - r.minX >= r.maxZ - r.minZ, bays: 0, rows: 0 });
}

/** The gaps between two boxes that stand end to end: their middles in the world, and the way along the row in the yard's plan. */
export function boxGaps(layout: CityLayout): Array<{ x: number; z: number; frame: Frame; alongX: boolean; yard: number }> {
  const foot = layout.props.filter((p) => p.kind === 'container' && p.y < CURB_H + 0.1);
  return dockYards(layout).flatMap((y, yard) => {
    const own = foot.filter((p) => inPlanRect(y.frame, y.rect, p.x, p.z)).map((p) => toPlan(y.frame, p));
    const [dx, dz] = y.alongX ? [BAY.step, 0] : [0, BAY.step];
    return own.filter((p) => own.some((o) => Math.hypot(o.x - p.x - dx, o.z - p.z - dz) < 0.1)).map((p) => ({ ...toWorld(y.frame, p.x + dx / 2, p.z + dz / 2), frame: y.frame, alongX: y.alongX, yard }));
  });
}

/** Two masts and a forklift a yard, and pallets, drums and timber in every other gap. */
export function dockThings(world: { layout: CityLayout }): YardThing[] {
  const out: YardThing[] = [];
  const gaps = boxGaps(world.layout);
  const seen = new Map<number, number>();
  for (const g of gaps) {
    const n = seen.get(g.yard) ?? 0;
    seen.set(g.yard, n + 1);
    const r = (k: number) => (hashInts(Math.round(g.x * 10), Math.round(g.z * 10), k) >>> 0) / 4294967296;
    // Facing across the row, out of the gap.
    const rot = g.frame.rot + (g.alongX ? 0 : Math.PI / 2) + (r(1) < 0.5 ? Math.PI : 0);
    const [ax, az] = g.alongX ? turned(g.frame, 0, 1) : turned(g.frame, 1, 0);
    const add = (kind: YardThing['kind'], off: number, color = 0xffffff, turn = 0, hx = 0.6, hz = 0.6) => out.push({ kind, x: g.x + ax * off, z: g.z + az * off, rot: rot + turn, color, hx, hz, back: false });
    if (n % 7 === 1) add('mast', 0, 0xffffff, 0, 0.25, 0.25);
    else if (n % 9 === 3) add('forklift', 0, [0xc88a1c, 0xb5521e, 0x9a9c98][Math.floor(r(2) * 3)]!, 0, 0.6, 1.2);
    else if (r(3) < 0.62) {
      const k = r(4);
      if (k < 0.4) {
        add('pallets', -0.55, 0xd8c8b0, Math.PI / 2 + r(5) * 0.12);
        if (k < 0.2) add('pallets', 0.6, 0xc2bab0, Math.PI / 2 - r(6) * 0.1);
      } else if (k < 0.7) for (let q = 0; q < 3; q++) add('drum', -0.7 + q * 0.64, [0x2e5f8a, 0x7a3326, 0x3d5a41, 0x8a8a84][Math.floor(r(7 + q) * 4)]!, q, 0.3, 0.3);
      else add('timber', 0, 0xffffff, 0, 0.6, 1.2);
    }
  }
  return out;
}
