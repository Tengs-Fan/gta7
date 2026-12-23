// A body drawn through sections: rings along a path in the plane x = const, each an ellipse across it, joined with smooth
// normals and closed at both ends. The county's animals are made of these.

import * as THREE from 'three';

/** A section: its middle (x, y, z), its half-width across (along x) and its half-depth square to the path. */
export type Section = readonly [number, number, number, number, number];

/** The loft through `s`, `sides` round and `steps` rings to a stretch (Catmull-Rom between the sections). uv: round by along, 1 a metre. */
export function loft(s: readonly Section[], sides = 10, steps = 2): THREE.BufferGeometry {
  const at = (k: number, t: number): number[] => {
    const p = [s[Math.max(0, k - 1)]!, s[k]!, s[Math.min(s.length - 1, k + 1)]!, s[Math.min(s.length - 1, k + 2)]!];
    return [0, 1, 2, 3, 4].map((i) => {
      const [a, b, c, d] = p.map((q) => q[i]!) as [number, number, number, number];
      return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    });
  };
  const rings: number[][] = [];
  for (let k = 0; k + 1 < s.length; k++) for (let j = 0; j < steps; j++) rings.push(at(k, j / steps));
  rings.push([...s[s.length - 1]!]);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let run = 0;
  rings.forEach((r, k) => {
    const a = rings[Math.max(0, k - 1)]!;
    const b = rings[Math.min(rings.length - 1, k + 1)]!;
    const l = Math.hypot(b[1]! - a[1]!, b[2]! - a[2]!) || 1;
    const [ty, tz] = [(b[1]! - a[1]!) / l, (b[2]! - a[2]!) / l];
    if (k > 0) run += Math.hypot(r[1]! - rings[k - 1]![1]!, r[2]! - rings[k - 1]![2]!);
    for (let i = 0; i <= sides; i++) {
      const u = (i / sides) * Math.PI * 2 - Math.PI / 2;
      const [w, h] = [Math.cos(u) * Math.max(r[3]!, 0.001), Math.sin(u) * Math.max(r[4]!, 0.001)];
      // Square to the path in its plane: (0, tz, -ty).
      pos.push(r[0]! + w, r[1]! + h * tz, r[2]! - h * ty);
      uv.push((i / sides) * 1.4, 0.1 + run * 0.45);
    }
  });
  const row = sides + 1;
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < sides; i++) idx.push(k * row + i, k * row + i + 1, (k + 1) * row + i + 1, k * row + i, (k + 1) * row + i + 1, (k + 1) * row + i);
  for (const [k, out] of [[0, false], [rings.length - 1, true]] as const) {
    const r = rings[k]!;
    const c = pos.length / 3;
    pos.push(r[0]!, r[1]!, r[2]!);
    uv.push(0.7, 0.1 + (out ? run * 0.45 : 0));
    for (let i = 0; i < sides; i++) idx.push(c, ...(out ? [k * row + i, k * row + i + 1] : [k * row + i + 1, k * row + i]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // The seam under the belly: both its columns take one normal.
  const n = g.getAttribute('normal');
  for (let k = 0; k < rings.length; k++) {
    const [a, b] = [k * row, k * row + sides];
    const v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

/** A leaf-shaped ear on the side `s` (-1 or 1) of a head, its root at (x, y, z), `l` long, standing out by `out` rad off upright. */
export function ear(s: number, x: number, y: number, z: number, l: number, w: number, out: number): THREE.BufferGeometry {
  return new THREE.SphereGeometry(1, 6, 5).scale(w * 0.4, l / 2, w).translate(0, l / 2, 0).rotateZ(-s * out).translate(s * x, y, z);
}
