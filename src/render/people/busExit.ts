// The first three footfalls of the opening. The simulation keeps the player
// clear of the bus for collision and skips. His pose follows its actual steps.
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { lerp, smoothstep, wrapAngle } from '../../core/math';
import { STEP_DOWN, type Opening } from '../../sim/missions/opening';
import { BUS_DOOR } from '../../sim/streetLife';
import type { ViewState } from '../../sim/viewState';
import { BUS_GRAB } from '../busDoors';
import type { Act, Body } from './body';
import { gripAt, HAND } from './hands';
import { UP } from './rig';

export const EXIT_GRIP = gripAt(0, new Vector3(), new Vector3(0, 0, 1), new Vector3(0, 1, 0), HAND.grip);

const TREAD = 0.41;
const KERB = 0.82;
const BOTH_DOWN = 1.17;

export class BusExit {
  onStep?: (v: Opening['bus'], cue: 'tread' | 'kerb') => void;
  private opening?: Opening;
  private time = 0;
  private readonly frame = new Matrix4();
  private readonly elbow = new Vector3();
  private readonly angles = new Euler(0, 0, 0, 'YXZ');
  private readonly chest = new Quaternion();
  private readonly look = new Vector3();
  private readonly at = new Vector3();
  private readonly feet = { soles: [new Vector3(), new Vector3()] as const, weight: 0 };

  sync(sim: ViewState): void {
    const o = sim.missions.opening;
    const previous = this.opening === o ? this.time : 0;
    this.opening = undefined;
    if (!o || o.shot !== 'bus') return;
    this.time = sim.time - o.start;
    if (this.time >= STEP_DOWN) return;
    this.opening = o;
    if (previous < TREAD && this.time >= TREAD) this.onStep?.(o.bus, 'tread');
    if ((previous < KERB && this.time >= KERB) || (previous < BOTH_DOWN && this.time >= BOTH_DOWN)) this.onStep?.(o.bus, 'kerb');
  }

  /** Bus coordinates. Out goes towards the pavement. */
  private place(v: Vector3, out: number, y: number, z: number): void {
    const { bus, dx, dz } = this.opening!;
    v.set(bus.pos.x - out * dz + dx * z, bus.pos.y + y, bus.pos.z + out * dx + dz * z);
  }

  /** First lift clear of the lip, then set the sole down without sliding. */
  private step(side: 0 | 1, start: number, end: number, from: number, to: number, up: number, down: number): void {
    const u = smoothstep(start, end, this.time);
    const y = lerp(up, down, smoothstep(0.37, 1, u)) + 0.072 * Math.sin(Math.PI * u);
    this.place(this.feet.soles[side], lerp(from, to, u), y, BUS_DOOR.z + (side ? -0.11 : 0.11));
  }

  pose(a: Act): boolean {
    const o = this.opening;
    if (!o) return false;
    const t = this.time;
    const face = o.bus.heading - Math.PI / 2;
    const kerb = a.y - o.bus.pos.y;
    const out = (o.kerb.z - o.bus.pos.z) * o.dx - (o.kerb.x - o.bus.pos.x) * o.dz;
    const finish = smoothstep(1.06, STEP_DOWN, t);
    const shift = smoothstep(0, 1.21, t);
    const first = smoothstep(0.18, 0.58, t);
    const second = smoothstep(0.57, 0.95, t);
    const planting = Math.sin(Math.PI * first) - Math.sin(Math.PI * second);
    const y = lerp(lerp(0.445, 0.25, first), kerb, second);
    this.place(this.at, lerp(0.97, out, shift), y, BUS_DOOR.z + 0.048 * planting);
    a.x = this.at.x;
    a.y = this.at.y;
    a.z = this.at.z;
    a.yaw = face + wrapAngle(a.yaw - face) * smoothstep(0.94, STEP_DOWN, t);
    // Dip the head beneath the lintel and look where the leading foot lands.
    const duck = 1 - smoothstep(0.27, 0.86, t);
    a.crouch = 0.32 * duck + 0.09 * Math.sin(Math.PI * second);
    this.chest.setFromEuler(this.angles.set(0.24 * duck + 0.05, a.yaw + 0.23 * duck, -0.04 * planting));
    a.chest.slerp(this.chest, 1 - finish);
    a.aim = 1 - finish;
    this.look.set(Math.sin(a.yaw), -0.84 * (1 - second), Math.cos(a.yaw)).normalize();
    a.look.lerp(this.look, 1 - finish).normalize();
    a.gaze = 1 - finish;
    // Left foot to the extending tread, right to the kerb, then bring the left alongside.
    if (t < KERB) this.step(0, 0.05, TREAD, 1, 1.36, 0.445, 0.25);
    else this.step(0, KERB, BOTH_DOWN, 1.36, out, 0.25, kerb);
    this.step(1, TREAD, KERB, 0.86, out + 0.045, 0.445, kerb);
    this.feet.weight = 1 - finish;
    a.steps = this.feet;
    a.grounded = false;
    return true;
  }

  hold(body: Body): void {
    const t = this.time;
    if (t >= 0.87) return;
    const [across, ahead] = BUS_GRAB;
    this.place(this.at, across, 1.51 - 0.19 * smoothstep(0.24, 0.8, t), ahead);
    const yaw = this.opening!.bus.heading;
    this.frame.makeRotationY(yaw - 0.55).setPosition(this.at);
    this.elbow.set(0.36, -1, 0.47).applyAxisAngle(UP, yaw);
    body.hold(0, this.frame, EXIT_GRIP, this.elbow, 1 - smoothstep(0.62, 0.87, t));
    if (t > 0.65) body.fingers(0, HAND.open);
  }
}
