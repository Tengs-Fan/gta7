// Highline Trail. A two-colour club poster on the mountain side, a trail guide
// in the park and the same ochre diamond on the stakes between them.
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { HIGHLINE_FINISH, HIGHLINE_PATH, HIGHLINE_START, highlineSpot } from '../../world/country/highline';
import { HIGHLINE_BOARD, highlinePosts, MAP_SUPPORT } from '../../world/country/highlineSigns';
import type { StaticWorld } from '../../world/staticWorld';
import { GeoBuilder, type RGB } from '../geo';
import { bakedSheet, canvas } from '../textures/misc';
import type { CountryView } from './index';
import { boxC } from './parts';

type Pen = CanvasRenderingContext2D;
type Tile = [number, number, number, number];
const PARK: Tile = [8, 8, 816, 448];
const RACE: Tile = [8, 464, 816, 448];
const DIAMOND: Tile = [840, 8, 168, 192];
const COAST: Tile = [840, 216, 168, 212];
const ROAD: Tile = [840, 444, 168, 212];
const START: Tile = [840, 672, 168, 160];
const FINISH: Tile = [840, 848, 168, 160];
const WOOD: RGB = [0.27, 0.122, 0.057], BARK: RGB = [0.105, 0.045, 0.018];
const STEEL: RGB = [0.09, 0.115, 0.122], ZINC: RGB = [0.43, 0.46, 0.44];
const OCHRE: RGB = [0.95, 0.43, 0.028], WHITE: RGB = [0.86, 0.86, 0.78];
const PAPER = '#fff0ca', SUN = '#ffb72c', INK = '#122d32', PINE = '#124943', FIRE = '#e35025';

function shape(c: Pen, fill: string, ...xy: number[]): void {
  c.beginPath();
  for (let k = 0; k < xy.length; k += 2) c.lineTo(xy[k]!, xy[k + 1]!);
  c.fillStyle = fill;
  c.fill();
}

function print(c: Pen, text: string, size: number, x: number, y: number, width: number, colour = PAPER): void {
  c.font = '900 ' + size + 'px "Arial Black", Arial, sans-serif';
  c.fillStyle = colour;
  c.fillText(text, x, y, width);
}

function forest(c: Pen, sky: string, far: string, near: string): void {
  c.fillStyle = sky;
  c.fillRect(0, 0, 816, 448);
  c.fillStyle = SUN;
  c.beginPath(); c.arc(657, 111, 74, 0, Math.PI * 2); c.fill();
  shape(c, far, 201,300, 375,145, 423,185, 554,27, 625,138, 678,123, 730,156, 816,49, 816,398, 0,398);
  shape(c, PAPER, 486,108, 554,27, 610,116, 552,68, 555,100, 532,77);
  shape(c, near, 220,380, 473,159, 564,213, 643,173, 706,216, 816,145, 816,448, 0,448);
  const rng = new Rng(429);
  for (let x = 423; x < 830; x += 8) {
    const h = 23 + rng.range(0, 104), z = 363 - (x - 470) * 0.21 + 15 * Math.sin(x / 32);
    for (let j = 0; j < 4; j++) {
      const b = z - h * (1 - 0.2 * j), w = h * (0.043 + 0.023 * j);
      shape(c, INK, x, b, x+w, b+h*0.47, x-w, b+h*0.47);
    }
  }
  shape(c, INK, 0,391, 816,245, 816,448, 0,448);
}

function parkMap(c: Pen): void {
  forest(c, '#66aaa1', '#397c78', PINE);
  shape(c, INK, 0,0, 412,0, 324,448, 0,448);
  print(c, 'CEDAR  /  PARKS', 23, 33, 50, 342, SUN);
  print(c, 'HIGHLINE', 71, 26, 126, 335);
  print(c, 'TRAIL', 71, 26, 193, 310);
  print(c, 'FOLLOW THE DIAMONDS', 22, 32, 242, 300, SUN);
  print(c, 'Over Cathedral Reach', 26, 31, 289, 298);
  print(c, 'to Pacific Way', 26, 31, 322, 298);
  print(c, '620 m    /    STEEP', 29, 31, 403, 292, SUN);
  // Put the Seawall at lower left. The surveyed route is tilted to fit the panel.
  c.beginPath();
  for (let i = 0; i < HIGHLINE_PATH.length; i += 2) c.lineTo(403 + 0.75 * (HIGHLINE_PATH[i]! + 3328), 388 + 0.75 * (HIGHLINE_PATH[i + 1]! + 195) - 0.56 * (HIGHLINE_PATH[i]! + 3328));
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = INK; c.lineWidth = 17; c.stroke();
  c.strokeStyle = SUN; c.lineWidth = 9; c.stroke();
  for (const [x, y] of [[403, 388], [776, 248]] as const) {
    c.fillStyle = PAPER; c.beginPath(); c.arc(x, y, 13, 0, Math.PI * 2); c.fill();
  }
  print(c, 'RAVEN HEAD', 17, 428, 419, 180);
  print(c, 'PACIFIC WAY', 17, 655, 308, 146);
}

function racePoster(c: Pen): void {
  forest(c, '#ffda80', FIRE, '#a7291c');
  shape(c, INK, 0,0, 452,0, 360,335, 0,396);
  print(c, 'RAVEN   /   MOTO CLUB', 24, 28, 48, 360, SUN);
  c.save(); c.transform(1, -0.09, -0.19, 1, 48, 21);
  print(c, 'HIGHLINE', 92, 8, 138, 370);
  print(c, 'DOWNHILL', 86, 4, 222, 380, SUN);
  c.restore();
  print(c, '579 m   /   16 GATES', 31, 28, 287, 332);
  print(c, 'PACIFIC WAY     TO     RAVEN HEAD', 30, 28, 410, 732);
  // A cut-paper rider, pitched forward over the bars.
  c.save(); c.translate(606, 205); c.rotate(0.34); c.scale(1.06, 1.06);
  for (const x of [-90, 90]) {
    c.beginPath(); c.arc(x, 32, 46, 0, Math.PI*2);
    c.strokeStyle = PAPER; c.lineWidth = 20; c.stroke();
    c.strokeStyle = INK; c.lineWidth = 14; c.stroke();
  }
  c.lineJoin = 'round';
  c.strokeStyle = PAPER; c.lineWidth = 11;
  c.beginPath(); c.moveTo(-90,32); c.lineTo(-47,-24); c.lineTo(16,27); c.lineTo(-90,32);
  c.moveTo(90,32); c.lineTo(46,-46); c.lineTo(16,27); c.stroke();
  shape(c, INK, -116,-31, -54,-40, -10,-28, 39,-44, 67,-28, 17,29, -39,12, -52,-13);
  shape(c, PAPER, -65,-61, -37,-97, -1,-104, 23,-66, 52,-58, 49,-48, -1,-56, -23,-72, -40,-56, 4,-30, -9,16, -34,19, -21,-18);
  c.fillStyle = INK; c.beginPath(); c.arc(9,-119,23,0,Math.PI*2); c.fill();
  shape(c, PAPER, -2,-121, 47,-129, 34,-113, 11,-109);
  c.restore();
}

function inkSheet(): THREE.DataTexture {
  const [sheet, c] = canvas(1024, 1024);
  const tile = ([x,y,w,h]: Tile, draw: () => void) => {
    c.save(); c.translate(x, y);
    c.fillStyle = INK; c.fillRect(-6, -6, w+12, h+12);
    c.beginPath(); c.rect(0, 0, w, h); c.clip(); draw(); c.restore();
  };
  tile(PARK, () => parkMap(c));
  tile(RACE, () => racePoster(c));
  tile(DIAMOND, () => {
    shape(c, SUN, 84,4, 166,96, 84,188, 2,96);
    shape(c, INK, 39,116, 75,65, 91,83, 106,60, 135,116);
  });
  for (const t of [COAST, ROAD]) tile(t, () => {
    shape(c, SUN, 84,2, 165,83, 84,164, 3,83);
    shape(c, INK, 48,44, 120,44, 120,65, 95,65, 95,124, 73,124, 73,65, 48,65);
    c.textAlign = 'center';
    print(c, t === ROAD ? 'ROAD' : 'SEAWALL', 32, 84, 201, 155);
  });
  for (const t of [START, FINISH]) tile(t, () => {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) if ((i+j) % 2 === 0) {
      c.fillStyle = PAPER; c.fillRect(i*28, j*25, 28, 25);
    }
    c.textAlign = 'center';
    print(c, t === START ? 'START' : 'FINISH', 47, 84, 148, 150, SUN);
  });
  return bakedSheet(sheet);
}

function label(g: GeoBuilder, [x,z,w,h]: Tile, y: number, dx: number, dy: number, depth: number, side = 1): void {
  const u = x/1024, v = 1 - (z+h)/1024, a = (x+w)/1024, b = 1-z/1024;
  const r = dx * side / 2, d = depth * side;
  g.quad(-r,y,d, r,y,d, r,y+dy,d, -r,y+dy,d, [u,v, a,v, a,b, u,b]);
}

function trailhead(body: GeoBuilder, ink: GeoBuilder, y: number, race: boolean): void {
  const half = HIGHLINE_BOARD.maxX, top = y + 2.22, bottom = y + 0.76;
  for (const x of [-MAP_SUPPORT, MAP_SUPPORT]) {
    boxC(body, x-0.1, y-0.72, -0.10, x+0.1, bottom, 0.10, WOOD);
    boxC(body, x-0.11, bottom-0.12, -0.11, x+0.11, bottom-0.04, 0.11, STEEL, true);
  }
  boxC(body, -half, bottom, -0.13, half, top, 0.13, BARK, true);
  for (const side of [1, -1]) {
    const here = race === (side === -1);
    label(ink, here ? PARK : RACE, bottom+0.055, 2.47, 1.35, 0.134, side);
    if (here) {
      // This kiosk's enamel pin sits on the matching endpoint of the shared map.
      const x = side * ((race ? 776 : 403) / 816 - 0.5) * 2.47;
      const h = bottom + 0.055 + (1 - (race ? 248 : 388) / 448) * 1.35;
      const z = side * 0.155;
      boxC(body, x-0.026, h-0.026, z-0.015, x+0.026, h+0.026, z+0.015, [0.9,0.05,0.012], true);
    }
    for (const x of [-1.18, 1.18]) for (const h of [bottom+0.09, top-0.09]) {
      const z = side * 0.138;
      boxC(body, x-0.012, h-0.012, z-0.01, x+0.012, h+0.012, z+0.01, ZINC, true);
    }
  }
  boxC(body, -half-0.12, top, -0.32, half+0.12, top+0.09, 0.32, WOOD, true);
  boxC(body, -half-0.14, top+0.09, -0.34, half+0.14, top+0.12, 0.34, STEEL, true);
  boxC(body, -half-0.03, bottom, -0.17, half+0.03, bottom+0.04, 0.17, WOOD, true);
}

/** A line of chalk conforms to the camber and stops at the gravel edges. */
function chequer(world: StaticWorld, g: GeoBuilder, s: number): void {
  const point = (i: number, j: number): [number, number, number] => {
    const { x, z } = highlineSpot(s + 0.29 * j, 0.29 * i);
    return [x, world.groundHeight(x, z) + 0.014, z];
  };
  for (let i = -7; i < 7; i++) for (let j = -1; j < 1; j++) {
    g.quad(...point(i, j), ...point(i+1, j), ...point(i+1, j+1), ...point(i, j+1),
      [0,0, 1,0, 1,1, 0,1], (i+j) & 1 ? WHITE : STEEL);
  }
}

export function highlineGeometry(world: StaticWorld) {
  const body = new GeoBuilder(true), ink = new GeoBuilder();
  for (const {frame, mark, y} of highlinePosts(world)) {
    if (mark === 'park' || mark === 'pass') {
      trailhead(body, ink, y, mark === 'pass');
    } else {
      const gate = mark === 'start' || mark === 'finish';
      const blaze = mark === 'blaze';
      const top = y + (gate ? 1.45 : blaze ? 1.18 : 1.93);
      const width = gate ? 0.35 : blaze ? 0.155 : 0.67;
      const height = gate ? 0.34 : blaze ? 0.18 : 0.84;
      const base = top - height - 0.045, r = width / 2;
      boxC(body, -0.083, y-0.28, -0.083, 0.083, top, 0.083, WOOD);
      boxC(body, -0.09, base-0.17, -0.09, 0.09, base-0.06, 0.09, OCHRE, true);
      boxC(body, -0.087, top-0.04, -0.087, 0.087, top+0.015, 0.087, STEEL, true);
      if (!blaze) boxC(body, -r-0.02, base-0.02, -0.11, r+0.02, top-0.025, 0.11, BARK, true);
      const tile = blaze ? DIAMOND : mark === 'start' ? START : mark === 'finish' ? FINISH : mark === 'coast' ? COAST : ROAD;
      label(ink, tile, base, width, height, blaze ? 0.087 : 0.114);
      if (gate || blaze) label(ink, tile, base, width, height, blaze ? 0.087 : 0.114, -1);
    }
    body.stand(frame); ink.stand(frame);
  }
  chequer(world, body, HIGHLINE_START);
  chequer(world, body, HIGHLINE_FINISH);
  return { timber: body.build(), labels: ink.build() };
}

export function buildHighline(view: CountryView): (night: number) => void {
  const { timber, labels } = highlineGeometry(view.world);
  const map = inkSheet();
  const ink = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, roughness: 0.76 });
  view.city.kitTextures.push(map);
  view.add(timber, view.city.wet.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.81 })),
    { name: 'highline-timber', split: false, shadow: true });
  view.add(labels, ink, { name: 'highline-boards', split: false });
  return (night) => { ink.emissiveIntensity = 0.08 + 0.32 * night; };
}
