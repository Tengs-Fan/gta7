// A saddle between each pair of spars. The seam at the top hangs in a catenary.
// The valleys rise the other way, from the two scuppers to the centre of the hall.
import * as THREE from 'three';
import { HALL_X, PASSAGE_Z, ROOF_Y } from '../../world/country/windward';
import { tube } from '../city/parks';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import { canvas, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import type { V } from './parts';

const SPAR: RGB = [0.83, 0.84, 0.81];
const STAY: RGB = [0.29, 0.36, 0.42];
const HEM: RGB = [0.49, 0.56, 0.59];
const BRASS: RGB = [0.76, 0.45, 0.19];

// u crosses the roof from the sea (-1) to Seawall Drive (+1).
// v runs from the ridge cable down to either of the two drainage valleys.
function cloth(bay: number, side: number, u: number, v: number): V {
  const edge = u * u, span = 1 - v;
  const crown = 18.3 + 0.48 * Math.cos(bay * 1.2);
  const crest = crown + (10.1 - 3.8 * u) * (Math.cosh(2.1 * u) - 1) / (Math.cosh(2.1) - 1);
  const end = Math.abs(bay + side / 2) === 2.5;
  const valley = ROOF_Y + 0.17 + (end ? 0 : 3.9 * (1 - edge));
  return [
    HALL_X + u * (15.68 + 0.52 * span - 7.7 * span * v * edge),
    valley + (crest - valley) * span * (1 - v * (0.34 + 0.25 * edge)),
    PASSAGE_Z + bay * 11 + side * 5.5 * v - (1.05 * edge + 0.25) * span,
  ];
}

// Broad strips of translucent sailcloth, double welded where the strips meet.
// Floods on the roof fan out from the low corners and overlap up the spars.
function fabric(view: CountryView): THREE.MeshStandardMaterial {
  const w = 512, h = 256;
  const [sheet, c] = canvas(w, h);
  const [lit, glow] = canvas(w, h);
  const wash = glow.createLinearGradient(0, h, 0, 0);
  wash.addColorStop(0, '#64efe6');
  wash.addColorStop(0.37, '#21a6d2');
  wash.addColorStop(0.74, '#3d62cb');
  wash.addColorStop(1, '#8570cd');
  glow.fillStyle = wash;
  glow.fillRect(0, 0, w, h);
  for (const x of [0, w]) {
    const pool = glow.createRadialGradient(x, h, 0, x, h, 210);
    pool.addColorStop(0, '#fffbca');
    pool.addColorStop(0.48, '#b9ffec66');
    pool.addColorStop(1, '#a2faff00');
    glow.fillStyle = pool;
    glow.fillRect(0, 0, w, h);
  }
  for (let k = 0; k < 16; k++) {
    c.fillStyle = k % 2 ? '#fffdf9' : '#fffcf5';
    c.fillRect(32 * k, 0, 32, h);
    for (const ctx of [c, glow]) {
      ctx.fillStyle = 'rgba(60,82,105,0.22)';
      ctx.fillRect(32 * k, 0, 0.88, h);
      ctx.fillStyle = 'rgba(60,82,105,0.095)';
      ctx.fillRect(32 * k + 1, 0, 1.2, h);
    }
  }
  const map = toTexture(sheet, true, false), emissiveMap = toTexture(lit, true, false);
  const mat = new THREE.MeshStandardMaterial({
    map, emissiveMap, emissive: new THREE.Color(0.68, 0.68, 0.88), emissiveIntensity: 0,
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.76,
  });
  view.city.materials.facadeWalls.push(mat);
  return mat;
}

export function buildSails(view: CountryView, iron: GeoBuilder, lamps: GeoBuilder): void {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  const rows = view.software ? 6 : 9, cols = view.software ? 24 : 32;
  for (let bay = -2; bay <= 2; bay++) {
    const mid = PASSAGE_Z + bay * 11;
    for (const side of [-1, 1]) {
      // Share vertices across each sheet, keeping the folds at its four cables sharp.
      for (let j = 0; j <= rows; j++) {
        for (let i = 0; i <= cols; i++) {
          const u = 2 * i / cols - 1, v = j / rows;
          const p = cloth(bay, side, u, v);
          const a = positions.length / 3;
          positions.push(...p);
          uv.push(i / cols, 1 - v);
          const shade = 1 - 0.12 * v ** 4 - (i === 0 || i === cols ? 0.09 : 0);
          colors.push(...scaleRgb([0.95, 0.98, 1], shade));
          if (j && i) {
            const c = a - cols - 1;
            if (side > 0) indices.push(c - 1, a - 1, a, c - 1, a, c);
            else indices.push(c - 1, a, a - 1, c - 1, c, a);
          }
          if (!j && i && side > 0) tube(iron, cloth(bay, side, u - 2 / cols, 0), p, 0.092, 0.092, 5, HEM);
          if (j && (i === 0 || i === cols)) tube(iron, cloth(bay, side, u, v - 1 / rows), p, 0.076, 0.076, 5, SPAR);
        }
      }
    }
    for (const s of [-1, 1]) {
      const peak = cloth(bay, 1, s, 0);
      const head: V = [peak[0] + s * 0.57, peak[1] + 0.46, peak[2] - 0.04];
      const foot: V = [HALL_X + s * 16.03, ROOF_Y, mid];
      const above = (h: number): V => [head[0], head[1] + h, head[2]];
      tube(iron, foot, head, 0.36, 0.15, 8, SPAR);
      tube(iron, head, peak, 0.12, 0.17, 7, HEM);
      tube(iron, head, above(0.24), 0.19, 0.19, 7, BRASS);
      tube(lamps, above(0.24), above(0.51), 0.13, 0.065, 7, [1, 0.12, 0.038]);
      for (const dir of [-1, 1]) {
        const cleat: V = [HALL_X + s * 17.65, ROOF_Y + 0.06, mid + dir * 5.5];
        tube(iron, cleat, head, 0.045, 0.032, 5, STAY);
        const k = 1.12 / (head[1] - cleat[1]);
        tube(iron, cleat, [cleat[0] + (head[0] - cleat[0]) * k, cleat[1] + 1.12, cleat[2] + (head[2] - cleat[2]) * k], 0.097, 0.09, 6, SPAR);
        if (dir > 0 || bay === -2) {
          const z = Math.max(5.4, Math.min(58.6, cleat[2]));
          tube(iron, cleat, [HALL_X + s * 16, ROOF_Y - 0.18, cleat[2]], 0.14, 0.24, 6, SPAR);
          tube(iron, cleat, [HALL_X + s * 15, ROOF_Y - 2.36, z], 0.12, 0.17, 6, SPAR);
          tube(iron, [HALL_X + s * 15, 5.8, z], [HALL_X + s * 15, ROOF_Y, z], 0.19, 0.19, 6, SPAR);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  view.add(geo, fabric(view), { shadow: true, name: 'windward-sails', split: false });
}
