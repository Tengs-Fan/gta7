// The seat is fixed to the suspended chassis. Only the head moves within it.
// +X is the left of the vehicle, +Z the road ahead. Three's camera looks down -Z.
import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/math';
import type { Vehicle } from '../sim/entities';
import type { VehicleKind } from '../sim/specs';
import type { SteeringWheel } from './vehicleView';

export const ROAD_CABS = ['compact', 'sedan', 'taxi', 'police', 'sports', 'muscle', 'pickup'] as const;
export const hasDriverView = (kind: VehicleKind): boolean => (ROAD_CABS as readonly VehicleKind[]).includes(kind);

export interface DriverMount {
  readonly frame: THREE.Matrix4;
  readonly wheel: SteeringWheel;
}

const up = new THREE.Vector3(0, 1, 0);
const local = new THREE.Vector3();
const look = new THREE.Euler();
export const DRIVER_PAN = 1.82, DRIVER_DOWN = -0.59, DRIVER_UP = 0.62;

/** The head on its neck (rad/s, and how soon it settles); how far one blow throws it, per m/s it takes from the car. */
const NECK = 9, NECK_SETTLE = 0.55, WHIP = 2.6, WHIP_MAX = 9;

/** A modest shift under braking or cornering, and a nod in a crash. A long look is available at rest. */
export class DriverCamera {
  private readonly body = new THREE.Quaternion();
  private readonly anchor = new THREE.Vector3();
  private lean = 0;
  private forward = 0;
  private forwardVel = 0;
  private speed = 0;
  vehicle: Vehicle | null = null;

  apply(camera: THREE.PerspectiveCamera, mount: DriverMount, car: Vehicle, dt: number, baseFov: number, calm: boolean, pan: number, pitch: number): void {
    const wheel = mount.wheel;
    const speed = Math.abs(car.forwardSpeed);
    const bend = calm ? 0 : car.steer * smoothstep(2, 11, speed);
    if (this.vehicle !== car) {
      this.vehicle = car;
      this.lean = this.forward = this.forwardVel = 0;
      this.speed = car.forwardSpeed;
    }
    this.lean = damp(this.lean, bend, 5.4, dt);
    if (calm) this.forward = this.forwardVel = 0;
    else if (dt > 0) {
      // Pressed back as it pulls away, forward under the brakes, and thrown on by a blow.
      const lost = this.speed - car.forwardSpeed;
      if (Math.abs(lost) > 2) this.forwardVel += clamp(lost, -WHIP_MAX, WHIP_MAX) * WHIP;
      const to = Math.abs(lost) > 2 ? 0 : clamp(lost / dt / 17, -0.6, 1);
      const n = Math.max(1, Math.ceil(dt * 120 - 1e-6));
      for (let i = 0; i < n; i++) {
        this.forwardVel += (NECK * NECK * (to - this.forward) - 2 * NECK_SETTLE * NECK * this.forwardVel) * (dt / n);
        this.forward += this.forwardVel * (dt / n);
      }
      this.forward = clamp(this.forward, -2.5, 2.5);
    }
    if (dt > 0) this.speed = car.forwardSpeed;
    const height = car.kind === 'pickup' ? 0.28 : 0.235;
    const offset = this.forward * 0.027;
    this.anchor.set(wheel.x - 0.04 + this.lean * 0.018, wheel.y + height - offset * 0.21, wheel.z - 0.4 + offset).applyMatrix4(mount.frame);
    this.body.setFromRotationMatrix(mount.frame);
    this.frame(camera, pan, pitch);
    camera.fov = clamp(baseFov - 3, 54, 78) + (calm ? 0 : 3.5 * smoothstep(18, 48, speed));
    camera.updateProjectionMatrix();
  }

  /** Also used by Photo Mode without advancing the suspension or the driver's lean. */
  frame(camera: THREE.PerspectiveCamera, pan: number, pitch: number): void {
    // A downward glance puts the eye in front of the shoulders, over the
    // console or the door armrest. At road height it stays behind the rim.
    const glance = smoothstep(0.075, 0.55, -pitch);
    const across = Math.sin(pan) * glance;
    const body = this.body;
    local.set(across * 0.15, 0, glance * 0.106);
    camera.position.copy(local).applyQuaternion(body).add(this.anchor);
    look.set(pitch - 0.13 - 0.014 * this.forward, Math.PI + pan - 0.034 * this.lean, this.lean * 0.018, 'YXZ');
    camera.quaternion.setFromEuler(look).premultiply(body);
    camera.up.copy(up).applyQuaternion(body);
    camera.near = 0.169 - 0.066 * glance;
  }

  /** The lens points slightly down to include the controls. A drive-by uses
   * the road horizon and the latest look, even before the next frame draws. */
  shot(out: THREE.Vector3, pan: number, pitch: number): THREE.Vector3 {
    return out.set(0, 0, -1).applyEuler(look.set(pitch, Math.PI + pan - 0.034 * this.lean, 0, 'YXZ')).applyQuaternion(this.body);
  }
}
