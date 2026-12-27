// The high sand, tidal apron and underwater drop-off at Southbank.
import * as THREE from 'three';
import { lerp } from '../../core/math';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import {
  ALDER_LOGS, ALDER_STANDS, BEACH_MATS, BEACH_SECTIONS, BEACH_SIGNS, alderGround, beachSection, sandLevel,
} from '../../world/country/alderBeach';
import { worldX, worldZ } from '../../world/frame';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { strut } from '../setPieceModels';
import { barkTextures, canvas, radialTexture, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { boxC, face, tri, type V } from './parts';

const UP: V = [0, 1, 0];
const UV = [0, 0, 1, 0, 1, 1, 0, 1];
const BONE: RGB = [0.83, 0.805, 0.70], RED: RGB = [0.77, 0.032, 0.012], SUN: RGB = [0.98, 0.56, 0.041];
const TIDE: RGB = [0.024, 0.17, 0.17], STEEL: RGB = [0.16, 0.21, 0.24];

/** Keep the upper edge on the same segments as the curb and the lower
 * edge on the tide line. The fan at each end closes against the rock. */
export function alderSand(tile: number): THREE.BufferGeometry {
  const g = new GeoBuilder();
  const across = (z: number) => {
    const { x, tide } = beachSection(z), width = x - tide;
    const point = (d: number): V => [x - d, sandLevel(d, width), z];
    return [...Array.from({ length: 13 }, (_, i) => point(width * i / 12)), ...[2, 5, 9, 14].map(d => point(width + d))];
  };
  let last = across(BEACH_SECTIONS[0]!.z);
  for (let i = 1; i < BEACH_SECTIONS.length; i++) {
    const lo = BEACH_SECTIONS[i - 1]!, hi = BEACH_SECTIONS[i]!;
    const n = Math.ceil((hi.z - lo.z) / 1.15);
    for (let j = 1; j <= n; j++) {
      const row = across(lerp(lo.z, hi.z, j / n));
      for (let k = 1; k < row.length; k++) {
        const a = last[k - 1]!, b = last[k]!, c = row[k]!, d = row[k - 1]!;
        const uv = (p: V) => [p[0] / tile, -p[2] / tile];
        if (a[0] === b[0]) g.tri(...a, ...c, ...d, [...uv(a), ...uv(c), ...uv(d)]);
        else if (c[0] === d[0]) g.tri(...a, ...b, ...c, [...uv(a), ...uv(b), ...uv(c)]);
        else g.quad(...a, ...b, ...c, ...d, [...uv(a), ...uv(b), ...uv(c), ...uv(d)]);
      }
      last = row;
    }
  }
  return g.build();
}

// Sun-bleached cedar from the log booms. Strip the bark on the upper
// surface, carry the grain lengthwise and leave a darker heart at the ends.
function driftwood(g: GeoBuilder, trim: GeoBuilder, shade: GeoBuilder): void {
  const rng = new Rng(8504), facets = 14;
  for (const { f, half, r, a, b } of ALDER_LOGS) {
    const warm = rng.range(0.74, 1.2);
    const pale = scaleRgb([2.11, 1.94, 1.76], warm);
    const tone = (k: number): RGB => scaleRgb([0.36, 0.254, 0.172], k * warm);
    const taper = rng.range(-0.1, 0.1);
    const seed = rng.next();
    const xy = Array.from({ length: facets }, (_, i) => {
      const angle = 2 * Math.PI * i / facets, d = r * rng.range(0.925, 1.088);
      return [d * Math.cos(angle), d * Math.sin(angle)] as const;
    });
    const p = (i: number, s: number, k = 1): V => {
      const [x, y] = xy[i % facets]!;
      const scale = (1 + s * taper) * k;
      return [x * scale, lerp(a, b, 0.5 + 0.5 * s) + y * scale, s * (half + x * 0.16 - y * 0.045)];
    };
    const length = half * 1.17;
    for (let i = 0; i < facets; i++) {
      const [x, y] = xy[i]!, u = i * 2 / facets, v = (i + 1) * 2 / facets;
      const intensity = rng.range(0.9, 1.08) * (1 + 0.24 * y / r);
      face(g, p(i, -1), p(i, 1), p(i + 1, 1), p(i + 1, -1), [x, y, 0], scaleRgb(pale, intensity),
        [u, seed, u, seed + length, v, seed + length, v, seed]);
      for (const s of [-1, 1]) {
        const normal: V = [0, 0, s], h = s > 0 ? b : a;
        const rings = [1, 0.91, 0.74, 0.69, 0.48, 0.44];
        const tint = [0.43, 1.17, 0.74, 0.95, 0.69];
        for (let band = 0; band < tint.length; band++) {
          const ra = rings[band]!, rb = rings[band + 1]!;
          face(trim, p(i, s, ra), p(i + 1, s, ra), p(i + 1, s, rb), p(i, s, rb), normal, tone(tint[band]!));
        }
        tri(trim, p(i, s, 0.44), p(i + 1, s, 0.44), [0, h, s * half], normal, tone(0.88));
        if (rng.chance(0.16)) {
          const tip = p(i, s, 0.97), split = p(i, s, rng.range(0.08, 0.62));
          const end = tip[2] + s * 0.006;
          tri(trim, [tip[0], tip[1], end], [tip[0] + 0.034 * y, tip[1] - 0.034 * x, end],
            [split[0], split[1], split[2] + s * 0.006], normal, tone(0.12));
        }
      }
    }
    const base = (u: number, v: number): V => {
      const x = worldX(f, u, v), z = worldZ(f, u, v);
      return [x, alderGround(x, z) + 0.016, z];
    };
    const width = r * 2.25;
    for (let i = 0; i < 4; i++) {
      const z = (half + 0.38) * (i / 2 - 1), next = z + (half + 0.38) / 2;
      face(shade, base(-width, z), base(-width, next), base(width, next), base(width, z), UP, BONE,
        [0, i / 4, 0, (i + 1) / 4, 1, (i + 1) / 4, 1, i / 4]);
    }
    g.stand(f);
    trim.stand(f);
  }
}

function access(g: GeoBuilder, trim: GeoBuilder): void {
  for (const z of BEACH_MATS) {
    const section = beachSection(z);
    const end = section.x - section.tide - 2.2;
    const at = (d: number, offset: number, h: number): V => {
      const x = beachSection(z + offset).x - d;
      return [x, alderGround(x, z + offset) + h, z + offset];
    };
    for (let i = 0; i * 0.2 < end; i++) {
      const u = 0.2 * i, v = u + 0.194, w = 1.08;
      face(g, at(u, -w, 0.024), at(v, -w, 0.024), at(v, w, 0.024), at(u, w, 0.024), UP,
        i % 3 === 0 ? [1.06, 1.08, 1.19] : [1.41, 1.38, 1.36], [0, 0, 0, 0.08, 1, 0.08, 1, 0]);
      for (const off of [-0.86, 0.86]) {
        face(trim, at(u, off, 0.032), at(u + 0.2, off, 0.032), at(u + 0.2, off + 0.07, 0.032),
          at(u, off + 0.07, 0.032), UP, TIDE);
      }
    }
  }
}

function rescuePaint(): THREE.CanvasTexture {
  const [sheet, c] = canvas(512, 512);
  for (const [i, stand] of ALDER_STANDS.entries()) {
    const y = i * 128;
    c.fillStyle = '#aa2d20';
    c.fillRect(0, y, 512, 128);
    c.fillStyle = '#fff2d6';
    c.fillRect(24, y + 51, 85, 26);
    c.fillRect(53, y + 22, 26, 84);
    c.textAlign = 'left';
    c.font = '900 53px sans-serif';
    c.fillText('RESCUE', 132, y + 68, 206);
    c.font = 'bold 26px sans-serif';
    c.fillText('CEDAR HARBOUR', 134, y + 102, 205);
    c.font = '900 89px sans-serif';
    c.fillText('0' + stand.number, 365, y + 97, 130);
  }
  c.fillStyle = '#0a403f';
  c.fillRect(0, 256, 512, 256);
  c.strokeStyle = '#a0ccc1';
  c.lineWidth = 5;
  c.strokeRect(14, 270, 484, 228);
  c.fillStyle = '#f4bd55';
  c.beginPath();
  c.arc(73, 328, 30, Math.PI, 2 * Math.PI);
  c.fill();
  c.lineWidth = 6;
  for (const n of [339, 354]) {
    c.beginPath();
    c.moveTo(37, n);
    c.bezierCurveTo(52, n - 16, 79, n + 15, 109, n - 2);
    c.stroke();
  }
  c.font = 'bold 34px sans-serif';
  c.fillStyle = '#c1e4d8';
  c.fillText('CEDAR HARBOUR', 134, 323, 324);
  c.font = 'bold 27px sans-serif';
  c.fillText('P A R K S   &   S E A W A L L', 135, 356, 328);
  c.font = '900 70px sans-serif';
  c.fillStyle = '#fff1cf';
  c.fillText('Alder Beach', 33, 446, 443);
  c.fillStyle = '#d49436';
  c.fillRect(37, 465, 437, 5);
  return toTexture(sheet, true, false);
}

/** The board reads from the street and again as you come ashore. */
function board(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, side: number, top: number, bottom: number): void {
  const a = z + side * w / 2, b = z - side * w / 2;
  face(g, [x, y, a], [x, y, b], [x, y + h, b], [x, y + h, a], [side, 0, 0], [1, 1, 1],
    [0.01, bottom, 0.99, bottom, 0.99, top, 0.01, top]);
}

function rescueStands(g: GeoBuilder, wood: GeoBuilder, signs: GeoBuilder): void {
  for (const [i, { x, y, z }] of ALDER_STANDS.entries()) {
    const beam = (a: V, b: V, w: number, color: RGB) => strut(g, a, b, w, color, UV);
    const point = (u: number, h: number, v: number): V => [x + u, y + h, z + v];
    const block = (u: number, low: number, v: number, w: number, high: number, d: number, paint: RGB) =>
      boxC(g, x + u, y + low, z + v, x + w, y + high, z + d, paint, true);
    // Trestle, handrails, ladder on the landward side and an open seat facing the water.
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        beam(point(end * 0.92, -0.39, side), point(end * 0.7, 1.84, side * 0.8), 0.153, BONE);
        beam(point(end * 0.7, 1.74, side * 0.8), point(end * 0.7, 3.73 - end * 0.08, side * 0.8), 0.09, BONE);
      }
      beam(point(-0.81, 0.26, side * 0.96), point(0.76, 1.57, side * 0.83), 0.107, RED);
      beam(point(0.81, 0.26, side * 0.91), point(-0.76, 1.57, side * 0.78), 0.107, RED);
      for (const h of [2, 2.41, 2.7]) beam(point(-0.97, h, side * 0.84), point(0.97, h, side * 0.84), 0.081, BONE);
      beam(point(1.89, -0.14, side * 0.49), point(0.72, 1.84, side * 0.49), 0.113, BONE);
      beam(point(1.64, 0.36, side * 0.49), point(1.64, 1.22, side * 0.49), 0.061, STEEL);
      beam(point(1.64, 1.22, side * 0.49), point(0.69, 2.52, side * 0.49), 0.061, STEEL);
      beam(point(0.69, 1.8, side * 0.49), point(0.69, 2.52, side * 0.49), 0.061, STEEL);
      block(-0.88, 1.64, side * 0.79 - 0.053, 0.88, 1.79, side * 0.79 + 0.053, TIDE);
      block(-0.07, 1.8, side * 0.36 - 0.05, 0.41, 2.23, side * 0.36 + 0.05, TIDE);
      block(0.35, 2.2, side * 0.36 - 0.05, 0.45, 2.85, side * 0.36 + 0.05, BONE);
      block(side * 1.01 - 0.025, 1.46, -1.1, side * 1.01 + 0.025, 2.02, 1.1, RED);
      board(signs, x + side * 1.04, y + 1.48, z, 2.13, 0.52, side, 0.991 - 0.25 * i, 0.76 - 0.25 * i);
    }
    for (let j = 0; j < 6; j++) {
      const d = 1.69 - j * 0.157;
      block(d - 0.12, 0.24 + j * 0.266, -0.53, d + 0.12, 0.3 + j * 0.266, 0.53, RED);
    }
    block(-1, 1.76, -1.08, 1, 1.84, 1.08, BONE);
    block(-0.28, 2.19, -0.5, 0.45, 2.29, 0.5, RED);
    for (const h of [2.42, 2.59, 2.76]) block(0.32, h, -0.52, 0.39, h + 0.12, 0.52, RED);
    // A corrugated canopy pitched toward the ladder, and a pennant on its own post.
    for (const yOff of [0, -0.064]) {
      face(g, point(-1.27, 3.91 + yOff, -1.2), point(-1.27, 3.91 + yOff, 1.2),
        point(1, 3.58 + yOff, 1.2), point(1, 3.58 + yOff, -1.2), [0, yOff ? -1 : 1, 0], yOff ? BONE : RED);
    }
    for (let n = -6; n <= 6; n++) beam(point(-1.27, 3.91, n * 0.2), point(1, 3.58, n * 0.2), 0.05, RED);
    for (const [end, h] of [[-1.27, 3.87], [1, 3.55]] as const) beam(point(end, h, -1.22), point(end, h, 1.22), 0.104, RED);
    beam(point(0.77, 1.83, 0.84), point(0.77, 5.31, 0.84), 0.057, STEEL);
    for (const dir of [-1, 1]) {
      const tip = point(1.32, 4.72, 1.99), mid = point(0.93, 4.78, 1.34);
      tri(g, point(0.77, 5.19, 0.84), point(0.77, 4.53, 0.84), mid, [dir, 0, 0], SUN);
      tri(g, point(0.77, 5.19, 0.84), mid, tip, [dir, 0, 0], RED);
      tri(g, point(0.77, 4.53, 0.84), mid, tip, [dir, 0, 0], RED);
    }
    // Rescue board on the outer rail.
    for (let n = 0; n < 16; n++) {
      const a = Math.PI * n / 8, b = Math.PI * (n + 1) / 8;
      const end = (t: number) => point(0.31 * Math.sin(t), 2.36 + 0.31 * Math.cos(t), -0.943);
      beam(end(a), end(b), 0.092, n % 4 === 0 ? BONE : SUN);
    }
  }
  for (const { x, z } of BEACH_SIGNS) {
    for (const s of [-1, 1]) {
      boxC(wood, x - 0.113, CURB_H, z + 1.36 * s - 0.104, x + 0.113, 2.04, z + 1.36 * s + 0.104, [0.47, 0.35, 0.3]);
      boxC(g, x - 0.125, 1.99, z + 1.36 * s - 0.12, x + 0.125, 2.075, z + 1.36 * s + 0.12, TIDE);
      board(signs, x + s * 0.115, 0.67, z, 2.32, 1.16, s, 0.496, 0.005);
    }
    boxC(g, x - 0.094, 0.618, z - 1.275, x + 0.094, 1.88, z + 1.275, TIDE, true);
  }
}

export function buildAlderBeach(view: CountryView): void {
  const { ground, wet } = view.city;
  const wood = new GeoBuilder(true), trim = new GeoBuilder(true), signs = new GeoBuilder(), shade = new GeoBuilder();
  const logs = new GeoBuilder(true);
  driftwood(logs, trim, shade);
  const bark = new THREE.MeshStandardMaterial({ ...barkTextures(), vertexColors: true, roughness: 0.93 });
  bark.normalScale.setScalar(0.38);
  view.add(logs.build(), wet.patch(bark), { name: 'alder-driftwood', split: false, shadow: true });
  access(wood, trim);
  rescueStands(trim, wood, signs);
  const cedar = view.city.surface('wood');
  cedar.vertexColors = true;
  const paint = rescuePaint(), shadow = radialTexture(t => (1 - t * t) ** 1.7, 64);
  view.city.kitTextures.push(paint, shadow);
  view.add(signs.build(), new THREE.MeshStandardMaterial({ map: paint }), { name: 'alder-signs', split: false });
  view.add(trim.build(), wet.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.76 })),
    { name: 'alder-rescue', shadow: true, split: false });
  view.add(wood.build(), wet.patch(cedar), { name: 'alder-mats', split: false, shadow: true });
  view.add(shade.build(), new THREE.MeshBasicMaterial({ map: shadow, color: 0x24140b, transparent: true, opacity: 0.54, depthWrite: false }),
    { name: 'alder-shade', split: false, receive: false });
  view.add(alderSand(ground.tile('sand')), ground.patch(ground.material('sand'), 'sand'), { name: 'alder-sand', split: false });
}
