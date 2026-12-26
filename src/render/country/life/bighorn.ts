// One skin and one contact shadow per animal. The skeleton stays in local
// space so the fine details of the eye still line up kilometres from origin.
import * as THREE from 'three';
import { clamp, clamp01, lerp, smoothstep, TAU } from '../../../core/math';
import { BODY, EAR, EYE, HEAD, JAW, LEG, NECK, TAIL, bighornGeometry, bighornMaterial, legPoints, pivots } from './bighornArt';

export interface BighornPose {
  /** Seconds and radians respectively. One cycle is a stride of all four feet. */
  time: number;
  phase: number;
  speed: number;
  /** In radians. Ground rises towards +z for pitch and +x for roll. */
  pitch: number;
  roll: number;
  graze: number;
  /** Positive looks to local +x. */
  look: number;
  alert: number;
  /** Ground height at each stance point relative to the group's y, including slope. */
  feet?: readonly [number, number, number, number];
}

const size = (ram: boolean) => ram ? 1 : 0.84;

/** Metres per full gait cycle. At a sprint the lamb takes quicker strides
 * once the rear toes would otherwise catch up to the forefeet. */
export function bighornStride(speed: number, ram: boolean): number {
  const scale = size(ram);
  return Math.min(2.24 * scale, 0.58 * scale + 0.27 * speed);
}

const V = THREE.Vector3;
const X = new V(1, 0, 0), UP = new V(0, 1, 0), DOWN = new V(0, -1, 0);
const dir = new V(), side = new V(), tilt = new THREE.Quaternion();

// Solve in the plane through the hoof and shoulder. Place the lower leg
// first, allowing the knee to unfold as the animal reaches. The two upper
// segments then meet at an elbow (behind) or stifle (in front).
class Limb {
  private readonly points: THREE.Vector3[];
  private readonly lengths: [number, number, number];
  private readonly bones: THREE.Bone[];
  private readonly bend: number;
  private readonly front: boolean;
  private readonly shoulder = new V();
  private readonly elbow = new V();
  private readonly knee = new V();
  readonly sole: THREE.Vector3;
  readonly contact = new V();
  height = 0;

  constructor(private readonly index: number, bones: THREE.Bone[]) {
    this.front = index < 2;
    this.points = legPoints(index);
    const [shoulder, elbow, knee, ankle] = this.points;
    this.lengths = [shoulder.distanceTo(elbow), elbow.distanceTo(knee), knee.distanceTo(ankle)];
    this.sole = this.points[4]!;
    const base = LEG + 4 * index;
    this.bones = bones.slice(base, base + 4);
    const angle = (b: THREE.Vector3) => Math.atan2(b.z - ankle.z, b.y - ankle.y);
    this.bend = angle(knee) - angle(shoulder);
    for (let k = 0; k < 3; k++) this.link(k, this.points[k]!, this.points[k + 1]!);
    this.bones[3]!.position.copy(ankle);
  }

  private link(i: number, a: THREE.Vector3, b: THREE.Vector3): void {
    const bone = this.bones[i]!;
    bone.position.copy(a);
    dir.subVectors(b, a);
    bone.scale.y = dir.length() / this.lengths[i]!;
    bone.quaternion.setFromUnitVectors(DOWN, dir.normalize());
  }

  pose(body: THREE.Bone, cycle: number, stride: number, move: number, trot: number, run: number,
    floor: number, slope: number, ground: THREE.Vector3): void {
    // Four separate beats at a walk, diagonal pairs at a trot, then the
    // forefeet land a fraction of a stride apart after a bounding push.
    const offset = (this.index % 2) * lerp(0.5, 0.117, run) + (this.front ? 0 : lerp(0.75, 0.5, trot));
    const t = cycle - offset - Math.floor(cycle - offset);
    const planted = 0.626 - 0.17 * trot - 0.171 * run;
    const swing = clamp01((t - planted) / (1 - planted));
    // In contact, the foot travels backwards at exactly the animal's speed.
    const z = stride * (planted / 2 - t + smoothstep(0, 1, swing));
    const lift = move * Math.sin(Math.PI * swing);
    this.height = (0.083 + 0.033 * trot + 0.051 * run) * lift;
    this.contact.set(this.sole.x, floor + z * slope, this.sole.z + z);
    const foot = this.bones[3]!;
    tilt.setFromAxisAngle(X, lift * (0.56 - 0.86 * swing));
    foot.quaternion.setFromUnitVectors(UP, ground).multiply(tilt);
    const ankle = foot.position.copy(this.points[3]!).sub(this.sole).applyQuaternion(foot.quaternion).add(this.sole);
    ankle.y += this.contact.y + this.height;
    ankle.z += z;

    const root = this.shoulder.copy(this.points[0]!).sub(pivots[BODY]!).applyMatrix4(body.matrix);
    // The scapula slides over the ribs as the leg reaches forward.
    root.z += (this.front ? 0.19 : 0.1) * z;
    const [a, b, c] = this.lengths;
    const reach = root.distanceTo(ankle);
    const limit = Math.acos(clamp((reach * reach + c * c - (a + b) ** 2) / (2 * c * reach), -1, 1));
    const swingBend = lift * (this.front ? 0.54 : -0.52);
    const angle = Math.atan2(root.z - ankle.z, root.y - ankle.y) + clamp(this.bend + swingBend, -limit, limit);
    const dx = (root.x - ankle.x) * c / reach;
    const shin = Math.sqrt(Math.max(0, c * c - dx * dx));
    const knee = this.knee.set(ankle.x + dx, ankle.y + shin * Math.cos(angle), ankle.z + shin * Math.sin(angle));
    const d = dir.subVectors(knee, root).length();
    dir.normalize();
    const along = (d * d + a * a - b * b) / (2 * d);
    const h = Math.sqrt(Math.max(0, a * a - along * along));
    side.set(0, dir.z, -dir.y).normalize();
    const elbow = this.elbow.copy(root).addScaledVector(dir, along).addScaledVector(side, this.front ? -h : h);
    this.link(0, root, elbow);
    this.link(1, elbow, knee);
    this.link(2, knee, ankle);
  }
}

// On shaded rock and graphics tiers without shadows, the feet still meet
// the shelf. Five feathered patches share a single small, unlit geometry.
const patch = [new V(0, 1, 0)];
const edges = 12, shadeIndex: number[] = [];
for (const radius of [0.46, 1]) for (let i = 0; i < edges; i++) {
  const a = -TAU * i / edges;
  patch.push(new V(radius * Math.cos(a), radius < 1 ? 0.43 : 0, radius * Math.sin(a)));
}
for (let k = 0; k < 5; k++) {
  const c = k * patch.length;
  for (let i = 0; i < edges; i++) {
    const a = c + 1 + i, b = c + 1 + (i + 1) % edges;
    shadeIndex.push(c, a, b, a, a + edges, b, b, a + edges, b + edges);
  }
}

let shadeMaterial: THREE.MeshBasicMaterial | undefined;
class ContactShade extends THREE.BufferGeometry {
  private readonly xyz = new THREE.BufferAttribute(new Float32Array(5 * patch.length * 3), 3);
  private readonly tint = new THREE.BufferAttribute(new Float32Array(5 * patch.length * 3), 3);

  constructor() {
    super();
    this.setAttribute('position', this.xyz.setUsage(THREE.DynamicDrawUsage));
    this.setAttribute('color', this.tint.setUsage(THREE.DynamicDrawUsage));
    this.setIndex(shadeIndex);
    this.boundingSphere = new THREE.Sphere(new V(), 1.45);
  }

  update(limbs: Limb[], sx: number, sz: number): void {
    let i = 0;
    for (let k = 0; k < 5; k++) {
      const limb = limbs[k];
      const center = limb?.contact;
      // A small clearance across the terrain's triangle edges.
      const y = (center?.y ?? 0) + 0.004;
      const dark = limb ? 0.58 * (1 - smoothstep(0, 0.124, limb.height)) : 0.31;
      for (const point of patch) {
        const dx = point.x * (limb ? 0.117 : 0.49), dz = point.z * (limb ? 0.165 : 0.83);
        const f = 1 - dark * point.y;
        this.xyz.setXYZ(i, (center?.x ?? 0) + dx, y + dx * sx + dz * sz, (center?.z ?? 0) + dz);
        this.tint.setXYZ(i++, f, f, f);
      }
    }
    this.xyz.needsUpdate = this.tint.needsUpdate = true;
  }
}

// One skin of each shape and a shared material, including for distant views.
const shapes = new Map<string, THREE.BufferGeometry>();
let hide: THREE.MeshStandardMaterial | undefined;
let flock = 0;

export class BighornModel {
  readonly group = new THREE.Group();
  /** −x front, +x front, −x rear, +x rear, in metres. */
  readonly stance: readonly { x: number; z: number }[];
  private readonly rig = new THREE.Group();
  private readonly bones = Array.from({ length: LEG + 16 }, () => new THREE.Bone());
  private readonly limbs: Limb[];
  private readonly mesh: THREE.SkinnedMesh;
  private readonly ground = new V();
  private readonly contact = new ContactShade();
  private readonly scale: number;
  private readonly midStance: number;

  constructor(private readonly ram: boolean, young = false) {
    this.scale = size(ram);
    for (const [i, bone] of this.bones.entries()) {
      if (i === BODY || i >= LEG) this.rig.add(bone);
      else {
        const parent = i === HEAD ? NECK : i === NECK || i === TAIL ? BODY : HEAD;
        this.bones[parent]!.add(bone);
        bone.position.copy(pivots[i]!).sub(pivots[parent]!);
      }
    }
    this.bones[BODY]!.position.copy(pivots[BODY]!);
    this.limbs = Array.from({ length: 4 }, (_, i) => new Limb(i, this.bones));
    this.stance = this.limbs.map(({ sole }) => ({ x: sole.x * this.scale, z: sole.z * this.scale }));
    this.midStance = (this.limbs[0]!.sole.z + this.limbs[2]!.sole.z) / 2;
    this.rig.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    const type = ram ? 'ram' : young ? 'yearling' : 'ewe';
    if (young) this.bones[HEAD]!.scale.set(1.072, 1.068, 0.928);
    const geometry = shapes.get(type) ?? bighornGeometry(ram, young);
    shapes.set(type, geometry);
    const mesh = this.mesh = new THREE.SkinnedMesh(geometry, hide ??= bighornMaterial());
    mesh.name = this.group.name = geometry.name;
    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.boundingSphere = new THREE.Sphere(new V(0, 0.75, 0.11), 1.68);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.scale.setScalar(this.scale);
    const shade = new THREE.Mesh(this.contact, shadeMaterial ??= new THREE.MeshBasicMaterial({
      name: 'bighorn-contact', vertexColors: true, transparent: true, depthWrite: false, fog: false,
      toneMapped: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    }));
    shade.name = 'bighorn-contact';
    shade.scale.setScalar(this.scale);
    this.group.add(mesh, shade);
    flock++;
  }

  pose(p: BighornPose): void {
    const speed = p.speed / this.scale;
    const move = smoothstep(0, 0.38, speed);
    const trot = smoothstep(1.1, 2.45, speed);
    const run = smoothstep(3.45, 5.25, speed);
    const cycle = p.phase / TAU;
    const t = p.time, alert = p.alert, graze = p.graze;
    const stride = bighornStride(p.speed, this.ram) * move / this.scale;
    const xSlope = Math.tan(p.roll), zSlope = Math.tan(p.pitch);
    this.ground.set(-xSlope, 1, -zSlope).normalize();

    const joints = this.bones;
    const body = joints[BODY]!;
    const breath = Math.sin(t * 2.44 + this.scale);
    const rock = Math.sin(p.phase) * move;
    const bob = move * (0.013 + 0.023 * trot + 0.009 * run) * Math.cos(2 * p.phase - 0.37 + 0.92 * run);
    const lean = p.pitch - run * Math.sin(p.phase + 0.1) * 0.108;
    body.rotation.set(-lean, 0, 0.76 * p.roll + 0.028 * rock * (1 - run), 'ZXY');
    const lift = p.feet ? (p.feet[0] + p.feet[1] + p.feet[2] + p.feet[3]) / (4 * this.scale) - zSlope * this.midStance : 0;
    body.position.y = pivots[BODY]!.y + lift + bob + 0.002 * breath - 0.012 * move;
    body.scale.x = 1 + 0.011 * breath;
    body.updateMatrix();
    for (let i = 0; i < this.limbs.length; i++) {
      const limb = this.limbs[i]!;
      const floor = p.feet ? p.feet[i]! / this.scale : xSlope * limb.sole.x + zSlope * limb.sole.z;
      limb.pose(body, cycle, stride, move, trot, run, floor, zSlope, this.ground);
    }
    this.contact.update(this.limbs, xSlope, zSlope);

    // Lower the nape through the shoulders, keeping the chin ahead of the
    // forelegs. The poll steadies the gaze as the neck follows the stride.
    const nibble = Math.sin(13 * t) * graze;
    const yaw = clamp(p.look, -1.22, 1.22) + 0.025 * Math.sin(0.86 * t) * (1 - alert);
    const neck = joints[NECK]!, head = joints[HEAD]!;
    // On a slope the normal distance to the grass is shorter than the
    // vertical distance. Correct at the length of the poll's lever arm.
    const feeding = 1.636 + 0.009 * nibble - 2.06 * (1 / this.ground.y - 1);
    const dip = lerp(-0.225 * alert + 0.031 * breath - 0.92 * bob, feeding, graze);
    neck.rotation.set(dip, yaw * 0.46, -0.025 * rock, 'YXZ');
    const nod = lerp(-0.17 * alert + 0.029 * Math.cos(1.32 * t) + 0.41 * lean - bob, 0.57, graze);
    head.rotation.set(nod, yaw, -0.55 * p.roll + 0.028 * Math.sin(t * 1.72), 'YXZ');
    head.quaternion.premultiply(tilt.copy(neck.quaternion).invert());
    joints[JAW]!.rotation.set(0.028 * graze * (1 + Math.cos(13 * t)), 0.027 * nibble, 0);
    joints[TAIL]!.rotation.set(-0.09 * alert, 0.16 * rock + 0.39 * smoothstep(0.9, 1, Math.sin(t * 1.68)), 0);
    const blink = 1 - 0.94 * smoothstep(0.992, 1, Math.cos(1.51 * t + 1.37));
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1;
      const flick = smoothstep(0.87, 1, Math.sin(t * (i ? 1.72 : 1.36) + i * 4));
      joints[EAR + i]!.rotation.set(0, s * (0.23 * flick - 0.37 * alert), s * (0.28 * alert - 0.31 * flick));
      joints[EYE + i]!.scale.y = blink;
    }
    this.rig.updateMatrixWorld(true);
  }

  dispose(): void {
    this.mesh.skeleton.dispose();
    this.contact.dispose();
    this.group.clear();
    if (--flock === 0) {
      for (const g of shapes.values()) g.dispose();
      shapes.clear();
      hide!.map!.dispose();
      hide!.dispose();
      hide = undefined;
      shadeMaterial!.dispose();
      shadeMaterial = undefined;
    }
  }
}
