import * as THREE from 'three';
import type { Vehicle } from '../sim/entities';
import { likeOf, type VehicleKind } from '../sim/specs';
import type { DriverMount } from './driverCamera';
import { cabinLayout, type VehicleView } from './vehicleView';
import { DriverWheel } from './driverWheel';
import { DriverWindscreen } from './driverWindscreen';
import { DriverMirror } from './driverMirror';
import { DriverDash } from './driverDash';
import { DriverGauges } from './driverGauges';
import { WHEEL_LOCK } from './crowd';
import { omitCabinFromHistory } from './waterMirror';

/** The close interior travels inside the actual exterior model. */
export class DriverCabin implements DriverMount {
  readonly group = new THREE.Group();
  readonly frame = this.group.matrix;
  readonly layout;
  readonly wheel;
  readonly mirror: DriverMirror;
  private readonly rim: DriverWheel;
  private readonly gauges: DriverGauges;
  private readonly dash: DriverDash;
  private readonly glass: DriverWindscreen;

  get sound() { return this.glass.sound; }

  private readonly centre = new THREE.Vector3();

  /** Keep a margin for the gear, the outer two speed digits and the radar. */
  canReadDials(eye: THREE.Camera): boolean {
    const p = this.centre.setFromMatrixPosition(this.gauges.group.matrixWorld).project(eye);
    return p.z > -1 && p.z < 1 && Math.abs(p.x) < 0.67 && Math.abs(p.y) < 0.74;
  }

  constructor(readonly kind: VehicleKind) {
    const layout = this.layout = cabinLayout(kind)!;
    const w = this.wheel = layout.wheel;
    this.group.matrixAutoUpdate = false;
    this.group.name = 'driver';
    this.mirror = new DriverMirror(kind);
    this.rim = new DriverWheel(kind, w);
    this.gauges = new DriverGauges(kind);
    this.gauges.group.position.set(w.x, w.y + (likeOf(kind) === 'pickup' ? -0.008 : 0.007), w.z + 0.245);
    this.gauges.group.rotation.x = 0.17;
    this.dash = new DriverDash(kind, layout, this.gauges.group.position);
    this.glass = new DriverWindscreen(kind, layout);
    this.group.add(this.rim.group, this.gauges.group, this.dash.group, this.glass.group, this.mirror.group);
    omitCabinFromHistory(this.group);
  }

  sync(v: Vehicle, view: VehicleView, dt: number, rain: number, night: number, time: number, station = 'RADIO OFF', key?: THREE.Vector3): void {
    this.frame.copy(view.group.matrix);
    this.group.matrixWorldNeedsUpdate = true;
    this.rim.sync(THREE.MathUtils.clamp(v.steer, -1, 1) * WHEEL_LOCK, night);
    this.gauges.sync(v, night, time, view.signals);
    this.dash.sync(night, station, v.reversing || v.forwardSpeed < -0.5, key);
    this.glass.sync(v, dt, rain, night, time);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.mirror.dispose();
    this.rim.dispose();
    this.gauges.dispose();
    this.dash.dispose();
    this.glass.dispose();
  }
}
