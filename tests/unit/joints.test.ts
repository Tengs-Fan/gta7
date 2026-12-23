// The strips of wall that close the slits between neighbours in a bent row (src/render/city/joints.ts).

import { describe, expect, it } from 'vitest';
import { joints } from '../../src/render/city/joints';
import { GeoBuilder } from '../../src/render/geo';
import { inPlanRect } from '../../src/world/frame';
import { generateCity } from '../../src/world/layout';
import { streetPlan } from '../../src/world/streetPlan';

const L = generateCity(undefined, streetPlan());
const all = joints(L);

describe('the slits between neighbours in a bent row', () => {
  it('are only on a plan that bends', () => {
    expect(joints(generateCity())).toEqual([]);
    expect(all.length).toBeGreaterThan(100);
  });

  it('are narrow, and closed by a wall that faces the street', () => {
    for (const j of all) {
      expect(Math.hypot(j.bx - j.ax, j.bz - j.az)).toBeLessThanOrEqual(0.9 + 1e-6);
      const g = new GeoBuilder();
      g.wall(j.bx, j.bz, j.ax, j.az, 0, 3, { kind: 'world', scale: 1 }, [1, 1, 1]);
      const n = g.build().attributes.normal!;
      expect(n.getX(0) * j.nx + n.getZ(0) * j.nz).toBeGreaterThan(0.99);
    }
  });

  it('are open ground in front: no strip stands behind a third building', () => {
    const bad = all.filter((j) => L.buildings.some((b) => inPlanRect(b.frame, b.rect, (j.ax + j.bx) / 2 + j.nx * 1.5, (j.az + j.bz) / 2 + j.nz * 1.5)));
    expect(bad.map((j) => [Math.round(j.ax), Math.round(j.az)])).toEqual([]);
  });
});
