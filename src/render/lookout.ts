// Public optical instruments at Kestrel and Opal, distinct from the character's weapon sight.
// Angles follow world headings: +z is south and the camera turns right as yaw decreases.
import type * as THREE from 'three';
import { clamp, damp, dampAngle, wrapAngle, type V3 } from '../core/math';
import { WATER_Y } from '../world/constants';
import { CROWN_PEAK, OPAL_LAKE, TALON_PEAK } from '../world/country/crown';
import { TRAM_STOPS } from '../world/country/kestrelLift';
import { LODGE } from '../world/country/kestrelRoute';
import { KESTREL_SCOPE, scopeLens } from '../world/country/kestrelTrail';
import { OPAL_FALLS } from '../world/country/opalFalls';
import { OPAL_SCOPE } from '../world/country/opalScope';

const stops = [2.7, 4, 6, 9, 13, 18] as const;

function landmark(name: string, x: number, y: number, z: number, step: number, pivot = KESTREL_SCOPE.pivot) {
  const dx = x - pivot.x, dz = z - pivot.z;
  const distance = Math.hypot(dx, dz);
  return { name, heading: Math.atan2(dx, dz), pitch: Math.atan2(y - pivot.y, distance), metres: Math.round(distance), step };
}

export const SIGHTS = [
  { name: 'The south face', heading: KESTREL_SCOPE.heading, pitch: KESTREL_SCOPE.pitch, metres: 0, step: 0 },
  landmark('Kestrel Bridge', -3480, 25, -456, 3),
  landmark('Cedar Harbour', -3479, 65, 149, 2),
  landmark('Kestrel Lodge', LODGE.x, LODGE.y + 5, LODGE.z, 1),
  landmark('Upper Station', TRAM_STOPS[1].x, TRAM_STOPS[1].y + 5, TRAM_STOPS[1].z, 3),
];

const NIGHT_SIGHTS = [...SIGHTS, { name: 'Northern lights', heading: Math.PI, pitch: 0.39, metres: 0, step: 0 }];

// Aim just below the summit so the snow line is visible in the lower
// half of the lens. Keep the actual summit distance on the reticle.
function peak(name: string, peak: { x: number; z: number }, y: number) {
  const sight = landmark(name, peak.x, y, peak.z, 1, OPAL_SCOPE.pivot);
  sight.pitch -= 0.067;
  return sight;
}

// Frame the far part of the tarn to clear the rail at the widest zoom and
// look between two turbines on the ridge. Use surveyed summit heights so
// importing the camera doesn't bake the mountain heightfield.
const OPAL_SIGHTS = [
  landmark('Opal Lake', OPAL_LAKE.x + 48, WATER_Y, OPAL_LAKE.z + 26, 0, OPAL_SCOPE.pivot),
  landmark('Opal Falls', OPAL_FALLS.x, 23.5, OPAL_FALLS.z + 8, 0, OPAL_SCOPE.pivot),
  landmark('Coyote Ridge', -1480, 62, -241, 2, OPAL_SCOPE.pivot),
  peak('The Crown', CROWN_PEAK, 258),
  peak('Mount Talon', TALON_PEAK, 237),
];

export class LookoutCamera {
  active = false;
  visibility = Infinity;
  head?: THREE.Object3D;
  opalHead?: THREE.Object3D;
  /** World point supplied by the live herd. Never write to the animal's pose. */
  ram?: V3;
  yaw = 0;
  pitch = 0;
  private readonly ledge = { name: 'Bighorn ledge', heading: OPAL_SCOPE.heading, pitch: OPAL_SCOPE.pitch, metres: OPAL_SCOPE.metres, step: 3 };
  private readonly opal = [this.ledge, ...OPAL_SIGHTS];
  private sights = SIGHTS;
  private sight = 0;
  private step = 0;

  get power(): number { return stops[this.step]!; }
  get tracking(): boolean { return this.sights === this.opal && this.sight === 0 && !!this.ram; }
  get reacquire(): boolean { return this.sights === this.opal && this.sight === -1 && !!this.ram; }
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

  next(): void {
    const holdZoom = this.reacquire;
    const step = this.step;
    this.select(this.sight + 1);
    if (holdZoom) this.step = step;
  }
  zoom(direction: number): void { this.step = clamp(this.step + Math.sign(direction), 0, stops.length - 1); }

  pan(dx: number, dy: number): void {
    // Idle mouse and stick both deliver zero deltas every frame. Only an
    // intentional pan releases the tracking drive. V then finds the ram again.
    if (!dx && !dy) return;
    if (this.tracking) this.sight = -1;
    this.yaw = wrapAngle(this.yaw - dx / this.power);
    this.pitch = clamp(this.pitch - dy / this.power, -0.84, 0.64);
  }

  reset(): void {
    this.active = false;
    this.head?.rotation.set(-KESTREL_SCOPE.pitch, KESTREL_SCOPE.heading, 0, 'YXZ');
    this.opalHead?.rotation.set(-OPAL_SCOPE.pitch, OPAL_SCOPE.heading, 0, 'YXZ');
    this.sights = SIGHTS;
  }

  private findRam(): void {
    const ram = this.ram;
    if (!ram) {
      this.ledge.name = 'Bighorn ledge';
      return;
    }
    const p = OPAL_SCOPE.pivot;
    const dx = ram.x - p.x, dz = ram.z - p.z;
    const d = Math.hypot(dx, dz);
    this.ledge.name = 'Bighorn ram';
    this.ledge.heading = Math.atan2(dx, dz);
    this.ledge.pitch = Math.atan2(ram.y - p.y, d);
    this.ledge.metres = Math.round(d);
  }

  update(camera: THREE.PerspectiveCamera, showAurora = false, site: 'kestrel' | 'opal' = 'kestrel', dt = 0): void {
    const opal = site === 'opal';
    if (this.active && opal !== (this.sights === this.opal)) this.reset();
    this.sights = opal ? this.opal : showAurora ? NIGHT_SIGHTS : SIGHTS;
    if (opal) this.findRam();
    // Kestrel starts on the sky while the lights are out. If the weather closes
    // in, drop the label and keep the exact framing until the next V.
    if (!this.active) this.select(!opal && showAurora ? SIGHTS.length : 0);
    else if (this.tracking && dt > 0) {
      this.yaw = dampAngle(this.yaw, this.ledge.heading, 9, dt);
      this.pitch = damp(this.pitch, this.ledge.pitch, 9, dt);
    }
    if (this.sight >= this.sights.length) this.sight = -1;
    this.active = true;
    const head = opal ? this.opalHead : this.head;
    head?.rotation.set(-this.pitch, this.yaw, 0, 'YXZ');
    const p = scopeLens(opal ? OPAL_SCOPE.pivot : KESTREL_SCOPE.pivot, this.yaw, this.pitch);
    camera.position.set(p.x,p.y,p.z);
    camera.rotation.set(this.pitch, this.yaw + Math.PI, 0, 'YXZ');
    camera.near = 0.1;
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
  }
}
