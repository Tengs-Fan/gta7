// The Lakefront's yards by their use (src/world/courts.ts).

import { describe, expect, it } from 'vitest';
import { missionSpots } from '../../src/sim/missions/spots';
import { backsOf } from '../../src/world/backs';
import { BALL, courtLamp, courtSolids, type CourtUse } from '../../src/world/courts';
import { inPlanRect, toWorld } from '../../src/world/frame';
import { lakePlan } from '../../src/world/lakePlan';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { WALL_LAMP, wallLamps } from '../../src/world/wallLamps';
import { wedgesOf } from '../../src/world/wedges';

const W = new StaticWorld(undefined, lakePlan());
const L = W.layout;
const { courts } = wedgesOf(L);
const covers = (x: number, z: number, by: number) => courts.some((c) => courtSolids(c).some((s) => inPlanRect(s.rect.frame, s.rect, x, z, by)));

describe('the courts', () => {
  it('have five uses, each more than once', () => {
    const n = new Map<CourtUse, number>();
    for (const c of courts) n.set(c.use, (n.get(c.use) ?? 0) + 1);
    for (const use of ['ball', 'garages', 'lines', 'plots', 'bins'] as const) expect(n.get(use) ?? 0, use).toBeGreaterThan(1);
  });

  it('stand clear of buildings, trees, seats, parked cars and back doors', () => {
    for (const c of courts) {
      for (let x = -c.w / 2; x <= c.w / 2; x += 0.5) for (let z = -c.d / 2; z <= c.d / 2; z += 0.5) {
        const p = toWorld(c.frame, x, z);
        expect(L.buildings.some((b) => inPlanRect(b.frame, b.rect, p.x, p.z)), `${c.use} in a building`).toBe(false);
      }
    }
    for (const p of L.props) if (p.kind !== 'container') expect(covers(p.x, p.z, 0), p.kind).toBe(false);
    for (const p of L.parking) expect(covers(p.x, p.z, 1), 'a bay').toBe(false);
    for (const b of backsOf(L)) for (const d of b.doors) {
      const p = toWorld(b.frame, d, 1);
      expect(covers(p.x, p.z, 0.4), 'a back door').toBe(false);
    }
  });

  it('let one in through the ball courts\' gates', () => {
    for (const c of courts.filter((q) => q.use === 'ball')) {
      // (The hoop's post stands before the gate, in the middle.)
      for (let z = 1; z <= c.d / 2 + 0.7; z += 0.25) {
        const p = toWorld(c.frame, -c.w / 2 + 0.6 + BALL.gate / 2, z);
        expect(W.isFree(p.x, p.z, 0.3), `${z} m`).toBe(true);
      }
    }
  });

  it('have a lamp each, over ground that is free but for its post', () => {
    const lamps = wallLamps(L);
    for (const c of courts) {
      const l = courtLamp(c);
      const foot = toWorld(c.frame, l.x, l.z);
      const lamp = lamps.filter((q) => Math.abs(Math.hypot(q.x - foot.x, q.z - foot.z) - WALL_LAMP.out) < 0.01);
      expect(lamp, c.use).toHaveLength(1);
      expect(Math.hypot(lamp[0]!.x - lamp[0]!.dx * WALL_LAMP.out - foot.x, lamp[0]!.z - lamp[0]!.dz * WALL_LAMP.out - foot.z)).toBeLessThan(0.01);
      if (c.use !== 'garages') expect(W.isFree(foot.x, foot.z, 0.01), `${c.use}: its post is solid`).toBe(false);
    }
  });

  it('leave the bays at the street their room to pull out', () => {
    for (const p of L.parking) {
      if (W.roads.nearestLane(p.x, p.z).dist > 15) continue;
      for (let d = 0; d < 14; d += 0.5) expect(covers(p.x + Math.sin(p.heading) * d, p.z + Math.cos(p.heading) * d, 1.1), `${p.x.toFixed()}, ${p.z.toFixed()} at ${d} m`).toBe(false);
    }
  });

  it('leave the lawn of Hot Delivery\'s buyer open to all sides but one', () => {
    const at = missionSpots(W).packageDrop;
    let sides = 0;
    for (let a = 0; a < 16; a++) {
      const [dx, dz] = [Math.sin((a / 8) * Math.PI), Math.cos((a / 8) * Math.PI)];
      let d = 0;
      while (d <= 16 && W.isFree(at.x + dx * d, at.z + dz * d, 1.1)) d += 0.5;
      if (d > 16) sides++;
    }
    expect(sides).toBeGreaterThanOrEqual(15);
  });

  it('are the Lakefront\'s alone', () => {
    expect(wedgesOf(new StaticWorld(undefined, streetPlan()).layout).courts).toEqual([]);
  });
});
