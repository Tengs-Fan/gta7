// Les Collines County's farm props (world/country/farms.ts) as models for PropsView to instance: post-and-rail fence runs,
// the propane tank, the cows, the scarecrows, bale stacks and the apples on the orchard's trees (whose trunks and crowns
// are the city's trees', drawn smaller). Each is one non-indexed geometry with a vertex colour per part (furniture.ts
// ModelBuilder), its origin at its foot, facing +z.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { COW_H, FENCE_H, FENCE_RUN, PROPANE } from '../../world/country/farms';
import { box, cyl, ModelBuilder } from '../furniture';
import { ear, loft } from './loft';
import { canvas, toTexture } from '../textures/misc';

/**
 * A run of split-rail fence along local x, cedar gone silver: a rough post on either end, which it shares with the run beside
 * it, and three rails between, split and not sawn, so that none is quite level, straight or as thick as the next.
 */
export function farmFenceGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const cedar = 0x8f897d;
  const top = FENCE_H - 0.03;
  // (Both runs' posts stand in one place, so the two are one.) The county's five hundred runs are all drawn in every frame, and in
  // the sun's shadows: 60 triangles each.
  for (const x of [-FENCE_RUN / 2, FENCE_RUN / 2]) {
    b.add('post', new THREE.CylinderGeometry(0.062, 0.082, top, 4, 1, true).rotateY(0.5).translate(x, top / 2, 0), cedar, 0.72);
    b.add('cap', new THREE.ConeGeometry(0.062, 0.05, 4, 1, true).rotateY(0.5).translate(x, top + 0.025, 0), cedar, 0.85);
  }
  // Height at either end, thickness, shade.
  for (const [y0, y1, r, shade] of [[0.36, 0.42, 0.058, 0.82], [0.8, 0.74, 0.05, 1.02], [1.17, 1.13, 0.054, 0.9]] as const) {
    const rail = new THREE.CylinderGeometry(r * 0.95, r * 1.25, FENCE_RUN + 0.08, 3, 2, true);
    const p = rail.getAttribute('position');
    // Bent in the middle, and three-cornered as a split log is.
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 0.72 + (Math.abs(p.getY(i)) < 0.1 ? r * 0.5 : 0), p.getY(i), p.getZ(i) * 1.18);
    rail.rotateZ(Math.PI / 2 + Math.atan2(y1 - y0, FENCE_RUN)).rotateX(y0 * 3).computeVertexNormals();
    b.add('rail', rail.translate(0, (y0 + y1) / 2, 0.05), cedar, shade);
  }
  return b.build('farm-fence');
}

/** The propane tank: a white cylinder along local x with domed ends, on two concrete saddles, its valve on top. */
export function propaneGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const { len, r, axis } = PROPANE;
  const body = len - 2 * r * 0.6;
  b.add('shell', new THREE.CylinderGeometry(r, r, body, 18, 1, true).rotateZ(Math.PI / 2).translate(0, axis, 0), 0xf1f0ea);
  for (const s of [-1, 1]) {
    const dome = new THREE.SphereGeometry(r, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1).rotateZ(-s * Math.PI / 2).translate((s * body) / 2, axis, 0);
    b.add('dome', dome, 0xe9e8e1);
    b.add('saddle', box(0.35, axis - r * 0.55, r * 1.5, (s * body) / 3, (axis - r * 0.55) / 2, 0), 0x9b9890);
  }
  b.add('valve', cyl(0.12, 0.14, 0.18, 8, 0, axis + r - 0.02, 0), 0x6b6f72);
  b.add('cap', cyl(0.06, 0.06, 0.12, 6, 0.25, axis + r - 0.02, 0), 0xb8a640);
  return b.build('propane');
}

/**
 * A cow, facing +z, inside its collider (COW_R round, COW_H tall): a deep barrel on four legs, the head forward (its
 * vertices beyond COW_NECK, which the material's grazing nod turns down and up about the neck), ears, horns, the udder
 * and the tail. The body and head take the hide texture; the instance colour picks the coat.
 */
export const COW_NECK = { y: 1.18, z: 0.78 } as const;

/** A part off the hide's patches: every uv on the texture's white strip. */
function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.02);
  return g;
}

export function cowGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const hide = 0xffffff;
  const hoof = 0x2b2522;
  const pink = 0xe0a0a0;
  // The barrel from the rump to the brisket: a level back with the hips and the withers standing out of it, the belly deepest behind the ribs.
  b.add('body', loft([[0, 1.0, -0.9, 0.1, 0.16], [0, 1.02, -0.84, 0.24, 0.27], [0, 1.03, -0.62, 0.33, 0.35], [0, 0.97, -0.25, 0.37, 0.41], [0, 0.96, 0.15, 0.36, 0.4], [0, 1.0, 0.48, 0.29, 0.37], [0, 1.02, 0.7, 0.2, 0.3], [0, 1.03, 0.78, 0.1, 0.2]], 12), hide);
  for (const s of [-1, 1]) b.add('hip', new THREE.SphereGeometry(1, 7, 5).scale(0.09, 0.07, 0.14).translate(s * 0.2, 1.31, -0.6), hide);
  b.add('neck', loft([[0, 1.1, 0.52, 0.17, 0.26], [0, 1.16, 0.78, 0.14, 0.2], [0, 1.23, 0.98, 0.11, 0.14]], 9), hide, 0.96);
  // The dewlap hanging along it, the head from the poll down a long straight face to the muzzle.
  b.add('dewlap', loft([[0, 0.86, 0.6, 0.03, 0.1], [0, 0.96, 0.82, 0.035, 0.12], [0, 1.08, 0.98, 0.02, 0.06]], 6), hide, 0.88);
  b.add('head', loft([[0, 1.3, 0.94, 0.08, 0.08], [0, 1.27, 1.02, 0.125, 0.125], [0, 1.2, 1.14, 0.12, 0.13], [0, 1.11, 1.28, 0.085, 0.1], [0, 1.04, 1.38, 0.085, 0.085]], 9), hide);
  b.add('muzzle', plain(loft([[0, 1.05, 1.36, 0.088, 0.088], [0, 1.0, 1.44, 0.092, 0.08], [0, 0.975, 1.49, 0.06, 0.05]], 9)), 0x5a4038);
  for (const s of [-1, 1]) {
    b.add('eye', plain(new THREE.SphereGeometry(0.019, 6, 4).translate(s * 0.112, 1.245, 1.13)), 0x0d0b0a);
    b.add('nostril', plain(new THREE.SphereGeometry(0.014, 5, 4).translate(s * 0.045, 1.015, 1.485)), 0x140e0c);
    b.add('ear', ear(s, 0.1, 1.3, 1.0, 0.17, 0.05, 1.75), hide, 0.85);
    b.add('horn', plain(cyl(0.008, 0.024, 0.13, 5, 0, 0, 0).rotateZ(-s * 0.8).translate(s * 0.07, 1.36, 1.0)), 0xd8ccb0);
    // Foreleg straight, its knee standing out; hind leg from the thigh back to the hock and down.
    b.add('leg', loft([[s * 0.2, 0.86, 0.5, 0.1, 0.15], [s * 0.21, 0.64, 0.5, 0.075, 0.09], [s * 0.21, 0.38, 0.51, 0.055, 0.06], [s * 0.21, 0.3, 0.5, 0.04, 0.043], [s * 0.21, 0.08, 0.51, 0.045, 0.05]], 7), hide, 0.92);
    b.add('leg', loft([[s * 0.21, 0.95, -0.62, 0.12, 0.24], [s * 0.22, 0.7, -0.62, 0.1, 0.17], [s * 0.21, 0.5, -0.7, 0.055, 0.085], [s * 0.21, 0.4, -0.74, 0.048, 0.06], [s * 0.21, 0.22, -0.7, 0.04, 0.043], [s * 0.21, 0.08, -0.68, 0.045, 0.05]], 7), hide, 0.92);
    for (const z of [0.52, -0.67]) b.add('hoof', plain(cyl(0.05, 0.062, 0.085, 7, s * 0.21, 0, z)), hoof);
  }
  b.add('udder', plain(new THREE.SphereGeometry(1, 9, 6).scale(0.13, 0.11, 0.16).translate(0, 0.57, -0.36)), pink, 0.85);
  b.add('tail', loft([[0, 1.24, -0.86, 0.035, 0.035], [0, 1.16, -0.95, 0.025, 0.025], [0, 0.75, -0.94, 0.017, 0.017], [0, 0.6, -0.93, 0.016, 0.016]], 5), hide, 0.85);
  b.add('tuft', plain(loft([[0, 0.62, -0.93, 0.015, 0.015], [0, 0.52, -0.93, 0.04, 0.04], [0, 0.38, -0.92, 0.012, 0.012]], 5)), hoof);
  const g = b.build('cow');
  // No part of her stands above COW_H.
  g.userData.height = COW_H;
  return g;
}

let hideTex: THREE.CanvasTexture | null = null;

/** A cow's hide: white with black patches (the instance colour tints the white for a brown or a black coat). */
export function cowTexture(): THREE.Texture {
  if (hideTex) return hideTex;
  const S = 256;
  const [c, ctx] = canvas(S, S);
  ctx.fillStyle = '#e9e3d8';
  ctx.fillRect(0, 0, S, S);
  const rng = new Rng(1866);
  ctx.fillStyle = '#1c1816';
  for (let k = 0; k < 9; k++) {
    const x = rng.range(0, S);
    const y = rng.range(0, S);
    // A patch's edge wanders: a few harmonics round it, not corners.
    const [r, p1, p2] = [rng.range(22, 46), rng.range(0, 6.3), rng.range(0, 6.3)];
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        ctx.beginPath();
        for (let a = 0; a < 40; a++) {
          const t = (a / 40) * Math.PI * 2;
          const rr = r * (1 + 0.28 * Math.sin(2 * t + p1) + 0.16 * Math.sin(5 * t + p2));
          ctx.lineTo(x + ox + Math.cos(t) * rr, y + oy + Math.sin(t) * rr);
        }
        ctx.fill();
      }
    }
  }
  // The lie of the coat.
  for (let k = 0; k < 5000; k++) {
    ctx.fillStyle = `rgba(${rng.next() < 0.5 ? '40,28,20' : '255,246,230'},0.07)`;
    ctx.fillRect(rng.range(0, S), rng.range(0, S), 1.4, rng.range(4, 9));
  }
  // The strip the plain parts sample (plain()).
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, S * 0.94, S, S * 0.06);
  hideTex = toTexture(c);
  return hideTex;
}

/** A scarecrow on its post: straw-stuffed plaid shirt on a crossbar, denim legs hanging, a sack head under a straw hat. */
export function scarecrowGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const wood = 0x7a5a3a;
  const straw = 0xd9b65c;
  b.add('post', box(0.09, 2.15, 0.09, 0, 1.075, -0.04), wood);
  b.add('crossbar', box(1.5, 0.07, 0.07, 0, 1.68, -0.04), wood);
  b.add('shirt', box(0.5, 0.62, 0.24, 0, 1.45, 0.02), 0xa8352c);
  b.add('sleeves', box(1.24, 0.18, 0.2, 0, 1.68, 0.02), 0x8f2c25);
  for (const s of [-1, 1]) {
    b.add('cuff', new THREE.ConeGeometry(0.1, 0.18, 6).rotateZ((s * Math.PI) / 2).translate(s * 0.7, 1.68, 0.02), straw);
    b.add('leg', box(0.16, 0.62, 0.17, s * 0.12, 0.85, 0.02), 0x3d5a80);
    b.add('boot', new THREE.ConeGeometry(0.09, 0.16, 6).translate(s * 0.12, 0.48, 0.02), straw);
  }
  b.add('head', new THREE.SphereGeometry(0.2, 10, 7).scale(1, 1.1, 0.95).translate(0, 2.0, 0.02), 0xc8b28a);
  for (const s of [-1, 1]) b.add('eye', box(0.05, 0.05, 0.02, s * 0.07, 2.04, 0.21), 0x1a1a1a);
  b.add('mouth', box(0.14, 0.02, 0.02, 0, 1.93, 0.205), 0x3a2a1a);
  b.add('brim', cyl(0.34, 0.34, 0.03, 14, 0, 2.15, 0.02), straw, 0.95);
  b.add('crown', cyl(0.15, 0.18, 0.2, 10, 0, 2.17, 0.02), straw);
  return b.build('scarecrow');
}

let baleTex: THREE.CanvasTexture | null = null;

/** The faces of a stack of bales: four by four bales of straw, twine round each, dark seams between. */
export function baleTexture(): THREE.Texture {
  if (baleTex) return baleTex;
  const [c, ctx] = canvas(256, 256);
  const rng = new Rng(52);
  ctx.fillStyle = '#6a5426';
  ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    for (let k = -1; k < 4; k++) {
      const x = k * 64 + (row % 2) * 32;
      const y = row * 64;
      ctx.fillStyle = `rgb(${204 + rng.int(-14, 14)},${170 + rng.int(-14, 14)},${88 + rng.int(-10, 10)})`;
      ctx.fillRect(x + 2, y + 2, 60, 60);
      ctx.strokeStyle = 'rgba(120,90,40,0.55)';
      ctx.lineWidth = 1;
      for (let n = 0; n < 40; n++) {
        const sx = x + rng.range(4, 60);
        const sy = y + rng.range(4, 60);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + rng.range(-6, 6), sy + rng.range(-2, 2));
        ctx.stroke();
      }
      ctx.fillStyle = '#7a5a2c';
      for (const tx of [x + 20, x + 42]) ctx.fillRect(tx, y + 2, 3, 60);
    }
  }
  baleTex = toTexture(c);
  return baleTex;
}

/**
 * Apples on an orchard tree, hung from the outer sprays of the crown it is drawn with: `leaves` are its cards of
 * `perCard` vertices, `fit` the matrix the crown is drawn by, and only the first `cards` count, which every tier draws.
 * `far`: fewer, plainer and a little larger.
 */
export function applesGeometry(leaves: THREE.BufferGeometry, perCard: number, cards: number, fit: THREE.Matrix4, far = false): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const rng = new Rng(1987);
  const pos = leaves.getAttribute('position');
  const v = new THREE.Vector3();
  const middles = Array.from({ length: cards }, (_, k) => {
    const c = new THREE.Vector3();
    for (let i = 0; i < perCard; i++) c.add(v.fromBufferAttribute(pos, k * perCard + i));
    return c.divideScalar(perCard).applyMatrix4(fit);
  }).sort((p, q) => Math.hypot(q.x, q.z) - Math.hypot(p.x, p.z));
  // The outermost third of the crown.
  const outer = middles.slice(0, Math.ceil(cards / 3));
  for (let k = 0; k < outer.length; k += far ? 2 : 1) {
    const c = outer[k]!;
    const r = Math.hypot(c.x, c.z);
    const [a, reach] = [Math.atan2(c.z, c.x) + rng.range(-0.1, 0.1), r + rng.range(0, 0.1)];
    const s = rng.range(0.036, 0.046) * (far ? 1.3 : 1);
    b.add('apple', new THREE.OctahedronGeometry(s, far ? 0 : 1).translate(Math.cos(a) * reach, c.y - rng.range(0.05, 0.22), Math.sin(a) * reach), rng.chance(0.25) ? 0xb98a35 : rng.chance(0.5) ? 0x9c1f1f : 0xb23a28);
  }
  return b.build('apples');
}
