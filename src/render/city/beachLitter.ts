// High only: what the tide leaves on Ocean Beach, as things lying on the sand: a line of weed where the last high water
// turned, shells scattered below it, a stick of driftwood here and there. Instanced in the stretch of shore round the camera,
// each piece's place, size and turn a hash of its own cell, so the beach is the same every time.

import * as THREE from 'three';
import { CURB_H, SAND_DROP, WATER_Y } from '../../world/constants';
import { hashInts, type CityLayout } from '../../world/layout';
import { beachX } from './shoreLand';

/** How far (m) along the shore from the camera it is laid, and how far the camera goes before it is laid again. */
const REACH = 48;
const STEP = 8;

const unit = (i: number, k: number): number => hashInts(i, k, 0xbeac) / 4294967296;

/** How far inland (m) of the still waterline the weed lies at z: a wandering line. */
export function wrackLine(z: number): number {
  return 7.2 + 1.7 * Math.sin(z * 0.11) + 1.0 * Math.sin(z * 0.31 + 1.3) + 0.4 * Math.sin(z * 1.1);
}

function geometry(pos: number[], col: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A tangle of kelp: ribbons that curl over one another, about 0.6 m across. */
function weedGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let r = 0; r < 34; r++) {
    const u = (k: number) => unit(r * 31 + k, 7);
    let a = u(1) * Math.PI * 2;
    let x = (u(2) - 0.5) * 0.3, z = (u(3) - 0.5) * 0.24;
    const w = 0.004 + 0.009 * u(4);
    const shade = 0.35 + 0.65 * u(5) ** 2;
    const curl = (u(6) - 0.5) * 1.5;
    const first = pos.length / 3;
    for (let k = 0; k <= 5; k++) {
      const y = 0.008 + (0.022 * u(7) + 0.006) * Math.sin((k / 5) * Math.PI) * (0.6 + 0.8 * u(20 + k));
      const t = w * (1 - 0.55 * Math.abs(k / 2.5 - 1) ** 2);
      const tilt = (u(30 + k) - 0.5) * 0.03;
      pos.push(x - Math.sin(a) * t, y + tilt, z + Math.cos(a) * t, x + Math.sin(a) * t, y - tilt, z - Math.cos(a) * t);
      for (let s = 0; s < 2; s++) col.push(0.1 * shade, 0.072 * shade, 0.028 * shade);
      a += curl * (0.4 + u(40 + k));
      x += Math.cos(a) * 0.075;
      z += Math.sin(a) * 0.075;
      if (k) idx.push(first + 2 * k - 2, first + 2 * k - 1, first + 2 * k, first + 2 * k - 1, first + 2 * k + 1, first + 2 * k);
    }
  }
  return geometry(pos, col, idx);
}

/** A cockle's half shell, a metre across before it is scaled: a ribbed dome with its hinge at one side. */
function shellGeometry(): THREE.BufferGeometry {
  const pos = [0, 0.1, -0.42], col = [0.7, 0.6, 0.5], idx: number[] = [];
  const n = 11;
  for (let ring = 1; ring <= 3; ring++) {
    for (let k = 0; k < n; k++) {
      const a = (k / (n - 1) - 0.5) * 2.7;
      const r = (ring / 3) * (0.92 + (k % 2 ? 0.05 : 0));
      const h = 0.36 * Math.sqrt(Math.max(0, 1 - (ring / 3 - 0.35) ** 2 * 2.2)) * (ring === 3 ? 0 : 1);
      pos.push(Math.sin(a) * r * 0.55, h, -0.42 + Math.cos(a) * r * 0.62 + r * 0.24);
      const s = (k % 2 ? 1 : 0.84) * (0.75 + 0.1 * ring);
      col.push(s, 0.93 * s, 0.84 * s);
    }
  }
  for (let k = 0; k + 1 < n; k++) {
    idx.push(0, 1 + k, 2 + k);
    for (let ring = 0; ring < 2; ring++) {
      const a = 1 + ring * n + k;
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  return geometry(pos, col, idx);
}

/** A bleached branch a metre long, half in the sand, with the stub of a fork. */
function woodGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const limb = (path: Array<[number, number, number]>, r0: number, r1: number): void => {
    const first = pos.length / 3;
    path.forEach(([x, y, z], k) => {
      const r = r0 + ((r1 - r0) * k) / (path.length - 1);
      for (let s = 0; s < 7; s++) {
        const a = (s / 7) * Math.PI * 2;
        pos.push(x + (k ? 0 : 0.01), y + Math.sin(a) * r, z + Math.cos(a) * r);
        const v = 0.3 + 0.09 * unit(k * 7 + s, 3) + (s % 2) * 0.04;
        col.push(v, v * 0.93, v * 0.83);
        if (k) {
          const b = first + (k - 1) * 7;
          const t = (s + 1) % 7;
          idx.push(b + s, b + t, b + 7 + s, b + t, b + 7 + t, b + 7 + s);
        }
      }
    });
  };
  limb([[-0.5, 0.02, 0], [-0.25, 0.035, 0.05], [0.02, 0.05, 0.03], [0.3, 0.045, -0.05], [0.55, 0.075, -0.02]], 0.042, 0.016);
  limb([[0.02, 0.05, 0.03], [0.16, 0.09, 0.12], [0.24, 0.15, 0.2]], 0.022, 0.009);
  return geometry(pos, col, idx);
}

interface Kind {
  mesh: THREE.InstancedMesh;
  /** Cells to a metre of shore, and the share of them that hold a piece at cell i, z. */
  per: number;
  share: (i: number, z: number) => number;
  place: (i: number, z: number) => { inland: number; scale: number; sink: number; tint: [number, number, number] };
}

export class BeachLitter {
  readonly group = new THREE.Group();
  private readonly kinds: Kind[] = [];
  private at = Infinity;
  private enabled = false;

  constructor(private readonly layout: CityLayout) {
    this.group.name = 'beach-litter';
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on && !this.kinds.length) this.build();
    this.group.visible = on;
    this.at = Infinity;
  }

  private build(): void {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
    mat.name = 'beach-litter';
    mat.userData.contactShadow = false;
    const add = (name: string, geo: THREE.BufferGeometry, per: number, share: Kind['share'], place: Kind['place']): void => {
      const mesh = new THREE.InstancedMesh(geo, mat, Math.ceil(2 * (REACH + 1) * per));
      mesh.name = name;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.count * 3).fill(1), 3);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      this.kinds.push({ mesh, per, share, place });
      this.group.add(mesh);
    };
    // The weed gathers in heaps a few metres long, with thin stretches between.
    add('litter-weed', weedGeometry(), 11, (_i, z) => 0.1 + 0.7 * Math.max(0, Math.sin(z * 0.43) * Math.sin(z * 0.17 + 0.8)), (i, z) => {
      const off = (unit(i, 2) + unit(i, 3) + unit(i, 4) - 1.5) * 1.1;
      return { inland: wrackLine(z) + off, scale: 0.22 + 0.42 * unit(i, 5) ** 1.5, sink: 0, tint: [0.8 + 0.6 * unit(i, 6), 0.85 + 0.4 * unit(i, 6), 0.9] };
    });
    add('litter-shells', shellGeometry(), 7, () => 0.75, (i, z) => {
      const by = unit(i, 2);
      const inland = by < 0.6 ? wrackLine(z) + (unit(i, 3) - 0.5) * 3 : 2 + 22 * unit(i, 3);
      const pale = unit(i, 6);
      return { inland, scale: 0.022 + 0.035 * unit(i, 5) ** 2, sink: 0.004, tint: pale < 0.6 ? [0.95, 0.93, 0.9] : pale < 0.85 ? [0.85, 0.62, 0.5] : [0.35, 0.33, 0.36] };
    });
    add('litter-wood', woodGeometry(), 0.35, () => 0.4, (i, z) => {
      const s = 0.5 + 1.1 * unit(i, 5) ** 2;
      return { inland: wrackLine(z) + 0.5 + 9 * unit(i, 3) ** 2, scale: s, sink: 0.012 * s, tint: [1, 1, 1] };
    });
  }

  /** Each frame: the stretch of shore round the camera at (x, z), laid again once it has moved STEP m along it. */
  update(x: number, z: number): void {
    if (!this.enabled) return;
    const { top, foot } = this.layout.beach;
    const [z0, z1] = [top[1]!, top[top.length - 1]!];
    /** Where the sand meets the still water at a z, and how far (m) it falls for each metre on. */
    const waterline = (at: number) => {
      const [t, f] = [beachX(top, at)!, beachX(foot, at)!];
      return { x: t + ((f - t) * (CURB_H - WATER_Y)) / SAND_DROP, fall: SAND_DROP / (f - t) };
    };
    const near = z > z0 - REACH && z < z1 + REACH && Math.abs(x - waterline(Math.min(z1, Math.max(z0, z))).x) < 80;
    this.group.visible = near;
    if (!near || Math.abs(z - this.at) < STEP) return;
    this.at = z;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (const k of this.kinds) {
      let n = 0;
      for (let i = Math.ceil((z - REACH) * k.per); i <= (z + REACH) * k.per; i++) {
        const pz = (i + unit(i, 1)) / k.per;
        if (pz < z0 + 1 || pz > z1 - 1 || unit(i, 8) > k.share(i, pz)) continue;
        const p = k.place(i, pz);
        const shore = waterline(pz);
        m.compose(new THREE.Vector3(shore.x - p.inland, WATER_Y + p.inland * shore.fall - p.sink, pz), q.setFromAxisAngle(up, unit(i, 9) * Math.PI * 2), new THREE.Vector3(p.scale, p.scale, p.scale));
        k.mesh.setMatrixAt(n, m);
        k.mesh.setColorAt(n++, c.setRGB(...p.tint));
      }
      k.mesh.count = n;
      k.mesh.visible = n > 0;
      k.mesh.instanceMatrix.needsUpdate = true;
      k.mesh.instanceColor!.needsUpdate = true;
      k.mesh.computeBoundingSphere();
    }
  }

  dispose(): void {
    for (const k of this.kinds) {
      k.mesh.geometry.dispose();
      k.mesh.dispose();
    }
    if (this.kinds[0]) (this.kinds[0].mesh.material as THREE.Material).dispose();
  }
}
