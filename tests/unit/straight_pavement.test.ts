import { describe, expect, it } from 'vitest';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { GRID_PLAN } from '../../src/world/streets';
import { straightPavement } from '../support/straightPavement';

describe('the stretch of pavement mp_bystander.spec.ts runs on', () => {
  it.each([['the grid', () => GRID_PLAN], ["Saint-Azur's streets", streetPlan]])('is there on %s: straight, free, with a place across the road', (_, plan) => {
    const world = new StaticWorld(undefined, plan());
    const p = straightPavement(world, 72);
    console.log(`[pavement] ${p.street}: ${p.length.toFixed(1)} m, bow ${p.bow.toFixed(2)} m, across ${p.gap.toFixed(1)} m`);
    expect(p.length).toBeGreaterThan(70);
    expect(p.bow).toBeLessThan(0.5);
    expect(p.gap).toBeGreaterThan(12);
    expect(p.gap).toBeLessThan(17);
    // The server's debug teleport puts a player on the free spot nearest to where he is sent: here, that is the spot itself.
    for (const o of [p.from, p.to, p.across]) expect(world.findFreeSpot(o.x, o.z, 0.5, 20)).toEqual({ x: o.x, z: o.z });
  });
});
