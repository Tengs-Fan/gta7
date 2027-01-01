// The cars parked along the kerbs farther off than the sim keeps them (sim/traffic.ts streamKerbs): a street's row goes on to
// where the eye loses it, and one that comes to life at KERB_NEAR has stood there all along. Each is its kind's far version
// in the shared part batches, so the rows add instances and next to no draws.

import * as THREE from 'three';
import { Vehicle } from '../sim/entities';
import type { VehicleKind } from '../sim/specs';
import { KERB_NEAR } from '../sim/traffic';
import type { ViewState } from '../sim/viewState';
import { kerbParking, type KerbParking } from '../world/kerbParking';
import type { AnyVehicleView, ClassViewPool } from './classViews';
import { VehiclePartBatches, type PartStyle } from './vehicleBatches';
import { farPaintMat } from './vehicleView';

interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Where it sits on the car. */
  at: THREE.Matrix4;
  how: 'part' | 'shaped' | 'box';
  style?: PartStyle;
  tint?: THREE.Color;
}

/** Takes down what a view draws instead of drawing it. */
class Recorder extends VehiclePartBatches {
  readonly parts: Part[] = [];

  override add(geometry: THREE.BufferGeometry, material: THREE.Material, at: THREE.Matrix4, style?: PartStyle, tint?: THREE.Color): void {
    this.parts.push({ geometry, material, at: at.clone(), how: 'part', style, tint: material === farPaintMat ? undefined : tint?.clone() });
  }

  override addShaped(geometry: THREE.BufferGeometry, material: THREE.Material, at: THREE.Matrix4): void {
    this.parts.push({ geometry, material, at: at.clone(), how: 'shaped' });
  }

  override addBox(material: THREE.Material, at: THREE.Matrix4, x: number, y: number, z: number): void {
    this.parts.push({ geometry: new THREE.BoxGeometry(), material, at: at.clone().scale(new THREE.Vector3(x, y, z)), how: 'box' });
  }
}

const SPHERE = 3.4;

export class KerbCars {
  private parking: KerbParking | null = null;
  private readonly kinds = new Map<VehicleKind, { view: AnyVehicleView; parts: Part[] }>();
  /** Which place a parked car stands in, for a network client, whose vehicles do not say. */
  private readonly places = new WeakMap<Vehicle, number>();
  private readonly here = new Set<number>();
  private readonly base = new THREE.Matrix4();
  private readonly m = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), SPHERE);
  private readonly tint = new THREE.Color();
  /** How many were drawn last frame. */
  drawn = 0;

  constructor(private readonly pool: ClassViewPool) {}

  /** Draws those within `range` m of the eye that the sim has not got standing there itself; `me`: where the player is. */
  draw(sim: ViewState, batches: VehiclePartBatches, frustum: THREE.Frustum, eye: THREE.Vector3, me: { x: number; z: number }, range: number): void {
    this.drawn = 0;
    const { cars, near } = (this.parking = kerbParking(sim.world));
    if (!cars.length) return;
    const traffic = (sim as { traffic?: { kerbCars: ReadonlyMap<number, Vehicle>; kerbGone: ReadonlySet<number> } }).traffic;
    if (!traffic) this.standing(sim);
    near(eye.x, eye.z, range, (i) => {
      const c = cars[i]!;
      this.sphere.center.set(c.x, 0.8, c.z);
      if (!frustum.intersectsSphere(this.sphere)) return;
      if (traffic ? traffic.kerbCars.has(i) || traffic.kerbGone.has(i) : this.here.has(i) || Math.hypot(me.x - c.x, me.z - c.z) < KERB_NEAR) return;
      this.drawn++;
      this.base.makeRotationY(c.heading).setPosition(c.x, 0, c.z);
      this.tint.setHex(c.color);
      for (const p of this.partsOf(c.kind)) {
        this.m.multiplyMatrices(this.base, p.at);
        if (p.how === 'box') batches.addBox(p.material, this.m, 1, 1, 1);
        else if (p.how === 'shaped') batches.addShaped(p.geometry, p.material, this.m);
        else batches.add(p.geometry, p.material, this.m, p.style, p.tint ?? this.tint);
      }
    });
  }

  private standing(sim: ViewState): void {
    this.here.clear();
    for (const v of sim.vehicles) {
      if (v.owner !== 'parked' || v.removed) continue;
      let at = this.places.get(v);
      if (at === undefined) {
        at = -1;
        this.parking!.near(v.pos.x, v.pos.z, 1, (i) => (at = i));
        this.places.set(v, at);
      }
      if (at >= 0) this.here.add(at);
    }
  }

  /** A parked car of this kind as its own far version draws it, about the origin. */
  private partsOf(kind: VehicleKind): readonly Part[] {
    let k = this.kinds.get(kind);
    if (!k) {
      const view = this.pool.acquire(kind);
      const v = new Vehicle(-1, kind, 0, 0, 0, 0, 0xffffff);
      v.owner = 'parked';
      view.bind(v);
      view.sync(v, 0, 0, 0, false);
      view.setDistant(true);
      view.group.updateMatrixWorld(true);
      const rec = new Recorder();
      rec.eye = new THREE.Vector3(0, 0, KERB_NEAR);
      view.drawParts(rec);
      // (The view stays bound: the parts are drawn with its materials.)
      this.kinds.set(kind, (k = { view, parts: rec.parts }));
      rec.dispose();
    }
    return k.parts;
  }
}
