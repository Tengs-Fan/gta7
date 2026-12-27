// The two long views down Pacific Way are on opposite sides of the car. The player can lean to either window.
import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math';
import { liftHeight, type MeridianJob } from '../sim/activities/meridian';
import { LIFT, MERIDIAN } from '../world/country/meridian';

export class MeridianCamera {
  readonly frame = new THREE.Object3D();
  private side = -1;
  private yaw = 0;
  private pitch = 0;

  next(): void {
    this.side *= -1;
    this.yaw = this.pitch = 0;
  }

  reset(): void {
    this.side = -1;
    this.yaw = this.pitch = 0;
  }

  look(dx: number, dy: number): void {
    this.yaw = clamp(this.yaw - dx, -1.3, 1.3);
    this.pitch = clamp(this.pitch - dy, -0.85, 0.84);
  }

  update(camera: THREE.PerspectiveCamera, j: MeridianJob, reduced: boolean): void {
    const y = liftHeight(j);
    this.frame.position.set(MERIDIAN.x, y, LIFT.centre);
    camera.position.copy(this.frame.position);
    camera.position.x += this.side * 1.16;
    camera.position.y += 1.64;
    const tilt = reduced ? 0 : 0.22 * smoothstep(5, 103, y) * (1 - smoothstep(130, 146, y));
    camera.rotation.set(this.pitch - 0.12 - tilt, Math.PI + this.side * 1.35 + this.yaw, 0, 'YXZ');
    camera.near = 0.035;
    camera.fov = 68;
    camera.updateProjectionMatrix();
  }
}
