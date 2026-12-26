// A fixed optical instrument on the summit, distinct from the character's weapon sight.
// Angles follow world headings: +z is south and the camera turns right as yaw decreases.
import type * as THREE from 'three';
import { clamp, wrapAngle } from '../core/math';
import { TRAM_STOPS } from '../world/country/kestrelLift';
import { LODGE } from '../world/country/kestrelRoute';
import { KESTREL_SCOPE, kestrelLens } from '../world/country/kestrelTrail';

const stops = [2.7, 4, 6, 9, 13, 18] as const;
const { pivot } = KESTREL_SCOPE;

function landmark(name: string, x: number, y: number, z: number, step: number) {
  const dx = x - pivot.x, dz = z - pivot.z;
  const distance = Math.hypot(dx, dz);
  return { name, heading: Math.atan2(dx, dz), pitch: Math.atan2(y - pivot.y, distance), metres: Math.round(distance), step };
}

export const SIGHTS = [
  { name: 'The south face', heading: KESTREL_SCOPE.heading, pitch: KESTREL_SCOPE.pitch, metres: 0, step: 0 },
  landmark('Kestrel Bridge', -2712, 25, -456, 3),
  landmark('Cedar Harbour', -2711, 65, 149, 2),
  landmark('Kestrel Lodge', LODGE.x, LODGE.y + 5, LODGE.z, 1),
  landmark('Upper Station', TRAM_STOPS[1].x, TRAM_STOPS[1].y + 5, TRAM_STOPS[1].z, 3),
];

const NIGHT_SIGHTS = [...SIGHTS, { name: 'Northern lights', heading: Math.PI, pitch: 0.39, metres: 0, step: 0 }];

export class LookoutCamera {
  active = false;
  visibility = Infinity;
  head?: THREE.Object3D;
  yaw = 0;
  pitch = 0;
  private sights = SIGHTS;
  private sight = 0;
  private step = 0;

  get power(): number { return stops[this.step]!; }
  get azimuth(): number { return (180 - this.yaw * 180 / Math.PI + 360) % 360; }
  get bearing(): number { return Math.round(this.azimuth) % 360; }
  get fov(): number { return Math.atan(Math.tan(Math.PI * 34 / 180) / this.power) * 360 / Math.PI; }

  /** Identify a landmark only while it is near the centre. */
  get subject() {
    let best = this.fov * Math.PI / 180 * 0.18;
    let target: (typeof SIGHTS)[number] | undefined;
    for (const sight of this.sights) {
      const angle = Math.hypot(wrapAngle(this.yaw - sight.heading) * Math.cos(this.pitch), this.pitch - sight.pitch);
      if (angle < best) {
        best = angle;
        target = sight;
      }
    }
    return target;
  }

  select(index: number): void {
    this.sight = index % this.sights.length;
    const at = this.sights[this.sight]!;
    this.yaw = at.heading;
    this.pitch = at.pitch;
    this.step = at.step;
  }

  next(): void { this.select(this.sight + 1); }
  zoom(direction: number): void { this.step = clamp(this.step + Math.sign(direction), 0, stops.length - 1); }

  pan(dx: number, dy: number): void {
    this.yaw = wrapAngle(this.yaw - dx / this.power);
    this.pitch = clamp(this.pitch - dy / this.power, -0.84, 0.64);
  }

  reset(): void {
    this.active = false;
    this.head?.rotation.set(-KESTREL_SCOPE.pitch, KESTREL_SCOPE.heading, 0, 'YXZ');
  }

  update(camera: THREE.PerspectiveCamera, showAurora = false): void {
    this.sights = showAurora ? NIGHT_SIGHTS : SIGHTS;
    // Start on the sky while the lights are out. If the weather closes
    // in, drop the label and keep the exact framing until the next V.
    if (!this.active) this.select(showAurora ? SIGHTS.length : 0);
    if (this.sight >= this.sights.length) this.sight = -1;
    this.active = true;
    this.head?.rotation.set(-this.pitch, this.yaw, 0, 'YXZ');
    const p = kestrelLens(this.yaw, this.pitch);
    camera.position.set(p.x,p.y,p.z);
    camera.rotation.set(this.pitch, this.yaw + Math.PI, 0, 'YXZ');
    camera.near = 0.1;
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
  }
}
