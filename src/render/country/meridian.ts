// Meridian Lookout. A pleated concrete shaft over the Orca House roof, a glazed drum with two illuminated
// cornices and the little radio room under the mast. The public floor is continuous behind forty panes.
import * as THREE from 'three';
import { TAU } from '../../core/math';
import { liftHeight } from '../../sim/activities/meridian';
import type { ViewState } from '../../sim/viewState';
import { CURB_H } from '../../world/constants';
import { LIFT, MERIDIAN, MERIDIAN_DOOR, onMeridianDeck } from '../../world/country/meridian';
import { frameAt } from '../../world/frame';
import { tube } from '../city/parks';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { radialTexture } from '../textures/misc';
import type { Camera, CountryView } from './index';
import { band, card, DIAL, DOWN, meridianArt, TITLE, UP } from './meridianArt';
import { boxC, face, tri, type V } from './parts';

const { x: X, z: Z, y: DECK, ceiling: TOP, radius: R, eave: EAVE, core: CORE, spire: MAST, bays: N } = MERIDIAN;
const FRONT = LIFT.front - Z, BACK = LIFT.back - Z;
const STEP = TAU / N;
const TAN = Math.tan(STEP / 2);
const NAVY: RGB = [0.018, 0.045, 0.066], INK: RGB = [0.009, 0.02, 0.029];
const ENAMEL: RGB = [0.055, 0.20, 0.24], ICE: RGB = [0.38, 0.6, 0.67];
const IVORY: RGB = [0.89, 0.85, 0.72], CHALK: RGB = [0.65, 0.69, 0.66];
const BRASS: RGB = [0.78, 0.46, 0.16], STEEL: RGB = [0.26, 0.32, 0.33];
const CEDAR: RGB = [0.52, 0.18, 0.056], TERRAZZO: RGB = [0.25, 0.29, 0.29];
const AMBER: RGB = [1, 0.56, 0.19], BLUE: RGB = [0.21, 0.81, 0.86];
const WHITE: RGB = [1, 1, 1];
const UV = [0, 0, 1, 0, 1, 1, 0, 1];
const pole = (g: GeoBuilder, a: V, b: V, r: number, color: RGB) => tube(g, a, b, r, r, 6, color);

// Coordinates local to the shaft. Each tangent plane is also the inner face of a collision pane.
function point(a: number, r: number, y: number, u = 0): V {
  return [Math.sin(a) * r + Math.cos(a) * u, y, Math.cos(a) * r - Math.sin(a) * u];
}

function panel(g: GeoBuilder, a: number, r0: number, y0: number, r1: number, y1: number, color: RGB, left = -1, right = 1): void {
  g.quad(...point(a, r0, y0, left * r0 * TAN), ...point(a, r0, y0, right * r0 * TAN),
    ...point(a, r1, y1, right * r1 * TAN), ...point(a, r1, y1, left * r1 * TAN), UV, color);
}

// Follow the profile from the foot to the mast. Inwards runs face up, outwards runs face down.
function ring(g: GeoBuilder, r0: number, y0: number, r1: number, y1: number, color: RGB): void {
  for (let i = 0; i < N; i++) panel(g, i * STEP, r0, y0, r1, y1, color);
}

function rim(g: GeoBuilder, r: number, y: number, h: number, color: RGB): void {
  ring(g, r, y, r, y + h, color);
}

function crown(g: GeoBuilder, light: GeoBuilder): void {
  // The flutes run up into a shallow fan under the dining room.
  rim(g, CORE, 107, 30, CHALK);
  ring(g, CORE, 137, 8.5, 140.1, CHALK);
  ring(g, 8.5, 140.1, 18.9, 142.9, STEEL);
  for (let i = 0; i < N; i++) {
    const a = STEP * i;
    const edge = a + STEP / 2;
    tube(g, point(edge, CORE, 107.2), point(edge, CORE, 137.2), 0.23, 0.25, 6, IVORY);
    pole(g, point(edge, CORE, 137.1), point(edge, 8.56, 140.05), 0.24, IVORY);
    tube(g, point(edge, 8.54, 140), point(edge, 18.97, 142.76), 0.24, 0.13, 6, IVORY);
    if (i % 4 === 2) panel(light, a, CORE + 0.03, 114, CORE + 0.03, 137.1, BLUE, -0.19, 0.19);
    // Recess the lower ribbon of smoked glass behind its silver mullions.
    panel(g, a, 18.3, 143.56, 19.93, 146.97, scaleRgb(ENAMEL, 0.84 + 0.21 * Math.sin(i * 3.6)));
    panel(g, a, 18.71, 144.24, 19.73, 146.37, scaleRgb(NAVY, 0.75 + 0.46 * Math.sin(i * 8)));
    pole(g, point(edge, 18.44, 143.53), point(edge, 20.05, 147), 0.123, CHALK);
    if (i % 3) {
      panel(light, a, 18.78, 144.33, 19.67, 146.18, scaleRgb(AMBER, i % 4 ? 0.077 : 0.154), -0.82, 0.82);
      panel(light, a, 19.67, 146.19, 19.74, 146.33, AMBER, -0.77, 0.77);
    }
  }
  rim(g, 19.04, 142.73, 0.86, IVORY);
  rim(light, 19.06, 142.93, 0.24, AMBER);
  ring(g, 19.04, 143.59, 18.28, 143.59, CHALK);
  ring(g, 19.7, 146.92, 20.88, 146.92, CHALK);
  rim(g, 20.88, 146.92, 1.11, IVORY);
  rim(g, 20.91, 147.21, 0.49, NAVY);
  rim(light, 20.93, 147.32, 0.26, BLUE);
  ring(g, 20.88, 148.03, R, 148.03, STEEL);
  // Broad white visor and copper reveal over the glass.
  ring(g, 20.47, TOP, EAVE, TOP, IVORY);
  rim(g, EAVE, TOP, 1.36, IVORY);
  rim(g, EAVE + 0.02, TOP + 0.26, 0.74, NAVY);
  rim(light, EAVE + 0.04, TOP + 0.46, 0.34, AMBER);
  ring(g, EAVE, TOP + 1.36, 18.9, 154.85, CHALK);
  ring(g, 18.9, 154.85, 7.6, 156.83, STEEL);
  for (let i = 0; i < N; i++) {
    const a = (i + 0.5) * STEP;
    pole(g, point(a, 7.65, 156.88), point(a, 18.94, 154.9), 0.08, CHALK);
  }
  rim(g, 7.65, 156.7, 2.2, NAVY);
  rim(light, 7.68, 157.26, 0.25, AMBER);
  for (let i = 0; i < 20; i++) {
    const a = i * STEP * 2;
    pole(g, point(a, 7.7, 156.62), point(a, 7.7, 158.82), 0.14, IVORY);
  }
  ring(g, 7.5, 158.7, 9.55, 158.7, STEEL);
  rim(g, 9.55, 158.7, 0.46, IVORY);
  ring(g, 9.55, 159.16, 2, 160.07, CHALK);
  tube(g, [0, 160, 0], [0, MAST - 1, 0], 1.96, 0.16, 12, IVORY);
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6;
    tube(g, point(a, 4.7, 159.56), point(a, 0.8, 167.2), 0.23, 0.13, 6, STEEL);
    pole(g, point(a, 2.6, 166), point(a, 2.6, 170 + i % 2), 0.09, CHALK);
  }
  for (const [y, r] of [[166, 2.72], [168, 2.72], [171.6, 1.66]] as const) {
    tube(g, [0, y, 0], [0, y + 0.3, 0], r, r, 12, BRASS);
  }
  tube(light, [0, MAST - 1, 0], [0, MAST, 0], 0.45, 0.32, 8, [2.2, 0.045, 0.014]);
}

function gallery(g: GeoBuilder, light: GeoBuilder, glass: GeoBuilder, art: GeoBuilder): void {
  // Bronze radial lines and bearing marks set into a terrazzo compass.
  ring(g, R, DECK, 17.48, DECK, NAVY);
  ring(g, 17.48, DECK, 17.4, DECK, BRASS);
  ring(g, 17.4, DECK, 13, DECK, TERRAZZO);
  ring(g, 13, DECK, 12.7, DECK, BRASS);
  ring(g, 12.7, DECK, CORE - 0.2, DECK, NAVY);
  for (let i = 0; i < N; i++) {
    const a = i * STEP, edge = a + STEP / 2;
    panel(g, edge, 19.92, DECK + 0.006, 6.17, DECK + 0.006, STEEL, -0.02, 0.02);
    for (let j = -2; j <= 2; j++) {
      panel(g, a + j * STEP / 5, 17.39, DECK + 0.008, j ? 17.13 : 16.89, DECK + 0.008, BRASS, -0.017, 0.017);
    }
    if (i % 5 === 0) {
      const tip = point(a, i % 10 === 0 ? 16.72 : 15.8, DECK + 0.01);
      for (const side of [-1, 1]) {
        tri(g, point(a, 13.12, DECK + 0.01, 0.68 * side), point(a, 13.62, DECK + 0.01), tip,
          [0, 1, 0], side > 0 ? IVORY : BRASS);
      }
    }
    // Cedar lining, brass joints, service strip and the wash of the concealed downlights.
    panel(g, a, CORE, DECK, CORE, TOP, scaleRgb(CEDAR, 0.78 + 0.18 * Math.sin(i * 4.3)));
    pole(g, point(edge, CORE, DECK), point(edge, CORE, TOP), 0.047, BRASS);
    panel(g, a, CORE, TOP, 20.56, TOP, scaleRgb(IVORY, i % 2 ? 0.65 : 0.84));
    pole(g, point(edge, CORE, TOP - 0.02), point(edge, 20.65, TOP - 0.02), 0.076, STEEL);
    panel(light, a, 15.35, TOP - 0.014, 15.66, TOP - 0.014, AMBER, -0.76, 0.76);
    panel(light, a, 7.35, TOP - 0.022, 7.54, TOP - 0.022, AMBER);
    panel(glass, a, R, DECK + 0.15, R, TOP, ICE);
    pole(g, point(edge, R + 0.046, DECK), point(edge, R + 0.046, TOP), i % 5 ? 0.082 : 0.153, STEEL);
    if (i % 5 === 2) pole(light, point(edge, R + 0.046, DECK + 0.25), point(edge, R + 0.046, TOP - 0.15), 0.092, AMBER);
    const rail = (u: number) => point(a, R - 0.17, DECK + 0.93, u);
    pole(g, rail(-R * TAN), rail(R * TAN), 0.04, BRASS);
    if (i % 10 === 1) {
      // The card sits one window past each cardinal point, leaving the bearing itself clear for photos.
      const at = (u: number, h: number) => point(a, R - 0.38 + 0.27 * h, DECK + 0.72 + h * 0.47, u);
      face(art, at(1.16, 0), at(-1.16, 0), at(-1.16, 1), at(1.16, 1), point(a, -1, 1), WHITE, band(card((i - 1) / 10)));
      for (const h of [0, 1]) pole(g, at(-1.16, h), at(1.16, h), 0.023, BRASS);
    }
  }
  rim(g, CORE + 0.05, DECK, 0.26, INK);
  rim(light, CORE + 0.052, DECK + 0.22, 0.04, AMBER);
  rim(g, CORE + 0.05, TOP - 0.55, 0.55, NAVY);
  rim(light, CORE + 0.06, TOP - 0.52, 0.09, AMBER);
  ring(g, R - 0.12, DECK + 0.29, R - 0.12, DECK, NAVY);
  ring(g, R + 0.04, DECK + 0.29, R - 0.12, DECK + 0.29, BRASS);
  ring(light, R - 0.13, DECK + 0.13, R - 0.13, DECK + 0.07, BLUE);
  ring(g, R - 0.08, TOP, R - 0.08, TOP - 0.28, NAVY);
  ring(light, R - 0.09, TOP - 0.22, R - 0.09, TOP - 0.28, AMBER);
  // Wrap the altitude print and the two exit signs around the cedar drum.
  const r = CORE + 0.085;
  for (const [i, side] of [[10, -1], [20, 0], [30, 1]] as const) {
    const [u, v, end, , , top] = side ? band(DOWN) : band(DIAL, 512, 512);
    const edge = (k: number) => u + (end - u) * k / 3;
    const y0 = DECK + (side ? 2.02 : 0.85), y1 = y0 + (side ? 0.39 : 2.98);
    for (let j = 0; j < 3; j++) {
      const a = (i + j - 1) * STEP;
      const x = r * TAN;
      art.quad(...point(a, r, y0, -x), ...point(a, r, y0, x), ...point(a, r, y1, x), ...point(a, r, y1, -x),
        [edge(j), v, edge(j + 1), v, edge(j + 1), top, edge(j), top]);
      for (const y of [y0, y1]) pole(g, point(a, r, y, -x), point(a, r, y, x), 0.031, BRASS);
    }
    if (side) {
      const a = (i + side * 2) * STEP;
      tri(light, point(a, r, y0, -0.39 * side), point(a, r, y1, -0.39 * side),
        point(a, r, (y0 + y1) / 2, -0.06 * side), point(a, 1, 0), AMBER);
    }
  }
}

function landing(g: GeoBuilder, light: GeoBuilder, art: GeoBuilder, y: number): void {
  const up = y === CURB_H;
  const z = MERIDIAN_DOOR.z - Z;
  const h = LIFT.half;
  // Deep polished metal jambs, two sliding leaves and a call panel at hand height.
  boxC(g, -h, y, FRONT - 0.14, h, y + 3.08, FRONT - 0.055, NAVY);
  for (const s of [-1, 1]) {
    const x = s * 0.53;
    boxC(g, x - 0.52, y, FRONT - 0.06, x + 0.52, y + 2.57, FRONT - 0.004, STEEL);
    boxC(g, x - 0.46, y + 0.24, FRONT - 0.02, x + 0.46, y + 2.34, FRONT + 0.002, ENAMEL);
    boxC(g, x - 0.435, y + 0.29, FRONT, x + 0.435, y + 2.28, FRONT + 0.008, NAVY);
    for (const t of [1.06, 1.14, 1.22]) boxC(g, x - 0.44, y + t, FRONT, x + 0.44, y + t + 0.02, FRONT + 0.015, BRASS);
    const jamb = 1.12 * s;
    boxC(g, jamb - 0.063, y, FRONT - 0.08, jamb + 0.063, y + 2.63, FRONT + 0.019, BRASS);
    for (const x of [1.71 * s, 1.8 * s, 1.89 * s]) {
      boxC(g, x - 0.022, y + 0.17, FRONT - 0.068, x + 0.022, y + 2.77, FRONT, BRASS);
    }
    boxC(light, 1.976 * s - 0.032, y + 0.12, FRONT - 0.094, 1.976 * s + 0.032, y + 2.92, FRONT + 0.009, AMBER);
    const button = 1.407 * s;
    boxC(g, button - 0.104, y + 0.91, FRONT - 0.058, button + 0.104, y + 1.36, FRONT, STEEL);
    const apex: V = [button, y + (up ? 1.22 : 1.04), FRONT + 0.01];
    const base = y + (up ? 1.09 : 1.17);
    tri(light, apex, [button - 0.07, base, FRONT + 0.01], [button + 0.07, base, FRONT + 0.01], [0, 0, 1], AMBER);
    const sign = (d: number, t: number, x: number): V => [s * x, y + t, d];
    // A blade facing each approach on Pacific Way.
    if (up) {
      boxC(g, s * h - 0.04, y + 2.63, BACK, s * h + 0.04, y + 3.91, FRONT, NAVY, true);
      face(art, sign(FRONT - 0.08, 2.95, h + 0.05), sign(BACK + 0.08, 2.95, h + 0.05),
        sign(BACK + 0.08, 3.75, h + 0.05), sign(FRONT - 0.08, 3.75, h + 0.05), [s, 0, 0], WHITE,
        s === 1 ? band(TITLE) : band(TITLE).map((q, i) => i % 2 ? q : 1 - q));
    }
  }
  boxC(g, -h - 0.13, y + 2.66, FRONT - 0.12, h + 0.13, y + 4.14, FRONT + 0.1, NAVY, true);
  boxC(g, -h - 0.14, y + 4.14, FRONT - 0.12, h + 0.14, y + 4.21, FRONT + 0.13, BRASS, true);
  boxC(light, -h - 0.11, y + 2.64, FRONT + 0.02, h + 0.11, y + 2.705, FRONT + 0.126, AMBER, true);
  const label = (a: number, b: number, w: number, uv: number[]) =>
    art.quad(-w, y + a, FRONT + 0.11, w, y + a, FRONT + 0.11, w, y + b, FRONT + 0.11, -w, y + b, FRONT + 0.11, uv);
  label(3.075, 4.115, 2.08, band(TITLE));
  label(2.728, 3.044, 1.29, band(up ? UP : DOWN));
  const uv = band(DIAL, 512);
  if (!up) uv.push(...uv.splice(0, 4));
  const r = 0.87;
  art.quad(-r, y + 0.012, z + r, r, y + 0.012, z + r, r, y + 0.012, z - r, -r, y + 0.012, z - r, uv);
  for (const s of [-1, 1]) {
    boxC(g, s * r - 0.024, y, z - r, s * r + 0.024, y + 0.016, z + r, BRASS);
    boxC(g, -r, y, z + s * r - 0.024, r, y + 0.016, z + s * r + 0.024, BRASS);
  }
}

function hoist(g: GeoBuilder, light: GeoBuilder, glass: GeoBuilder, art: GeoBuilder): void {
  const h = LIFT.half;
  boxC(g, -h + 0.12, 107, CORE - 0.46, h - 0.12, TOP, BACK, NAVY);
  for (const s of [-1, 1]) {
    const x = s * (h - 0.16);
    boxC(g, x - 0.16, CURB_H, BACK - 1.6, x + 0.16, TOP, BACK + 0.19, CHALK);
    boxC(g, x - 0.096, CURB_H, BACK + 0.19, x + 0.096, DECK, BACK + 0.29, STEEL);
    boxC(light, x - 0.036, 4.28, BACK + 0.292, x + 0.036, 140, BACK + 0.341, BLUE);
    const side = s * (h - 0.096);
    boxC(g, side - 0.082, 4.16, FRONT - 0.15, side + 0.082, 140, FRONT, STEEL);
    face(glass, [side, 2.93, BACK], [side, 2.93, FRONT], [side, 140, FRONT], [side, 140, BACK], [s, 0, 0], ICE);
    for (const y of [CURB_H, DECK]) {
      const u = s * (h - 0.096);
      boxC(g, u - 0.094, y, FRONT - 0.23, u + 0.094, y + 4.04, FRONT, BRASS);
      face(glass, [u, y, BACK], [u, y, FRONT], [u, y + 2.82, FRONT], [u, y + 2.82, BACK], [s, 0, 0], ICE);
    }
    for (let i = 0; i < 9; i++) {
      const z = CORE + i * 0.305;
      boxC(g, x - 0.22, DECK + 0.05, z, x + 0.22, TOP - 0.03, z + 0.148, CEDAR);
    }
  }
  // A lined passage through the underside of the drum. The window reopens into the gallery.
  boxC(g, -h, 139.4, FRONT - 0.075, h, DECK, FRONT + 0.018, NAVY);
  for (const s of [-1, 1]) {
    const x = s * (h - 0.05);
    boxC(g, x - 0.05, 139.4, BACK - 0.04, x + 0.05, DECK, FRONT, ENAMEL);
    const u = x - 0.062 * s;
    for (let y = 139.53; y <= 147.8; y += 1.34) {
      boxC(g, u - 0.02, y, BACK, u + 0.02, y + 0.12, FRONT, BRASS);
      boxC(light, u - 0.02, y + 0.14, BACK, u + 0.02, y + 0.17, FRONT, AMBER);
    }
    const v = x - 0.085 * s;
    const a = LIFT.centre - Z + 0.06 - s * 0.68, b = LIFT.centre - Z + 0.06 + s * 0.68;
    art.quad(v, 146.8, a, v, 146.8, b, v, 147.18, b, v, 147.18, a, band(TITLE));
  }
  landing(g, light, art, CURB_H);
  landing(g, light, art, DECK);
}

// The passenger looks through the long side windows of this car down the length of Pacific Way.
function cabin(): THREE.BufferGeometry {
  const g = new GeoBuilder(true);
  const w = 1.72;
  for (const y of [-0.29, 2.62]) {
    boxC(g, -w, y, -1, w, y + 0.29, 0.96, STEEL, true);
    boxC(g, -w - 0.02, y + 0.06, -1, w + 0.02, y + 0.15, 0.98, BRASS, true);
  }
  for (const x of [-w, w]) {
    for (const z of [-0.87, 0.84]) pole(g, [x, 0, z], [x, 2.66, z], 0.095, CHALK);
    for (const y of [0.21, 0.83, 2.42]) pole(g, [x, y, -0.92], [x, y, 0.88], 0.038, BRASS);
  }
  boxC(g, -w, 0, -0.96, w, 2.66, -0.85, NAVY);
  boxC(g, -w, 0, 0.78, w, 2.66, 0.93, ENAMEL);
  for (const x of [-1.3, 0, 1.3]) boxC(g, x - 0.03, 0, 0.76, x + 0.03, 2.66, 0.95, BRASS);
  return g.build();
}

function floorLight(view: CountryView): void {
  const g = new GeoBuilder(true);
  function pool(x: number, y: number, z: number, r: number, color: RGB): void {
    g.flat(X + x - r, Z + z - r, X + x + r, Z + z + r, y + 0.024, { kind: 'unit' }, color);
  }
  for (let i = 0; i < N; i++) {
    const [x, y, z] = point(i * STEP, 15.5, DECK);
    pool(x, y, z, 4.56, scaleRgb(AMBER, 0.62));
    if (i % 2 === 1) pool(x * 0.48, y, z * 0.48, 3.58, AMBER);
  }
  for (const y of [CURB_H, DECK]) pool(0, y, FRONT + 0.55, 3.84, AMBER);
  const map = radialTexture(r => (1 - r * r) ** 3);
  view.city.kitTextures.push(map);
  const spill = new THREE.MeshBasicMaterial({ map, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, vertexColors: true });
  spill.onBeforeRender = () => { spill.opacity = 0.071 * view.city.nightU.night.value; };
  view.add(g.build(), spill, { name: 'meridian-downlights', split: false, receive: false });
}

export function buildMeridian(view: CountryView) {
  const g = new GeoBuilder(true), glass = new GeoBuilder(true), light = new GeoBuilder(true), art = new GeoBuilder();
  crown(g, light);
  gallery(g, light, glass, art);
  hoist(g, light, glass, art);
  floorLight(view);
  const origin = frameAt(0, 0, X, Z, 0);
  for (const mesh of [g, glass, light, art]) mesh.stand(origin);
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.49, metalness: 0.18 });
  const lights = new THREE.MeshBasicMaterial({ vertexColors: true });
  const panes = new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.12, depthWrite: false, roughness: 0.08,
  });
  const map = meridianArt();
  view.city.kitTextures.push(map);
  const signs = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0 });
  view.city.materials.facadeWalls.push(signs);
  view.add(g.build(), steel, { name: 'meridian-lookout', shadow: true, split: false });
  view.add(light.build(), lights, { name: 'meridian-lights', split: false, receive: false });
  view.add(art.build(), signs, { name: 'meridian-signs', split: false });
  view.add(glass.build(), panes, { name: 'meridian-panorama', split: false, receive: false });
  const car = new THREE.Mesh(cabin(), steel);
  car.name = 'meridian-elevator';
  car.position.set(X, CURB_H, LIFT.centre);
  view.moving.add(car);
  return (night: number, _time: number, sim: ViewState | null, eye: Camera): void => {
    lights.color.setScalar(1.02 + night * 1.68);
    const j = sim?.activities.job;
    const inside = onMeridianDeck(eye.x, eye.z, eye.y);
    panes.opacity = inside || j?.kind === 'meridian' ? 0.046 : 0.49 - night * 0.18;
    panes.emissive.setRGB(night * 0.094, night * 0.055, night * 0.019);
    car.visible = Math.abs(X - eye.x) < 750 && Math.abs(Z - eye.z) < 750;
    car.position.y = j?.kind === 'meridian' ? liftHeight(j) : inside ? DECK : CURB_H;
  };
}
