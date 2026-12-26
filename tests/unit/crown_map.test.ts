import { describe, expect, it } from 'vitest';
import { Sim } from '../../src/sim/sim';
import { mapPlaces, streetRuns } from '../../src/ui/cityMap';
import { crownCoast, crownNames, crownVisible } from '../../src/ui/crownMap';
import { Exploration } from '../../src/ui/exploration';
import { regionName } from '../../src/ui/hud';
import { gpsRoute } from '../../src/ui/mapRender';
import { WATER_Y } from '../../src/world/constants';
import { CAVERN, CAVERN_BOX, cavernAxis, cavernGround } from '../../src/world/country/cavern';
import { CROWN, CROWN_BOX, OPAL_LAKE, crownGround } from '../../src/world/country/crown';
import { CROWN_LENGTH, crownPoint, OPAL_LOOKOUT, OPAL_STATION } from '../../src/world/country/crownRoute';
import { CROWN_WEST } from '../../src/world/country/crownSeam';
import { nearestOnLine, OutlineIndex } from '../../src/world/outline';
import { teleport, world } from './helpers';

describe('Crown Range chart', () => {
  const w = world();
  const runs = streetRuns(w);
  const shore = new OutlineIndex(crownCoast());

  it('maps the ridge, its navigable passage and the glacial lake as two distinct levels', () => {
    const reach = runs.find(r => r.name === CAVERN)!;
    expect(reach.water).toBe(true);
    expect(reach.pts.length).toBeGreaterThan(80);
    for (const z of [-250, -188, -117]) {
      const x = cavernAxis(z);
      expect(cavernGround(x, z, WATER_Y)).toBeLessThan(WATER_Y);
      expect(cavernGround(x, z)).toBeGreaterThan(20);
      expect(shore.contains(x, z)).toBe(true);
      expect(nearestOnLine(reach.pts, x, z).d).toBeLessThan(22);
      for (const dx of [-4, 0, 4]) expect(shore.contains(CROWN_WEST + dx, z)).toBe(true);
    }
    for (const z of [-310, -46]) expect(shore.contains(cavernAxis(z), z)).toBe(false);
    expect(shore.contains(OPAL_LAKE.x, OPAL_LAKE.z)).toBe(false);
    expect(crownGround(OPAL_LAKE.x, OPAL_LAKE.z)).toBeLessThan(WATER_Y);
  });

  it('follows the playable shore including the islands and lake at sub-metre accuracy', () => {
    let worst = 0;
    // Sample between the survey stakes to catch clipped coves or a filled-in lake.
    for (let z = CROWN_BOX.minZ + 1; z < CROWN_BOX.maxZ; z += 4) {
      for (let x = CROWN_WEST + 1; x < CROWN_BOX.maxX; x += 4) {
        if (shore.contains(x, z) === (crownGround(x, z) > WATER_Y)) continue;
        const error = Math.min(...shore.loops.map(p => nearestOnLine(p, x, z, true).d));
        worst = Math.max(worst, error);
      }
    }
    expect(worst).toBeLessThan(1);
  });

  it('keeps Pacific Way on land with both directions of GPS following its bends', () => {
    const road = runs.find(r => r.name === 'Pacific Way')!;
    const sim = new Sim({ world: w, ambient: false, police: false });
    const paths = ([[-3470, -2204], [-2204, -3470]] as const).map(([from, to]) => {
      teleport(sim, from, 116);
      return gpsRoute(sim, to, 116, 0, true).flatMap(p => [p.x, p.z]);
    });
    let worst = 0;
    for (let s = 0; s <= CROWN_LENGTH; s += 4) {
      const { x, z } = crownPoint(s);
      expect(shore.contains(x, z)).toBe(true);
      for (const line of [road.pts, ...paths]) worst = Math.max(worst, nearestOnLine(line, x, z).d);
    }
    expect(worst).toBeLessThan(0.5);
  });

  it('changes from a regional name to local peaks and leaves unvisited sights hidden', () => {
    const names = crownNames();
    expect(regionName(CROWN)).toBe('WEST COAST');
    expect(mapPlaces(w)).toEqual(expect.arrayContaining(names));
    for (const k of [0.2, 0.5, 0.66, 0.8, 2, 4]) {
      expect(names.filter(p => p.text === CROWN && p.from <= k && (p.until ?? Infinity) > k)).toHaveLength(1);
    }
    const chart = new Exploration(w);
    chart.visit(crownPoint(OPAL_STATION));
    expect(chart.known(names.find(p => p.text === OPAL_LOOKOUT.name)!)).toBe(true);
    expect(chart.known(names.find(p => p.text === 'The Crown')!)).toBe(false);
    expect(chart.known(names.find(p => p.text === 'Mount Talon')!)).toBe(false);
    chart.visit(OPAL_LAKE);
    expect(chart.known(names.find(p => p.text === 'Opal Lake')!)).toBe(true);
  });

  it('draws the shoals on HiDPI and skips the entire range over Saint-Azur', () => {
    for (const k of [1, 2, 4]) {
      const visible = (x: number, z: number) => crownVisible(
        { width: 300, height: 200 } as HTMLCanvasElement,
        { a: k, d: k, e: 150 - x * k, f: 100 - z * k } as DOMMatrix,
      );
      expect(visible(CAVERN_BOX.minX - 20 - 150 / k, -190)).toBe(true);
      expect(visible(-2612, CROWN_BOX.maxZ + 20 + 100 / k)).toBe(true);
      expect(visible(-2800, -905)).toBe(false);
      expect(visible(0, 0)).toBe(false);
    }
  });
});
