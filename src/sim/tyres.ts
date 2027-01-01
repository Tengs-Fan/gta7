// What the tyres of a car do with a person at its wheel: each axle pulls sideways by its own slip angle, up to a peak and a
// little less past it, so that the nose washes wide, the tail steps out on the handbrake or the power and a slide can be
// held on the throttle and caught with the keys. (The drivers of traffic and the police steer a plainer model, which their
// aim is set on: stepVehicle.)

import { clamp, smoothstep } from '../core/math';
import type { VehicleSpec } from './specs';

/** A kind's handling with what its spec leaves out worked out (see HandlingSpec). */
export interface Handling {
  slip: number;
  tail: number;
  power: number;
  wheel: number;
}

const known = new WeakMap<VehicleSpec, Handling>();

export function handlingOf(s: VehicleSpec): Handling {
  let h = known.get(s);
  if (!h) {
    const own = s.handling ?? {};
    h = {
      slip: own.slip ?? clamp(0.115 + (s.mass - 1400) / 1e5 - (s.grip - 21) * 0.003, 0.085, 0.18),
      tail: own.tail ?? 1,
      power: own.power ?? clamp((s.accel - 3) / 40, 0.06, 0.25),
      wheel: own.wheel ?? clamp((1400 / s.mass) ** 0.3, 0.8, 1.1),
    };
    known.set(s, h);
  }
  return h;
}

/** Both axles together at their best, over the spec's grip. */
const GRIP = 1.1;
/** How much of the power's toll on the rear tyres (HandlingSpec.power) is there before the tail is out: the rest comes in with the slide, which the throttle so holds. */
const POWER_GRIPPING = 0.35;
/** The speed (m/s) from which the tyres' slip steers the car, in full from TYRES_FULL; below, it follows its front wheels. */
const TYRES_FROM = 5;
const TYRES_FULL = 10;
/** What is left of an axle's pull sliding far past its peak, front and rear, and how many peaks past it takes to get there half way. */
const FRONT_TAIL = 0.93;
const REAR_TAIL = 0.82;
const TAIL_SPAN = 1.5;
/** The rear tyres' share of their sideways pull with the handbrake locking them. */
const LOCKED = 0.34;
/** The front wheels never turn further than their best slip angle times this over the angle the corner needs. */
const LOCK_PAST = 1.3;
/**
 * In a slide the front wheels swing towards the way the car is going of themselves, as a real car's do with the wheel let go:
 * from CASTER_FROM rad of slide, in full from CASTER_FULL, by CASTER of it, and by CASTER_FAR from CASTER_WIDE. So the keys
 * steer from the line of travel: the one into the turn holds the slide, none lets it run out, the other one catches it.
 */
const CASTER_FROM = 0.1;
const CASTER_FULL = 0.3;
const CASTER_WIDE = 0.75;
const CASTER = 0.82;
const CASTER_FAR = 1.06;
/** A key held into the slide lets go between these angles (rad) without the handbrake: a slide held too long does not go round. */
const INTO_FROM = 0.5;
const INTO_GONE = 0.85;
/** ... taken this many seconds ahead. */
const INTO_LEAD = 0.14;
/** The share of the power's toll that goes as the slide gets as wide as that. */
const OUT_EASE = 0.75;
/** The share of the turned front wheels' pull that holds the car back. */
const SCRUB = 0.5;
/** The share of the engine's pull the spinning rear wheels lose in a slide. */
const SPUN = 0.4;
/** The air and the springs take this much of a turn's rate off in a second. */
const YAW_DRAG = 0.5;
/**
 * ... and this much more of one that carries a slide on from WIDE_FROM to WIDE_FULL (rad), in full from WIDE_FAST (m/s) and
 * none under WIDE_SLOW: the handbrake held too long at speed swings the car round less and less, and the other key still
 * catches it, while a slow car spins right round on it.
 */
const WIDE_DRAG = 9;
const WIDE_SLOW = 10;
const WIDE_FAST = 22;
const WIDE_FROM = 0.5;
const WIDE_FULL = 1;

/** The pull of an axle at `s` times its best slip angle, 0..1, with `tail` of it left far past. */
function pull(s: number, tail: number): number {
  if (s < 1) return s * (1.5 - 0.5 * s * s);
  const k = (s - 1) / TAIL_SPAN;
  return tail + (1 - tail) / (1 + k * k);
}

/** What stepTyres works out: how much of it counts (0: nothing), the change of the turn's rate and of the two speeds in a second, and how far past its best the worse axle slips (1 at its best). */
export const tyres = { share: 0, yaw: 0, left: 0, forward: 0, slip: 0 };

export interface TyreInput {
  /** Forward speed, speed to the left, and turn rate (positive to the left). */
  forward: number;
  left: number;
  yaw: number;
  /** The front wheels' angle the steering asks for (rad, positive to the left). */
  steer: number;
  /** Sideways grip (m/s^2) of both axles together. */
  grip: number;
  throttle: number;
  brake: number;
  handbrake: boolean;
}

export function stepTyres(s: VehicleSpec, i: TyreInput): typeof tyres {
  const out = tyres;
  const speed = Math.sqrt(i.forward * i.forward + i.left * i.left);
  // (Backwards it follows its wheels again: a car spun right round rolls back on its tyres.)
  out.share = smoothstep(TYRES_FROM, TYRES_FULL, speed) * (1 - smoothstep(0.3, 0.8, speed > 0.1 ? -i.forward / speed : 0));
  out.yaw = out.left = out.forward = out.slip = 0;
  if (out.share <= 0) return out;
  const h = handlingOf(s);
  const ahead = Math.max(Math.abs(i.forward), 3);
  const arm = s.length * 0.3;
  const slide = Math.atan2(i.left, ahead);
  const wide = Math.abs(slide);
  const sliding = smoothstep(CASTER_FROM, CASTER_FULL, wide);
  // No more lock than the corner and the tyres can use.
  const most = (2 * arm * i.grip) / Math.max(speed * speed, 25) + h.slip * LOCK_PAST;
  let steer = clamp(i.steer, -most, most);
  if (!i.handbrake && steer * slide < 0) steer *= 1 - clamp((Math.abs(slide - INTO_LEAD * i.yaw) - INTO_FROM) / (INTO_GONE - INTO_FROM), 0, 1);
  steer += slide * (CASTER + (CASTER_FAR - CASTER) * smoothstep(CASTER_FULL, CASTER_WIDE, wide)) * sliding;
  steer = clamp(steer, -s.steer, s.steer);

  const front = Math.atan2(i.left + arm * i.yaw, ahead) - steer;
  const rear = Math.atan2(i.left - arm * i.yaw, ahead);
  // Under power the weight goes back, under the brakes forward; the engine's pull comes out of the rear tyres' grip.
  const engine = i.throttle * Math.max(0, 1 - (i.forward / s.maxSpeed) ** 2);
  const sf = Math.abs(front) / h.slip;
  const sr = Math.abs(rear) / h.slip;
  const grip = 0.5 * GRIP * i.grip;
  // (Far out the wheels throw the car less sideways than along: the power holds a slide but does not send it round.)
  const toll = h.power * engine * (POWER_GRIPPING + (1 - POWER_GRIPPING) * sliding) * (1 - OUT_EASE * smoothstep(INTO_FROM, INTO_GONE, wide));
  const gf = grip * (1 - 0.05 * engine + 0.04 * i.brake) * pull(sf, FRONT_TAIL);
  const gr = grip * h.tail * (1 - toll - 0.12 * i.brake) * (i.handbrake ? LOCKED : 1) * pull(sr, REAR_TAIL);
  const ff = -Math.sign(front) * gf;
  const fr = -Math.sign(rear) * gr;
  const spin = (s.length * s.length + s.width * s.width) / 12;
  out.yaw = (arm * (ff * Math.cos(steer) - fr)) / spin - (YAW_DRAG + (i.yaw * slide < 0 ? WIDE_DRAG * smoothstep(WIDE_FROM, WIDE_FULL, wide) * smoothstep(WIDE_SLOW, WIDE_FAST, speed) : 0)) * i.yaw;
  out.left = ff * Math.cos(steer) + fr;
  out.forward = -ff * Math.sin(steer) * SCRUB * Math.sign(i.forward) - (i.forward > 0 ? s.accel * engine * SPUN * sliding : 0);
  out.slip = Math.max(sf, sr);
  return out;
}
