// Twenty-four cable fans suspend the open roof above the Harbour Tides' pitch.
import * as THREE from 'three';
import { CURB_H } from '../../world/constants';
import { BAY, STRAIT } from '../../world/country/straitPark';
import { frameAt } from '../../world/frame';
import { tube } from '../city/parks';
import { GeoBuilder, type RGB } from '../geo';
import { canvas, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { boxC, face, type V } from './parts';

const bone: RGB = [0.78, 0.8, 0.75], slate: RGB = [0.044, 0.081, 0.11], aluminium: RGB = [0.38, 0.42, 0.43];
const white: RGB = [1, 1, 1], amber: RGB = [1, 0.62, 0.27], sea: RGB = [0.055, 0.87, 0.84];
const origin = frameAt(0, 0, STRAIT.x, STRAIT.z, 0);
const pt = (a: number, r: number, y: number): V => [r * Math.cos(a), y, r * Math.sin(a)];

// Each panel runs right to left as viewed from outside. Keep its prints
// upright from the street and close both the ledges and their soffits.
function panel(g: GeoBuilder, a: number, b: number, r0: number, y0: number, r1: number, y1: number, c: RGB, uv?: number[]) {
  const n = pt((a + b) / 2, y1 - y0, r0 - r1);
  face(g, pt(b, r0, y0), pt(a, r0, y0), pt(a, r1, y1), pt(b, r1, y1), n, c, uv);
}

function arenaArt() {
  const [sheet, ctx] = canvas(1024, 512);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#102739';
  ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = '#77e3c9';
  for (let y = 0; y <= 1; y++) {
    for (let i = 0; i < 3; i++) ctx.fillRect(10, 17 + 163 * y + i * 8, 1004, 4);
  }
  ctx.fillStyle = '#fff9e4';
  ctx.font = '900 128px sans-serif';
  ctx.fillText('STRAIT PARK', 512, 156, 955);
  for (let i = 0; i < 4; i++) {
    const x = i * 256;
    ctx.fillStyle = '#143548';
    ctx.fillRect(x, 222, 256, 104);
    ctx.fillStyle = '#75ebc3';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('GATE', x + 69, 287);
    ctx.fillStyle = '#fff8d9';
    ctx.font = '900 88px sans-serif';
    ctx.fillText(String(i + 1), x + 176, 307);
  }
  ctx.fillStyle = '#edf2e8';
  ctx.fillRect(0, 328, 1024, 184);
  ctx.fillStyle = '#0c3546';
  ctx.font = '900 italic 80px sans-serif';
  ctx.fillText('HARBOUR', 600, 413, 715);
  ctx.font = '900 italic 100px sans-serif';
  ctx.fillText('T I D E S', 600, 493, 735);
  for (let j = 0; j < 3; j++) {
    ctx.fillStyle = ['#0c3546', '#058f8f', '#e55632'][j]!;
    const h = 397 + j * 36;
    ctx.beginPath();
    ctx.moveTo(24, h);
    ctx.bezierCurveTo(105, h - 93, 121, h + 8, 216, h - 38);
    ctx.bezierCurveTo(148, h + 45, 121, h - 30, 24, h);
    ctx.fill();
  }
  return toTexture(sheet, true, false);
}

function band(top: number, bottom: number, left = 0, right = 1024) {
  const u = (left + 4) / 1024, v = 1 - (bottom - 4) / 512;
  const s = (right - 4) / 1024, t = 1 - (top + 4) / 512;
  return [u, v, s, v, s, t, u, t];
}

export function buildStraitPark(view: CountryView) {
  const g = new GeoBuilder(true, false, 'no-uv'), art = new GeoBuilder(false), lit = new GeoBuilder(true);
  const { base, wall, roof } = STRAIT;
  for (let i = 0; i < STRAIT.bays; i++) {
    const a = (i - 0.5) * BAY, b = a + BAY, gate = i % 6 === 0;
    const rim = (r0: number, y0: number, r1: number, y1: number, c: RGB, batch = g) => panel(batch, a, b, r0, y0, r1, y1, c);
    // Doors, transoms and the concrete apron under the grandstand.
    rim(wall, 0, wall, 5.22, gate ? [0.056, 0.14, 0.16] : [0.066, 0.112, 0.13]);
    rim(wall + 0.1, CURB_H, wall + 0.1, gate ? 0.29 : 0.86, aluminium);
    for (let j = 0; j < 6; j++) {
      const t = a + j * BAY / 6, u = t + BAY / 6;
      tube(g, pt(t, wall + 0.04, 0), pt(t, wall + 0.04, 5.2), 0.075, 0.075, 4, slate);
      panel(lit, t, u, wall + 0.065, 2.69, wall + 0.065, 2.84, gate || (j + i) % 3 ? amber : sea);
      if (gate) {
        const h = t + (j % 2 ? 0.008 : BAY / 6 - 0.008);
        tube(g, pt(h, wall + 0.13, 1.04), pt(h, wall + 0.13, 1.61), 0.034, 0.034, 5, aluminium);
      }
    }
    if (gate) {
      const x = i / 6 * 256;
      panel(art, a + 0.066, b - 0.066, wall + 0.31, 3.16, wall + 0.31, 4.85, white, band(222, 326, x, x + 256));
    }
    rim(wall, 5.2, roof, 5.2, aluminium);
    rim(roof, 5.2, roof, 5.74, bone);
    rim(roof, 5.74, roof, 5.88, i % 6 < 3 ? sea : [0.085, 0.44, 1], lit);
    rim(roof, 5.88, roof - 1.25, 6, slate);
    rim(roof - 1.25, 6, roof - 1.25, 10.4, slate);
    if (i % 3 === 0) {
      // A 3-bay display above each turnstile and each corner of the plaza.
      const uv = gate ? band(0, 220) : band(328, 512);
      for (let k = -1; k <= 1; k++) {
        const x = a + k * BAY;
        const l = uv[0]! + (1 - k) * (uv[2]! - uv[0]!) / 3;
        const r = l + (uv[2]! - uv[0]!) / 3;
        panel(art, x, x + BAY, roof - 0.24, 5.99, roof - 0.24, 10.34, white, [l, uv[1]!, r, uv[1]!, r, uv[5]!, l, uv[5]!]);
      }
    }
    rim(roof - 1.25, 10.4, roof, 10.4, aluminium);
    rim(roof, 10.4, roof, 10.8, bone);
    // A blue glazed gallery with closely spaced fins and two horizontal sashes.
    for (let j = 0; j < 6; j++) {
      const t = a + BAY * j / 6, u = t + BAY / 6;
      const blue = Math.cos(t * 7.5) * 0.041 + ((j * 5 + i) % 7) / 132;
      panel(g, t, u, 33.7, 10.72, 34.9, 21.5, [0.068 + blue, 0.192 + blue, 0.244 + blue]);
      tube(g, pt(t, 33.78, 10.8), pt(t, 34.99, 21.52), 0.09, 0.09, 4, bone);
      for (const h of [13.85, 17.45]) {
        const r = 33.76 + (h - 10.72) * 0.111;
        panel(g, t, u, r, h, r, h + 0.2, aluminium);
        if ((j * 13 + i + Math.floor(h)) % 5 < 3) panel(lit, t, u, r, h - 0.44, r, h - 0.29, amber);
      }
    }
    rim(35, 21.4, 35, 21.75, bone);
    tube(g, pt(a, base, 0.08), pt(a, base, 5.22), 0.52, 0.44, 9, aluminium);
    tube(g, pt(a, base, CURB_H), pt(a, base, 0.91), 0.57, 0.57, 9, slate);
    tube(g, pt(a, base, 3.2), pt(a, 34.7, 5.24), 0.33, 0.28, 7, aluminium);
    tube(g, pt(a, 34.83, 10.6), pt(a, 35.3, 22.3), 0.26, 0.22, 6, bone);
    roofFan(g, lit, i, a);
    seating(g, a, b);
  }
  pitch(g);
  for (const batch of [g, lit, art]) batch.stand(origin);
  view.add(g.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), { name: 'strait-park', split: false, shadow: true });
  const map = arenaArt();
  view.city.kitTextures.push(map);
  const prints = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0 });
  view.city.materials.facadeWalls.push(prints);
  view.add(art.build(), prints, { name: 'strait-gates', split: false });
  const lights = new THREE.MeshStandardMaterial({ vertexColors: true, emissiveIntensity: 0, emissive: 0xffffff });
  // Use the painted light colours for emission too.
  lights.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;');
  };
  view.city.materials.facadeWalls.push(lights);
  view.add(lit.build(), lights, { name: 'strait-light', receive: false, split: false });
}

// The radial seams pull upward at each mast. The crown hangs from two
// cables per panel, leaving an oval opening with a clear view onto the field.
function roofFan(g: GeoBuilder, lit: GeoBuilder, i: number, a: number) {
  function point(u: number, t: number): V {
    const angle = a + BAY * u;
    const radius = 13.3 + 3.7 * Math.sin(angle) ** 2;
    const sag = Math.sin(Math.PI * u);
    const lift = 4.1 * (1 - t) ** 2 + (3.14 * t + 0.27) * (1 - sag);
    return pt(angle, radius + (STRAIT.roof - radius) * t, 21.7 + lift);
  }
  const head = pt(a, 36.4, 35.2);
  tube(g, pt(a, 35.24, 20.9), head, 0.41, 0.19, 7, bone);
  tube(g, head, pt(a, 36.5, 36), 0.2, 0.12, 6, aluminium);
  tube(lit, pt(a, 36.5, 35.9), pt(a, 36.5, 36.4), 0.14, 0.14, 5, [1, 0.095, 0.032]);
  tube(g, head, point(0, 0), 0.068, 0.068, 4, aluminium);
  tube(g, head, point(0, 0.66), 0.073, 0.073, 4, aluminium);
  for (const s of [-1, 1]) tube(g, head, pt(a + s * BAY, 35, 25), 0.057, 0.057, 4, bone);

  const light: RGB = i % 12 < 4 ? [0.11, 0.39, 0.99] : i % 12 < 8 ? sea : [0.84, 0.99, 1];
  for (let j = 0; j < 6; j++) {
    const u = j / 6, v = (j + 1) / 6;
    const p = point(u, 1), q = point(v, 1), x = point(u, 0), y = point(v, 0);
    const bottom = (p: V, h: number): V => [p[0], p[1] - h, p[2]];
    const outside = pt(a + u * BAY, 1, 0);
    face(g, pt(a + u * BAY, 35, 21.6), pt(a + v * BAY, 35, 21.6), q, p, outside, bone);
    tube(lit, p, q, 0.18, 0.18, 5, light);
    face(g, x, y, bottom(y, 0.75), bottom(x, 0.75), pt(a + u * BAY, -1, 0), aluminium);
    tube(g, x, y, 0.16, 0.16, 4, bone);
    for (let k = 0; k < 5; k++) {
      const t = k / 5, w = (k + 1) / 5;
      const start = point(u, t), end = point(u, w);
      face(g, start, end, point(v, w), point(v, t), [0, 1, 0], j % 3 ? bone : [0.69, 0.73, 0.74]);
      if (!j) tube(g, start, end, 0.13, 0.13, 5, white);
    }
  }
}

function seating(g: GeoBuilder, a: number, b: number) {
  for (let row = 0; row < 9; row++) {
    const r = 20 + row * 1.45, h = 2.2 + row * 1.87;
    const c: RGB = row === 4 ? bone : row > 4 ? slate : [0.025, 0.28, 0.32];
    panel(g, a, b, r, h, r, h - 2, c);
    panel(g, a, b, r + 1.45, h, r, h, c);
    panel(g, a, a + 0.03, r + 1.45, h + 1.9, r, h + 0.06, aluminium);
  }
  panel(g, a, b, 35, 21.7, 33, 18.8, slate);
}

function pitch(g: GeoBuilder) {
  const line = (x: number, z: number, right: number, end: number) =>
    boxC(g, x, 0.3, z, right, 0.324, end, bone);
  for (let j = -4; j < 4; j++) {
    boxC(g, -11.6, 0.13, j * 4, 11.6, 0.312, j * 4 + 4, j % 2 ? [0.11, 0.32, 0.067] : [0.13, 0.39, 0.08]);
  }
  for (const x of [-9.1, 9.1]) line(x - 0.058, -14.1, x + 0.058, 14.1);
  for (const z of [-14.1, 0, 14.1]) line(-9.1, z - 0.058, 9.1, z + 0.058);
  for (let i = 0; i < 24; i++) panel(g, i * BAY, (i + 1) * BAY, 2.89, 0.325, 2.76, 0.325, bone);
  for (const s of [-1, 1]) {
    line(-4.9, s * 10, 4.9, s * 10 + 0.12);
    for (const x of [-4.9, 4.9]) line(x, s * 12.05 - 2.05, x + 0.12, s * 12.05 + 2.05);
    for (const x of [-2, 2]) boxC(g, x, 0.32, s * 14, x + 0.09, 1.73, s * 14 + 0.09, bone);
    boxC(g, -2, 1.72, s * 14, 2.09, 1.81, s * 14 + 0.09, bone);
  }
}
