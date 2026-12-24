// Saint-Azur's bridges have no block beside them to hold a street lamp: they get theirs along the parapets (world/layout.ts).

import { expect, it } from 'vitest';
import { PARAPET_T } from '../../src/world/layout';
import { SIDEWALK_W } from '../../src/world/constants';
import { lineLength, nearestOnLine, pointAt } from '../../src/world/outline';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';

const W = new StaticWorld(undefined, streetPlan());
const L = W.layout;
const lamps = L.props.filter((p) => p.kind === 'lamp');

it('no street of the city is far from a lamp', () => {
  for (const s of L.streets) for (let t = 0; t <= lineLength(s.pts); t += 4) {
    const p = pointAt(s.pts, t);
    expect(Math.min(...lamps.map((l) => Math.hypot(l.x - p.x, l.z - p.z))), `street ${s.id} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`).toBeLessThan(35);
  }
});

it('the lamps over the water stand on the bridges by the parapet, clear of the lanes and the footway\'s middle', () => {
  const over = lamps.filter((l) => !L.shape!.isLand(l.x, l.z) && L.streets.some((s) => nearestOnLine(s.pts, l.x, l.z).d < s.width / 2 + SIDEWALK_W));
  expect(over.length).toBeGreaterThan(30);
  for (const l of over) {
    const s = L.streets.reduce((a, b) => (nearestOnLine(a.pts, l.x, l.z).d - a.width / 2 < nearestOnLine(b.pts, l.x, l.z).d - b.width / 2 ? a : b));
    const out = nearestOnLine(s.pts, l.x, l.z).d - s.width / 2;
    expect(out, `${l.x.toFixed(0)},${l.z.toFixed(0)}`).toBeGreaterThan(2.6);
    expect(out).toBeLessThan(SIDEWALK_W - PARAPET_T);
    expect(W.roads.isOnRoad(l.x, l.z)).toBe(false);
  }
});
