// The greens round the bays of San Azura's plan (src/world/greens.ts): their trees, shrubs, paths and benches, and the lawn the
// ground draws there (shoreLand.ts).

import { describe, expect, it } from 'vitest';
import { shoreLawn } from '../../src/render/city/shoreLand';
import { GREEN_WALK, greenPaths } from '../../src/world/greens';
import { generateCity } from '../../src/world/layout';
import { nearestOnLine } from '../../src/world/outline';
import { streetPlan } from '../../src/world/streetPlan';

const L = generateCity(undefined, streetPlan());
const paths = greenPaths(L);
const toWater = (x: number, z: number) => Math.min(...L.coast.map((c) => nearestOnLine(c.pts, x, z, true).d));
const toQuay = (x: number, z: number) => Math.min(...L.kerbs.filter((k) => k.kind === 'quay').map((k) => nearestOnLine(k.back, x, z).d));
const on = (kind: string) => L.props.filter((p) => p.kind === kind && L.shape!.seaName(p.x, p.z) !== 'Port Basin' && toQuay(p.x, p.z) < 45 && shoreLawn(L, p.x, p.z) > 0.3);

describe('the greens round the bays', () => {
  it('has none on the straight grid', () => {
    expect(greenPaths(generateCity())).toEqual([]);
  });

  it('plants trees and shrubs on their lawns, clear of each other and of the paths', () => {
    const [trees, shrubs] = [on('tree'), on('bush')];
    expect(trees.length).toBeGreaterThan(40);
    expect(shrubs.length).toBeGreaterThan(40);
    for (const p of [...trees, ...shrubs]) for (const q of paths) expect(nearestOnLine(q.pts, p.x, p.z).d).toBeGreaterThan(q.width / 2 + 0.5);
    for (const [i, p] of trees.entries()) for (const q of trees.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(3);
  });

  it('leads its paths from the pavement to the walk by the water, two benches at the end of most', () => {
    expect(paths.length).toBeGreaterThan(3);
    let benches = 0;
    for (const { pts } of paths) {
      const n = pts.length;
      expect(toQuay(pts[0]!, pts[1]!)).toBeLessThan(0.5);
      const end = toWater(pts[n - 2]!, pts[n - 1]!);
      expect(end).toBeGreaterThan(GREEN_WALK - 2);
      expect(end).toBeLessThan(GREEN_WALK + 0.5);
      for (const b of L.props) {
        if (b.kind !== 'bench' || Math.hypot(b.x - pts[n - 2]!, b.z - pts[n - 1]!) > 5) continue;
        // Before it, the water comes nearer.
        if (toWater(b.x + Math.sin(b.rot), b.z + Math.cos(b.rot)) < toWater(b.x, b.z) - 0.7) benches++;
      }
    }
    expect(benches).toBeGreaterThan(paths.length * 1.4);
  });
});

describe('the lawns of Azura Point', () => {
  it('begin at the end of the promenade across the whole foot of the hill', () => {
    const { box } = L.headlands.find((h) => h.name === 'Azura Point')!;
    for (let x = 50; x <= 150; x += 5) {
      expect(shoreLawn(L, x, box!.maxZ - 4), `promenade at ${x}`).toBeLessThan(0);
      expect(shoreLawn(L, x, box!.maxZ - 21), `lawn at ${x}`).toBeGreaterThan(5);
    }
  });
});
