// The backs of a bent block's rows (src/world/backs.ts): service doors with open ground before them, and dumpsters that
// are solid and stand in nobody's way.

import { describe, expect, it } from 'vitest';
import { backsOf, dumpsters, partyWalls } from '../../src/world/backs';
import { SIDEWALK_W } from '../../src/world/constants';
import { inPlanRect, rectCentre, toWorld } from '../../src/world/frame';
import { generateCity } from '../../src/world/layout';
import { nearestOnLine } from '../../src/world/outline';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';

const W = new StaticWorld(undefined, streetPlan());
const L = W.layout;
const backs = backsOf(L);

describe('the backs of the rows', () => {
  it('are only on a plan that bends', () => {
    expect(backsOf(generateCity())).toEqual([]);
    expect(backs.length).toBeGreaterThan(300);
  });

  it('lie on their building\'s wall, facing out, on no street side and no party wall', () => {
    const party = partyWalls(L);
    for (const b of backs) {
      expect(b.building.groundSides.includes(b.side) || !!party.get(b.building.id)?.has(b.side)).toBe(false);
      for (const x of [0.2, b.length / 2, b.length - 0.2]) {
        const [i, o] = [toWorld(b.frame, x, -0.1), toWorld(b.frame, x, 0.1)];
        expect(inPlanRect(b.building.frame, b.building.rect, i.x, i.z)).toBe(true);
        expect(inPlanRect(b.building.frame, b.building.rect, o.x, o.z)).toBe(false);
      }
    }
  });

  it('have doors that can be walked out of', () => {
    const shut = backs.flatMap((b) => b.doors.filter((x) => [0.5, 1, 1.6].some((d) => { const p = toWorld(b.frame, x, d); return [...L.buildings, ...L.garages].some((o) => inPlanRect(o.frame, o.rect, p.x, p.z)); })).map((x) => `${b.building.id} ${b.side} ${x}`));
    expect(shut).toEqual([]);
  });

  it('have solid dumpsters off the sidewalks, the drives, the parked cars and the doors', () => {
    const all = dumpsters(L);
    expect(all.length).toBeGreaterThan(60);
    const cs = all.map((d) => ({ ...rectCentre(d.rect.frame, d.rect), d }));
    for (const c of cs) {
      let solid = false;
      W.grid.query(c.x - 0.1, c.z - 0.1, c.x + 0.1, c.z + 0.1, (o) => { solid ||= o.tag === 'rock' && Math.hypot(o.cx - c.x, o.cz - c.z) < 0.1; });
      expect(solid).toBe(true);
      expect(L.parking.some((s) => Math.hypot(s.x - c.x, s.z - c.z) < 3.5)).toBe(false);
      expect(L.plan.drives!.some((d) => nearestOnLine(d.pts, c.x, c.z).d < d.width / 2)).toBe(false);
      expect(Math.min(...L.blocks.map((b) => nearestOnLine(b.outline, c.x, c.z, true).d))).toBeGreaterThan(SIDEWALK_W);
      expect(L.pois.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 3)).toBe(false);
    }
  });
});
