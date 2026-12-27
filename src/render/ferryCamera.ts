// MV Kittiwake has a bow at each end. The world yaw always belongs to the
// same end, so paint, passengers and the gangway stay put at a reversal.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { CoastalFerryJob } from '../sim/activities/coastalFerry';
import { COASTAL_STOPS, FERRY_BOW, FERRY_DECK, type FerryPose } from '../world/coastalFerry';
import { HOP_BOW, HOP_DECK, HOP_STOPS } from '../world/harbourHop';
import { seaHeightAt, type SeaWaveUniforms } from './sea';

export function ferryFrame(frame: THREE.Object3D, p: FerryPose, back: boolean, sea: SeaWaveUniforms | null, hop = false): void {
  const { x, y, z, heel } = p;
  const h = p.heading + (back ? Math.PI : 0);
  const dx = Math.sin(h), dz = Math.cos(h);
  // Average the wave field over both hulls. A 24 m cat filters out
  // most of the chop. The lean is positive to port on a starboard turn.
  const l = hop ? 3.1 : 8, w = hop ? 1.7 : 2.7;
  const bow = seaHeightAt(sea, x + dx * l, z + dz * l);
  const aft = seaHeightAt(sea, x - dx * l, z - dz * l);
  const port = seaHeightAt(sea, x + dz * w, z - dx * w);
  const starboard = seaHeightAt(sea, x - dz * w, z + dx * w);
  frame.position.set(x, y + (bow + aft + port + starboard) * (hop ? 0.14 : 0.055), z);
  frame.rotation.set((aft - bow) * (hop ? 0.039 : 0.012), h, heel + (port - starboard) * (hop ? 0.061 : 0.029), 'YXZ');
}

/** As the orbit swings ashore lift it over the 3.7 m ticket canopies.
 * Shortening the boom there would put the lens inside the vessel.
 * Out on the sound, allow a waterline shot from just above the swell. */
export function ferryElevation(j: CoastalFerryJob, yaw: number): number {
  const port = (j.hop ? HOP_STOPS : COASTAL_STOPS)[j.elapsed < j.duration / 2 ? j.from : j.to]!;
  const distance = Math.hypot(port.x - j.pose.x, port.z - j.pose.z);
  const shore = Math.max(0, Math.cos(yaw - port.frame.rot));
  return -0.035 + 0.46 * shore * (1 - smoothstep(38, 69, distance));
}

// Stay wide of the bows. On the first crossing the sails slip past on the
// right and the island comes into view ahead. The next two frame the light,
// the working waterfront and finally the skyline from outside the harbour.
function hopAngle(index: number, t: number, reduced: boolean): number {
  if (reduced) return [3.57, 0.35, 2.12][index]!;
  if (index === 0) return 2.71 + 1.98 * smoothstep(9, 48, t);
  if (index === 1) return -0.84 + 1.68 * smoothstep(24, 65, t);
  return 1.93 + 0.73 * smoothstep(20, 68, t) + 0.76 * smoothstep(70, 103, t);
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
    const back = !j.hop && j.from > j.to;
    const bow = j.hop ? HOP_BOW : FERRY_BOW, deck = j.hop ? HOP_DECK : FERRY_DECK;
    const t = back ? j.duration - j.elapsed : j.elapsed;
    ferryFrame(frame, j.pose, back, sea, j.hop);
    // A braced stance at the travelling bow. The sea moves these points
    // with the hull even while the player has no walking velocity.
    const sign = back ? -1 : 1;
    this.deck.soles[0].set(sign * 0.134, deck + 0.006, sign * (bow + 0.076));
    this.deck.soles[1].set(-sign * 0.134, deck + 0.006, sign * (bow - 0.076));
    for (const sole of this.deck.soles) sole.applyQuaternion(frame.quaternion).add(frame.position);
    // Track the coast rather than yawing around on the turns. Only on
    // the western leg does the shore turn through 90° into Glass Inlet.
    const inlet = !j.hop && (j.to === 2 || j.from === 2);
    const turn = inlet ? smoothstep(66, 101, t) : 0;
    const shore = j.hop ? hopAngle(j.index, t, reduced) : -Math.PI + turn * Math.PI / 2;
    camera.up.set(0, 1, 0);
    camera.near = this.onDeck ? 0.035 : 0.25;
    if (this.onDeck) {
      const upper = this.view === 2, stern = this.view === 3;
      const end = sign * (stern ? -1 : 1);
      const yaw = this.yaw + (upper ? shore - frame.rotation.y : end > 0 ? 0 : Math.PI);
      const pitch = this.pitch - (upper ? 0.14 : stern ? 0.21 : 0.087);
      const endZ = j.hop ? (upper ? 0.68 : bow) : (upper ? 5.76 : stern ? 9.54 : bow);
      camera.position.set(0, upper ? (j.hop ? 4.76 : 5.75) : deck + 1.61, end * endZ);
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
      const sweep = reduced || j.hop ? 0 : inlet
        ? 0.47 * Math.sin(t * 0.069) * open
        : 1.1 * smoothstep(8, 49, t) * (1 - smoothstep(60, 95, t)) - 0.42 * Math.sin(t * 0.082) * open;
      const yaw = this.yaw + shore + (j.hop ? 0 : sweep + lerp(0.32, -0.32, turn));
      const down = clamp(0.16 + (reduced ? 0 : 0.18 * open) - this.pitch, Math.max(0.10, ferryElevation(j, yaw)), 1.22);
      const distance = j.hop ? 11.7 + open * 3.2 : 24.5 + open * 7;
      const d = distance * Math.cos(down);
      target.copy(frame.position);
      target.y += j.hop ? 2.1 : 2.65;
      camera.position.set(target.x - d * Math.sin(yaw), target.y + distance * Math.sin(down), target.z - d * Math.cos(yaw));
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(0.47 * Math.max(1, 1.41 / camera.aspect)));
    }
    camera.updateProjectionMatrix();
    camera.lookAt(target);
  }
}
