// Each point is a direction in the swimmer's frame (out, towards the head, towards the chest).
// Follow directions instead of positions so neither arm can stretch, even when the elbow leads the hand over the water.
import { CatmullRomCurve3, Vector3 } from 'three';
import { clamp } from '../../core/math';
import { CLIFF_DIVE, diveHeight } from '../../sim/characterPhysics';
import type { Character } from '../../sim/entities';
import { GRAVITY, SWIM_DEPTH, WATER_Y } from '../../world/constants';
import type { Ground } from '../gait';

/** Seconds left in a high jump over deep water. Check the predicted landing, so
 * a leap off a ridge over a dry slope keeps the normal airborne pose. */
export function diveTime(c: Character, ground: Ground | null): number {
  if (!ground || !c.isPlayer || c.onGround || c.state !== 'normal' || c.inventory.current !== 'fists' || c.punchTimer > 0) return -1;
  const height = diveHeight(c);
  if (height <= CLIFF_DIVE.fall) return -1;
  const t = Math.max(0, (c.vel.y + Math.sqrt(2 * GRAVITY * height)) / GRAVITY);
  return ground(c.pos.x + t * c.vel.x, c.pos.z + t * c.vel.z) < WATER_Y - SWIM_DEPTH ? t : -1;
}

export const SWIM_STROKE = 0.55;
export const SWIM_TREAD = 1.6;

/** Seconds between hand entries, or between sculls. A gentler stroke at half speed. */
export function strokePeriod(speed: number): number {
  return speed > 0.3 ? SWIM_STROKE + 0.19 * clamp(1 - speed / 2.4, 0, 1) : SWIM_TREAD;
}

function path(...points: [number, number, number][]): CatmullRomCurve3 {
  return new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)), true, 'catmullrom');
}

// Entry, long reach, catch, high elbow pull, press back to the hip, exit, bent recovery, spear in.
const upper = path(
  [0.24, 0.97, -0.05], [0.13, 0.98, 0.06], [0.44, 0.86, 0.19], [0.78, 0.28, 0.54],
  [0.4, -0.74, 0.5], [0.28, -0.94, -0.16], [0.73, -0.37, -0.56], [0.69, 0.62, -0.39],
);
const lower = path(
  [-0.26, 0.9, 0.42], [-0.22, 0.95, 0.22], [-0.44, 0.38, 0.85], [-0.64, -0.14, 0.77],
  [-0.36, -0.68, 0.64], [-0.22, -0.93, 0.31], [0.25, -0.61, 0.75], [0.2, 0.52, 0.83],
);

/** The elbow hangs below the shoulder while sculling. As the body rolls forward, the arm opens into a crawl. */
export function strokeArm(cycle: number, crawl: number, side: number, arm: Vector3, forearm: Vector3): void {
  const t = (cycle + (side < 0 ? 0.5 : 0)) % 1;
  upper.getPoint(t, arm);
  lower.getPoint(t, forearm);
  const scull = Math.sin(4 * Math.PI * cycle + side * 0.18);
  const dip = Math.cos(4 * Math.PI * cycle + side * 0.18);
  arm.lerp(rest.set(0.73 + 0.15 * scull, -0.58 + 0.09 * dip, 0.22 - 0.25 * scull), 1 - crawl);
  forearm.lerp(rest.set(0.03 + 0.76 * scull, 0.52 + 0.14 * dip, 0.78 - 0.24 * scull), 1 - crawl);
  arm.x *= side;
  forearm.x *= side;
}
const rest = new Vector3();
