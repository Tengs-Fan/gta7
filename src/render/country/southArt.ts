// One small sheet for both ends of the waterfront. White tubes, shutter windows
// and the ticket booth share a quarter-size night sheet. The wall painting stays matte.
import { Rng } from '../../core/rng';
import { Atlas } from './parts';

type Brush = CanvasRenderingContext2D;
const TYPE = 'Anton, Impact, sans-serif';
const FACE = 'Rajdhani, sans-serif';
const alphabet = 'EASTWHRF';

function lettering(c: Brush) {
  const glow = c.canvas.width < 1024;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '134px ' + TYPE;
  for (let i = 0; i < alphabet.length; i++) {
    const u = i * 128;
    c.fillStyle = glow ? '#030609' : '#193438';
    c.fillRect(u, 0, 128, 160);
    c.strokeStyle = glow ? '#9f4726' : '#ec923f';
    c.lineWidth = 3;
    c.strokeRect(u + 9, 9, 110, 142);
    if (!glow) {
      c.fillStyle = '#0a1e24';
      c.fillText(alphabet[i]!, u + 68, 107, 88);
      c.fillStyle = '#b1b7a5';
      for (const a of [15, 113]) for (const b of [15, 145]) c.fillRect(u + a, b, 3, 3);
    }
    c.shadowColor = '#ffd59a';
    c.shadowBlur = glow ? 1.5 : 0;
    c.fillStyle = glow ? '#b99569' : '#fff0c8';
    c.fillText(alphabet[i]!, u + 64, 102, 88);
    c.shadowBlur = 0;
  }
}

function baths(c: Brush) {
  const glow = c.canvas.width < 1024;
  c.fillStyle = glow ? '#01090d' : '#07567a';
  c.fillRect(0, 0, 1024, 112);
  c.strokeStyle = glow ? '#1c665e' : '#6adac6';
  c.lineWidth = 6;
  for (const y of [59, 73, 87]) {
    c.beginPath();
    c.moveTo(25, y);
    for (let i = 0; i < 4; i++) c.bezierCurveTo(40 + i * 35, y - 18, 45 + i * 35, y + 18, 60 + i * 35, y);
    c.stroke();
  }
  c.fillStyle = glow ? '#da7442' : '#ffb85a';
  c.beginPath();
  c.arc(96, 48, 32, Math.PI, 2 * Math.PI);
  c.fill();
  c.fillStyle = glow ? '#bacfcb' : '#fdf9dc';
  c.font = '84px ' + TYPE;
  c.fillText('ALDER BATHS', 192, 91, 481);
  c.font = 'bold 45px ' + FACE;
  c.fillText('75 M   /   OPEN AIR', 675, 52, 312);
  c.font = 'bold 32px ' + FACE;
  c.fillText('S A L T W A T E R', 677, 88, 312);
}

/** A mural on the cannery's back wall. Broken lines over the bands of paint follow
 * the mortar and the courses of the old concrete blockwork across the whole wall. */
function mural(c: Brush) {
  const rng = new Rng(321007);
  const sky = c.createLinearGradient(0, 0, 0, 195);
  sky.addColorStop(0, '#234669');
  sky.addColorStop(0.5, '#de6462');
  sky.addColorStop(1, '#ffb65f');
  c.fillStyle = sky;
  c.fillRect(0, 0, 1024, 200);
  c.fillStyle = '#ffdd91';
  c.beginPath();
  c.arc(731, 130, 103, 0, Math.PI * 2);
  c.fill();
  const polygon = (color: string, points: number[]) => {
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
    c.fillStyle = color;
    c.fill();
  };
  polygon('#683953', [0, 194, 0, 75, 73, 108, 153, 41, 189, 70, 224, 56, 350, 154, 505, 113,
    578, 73, 636, 133, 710, 184, 846, 110, 879, 126, 979, 44, 1024, 67, 1024, 198]);
  polygon('#ffdabc', [92, 101, 153, 41, 189, 70, 224, 56, 266, 87, 221, 72, 194, 91, 176, 79, 167, 98, 148, 64]);
  polygon('#ffdabc', [919, 96, 979, 44, 1024, 67, 1024, 81, 981, 60, 969, 86, 955, 74]);
  polygon('#254562', [0, 114, 160, 158, 324, 109, 447, 143, 555, 110, 677, 190, 806, 150,
    940, 130, 1024, 113, 1024, 213, 0, 213]);
  c.fillStyle = '#186878';
  c.fillRect(0, 190, 1024, 170);
  for (let i = 0; i < 135; i++) {
    const z = rng.range(192, 360);
    c.fillStyle = rng.pick(['#1c8190', '#09475d', '#51a5a1', '#145069']);
    c.fillRect(rng.range(-45, 995), z, rng.range(14, 119), rng.range(2, 8));
  }
  // The old loading wall is wider than a standard sheet.
  c.save();
  c.translate(169, 0);
  c.scale(0.68, 1);
  c.fillStyle = '#0a2539';
  c.beginPath();
  c.moveTo(245, 304);
  c.bezierCurveTo(319, 232, 358, 153, 395, 131);
  c.bezierCurveTo(410, 115, 397, 58, 383, 19);
  c.bezierCurveTo(446, 32, 461, 82, 498, 95);
  c.bezierCurveTo(610, 62, 713, 88, 788, 134);
  c.bezierCurveTo(848, 173, 807, 229, 728, 224);
  c.bezierCurveTo(638, 212, 568, 206, 515, 228);
  c.bezierCurveTo(540, 256, 577, 276, 605, 273);
  c.bezierCurveTo(573, 321, 471, 284, 442, 243);
  c.bezierCurveTo(383, 251, 343, 286, 245, 304);
  c.fill();
  c.fillStyle = '#fff2cd';
  c.beginPath();
  c.ellipse(658, 139, 47, 16, -0.15, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.moveTo(809, 181);
  c.bezierCurveTo(744, 218, 688, 158, 554, 202);
  c.bezierCurveTo(686, 193, 760, 252, 809, 181);
  c.fill();
  c.beginPath();
  c.moveTo(484, 191);
  c.bezierCurveTo(430, 135, 409, 176, 384, 216);
  c.bezierCurveTo(352, 258, 309, 264, 286, 269);
  c.bezierCurveTo(340, 285, 423, 201, 484, 191);
  c.fill();
  for (let i = 0; i < 26; i++) {
    c.fillStyle = rng.pick(['#fff5d5', '#73c7ba', '#4dbab5']);
    c.beginPath();
    c.arc(rng.range(169, 344), rng.range(253, 328), rng.range(2, 10), 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
  for (const x of [35, 78, 100, 139, 917, 960, 1016]) {
    const height = rng.range(153, 310);
    for (let i = 0; i < 8; i++) {
      const y = 360 - height + i * height * 0.11, w = 19 + i * 7;
      polygon('#0a2935', [x, y, x + w, y + 0.25 * height, x - w, y + 0.25 * height]);
    }
  }
  c.fillStyle = 'rgba(29,21,23,0.16)';
  for (let i = 0; i < 23; i++) {
    c.fillRect(0, i * 16, 1024, 1);
    for (let x = (i % 2) * 20; x < 1024; x += 40) c.fillRect(x, i * 16, 1, 16);
  }
  if (c.canvas.width < 1024) {
    // Five gooseneck lamps rake the brickwork on the night sheet.
    const fall = c.createLinearGradient(0, 0, 0, 360);
    fall.addColorStop(0, '#00000080');
    fall.addColorStop(0.25, '#0000009e');
    fall.addColorStop(1, '#000000ec');
    c.fillStyle = fall;
    c.fillRect(0, 0, 1024, 360);
    const shade = c.createLinearGradient(0, 0, 1024, 0);
    for (let i = 0; i < 9; i++) shade.addColorStop((44 + i * 117) / 1024, i % 2 ? '#000000c1' : '#00000014');
    c.fillStyle = shade;
    c.fillRect(0, 0, 1024, 360);
  }
}

function names(c: Brush) {
  const glow = c.canvas.width < 1024;
  c.textAlign = 'center';
  for (const [i, name] of ['BREAKER  MARINE', 'HALF TIDE  CANNERY'].entries()) {
    c.fillStyle = glow ? '#050403' : i ? '#682c23' : '#163f48';
    c.fillRect(i * 512, 0, 512, 128);
    c.fillStyle = glow ? '#df9752' : '#eae0c2';
    c.font = '77px ' + TYPE;
    c.fillText(name, i * 512 + 256, 94, 476);
    for (const y of [9, 115]) c.fillRect(i * 512 + 12, y, 488, 4);
  }
}

function bays(c: Brush) {
  const glow = c.canvas.width < 1024;
  c.fillStyle = glow ? '#000' : '#182f37';
  c.fillRect(0, 0, 1024, 264);
  const reflection = c.createLinearGradient(0, 0, 0, 264);
  reflection.addColorStop(0, '#64859a');
  reflection.addColorStop(0.59, '#405769');
  reflection.addColorStop(1, '#132a32');
  for (let i = 0; i < 50; i++) {
    const u = (i % 10) * 50, v = Math.floor(i / 10) * 52;
    const warm = (i * 19 + 2) % 7 === 0 || i === 1 || i === 22;
    c.fillStyle = glow ? (warm ? '#995528' : '#080f16') : warm ? '#897661' : reflection;
    c.fillRect(u + 6, v + 6, 46, 48);
    c.fillStyle = glow ? '#211a0c' : '#182f37';
    c.fillRect(u + 6, v + 46, 46, 8);
  }
  if (glow) return;
  c.fillStyle = '#6b888c';
  c.fillRect(516, 7, 355, 251);
  for (let y = 14; y < 257; y += 11) {
    c.fillStyle = '#294b51';
    c.fillRect(516, y, 355, 2);
    c.fillStyle = '#89a5a5';
    c.fillRect(516, y + 2, 355, 2);
  }
  c.textAlign = 'center';
  for (let i = 0; i < 6; i++) {
    const x = 880 + i % 2 * 72, y = Math.floor(i / 2) * 88;
    c.fillStyle = '#1b3944';
    c.fillRect(x, y, 72, 88);
    c.fillStyle = '#fff3ce';
    c.font = '52px ' + TYPE;
    c.fillText('0' + (i + 1), x + 36, y + 66, 58);
  }
}

export function southArt() {
  const atlas = new Atlas(1024);
  const patch = ([v, t]: [number, number], a = 0, b = 1024) => {
    const l = (a + 3) / 1024, r = (b - 3) / 1024;
    return [l, v + 0.003, r, v + 0.003, r, t - 0.003, l, t - 0.003];
  };
  const letters = atlas.band(160, lettering, true);
  const pool = atlas.band(112, baths, true);
  const painting = patch(atlas.band(360, mural, true));
  const titles = atlas.band(128, names, true);
  const panels = atlas.band(264, bays, true);
  return {
    atlas, sign: patch(pool), shortSign: patch(pool, 0, 620), painting, ship: patch(titles, 0, 512), cannery: patch(titles, 512, 1024),
    glass: patch(panels, 0, 506), door: patch(panels, 512, 876),
    lamp: patch([panels[1] - 40 / 1024, panels[1] - 10 / 1024], 9, 41),
    number(i: number) {
      const y = panels[1] - Math.floor(i / 2) * 88 / 1024;
      const x = 880 + i % 2 * 72;
      return patch([y - 88 / 1024, y], x, x + 72);
    },
    letter(char: string) {
      const a = alphabet.indexOf(char) * 128;
      return patch(letters, a, a + 128);
    },
  };
}
