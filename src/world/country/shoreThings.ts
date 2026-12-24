// What stands along the county's drawn coast (coast.ts): boulders and stones where a headland is rock, scrub down to the
// water where it is an earth bank, reeds in the marsh, the river's mouth and round some of the islets. Placed from the
// same sandiness the ground off the land and the sand's edge are worked out from. The boulders are solid. The straight
// grid's county has none of it.

import { Rng } from '../../core/rng';
import type { AttractionSolid } from '../attractions';
import { addProp, mkRect, rectContains, type CityLayout, type Rect } from '../layout';
import { BANK, ShoreField, wetShore } from './coast';
import type { PassRock } from './hills';
import { CAUSEWAY, BRIDGE, countryGround } from './index';
import type { Reed } from './lakeland';

export interface ShoreThings {
  /** Boulders of 0.9 m and more, which stop whoever runs into them, and the stones between them, which do not. */
  rocks: PassRock[];
  stones: PassRock[];
  reeds: Reed[];
  solids: AttractionSolid[];
}

export const noShoreThings = (): ShoreThings => ({ rocks: [], stones: [], reeds: [], solids: [] });

/** Clear (m) of the causeway's and the bridge's ends. */
const LINK_CLEAR = 26;
/** Metres of shore from one try to the next. */
const WALK = 1.5;

/** Whether a bank at (x, z) is rock, not earth: long stretches of either. */
export function rockyShore(x: number, z: number): boolean {
  return Math.sin(x * 0.0145 + 1.9 * Math.sin(z * 0.006)) + Math.sin(z * 0.017 + 0.8) > -0.25;
}

export function buildShoreThings(layout: CityLayout): void {
  const country = layout.country;
  const shore = country.shore;
  if (!shore) return;
  const { rocks, stones, reeds, solids } = country.shoreThings;
  const rng = new Rng(0x5304e);
  const ground = (x: number, z: number) => countryGround(country, x, z);
  const stone = (x: number, z: number, size: number): void => {
    const y = ground(x, z);
    const rock: PassRock = { x, y, z, size, yaw: rng.range(0, Math.PI * 2), variant: rng.int(0, 2), tint: rng.next() };
    if (size < 0.9) {
      stones.push(rock);
      return;
    }
    rocks.push(rock);
    solids.push({ rect: mkRect(x - size * 0.68, z - size * 0.68, x + size * 0.68, z + size * 0.68), y0: y - 0.2, y1: y + size * 0.75, tag: 'rock', round: true });
  };
  for (const { pts: p, islet } of country.coast) {
    let left = 0;
    for (let k = 0; k < p.length; k += 2) {
      const [ax, az, bx, bz] = [p[k]!, p[k + 1]!, p[(k + 2) % p.length]!, p[(k + 3) % p.length]!];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      // Out over the water: the land is on the right.
      const [ox, oz] = [(bz - az) / len, -(bx - ax) / len];
      for (; left < len; left += WALK) {
        const [x, z] = [ax + ((bx - ax) * left) / len, az + ((bz - az) * left) / len];
        if ([CAUSEWAY, BRIDGE].some((r) => x > r.minX - LINK_CLEAR && z > r.minZ - LINK_CLEAR && z < r.maxZ + LINK_CLEAR)) continue;
        const s = shore.sandy(x, z);
        const water = ShoreField.waterline(s);
        const by = (out: number): readonly [number, number] => {
          const along = rng.range(-1, 1);
          return [x + ox * out - oz * along, z + oz * out + ox * along];
        };
        // The lagoons between the islands are wet ground too, where their shore is not rock.
        const lagoon = country.isles !== null && rectContains(country.isles, x, z) && !rockyShore(x, z);
        const wet = lagoon || wetShore(x, z) > 0.6;
        const rocky = islet ? islet === 'rocks' : !wet && rockyShore(x, z);
        if (s < BANK && rocky) {
          // Heaped by the waterline, the big ones first; a few on the grass above.
          if (rng.chance(0.62)) stone(...by(water * 0.45 + 4 * rng.next() ** 1.5 - 1.2), 0.9 + 0.8 * rng.next() ** 1.4 + (rng.chance(0.1) ? 0.6 : 0));
          for (let n = rng.int(0, 2); n > 0; n--) stone(...by(rng.range(-0.8, water + 2.5)), rng.range(0.25, 0.75));
          if (rng.chance(0.05)) stone(...by(rng.range(-5, -1.5)), rng.range(0.9, 1.3));
        } else if (s < BANK && !wet && !islet) {
          if (rng.chance(0.06)) stone(...by(rng.range(water * 0.6, water + 2)), rng.range(0.4, 1.2));
          if (rng.chance(0.62)) {
            const [bush, at] = by(rng.range(-6.5, water * 0.55));
            if (Math.sin(bush * 0.11) + Math.sin(at * 0.13 + 1) > -0.7) addProp(layout, 'bush', bush, at, rng.range(0, Math.PI * 2), rng.range(0.5, 1.05), ground(bush, at));
          }
        } else if (s < 0.5 && rng.chance(0.1)) stone(...by(rng.range(water * 0.7, water + 3)), rng.range(0.3, 1.1));
        if (wet && !((islet && rocky) || ((islet || lagoon) && s > BANK)) && Math.sin(x * 0.09 + 1) + Math.sin(z * 0.11) > -1.1) {
          for (let n = rng.int(2, 5); n > 0; n--) {
            const [rx, rz] = by(water * 0.65 + 4 * rng.next());
            const y = ground(rx, rz);
            if (y < -1.55 || y > -0.45) continue;
            reeds.push({ x: rx, y, z: rz, h: rng.range(1.3, 2.3) - Math.min(0, y + 1), blades: rng.int(4, 8), lean: rng.range(-0.18, 0.18) });
          }
        }
      }
      left -= len;
    }
  }
  if (country.isles) plantIslands(layout, country.isles, rng);
}

/** Groves of old trees on the islands, open lawn between them, clear of the sand. */
function plantIslands(layout: CityLayout, isles: Rect, rng: Rng): void {
  const { country } = layout;
  const step = 9;
  for (let z = isles.minZ; z < isles.maxZ; z += step) {
    for (let x = isles.minX; x < isles.maxX; x += step) {
      const [px, pz] = [x + rng.range(0, step - 3), z + rng.range(0, step - 3)];
      const grove = Math.sin(px * 0.031 + 1.4 * Math.sin(pz * 0.027)) + Math.sin(pz * 0.043 + 0.9);
      if (grove < 0.25 || rng.chance(0.25) || country.shore!.at(px, pz) > -5 || country.shore!.sand(px, pz) > -4) continue;
      addProp(layout, rng.chance(0.8) ? 'tree' : 'bush', px, pz, rng.range(0, Math.PI * 2), rng.range(0.85, 1.35), countryGround(country, px, pz));
    }
  }
}
