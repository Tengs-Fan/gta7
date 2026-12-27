// Enamel wayfinding and a screen print of the view from the end of the walk.
import { WINDWARD } from '../../world/country/windward';
import { canvas, toTexture } from '../textures/misc';

const ink = '#102d3b', cream = '#fff6dc', gold = '#ffc358', teal = '#67e0d2';
const rect = (x: number, y: number, w: number, h: number) =>
  [x / 1024, 1 - (y + h) / 1024, (x + w) / 1024, 1 - y / 1024] as const;
export const TITLE = rect(5, 5, 1014, 108);
export const NORTH = rect(5, 122, 502, 72);
export const SOUTH = rect(517, 122, 502, 72);
export const GUIDE = rect(5, 208, 502, 810);
export const POSTER = rect(522, 214, 492, 794);

export function windwardArt() {
  const [sheet, c] = canvas(1024, 1024);
  const fill = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  function label(x: number, y: number, text: string, size: number, color: string, weight = 700) {
    c.fillStyle = color;
    c.font = weight + ' ' + size + 'px sans-serif';
    c.fillText(text, x, y);
  }
  function shape(color: string, ...points: number[]) {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
    c.closePath();
    c.fill();
  }
  // A rising wind. The five curved vanes point towards the higher pair of spars.
  function seal(x: number, y: number, k: number) {
    c.save();
    c.translate(x, y);
    c.scale(k, k);
    for (let i = 0; i < 5; i++) {
      const u = 18 * i, h = 40 + i * 8;
      c.fillStyle = i === 4 ? gold : teal;
      c.beginPath();
      c.moveTo(u, 0);
      c.quadraticCurveTo(u + 13, -h * 0.38, u + 22, -h);
      c.quadraticCurveTo(u + 16, -h * 0.34, u + 14, 0);
      c.fill();
    }
    c.restore();
  }
  fill(0, 0, 1024, 1024, ink);
  seal(28, 96, 1.06);
  c.letterSpacing = '9px';
  label(165, 91, WINDWARD.toUpperCase(), 81, cream);
  c.letterSpacing = '0px';
  for (const [i, name] of ['NORTH GALLERY', 'SOUTH GALLERY'].entries()) {
    const x = 512 * i;
    fill(x + 14, 130, 54, 54, i ? gold : teal);
    label(x + 25, 172, i ? 'B' : 'A', 40, ink);
    label(x + 90, 173, name, 42, cream);
  }

  c.save();
  c.translate(0, 208);
  seal(32, 106, 0.92);
  label(143, 65, 'Windward Hall', 43, cream);
  label(146, 103, 'C E D A R   H A R B O U R', 19, teal);
  // Looking west at the directory. The pier is on the left and the road behind you.
  fill(26, 141, 460, 341, '#22576b');
  fill(26, 378, 460, 104, '#afb89c');
  fill(181, 192, 254, 202, '#ebd9b3');
  fill(26, 441, 460, 15, '#54666b');
  fill(38, 212, 65, 178, '#ebd9b3');
  fill(35, 164, 75, 73, '#ebd9b3');
  for (let i = 0; i < 5; i++) fill(98, 230 + i * 32, 43, 6, '#ebd9b3');
  fill(215, 241, 76, 104, ink);
  fill(325, 241, 76, 104, ink);
  label(238, 303, 'B', 42, gold);
  label(347, 303, 'A', 42, teal);
  label(228, 222, 'OCEAN  WALK', 21, ink);
  fill(27, 407, 186, 24, '#54666b');
  label(47, 425, 'SEAWALL DR', 18, cream);
  label(305, 375, 'You are here', 19, ink);
  c.strokeStyle = ink;
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(361, 388);
  c.lineTo(71, 388);
  c.lineTo(71, 184);
  c.stroke();
  c.fillStyle = '#d14b33';
  c.beginPath();
  c.arc(361, 388, 10, 0, 2 * Math.PI);
  c.fill();
  shape(ink, 59, 193, 71, 172, 83, 193);
  label(113, 191, 'PIER', 18, cream);
  for (const [i, name] of ['Ocean Walk', 'Cedar Pier', 'Westwind Air'].entries()) {
    const y = 556 + i * 93;
    fill(30, y - 52, 452, 2, '#376775');
    label(119, y + 11, name, 42, cream);
    c.save();
    c.translate(67, y - 4);
    if (i) c.rotate(-Math.PI / 2);
    shape(gold, 0, -27, 25, -2, 18, 5, 5, -8, 5, 24, -5, 24, -5, -8, -18, 5, -25, -2);
    c.restore();
  }
  c.restore();

  // Limited inks, warm sky, cool water and a small returning floatplane.
  c.translate(512, 204);
  fill(0, 0, 512, 820, cream);
  fill(30, 32, 452, 746, '#ff9866');
  c.beginPath();
  c.arc(316, 237, 112, 0, Math.PI * 2);
  c.fillStyle = gold;
  c.fill();
  shape('#b15454', 30, 254, 126, 145, 198, 260, 240, 208, 304, 283, 365, 194, 396, 212, 482, 98, 482, 484, 30, 484);
  shape(cream, 63, 218, 126, 145, 164, 206, 130, 179, 125, 204, 112, 185);
  shape(cream, 414, 189, 482, 98, 482, 137, 458, 175, 462, 150);
  shape('#465779', 30, 311, 120, 228, 173, 292, 208, 271, 281, 355, 391, 238, 418, 272, 482, 196, 482, 481, 30, 481);
  fill(30, 420, 452, 358, '#278895');
  for (let i = 0; i < 23; i++) {
    const x = 88 + (i * 89) % 300, y = 433 + (i * 29) % 76;
    fill(x, y, 30 + i % 4 * 11, 2 + i % 5, i % 3 ? teal : gold);
  }
  for (const k of [0, 1]) {
    c.save();
    if (k) { c.translate(512, 48); c.scale(-1, 1); }
    const width = k ? 142 : 202;
    shape(ink, 30, 320, width, 400, width + 28, 429, 30, 412);
    for (let i = 0; i < 22; i++) {
      const x = 44 + (width - 44) * i / 22, y = 335 + i * 3.18, h = 120 - i * 4.1 + 26 * Math.cos(i * 8);
      for (const n of [0.8, 0.56, 0.3]) shape(ink, x - h / 8, y + h * (0.84 - n), x, y - h * n, x + h / 8, y + h * (0.84 - n));
    }
    c.restore();
  }
  shape(ink, 157, 121, 239, 107, 282, 69, 297, 68, 278, 104, 339, 99, 327, 68, 342, 68, 361, 109, 281, 125, 341, 144, 315, 150, 242, 132, 166, 130);
  shape(cream, 175, 116, 245, 104, 238, 119, 176, 125);
  fill(184, 145, 78, 6, ink);
  shape(ink, 197, 129, 205, 129, 214, 146, 206, 146);
  fill(30, 526, 452, 252, ink);
  label(64, 601, 'CEDAR', 76, cream, 900);
  label(64, 682, 'HARBOUR', 70, cream, 900);
  label(68, 746, 'THE   FIVE   SAILS    /    WINDWARD', 19, gold);
  return toTexture(sheet, true, false);
}
