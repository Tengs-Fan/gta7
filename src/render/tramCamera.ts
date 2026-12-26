// Passenger views share the lift's cable and suspension points. The cab remains plumb while
// its running gear tips to follow each span. The camera looks out or moves alongside the car.
import * as THREE from 'three';
import { clamp, smoothstep, wrapAngle } from '../core/math';
import type { SkyTramJob } from '../sim/activities/skyTram';
import { TRAM_LENGTH, tramHeight, tramPoint } from '../world/country/kestrelLift';
import { LIFT_ANGLE, TRACK } from '../world/country/kestrelVenues';

export function cabinOrigin(frame: THREE.Object3D, progress: number, side: number): void {
  const p = tramPoint(progress, side * TRACK);
  frame.position.set(p.x, p.y - 7, p.z);
  frame.rotation.set(0, LIFT_ANGLE, 0);
}

/** The two wheelsets span 1.6 m. The hanger joint bisects their rail contact points. */
export function carriagePitch(u: number): number {
  const r = 0.8 / TRAM_LENGTH;
  return Math.atan2(tramHeight(u + r) - tramHeight(u - r), 1.6);
}

export class TramCamera {
  readonly frame = new THREE.Object3D();
  private view = 0;
  private yaw = 0;
  private pitch = 0;
  private readonly target = new THREE.Vector3();

  get cabin(): boolean { return this.view !== 1; }

  next(): void {
    this.view = (this.view + 1) % 3;
    this.yaw = this.pitch = 0;
  }

  reset(): void {
    this.view = this.yaw = this.pitch = 0;
  }

  look(dx: number, dy: number): void {
    this.yaw = this.cabin ? wrapAngle(this.yaw - dx) : clamp(this.yaw - dx, -0.45, 0.45);
    this.pitch = clamp(this.pitch - dy, -0.85, 0.6);
  }

  update(camera: THREE.PerspectiveCamera, job: Pick<SkyTramJob, 'from' | 't'>, reduced: boolean, up = 1): void {
    const { frame, target } = this;
    const side = job.from ? -up : up;
    const u = job.from ? 1 - job.t : job.t;
    cabinOrigin(frame, u, side);
    camera.near = this.cabin ? 0.028 : 0.18;
    camera.fov = this.cabin ? 66 : 59;
    camera.up.set(0, 1, 0);
    camera.updateProjectionMatrix();
    if (this.cabin) {
      const valley = this.view === 0;
      // The uphill side looks towards the next tower, the downhill one straight out over the inlet.
      const lift = reduced ? 0 : smoothstep(0, 0.18, u) * (1 - smoothstep(0.75, 1, u));
      const tilt = valley ? -0.135 - 0.155 * lift : 0.13 + 0.16 * lift;
      const yaw = this.yaw + (valley ? 0 : Math.PI);
      const pitch = clamp(tilt + this.pitch, -1.22, 1.18);
      camera.position.set(side * 0.47, 1.77, valley ? 1.06 : -1.06);
      target.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).add(camera.position);
    } else {
      const sweep = reduced ? 0 : 0.6 * Math.sin(job.t * Math.PI * 2);
      const open = smoothstep(0.06, 0.19, u) * (1 - smoothstep(0.80, 0.94, u));
      camera.position.set(side * (4.32 + open * 3.65), 3.2 + sweep + open * 1.3 - this.pitch * 3, -1.22 - open * 3.4 + this.yaw * 3.8);
      target.set(0, 1.62, 0);
    }
    camera.position.applyQuaternion(frame.quaternion).add(frame.position);
    camera.lookAt(target.applyQuaternion(frame.quaternion).add(frame.position));
  }
}
