// What firing does to one's aim: each round throws the muzzle up, a little to this side and that, and the hands bring it back
// once the trigger is let go. Held down, an automatic climbs off its man unless it is pulled down or let go in bursts.
// The crosshair itself moves (CameraController adds `step` to its yaw and pitch), so what is hit is what is seen.

import type { WeaponId } from '../sim/specs';

/** Up and sideways per round (rad), and how long (s) the gun takes to come back once it is quiet. */
const KICK: Partial<Record<WeaponId, { up: number; side: number; back: number }>> = {
  pistol: { up: 0.014, side: 0.003, back: 0.16 },
  smg: { up: 0.0042, side: 0.0032, back: 0.14 },
  shotgun: { up: 0.042, side: 0.008, back: 0.32 },
  rifle: { up: 0.0075, side: 0.0036, back: 0.18 },
  sniper: { up: 0.03, side: 0.004, back: 0.4 },
  rocket: { up: 0.03, side: 0.01, back: 0.45 },
};
/** The climb goes on for so long (s) after a round, and no further than this (rad) in all. */
const RISE = 0.05;
const MOST = 0.085;
/** Shooting from the hip, low or from behind cover. */
const HIP = 1.25;
const LOW = 0.6;
/** Quiet for this long (s), it comes back. */
const QUIET = 0.14;

export class AimClimb {
  /** Still to come of the climb, and how far it has gone (rad). */
  private dueUp = 0;
  private dueSide = 0;
  private up = 0;
  private side = 0;
  private quiet = Infinity;
  private back = 0.2;
  private n = 0;
  readonly step = { yaw: 0, pitch: 0 };

  fired(weapon: WeaponId, zoomed: boolean, crouch: number): void {
    const k = KICK[weapon];
    if (!k) return;
    const hold = (zoomed ? 1 : HIP) * (1 - (1 - LOW) * crouch);
    this.n++;
    this.dueUp += Math.max(0, Math.min(k.up * hold, MOST - this.up - this.dueUp));
    // To and fro, never quite even: a pattern one learns to hold against.
    this.dueSide += k.side * hold * (Math.sin(this.n * 1.9) + 0.35);
    this.quiet = 0;
    this.back = k.back;
  }

  /** The player turned the view by so much himself: pulling down takes it off what is to come back. */
  looked(pitch: number): void {
    if (pitch < 0) this.up = Math.max(0, this.up + pitch);
  }

  update(dt: number): void {
    const s = this.step;
    const rise = Math.min(1, dt / RISE);
    s.pitch = this.dueUp * rise;
    s.yaw = this.dueSide * rise;
    this.dueUp -= s.pitch;
    this.dueSide -= s.yaw;
    this.up += s.pitch;
    this.side += s.yaw;
    this.quiet += dt;
    if (this.quiet > QUIET && (this.up > 1e-5 || Math.abs(this.side) > 1e-5)) {
      const f = 1 - Math.exp(-dt / this.back);
      s.pitch -= this.up * f;
      s.yaw -= this.side * f;
      this.up -= this.up * f;
      this.side -= this.side * f;
    }
  }

  reset(): void {
    this.dueUp = this.dueSide = this.up = this.side = 0;
    this.quiet = Infinity;
  }
}
