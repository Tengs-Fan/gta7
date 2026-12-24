// The coast's stunt ramps: a deck of worn steel plates on an open frame, hazard stripes on its lip. The deck is the plane
// the sim drives on (StaticWorld rampHeight). Two draws for all of them: the decks, and the frames in the decor's program.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import type { Ramp } from '../../world/layout';
import { GeoBuilder, type RGB } from '../geo';
import { canvas, toTexture } from '../textures/misc';
import { bar } from './promenade';

type V = [number, number, number];

const STEEL: RGB = [0.13, 0.135, 0.14];
const YELLOW: RGB = [0.5, 0.33, 0.035];
const BLACK: RGB = [0.03, 0.03, 0.03];
const RUSTY: RGB = [0.17, 0.085, 0.045];

/** The frame's posts stand this far apart (m), from the lip back to where the deck is too low for them. */
const POSTS = 1.9;
const LOWEST = 0.45;

export function addRamp(deck: GeoBuilder, frame: GeoBuilder, r: Ramp, base: number): void {
  const [fx, fz] = [Math.sin(r.heading), Math.cos(r.heading)];
  const [hw, hl] = [r.width / 2, r.length / 2];
  const P = (along: number, side: number, h: number): V => [r.x + fx * along + fz * side, base + h, r.z + fz * along - fx * side];
  const high = (along: number) => (r.height * (along + hl)) / r.length;
  deck.quad(...P(-hl, -hw, 0.02), ...P(-hl, hw, 0.02), ...P(hl, hw, r.height), ...P(hl, -hw, r.height), [0, 0, 1, 0, 1, 1, 0, 1]);

  // The edges: a channel down each side, striped towards the lip, and one across it.
  const deep = 0.2;
  for (const s of [-1, 1]) {
    const side = s * (hw + 0.012);
    for (let a = -hl; a < hl - 0.01; a += 0.55) {
      const b = Math.min(hl, a + 0.55);
      const c = a < hl - 2.8 ? YELLOW : Math.round((hl - a) / 0.55) % 2 ? YELLOW : BLACK;
      const [p, q] = s > 0 ? [a, b] : [b, a];
      frame.quad(...P(p, side, Math.max(0, high(p) - deep)), ...P(q, side, Math.max(0, high(q) - deep)), ...P(q, side, high(q) + 0.015), ...P(p, side, high(p) + 0.015), [0, 0, 1, 0, 1, 1, 0, 1], c);
    }
  }
  for (let k = 0; k < 12; k++) {
    const [a, b] = [-hw + (k * r.width) / 12, -hw + ((k + 1) * r.width) / 12];
    frame.quad(...P(hl + 0.012, a, r.height - deep), ...P(hl + 0.012, a, r.height + 0.01), ...P(hl + 0.012, b, r.height + 0.01), ...P(hl + 0.012, b, r.height - deep), [0, 0, 1, 0, 1, 1, 0, 1], k % 2 ? YELLOW : BLACK);
  }

  const posts: number[] = [];
  for (let a = hl - 0.12; high(a) > LOWEST; a -= POSTS) posts.push(a);
  const low = posts[posts.length - 1]!;
  const rows = [-hw + 0.12, 0, hw - 0.12];
  for (const [i, side] of rows.entries()) {
    const c = i === 1 ? RUSTY : STEEL;
    bar(frame, P(-hl + 0.6, side, Math.max(0.03, high(-hl + 0.6) - 0.08)), P(hl - 0.06, side, high(hl - 0.06) - 0.12), 0.09, c);
    bar(frame, P(low - 0.9, side, 0.05), P(hl - 0.06, side, 0.05), 0.08, c);
    for (const [k, a] of posts.entries()) {
      bar(frame, P(a, side, 0), P(a, side, high(a) - 0.12), 0.07, c);
      // A brace from each post's head down to the next one's foot.
      if (i !== 1 && k + 1 < posts.length) bar(frame, P(a - 0.05, side, high(a) - 0.2), P(posts[k + 1]! + 0.05, side, 0.1), 0.045, c);
    }
  }
  // Beams across under the deck, and the back braced both ways.
  for (let a = low; a < hl; a += POSTS / 2) bar(frame, P(a, -hw + 0.02, high(a) - 0.13), P(a, hw - 0.02, high(a) - 0.13), 0.075, RUSTY);
  const back = posts[0]!;
  bar(frame, P(back, rows[0]!, 0.05), P(back, rows[2]!, 0.05), 0.08, STEEL);
  for (const [a, b] of [[rows[0]!, 0], [0, rows[2]!]] as const) {
    bar(frame, P(back, a, 0.12), P(back, b, r.height - 0.3), 0.035, STEEL);
    bar(frame, P(back + 0.07, a, r.height - 0.3), P(back + 0.07, b, 0.12), 0.035, STEEL);
  }
}

/** Metres of deck the picture stands for: across, and up the slope. */
const [W, H] = [6.5, 11.2];
const PX = 88;

/** Plates bolted down in rows, rust at their edges, two lanes of rubber, and stripes scraped off the lip. */
function deckTexture(): THREE.CanvasTexture {
  const [c, x] = canvas(Math.round(W * PX), Math.round(H * PX));
  const rng = new Rng(0x4a3d);
  const rnd = () => rng.next();
  // (The picture's top is the lip.)
  const [cols, rows] = [4, 7];
  const [pw, ph] = [c.width / cols, c.height / rows];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const v = 84 + rnd() * 30;
      const warm = rnd() * 14;
      x.fillStyle = `rgb(${v + warm},${v + 2},${v - warm * 0.4})`;
      x.fillRect(i * pw, j * ph, pw + 1, ph + 1);
    }
  }
  const blot = (px: number, py: number, r: number, rgb: string, a: number) => {
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g;
    x.fillRect(px - r, py - r, 2 * r, 2 * r);
  };
  // Rust creeps in from the seams.
  for (let k = 0; k < 520; k++) {
    const across = rnd() < 0.5;
    const px = across ? rnd() * c.width : Math.round(rnd() * cols) * pw + (rnd() - 0.5) * 16;
    const py = across ? Math.round(rnd() * rows) * ph + (rnd() - 0.5) * 16 : rnd() * c.height;
    blot(px, py, 5 + rnd() * 24, rnd() < 0.5 ? '96,52,26' : '70,42,26', 0.2 + rnd() * 0.4);
  }
  for (let k = 0; k < 60; k++) blot(rnd() * c.width, rnd() * c.height, 20 + rnd() * 70, rnd() < 0.5 ? '40,38,36' : '150,146,138', 0.1 + rnd() * 0.12);
  // Seams, and the bolts by them.
  x.strokeStyle = 'rgba(18,16,15,0.9)';
  x.lineWidth = 2.2;
  x.beginPath();
  for (let i = 0; i <= cols; i++) { x.moveTo(i * pw, 0); x.lineTo(i * pw, c.height); }
  for (let j = 0; j <= rows; j++) { x.moveTo(0, j * ph); x.lineTo(c.width, j * ph); }
  x.stroke();
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      for (const [u, v] of [[0.07, 0.07], [0.5, 0.05], [0.93, 0.07], [0.07, 0.93], [0.5, 0.95], [0.93, 0.93]] as const) {
        const [px, py] = [(i + u) * pw, (j + v) * ph];
        x.fillStyle = 'rgba(20,16,14,0.75)';
        x.beginPath(); x.arc(px + 0.8, py + 1, 4, 0, 7); x.fill();
        x.fillStyle = 'rgba(150,144,134,0.9)';
        x.beginPath(); x.arc(px, py, 2.7, 0, 7); x.fill();
      }
    }
  }
  // The stripes, 0.75 m up to the lip.
  const lip = 0.75 * PX;
  x.save();
  x.beginPath(); x.rect(0, 0, c.width, lip); x.clip();
  x.fillStyle = 'rgba(24,23,22,0.95)';
  x.fillRect(0, 0, c.width, lip);
  x.fillStyle = 'rgba(206,158,34,0.95)';
  for (let px = -lip; px < c.width + lip; px += 74) {
    x.beginPath(); x.moveTo(px, lip); x.lineTo(px + 37, lip); x.lineTo(px + 37 + lip, 0); x.lineTo(px + lip, 0); x.fill();
  }
  x.restore();
  // Rubber and scrapes up the slope, thickest where the wheels run.
  for (let k = 0; k < 260; k++) {
    const lane = (rnd() < 0.5 ? 0.33 : 0.62) + (rnd() - 0.5) * 0.24;
    const px = lane * c.width;
    const y0 = rnd() * c.height;
    const len = (0.6 + rnd() * 3.4) * PX;
    const rubber = rnd() < 0.72;
    x.strokeStyle = rubber ? `rgba(16,15,15,${0.05 + rnd() * 0.13})` : `rgba(178,172,160,${0.08 + rnd() * 0.2})`;
    x.lineWidth = rubber ? 8 + rnd() * 9 : 0.8 + rnd() * 1.4;
    x.beginPath(); x.moveTo(px, y0); x.lineTo(px + (rnd() - 0.5) * 26, y0 - len); x.stroke();
  }
  return toTexture(c);
}

/** One raised lozenge pattern of chequer plate, 0.24 m a tile. */
function treadTexture(): THREE.CanvasTexture {
  const [c, x] = canvas(64, 64);
  x.fillStyle = '#404040';
  x.fillRect(0, 0, 64, 64);
  x.strokeStyle = '#ffffff';
  x.lineCap = 'round';
  x.lineWidth = 4;
  for (const [px, py, s] of [[16, 16, 1], [48, 16, -1], [16, 48, -1], [48, 48, 1]] as const) {
    x.beginPath(); x.moveTo(px - 8, py - 8 * s); x.lineTo(px + 8, py + 8 * s); x.stroke();
  }
  const t = toTexture(c, false);
  t.repeat.set(W / 0.24, H / 0.24);
  return t;
}

export const deckMaterial = (): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ map: deckTexture(), bumpMap: treadTexture(), bumpScale: 1.2, roughness: 0.58, metalness: 0.25, side: THREE.DoubleSide });
