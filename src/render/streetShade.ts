// Diffuse sky light lost to the shopfronts' awnings and the porches and canopies over the pavement.
// Bake it into the existing wall sample so moving people and the things they walk past share the same shade.
import * as THREE from 'three';
import { smoothstep } from '../core/math';
import { CURB_H } from '../world/constants';
import { FOOTPRINT, type ElmFront } from '../world/eastElm';
import { localX, localZ, type PlanRect } from '../world/frame';
import type { WallField } from './interiorLight';
import { squaresOfRect } from './planGrid';

/** Diffuse view factor of the rectangle from its corner on a parallel plane.
 * Integrate h² / (π (x² + z² + h²)²) over [0,x] × [0,z]. Signed so four corners give any rectangle. */
function corner(x: number, z: number, h: number): number {
  const a = Math.sqrt(x * x + h * h);
  const b = Math.sqrt(z * z + h * h);
  return (x / a * Math.atan(z / a) + z / b * Math.atan(x / b)) / (2 * Math.PI);
}

export function skyBlocked(x0: number, x1: number, z0: number, z1: number, h: number): number {
  return corner(x1, z1, h) - corner(x0, z1, h) - corner(x1, z0, h) + corner(x0, z0, h);
}

const HEIGHT = 8;
const HEAD = 0.72;

/** R keeps the wall distance. G and B store the sky blocked at the kerb and part way up to the overhang.
 * A holds the height of the underside weighted by B, for linear filtering at the edges. */
export function shadePavement(
  texture: THREE.DataTexture, field: WallField, roofs: Iterable<PlanRect & { y0: number }>, shops: Iterable<ElmFront>,
): void {
  const { size, minX, minZ } = field;
  const cell = field.extent / size;
  const grid = { minX, minZ, nx: size, nz: size, cell };
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < field.data.length; i++) rgba[i * 4] = field.data[i]!;
  for (const box of roofs) {
    const h = box.y0 - CURB_H;
    if (h <= 0 || h > HEIGHT) continue;
    const edge = Math.min(4, h * 1.45);
    const r = { minX: box.minX - edge, maxX: box.maxX + edge, minZ: box.minZ - edge, maxZ: box.maxZ + edge };
    squaresOfRect(grid, box.frame, r, k => {
      const x = minX + (k % size + 0.5) * cell;
      const z = minZ + (Math.floor(k / size) + 0.5) * cell;
      const u = localX(box.frame, x, z), v = localZ(box.frame, x, z);
      const x0 = box.minX - u, x1 = box.maxX - u, z0 = box.minZ - v, z1 = box.maxZ - v;
      const fade = 255 * smoothstep(edge, 0.68 * edge, Math.max(x0, -x1, z0, -z1));
      const floor = skyBlocked(x0, x1, z0, z1, h) * fade;
      const head = skyBlocked(x0, x1, z0, z1, h * (1 - HEAD)) * fade;
      // Adjoining bays contribute to each other. Allow a little light bounced off the fabric.
      const i = k * 4;
      const more = Math.min(255 - rgba[i + 2]!, Math.round(head));
      rgba[i + 1] = Math.min(255, rgba[i + 1]! + Math.round(floor));
      rgba[i + 2]! += more;
      rgba[i + 3]! += Math.round(more * h / HEIGHT);
    });
  }
  // The ground sheets, carts and trestle tables have the same footprints as their collisions.
  for (const { frame, stands } of shops) for (const [kind, at] of stands) {
    const [w, d, h] = FOOTPRINT[kind];
    const centre = 0.13 + d / 2;
    const r = { minX: at - w / 2 - 1, maxX: at + w / 2 + 1, minZ: -0.87, maxZ: 1.13 + d };
    squaresOfRect(grid, frame, r, k => {
      const x = minX + (k % size + 0.5) * cell;
      const z = minZ + (Math.floor(k / size) + 0.5) * cell;
      const dx = Math.abs(localX(frame, x, z) - at) - w / 2;
      const dz = Math.abs(localZ(frame, x, z) - centre) - d / 2;
      const dist = Math.hypot(Math.max(0, dx), Math.max(0, dz));
      const foot = smoothstep(0.35 + h * 0.35, -0.18, dist);
      const i = k * 4 + 1;
      rgba[i] = Math.min(255, rgba[i]! + Math.round(foot * (kind === 'cart' ? 95 : 165)));
    });
  }
  texture.image = { width: size, height: size, data: rgba };
  texture.format = THREE.RGBAFormat;
  texture.needsUpdate = true;
}

export const PAVEMENT_SHADE = /* glsl */ `
float streetShade(vec3 shade, float y) {
  if (shade.r + shade.g <= 0.0) return 1.0;
  float h = ${HEIGHT.toFixed(1)} * shade.b / max(shade.g, 0.004);
  float k = smoothstep(0.0, max(0.55, h * ${HEAD.toFixed(2)}), y);
  float under = 1.0 - smoothstep(max(0.35, h - 0.3), max(0.7, h + 0.07), y);
  return 1.0 - min(0.73, mix(shade.r, shade.g, k) * 1.28) * under;
}
`;
