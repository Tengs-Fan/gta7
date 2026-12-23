// How each driver of the ordinary traffic drives (with sim.streetCrime.tempers): one temperament a head, from the id of
// whoever is at the wheel, so that it costs no random number and is the same on every machine. It shapes what a driver
// sees coming, a light, a queue, a bend: how early and how softly he brakes for it, how much room he leaves the car in
// front, how long he takes to notice the green and how he pulls away. What turns up in front of him he brakes for as
// hard as the car can, whoever he is (sim/driver.ts keeps both plans).

import { clamp, lerp } from '../core/math';

export interface Temper {
  /** Braking he plans with (m/s2), for what he sees from afar. */
  readonly brake: number;
  /** Pulling away (m/s2). */
  readonly pull: number;
  /** From the light turning green to his foot moving, first in line (s). */
  readonly react: number;
  /** Room he leaves to the car in front, standing (m), and how much more of it there must be before he follows it off (m). */
  readonly gap: number;
  readonly follow: number;
  /** How far short of the stop line he pulls up (m), on top of the margin all of them keep. */
  readonly short: number;
}

/** This share of the drivers is in a hurry, and this share half asleep: outside the range of the rest. */
const SPORTY = 0.07;
const SLEEPY = 0.07;

/** The `k`th number (0 to 1) that belongs to `id`. */
function draw(id: number, k: number): number {
  let h = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export function temperOf(id: number): Temper {
  const kind = draw(id, 0);
  const sporty = kind < SPORTY;
  const sleepy = kind > 1 - SLEEPY;
  // How calm he is, and each habit mostly after that.
  const calm = draw(id, 1);
  // (Most see the green soon; it takes the few to make the queue wait.)
  const habit = (k: number) => clamp(calm * 0.65 + draw(id, k) * 0.35, 0, 1);
  if (sporty) return { brake: 4.4, pull: lerp(4.2, 5.5, calm), react: lerp(0.15, 0.4, calm), gap: lerp(1.2, 1.7, calm), follow: 0.4, short: 0 };
  if (sleepy) return { brake: 2.3, pull: lerp(1.5, 1.9, calm), react: lerp(1.9, 3, calm), gap: lerp(3.8, 5, calm), follow: lerp(1.6, 2.6, calm), short: lerp(0.6, 1.6, calm) };
  return { brake: lerp(3.9, 2.8, habit(2)), pull: lerp(3.5, 2.5, habit(3)), react: 0.2 + 1.2 * habit(4) ** 2, gap: lerp(1.5, 3.7, habit(5)), follow: lerp(0.1, 0.7, habit(6)), short: 0.7 * habit(7) };
}
