// An open book and a record sleeve in one batch, using the same aKind selector as carried bags.
// Both lie on the xz plane, spine along +z. The customer looks down on the +y side.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const READING = { reader: 1, vinyl: 2 } as const;

export function browsingGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  function add(kind: number, hex: number, geometry: THREE.BufferGeometry) {
    const g = geometry.toNonIndexed();
    const n = g.getAttribute('position').count;
    const colour = new Float32Array(3 * n);
    const c = new THREE.Color(hex);
    for (let i = 0; i < n; i++) c.toArray(colour, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
    parts.push(g);
  }

  const { reader, vinyl } = READING;
  const cover = 0xa73927;
  for (const side of [-1, 1]) {
    const leaf = (x: number, y: number, z: number, w: number, h: number, d: number, hex: number) =>
      add(reader, hex, new THREE.BoxGeometry(w, h, d).translate(side * x, y, z).rotateZ(side * 0.26));
    leaf(0.077, 0, 0, 0.154, 0.006, 0.216, cover);
    leaf(0.075, 0.01, 0, 0.145, 0.016, 0.206, 0xffedc2);
    // Gilt rules on the binding, and the columns of print visible over the shopper's shoulder.
    for (const z of [-0.083, 0.083]) leaf(0.076, -0.004, z, 0.15, 0.003, 0.006, 0xf8bf65);
    for (let i = 0; i < 9; i++) leaf(0.072, 0.0185, 0.078 - i * 0.018, i % 4 ? 0.11 : 0.078, 0.001, 0.004, 0x785340);
  }
  add(reader, cover, new THREE.BoxGeometry(0.014, 0.017, 0.218));
  add(reader, 0x1da498, new THREE.BoxGeometry(0.011, 0.002, 0.057).translate(0.018, 0.013, -0.12));

  add(vinyl, 0x196774, new THREE.BoxGeometry(0.315, 0.009, 0.315));
  for (const side of [-1, 1]) {
    add(vinyl, 0xf5b96a, new THREE.BoxGeometry(0.315, 0.002, 0.115).translate(0, side * 0.005, 0.023));
    add(vinyl, 0x1d1822, new THREE.CylinderGeometry(0.123, 0.123, 0.002, 24).translate(0, side * 0.007, 0));
    add(vinyl, 0xfc6849, new THREE.CylinderGeometry(0.041, 0.041, 0.002, 16).translate(0, side * 0.009, 0));
  }
  return mergeGeometries(parts);
}
