// The drawn body's and wheels' response to the ground under them, on top of what the sim already draws (its pitch along a
// slope) and the lean of bodyLean.ts: each wheel climbs the kerb it meets and drops off it, the body follows on its springs,
// rolls with one side up and is squashed by a landing, springing back with a little overshoot, and unpaved ground shakes it.
// Presentation only: it reads the ground and the sim's vehicle and never writes to either.

import { clamp } from '../core/math';
import type { Vehicle } from '../sim/entities';

/** Spring stiffness (natural frequency, rad/s) and damping ratio of the drawn body, turning and up and down. */
const OMEGA = 13;
const ZETA = 0.5;
const HEAVE_OMEGA = 11.5;
const HEAVE_ZETA = 0.4;
/** Angular speed (rad/s) a sudden rise under one axle or one side gives the body, per radian of the step it makes. */
const KICK = 6;
/** Largest drawn suspension angle (rad): a car across Hillcrest Green's slope rolls with it (20%, about 0.2 rad). */
const MAX_ANGLE = 0.2;
/** Steps bigger than this (m) between frames are a teleport, a flight landing or a deck edge: no kick. */
const MAX_STEP = 0.4;
/** The furthest the body goes down and up on its springs (m), and how far its wheels hang in the air. */
const SQUASH = 0.1;
const RISE = 0.08;
const DROOP = 0.07;
/** The furthest a wheel is drawn off the plane the car stands on (m). */
const TRAVEL = 0.2;
/** A wheel rolls up or down a step over this length (m), and no slower than this (1/s). */
const TYRE_ROLL = 0.3;
const TYRE_RATE = 14;

export interface GroundSampler {
  groundHeight(x: number, z: number): number;
  /** How uneven the ground is there (m, up and down); 0 on paving. */
  rough?(x: number, z: number, y: number): number;
}

/** Wheel contact points, as shares of the half length (axles) and half width (track). */
const AXLE = 0.72;
const TRACK = 0.82;

/** Uneven ground at (x, z), about -1..1: swells longer than a car, which rock it at speed, and stones and ruts under each wheel. */
function ruts(x: number, z: number): number {
  return 0.6 * Math.sin(x * 0.83 + 1.7 * Math.sin(z * 0.31)) * Math.sin(z * 0.91 + 1.3 * Math.sin(x * 0.37)) + 0.3 * Math.sin(x * 2.1 + 1.1 * Math.sin(z * 1.7)) + 0.2 * Math.sin(x * 5.3 + z * 4.1);
}

export class Suspension {
  /** Rotation to add to the drawn body: about x (positive dips the nose, as VehicleView's) and about z (positive lifts the left). */
  rotX = 0;
  rotZ = 0;
  /** How far the body stands over its place on level springs (m), and each wheel over the plane the sim draws the car on: front left, front right, rear left, rear right. */
  heave = 0;
  readonly wheels: [number, number, number, number] = [0, 0, 0, 0];
  private velX = 0;
  private velZ = 0;
  private lastPitch = NaN;
  private lastRoll = NaN;
  /** The body's height and climb, and the ground's under it, in the world. */
  private y = NaN;
  private velY = 0;
  private lastGround = NaN;
  private readonly tyre: [number, number, number, number] = [NaN, NaN, NaN, NaN];

  constructor(private readonly ground: GroundSampler) {}

  reset(): void {
    this.rotX = this.rotZ = this.velX = this.velZ = 0;
    this.lastPitch = this.lastRoll = NaN;
    this.heave = this.velY = 0;
    this.y = this.lastGround = NaN;
    this.wheels.fill(0);
    this.tyre.fill(NaN);
  }

  update(v: Vehicle, dt: number): this {
    if (!(dt > 0)) return this;
    let pitchT = 0;
    let rollT = 0;
    let under = v.pos.y;
    const grounded = !v.airborne && !v.inWater && !v.flipped && !v.destroyed;
    if (grounded) {
      const fx = Math.sin(v.heading);
      const fz = Math.cos(v.heading);
      const lx = Math.cos(v.heading);
      const lz = -Math.sin(v.heading);
      const a = v.halfL * AXLE;
      const b = v.halfW * TRACK;
      const g = this.ground;
      const rough = v.speed > 1 && g.rough ? g.rough(v.pos.x, v.pos.z, v.pos.y) : 0;
      const roll1 = 1 - Math.exp(-dt * Math.max(TYRE_RATE, v.speed / TYRE_ROLL));
      const slope = Math.sin(v.pitch);
      const h = (i: number, u: number, w: number) => {
        const x = v.pos.x + fx * u + lx * w;
        const z = v.pos.z + fz * u + lz * w;
        let y = g.groundHeight(x, z);
        // (Under a roof or a deck it stands on, or beside a drop: the wheel stays with the car.)
        if (Math.abs(y - v.pos.y - slope * u) > MAX_STEP) y = v.pos.y + slope * u;
        if (rough > 0) y += rough * ruts(x, z);
        const was = this.tyre[i]!;
        this.tyre[i] = Math.abs(was - y) < MAX_STEP ? was + (y - was) * roll1 : y;
        this.wheels[i] = clamp(this.tyre[i]! - v.pos.y - slope * u, -TRAVEL, TRAVEL);
        return y;
      };
      const fl = h(0, a, b);
      const fr = h(1, a, -b);
      const rl = h(2, -a, b);
      const rr = h(3, -a, -b);
      under = (fl + fr + rl + rr) / 4;
      // Nose up for front wheels higher than the rear, less the slope the sim already pitches the car by.
      const pitch = Math.atan2((fl + fr - rl - rr) / 2, 2 * a);
      const roll = Math.atan2((fl + rl - fr - rr) / 2, 2 * b);
      if (Number.isFinite(this.lastPitch)) {
        const dp = pitch - this.lastPitch;
        const dr = roll - this.lastRoll;
        if (Math.abs(dp) * 2 * a < MAX_STEP) this.velX -= dp * KICK;
        if (Math.abs(dr) * 2 * b < MAX_STEP) this.velZ += dr * KICK;
      }
      this.lastPitch = pitch;
      this.lastRoll = roll;
      pitchT = -(pitch - v.pitch);
      rollT = roll;
    } else {
      this.lastPitch = this.lastRoll = NaN;
      this.tyre.fill(NaN);
      const hang = v.airborne && !v.flipped && !v.destroyed ? -DROOP : 0;
      const k = 1 - Math.exp(-12 * dt);
      for (let i = 0; i < 4; i++) this.wheels[i]! += (hang - this.wheels[i]!) * k;
    }
    const climb = Number.isFinite(this.lastGround) ? (under - this.lastGround) / dt : 0;
    const jumped = !Number.isFinite(this.y) || Math.abs(under - this.lastGround) > MAX_STEP;
    this.lastGround = under;
    if (!grounded || jumped) {
      // In the air it goes with the car: the speed it comes down at is what squashes it on landing.
      this.y = v.pos.y + this.heave * Math.exp(-6 * dt);
      this.velY = v.airborne ? v.vy : 0;
      if (jumped && !v.airborne) this.y = under;
    }
    // Semi-implicit spring steps, sub-stepped so a long frame cannot blow it up.
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-6));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.velX += (OMEGA * OMEGA * (pitchT - this.rotX) - 2 * ZETA * OMEGA * this.velX) * h;
      this.velZ += (OMEGA * OMEGA * (rollT - this.rotZ) - 2 * ZETA * OMEGA * this.velZ) * h;
      this.rotX += this.velX * h;
      this.rotZ += this.velZ * h;
      if (!grounded || jumped) continue;
      this.velY += (HEAVE_OMEGA * HEAVE_OMEGA * (under - this.y) + 2 * HEAVE_ZETA * HEAVE_OMEGA * (climb - this.velY)) * h;
      this.y += this.velY * h;
      // Down on its bump stops, and up to the end of its springs.
      if (this.y < under - SQUASH) {
        this.y = under - SQUASH;
        this.velY = Math.max(this.velY, climb);
      } else if (this.y > under + RISE) {
        this.y = under + RISE;
        this.velY = Math.min(this.velY, climb);
      }
    }
    this.rotX = clamp(this.rotX, -MAX_ANGLE, MAX_ANGLE);
    this.rotZ = clamp(this.rotZ, -MAX_ANGLE, MAX_ANGLE);
    this.heave = clamp(this.y - v.pos.y, -SQUASH - MAX_STEP, RISE + MAX_STEP);
    return this;
  }
}
