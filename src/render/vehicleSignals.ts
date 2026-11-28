// Turn signals and hazard lamps, worked out each frame from what every client knows of a vehicle, so the simulation and
// the network carry nothing new:
//
// - A car with a driver AI (traffic, police, the host's own cars) signals the turn its planned route takes at the next
//   junction, from SIGNAL_AHEAD before it until it is through.
// - A car without one (the player's, and every car on a multiplayer client, whose mirrored vehicles have no AI) signals
//   from its steering: held to one side at a junction's pace, or a lane change at speed (the heading drawn away from the
//   one it held and swinging back to it: a steady bend is no lane change), and cancels once it runs straight again. Its signal so starts as the turn does, where the host's starts
//   before it.
// - A car standing with nobody at the wheel that was out driving (an angry driver got out, a car whose driver was pulled
//   out or killed), and a car standing while someone gets in or out of it (a taxi taking or dropping a fare), shows
//   hazards. Parked cars and the player's own left cars do not.

import { wrapAngle } from '../core/math';
import type { Vehicle } from '../sim/entities';

/** How far before a planned turn a driver starts signalling (m), and how many seconds of driving at least. */
const SIGNAL_AHEAD = 30;
const SIGNAL_SECONDS = 3;
/** Steering held past this share of full lock, below this speed (m/s) for this long (s): a turn. */
const STEER_TURN = 0.3;
const STEER_SPEED = 12;
const STEER_HOLD = 0.25;
/** Lane change: the heading this far (rad) from the one held over the last LANE_TAU seconds, above LANE_SPEED m/s. */
const LANE_DRIFT = 0.06;
const LANE_TAU = 2;
const LANE_SPEED = 6;
/** ...counted once the yaw has turned back against the drift faster than this (rad/s): the car pulling straight again. */
const LANE_YAW = 0.03;
/** A signal from the steering cancels after running this straight for this long (s). */
const CANCEL_STEER = 0.1;
const CANCEL_DRIFT = 0.025;
const CANCEL_HOLD = 0.8;
/** Below this speed (m/s) a car counts as standing. */
const STANDING = 0.5;
/** Hazards after someone got in or out of a standing car (s). */
const DOOR_HAZARD = 4;
/** Flashes a second, and the share of each flash the lamp is lit. */
export const FLASH_HZ = 1.5;
const FLASH_DUTY = 0.55;

/** What the planned route of a driver AI looks like from here: its path's pieces and how far along the first it is. */
interface PlannedPath {
  readonly segs: ReadonlyArray<{ readonly length: number; readonly turn: { readonly kind: 'straight' | 'left' | 'right' } | null }>;
  readonly s: number;
}

/**
 * The turn a driver AI will take next, -1 left, 1 right or 0 (none within reach, or straight on). It reads the AI's
 * path (DriverAI.segs and .s, which it keeps to itself: read here, never changed).
 */
export function plannedTurn(v: Vehicle): -1 | 0 | 1 {
  const plan = v.ai as unknown as PlannedPath | null;
  if (!plan || !Array.isArray(plan.segs)) return 0;
  const reach = Math.max(SIGNAL_AHEAD, Math.abs(v.forwardSpeed) * SIGNAL_SECONDS);
  let d = -plan.s;
  for (const seg of plan.segs) {
    if (d > reach) break;
    if (seg.turn) return seg.turn.kind === 'left' ? -1 : seg.turn.kind === 'right' ? 1 : 0;
    d += seg.length;
  }
  return 0;
}

/** One vehicle's signals: its memory of the frames before (what it steered, held and who was aboard). */
export class TurnSignals {
  /** -1 signalling left, 1 right, 0 neither. */
  side: -1 | 0 | 1 = 0;
  hazard = false;
  /** When the running signal or hazards began (the flashes count from it, so the first one comes at once). */
  private since = 0;
  private steerHeld = 0;
  private straight = 0;
  /** The heading held lately (a low pass of it), NaN until the first update. */
  private held = NaN;
  private aboard = -1;
  private doorUntil = -Infinity;

  reset(): void {
    this.side = 0;
    this.hazard = false;
    this.steerHeld = 0;
    this.straight = 0;
    this.held = NaN;
    this.aboard = -1;
    this.doorUntil = -Infinity;
  }

  /** Works the signals out for this frame (`time` s on the renderer's clock). */
  update(v: Vehicle, dt: number, time: number): void {
    const was = this.hazard ? 2 : this.side;
    const speed = Math.abs(v.forwardSpeed);
    const standing = speed < STANDING;
    // Someone in or out of a standing car with a driver.
    let aboard = 0;
    for (const p of v.passengers) if (p) aboard++;
    if (this.aboard >= 0 && aboard !== this.aboard && standing && v.driver) this.doorUntil = time + DOOR_HAZARD;
    this.aboard = aboard;
    if (!standing) this.doorUntil = -Infinity;
    const abandoned = !v.driver && standing && v.owner === 'traffic' && !v.usedByPlayer;
    this.hazard = !v.destroyed && (abandoned || (standing && time < this.doorUntil));
    // The heading held lately.
    if (Number.isNaN(this.held)) this.held = v.heading;
    const drift = wrapAngle(v.heading - this.held);
    this.held = wrapAngle(this.held + drift * Math.min(1, dt / LANE_TAU));
    if (this.hazard || !v.driver || v.destroyed) {
      this.side = 0;
    } else if (v.ai) {
      this.side = plannedTurn(v);
    } else {
      // From the steering (+1 is right) and from a lane change (a heading drawn to the left is a positive drift).
      this.steerHeld = Math.abs(v.steer) > STEER_TURN && speed < STEER_SPEED ? this.steerHeld + dt : 0;
      // (A lane change only once the car swings back towards its old heading, the yaw against the drift: through a
      // steady bend the heading stays drawn from the held one by about twice the yaw rate, and that signalled on 94 % of
      // a 150 m bend taken at 15 m/s.)
      const back = v.angVel * drift < 0 && Math.abs(v.angVel) > LANE_YAW;
      const lane = speed > LANE_SPEED && Math.abs(drift) > LANE_DRIFT && back ? (drift > 0 ? -1 : 1) : 0;
      if (this.steerHeld > STEER_HOLD) this.side = v.steer > 0 ? 1 : -1;
      else if (lane !== 0 && this.side === 0) this.side = lane;
      this.straight = Math.abs(v.steer) < CANCEL_STEER && Math.abs(drift) < CANCEL_DRIFT ? this.straight + dt : 0;
      if (this.straight > CANCEL_HOLD) this.side = 0;
    }
    const now = this.hazard ? 2 : this.side;
    if (now !== was) this.since = time;
  }

  /** Whether the left (-1) or right (1) indicators are lit at `time` (in a flash). */
  lit(side: -1 | 1, time: number): boolean {
    if (!this.hazard && this.side !== side) return false;
    return ((time - this.since) * FLASH_HZ) % 1 < FLASH_DUTY;
  }
}
