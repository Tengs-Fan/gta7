// The old wharf, from the yard gate on Cedar Street to the alley behind the presses.
// Paint, timber, truss work and fastening plates share the quay's coloured trim.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { FREIGHT, GANTRY, GLASS_GAP, INLET_LOTS, INLET_PARKING, INLET_STREET_TREES, KILN_STALLS, TIDEGLASS, WORKSHOPS, YARD_LANES } from '../../world/country/inlet';
import { rectRange, setGroundAttribute } from '../city/surfaces';
import { prism } from '../city/rooftops';
import { buildKilnMarket } from './kilnMarket';
import type { CreekSigns } from './creekSigns';
import { kilnPrints } from './kilnPrints';
import { tube } from '../city/parks';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { radialTexture } from '../textures/misc';
import { weathered } from './westFronts';
import type { CountryView } from './index';
import { Atlas, boxC, face, type V } from './parts';

const IRON: RGB = [0.045, 0.084, 0.087];
const MINT = weathered([0.062, 0.35, 0.335]);
const OCHRE = weathered([0.97, 0.36, 0.046]);
const WARM: RGB = [0.87, 0.76, 0.52];
const WHITE: RGB = [1, 1, 1];
const UNIT = { kind: 'unit' } as const;
const UP: V = [0, 1, 0];
const Y = CURB_H + 0.027;

// Readable at speed. Past the sign, the shoulder stripes funnel into the steel deck.
function gate(view: CountryView, trim: GeoBuilder): void {
  const { x, z, half, post, clearance, top } = GANTRY;
  const atlas = new Atlas(576);
  const band = atlas.band(288, ctx => {
    const glow = ctx.canvas.width < 1024;
    ctx.fillStyle = glow ? '#000' : '#102831';
    ctx.fillRect(0, 0, 1024, 288);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#da5620';
    ctx.strokeRect(10, 10, 1004, 268);
    for (const i of [0, 1, 2]) {
      ctx.fillStyle = ['#f17627', '#f4ae45', '#ffda92'][i]!;
      const y = 185 - i * 61;
      ctx.beginPath();
      ctx.moveTo(46, y + 36); ctx.lineTo(112, y - 7); ctx.lineTo(178, y + 36);
      ctx.lineTo(178, y + 76); ctx.lineTo(112, y + 31); ctx.lineTo(46, y + 76); ctx.fill();
    }
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffefca';
    ctx.font = '143px Anton, Impact, sans-serif';
    ctx.fillText('GLASS GAP', 217, 154, 504);
    ctx.fillStyle = glow ? '#ed721d' : '#ff972e';
    ctx.fillRect(767, 28, 222, 232);
    ctx.fillStyle = '#10191f';
    ctx.textAlign = 'center';
    ctx.font = '134px Anton, Impact, sans-serif';
    ctx.fillText('150', 878, 112, 177);
    ctx.font = '700 55px Rajdhani, sans-serif';
    ctx.fillText('KM/H', 878, 219);
  }, true);
  const home = atlas.board([['CEDAR HARBOUR', 134, '#ffe7bd'], ['PACIFIC WAY    /    RAVEN HEAD', 49, '#84dcce']], '#163134', 288, '#56a299', true);
  const g = new GeoBuilder();
  const board = (d: number, [v, w]: [number, number]) => {
    const l = x - d * half, r = x + d * half, a = z + d * (post + 0.02);
    face(g, [l, clearance, a], [r, clearance, a], [r, top, a], [l, top, a], [0, 0, d], WHITE,
      [0.001, v + 0.003, 0.999, v + 0.003, 0.999, w - 0.003, 0.001, w - 0.003]);
  };
  board(-1, band);
  board(1, home);
  const map = atlas.texture();
  const sign = new THREE.MeshStandardMaterial({ map, emissiveMap: atlas.texture(true), emissive: 0xffffff, roughness: 0.86 });
  view.city.kitTextures.push(map);
  view.city.materials.facadeWalls.push(sign);
  view.add(g.build(), sign, { name: 'glass-gap-sign', split: false });
  view.city.overhangs.add(x - half, z - post, x + half, z + post, clearance);
  boxC(trim, x - half, clearance, z - post, x + half, top, z + post, IRON, true);
  for (const a of [x - half, x + half]) {
    boxC(trim, a - post, CURB_H, z - post, a + post, 0.65, z + post, IRON);
    for (const b of [-1, 1]) for (const c of [-1, 1]) {
      const px = a + b * 0.26, pz = z + c * 0.26;
      boxC(trim, px - 0.065, 0.65, pz - 0.065, px + 0.065, top + 0.12, pz + 0.065, MINT);
      for (let i = 0; i < 8; i++) {
        const y = 0.64 + i * 1.15;
        tube(trim, [px, y, pz], [a - b * 0.26, y + 1.12, pz], 0.047, 0.047, 4, MINT);
      }
    }
    for (let i = 0; i < 8; i++) {
      const y = 0.65 + i * 0.22;
      boxC(trim, a - post, y, z - post, a + post, y + 0.22, z + post, i % 2 ? IRON : OCHRE);
    }
    boxC(trim, a - 0.43, top + 0.12, z - 0.43, a + 0.43, top + 0.28, z + 0.43, OCHRE, true);
  }
}

function paving(view: CountryView, trim: GeoBuilder): void {
  const g = new GeoBuilder();
  const x = GLASS_GAP.x;
  const ground = view.city.ground;
  const ranges = [...YARD_LANES, ...INLET_LOTS].map(({ minX, minZ, maxX, maxZ }) => {
    const start = g.vertexCount;
    g.flat(minX, minZ, maxX, maxZ, CURB_H + 0.017, { kind: 'world', scale: ground.tile('lot') });
    return rectRange(start, g.vertexCount, [minX, minZ, maxX, maxZ]);
  });
  const surface = ground.patch(view.city.wet.patch(ground.material('lot')), 'lot');
  view.add(setGroundAttribute(g.build(), ranges), surface, { name: 'kiln-alley', split: false });
  for (const { x, z, heading } of INLET_PARKING) {
    const end = x + 3.17 * Math.sign(heading);
    trim.flat(end - 0.09, z - 2, end + 0.09, z + 2, Y, UNIT, OCHRE);
    trim.flat(x - 3.16, z - 2.04, x + 3.16, z - 1.92, Y, UNIT, WARM);
    if (z === 533) trim.flat(x - 3.16, z + 1.96, x + 3.16, z + 2.08, Y, UNIT, WARM);
  }

  for (const d of [-1, 1]) {
    const stripe = (a: number, b: number, col: RGB) => {
      const p = x + 4.18 * d;
      trim.flat(p - 0.084, a, p + 0.084, b, Y, UNIT, col);
    };
    stripe(-25.8, 10, WARM);
    stripe(222, 279.8, OCHRE);
    stripe(351, 400, MINT);
    for (let z = 225; z < 279; z += 3.6) {
      const p = x + 4.63 * d;
      trim.flat(p - 0.22, z, p + 0.22, z + 0.62, Y, UNIT, WARM);
    }
    for (const z of [135, 139, 190, 194, 230, 236, 247, 252, 257, 265, 269, 273, 276, 355, 360, 365]) {
      const y = z < 200 ? 0.035 : Y;
      const size = z < 200 ? 1.35 : 3.4;
      // The advance notices fit in the southbound lane. Over the water, the paint changes to jade.
      const a = z < 200 ? x - 2.45 : x;
      const t = a + d * size;
      face(trim, [a, y, z + size * 0.6], [t, y, z], [t, y, z + 0.72], [a, y, z + size * 0.6 + 0.72], UP, z < 300 ? OCHRE : MINT);
    }
    for (let z = 414; z < 488; z += 4) if (Math.abs(z - 452) > 7) stripe(z, z + 2.3, WARM);
  }
}

// Two recessed steel rails run under all four crane legs. The sleepers and
// fastening plates are sunk into concrete, level with the road surface.
function tracks(g: GeoBuilder): void {
  for (const z of [362, 372]) {
    for (let x = -3568; x < -3522; x += 1.32) {
      g.flat(x, z - 0.75, x + 0.28, z + 0.75, CURB_H + 0.006, UNIT, [0.24, 0.155, 0.092]);
      for (const dz of [-0.24, 0.24]) g.flat(x - 0.05, z + dz - 0.09, x + 0.33, z + dz + 0.09, CURB_H + 0.009, UNIT, IRON);
    }
    g.flat(-3569, z - 0.16, -3521, z + 0.16, CURB_H + 0.012, UNIT, IRON);
    g.flat(-3569, z - 0.092, -3521, z + 0.092, CURB_H + 0.015, UNIT, [0.42, 0.39, 0.33]);
    g.flat(-3569, z - 0.04, -3521, z + 0.03, CURB_H + 0.018, UNIT, [0.63, 0.6, 0.54]);
  }
}

function timber(g: GeoBuilder): void {
  const rng = new Rng(46210);
  for (const { minX: l, minZ: n, maxX: r, maxZ: s, layers } of FREIGHT) {
    for (let k = 0; k < layers; k++) {
      const y = CURB_H + k * 1.32;
      const stain: RGB = rng.pick([[0.43, 0.24, 0.11], [0.22, 0.129, 0.087], [0.56, 0.37, 0.21], [0.097, 0.23, 0.22]]);
      const batten = scaleRgb(stain, 1.32);
      for (let i = 0; i < 7; i++) {
        const a = y + 0.11 + i * 0.165;
        boxC(g, l + 0.04, a, n + 0.04, r - 0.04, a + 0.154, s - 0.04, scaleRgb(stain, rng.range(0.73, 1.12)));
      }
      boxC(g, l + 0.071, y, n + 0.071, r - 0.071, y + 1.29, s - 0.071, IRON);
      for (const a of [y, y + 1.2]) boxC(g, l, a, n, r, a + 0.12, s, batten);
      for (const x of [l + 0.06, r - 0.06]) for (const z of [n + 0.06, s - 0.06]) {
        boxC(g, x - 0.06, y + 0.12, z - 0.06, x + 0.06, y + 1.2, z + 0.06, batten);
      }
      for (const x of [l + 0.37, r - 0.37]) {
        boxC(g, x - 0.035, y, n - 0.002, x + 0.035, y + 1.324, s + 0.002, IRON);
      }
      // Shipping ticket and a pair of "this way up" marks.
      for (const z of [n + 0.01, s - 0.01]) {
        boxC(g, l + 0.47, y + 0.79, z - 0.01, l + 0.79, y + 1.01, z + 0.01, WARM);
        for (const x of [r - 0.62, r - 0.82]) {
          boxC(g, x - 0.025, y + 0.4, z - 0.01, x + 0.025, y + 0.78, z + 0.01, IRON);
          for (const d of [-1, 1]) tube(g, [x, y + 0.78, z], [x + d * 0.083, y + 0.67, z], 0.026, 0.026, 4, IRON);
        }
      }
    }
  }
}

// Four studio walls face the shortcut that runs through the middle of the point.
// A line of spots washes each print and strands of lanterns zigzag above the lane.
function printWalk(view: CountryView, frame: GeoBuilder): void {
  const prints = kilnPrints(view.software);
  view.city.kitTextures.push(prints.map);
  const faces = new GeoBuilder(), lamps = new GeoBuilder(true);
  for (const [id, b] of WORKSHOPS.slice(1, 5).entries()) {
    const d = b.maxX < GLASS_GAP.x ? 1 : -1;
    const x = d > 0 ? b.maxX : b.minX;
    const cz = (b.minZ + b.maxZ) / 2;
    const width = Math.min(20.2, (b.height - 2.85) * 4.4);
    const low = 0.78, high = low + width / 4.4;
    const a = cz - width / 2, bZ = cz + width / 2;
    const at = (z: number, y: number): V => [x + d * 0.223, y, cz + z * d];
    const h = width / 2;
    face(faces, at(h, low), at(-h, low), at(-h, high), at(h, high), [d, 0, 0], WHITE, prints.panel(id));
    const slat = (y0: number, y1: number, z0: number, z1: number, depth: number, c: RGB) =>
      boxC(frame, x - depth, y0, z0, x + depth, y1, z1, c, true);
    slat(low - 0.09, high + 0.07, a - 0.08, bZ + 0.08, 0.205, IRON);
    slat(low - 0.15, low - 0.07, a - 0.18, bZ + 0.18, 0.33, MINT);
    slat(high + 0.04, high + 0.16, a - 0.18, bZ + 0.18, 0.55, IRON);
    const led = x + d * 0.42;
    boxC(lamps, led - 0.068, high + 0.005, a, led + 0.068, high + 0.04, bZ, [1, 0.82, 0.48], true);
    for (const z of [a - 0.09, bZ + 0.09]) {
      slat(low - 0.09, high + 0.07, z - 0.05, z + 0.05, 0.25, IRON);
      for (let y = low + 0.11; y < high; y += 0.68) slat(y, y + 0.045, z - 0.018, z + 0.018, 0.261, WARM);
    }
  }
  const mat = new THREE.MeshStandardMaterial({ map: prints.map, emissiveMap: prints.map, emissive: 0xffead6, roughness: 0.92 });
  mat.onBeforeRender = () => { mat.emissiveIntensity = 0.08 + 0.59 * view.city.nightU.night.value; };
  view.add(faces.build(), mat, { name: 'kiln-print-walk', split: false });

  const bulbs: RGB[] = [[1, 0.66, 0.22], [0.09, 0.71, 0.82], [0.97, 0.2, 0.08], [1, 0.85, 0.59]];
  for (const [i, z] of [421, 430, 439, 446, 461, 470, 479].entries()) {
    const high = i < 4 ? 7.6 : 6.85;
    const point = (t: number): V => [GLASS_GAP.x - 6 + t * 12, high - 4 * 0.88 * t * (1 - t), z + (i % 2 ? 1 : -1) * (t - 0.5) * 3.3];
    for (let j = 0; j < 14; j++) {
      const pos = point(j / 14);
      tube(frame, pos, point((j + 1) / 14), 0.022, 0.022, 4, IRON);
      if (j === 0) continue;
      const [x, y, lz] = pos;
      prism(frame, x, lz, 0.084, 0.036, y - 0.126, y, 6, IRON);
      const c = bulbs[(j + i) % bulbs.length]!;
      prism(lamps, x, lz, 0.132, 0.07, y - 0.25, y - 0.126, 7, c);
      prism(lamps, x, lz, 0.02, 0.132, y - 0.37, y - 0.25, 7, c, false);
    }
  }
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true });
  lit.onBeforeRender = () => { lit.color.setScalar(0.81 + view.city.nightU.night.value * 2.85); };
  view.add(lamps.build(), lit, { name: 'kiln-lanterns', split: false, receive: false });
}

function pools(view: CountryView): void {
  const g = new GeoBuilder(true);
  const blob = (x: number, z: number, w: number, d: number, c: RGB) => g.flat(x - w, z - d, x + w, z + d, Y, UNIT, c);
  for (const [i, b] of WORKSHOPS.entries()) {
    const pitch = (b.maxX - b.minX) / b.bays;
    const z = b.south ? b.maxZ + 0.92 : b.minZ - 0.92;
    const col: RGB = i === 1 ? [0.22, 0.078, 0.02] : i === 4 ? [0.071, 0.093, 0.17] : [0.15, 0.085, 0.043];
    const first = Math.floor((b.bays - 1) / 2);
    for (let j = first; j < first + 2; j++) {
      const x = b.minX + (j + 0.5) * pitch;
      for (const s of [-1, 1]) blob(x + s * pitch * 0.215, z, pitch * 0.47, 5.6, col);
    }
  }
  for (const side of [-1, 1]) {
    const x = GLASS_GAP.x + 5.7 * side;
    for (const z of [432.5, 470.5]) {
      blob(x, z, 5, 15, side === 1 ? [0.053, 0.11, 0.153] : [0.155, 0.084, 0.047]);
    }
  }
  for (const z of [426, 437, 444, 462, 472, 480]) blob(GLASS_GAP.x, z, 8.8, 8.6, [0.038, 0.029, 0.018]);
  for (const stall of KILN_STALLS) {
    const x = (stall.minX + stall.maxX) / 2;
    blob(x, stall.minZ - 0.4, 6.4, 5.2, [0.21, 0.127, 0.071]);
  }
  for (const z of [367, 374, 381, 387]) blob(-3701, z, 3.6, 6.2, [0.132, 0.082, 0.041]);
  // SoftwareMaterials replaces the wet paving shader, so give the fallback
  // renderer the light in this existing lamp batch all the way round.
  if (view.software) {
    const { x, z, r } = TIDEGLASS;
    for (let i = -18; i < 18; i++) {
      const t = i * Math.PI / 18;
      blob(x - Math.cos(t) * (r + 2.1), z + Math.sin(t) * (r + 2.1), 7.9, 7.9,
        Math.abs(i) <= 2 ? [0.29, 0.138, 0.059] : [0.035, 0.15, 0.17]);
    }
  }
  for (const side of [-1, 1]) blob(GANTRY.x + side * GANTRY.half, GANTRY.z - 0.7, 4, 4, [0.29, 0.12, 0.024]);
  const light = new THREE.MeshBasicMaterial({
    vertexColors: true, map: radialTexture(d => (1 - d * d) ** 3, 64), transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  light.onBeforeRender = () => { light.opacity = view.city.nightU.night.value; };
  view.add(g.build(), light, { name: 'kiln-light', receive: false, split: false });
}

export function buildKilnYard(view: CountryView, trim: GeoBuilder, art: CreekSigns): void {
  paving(view, trim);
  tracks(trim);
  const yard = new GeoBuilder(true);
  gate(view, yard);
  buildKilnMarket(view, yard, art);
  timber(yard);
  printWalk(view, yard);
  for (const [x, z] of INLET_STREET_TREES) {
    boxC(trim, x - 0.84, CURB_H, z - 0.84, x + 0.84, CURB_H + 0.022, z + 0.84, IRON);
    boxC(trim, x - 0.69, CURB_H, z - 0.69, x + 0.69, CURB_H + 0.03, z + 0.69, [0.094, 0.062, 0.041]);
  }
  for (const p of view.world.layout.props) {
    if (p.kind === 'tree' && p.x < -3150 && Math.abs(Math.abs(p.z - 406) - 9.6) < 0.01) {
      boxC(trim, p.x - 0.82, CURB_H, p.z - 0.82, p.x + 0.82, CURB_H + 0.017, p.z + 0.82, IRON);
    }
  }
  view.add(yard.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.83 }), { name: 'kiln-freight', shadow: true, split: false });
  pools(view);
}
