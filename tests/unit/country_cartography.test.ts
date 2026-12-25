import { describe, expect, it } from 'vitest';
import { countyBanks, ravenBanks } from '../../src/ui/countryRelief';
import { WATER_Y } from '../../src/world/constants';
import { ShoreField } from '../../src/world/country/coast';
import { bankEdge, PAVILION, ravenGround, seawallPoint } from '../../src/world/country/raven';
import { OutlineIndex } from '../../src/world/outline';
import { world } from './helpers';

describe('western paper map', () => {
  const { layout } = world();

  it('follows the varying waterline and sand, including the five islands in the marsh', () => {
    const { bounds, shore } = layout.country;
    const banks = countyBanks(layout);
    const coast = new OutlineIndex(banks.edge);
    const turf = new OutlineIndex(banks.turf);
    expect(banks.edge).toHaveLength(6);
    expect(countyBanks(layout)).toBe(banks);
    // Survey the coast on a second grid. Leave 1 m for interpolation across
    // the tide line, 2 m at the ragged inland edge of the beach.
    const errors: [number, number][] = [];
    for (let z = bounds.minZ; z < bounds.maxZ; z += 3) {
      for (let x = bounds.minX; x < bounds.maxX; x += 3) {
        const d = shore!.at(x, z);
        if (Math.abs(d) > 20) continue;
        const dry = ShoreField.waterline(shore!.sandy(x, z)) - d;
        const sand = shore!.sand(x, z);
        if (Math.abs(dry) > 1 && coast.contains(x, z) !== (dry > 0)) errors.push([x, z]);
        if (dry > 1 && Math.abs(sand) > 2 && turf.contains(x, z) !== (sand < 0)) errors.push([x, z]);
      }
    }
    expect(errors).toEqual([]);
  });

  it('leaves the bike loop on land and a sandy approach to the water at Raven Head', () => {
    const banks = ravenBanks();
    const coast = new OutlineIndex(banks.edge);
    const turf = new OutlineIndex(banks.turf);
    expect(turf.contains(PAVILION.x, PAVILION.z)).toBe(true);
    for (let i = 0; i < 120; i++) {
      const p = seawallPoint(i / 120);
      expect(coast.contains(p.x, p.z)).toBe(true);
    }
    let sand = 0, beach = 0;
    for (let x = -2995; x < -2740; x++) {
      const above = ravenGround(x, -152) - WATER_Y;
      if (Math.abs(above) > 0.15) expect(coast.contains(x, -152)).toBe(above > 0);
      if (above > 0 && bankEdge(x, -152) < 0) beach++;
      if (coast.contains(x, -152) && !turf.contains(x, -152)) sand++;
    }
    expect(beach).toBeGreaterThan(0);
    expect(Math.abs(sand - beach)).toBeLessThanOrEqual(1);
  });
});
