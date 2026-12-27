// Shared ferry and station paint. The little bird, sunset disk and two
// wave bands repeat on hull and sign, including the turn off Valley Loop.
import { Rng } from '../core/rng';
import { COASTAL_STOPS } from '../world/coastalFerry';
import type { GeoBuilder, RGB } from './geo';
import { canvas, toTexture } from './textures/misc';

const tiles = {
  fleet: [6, 6, 1012, 102], name: [6, 118, 744, 76], bird: [762, 118, 256, 158],
  station0: [6, 206, 744, 88], station1: [6, 304, 744, 88], station2: [6, 402, 744, 88],
  ticket: [762, 286, 140, 204], door: [912, 286, 106, 204],
  cabin: [6, 502, 500, 160], passengers: [518, 502, 500, 160],
  glass: [6, 674, 500, 160], pilot: [518, 674, 500, 160],
  planks: [6, 846, 500, 172], way: [518, 846, 500, 172],
} as const;
export type FerryArt = keyof typeof tiles;
export const DESTINATIONS = ['station0', 'station1', 'station2'] as const;
export function printUv(key: FerryArt): number[] {
  const [x, y, w, h] = tiles[key];
  const u = x / 1024, v = 1 - (y + h) / 1024, r = (x + w) / 1024, t = 1 - y / 1024;
  return [u, v, r, v, r, t, u, t];
}

export function panel(g: GeoBuilder, key: FerryArt, x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, tint: RGB = [1, 1, 1]): void {
  const dx = nz * w / 2, dz = -nx * w / 2, b = y - h / 2, t = y + h / 2;
  g.quad(x - dx, b, z - dz, x + dx, b, z + dz, x + dx, t, z + dz, x - dx, t, z - dz, printUv(key), tint);
}

type Ctx = CanvasRenderingContext2D;
const navy = '#062641', ink = '#081c2d', pale = '#fef4d8', gold = '#ffad39', blue = '#3dd9dc';

function gull(c: Ctx, x: number, y: number, k: number): void {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.fillStyle = gold;
  c.beginPath();
  c.arc(0, 0, 40, Math.PI, 0);
  c.fill();
  for (let i = 0; i < 3; i++) {
    c.fillStyle = i ? blue : gold;
    c.fillRect(-36 + i * 7, 5 + i * 10, 72 - i * 14, 6);
  }
  // A windward wing and the longer, swept leeward wing.
  c.fillStyle = pale;
  c.beginPath();
  c.moveTo(-74, -20);
  c.bezierCurveTo(-31, -18, -16, 5, -3, 4);
  c.bezierCurveTo(15, 4, 23, -35, 77, -39);
  c.bezierCurveTo(32, -46, 13, -16, -2, -9);
  c.quadraticCurveTo(-39, -28, -74, -20);
  c.strokeStyle = navy;
  c.lineWidth = 7;
  c.stroke();
  c.fill();
  c.restore();
}

function letters(c: Ctx, text: string, x: number, y: number, size: number, width: number, color = pale): void {
  c.fillStyle = color;
  c.font = `900 ${size}px Arial, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x, y, width);
}

function windowBand(c: Ctx, kind: FerryArt): void {
  const light = c.createLinearGradient(0, 0, 0, 160);
  for (const [at, color] of [[0, '#092436'], [0.33, '#335866'], [0.62, '#437182'], [0.68, '#354e54'], [1, '#091d29']] as const) light.addColorStop(at, color);
  c.fillStyle = light;
  c.fillRect(0, 0, 500, 160);
  const bridge = kind === 'pilot' || kind === 'glass';
  // Beyond the tinted glass the interior lamps catch the top of each seat.
  if (!bridge) for (let j = 0; j < 5; j++) {
    c.fillStyle = '#bd9267';
    c.fillRect(j * 110 - 16, 46, 100, 77);
    c.fillStyle = '#956848';
    c.fillRect(j * 110 - 16, 51, 100, 43);
    c.fillStyle = '#fdd496';
    c.fillRect(j * 110 - 6, 49, 67, 3);
    c.fillStyle = '#29393e';
    c.fillRect(j * 110 - 16, 80, 100, 3);
  }
  if (kind !== 'glass') {
    const seats = bridge ? [328] : kind === 'cabin' ? [67, 157, 372] : [97, 277, 339, 455];
    for (const [i, x] of seats.entries()) {
      c.fillStyle = i % 2 ? '#1c2c31' : ink;
      const y = bridge ? 61 : 82 + 8 * (i % 2);
      c.beginPath();
      c.ellipse(x, y, 11, 14, 0, 0, 2 * Math.PI);
      c.fill();
      c.beginPath();
      c.roundRect(x - 23, y + 11, 46, 80, 12);
      c.fill();
      c.fillRect(x - 5, y, 10, 30);
      if (bridge) c.fillRect(x - 17, y - 13, 29, 5);
      if (!bridge) {
        c.fillStyle = '#112b3b';
        c.beginPath();
        c.roundRect(x - 36, y + 23, 30, 58, 8);
        c.fill();
      }
    }
  }
  c.fillStyle = '#091e28';
  c.fillRect(0, 131, 500, 29);
  if (bridge) for (let i = 0; i < 4; i++) {
    c.fillStyle = ink;
    c.fillRect(42 + i * 115, 104, 66, 36);
    c.fillStyle = i === 1 ? '#468d96' : '#3d605f';
    c.fillRect(46 + i * 115, 109, 58, 19);
  }
  c.fillStyle = '#bce3ed25';
  for (const x of [24, 59, 331]) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + (x === 59 ? 49 : 15), 0);
    c.lineTo(x + 144, 160);
    c.lineTo(x + 127, 160);
    c.fill();
  }
  for (let i = 0; i < 4; i++) {
    const x = 125 * i;
    c.fillStyle = '#092031';
    c.fillRect(x, 0, 7, 160);
    c.fillStyle = '#9ab6b6';
    c.fillRect(x + 1, 0, 2, 160);
    if (!bridge) {
      c.fillStyle = '#1a303a';
      c.fillRect(x, 30, 125, 4);
    }
  }
}

export function soundlinePaint() {
  const [sheet, c] = canvas(1024, 1024);
  c.fillStyle = navy;
  c.fillRect(0, 0, 1024, 1024);
  for (const key of Object.keys(tiles) as FerryArt[]) {
    const [x, y, w, h] = tiles[key];
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    if (key === 'fleet') {
      gull(c, 110, 57, 1.16);
      c.transform(1, 0, -0.16, 1, 12, 0);
      c.letterSpacing = '12px';
      letters(c, 'SOUNDLINE', 575, 56, 94, 758);
    } else if (key === 'name') {
      c.letterSpacing = '6px';
      letters(c, 'MV KITTIWAKE', w / 2, 40, 64, w - 35);
    } else if (key === 'bird') {
      gull(c, 126, 90, 1.55);
    } else if (key === 'way') {
      gull(c, 93, 99, 1.05);
      letters(c, 'FERRY', 330, 62, 80, 286);
      letters(c, 'S O U N D L I N E', 330, 128, 31, 282, blue);
    } else if (key === 'ticket') {
      c.fillStyle = '#132230';
      c.fillRect(0, 0, w, h);
      c.scale(w / 256, 1);
      letters(c, 'TICKETS', 128, 38, 38, 200, gold);
      c.fillStyle = blue;
      c.fillRect(26, 67, 204, 5);
      letters(c, 'SINGLE', 128, 99, 29, 160);
      letters(c, 'TAP HERE', 128, 160, 36, 213, blue);
    } else if (key === 'door') {
      const glass = c.createLinearGradient(0, 0, 0, h);
      for (const [stop, shade] of [[0, '#072435'], [0.48, '#426975'], [0.53, '#164450'], [1, '#021623']] as const) {
        glass.addColorStop(stop, shade);
      }
      c.fillStyle = glass;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#b0e0f019';
      c.transform(1, 0, -0.36, 1, 71, 0);
      c.fillRect(0, 0, 24, h);
      c.fillRect(30, 0, 4, h);
      c.transform(1, 0, 0.36, 1, -71, 0);
      c.fillStyle = '#061e30';
      c.fillRect(0, 113, w, 40);
      gull(c, w / 2, 134, 0.39);
      c.fillStyle = gold;
      c.fillRect(0, 150, w, 3);
    } else if (key === 'planks') {
      const rng = new Rng(153);
      for (let i = 0; i < 12; i++) {
        const y0 = i * h / 12;
        c.fillStyle = `hsl(28,30%,${rng.range(45, 57)}%)`;
        c.fillRect(0, y0, w, h / 12 - 0.7);
        c.fillStyle = '#301a1159';
        c.fillRect(rng.range(0, w), y0, 1, h / 12);
        c.fillStyle = '#3625121a';
        for (let j = 0; j < 35; j++) c.fillRect(rng.range(0, w), y0 + rng.range(1, 13), rng.range(3, 145), 0.7);
      }
    } else if (key.startsWith('station')) {
      const i = Number(key.at(-1));
      gull(c, 82, 50, 0.96);
      c.fillStyle = blue;
      c.fillRect(172, 13, 4, 62);
      c.letterSpacing = '2px';
      letters(c, COASTAL_STOPS[i]!.name.toUpperCase(), 452, 49, 65, 502);
    } else windowBand(c, key);
    c.restore();
  }
  return toTexture(sheet, true, false);
}
