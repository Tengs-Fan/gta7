// Sounding, on the West End seawall. Separate curved plates leave thin gaps
// between the ribs of the flukes so the sky shows through from underneath.
import * as THREE from 'three';
import { CURB_H } from '../../world/constants';
import { SOUNDING } from '../../world/country/sunset';
import { frameAt } from '../../world/frame';
import { tube } from '../city/parks';
import { prism } from '../city/rooftops';
import { GeoBuilder, type RGB } from '../geo';
import type { CountryView } from './index';
import { face, type V } from './parts';

const brass: RGB = [0.89, 0.46, 0.134], silver: RGB = [0.68, 0.79, 0.84];
const stone: RGB = [0.093, 0.141, 0.174], teal: RGB = [0.055, 0.36, 0.39];
const tau = Math.PI * 2;

function flukes(g: GeoBuilder, lights: GeoBuilder, side: number) {
  // u runs from notch to tip, v over the convex face of each plate.
  function p(u: number, v: number, front: number): V {
    const x = side * (u * 11.45 + 0.19 * Math.sin(Math.PI * u) * (v - 0.5));
    const top = 8.36 + 1.97 * (1 - Math.exp(-7.6 * u)) - 0.57 * u - 1.52 * Math.sin(Math.PI * u);
    const base = 4.02 + 2.17 * (1 - Math.exp(-15 * u)) + 1.36 * u ** 2 + 2.14 * u ** 5;
    const twist = 1.68 * u ** 2 + 0.45 * side * u - 0.74 * v - 0.2;
    const radius = (0.11 + 0.96 * Math.sin(v * Math.PI) ** 0.65) * (1.1 - u);
    return [x, base + (top - base) * v, twist + front * radius];
  }
  const n = 26;
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 0.91) / n;
    const patina: RGB = i % 6 === 0 ? brass : i % 2 ? [0.055, 0.25, 0.28] : teal;
    for (const sign of [-1, 1]) {
      const end = sign > 0 ? b : a;
      for (let j = 0; j < 8; j++) {
        const v = j / 8, w = (j + 1) / 8;
        face(g, p(a, v, sign), p(b, v, sign), p(b, w, sign), p(a, w, sign),
          [0, 0, sign], j < 2 || j === 7 ? silver : patina);
        face(g, p(end, v, -1), p(end, v, 1), p(end, w, 1), p(end, w, -1), [side * sign, 0, 0], brass);
      }
    }
    tube(g, p(a, 1, 0), p((i + 1) / n, 1, 0), 0.12, 0.12, 6, brass);
    tube(lights, p(a, 0, 0), p((i + 1) / n, 0, 0), 0.087, 0.087, 6, silver);
  }
}

function plinth(g: GeoBuilder, lights: GeoBuilder) {
  const { radius } = SOUNDING;
  prism(g, 0, 0, radius, radius - 0.12, CURB_H, CURB_H + 0.56, 56, stone);
  prism(lights, 0, 0, radius, radius - 0.01, CURB_H + 0.09, CURB_H + 0.15, 56, silver, false);
  prism(g, 0, 0, radius - 0.04, radius - 0.09, CURB_H + 0.51, CURB_H + 0.62, 56, brass);
  const h = CURB_H + 0.01;
  // Broken waves of coloured stone, with brass seams and flush uplights.
  for (let i = 0; i < 72; i++) {
    const point = (k: number, r: number): V => {
      const a = k * tau / 72;
      const t = r + 0.25 * Math.sin(5 * a + r * 0.33);
      return [t * Math.cos(a), h, t * Math.sin(a)];
    };
    for (let j = 0; j < 7; j++) {
      const r = 3.09 + j * 1.02;
      const segment = (batch: GeoBuilder, a: number, b: number, c: RGB) =>
        face(batch, point(i, a), point(i + 1, a), point(i + 1, b), point(i, b), [0, 1, 0], c);
      segment(j === 5 && i % 6 === 0 ? lights : g, r, r + 0.123, j % 3 ? silver : brass);
      if (j < 6) segment(g, r + 0.123, r + 1.01, (i - 3 * j + 72) % 9 < 3 ? teal : j % 2 ? stone : [0.17, 0.28, 0.31]);
    }
  }
}

export function buildSounding(view: CountryView) {
  const g = new GeoBuilder(true, false, 'no-uv'), lights = new GeoBuilder(true, false, 'no-uv');
  plinth(g, lights);
  for (let i = 0; i < 24; i++) {
    const neck = (k: number, j: number): V => {
      const t = k / 12, a = j * tau / 24 + 0.44 * t;
      const r = 1.45 - Math.sin(t * 2.8) * 0.59;
      return [Math.cos(a) * r * (1 + 0.56 * t ** 4), t * 5.94 + 0.74, Math.sin(a) * r - 0.46 * t ** 2];
    };
    for (let k = 0; k < 12; k++) {
      const p = neck(k, i);
      face(g, p, neck(k + 1, i), neck(k + 1, i + 1), neck(k, i + 1), [p[0], 0, p[2]], i % 3 ? teal : brass);
    }
  }
  for (const side of [-1, 1]) flukes(g, lights, side);
  const f = frameAt(0, 0, SOUNDING.x, SOUNDING.z, SOUNDING.yaw);
  g.stand(f);
  lights.stand(f);
  view.add(g.build(), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.46, roughness: 0.28 }),
    { name: 'sounding', shadow: true, split: false });
  const lit = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0x7ef5ea, emissiveIntensity: 0 });
  view.city.materials.facadeWalls.push(lit);
  view.add(lights.build(), lit, { name: 'sounding-lights', receive: false, split: false });
}
