import { describe, expect, it } from 'vitest';
import { mapPlaces, streetRuns } from '../../src/ui/cityMap';
import { Exploration } from '../../src/ui/exploration';
import { kestrelNames, kestrelVisible } from '../../src/ui/kestrelMap';
import { BRIDGE_BOX, KESTREL, KESTREL_BOX, KESTREL_BRIDGE, KESTREL_ROAD, LODGE, SUMMIT, TRAM_STOPS } from '../../src/world/country/kestrel';
import { KESTREL_VIEWPOINTS } from '../../src/world/country/kestrelSafety';
import { seawallPoint } from '../../src/world/country/raven';
import { rectCX } from '../../src/world/layout';
import { nearestOnLine } from '../../src/world/outline';
import { world } from './helpers';

describe('Mount Kestrel on the Lakefront chart', () => {
  const w = world();
  const runs = streetRuns(w);
  const names = mapPlaces(w);

  it('joins the Seawall at one end and letters the actual switchbacks at the other', () => {
    const bridge = runs.find(r => r.name === KESTREL_BRIDGE)!;
    const [x, z, u, v] = bridge.pts;
    const walk = Array.from({ length: 180 }, (_, i) => seawallPoint(i / 180)).flatMap(p => [p.x, p.z]);
    expect(nearestOnLine(walk, x!, z!, true).d).toBeLessThan(4);
    expect([u, v]).toEqual([KESTREL_ROAD[0], KESTREL_ROAD[1]]);
    const bends = runs.filter(r => r.name === 'Switchback Road');
    expect(bends.length).toBeGreaterThan(0);
    for (const r of bends) {
      for (let i = 0; i < r.pts.length; i += 2) {
        expect(nearestOnLine(KESTREL_ROAD, r.pts[i]!, r.pts[i + 1]!).d).toBeLessThan(0.05);
      }
    }
  });

  it('keeps only the region name public and reveals details as the player travels', () => {
    const labels = kestrelNames();
    expect(names).toEqual(expect.arrayContaining(labels));
    expect(labels.filter(p => p.kind === 'region').map(p => p.text)).toEqual([KESTREL]);
    for (const point of KESTREL_VIEWPOINTS) {
      const label = labels.find(p => p.text === point.name)!;
      expect(Math.hypot(point.x - label.x, point.z - label.z)).toBeLessThan(40);
    }
    for (const k of [0.18, 0.45, 0.64, 0.9, 1.5, 3.1]) {
      expect(labels.filter(p => p.text === KESTREL && p.from <= k && (p.until ?? Infinity) > k)).toHaveLength(1);
    }
    const chart = new Exploration(w);
    chart.visit(TRAM_STOPS[0]);
    expect(chart.known(TRAM_STOPS[0])).toBe(true);
    expect(chart.known(LODGE)).toBe(false);
    expect(chart.known(SUMMIT)).toBe(false);
    chart.visit(TRAM_STOPS[1]);
    expect(chart.known(LODGE)).toBe(true);
    expect(chart.known(SUMMIT)).toBe(true);
  });

  it('culls distant paper sheets without cutting off the surf or either approach on HiDPI', () => {
    const visible = (x: number, z: number, k: number) => kestrelVisible(
      { width: 300, height: 200 } as HTMLCanvasElement,
      { a: k, d: k, e: 150 - x * k, f: 100 - z * k } as DOMMatrix,
    );
    for (const scale of [1, 2, 4]) {
      expect(visible(rectCX(BRIDGE_BOX), BRIDGE_BOX.maxZ, scale)).toBe(true);
      expect(visible(rectCX(KESTREL_BOX), KESTREL_BOX.minZ - 20 - 100 / scale, scale)).toBe(true);
      expect(visible(0, 0, scale)).toBe(false);
      expect(visible(-3468, 100, scale)).toBe(false);
    }
  });
});
