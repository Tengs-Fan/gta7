// Opal Falls. Dipping beds of weathered granite stand proud of the steep
// survey. The headwater cuts through a scalloped tongue of blue spring ice.
import * as THREE from 'three';
import { lerp, smoothstep, TAU } from '../../core/math';
import { Rng } from '../../core/rng';
import { WATER_Y } from '../../world/constants';
import { GROTTO_MOUTH, grottoRoof } from '../../world/country/grotto';
import { crownGround } from '../../world/country/crown';
import { OPAL_FALLS as falls, streamHalfWidth, streamX, streamY } from '../../world/country/opalFalls';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { mountainMaterial } from './alpine';
import { rockMaterial } from './hills';
import type { CountryView } from './index';
import type { V } from './parts';

// The melt stream breaks over these three stones before reaching the lip.
// Relative to streamX and streamY, in metres at each stone's centre.
export const OPAL_RAPIDS = [
  { z: -85.8, dx: 0.38, r: 0.57, h: 0.14 },
  { z: -77.1, dx: -1.18, r: 0.48, h: 0.13 },
  { z: -64.2, dx: 2.24, r: 0.74, h: 0.23 },
] as const;

const granite: RGB = [0.159, 0.156, 0.151];
const iron: RGB = [0.213, 0.156, 0.112];
const slate: RGB = [0.096, 0.112, 0.126];
const snow: RGB = [0.399, 0.539, 0.636];
const ice: RGB = [0.175, 0.451, 0.559];

// The wall faces south. Read it sideways to get the true depth at each
// elevation, including where the west headwall recedes to reveal the falls.
function faceZ(x: number, y: number): number {
  let a = falls.z - 12, b = falls.impactZ + 10;
  for (let i = 0; i < 13; i++) {
    const z = (a + b) / 2;
    if (crownGround(x, z) > y) a = z;
    else b = z;
  }
  return (a + b) / 2;
}

// The projecting ribs fan apart towards the lake. Each rib follows a
// different joint, so thin fractures can die away inside a larger spur.
const ribs = [
  // foot x, shoulder x, low, high, radius, relief
  [-17.8, -12.1, 0.1, 35, 5.6, 1.7], [-21, -16.1, 9.5, 22, 3.4, 0.71],
  [-12.6, -10.1, 0.4, 43.7, 5.1, 2.05], [-9.7, -6.6, 20, 45.71, 3.6, 1.13],
  [-12, -6.7, 1.2, 26.4, 4.9, 1.62], [-7.91, -9, 0.3, 15, 3.6, 0.89],
  [-15.43, -18.81, 25, 39, 4.6, 0.93],
  [6.2, 10.2, 0.24, 21.6, 3.9, 1.38], [12.7, 6.3, 3.8, 45.6, 5.6, 1.63],
  [12.9, 10.8, 0.4, 24.5, 4.1, 2.15], [13.5, 15.4, 12, 44.9, 5, 1.54],
  [18.45, 14.3, 0.1, 26.2, 4.2, 1.81], [21.4, 17.1, 6, 19.2, 4.24, 0.84],
  [17.9, 18.4, 31.2, 47.3, 3.82, 0.85],
] as const;

// Continue the granite ribs over the cut in the bottom of the cliff.
// The first course follows the low ceiling inside the falls. Three broken
// courses turn out into the spray and the last sinks into the headwall.
function arch(g: GeoBuilder): void {
  const rng = new Rng(3945);
  const { x, z } = GROTTO_MOUTH;
  const mouth: V[] = [[-2.64, -1.48, z - 0.31], [-2.56, -0.52, z - 0.32]];
  for (let i = -5; i <= 4; i++) {
    const u = 0.5 * i;
    mouth.push([u, grottoRoof(x + u, z - 0.5) + 0.02, z - 0.49]);
  }
  mouth.push([2.24, -1.62, z - 0.33]);
  let prev: V[] = [];
  for (let j = 0; j <= 5; j++) {
    const row: V[] = [];
    for (let i = 0; i < mouth.length; i++) {
      const [u, h, v] = mouth[i]!;
      const t = j / 5, a = Math.PI * i / (mouth.length - 1);
      const dx = lerp(u, -0.35 - 6.63 * Math.cos(a), t) + (j ? rng.range(-0.14, 0.14) : 0);
      const high = lerp(h, -2.25 + 8.98 * Math.sin(a) + dx * 0.12, t) + (j ? rng.range(-0.18, 0.21) : 0);
      const relief = [0, 0.12, 0.46, 0.55, 0.27, -0.32][j]! + rng.range(-0.17, 0.14);
      row.push([x + dx, high, j === 0 ? v : faceZ(x + dx, high) + relief]);
    }
    if (j) for (let i = 1; i < row.length; i++) {
      const a = prev[i - 1]!, b = prev[i]!, c = row[i]!, d = row[i - 1]!;
      g.tri(...a, ...b, ...d, [0, 0, 0, 0, 0, 0]);
      g.tri(...d, ...b, ...c, [0, 0, 0, 0, 0, 0]);
    }
    prev = row;
  }
}

function wall(rng: Rng, tile: number): THREE.BufferGeometry {
  const g = new GeoBuilder();
  for (const [foot, head, base, peak, radius, depth] of ribs) {
    const n = Math.ceil(radius * 2), rows = Math.ceil((peak - base) * 0.78);
    const rake = rng.range(-0.44, 0.19);
    const tilt = rng.range(0.6, 1.55);
    let prev: V[] = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, y = lerp(base, peak, t);
      const end = smoothstep(0, 0.19, t) * smoothstep(1, 0.77, t);
      const axis = lerp(foot, head, t) + Math.sin(y * 0.42 + foot) * 0.43;
      const width = radius * (0.93 - 0.4 * t + 0.17 * Math.sin(y * 0.78) + rng.range(-0.085, 0.095));
      const shelf = rng.range(0.64, 1.15);
      const row: V[] = [];
      for (let i = 0; i <= n; i++) {
        const u = 2 * (i + rng.range(-0.23, 0.23)) / n - 1;
        const dx = axis + width * u;
        const x = falls.x + dx;
        const dy = (rake * (dx - foot) + rng.range(-0.42, 0.42)) * smoothstep(0, 5, y) * (1 - smoothstep(39, 45, y));
        const h = y + dy;
        const edge = i === 0 || j === 0 || i === n || j === rows;
        const joint = Math.abs(u + 0.195 * Math.sin(y * 0.28 + dx * 0.42));
        const wear = Math.max(0, 1 - joint * tilt) * shelf * rng.range(0.7, 1.18);
        const out = depth * wear * end * (0.24 + 0.76 * smoothstep(5.4, 8.1, Math.abs(dx)));
        row.push([x, h, faceZ(x, h) + (edge ? -0.55 : out)]);
      }
      if (j) for (let i = 1; i <= n; i++) {
        const a = prev[i - 1]!, b = prev[i]!, c = row[i]!, d = row[i - 1]!;
        g.tri(...a, ...b, ...c, [0, 0, 0, 0, 0, 0]);
        g.tri(...a, ...c, ...d, [0, 0, 0, 0, 0, 0]);
      }
      prev = row;
    }
  }

  arch(g);

  // The same triplanar projection as the mountain carries mineral seams and
  // moss right across the join. Darken undercuts and the path of the spray.
  const geo = g.build(), p = geo.getAttribute('position'), n = geo.getAttribute('normal');
  const course = new Float32Array(4 * p.count), land = new Float32Array(2 * p.count);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = Math.abs(x - falls.x) + 0.95 * Math.sin(x * 2.49 + 0.16 * y);
    const dry = smoothstep(6, 14, d) * smoothstep(WATER_Y, 9, y);
    course[4 * i + 2] = 12;
    course[4 * i + 3] = 8;
    land[2 * i] = 10;
    land[2 * i + 1] = (0.39 + 0.48 * dry) * (0.55 + 0.45 * smoothstep(-0.74, 0.14, n.getY(i)));
    uv.setXY(i, x / tile, z / tile);
  }
  geo.setAttribute('aCourse', new THREE.BufferAttribute(course, 4));
  geo.setAttribute('aShoulder', new THREE.BufferAttribute(land, 2));
  return geo;
}

/** Scree and small erratics. Their skirts follow even the steepest bank. */
function chip(g: GeoBuilder, rng: Rng, x: number, z: number, r: number, h: number, tone: RGB, worn = false): void {
  const crown: V = [x, crownGround(x, z) + h, z];
  const n = rng.int(5, 7), base: V[] = [], edge: V[] = [];
  const tilt = rng.range(-0.41, 0.36);
  for (let i = 0; i < n; i++) {
    const a = (i + rng.range(-0.27, 0.27)) * TAU / n;
    const dx = r * Math.sin(a), dz = tilt * dx + r * 0.66 * Math.cos(a);
    base.push([x + dx, crownGround(x + dx, z + dz) - 0.032, z + dz]);
    const k = rng.range(0.33, 0.9);
    edge.push([x + k * dx, crownGround(x + k * dx, z + k * dz) + h * rng.range(worn ? 0.61 : 0.35, 0.84), z + k * dz]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    g.quad(...base[i]!, ...base[j]!, ...edge[j]!, ...edge[i]!, [0.14, 0, 0.14, 0, 0.76, 0, 1, 0], scaleRgb(tone, rng.range(0.57, 0.87)));
    g.tri(...crown, ...edge[i]!, ...edge[j]!, [1.08, 0, 1, 0, 0.87, 0], scaleRgb(tone, rng.range(0.82, 1.14)));
  }
}

function banks(g: GeoBuilder, rng: Rng): void {
  for (const { z, dx, r, h } of OPAL_RAPIDS) {
    const x = streamX(z) + dx;
    chip(g, rng, x, z, r, streamY(z) + h - crownGround(x, z), slate, true);
  }
  for (const [at, side] of [[-89, 1], [-84.5, -1], [-75.7, 1], [-69.5, -1], [-63.8, -1], [-60, 1], [-55.65, -1], [-55.5, 1]] as const) {
    for (let i = 0; i < 15; i++) {
      const z = Math.min(falls.z - 0.9, at + rng.range(-2.26, 1.95));
      const x = streamX(z) + side * (streamHalfWidth(z) + rng.range(-0.11, 1.72));
      const r = rng.range(0.07, i < 4 ? 0.86 : 0.31);
      chip(g, rng, x, z, r, Math.min(0.24, r * rng.range(0.18, 0.58)), rng.pick([slate, granite, iron]));
    }
  }
}

// A cornice over the stream. Behind the broken edge, the snowpack follows
// the survey's diagonals on a half-metre subdivision. The drifts can taper
// completely into the rock without bridging a crease in the hillside.
function spring(g: GeoBuilder, rock: GeoBuilder, rng: Rng): void {
  const centre = Math.round(streamX(falls.sourceZ));
  const columns = 34, stride = columns + 1;
  const points: V[] = [], light: number[] = [], above: boolean[] = [];
  const draw = (a: number, b: number, c: number, tone: RGB) => {
    if (above[a] || above[b] || above[c]) {
      g.tri(...points[a]!, ...points[b]!, ...points[c]!, [light[a]!, 0, light[b]!, 0, light[c]!, 0], tone);
    }
  };
  for (let j = -3; j <= 23; j++) for (let i = 0; i <= columns; i++) {
    const u = (i - columns / 2) * 0.5, x = centre + u;
    const edge = 0.57 + 0.23 * Math.sin(u * 2.6) - 0.21 * Math.cos(u * 0.8) + rng.range(-0.09, 0.09);
    const z = falls.sourceZ + (j < 0 ? edge + (j === -3 ? -0.22 : j === -1 ? -0.11 : 0) : -0.5 * j);
    const y = crownGround(x, z);
    const fold = Math.sin(u * 1.73 + z * 0.79) - 0.4 * Math.cos(z * 1.71 + u);
    const seam = 1 - smoothstep(0, 0.34, Math.abs(Math.sin(2.07 * u + z * 0.58 + fold)));
    const sides = Math.abs(u + 0.34 * Math.sin(z)) + smoothstep(0, 8, j) * 1.38 * fold;
    const fade = Math.max(smoothstep(3.85, 6.64, sides), smoothstep(13 - 3 * fold, 23, j));
    let lift = lerp(0.245 + 0.048 * fold - 0.11 * seam, -0.18, fade);
    if (j < 0) lift = lerp(j === -3 ? -0.12 : j === -2 ? 0.29 : 0.4, -0.28, fade);
    else if (j <= 3 && Math.abs(x - streamX(z)) < streamHalfWidth(z) + 0.13) {
      // Keep the upstream end of the ribbon under ice as it rises from the bed.
      lift = Math.max(lift, streamY(z) + 0.062 - y);
    }
    const k = points.length;
    points.push([x, y + lift, z]);
    light.push((j === -3 ? 0.14 : j === -2 ? 0.55 : 0.96 - 0.26 * seam + 0.062 * fold) * (1 - 0.8 * fade));
    above.push(lift > 0);
    if (i === 0 || j === -3) continue;
    const a = k - stride - 1, b = k - stride, d = k - 1;
    const colour = j < 0 ? ice : snow;
    draw(a, b, k, colour);
    draw(a, k, d, colour);
  }

  // The banks are fractured slate. Only a handful of blocks directly
  // against the ice have a cap of dirty frost left on the uphill face.
  for (const [dx, z, span] of [[-5.5, -97, 2.5], [-4.7, -91.5, 1.57], [-6.8, -89.5, 2], [4.7, -91.5, 1.1], [6.6, -90, 1.9], [5.9, -95, 2.45]] as const) {
    for (let k = 0; k < 18; k++) {
      const x = centre + dx + rng.range(-span, span), v = z + rng.range(-1.35, 1.32);
      const r = k < 5 ? rng.range(0.47, 1.13) : rng.range(0.07, 0.4);
      const h = Math.min(0.285, r * rng.range(0.26, 0.56));
      chip(rock, rng, x, v, r, h, k % 4 === 0 ? granite : slate);
      if (k < 3 && z < falls.sourceZ) chip(g, rng, x + 0.07, v - r * 0.2, r * 0.76, h + 0.044, [0.27, 0.41, 0.45]);
    }
  }
}

function finish(g: GeoBuilder, rock: boolean): THREE.BufferGeometry {
  const geo = g.build();
  const p = geo.getAttribute('position'), c = geo.getAttribute('color'), uv = geo.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const light = uv.getX(i);
    let wet = 0;
    if (rock) {
      const d = Math.abs(x - streamX(z)) - streamHalfWidth(z);
      const vein = Math.sin(x * 3.48 + y * 0.073) + 0.56 * Math.sin(z * 1.6 + y * 0.29);
      wet = 1 - smoothstep(0.12, 5.2, d + vein);
    } else {
      uv.setXY(i, (x - falls.x) * 0.37, (z - falls.sourceZ) * 0.43 - y * 0.14);
    }
    c.setXYZ(i, light * c.getX(i) * (1 - 0.74 * wet), light * c.getY(i) * (1 - 0.61 * wet), light * c.getZ(i) * (1 - 0.55 * wet));
  }
  if (rock) geo.deleteAttribute('uv');
  return geo;
}

export function buildOpalRock(view: CountryView): void {
  const rock = new GeoBuilder(true), neve = new GeoBuilder(true);
  const rng = new Rng(817409);
  const cliff = wall(new Rng(73619), view.city.ground.tile('road'));
  banks(rock, rng);
  spring(neve, rock, rng);
  const stone = rockMaterial(view) as THREE.MeshStandardMaterial;
  stone.roughness = 0.59;
  // Reuse the fine, wind-swept grain already loaded for the beach. Remove
  // its ochre cast in linear light before applying the blue and grey ice.
  const frost = view.city.wet.patch(view.city.ground.material('sand'));
  frost.color.setRGB(2.91, 3.82, 6.51).multiplyScalar(frost.aoMap ? 1 : 0.46);
  frost.aoMap = null;
  frost.vertexColors = true;
  frost.normalScale.setScalar(0.83);
  frost.roughness = 0.79;
  view.add(cliff, mountainMaterial(view, true), { name: 'opal-headwall', shadow: true, split: false });
  view.add(finish(rock, true), stone, { name: 'opal-rock', shadow: true, split: false });
  view.add(finish(neve, false), frost, { name: 'opal-ice', shadow: true, split: false });
}
