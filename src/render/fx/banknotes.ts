// Banknotes in the wind (Off the Road's last car): thrown up out of it, fluttering down each its own way, and lying on
// the road a while. One instanced draw, only there while there are any; no shadows.

import * as THREE from 'three';
import { hash01 } from './noise';
import { uploadLive } from './upload';

export interface NoteGround {
  groundHeight(x: number, z: number): number;
}

const MAX = 160;
/** Rather larger than life (m), or nobody would see one from a car. */
const LONG = 0.27;
const WIDE = 0.125;
/** They settle to falling at FALL m/s, and are carried off at a share of the wind as they do. */
const FALL = 0.9;
const LIFE = 11;
const FADE = 1.2;

export class Banknotes {
  readonly mesh: THREE.InstancedMesh;
  private readonly p = new Float32Array(MAX * 3);
  private readonly v = new Float32Array(MAX * 3);
  private readonly left = new Float32Array(MAX);
  private readonly lies = new Uint8Array(MAX);
  private next = 0;
  private serial = 0;
  private clock = 0;
  active = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly at = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor() {
    const geo = new THREE.PlaneGeometry(LONG, WIDE).rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0x8fb287, side: THREE.DoubleSide }), MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.count = 0;
  }

  /** `n` notes thrown up at (x, y, z). */
  burst(x: number, y: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const k = this.next;
      this.next = (this.next + 1) % MAX;
      const r = (salt: number) => hash01(this.serial * 5 + salt);
      const a = r(1) * Math.PI * 2;
      const out = 0.8 + r(2) * 2.6;
      this.p.set([x + Math.cos(a) * 0.5, y + r(3) * 0.4, z + Math.sin(a) * 0.5], k * 3);
      this.v.set([Math.cos(a) * out, 2.6 + r(4) * 3.6, Math.sin(a) * out], k * 3);
      this.left[k] = LIFE * (0.75 + r(5) * 0.5);
      this.lies[k] = 0;
      this.serial++;
    }
  }

  clear(): void {
    this.left.fill(0);
    this.active = this.mesh.count = 0;
    this.mesh.visible = false;
  }

  update(dt: number, ground: NoteGround | null, windX: number, windZ: number): void {
    if (this.active === 0 && !this.left.some((l) => l > 0)) return;
    this.clock += dt;
    const { p, v } = this;
    let n = 0;
    for (let i = 0; i < MAX; i++) {
      if (!(this.left[i]! > 0)) continue;
      this.left[i] = this.left[i]! - dt;
      const o = i * 3;
      const t = this.clock * (2.2 + (i % 5) * 0.4) + i * 1.7;
      if (!this.lies[i]) {
        const k = Math.exp(-1.6 * dt);
        v[o] = v[o]! * k + (windX * 1.6 + Math.sin(t) * 0.9) * (1 - k);
        v[o + 1] = v[o + 1]! * k - FALL * (1 - k);
        v[o + 2] = v[o + 2]! * k + (windZ * 1.6 + Math.cos(t * 0.8) * 0.9) * (1 - k);
        p[o] = p[o]! + v[o]! * dt;
        p[o + 1] = p[o + 1]! + v[o + 1]! * dt;
        p[o + 2] = p[o + 2]! + v[o + 2]! * dt;
        const g = ground?.groundHeight(p[o]!, p[o + 2]!) ?? 0;
        if (v[o + 1]! < 0 && p[o + 1]! < g + 0.03) {
          p[o + 1] = g + 0.03;
          this.lies[i] = 1;
        }
      }
      if (this.lies[i]) this.e.set(0, i * 2.3, 0);
      else this.e.set(Math.sin(t) * 1.1, i * 2.3 + t * 0.5, Math.cos(t * 1.3) * 1.2);
      const size = Math.min(1, Math.max(0, this.left[i]! / FADE));
      this.m.compose(this.at.fromArray(p, o), this.q.setFromEuler(this.e), this.s.setScalar(size));
      this.m.toArray(this.mesh.instanceMatrix.array, n * 16);
      n++;
    }
    this.active = this.mesh.count = n;
    this.mesh.visible = n > 0;
    uploadLive(this.mesh.instanceMatrix, n);
  }
}
