// three's mergeVertices for a geometry that has positions alone, with the same result many times faster: it keys each
// vertex by a string, and the shadow bodies of all cars together have a few hundred thousand of them.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** `source` (positions, with or without an index) with each vertex once: those that round to the same step of `tolerance` are one. */
export function weldPositions(source: THREE.BufferGeometry, tolerance: number): THREE.BufferGeometry {
  const p = source.getAttribute('position').array;
  // (A model file may hold them packed.)
  if (!(p instanceof Float32Array)) return mergeVertices(source, tolerance);
  const old = source.index?.array;
  const count = old ? old.length : p.length / 3;
  // (Its rounding, to the last bit.)
  const shift = Math.pow(10, Math.log10(1 / Math.max(tolerance, Number.EPSILON)));
  const half = tolerance * 0.5 * shift;
  let size = 16;
  while (size < count * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const keys = new Int32Array(count * 3);
  const from = new Uint32Array(count);
  const index = new Uint32Array(count);
  let n = 0;
  for (let i = 0; i < count; i++) {
    const at = (old ? old[i]! : i) * 3;
    const x = ~~(p[at]! * shift + half);
    const y = ~~(p[at + 1]! * shift + half);
    const z = ~~(p[at + 2]! * shift + half);
    let slot = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    for (;;) {
      const k = table[slot]!;
      if (k < 0) {
        table[slot] = n;
        keys[n * 3] = x;
        keys[n * 3 + 1] = y;
        keys[n * 3 + 2] = z;
        from[n] = at;
        index[i] = n++;
        break;
      }
      if (keys[k * 3] === x && keys[k * 3 + 1] === y && keys[k * 3 + 2] === z) {
        index[i] = k;
        break;
      }
      slot = (slot + 1) & (size - 1);
    }
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = p[from[i]! + k]!;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  g.setIndex(new THREE.BufferAttribute(n > 65535 ? index : new Uint16Array(index), 1));
  return g;
}
