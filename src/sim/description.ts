// What the police go by when they look for somebody (with sim.streetCrime.gunfights): the clothes they last saw him in and the
// car they last saw him drive. Once they have lost him and he is in other clothes, or in a car they have not seen him take,
// an officer has to come near and look twice, and one who walks on calmly with his hands empty, or drives like everybody
// else, he looks at longer. Seen in it, the new look is the description.

import type { Character, Vehicle } from './entities';
import { colourName } from './dispatch';
import { isGun } from './specs';

/** How far (m) an officer makes out somebody he has to look twice at, on foot and at a wheel. */
export const DOUBT_RANGE = 18;
export const DOUBT_RANGE_CAR = 24;
/** Seconds of looking that make him sure, from that far and from right beside him. */
const SURE_FAR = 5;
const SURE_NEAR = 1.2;
/** Somebody calm takes this much longer, somebody who runs, races or has a gun out this much less. */
const CALM = 2.4;
const WILD = 0.35;
/** What is known fades by so much a second out of his sight. */
const FORGETS = 0.22;

const clothesOf = (c: Character): string => `${c.appearance.shirt}|${c.appearance.pants}|${c.appearance.hat}`;
const carOf = (v: Vehicle): string => `${v.kind}|${v.color}`;

/** How far officers looking for him make out somebody on foot who goes about like that, of how far they otherwise would. */
export const CALM_SIGHT = 0.65;

/** Going about like anybody: not running, no gun in hand, no faster than the traffic. */
export function calmly(c: Character): boolean {
  const v = c.vehicle;
  return v ? v.speed < 16 && !v.horn && !v.siren : c.speed < 2 && !isGun(c.inventory.current) && c.crouch < 0.5 && c.state === 'normal';
}

export class Description {
  private clothes: string | null = null;
  private car: string | null = null;
  /** What they look for, as the player reads it. */
  private words = '';
  /** 0..1: how sure an officer who has him in view is that it is him. */
  doubt = 0;

  /** The police have seen him as he is now, or been told. */
  seen(c: Character): void {
    this.doubt = 0;
    if (c.vehicle) {
      this.car = carOf(c.vehicle);
      const colour = colourName(c.vehicle.color);
      this.words = `${/^[aeiou]/.test(colour) ? 'an' : 'a'} ${colour} ${c.vehicle.spec.name}`;
    } else {
      this.clothes = clothesOf(c);
      this.words = 'somebody in other clothes';
    }
  }

  forget(): void {
    this.clothes = this.car = null;
    this.doubt = 0;
    this.words = '';
  }

  /** Whether he no longer looks as they have him. (On foot, one they only ever saw at a wheel is the man out of that car.) */
  changed(c: Character): boolean {
    if (c.vehicle) return !c.vehicle.spec.police && this.car !== carOf(c.vehicle);
    return this.clothes !== null && this.clothes !== clothesOf(c);
  }

  get text(): string {
    return this.words;
  }

  /** An officer `d` m off has had him in view for `dt` s (Infinity: nobody has). True once he is sure. */
  look(c: Character, d: number, dt: number): boolean {
    const range = c.vehicle ? DOUBT_RANGE_CAR : DOUBT_RANGE;
    if (d > range) {
      this.doubt = Math.max(0, this.doubt - FORGETS * dt);
      return false;
    }
    const wild = c.vehicle ? c.vehicle.speed > 22 : c.speed > 5.5 || isGun(c.inventory.current);
    const sure = (SURE_NEAR + (SURE_FAR - SURE_NEAR) * (d / range)) * (wild ? WILD : calmly(c) ? CALM : 1);
    this.doubt = Math.min(1, this.doubt + dt / sure);
    return this.doubt >= 1;
  }
}
