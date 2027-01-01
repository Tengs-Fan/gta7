// The drawn body on its springs under what the car does: it squats as it pulls away, dives under the brakes, rolls out of a
// turn and is thrown by a blow, and every one of them swings past and settles, slowly on a bus, tautly on a sports car.
// Presentation only, like suspension.ts, which adds the ground under the wheels.

import { clamp } from '../core/math';
import type { Vehicle } from '../sim/entities';

/** Lean (rad) the springs give for 1 m/s^2 along the car and across it, for gains of 1 (VehicleSpec.pitchGain, rollGain). */
const PITCH_PER = 0.0034;
const ROLL_PER = 0.0049;
/** A sedan's springs: how fast they swing (rad/s) and how soon they settle (1: no swing past). */
const SWING = 10.5;
const SETTLE = 0.34;
/** The body also rises (m, gains of 1) as it leans hard, so that an arch does not come down onto its tyre: that much more lean is there. */
const LIFT = 0.05;
/** A blow counts as this hard a push at the most (m/s^2), whatever the frame's length; a change of speed past BLOW (m/s in a frame) is a teleport. */
const PUSH_MAX = 260;
const BLOW = 60;

/** What holds a body's lean in: its furthest axle and half track (m), how far it may come down onto a tyre (m), and how far its ends may (rad). */
export interface LeanLimits {
  readonly axle: number;
  readonly track: number;
  readonly room: number;
  readonly nose: number;
}

export class BodyLean {
  /** About x (positive dips the nose) and about z (positive lifts the left), and up (m). */
  x = 0;
  z = 0;
  lift = 0;
  private velX = 0;
  private velZ = 0;
  private forward = 0;
  private left = 0;
  private known = false;

  reset(v: Vehicle): void {
    this.x = this.z = this.lift = this.velX = this.velZ = 0;
    this.forward = v.forwardSpeed;
    this.known = false;
  }

  update(v: Vehicle, dt: number, room: LeanLimits): void {
    const s = v.spec;
    const left = v.vel.x * Math.cos(v.heading) - v.vel.z * Math.sin(v.heading);
    const dF = v.forwardSpeed - this.forward;
    const dL = this.known ? left - this.left : 0;
    this.forward = v.forwardSpeed;
    this.left = left;
    this.known = true;
    if (!(dt > 0)) return;
    let along = 0;
    let across = 0;
    if (!v.airborne && !v.inWater && Math.abs(dF) < BLOW && Math.abs(dL) < BLOW) {
      along = clamp(dF / dt - v.angVel * left, -PUSH_MAX, PUSH_MAX);
      across = clamp(dL / dt + v.angVel * v.forwardSpeed, -PUSH_MAX, PUSH_MAX);
    }
    // Dives under the brakes, squats under power; rolls away from the centre of the turn.
    const pitch = -along * PITCH_PER * s.pitchGain;
    const roll = across * ROLL_PER * s.rollGain ** 0.8;
    const w = clamp((SWING * (1400 / s.mass) ** 0.2) / Math.max(0.2, s.rollGain) ** 0.35, 5.5, 14);
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-6));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.velX += (w * w * (pitch - this.x) - 2 * SETTLE * w * this.velX) * h;
      this.velZ += (w * w * (roll - this.z) - 2 * SETTLE * w * this.velZ) * h;
      this.x += this.velX * h;
      this.z += this.velZ * h;
      this.stop(room, LIFT * Math.max(s.pitchGain, s.rollGain));
    }
  }

  /** The bump stops: no corner comes down further than its room and the lift, and no end onto the road. */
  private stop(room: LeanLimits, lift: number): void {
    const drop = room.axle * Math.abs(this.x) + room.track * Math.abs(this.z);
    const most = room.room + lift;
    if (drop > most) {
      const k = most / drop;
      this.x *= k;
      this.z *= k;
      if (this.velX * this.x > 0) this.velX = 0;
      if (this.velZ * this.z > 0) this.velZ = 0;
    }
    this.lift = clamp(drop - room.room, 0, lift);
    const nose = room.nose + this.lift / Math.max(1, room.axle);
    if (Math.abs(this.x) > nose) {
      this.x = clamp(this.x, -nose, nose);
      if (this.velX * this.x > 0) this.velX = 0;
    }
  }
}
