// What stands on the ground between a bent block's sidewalk and its parcels (src/world/wedges.ts), on Saint-Azur's plan.

import { describe, expect, it } from 'vitest';
import { SIDEWALK_W } from '../../src/world/constants';
import { backsOf } from '../../src/world/backs';
import { inPlanRect, rectCentre, toWorld } from '../../src/world/frame';
import { generateCity } from '../../src/world/layout';
import { nearestOnLine, OutlineIndex } from '../../src/world/outline';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { wedgesOf } from '../../src/world/wedges';

const W = new StaticWorld(undefined, streetPlan());
const L = W.layout;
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
    // (The yards' chain-link and world/greens.ts come after them; the docks' fence comes last.)
    expect(L.props.slice(from + n, L.firstDockFence).every((p) => ['tree', 'bush', 'bench', 'bin', 'chainlink'].includes(p.kind))).toBe(true);
    expect(L.props.slice(from, from + n).map((p) => [p.kind, p.x, p.z])).toEqual([...w.trees.map((t) => ['tree', t.x, t.z]), ...w.seats.map((s) => [s.kind, s.x, s.z])]);
  });

  it('fills the open yards: cars in the middle of the big car park, beds in the paved courts, green on the lawns', () => {
    expect(w.bays.length).toBeGreaterThan(40);
    expect(w.bushes.length).toBeGreaterThan(40);
    // Every bay can be parked in and lies clear of the others, and no two beds meet.
    const parked = L.parking.filter((p) => p.x > L.bounds.landMinX);
    expect(w.bays.filter((p) => !W.isFree(p.x, p.z, 1.6)).slice(0, 3)).toEqual([]);
    expect(w.bays.filter((p) => parked.some((q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) < 3.1)).slice(0, 3)).toEqual([]);
    const middles = w.beds.map((b) => b.line.map((q) => [q.x + (q.nx * q.deep) / 2, q.z + (q.nz * q.deep) / 2] as const));
    const close = middles.flatMap((a, i) => middles.slice(i + 1).filter((b) => a.some(([x, z]) => b.some(([u, v]) => Math.hypot(u - x, v - z) < 1.2))));
    expect(close.length).toBe(0);
  });

  it('leaves the back doors and the open spots of the yards free', () => {
    // (Every bed keeps 2.2 m of paving before a wall.)
    const doors = backsOf(L).flatMap((b) => b.doors.map((d) => toWorld(b.frame, d, 1.2)));
    expect(doors.filter((d) => beds.some((p) => Math.hypot(p.x - d.x, p.z - d.z) < 0.95)).length).toBe(0);
    expect(L.openSpots.filter((o) => beds.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < 1.2)).length).toBe(0);
  });
});
