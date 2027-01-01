import { Color } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { countyShore, SEA_MID, seaDepthCpu, seaDrawnDepth, seaOnBeach, seaShallowsCpu, seaUniforms, type CountyShore } from '../../src/render/sea';
import { bakeSeaShelter } from '../../src/render/seaShelter';
import { seaShore, type SeaShore } from '../../src/render/seaShore';
import { shelterAt, type ShelterMap } from '../../src/render/waves';
import { WATER_Y } from '../../src/world/constants';
import { CROWN_PEAK, OPAL_BASIN, OPAL_LAKE } from '../../src/world/country/crown';
import { world } from './helpers';

describe('Opal Lake and the western sea', () => {
  let county: CountyShore, shore: SeaShore, map: ShelterMap;

  beforeAll(() => {
    const w = world();
    county = countyShore(w.layout.country, w);
    shore = seaShore(w.layout);
    map = bakeSeaShelter(w, county);
  });

  it('follows the lake bed out of deep water and keeps the ocean swell outside', () => {
    const { x, z } = OPAL_LAKE;
    const [swell, basin] = shelterAt(map, x, z);
    expect(swell).toBe(0);
    expect(basin).toBeGreaterThan(30);
    // Interpolated between the 4 m wave samples and the 2 m terrain triangles.
    expect(Math.abs(basin! - (WATER_Y - world().baseGround(x, z)))).toBeLessThan(0.2);
    expect(seaOnBeach(shore, x, z, county)).toBeCloseTo(0.15);
    // The actual cell centres, before bilinear filtering at the shoreline.
    const start = (v: number) => (Math.ceil(v / map.cell - 0.5) + 0.5) * map.cell;
    let shallows = 0;
    for (let u = start(OPAL_BASIN.minX); u < OPAL_BASIN.maxX; u += map.cell) {
      for (let v = start(OPAL_BASIN.minZ); v < OPAL_BASIN.maxZ; v += map.cell) {
        const depth = WATER_Y - world().baseGround(u, v);
        if (depth < 0) continue;
        expect(shelterAt(map, u, v)[1]).toBeCloseTo(depth, 5);
        expect(seaDepthCpu(shore, u, v, county)).toBeCloseTo(depth, 5);
        expect(seaDrawnDepth(shore, u, v, county)).toBeCloseTo(depth, 5);
        if (depth <= 5) shallows++;
      }
    }
    expect(shallows).toBeGreaterThan(100);
  });

  it('uses the navigable bed in Cathedral Reach and still lets offshore waves through', () => {
    expect(shelterAt(map, CROWN_PEAK.x, CROWN_PEAK.z)[1]).toBe(-1);
    expect(shelterAt(map, -3186, -214).slice(0, 2)).toEqual([0, 7]);
    expect(seaOnBeach(shore, -3186, -214, county)).toBe(1);
    expect(shelterAt(map, -2462, -840).slice(0, 2)).toEqual([1, 7]);
    expect(seaDrawnDepth(shore, -2462, -840, county)).toBeGreaterThan(7);
  });

  it('shows pale mineral shallows and blue-green water even far from the old county shoreline', () => {
    const uniforms = seaUniforms();
    const colour = (depth: number, lake: boolean | 'opal') =>
      seaShallowsCpu(uniforms, new Color(SEA_MID), depth, 30, new Color(), lake);
    const deep = colour(7, 'opal');
    expect(deep.b).toBeGreaterThan(deep.g);
    expect(deep.g).toBeGreaterThan(deep.r * 1.6);
    const trough = colour(31, 'opal');
    expect(trough.g).toBeLessThan(deep.g * 0.4);
    expect(trough.b).toBeGreaterThan(trough.g);
    const silt = seaShallowsCpu(uniforms, new Color(SEA_MID), 12, 12, new Color(), 'opal', 0.55);
    expect(silt.g).toBeGreaterThan(deep.g);
    expect(colour(1, 'opal').g).toBeGreaterThan(deep.g);
    expect(deep.g).toBeGreaterThan(colour(7, true).g);
    expect(deep.g).toBeGreaterThan(colour(7, false).g);
  });
});
