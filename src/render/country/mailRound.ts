// The three neighbourhood letter boxes share their casting, each with a local
// vignette in vitreous enamel. Fit the third one over the pier rail, back visible.
import * as THREE from 'three';
import { trackedMail } from '../../sim/letters/state';
import type { ViewState } from '../../sim/viewState';
import { GROVE_HOUSE, MAILBOXES, NELL, POST_BEAMS, POST_ROOF } from '../../world/country/mailRound';
import { frameAt } from '../../world/frame';
import { GeoBuilder, type RGB } from '../geo';
import { block, face, strut, texel } from '../setPieceModels';
import { bakedSheet, canvas } from '../textures/misc';
import { bakeStall, stallMaterial } from './cedarStalls';
import { GroveWindow, paintGrove } from './groveHouse';
import type { Camera, CountryView } from './index';

const gilt: RGB = [0.93, 0.56, 0.16], red: RGB = [0.76, 0.042, 0.022], wine: RGB = [0.23, 0.018, 0.014];
const iron: RGB = [0.026, 0.036, 0.042], ink: RGB = [0.009, 0.005, 0.004], white: RGB = [1, 1, 1];
const solid = texel(0.9375, 0.40625);
function uv(x: number, y: number, w: number, h: number): number[] {
  const l = (x + 4) / 1024, r = (x + w - 4) / 1024;
  const b = 1 - (y + h - 4) / 512, t = 1 - (y + 4) / 512;
  return [l, b, r, b, r, t, l, t];
}
const post = uv(768, 0, 256, 120);
const sign = uv(0, 256, 896, 104), counter = uv(0, 360, 600, 152);
const stamp = uv(600, 360, 220, 152), paper = uv(820, 360, 204, 152);

function enamel(): THREE.DataTexture {
  const [sheet, c] = canvas(1024, 512);
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, 1024, 512);
  paintGrove(c);
  const cream = '#fff2ca', gold = '#ffbd57';
  c.textAlign = 'center';
  const paint = (color: string, ...points: number[]) => {
    c.fillStyle = color;
    c.beginPath();
    for (let n = 0; n < points.length; n += 2) c.lineTo(points[n]!, points[n + 1]!);
    c.closePath();
    c.fill();
  };
  for (const [i, box] of MAILBOXES.entries()) {
    const dark = ['#572938', '#164d48', '#154069'][i]!;
    c.fillStyle = dark;
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = gold;
    c.lineWidth = 4;
    c.strokeRect(11, 10, 234, 236);
    c.fillStyle = cream;
    c.font = '900 43px sans-serif';
    c.fillText(box.label.toUpperCase(), 128, 51, 211);
    c.font = 'bold 19px serif';
    c.fillText('SOUTHBANK   •   0' + (i + 1), 128, 231, 210);
    c.fillStyle = '#f2a769';
    c.beginPath();
    c.arc(128, 136, 62, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = cream;
    c.beginPath();
    c.arc(157, 106, 16, 0, Math.PI * 2);
    c.fill();
    paint('#c66440', 57, 144, 112, 96, 137, 136, 153, 126, 198, 151);
    if (i === 0) {
      for (const x of [76, 172]) {
        c.fillStyle = dark;
        c.fillRect(x, 95, 8, 65);
        c.lineWidth = 6;
        c.strokeStyle = dark;
        c.beginPath();
        c.moveTo(39, 154);
        c.lineTo(80, 96);
        c.quadraticCurveTo(128, 160, 176, 96);
        c.lineTo(217, 154);
        c.stroke();
      }
      c.fillRect(35, 147, 186, 10);
    } else if (i === 1) {
      for (const [x, y] of [[96, 102], [128, 67], [160, 116]] as const) {
        for (let j = y; j < 120; j += 18) paint(dark, x - 28, j + 42, x, j, x + 28, j + 42);
        c.fillStyle = dark;
        c.fillRect(x - 4, y + 30, 8, 161 - (y + 30));
      }
    } else {
      paint(dark, 85, 144, 124, 77, 124, 144);
      paint(cream, 130, 93, 169, 144, 130, 144);
      paint(dark, 75, 149, 179, 149, 163, 167, 97, 167);
    }
    for (let j = 0; j < 3; ++j) {
      const z = 164 + j * 13, x = 50 + j * 15;
      paint(j % 2 ? gold : cream, x, z, 131, z - 4, 256 - x, z, 131, z + 4);
    }
    c.translate(256, 0);
  }
  c.fillStyle = '#ffe6ab';
  c.fillRect(0, 0, 256, 120);
  c.fillStyle = '#421c13';
  c.font = 'bold 80px serif';
  c.fillText('POST', 128, 91, 230);
  // A sign painter's fascia, the winged emblem on the counter, a green
  // one-cent stamp on the side panels and striped airmail stationery.
  c.translate(-768, 256);
  c.fillStyle = '#153b40';
  c.fillRect(0, 0, 896, 104);
  c.strokeStyle = gold;
  c.lineWidth = 4;
  c.strokeRect(10, 10, 876, 84);
  c.fillStyle = cream;
  c.font = 'bold 78px serif';
  c.fillText('SOUTHBANK  POST', 448, 78, 810);
  for (const x of [34, 862]) paint(gold, x, 32, x + 10, 52, x, 72, x - 10, 52);
  c.translate(0, 104);
  c.fillStyle = '#a02b1f';
  c.fillRect(0, 0, 600, 152);
  c.strokeRect(10, 10, 580, 132);
  for (const d of [-1, 1]) for (let n = 0; n < 3; ++n) {
    const x = 300 + 135 * d, y = 34 + n * 19;
    paint(gold, x, y, x + (118 - n * 24) * d, y - 6, x + (104 - n * 24) * d, y + 7, x, y + 10);
  }
  c.fillStyle = cream;
  c.font = 'bold 80px serif';
  c.fillText('G.P.O.', 300, 88);
  c.font = 'bold 25px sans-serif';
  c.fillText('L E T T E R S    &    P A R C E L S', 300, 121);
  c.translate(600, 0);
  c.fillStyle = '#184c45';
  c.fillRect(0, 0, 220, 152);
  c.strokeRect(12, 12, 196, 128);
  c.fillStyle = cream;
  c.font = 'bold 79px serif';
  c.fillText('1¢', 110, 89);
  c.font = 'bold 24px serif';
  c.fillText('S T A M P S', 110, 121);
  c.translate(220, 0);
  c.fillRect(0, 0, 204, 152);
  for (let i = 0; i < 12; ++i) for (const y of [5, 134]) {
    const x = i * 17;
    paint(i % 2 ? '#a02b1f' : '#153b59', x, y, x + 11, y, x + 4, y + 13, x - 7, y + 13);
  }
  c.fillStyle = '#a02b1f';
  c.fillRect(160, 26, 33, 38);
  c.fillStyle = '#173551';
  for (let i = 0; i < 3; ++i) c.fillRect(42, 68 + i * 15, 119 - i * 13, 5);
  return bakedSheet(sheet);
}

function casting(g: GeoBuilder, index: number) {
  g.seed = 0.18;
  const box = (w: number, y: number, top: number, z: number, end: number, tint: RGB) =>
    block(g, -w, y, z, w, top, end, tint, solid);
  if (index === 2) {
    // Saddle the wooden handrail and strap the bottom to its central post.
    for (const x of [-0.193, 0.193]) {
      block(g, x - 0.024, 1.13, -0.215, x + 0.024, 1.312, -0.19, iron, solid);
      block(g, x - 0.024, 1.27, -0.214, x + 0.024, 1.312, 0.022, iron, solid);
    }
    box(0.071, 0.81, 0.866, -0.184, 0.02, iron);
    box(0.262, 1.324, 1.485, -0.02, 0, wine);
    face(g, [0.214, 1.34, -0.022], [-0.214, 1.34, -0.022], [-0.214, 1.47, -0.022], [0.214, 1.47, -0.022], [0, 0, -1], white, post);
  }
  box(0.282, 0.665, 1.534, -0.014, 0.056, iron);
  box(0.257, 0.674, 1.55, 0.04, 0.18, red);
  box(0.273, 0.66, 0.712, 0.044, 0.197, wine);
  box(0.264, 0.711, 0.723, 0.04, 0.191, gilt);
  box(0.231, 0.756, 1.216, 0.175, 0.185, wine);
  box(0.219, 0.768, 1.204, 0.183, 0.192, red);
  g.seed = 0.43;
  face(g, [-0.18, 0.8, 0.193], [0.18, 0.8, 0.193], [0.18, 1.172, 0.193], [-0.18, 1.172, 0.193], [0, 0, 1], white, uv(index * 256, 0, 256, 256));
  g.seed = 0.19;
  for (const y of [0.836, 1.094]) {
    block(g, -0.245, y, 0.174, -0.203, y + 0.061, 0.208, gilt, solid);
    block(g, -0.239, y - 0.008, 0.194, -0.225, y + 0.069, 0.217, gilt, solid);
  }
  for (const x of [-0.234, 0.234]) for (const y of [0.739, 1.225, 1.475]) {
    block(g, x - 0.009, y, 0.177, x + 0.009, y + 0.017, 0.187, gilt, solid, 'z');
    block(g, x - 0.005, y + 0.006, 0.187, x + 0.005, y + 0.01, 0.189, wine, solid, 'z');
  }
  block(g, 0.186, 0.964, 0.19, 0.233, 1.02, 0.211, gilt, solid);
  block(g, 0.205, 0.975, 0.211, 0.213, 1.009, 0.214, ink, solid);
  // Recessed throat and projecting lip prevent the door from looking painted on.
  box(0.214, 1.245, 1.366, 0.176, 0.196, gilt);
  box(0.201, 1.261, 1.351, 0.19, 0.199, ink);
  box(0.224, 1.352, 1.386, 0.178, 0.236, wine);
  box(0.224, 1.38, 1.395, 0.168, 0.239, red);
  box(0.19, 1.416, 1.535, 0.177, 0.191, wine);
  face(g, [-0.18, 1.425, 0.193], [0.18, 1.425, 0.193], [0.18, 1.529, 0.193], [-0.18, 1.529, 0.193], [0, 0, 1], white, post);
  box(0.28, 1.544, 1.562, 0.018, 0.204, gilt);
  box(0.304, 1.562, 1.59, 0.008, 0.224, wine);
  box(0.282, 1.59, 1.618, 0.018, 0.209, red);
  g.stand(MAILBOXES[index]!.face);
}

// A cedar substation, with a standing-seam roof, pigeonholes above the
// roll-top cabinet, airmail sacks' labels and brown-paper parcels tied by hand.
function postOffice(view: CountryView, paint: THREE.Material): void {
  const g = new GeoBuilder(true, true);
  const { x: X, z: Z } = NELL;
  const { half: w, back, front, ceiling } = POST_ROOF;
  const cedar: RGB = [0.48, 0.226, 0.084], oak: RGB = [0.26, 0.113, 0.036], cream: RGB = [0.91, 0.77, 0.49];
  const deep: RGB = [0.015, 0.074, 0.075], teal: RGB = [0.049, 0.211, 0.193], patina: RGB = [0.098, 0.325, 0.261];
  const box = (l: number, b: number, z: number, r: number, t: number, end: number, color: RGB, skip = '') =>
    block(g, l, b, z, r, t, end, color, solid, skip);
  const center = (a: number, b: number, z: number, t: number, end: number, color: RGB, skip = '') =>
    box(-a, b, z, a, t, end, color, skip);
  const sides = [-1, 1] as const;

  // Rear cabinet, darker beneath the eaves. Each shelf has its own pockets
  // and small stacks whose addresses face Nell.
  center(1.55, 0.15, -1.395, 2.56, -1.11, oak);
  center(1.39, 0.17, -1.125, 1.02, -0.965, deep);
  center(1.54, 1.02, -1.385, 1.067, -0.948, cedar);
  center(1.36, 1.1, -1.124, 2.48, -1.096, ink);
  for (const d of sides) {
    const x = d * 1.113;
    for (let i = 0; i < 18; ++i) {
      const y = 1.11 + i * 0.074;
      box(x - 0.216, y, -1.1, x + 0.216, y + 0.059, -1.015, i % 3 ? teal : patina, 'z');
    }
    face(g, [x - 0.173, 1.61, -1.01], [x + 0.173, 1.61, -1.01], [x + 0.173, 1.85, -1.01],
      [x - 0.173, 1.85, -1.01], [0, 0, 1], white, stamp);
  }
  const notes: RGB[] = [cream, [0.63, 0.75, 0.76], [0.86, 0.41, 0.24], white];
  for (let col = 0; col <= 6; ++col) {
    const x = -0.87 + 0.29 * col;
    box(x - 0.014, 1.081, -1.115, x + 0.014, 2.477, -0.962, oak, 'z');
    if (col === 6) continue;
    for (let row = 0; row <= 5; ++row) {
      const y = 1.09 + row * 0.268, n = row * 6 + col;
      if (n % 5 === 1) continue;
      const top = Math.min(2.47, y + 0.06 + (n * 0.081 % 0.129));
      const l = x + 0.038 + 0.008 * (n % 3);
      box(l, y + 0.014, -1.09, l + 0.192, top, -0.982, notes[(n + row) % 4]!, 'zy');
      if (row < 5 && n % 3 === 0) box(l + 0.02, top, -1.081, l + 0.22, top + 0.038, -0.973, cream, 'zy');
    }
  }
  for (let j = 0; j < 6; ++j) {
    const y = 1.089 + j * 0.268;
    center(0.885, y, -1.105, y + 0.028, -0.952, cedar, 'z');
  }
  // Cedar slats on the back wall and a smaller outgoing-letter hatch.
  for (let n = 0; n < 19; ++n) {
    const x = -1.531 + n * 0.162;
    box(x, 0.225, -1.404, x + 0.155, 2.512, -1.39, n % 3 ? cedar : oak, 'Z');
  }
  center(0.702, 1.01, -1.435, 1.79, -1.4, wine);
  center(0.664, 1.044, -1.449, 1.754, -1.434, gilt);
  face(g, [0.648, 1.068, -1.452], [-0.648, 1.068, -1.452], [-0.648, 1.731, -1.452],
    [0.648, 1.731, -1.452], [0, 0, -1], white, stamp);

  // Timber columns with iron shoes and turned brass bands.
  for (const { x, z } of POST_BEAMS) {
    box(x - 0.074, 0.16, z - 0.074, x + 0.074, 2.64, z + 0.074, deep);
    if (z < 0) continue;
    box(x - 0.084, 1.124, z - 0.084, x + 0.084, 1.205, z + 0.084, gilt);
    box(x - 0.125, 2.381, z - 0.128, x + 0.125, 2.556, z + 0.128, teal);
    box(x - 0.127, 2.421, z - 0.129, x + 0.127, 2.442, z + 0.129, gilt);
  }
  for (const d of sides) {
    const x = d * w;
    const eave = 2.932, ridge = 3.22;
    face(g, [0, ridge, back], [0, ridge, front], [x, eave, front], [x, eave, back], [0, 1, 0], teal, solid);
    face(g, [0, ridge - 0.13, back], [0, ridge - 0.13, front], [x, eave - 0.13, front], [x, eave - 0.13, back],
      [0, -1, 0], oak, solid);
    for (let j = 0; j < 12; ++j) {
      const z = back + 0.032 + j * 0.285;
      strut(g, [0, ridge + 0.003, z], [x, eave + 0.003, z], 0.032, patina, solid);
    }
    box(x - 0.045, 2.594, back, x + 0.045, 2.938, front, deep);
    box(x - 0.048, 2.868, back, x + 0.048, 2.903, front, gilt);
    const z = d === 1 ? front : back;
    face(g, [-w, 2.79, z], [0, 2.79, z], [0, ridge, z], [-w, eave, z], [0, 0, d], red, solid);
    face(g, [0, 2.79, z], [w, 2.79, z], [w, eave, z], [0, ridge, z], [0, 0, d], red, solid);
    for (const r of sides) strut(g, [0, ridge, z], [r * w, eave, z], 0.054, patina, solid);
    const sz = z + d * 0.055;
    center(1.848, ceiling, z - 0.047, 2.938, z + 0.047, gilt);
    g.seed = 0.83;
    face(g, [-1.83 * d, ceiling + 0.01, sz], [1.83 * d, ceiling + 0.01, sz],
      [1.83 * d, 2.924, sz], [-1.83 * d, 2.924, sz], [0, 0, d], white, sign);
    g.seed = 0;
    for (const y of [2.614, 2.783]) box(d * 1.42 - 0.07, y, -1.56, d * 1.42 + 0.07, y + 0.097, 1.58, cedar);
  }
  center(0.059, 3.174, back - 0.042, 3.246, front + 0.042, patina);
  center(1.36, 2.568, -1.562, 2.756, 1.571, oak);
  for (const x of [-0.92, 0.92]) {
    box(x - 0.16, 2.52, 0.643, x + 0.16, 2.579, 0.903, deep);
    g.seed = 3.2;
    box(x - 0.12, 2.474, 0.683, x + 0.12, 2.524, 0.868, cream);
    g.seed = 0;
  }

  // Roll-edged service counter with a winged GPO roundel.
  center(1.489, 0.15, 0.58, 1.07, 1.263, deep);
  center(1.53, 0.178, 0.557, 0.267, 1.301, oak);
  center(1.55, 1.044, 0.55, 1.124, 1.35, cedar);
  center(1.552, 1.059, 1.343, 1.085, 1.355, gilt);
  for (let j = 0; j < 15; ++j) {
    const x = -1.398 + j * 0.187;
    box(x, 0.293, 1.26, x + 0.175, 1.021, 1.28, j % 4 ? teal : patina, 'z');
  }
  center(1.056, 0.383, 1.273, 0.933, 1.31, gilt);
  face(g, [-1.04, 0.399, 1.314], [1.04, 0.399, 1.314], [1.04, 0.917, 1.314], [-1.04, 0.917, 1.314],
    [0, 0, 1], white, counter);

  // A stack of airmail, the date stamp on its ink pad and tied parcels.
  for (let i = 0; i < 3; ++i) {
    const x = -1.072 + i * 0.024, z = 0.948 + i * 0.019, y = 1.124 + 0.036 * i;
    box(x - 0.158, y, z - 0.117, x + 0.158, y + 0.035, z + 0.117, cream);
    face(g, [x - 0.158, y + 0.036, z + 0.117], [x + 0.158, y + 0.036, z + 0.117],
      [x + 0.158, y + 0.036, z - 0.117], [x - 0.158, y + 0.036, z - 0.117], [0, 1, 0], white, paper);
    box(x - 0.013, y + 0.036, z - 0.117, x + 0.013, y + 0.038, z + 0.117, wine);
  }
  box(-0.737, 1.124, 0.755, -0.535, 1.158, 0.928, iron);
  box(-0.691, 1.156, 0.782, -0.577, 1.182, 0.903, red);
  box(-0.661, 1.177, 0.806, -0.605, 1.28, 0.874, oak);
  box(-0.688, 1.274, 0.783, -0.579, 1.305, 0.901, oak);
  for (const [x, y, z, w, h, color] of [
    [0.967, 1.124, 0.907, 0.313, 0.213, cedar], [1.047, 1.337, 0.951, 0.195, 0.169, cream],
    [0.447, 1.124, 1.084, 0.149, 0.126, cream],
  ] as const) {
    const d = w * 0.75;
    box(x - w, y, z - d, x + w, y + h, z + d, color, 'y');
    box(x - w - 0.002, y + h * 0.57, z - d - 0.002, x + w + 0.002, y + h * 0.57 + 0.013, z + d + 0.002, wine);
    box(x - 0.008, y, z - d - 0.004, x + 0.008, y + h + 0.003, z + d + 0.004, wine);
    box(x - 0.12 * w, y + 0.022, z + d, x + 0.77 * w, y + 0.098, z + d + 0.007, white);
  }
  g.stand(frameAt(0, 0, X, Z, 0));
  view.city.overhangs.add(X - w, Z + back, X + w, Z + front, ceiling);
  const geo = bakeStall(g.build(), [-0.92, 0.92].map(x => [X + x, 2.435, Z + 0.77, 1.06]));
  view.add(geo, paint, { name: 'southbank-post-office', split: false, shadow: true });
}

export function buildMailRound(view: CountryView) {
  const map = enamel();
  const paint = stallMaterial(view, 'southbank-mail', map);
  postOffice(view, paint);
  const g = new GeoBuilder(true, true);
  MAILBOXES.forEach((_, i) => casting(g, i));
  view.grove = new GroveWindow(g, map, { solid, paper, uv });
  view.moving.add(view.grove.room);
  const { x, z } = MAILBOXES[1].face;
  view.city.overhangs.add(GROVE_HOUSE.minX + 7.445, z, GROVE_HOUSE.minX + 10.78, z + 1.336, 2.79);
  view.add(bakeStall(g.build(), [[x + 0.1, 2.68, z + 0.6, 1.3], [x + 2.4, 2.68, z + 0.6, 1.17]]), paint, { name: 'southbank-post', split: false });
  // The semaphore slides down behind the cornice as the envelope goes in.
  const flag = new GeoBuilder(true);
  const amber: RGB = [2, 0.99, 0.148];
  block(flag, -0.161, 0, -0.038, 0.161, 0.21, 0.038, iron, solid);
  block(flag, -0.149, 0.014, -0.042, 0.149, 0.195, 0.042, amber, solid);
  for (const z of [-0.044, 0.044]) {
    strut(flag, [-0.13, 0.181, z], [0, 0.087, z], 0.014, iron, solid);
    strut(flag, [0, 0.087, z], [0.13, 0.181, z], 0.014, iron, solid);
  }
  const lit = new THREE.Mesh(flag.build(), new THREE.MeshBasicMaterial({ vertexColors: true }));
  lit.name = 'post-lamp';
  const envelope = new GeoBuilder(true);
  block(envelope, -0.127, -0.004, -0.076, 0.127, 0.004, 0.076, [1, 0.87, 0.63], solid, 'Y');
  face(envelope, [-0.127, 0.004, 0.076], [0.127, 0.004, 0.076], [0.127, 0.004, -0.076], [-0.127, 0.004, -0.076], [0, 1, 0], white, paper);
  const letter = new THREE.Mesh(envelope.build(), new THREE.MeshBasicMaterial({ vertexColors: true, map }));
  letter.name = 'post-letter';
  letter.visible = lit.visible = false;
  view.moving.add(lit, letter);

  let last = -1, posted = -1, start = 0;
  function place(mesh: THREE.Mesh, i: number, y: number, offset: number) {
    const f = MAILBOXES[i]!.face;
    mesh.position.set(f.x + f.sin * offset, y, f.z + f.cos * offset);
    mesh.rotation.set(0, f.rot, 0);
  }
  return (_night: number, time: number, sim: ViewState | null, cam: Camera) => {
    paint.visible = cam.z > 520 && cam.z < 1120 && cam.x > -3850 && cam.x < -3340;
    lit.visible = letter.visible = false;
    if (!paint.visible) {
      last = -1;
      return;
    }
    const mail = sim && trackedMail(sim);
    const i = mail?.stage === 'round' ? mail.delivery : -1;
    if (last !== -1 && (i === last + 1 || (last === 2 && mail?.stage === 'base'))) {
      start = time;
      posted = last;
    }
    last = i;
    const u = (time - start) / 0.72;
    if (posted >= 0 && u >= 0 && u < 1) {
      letter.visible = true;
      place(letter, posted, 1.303 - 0.104 * (1 - u) ** 3, 0.66 - 0.55 * u);
      letter.rotateX(0.37 * (1 - u) ** 3);
      lit.visible = true;
      place(lit, posted, 1.608 - 0.226 * u ** 3, 0.109);
    } else if (i >= 0) {
      lit.visible = true;
      place(lit, i, 1.608, 0.109);
    }
  };
}
