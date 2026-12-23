// A vehicle's lamps: the one rule for whether they are lit, shared by the sim (a press of the headlight switch flips what
// the player sees) and the renderer (the lenses, glows, headlight pools and the player's spot).

import { smoothstep } from '../core/math';
import { darkness } from './clock';
import type { LampSwitch, Vehicle } from './entities';

/** In `auto`, the lamps come on when the dark passes this (sim/clock.ts darkness, or the weather's dim if that is darker). */
export const LAMPS_DARK = 0.35;

/** How dark dusk counts for lamps once they are lit by the clock: just past LAMPS_DARK. */
const DUSK = 0.42;

/**
 * Lamps lit by the clock, 0 to 1: they come on between half past five and a quarter to six in the evening, when the streets
 * between the towers lie in shade though the sky is bright, and go out before seven in the morning.
 */
export function duskLamps(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  return h < 12 ? 1 - smoothstep(6.7, 6.95, h) : smoothstep(17.5, 17.75, h);
}

/** How dark it is for lamps: the night, the dusk's hours (duskLamps), or an overcast day's dim (sim/weather.ts), whichever is darkest. */
export function lampDarkness(hours: number, weatherDim: number): number {
  return Math.max(darkness(hours), DUSK * duskLamps(hours), weatherDim);
}

/** Parked, abandoned and wrecked vehicles keep their lamps dark: a driver aboard (or a deployed police car's siren) powers them. */
export function lampsPowered(v: Pick<Vehicle, 'destroyed' | 'driver' | 'siren'>): boolean {
  return !v.destroyed && (v.driver !== null || v.siren);
}

/** Whether the lamps are lit at a `dark` (see lampDarkness): the switch decides, `auto` by the dark, and unpowered lamps never. */
export function lampsLit(v: Pick<Vehicle, 'destroyed' | 'driver' | 'siren' | 'lights'>, dark: number): boolean {
  return lampsPowered(v) && (v.lights === 'on' || (v.lights === 'auto' && dark > LAMPS_DARK));
}

/**
 * The switch that leaves the lamps lit or dark (`lit`) at a `dark` (see lampDarkness): `auto` where that is what `auto`
 * shows anyway, so a vehicle switched back and forth by the same press follows the dark again.
 */
export function switchFor(lit: boolean, dark: number): LampSwitch {
  return lit === dark > LAMPS_DARK ? 'auto' : lit ? 'on' : 'off';
}
