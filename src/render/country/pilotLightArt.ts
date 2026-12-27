// One painted sheet for both buildings. Salt runs down the concrete from the
// gallery, the clapboards have narrow shadow lines and the roof is sawn cedar.
import { Rng } from '../../core/rng';
import { canvas, noise, toTexture } from '../textures/misc';

type Pen = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
function cell(x: number, y: number, w: number, h: number): number[] {
  const l = (x + 2) / 1024, r = (x + w - 2) / 1024, b = 1 - (y + h - 2) / 1024, t = 1 - (y + 2) / 1024;
  return [l, b, r, b, r, t, l, t];
}

export const PAINT = {
  station: cell(0, 0, 1024, 192), tower: cell(0, 192, 192, 768), wood: cell(0, 960, 192, 64),
  shingles: cell(192, 192, 448, 288), boards: cell(640, 192, 384, 288),
  granite: cell(192, 480, 448, 256), parlour: cell(640, 480, 192, 256), galley: cell(832, 480, 192, 256),
  log: cell(192, 736, 320, 288), dial: cell(512, 736, 256, 256), plate: cell(768, 736, 256, 128),
  keeper: cell(768, 864, 256, 128), white: cell(576, 1004, 4, 4), spill: cell(688, 992, 32, 32),
};

function ring(c: Pen, x: number, y: number, r: number, color: string, width = 0): void {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  if (width) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  } else {
    c.fillStyle = color;
    c.fill();
  }
}

function text(c: Pen, x: number, y: number, s: string, font: string, color: string): void {
  c.fillStyle = color;
  c.textAlign = 'center';
  c.font = font;
  c.fillText(s, x, y);
}

// The station badge is a low red sun over three headlands, with its reflection
// breaking into short strokes. The two marks at the other end give the signal.
function sign(c: Pen): void {
  const cream = '#fff3ce', gold = '#f4c27a', sea = '#123238';
  c.fillStyle = sea;
  c.fillRect(0, 0, 1024, 192);
  c.strokeStyle = gold;
  c.lineWidth = 4;
  c.strokeRect(11, 11, 1002, 170);
  c.lineWidth = 1.5;
  c.strokeRect(19, 19, 986, 154);
  c.save();
  c.beginPath();
  c.arc(114, 96, 66, 0, TAU);
  c.clip();
  c.fillStyle = '#fff0be';
  c.fillRect(35, 21, 161, 156);
  ring(c, 117, 90, 38, '#d3472c');
  for (let i = 0; i < 3; i++) {
    c.fillStyle = ['#869f95', '#366569', sea][i]!;
    c.fill(new Path2D(['M38 78L64 73L93 99L137 103L166 75L191 65V167H38Z',
      'M38 71L78 97L106 108H135L186 83V175H38Z', 'M38 87L87 113H148L190 97V168H38Z'][i]));
  }
  c.fillStyle = cream;
  for (let i = 0; i < 8; i++) c.fillRect(85 + (17 * i % 11) + i * 2, 115 + 5 * i, 55 - 6 * i, 2.5);
  c.restore();
  ring(c, 114, 96, 67, gold, 3);
  c.save();
  c.translate(511, 0);
  c.scale(0.977, 1);
  text(c, 1, 108, 'PILOT ROCK', 'bold 101px Georgia, serif', '#871f15');
  text(c, 0, 104, 'PILOT ROCK', 'bold 101px Georgia, serif', cream);
  c.restore();
  text(c, 514, 152, 'L I G H T   S T A T I O N', 'bold 33px Georgia, serif', gold);
  for (const d of [-1, 1]) {
    c.fillStyle = gold;
    c.fillRect(513 + d * 249 - 43, 138, 86, 2);
    for (const y of [32, 160]) ring(c, 512 + 480 * d, y, 4, gold);
    c.save();
    c.translate(917 + d * 30, 75);
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? gold : cream;
      c.fill(new Path2D('M-5 1L0 -30L5 1Z'));
      c.rotate(TAU / 8);
    }
    c.restore();
  }
  text(c, 916, 140, 'Fl (2) W 5s', 'bold 29px Georgia, serif', cream);
}

// Keeper's pencilled weather record under the aneroid. A different watch has
// been filling in each line, with a little sketch of the passing orca pod below.
function log(c: Pen): void {
  c.fillStyle = '#efe1b8';
  c.fillRect(0, 0, 320, 288);
  c.fillStyle = '#153d42';
  c.fillRect(9, 9, 302, 52);
  text(c, 160, 44, 'PILOT ROCK  /  LOG', 'bold 27px Georgia, serif', '#fff9e3');
  const rows = ['WATCH   WIND    mbar', '06.00   SE  8   1017', '10.00   SE 12   1015', '14.00    S 16   1011'];
  rows.forEach((s, i) => {
    c.fillStyle = '#7a9490';
    c.fillRect(17, 92 + i * 33, 286, 1.5);
    text(c, 160, 87 + i * 33, s, i ? 'italic 22px monospace' : 'bold 21px monospace', i ? '#203d60' : '#994229');
  });
  text(c, 158, 223, 'Three off the South Reef', 'italic bold 22px Georgia, serif', '#164560');
  for (const [x, y, k] of [[60, 263, 1], [131, 265, 0.62], [219, 260, 1.34]]) {
    c.save();
    c.translate(x, y);
    c.scale(k, k);
    c.fillStyle = '#244955';
    c.fill(new Path2D('M-38 0L-11 -6Q0 -10 -5 -26Q5 -21 9 -9Q30 -7 39 0ZM-41 2H33V4H-41Z'));
    c.restore();
  }
}

function dial(c: Pen): void {
  const blue = '#1a3c49';
  c.fillStyle = '#183133';
  c.fillRect(0, 0, 256, 256);
  ring(c, 128, 128, 121, '#ce9b56');
  ring(c, 128, 128, 114, '#533922');
  ring(c, 128, 128, 107, '#f8ecd1');
  ring(c, 128, 128, 79, blue, 1);
  c.translate(128, 128);
  for (let i = -30; i <= 30; i++) {
    c.save();
    c.rotate(i * TAU / 80);
    c.fillStyle = i < -8 ? '#973b28' : blue;
    c.fillRect(-1.25, -101, 2.5, i % 5 === 0 ? 19 : 8);
    if (i % 10 === 0) text(c, 0, -62, String(1010 + i), 'bold 15px Georgia, serif', blue);
    c.restore();
  }
  text(c, 0, 51, 'ANEROID', 'bold 15px Georgia, serif', blue);
  text(c, 0, 67, 'P. R.  7', '12px Georgia, serif', blue);
  c.rotate(0.48);
  c.fillStyle = '#bd7436';
  c.fillRect(-2, -93, 4, 129);
  c.rotate(-0.4);
  c.fillStyle = blue;
  c.fill(new Path2D('M-6 31L0 -97L6 31Z'));
  ring(c, 0, 0, 10, blue);
  ring(c, 0, 0, 5, '#f9c778');
}

function room(c: Pen, lit: boolean): void {
  // Drapes gathered above a little sill garden and the glow of a reading lamp.
  const wash = c.createLinearGradient(0, 0, 12, 250);
  wash.addColorStop(0, lit ? '#614739' : '#1c333a');
  wash.addColorStop(0.72, lit ? '#ffbe60' : '#547171');
  wash.addColorStop(1, lit ? '#89512c' : '#29352e');
  c.fillStyle = wash;
  c.fillRect(0, 0, 192, 256);
  if (lit) {
    c.fillStyle = '#322923';
    c.fillRect(117, 163, 6, 82);
    c.fillStyle = '#fff4b6';
    c.fill(new Path2D('M102 125H138L157 173H86Z'));
  }
  for (const d of [0, 1]) {
    c.save();
    c.translate(192 * d, 0);
    c.scale(1 - d * 2, 1);
    for (let i = 0; i < 9; i++) {
      const w = 64 - i * 7;
      c.fillStyle = i % 2 ? '#fff4d7b0' : '#e3c29789';
      c.fill(new Path2D('M0 0H' + w + ' Q' + w + ' 62 ' + w * 0.36 + ' 169L' + w * 0.74 + ' 256H0Z'));
    }
    c.restore();
  }
  c.fillStyle = '#203032';
  c.fillRect(0, 240, 192, 16);
  c.fill(new Path2D('M36 211H79L73 243H43ZM58 215Q31 208 19 180Q51 185 56 208Q56 161 69 162L61 205Q75 177 95 190L63 215Z'));
}

export function pilotSheet() {
  const [sheet, c] = canvas(1024, 1024);
  const rng = new Rng(0x7a145);
  function tile(x: number, y: number, w: number, h: number, draw: (c: Pen) => void): void {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    draw(c);
    c.restore();
  }
  c.fillStyle = '#fff';
  c.fillRect(0, 0, 1024, 1024);
  tile(0, 0, 1024, 192, sign);
  tile(0, 192, 192, 768, c => {
    const wall = c.createLinearGradient(0, 0, 0, 768);
    for (const [k, col] of [[0, '#b1aaa0'], [0.12, '#fdfbf2'], [0.83, '#faf7ef'], [1, '#aaa99d']] as const) wall.addColorStop(k, col);
    c.fillStyle = wall;
    c.fillRect(0, 0, 192, 768);
    for (let i = 0; i < 170; i++) {
      c.fillStyle = rng.pick(['#938a7211', '#948e800c', '#626b6916']);
      c.fillRect(rng.range(0, 192), i % 2 ? 0 : rng.range(685, 768), rng.range(1, 4), rng.range(10, 118));
    }
    for (let y = 42; y < 768; y += 54) {
      c.fillStyle = '#958e7827';
      c.fillRect(0, y, 192, 0.9);
      for (let x = 16; x < 192; x += 52) ring(c, x, y + 8, 1.35, '#796b5135');
    }
    const shade = c.createLinearGradient(0, 0, 192, 0);
    shade.addColorStop(0, '#303f4763');
    shade.addColorStop(0.24, '#33403e00');
    shade.addColorStop(0.76, '#33403e00');
    shade.addColorStop(1, '#303f4763');
    c.fillStyle = shade;
    c.fillRect(0, 0, 192, 768);
  });
  tile(0, 960, 192, 64, c => {
    for (let i = 0; i < 180; i++) {
      c.fillStyle = rng.pick(['#7240211f', '#92644f33', '#79594314']);
      c.fillRect(rng.range(-128, 192), rng.range(0, 64), rng.range(26, 160), rng.range(0.4, 1.7));
    }
  });
  tile(192, 192, 448, 288, c => {
    c.fillStyle = '#502322';
    c.fillRect(0, 0, 448, 288);
    for (let y = 0; y < 288; y += 24) {
      for (let x = y % 48 ? -16 : 0; x < 448; x += 32) {
        c.fillStyle = rng.pick(['#aa3024', '#b8362a', '#cc412e', '#af3428', '#993020']);
        c.fillRect(x, y, 31, 22);
        c.fillStyle = '#4c1d1a55';
        c.fillRect(x, y, 31, 5);
        c.fillStyle = '#ffbc8573';
        c.fillRect(x, y + 21, 30, 1.1);
      }
    }
  });
  tile(640, 192, 384, 288, c => {
    for (let y = 0; y < 288; y += 16) {
      c.fillStyle = rng.pick(['#fffdf5', '#f8f6f3', '#f8f6f0']);
      c.fillRect(0, y, 384, 16);
      c.fillStyle = '#27333459';
      c.fillRect(0, y, 384, 1.4);
      c.fillStyle = '#27333420';
      c.fillRect(0, y + 1.5, 384, 2.2);
    }
  });
  tile(192, 480, 448, 256, c => {
    c.fillStyle = '#574f42';
    c.fillRect(0, 0, 448, 256);
    for (let y = 0; y < 256; y += 64) {
      for (let x = y % 128 ? -48 : 0; x < 448;) {
        const w = rng.int(76, 133);
        c.fillStyle = rng.pick(['#96978c', '#b4a79b', '#acaa9e', '#777572', '#acaaa0']);
        c.beginPath();
        c.roundRect(x, y, w - 3, 60, rng.int(3, 11));
        c.fill();
        c.fillStyle = '#fff8db66';
        c.fillRect(x + 8, y + 1, w - 20, 3);
        x += w;
      }
    }
    for (let i = 0; i < 4000; i++) {
      c.fillStyle = i % 2 ? '#ffd6a82b' : '#1d313431';
      c.fillRect(rng.range(0, 448), rng.range(0, 256), rng.range(1, 7), rng.range(1, 3));
    }
  });
  tile(640, 480, 192, 256, c => room(c, true));
  tile(832, 480, 192, 256, c => room(c, false));
  tile(192, 736, 320, 288, log);
  tile(512, 736, 256, 256, dial);
  for (let i = 0; i < 2; i++) {
    const y = 736 + i * 128;
    c.fillStyle = '#173839';
    c.fillRect(768, y, 256, 128);
    c.lineWidth = 3;
    c.strokeStyle = '#dfae68';
    c.strokeRect(777, y + 8, 238, 112);
    text(c, 896, y + 48, i ? 'KEEPER’S' : 'LIGHT № 7', 'bold 32px Georgia, serif', '#fff1c5');
    text(c, 896, y + 92, i ? 'QUARTERS' : '1 9 1 4', 'bold 31px Georgia, serif', '#dfae68');
  }
  noise(c, 1024, 1024, rng, 18);
  c.clearRect(688, 992, 32, 32);
  const spill = c.createRadialGradient(704, 1008, 1, 704, 1008, 14);
  spill.addColorStop(0, '#ffd18a');
  spill.addColorStop(0.45, '#ffb15988');
  spill.addColorStop(1, '#ed883700');
  c.fillStyle = spill;
  c.fillRect(688, 992, 32, 32);
  return toTexture(sheet, true, false);
}
