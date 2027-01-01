// Southbank. Three timber spans under standing-seam copper and a four-faced harbour clock.
// A single sheet for both the building and its merchants. The hall and counter lights use
// the same vertex lighting as Lantern Lane, with no individual WebGL lights.
import { weathered } from './westFronts';
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import {
  AWNING_HALF, MARKET, MARKET_PARK, MARKET_POSTS, MARKET_ROOFS, MARKET_STALLS, PARK_PATHS, PLAZA_TREES, SUNWARD,
} from '../../world/country/westPlaza';
import { Flats } from '../city/flats';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { block, face, strut, texel, type V } from '../setPieceModels';
import { bakedSheet, canvas, radialTexture } from '../textures/misc';
import { bakeStall, stallMaterial } from './cedarStalls';
import type { Camera, CountryView } from './index';

const { x: X, z: Z } = MARKET;
const TAU = 2 * Math.PI;
const sides = [-1, 1] as const;
const PAVE = CURB_H + 0.014;
const white: RGB = [1, 1, 1];
const iron: RGB = [0.029, 0.056, 0.058], zinc: RGB = [0.24, 0.27, 0.27];
const gold: RGB = [0.68, 0.39, 0.105], straw: RGB = [0.92, 0.75, 0.46];
const red = weathered([0.67, 0.087, 0.04], 0.75), pine = weathered([0.024, 0.16, 0.14]);
// The roofs' copper has gone dull and the posts' cedar silver.
const jade = weathered([0.095, 0.25, 0.2], 0.55), teal = weathered([0.052, 0.19, 0.155], 0.6);
const cedar = weathered([0.36, 0.2, 0.11], 0.62), oak = weathered([0.287, 0.156, 0.086], 0.75);
const bone: RGB = [0.88, 0.81, 0.615], lamp: RGB = [1, 0.74, 0.39];
type Tile = readonly [x: number, y: number, width: number, height: number];
const W = 2048, H = 1024;
const NAME: Tile = [0, 0, 1152, 228], CLOCK: Tile = [1152, 0, 400, 400];
const OCEAN: Tile = [0, 228, 576, 172], GROVE: Tile = [576, 228, 576, 172];
const TIMBER: Tile = [0, 608, 320, 416], COPPER: Tile = [320, 608, 512, 416];
const STONE: Tile = [832, 608, 512, 416], CANVAS: Tile = [1344, 608, 112, 108];
const PAPER: Tile = [1344, 716, 472, 96], GLASS: Tile = [1344, 812, 472, 116];
const AGGREGATE: Tile = [1344, 928, 276, 96], ORCHARD: Tile = [1816, 608, 232, 320];
const HONOUR: Tile = [1620, 928, 252, 96], BAG: Tile = [1872, 928, 108, 96];
const tag = (i: number): Tile => [1456 + i % 4 * 90, 608 + Math.floor(i / 4) * 54, 90, 54];
const bouquet = (i: number): Tile => [1552 + i % 4 * 124, Math.floor(i / 4) * 200, 124, 200];
const board = (i: number): Tile => [i % 6 * 341, 400 + Math.floor(i / 6) * 104, 341, 104];
type Stall = typeof MARKET_STALLS[number];
type Merchant = [label: string, tagline: string, paint: string, stripe: RGB];
const merchants: Record<Stall['stock'], Merchant[]> = {
  fish: [
    ['NET LOFT', 'PACIFIC  •  SEAFOOD', '#275775', [0.037, 0.21, 0.333]],
    ['RED BUOY', 'CATCH   OF   THE   DAY', '#8b362e', red],
  ],
  fruit: [
    ['SUNWARD', 'VALLEY   ORCHARD', '#944130', red],
    ['PLUM TREE', 'DRY   CREEK   FARM', '#552d5e', [0.346, 0.16, 0.315]],
  ],
  books: [
    ['TIDE TABLE', 'BOOKS   &   MAPS', '#45334e', [0.25, 0.11, 0.21]],
    ['SALISH INK', 'SECONDHAND   BOOKS', '#213f4f', [0.036, 0.164, 0.197]],
  ],
  flowers: [
    ['SALT + STEM', 'SOUTHBANK   FLOWERS', '#286152', jade],
    ['CRESS', 'POTTED   GREENS', '#4d5c22', [0.24, 0.34, 0.041]],
    ['GOLDENROD', 'FRESH   CUTS', '#8f4710', gold],
    ['SUNCREST', 'SPRING   BULBS', '#48253c', [0.426, 0.057, 0.151]],
    ['FIELD DAY', 'GARDEN   FLOWERS', '#174757', [0.018, 0.21, 0.261]],
    ['ALDER + ASH', 'WILD   BOUQUETS', '#624037', [0.435, 0.171, 0.094]],
  ],
};
const pitches = MARKET_STALLS.map((stall, i) => {
  const n = MARKET_STALLS.slice(0, i).filter(s => s.stock === stall.stock).length;
  const [label, tagline, paint, stripe] = merchants[stall.stock][n]!;
  return { ...stall, i, label, tagline, paint, stripe };
});

function uv([x, y, w, h]: Tile): number[] {
  const a = (x + 4) / W, b = (x + w - 4) / W, c = 1 - (y + h - 4) / H, d = 1 - (y + 4) / H;
  return [a, c, b, c, b, d, a, d];
}
const PLAIN = texel(2010 / W, 1 - 964 / H);
const TINT = PLAIN.slice(0, 6);
const GRAIN = uv(TIMBER);
const STANDING = uv(COPPER);

function marketSheet(): THREE.DataTexture {
  const [sheet, c] = canvas(W, H);
  const rng = new Rng(0x88a7);
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const ink = '#122f37', cream = '#fff2ce', brass = '#f6c773', fire = '#ef7248';
  const band = ([x, y, w, h]: Tile, color: string, draw: (w: number, h: number) => void) => {
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip();
    rect(0, 0, w, h, color);
    draw(w, h);
    c.restore();
  };
  const title = (s: string, x: number, y: number, size: number, color: string, max: number, font = 'Anton, sans-serif') => {
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = color; c.font = size + 'px ' + font;
    c.fillText(s, x, y, max);
  };
  const disk = (x: number, y: number, a: number, b: number, color: string, angle = 0) => {
    c.fillStyle = color; c.beginPath(); c.ellipse(x, y, a, b, angle, 0, TAU); c.fill();
  };
  const poly = (xy: number[], color: string) => {
    c.fillStyle = color; c.beginPath();
    for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
    c.closePath(); c.fill();
  };
  const inset = (w: number, h: number, d: number, color: string) => {
    c.lineWidth = 3; c.strokeStyle = color; c.strokeRect(d, d, w - 2 * d, h - 2 * d);
  };
  // A sun over two mountain ridges with the reflection broken into three bands.
  const badge = (x: number, y: number) => {
    disk(x, y - 14, 39, 39, fire);
    poly([x - 72, y + 19, x - 21, y - 31, x + 1, y - 9, x + 26, y - 39, x + 74, y + 19], cream);
    poly([x - 63, y + 19, x - 21, y - 18, x + 8, y + 5, x + 27, y - 25, x + 66, y + 19], ink);
    for (let i = 0; i < 3; i++) rect(x - 61 + i * 11, y + 26 + i * 10, 122 - i * 22, 5, brass);
  };
  band(NAME, ink, (w, h) => {
    inset(w, h, 11, brass);
    for (const x of [116, w - 116]) badge(x, 91);
    title('S O U T H B A N K', w / 2, 98, 117, cream, 715);
    for (const x of [52, w - 341]) rect(x, 181, 289, 4, brass);
    title('P U B L I C   M A R K E T', w / 2, 182, 42, brass, 421);
  });
  for (const [i, tile] of [OCEAN, GROVE].entries()) band(tile, i ? '#215750' : '#184269', (w, h) => {
    disk(104, 58, 45, 45, '#ffb759');
    if (i) {
      poly([0, 90, 65, 50, 101, 72, 154, 38, 242, 100, 0, 101], '#659577');
      for (let j = 0; j < 6; j++) {
        const x = 24 + 31 * j;
        for (let k = 0; k < 4; k++) {
          const y = 24 + (j % 3) * 8 + k * 19;
          poly([x - k * 6 - 10, y + 50, x, y, x + k * 6 + 10, y + 50], ink);
        }
      }
    } else {
      for (let k = 0; k < 4; k++) for (let j = 0; j < 6; j++) {
        disk(j * 41 - 10 * (k % 2), 88 + 24 * k, 32, 28, k % 2 ? '#4caca6' : '#2c727e');
      }
      // A leaping salmon.
      disk(114, 82, 64, 21, cream, -0.35);
      poly([69, 97, 26, 86, 43, 107, 32, 132, 74, 105], cream);
      disk(155, 66, 4, 4, ink);
      disk(116, 86, 39, 5, fire, -0.35);
    }
    title(i ? 'WOODLAND' : 'TIDEWATER', 385, 75, 76, cream, 324);
    title(i ? 'P R O D U C E   H A L L' : 'F I S H   H A L L', 385, 129, 29, brass, 314);
    inset(w, h, 10, brass);
  });
  band(CLOCK, '#183036', () => {
    for (const [r, color] of [[192, '#c88534'], [181, ink], [166, cream]] as const) disk(200, 200, r, r, color);
    for (let i = 0; i < 60; i++) {
      c.save(); c.translate(200, 200); c.rotate(i * TAU / 60);
      const hour = i % 5 === 0;
      rect(hour ? -4 : -1, -161, hour ? 8 : 2, hour ? 24 : 10, ink);
      c.restore();
    }
    for (const [label, x, y] of [['12', 200, 94], ['3', 305, 200], ['6', 200, 306], ['9', 95, 200]] as const) {
      title(label, x, y, 47, ink, 65);
    }
    title('SOUTHBANK', 200, 256, 16, '#9b451b', 110);
  });
  for (const { i, paint, label, tagline } of pitches) band(board(i), paint, (w, h) => {
    inset(w, h, 8, brass);
    title(label, w / 2, 45, 47, cream, 258);
    title(tagline, w / 2, 82, 19, brass, 262);
    for (const x of [26, 315]) disk(x, h / 2, 6, 6, brass);
  });

  // Moss and flower cards use transparent corners, with occupied silhouettes
  // through the centre so that mip levels remain full at sidewalk distance.
  const petals = ['#ff645e', '#ffc44a', '#f9f0ce', '#b37ae5'];
  for (let j = 0; j < 8; j++) band(bouquet(j), '#0000', (_w, h) => {
    // Fan stems out from one root. The spray tapers toward both edges so
    // that the individual cards don't read as solid square hedges in a row.
    const count = j < 4 ? 33 : j === 4 ? 47 : 25;
    for (let k = 0; k < count; k++) {
      const u = rng.range(-1, 1), x = 62 + u * 44;
      const y = rng.range(13, j < 4 ? 92 : 122) + u * u * 37;
      const base = 62 + u * (j < 4 ? 12 : 25);
      const color = rng.pick(['#326340', '#638334', '#9bb153', '#497336']);
      c.strokeStyle = color;
      c.lineWidth = j === 4 ? 2 : 3;
      c.beginPath(); c.moveTo(base, h); c.quadraticCurveTo(x, 121, x, y); c.stroke();
      const pairs = j === 5 ? 14 : 4;
      for (let i = 0; i < pairs; i++) {
        const t = i / pairs;
        const a = x + (base - x) * t * t, b = y + (h - y) * t;
        if (j === 4) continue;
        for (const d of sides) {
          const n = (j === 5 ? 0.5 + t * 0.93 : 1) * d;
          disk(a + 5 * n, b + 6, j === 5 ? 2 : 5, (j < 4 ? 10 : 13) * Math.abs(n), color, n * 0.79);
        }
      }
      if (j < 4 || (j === 6 && k % 3 === 0)) {
        for (let i = 0; i < 7; i++) disk(x + 6 * Math.cos(i * TAU / 7), y + 6 * Math.sin(i * TAU / 7), 4, 5, petals[j % 4]!);
        disk(x, y, 3.1, 3.1, '#ab4734');
      } else if (j === 7 && k % 3 === 0) {
        for (let i = 0; i < 14; i++) disk(x + (i % 2 ? 2 : -2), y + i * 3, 2 + i * 0.24, 4, i % 3 ? '#a078cd' : '#edb4d0');
      }
    }
  });

  band(TIMBER, '#ffdaaa', (w, h) => {
    for (let i = 0; i < 680; i++) {
      const x = rng.range(0, w), y = rng.range(-180, h), d = rng.range(2, 9);
      c.strokeStyle = i % 4 ? '#4f130619' : '#ffefd74d'; c.lineWidth = rng.range(0.4, 3.4);
      c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + d, y + 80, x - d, y + 123, x + d, y + 200); c.stroke();
    }
    for (let x = 0; x < w; x += 40) rect(x, 0, 2, h, '#3b241549');
  });
  band(COPPER, '#e6f9ef', (w, h) => {
    // Panels and rolled seams run down the roof, darkening along the solder.
    for (let i = 0; i < 11; i++) {
      const x = i * w / 11;
      rect(x, 0, w / 11, h, i % 2 ? '#3761731c' : '#89754b16');
      rect(x, 0, 5, h, '#14383368'); rect(x + 5, 0, 2, h, '#ffffffca');
      for (let k = 0; k < 250; k++) rect(x + rng.range(0, 45), rng.range(-80, h), rng.range(1, 5), rng.range(20, 163), k % 3 ? '#20515609' : '#fffbea28');
    }
    for (let i = 0; i < 2300; i++) disk(rng.range(0, w), rng.range(0, h), rng.range(1, 11), rng.range(3, 36), i % 2 ? '#8bd7ce13' : '#815e3410');
  });
  band(STONE, '#6f655b', () => {
    for (let k = 0; k < 8; k++) for (let i = -1; i < 4; i++) {
      const x = i * 128 + k % 2 * 64, y = k * 52, b = rng.int(181, 214);
      rect(x, y, 126, 50, 'rgb(' + b + ',' + (b - 9) + ',' + (b - 18) + ')');
      rect(x, y, 126, 2, '#ffffff60'); rect(x, y, 1.4, 50, '#65564644');
    }
  });
  band(CANVAS, '#fff8ec', (w, h) => {
    for (let i = 0; i < 5; i++) {
      rect(i * w / 5, 0, 1.5, h, '#64421e45');
      rect(i * w / 5 + 2, 0, 1, h, '#ffffffa0');
    }
  });
  for (const [i, label] of ['Gala', 'Apricot', 'Pear', 'Plum', 'Peach', 'Golden', 'Sockeye', 'Coho'].entries()) {
    band(tag(i), '#172720', (w, h) => {
      title(label, w / 2, h * 0.55, 25, cream, w - 16, 'serif');
      rect(16, 43, w - 32, 1, brass);
    });
  }
  band(HONOUR, '#294637', (w, h) => {
    inset(w, h, 7, brass);
    title('FRUIT BAG', 89, 37, 37, cream, 141);
    title('HONOUR  BOX', 89, 73, 20, brass, 141);
    title('$' + SUNWARD.price, 198, 53, 63, cream, 62);
  });
  band(BAG, '#e9be84', (w) => {
    disk(54, 37, 23, 21, '#a54022');
    disk(62, 15, 13, 5, '#344f32', -0.54);
    title('SUNWARD', w / 2, 76, 20, ink, w - 22);
  });
  band(PAPER, '#282926', (w, h) => {
    let x = 0;
    for (let i = 0; x < w; i++) {
      const height = rng.int(48, h), width = rng.int(6, 27);
      rect(x, h - height, width - 1, height, [ink, '#a64a32', '#946431', '#407a67', '#a98c67', '#7c3346'][i % 6]!);
      for (const y of [8, 16, 42, 54]) rect(x + 2, h - height + y, width - 6, y === 16 ? 12 : 4, '#ffdfa6a8');
      x += width;
    }
  });
  band(GLASS, '#67838c', (w, h) => {
    const gradient = c.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#203941'); gradient.addColorStop(0.38, '#b6d9d6');
    gradient.addColorStop(0.41, '#dfe5d1'); gradient.addColorStop(0.47, '#325462'); gradient.addColorStop(1, '#1e3134');
    c.fillStyle = gradient; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      rect(59 * i, 0, 6, h, ink); rect(59 * i + 6, 0, 2, h, '#e2f1e4');
      rect(59 * i, 0, 59, h, i === 3 || i === 6 ? '#f9bb6066' : '#8ecde310');
    }
    rect(0, 65, w, 4, ink);
  });
  // Stacks underneath the individually modelled fruit. A highlight, stem
  // and little recess in each crown still read from above the counters.
  band(ORCHARD, '#34281a', (w, h) => {
    for (let i = 0; i < 10; i++) for (let j = 0; j < 5; j++) {
      const x = (j + 0.5) * w / 5 + rng.range(-4, 4), y = (i + 0.5) * h / 10 + rng.range(-4, 4);
      const gradient = c.createRadialGradient(x - 6, y - 5, 4, x, y, 21);
      gradient.addColorStop(0, '#fff'); gradient.addColorStop(0.63, '#c3c5bd'); gradient.addColorStop(1, '#666');
      c.fillStyle = gradient; c.beginPath(); c.ellipse(x, y, 22, 17, 0, 0, TAU); c.fill();
      disk(x, y, 3, 2, '#291a11');
      disk(x - 6, y - 6, 5, 2, '#fff8ef', -0.31);
    }
  });
  band(AGGREGATE, '#beac8d', (w, h) => {
    for (let i = 0; i < 3800; i++) disk(rng.range(0, w), rng.range(0, h), 1.7, 1, i % 2 ? '#443a265c' : '#f7f2b662');
  });
  rect(1980, 928, 68, 96, '#fff');
  return bakedSheet(sheet);
}


type Light = [x: number, y: number, z: number, power: number];

// u increases to the viewer's right on any of the four faces.
function panel(g: GeoBuilder, tile: Tile, x: number, y: number, z: number, nx: number, nz: number,
  width: number, height: number, glow: number, color = white): void {
  const dx = nz * width / 2, dz = -nx * width / 2;
  g.seed = glow;
  face(g, [x - dx, y, z - dz], [x + dx, y, z + dz], [x + dx, y + height, z + dz], [x - dx, y + height, z - dz],
    [nx, 0, nz], color, uv(tile));
  g.seed = 0;
}

function lantern(g: GeoBuilder, x: number, y: number, z: number, r: number): void {
  g.seed = 2.9;
  block(g, x - r, y - r * 1.45, z - r, x + r, y + r * 1.35, z + r, lamp, PLAIN, 'Y');
  g.seed = 0;
  block(g, x - r * 1.34, y + r, z - r * 1.34, x + r * 1.34, y + r * 1.67, z + r * 1.34, iron, PLAIN);
  block(g, x - r * 1.1, y - r * 1.48, z - r * 1.1, x + r * 1.1, y - r * 1.24, z + r * 1.1, gold, PLAIN);
}

function columns(g: GeoBuilder): void {
  for (const { x, z, top } of MARKET_POSTS) {
    const tall = top > 7;
    block(g, x - 0.41, PAVE, z - 0.41, x + 0.41, 0.72, z + 0.41, zinc, uv(AGGREGATE), 'y');
    block(g, x - 0.35, 0.72, z - 0.35, x + 0.35, 0.96, z + 0.35, iron, PLAIN, 'y');
    block(g, x - 0.295, 0.96, z - 0.295, x + 0.295, top, z + 0.295, cedar, GRAIN, 'yY');
    for (const y of [1.03, 1.46, top - 0.95]) {
      block(g, x - 0.318, y, z - 0.318, x + 0.318, y + 0.116, z + 0.318, iron, PLAIN);
      for (const d of sides) block(g, x - 0.05, y + 0.01, z + d * 0.32 - 0.024, x + 0.05, y + 0.105, z + d * 0.32 + 0.024, gold, PLAIN);
    }
    for (const d of sides) {
      strut(g, [x, top - 2.45, z], [x, top - 0.72, z + d * 1.82], 0.21, cedar, GRAIN, false);
      if (tall || d === Math.sign(X - x)) {
        strut(g, [x, top - 2.32, z], [x + d * 1.77, top - 0.65, z], 0.22, oak, GRAIN, false);
      }
    }
  }
}

/** A continuous boarded soffit, ventilated ridge, bargeboards and folded green copper seams. */
function canopy(g: GeoBuilder, roof: typeof MARKET_ROOFS[number]): void {
  const { x, minX, minZ, maxZ, eave, ridge } = roof;
  const half = x - minX, high = x === X;
  const seams = high ? 7 : 6;
  for (const dir of sides) {
    const edge = x + dir * half;
    for (let k = 0; k < seams; k++) {
      const a = minZ + k * (maxZ - minZ) / seams, b = minZ + (k + 1) * (maxZ - minZ) / seams;
      face(g, [edge, eave, a], [edge, eave, b], [x, ridge, b], [x, ridge, a], [0, 1, 0],
        scaleRgb(high ? jade : teal, 0.96 + (k % 3) * 0.04), STANDING);
      g.seed = 0.115;
      face(g, [edge, eave - 0.26, a], [edge, eave - 0.26, b], [x, ridge - 0.26, b], [x, ridge - 0.26, a], [0, -1, 0], cedar, GRAIN);
      g.seed = 0;
      if (k) strut(g, [edge, eave, a], [x, ridge, a], 0.075, pine, PLAIN);
    }
    for (const z of [minZ, maxZ]) {
      strut(g, [edge, eave - 0.19, z], [x, ridge - 0.19, z], 0.425, pine, STANDING);
      strut(g, [edge, eave + 0.02, z], [x, ridge + 0.02, z], 0.126, gold, PLAIN);
    }
    block(g, edge - 0.19, eave - 0.35, minZ - 0.23, edge + 0.19, eave + 0.053, maxZ + 0.23, teal, STANDING);
    block(g, edge - 0.21, eave - 0.12, minZ - 0.25, edge + 0.21, eave, maxZ + 0.25, gold, PLAIN);
    const beam = x + dir * (high ? 10.7 : Math.sign(x - X) === dir ? 9.5 : 11.3);
    block(g, beam - 0.27, eave - 0.53, minZ, beam + 0.27, eave + 0.36, maxZ, cedar, GRAIN);
  }
  block(g, x - 0.3, ridge - 0.18, minZ - 0.22, x + 0.3, ridge + 0.18, maxZ + 0.22, pine, STANDING);
  const stations = high ? [-20, -12, -4, 4, 12, 20] : [-16, -6, 6, 16];
  for (const d of stations) {
    const z = Z + d, tie = eave - 0.47, nr = high ? 10.7 : 9.5;
    block(g, x - nr - (x > X ? 1.8 : 0), tie, z - 0.21, x + nr + (x < X ? 1.8 : 0), tie + 0.46, z + 0.21, cedar, GRAIN);
    strut(g, [x, tie, z], [x, ridge - 0.24, z], 0.23, iron, PLAIN);
    for (const side of sides) {
      const point = (u: number): V => [x + nr * side * u, ridge - 0.44 - (ridge - eave) * nr * u / half, z];
      strut(g, point(0), point(1), 0.346, oak, GRAIN);
      for (const k of [0.43, 0.78]) {
        strut(g, point(k), [x + nr * side * k, tie + 0.23, z], 0.115, iron, PLAIN, false);
        strut(g, point(k), [x + nr * side * (k - 0.36), tie + 0.23, z], 0.195, cedar, GRAIN, false);
      }
      const u = x + nr * side * 0.43;
      block(g, u - 0.245, tie - 0.062, z - 0.237, u + 0.245, tie + 0.54, z + 0.237, iron, PLAIN);
      block(g, u - 0.087, tie + 0.14, z - 0.257, u + 0.087, tie + 0.31, z + 0.257, gold, PLAIN);
    }
  }
  for (const end of sides) {
    const z = end < 0 ? minZ : maxZ;
    const low = high ? 6.31 : 4.15, w = high ? 17.4 : 10.2, h = high ? 3.46 : 2.87;
    const tile = high ? NAME : x < X ? GROVE : OCEAN;
    for (const d of sides) {
      const u = x + d * w * 0.41;
      strut(g, [u, low, z], [u, ridge - (ridge - eave) * w * 0.41 / half - 0.15, z], 0.164, iron, PLAIN);
    }
    block(g, x - w / 2 - 0.15, low - 0.13, z - 0.197, x + w / 2 + 0.15, low + h + 0.16, z + 0.197, gold, GRAIN);
    for (const d of sides) panel(g, tile, x, low, z + d * 0.203, 0, d, w, h, 0.84);
    // Outer edge ladder lights. The polished rails read as a thin brass line at a distance.
    for (let i = -5; i <= 5; i++) {
      const u = x + i * w / 11;
      g.seed = 2.4;
      block(g, u - 0.066, low - 0.18, z - 0.07, u + 0.066, low - 0.12, z + 0.07, lamp, PLAIN, 'Y');
      g.seed = 0;
    }
  }
}

// Clerestory bays between the low roofs and the raised spine. Leave alternating
// lights open so a player sees sky through the lattice from the far side.
function clerestory(g: GeoBuilder, bulbs: GeoBuilder, lights: Light[]): void {
  for (const side of sides) {
    const x = X + 10.7 * side;
    for (let i = -2; i <= 2; i++) {
      const z = Z + 8 * i;
      for (const d of sides) {
        const a = z + d * 1.99;
        if (d * side < 0) {
          for (const nx of sides) panel(g, GLASS, x + nx * 0.05, 6.26, a, nx, 0, 3.8, 2.27, 0.25);
        } else strut(g, [x, 6.23, a - 1.95], [x, 8.58, a + 1.95], 0.13, oak, GRAIN);
        block(g, x - 0.145, 6.13, z + 2 * d - 0.06, x + 0.145, 8.56, z + 2 * d + 0.06, iron, PLAIN);
      }
    }
  }
  // Strings sag between the columns, open in the middle to frame the two bridge approaches.
  for (const d of [-20, -4, 4, 20]) {
    const z = Z + d;
    const cord = (i: number): V => [X + 1.31 * i, 6.05 + 0.016 * i ** 2, z];
    for (let i = -8; i < 8; i++) {
      const [x, y] = cord(i);
      strut(bulbs, cord(i), cord(i + 1), 0.036, iron, PLAIN, false);
      if (i === -8) continue;
      strut(bulbs, [x, y, z], [x, y - 0.2, z], 0.059, iron, PLAIN, false);
      bulbs.seed = 3.5;
      block(bulbs, x - 0.075, y - 0.295, z - 0.075, x + 0.075, y - 0.163, z + 0.075, lamp, PLAIN);
      bulbs.seed = 0;
    }
    for (const k of [-7, 0, 7]) lights.push([X + k, 5.8, z, 2.15]);
  }
  for (const x of [X - 22, X, X + 22]) {
    const y = x === X ? 6.32 : 4.34;
    for (const dz of (x === X ? [-12, 12] : [-16, -6, 6, 16])) {
      strut(g, [x, y, Z + dz], [x, y + (x === X ? 2.4 : 1.21), Z + dz], 0.082, iron, PLAIN, false);
      lantern(g, x, y, Z + dz, 0.24);
      lights.push([x, y, Z + dz, 5.6]);
    }
  }
}

type Hand = { first: number; dirX: number; dirZ: number; hour: boolean };

function clockTower(g: GeoBuilder, hands: Hand[]): void {
  const z = MARKET.clock.z + 2.55, y = MARKET.clock.y;
  block(g, X - 2.55, 12.72, z - 2.55, X + 2.55, 19.11, z + 2.55, pine, STANDING, 'yY');
  for (const side of sides) {
    for (const [nx, nz] of [[side, 0], [0, side]] as const) {
      panel(g, CLOCK, X + nx * 2.566, y - 2.285, z + nz * 2.566, nx, nz, 4.57, 4.57, 1.25);
      for (const hour of [true, false]) {
        hands.push({ first: g.vertexCount, dirX: nx, dirZ: nz, hour });
        // These vertices rotate in the same buffer and draw as the clock dial.
        panel(g, [1986, 936, 56, 64], X + nx * 2.59, y - 0.2, z + nz * 2.59, nx, nz, 0.143, 1.56, 0.1, iron);
      }
    }
    for (const d of sides) {
      const x = X + side * 2.46, a = z + d * 2.46;
      block(g, x - 0.22, 12.54, a - 0.22, x + 0.22, 19.28, a + 0.22, oak, GRAIN);
    }
  }
  for (const [h, r] of [[13.89, 2.77], [19.04, 2.82]] as const) {
    block(g, X - r, h, z - r, X + r, h + 0.23, z + r, gold, GRAIN);
  }
  for (const [x, a, h, r] of [[X, z, 19.35, 3.14], [X, Z + 12, 15.14, 1.95],
    [X - 22, Z, 10.25, 1.65], [X + 22, Z, 10.25, 1.65]] as const) {
    if (x !== X || a !== z) {
      block(g, x - r * 0.75, h - 1.96, a - r * 0.75, x + r * 0.75, h, a + r * 0.75, iron, GRAIN);
      for (let i = 0; i < 4; i++) {
        const y = h - 0.2 * (i + 1);
        block(g, x - r * 0.78, y, a - r * 0.78, x + r * 0.78, y + 0.115, a + r * 0.78, cedar, GRAIN);
      }
    }
    const corner = (i: number, d: number): V => [x + d * (i % 3 === 0 ? -1 : 1), h + (r - d) * 0.67, a + (i < 2 ? -d : d)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face(g, corner(i, r), corner(j, r), corner(j, 0.19), corner(i, 0.19), [0, 1, 0], jade, STANDING);
      strut(g, corner(i, r), corner(i, 0.19), 0.114, pine, PLAIN);
    }
    block(g, x - r, h - 0.117, a - r, x + r, h, a + r, gold, PLAIN);
    block(g, x - 0.195, h + (r - 0.25) * 0.67, a - 0.195, x + 0.195, h + r * 0.67 + 0.16, a + 0.195, pine, PLAIN);
    strut(g, [x, h + r * 0.67, a], [x, h + r * 0.67 + 1.12, a], 0.092, gold, PLAIN);
  }
}

// Three interlocking cards instead of a plane that turns to follow the viewer.
function leaves(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, i: number, angle: number): void {
  const count = i < 4 ? 6 : 4;
  for (let k = 0; k < count; k++) {
    const a = angle + k * TAU / count;
    panel(g, bouquet(i), x, y, z, Math.sin(a), Math.cos(a), w, h, i < 4 ? 0.16 : 0);
  }
}

function pot(g: GeoBuilder, x: number, y: number, z: number, r: number, h: number, color: RGB): void {
  const p = (i: number, q: number, v: number): V => [x + r * q * Math.sin(i * TAU / 7), y + h * v, z + r * q * Math.cos(i * TAU / 7)];
  for (let i = 0; i < 7; i++) {
    g.quad(...p(i, 0.76, 0), ...p(i + 1, 0.76, 0), ...p(i + 1, 1, 0.92), ...p(i, 1, 0.92), PLAIN, color);
    g.quad(...p(i, 1.04, 0.89), ...p(i + 1, 1.04, 0.89), ...p(i + 1, 1.04, 1), ...p(i, 1.04, 1), PLAIN, gold);
    g.tri(...p(i, 1.04, 1), ...p(i + 1, 1.04, 1), x, y + h, z, TINT, oak);
  }
}

// Sunward stays open at night. Behind a coin slot in the counter is a row of
// sealed paper bags ready for collection.
function honestyBox(g: GeoBuilder, x: number, z: number): void {
  const faceZ = z + 1.206;
  block(g, x - 0.445, 1.13, z + 0.77, x + 0.445, 1.48, faceZ, pine, PLAIN, 'y');
  block(g, x - 0.46, 1.48, z + 0.76, x + 0.46, 1.512, faceZ + 0.01, gold, PLAIN);
  block(g, x - 0.134, 1.512, z + 1.004, x + 0.134, 1.518, z + 1.058, iron, PLAIN, 'y');
  panel(g, HONOUR, x, 1.141, faceZ + 0.006, 0, 1, 0.857, 0.326, 0.93);
  for (const side of sides) for (const off of [0, 1]) {
    const u = x + 0.202 * side, a = z + 0.31 - off * 0.56;
    const h = 1.74 - off * 0.064 - 0.038 * side;
    block(g, u - 0.178, 1.13, a - 0.15, u + 0.178, h, a + 0.15, straw, GRAIN, 'y');
    block(g, u - 0.183, h - 0.008, a - 0.13, u + 0.183, h + 0.055, a + 0.137, bone, PLAIN);
    panel(g, BAG, u, h - 0.258, a + 0.154, 0, 1, 0.265, 0.233, 0.18);
  }
}

const fruit: RGB[] = [red, gold, [0.47, 0.63, 0.064], [0.28, 0.061, 0.082], [0.96, 0.298, 0.034], [0.739, 0.77, 0.13]];

// Just the uppermost pieces. A dimpled crown, narrow pear neck and an
// occasional stem with a leaf folded along its vein break up the silhouette.
function orchard(g: GeoBuilder, x: number, z: number, item: number, k: number, rng: Rng): void {
  const pear = item === 2, radius = rng.range(0.074, 0.1) * (item === 3 ? 0.83 : 1);
  const h = radius * rng.range(0.96, 1.17) * (pear ? 1.42 : 1);
  const color = scaleRgb(fruit[item]!, rng.range(0.78, 1.2)), y = 1.33 + radius * 0.53;
  const angle = rng.range(0, TAU);
  const ring = (n: number, q: number, v: number): V => {
    const a = angle + n * TAU / 7;
    return [x + radius * q * Math.sin(a), y + h * v, z + radius * q * Math.cos(a)];
  };
  const crown = y + h;
  for (let n = 0; n < 7; n++) {
    const a = ring(n, 1, 0), b = ring(n + 1, 1, 0);
    const c = ring(n, pear ? 0.64 : 0.88, 0.56), d = ring(n + 1, pear ? 0.64 : 0.88, 0.56);
    const e = ring(n, pear ? 0.32 : 0.49, 0.96), f = ring(n + 1, pear ? 0.32 : 0.49, 0.96);
    g.quad(...ring(n, 0.77, -0.6), ...ring(n + 1, 0.77, -0.6), ...b, ...a, PLAIN, scaleRgb(color, 0.49));
    g.quad(...a, ...b, ...d, ...c, PLAIN, color);
    g.quad(...c, ...d, ...f, ...e, PLAIN, scaleRgb(color, n === 0 ? 1.53 : 1.13));
    g.tri(...e, ...f, x, crown - 0.014, z, TINT, scaleRgb(color, 0.72));
  }
  if (k % 2 === 0) return;
  const tip = ring(0, 0.85, 1.36), root: V = [x, crown - 0.011, z];
  g.tri(...root, ...tip, ...ring(0.83, 0.5, 1.09), TINT, [0.16, 0.28, 0.033]);
  g.tri(...root, ...ring(-0.72, 0.47, 1.22), ...tip, TINT, [0.25, 0.42, 0.07]);
}

/** The small things are in a separate, near-only batch. Keep the big coloured
 * masses of the goods in the frame draw so the stalls stay stocked from afar. */
function loadCart(g: GeoBuilder, fine: GeoBuilder, stall: typeof MARKET_STALLS[number], rng: Rng): void {
  const { x, z, half, stock } = stall;
  const r = half - 0.17;
  if (stock === 'flowers' || stock === 'books') {
    // Leave a sight line between shopper and seller, and room for the till.
    const u = stock === 'flowers' ? x + 0.28 : x + 1.72;
    block(fine, u - 0.22, 1.13, z - 0.22, u + 0.22, 1.28, z + 0.22, iron, PLAIN, 'y');
    block(fine, u - 0.075, 1.28, z - 0.05, u + 0.075, 1.38, z + 0.05, zinc, PLAIN);
    block(fine, u - 0.165, 1.38, z - 0.035, u + 0.165, 1.59, z + 0.035, iron, PLAIN);
    block(fine, u - 0.148, 1.40, z - 0.037, u + 0.148, 1.57, z + 0.037, teal, PLAIN, 'xyXY');
  }
  if (stock === 'flowers') {
    const step = r * 2 / 8;
    const first = rng.int(0, 3);
    for (const d of sides) for (let i = 0; i < 8; i++) {
      if (i === 3 || i === 4) continue;
      const u = x - r + (i + 0.5) * step, a = z + d * rng.range(0.47, 0.83);
      const k = (i + first + (d < 0 ? 2 : 0)) % 4;
      pot(fine, u, 1.13, a, 0.224, 0.36, i % 2 ? zinc : pine);
      leaves(g, u, 1.31, a, 0.715, rng.range(0.62, 1.17), k, rng.range(0, 2));
    }
  } else if (stock === 'books') {
    // Clothbound atlases, a bookcase facing each aisle and two stacks of folded charts.
    const rack = r - 0.875;
    block(g, x - r, 1.12, z - 0.38, x + r - 1.75, 2.25, z + 0.38, oak, GRAIN);
    for (const side of sides) for (let i = 0; i < 3; i++) {
      const a = z + side * 0.389;
      for (const d of sides) panel(g, PAPER, x - 0.875 + d * rack / 2, 1.155 + i * 0.36, a, 0, side, rack - 0.12, 0.31, 0.165);
      for (let k = 0; k < 5 + i % 2; k++) {
        const u = x - r + 0.46 + k * (r * 2 - 0.87) / 6 + rng.range(-0.08, 0.08);
        const y = 1.13 + i * 0.08, a = z + 0.78 * side;
        block(fine, u - 0.29, y, a - 0.24, u + 0.29, y + 0.075, a + 0.24, [red, pine, straw, bone][(k + i) % 4]!, PLAIN, 'y');
      }
    }
  } else {
    for (let i = 0; i < 6; i++) {
      const u = x - r + (i + 0.5) * r / 3, span = r / 6 - 0.055;
      if (stall === pitches[0] && i === 1) {
        honestyBox(g, u, z);
        continue;
      }
      block(g, u - span, 1.13, z - 1, u + span, 1.284, z + 1, oak, GRAIN, 'y');
      const item = stock === 'fish' ? 6 + i % 2 : (i + (z < Z ? 0 : 2)) % fruit.length;
      const color = stock === 'fish' ? bone : fruit[item]!;
      const x0 = u - span + 0.028, x1 = u + span - 0.028;
      block(g, x0, 1.284, z - 0.96, x1, 1.33, z + 0.96, color, pebbles, 'yY');
      face(g, [x0, 1.33, z - 0.96], [x1, 1.33, z - 0.96], [x1, 1.33, z + 0.96], [x0, 1.33, z + 0.96],
        over, color, stock === 'fish' ? pebbles : uv(ORCHARD));
      // A narrow slate clipped to the front edge of each box.
      for (const d of sides) {
        const a = z + d * 1.009;
        panel(fine, tag(item), u, 1.149, a, 0, d, 0.337, 0.177, 0.31);
      }
      if (stock === 'fish') {
        // Silver fish on crushed ice with alternating dark blue and sockeye backs.
        for (const side of sides) for (const d of sides) {
          const a = z + d * 0.46, k = u + side * 0.2, y = 1.339;
          const point = (h: number, width: number): V => [k + width - h * 0.14, y, a + h];
          const skin = i % 2 ? [0.165, 0.315, 0.389] as RGB : red;
          const peak: V = [k, y + 0.081, a + 0.07];
          for (const t of sides) {
            const side = [point(-0.33, 0), point(-0.06, 0.134 * t), point(0.28, 0.083 * t), point(0.38, 0)];
            if (t > 0) side.reverse();
            for (let n = 0; n < 3; n++) fine.tri(...side[n]!, ...side[n + 1]!, ...peak, TINT, t > 0 ? skin : bone);
          }
          face(fine, point(-0.39, -0.105), point(-0.39, 0.105), point(-0.205, 0.016), point(-0.205, -0.016), [0, 1, 0], teal, PLAIN);
        }
      } else {
        // The top layer is loosely heaped along the centre of each tray.
        for (let k = 0; k < 7; k++) for (const d of sides) {
          const a = z - 0.79 + k * 0.254 + rng.range(-0.046, 0.046), b = u + d * rng.range(0.086, 0.274);
          orchard(fine, b, a, item, k, rng);
        }
      }
    }
  }
}

function carts(g: GeoBuilder, fine: GeoBuilder, lights: Light[]): void {
  const rng = new Rng(7981);
  for (const stall of pitches) {
    const { x, z, half: r, dir, stripe, i: trade } = stall;
    const left = x - r, right = x + r;
    block(g, left + 0.13, PAVE, z - 1.04, right - 0.13, 0.33, z + 1.04, iron, PLAIN, 'yY');
    block(g, left, 0.33, z - 1.145, right, 1.02, z + 1.145, trade % 3 === 1 ? pine : trade % 3 ? oak : cedar, GRAIN, 'yY');
    block(g, left - 0.06, 1.02, z - 1.22, right + 0.06, 1.13, z + 1.22, bone, GRAIN);
    for (const d of sides) {
      const u = x + (r - 0.13) * d;
      block(g, u - 0.075, 1.13, z - 0.075, u + 0.075, 3.66, z + 0.075, iron, PLAIN);
      for (const f of sides) {
        strut(g, [u, 2.45, z], [u, 3.13, z + f * 1.2], 0.076, gold, PLAIN, false);
      }
      block(g, left, 0.44, z + d * 1.15 - 0.03, right, 0.54, z + d * 1.15 + 0.03, stripe, PLAIN);
      const out = z + d * AWNING_HALF;
      const step = (2 * r + 0.58) / 15;
      for (let i = 0; i < 15; i++) {
        const u = left - 0.29 + i * step, v = u + step;
        const color = i % 2 ? white : stripe;
        const a: V = [u, 3.04, out], b: V = [v, 3.04, out], c: V = [v, 3.73, z], e: V = [u, 3.73, z];
        face(g, a, b, c, e, [0, 1, 0], color, uv(CANVAS));
        face(g, a, b, c, e, [0, -1, 0], scaleRgb(color, 0.7), uv(CANVAS));
        face(g, [u, 2.75, out], [v, 2.75, out], b, a, [0, 0, d], color, PLAIN);
      }
      if (d === dir || Math.abs(z - Z) < 18) {
        const signZ = out + d * 0.045;
        block(g, x - 1.42, 2.54, signZ - 0.036, x + 1.42, 3.404, signZ + 0.036, gold, PLAIN);
        panel(g, board(trade), x, 2.59, signZ + 0.041 * d, 0, d, 2.74, 0.765, 0.69);
        panel(g, board(trade), x, 2.59, signZ - 0.041 * d, 0, -d, 2.74, 0.765, 0.42);
      }
      for (const k of [-1, 0, 1]) {
        lantern(fine, x + k * (r - 0.32), 2.73, out - d * 0.22, 0.076);
      }
      lights.push([x, 2.51, out, 0.67]);
    }
    strut(g, [left - 0.3, 3.74, z], [right + 0.3, 3.74, z], 0.09, gold, PLAIN);
    loadCart(g, fine, stall, rng);
  }
}

/** Set the four faces once per game minute. Only the hands' 32 vertices change. */
function setTime(geometry: THREE.BufferGeometry, hands: Hand[], minute: number): void {
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  pos.clearUpdateRanges();
  for (const { first, dirX: nx, dirZ: nz, hour } of hands) {
    const a = TAU * minute / (hour ? 720 : 60);
    const sin = Math.sin(a), cos = Math.cos(a);
    const d = hour ? 2.61 : 2.59;
    for (let j = 0; j < 4; j++) {
      const w = (j === 0 || j === 3 ? -1 : 1) * (hour ? 0.093 : 0.066);
      const t = j < 2 ? -0.28 : hour ? 1.1 : 1.74;
      const u = t * sin + w * cos;
      pos.setXYZ(first + j, X + nx * d + nz * u, MARKET.clock.y + t * cos - w * sin,
        MARKET.clock.z + 2.55 + nz * d - nx * u);
    }
    pos.addUpdateRange(3 * first, 12);
  }
  pos.needsUpdate = true;
}

const over = [0, 1, 0] as const;
const pebbles = uv(AGGREGATE);
const paving = uv(STONE);

/** Cobblestone apron. The bronze inlay in the nave is a compass rose aligned
 * with the waterfront. The two rings outside pick up its colours at each end. */
function mosaic(g: GeoBuilder, x: number, z: number, y: number, radius: number): void {
  const point = (i: number, r: number): V => [x + r * Math.sin(i * TAU / 32), y, z + r * Math.cos(i * TAU / 32)];
  for (let i = 0; i < 32; i++) {
    const outer = radius * 0.943, inner = radius * 0.813;
    face(g, point(i, radius), point(i + 1, radius), point(i + 1, outer), point(i, outer), over, gold, PLAIN);
    face(g, point(i, outer), point(i + 1, outer), point(i + 1, inner), point(i, inner), over, i % 2 ? pine : teal, pebbles);
    const r = (k: number) => radius * (k % 4 === 0 ? k % 8 ? 0.58 : 0.79 : k % 2 === 0 ? 0.24 : 0.32);
    face(g, point(i, inner), point(i + 1, inner), point(i + 1, r(i + 1)), point(i, r(i)), over, bone, pebbles);
    g.tri(...point(i, r(i)), ...point(i + 1, r(i + 1)), x, y, z, TINT, i % 4 < 2 ? pine : gold);
  }
}

function square(g: GeoBuilder): void {
  const { minX, minZ, maxX, maxZ } = MARKET.rect;
  const rng = new Rng(1884);
  const w = (maxX - minX) / 30;
  const h = (maxZ - minZ) / 20;
  for (let i = 0; i < 30; i++) for (let j = 0; j < 20; j++) {
    const x = minX + w * i, z = minZ + h * j;
    const rim = i === 0 || j === 0 || i === 29 || j === 19;
    const aisle = i === 14 || i === 15 || j === 9 || j === 10;
    const color: RGB = rim ? [0.6, 0.51, 0.47] : aisle ? [1.03, 1.08, 1.06] : [0.8, 0.84, 0.84];
    face(g, [x, PAVE, z], [x + w, PAVE, z], [x + w, PAVE, z + h], [x, PAVE, z + h],
      over, scaleRgb(color, rng.range(0.96, 1.03)), paving);
  }
  for (const d of sides) {
    const a = X + w * d, b = minZ + (maxZ - minZ) / 2 + h * d, y = PAVE + 0.004;
    for (const u of [a, a + 0.45 * d]) {
      face(g, [u - 0.084, y, minZ], [u + 0.084, y, minZ], [u + 0.084, y, maxZ], [u - 0.084, y, maxZ], over, pine, PLAIN);
    }
    for (const v of [b, b + 0.45 * d]) {
      face(g, [minX, y + 0.003, v - 0.084], [maxX, y + 0.003, v - 0.084], [maxX, y + 0.003, v + 0.084], [minX, y + 0.003, v + 0.084], over, pine, PLAIN);
    }
    mosaic(g, X, Z + d * 31, PAVE + 0.01, 2.72);
  }
  mosaic(g, X, Z, PAVE + 0.012, 5.84);
}

/** Keep all four ends square to the kerb so there is no wedge of grass
 * across the footpath where it meets the pavement. */
function gravel(g: GeoBuilder): void {
  PARK_PATHS.forEach((path, k) => {
    const y = PAVE + 0.01 + 0.007 * k;
    const station = path.map(({ x, z }, i) => {
      const a = path[Math.max(0, i - 1)]!, b = path[Math.min(path.length - 1, i + 1)]!;
      const angle = i && i < path.length - 1 ? Math.atan2(b.x - a.x, b.z - a.z) : k * Math.PI / 2;
      return (r: number): V => [x + r * Math.cos(angle), y, z - r * Math.sin(angle)];
    });
    for (let i = 1; i < station.length; i++) {
      const a = station[i - 1]!, b = station[i]!;
      face(g, a(-1.42), a(1.42), b(1.42), b(-1.42), over, bone, pebbles);
      for (const d of sides) face(g, a(1.42 * d), a(1.65 * d), b(1.65 * d), b(1.42 * d), over, zinc, pebbles);
    }
  });
  mosaic(g, -3661, 982.5, PAVE + 0.024, 2.72);
}

function undergrowth(ground: GeoBuilder, foliage: GeoBuilder, park: boolean): void {
  const rng = new Rng(582);
  for (const { x, z, size } of PLAZA_TREES) {
    if (park !== (z >= MARKET_PARK.minZ)) continue;
    const radius = park ? 1.5 : 1.36 + 0.5 * size;
    const edge = (i: number, d: number): V => [x + Math.sin(i * TAU / 16) * d, PAVE + 0.008, z + Math.cos(i * TAU / 16) * d];
    if (!park) for (let i = 0; i < 16; i++) {
      const r = radius - 0.24;
      face(ground, edge(i, radius), edge(i + 1, radius), edge(i + 1, r), edge(i, r), over, zinc, pebbles);
      ground.tri(...edge(i, r), ...edge(i + 1, r), x, PAVE + 0.008, z, TINT, [0.106, 0.064, 0.028]);
    }
    const n = park ? rng.int(5, 11) : 8;
    for (let i = 0; i < n; i++) {
      const [u, , v] = edge((i + rng.next()) * 16 / n, radius * rng.range(0.37, park ? 1.18 : 0.79));
      const s = rng.range(0.47, park ? 1.26 : 0.88);
      leaves(foliage, u, PAVE, v, s * 1.63, s, rng.int(4, 7), rng.range(0, 2));
    }
  }
  if (!park) return;
  // Low drifts of lupines, daisies and sedges follow the bends. Leave longer
  // gaps at the two benches and keep the inside of the curve open.
  for (const path of PARK_PATHS) for (let i = 4; i < 37; i++) {
    if (i > 14 && i < 26 || rng.chance(0.22)) continue;
    const a = path[i]!, b = path[i + 1]!, side = i < 20 ? 1 : -1;
    const angle = Math.atan2(b.x - a.x, b.z - a.z);
    const patch = rng.pick([5, 6, 7]);
    for (let j = 0; j < 6; j++) {
      const out = side * rng.range(2.13, 3.96), t = rng.next();
      const x = a.x + (b.x - a.x) * t + out * Math.cos(angle);
      const z = a.z + (b.z - a.z) * t - out * Math.sin(angle);
      const h = rng.range(0.33, 0.68);
      leaves(foliage, x, PAVE, z, h * 1.32, h, j % 2 ? 4 : patch, rng.range(0, 2));
    }
  }
}

function grove(view: CountryView, stone: THREE.MeshStandardMaterial, mat: THREE.MeshStandardMaterial): void {
  const { ground, wet } = view.city;
  const { minX, minZ, maxX, maxZ } = MARKET_PARK;
  const lawn = new Flats(ground.tile('grass'));
  const corner = (x: number, z: number) => ({ x, z, a: [x - minX, maxX - x, z - minZ, maxZ - z] });
  lawn.face([corner(minX, minZ), corner(maxX, minZ), corner(maxX, maxZ), corner(minX, maxZ)], PAVE);
  const grass = ground.material('grass');
  grass.roughnessMap = null;
  grass.normalScale.multiplyScalar(0.45);
  grass.color.multiply(new THREE.Color(0.89, 0.79, 0.86));
  view.add(lawn.build(), ground.patch(wet.patch(grass, true), 'grass'), { name: 'southbank-lawn', split: false });
  const paving = new GeoBuilder(true), ferns = new GeoBuilder(true, true);
  gravel(paving);
  undergrowth(paving, ferns, true);
  view.add(paving.build(), stone, { name: 'southbank-gravel', split: false });
  view.add(bakeStall(ferns.build(), []), mat, { name: 'southbank-ferns', split: false });
}

function lightPools(view: CountryView, lights: Light[]): THREE.MeshBasicMaterial {
  const map = radialTexture(u => (1 - u * u) ** 3);
  view.city.kitTextures.push(map);
  const shade = new GeoBuilder(), warm = new GeoBuilder(true);
  for (const { x, z, half } of MARKET_STALLS) shade.flat(x - half * 1.54, z - 2.87, x + half * 1.54, z + 2.87, PAVE + 0.015, { kind: 'unit' });
  for (const { x, z } of MARKET_POSTS) shade.flat(x - 1.77, z - 1.77, x + 1.77, z + 1.77, PAVE + 0.015, { kind: 'unit' });
  for (const [x, y, z, power] of lights) {
    const r = y * 1.37;
    warm.flat(x - r, z - r, x + r, z + r, PAVE + 0.018, { kind: 'unit' }, scaleRgb(lamp, 4 * power / (y * y)));
  }
  const options = { map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 };
  view.add(shade.build(), new THREE.MeshBasicMaterial({ ...options, color: 0x281d16, opacity: 0.64 }),
    { name: 'southbank-contact', split: false, receive: false });
  const pools = new THREE.MeshBasicMaterial({ ...options, vertexColors: true, blending: THREE.AdditiveBlending, opacity: 0 });
  view.add(warm.build(), pools, { name: 'southbank-pools', split: false, receive: false });
  return pools;
}

export function buildWestPlaza(view: CountryView): (night: number, time: number, sim: unknown, cam: Camera) => void {
  const mat = stallMaterial(view, 'southbank', marketSheet());
  const stone = view.city.wet.patch(new THREE.MeshStandardMaterial({ map: mat.map, roughness: 0.93, vertexColors: true }), false, 'high');
  const hall = new GeoBuilder(true, true), fine = new GeoBuilder(true, true), apron = new GeoBuilder(true);
  const hands: Hand[] = [], lights: Light[] = [];
  columns(hall);
  for (const roof of MARKET_ROOFS) {
    canopy(hall, roof);
    view.city.overhangs.add(roof.minX, roof.minZ, roof.maxX, roof.maxZ, roof.eave - 0.6);
  }
  clerestory(hall, fine, lights);
  clockTower(hall, hands);
  carts(hall, fine, lights);
  for (const { x, z, half } of MARKET_STALLS) {
    view.city.overhangs.add(x - half - 0.29, z - AWNING_HALF, x + half + 0.29, z + AWNING_HALF, 2.75);
  }
  square(apron);
  undergrowth(apron, fine, false);
  const structure = bakeStall(hall.build(), lights);
  const detail = bakeStall(fine.build(), lights);
  view.add(structure, mat, { shadow: true, split: false, name: 'southbank-market' });
  view.add(detail, mat, { split: false, name: 'southbank-goods' });
  view.add(apron.build(), stone, { split: false, name: 'southbank-square' });
  grove(view, stone, mat);
  const pools = lightPools(view, lights);
  let minute = -1;
  return (night, _time, _sim, cam) => {
    pools.opacity = 0.116 * night;
    pools.visible = night > 0;
    const distance = (cam.x - X) ** 2 + (cam.z - Z) ** 2;
    detail.setDrawRange(0, distance > 190 ** 2 ? 0 : Infinity);
    const t = Math.floor(view.city.nightU.hour.value * 60);
    if (minute !== t && distance < 550 ** 2) {
      minute = t;
      setTime(structure, hands, minute);
    }
  };
}
