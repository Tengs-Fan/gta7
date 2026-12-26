import { describe, expect, it } from 'vitest';
import type { CountryView } from '../../src/render/country';
import { LAND_STEP, landMap } from '../../src/render/country/land';
import { mapPlaces } from '../../src/ui/cityMap';
import { rectContains } from '../../src/world/layout';
import { countyBanks, ravenBanks } from '../../src/ui/countryRelief';
import { WATER_Y } from '../../src/world/constants';
import { ShoreField } from '../../src/world/country/coast';
import { bankEdge, PAVILION, RAVEN_BOX, ravenGround, seawallPoint } from '../../src/world/country/raven';
import { OutlineIndex } from '../../src/world/outline';
import { world } from './helpers';

describe('western paper map', () => {
  const { layout } = world();

  it('keeps the local shop labels on the kiosk and diner roofs, off the service lane and the regional map', () => {
    const names = mapPlaces(world());
    const town = layout.country.places.town;
    for (const [text, kind] of [['Gas & Grits', 'gas'], ["Moo-Moo's", 'diner']]) {
      const label = names.find(p => p.text === text)!;
      const store = town.stores.find(s => s.kind === kind)!;
      expect(label.kind).toBe('place');
      expect(label.from).toBeGreaterThan(1.5);
      expect(rectContains(store.body, label.x, label.z)).toBe(true);
      expect(rectContains(town.canopy, label.x, label.z)).toBe(false);
    }
  });

  it('maps the expanded terrain from Raven Head through the county without shifting the paint east', () => {
    const map = landMap({ world: world() } as CountryView);
    expect(map.box.minX).toBe(RAVEN_BOX.minX);
    expect(map.w * LAND_STEP).toBe(map.box.maxX - map.box.minX);
    const channel = (x: number, z: number, c: number) => {
      const i = Math.floor((x - map.box.minX) / LAND_STEP);
      const j = Math.floor((z - map.box.minZ) / LAND_STEP);
      return map.data[4 * (j * map.w + i) + c]!;
    };
    // Gravel verges along Creek Road and the green belt at Raven Head, at their real world positions.
    expect(channel(-833, -145, 0)).toBeGreaterThan(200);
    expect(channel(-3418, -201, 3)).toBeGreaterThan(180);
    for (const f of layout.country.farms.farmsteads) expect(channel(f.drive[0], f.drive[1], 1), f.id).toBeGreaterThan(160);
  });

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
    for (let x = -3763; x < -3508; x++) {
      const above = ravenGround(x, -152) - WATER_Y;
      if (Math.abs(above) > 0.15) expect(coast.contains(x, -152)).toBe(above > 0);
      if (above > 0 && bankEdge(x, -152) < 0) beach++;
      if (coast.contains(x, -152) && !turf.contains(x, -152)) sand++;
    }
    expect(beach).toBeGreaterThan(0);
    expect(Math.abs(sand - beach)).toBeLessThanOrEqual(1);
  });
});
