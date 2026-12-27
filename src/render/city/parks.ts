// What stands in the city's parks and on Civic Plaza besides their trees, benches and lamps: flowers in the beds that
// parkMap.ts lays out, clipped hedges and granite kerbs on the plaza, a playground in a bark pit in each park, picnic
// tables under the trees and cafe tables by the plaza's fountain. None of it is solid, like the rest of the dressing
// (dressing.ts), whose rules keep it off the walks, the spawns and every prop. Drawn whole near the camera and in its
// large faces beyond (kitLod.ts).

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { rectCentre, toWorld } from '../../world/frame';
import { DressingRules } from '../dressing';
import { broadleafTexture } from '../foliage';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import { face, strut, type V } from '../setPieceModels';
import type { CityView } from './index';
import { FlowerBeds, PLANTS, type Plant } from './flowerBeds';
import { LodBatch } from './kitLod';
import { lanternPosts } from './lanterns';
import { mastGlass, plantDocks } from './dockYard';
import { dressYards } from './louYard';
import { dressPromenade, rim } from './promenade';
import { dressWedges } from './wedges';
import { lineDist, parkPlan, PIT, type Bed, type ParkArea } from './parkMap';

const UV = [0, 0, 1, 0, 1, 1, 0, 1];
const STEEL: RGB = [0.42, 0.43, 0.44];
const TIMBER: RGB = [0.27, 0.17, 0.095];

/** A frame at (x, y, z) turned by `rot`: +z faces (sin rot, cos rot). */
export const frame = (x: number, y: number, z: number, rot: number) => {
  const [c, s] = [Math.cos(rot), Math.sin(rot)];
  return (lx: number, ly: number, lz: number): V => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
};
type Frame = ReturnType<typeof frame>;

/** A round bar from a to b, its radius at each end, in `n` flats, open at the ends. */
export function tube(g: GeoBuilder, a: V, b: V, ra: number, rb: number, n: number, c: RGB): void {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  const s = new THREE.Vector3().crossVectors(Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), d).normalize();
  const t = new THREE.Vector3().crossVectors(d, s);
  const on = (o: V, r: number, i: number): V => {
    const [p, q] = [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r];
    return [o[0] + s.x * p + t.x * q, o[1] + s.y * p + t.y * q, o[2] + s.z * p + t.z * q];
  };
  for (let i = 0; i < n; i++) g.quad(...on(a, ra, i), ...on(a, ra, i + 1), ...on(b, rb, i + 1), ...on(b, rb, i), UV, c);
}

/** A block in a frame, from corner to corner. */
function slab(g: GeoBuilder, at: Frame, a: V, b: V, c: RGB): void {
  const p = (i: number): V => at(i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]);
  const o = at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  for (const [i, j, k, l] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5], [2, 3, 7, 6], [0, 1, 5, 4]] as const) {
    const [q, r, s, t] = [p(i), p(j), p(k), p(l)];
    face(g, q, r, s, t, [(q[0] + s[0]) / 2 - o[0], (q[1] + s[1]) / 2 - o[1], (q[2] + s[2]) / 2 - o[2]], c, UV);
  }
}

// ---------------------------------------------------------------------------
// Flowers

/** Each bed's rows, from its edges to its middle. */
const SCHEMES: ReadonlyArray<readonly Plant[]> = [
  [PLANTS.white, PLANTS.geranium, PLANTS.salvia],
  [PLANTS.marigold, PLANTS.petunia, PLANTS.lily],
  [PLANTS.white, PLANTS.petunia, PLANTS.salvia],
  [PLANTS.petunia, PLANTS.white, PLANTS.geranium],
  [PLANTS.white, PLANTS.marigold, PLANTS.salvia],
];
/** How long a stretch of bed is that is whole or far as one (m). */
const STRETCH = 7;

function plantBed(view: CityView, beds: FlowerBeds, area: ParkArea, bed: Bed, rng: Rng): void {
  beds.open();
  let along = 0;
  const ground = (x: number, z: number) => view.world.groundHeight(x, z);
  const scheme = SCHEMES[(bed.kind + Math.abs(Math.round(area.cx))) % SCHEMES.length]!;
  const step = 0.24;
  const rows = Math.max(2, Math.round((bed.half * 2) / step));
  for (let i = 1; i < bed.line.length; i++) {
    const [[ax, az], [bx, bz]] = [bed.line[i - 1]!, bed.line[i]!];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / step));
    for (let k = 0; k < n; k++) {
      along += len / n;
      if (along > STRETCH) {
        beds.open();
        along = 0;
      }
      for (let r = 0; r < rows; r++) {
        const o = -bed.half + 0.14 + (r / (rows - 1)) * (bed.half * 2 - 0.28);
        if (bed.hedge && Math.abs(o) > bed.half - 0.3) continue;
        const ring = Math.min(scheme.length - 1, Math.floor(((bed.half - Math.abs(o)) / bed.half) * scheme.length));
        const t = (k + 0.5 + (r % 2) * 0.5) / n;
        const lx = ax + (bx - ax) * t - ((bz - az) / len) * o + rng.range(-0.05, 0.05);
        const lz = az + (bz - az) * t + ((bx - ax) / len) * o + rng.range(-0.05, 0.05);
        // A few have died, and none grow at a tree's foot.
        if (rng.chance(0.05) || area.trees.some((q) => Math.hypot(q.x - lx, q.z - lz) < q.r + 0.35)) continue;
        const { x, z } = toWorld(area.frame, lx, lz);
        beds.plant(x, ground(x, z) - 0.02, z, scheme[ring]!, rng);
      }
    }
  }
  if (!bed.hedge) return;
  const [a, b] = [bed.line[0]!, bed.line[bed.line.length - 1]!];
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  const parts = Math.ceil((x1 - x0) / STRETCH);
  for (let k = 0; k < parts; k++) {
    beds.open();
    const at = (q: number) => x0 + ((x1 - x0) * q) / parts;
    for (const s of [-1, 1]) beds.hedge(toWorld(area.frame, at(k), a[1] + s * (bed.half - 0.16)), toWorld(area.frame, at(k + 1), a[1] + s * (bed.half - 0.16)), CURB_H);
  }
}

// ---------------------------------------------------------------------------
// The playground, one size on every tier but for its thin parts

const RED: RGB = [0.5, 0.035, 0.03];
const YELLOW: RGB = [0.72, 0.42, 0.03];
const BLUE: RGB = [0.03, 0.12, 0.36];
const GREEN: RGB = [0.05, 0.23, 0.08];

type Piece = { hx: number; hz: number; draw: (near: GeoBuilder, far: GeoBuilder, at: Frame) => void };

const swing: Piece = {
  hx: 2.3, hz: 1.3,
  draw: (near, far, at) => {
    for (const g of [near, far]) {
      const n = g === near ? 8 : 4;
      tube(g, at(-2.05, 2.35, 0), at(2.05, 2.35, 0), 0.045, 0.045, n, BLUE);
      for (const x of [-1.95, 1.95]) for (const z of [-1, 1]) tube(g, at(x + Math.sign(x) * 0.15, -0.05, z * 1.05), at(x, 2.35, 0), 0.04, 0.04, n, RED);
    }
    for (const [x, sway] of [[-0.95, 0.1], [0.75, -0.28]] as const) {
      const seat = 0.48 + Math.abs(sway) * 0.1;
      for (const s of [-0.23, 0.23]) tube(near, at(x + s, 2.33, 0), at(x + s, seat, sway), 0.008, 0.008, 4, STEEL);
      slab(near, at, [x - 0.25, seat - 0.025, sway - 0.09], [x + 0.25, seat, sway + 0.09], [0.03, 0.03, 0.032]);
    }
  },
};

const slide: Piece = {
  hx: 1.0, hz: 3.0,
  draw: (near, far, at) => {
    // A tower with a pitched roof at the back, its ladder behind, the chute out in front.
    const deck = 1.45;
    for (const g of [near, far]) {
      const n = g === near ? 8 : 4;
      for (const x of [-0.6, 0.6]) for (const z of [-2, -0.8]) tube(g, at(x, -0.05, z), at(x, 2.75, z), 0.05, 0.05, n, GREEN);
      slab(g, at, [-0.62, deck - 0.08, -2.02], [0.62, deck, -0.78], [0.2, 0.2, 0.21]);
      for (const s of [-1, 1]) {
        slab(g, at, [s * 0.6 - 0.02, deck + 0.05, -1.95], [s * 0.6 + 0.02, deck + 0.75, -0.85], YELLOW);
        face(g, at(s * 0.8, 2.6, -2.2), at(s * 0.8, 2.6, -0.6), at(0, 3.2, -0.6), at(0, 3.2, -2.2), [0, 1, 0], RED, UV);
        face(g, at(s * 0.8, 2.59, -2.2), at(s * 0.8, 2.59, -0.6), at(0, 3.19, -0.6), at(0, 3.19, -2.2), [0, -1, 0], scaleRgb(RED, 0.6), UV);
      }
      for (const z of [-2.2, -0.6]) for (const d of [-1, 1]) g.tri(...at(-0.8 * d, 2.6, z), ...at(0.8 * d, 2.6, z), ...at(0, 3.2, z), [0, 0, 1, 0, 0.5, 1], RED);
      const run = g === near ? 9 : 3;
      const on = (i: number): [number, number] => {
        const t = i / run;
        return [deck - (deck - 0.32) * (t < 0.85 ? (t / 0.85) ** 1.12 : 1), -0.8 + 3.5 * t];
      };
      for (let i = 0; i < run; i++) {
        const [[y0, z0], [y1, z1]] = [on(i), on(i + 1)];
        face(g, at(-0.26, y0, z0), at(0.26, y0, z0), at(0.26, y1, z1), at(-0.26, y1, z1), [0, 1, 0], [0.5, 0.51, 0.52], UV);
        face(g, at(-0.26, y0 - 0.03, z0), at(0.26, y0 - 0.03, z0), at(0.26, y1 - 0.03, z1), at(-0.26, y1 - 0.03, z1), [0, -1, 0], YELLOW, UV);
        for (const s of [-1, 1]) for (const d of [-1, 1]) face(g, at(s * 0.28 + d * 0.012, y0 - 0.03, z0), at(s * 0.28 + d * 0.012, y1 - 0.03, z1), at(s * 0.28 + d * 0.012, y1 + 0.17, z1), at(s * 0.28 + d * 0.012, y0 + 0.17, z0), [at(d, 0, 0)[0] - at(0, 0, 0)[0], 0, at(d, 0, 0)[2] - at(0, 0, 0)[2]], YELLOW, UV);
      }
    }
    for (const x of [-0.25, 0.25]) tube(near, at(x, -0.05, -2.65), at(x, deck + 0.7, -2.05), 0.025, 0.025, 6, RED);
    for (let k = 1; k < 6; k++) tube(near, at(-0.25, k * 0.25, -2.65 + k * 0.07), at(0.25, k * 0.25, -2.65 + k * 0.07), 0.018, 0.018, 5, STEEL);
    tube(near, at(0, 0, 2.3), at(0, 0.33, 2.3), 0.04, 0.04, 6, GREEN);
  },
};

const dome: Piece = {
  hx: 1.75, hz: 1.75,
  draw: (near, far, at) => {
    const on = (ring: number, k: number): V => {
      const [e, a] = [(ring / 3) * (Math.PI / 2), ((k + (ring % 2) * 0.5) / 8) * Math.PI * 2];
      return at(Math.cos(e) * Math.cos(a) * 1.7, Math.sin(e) * 1.55 - 0.04, Math.cos(e) * Math.sin(a) * 1.7);
    };
    for (const g of [near, far]) {
      const [r, n] = g === near ? [0.021, 6] as const : [0.024, 3] as const;
      for (let k = 0; k < 8; k++) {
        for (const ring of [1, 2]) tube(g, on(ring, k), on(ring, k + 1), r, r, n, ring === 1 ? YELLOW : BLUE);
        tube(g, on(0, k), on(1, k), r, r, n, RED);
        tube(g, on(0, k + 1), on(1, k), r, r, n, RED);
        tube(g, on(1, k), on(2, k), r, r, n, BLUE);
        if (g === near) tube(g, on(1, k), on(2, k + 1), r, r, n, BLUE);
        tube(g, on(2, k), at(0, 1.51, 0), r, r, n, YELLOW);
      }
    }
  },
};

const springer = (c: RGB): Piece => ({
  hx: 0.4, hz: 0.55,
  draw: (near, far, at) => {
    for (let k = 0; k < 20; k++) {
      const p = (i: number): V => at(Math.cos(i * 1.1) * 0.09, i * 0.017, Math.sin(i * 1.1) * 0.09);
      tube(near, p(k), p(k + 1), 0.013, 0.013, 4, [0.1, 0.1, 0.1]);
    }
    for (const g of [near, far]) {
      // A horse cut from board: body, neck, head, tail; a seat between its two sides.
      for (const s of [-0.13, 0.13]) {
        const plate = (a: V, b: V) => slab(g, at, [s - 0.015, a[1], a[2]], [s + 0.015, b[1], b[2]], c);
        plate([0, 0.34, -0.42], [0, 0.62, 0.3]);
        plate([0, 0.6, 0.12], [0, 0.95, 0.36]);
        plate([0, 0.8, 0.3], [0, 0.97, 0.54]);
      }
      slab(g, at, [-0.15, 0.6, -0.3], [0.15, 0.65, 0.08], [0.06, 0.06, 0.065]);
    }
    tube(near, at(-0.26, 0.82, 0.22), at(0.26, 0.82, 0.22), 0.014, 0.014, 5, STEEL);
    tube(near, at(-0.26, 0.42, 0.05), at(0.26, 0.42, 0.05), 0.014, 0.014, 5, STEEL);
  },
});

const seesaw: Piece = {
  hx: 0.35, hz: 1.7,
  draw: (near, far, at) => {
    const y = (z: number) => 0.55 + z * 0.16;
    for (const g of [near, far]) {
      const n = g === near ? 8 : 4;
      tube(g, at(0, y(-1.6), -1.6), at(0, y(1.6), 1.6), 0.05, 0.05, n, YELLOW);
      for (const s of [-1, 1]) {
        tube(g, at(s * 0.25, -0.05, 0), at(0, 0.55, 0), 0.035, 0.035, n, BLUE);
        slab(g, at, [-0.14, y(s * 1.45) + 0.04, s * 1.45 - 0.17], [0.14, y(s * 1.45) + 0.08, s * 1.45 + 0.17], RED);
      }
    }
    for (const s of [-1, 1]) {
      tube(near, at(0, y(s * 1.15), s * 1.15), at(0, y(s * 1.15) + 0.3, s * 1.15), 0.015, 0.015, 5, STEEL);
      tube(near, at(-0.17, y(s * 1.15) + 0.3, s * 1.15), at(0.17, y(s * 1.15) + 0.3, s * 1.15), 0.015, 0.015, 5, STEEL);
    }
  },
};

const picnic: Piece = {
  hx: 1.0, hz: 0.85,
  draw: (near, far, at) => {
    const wood = (k: number): RGB => scaleRgb(TIMBER, 0.85 + 0.3 * ((k * 5) % 7) / 7);
    for (let k = 0; k < 5; k++) slab(near, at, [-0.95, 0.72, -0.36 + k * 0.148], [0.95, 0.755, -0.36 + k * 0.148 + 0.135], wood(k));
    slab(far, at, [-0.95, 0.72, -0.36], [0.95, 0.755, 0.37], TIMBER);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 2; k++) slab(near, at, [-0.95, 0.42, s * 0.7 - 0.13 + k * 0.135], [0.95, 0.455, s * 0.7 - 0.005 + k * 0.135], wood(k + 6));
      slab(far, at, [-0.95, 0.42, s * 0.7 - 0.13], [0.95, 0.455, s * 0.7 + 0.13], TIMBER);
      for (const g of [near, far]) {
        slab(g, at, [s * 0.7 - 0.04, 0.34, -0.8], [s * 0.7, 0.42, 0.8], scaleRgb(TIMBER, 0.8));
        for (const z of [-1, 1]) strut(g, at(s * 0.68 + 0.02, -0.03, z * 0.62), at(s * 0.68 + 0.02, 0.72, z * 0.22), 0.085, scaleRgb(TIMBER, 0.75), UV);
      }
    }
  },
};

/** A cafe table with its chairs, under a parasol of colour `c`; the bulbs strung round under it go into `glass`. */
const cafe = (c: RGB, glass: GeoBuilder): Piece => ({
  hx: 1.0, hz: 1.0,
  draw: (near, far, at) => {
    const disc = (g: GeoBuilder, y: number, r: number, n: number, col: RGB) => {
      tube(g, at(0, y - 0.025, 0), at(0, y, 0), r, r, n, col);
      tube(g, at(0, y, 0), at(0, y + 0.001, 0), r, 0, n, col);
    };
    for (const g of [near, far]) {
      const n = g === near ? 14 : 6;
      disc(g, 0.73, 0.38, n, [0.48, 0.47, 0.45]);
      disc(g, 0.04, 0.27, n, [0.06, 0.06, 0.065]);
      tube(g, at(0, 0, 0), at(0, 2.55, 0), 0.022, 0.022, g === near ? 6 : 3, [0.3, 0.2, 0.12]);
      const m = 8;
      for (let k = 0; k < m; k++) {
        const on = (j: number, r: number, y: number): V => at(Math.cos((j / m) * 6.283) * r, y, Math.sin((j / m) * 6.283) * r);
        const tone = scaleRgb(c, k % 2 ? 0.9 : 1);
        g.tri(...on(k + 1, 1.35, 2.1), ...on(k, 1.35, 2.1), ...at(0, 2.58, 0), [0, 0, 1, 0, 0.5, 1], tone);
        g.tri(...on(k, 1.35, 2.09), ...on(k + 1, 1.35, 2.09), ...at(0, 2.57, 0), [0, 0, 1, 0, 0.5, 1], scaleRgb(tone, 0.55));
        for (const d of [0, 1]) g.quad(...on(k + d, 1.35, 1.94), ...on(k + 1 - d, 1.35, 1.94), ...on(k + 1 - d, 1.35, 2.1), ...on(k + d, 1.35, 2.1), UV, scaleRgb(tone, 0.85));
      }
    }
    for (let k = 0; k < 16; k++) {
      // Eight at the ribs' ends and one hanging lower between each two.
      const a = (k / 16) * 6.283;
      const [r, y] = k % 2 ? [1.19, 1.9] : [1.26, 1.96];
      tube(glass, at(Math.cos(a) * r, y - 0.035, Math.sin(a) * r), at(Math.cos(a) * r, y + 0.025, Math.sin(a) * r), 0.03, 0.012, 4, [1, 0.82, 0.55]);
    }
    for (let k = 0; k < 4; k++) {
      // The chairs as people leave them, never square to the table.
      const a = (k / 4) * 6.283 + 0.4 + 0.25 * Math.sin(k * 5 + c[0] * 40);
      const d = 0.72 + 0.12 * Math.sin(k * 3 + c[1] * 30);
      const [ox, , oz] = at(Math.cos(a) * d, 0, Math.sin(a) * d);
      const [tx, ty, tz] = at(0, 0, 0);
      const chair = frame(ox, ty, oz, Math.atan2(tx - ox, tz - oz) + 0.2 * Math.sin(k * 7));
      for (const g of [near, far]) {
        slab(g, chair, [-0.2, 0.43, -0.2], [0.2, 0.455, 0.2], [0.08, 0.085, 0.09]);
        slab(g, chair, [-0.2, 0.62, -0.23], [0.2, 0.84, -0.21], [0.08, 0.085, 0.09]);
      }
      for (const x of [-0.18, 0.18]) {
        tube(near, chair(x, 0, -0.24), chair(x, 0.84, -0.21), 0.011, 0.011, 4, STEEL);
        tube(near, chair(x, 0, 0.2), chair(x, 0.44, 0.18), 0.011, 0.011, 4, STEEL);
      }
    }
  },
});

// ---------------------------------------------------------------------------

/** Plants and furnishes every park; what glows at night goes into `glass` (lanterns.ts). The pieces' places, for the tests. */
export function buildParks(view: CityView, glass: GeoBuilder): Array<{ x: number; z: number; rot: number; hx: number; hz: number; back: boolean }> {
  const rules = new DressingRules(view.world);
  const leaves = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  leaves.name = 'park-flowers';
  // Leaves and petals take the sky's light whichever way they are turned.
  leaves.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize( objectNormal * 0.6 + vec3( 0.0, 0.8, 0.0 ) );');
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );');
  };
  leaves.customProgramCacheKey = () => 'gta7-park-flowers';
  const hedges = new THREE.MeshStandardMaterial({ map: broadleafTexture(), alphaTest: 0.5, vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
  hedges.name = 'park-hedges';
  hedges.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );');
  };
  hedges.customProgramCacheKey = () => 'gta7-park-hedges';
  const beds = new FlowerBeds(view.group, leaves, hedges);
  const things = new LodBatch('no-uv');
  const placed: Array<{ x: number; z: number; rot: number; hx: number; hz: number; back: boolean }> = [];
  const put = (p: Piece, x: number, z: number, rot: number): boolean => {
    const it = { x, z, rot, hx: p.hx, hz: p.hz, back: false };
    const r = Math.max(p.hx, p.hz);
    if (rules.violation(it) || placed.some((q) => Math.hypot(q.x - x, q.z - z) < r + Math.max(q.hx, q.hz) + 0.2)) return false;
    placed.push(it);
    things.open(x, z);
    p.draw(things.near, things.far, frame(x, view.world.groundHeight(x, z), z, rot));
    return true;
  };
  parkPlan(view.world.layout).forEach((area, n) => {
    const rng = new Rng(9100 + n);
    const stand = (p: Piece, x: number, z: number, rot: number) => { const w = toWorld(area.frame, x, z); return put(p, w.x, w.z, rot + area.frame.rot); };
    const ground = (x: number, z: number) => { const w = toWorld(area.frame, x, z); return view.world.groundHeight(w.x, w.z); };
    for (const bed of area.beds) plantBed(view, beds, area, bed, rng);
    if (area.square) {
      // Granite kerbs round the lawns, and tables on both sides of the fountain.
      for (const l of area.lawns) {
        const mid = rectCentre(area.frame, l);
        things.open(mid.x, mid.z);
        const ring = ([[l.minX, l.minZ], [l.maxX, l.minZ], [l.maxX, l.maxZ], [l.minX, l.maxZ]] as const).map(([x, z]) => toWorld(area.frame, x + Math.sign(area.cx - x) * 0.1, z + Math.sign((l.minZ + l.maxZ) / 2 - z) * 0.1));
        for (const g of [things.near, things.far]) rim(g, ring, 0.25, CURB_H, CURB_H + 0.13, [0.36, 0.35, 0.33]);
      }
      const colours: RGB[] = [[0.62, 0.56, 0.44], [0.4, 0.05, 0.04], [0.05, 0.16, 0.14]];
      for (const s of [-1, 1]) for (let k = 0; k < 6; k++) stand(cafe(colours[s > 0 ? 0 : 1 + (k % 2)]!, glass), area.cx + s * (16 + (k % 2) * 3.4), area.cz - 7.6 + k * 3.1, rng.range(0, 6.28));
      return;
    }
    const pit = area.pit;
    if (pit) {
      const foot = toWorld(area.frame, pit.x, pit.z);
      things.open(foot.x, foot.z);
      // Logs round the pit, end to end.
      for (let k = 0; k < 28; k++) {
        const on = (j: number): V => {
          const a = (j / 28) * 6.283;
          const [x, z] = [foot.x + Math.cos(a) * PIT, foot.z + Math.sin(a) * PIT];
          return [x, view.world.groundHeight(x, z) + 0.06, z];
        };
        for (const g of [things.near, things.far]) tube(g, on(k), on(k + 0.97), 0.11, 0.1, g === things.near ? 8 : 4, scaleRgb([0.3, 0.215, 0.14], 0.8 + 0.4 * rng.next()));
      }
      // Each piece where it first fits, turned to the middle or away from it.
      for (const p of [slide, swing, dome, seesaw, springer(BLUE), springer(RED), springer(GREEN)]) {
        for (let tries = 0; tries < 160; tries++) {
          const [a, d] = [rng.range(0, 6.28), rng.range(0, PIT - Math.max(p.hx, p.hz) - 0.3)];
          if (stand(p, pit.x + Math.cos(a) * d, pit.z + Math.sin(a) * d, rng.range(0, 6.28))) break;
        }
      }
    }
    // Tables on the grass, most of them within sight of the playground and the paths.
    const want = area.box.maxX - area.box.minX > 100 ? 14 : 7;
    const tables: Array<readonly [number, number]> = [];
    for (let k = 0, tries = 0; k < want && tries < 4000; tries++) {
      const [x, z] = [rng.range(area.box.minX + 3, area.box.maxX - 3), rng.range(area.box.minZ + 3, area.box.maxZ - 3)];
      const off = Math.min(...area.paths.map((p) => lineDist(p, x, z)), Math.abs(x - area.cx) - 1.5, Math.abs(z - area.cz) - 1.5);
      if (off < 2.4 || off > 9 || Math.hypot(x - area.cx, z - area.cz) < 15 || (pit && Math.hypot(x - pit.x, z - pit.z) < PIT + 2)) continue;
      if (area.beds.some((b) => lineDist(b.line, x, z) < b.half + 1.4) || tables.some((q) => Math.hypot(q[0] - x, q[1] - z) < 7)) continue;
      // Level enough to stand on.
      if (Math.abs(ground(x - 1, z) - ground(x + 1, z)) > 0.12 || Math.abs(ground(x, z - 1) - ground(x, z + 1)) > 0.12) continue;
      if (stand(picnic, x, z, rng.range(0, 6.28))) {
        tables.push([x, z]);
        k++;
      }
    }
  });
  const painted = new THREE.MeshStandardMaterial({ name: 'park-things', vertexColors: true, roughness: 0.6 });
  // Few and far between: in larger cells than the parks' own.
  const waterfront = new LodBatch('no-uv');
  dressPromenade(view, beds, waterfront);
  dressWedges(view.world.layout, beds, waterfront);
  dressYards(view.world, waterfront);
  mastGlass(view.world, glass);
  plantDocks(view.world, beds);
  lanternPosts(view, waterfront, glass);
  view.addLod(waterfront, painted, 'promenade-things', true, view.chunkSize * 3);
  beds.finish();
  view.detailed(beds);
  view.lit.things.push(painted);
  view.lit.leaves.push(leaves, hedges);
  view.addLod(things, painted, 'park-things', true);
  return placed;
}
