// Opal Crossing. Work in metres along the span (+x), with the lake on
// the right (+z). Every plank takes its pitch from the walkable profile.
import * as THREE from 'three';
import { smoothstep, TAU } from '../../core/math';
import { Rng } from '../../core/rng';
import { crownGround } from '../../world/country/crown';
import { bridgeLevel, bridgeSpot, FALLS_FRAME, FALLS_HALF, FALLS_SPAN } from '../../world/country/fallsWalk';
import { RESCUE_POST } from '../../world/country/fallsSigns';
import { localX, localZ } from '../../world/frame';
import { tube } from '../city/parks';
import { prism } from '../city/rooftops';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { strut } from '../setPieceModels';
import { cedarBand, crossingMaterial, crossingNet } from './fallsBridgeArt';
import type { CountryView } from './index';
import { boxC, face, tri, type V } from './parts';

const BAYS = 36,
  bay = FALLS_SPAN / BAYS;
const lampPitch = 3 * bay;
const leg = 1.69,
  rail = FALLS_HALF - 0.005;
const iron: RGB = [0.052, 0.071, 0.072];
const zinc: RGB = [0.245, 0.283, 0.281];
const steel: RGB = [0.107, 0.128, 0.138];
const orange: RGB = [0.69, 0.102, 0.024];
const gold: RGB = [0.92, 0.49, 0.102];
const cream: RGB = [0.89, 0.79, 0.56];
const teal: RGB = [0.025, 0.147, 0.143];
const slab: RGB = [0.22, 0.23, 0.21];
const white: RGB = [1, 1, 1];
const unit = [0, 0, 1, 0, 1, 1, 0, 1];

interface Parts {
  cedar: GeoBuilder;
  metal: GeoBuilder;
  net: GeoBuilder;
}

function timber(g: GeoBuilder, a: V, b: V, w: number, shade: number, band = 8): void {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const [v, t] = cedarBand(band),
    u = length / 3;
  const start = 0.27 * a[2] + 0.19 * a[0];
  strut(g, a, b, w, scaleRgb(white, shade), [start, v, start, t, start + u, t, start + u, v]);
}

function planks(g: GeoBuilder): void {
  const rng = new Rng(94721);
  const n = BAYS * 14,
    pitch = FALLS_SPAN / n;
  for (let i = 0; i < n; i++) {
    const x = pitch * i + (i ? rng.range(0.004, 0.007) : 0);
    const b = pitch * (i + 1) - (i + 1 < n ? rng.range(0.004, 0.007) : 0);
    const h = bridgeLevel(x),
      k = bridgeLevel(b);
    const lumber = rng.range(0.79, 1.16),
      silver = rng.next() ** 3;
    const tint: RGB = [lumber, lumber * (0.94 + 0.23 * silver), lumber * (0.89 + 0.64 * silver)];
    const [v, t] = cedarBand(rng.int(0, 7));
    const u = rng.chance(0.5) ? 0 : 1;
    const z = FALLS_HALF;
    // The eased cut edges let daylight through even at mid span. Keep the
    // little arris highlights and a darker, closed underside from below.
    const row = (a: number, y: number, c: number, top: number, color: RGB, underside: boolean) => {
      const f = underside ? -1 : 1;
      g.quad(a, y, -z * f, a, y, z * f, c, top, z * f, c, top, -z * f, [u, v, 1 - u, v, 1 - u, t, u, t], color);
    };
    row(x + 0.007, h, b - 0.007, k, tint, false);
    row(x, h - 0.008, x + 0.007, h, scaleRgb(tint, 1.24), false);
    row(b - 0.007, k, b, k - 0.008, scaleRgb(tint, 0.98), false);
    row(x, h - 0.103, x, h - 0.008, scaleRgb(tint, 0.48), false);
    row(b, k - 0.008, b, k - 0.103, scaleRgb(tint, 0.48), false);
    row(x, h - 0.103, b, k - 0.103, scaleRgb(tint, 0.61), true);
    const end = scaleRgb(tint, 0.67);
    const grain = [0, v, 0.089, v, 0.089, t, 0, t];
    for (const side of [-z, z]) {
      const a: V = [x, h - 0.008, side], c: V = [b, k - 0.008, side], out: V = [0, 0, side];
      face(g, a, [x + 0.007, h, side], [b - 0.007, k, side], c, out, end, grain);
      face(g, a, c, [b, k - 0.103, side], [x, h - 0.103, side], out, end, grain);
    }
  }
}

// The cross section runs continuously through the handrail joints. The top
// two bevels catch the sun, the lower faces are in the shade of the grip.
function grip(g: GeoBuilder, x: number, b: number, z: number, y: number, next: number): void {
  const [v, t] = cedarBand(9);
  const corners = [
    [-0.055, -0.036],
    [-0.052, 0.014],
    [-0.033, 0.036],
    [0.033, 0.036],
    [0.052, 0.014],
    [0.055, -0.036],
  ] as const;
  for (let i = 0; i < corners.length; i++) {
    const [a, h] = corners[i]!,
      [c, l] = corners[(i + 1) % corners.length]!;
    const color = scaleRgb(white, i === 2 ? 1.32 : i === 5 ? 0.57 : 1);
    g.quad(x, y + h, z + a, x, y + l, z + c, b, next + l, z + c, b, next + h, z + a, [x / 2.7, v, x / 2.7, t, b / 2.7, t, b / 2.7, v], color);
  }
}

function lantern({ metal: g, net }: Parts, x: number, y: number, z: number): void {
  // Copper cap over a frosted glass lens. The light is kept to the
  // outboard side of the grip, with a steel mounting under the lens.
  prism(g, x, z, 0.089, 0.098, y - 0.15, y - 0.09, 10, iron, false);
  prism(g, x, z, 0.099, 0.099, y - 0.09, y - 0.077, 10, gold);
  g.seed = 1;
  prism(g, x, z, 0.076, 0.079, y - 0.077, y + 0.081, 10, cream, false);
  g.seed = 0;
  for (const d of [-1, 1])
    for (const k of [-1, 1]) {
      const a = x + 0.06 * d,
        b = z + 0.06 * k;
      g.box(a - 0.006, y - 0.084, b - 0.006, a + 0.006, y + 0.09, b + 0.006, { uv: { kind: 'unit' }, color: iron, top: false });
    }
  prism(g, x, z, 0.09, 0.09, y - 0.018, y - 0.009, 10, iron, false);
  prism(g, x, z, 0.076, 0.129, y + 0.073, y + 0.081, 10, iron, false);
  prism(g, x, z, 0.129, 0.126, y + 0.081, y + 0.11, 10, iron, false);
  prism(g, x, z, 0.126, 0.041, y + 0.11, y + 0.169, 10, orange);
  prism(g, x, z, 0.035, 0.024, y + 0.168, y + 0.192, 7, zinc);
  halo(net, x, y, z, 0.72);
}

function halo(net: GeoBuilder, x: number, y: number, z: number, size: number): void {
  net.seed = size;
  net.quad(x, y, z, x, y, z, x, y, z, x, y, z, [-1, -1, 1, -1, 1, 1, -1, 1]);
  net.seed = 0;
}

function cable(x: number, side: number): V {
  const t = x / FALLS_SPAN;
  const z = leg - 0.22 * smoothstep(0, 3 * bay, Math.min(x, FALLS_SPAN - x));
  return [x, bridgeLevel(x) + 8.1 - 23.2 * t * (1 - t), side * z];
}

// Adjacent cable segments meet on a shared ring normal to the bisector.
// End the wire lay on an integer turn at every joint, including the saddle.
function rope(g: GeoBuilder, points: V[]): void {
  const sides = 10;
  const point = (j: number) => new THREE.Vector3(...points[j]!);
  let last: V[] = [];
  g.seed = -1;
  for (let j = 0; j < points.length; j++) {
    const p = point(j);
    const d = point(Math.min(points.length - 1, j + 1))
      .sub(point(Math.max(j - 1, 0)))
      .normalize();
    const a = new THREE.Vector3(0, 1, 0).cross(d).normalize();
    const b = d.clone().cross(a);
    const ring: V[] = [];
    for (let k = 0; k < sides; k++) {
      const t = (k * TAU) / sides;
      const q = p
        .clone()
        .addScaledVector(a, 0.07 * Math.cos(t))
        .addScaledVector(b, 0.07 * Math.sin(t));
      ring.push([q.x, q.y, q.z]);
    }
    if (j) {
      const n = Math.round(p.distanceTo(point(j - 1)) * 11);
      for (let k = 0; k < sides; k++) {
        const l = (k + 1) % sides;
        g.quad(...last[k]!, ...last[l]!, ...ring[l]!, ...ring[k]!, [0, 0, 1, 0, 1, n, 0, n], steel);
      }
    }
    last = ring;
  }
  g.seed = 0;
}

function suspension(p: Parts): void {
  const { cedar, metal: g, net } = p;
  for (const sign of [-1, 1])
    rope(
      g,
      Array.from({ length: 2 * BAYS + 1 }, (_, j) => cable((j * bay) / 2, sign)),
    );
  for (let i = 0; i <= BAYS; i++) {
    const x = bay * i,
      y = bridgeLevel(x);
    boxC(g, x - 0.076, y - 0.409, -1.547, x + 0.076, y - 0.241, 1.547, steel, true);
    boxC(g, x - 0.096, y - 0.432, -1.569, x + 0.096, y - 0.397, 1.569, iron, true);
    for (const sign of [-1, 1]) {
      const z = rail * sign,
        post = 1.32 * sign;
      const a = cable(x, sign);
      if (i > 0 && i < BAYS) {
        // A saddle on the main cable, the suspender, then the red
        // turnbuckle picking up the floor beam outside the guard.
        const foot: V = [x, y - 0.39, sign * 1.47];
        tube(g, foot, a, 0.021, 0.021, 5, zinc);
        boxC(g, x - 0.095, a[1] - 0.125, a[2] - 0.097, x + 0.095, a[1] + 0.086, a[2] + 0.097, iron, true);
        prism(g, x, a[2], 0.05, 0.046, a[1] - 0.295, a[1] - 0.119, 6, zinc, false);
        prism(g, x, a[2], 0.056, 0.056, a[1] - 0.299, a[1] - 0.266, 6, iron, false);
        boxC(g, x - 0.039, a[1] - 0.107, a[2] - 0.112, x + 0.039, a[1] + 0.049, a[2] + 0.112, teal, true);
        prism(g, x, foot[2], 0.064, 0.049, y - 0.364, y + 0.125, 6, orange, false);
        prism(g, x, foot[2], 0.068, 0.068, y + 0.096, y + 0.156, 6, iron);
      }
      boxC(g, x - 0.039, y - 0.281, post - 0.041, x + 0.039, y + 1.243, post + 0.041, iron, true);
      for (const h of [0.07, 1.193]) boxC(g, x - 0.056, y + h - 0.036, post - 0.086, x + 0.056, y + h + 0.036, post + 0.086, zinc, true);
      if (i % 3 === 0) {
        boxC(g, x - 0.051, y + 1.205, post - 0.054, x + 0.051, y + 1.402, post + 0.054, teal, true);
        boxC(g, x - 0.032, y + 1.171, z - 0.055, x + 0.032, y + 1.255, z + 0.055, iron, true);
        lantern(p, x, y + 1.544, post);
      }
      if (i === BAYS) continue;
      const b = x + bay,
        h = bridgeLevel(b);
      for (let j = 0; j < 2; j++) {
        const s = x + (bay * j) / 2,
          end = s + bay / 2;
        grip(cedar, s, end, z, bridgeLevel(s) + 1.214, bridgeLevel(end) + 1.214);
      }
      const run = (height: number, side: number, w: number, tone: RGB) => strut(g, [x, y + height, side], [b, h + height, side], w, tone, unit, false);
      run(-0.173, 0.94 * sign, 0.145, iron);
      run(0.043, z, 0.109, steel);
      run(0.111, z, 0.042, zinc);
      for (const k of [0.16, 0.681, 1.154]) tube(g, [x, y + k, z], [b, h + k, z], 0.012, 0.012, 4, zinc);
      net.quad(x, y + 0.15, z, b, h + 0.15, z, b, h + 1.17, z, x, y + 1.17, z, [x, 0, b, 0, b, 1.02, x, 1.02]);
      // Diagonal ties under the joists check the sideways sway of the deck.
      tube(g, [x, y - 0.425, sign * 1.32], [b, h - 0.425, -sign * 1.32], 0.016, 0.016, 4, steel);
    }
  }
}

// A pair of copper-edged roundels at either gate, visible from both
// approaches. Sunset, twin peaks, and two strips of pale water below.
function roundel(g: GeoBuilder, x: number, y: number): void {
  tube(g, [x - 0.248, y, 0], [x + 0.248, y, 0], 0.76, 0.76, 28, iron);
  for (const d of [-1, 1]) {
    const front: V = [d, 0, 0];
    const disc = (q: number, z: number, h: number, radius: number, tone: RGB) => {
      const point = (u: number): V => [x + d * q, y + h + radius * Math.sin(u), d * z + radius * Math.cos(u)];
      for (let j = 0; j < 28; j++) tri(g, [x + d * q, y + h, d * z], point((TAU * j) / 28), point((TAU * (j + 1)) / 28), front, tone);
    };
    disc(0.249, 0, 0, 0.76, gold);
    disc(0.253, 0, 0, 0.718, iron);
    disc(0.257, 0, 0, 0.625, teal);
    disc(0.261, -0.165, 0.282, 0.19, orange);
    for (const [z, h, r, q] of [
      [0.168, 0.336, 0.38, 0.266],
      [-0.25, 0.137, 0.3, 0.271],
    ]) {
      const at = (u: number, v: number): V => [x + d * q, y + v, d * (z + u)];
      tri(g, at(-r, -0.177), at(0, h), at(0.02, -0.177), front, cream);
      tri(g, at(0, h), at(0.02, -0.177), at(r, -0.177), front, zinc);
    }
    for (const [q, w] of [
      [-0.27, 0.47],
      [-0.421, 0.296],
    ]) {
      const at = (z: number, h: number): V => [x + d * 0.265, y + q + h, z];
      face(g, at(-w, 0), at(w, 0), at(w - 0.078, -0.06), at(-w + 0.078, -0.06), front, gold);
    }
  }
}

function pennant(g: GeoBuilder, x: number, y: number, z: number): void {
  prism(g, x, z, 0.036, 0.027, y + 8.1, y + 9.62, 7, zinc);
  prism(g, x, z, 0.061, 0.054, y + 9.58, y + 9.65, 7, gold);
  g.seed = x < 1 ? 2 : 4;
  const point = (f: number, k: number): V => {
    const length = 2.05 * f - (k === 0 ? 0.48 : 0) * smoothstep(0.68, 1, f);
    return [x + 0.34 * length, y + 9.105 + k * (0.365 - 0.082 * f) - 0.28 * f * f, z + length];
  };
  for (let i = 0; i < 12; i++) {
    const a = i / 12,
      b = (i + 1) / 12;
    for (const k of [-1, 0]) {
      const uv = [a, k, b, k, b, k + 1, a, k + 1];
      const color = i === 1 || i === 4 ? cream : i === 2 || i === 3 ? teal : orange;
      for (const side of [-1, 1]) face(g, point(a, k), point(b, k), point(b, k + 1), point(a, k + 1), [side, 0, 0], color, uv);
    }
  }
  g.seed = 0;
}

// The chamfer keeps the edge of the cast foot visible even with the
// anchorage plate on top. A darker band of concrete meets the dirt.
function footing(g: GeoBuilder, x: number, z: number, y: number, w: number, d: number, inset: number): void {
  g.seed = -2;
  const base = y - 1.64;
  g.box(x - w, base, z - d, x + w, y - 0.34, z + d, { uv: { kind: 'unit' }, color: scaleRgb(slab, 0.8), bottom: true, top: false });
  g.box(x - w, y - 0.34, z - d, x + w, y - inset, z + d, { uv: { kind: 'unit' }, color: slab, top: false });
  const corner = (i: number, bevel: number): V => [x + (i < 2 ? -1 : 1) * (w - bevel), y - inset + bevel, z + (i === 1 || i === 2 ? 1 : -1) * (d - bevel)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    face(g, corner(i, 0), corner(j, 0), corner(j, inset), corner(i, inset), [0, 1, 0], slab);
  }
  face(g, corner(0, inset), corner(1, inset), corner(2, inset), corner(3, inset), [0, 1, 0], slab);
  g.seed = 0;
}

function anchorage(g: GeoBuilder, x: number, out: number, side: number): void {
  const a = x + 6 * out,
    z = 2.7 * side;
  const ground = bridgeSpot(a, z);
  const h = crownGround(ground.x, ground.z);
  footing(g, a, z, h + 0.43, 0.51, 0.44, 0.032);
  boxC(g, a - 0.408, h + 0.43, z - 0.32, a + 0.408, h + 0.507, z + 0.32, iron, true);
  for (const k of [-1, 1]) {
    const az = z + k * 0.112;
    boxC(g, a - 0.138, h + 0.5, az - 0.041, a + 0.138, h + 0.9, az + 0.041, orange);
    for (const d of [-1, 1]) prism(g, a + 0.32 * d, z + 0.25 * k, 0.046, 0.046, h + 0.505, h + 0.563, 6, zinc);
  }
  tube(g, [a, h + 0.792, z - 0.182], [a, h + 0.792, z + 0.182], 0.068, 0.068, 8, zinc);
  for (const d of [-1, 1]) {
    const front = z + d * 0.182;
    const rim = (i: number): V => [a + 0.068 * Math.cos((i * TAU) / 8), h + 0.792 + 0.068 * Math.sin((i * TAU) / 8), front];
    for (let i = 0; i < 8; i++) tri(g, [a, h + 0.792, front], rim(i), rim(i + 1), [0, 0, d], steel);
  }
  const saddle = cable(x, side);
  const at = (k: number): V => [a + (saddle[0] - a) * k, h + 0.792 + (saddle[1] - h - 0.792) * k, z + (saddle[2] - z) * k];
  rope(g, [at(0), saddle]);
  tube(g, at(0.024), at(0.027), 0.063, 0.118, 8, zinc);
  tube(g, at(0.027), at(0.118), 0.118, 0.103, 8, zinc);
  for (const k of [0.11, 0.158, 0.184]) {
    tube(g, at(k - 0.003), at(k), 0.063, 0.117, 8, iron);
    tube(g, at(k), at(k + 0.011), 0.117, 0.117, 8, iron);
    tube(g, at(k + 0.011), at(k + 0.014), 0.117, 0.063, 8, iron);
  }
}

function portal(p: Parts, x: number, out: number): void {
  const { cedar, metal: g } = p;
  const y = bridgeLevel(x);
  for (const side of [-1, 1]) {
    const z = side * leg;
    anchorage(g, x, out, side);
    footing(g, x, z, y + 0.483, 0.415, 0.415, 0.015);
    boxC(g, x - 0.4, y + 0.48, z - 0.4, x + 0.4, y + 0.557, z + 0.4, iron, true);
    boxC(g, x - 0.312, y + 0.553, z - 0.312, x + 0.312, y + 0.703, z + 0.312, teal, true);
    timber(cedar, [x, y + 0.65, z], [x, y + 7.75, z], 0.54, 1.04);
    lantern(p, x, y + 5.935, side * 2.092);
    // Strap plates with riveted cheeks, the saddle and its guard over the top.
    for (const h of [1.09, 4.04, 5.57, 6.64, 7.63]) {
      boxC(g, x - 0.291, y + h - 0.096, z - 0.29, x + 0.291, y + h + 0.096, z + 0.29, h > 7 ? orange : iron, true);
      for (const d of [-1, 1]) {
        const az = z + 0.154 * d;
        boxC(g, x - 0.31, y + h - 0.035, az - 0.035, x + 0.31, y + h + 0.035, az + 0.035, zinc, true);
      }
    }
    for (const d of [-1, 1]) {
      const az = z + d * 0.147;
      boxC(g, x - 0.366, y + 7.747, az - 0.045, x + 0.366, y + 8.197, az + 0.045, iron, true);
      for (const k of [-1, 1]) prism(g, x + 0.32 * d, z + 0.32 * k, 0.043, 0.043, y + 0.553, y + 0.64, 6, zinc);
    }
    tube(g, [x, y + 7.85, z - 0.117], [x, y + 7.85, z + 0.117], 0.205, 0.205, 12, steel);
    boxC(g, x - 0.405, y + 8.19, z - 0.236, x + 0.405, y + 8.256, z + 0.236, orange, true);
    timber(cedar, [x, y + 3.976, z], [x, y + 5.54, side * 0.44], 0.269, 0.88, 9);
    timber(cedar, [x, y + 6.42, side * 2.37], [x, y + 7.22, 0], 0.266, 1.12, 9);
    strut(g, [x, y + 6.57, side * 2.45], [x, y + 7.4, 0], 0.098, orange, unit);
    for (const d of [-1, 1]) {
      boxC(g, x + 0.19 * d - 0.035, y + 5.415, side * 2.033 - 0.055, x + 0.19 * d + 0.035, y + 5.77, side * 2.033 + 0.055, orange, true);
    }
  }
  timber(cedar, [x, y + 5.591, -2.29], [x, y + 5.591, 2.29], 0.412, 1.14);
  for (const d of [-1, 1]) {
    const e = d * 2.29;
    boxC(g, x - 0.219, y + 5.37, e - 0.053, x + 0.219, y + 5.816, e + 0.053, teal, true);
  }
  roundel(g, x, y + 6.26);
  pennant(g, x, y, leg);
}

function finish(g: GeoBuilder, motion: number, lit = true): THREE.BufferGeometry {
  g.stand(FALLS_FRAME);
  const geo = g.build();
  // Include the maximum flutter of the pennants or billboard radius.
  geo.boundingBox!.expandByScalar(motion);
  geo.boundingSphere!.radius += motion;
  if (!lit) return geo;
  // The same spacing drives both the warm pools on the boards and the
  // lamps. Baking them before the scene is uploaded keeps dusk CPU-free.
  const spill = (r: number) => Math.max(0, 1 - r / 23) / (1 + r);
  const pos = geo.getAttribute('position');
  const warm = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = localX(FALLS_FRAME, pos.getX(i), pos.getZ(i));
    const z = localZ(FALLS_FRAME, pos.getX(i), pos.getZ(i));
    const light = lampPitch * Math.max(0, Math.min(BAYS / 3, Math.round(x / lampPitch)));
    const y = pos.getY(i) - bridgeLevel(light) - 1.544;
    const dist = (light - x) ** 2 + y * y + (Math.abs(z) - 1.32) ** 2;
    const lantern = Math.min(Math.abs(x), Math.abs(x - FALLS_SPAN));
    const high = lantern ** 2 + (y - 4.391) ** 2 + (Math.abs(z) - 2.092) ** 2;
    warm[i] = 1.73 * spill(dist) + 0.96 * spill(high);
  }
  geo.setAttribute('aWarm', new THREE.BufferAttribute(warm, 1));
  return geo;
}

export function buildFallsBridge(view: CountryView): void {
  const p: Parts = { cedar: new GeoBuilder(true, true), metal: new GeoBuilder(true, true), net: new GeoBuilder(false, true) };
  planks(p.cedar);
  suspension(p);
  portal(p, 0, -1);
  portal(p, FALLS_SPAN, 1);
  // The lamp on the rescue post shares the bridge's dusk pass.
  const { frame, height, lens } = RESCUE_POST;
  const glow = 1.84;
  halo(p.net, localX(FALLS_FRAME, frame.x, frame.z), crownGround(frame.x, frame.z) + height - lens, localZ(FALLS_FRAME, frame.x, frame.z), glow);
  view.add(finish(p.cedar, 0), crossingMaterial(view, true), { name: 'opal-crossing-cedar', split: false, shadow: true });
  view.add(finish(p.metal, 0.26), crossingMaterial(view, false), { name: 'opal-crossing-steel', split: false, shadow: true });
  view.add(finish(p.net, glow, false), crossingNet(view), { name: 'opal-crossing-wire', split: false, receive: false });
}
