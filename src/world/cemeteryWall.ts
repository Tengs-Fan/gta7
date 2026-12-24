// The wall round Eternal Palms Cemetery and the piers of its gate, from the layout alone. Solid (staticWorld.ts gives each piece a
// collider after every other, so no older one changes its number), and drawn from the same pieces (render/city/cemetery.ts).

import { attractionOf } from './attractions';
import { CURB_H } from './constants';
import { localX, localZ } from './frame';
import { PARAPET_H, type CityLayout, type Rect } from './layout';

export interface WallPiece {
  /** What is solid of it, in the cemetery's plan, and up to what height. */
  rect: Rect;
  top: number;
  /** A side of the lot it runs along, by the way that side faces; null for a pier of the gate. */
  out: readonly [number, number] | null;
}

/** The wall's thickness (m), and how far inside the lot's edge its outer face stands. */
const THICK = 0.4;
const INSET = 0.02;
/** The gate's piers: half their width, how far out of the opening their middle stands, their height over the ground. */
export const GATE_PIER = { half: 0.46, out: 0.45, h: 2.85 } as const;
/** The wall is laid in lengths of this (m); one that comes too near something is left out. */
const RUN = 2.4;
/** How far (m) it keeps from the places pickups may lie, and from a prop beyond its own radius. */
const SPOT = 3;
const PROP = 0.45;
const PROP_R: Partial<Record<string, number>> = { bench: 0.95, tree: 0.32, palm: 0.3 };

/** The wall: open at the gate, where a path's end keeps a pickup's place clear, and behind the benches and the bin on the pavement. */
export function cemeteryWall(layout: CityLayout): WallPiece[] {
  const { frame, anchors: { fence: r, gate } } = attractionOf(layout, 'cemetery');
  const out: WallPiece[] = [];
  const near = (p: { x: number; z: number }) => p.x > r.minX - 5 && p.x < r.maxX + 5 && p.z > r.minZ - 5 && p.z < r.maxZ + 5;
  const inPlan = <T extends { x: number; z: number }>(p: T): T => ({ ...p, x: localX(frame, p.x, p.z), z: localZ(frame, p.x, p.z) });
  const clear: Array<readonly [number, number, number]> = [
    ...layout.openSpots.map(inPlan).filter(near).map((s) => [s.x, s.z, SPOT] as const),
    ...layout.props.map(inPlan).filter(near).map((p) => [p.x, p.z, (PROP_R[p.kind] ?? 0.35) * (p.kind === 'tree' || p.kind === 'palm' ? p.scale : 1) + PROP] as const),
  ];
  for (const [nx, nz] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
    // t runs along the side from its low corner, at the depth the wall stands.
    const [a, b] = nz ? [r.minX, r.maxX] : [r.minZ, r.maxZ];
    const line = nz ? (nz < 0 ? r.minZ + 0.1 : r.maxZ - 0.1) : nx < 0 ? r.minX + 0.1 : r.maxX - 0.1;
    const n = Math.floor((b - a) / RUN);
    const start = a + (b - a - n * RUN) / 2;
    const spans: Array<[number, number]> = [];
    for (let k = 0; k < n; k++) {
      const [t0, t1] = [start + k * RUN, start + (k + 1) * RUN];
      if (nz < 0 && t1 > gate.x0 && t0 < gate.x1) continue;
      const open = clear.some(([x, z, d]) => [t0, (t0 + t1) / 2, t1].some((t) => [-0.06, 0, 0.06].some((o) => (nz ? Math.hypot(t - x, line + o - z) : Math.hypot(line + o - x, t - z)) < d)));
      if (open) continue;
      const last = spans[spans.length - 1];
      if (last && t0 - last[1] < 0.01) last[1] = t1;
      else spans.push([t0, t1]);
    }
    // Up to the corners.
    if (spans.length && spans[0]![0] - a < RUN / 2) spans[0]![0] = a;
    if (spans.length && b - spans[spans.length - 1]![1] < RUN / 2) spans[spans.length - 1]![1] = b;
    const [d0, d1] = [INSET, INSET + THICK];
    for (const [t0, t1] of spans) {
      const rect = nz ? { minX: t0, maxX: t1, minZ: nz < 0 ? r.minZ + d0 : r.maxZ - d1, maxZ: nz < 0 ? r.minZ + d1 : r.maxZ - d0 } : { minX: nx < 0 ? r.minX + d0 : r.maxX - d1, maxX: nx < 0 ? r.minX + d1 : r.maxX - d0, minZ: t0, maxZ: t1 };
      out.push({ rect, top: CURB_H + PARAPET_H, out: [nx, nz] });
    }
  }
  const { half, out: o, h } = GATE_PIER;
  const z = r.minZ + INSET + THICK / 2;
  for (const x of [gate.x0 - o, gate.x1 + o]) out.push({ rect: { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half }, top: CURB_H + h, out: null });
  return out;
}
