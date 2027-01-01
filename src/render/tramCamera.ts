// Passenger views share the lift's cable and suspension points. The cab remains plumb while
// its running gear tips to follow each span. The camera looks out or moves alongside the car.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapAngle } from '../core/math';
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

  update(camera: THREE.PerspectiveCamera, job: Pick<SkyTramJob, 'from' | 't'>, reduced: boolean, up = 1, company = false): void {
    const { frame, target } = this;
    const side = job.from ? -up : up;
    const u = job.from ? 1 - job.t : job.t;
    cabinOrigin(frame, u, side);
    const open = smoothstep(0.06, 0.19, u) * (1 - smoothstep(0.80, 0.94, u));
    camera.near = this.cabin ? 0.028 : 0.18;
    camera.fov = this.cabin ? 66 : lerp(71, 59, open);
    camera.up.set(0, 1, 0);
    camera.updateProjectionMatrix();
    if (this.cabin) {
      const valley = this.view === 0;
      // The uphill side looks towards the next tower, the downhill one straight out over the inlet.
      const lift = reduced ? 0 : smoothstep(0, 0.18, u) * (1 - smoothstep(0.75, 1, u));
      const tilt = valley ? -0.135 - 0.155 * lift : 0.13 + 0.16 * lift;
      const yaw = this.yaw + (valley ? 0 : Math.PI);
      const pitch = clamp(tilt + this.pitch, -1.22, 1.18);
      // With somebody along the player stands at the back, and looks out past them.
      camera.position.set(side * 0.47, 1.77, valley && !company ? 1.06 : -1.06);
      target.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).add(camera.position);
    } else {
      const sweep = reduced ? 0 : 0.6 * Math.sin(job.t * Math.PI * 2);
      // Stay between the cabin and the timber columns until the car clears the roof.
      // At the lower stop the uphill bank rises into the full outside orbit.
      const stationZ = u < 0.5 ? 3.68 : -3.68;
      // At the platform, look through the end window between the corner post and
      // the roof overhang. Swing out alongside the car once it clears the station.
      camera.position.set(
        side * lerp(1.05, 7.97, open),
        lerp(2.26, 4.5, open) + sweep - this.pitch * lerp(1.2, 3, open),
        lerp(stationZ + this.yaw * 1.3, -4.62 + this.yaw * 3.8, open),
      );
      target.set(0, lerp(1.42, 1.62, open), 0);
    }
    camera.position.applyQuaternion(frame.quaternion).add(frame.position);
    camera.lookAt(target.applyQuaternion(frame.quaternion).add(frame.position));
  }
}
