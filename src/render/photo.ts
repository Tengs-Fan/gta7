// A still camera on the frozen world. The chase camera keeps its spring, input,
// seat and scope state. Only its Three.js lens is borrowed until the screen closes.
import * as THREE from 'three';
import { clamp, wrapAngle } from '../core/math';
import type { Character } from '../sim/entities';
import { blocksCamera, makeRayHit } from '../world/colliders';
import type { ViewState } from '../sim/viewState';
import { floorAt, type CameraController } from './camera';

export interface PhotoSession {
  lens: PhotoCamera;
  canvas: HTMLCanvasElement;
  framedPostcard?: () => number | null;
  draw(): void;
  close(): void;
}

const SKIN = 0.28;
const UP = 1.43;

export class PhotoCamera {
  private readonly saved: THREE.PerspectiveCamera;
  private readonly hit = makeRayHit();
  private readonly direction = new THREE.Vector3();
  private readonly range: number;
  private readonly eye: number;
  private readonly nose: number;
  readonly subject = new THREE.Vector3();
  forward = false;
  hidePlayer = false;
  yaw = 0;
  pitch = 0;
  zoom = 1;
  shiftX = 0;
  shiftY = 0;

  constructor(private readonly ctl: CameraController, private readonly sim: ViewState, private readonly p: Character) {
    const camera = ctl.camera;
    this.saved = new THREE.PerspectiveCamera().copy(camera, false);
    const car = p.vehicle;
    const pos = car?.pos ?? p.pos;
    const swimming = p.state === 'swimming';
    const floor = floorAt(sim.world, pos.x, pos.z, pos.y);
    const height = car ? Math.max(1, car.spec.height * 0.64) : swimming ? 0.3 : 1.1 * p.appearance.height;
    this.subject.set(pos.x, Math.max(floor + 0.05, pos.y + height), pos.z);
    this.range = car ? Math.max(5, car.spec.length * 1.6) : 4.3;
    this.eye = Math.max(this.subject.y, pos.y + (car ? Math.max(1.85, car.spec.height + 0.45) : swimming ? 0.55 : 1.6 * p.appearance.height));
    this.nose = car ? car.spec.length * 0.55 : 0;
    this.reset();
  }

  reset(): void {
    const d = this.saved.getWorldDirection(this.direction);
    this.yaw = Math.atan2(d.x, d.z);
    this.pitch = clamp(Math.asin(d.y), -1.3, 0.12);
    this.zoom = 1;
    this.shiftX = this.shiftY = 0;
    this.forward = false;
  }

  /** Movement is in fractions of the width and height of the image. */
  move(x: number, y: number, frame: boolean): void {
    if (frame) {
      this.shiftX = clamp(this.shiftX + x, -0.42, 0.42);
      this.shiftY = clamp(this.shiftY + y, -0.42, 0.42);
    } else {
      this.yaw = wrapAngle(this.yaw - x * 1.8 * this.ctl.camera.aspect / this.zoom);
      this.pitch = clamp(this.pitch - y * 1.8 / this.zoom, -UP, this.forward ? UP : 0.19);
    }
  }

  magnify(steps: number): void {
    this.zoom = clamp(this.zoom * 2 ** (steps / 4), 0.75, 5);
  }

  toggleView(): void {
    this.forward = !this.forward;
    if (!this.forward) this.pitch = Math.min(0.19, this.pitch);
  }

  /** Shorten the boom at the first wall, bridge deck, bank or patch of rising ground. */
  private reach(from: THREE.Vector3, d: THREE.Vector3, length: number): number {
    if (this.sim.world.grid.raycast(from.x, from.y, from.z, d.x, d.y, d.z, length + SKIN, this.hit, blocksCamera)) {
      length = Math.max(0, this.hit.t - SKIN);
    }
    const vehicle = this.ctl.vehicleHit(this.sim, from, d, length + SKIN, 0, this.p.vehicle);
    length = Math.min(length, Math.max(0, vehicle - SKIN));
    for (let s = 0; s < length;) {
      const next = Math.min(length, s + 0.1);
      if (from.y + d.y * next < floorAt(this.sim.world, from.x + d.x * next, from.z + d.z * next, this.subject.y)) return s;
      s = next;
    }
    return length;
  }

  apply(): void {
    const cam = this.ctl.camera;
    const pos = cam.position.copy(this.subject);
    const d = this.direction;
    this.hidePlayer = this.forward;
    if (this.forward) {
      // On a vehicle, just over the bonnet. Under cover stop below the ceiling.
      pos.y += this.reach(pos, d.set(0, 1, 0), this.eye - pos.y);
      if (this.nose > 0) {
        d.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        pos.addScaledVector(d, this.reach(pos, d, this.nose));
      }
    } else {
      const flat = Math.cos(this.pitch);
      d.set(-Math.sin(this.yaw) * flat, -Math.sin(this.pitch), -Math.cos(this.yaw) * flat);
      const reach = this.reach(pos, d, this.range);
      pos.addScaledVector(d, reach);
      this.hidePlayer = reach < 0.6;
    }
    cam.rotation.set(this.pitch, this.yaw + Math.PI, 0, 'YXZ');
    cam.near = 0.1;
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(29)) / this.zoom));
    // Lens shift keeps the horizon level and the boom fixed when composing off-centre.
    cam.setViewOffset(cam.aspect, 1, this.shiftX * cam.aspect, this.shiftY, cam.aspect, 1);
    cam.updateMatrixWorld();
  }

  restore(): void {
    const cam = this.ctl.camera;
    const aspect = cam.aspect; // the window may have changed size
    cam.copy(this.saved, false);
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
