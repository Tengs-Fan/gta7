// A dismantled back-country distillery. Work in metres relative to the
// middle of the dry shelf, with the boiler, switch and payroll tin pickable
// at the same survey points as their collisions.
import * as THREE from 'three';
import { smoothstep, TAU } from '../../core/math';
import { Rng } from '../../core/rng';
import { stillhouse } from '../../sim/stillhouse';
import type { ViewState } from '../../sim/viewState';
import { LANTERNS, STILL } from '../../world/country/stillhouse';
import { prism } from '../city/rooftops';
import { tube } from '../city/parks';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { canvas, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { boxC, type V } from './parts';

const BRASS: RGB = [0.75, 0.43, 0.107],
  COPPER: RGB = [0.68, 0.22, 0.073];
const OXIDE: RGB = [0.056, 0.195, 0.166],
  IRON: RGB = [0.055, 0.063, 0.066];
const WALNUT: RGB = [0.19, 0.073, 0.026],
  OAK: RGB = [0.32, 0.142, 0.054];
const RED: RGB = [0.69, 0.032, 0.013],
  GLASS: RGB = [0.036, 0.125, 0.082];
const CREAM: RGB = [0.96, 0.83, 0.57],
  HOT: RGB = [1, 0.55, 0.134];

const WOOD = 0,
  METAL = 1,
  HAMMERED = 2,
  PRINT = 3,
  PILOT = 4,
  FESTOON = 5;
const origin = new THREE.Vector3(-2430, STILL.plinth, -86);
const local = (p: { x: number; z: number }) => [p.x - origin.x, p.z - origin.z] as const;

function labels(): THREE.CanvasTexture {
  const [c, b] = canvas(1024, 512);
  const rng = new Rng(1134);
  b.textBaseline = 'middle';
  b.textAlign = 'center';
  const line = (x: number, y: number, w: number, h: number, color: string) => {
    b.fillStyle = color;
    b.fillRect(x, y, w, h);
  };
  const text = (word: string, x: number, y: number, h: number, w: number, color: string) => {
    b.font = h + 'px Anton, Impact, sans-serif';
    b.fillStyle = color;
    b.fillText(word, x, y, w);
  };
  const gold = '#e2b360',
    cream = '#fff3c2',
    green = '#153d38',
    brown = '#341608';
  line(0, 0, 1024, 512, '#ad7041');
  line(0, 0, 1024, 256, '#77301c');
  line(6, 5, 1012, 246, gold);
  line(13, 11, 998, 234, green);
  b.lineWidth = 3;
  b.strokeStyle = gold;
  b.strokeRect(22, 20, 980, 216);
  for (const x of [48, 976])
    for (const y of [46, 210]) {
      b.beginPath();
      b.arc(x, y, 8, 0, TAU);
      b.fillStyle = gold;
      b.fill();
    }
  text('C R O W N   •   R A N G E', 512, 49, 29, 440, gold);
  for (const x of [112, 700]) for (const y of [46, 53]) line(x, y, 212, 2, gold);
  text('OPAL MOUNTAIN RYE', 512, 126, 116, 859, '#441a12');
  text('OPAL MOUNTAIN RYE', 509, 121, 116, 859, cream);
  text('C O L D   S P R I N G    /    B O N D E D    N °   7', 512, 210, 25, 690, gold);
  for (let i = 0; i < 12; i++) {
    const x = (256 * i) / 12;
    line(x, 256, 256 / 12, 256, i % 2 ? '#af7144' : '#bb8152');
    line(x, 256, 1.8, 256, '#653e25');
  }
  b.lineWidth = 5;
  b.strokeStyle = brown;
  b.beginPath();
  b.arc(128, 384, 102, 0, TAU);
  b.stroke();
  text('OPAL', 128, 350, 47, 151, brown);
  text('N° 7', 128, 408, 55, 134, brown);
  text('CROWN RANGE', 128, 450, 15, 132, brown);
  // A cracked Bourdon pressure gauge and a pair of stamped enamel plates.
  line(256, 256, 256, 256, '#171d1d');
  b.fillStyle = cream;
  b.beginPath();
  b.arc(384, 384, 120, 0, TAU);
  b.fill();
  for (let i = 0; i <= 60; i++) {
    const a = i * 0.079 - 2.37,
      r = i % 5 ? 102 : 87;
    b.lineWidth = i % 5 ? 2 : 4;
    b.strokeStyle = i > 48 ? '#b62315' : '#291815';
    b.beginPath();
    b.moveTo(384 + r * Math.sin(a), 384 - r * Math.cos(a));
    b.lineTo(384 + 110 * Math.sin(a), 384 - 110 * Math.cos(a));
    b.stroke();
  }
  text('PSI', 384, 422, 28, 110, brown);
  b.strokeStyle = '#941b0b';
  b.lineWidth = 6;
  b.beginPath();
  b.moveTo(398, 379);
  b.lineTo(292, 414);
  b.stroke();
  line(512, 256, 512, 128, '#bb3121');
  line(512, 384, 512, 128, '#172924');
  text('TURN TO START', 768, 320, 96, 462, cream);
  text('PAY OFFICE', 768, 448, 96, 470, gold);
  for (let i = 0; i < 7400; i++) line(rng.range(0, 1024), rng.range(0, 512), rng.range(1, 9), 1.4, i % 3 ? '#3f210e27' : '#ffe0b128');
  return toTexture(c, true, false);
}

function faceplate(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, u: number, v: number, a: number, b: number): void {
  const last = g.seed;
  g.seed = PRINT;
  g.quad(
    x - w / 2,
    y - h / 2,
    z,
    x + w / 2,
    y - h / 2,
    z,
    x + w / 2,
    y + h / 2,
    z,
    x - w / 2,
    y + h / 2,
    z,
    [u, v, a, v, a, b, u, b],
    [1, 1, 1],
  );
  g.seed = last;
}

const bar = (g: GeoBuilder, p: V, q: V, r: number, c: RGB, sides = 8) => tube(g, p, q, r, r, sides, c);
const board = (g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, d: number, c: RGB) =>
  boxC(g, x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, c, true);

function boiler(g: GeoBuilder): void {
  const [x, z] = local(STILL.boiler),
    [u, v] = local(STILL.tub);
  const collar = (y: number, r: number, b: number, h: number, c: RGB) => prism(g, x, z, r, b, y, y + h, 32, c);
  g.seed = METAL;
  collar(0, 1.4, 1.37, 0.17, IRON);
  collar(0.16, 1.33, 1.32, 0.61, OXIDE);
  // Staggered courses around the firebox, with a hinged iron door.
  for (let j = 0; j < 3; j++)
    for (let k = 0; k < 20; k++) {
      const a = ((k + j * 0.5) * TAU) / 20,
        b = a + TAU / 20 - 0.008;
      const y = 0.17 + 0.2 * j;
      const p = (t: number, h: number): V => [x + 1.36 * Math.sin(t), h, z + 1.36 * Math.cos(t)];
      g.quad(
        ...p(a, y),
        ...p(b, y),
        ...p(b, y + 0.189),
        ...p(a, y + 0.189),
        [0, 0, 1, 0, 1, 1, 0, 1],
        scaleRgb([0.36, 0.099, 0.055], 0.64 + 0.15 * ((j * 5 + k) % 4)),
      );
    }
  board(g, x, 0.45, z + 1.33, 0.85, 0.51, 0.1, IRON);
  board(g, x, 0.46, z + 1.39, 0.62, 0.32, 0.05, [0.014, 0.011, 0.009]);
  for (let i = -4; i <= 4; i++) board(g, x + i * 0.065, 0.46, z + 1.43, 0.023, 0.3, 0.04, BRASS);
  g.seed = HAMMERED;
  // Hand-beaten onion dome, tall neck, then the lyne arm over to the cooler.
  for (const [y, r, h, b] of [
    [0.76, 1.25, 0.82, 1.28],
    [0.82, 1.28, 1.96, 1.28],
    [1.96, 1.28, 2.12, 1.26],
    [2.12, 1.26, 2.29, 1.17],
    [2.29, 1.17, 2.47, 0.96],
    [2.47, 0.96, 2.62, 0.64],
    [2.62, 0.64, 2.72, 0.43],
    [2.72, 0.43, 2.83, 0.35],
    [2.83, 0.35, 3.38, 0.3],
    [3.38, 0.3, 3.65, 0.43],
    [3.65, 0.43, 3.86, 0.39],
    [3.86, 0.39, 4.02, 0.19],
  ] as const)
    collar(y, r, b, h - y, COPPER);
  for (const [y, r] of [
    [0.74, 1.38],
    [0.92, 1.306],
    [1.84, 1.31],
    [1.99, 1.33],
    [2.82, 0.39],
    [3.36, 0.34],
  ] as const) {
    collar(y, r, r, 0.057, BRASS);
    if (r > 1)
      for (let i = 0; i < 26; i++) {
        const a = (TAU * i) / 26;
        prism(g, x + r * Math.sin(a), z + r * Math.cos(a), 0.033, 0.03, y + 0.002, y + 0.053, 6, IRON);
      }
  }
  const joints: V[] = [
    [x, 3.95, z],
    [x, 4.25, z],
    [x + 0.21, 4.52, z],
    [x + 0.48, 4.56, z],
    [u - 0.27, 4.11, v],
    [u, 3.84, v],
    [u, 2.52, v],
  ];
  for (let i = 1; i < joints.length; i++) bar(g, joints[i - 1]!, joints[i]!, 0.154, COPPER, 16);
  for (let i = 0; i < 3; i++) prism(g, u, v, 0.18, 0.18, 2.53 + i * 0.41, 2.61 + i * 0.41, 16, BRASS);
  // The spring-water tub and its spiral.
  g.seed = WOOD;
  prism(g, u, v, 0.69, 0.78, 0, 1.84, 24, OAK);
  g.seed = METAL;
  for (const h of [0.16, 0.85, 1.63]) prism(g, u, v, 0.72 + h * 0.05, 0.72 + h * 0.05, h, h + 0.085, 24, IRON);
  prism(g, u, v, 0.79, 0.79, 1.8, 1.86, 24, BRASS);
  prism(g, u, v, 0.72, 0.72, 1.855, 1.866, 24, OXIDE);
  const coil = (i: number): V => [u + Math.sin(i * 0.39) * 0.43, 1.866 + 0.011 * i, v + Math.cos(i * 0.39) * 0.43];
  for (let i = 0; i < 61; i++) bar(g, coil(i), coil(i + 1), 0.055, COPPER);
  bar(g, coil(61), [u, 2.58, v], 0.059, BRASS);
  // A pressure gauge on the front of the boiler.
  board(g, x, 1.56, z + 1.285, 0.47, 0.47, 0.078, BRASS);
  faceplate(g, x, 1.56, z + 1.33, 0.425, 0.425, 0.25, 0, 0.5, 0.5);
}

function casks(g: GeoBuilder): void {
  g.seed = WOOD;
  for (const z of [-3.83, -2.69]) board(g, 3.88, 0.13, z, 5.22, 0.26, 0.24, WALNUT);
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 5 - j; i++) {
      const x = 1.85 + (i + 0.5 * j) * 1.01,
        y = 0.73 + j * 0.878;
      const wood = scaleRgb(OAK, 0.65 + ((i + j * 2) % 4) * 0.15);
      g.seed = WOOD;
      tube(g, [x, y, -4.01], [x, y, -3.27], 0.42, 0.49, 20, wood);
      tube(g, [x, y, -3.27], [x, y, -2.63], 0.49, 0.426, 20, wood);
      // Stamped heads are disks. Map their circular end grain to the stave print.
      g.seed = PRINT;
      for (let k = 0; k < 20; k++) {
        const a = (k * TAU) / 20,
          b = a + TAU / 20;
        const head = (t: number): V => [x + 0.43 * Math.cos(t), y + 0.43 * Math.sin(t), -2.639];
        g.tri(
          x,
          y,
          -2.639,
          ...head(a),
          ...head(b),
          [0.125, 0.25, 0.125 + 0.125 * Math.cos(a), 0.25 + 0.25 * Math.sin(a), 0.125 + 0.125 * Math.cos(b), 0.25 + 0.25 * Math.sin(b)],
          [1, 1, 1],
        );
      }
      g.seed = METAL;
      for (const [z, r] of [
        [-3.92, 0.444],
        [-3.58, 0.476],
        [-3.1, 0.5],
        [-2.78, 0.46],
        [-2.66, 0.441],
      ] as const) {
        bar(g, [x, y, z], [x, y, z + 0.068], r, IRON, 20);
      }
    }
  g.seed = WOOD;
  for (const x of [1.46, 6.28]) board(g, x, 2.07, -3.92, 0.16, 4.14, 0.21, WALNUT);
  board(g, 3.87, 3.48, -3.82, 5.82, 1.43, 0.19, WALNUT);
  faceplate(g, 3.87, 3.48, -3.716, 5.58, 1.39, 0, 0.5, 1, 1);
  g.seed = METAL;
  for (const x of [1.48, 3.87, 6.27]) {
    bar(g, [x, 4.19, -3.88], [x, 4.31, -3.03], 0.031, IRON);
    prism(g, x, -3.03, 0.23, 0.049, 4.14, 4.33, 10, OXIDE);
    g.seed = FESTOON;
    prism(g, x, -3.03, 0.054, 0.082, 4.058, 4.15, 8, HOT);
    g.seed = METAL;
  }
}

function bottle(g: GeoBuilder, x: number, y: number, z: number, c: RGB): void {
  g.seed = HAMMERED;
  prism(g, x, z, 0.062, 0.059, y, y + 0.208, 10, c);
  prism(g, x, z, 0.061, 0.024, y + 0.204, y + 0.256, 10, c);
  prism(g, x, z, 0.024, 0.023, y + 0.255, y + 0.33, 10, c);
  prism(g, x, z, 0.027, 0.026, y + 0.33, y + 0.35, 10, OAK);
  prism(g, x, z, 0.063, 0.062, y + 0.028, y + 0.16, 10, CREAM);
  prism(g, x, z, 0.064, 0.063, y + 0.047, y + 0.071, 10, RED);
}

function fittings(g: GeoBuilder): void {
  const [x, z] = local(STILL.valve);
  g.seed = METAL;
  board(g, x, 0.655, z - 0.52, 1.61, 1.29, 1.015, OXIDE);
  board(g, x, 0.1, z - 0.54, 1.76, 0.18, 1.13, IRON);
  board(g, x, 1.31, z - 0.52, 1.7, 0.1, 1.07, IRON);
  board(g, x, 0.815, z - 0.013, 1.12, 0.764, 0.09, IRON);
  for (let j = 0; j < 6; j++) board(g, x - 0.645, 0.59 + j * 0.086, z, 0.18, 0.039, 0.052, BRASS);
  bar(g, [x, 0.822, z - 0.04], [x, 0.822, z + 0.148], 0.077, BRASS);
  faceplate(g, x, 0.278, z - 0.001, 0.85, 0.21, 0.5, 0.25, 1, 0.5);
  for (const h of [0.49, 0.86]) bar(g, [x + 0.42, h, z - 0.5], [x + 2.7, h, -1.86], 0.081, BRASS);
  // A wire runs back over the rock, then down to the solenoid behind the till.
  const [u, v] = local(STILL.till);
  const wire: V[] = [
    [x, 1.21, z - 0.75],
    [x, 3.14, z - 0.75],
    [-0.8, 4, -0.5],
    [u, 2.87, v - 0.56],
    [u, 1.21, v - 0.56],
  ];
  for (let j = 1; j < wire.length; j++) bar(g, wire[j - 1]!, wire[j]!, 0.018, IRON);
  // Bench, drawer, hinged brass latch, ledger, a crate of unlabelled returns.
  g.seed = WOOD;
  for (const a of [u - 1.42, u + 1.686]) for (const b of [v - 0.66, v + 0.014]) board(g, a, 0.55, b, 0.15, 1.14, 0.151, WALNUT);
  for (const b of [v - 0.66, v + 0.037]) board(g, u + 0.12, 0.844, b, 3.34, 0.224, 0.12, WALNUT);
  for (let i = 0; i < 5; i++) board(g, u + 0.12, 0.989, v - 0.71 + 0.19 * i, 3.476, 0.125, 0.184, scaleRgb(OAK, 0.73 + i * 0.07));
  board(g, u - 1.033, 1.079, v - 0.241, 0.622, 0.05, 0.403, IRON);
  board(g, u - 1.037, 1.115, v - 0.24, 0.614, 0.028, 0.389, CREAM);
  for (let i = 0; i < 7; i++) board(g, u - 1.189, 1.13, v - 0.344 + 0.04 * i, 0.188, 0.002, 0.006, WALNUT);
  g.seed = METAL;
  board(g, u, 1.069, v - 0.227, 0.991, 0.058, 0.566, IRON);
  for (const a of [-1, 1]) {
    board(g, u + 0.463 * a, 1.233, v - 0.227, 0.049, 0.301, 0.556, OXIDE);
    board(g, u, 1.233, v - 0.227 + a * 0.255, 0.937, 0.303, 0.05, OXIDE);
    board(g, u + 0.392 * a, 1.221, v + 0.056, 0.065, 0.293, 0.018, BRASS);
  }
  faceplate(g, u, 1.219, v + 0.058, 0.63, 0.156, 0.5, 0, 1, 0.25);
  board(g, u - 0.142, 1.19, v - 0.164, 0.377, 0.017, 0.235, CREAM);
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 4; i++) bottle(g, u + 0.84 + 0.17 * i, 1.052, v - 0.249 - j * 0.186, (i + j) % 3 ? GLASS : WALNUT);
  g.seed = WOOD;
  for (let i = 0; i < 3; i++) {
    const y = 1.078 + i * 0.06;
    board(g, u + 1.09, y, v - 0.136, 0.74, 0.042, 0.025, WALNUT);
    board(g, u + 1.09, y, v - 0.55, 0.74, 0.042, 0.025, WALNUT);
    for (const a of [-1, 1]) board(g, u + 1.09 + a * 0.376, y, v - 0.344, 0.034, 0.048, 0.446, OAK);
  }
  board(g, u + 1.09, 1.06, v - 0.344, 0.78, 0.032, 0.44, WALNUT);
}

function wheel(): THREE.BufferGeometry {
  const g = new GeoBuilder(true, true);
  g.seed = METAL;
  const rim = (a: number): V => [0.307 * Math.cos(a), 0.307 * Math.sin(a), 0];
  for (let i = 0; i < 32; i++) {
    bar(g, rim((i * TAU) / 32), rim(((i + 1) * TAU) / 32), 0.039, RED);
    if (i % 8 === 0) bar(g, [0, 0, 0], rim((i * TAU) / 32), 0.025, RED);
  }
  bar(g, [0, 0, -0.051], [0, 0, 0.056], 0.071, BRASS, 12);
  board(g, 0, 0, 0.056, 0.085, 0.088, 0.041, IRON);
  bar(g, [0.302, 0, 0], [0.302, 0, 0.121], 0.032, BRASS);
  board(g, 0.302, 0, 0.12, 0.064, 0.057, 0.066, OAK);
  return g.build();
}

function lid(): THREE.BufferGeometry {
  const g = new GeoBuilder(true, true);
  g.seed = METAL;
  board(g, 0, 0.042, 0.28, 1.012, 0.098, 0.59, OXIDE);
  for (const x of [-0.392, 0.392]) board(g, x, 0.052, 0.28, 0.065, 0.108, 0.605, BRASS);
  board(g, 0, 0, 0.58, 0.16, 0.14, 0.03, BRASS);
  board(g, 0, -0.009, 0.603, 0.087, 0.075, 0.02, IRON);
  return g.build();
}

function lanterns(g: GeoBuilder): void {
  const points: V[] = [];
  for (const [u, h, v] of LANTERNS) {
    const x = u - origin.x,
      z = v - origin.z,
      y = h - origin.y;
    const top = v < -85 ? 4.84 : 3.51;
    g.seed = WOOD;
    board(g, x, (top - 1.33) / 2, z, 0.151, top + 1.33, 0.151, WALNUT);
    g.seed = METAL;
    board(g, x, y + 0.37, z + 0.176, 0.112, 0.064, 0.54, IRON);
    for (const dy of [-0.23, 0.2]) prism(g, x, z + 0.36, 0.164, 0.153, y + dy - 0.043, y + dy + 0.04, 10, BRASS);
    prism(g, x, z + 0.36, 0.208, 0.072, y + 0.23, y + 0.363, 10, OXIDE);
    for (const dx of [-0.094, 0.094]) board(g, x + dx, y, z + 0.46, 0.012, 0.431, 0.012, IRON);
    g.seed = PILOT;
    prism(g, x, z + 0.36, 0.126, 0.122, y - 0.201, y + 0.172, 12, HOT);
    points.push([x, top - 0.08, z]);
  }
  for (let j = 1; j < points.length; j++) {
    const [x, y, z] = points[j - 1]!,
      [u, h, v] = points[j]!;
    let prev: V = [x, y, z];
    for (let i = 1; i <= 24; i++) {
      const t = i / 24;
      const p: V = [x + (u - x) * t, y + (h - y) * t - 3.4 * t * (1 - t), z + (v - z) * t];
      g.seed = METAL;
      bar(g, prev, p, 0.017, IRON, 5);
      prev = p;
      if (i % 3 !== 1) continue;
      const [a, b, c] = p;
      prism(g, a, c, 0.04, 0.023, b - 0.096, b, 7, IRON);
      prism(g, a, c, 0.102, 0.04, b - 0.133, b - 0.095, 8, OXIDE);
      g.seed = FESTOON;
      prism(g, a, c, 0.026, 0.062, b - 0.236, b - 0.181, 8, HOT);
      prism(g, a, c, 0.062, 0.044, b - 0.181, b - 0.117, 8, HOT);
    }
  }
}

const vertex = /* glsl */ `
attribute float aSeed;
attribute vec3 color;
varying vec3 vN, vP, vTint;
varying vec2 vLabel;
varying float vKind;
void main() {
  vec4 world = modelMatrix * vec4(position,1.);
  vP = world.xyz - vec3(-2430.,0.74,-86.);
  vN = mat3(modelMatrix) * normal;
  vTint = color;
  vLabel = uv;
  vKind = aSeed;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const fragment = /* glsl */ `
uniform sampler2D uSign;
uniform float uPower, uTime;
varying vec3 vN, vP, vTint;
varying vec2 vLabel;
varying float vKind;

float grain(vec2 uv){
  vec3 a = fract(vec3(uv.xyx)*vec3(0.1013,0.0999,0.1123));
  a += dot(a,a.yzx + 17.67);
  return fract((a.x+a.z)*a.y);
}
float speckle(vec2 p){
  vec2 a = floor(p), r = smoothstep(vec2(0.),vec2(1.),fract(p));
  return mix(mix(grain(a),grain(a+vec2(1.,0.)),r.x),mix(grain(a+vec2(0.,1.)),grain(a+1.),r.x),r.y);
}

void main() {
  vec3 n = normalize(vN);
  vec3 p = vP;
  vec3 eye = normalize(cameraPosition - vec3(-2430.,0.74,-86.) - p);
  vec3 c = vTint;
  float shine = 0.05;
  float fleck = speckle((p.xy + p.z * vec2(0.64,0.19))*53.);
  float rust = speckle((p.xy + vec2(0.16,0.96)*p.z)*4.2);
  float glare = 0.;
  float power = 0.24+0.76*uPower;
  if (vKind < 0.5) {
    vec2 q = abs(n.y)>0.76 ? p.xz : p.xy + vec2(0.79,-0.03)*p.z;
    float vein = speckle(q * vec2(1.2,28.) + 0.62*rust);
    c *= 0.37+0.67*vein+0.3*fleck+0.15*rust;
  } else if (vKind < 2.5) {
    float copper = step(1.5,vKind);
    shine = 0.38 + 0.49*copper;
    c *= 0.74+0.28*rust + 0.19*fleck;
    c = mix(c,vec3(0.062,0.22,0.16),0.67*copper*smoothstep(0.91,1.16,rust+0.27*fleck));
    n = normalize(n+vec3(fleck-0.5,rust-0.5,0.)*0.125);
  } else if (vKind < 3.5) {
    c = texture2D(uSign,vLabel).rgb;
  } else {
    glare = vKind < 4.5 ? 3.5+0.14*sin(uTime*6.)+0.22*sin(uTime*2.9+p.x) : 7.5 * uPower;
  }
  vec3 l = normalize(vec3(-0.8,3.4,-0.12)-p);
  vec3 a = normalize(vec3(5.7,1.98,2.32)-p);
  vec3 b = normalize(vec3(-5.3,2.62,2.86)-p);
  float diffuse = max(0.,dot(n,l)) + 0.63*max(0.,dot(n,a)) + 0.85*max(0.,dot(n,b));
  float metal = pow(max(dot(n,normalize(l+eye)),0.),32.) + pow(max(dot(n,normalize(a+eye)),0.),68.)
              + pow(max(dot(n,normalize(b+eye)),0.),22.);
  // Edge light from the blue pool cuts the pipe and wheel out against the warm wall.
  float edge = pow(1. - clamp(dot(n,eye),0.,1.),3.);
  vec3 cold = vec3(0.025,0.139,0.208) * (0.63 + clamp(n.z-0.3*n.y,0.,1.) + 2.2*edge);
  vec3 warm = vec3(1.00,0.59,0.285) * (0.26+0.41*power+0.14*max(n.y,0.));
  vec3 lit = c * (cold + warm*(0.48+diffuse) + glare) + (warm*metal+cold*edge)*shine;
  gl_FragColor = vec4(lit,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function buildStillhouse(view: CountryView, clock: { value: number }) {
  const kit = new THREE.Group();
  kit.position.copy(origin);
  kit.name = 'stillhouse';
  const map = labels();
  view.city.kitTextures.push(map);
  const power = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSign: { value: map }, uPower: power, uTime: clock },
    vertexShader: vertex,
    fragmentShader: fragment,
  });
  const g = new GeoBuilder(true, true);
  boiler(g);
  casks(g);
  fittings(g);
  lanterns(g);
  const wheelMesh = new THREE.Mesh(wheel(), mat),
    lidMesh = new THREE.Mesh(lid(), mat);
  const [x, z] = local(STILL.valve),
    [u, v] = local(STILL.till);
  wheelMesh.position.set(x, 0.822, z + 0.146);
  lidMesh.position.set(u, 1.382, v - 0.51);
  kit.add(new THREE.Mesh(g.build(), mat), wheelMesh, lidMesh);
  kit.visible = false;
  view.moving.add(kit);
  return (sim: ViewState | null, near: boolean): number => {
    kit.visible = near;
    if (!near) return 0;
    const state = sim && stillhouse(sim);
    const time = sim?.time ?? 0;
    const elapsed = state ? time - state.poweredAt : 0;
    power.value = smoothstep(0.43, 1.02, elapsed);
    wheelMesh.rotation.z = -1.36 * TAU * smoothstep(0, 0.75, elapsed);
    lidMesh.rotation.x = state ? -1.91 * smoothstep(0, 0.41, time - state.openedAt) : 0;
    return power.value;
  };
}
