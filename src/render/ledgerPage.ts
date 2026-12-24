// The page of the sergeant's ledger that Last Call ends on, as a leaf of paper with his writing on it: names, how long,
// and what they cost him, each struck out when he was done with them, but for one. He prints in capitals with a ballpoint,
// drawn here stroke by stroke, so that it is the same hand on every machine.
import * as THREE from 'three';

/** The leaf (m), and its picture (pixels). */
export const LEAF = { w: 0.15, h: 0.21 } as const;
const W = 640;
const H = 896;

/** His letters on a grid of 4 by 6, y down: strokes parted by `|`, points by spaces. */
const HAND: Record<string, string> = {
  A: '0,6 2,0 4,6|1,4 3,4', B: '0,0 0,6 3,6 4,5 3,3 0,3|0,0 3,0 3.5,1.5 3,3', C: '4,1 2.5,0 0.5,1 0,3 0.5,5 2.5,6 4,5', D: '0,0 0,6 2.5,6 4,4 4,2 2.5,0 0,0',
  E: '4,0 0,0 0,6 4,6|0,3 3,3', G: '4,1 2.5,0 0.5,1 0,3 0.5,5 2.5,6 4,5 4,3.5 2.5,3.5', H: '0,0 0,6|4,0 4,6|0,3 4,3', I: '2,0 2,6|1,0 3,0|1,6 3,6',
  K: '0,0 0,6|4,0 0,3.4 4,6', L: '0,0 0,6 4,6', M: '0,6 0,0 2,3.5 4,0 4,6', N: '0,6 0,0 4,6 4,0', O: '2,0 0.5,1 0,3 0.5,5 2,6 3.5,5 4,3 3.5,1 2,0',
  P: '0,6 0,0 3,0 4,1.5 3,3 0,3', R: '0,6 0,0 3,0 4,1.5 3,3 0,3|2,3 4,6', S: '4,1 2.5,0 0.5,0.6 0.5,2.4 3.5,3.6 3.7,5.2 2,6 0,5', T: '0,0 4,0|2,0 2,6',
  V: '0,0 2,6 4,0', W: '0,0 1,6 2,2 3,6 4,0', Y: '0,0 2,3 4,0|2,3 2,6', Z: '0,0 4,0 0,6 4,6',
  0: '2,0 0.4,1.5 0.4,4.5 2,6 3.6,4.5 3.6,1.5 2,0', 1: '1,1 2,0 2,6', 2: '0.3,1.2 2,0 3.6,1.2 3.2,2.8 0.3,6 4,6', 3: '0.4,0.6 2,0 3.6,1.4 1.8,2.8 3.8,4.4 2,6 0.2,5.2', 4: '3,6 3,0 0,4 4,4',
  5: '3.8,0 0.6,0 0.4,2.6 2.6,2.4 3.8,4 2.4,6 0.2,5.4', 6: '3.4,0.2 1,2 0.4,4.4 2,6 3.6,4.6 2.6,3 0.6,3.8', 8: '2,2.8 0.6,1.5 2,0 3.4,1.5 2,2.8 0.3,4.5 2,6 3.7,4.5 2,2.8', 9: '3.4,2.4 1.6,3.2 0.5,1.6 2,0 3.4,1.4 3,6',
  $: '4,1.4 2,0.6 0.5,1.6 3.6,4 2,5.4 0.2,4.6|2,-0.6 2,6.6', '.': '1.8,5.8 2.1,6', '-': '0.8,3 3.2,3',
};

/** [name, how long, dollars, struck out]. */
const ROWS: ReadonlyArray<readonly [string, string, string, boolean]> = [
  ['R. ORTIZ', '2 YRS', '$150', true],
  ['W. HADDAD', '9 MO', '$220', true],
  ['KAI NAVARRO', '6 YRS', '$400', false],
  ['L. SPENCE', '3 YRS', '$180', true],
  ['T. GRANT', '1 YR', '$90', true],
];

/** A small steady wobble, the same every time the page is drawn. */
const wobble = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

/** Writes `text` in his hand from (x, y), `size` pixels high; returns where the next letter would stand. */
export function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, seed: number): number {
  const k = size / 6;
  for (const [i, ch] of [...text].entries()) {
    const strokes = HAND[ch];
    const [ox, oy, lean] = [x, y + wobble(seed + i * 3) * size * 0.035, 0.12 + wobble(seed + i * 5) * 0.05];
    for (const stroke of strokes ? strokes.split('|') : []) {
      g.beginPath();
      for (const [j, p] of stroke.split(' ').entries()) {
        const [px, py] = p.split(',').map(Number) as [number, number];
        const at = [ox + px * k + (6 - py) * k * lean + wobble(seed + i * 11 + j) * k * 0.16, oy + py * k + wobble(seed + i * 13 + j) * k * 0.16] as const;
        if (j) g.lineTo(...at);
        else g.moveTo(...at);
      }
      g.stroke();
    }
    x += k * (ch === 'I' || ch === '.' || ch === ' ' ? 4 : 5.4);
  }
  return x;
}

function draw(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#ece2c8';
  g.fillRect(0, 0, W, H);
  // Older at its edges, and torn out along the left one.
  const old = g.createRadialGradient(W / 2, H / 2, W * 0.35, W / 2, H / 2, W * 0.85);
  old.addColorStop(0, 'rgba(150,110,50,0)');
  old.addColorStop(1, 'rgba(150,110,50,0.32)');
  g.fillStyle = old;
  g.fillRect(0, 0, W, H);
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(70,110,150,0.45)';
  for (let y = 150; y < H - 30; y += 60) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  g.strokeStyle = 'rgba(190,60,60,0.55)';
  g.beginPath();
  g.moveTo(62, 0);
  g.lineTo(62, H);
  g.stroke();
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = '#1d2a55';
  g.lineWidth = 4;
  write(g, '41', W - 96, 52, 44, 5);
  let y = 172;
  for (const [n, [name, time, paid, struck]] of ROWS.entries()) {
    const his = !struck;
    const size = his ? 62 : 33;
    g.lineWidth = his ? 7 : 4;
    g.strokeStyle = '#1d2a55';
    if (his) {
      write(g, name.split(' ')[0]!, 92, y, 104, n * 97);
      write(g, name.split(' ')[1]!, 92, y + 130, size, n * 97 + 40);
      g.lineWidth = 5;
      write(g, time, 92, y + 216, 42, n * 31 + 7);
      g.lineWidth = 7;
      write(g, paid, 400, y + 206, 58, n * 53 + 3);
      y += 312;
      continue;
    }
    write(g, name, 92, y, size, n * 97);
    write(g, time, 372, y, size * 0.9, n * 31 + 7);
    write(g, paid, 505, y, size * 0.9, n * 53 + 3);
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(80, y + 20 + wobble(n) * 6);
    g.quadraticCurveTo(W / 2, y + 16 + wobble(n + 9) * 10, W - 24, y + 20 + wobble(n + 4) * 8);
    g.stroke();
    y += 84;
  }
}

/** The scrap of paper Mama Lou sends him to the buyer with, off the pad on her workbench (m). */
export const NOTE = { w: 0.1, h: 0.13 } as const;

function drawNote(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#e9e6d8';
  g.fillRect(0, 0, W, H);
  // A thumb with oil on it had it first.
  const oil = g.createRadialGradient(W * 0.86, H * 0.84, 10, W * 0.86, H * 0.84, 120);
  oil.addColorStop(0, 'rgba(60,45,30,0.5)');
  oil.addColorStop(1, 'rgba(60,45,30,0)');
  g.fillStyle = oil;
  g.fillRect(0, 0, W, H);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = '#7a1f1f';
  g.lineWidth = 9;
  write(g, 'HILLCREST', 60, 270, 64, 11);
  write(g, 'THE PARK', 60, 390, 64, 23);
  g.lineWidth = 7;
  write(g, 'HE HAS A WATCH', 60, 560, 42, 37);
  write(g, 'BE ON TIME', 60, 650, 42, 53);
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(56, 730);
  g.quadraticCurveTo(200, 716, 372, 734);
  g.stroke();
}

/** The leaf: its face to +z, its head to +y, the back of it bare. */
export function leafGeometry({ w, h }: { w: number; h: number } = LEAF): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, 0.0012);
  const uv = geo.getAttribute('uv');
  // (BoxGeometry's faces: +x, -x, +y, -y, +z, -z, four corners each. All but the face are of the bare paper at its foot.)
  for (let i = 0; i < uv.count; i++) if (i < 16 || i >= 20) uv.setXY(i, 0.04, 0.02);
  return geo;
}

/** Its writing, or null where there is nothing to draw it on (a test without a page). */
export function leafTexture(note = false): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) return null;
  (note ? drawNote : draw)(g);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
