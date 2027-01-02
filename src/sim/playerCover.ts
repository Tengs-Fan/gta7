// The player in cover and his roll (with sim.streetCrime.gunfights). The cover key takes him to the nearest wall, crate or
// standing car he is up against; there he keeps low or has his back to it and moves along it. Aiming brings him up over it,
// or out past the end of it, and letting go takes him back; the trigger alone fires over it or round it without looking,
// wide. The key again, a run, a jump, or a step away from it lets go. A jump with the gun up is a roll, which throws off
// whoever had him in his sights (gunfight.ts).
//
// Everything there is to know is in the character's own plain fields, so a multiplayer client can replay it: which face he
// is on is looked up again every step.

import { moveAngleTowards, wrapAngle } from '../core/math';
import { LEAN_OFF, STAND_EYE, TALL, type Face } from './cover';
import { waistOf } from './carShape';
import type { Character } from './entities';
import type { PlayerInput } from './input';
import type { Sim } from './sim';
import { isGun } from './specs';

/** How far off (m) a piece of cover he can take is, and how fast he goes to it. */
export const COVER_REACH = 2.4;
const SNAP_SPEED = 6.4;
/** Along it, low and with his back to a wall (m/s), and the step out from it. */
const SHUFFLE = 2;
const SIDLE = 1.7;
const STEP = 3.6;
/** Nearer than this (m) to the end of it, he can lean out there. */
const END = 1.15;
/** How far (m) past the end he stands to fire round it, and how near to it he keeps in cover. */
const PAST = 0.5;
const INSIDE = 0.28;
/** Holding the stick away from it this long (s), he lets go of it. */
const AWAY = 0.22;
/** A roll: how long (s), how fast (m/s), and the wait until the next. */
export const ROLL_TIME = 0.74;
const ROLL_SPEED = 6.3;
const ROLL_AGAIN = 0.35;
/** Seconds the gun stays over the top after a shot fired blind. */
const BLIND_HOLD = 0.45;

export class PlayerCover {
  constructor(private readonly sim: Sim) {}

  /** The cover `c` could take from where he stands, going or looking (dx, dz). */
  offer(c: Character, dx: number, dz: number): Face | null {
    return c.state === 'normal' && c.onGround ? this.sim.cover.nearest(c.pos.x, c.pos.z, c.pos.y, COVER_REACH, dx, dz) : null;
  }

  leave(c: Character): void {
    c.cover = 0;
    c.coverSide = 0;
    c.blindTimer = 0;
    c.coverAway = 0;
  }

  /** Rolls, if he is rolling or has just asked for it: then nothing else moves him this step. (dx, dz) is where his stick points, `m` how far. */
  roll(c: Character, input: PlayerInput, dx: number, dz: number, m: number, dt: number): boolean {
    c.rollWait = Math.max(0, c.rollWait - dt);
    if (c.rollTimer <= 0) {
      if (!this.sim.streetCrime.gunfights || !input.jump || !input.aim || m < 0.3 || c.rollWait > 0 || !c.onGround || c.state !== 'normal') return false;
      this.leave(c);
      c.rollTimer = ROLL_TIME;
      c.rollYaw = Math.atan2(dx, dz);
      c.fireQueued = 0;
    }
    if (c.state !== 'normal') {
      c.rollTimer = 0;
      return false;
    }
    c.rollTimer = Math.max(0, c.rollTimer - dt);
    if (c.rollTimer === 0) c.rollWait = ROLL_AGAIN;
    c.aiming = false;
    c.aimZoom = false;
    c.crouching = c.rollTimer > 0.16;
    c.moveX = Math.sin(c.rollYaw);
    c.moveZ = Math.cos(c.rollYaw);
    // He dives into it and comes up out of it slower.
    c.moveSpeed = ROLL_SPEED * (c.rollTimer > 0.2 ? 1 : 0.55);
    c.heading = moveAngleTowards(c.heading, c.rollYaw, 22 * dt);
    return true;
  }

  /**
   * In cover, or taking it: moves him and sets his pose, and returns true; false when he is not in cover (any more).
   * (dx, dz) is where his stick points, `m` how far.
   */
  update(c: Character, input: PlayerInput, dx: number, dz: number, m: number, dt: number): boolean {
    const { sim } = this;
    if (!c.cover) {
      if (!input.cover || !sim.streetCrime.gunfights) return false;
      const fx = m > 0.05 ? dx : Math.sin(input.cameraYaw);
      const fz = m > 0.05 ? dz : Math.cos(input.cameraYaw);
      const f = this.offer(c, fx, fz);
      if (!f) return false;
      c.cover = this.low(f) ? 1 : 2;
      c.coverYaw = Math.atan2(f.nx, f.nz);
      c.coverSide = 0;
      c.coverAway = 0;
      input = { ...input, cover: false };
    }
    const nx = Math.sin(c.coverYaw);
    const nz = Math.cos(c.coverYaw);
    const out = dx * nx + dz * nz;
    c.coverAway = m > 0.5 && out > 0.75 ? c.coverAway + dt : 0;
    const f = this.faceOf(c);
    const aimOut = input.aim && input.aimDir.x * nx + input.aimDir.z * nz > 0.45;
    if (!f || input.cover || input.jump || (input.sprint && m > 0.3) || c.coverAway > AWAY || aimOut || !c.onGround || c.state !== 'normal' || c.punchTimer > 0) {
      this.leave(c);
      return false;
    }
    const low = this.low(f);
    c.cover = low ? 1 : 2;
    c.coverYaw = Math.atan2(f.nx, f.nz);
    // Where he is along it, his left positive, and where the ends are.
    const hx = f.x - f.tx * f.s;
    const hz = f.z - f.tz * f.s;
    const s = (c.pos.x - hx) * f.tx + (c.pos.z - hz) * f.tz;
    const reach = f.half - Math.min(INSIDE, f.half * 0.5);
    const along = dx * f.tx + dz * f.tz;
    const side = Math.abs(along) * m > 0.25 ? (Math.sign(along) as 1 | -1) : 0;
    const gun = isGun(c.inventory.current);
    const aim = input.aim;
    c.aimZoom = aim;
    let speed = low ? SHUFFLE : SIDLE;
    let target = s;
    let up = false;
    if (aim) {
      // Up over it where that gives him a clear shot, else out past the nearer end of it.
      const end: 1 | -1 = s >= 0 ? 1 : -1;
      const nearEnd = f.half - Math.abs(s) < END;
      if (low && this.clearOver(c, f, input)) up = true;
      else if (nearEnd && !this.goesOn(f, hx, hz, end)) {
        target = (f.half + PAST) * end;
        c.coverSide = end;
        up = true;
      } else if (!low) {
        // In the middle of a wall there is nothing to lean out of.
        this.leave(c);
        return false;
      } else up = true;
      speed = STEP;
    } else {
      if (side) {
        c.coverSide = side;
        target = s + side * 0.6;
        // On along the next piece of the same wall, if there is one.
        if (Math.abs(target) > reach && !this.goesOn(f, hx, hz, side)) target = reach * side;
      } else if (Math.abs(s) > reach) target = this.goesOn(f, hx, hz, Math.sign(s) as 1 | -1) ? s : reach * Math.sign(s);
      if (Math.abs(s) > f.half) speed = STEP;
    }
    // Blind: the trigger without the sights.
    const blind = gun && !aim && (input.fire || input.firePressed || c.fireQueued > 0) && (low || (f.half - Math.abs(s) < END && !this.goesOn(f, hx, hz, s >= 0 ? 1 : -1)));
    if (blind) {
      c.blindTimer = BLIND_HOLD;
      // Round the end of a wall the gun has to be there.
      if (!low) {
        c.coverSide = s >= 0 ? 1 : -1;
        target = reach * c.coverSide;
      }
    }
    c.aiming = aim || c.blindTimer > 0;
    c.crouching = low && !up;
    // To his place: along it and up against it at once.
    const tx = hx + f.tx * target + f.nx * LEAN_OFF;
    const tz = hz + f.tz * target + f.nz * LEAN_OFF;
    const ex = tx - c.pos.x;
    const ez = tz - c.pos.z;
    const e = Math.hypot(ex, ez);
    const off = Math.abs((c.pos.x - hx) * f.nx + (c.pos.z - hz) * f.nz - LEAN_OFF);
    if (off > 0.25) speed = SNAP_SPEED;
    c.moveX = e > 1e-4 ? ex / e : 0;
    c.moveZ = e > 1e-4 ? ez / e : 0;
    c.moveSpeed = e > 0.02 ? Math.min(speed * (side && !aim ? m : 1), e * 12) : 0;
    // Turned to his aim when he shows himself; low he looks over it or along it, against a wall his back is to it.
    const yaw = Math.atan2(input.aimDir.x, input.aimDir.z);
    const face = aim ? yaw : low ? (side ? Math.atan2(f.tx * side, f.tz * side) : c.coverSide ? c.coverYaw + Math.PI - c.coverSide * 1.1 : c.coverYaw + Math.PI) : c.coverYaw + c.coverSide * 0.45;
    c.heading = moveAngleTowards(c.heading, wrapAngle(face), (aim ? 16 : 10) * dt);
    return true;
  }

  private low(f: Face): boolean {
    return f.top < TALL || (!!f.vehicle && waistOf(f.vehicle) < TALL && f.top < TALL + 0.2);
  }

  /** The face he is on, looked up afresh: the nearest one that looks the way his did. */
  private faceOf(c: Character): Face | null {
    const nx = Math.sin(c.coverYaw);
    const nz = Math.cos(c.coverYaw);
    const f = this.sim.cover.nearest(c.pos.x, c.pos.z, c.pos.y, COVER_REACH + 0.2, -nx * 3, -nz * 3);
    return f && f.nx * nx + f.nz * nz > 0.8 ? f : null;
  }

  /** Whether the face goes on past its end on that side: another just like it stands flush against it there. */
  private goesOn(f: Face, hx: number, hz: number, side: 1 | -1): boolean {
    const k = (f.half + 0.5) * side;
    const g = this.sim.cover.nearest(hx + f.tx * k + f.nx * LEAN_OFF, hz + f.tz * k + f.nz * LEAN_OFF, this.ground(f), 0.7, -f.nx * 3, -f.nz * 3);
    return !!g && g.nx * f.nx + g.nz * f.nz > 0.95 && Math.abs(g.s) < g.half - 0.05 && Math.abs(g.top - f.top) < 0.6;
  }

  private ground(f: Face): number {
    return this.sim.world.groundHeight(f.x + f.nx * 0.5, f.z + f.nz * 0.5);
  }

  /** Whether he could fire over it from where he is: nothing of it in the way for the first metres of his aim. */
  private clearOver(c: Character, f: Face, input: PlayerInput): boolean {
    const y = c.pos.y + STAND_EYE;
    const l = Math.hypot(input.aimDir.x, input.aimDir.z) || 1;
    const k = 2.2;
    const slope = Math.max(-0.12, input.aimDir.y / l);
    return f.top < 1.38 || !this.sim.cover.blocked(c.pos.x, y, c.pos.z, c.pos.x + (input.aimDir.x / l) * k, y + slope * k, c.pos.z + (input.aimDir.z / l) * k);
  }
}
