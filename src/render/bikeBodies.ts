// The motorbikes built by scripts/assets/bikes (veh.bike.*): each file holds three levels of the bike's bodywork and
// running gear, of the parts that steer (in the steering head's frame) and of both wheels (about their axles), one
// primitive a finish. This turns them into the few geometries BikeView draws: the paint, the fittings (every other
// finish in its colour of the fittings atlas, with the lamps' lenses and the plate), the smoked screen, and the wheels.

import * as THREE from 'three';
import type { VehicleKind } from '../sim/specs';
import { assets } from './assets';
import { bikeModel, headFrame, type LensPlace } from './bikeModels';
import { LAMP_ID } from './vehicleGeometry';
import { LENS_UV, PLATE_UV } from './vehicleModels';
import { FINISH_UV } from './vehicleTextures';

/** One near level's draws; the steering parts are in the steering head's frame, the wheels about their axles. */
export interface BikeLevel {
  paint: THREE.BufferGeometry;
  fittings: THREE.BufferGeometry;
  glass: THREE.BufferGeometry | null;
  steerPaint: THREE.BufferGeometry;
  steer: THREE.BufferGeometry;
  /** Tyre and rim in one, front and rear. */
  wheels: [THREE.BufferGeometry, THREE.BufferGeometry];
}

export interface BikeBody {
  id: string;
  fine: BikeLevel;
  near: BikeLevel;
  /** A wreck's wheels: the tyres burnt off. */
  rims: [THREE.BufferGeometry, THREE.BufferGeometry];
  /** The whole bike at rest, in its own frame. */
  farPaint: THREE.BufferGeometry;
  farFittings: THREE.BufferGeometry;
  shadow: THREE.BufferGeometry;
  /** The lenses' middles and sizes (in the steering head's frame when they sit on the bars): the far lamps, the glows. */
  headLamps: LensPlace[];
  tailLamp: LensPlace;
}

type Group = 'body' | 'steer' | 'wheelF' | 'wheelR';
type Pair = [number, number];

/** What a geometry takes of the file: the paint, the screen, or the rest; a wreck's rims leave the rubber out. */
const PICK = {
  paint: (n: string) => n === 'paint',
  glass: (n: string) => n === 'glass',
  fittings: (n: string) => n !== 'paint' && n !== 'glass',
  rim: (n: string) => n !== 'rubber' && n !== 'gap',
  all: () => true,
} as const;

class Builder {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly t: number[] = [];
  private readonly l: number[] = [];
  private readonly index: number[] = [];

  constructor(private readonly scene: THREE.Object3D, private readonly lamps: { head: Pair; tail: Pair }) {}

  /** Adds the finishes `pick` takes of a group of level `k`, both halves, placed by `at`. */
  add(k: number, group: Group, pick: (finish: string) => boolean, at?: THREE.Matrix4): this {
    const prefix = `L${k}${group}`;
    const place = new THREE.Matrix4();
    const turn = new THREE.Matrix3();
    const v = new THREE.Vector3();
    const m = new THREE.Vector3();
    const flip = new THREE.Matrix4().makeScale(-1, 1, 1);
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const host = o.name.startsWith(prefix) ? o.name : (o.parent?.name ?? '');
      const finish = (o.material as THREE.Material).name;
      if (!host.startsWith(prefix) || !pick(finish)) return;
      const g = o.geometry as THREE.BufferGeometry;
      const [pos, nor, uv, idx] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv') as THREE.BufferAttribute | undefined, g.getIndex()!];
      const lens = finish === 'head' || finish === 'tail';
      for (const side of host.includes('half') ? [1, -1] : [1]) {
        place.copy(o.matrixWorld);
        if (side < 0) place.premultiply(flip);
        if (at) place.premultiply(at);
        turn.getNormalMatrix(place);
        const base = this.p.length / 3;
        const id = lens ? (finish === 'head' ? (side > 0 ? LAMP_ID.headLeft : LAMP_ID.headRight) : side > 0 ? LAMP_ID.tailLeft : LAMP_ID.tailRight) : 0;
        const aspect = lens ? this.lamps[finish][0] / this.lamps[finish][1] : 0;
        const swatch = lens ? LENS_UV[id]! : (FINISH_UV[finish] ?? FINISH_UV.plastic!);
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(place);
          m.fromBufferAttribute(nor, i).applyMatrix3(turn).normalize();
          this.p.push(v.x, v.y, v.z);
          this.n.push(m.x, m.y, m.z);
          if (finish === 'plate' && uv) this.t.push(PLATE_UV[0] + uv.getX(i) * (PLATE_UV[1] - PLATE_UV[0]), PLATE_UV[2] + uv.getY(i) * (PLATE_UV[3] - PLATE_UV[2]));
          // (The screen: planar coordinates, as the cars' windows.)
          else if (finish === 'glass') this.t.push((v.z + v.x) * 0.9, v.y * 0.9);
          else this.t.push(swatch[0], swatch[1]);
          if (lens && uv) this.l.push(id, uv.getX(i), uv.getY(i), aspect);
          else this.l.push(0, 0, 0, 0);
        }
        for (let i = 0; i < idx.count; i += 3) {
          const [a, b, c] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
          if (side > 0) this.index.push(base + a, base + b, base + c);
          else this.index.push(base + a, base + c, base + b);
        }
      }
    });
    return this;
  }

  /** The geometry, or null when nothing was taken; `paint`: with the paint's vertex tone, else with the lenses' places. */
  build(paint = false): THREE.BufferGeometry | null {
    if (this.index.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    if (paint) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.p.length).fill(1), 3));
    else g.setAttribute('lamp', new THREE.Float32BufferAttribute(this.l, 4));
    g.setIndex(this.index);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** The middles and sizes of the lenses of `finish` on group `group`, one a side or one across the middle. */
function lensPlaces(scene: THREE.Object3D, finish: 'head' | 'tail', group: Group): LensPlace[] {
  const g = new Builder(scene, { head: [1, 1], tail: [1, 1] }).add(0, group, (n) => n === finish).build();
  if (!g) return [];
  const p = g.getAttribute('position');
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) if (v.fromBufferAttribute(p, i).x >= 0) box.expandByPoint(v);
  const facing = finish === 'head' ? 1 : -1;
  const single = box.min.x < 0.01;
  const x0 = single ? -box.max.x : box.min.x;
  const size = new THREE.Vector3(box.max.x - x0, box.max.y - box.min.y, 0.02);
  const at = new THREE.Vector3((x0 + box.max.x) / 2, (box.min.y + box.max.y) / 2, facing > 0 ? box.max.z : box.min.z);
  const place = (side: number): LensPlace => ({ at: at.clone().setX(side * at.x), size, yaw: 0, facing });
  return single ? [place(1)] : [place(1), place(-1)];
}

const built = new Map<string, BikeBody>();

/** The kind's own bike, or null when its file is not loaded (then bikeModels' procedural one is drawn). */
export function bikeBody(kind: VehicleKind): BikeBody | null {
  const id = `veh.bike.${kind}`;
  const t = assets.model(id);
  if (!t) return null;
  const key = `${id}:${t.scene.uuid}`;
  let b = built.get(key);
  if (!b) built.set(key, (b = make(kind, id, t.scene)));
  return b;
}

function make(kind: VehicleKind, id: string, scene: THREE.Object3D): BikeBody {
  scene.updateMatrixWorld(true);
  const m = bikeModel(kind);
  const lamps = scene.userData.lamps as { head: Pair; tail: Pair };
  const from = (): Builder => new Builder(scene, lamps);
  const level = (k: number): BikeLevel => ({
    paint: from().add(k, 'body', PICK.paint).build(true)!,
    fittings: from().add(k, 'body', PICK.fittings).build()!,
    glass: from().add(k, 'body', PICK.glass).build(),
    steerPaint: from().add(k, 'steer', PICK.paint).build(true)!,
    steer: from().add(k, 'steer', PICK.fittings).build()!,
    wheels: [from().add(k, 'wheelF', PICK.all).build()!, from().add(k, 'wheelR', PICK.all).build()!],
  });
  const steer = headFrame(m.headY, m.headZ, m.rake);
  const front = steer.clone().multiply(new THREE.Matrix4().makeTranslation(0, -m.forkLen, 0));
  const rear = new THREE.Matrix4().makeTranslation(0, m.wheelR, m.rearZ);
  const whole = (pick: (n: string) => boolean): Builder => from().add(2, 'body', pick).add(2, 'steer', pick, steer).add(2, 'wheelF', pick, front).add(2, 'wheelR', pick, rear);
  const heads = lensPlaces(scene, 'head', 'body');
  return {
    id,
    fine: level(0),
    near: level(1),
    rims: [from().add(1, 'wheelF', PICK.rim).build()!, from().add(1, 'wheelR', PICK.rim).build()!],
    farPaint: whole(PICK.paint).build(true)!,
    farFittings: whole((n) => n !== 'paint').build()!,
    shadow: whole(PICK.all).build()!,
    headLamps: heads.length > 0 ? heads : lensPlaces(scene, 'head', 'steer'),
    tailLamp: lensPlaces(scene, 'tail', 'body')[0]!,
  };
}
