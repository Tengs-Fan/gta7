// Highway directions share the lake's atlas, headlights and weathering. Each 512 × 256
// cell holds one sign and its amber junction tab, at 80 pixels per metre.
import { Rng } from '../../core/rng';
import { LAKE_NAME } from '../../world/country';
import { HARBOUR } from '../../world/country/harbour';
import { BOARD, wayfinding, type Destination, type Guide } from '../../world/country/wayfinding';
import type { CountryView } from './index';
import type { PlacesKit } from './kit';
import { boxC } from './parts';

const INK = '#fff9e3';
const GOLD = '#ffcb73';
const POST = [0.31, 0.35, 0.34] as const;
const STEEL = [0.17, 0.21, 0.21] as const;

// Little illustrations on the end opposite the arrow. The cedar appears again
// over the bridge. Gold marks the sunset behind the city, the wheat and the arch.
function emblem(c: CanvasRenderingContext2D, to: Destination): void {
  c.fillStyle = GOLD;
  c.strokeStyle = GOLD;
  c.lineWidth = 5;
  if (to === HARBOUR) {
    c.fillRect(-3, 8, 6, 13);
    c.fill(new Path2D('M0 -31 L15 -11 H8 L21 3 H12 L26 17 H-26 L-12 3 H-21 L-8 -11 H-15 Z'));
  } else if (to === LAKE_NAME) {
    c.fillStyle = INK;
    c.fill(new Path2D('M-30 9 L-8 -24 L4 -7 L13 -18 L31 9 Z'));
  } else if (to === 'Dry Creek') {
    c.fillRect(-2, -12, 4, 38);
    c.beginPath();
    c.ellipse(0, -20, 5, 10, 0, 0, Math.PI * 2);
    for (const side of [-1, 1]) for (const y of [-8, 3, 14]) {
      c.moveTo(side * 10, y);
      c.ellipse(side * 10, y, 5, 11, side * 0.9, 0, Math.PI * 2);
    }
    c.fill();
    return;
  } else if (to === 'Southgate') {
    c.stroke(new Path2D('M-28 12 H28 M-26 16 Q0 -55 26 16 M-13 -9 V12 M0 -18 V12 M13 -9 V12'));
  } else {
    c.beginPath();
    c.arc(13, -15, 11, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = INK;
    c.fill(new Path2D('M-27 13 V-6 H-20 V13 Z M-16 13 V-23 H-5 V13 Z M-1 13 V-4 H7 V13 Z M11 13 V-1 H24 V13 Z'));
  }
  c.strokeStyle = '#9ee8dc';
  c.stroke(new Path2D('M-26 22 Q-19 16 -10 22 T8 22 T26 22'));
}

function paint(c: CanvasRenderingContext2D, sign: Guide, seed: number, glow: boolean): void {
  // Cover the gutters too: mipmaps blend neighbouring plates in the distance.
  c.fillStyle = '#075744';
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#ffbf56';
  c.fillRect(72, 0, 368, 54);
  c.strokeStyle = c.fillStyle = '#282923';
  c.lineWidth = 2.5;
  c.strokeRect(80, 8, 352, 40);
  c.font = '700 36px Rajdhani, sans-serif';
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.fillText(sign.crossing.toUpperCase(), 207, 30, 212);
  // Separate the distance from the crossing name. Even the three digits at
  // the entrance to the causeway need to survive the first few mip levels.
  c.fillRect(321, 8, 111, 40);
  c.fillStyle = '#ffda81';
  c.font = '700 42px Rajdhani, sans-serif';
  c.fillText(sign.metres + ' m', 371, 30, 89);

  sign.rows.forEach(([to, turn], i) => {
    const y = 104 + i * 96;
    c.fillStyle = to === LAKE_NAME ? '#115673' : '#05614d';
    c.fillRect(0, y - 48, 512, 96);
    c.fillStyle = INK;
    c.font = '700 68px Rajdhani, sans-serif';
    c.fillText(to, 256, y + 4, 333);
    const right = turn === 'right';
    c.save();
    c.translate(right ? 466 : 46, y);
    c.rotate(right ? 0 : turn === 'left' ? Math.PI : -Math.PI / 2);
    c.fill(new Path2D('M-28 -7 H5 L-7 -20 L2 -29 L31 0 L2 29 L-7 20 L5 7 H-28 Z'));
    c.restore();
    c.save();
    c.translate(right ? 46 : 466, y);
    emblem(c, to);
    c.restore();
  });
  c.strokeStyle = INK;
  c.lineWidth = 4;
  c.beginPath();
  c.roundRect(12, 64, 488, 176, 10);
  c.moveTo(12, 152);
  c.lineTo(500, 152);
  c.stroke();
  if (glow) {
    // Just enough return for the letters to survive dusk on Low with the beams off.
    c.fillStyle = '#0009';
    c.fillRect(0, 0, 512, 256);
    return;
  }
  const rng = new Rng(seed);
  const wash = c.createLinearGradient(0, 0, 35, 242);
  wash.addColorStop(0, '#fff4cf23');
  wash.addColorStop(0.56, '#c8ebe907');
  wash.addColorStop(1, '#3527182a');
  c.fillStyle = wash;
  c.fillRect(0, 0, 512, 256);
  // Salt streaks below the mounting bolts, a few nicks in the baked enamel.
  function bolt(x: number, y: number): void {
    const rust = c.createLinearGradient(x, y, x, y + rng.range(10, 30));
    rust.addColorStop(0, '#9f481caa');
    rust.addColorStop(1, '#9f481c00');
    c.fillStyle = rust;
    c.fillRect(x - 2, y, 4, 30);
    c.fillStyle = '#283c37';
    c.fillRect(x - 3, y - 2, 6, 6);
    c.fillStyle = '#c4caba';
    c.fillRect(x - 2, y - 3, 5, 4);
  }
  for (const x of [90, 422]) bolt(x, 28);
  for (const x of [104, 408]) for (const y of [70, 234]) bolt(x, y);
  for (let k = 0; k < 180; k++) {
    c.fillStyle = rng.chance(0.6) ? '#e1d1b345' : '#251e1450';
    c.fillRect(rng.range(0, 512), rng.range(0, 256), rng.range(0.6, 5), rng.range(0.4, 1.5));
  }
}

export function buildWayfinding(view: CountryView, kit: PlacesKit): void {
  const signs = wayfinding(view.world.layout.country.roads);
  const p = kit.place('county-directions');
  const h = Math.ceil(signs.length / 2) * 256;
  const [lo, hi] = kit.atlas.band(h, (c) => {
    signs.forEach((sign, i) => {
      c.save();
      c.translate((i % 2) * 512, Math.floor(i / 2) * 256);
      paint(c, sign, 3847 + i, c.canvas !== kit.atlas.canvas);
      c.restore();
    });
  }, true);

  const { postZ, bottom, width, height, tabWidth, tabHeight } = BOARD;
  signs.forEach(({ frame, posts }, i) => {
    const u = (i % 2) * 512;
    const v = (y: number) => hi - ((hi - lo) * (Math.floor(i / 2) * 256 + y)) / h;
    const top = bottom + height;
    const g = p.plain;
    for (const x of posts) {
      boxC(g, x - 0.13, -0.08, postZ - 0.13, x + 0.13, 0.2, postZ + 0.13, STEEL);
      boxC(g, x - 0.08, 0.2, postZ - 0.08, x + 0.08, top + 0.51, postZ + 0.08, POST);
      boxC(g, x - 0.056, 0.87, postZ + 0.08, x + 0.056, 1.15, postZ + 0.09, [1, 0.46, 0.05]);
      boxC(g, x - 0.095, top + 0.51, postZ - 0.095, x + 0.095, top + 0.55, postZ + 0.095, STEEL);
    }
    for (const y of [bottom + 0.22, top - 0.22, top + 0.44]) {
      const w = (y > top ? tabWidth : width) / 2 - 0.12;
      boxC(g, -w, y - 0.05, -0.115, w, y + 0.05, -0.05, STEEL, true);
    }
    boxC(g, -width / 2, bottom, -0.05, width / 2, top, 0.03, POST, true);
    boxC(g, -tabWidth / 2, top, -0.05, tabWidth / 2, top + tabHeight, 0.03, POST);
    kit.board(p, [v(248), v(56)], width, height, 0, bottom + height / 2, 0.045, 0, (u + 4) / 1024, (u + 508) / 1024);
    kit.board(p, [v(52), v(4)], tabWidth, tabHeight, 0, top + tabHeight / 2, 0.045, 0, (u + 76) / 1024, (u + 436) / 1024);
    g.stand(frame);
    p.painted.stand(frame);
  });
}
