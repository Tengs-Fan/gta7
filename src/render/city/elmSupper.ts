// The extra strip at the foot of the shop atlas. A pair of painted roller doors, six frames of
// Kestrel Sky Tram on the technician's set, and an oilcloth to pull over the bench at suppertime.
import type * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { CURB_H } from '../../world/constants';
import { SUPPER } from '../../world/eastElm';
import type { Frame } from '../../world/frame';
import type { GeoBuilder } from '../geo';
import { drawElmRoller } from './elmRollers';

export const SUPPER_STRIP = 256;
export const ROLLER_W = 512;
const FILM = 2 * ROLLER_W;
const W = 160, H = 120;
const CLOTH = FILM + 3 * W;
const BACK = 0.32, FRONT = 0.945;
export type RectUV = (x: number, y: number, w: number, h: number) => number[];

export const tramFrame = (i: number, y: number) => [FILM + i % 3 * W, y + Math.floor(i / 3) * H, W, H] as const;

function broadcast(c: CanvasRenderingContext2D, i: number) {
  const rect = (x: number, y: number, w: number, h: number, colour: string) => {
    c.fillStyle = colour;
    c.fillRect(x, y, w, h);
  };
  const sky = c.createLinearGradient(0, 0, 0, 96);
  sky.addColorStop(0, '#245eb0');
  sky.addColorStop(0.58, '#5fdfdb');
  sky.addColorStop(0.82, '#ffc383');
  sky.addColorStop(1, '#e46248');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);
  c.beginPath();
  c.arc(107, 47, 18, 0, 2 * Math.PI);
  c.fillStyle = '#fff7c6';
  c.fill();
  for (const [x, y, r] of [[23, 36, 53], [136, 57, 74], [66, 61, 58]] as const) {
    c.beginPath();
    c.moveTo(x - r, 113);
    c.lineTo(x, y);
    c.lineTo(x + r, 110);
    c.fillStyle = '#203c6f';
    c.fill();
    c.beginPath();
    c.moveTo(x - 0.36 * r, y + (113 - y) * 0.36);
    c.lineTo(x, y);
    c.lineTo(x + 0.31 * r, y + (110 - y) * 0.31);
    c.lineTo(x + 3, y + 9);
    c.lineTo(x - 3, y + 18);
    c.lineTo(x - 4, y + 13);
    c.fillStyle = '#f0fcff';
    c.fill();
  }
  rect(0, 89, W, 31, '#073543');
  for (let x = 0; x < W; x += 7) {
    const h = 81 + Math.sin(x * 3.8) * 8 - Math.abs(80 - x) * 0.24;
    c.beginPath();
    c.moveTo(x - 9, 113);
    c.lineTo(x + 2, h);
    c.lineTo(x + 11, 113);
    c.fill();
  }
  c.fillStyle = '#15203b';
  c.save();
  c.translate(0, 9);
  c.rotate(0.21);
  c.fillRect(0, 0, 170, 3);
  c.restore();
  const x = 12 + i * 19, y = 22 + i * 4;
  rect(x + 19, y - 6, 5, 15, '#172435');
  rect(x, y + 6, 42, 33, '#10162b');
  rect(x + 2, y + 10, 38, 26, '#ff4e27');
  rect(x - 2, y + 5, 46, 5, '#fff5c9');
  rect(x + 5, y + 14, 13, 12, '#312439');
  rect(x + 22, y + 14, 15, 12, '#511e32');
  rect(x + 5, y + 14, 13, 3, '#6cdde3');
  rect(x + 22, y + 14, 15, 3, '#6cdde3');
  rect(x, y + 29, 42, 3, '#ffe9b5');
  c.fillStyle = '#ffe8b3';
  c.font = 'bold 19px sans-serif';
  c.textAlign = 'center';
  c.fillText('KESTREL', 79, 111);
  for (let y = 0; y < H; y += 4) rect(0, y, W, 1, '#0a111e63');
}

export function drawElmSupper(c: CanvasRenderingContext2D, y: number) {
  for (let i = 0; i < 2; i++) {
    c.save();
    c.translate(i * ROLLER_W, y);
    drawElmRoller(c, i === 1);
    c.restore();
  }
  for (let i = 0; i < 6; i++) {
    const [x, top] = tramFrame(i, y);
    c.save();
    c.translate(x, top);
    c.beginPath();
    c.rect(0, 0, W, H);
    c.clip();
    broadcast(c, i);
    c.restore();
  }
  c.save();
  c.translate(CLOTH, y);
  c.fillStyle = '#fff1c2';
  c.fillRect(0, 0, 160, 256);
  for (const rotate of [false, true]) {
    for (let i = 1; i < (rotate ? 16 : 10); i += 2) {
      c.fillStyle = '#b8201fb8';
      if (rotate) c.fillRect(0, i * 16, 160, 16);
      else c.fillRect(i * 16, 0, 16, 256);
    }
  }
  for (let i = 0; i < 160; i++) {
    c.fillStyle = `rgba(53, 6, 2, ${0.21 * (1 - Math.cos(i * 0.19))})`;
    c.fillRect(i, 126, 1, 130);
  }
  c.fillStyle = '#fff2b8';
  c.fillRect(0, 240, 160, 7);
  c.restore();
}

/** A rigid cover for the working parts with a hanging, scalloped skirt. The four vertices of
 * each span are in the existing walls batch, just in front of the bench legs. */
export function coverBench(walls: GeoBuilder, uv: RectUV, x: number, y: number, frame: Frame) {
  const first = walls.vertexCount;
  const a = x - 0.675, b = x + 0.155, level = 1.008;
  walls.quad(a, level, FRONT, b, level, FRONT, b, level, BACK, a, level, BACK, uv(CLOTH, y, 160, 128));
  for (const side of [-1, 1]) {
    const x0 = side === -1 ? a : b;
    const from = side === -1 ? BACK : FRONT;
    const to = side === -1 ? FRONT : BACK;
    walls.quad(x0, 0.787, from, x0, 0.787, to, x0, level, to, x0, level, from, uv(CLOTH, y + 126, 125, 42));
  }
  const n = 16;
  const hem = (j: number) => 0.546 + (j % 2) * 0.016 + 0.017 * Math.sin(j * 0.81);
  const bow = (j: number) => FRONT + (j % 2) * 0.017;
  for (let j = 0; j < n; j++) {
    const x0 = a + (b - a) * j / n, x1 = a + (b - a) * (j + 1) / n;
    walls.quad(x0, hem(j), bow(j), x1, hem(j + 1), bow(j + 1), x1, level, FRONT, x0, level, FRONT, uv(CLOTH + j * 9.5, y + 126, 13.5, 128));
  }
  return { frame, first, last: walls.vertexCount };
}

export function supperTable(walls: THREE.BufferGeometry, cover: ReturnType<typeof coverBench>) {
  const { first, last, frame: f } = cover;
  const pos = walls.getAttribute('position');
  // Roll out from the back of the bench when the roller shutter comes down. Geometry starts
  // fully extended so even the first frame's bounding box encompasses it.
  const laid: { x: number; y: number; z: number; depth: number }[] = [];
  for (let i = first; i < last; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    laid.push({ x, y: pos.getY(i), z, depth: (x - f.x) * f.sin + (z - f.z) * f.cos - BACK });
  }
  let lastAmount = 1;
  return (hours: number) => {
    const t = smoothstep(SUPPER.from, SUPPER.from + 0.055, hours) * (1 - smoothstep(SUPPER.until, SUPPER.until + 0.055, hours));
    if (t === lastAmount) return;
    lastAmount = t;
    const drape = smoothstep(0.8, 1, t);
    for (let j = 0; j < laid.length; j++) {
      const p = laid[j]!;
      const d = p.depth * (1 - t);
      const y = p.y < CURB_H + 0.75 ? CURB_H + 0.8 + (p.y - CURB_H - 0.8) * drape : p.y;
      pos.setXYZ(first + j, p.x - d * f.sin, t ? y : CURB_H + 0.82, p.z - d * f.cos);
    }
    pos.needsUpdate = true;
  };
}
