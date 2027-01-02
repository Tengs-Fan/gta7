// What each gun sounds like: the blast itself, the crack over it, the thump under it, its own works (a slide, a bolt, a pump)
// and the brass it throws. Played by AudioEngine.gunshot from noise and sines: nothing here is a recording.

import type { WeaponId } from '../sim/specs';

/** A burst of noise: when after the trigger (s), how long, its filter, and where that closes to. */
export interface Burst {
  at?: number;
  dur: number;
  type: BiquadFilterType;
  freq: number;
  q: number;
  gain: number;
  to?: number;
}

/** A falling tone under it. */
export interface Thump {
  from: number;
  to: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
}

export interface GunVoice {
  blast: readonly Burst[];
  thump: readonly Thump[];
  /** Its works: heard only from near by. */
  works: readonly Burst[];
  /** How much it drives the echo, over a pistol. */
  ring: number;
  /** What falls to the ground after a shot, and when it gets there (s); none for a rocket. */
  casing: { at: number; pitch: number; plastic?: boolean } | null;
  /** Over the speed of sound: from in front of it far off, the round's crack comes before the bang. */
  crack: boolean;
}

/** A click of steel on steel. */
const clack = (at: number, freq: number, gain: number, dur = 0.016): Burst => ({ at, dur, type: 'bandpass', freq, q: 3.2, gain });

const PISTOL: GunVoice = {
  // Short and dry, all in the middle: a snap with a knock under it.
  blast: [
    { dur: 0.13, type: 'lowpass', freq: 3900, q: 0.8, gain: 0.9, to: 800 },
    { dur: 0.022, type: 'highpass', freq: 2300, q: 0.7, gain: 0.55 },
    { dur: 0.055, type: 'bandpass', freq: 1150, q: 1.3, gain: 0.7, to: 620 },
  ],
  thump: [{ from: 175, to: 58, dur: 0.1, gain: 0.5 }],
  works: [clack(0.035, 3100, 0.12), clack(0.075, 2300, 0.15)],
  ring: 1,
  casing: { at: 0.56, pitch: 4300 },
  crack: false,
};

const RIFLE: GunVoice = {
  // A hard, wide crack with a bark to it and a long breath of gas.
  blast: [
    { dur: 0.17, type: 'lowpass', freq: 6400, q: 0.6, gain: 0.95, to: 1000 },
    { dur: 0.032, type: 'highpass', freq: 3200, q: 0.7, gain: 0.62 },
    { dur: 0.07, type: 'bandpass', freq: 720, q: 1.1, gain: 0.75, to: 380 },
  ],
  thump: [{ from: 150, to: 44, dur: 0.12, gain: 0.62 }],
  works: [clack(0.045, 1900, 0.13, 0.022)],
  ring: 1.25,
  casing: { at: 0.6, pitch: 3500 },
  crack: true,
};

export const GUN_VOICES: Readonly<Partial<Record<WeaponId, GunVoice>>> = {
  pistol: PISTOL,
  rifle: RIFLE,
  // Light and fast: thin, high, over at once, so that a burst is a rattle and not a roar.
  smg: {
    blast: [
      { dur: 0.07, type: 'lowpass', freq: 5400, q: 0.7, gain: 0.74, to: 1500 },
      { dur: 0.014, type: 'highpass', freq: 3000, q: 0.7, gain: 0.42 },
      { dur: 0.035, type: 'bandpass', freq: 1750, q: 1.8, gain: 0.5, to: 1100 },
    ],
    thump: [{ from: 215, to: 85, dur: 0.055, gain: 0.34 }],
    works: [clack(0.03, 3700, 0.16, 0.012)],
    ring: 0.7,
    casing: { at: 0.52, pitch: 4700 },
    crack: false,
  },
  // A boom from the belly, no edge to speak of; then the pump, back and forth.
  shotgun: {
    blast: [
      { dur: 0.4, type: 'lowpass', freq: 2300, q: 0.6, gain: 1.15, to: 240 },
      { dur: 0.04, type: 'highpass', freq: 1500, q: 0.7, gain: 0.5 },
      { dur: 0.14, type: 'bandpass', freq: 420, q: 0.9, gain: 0.95, to: 190 },
    ],
    thump: [{ from: 105, to: 34, dur: 0.3, gain: 0.95 }],
    works: [clack(0.33, 1250, 0.28, 0.05), clack(0.39, 1900, 0.2, 0.02), clack(0.53, 1550, 0.3, 0.045), clack(0.57, 2500, 0.22, 0.018)],
    ring: 1.45,
    casing: { at: 0.95, pitch: 1250, plastic: true },
    crack: false,
  },
  // The crack of it splits the air, and then the whole street hears it roll away; the bolt after that.
  sniper: {
    blast: [
      { dur: 0.3, type: 'lowpass', freq: 7000, q: 0.5, gain: 1.15, to: 420 },
      { dur: 0.05, type: 'highpass', freq: 3700, q: 0.7, gain: 0.85 },
      { dur: 0.16, type: 'bandpass', freq: 520, q: 0.8, gain: 0.9, to: 170 },
    ],
    thump: [
      { from: 128, to: 31, dur: 0.28, gain: 0.95 },
      { from: 64, to: 28, dur: 0.5, gain: 0.35 },
    ],
    works: [clack(0.5, 2100, 0.2, 0.02), clack(0.6, 1300, 0.22, 0.05), clack(0.9, 1500, 0.22, 0.045), clack(0.98, 2400, 0.22, 0.018)],
    ring: 1.9,
    casing: { at: 1.15, pitch: 2900 },
    crack: true,
  },
  // No bang: the charge, and then the motor going away.
  rocket: {
    blast: [
      { dur: 0.12, type: 'lowpass', freq: 1500, q: 0.7, gain: 0.9, to: 260 },
      { at: 0.03, dur: 0.95, type: 'bandpass', freq: 650, q: 1.1, gain: 0.8, to: 2500 },
    ],
    thump: [{ from: 92, to: 38, dur: 0.26, gain: 0.75 }],
    works: [],
    ring: 1.1,
    casing: null,
    crack: false,
  },
};

/** The voice of `w`; a gun without one of its own has the rifle's, so a fired gun is never silent. */
export const gunVoice = (w: WeaponId): GunVoice => GUN_VOICES[w] ?? RIFLE;

/** Sound covers this many metres a second. */
export const SOUND = 343;

/**
 * How a shot `d` m off reaches the ear: when (s), how high it still goes (Hz: the air takes the top off first), and how much
 * is left of its crack and of its thump over the rest.
 */
export function shotAt(d: number): { delay: number; air: number; edge: number; weight: number } {
  const far = Math.max(0, d - 10);
  return { delay: d > 12 ? Math.min(0.85, d / SOUND) : 0, air: Math.max(900, 20000 / (1 + far / 26)), edge: 1 / (1 + far / 22), weight: 1 + Math.min(0.5, far / 160) };
}

/**
 * The share of its echo one round of a burst gets, `since` s after the last of the same gun: round on round the tails would
 * pile up into a roar, so they are held down until the last one, which rings out.
 */
export function burstRing(since: number): number {
  return Math.max(0.4, Math.min(1, 0.25 + since * 3));
}
