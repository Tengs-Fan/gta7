// Enamel, engraved brass and cutouts for the Saltworks. The glass, steam and lamp halos
// use translucent parts of the same sheet as the metalwork.
import { Rng } from '../../core/rng';
import { canvas, noise, toTexture } from '../textures/misc';

const TAU = 2 * Math.PI;
type Ink = CanvasRenderingContext2D;
function cell(x: number, y: number, w: number, h = w) {
  const l = x / 1024, r = (x + w) / 1024, b = 1 - (y + h) / 768, t = 1 - y / 768;
  return [l, b, r, b, r, t, l, t];
}
export const PLATE = {
  dial: cell(6, 6, 500), wheel: cell(4, 516, 248), gauge: cell(258, 520, 144),
  brass: cell(518, 5, 500, 224), flowers: cell(517, 243, 502, 263),
  steam: cell(514, 514, 252), light: cell(770, 514, 252), plain: cell(455, 569, 4),
};

function ring(c: Ink, r: number, color: string | CanvasGradient, width = 0): void {
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  if (width) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  } else {
    c.fillStyle = color;
    c.fill();
  }
}

const ink = '#0d1f21';
const gilt = '#f1cf82';
function lettering(c: Ink, words: string, y: number, size: number, w: number, color: string): void {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.font = 'bold ' + size + 'px Georgia, serif';
  c.fillText(words, 0, y, w);
}

function enamel(c: Ink): void {
  c.save();
  c.translate(256, 256);
  const wash = c.createRadialGradient(-40, -50, 20, 0, 0, 249);
  wash.addColorStop(0, '#fffbee');
  wash.addColorStop(0.8, '#fff0d1');
  wash.addColorStop(1, '#bc8748');
  ring(c, 247, wash);
  ring(c, 243, ink, 9);
  ring(c, 228, ink, 3);
  ring(c, 205, ink, 2.5);
  ring(c, 122, '#915627', 2);
  ring(c, 116, '#915627', 1.5);
  const hours = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let i = 0; i < 60; i++) {
    c.fillStyle = ink;
    c.fillRect(i % 5 ? -1.9 : -5, -229, i % 5 ? 3.8 : 10, 24);
    if (!(i % 5)) lettering(c, hours[i / 5]!, -161, 65, 75, ink);
    c.rotate(TAU / 60);
  }
  lettering(c, 'SALTWORKS', -54, 26, 153, ink);
  lettering(c, 'C E D A R', 49, 20, 114, '#7c3924');
  lettering(c, 'HARBOUR', 73, 18, 119, '#7c3924');
  ring(c, 15, '#985129');
  c.restore();

  c.save();
  c.translate(330, 592);
  ring(c, 70, gilt);
  ring(c, 63, '#f7e8c3');
  ring(c, 65, ink, 6);
  lettering(c, 'PSI', 28, 17, 54, ink);
  for (let i = -12; i <= 12; i++) {
    c.save();
    c.rotate(i * 0.178);
    c.fillStyle = i > 6 ? '#d02c13' : ink;
    c.fillRect(-1.9, -57, 3.8, i % 3 ? 7 : 14);
    c.restore();
  }
  c.rotate(0.76);
  c.fillStyle = '#c92d16';
  c.fillRect(-3, -53, 6, 68);
  ring(c, 7, ink);
  c.restore();
}

function brass(c: Ink): void {
  c.save();
  c.translate(768, 117);
  c.fillStyle = '#132f31';
  c.fillRect(-252, -113, 504, 226);
  for (const r of [9, 17]) {
    c.strokeStyle = r === 9 ? gilt : '#b68445';
    c.lineWidth = r === 9 ? 4 : 2;
    c.strokeRect(-250 + r, -112 + r, 500 - 2 * r, 224 - 2 * r);
  }
  lettering(c, '✦   C E D A R   H A R B O U R   ✦', -65, 22, 396, gilt);
  lettering(c, 'SALTWORKS', -15, 58, 399, '#fff1bd');
  lettering(c, 'S T E A M    C L O C K', 30, 27, 390, gilt);
  lettering(c, 'WHISTLES ON THE QUARTER', 71, 21, 381, '#ffe4ad');
  c.restore();

  // A cut-through wheel. The thin bright line on the inner rim catches the sun as the escapement advances.
  c.save();
  c.translate(128, 640);
  for (let i = 0; i < 24; i++) {
    c.fillStyle = '#d48c36';
    c.fillRect(-7, -120, 14, 21);
    c.fillStyle = '#ffe7a3';
    c.fillRect(-7, -120, 14, 4);
    if (i % 4 === 0) {
      c.fillRect(-8, -94, 16, 94);
      c.fillStyle = '#d79140';
      c.fillRect(-8, -94, 12, 94);
    }
    c.rotate(TAU / 24);
  }
  ring(c, 96, '#c48234', 19);
  ring(c, 99, gilt, 8);
  ring(c, 87, '#fff4bc', 3);
  ring(c, 23, '#865023');
  ring(c, 17, gilt);
  ring(c, 8, ink);
  c.restore();
}

function basket(c: Ink, rng: Rng): void {
  const dot = (x: number, y: number, r: number, h: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, r, h, rng.range(-1.2, 1.2), 0, TAU);
    c.fill();
  };
  const flowers = ['#f65278', '#ff8b85', '#cf2857', '#ffedf6', '#b59bf8'];
  for (let j = 0; j < 130; j++) {
    const u = rng.range(-1, 1);
    const y = 352 - 48 * (1 - u * u) + rng.range(-26, 29);
    for (let k = 0; k <= 3; k++) {
      const x = 768 + u * (195 + k * 8) + rng.range(-10, 10);
      const z = y + k * (10 + 20 * Math.abs(u));
      dot(x, z, 22, 11, rng.pick(['#254520', '#477331', '#76a447', '#84b943']));
      if (rng.next() < 0.62) continue;
      const color = rng.pick(flowers);
      for (let i = 0; i < 5; i++) dot(x + Math.cos(i * TAU / 5) * 7, z + Math.sin(i * TAU / 5) * 7, 7, 6, color);
      dot(x, z, 3, 4, '#ffda4c');
    }
  }
}

export function saltworksSheet() {
  const [sheet, c] = canvas(1024, 768), rng = new Rng(882);
  enamel(c);
  brass(c);
  basket(c, rng);
  c.fillStyle = '#fff';
  c.fillRect(417, 525, 84, 115);
  function puff(x: number, y: number, radius: number, density: number): void {
    const g = c.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, 'rgba(255,255,255,' + density + ')');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }
  puff(896, 640, 126, 1);
  puff(640, 640, 125, 0.74);
  for (let i = 0; i < 78; i++) {
    const a = rng.range(0, TAU), d = rng.range(13, 88);
    puff(640 + d * Math.sin(a), 640 + d * Math.cos(a), rng.range(13, 43), rng.range(0.09, 0.35));
  }
  return toTexture(sheet, true, false);
}

/** Stagger the overlapping fans by half a span on each successive row. */
export function saltworksPavers() {
  const [sheet, c] = canvas(512, 512), rng = new Rng(597);
  c.fillStyle = '#735951';
  c.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 5; j++) for (let i = -1; i < 3; i++) {
    const x = 256 * i + (j % 2 ? 128 : 0), y = 128 * (j + 1);
    c.save();
    c.beginPath();
    c.rect(x - 128, y - 256, 256, 256);
    c.clip();
    for (let r = 96; r < 256; r += 16) {
      const n = Math.round(r * Math.PI / 53);
      const da = Math.PI / (2 * n);
      for (let k = 0; k < n; k++) {
        const a = -0.75 * Math.PI + k * da + 0.355 / r, b = a + da - 0.71 / r;
        c.beginPath();
        c.arc(x, y, r + 16, a, b);
        c.arc(x, y, r, b, a, true);
        c.closePath();
        c.fillStyle = rng.pick(['#a16d59', '#a27563', '#b08474', '#b18470', '#b68169', '#9a6552', '#aa7665']);
        c.fill();
        c.strokeStyle = '#715143';
        c.lineWidth = 1.2;
        c.stroke();
        c.beginPath();
        c.arc(x, y, r + 14.5, a, b);
        c.strokeStyle = '#cba594';
        c.stroke();
      }
    }
    c.restore();
  }
  noise(c, 512, 512, rng, 26);
  return toTexture(sheet);
}
