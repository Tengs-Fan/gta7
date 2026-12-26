// Kai can touch the switch or the lanyard from a range of positions. Lean
// into a reachable handle, acknowledge a more distant one with an open hand.
// Only the pose changes. Walking, firing and boarding still win immediately.
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, smoothstep, wrapAngle } from '../../core/math';
import type { Character } from '../../sim/entities';
import { bellSwing } from '../../sim/lastSailing';
import { rescueOf } from '../../sim/missions/fourOClock';
import type { ViewState } from '../../sim/viewState';
import { GENERATOR } from '../../world/country/passWatch';
import { FERRY_BELL } from '../../world/country/southCove';
import { ARM, BELL_PIN, KNOT_STEP, LANYARD, leverAngle } from '../country/handlePoints';
import type { Act, Body } from './body';
import { gripAt, HAND } from './hands';
import { ARMS, UP } from './rig';

const DURATION = 0.65;
const ZERO = new Vector3();
const AHEAD = new Vector3(0, 0, 1);
const OVER = new Vector3(0, -0.39, 0.92).normalize();
// Thumb up around the vertical lanyard, across a horizontal switch bar.
const KNOT = ([0, 1] as const).map(side => gripAt(side, ZERO, AHEAD, new Vector3(0, 1, 0), HAND.grip));
const BAR = ([0, 1] as const).map(side => gripAt(side, ZERO, OVER, new Vector3(side ? 1 : -1, 0, 0), HAND.grip));

export class HandleMotion {
  readonly target = new Vector3();
  readonly pole = new Vector3();
  side: 0 | 1 = 1;
  weight = 0;
  private readonly frame = new Matrix4();
  private readonly wrist = new Vector3();
  private readonly look = new Vector3();
  private readonly turn = new Quaternion();
  private readonly angles = new Euler(0, 0, 0, 'YXZ');
  private elapsed = DURATION;
  private pickedAt = DURATION;
  private bell = false;
  private closing = false;
  private lean = 0;
  private yaw = 0;
  private distance = 0;

  sync(sim: ViewState): void {
    const cut = rescueOf(sim.missions.active)?.cutAt;
    const t = cut === undefined ? sim.interactions.lastSailing : sim.time - cut;
    if (t === undefined || t >= DURATION) {
      this.elapsed = this.pickedAt = DURATION;
      return;
    }
    if (cut === undefined) this.lanyard(t);
    else this.lever(t, sim.world.groundHeight(GENERATOR.x, GENERATOR.z));
  }

  lever(t: number, base: number): void {
    this.bell = false;
    this.elapsed = t;
    const angle = leverAngle(t);
    this.target.set(GENERATOR.x - ARM.x, base + ARM.y + ARM.length * Math.sin(angle),
      GENERATOR.z - ARM.z - ARM.length * Math.cos(angle));
    this.frame.identity();
  }

  lanyard(t: number): void {
    this.bell = true;
    this.elapsed = t;
    // Release on the first peak. The wrist must not follow the backswing.
    const angle = bellSwing(Math.min(t, 0.235));
    this.frame.makeRotationX(angle);
    this.target.set(LANYARD[0], LANYARD[1] - 2 * KNOT_STEP, LANYARD[2]).applyMatrix4(this.frame);
    this.target.x += FERRY_BELL.x;
    this.target.y += FERRY_BELL.y + BELL_PIN;
    this.target.z += FERRY_BELL.z;
  }

  /** Choose the nearer arm, leaving a lowered sidearm alone. */
  begin(c: Character, leftOnly = false): boolean {
    const t = this.elapsed;
    if (t >= DURATION || c.state !== 'normal' || !c.onGround || c.sit || c.hailTimer > 0 || c.staggerTimer > 0 || c.talk) return false;
    // Meet the nearer end of the bar from an angle, between the two rails
    // head on. Leave room on either end for the width of the hand.
    if (!this.bell) {
      const x = GENERATOR.x - ARM.x;
      this.target.x = x + clamp(0.35 * (c.pos.x - x), -0.094, 0.094);
    }
    const dx = this.target.x - c.pos.x;
    const dz = (this.bell ? FERRY_BELL.z - 0.38 : GENERATOR.z - ARM.z - 0.12) - c.pos.z;
    const d = this.distance = Math.hypot(dx, dz);
    const yaw = c.heading;
    const delta = wrapAngle(Math.atan2(dx, dz) - yaw);
    // Don't swap hands if the player turns during the pull.
    if (t < this.pickedAt || leftOnly) {
      const across = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
      this.side = leftOnly || across > 0.06 ? 0 : 1;
    }
    this.pickedAt = t;
    const sign = this.side ? -1 : 1;
    const front = 1 - smoothstep(1.25, 2.04, Math.abs(delta));
    const close = smoothstep(-0.12, 0.15, dz) * (1 - smoothstep(1.22, 1.8, d));
    const amount = front * (1 - smoothstep(0.35, 2.5, c.speed)) * (0.46 + 0.54 * close);
    if (amount < 0.015 || d > 3) return false;
    const arrive = this.bell ? 0.116 : 0.145;
    const release = this.bell ? 0.238 : 0.337;
    // Body.reach blends the goal and the rotation. Start uncurling the
    // fingers as soon as the wrist leaves, before it falls back to his side.
    this.weight = amount * Math.sqrt(smoothstep(0, arrive, t) * (1 - smoothstep(release, release + 0.25, t)));
    this.closing = t <= release && amount > 0.85 && this.weight > 0.52;
    this.lean = amount * smoothstep(0, arrive, t) * (1 - smoothstep(release, DURATION, t));
    this.yaw = yaw + clamp(0.91 * delta - 0.24 * sign, -0.93, 0.93);
    this.pole.set(0.76 * sign, -1, -0.63).applyAxisAngle(UP, yaw);
    return true;
  }

  /** Load the lead foot and turn the chest before solving the elbow. */
  posture(a: Act): void {
    const far = smoothstep(this.bell ? 0.48 : 0.3, 1.2, this.distance);
    const low = clamp(a.y + 1.14 - this.target.y, 0, 0.6);
    // The end of the lanyard swings almost 40 cm. If he's right at the
    // plinth he needs to give it room, drawing his hips back out of its way.
    const back = this.bell ? 1 - smoothstep(0.17, 0.75, this.distance) : 0;
    a.crouch = Math.max(a.crouch, this.lean * (0.08 + 0.13 * far + 0.67 * low));
    a.lunge = (0.04 + 0.27 * far - 0.30 * back) * this.lean;
    const pitch = 0.20 + 0.7 * far + 0.27 * low - 0.31 * back;
    const tilt = this.bell ? (this.side ? -0.16 : 0.16) * (1 - far) : 0;
    this.turn.setFromEuler(this.angles.set(pitch, this.yaw, tilt));
    a.chest.slerp(this.turn, this.lean);
    a.aim = Math.max(a.aim, this.lean);
    this.look.set(this.target.x - a.x, this.target.y - a.y - 1.59, this.target.z - a.z).normalize();
    a.look.lerp(this.look, this.lean).normalize();
    a.gaze = Math.max(a.gaze, this.lean);
  }

  get grip() {
    return (this.bell ? KNOT : BAR)[this.side]!;
  }

  /** A short reach at the edge of the prompt. Never pull a shoulder beyond
   * its natural travel or close the fingers on air. */
  take(b: Body): void {
    const side = this.side;
    const grip = this.grip;
    const frame = this.frame.setPosition(this.target);
    const r = ARMS[side];
    this.wrist.copy(grip.wrist).applyMatrix4(frame);
    const d = this.wrist.distanceTo(b.p[r]!);
    const length = (b.rig.length.get(r)! + b.rig.length.get(r + 1)!) * b.k;
    b.hold(side, frame, grip, this.pole, this.weight);
    if (this.weight < 0.12) b.fingers(side, HAND.relaxed);
    else if (!this.closing || d > length + 0.13) b.fingers(side, HAND.open);
  }
}
