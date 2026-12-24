// The sheet over Kai's old truck beside Mama Lou's garage (sim/ownCar.ts): a cloth lying on roof, bonnet and bed, hanging
// to the ground in folds, and what becomes of it when she pulls it off: it slides back over the roof and lies in a heap
// behind the truck, until nobody is there to see it go.
import * as THREE from 'three';
import type { Vehicle } from '../sim/entities';
import { carModel } from './vehicleModels';

/** The cloth's grid across and along. */
const NU = 84;
const NV = 150;
/** It hangs down this far (m) from the edge of the body, more than there is height, and lies this far off it. */
const HANG = 1.16;
const OFF = 0.045;
/** The heap reaches this far (m) behind the truck, and is gone from this far off. */
const HEAP = 1.25;
const GONE = 70;

const wave = (a: number, b: number): number => Math.sin(a) * 0.6 + Math.sin(a * 2.3 + b) * 0.4;

interface Shape {
  w: number;
  l: number;
  /** Height of the body's edge, and of the roof with where it runs (m from the middle, back and front) and how wide it is. */
  belt: number;
  roof: number;
  z: readonly [number, number, number, number];
  half: number;
}

function shapeOf(v: Vehicle): Shape {
  const m = carModel(v.kind);
  const [w, l] = [v.halfW, v.halfL];
  if (!m) return { w, l, belt: 1.12, roof: v.spec.height, z: [-0.55, -0.4, 0.55, 1.25], half: 0.72 };
  const zs = m.cabin.map((p) => p[0]);
  const roof = Math.max(...m.cabin.map((p) => p[1]));
  const up = m.cabin.filter((p) => p[1] > roof - 0.12).map((p) => p[0]);
  return { w, l, belt: m.beltY, roof, z: [Math.min(...zs), Math.min(...up), Math.max(...up), Math.max(...zs)], half: m.cabinHalf };
}

const step = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1)));
  return t * t * (3 - 2 * t);
};

/** How high the cloth lies over (x, z) of the truck. */
function lies(s: Shape, x: number, z: number): number {
  const along = step(s.z[0] - 0.25, s.z[1], z) * (1 - step(s.z[2], s.z[3] + 0.2, z));
  const across = 1 - step(s.half - 0.12, s.w - 0.02, Math.abs(x));
  // Slack between the sides of the bed, and rounded at the edges.
  const bed = z < s.z[0] ? -0.07 * (1 - (x / s.w) ** 2) * step(-s.l, -s.l + 0.5, z) : 0;
  const edge = -0.1 * (step(s.w - 0.22, s.w, Math.abs(x)) + step(s.l - 0.3, s.l, Math.abs(z)));
  return s.belt + (s.roof - s.belt) * along * across + bed + edge + OFF + wave(x * 5 + z * 2.1, z * 4) * 0.014 + Math.abs(wave(z * 7 - x * 6, x * 9)) * 0.016;
}

export class CarSheet {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.BufferGeometry;
  private shape: Shape | null = null;
  private drawn = -1;

  constructor() {
    this.geo = new THREE.PlaneGeometry(1, 1, NU, NV);
    // Its outside is its front (laid flat, the plane's looks down): the contact shading's pass draws fronts only, and
    // shaded the sheet with the wall behind it.
    this.geo.index!.array.reverse();
    const n = this.geo.getAttribute('position').count;
    this.geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, side: THREE.DoubleSide }));
    this.mesh.name = 'car-sheet';
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }

  /** `v`: his truck, while there is one. */
  sync(v: Vehicle | null, cam: { x: number; z: number }): void {
    const { mesh } = this;
    if (v && v.cover > 0) {
      this.shape ??= shapeOf(v);
      mesh.position.set(v.pos.x, v.pos.y, v.pos.z);
      mesh.rotation.y = v.heading;
      mesh.visible = true;
      if (v.cover !== this.drawn) this.drape(this.shape, 1 - v.cover);
      this.drawn = v.cover;
    } else if (mesh.visible) {
      if (this.shape && this.drawn > 0) this.drape(this.shape, 1);
      this.drawn = 0;
      if (!this.shape || Math.hypot(mesh.position.x - cam.x, mesh.position.z - cam.z) > GONE) mesh.visible = false;
    }
  }

  /** Lays it out, `off` (0..1) of the way pulled back. */
  private drape(s: Shape, off: number): void {
    const pos = this.geo.getAttribute('position') as THREE.BufferAttribute;
    const col = this.geo.getAttribute('color') as THREE.BufferAttribute;
    const eased = off * off * (3 - 2 * off);
    const shift = eased * (2 * s.l + HANG + 1.5);
    let i = 0;
    for (let k = 0; k <= NV; k++) {
      const t0 = (1 - (2 * k) / NV) * (s.l + HANG);
      const t = t0 - shift;
      for (let j = 0; j <= NU; j++, i++) {
        const u = (-1 + (2 * j) / NU) * (s.w + HANG);
        const [x, z] = [Math.min(s.w, Math.max(-s.w, u)), Math.min(s.l, Math.max(-s.l, t))];
        const [ex, ez] = [u - x, t - z];
        const over = Math.hypot(ex, ez);
        const top = lies(s, x, z);
        // It hangs from the edge, in folds that open downwards, and what is longer than that lies on the ground.
        const hem = HANG - 0.05 * wave(u * 2.2, t0 * 3.1);
        const down = Math.min(over, top - 0.02, Math.max(hem, Math.abs(ez)));
        const lying = Math.max(0, over - down);
        // (Counted along the hem, and on round the corners.)
        const turn = over > 0 ? Math.atan2(Math.abs(ez), Math.abs(ex)) / (Math.PI / 2) : 0;
        const round = (z + shift) * (1 - turn) + x * turn;
        // (Narrow ridges and wide hollows: cloth hangs in pleats, not in waves.)
        const pleat = Math.pow(0.5 + 0.5 * wave(round * 11, round * 1.9), 2);
        const fold = (0.02 + 0.17 * pleat) * Math.min(1, down * 1.15);
        const [nx, nz] = over > 0 ? [ex / over, ez / over] : [0, 0];
        const heap = 1 - Math.exp(-lying / 1.8);
        pos.setXYZ(
          i,
          x * (1 - 0.16 * heap) + nx * (fold + Math.min(lying, 0.35)) + 0.12 * heap * wave(t0 * 5, u * 3),
          Math.max(0.02, top - down) + 0.2 * heap * Math.abs(wave(t0 * 7 + u * 2, u * 6)),
          z + nz * (fold + HEAP * heap),
        );
        // Dust on what lies flat, damp and dirt at the hem.
        const flat = over > 0 ? Math.min(1, over / 1.1) : 0;
        const c = 0.94 - 0.34 * flat * flat + 0.05 * wave(u * 6 + t0 * 3, t0 * 5) - (over > 0 ? 0.16 * (1 - pleat) * flat : 0);
        col.setXYZ(i, 0.36 * c, 0.35 * c, 0.3 * c * (1 - 0.08 * flat));
      }
    }
    pos.needsUpdate = col.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.geo.computeBoundingSphere();
  }
}
