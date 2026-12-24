import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { boxGaps, dockThings, dockYards } from '../../src/render/city/dockPlan';
import { DOCK_FAR, forkliftGeometry, mastGeometry, timberGeometry, yardAt } from '../../src/render/city/dockYard';
import { DressingRules } from '../../src/render/dressing';
import { CURB_H } from '../../src/world/constants';
import { rectContains } from '../../src/world/layout';
import { world } from './helpers';

const W = world();
const L = W.layout;
const boxes = L.props.filter((p) => p.kind === 'container' && p.y < CURB_H + 0.1);

describe("the docks' yards", () => {
  it('have every container standing in a bay the ground draws', () => {
    const yards = dockYards(L);
    expect(yards.filter((y) => y.rows > 0).length).toBeGreaterThanOrEqual(4);
    for (const p of boxes) {
      const y = yards.find((q) => rectContains(q.rect, p.x, p.z))!;
      const at: number[] = [];
      yardAt(y)(p.x, 0, p.z, at);
      const [bay, row] = [(at[0]! - 2 - 6.1) / 13.7, (at[1]! - 4 - 1.225) / 6];
      expect(Math.abs(bay - Math.round(bay))).toBeLessThan(0.001);
      expect(Math.abs(row - Math.round(row))).toBeLessThan(0.001);
      expect(Math.round(bay)).toBeLessThan(y.bays);
      expect(Math.round(row)).toBeLessThan(y.rows);
    }
  });

  it('keep what stands about in the gaps between two boxes, out of the way of cars, walkers and markers', () => {
    const things = dockThings(W);
    const gaps = boxGaps(L);
    const rules = new DressingRules(W);
    for (const kind of ['mast', 'forklift', 'pallets', 'drum', 'timber']) expect(things.some((t) => t.kind === kind), kind).toBe(true);
    for (const t of things) {
      expect(gaps.some((g) => Math.hypot(g.x - t.x, g.z - t.z) < 0.8), `${t.kind} ${t.x}, ${t.z}`).toBe(true);
      const why = rules.violation(t);
      if (why) expect(why).toMatch(/container$/);
    }
    for (const [geo, half] of [[forkliftGeometry(), 0.75], [timberGeometry(), 0.75]] as const) {
      const b = new THREE.Box3().setFromBufferAttribute(geo.getAttribute('position') as THREE.BufferAttribute);
      expect(Math.max(-b.min.x, b.max.x)).toBeLessThan(half);
      expect(b.min.y).toBeGreaterThan(-0.001);
    }
    // The pole ends at its lamps.
    expect(mastGeometry().boundingBox!.max.y).toBeCloseTo(13.05, 1);
    for (const [near, far] of [[mastGeometry(), DOCK_FAR.mast()], [forkliftGeometry(), DOCK_FAR.forklift()]] as const) expect(far.boundingBox!.max.y).toBeCloseTo(near.boundingBox!.max.y, 0);
  });
});
