// A still camera on the frozen world. The chase camera keeps its spring, input,
// seat and scope state. Only its Three.js lens is borrowed until the screen closes.
import * as THREE from 'three';
import { clamp, wrapAngle } from '../core/math';
import type { Character } from '../sim/entities';
import { blocksCamera, makeRayHit } from '../world/colliders';
import type { ViewState } from '../sim/viewState';
import { DRIVER_DOWN, DRIVER_PAN, DRIVER_UP } from './driverCamera';
import { ferryElevation } from './ferryCamera';
import { floorAt, grottoStop, nearGrotto, PERCH_NEAR_PLANE, type CameraController } from './camera';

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
  private readonly flying: boolean;
  readonly driver: CameraController['driverLens'];
  private readonly viewYaw: number;
  private readonly viewPitch: number;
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
    this.driver = ctl.driverLens;
    this.saved = new THREE.PerspectiveCamera().copy(camera, false);
    const dir = this.saved.getWorldDirection(this.direction);
    this.viewYaw = Math.atan2(dir.x, dir.z);
    this.viewPitch = Math.asin(dir.y);
    const job = sim.activities.job;
    this.flying = (p.state === 'inFlight' && (job?.kind !== 'coastalFerry' || job.elapsed >= 0)) || ctl.lookout.active;
    if (this.flying) {
      const seat = job?.kind === 'skyTram' ? ctl.tram : job?.kind === 'meridian' ? ctl.meridian : job?.kind === 'coastalFerry' ? ctl.ferry : ctl.flight;
      this.subject.copy(ctl.lookout.active ? camera.position : seat.frame.position);
      this.subject.y += job?.kind === 'coastalFerry' && !job.hop ? 2.65 : 2.1;
      this.range = Math.max(job?.kind === 'coastalFerry' ? (job.hop ? 12 : 28) : 22, this.subject.distanceTo(camera.position));
      this.eye = this.subject.y;
      this.nose = 0;
      this.reset();
      return;
    }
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
    this.yaw = this.viewYaw;
    this.forward = this.flying || !!this.driver;
    this.pitch = this.forward ? this.viewPitch : clamp(this.viewPitch, -1.3, 0.12);
    this.zoom = 1;
    this.shiftX = this.shiftY = 0;
  }

  /** Movement is in fractions of the width and height of the image. */
  move(x: number, y: number, frame: boolean): void {
    if (frame) {
      this.shiftX = clamp(this.shiftX + x, -0.42, 0.42);
      this.shiftY = clamp(this.shiftY + y, -0.42, 0.42);
    } else {
      this.yaw -= x * 1.8 * this.ctl.camera.aspect / this.zoom;
      if (this.forward && this.driver) {
        const centre = this.viewYaw - this.driver.pan, level = this.viewPitch - this.driver.pitch;
        this.yaw = clamp(this.yaw, centre - DRIVER_PAN, centre + DRIVER_PAN);
        this.pitch = clamp(this.pitch - y * 1.8 / this.zoom, level + DRIVER_DOWN, level + DRIVER_UP);
        return;
      }
      this.yaw = wrapAngle(this.yaw);
      this.pitch = clamp(this.pitch - y * 1.8 / this.zoom, -UP, this.forward ? UP : 0.19);
    }
  }

  magnify(steps: number): void {
    this.zoom = clamp(this.zoom * 2 ** (steps / 4), 0.75, 5);
  }

  toggleView(): void {
    this.forward = !this.forward;
    if (!this.forward) this.pitch = Math.min(0.19, this.pitch);
    else if (this.driver) {
      const centre = this.viewYaw - this.driver.pan;
      this.yaw = centre + wrapAngle(this.yaw - centre);
      this.move(0, 0, false);
    }
  }

  /** Shorten the boom at the first wall, bridge deck, bank or patch of rising ground. */
  private reach(from: THREE.Vector3, d: THREE.Vector3, length: number): number {
    if (this.sim.world.grid.raycast(from.x, from.y, from.z, d.x, d.y, d.z, length + SKIN, this.hit, blocksCamera)) {
      length = Math.max(0, this.hit.t - SKIN);
    }
    const vehicle = this.ctl.vehicleHit(this.sim, from, d, length + SKIN, 0, this.p.vehicle);
    length = Math.min(length, Math.max(0, vehicle - SKIN));
    if (nearGrotto(this.sim.world, from)) length = grottoStop(from, d, length, SKIN);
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
    // The outside ride views borrow the same lens as a window seat,
    // but the passenger is visible from the tracking shot.
    const job = this.sim.activities.job, trip = job?.kind;
    const pitch = !this.forward && this.flying && job?.kind === 'coastalFerry'
      ? Math.min(this.pitch, -ferryElevation(job, this.yaw)) : this.pitch;
    const outside = (trip === 'skyTram' && !this.ctl.tram.cabin) || (trip === 'coastalFerry' && !this.ctl.ferry.onDeck);
    this.hidePlayer = this.forward && !this.driver && !outside;
    const fromSeat = this.forward && (this.flying || this.driver);
    if (this.forward && this.driver) {
      this.driver.lens.frame(cam, this.driver.pan + this.yaw - this.viewYaw, this.driver.pitch + this.pitch - this.viewPitch);
    } else if (fromSeat) {
      // Match the vehicle bank and eye position on entry.
      pos.copy(this.saved.position);
      cam.quaternion.copy(this.saved.quaternion);
      cam.rotateOnWorldAxis(d.set(0, 1, 0), this.yaw - this.viewYaw);
      cam.rotateX(this.pitch - this.viewPitch);
    } else if (this.forward) {
      // On a vehicle, just over the bonnet. Under cover stop below the ceiling.
      pos.y += this.reach(pos, d.set(0, 1, 0), this.eye - pos.y);
      if (this.nose > 0) {
        d.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        pos.addScaledVector(d, this.reach(pos, d, this.nose));
      }
    } else {
      const flat = Math.cos(pitch);
      d.set(-Math.sin(this.yaw) * flat, -Math.sin(pitch), -Math.cos(this.yaw) * flat);
      const reach = this.reach(pos, d, this.range);
      pos.addScaledVector(d, reach);
      this.hidePlayer = reach < 0.6;
    }
    if (!fromSeat) cam.rotation.set(pitch, this.yaw + Math.PI, 0, 'YXZ');
    if (!this.forward || !this.driver) cam.near = fromSeat ? this.saved.near : nearGrotto(this.sim.world, pos) ? PERCH_NEAR_PLANE : 0.1;
    const halfFov = fromSeat ? this.saved.fov / 2 : 29;
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(halfFov)) / this.zoom));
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
