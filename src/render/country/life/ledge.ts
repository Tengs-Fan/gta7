// The telescope can resolve individual blades on Ram's Ledge. Keep the
// cropped middle low and let longer grasses grow among the sheltered stones.
import * as THREE from 'three';
import { TAU } from '../../../core/math';
import { Rng } from '../../../core/rng';
import { crownGround, RAM_LEDGE } from '../../../world/country/crown';
import { worldX, worldZ } from '../../../world/frame';
import { GeoBuilder, scaleRgb, type RGB } from '../../geo';
import type { WindUniforms } from '../../props';
import { leaf, reedMaterial, tube } from '../lakeShore';
import type { V } from '../parts';

const greens: RGB[] = [[0.085, 0.137, 0.043], [0.15, 0.184, 0.049], [0.125, 0.144, 0.03], [0.209, 0.177, 0.064]];
const shale: RGB[] = [[0.185, 0.145, 0.106], [0.146, 0.133, 0.116], [0.123, 0.131, 0.135], [0.162, 0.156, 0.104]];
const gold: RGB = [0.87, 0.49, 0.058];
const ivory: RGB = [0.88, 0.808, 0.618];
const violet: RGB = [0.38, 0.237, 0.601];
const outcrops = [
  [-23.5, -4.6, 3.3, 0.25], [-14, 4.1, 2.4, 0.17], [-8.6, -4.8, 1.6, 0.24],
  [-5, 5.3, 2.6, 0.11], [-2.15, -4.4, 1.23, 0.24], [2.84, -5.7, 1.58, 0.31],
  [2.37, 4.64, 1.68, 0.115], [6.2, -4.28, 1.2, 0.21], [8.8, 4.43, 1.2, 0.134],
] as const;

// Local u along the sandstone shelf, v downhill towards Opal Lookout.
function ground(u: number, v: number): number {
  return crownGround(worldX(RAM_LEDGE, u, v), worldZ(RAM_LEDGE, u, v));
}

/** Half-buried flakes with broken edges, following the old bedding planes. */
function stone(g: GeoBuilder, rng: Rng, u: number, v: number, r: number): void {
  const base: V[] = [], top: V[] = [];
  const n = rng.int(5, 7), az = rng.range(-0.56, 0.34), wide = rng.range(0.45, 0.86);
  const height = r * rng.range(0.38, 0.73);
  const crown: V = [u - r * 0.18, ground(u, v) + height, v + 0.09 * r];
  const tint = rng.pick(shale);
  for (let i = 0; i < n; i++) {
    const a = TAU * (i + rng.range(-0.26, 0.26)) / n;
    const x = r * Math.sin(a), z = r * wide * Math.cos(a);
    const du = x * Math.cos(az) - z * Math.sin(az), dv = z * Math.cos(az) + x * Math.sin(az);
    const k = rng.range(0.43, 0.85);
    base.push([u + du, ground(u + du, v + dv) - 0.011, v + dv]);
    top.push([u + k * du, crown[1] - height * rng.range(0.11, 0.56) - 0.14 * du, v + k * dv]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // Bake occlusion at the buried edge. The spare U coordinate carries
    // light up each facet, while V stays at zero to lock out the wind.
    const side = scaleRgb(tint, rng.range(0.45, 0.82));
    g.tri(...base[i]!, ...base[j]!, ...top[j]!, [0.06,0, 0.06,0, 0.78,0], side);
    g.tri(...base[i]!, ...top[j]!, ...top[i]!, [0.06,0, 0.78,0, 1,0], side);
    g.tri(...crown, ...top[i]!, ...top[j]!, [1.11,0, 1,0, 0.8,0], scaleRgb(tint, rng.range(0.76, 1.16)));
  }
}

function tussock(g: GeoBuilder, rng: Rng, u: number, v: number, h: number): void {
  const green = rng.pick(greens);
  const n = h < 0.1 ? 6 : 10;
  for (let i = 0; i < n; i++) {
    const a = TAU * (i + rng.next()) / n;
    const x = u + h * 0.15 * Math.cos(a), z = v + h * 0.15 * Math.sin(a);
    const tint = scaleRgb(green, rng.range(0.74, 1.26));
    leaf(g, x, ground(x, z) - 0.009, z, h * rng.range(0.62, 1.15), rng.range(0.009, 0.025),
      a, rng.range(0.18, 0.93), h > 0.14 ? 2 : 1, tint, scaleRgb(tint, 1.39));
  }
}

/** Sway drives both the leaf tips and the folded petals at the end of the stems. */
function bloom(g: GeoBuilder, rng: Rng, u: number, v: number, colour: RGB): void {
  const y = ground(u, v);
  const flower: V = [u + rng.range(-0.05, 0.05), y + rng.range(0.115, 0.205), v + rng.range(-0.02, 0.06)];
  tube(g, [u, y - 0.013, v], flower, 0.004, 0.002, 3, greens[0]!, 0, 1);
  const [x, h, z] = flower;
  const size = rng.range(0.018, 0.035), tilt = rng.range(-0.12, 0.78);
  const edge = (a: number): V => [x + size * Math.cos(a), h + size * (0.53 - tilt * Math.sin(a)), z + size * Math.sin(a)];
  const angle = rng.range(0, TAU);
  for (let i = 0; i < 5; i++) {
    const a = angle + i * TAU / 5;
    g.tri(...flower, ...edge(a + 0.48), ...edge(a - 0.48), [0,1, 0,1, 0,1], scaleRgb(colour, rng.range(0.77, 1.07)));
  }
}

export function ledgeMeadow(wind: WindUniforms): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const g = new GeoBuilder(true), rng = new Rng(503033);
  for (const [u, v, width, radius] of outcrops) {
    stone(g, rng, u, v, radius);
    for (let i = 0; i < 7; i++) {
      const du = rng.range(-width, width);
      stone(g, rng, u + du, v - 0.14 * du + rng.range(-0.39, 0.38), radius * rng.range(0.15, 0.68));
    }
  }
  const plants = g.vertexCount;
  // Broken drifts along the two lips, rather than a ring round each animal.
  for (const [u, v, span, blossoms] of [
    [-24, -4.2, 3, ivory], [-15, 3.9, 2.6, gold], [-11.5, -5.6, 1.8, gold],
    [-9.7, 4.6, 1.5, violet], [-7.1, -4.9, 1.65, ivory], [-4.8, 4.25, 1.9, gold],
    [-2.19, -4.68, 1.22, violet], [-1.48, 4.73, 1.27, ivory], [0.24, -5.32, 1.6, gold],
    [2.56, 4.97, 1.13, gold], [3.13, -5.45, 1.63, ivory], [5.44, 4.09, 1.37, violet],
    [6.75, -4.69, 1.32, gold], [8.88, 4.15, 1.47, ivory], [9.2, -3.79, 1.11, violet],
  ] as const) {
    for (let i = 0; i < 13; i++) {
      const a = rng.range(0, TAU), r = Math.sqrt(rng.next());
      const x = u + span * r * Math.cos(a), z = v + r * 0.83 * Math.sin(a);
      tussock(g, rng, x, z, rng.range(0.092, v < 0 ? 0.29 : 0.19));
      if (i < 2) for (let k = 0; k < 3; k++) bloom(g, rng, x + rng.range(-0.12, 0.12), z + rng.range(-0.08, 0.08), blossoms);
    }
  }
  const cropped = g.vertexCount;
  for (let i = 0; i < 280; i++) {
    const u = rng.range(-13, 10), v = rng.range(-5, 5.7);
    tussock(g, rng, u, v, rng.range(0.044, 0.097));
  }
  // Tufts in the lee break the straight lower rims of the largest stones.
  for (const [u, v, , r] of outcrops) {
    for (let i = 0; i < 6; i++) {
      const a = rng.range(-1.25, 1.25);
      tussock(g, rng, u + 1.08 * r * Math.sin(a), v + 0.76 * r * Math.cos(a), rng.range(0.049, 0.113));
    }
  }
  g.stand(RAM_LEDGE);
  const geometry = g.build();
  const uv = geometry.getAttribute('uv'), colour = geometry.getAttribute('color');
  for (let i = 0; i < g.vertexCount; i++) {
    const t = uv.getY(i), light = i < plants ? uv.getX(i) : 0.49 + 0.66 * t;
    colour.setXYZ(i, colour.getX(i) * light, colour.getY(i) * light, colour.getZ(i) * light);
    uv.setY(i, t * (i < cropped ? 0.47 : 0.3));
  }
  const meadow = new THREE.Mesh(geometry, reedMaterial(wind));
  meadow.receiveShadow = true;
  meadow.name = 'ram-ledge-meadow';
  return meadow;
}
