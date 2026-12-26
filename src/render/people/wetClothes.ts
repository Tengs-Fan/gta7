// A soak follows the wearer ashore. Rain reaches the shoulders first, shallow water darkens
// only the cuffs below the highest waterline. No scene material or map per character.
import type { Character } from '../../sim/entities';
import { WATER_Y } from '../../world/constants';
import { mountainSnow } from '../../world/country/mountainSnow';
import { coverAt, type CoverMap } from '../rainCover';

export function rainOnClothes(c: Character, rain: number, cover?: CoverMap, canopy = 0): number {
  if (rain <= 0 || c.vehicle?.spec.class === 'car' || c.brain?.indoors) return 0;
  const { x, y, z } = c.pos;
  if (cover && coverAt(cover, x, z) >= y + 1) return 0;
  return rain * (1 - mountainSnow(x, y, z)) * (1 - canopy);
}

export class WetClothes {
  soaked = 0;
  rain = 0;
  line = 0;

  step(c: Character, dt: number, shower: number): void {
    const swimming = c.state === 'swimming';
    const depth = c.state === 'normal' && c.onGround ? WATER_Y - c.pos.y : 0;
    if (!swimming && depth <= 0 && shower === 0 && this.rain === 0 && this.soaked === 0 && this.line === 0) return;
    this.soaked = swimming ? 1 : Math.max(0, this.soaked - dt / 65);
    this.rain = shower > 0 ? Math.min(1, this.rain + shower * dt / 7) : Math.max(0, this.rain - dt / 38);
    this.line = Math.max(0, this.line - dt / 43, depth > 0 ? (depth + 0.055) / c.appearance.height : 0);
  }
}
