// Spent cases and shotgun hulls: thrown out of the port to the shooter's right, tumbling, bouncing once or twice on
// the ground and lying there a few seconds before they shrink away. One instanced draw for all of them (a brass case
// and a red hull with its brass head in one geometry, the other collapsed per instance, as fx/debris.ts does), no
// shadows: at 2 to 6 cm they are a glint, not a shape that throws one.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { uploadLive } from './upload';

export const CASE_GRAVITY = 9.8;
/** How long a case lies before it shrinks (s), and how long that takes. */
export const CASE_LIFE = 5;
const CASE_FADE = 0.5;
/** A bounce keeps this much of the fall's speed (up) and of the slide (along the ground). */
const BOUNCE_UP = 0.32;
const BOUNCE_SLIDE = 0.55;
/** Slower than this on landing (m/s, up) it lies still. */
const SETTLE = 0.6;

export type CaseKind = 'case' | 'hull';

/** One geometry: a brass case along +z (0.024 m long, 0.0055 radius) and a hull (red tube on a brass head), each tagged. */
function caseGeometry(): THREE.BufferGeometry {
  const tint = (g: THREE.BufferGeometry, hex: number, shape: number): THREE.BufferGeometry => {
    const ni = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(ni.attributes)) if (name !== 'position' && name !== 'normal') ni.deleteAttribute(name);
    const c = new THREE.Color(hex);
    const n = ni.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    ni.setAttribute('color', new THREE.BufferAttribute(col, 3));
    ni.setAttribute('aShape', new THREE.BufferAttribute(new Float32Array(n).fill(shape), 1));
    return ni;
  };
  const brass = new THREE.CylinderGeometry(0.0055, 0.0055, 0.024, 7).rotateX(Math.PI / 2);
  const hull = new THREE.CylinderGeometry(0.0095, 0.0095, 0.052, 8).rotateX(Math.PI / 2).translate(0, 0, 0.007);
  const head = new THREE.CylinderGeometry(0.0102, 0.0102, 0.014, 8).rotateX(Math.PI / 2).translate(0, 0, -0.026);
  return mergeGeometries([tint(brass, 0xc9a24a, 0), tint(hull, 0xa3221c, 1), tint(head, 0xc9a24a, 1)], false)!;
}

const SHAPE_PATCH = (shader: THREE.WebGLProgramParametersWithUniforms): void => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aShape;\nattribute float iShape;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  if (abs(aShape - iShape) > 0.5) transformed = vec3(0.0);');
};

/** The ground a case falls on. */
export interface CaseGround {
  groundHeight(x: number, z: number): number;
}

export class Casings {
  readonly mesh: THREE.InstancedMesh;
  private readonly iShape: THREE.InstancedBufferAttribute;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly quat: THREE.Quaternion[];
  private readonly spin: Float32Array;
  private readonly scale: Float32Array;
  private readonly stretch: Float32Array;
  private readonly shape: Uint8Array;
  private readonly age: Float32Array;
  private readonly floor: Float32Array;
  private readonly resting: Uint8Array;
  private readonly live: Uint8Array;
  private next = 0;
  private cap: number;
  active = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly along = new THREE.Vector3();

  constructor(readonly max: number) {
    const geo = caseGeometry();
    this.iShape = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iShape', this.iShape);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: 0.75, roughness: 0.32 });
    mat.name = 'fx-casings';
    mat.onBeforeCompile = SHAPE_PATCH;
    mat.customProgramCacheKey = () => 'fx-casings';
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.name = 'fx-casings';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.quat = Array.from({ length: max }, () => new THREE.Quaternion());
    this.spin = new Float32Array(max * 4);
    this.scale = new Float32Array(max);
    this.stretch = new Float32Array(max);
    this.shape = new Uint8Array(max);
    this.age = new Float32Array(max);
    this.floor = new Float32Array(max);
    this.resting = new Uint8Array(max);
    this.live = new Uint8Array(max);
    this.cap = max;
  }

  /**
   * A case of `kind`, `scale` times the pistol's across and `stretch` times that along (a rifle's is longer), out of a port at (x, y, z) at (vx, vy, vz), its axis along
   * (ax, ay, az) to start, tumbling at `spin` rad/s about (sx, sy, sz) (unit). A full pool recycles its oldest.
   */
  eject(kind: CaseKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, ax: number, ay: number, az: number, sx: number, sy: number, sz: number, spin: number, scale: number, stretch: number, ground: CaseGround): void {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    const o = i * 3;
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = z;
    this.vel[o] = vx;
    this.vel[o + 1] = vy;
    this.vel[o + 2] = vz;
    this.quat[i]!.setFromUnitVectors(this.axis.set(0, 0, 1), this.along.set(ax, ay, az).normalize());
    this.spin[i * 4] = sx;
    this.spin[i * 4 + 1] = sy;
    this.spin[i * 4 + 2] = sz;
    this.spin[i * 4 + 3] = spin;
    this.scale[i] = scale;
    this.stretch[i] = stretch;
    this.shape[i] = kind === 'hull' ? 1 : 0;
    this.age[i] = 0;
    this.floor[i] = ground.groundHeight(x, z);
    this.resting[i] = 0;
    this.live[i] = 1;
  }

  /** Lowest point of a case below its centre: its radius lying down (it settles on its side). */
  private radius(i: number): number {
    return (this.shape[i] ? 0.0102 : 0.0055) * this.scale[i]!;
  }

  update(dt: number, ground: CaseGround | null): void {
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      if (!this.live[i]) continue;
      this.age[i] = this.age[i]! + dt;
      if (this.age[i]! >= CASE_LIFE + CASE_FADE) {
        this.live[i] = 0;
        continue;
      }
      const o = i * 3;
      if (dt > 0 && !this.resting[i]) {
        this.vel[o + 1] = this.vel[o + 1]! - CASE_GRAVITY * dt;
        this.pos[o] = this.pos[o]! + this.vel[o]! * dt;
        this.pos[o + 1] = this.pos[o + 1]! + this.vel[o + 1]! * dt;
        this.pos[o + 2] = this.pos[o + 2]! + this.vel[o + 2]! * dt;
        const w = this.spin[i * 4 + 3]!;
        if (w > 0) this.quat[i]!.premultiply(this.q.setFromAxisAngle(this.axis.set(this.spin[i * 4]!, this.spin[i * 4 + 1]!, this.spin[i * 4 + 2]!), w * dt));
        if (ground) this.floor[i] = ground.groundHeight(this.pos[o]!, this.pos[o + 2]!);
        const low = this.floor[i]! + this.radius(i);
        if (this.pos[o + 1]! < low) {
          this.pos[o + 1] = low;
          const up = -this.vel[o + 1]!;
          if (up < SETTLE / BOUNCE_UP) {
            // Down for good: on its side, axis level, turned the way it was going.
            this.resting[i] = 1;
            this.along.set(0, 0, 1).applyQuaternion(this.quat[i]!);
            this.along.y = 0;
            if (this.along.lengthSq() < 1e-6) this.along.set(1, 0, 0);
            this.quat[i]!.setFromUnitVectors(this.axis.set(0, 0, 1), this.along.normalize());
          } else {
            this.vel[o + 1] = up * BOUNCE_UP;
            this.vel[o] = this.vel[o]! * BOUNCE_SLIDE;
            this.vel[o + 2] = this.vel[o + 2]! * BOUNCE_SLIDE;
            this.spin[i * 4 + 3] = w * 0.6;
          }
        }
      }
      const k = this.age[i]! > CASE_LIFE ? Math.max(1e-3, 1 - (this.age[i]! - CASE_LIFE) / CASE_FADE) : 1;
      const sc = this.scale[i]! * k;
      this.m.compose(this.p.set(this.pos[o]!, this.pos[o + 1]! - (this.resting[i] ? this.radius(i) * (1 - k) : 0), this.pos[o + 2]!), this.quat[i]!, this.s.set(sc, sc, sc * this.stretch[i]!));
      this.mesh.setMatrixAt(n, this.m);
      this.iShape.setX(n, this.shape[i]!);
      n++;
    }
    this.active = n;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    uploadLive(this.mesh.instanceMatrix, n);
    uploadLive(this.iShape, n);
  }

  /** Where every live case is and whether it lies still (tests). */
  probe(): Array<{ x: number; y: number; z: number; resting: boolean; hull: boolean; age: number }> {
    const out: Array<{ x: number; y: number; z: number; resting: boolean; hull: boolean; age: number }> = [];
    for (let i = 0; i < this.max; i++) if (this.live[i]) out.push({ x: this.pos[i * 3]!, y: this.pos[i * 3 + 1]!, z: this.pos[i * 3 + 2]!, resting: !!this.resting[i], hull: !!this.shape[i], age: this.age[i]! });
    return out;
  }

  setCap(cap: number): void {
    this.cap = Math.max(1, Math.min(this.max, cap));
    for (let i = this.cap; i < this.max; i++) this.live[i] = 0;
    if (this.next >= this.cap) this.next = 0;
  }

  clear(): void {
    this.live.fill(0);
    this.next = 0;
    this.active = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }
}
