// Procedurally generated canvas textures: vehicle roof signs.

import * as THREE from 'three';
import { canvas, toTexture } from './misc';

export function taxiSignTexture(): THREE.Texture {
  const [c, ctx] = canvas(256, 64);
  ctx.fillStyle = '#151b23';
  ctx.fillRect(0, 0, 256, 64);
  const glow = ctx.createLinearGradient(0, 6, 0, 56);
  glow.addColorStop(0, '#ffb323');
  glow.addColorStop(0.42, '#ffeb99');
  glow.addColorStop(1, '#f6ad19');
  ctx.fillStyle = glow;
  ctx.fillRect(5, 6, 246, 50);
  ctx.fillStyle = '#10131b';
  for (const x of [12, 198]) {
    for (let i = 0; i < 5; i++) ctx.fillRect(x + 9 * i, 22 + 9 * (i % 2), 9, 9);
  }
  ctx.font = '900 43px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TAXI', 128, 33, 122);
  return toTexture(c, true, false);
}

/** The artwork of the cars' trims (carTrim.ts) (ART there gives the cells), and plain colours along the bottom. All invented names. */
export function carTrimTexture(): THREE.Texture {
  const [c, ctx] = canvas(1024, 1024);
  ctx.fillStyle = '#777';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = (text: string, x: number, y: number, size: number, width: number, paint: string, face = '900', family = 'Arial, sans-serif'): void => {
    ctx.font = `${face} ${size}px ${family}`;
    ctx.fillStyle = paint;
    ctx.fillText(text, x, y, width);
  };
  const panel = (x: number, y: number, w: number, h: number, paint: string, draw: () => void): void => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.translate(x, y);
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, w, h);
    draw();
    ctx.restore();
  };
  const blob = (x: number, y: number, rx: number, ry: number, paint: string, turn = 0): void => {
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
    ctx.fill();
  };
  const slab = (pts: readonly number[], paint: string): void => {
    ctx.fillStyle = paint;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
    ctx.fill();
  };
  // Box sides, 512 x 208 each.
  panel(0, 0, 512, 208, '#f1efe6', () => {
    slab([0, 208, 0, 150, 190, 108, 512, 146, 512, 208], '#2f6b3c');
    slab([0, 208, 0, 178, 230, 132, 512, 170, 512, 208], '#5d9a4a');
    for (const [x, y, p] of [[412, 120, '#c8392b'], [448, 136, '#e0872c'], [384, 142, '#d9b62c'], [424, 158, '#a82a22']] as const) blob(x, y, 27, 25, p);
    words('MARCHÉ VERGER', 205, 62, 58, 380, '#245a31');
    words('fruits & légumes · farm to city', 205, 106, 23, 360, '#4a4a42', 'italic 700', 'Georgia, serif');
  });
  panel(512, 0, 512, 208, '#1f4f86', () => {
    slab([300, 0, 420, 0, 320, 208, 200, 208], '#f2b21d');
    slab([440, 0, 480, 0, 380, 208, 340, 208], '#f2b21d');
    words('GROS BRAS', 150, 74, 60, 270, '#ffffff');
    words('MOVERS', 128, 124, 42, 200, '#f2b21d');
    words('555-0177', 430, 176, 34, 150, '#ffffff');
  });
  panel(0, 208, 512, 208, '#7a1f23', () => {
    blob(108, 104, 82, 82, '#ead9b0');
    blob(108, 104, 70, 70, '#7a1f23');
    words('B', 108, 110, 96, 90, '#ead9b0', '700', 'Georgia, serif');
    words('BRASSERIE', 342, 74, 50, 290, '#ead9b0', '700', 'Georgia, serif');
    words('DU PORT', 342, 130, 50, 260, '#ead9b0', '700', 'Georgia, serif');
    words('brewed on the docks since 1911', 342, 178, 18, 290, '#d8b778', 'italic 400', 'Georgia, serif');
  });
  panel(512, 208, 512, 208, '#eceff0', () => {
    slab([0, 150, 512, 150, 512, 208, 0, 208], '#d3542a');
    slab([40, 130, 40, 60, 150, 60, 150, 130], '#3b4a54');
    slab([26, 66, 96, 18, 166, 66], '#d3542a');
    words('NORDMEUBLE', 330, 78, 54, 320, '#25323a');
    words('furniture for real rooms', 330, 120, 22, 300, '#5d6b73', '400');
    words('Free delivery within the city', 256, 180, 25, 440, '#ffffff', '700');
  });
  // Van sides, 512 x 170.
  panel(0, 416, 512, 170, '#1d5c8f', () => {
    blob(80, 92, 34, 42, '#bfe3f5');
    slab([48, 80, 80, 18, 112, 80], '#bfe3f5');
    words('AQUEDUCT', 306, 62, 56, 340, '#ffffff');
    words('plumbing · heating · 24 h', 306, 118, 27, 340, '#bfe3f5', '700');
  });
  panel(512, 416, 512, 170, '#e7c23a', () => {
    slab([66, 14, 30, 96, 66, 96, 50, 156, 112, 70, 74, 70, 98, 14], '#20262b');
    words('VOLT & FILS', 312, 62, 54, 350, '#20262b');
    words('electricians  555-0139', 312, 118, 27, 340, '#20262b', '700');
  });
  panel(0, 586, 512, 170, '#f3e3e0', () => {
    for (let k = 0; k < 6; k++) blob(86 + 30 * Math.cos(k * 1.047), 84 + 30 * Math.sin(k * 1.047), 22, 22, '#c9496b');
    blob(86, 84, 17, 17, '#f0c648');
    words('Fleurs Odile', 314, 72, 60, 340, '#8d2b48', 'italic 700', 'Georgia, serif');
    words('weddings · funerals · sorry', 314, 126, 24, 330, '#6d5257', '400', 'Georgia, serif');
  });
  panel(512, 586, 512, 170, '#3c2a20', () => {
    blob(88, 88, 58, 36, '#d99a4e', -0.25);
    for (const x of [62, 88, 114]) slab([x - 5, 70, x + 5, 66, x + 12, 104, x + 2, 108], '#8a5422');
    words('PAIN PERDU', 318, 66, 52, 330, '#f4e3c4', '700', 'Georgia, serif');
    words('bakery, since this morning', 318, 120, 25, 320, '#d9b98b', 'italic 400', 'Georgia, serif');
  });
  // Taxi roof boards, 340 x 112.
  panel(0, 756, 340, 112, '#101a33', () => {
    words('RADIO MINUIT', 170, 40, 40, 300, '#ffd75e');
    words('awake when you are', 170, 82, 22, 300, '#ffffff', '400');
  });
  panel(342, 756, 340, 112, '#e9f1ee', () => {
    blob(52, 56, 30, 30, '#e5572f');
    words('CAFÉ SOLEIL', 210, 42, 36, 240, '#22313a');
    words('two blocks from here', 210, 80, 21, 230, '#4d5d66', '400');
  });
  panel(684, 756, 340, 112, '#b32232', () => {
    words('LAKEFRONT FM', 170, 44, 40, 310, '#ffffff');
    words('GAME NIGHT LIVE', 170, 86, 24, 300, '#ffd9a8', '700');
  });
  // Plain colours, 64 px each.
  Object.values(TRIM_COLORS).forEach((paint, i) => {
    ctx.fillStyle = paint;
    ctx.fillRect(i * 64, 896, 64, 128);
  });
  return toTexture(c, true, false);
}

/** The plain colours along the bottom of carTrimTexture. */
export const TRIM_COLORS = {
  black: '#24272a', steel: '#a9afb3', wood: '#8c6a44', grey: '#3a3d40', red: '#a3261e', green: '#3f5d3a',
  yellow: '#d8a92a', white: '#d9ded9', orange: '#c9793a', slate: '#5f6b72', blue: '#1f4a70', cream: '#efe7d2',
} as const;
