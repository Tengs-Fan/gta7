// The seat is fixed to the suspended chassis. Only the head moves within it.
// +X is the left of the vehicle, +Z the road ahead. Three's camera looks down -Z.
import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/math';
import type { Vehicle } from '../sim/entities';
import { likeOf, type VehicleKind } from '../sim/specs';
import type { SteeringWheel } from './vehicleView';

export const ROAD_CABS = ['compact', 'sedan', 'taxi', 'police', 'sports', 'muscle', 'pickup', 'classic', 'hatch', 'suv', 'offroader', 'landyacht', 'electric', 'supercar', 'wagon', 'oldpickup'] as const;
export const hasDriverView = (kind: VehicleKind): boolean => (ROAD_CABS as readonly VehicleKind[]).includes(kind);

export interface DriverMount {
  readonly frame: THREE.Matrix4;
  readonly wheel: SteeringWheel;
}

const up = new THREE.Vector3(0, 1, 0);
const local = new THREE.Vector3();
const look = new THREE.Euler();
export const DRIVER_PAN = 1.82, DRIVER_DOWN = -0.59, DRIVER_UP = 0.62;

/** A modest shift under braking or cornering. A long look is available at rest. */
export class DriverCamera {
  private readonly body = new THREE.Quaternion();
  private readonly anchor = new THREE.Vector3();
  private lean = 0;
  private forward = 0;
  vehicle: Vehicle | null = null;

  apply(camera: THREE.PerspectiveCamera, mount: DriverMount, car: Vehicle, dt: number, baseFov: number, calm: boolean, pan: number, pitch: number): void {
    const wheel = mount.wheel;
    const speed = Math.abs(car.forwardSpeed);
    const bend = calm ? 0 : car.steer * smoothstep(2, 11, speed);
    if (this.vehicle !== car) {
      this.vehicle = car;
      this.lean = this.forward = 0;
    }
    this.lean = damp(this.lean, bend, 5.4, dt);
    this.forward = damp(this.forward, calm ? 0 : car.controls.brake * smoothstep(1, 5, car.forwardSpeed), 7, dt);
    const height = likeOf(car.kind) === 'pickup' ? 0.28 : 0.235;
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
