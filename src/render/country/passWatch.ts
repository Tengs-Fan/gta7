// Coyote Pass. The field generator, the follow spot on the lip and the orange line between them.
// One static batch and two moving parts share a sheet. The lamp cone and its actual pool belong to Markers.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import { rescueOf } from '../../sim/missions/fourOClock';
import type { ViewState } from '../../sim/viewState';
import { valueNoise } from '../../world/country/lakeland';
import { GENERATOR, MAST } from '../../world/country/passWatch';
import { prism } from '../city/rooftops';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { canvas, toTexture } from '../textures/misc';
import type { Camera, CountryView } from './index';
import { tri, type V } from './parts';
import { cutSurface, serviceTrack } from './passCut';

const RED: RGB = [0.51, 0.033, 0.016];
const DARK: RGB = [0.014, 0.017, 0.019];
const STEEL: RGB = [0.21, 0.24, 0.25];
const CHROME: RGB = [0.56, 0.58, 0.55];
const CREAM: RGB = [0.88, 0.84, 0.7];
const YELLOW: RGB = [0.96, 0.52, 0.019];
const ORANGE: RGB = [0.91, 0.17, 0.018];
const WHITE: RGB = [1, 1, 1];
const UV = [0, 0, 1, 0, 1, 1, 0, 1] as const;
const ARM = { x: 0.57, y: 0.91, z: 0.41 };
const THROW = 1.03;
const AMBER = -1, RUN = -2, LAMP = -3;
type Surface = (x: number, z: number) => number;

/** Red enamel, the switchboard, the number plate and the grit of the maintenance track. Leave a strip
 * of white for the painted metalwork, with a wide gutter against bleeding at a distance. */
function watchSheet(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 512);
  const rng = new Rng(7019);
  const fill = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const word = (text: string, x: number, y: number, px: number, color: string, w: number) => {
    ctx.font = px + 'px Anton, Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, w);
  };
  const chevrons = (x: number, y: number, count: number) => {
    fill(x, y, 22 * count, 15, '#edac33');
    for (let i = 0; i < count; i++) for (let j = 0; j < 15; j++) fill(x + i * 22 + 11 - j * 0.72, y + j, 10, 1, '#272727');
  };
  fill(0, 0, 512, 512, '#fff');
  fill(0, 0, 276, 212, '#b32b19');
  fill(0, 0, 276, 15, '#7c2417');
  fill(0, 144, 276, 6, '#f5d396');
  fill(0, 154, 276, 3, '#f5d396');
  // A transmission pylon in the rising sun.
  ctx.beginPath();
  ctx.arc(58, 83, 34, 0, 2 * Math.PI);
  ctx.fillStyle = '#f4af35';
  ctx.fill();
  ctx.strokeStyle = '#802722';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(32, 113); ctx.lineTo(58, 52); ctx.lineTo(84, 113);
  ctx.moveTo(46, 72); ctx.lineTo(74, 72);
  ctx.moveTo(32, 87); ctx.lineTo(84, 87);
  ctx.stroke();
  word('RIDGE', 179, 75, 60, '#ffefc9', 144);
  word('MOBILE POWER', 179, 119, 18, '#ffe7ba', 148);
  chevrons(32, 173, 4);
  word('DIESEL  •  35 kVA', 197, 182, 14, '#f4deb8', 123);
  fill(278, 0, 234, 212, '#c9c6ae');
  fill(290, 13, 210, 36, '#202626');
  word('MAIN SWITCH', 394, 32, 23, '#ffecb4', 178);
  fill(365, 56, 60, 143, '#555348');
  fill(378, 60, 34, 135, '#171b19');
  word('ON', 331, 76, 23, '#293432', 49);
  word('OFF', 331, 181, 23, '#293432', 49);
  word('I', 330, 112, 18, '#394338', 22);
  word('O', 330, 141, 18, '#394338', 22);
  word('RUN', 462, 66, 15, '#1e2524', 48);
  word('IDLE', 462, 143, 15, '#1e2524', 48);
  fill(264, 215, 248, 38, '#222525');
  chevrons(271, 227, 2);
  chevrons(460, 227, 2);
  word('COYOTE  07', 387, 234, 21, '#eee3c9', 129);
  for (let i = 0; i < 1900; i++) {
    const x = rng.int(0, 511), y = rng.int(2, 207);
    const edge = x < 9 || x > 500 || Math.abs(x - 277) < 10 || y < 10 || y > 199;
    fill(x, y, rng.range(0.6, edge ? 6 : 2), rng.range(0.6, edge ? 4 : 2), rng.chance(0.63) ? '#38241561' : '#fffbeb50');
    if (edge && rng.chance(0.22)) fill(x, y, 1, Math.min(210 - y, rng.int(5, 40)), '#693d2260');
  }
  fill(0, 256, 256, 256, '#d0c4b8');
  for (let i = 0; i < 3200; i++) {
    const x = rng.int(0, 255), y = rng.int(256, 511);
    fill(x, y, rng.range(0.6, 2), rng.range(0.8, 6), rng.chance(0.45) ? '#38291f50' : '#fff9db57');
  }
  // Loose shale by the grass, finer gravel in the beaten centre of the path. Give the shoulder a
  // broken, translucent edge for alpha testing rather than a sharp polygon on the meadow.
  const gravel = ctx.createImageData(256, 256);
  const data = gravel.data;
  for (let y = 0, i = 0; y < 256; y++) for (let x = 0; x < 256; x++, i += 4) {
    const clod = valueNoise(x, y, 19, 730) - 0.5;
    const grit = valueNoise(x, y, 3, 731) - 0.5;
    const shoulder = Math.min(x, 255 - x) + 26 * clod + 21 * grit;
    const v = 52 * clod + 71 * grit + rng.range(-39, 37) + Math.min(0, shoulder - 49) * 0.77;
    data[i] = 131 + v;
    data[i + 1] = 113 + v;
    data[i + 2] = 91 + v;
    data[i + 3] = (shoulder - 13 + rng.range(-10, 10)) * 16;
  }
  ctx.putImageData(gravel, 256, 256);
  return toTexture(c, true, false);
}

const region = (x: number, y: number, w: number, h: number) => [x / 512, 1 - (y + h) / 512, (x + w) / 512, 1 - y / 512] as const;
const DOOR = region(4, 4, 264, 204);
const SWITCH = region(282, 4, 226, 204);
const ID = region(267, 218, 241, 32);
const PAINT = region(5, 261, 246, 246);
const GRIT = region(261, 261, 246, 246);

function plate(g: GeoBuilder, x0: number, x1: number, y0: number, y1: number, z: number, [u, v, a, b]: typeof DOOR, color = WHITE): void {
  g.quad(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z, [u, v, a, v, a, b, u, b], color);
}

function block(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, d: number, color: RGB, bottom = true): void {
  g.box(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, { uv: { kind: 'unit' }, color, bottom });
}

function lid(g: GeoBuilder, x: number, y: number, z: number, width: number, depth: number, color: RGB): void {
  const x0 = x - width / 2, x1 = x + width / 2;
  const z0 = z - depth / 2, z1 = z + depth / 2;
  const [u, v, a, b] = PAINT;
  g.quad(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0, [u, v, a, v, a, b, u, b], color);
}

/** A single tube bent through its cross sections, with shared positions at the elbows. */
function tube(g: GeoBuilder, line: V[], radius: number, color: RGB, sides = 6, closed = false): void {
  const v = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3();
  let last: V[] = [];
  for (let j = 0; j < line.length; j++) {
    const centre = line[j]!;
    const a = line[Math.max(j - 1, 0)]!, b = line[Math.min(j + 1, line.length - 1)]!;
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    across.set(-v.z, 0, v.x).normalize();
    up.crossVectors(v, across);
    const ring: V[] = [];
    for (let i = 0; i < sides; i++) {
      const theta = i * 2 * Math.PI / sides;
      const s = radius * Math.sin(theta), c = radius * Math.cos(theta);
      ring.push([centre[0] + c * across.x + s * up.x, centre[1] + s * up.y, centre[2] + c * across.z + s * up.z]);
    }
    for (let i = 0; i < sides; i++) {
      const k = (i + 1) % sides;
      if (j) g.quad(...last[i]!, ...last[k]!, ...ring[k]!, ...ring[i]!, UV, color);
      if (closed && (j === 0 || j === line.length - 1)) {
        const end = j ? 1 : -1;
        tri(g, centre, ring[i]!, ring[k]!, [end * v.x, end * v.y, end * v.z], color);
      }
    }
    last = ring;
  }
}

/** The unit faces +Z in its own frame. Its front faces north on the fire road. */
function generator(): THREE.BufferGeometry {
  const g = new GeoBuilder(true, true);
  const { width, depth } = GENERATOR;
  // Concrete sleeper, fork pockets in the steel skid, cage and recessed engine doors.
  block(g, 0, 0, 0, width, 0.37, depth, [0.22, 0.2, 0.16], false);
  block(g, 0, 0.235, 0, 2.36, 0.11, 1.18, STEEL);
  block(g, 0, 0.82, -0.115, 2.18, 1.08, 0.88, RED);
  block(g, 0, 1.38, 0, 2.39, 0.11, 1.24, RED);
  lid(g, 0, 1.437, 0, 2.38, 1.23, [0.88, 0.074, 0.033]);
  // Pressed ribs and the raised vent across the top of the enclosure.
  for (const z of [-0.52, 0.52]) block(g, 0, 1.453, z, 1.98, 0.034, 0.042, RED, false);
  block(g, 0.325, 1.443, -0.042, 0.586, 0.016, 0.684, DARK, false);
  for (let i = 0; i < 7; i++) block(g, 0.325, 1.465, -0.359 + i * 0.1, 0.61, 0.046, 0.067, RED, false);
  block(g, 0, 1.31, 0.47, 2.27, 0.05, 0.27, DARK);
  g.seed = 0.18;
  for (const d of [-1, 1]) {
    block(g, d * 0.63, 0.236, 0.599, 0.35, 0.067, 0.012, DARK);
    for (const a of [-1, 1]) {
      block(g, d * 1.145, 0.85, a * 0.533, 0.096, 1.18, 0.12, STEEL);
      block(g, d * 1.145, 0.49, a * 0.533, 0.099, 0.23, 0.124, YELLOW);
    }
    // Radiator grilles visible on the approach along the road.
    block(g, d * 1.098, 0.855, -0.09, 0.024, 0.68, 0.76, DARK);
    for (let j = 0; j < 9; j++) block(g, d * 1.132, 0.565 + 0.072 * j, -0.09, 0.06, 0.038, 0.72, j === 0 ? STEEL : RED);
    block(g, d * 0.85, 1.485, 0, 0.089, 0.11, 0.17, STEEL);
    tube(g, [[d * 0.85, 1.55, -0.13], [d * 0.85, 1.55, 0.13]], 0.049, DARK, 8, true);
  }
  prism(g, -0.48, -0.15, 0.14, 0.14, 1.435, 1.485, 12, DARK);
  prism(g, -0.48, -0.15, 0.125, 0.13, 1.485, 1.52, 12, CHROME);
  // Identification and rear access panel.
  plate(g, 1.07, -1.07, 0.32, 1.32, -0.56, PAINT, [0.83, 0.08, 0.04]);
  plate(g, 0.53, -0.53, 0.92, 1.06, -0.57, ID);
  for (const d of [-1, 1]) block(g, d * 0.89, 0.76, -0.572, 0.12, 0.32, 0.032, DARK);
  // Drop panel, drip cap, hinges and grille.
  g.seed = 2.46;
  block(g, -0.53, 0.8, 0.375, 1.07, 0.97, 0.09, DARK);
  plate(g, -1.034, -0.026, 0.521, 1.255, 0.428, DOOR);
  for (let j = 0; j < 3; j++) block(g, -0.53, 0.359 + j * 0.058, 0.444, 0.98, 0.025, 0.055, RED);
  for (const y of [0.61, 1.12]) block(g, -1.023, y, 0.441, 0.055, 0.128, 0.04, CHROME);
  block(g, -0.091, 0.86, 0.448, 0.044, 0.145, 0.042, STEEL);
  // Cutoff cabinet and the pair of jewel lights beside the switch.
  g.seed = 2.66;
  block(g, ARM.x, 0.885, 0.353, 0.921, 0.809, 0.063, STEEL);
  plate(g, 0.132, 1.008, 0.503, 1.269, 0.386, SWITCH);
  plate(g, 0.162, 0.978, 0.326, 0.441, 0.344, ID);
  for (const x of [0.151, 0.99]) for (const y of [0.526, 1.247]) {
    tube(g, [[x, y, 0.385], [x, y, 0.404]], 0.014, DARK, 6, true);
  }
  for (const [y, signal] of [[0.924, RUN], [0.649, AMBER]] as const) {
    g.seed = 0.11;
    tube(g, [[0.835, y, 0.378], [0.835, y, 0.426]], 0.066, DARK, 12, true);
    g.seed = signal;
    tube(g, [[0.835, y, 0.426], [0.835, y, 0.447]], 0.051, signal === RUN ? [0.044, 0.88, 0.4] : [1, 0.32, 0.012], 12, true);
  }
  g.seed = 0.32;
  tube(g, [[0.437, ARM.y, ARM.z], [0.703, ARM.y, ARM.z]], 0.041, STEEL, 8, true);
  block(g, 0.57, 1.303, 0.603, 0.83, 0.089, 0.08, DARK);
  g.seed = RUN;
  block(g, 0.57, 1.304, 0.646, 0.55, 0.042, 0.012, [0.037, 0.91, 0.58]);
  g.seed = AMBER;
  for (const x of [0.219, 0.921]) block(g, x, 1.304, 0.646, 0.116, 0.042, 0.012, [0.94, 0.32, 0.034]);
  return finish(g).rotateY(Math.PI);
}

function handle(): THREE.BufferGeometry {
  const g = new GeoBuilder(true, true);
  g.seed = 0.29;
  for (const d of [-1, 1]) block(g, d * 0.084, 0, -0.095, 0.041, 0.04, 0.19, STEEL);
  g.seed = 2.94;
  tube(g, [[-0.157, 0, -0.181], [0.157, 0, -0.181]], 0.048, YELLOW, 10, true);
  return finish(g);
}

/** Sectional galvanised mast on a concrete plinth. The orange supply goes into the box on its east side. */
function mast(): THREE.BufferGeometry {
  const g = new GeoBuilder(true, true);
  g.seed = 0.055;
  block(g, 0, 0, 0, 0.716, 0.61, 0.716, [0.28, 0.28, 0.24], false);
  block(g, 0, 0.34, 0, 0.58, 0.072, 0.58, STEEL);
  for (const x of [-0.22, 0.22]) for (const z of [-0.22, 0.22]) prism(g, x, z, 0.036, 0.038, 0.37, 0.416, 6, CHROME);
  prism(g, 0, 0, 0.175, 0.12, 0.376, 2.08, 10, STEEL);
  prism(g, 0, 0, 0.094, 0.067, 2.08, MAST.height - 0.42, 10, CHROME);
  for (const [y, r] of [[0.42, 0.196], [1.98, 0.143], [3.34, 0.102], [4.12, 0.092]] as const) prism(g, 0, 0, r, r, y, y + 0.1, 10, DARK);
  block(g, 0.231, 0.88, -0.025, 0.237, 0.71, 0.372, STEEL);
  block(g, 0.231, 1.238, -0.025, 0.255, 0.049, 0.406, DARK);
  block(g, 0.232, 0.87, -0.216, 0.18, 0.11, 0.025, YELLOW);
  prism(g, 0, 0, 0.17, 0.15, MAST.height - 0.54, MAST.height - 0.38, 12, STEEL);
  g.seed = 0.43;
  for (const y of [1.47, 1.65]) prism(g, 0, 0, 0.15, 0.148, y, y + 0.09, 10, YELLOW, false);
  return finish(g);
}

/** The centre of the glass is the origin of the mission cone. Local +Z points straight down its axis. */
function floodHead(): THREE.BufferGeometry {
  const g = new GeoBuilder(true, true);
  g.seed = 0.09;
  block(g, 0, 0, -0.17, 0.55, 0.395, 0.271, STEEL);
  for (let i = -4; i <= 4; i++) block(g, i * 0.055, 0, -0.335, 0.026, 0.337, 0.08, DARK);
  block(g, 0, 0, -0.041, 0.591, 0.426, 0.08, DARK);
  block(g, 0, 0.219, -0.035, 0.627, 0.04, 0.267, YELLOW);
  block(g, 0, -0.217, -0.017, 0.624, 0.036, 0.142, STEEL);
  for (const s of [-1, 1]) {
    block(g, s * 0.301, 0, -0.016, 0.022, 0.40, 0.141, STEEL);
    tube(g, [[s * 0.266, 0, -0.156], [s * 0.36, 0, -0.156]], 0.066, YELLOW, 8, true);
    tube(g, [[s * 0.32, 0, -0.156], [s * 0.31, -0.319, 0.19]], 0.048, STEEL, 6);
  }
  tube(g, [[-0.32, -0.319, 0.19], [0.32, -0.319, 0.19]], 0.052, STEEL, 6, true);
  g.seed = LAMP;
  for (const y of [-0.086, 0.086]) for (let i = -2; i <= 2; i++) block(g, i * 0.104, y, 0.003, 0.09, 0.147, 0.014, [0.54, 0.47, 0.356]);
  return finish(g);
}

/** Keep the cord on the visual mesh, with enough slack to round the top of the cut. */
function supply(g: GeoBuilder, ground: Surface): void {
  const { x, z } = GENERATOR;
  const y = ground(x, z);
  const cord: V[] = [[x - 1.17, y + 0.57, z + 0.14], [x - 1.53, y + 0.55, z + 0.14], [x - 1.69, y + 0.42, z + 0.14]];
  const lay = (x: number, z: number, onPad: boolean) => cord.push([x, ground(x, z) + (onPad ? 0.068 : 0.036), z]);
  cord.push([x - 1.756, y + 0.21, z + 0.129]);
  lay(x - 1.82, z + 0.118, true);
  lay(x - 1.98, z + 0.072, true);
  lay(x - 2.33, z - 0.084, true);
  lay(x - 2.72, z - 0.114, true);
  lay(x - 3.21, z + 0.048, true);
  lay(x - 3.53, z + 0.251, true);
  for (let i = 0; i < 21; i++) {
    const z = 40.5 + 0.535 * i;
    lay(serviceTrack(z) - 0.67 + 0.091 * Math.sin(i * 0.93), z, true);
  }
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    lay(-1475.46 - 8.02 * t, 51.65 + 1.99 * t + 0.16 * Math.sin(10 * t), false);
  }
  const base = ground(MAST.x, MAST.z);
  cord.push([MAST.x + 0.38, base + 0.27, MAST.z - 0.442], [MAST.x + 0.26, base + 0.58, MAST.z - 0.343], [MAST.x + 0.26, base + 0.624, MAST.z - 0.188]);
  g.seed = 0.146;
  tube(g, cord, 0.035, ORANGE);
  g.seed = 0.14;
  tube(g, [[x - 1.09, y + 0.57, z + 0.14], [x - 1.34, y + 0.57, z + 0.14]], 0.073, DARK, 8, true);
  for (let i = 7; i < cord.length - 2; i += 5) {
    const a = cord[i]!, b = cord[i + 1]!;
    tube(g, [a, [a[0] * 0.69 + b[0] * 0.31, a[1] * 0.69 + b[1] * 0.31, a[2] * 0.69 + b[2] * 0.31]], 0.046, DARK, 8, true);
  }
}

/** The gravel spreads out into a service pad by the fire road, then narrows to the width of the timber treads.
 * Rows meet every change of slope in the 2 m cut. Bury the rough edges of the track in the grass. */
function track(g: GeoBuilder, ground: Surface): void {
  const rng = new Rng(47924);
  const strip = (z: number, n: number) => {
    const x = serviceTrack(z);
    // Trail off into the shoulder grasses over the last few metres.
    const w = rng.range(0.8, 1.03) * (1 - Math.max(0, z - 72.5) * 0.19);
    const left = z < 37.5 ? -1467.1 - (z - 35.5) * 1.33 : x - w;
    const right = z < 37.5 ? -1464.95 + (z - 35.5) * 0.39
      : z < 41 ? -1464.21 + rng.range(-0.13, 0.13)
        : z < 42.5 ? -1464.3 - (z - 41) * 3.62 : x + w;
    const sunk = z === 35.5 || z === 77;
    const points: V[] = [];
    for (let i = -1; i <= n + 1; i++) {
      const x = i < 0 ? left - 0.23 : i > n ? right + 0.23 : left + (right - left) * i / n;
      points.push([x, ground(x, z) + (!sunk && i >= 0 && i <= n ? 0.031 : -0.026), z]);
    }
    return points;
  };
  // More vertices on the pad for a baked contact shadow around the concrete skid.
  let back = strip(35.5, 6);
  const [a, b, c, d] = GRIT;
  g.seed = 0.048;
  for (let z = 36; z <= 77; z += 0.5) {
    const n = z <= 42.5 ? 6 : 1;
    if (n === 1 && back.length > 4) back.splice(2, 5);
    const front = strip(z, n);
    const u = (i: number) => i < 0 ? a : i > n ? c : a + 0.025 + (c - a - 0.05) * i / n;
    const v = (z: number) => b + Math.abs(z * 2 % 10 - 5) * (d - b) / 5;
    for (let i = 0; i < n + 2; i++) {
      const l = u(i - 1), r = u(i), v0 = v(z - 0.5), v1 = v(z);
      g.quad(...front[i]!, ...front[i + 1]!, ...back[i + 1]!, ...back[i]!, [l, v1, r, v1, r, v0, l, v0], WHITE);
    }
    back = front;
  }
  // Railroad sleepers let into the rocky descent with the tips of the holding pins just proud of the timber.
  for (let z = 53.5; z <= 66; z += 0.5) {
    const x = serviceTrack(z), y = ground(x, z) + 0.048;
    const tint: RGB = [0.24, 0.128, 0.073];
    const width = rng.range(1.26, 1.475);
    block(g, x, y - 0.126, z, width, 0.252, 0.143, scaleRgb(tint, rng.range(0.67, 1.12)), false);
    lid(g, x, y + 0.001, z, width, 0.143, [0.316, 0.194, 0.109]);
    for (const side of [-1, 1]) block(g, x + side * 0.523, y, z, 0.055, 0.025, 0.05, STEEL, false);
  }
  // Alternating reflector pegs, paired at the lip and foot of the cut. No rail across the route.
  for (const z of [41.5, 45, 48.5, 52.5, 55, 57, 59.5, 62, 64.5, 66.5, 70]) {
    for (const side of [-1, 1]) {
      if (z !== 52.5 && z !== 66.5 && side !== (Math.floor(z) % 2 ? 1 : -1)) continue;
      const x = serviceTrack(z) + 1.05 * side, y = ground(x, z);
      g.seed = 0.039;
      block(g, x, y + 0.11, z, 0.108, 0.57, 0.11, [0.17, 0.115, 0.072], false);
      g.seed = 0.62;
      block(g, x, y + 0.368, z, 0.117, 0.083, 0.118, CREAM, false);
      g.seed = 1.08;
      block(g, x, y + 0.455, z, 0.121, 0.101, 0.122, ORANGE, false);
    }
  }
}

/** Solid pieces use 0/1 UVs, mapped to the white strip. Painted pieces always start inside their tile. */
function finish(g: GeoBuilder): THREE.BufferGeometry {
  const mesh = g.build();
  const uv = mesh.getAttribute('uv');
  const pos = mesh.getAttribute('position'), col = mesh.getAttribute('color');
  for (let i = 0; i < uv.count; i++) {
    if (uv.getY(i) === 0 || uv.getY(i) === 1) uv.setXY(i, 0.25, 0.545);
    else if (uv.getX(i) > 0.5 && uv.getY(i) < 0.5) {
      const dx = Math.max(0, Math.abs(pos.getX(i) - GENERATOR.x) - GENERATOR.width * 0.5);
      const dz = Math.max(0, Math.abs(pos.getZ(i) - GENERATOR.z) - GENERATOR.depth * 0.5);
      const shade = Math.min(1, 0.25 + Math.hypot(dx, dz) * 1.34);
      const verge = Math.max(0, pos.getZ(i) - 69) / 8;
      col.setXYZ(i, shade - verge * 0.62, shade - verge * 0.42, shade - verge * 0.68);
    }
  }
  return mesh;
}

/** Positive seeds bake local spill and reflector paint into the parts. Values above 2 switch off with the panel.
 * Negative seeds select one of three sets of electric lights, so the two telltales and the lamp
 * switch independently without a scene light or more draws. */
function watchMaterial(map: THREE.Texture, light: THREE.Vector4): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    name: 'pass-maintenance', map, alphaTest: 0.43, vertexColors: true, metalness: 0.17, roughness: 0.63,
    // At the far cell switch a depth-buffer unit exceeds the thickness of the gravel bed.
    polygonOffset: true, polygonOffsetUnits: -1,
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uWorkLight = { value: light };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSeed; varying float vWorkGlow; uniform vec4 uWorkLight;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        float panel = ( uWorkLight.y + uWorkLight.z ) > 0.0 ? 1.0 : 0.14;
        float spill = aSeed > 2.0 ? ( aSeed - 2.0 ) * panel : aSeed;
        vWorkGlow = aSeed >= 0.0 ? spill * uWorkLight.x : aSeed < -2.5 ? uWorkLight.w : aSeed < -1.5 ? uWorkLight.z : uWorkLight.y;
        if ( aSeed < 0.0 && vWorkGlow == 0.0 ) vColor.rgb *= 0.19;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWorkGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vWorkGlow;');
  };
  mat.customProgramCacheKey = () => 'gta7-pass-maintenance';
  return mat;
}

export function buildPassWatch(view: CountryView): (night: number, time: number, sim: ViewState | null, cam: Camera) => void {
  const ground = cutSurface(view.world.layout.country);
  const base = ground(GENERATOR.x, GENERATOR.z), at = ground(MAST.x, MAST.z);
  const map = watchSheet(), light = new THREE.Vector4(0, 4, 0, 0);
  view.city.kitTextures.push(map);
  const mat = watchMaterial(map, light);
  const g = new GeoBuilder(true, true);
  track(g, ground);
  supply(g, ground);
  const rig = mergeGeometries([generator().translate(GENERATOR.x, base, GENERATOR.z), mast().translate(MAST.x, at, MAST.z), finish(g)])!;
  view.add(rig, mat, { shadow: true, name: 'pass-generator', split: false });
  const lever = new THREE.Mesh(handle(), mat);
  lever.name = 'pass-switch';
  lever.position.set(GENERATOR.x - ARM.x, base + ARM.y, GENERATOR.z - ARM.z);
  const head = new THREE.Mesh(floodHead(), mat);
  head.name = 'pass-lamp';
  head.position.set(MAST.x, at + MAST.height, MAST.z);
  head.rotation.order = 'YXZ';
  head.rotation.x = 0.55;
  view.moving.add(lever, head);
  let lowered = 0, last = 0;
  return (night, time, sim, cam) => {
    const near = Math.abs(cam.x - MAST.x) < 1000 && Math.abs(cam.z - MAST.z) < 1000;
    head.visible = near;
    lever.visible = near && Math.abs(cam.x - GENERATOR.x) < 150 && Math.abs(cam.z - GENERATOR.z) < 150;
    if (!near) return;
    const m = sim?.missions.active;
    const lamp = m?.lamp;
    const on = lamp && lamp.x === MAST.x && lamp.z === MAST.z;
    const down = m && rescueOf(m)?.state === 'dark';
    light.set(night, on || down ? 0 : 4, on ? 5 : 0, on ? 12 : 0);
    // Let the head park where it stopped. Hold the handle down through the rescue until the job resets.
    if (on) {
      const dx = lamp.atX - lamp.x, dz = lamp.atZ - lamp.z;
      head.rotation.y = Math.atan2(dx, dz);
      head.rotation.x = Math.atan2(lamp.y - lamp.atY!, Math.hypot(dx, dz));
    } else if (!m) head.rotation.set(0.55, 0, 0);
    const step = Math.max(0, time - last) * 4;
    last = time;
    lowered = down ? Math.min(1, lowered + step) : 0;
    lever.rotation.x = (1 - 2 * lowered) * THROW;
  };
}
