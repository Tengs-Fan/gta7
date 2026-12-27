// Two retired travelling cranes on the old harbour railway. The paving,
// running gear and enamel signs share one sheet. Work lamps follow the
// same day/night cycle as the shop windows.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { RIVET_GANTRIES, RIVET_POST_X, RIVET_RUNS, RIVET_X as X } from '../../world/country/rivetYard';
import { GeoBuilder, type RGB } from '../geo';
import { block, face, strut, texel, type V } from '../setPieceModels';
import { radialTexture } from '../textures/misc';
import type { CountryView } from './index';
import { Atlas } from './parts';

type Brush = CanvasRenderingContext2D;
type Gantry = (typeof RIVET_GANTRIES)[number];
const IRON: RGB = [0.032, 0.037, 0.043];
const WINE: RGB = [0.24, 0.033, 0.023];
const RED: RGB = [0.63, 0.071, 0.032];
const LIP: RGB = [0.84, 0.153, 0.067];
const GOLD: RGB = [0.93, 0.44, 0.048];
const STEEL: RGB = [0.38, 0.36, 0.33];
const WHITE: RGB = [1, 1, 1];
const SIDES = [-1, 1] as const;
const Y = CURB_H + 0.011;
const WIDTH = 6.4;

function patina(c: Brush, count: number, height: number, width = 1024) {
  const r = new Rng(75031);
  for (let i = 0; i < count; i++) {
    c.fillStyle = i % 3 ? '#271b1726' : '#ffe6be40';
    c.fillRect(r.next() * width, r.next() * height, r.range(0.6, 4.2), r.range(0.6, 6));
  }
}

// A harbour sunset picked out in copper inside the toothed wheel of a winch.
function enamel(c: Brush) {
  const glow = c.canvas.width < 1024;
  const field = glow ? '#000' : '#143337', brass = glow ? '#e78e38' : '#ffbd54';
  c.fillStyle = field;
  c.fillRect(0, 0, 1024, 224);
  c.lineWidth = 4;
  c.strokeStyle = brass;
  c.strokeRect(14, 14, 996, 196);
  c.fillStyle = glow ? '#050504' : '#102226';
  for (const x of [21, 999]) for (const y of [23, 201]) {
    c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.fill();
  }
  c.save();
  c.translate(129, 112);
  c.fillStyle = brass;
  for (let i = 0; i < 16; i++) {
    c.fillRect(-9, -84, 18, 18);
    c.rotate(Math.PI / 8);
  }
  c.beginPath(); c.arc(0, 0, 73, 0, Math.PI * 2); c.fill();
  c.fillStyle = field;
  c.beginPath(); c.arc(0, 0, 62, 0, Math.PI * 2); c.fill();
  c.fillStyle = glow ? '#f86527' : '#f97b45';
  c.beginPath(); c.arc(0, -7, 39, Math.PI, Math.PI * 2); c.fill();
  for (const y of [1, 14, 27]) {
    c.fillStyle = y === 1 ? brass : glow ? '#4e9997' : '#8dd1b9';
    c.fillRect(y - 51, y, 102 - 2 * y, 7);
  }
  c.restore();
  c.textAlign = 'center';
  c.font = '132px Anton, Impact, sans-serif';
  c.save();
  c.translate(596, 0);
  c.scale(662 / c.measureText('RIVET YARD').width, 1);
  if (!glow) {
    c.fillStyle = '#942e20';
    c.fillText('RIVET YARD', 5, 149);
  }
  c.fillStyle = glow ? '#e1b875' : '#fff1cb';
  c.fillText('RIVET YARD', 0, 143);
  c.restore();
  c.fillStyle = brass;
  c.font = 'bold 28px sans-serif';
  c.fillText('C E D A R   H A R B O U R     •     S H I P W O R K S', 596, 189, 596);
  for (const x of [245, 912]) {
    c.fillRect(x, 174, 46, 3);
    c.fillRect(x, 183, 46, 3);
  }
  if (!glow) patina(c, 1700, 218);
}

// One half of a transverse row. The polished rail head runs exactly under
// the crane wheels and the turnout keys sit in the darker recessed channel.
function setts(c: Brush) {
  const r = new Rng(47718);
  const tile = (x: number, y: number, w: number, h: number, colors: string[]) => {
    c.fillStyle = r.pick(colors); c.fillRect(x + 1, y + 1, w - 2, h - 2);
    c.fillStyle = '#f6dabe4d'; c.fillRect(x + 2, y + 1, w - 3, 2);
    c.fillStyle = '#281c1942'; c.fillRect(x + w - 4, y + 1, 3, h - 2);
  };
  c.fillStyle = '#544744'; c.fillRect(0, 0, 1024, 480);
  const brick = ['#9c7060', '#975e47', '#a87762', '#9b6354', '#956952', '#876355'];
  const stone = ['#9d988f', '#a19991', '#a19a93', '#9b968e', '#9f9992'];
  for (let y = 0; y < 480; y += 32) {
    for (let x = y % 64 ? -32 : 0; x < 1024; x += 64) tile(x, y, 64, 32, brick);
  }
  for (let y = 0; y < 480; y += 160) for (let x = 0; x < 704; x += 176) tile(x, y, 176, 160, stone);
  const scuff = c.createLinearGradient(0, 0, 716, 0);
  for (const u of [0, 0.18, 0.31, 0.52, 0.7, 0.85, 1]) scuff.addColorStop(u, u === 0.31 || u === 0.7 ? '#37232032' : '#37232000');
  c.fillStyle = scuff; c.fillRect(0, 0, 716, 480);
  c.fillStyle = '#eed5a1'; c.fillRect(715, 0, 8, 480);
  c.fillStyle = '#f5b14a'; c.fillRect(744, 0, 16, 480);
  c.fillStyle = '#3e302b'; c.fillRect(855, 0, 90, 480);
  for (let y = 0; y < 480; y += 80) {
    tile(856, y, 88, 80, ['#615049', '#655652', '#715648']);
    for (const x of [866, 934]) {
      c.fillStyle = '#312626'; c.fillRect(x - 4, y + 32, 8, 10);
      c.fillStyle = '#a49272'; c.fillRect(x - 2, y + 32, 5, 5);
    }
  }
  c.fillStyle = '#241c18'; c.fillRect(879, 0, 40, 480);
  c.fillStyle = '#81462c'; c.fillRect(884, 0, 28, 480);
  c.fillStyle = '#928780'; c.fillRect(893, 0, 14, 480);
  c.fillStyle = '#cec7b8'; c.fillRect(893, 0, 4, 480);
  patina(c, 8600, 473);
}

function finish() {
  const height = 1024, atlas = new Atlas(height);
  const band = (h: number, draw: (c: Brush) => void, glow = false) => {
    const [low, high] = atlas.band(h, draw, glow);
    return (x = 4, right = 1020) => {
      const a = x / 1024, b = right / 1024, v = low + 4 / height, t = high - 4 / height;
      return [a, v, b, v, b, t, a, t];
    };
  };
  const sign = band(224, enamel, true);
  const tile = band(480, setts);
  const kit = band(128, c => {
    c.fillStyle = '#1b2122'; c.fillRect(0, 0, 1024, 128);
    c.fillStyle = '#ffbe49';
    for (let x = 0; x < 460; x += 68) {
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 34, 0); c.lineTo(x + 130, 128); c.lineTo(x + 96, 128); c.fill();
    }
    // Grated channels catch run-off at the four thresholds.
    c.fillStyle = '#51463e'; c.fillRect(468, 0, 104, 128);
    for (let x = 481; x < 568; x += 15) for (const y of [13, 67]) {
      c.fillStyle = '#171e20'; c.fillRect(x, y, 9, 47);
      c.fillStyle = '#8e8172'; c.fillRect(x + 9, y, 3, 47);
    }
    for (const y of [7, 63, 117]) {
      c.fillStyle = '#9e9281'; c.fillRect(469, y, 102, 2);
    }
    c.textAlign = 'center';
    c.font = '97px Anton, Impact, sans-serif';
    for (const [i, g] of RIVET_GANTRIES.entries()) {
      const x = 644 + i * 148;
      c.strokeStyle = '#ffcb52'; c.lineWidth = 3;
      c.strokeRect(x - 61, 8, 122, 112);
      c.fillStyle = '#fff2cf'; c.fillText('0' + g.number, x, 107, 106);
    }
    patina(c, 840, 120, 858);
    c.fillStyle = '#fff'; c.fillRect(912, 0, 112, 128);
  });
  const skirt = band(128, c => {
    c.fillStyle = '#621c12'; c.fillRect(0, 0, 607, 128);
    c.strokeStyle = '#da7034'; c.lineWidth = 4;
    c.strokeRect(10, 11, 586, 105);
    c.fillStyle = '#ffcb65';
    c.textAlign = 'center'; c.font = '75px Anton, Impact, sans-serif';
    c.fillText('KEEP CLEAR', 400, 97, 322);
    c.fillStyle = '#201b1b'; c.fillRect(20, 20, 180, 88);
    c.fillStyle = '#ededca'; c.font = '66px Anton, Impact, sans-serif';
    c.fillText('25 t', 110, 93, 151);
    // The strips on the column flanges pick up worn bright edges and dark
    // vertical runs of oil. Repeated heads either side of the folded seam.
    c.fillStyle = '#bc4026'; c.fillRect(608, 0, 416, 128);
    const r = new Rng(5176);
    for (let i = 0; i < 95; i++) {
      c.fillStyle = i % 3 ? '#5b1a141e' : '#ffd48e26';
      c.fillRect(r.range(610, 950), r.range(8, 120), r.range(13, 120), r.range(1, 5));
    }
    for (const y of [12, 121]) {
      c.fillStyle = '#f48151'; c.fillRect(608, y - 5, 416, 3);
      c.fillStyle = '#872c1e'; c.fillRect(608, y - 2, 416, 7);
    }
    for (const x of [654, 819, 984]) for (const y of [25, 99]) {
      c.fillStyle = '#5a190f'; c.beginPath(); c.arc(x - 3, y, 8, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#de6233'; c.beginPath(); c.arc(x, y, 7, 0, Math.PI * 2); c.fill();
    }
    patina(c, 1670, 122);
  });
  const [a, b] = atlas.band(64, c => {
    const glow = c.canvas.width < 1024;
    c.fillStyle = '#ffcf82'; c.fillRect(0, 0, 384, 64);
    c.fillStyle = '#ff331a'; c.fillRect(640, 0, 384, 64);
    const glass = c.createLinearGradient(0, 0, 0, 64);
    glass.addColorStop(0, glow ? '#142328' : '#244b55');
    glass.addColorStop(1, glow ? '#397f84' : '#72c9b5');
    c.fillStyle = glass; c.fillRect(384, 0, 256, 64);
    c.fillStyle = '#dfebd735';
    c.beginPath(); c.moveTo(475, 0); c.lineTo(528, 0);
    c.lineTo(455, 64); c.lineTo(402, 64); c.fill();
  }, true);
  return {
    atlas, sign: sign(), paving: tile(0, 1024), stripe: kit(84, 454), grate: kit(476, 566),
    numbers: [kit(578, 710), kit(726, 858)], apron: skirt(4, 603), web: skirt(612, 1020),
    plain: texel(0.95, kit()[1]! + 60 / height),
    warm: texel(0.25, (a + b) / 2), warning: texel(0.75, (a + b) / 2),
    glass: [0.39, a + 0.005, 0.61, a + 0.005, 0.61, b - 0.005, 0.39, b - 0.005],
  };
}

type Finish = ReturnType<typeof finish>;

/** Half a railway either side of the axis, reversing the rows to break up the stonework. */
function paving(g: GeoBuilder, f: Finish) {
  const r = new Rng(2117);
  for (const { minZ, maxZ } of RIVET_RUNS) {
    for (const z of [minZ + 0.35, maxZ - 0.35]) {
      for (let i = 0; i < 24; i++) {
        const x = X - 4.56 + i * 0.38;
        const a = z + 0.18, b = z - 0.18, h = Y + 0.006;
        g.quad(x, h, a, x + 0.38, h, a, x + 0.38, h, b, x, h, b, f.grate, WHITE);
      }
    }
    const rows = Math.round((maxZ - minZ) / 3);
    for (const side of SIDES) {
      const edge = X + side * WIDTH;
      for (let i = 0; i < rows; i++) {
        const z = minZ + (maxZ - minZ) * i / rows;
        const end = minZ + (maxZ - minZ) * (i + 1) / rows;
        const [a, b] = r.chance(0.5) ? [z, end] : [end, z];
        const shade = r.range(0.95, 1.04);
        face(g, [X, Y, a], [edge, Y, a], [edge, Y, b], [X, Y, b], [0, 1, 0], [shade, shade, shade], f.paving);
      }
    }
  }
}

/** Draw artwork upright and left to right from either approach. */
function board(g: GeoBuilder, x: number, y: number, z: number, dir: number, w: number, h: number, uv: number[]) {
  const a = x - dir * w / 2, b = x + dir * w / 2;
  g.quad(a, y, z, b, y, z, b, y + h, z, a, y + h, z, uv);
}

/** A forged hook in one continuous ribbon, tapering down to the free tip. */
function hook(g: GeoBuilder, x: number, h: number, z: number, f: Finish) {
  const rim = (u: number, y: number, depth: number): V => [x + u, h - y, z + depth * 0.083];
  const points = [
    [-0.13, 3.44, 0.08, 3.44], [-0.16, 3.62, 0.07, 3.73], [-0.37, 3.86, -0.15, 3.94],
    [-0.34, 4.13, -0.13, 4.01], [-0.17, 4.31, -0.05, 4.10], [0.14, 4.34, 0.05, 4.12],
    [0.34, 4.19, 0.195, 4.035], [0.394, 3.92, 0.23, 3.92], [0.325, 3.77, 0.303, 3.8],
  ] as const;
  for (let i = 1; i < points.length; i++) {
    const [a, b, c, d] = points[i - 1]!, [e, j, u, v] = points[i]!;
    for (const side of SIDES) {
      face(g, rim(a, b, side), rim(c, d, side), rim(u, v, side), rim(e, j, side), [0, 0, side], GOLD, f.plain);
    }
    face(g, rim(a, b, 1), rim(e, j, 1), rim(e, j, -1), rim(a, b, -1), [b - j, a - e, 0], GOLD, f.plain);
    face(g, rim(c, d, 1), rim(u, v, 1), rim(u, v, -1), rim(c, d, -1), [v - d, u - c, 0], WINE, f.plain);
  }
  const [x0, y0, x1, y1] = points.at(-1)!;
  face(g, rim(x0, y0, 1), rim(x1, y1, 1), rim(x1, y1, -1), rim(x0, y0, -1), [0, 1, 0], GOLD, f.plain);
}

/** Each carriage rests on two cast rollers. Model the exposed rims and spindle caps
 * down at tyre height, omitting the upper half that is hidden inside the skirt. */
function roller(g: GeoBuilder, x: number, z: number, f: Finish) {
  const hub = Y + 0.283;
  const p = (s: number, r: number, a: number): V => [x + s, hub - r * Math.sin(a), z + r * Math.cos(a)];
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 8, b = (i + 1) * Math.PI / 8;
    const mid = (a + b) / 2;
    const out: V = [0, -Math.sin(mid), Math.cos(mid)];
    face(g, p(-0.28, 0.283, a), p(-0.28, 0.283, b), p(0.28, 0.283, b), p(0.28, 0.283, a), out, IRON, f.plain);
    for (const s of SIDES) {
      const edge = s * 0.28;
      face(g, p(edge, 0.283, a), p(edge, 0.283, b), p(edge, 0.2, b), p(edge, 0.2, a), [s, 0, 0], STEEL, f.plain);
      face(g, p(edge, 0.2, a), p(edge, 0.2, b), p(edge, 0.09, b), p(edge, 0.09, a), [s, 0, 0], WINE, f.plain);
    }
  }
  block(g, x - 0.359, hub - 0.097, z - 0.097, x + 0.359, hub + 0.097, z + 0.097, GOLD, f.plain, 'Y');
}

function crane(view: CountryView, g: GeoBuilder, lit: GeoBuilder, pools: GeoBuilder, f: Finish, index: number, gantry: Gantry) {
  const { z, beam: h, face: front, lift, cab } = gantry;
  const bar = (a: V, b: V, width: number, c: RGB) => strut(g, a, b, width, c, f.plain, false);
  const box = (x: number, y: number, u: number, w: number, height: number, d: number, c: RGB, skip = '') =>
    block(g, x - w / 2, y, u - d / 2, x + w / 2, y + height, u + d / 2, c, f.plain, skip);
  const bulb = (x: number, y: number, u: number, w: number, height: number, d: number, warning = false) =>
    block(lit, x - w / 2, y, u - d / 2, x + w / 2, y + height, u + d / 2, WHITE, warning ? f.warning : f.warm, 'Y');
  const light = (x: number, u: number, radius: number, tint: RGB) =>
    pools.flat(x - radius, u - radius, x + radius, u + radius, Y + 0.012, { kind: 'unit' }, tint);

  for (const side of SIDES) {
    const x = X + side * RIVET_POST_X;
    // Bogies, the buffer skirt and the twin riveted legs. Expose the lattice
    // from the shops as well as from a car coming through the frame.
    for (const dz of [-1.02, 1.02]) roller(g, x, z + dz, f);
    box(x, Y + 0.283, z, 0.56, 0.19, 2.62, IRON, 'Y');
    box(x, 0.5, z, 0.93, 0.78, 2.95, RED);
    box(x, 1.26, z, 1, 0.17, 2.69, WINE, 'y');
    for (const dir of SIDES) {
      const leg = z + dir * 0.76, flange = z + dir * 0.97;
      box(x, 1.43, leg, 0.31, h - 1.43, 0.41, WINE, 'yY');
      box(x, 1.43, flange, 0.64, h - 1.43, 0.06, RED, dir < 0 ? 'yYz' : 'yYZ');
      const fore = flange + dir * 0.03;
      for (let i = 0; i < 6; i++) {
        const lo = 1.43 + (h - 1.43) * i / 6, hi = 1.43 + (h - 1.43) * (i + 1) / 6;
        face(g, [x - 0.32, lo, fore], [x - 0.32, hi, fore], [x + 0.32, hi, fore], [x + 0.32, lo, fore],
          [0, 0, dir], WHITE, f.web);
      }
      box(x, 1.43, leg - dir * 0.22, 0.5, h - 1.43, 0.06, LIP, 'yY');
      const rear = z + dir * 1.482;
      board(g, x, 0.58, rear, dir, 0.88, 0.55, f.stripe);
      board(g, x, 2.38, flange + dir * 0.042, dir, 0.59, 0.61, f.numbers[index]!);
      const edge = x + dir * 0.474, start = z + dir * 1.28, end = z - dir * 1.28;
      face(g, [edge, 0.61, start], [edge, 0.61, end], [edge, 1.16, end], [edge, 1.16, start], [dir, 0, 0], WHITE, f.apron);
      for (const u of [1.52, h - 0.81]) {
        const plate = flange + dir * 0.053;
        box(x, u, plate, 0.69, 0.7, 0.06, LIP);
        for (const dx of [-0.26, 0.26]) for (const dy of [0.12, 0.58]) {
          box(x + dx, u + dy - 0.037, plate + dir * 0.046, 0.075, 0.074, 0.044, WINE, dir < 0 ? 'Z' : 'z');
        }
      }
    }
    const bays = 6;
    for (let i = 0; i < bays; i++) {
      const a = 1.43 + (h - 1.43) * i / bays, b = 1.43 + (h - 1.43) * (i + 1) / bays;
      const s = i % 2 ? 0.57 : -0.57;
      bar([x, a, z - s], [x, b, z + s], 0.17, RED);
      if (i) box(x, a - 0.06, z, 0.32, 0.12, 1.1, WINE);
    }
    // Shielded yellow work lights on arms, with a matching wet reflection.
    const arm = x - side * 0.94;
    bar([x, 4.54, z], [arm, 5.24, z], 0.073, RED);
    box((x + arm) / 2, 5.26, z, 1.07, 0.08, 0.22, WINE);
    box(arm, 4.98, z, 0.71, 0.29, 0.62, IRON);
    box(arm, 4.96, z, 0.73, 0.063, 0.64, GOLD);
    bulb(arm, 4.86, z, 0.59, 0.1, 0.52);
    light(arm - side * 1.17, z, 4.44, [1.25, 0.68, 0.32]);
    if (!view.software) view.city.wet.fixtures.push({ x: arm, y: 4.91, z, nx: -side, nz: 0, color: [0.58, 0.28, 0.11], size: 0.58 });

    // One open face reveals the truss. A double lip and rivet plates frame
    // the enamel on the outer face. The crane number repeats at eye level.
    const rail = z + side * 0.89;
    for (const y of [h, h + 2.02]) {
      box(X, y, rail, 12.36, 0.29, 0.39, RED);
      box(X, y + 0.26, rail, 12.38, 0.066, 0.47, LIP);
    }
    const n = 8, w = 2 * RIVET_POST_X / n;
    for (let i = 0; i < n; i++) {
      const a = X - RIVET_POST_X + i * w, b = a + w;
      bar([a, h + (i % 2 ? 2.12 : 0.17), rail], [b, h + (i % 2 ? 0.17 : 2.12), rail], 0.18, RED);
      if (i % 2 === 0) box(a, h + 0.31, rail, 0.14, 1.71, 0.2, WINE);
    }
    box(x, h + 0.3, z, 0.56, 1.73, 2.04, RED);
    box(x, h + 2.31, z, 0.48, 0.19, 0.48, IRON);
    bulb(x, h + 2.49, z, 0.29, 0.24, 0.29, true);
  }
  // A steel service deck ties the two trusses together. The operator's
  // cabin and the amber guard rail lie opposite the suspended load.
  box(X, h + 0.156, z, 12.26, 0.128, 1.63, WINE);
  box(X, h + 2.23, z, 12.2, 0.125, 1.94, WINE);
  for (let i = -2; i <= 2; i++) box(X + i * 2.23, h + 0.19, z, 0.15, 0.16, 1.95, RED);
  const rail = z - front * 0.8;
  for (let i = -4; i <= 4; i++) box(X + i * 1.46, h + 2.33, rail, 0.064, 0.92, 0.064, IRON, 'yY');
  for (const y of [h + 2.8, h + 3.23]) box(X, y, rail, 11.78, 0.064, 0.072, GOLD);
  box(cab, h - 2.24, z, 1.89, 0.13, 2.04, IRON);
  box(cab, h - 2.11, z, 1.79, 0.46, 1.9, GOLD, 'y');
  box(cab, h - 1.65, z, 1.74, 1.44, 1.85, IRON);
  box(cab, h - 0.23, z, 1.92, 0.25, 2.04, RED);
  for (const dir of SIDES) {
    board(lit, cab, h - 1.56, z + dir * 0.94, dir, 1.52, 1.22, f.glass);
    box(cab, h - 1.59, z + dir * 0.96, 0.078, 1.28, 0.06, IRON);
    const side = cab + dir * 0.88;
    face(lit, [side, h - 1.56, z - 0.76], [side, h - 1.56, z + 0.76], [side, h - 0.34, z + 0.76],
      [side, h - 0.34, z - 0.76], [dir, 0, 0], WHITE, f.glass);
  }
  const ladder = X + front * (RIVET_POST_X - 0.36), climb = z - front * 0.62;
  for (const d of SIDES) box(ladder, 2.47, climb + d * 0.237, 0.061, h - 3.77, 0.061, GOLD);
  for (let y = 2.7; y < h - 1.32; y += 0.36) box(ladder, y, climb, 0.055, 0.056, 0.47, STEEL, 'zZ');
  box(X, h + 0.057, z, 1.93, 0.105, 0.67, IRON);
  const field = z + front * 1.064;
  box(X, h + 0.12, field, 9.6, 2.09, 0.15, IRON);
  board(lit, X, h + 0.14, field + front * 0.082, front, 9.56, 2.05, f.sign);
  view.city.overhangs.add(X - 6.18, z - 1.12, X + 6.18, z + 1.12, h);

  // The trolley carries a pair of wire ropes, a brass pulley block and an
  // open hook. Both are parked clear of the view down the clock axis.
  for (const dir of SIDES) {
    box(lift + dir * 0.79, h - 0.51, z, 0.23, 0.55, 2.04, WINE);
    bar([lift + dir * 0.58, h - 0.68, z], [lift + dir * 0.25, h - 3.19, z], 0.05, IRON);
    board(g, lift, h - 0.74, z + dir * 0.794, dir, 1.97, 0.48, f.stripe);
  }
  box(lift, h - 0.8, z, 2, 0.61, 1.57, IRON);
  box(lift, h - 3.49, z, 0.74, 0.57, 0.45, GOLD);
  box(lift, h - 3.34, z, 0.31, 0.26, 0.51, IRON);
  hook(g, lift, h, z, f);
  bulb(X, h, z, 1.63, 0.066, 0.5);
  light(X, z, 7.52, [0.38, 0.24, 0.122]);
}

export function buildRivetYard(view: CountryView): void {
  const f = finish();
  const g = new GeoBuilder(true), lit = new GeoBuilder(), pools = new GeoBuilder(true);
  paving(g, f);
  for (const [index, gantry] of RIVET_GANTRIES.entries()) crane(view, g, lit, pools, f, index, gantry);
  const map = f.atlas.texture(), emissiveMap = f.atlas.texture(true);
  const steel = view.city.wet.patch(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.66, metalness: 0.11 }));
  const signs = new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffffff });
  const glow = radialTexture(t => (1 - t * t) ** 2.5);
  const spill = new THREE.MeshBasicMaterial({ map: glow, vertexColors: true, blending: THREE.AdditiveBlending,
    transparent: true, opacity: 0, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  view.city.kitTextures.push(map, emissiveMap, glow);
  view.city.materials.signs.push(signs);
  view.add(g.build(), steel, { name: 'rivet-yard', shadow: true, split: false });
  view.add(lit.build(), signs, { name: 'rivet-lights', receive: false, split: false });
  view.add(pools.build(), spill, { name: 'rivet-spill', receive: false, split: false });
  view.city.detailed({
    update() {
      const night = view.city.nightU.night.value;
      spill.visible = night > 0.01;
      spill.opacity = 0.115 * night;
    },
  });
}
