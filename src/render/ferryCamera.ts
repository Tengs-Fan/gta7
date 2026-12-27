// MV Kittiwake has a bow at each end. The world yaw always belongs to the
// same end, so paint, passengers and the gangway stay put at a reversal.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { CoastalFerryJob } from '../sim/activities/coastalFerry';
import { COASTAL_STOPS, FERRY_BOW, FERRY_DECK, type FerryPose } from '../world/coastalFerry';
import { seaHeightAt, type SeaWaveUniforms } from './sea';

export function ferryFrame(frame: THREE.Object3D, p: FerryPose, back: boolean, sea: SeaWaveUniforms | null): void {
  const { x, y, z, heel } = p;
  const h = p.heading + (back ? Math.PI : 0);
  const dx = Math.sin(h), dz = Math.cos(h);
  // Average the wave field over both hulls. A 24 m cat filters out
  // most of the chop. The lean is positive to port on a starboard turn.
  const bow = seaHeightAt(sea, x + dx * 8, z + dz * 8);
  const aft = seaHeightAt(sea, x - dx * 8, z - dz * 8);
  const port = seaHeightAt(sea, x + dz * 2.7, z - dx * 2.7);
  const starboard = seaHeightAt(sea, x - dz * 2.7, z + dx * 2.7);
  frame.position.set(x, y + (bow + aft + port + starboard) * 0.055, z);
  frame.rotation.set((aft - bow) * 0.012, h, heel + (port - starboard) * 0.029, 'YXZ');
}

/** As the orbit swings ashore lift it over the 3.7 m ticket canopies.
 * Shortening the boom there would put the lens inside the vessel.
 * Out on the sound, allow a waterline shot from just above the swell. */
export function ferryElevation(j: CoastalFerryJob, yaw: number): number {
  const port = COASTAL_STOPS[j.elapsed < j.duration / 2 ? j.from : j.to]!;
  const distance = Math.hypot(port.x - j.pose.x, port.z - j.pose.z);
  const shore = Math.max(0, Math.cos(yaw - port.frame.rot));
  return -0.035 + 0.46 * shore * (1 - smoothstep(38, 69, distance));
}

export class FerryCamera {
  readonly frame = new THREE.Object3D();
  readonly deck = { soles: [new THREE.Vector3(), new THREE.Vector3()] as const, weight: 1 };
  private readonly target = new THREE.Vector3();
  private view = 0;
  private yaw = 0;
  private pitch = 0;

  get onDeck(): boolean { return this.view !== 0; }

  reset(): void {
    this.view = this.yaw = this.pitch = 0;
  }

  next(): void {
    this.view = (this.view + 1) % 4;
    this.yaw = this.pitch = 0;
  }

  look(dx: number, dy: number): void {
    this.yaw = wrapAngle(this.yaw - dx);
    this.pitch = clamp(this.pitch - dy, -1.1, this.onDeck ? 0.92 : 0.22);
  }

  update(camera: THREE.PerspectiveCamera, j: CoastalFerryJob, sea: SeaWaveUniforms | null, reduced: boolean): void {
    const { frame, target } = this;
    const back = j.from > j.to;
    const t = back ? j.duration - j.elapsed : j.elapsed;
    ferryFrame(frame, j.pose, back, sea);
    // A braced stance at the travelling bow. The sea moves these points
    // with the hull even while the player has no walking velocity.
    const sign = back ? -1 : 1;
    this.deck.soles[0].set(sign * 0.134, FERRY_DECK + 0.006, sign * (FERRY_BOW + 0.076));
    this.deck.soles[1].set(-sign * 0.134, FERRY_DECK + 0.006, sign * (FERRY_BOW - 0.076));
    for (const sole of this.deck.soles) sole.applyQuaternion(frame.quaternion).add(frame.position);
    // Track the coast rather than yawing around on the turns. Only on
    // the western leg does the shore turn through 90° into Glass Inlet.
    const inlet = j.to === 2 || j.from === 2;
    const turn = inlet ? smoothstep(66, 101, t) : 0;
    const shore = -Math.PI + turn * Math.PI / 2;
    camera.up.set(0, 1, 0);
    camera.near = this.onDeck ? 0.035 : 0.25;
    if (this.onDeck) {
      const upper = this.view === 2, stern = this.view === 3;
      const end = sign * (stern ? -1 : 1);
      const yaw = this.yaw + (upper ? shore - frame.rotation.y : end > 0 ? 0 : Math.PI);
      const pitch = this.pitch - (upper ? 0.14 : stern ? 0.21 : 0.087);
      camera.position.set(0, upper ? 5.75 : FERRY_DECK + 1.61, end * (upper ? 5.76 : stern ? 9.54 : FERRY_BOW));
      camera.position.applyQuaternion(frame.quaternion).add(frame.position);
      target.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      if (!reduced) {
        target.applyQuaternion(frame.quaternion);
        camera.up.applyQuaternion(frame.quaternion);
      } else target.applyAxisAngle(camera.up, frame.rotation.y);
      target.add(camera.position);
      camera.fov = upper ? 58 : 66;
    } else {
      const open = smoothstep(0, 28, Math.min(t, j.duration - t));
      const sweep = reduced ? 0 : inlet
        ? 0.47 * Math.sin(t * 0.069) * open
        : 1.1 * smoothstep(8, 49, t) * (1 - smoothstep(60, 95, t)) - 0.42 * Math.sin(t * 0.082) * open;
      const yaw = this.yaw + shore + sweep + lerp(0.32, -0.32, turn);
      const down = clamp(0.16 + (reduced ? 0 : 0.18 * open) - this.pitch, Math.max(0.10, ferryElevation(j, yaw)), 1.22);
      const distance = 24.5 + open * 7;
      const d = distance * Math.cos(down);
      target.copy(frame.position);
      target.y += 2.65;
      camera.position.set(target.x - d * Math.sin(yaw), target.y + distance * Math.sin(down), target.z - d * Math.cos(yaw));
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(0.47 * Math.max(1, 1.41 / camera.aspect)));
    }
    camera.updateProjectionMatrix();
    camera.lookAt(target);
  }
}
