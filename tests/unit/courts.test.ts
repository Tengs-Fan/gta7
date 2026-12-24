// The Lakefront's yards by their use (src/world/courts.ts).

import { describe, expect, it } from 'vitest';
import { backsOf } from '../../src/world/backs';
import { BALL, courtSolids, type CourtUse } from '../../src/world/courts';
import { inPlanRect, toWorld } from '../../src/world/frame';
import { lakePlan } from '../../src/world/lakePlan';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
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

  it('are the Lakefront\'s alone', () => {
    expect(wedgesOf(new StaticWorld(undefined, streetPlan()).layout).courts).toEqual([]);
  });
});
