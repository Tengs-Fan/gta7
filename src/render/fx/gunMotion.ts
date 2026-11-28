// How each gun moves when it is fired, drawn only: the kick in the hands (CrowdView), the slide, bolt or pump working
// after the shot, and the moment the spent case leaves its port (Effects). All of it is a pure function of the time since
// the shot left, which is 0 on the frame the shot is fired: that frame shows the gun as the shot left it, so the flash
// and the tracer start at the barrel end the simulation fired from (sim/pose.ts weaponPose), and nothing here is ever
// part of where a shot leaves from.

import { hash01 } from './noise';
import type { WeaponId } from '../../sim/specs';

type Gun = 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'sniper' | 'rocket';

/**
 * A gun's kick: the muzzle thrown up (rad) about its pivot and pushed back along the barrel (m) at the shot, the most it
 * is thrown aside (yaw, rad) and rolled (rad) by a hash of the shot (an automatic shudders), and how it comes back:
 * (1 - age / time) ^ fall, so it is at full strength on the first frame after the shot and home by `time` (s). A
 * pistol snaps up about the wrists (`grip`); a shouldered gun rocks about the butt (`stock`). `lean` (rad) rocks the
 * shooter's chest back and `twist` (rad) turns his gun shoulder back with it, over the same envelope: the one thing the
 * renderer adds to an armed trunk, and gone within RECOIL_TRUNK_TIME of the shot.
 *
 * The automatics' kicks end before their next round (SMG 11 rounds a second, 91 ms apart; rifle 7, 143 ms), so a
 * burst is a shudder of kicks from the pose the simulation fires from, never a gun drawn off its barrel at a shot.
 */
export interface Recoil {
  pitch: number;
  back: number;
  yaw: number;
  roll: number;
  time: number;
  fall: number;
  pivot: 'grip' | 'stock';
  lean: number;
  twist: number;
}

/** No drawn kick lasts longer than this after its shot (s): the armed trunk is the simulation's again from then on. */
export const RECOIL_TRUNK_TIME = 0.25;

export const RECOIL: Readonly<Record<Gun, Recoil>> = {
  pistol: { pitch: 0.22, back: 0.03, yaw: 0.03, roll: 0.06, time: 0.19, fall: 2.6, pivot: 'grip', lean: 0.012, twist: 0.02 },
  smg: { pitch: 0.1, back: 0.035, yaw: 0.05, roll: 0.09, time: 0.085, fall: 1.6, pivot: 'stock', lean: 0.012, twist: 0.015 },
  rifle: { pitch: 0.12, back: 0.04, yaw: 0.035, roll: 0.06, time: 0.13, fall: 1.8, pivot: 'stock', lean: 0.025, twist: 0.025 },
  shotgun: { pitch: 0.23, back: 0.075, yaw: 0.03, roll: 0.05, time: 0.25, fall: 2.2, pivot: 'stock', lean: 0.075, twist: 0.07 },
  sniper: { pitch: 0.24, back: 0.065, yaw: 0.02, roll: 0.03, time: 0.25, fall: 2.2, pivot: 'stock', lean: 0.055, twist: 0.05 },
  rocket: { pitch: 0.1, back: 0.06, yaw: 0.02, roll: 0.02, time: 0.25, fall: 2, pivot: 'stock', lean: 0.045, twist: 0.03 },
};

/** The kick of a gun with no entry of its own: the pistol's. */
export function recoilOf(gun: WeaponId): Recoil {
  return (RECOIL as Partial<Record<WeaponId, Recoil>>)[gun] ?? RECOIL.pistol;
}

/** How much of the kick is on `age` s after the shot (0 at the shot itself, 1 just after, 0 again by `time`). */
export function recoilEnvelope(r: Recoil, age: number): number {
  if (!(age > 0) || age >= r.time) return 0;
  return (1 - age / r.time) ** r.fall;
}

/** The shudder of shot `n` of shooter `id`: its yaw and roll as signed fractions (-1..1) of the gun's. */
export function shudder(id: number, n: number, out: { yaw: number; roll: number }): { yaw: number; roll: number } {
  out.yaw = hash01(id * 7919 + n * 104729) * 2 - 1;
  out.roll = hash01(id * 6271 + n * 15485863 + 11) * 2 - 1;
  return out;
}

/** 0 -> 1 over [a, b], held to c, 1 -> 0 over [c, d], eased; a bump when b = c. */
export function plateau(t: number, a: number, b: number, c: number, d: number): number {
  if (t <= a || t >= d) return 0;
  const u = t < b ? (t - a) / (b - a) : t > c ? (d - t) / (d - c) : 1;
  return u * u * (3 - 2 * u);
}

/**
 * The moving part of a gun after a shot (weapon frame, m): a pistol's slide and an SMG's cocking knob slam back and
 * forward within a frame or two; a shotgun's pump is worked back and forward by the off hand once the kick is over;
 * a sniper rifle's bolt is lifted, drawn back and run home by the right hand. `back` is along -z, `up` along +y.
 */
export interface Action {
  back: number;
  up: number;
}

/** How far a pistol's slide travels (m), an SMG's knob, and the pump's and the bolt's. */
export const SLIDE = 0.028;
export const KNOB = 0.03;
export const PUMP = 0.075;
const BOLT = 0.07;
const BOLT_LIFT = 0.016;

/** When a gun's pump or bolt is worked (s after the shot): starts back, fully back, home. */
export const PUMP_TIMES = [0.24, 0.36, 0.5] as const;
export const BOLT_TIMES = [0.38, 0.62, 0.9] as const;

export function actionAt(gun: WeaponId, age: number, out: Action): Action {
  out.back = 0;
  out.up = 0;
  if (!(age > 0)) return out;
  if (gun === 'pistol') out.back = SLIDE * (age <= 0.04 ? 1 : Math.max(0, 1 - (age - 0.04) / 0.04));
  else if (gun === 'smg') out.back = KNOB * (age <= 0.03 ? 1 : Math.max(0, 1 - (age - 0.03) / 0.025));
  else if (gun === 'shotgun') out.back = PUMP * plateau(age, PUMP_TIMES[0], PUMP_TIMES[1], PUMP_TIMES[1], PUMP_TIMES[2]);
  else if (gun === 'sniper') {
    const [a, b, c] = BOLT_TIMES;
    // Lifted, run back and home, and turned down again.
    out.up = BOLT_LIFT * plateau(age, a, a + 0.06, c - 0.06, c);
    out.back = BOLT * plateau(age, a + 0.06, b, b, c - 0.06);
  }
  return out;
}

/**
 * How long after the shot its case leaves the port (s): with the slide or bolt on the frame after the shot, a
 * shotgun's hull when the pump is fully back, a sniper's case when its bolt is; null for the launcher.
 */
export function ejectDelay(gun: WeaponId): number | null {
  if (gun === 'shotgun') return PUMP_TIMES[1];
  if (gun === 'sniper') return BOLT_TIMES[1];
  if (gun === 'rocket' || gun === 'fists' || gun === 'bat' || gun === 'knife' || gun === 'grenade' || gun === 'molotov') return null;
  return 0.01;
}
