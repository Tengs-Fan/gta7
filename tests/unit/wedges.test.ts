// What stands on the ground between a bent block's sidewalk and its parcels (src/world/wedges.ts), on San Azura's plan.

import { describe, expect, it } from 'vitest';
import { SIDEWALK_W } from '../../src/world/constants';
import { inPlanRect, rectCentre } from '../../src/world/frame';
import { generateCity } from '../../src/world/layout';
import { nearestOnLine, OutlineIndex } from '../../src/world/outline';
import { streetPlan } from '../../src/world/streetPlan';
import { wedgesOf } from '../../src/world/wedges';

const L = generateCity(undefined, streetPlan());
// (The generator's last step on a bent plan.)
const w = wedgesOf(L);
const beds = w.beds.flatMap((b) => b.line.flatMap((q) => [0, 0.5, 1].map((t) => ({ x: q.x + q.nx * q.deep * t, z: q.z + q.nz * q.deep * t }))));
const hedges = w.hedges.flat();

describe('the wedges of the bent blocks', () => {
  it('has none on the straight grid', () => {
    const grid = wedgesOf(generateCity());
    expect([grid.beds.length, grid.hedges.length, grid.trees.length, grid.seats.length, grid.racks.length]).toEqual([0, 0, 0, 0, 0]);
  });

  it('keeps beds, hedges and trees off the sidewalks and within the blocks', () => {
    const inside = new OutlineIndex(L.blocks.map((b) => b.outline));
    const bad = [...beds, ...hedges, ...w.trees, ...w.seats].filter((p) => !inside.contains(p.x, p.z) || L.blocks.some((b) => nearestOnLine(b.outline, p.x, p.z, true).d < SIDEWALK_W - 0.2));
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it('keeps them off buildings, garages, parked cars, drives and the marks of places', () => {
    const bad: string[] = [];
    for (const p of [...beds, ...hedges, ...w.trees, ...w.seats]) {
      if ([...L.buildings, ...L.garages].some((b) => inPlanRect(b.frame, b.rect, p.x, p.z, 0.1))) bad.push(`in a building at ${p.x}, ${p.z}`);
      if (L.parking.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 2)) bad.push(`on a parked car at ${p.x}, ${p.z}`);
      if (L.pois.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 3)) bad.push(`on a place's mark at ${p.x}, ${p.z}`);
      if (L.plan.drives!.some((d) => nearestOnLine(d.pts, p.x, p.z).d < d.width / 2)) bad.push(`on a drive at ${p.x}, ${p.z}`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it('leaves 2 m of paving along the fronts behind its beds', () => {
    const bad = w.beds.flatMap((b) => b.line).filter((q) => L.buildings.some((b) => { const c = rectCentre(b.frame, b.rect); return Math.hypot(c.x - q.x, c.z - q.z) < 60 && inPlanRect(b.frame, b.rect, q.x + q.nx * (q.deep + 1.9), q.z + q.nz * (q.deep + 1.9)); }));
    expect(bad.length).toBe(0);
  });

  it('makes props of its trees, benches and bins, after every other but the greens by the bays', () => {
    const n = w.trees.length + w.seats.length;
    expect(w.trees.length).toBeGreaterThan(50);
    const from = L.props.findIndex((p) => p.x === w.trees[0]!.x && p.z === w.trees[0]!.z);
    // (world/greens.ts plants after them; the docks' fence comes last.)
    expect(L.props.slice(from + n, L.firstDockFence).every((p) => ['tree', 'bush', 'bench', 'bin'].includes(p.kind))).toBe(true);
    expect(L.props.slice(from, from + n).map((p) => [p.kind, p.x, p.z])).toEqual([...w.trees.map((t) => ['tree', t.x, t.z]), ...w.seats.map((s) => [s.kind, s.x, s.z])]);
  });
});
