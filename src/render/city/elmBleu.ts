// Café Bleu after hours, on East Elm: cobalt dark, brass pendants over a curving counter, and a neon cup burning in the window.
// One painting, 768 x 344 px at about 100 px to the metre. The street may hide its lowest 100 px, so the story is told above that.
import { Rng } from '../../core/rng';

type Ink = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
type Tones = readonly string[];

const W = 768, H = 344, TAU = Math.PI * 2;
const CHROME: Tones = ['#0a1030', '#6f97ea', '#f4f8ff', '#33457c', '#141c42', '#ffbd70', '#a4551c', '#c9d8ff', '#161e48'];
const BRASS: Tones = ['#4a1c08', '#c9681c', '#ffd98c', '#ef932f', '#8f3f10', '#341206'];
const VELVET: Tones = ['#040824', '#1a3da6', '#3f73e2', '#15318c', '#03061d'];
const MAHOGANY: Tones = ['#1c0709', '#8f3c1b', '#4a1a11', '#6f2b16', '#2f0f0d', '#13060b'];
const SPINES: Tones = ['#6d1b22', '#8a5a22', '#1d4a45', '#b98a4a', '#3a2352', '#7d3318', '#16245f'];
const TINS: readonly Tones[] = [['#3b0a0d', '#d03a2b', '#5a1112'], ['#3d2408', '#e8a840', '#5e350c'], ['#06262b', '#35a5a6', '#0a343a']];
/** The hanging lamps over the counter: where each shade opens, and half its width. */
const PENDANTS = [[436, 68, 23], [584, 64, 25], [728, 68, 23]] as const;
/** The counter's near lip, sweeping from its rounded end away to the right. */
const LIP = 'M372 234C372 252 440 258 540 255C640 252 700 246 780 246';

function rect(c: Ink, paint: Paint, x: number, y: number, w: number, h: number): void {
  c.fillStyle = paint;
  c.fillRect(x, y, w, h);
}

function shape(c: Ink, paint: Paint, d: string): void {
  c.fillStyle = paint;
  c.fill(new Path2D(d));
}

function trace(c: Ink, paint: Paint, width: number, d: string, dx = 0, dy = 0): void {
  c.strokeStyle = paint;
  c.lineWidth = width;
  c.translate(dx, dy);
  c.stroke(new Path2D(d));
  c.translate(-dx, -dy);
}

function disc(c: Ink, paint: Paint, x: number, y: number, rx: number, ry = rx): void {
  c.fillStyle = paint;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}

function tint(g: CanvasGradient, tones: Tones): CanvasGradient {
  tones.forEach((tone, i) => g.addColorStop(i / (tones.length - 1), tone));
  return g;
}
const across = (c: Ink, x: number, w: number, tones: Tones) => tint(c.createLinearGradient(x, 0, x + w, 0), tones);
const down = (c: Ink, y: number, h: number, tones: Tones) => tint(c.createLinearGradient(0, y, 0, y + h), tones);

/** Light added to whatever is already painted. */
function glow(c: Ink, x: number, y: number, rx: number, ry: number, rgb: string, a: number): void {
  c.save();
  c.globalCompositeOperation = 'screen';
  c.translate(x, y);
  c.scale(1, ry / rx);
  rect(c, tint(c.createRadialGradient(0, 0, 0, 0, 0, rx), [1, 0.54, 0.23, 0.07, 0].map((k) => `rgba(${rgb},${a * k})`)), -rx, -rx, rx * 2, rx * 2);
  c.restore();
}

/** Fluted cobalt walls under a ceiling stepped in brass, and behind the neon a dark sunburst in an arch. */
function room(c: Ink): void {
  rect(c, across(c, 0, W, ['#0b1246', '#152a86', '#122372', '#0a103c']), 0, 0, W, H);
  for (let x = 6; x < W; x += 22) {
    rect(c, '#050825', x, 34, 2, 250);
    rect(c, '#3f66d838', x + 2, 34, 1.2, 250);
  }
  for (const [y, h, color] of [[0, 14, '#04051a'], [14, 11, '#080b2c'], [25, 9, '#0d1340']] as const) {
    rect(c, color, 0, y, W, h);
    rect(c, across(c, 0, W, ['#4a2410', '#e09a45', '#4a2410']), 0, y + h - 1.2, W, 1.2);
  }
  rect(c, down(c, 284, 60, ['#141d5c', '#090d30', '#04051a']), 0, 284, W, 60);
  shape(c, '#03041a', 'M8 200V178A114 114 0 0 1 236 178V200Z');
  for (let i = 0; i < 11; i++) {
    const [a, b] = [Math.PI * (1 + i / 11), Math.PI * (1 + (i + 1) / 11)];
    shape(c, i % 2 ? '#0a1147' : '#1a2880', `M122 178L${122 + 104 * Math.cos(a)} ${178 + 104 * Math.sin(a)}L${122 + 104 * Math.cos(b)} ${178 + 104 * Math.sin(b)}Z`);
  }
  for (const [r, color, w] of [[112, '#5a2a18', 5], [107, '#b06c2e', 1.3], [96, '#70401f', 1.2]] as const) trace(c, color, w, `M${122 - r} 178A${r} ${r} 0 0 1 ${122 + r} 178`);
}

/** Night over the inlet: the far shore's towers, their light let down into the water. */
function windows(c: Ink, rng: Rng): void {
  rect(c, down(c, 48, 104, ['#04061f', '#0b1546', '#2b2f7c', '#7a4470']), 246, 48, 180, 104);
  shape(c, '#0a1038', 'M246 112L268 98L292 110L322 88L350 106L378 94L408 112L426 104V152H246Z');
  rect(c, down(c, 150, 38, ['#1f2a6c', '#0a1140', '#04061f']), 246, 150, 180, 38);
  for (let x = 247; x < 408;) {
    const w = rng.range(10, 18), top = 150 - rng.range(18, 62), warm = rng.chance(0.7);
    rect(c, across(c, x, w, ['#111a50', '#070b2b']), x, top, w, 150 - top);
    for (let v = top + 3; v < 147; v += 4.4) for (let u = x + 2; u < x + w - 2; u += 3.6) {
      if (rng.chance(0.5)) rect(c, rng.pick(warm ? ['#ffd88c', '#ffb257', '#fff2cf'] : ['#a9e4ff', '#e4f3ff', '#ffd88c']), u, v, 2, 2.3);
    }
    for (let v = 152; v < 186; v += 3) rect(c, warm ? '#ffae5550' : '#8fd4ff48', x + rng.range(0, 4), v, w * rng.range(0.25, 0.75), 1.3);
    x += w + rng.range(1, 6);
  }
  // One tower stands over the rest, with a lit crown.
  rect(c, '#0a1038', 335, 76, 7, 74);
  disc(c, '#0a1038', 338.5, 76, 15, 5);
  for (let i = -3; i <= 3; i++) rect(c, '#ffe3a0', 337.5 + i * 3.8, 75, 2.2, 2.2);
  // The room's own lamps, faint in the black glass.
  for (const x of [276, 312, 398]) glow(c, x, 70, 20, 14, '255,160,70', 0.55);
  shape(c, '#a8c4ff12', 'M262 48H306L270 188H246V110Z');
  for (const x of [242, 304, 365, 426]) rect(c, across(c, x, 5, ['#8a4a26', '#2a0f10', '#0b0512']), x, 42, 5, 150);
  for (const [x, y, w, h] of [[236, 40, 201, 8], [252, 36, 169, 4], [234, 188, 205, 7]] as const) rect(c, down(c, y, h, ['#b06a34', '#3c1713']), x, y, w, h);
}

function banquette(c: Ink): void {
  for (let x = 8; x < 420; x += 17) shape(c, across(c, x, 17, VELVET), `M${x} 246V208a8.5 9 0 0 1 17 0V246Z`);
  rect(c, down(c, 198, 48, ['#8fb4ff28', '#00000000', '#02041acc']), 8, 198, 412, 48);
  rect(c, down(c, 244, 18, ['#4c82f0', '#1c3fa8', '#0a1650']), 4, 244, 420, 18);
  rect(c, down(c, 262, 24, ['#02031a', '#2a0f12', '#12060c']), 4, 262, 420, 24);
}

function demitasse(c: Ink, x: number, foot: number, s: number): void {
  c.save();
  c.translate(x, foot);
  c.scale(s, s);
  disc(c, '#0a061c90', 1, 0.8, 13, 2.8);
  disc(c, across(c, -11, 22, ['#7f97da', '#fff6e4', '#c98a55']), 0, -0.6, 11, 2.1);
  trace(c, '#ecdcc4', 1.8, 'M6 -9.5Q12 -10 10.5 -6Q9 -3.5 4.5 -3.5');
  shape(c, across(c, -7, 14, ['#7f97da', '#fffaf0', '#ffdca8', '#9a5a30']), 'M-7 -12H7Q7 -1 3 -1H-3Q-7 -1 -7 -12Z');
  rect(c, '#1b48bc', -6.7, -9, 13.2, 1.7);
  disc(c, '#2a100a', 0, -12, 6.4, 1.4);
  c.restore();
}

/** One shelf, filled from the left with runs of old books and a few tins, their labels long since faded. */
function shelf(c: Ink, rng: Rng, foot: number): void {
  for (let x = 464; x < 726; x += rng.range(2, 8)) {
    const tin = rng.chance(0.4);
    for (let n = tin ? 1 : rng.int(3, 6); n > 0 && x < 738; n--) {
      const w = tin ? rng.range(15, 21) : rng.range(5, 9), h = rng.range(22, 33);
      rect(c, tin ? across(c, x, w, rng.pick(TINS)) : rng.pick(SPINES), x, foot - h, w, h);
      if (tin) rect(c, '#f1d9a285', x + 2, foot - h * 0.68, w - 4, h * 0.34);
      else rect(c, '#04041a70', x + w - 1.6, foot - h, 1.6, h);
      for (const k of tin ? [1, 0.94] : [0.82, 0.74, 0.2]) rect(c, '#e2ae5cc0', x + 0.6, foot - h * k, w - 1.2, 1.2);
      x += w + 0.5;
    }
  }
  rect(c, down(c, foot, 6, ['#e08a42', '#6a2a16', '#1c090c']), 456, foot, 296, 6);
  rect(c, down(c, foot + 6, 13, ['#02031ab0', '#02031a00']), 460, foot + 6, 288, 13);
}

function backBar(c: Ink, rng: Rng): void {
  rect(c, down(c, 46, 170, ['#2f6cf0', '#1f4ec8', '#112c80']), 460, 46, 288, 170);
  for (const x of [510, 604, 698]) glow(c, x, 118, 76, 96, '110,170,255', 0.55);
  for (const foot of [98, 143, 188]) shelf(c, rng, foot);
  for (const x of [448, 748]) for (const [dx, w, tones] of [[0, 12, MAHOGANY], [4, 3, BRASS]] as const) rect(c, across(c, x + dx, w, tones), x + dx, 40, w, 176);
  rect(c, down(c, 38, 10, ['#a85a2c', '#35120f']), 444, 38, 320, 10);
}

/** A plume that spreads and thins as it climbs, lit from behind by the shelves. */
function steam(c: Ink, x: number, y: number, tall: number, phase: number, a: number): void {
  for (let t = 0; t < 1; t += 0.05) {
    glow(c, x + Math.sin(phase + t * 6) * (3 + t * 15), y - t * tall, 7 + t * 21, 11 + t * 17, t < 0.25 ? '255,214,170' : '150,190,255', a * (1 - t * 0.85));
  }
}

function counter(c: Ink): void {
  c.save();
  c.clip(new Path2D(`${LIP}V344H396C382 316 374 280 372 234Z`));
  rect(c, across(c, 372, 396, MAHOGANY), 372, 234, 396, 110);
  // Reeds crowd together where the front turns away round its end.
  for (let i = 0; i < 34; i++) {
    const x = i < 9 ? 372 + 74 * (1 - Math.cos((i / 9) * (TAU / 4))) : 446 + (i - 9) * 13;
    rect(c, '#0d0308a8', x, 234, 2.4, 110);
    rect(c, '#ff9a4c40', x + 2.4, 234, 1.4, 110);
  }
  rect(c, down(c, 244, 100, ['#ffae5838', '#12040a50', '#05031acc']), 372, 234, 396, 110);
  c.restore();
  shape(c, across(c, 372, 396, ['#3a120e', '#a9501f', '#4a1912', '#c06526', '#52200f', '#a34a1d', '#260b0c']), `${LIP}V208H520C430 208 372 218 372 234Z`);
  trace(c, '#6f9dff', 1.4, 'M780 208H520C430 208 372 218 372 234');
  for (const [dy, width, tones] of [[3, 7, CHROME], [12, 1.6, BRASS], [16, 1.6, BRASS]] as const) trace(c, across(c, 372, 396, tones), width, LIP, 0, dy);
}

/** The espresso machine: all chamfers and flat planes, holding the cobalt of the shelves and the orange of the lamps. */
function machine(c: Ink): void {
  disc(c, '#0a0410b0', 641, 234, 98, 8);
  rect(c, down(c, 178, 42, ['#0a0d28', '#26346c', '#0a0d28']), 574, 176, 134, 44);
  shape(c, across(c, 552, 178, CHROME), 'M562 216H720L730 234H552Z');
  shape(c, across(c, 542, 198, CHROME), 'M542 156H740L726 182H556Z');
  shape(c, down(c, 134, 22, ['#fffaf0', '#8fb0f4', '#2a3a78']), 'M564 134H718L740 156H542Z');
  shape(c, '#ffb05e90', 'M564 134H622L596 156H542Z');
  rect(c, '#d3142e', 558, 171, 166, 3);
  trace(c, '#f6faff', 1.4, 'M542 156H740M556 182H726');
  for (const x of [628, 654]) {
    disc(c, '#e9a044', x, 163, 7.5);
    disc(c, '#fff1cc', x, 163, 5.8);
    trace(c, '#7a1210', 1.2, `M${x} 163l3 -3.6`);
  }
  for (const x of [600, 682]) {
    rect(c, across(c, x - 13, 26, CHROME), x - 13, 181, 26, 12);
    trace(c, '#12080c', 6, `M${x + 6} 194L${x + 24} 200`);
    trace(c, '#b9caf6', 1.8, `M${x - 3} 194V200M${x + 3} 194V200`);
    demitasse(c, x, 218, 0.95);
  }
  trace(c, '#c9d8ff', 2.6, 'M556 176L546 186L550 218');
  trace(c, '#e9a044', 1.4, 'M566 134V127H716V134');
  for (let x = 575; x < 716; x += 19) demitasse(c, x, 133, 0.86);
}

function pendant(c: Ink, x: number, y: number, r: number): void {
  c.save();
  c.globalCompositeOperation = 'screen';
  for (const spread of [40, 58, 78]) shape(c, down(c, y, 164, ['rgba(255,164,66,0.2)', 'rgba(255,130,40,0)']), `M${x - r} ${y}H${x + r}L${x + spread} ${y + 164}H${x - spread}Z`);
  c.restore();
  glow(c, x, y + 8, 88, 70, '255,146,48', 0.7);
  trace(c, '#080617', 2, `M${x} 0V${y - r}`);
  shape(c, across(c, x - r, r * 2, BRASS), `M${x - r} ${y}C${x - r} ${y - r * 0.7} ${x - 9} ${y - r} ${x - 5} ${y - r - 5}H${x + 5}C${x + 9} ${y - r} ${x + r} ${y - r * 0.7} ${x + r} ${y}Z`);
  disc(c, '#e88a2a', x, y, r, r * 0.25);
  disc(c, '#ffdc8e', x, y + 0.6, r * 0.86, r * 0.18);
  disc(c, '#fffbe8', x, y + 1.6, r * 0.32, r * 0.24);
}

/** Bent glass tube: a halo in the air, the coloured gas, and the white heat along its middle. */
function neon(c: Ink, d: string, width: number): void {
  for (const [k, a] of [[6.4, 0.06], [4.2, 0.1], [2.7, 0.2], [1.7, 0.45]] as const) trace(c, `rgba(0,200,255,${a})`, width * k, d);
  trace(c, '#19e3ff', width, d);
  trace(c, '#e6fdff', width * 0.42, d);
}

function sign(c: Ink): void {
  glow(c, 120, 104, 168, 136, '0,170,255', 0.5);
  glow(c, 123, 208, 136, 74, '255,24,52', 0.5);
  trace(c, '#05051a', 1.6, 'M50 0V184M196 0V184');
  const plaque = 'M54 176H192V182H204V234H192V240H54V234H42V182H54Z';
  shape(c, down(c, 176, 64, ['#f5304a', '#d01030', '#8e0720']), plaque);
  trace(c, across(c, 42, 162, BRASS), 2.6, plaque);
  // The lettering is swept along a slanted nib, as a signwriter's flat brush would leave it.
  const brush = 'M64 200C66 186 88 185 87 199C86 211 70 217 63 227C72 222 80 231 93 223M118 188C112 200 106 208 99 215C110 213 120 213 131 212'
    + 'M122 202C121 212 119 221 116 229M152 190C151 203 149 216 145 228M181 188C178 201 177 214 178 223Q180 229 187 224M140 211C154 203 168 213 190 204';
  for (const [paint, dx, dy] of [['#4d0214', 2.4, 3], ['#fff0cf', 0, 0]] as const) for (let i = -4; i <= 4; i++) trace(c, paint, 2.2, brush, dx + i * 0.85, dy - i * 0.5);
  neon(c, 'M66 100A46 9 0 1 1 158 100A46 9 0 1 1 66 100ZM66 100C67 132 84 150 100 150H124C140 150 157 132 158 100M157 109C184 100 188 134 148 134M58 158Q112 174 166 158', 5);
  neon(c, 'M90 84C78 72 100 64 90 50Q86 44 90 38M112 82C98 68 126 58 112 42Q107 36 112 29M134 84C122 72 144 64 134 50Q130 44 134 38', 4);
}

/** Paints the 768 x 344 px room at the origin of whatever transform the caller has set. */
export function drawCafeBleu(c: CanvasRenderingContext2D): void {
  const rng = new Rng(0xb1e0);
  c.save();
  c.clip(new Path2D(`M0 0H${W}V${H}H0Z`));
  c.lineCap = c.lineJoin = 'round';
  room(c);
  windows(c, rng);
  banquette(c);
  backBar(c, rng);
  // Night closes in from both corners before any lamp is lit.
  rect(c, across(c, 0, W, ['#02031ac0', '#02031a30', '#02031a00', '#02031a00', '#02031a20', '#02031ab0']), 0, 0, W, H);
  steam(c, 668, 128, 82, 2.2, 0.2);
  counter(c);
  for (const [x] of PENDANTS) glow(c, x, 228, 84, 22, '255,150,54', 0.75);
  machine(c);
  for (let x = 408; x < 540; x += 27) demitasse(c, x, 238, 1.15);
  steam(c, 548, 208, 142, 0.4, 0.26);
  rect(c, down(c, 250, 94, ['#02031a00', '#02031ab8']), 0, 250, W, 94);
  for (const [x, y, r] of PENDANTS) pendant(c, x, y, r);
  // The sign's colour carries across the velvet, the floor and the counter's rounded end.
  glow(c, 256, 222, 96, 40, '0,150,255', 0.35);
  glow(c, 124, 318, 150, 26, '0,170,230', 0.4);
  trace(c, '#38dcff90', 1.6, 'M373 242C375 282 383 316 396 344');
  sign(c);
  c.restore();
}
