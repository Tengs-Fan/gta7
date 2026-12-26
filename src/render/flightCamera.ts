// The outside camera tracks the same airframe that carries the three cabin eyes.
// Roll is part of the aircraft attitude. The horizon of the tracking shot stays level.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapAngle } from '../core/math';
import { WATER_Y } from '../world/constants';
import { FLIGHT_TIME } from '../world/westwind';
import type { WestwindJob } from '../sim/activities/westwind';
import { seaHeightAt, type SeaWaveUniforms } from './sea';

const UP = new THREE.Vector3(0, 1, 0);

/** Sample the two floats fore and aft. As the aircraft planes the short chop no
 * longer rocks the wings. The nose lifts while the stern is still on the step. */
export function airframe(frame: THREE.Object3D, p: WestwindJob['pose'], sea: SeaWaveUniforms | null): void {
  const { x, y, z, heading } = p;
  const surface = 1 - smoothstep(0, 1.6, y - WATER_Y);
  let lift = 0, pitch = p.pitch, bank = p.bank;
  if (surface > 0 && sea) {
    const dx = Math.sin(heading), dz = Math.cos(heading);
    const a = seaHeightAt(sea, x + dx * 2.6, z + dz * 2.6);
    const b = seaHeightAt(sea, x - dx * 2.6, z - dz * 2.6);
    const port = seaHeightAt(sea, x + dz * 1.36, z - dx * 1.36);
    const starboard = seaHeightAt(sea, x - dz * 1.36, z + dx * 1.36);
    const chop = surface * (1 - 0.83 * smoothstep(3, 23, p.speed));
    pitch += Math.atan2(a - b, 5.2) * chop;
    bank += Math.atan2(starboard - port, 2.72) * chop;
    lift = 0.25 * (a + b + port + starboard) * chop + surface * smoothstep(4, 21, p.speed) * 0.17;
  }
  frame.position.set(x, y + lift, z);
  frame.rotation.set(-pitch, heading, -bank, 'YXZ');
}

export class FlightCamera {
  readonly frame = new THREE.Object3D();
  private view = 0;
  private yaw = 0;
  private pitch = 0;
  private readonly target = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();

  get cabin(): boolean { return this.view !== 0; }

  next(): void {
    this.view = (this.view + 1) % 4;
    this.yaw = this.pitch = 0;
  }

  reset(): void {
    this.view = this.yaw = this.pitch = 0;
  }

  look(dx: number, dy: number): void {
    const max = this.view === 1 ? 0.78 : 0.44;
    this.yaw = this.cabin ? clamp(this.yaw - dx, -max, max) : wrapAngle(this.yaw - dx);
    this.pitch = clamp(this.pitch - dy, -0.78, 0.36);
  }

  update(camera: THREE.PerspectiveCamera, job: Pick<WestwindJob, 'pose' | 'elapsed' | 'from'>, sea: SeaWaveUniforms | null, reduced: boolean): void {
    const { frame, target, dir } = this;
    const p = job.pose;
    airframe(frame, p, sea);
    camera.near = this.cabin ? 0.025 : 0.3;
    // On a tall display open the vertical lens instead of pulling a taxiing
    // camera through the docks to get the wing tips in the picture.
    const wide = Math.max(1, 1.34 / camera.aspect);
    camera.fov = this.cabin ? 54 : THREE.MathUtils.radToDeg(2 * Math.atan(wide * Math.tan(THREE.MathUtils.degToRad(25.5))));
    camera.updateProjectionMatrix();
    camera.up.copy(UP);
    if (this.cabin) {
      if (this.view === 1) {
        camera.position.set(-0.374, 2.968, 2.086);
        dir.set(0, 0, 1);
      } else {
        // Start with the south-facing window. Most of the towns lie south of the corridor.
        const side = (job.from ? -1 : 1) * (this.view === 2 ? 1 : -1);
        const pane = clamp(0.9 - 0.234 * (16 / 9) / camera.aspect, 0.58, 0.744);
        camera.position.set(side * pane, 2.835, -0.832);
        dir.set(side, -0.225, -0.115);
      }
      camera.position.applyQuaternion(frame.quaternion).add(frame.position);
      const y = this.yaw + Math.atan2(dir.x, dir.z);
      const a = clamp(this.pitch + Math.atan2(dir.y, Math.hypot(dir.x, dir.z)), -0.63, 0.36);
      dir.set(Math.sin(y) * Math.cos(a), Math.sin(a), Math.cos(y) * Math.cos(a)).applyQuaternion(frame.quaternion);
      camera.up.applyQuaternion(frame.quaternion);
      if (reduced) camera.up.lerp(UP, 0.78).normalize();
      target.copy(camera.position).add(dir);
    } else {
      const t = job.elapsed, remaining = FLIGHT_TIME - t;
      const raised = smoothstep(17, 36, t) * smoothstep(18, 36, remaining);
      const air = smoothstep(24, 40, t) * smoothstep(25, 41, remaining);
      // Once over land we arc towards the wing for a view over the valley.
      // At either berth we approach the aircraft from the water, clear of the pier.
      const dock = 1 - smoothstep(1, 14, Math.min(t, remaining));
      const side = job.from ? -1 : 1;
      // Track the same sights in reverse. Look along the wing over the castle
      // and Raven Head, then forward between the rows of ridge turbines.
      const crossing = job.from ? remaining : t;
      const valley = reduced ? 0 : 1 - smoothstep(0, 20, Math.abs(crossing - 66));
      const peaks = reduced ? 0 : 1 - smoothstep(1, 12, Math.abs(crossing - 88));
      const sweep = reduced ? 0 : side * air * (1.4 - 0.8 * valley);
      const yaw = p.heading + lerp(sweep, 1.42, dock) + this.yaw;
      // Rise just enough to see the crop circles over the wing. The summits
      // rise above the aircraft, so ease the horizon down across the saddle.
      const down = clamp(0.22 + 0.15 * raised + 0.22 * valley - 0.5 * peaks - this.pitch, lerp(0.115, -0.48, raised), 1.25);
      const distance = 20 + 7 * raised - 3 * dock;
      const back = distance * Math.cos(down);
      target.copy(frame.position);
      target.y += 2.1;
      camera.position.set(target.x - back * Math.sin(yaw), target.y + distance * Math.sin(down), target.z - back * Math.cos(yaw));
    }
    camera.lookAt(target);
  }
}
