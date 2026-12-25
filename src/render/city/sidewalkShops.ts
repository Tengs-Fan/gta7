// Displays in the first metre of pavement beside shop windows. Each one is built in
// the shop's local frame, so it follows corners, mirrored doors and sloping street plans.
import type { GeoBuilder, RGB } from '../geo';
import type { Front } from './shopKit';
import { hashInts } from '../../world/layout';

const MENUS: Record<string, readonly [title: string, special: string, price: string, ink: string]> = {
  CAFE: ['Café', 'ESPRESSO', '2.50', '#f6c67b'],
  DONUTS: ['Glacés', 'DOUZAINE', '12', '#ffa2bb'],
  DINER: ['Brunch', 'ŒUFS & CAFÉ', '9.50', '#fcba59'],
  POUTINE: ['Poutine', 'CLASSIQUE', '6.50', '#fac059'],
  PIZZA: ['Pizza', 'LA POINTE', '3.50', '#ff8566'],
  BAR: ['Apéro', 'LA PINTE', '5', '#ffcf6c'],
  DELI: ['Marché', 'FRUITS FRAIS', '2 / lb', '#9bd57b'],
  VINYL: ['Vinyles', 'OCCASIONS', '5', '#7ed8ee'],
  LIQUOR: ['Cave', 'VIN ROSÉ', '14', '#ed8397'],
  TATTOO: ['Tattoo', 'SANS RENDEZ-VOUS', '60+', '#e68176'],
};
const boards = Object.keys(MENUS);
const cardW = 180;
const cardH = 300;

// One row of chalkboard panels on the same sheet as the lettering above the doors.
export function chalkboards(ctx: CanvasRenderingContext2D, y: number): void {
  boards.forEach((name, i) => {
    const [title, special, price, ink] = MENUS[name]!;
    ctx.save();
    ctx.translate(i * cardW, y);
    ctx.scale(cardW / 200, 1);
    ctx.fillStyle = '#172727';
    ctx.fillRect(0, 0, 200, cardH);
    ctx.strokeStyle = '#a7aea1';
    ctx.lineWidth = 2;
    ctx.strokeRect(9, 9, 182, 282);
    ctx.translate(100, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic bold 51px Georgia, serif';
    ctx.fillStyle = '#fff5d5';
    ctx.fillText(title, 0, 48, 154);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-65, 79);
    ctx.quadraticCurveTo(0, 73, 68, 77);
    ctx.stroke();
    ctx.beginPath();
    if (name === 'CAFE' || name === 'DINER') {
      ctx.moveTo(-36, 120);
      ctx.lineTo(29, 120);
      ctx.quadraticCurveTo(27, 164, 0, 164);
      ctx.quadraticCurveTo(-30, 164, -36, 120);
      ctx.moveTo(29, 125);
      ctx.bezierCurveTo(56, 116, 50, 148, 23, 146);
      for (const x of [-15, 0, 15]) {
        ctx.moveTo(x, 111);
        ctx.bezierCurveTo(x - 9, 101, x + 7, 100, x, 90);
      }
    } else if (name === 'POUTINE') {
      ctx.moveTo(-33, 120);
      ctx.lineTo(33, 120);
      ctx.lineTo(24, 160);
      ctx.lineTo(-24, 160);
      ctx.closePath();
      for (let j = -2; j <= 2; j++) {
        ctx.moveTo(11 * j, 118);
        ctx.lineTo(15 * j, 95 + Math.abs(j) * 3);
      }
    } else if (name === 'DELI') {
      ctx.moveTo(0, 113);
      ctx.bezierCurveTo(47, 87, 39, 167, 0, 162);
      ctx.bezierCurveTo(-39, 167, -47, 87, 0, 113);
      ctx.moveTo(0, 116);
      ctx.quadraticCurveTo(-2, 88, 22, 91);
      ctx.quadraticCurveTo(16, 104, 0, 106);
    } else if (name === 'TATTOO') {
      ctx.moveTo(0, 112);
      ctx.bezierCurveTo(40, 70, 54, 131, 0, 164);
      ctx.bezierCurveTo(-54, 131, -40, 70, 0, 112);
      ctx.moveTo(-44, 146);
      ctx.lineTo(44, 117);
    } else if (name === 'PIZZA') {
      ctx.moveTo(-42, 108);
      ctx.quadraticCurveTo(0, 85, 42, 108);
      ctx.lineTo(2, 163);
      ctx.closePath();
      ctx.moveTo(-36, 116);
      ctx.quadraticCurveTo(0, 95, 36, 116);
      for (const [x, h] of [[-13, 121], [13, 120], [1, 138]] as const) {
        ctx.moveTo(x + 5, h);
        ctx.arc(x, h, 5, 0, Math.PI * 2);
      }
    } else if (name === 'BAR' || name === 'LIQUOR') {
      ctx.moveTo(-41, 103);
      ctx.lineTo(41, 103);
      ctx.lineTo(0, 141);
      ctx.closePath();
      ctx.moveTo(0, 142);
      ctx.lineTo(0, 164);
      ctx.moveTo(-22, 164);
      ctx.lineTo(22, 164);
      ctx.moveTo(0, 130);
      ctx.lineTo(26, 90);
    } else {
      ctx.arc(0, 130, 35, 0, Math.PI * 2);
      ctx.moveTo(11, 130);
      ctx.arc(0, 130, 11, 0, Math.PI * 2);
      if (name === 'VINYL') {
        for (const r of [19, 24, 29]) {
          ctx.moveTo(r, 130);
          ctx.arc(0, 130, r, 0, 1.3);
        }
      }
    }
    ctx.stroke();
    ctx.fillStyle = '#fff5d5';
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.fillText(special, 0, 195, 158);
    ctx.font = 'bold 55px Georgia, serif';
    ctx.fillStyle = ink;
    ctx.fillText('$' + price, 0, 247, 150);
    for (let j = 0; j < 550; j++) {
      ctx.fillStyle = j % 2 ? '#16212648' : '#cfdfd01b';
      ctx.fillRect(hashInts(j, i) % 188 - 94, hashInts(i, j) % 292, 2 + j % 8, 1);
    }
    ctx.restore();
  });
  // Three shallow crates on the right of the same strip. Every piece has its own
  // highlight, stem, and a drop shadow on the neighbours underneath.
  const fruit = [['#fe7350', '#be2621', '#5b1215'], ['#ffc540', '#f28016', '#923b12'], ['#c3e65e', '#8ea333', '#374f19']] as const;
  fruit.forEach(([light, mid, dark], i) => {
    ctx.save();
    ctx.translate(cardW * boards.length, y + i * 102);
    ctx.beginPath();
    ctx.rect(0, 0, 224, 102);
    ctx.clip();
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, 224, 102);
    for (let row = 0; row < 4; row++) for (let j = -1; j < 7; j++) {
      const x = 14 + 35 * j + 14 * (row & 1) + 3 * Math.sin(i * 71 + j * 23 + row);
      const cy = row * 28 + 8 + 2 * Math.cos(j + i + row);
      const fill = ctx.createRadialGradient(x - 5, cy - 7, 1, x, cy, 19);
      fill.addColorStop(0, light);
      fill.addColorStop(0.53, mid);
      fill.addColorStop(1, dark);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(x, cy, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#453520';
      ctx.fillRect(x, cy - 11, 3, 5);
    }
    ctx.restore();
  });
}

const uv = [0, 0, 1, 0, 1, 1, 0, 1];
const iron: RGB = [0.038, 0.045, 0.052];
const oak: RGB = [0.38, 0.166, 0.063];
const oakLight: RGB = [0.59, 0.294, 0.118];
const cream: RGB = [0.79, 0.715, 0.53];
const enamel: readonly RGB[] = [[0.43, 0.042, 0.027], [0.021, 0.16, 0.126], [0.61, 0.32, 0.05], [0.062, 0.18, 0.27]];
const leaf: readonly RGB[] = [[0.043, 0.13, 0.024], [0.106, 0.25, 0.057], [0.16, 0.36, 0.063], [0.032, 0.19, 0.095]];

function easel(w: Front, signs: GeoBuilder, s: number, name: string, sheet: readonly [number, number, number]): void {
  const [width, height, top] = sheet;
  const left = boards.indexOf(name) * cardW;
  const a = (left + 2) / width, b = (left + cardW - 2) / width;
  const v = 1 - (top + cardH - 2) / height, u = 1 - (top + 2) / height;
  // The two leaves meet at the hinge, with the blackboard on the street side.
  for (const d of [-1, 1]) {
    const foot = 0.45 + d * 0.29;
    const hinge = 0.45 + d * 0.025;
    const at = (y: number) => foot + (hinge - foot) * y / 1.13;
    for (const x of [s - 0.334, s + 0.334]) {
      w.quad([[x - 0.028, foot, 0], [x + 0.028, foot, 0], [x + 0.028, hinge, 1.13], [x - 0.028, hinge, 1.13]], uv, oakLight);
      w.quad([[x, foot, 0], [x, foot - 0.045, 0], [x, hinge - 0.045, 1.13], [x, hinge, 1.13]], uv, oak);
    }
    w.quad([[s - 0.31, at(0.14), 0.14], [s + 0.31, at(0.14), 0.14], [s + 0.31, hinge, 1.13], [s - 0.31, hinge, 1.13]], uv, oak);
    if (d > 0) {
      w.quad([[s - 0.302, at(0.19) + 0.008, 0.19], [s + 0.302, at(0.19) + 0.008, 0.19],
        [s + 0.302, at(1.07) + 0.008, 1.07], [s - 0.302, at(1.07) + 0.008, 1.07]], [a, v, b, v, b, u, a, u], [0.12, 0, 0], signs);
    }
  }
  w.box(s - 0.36, s + 0.36, 0.38, 0.49, 1.1, 1.14, iron);
}

function bistro(w: Front, s: number, c: RGB): void {
  // Cast-iron pedestal, brass rim and a pale stone top.
  w.box(s - 0.2, s + 0.2, 0.3, 0.67, 0.005, 0.045, iron, 'b');
  w.box(s - 0.047, s + 0.047, 0.435, 0.535, 0.04, 0.724, iron, 'tb');
  w.box(s - 0.325, s + 0.325, 0.16, 0.81, 0.712, 0.75, oak);
  w.box(s - 0.328, s + 0.328, 0.157, 0.813, 0.75, 0.78, cream, 'b');
  for (const d of [-1, 1]) {
    const x = s + d * 0.604;
    w.box(x - 0.203, x + 0.203, 0.285, 0.69, 0.425, 0.47, c);
    for (const o of [0.31, 0.662]) {
      // Folding chair legs and the raked back.
      for (const j of [-1, 1]) {
        const lo = x + j * 0.19, hi = x - j * 0.14;
        w.quad([[lo, o - 0.016, 0], [lo, o + 0.016, 0], [hi, o + 0.016, 0.44], [hi, o - 0.016, 0.44]], uv, iron);
        w.quad([[lo - 0.018, o, 0], [lo + 0.018, o, 0], [hi + 0.018, o, 0.44], [hi - 0.018, o, 0.44]], uv, iron);
      }
      w.quad([[x + d * 0.15, o, 0.45], [x + d * 0.19, o, 0.45], [x + d * 0.26, o, 0.89], [x + d * 0.22, o, 0.89]], uv, iron);
    }
    const brace = x + d * 0.108;
    w.box(brace - 0.014, brace + 0.014, 0.31, 0.662, 0.095, 0.123, iron);
    for (const h of [0.65, 0.79]) {
      const a = x + d * (0.17 + (h - 0.45) * 0.16);
      w.quad([[a, 0.28, h], [a, 0.7, h], [a + 0.016 * d, 0.7, h + 0.1], [a + 0.016 * d, 0.28, h + 0.1]], uv, c);
    }
  }
  // Two condiments in a little caddy.
  w.box(s - 0.1, s + 0.1, 0.32, 0.44, 0.78, 0.84, iron, 'b');
  for (const d of [-1, 1]) {
    const x = s + d * 0.047;
    w.box(x - 0.03, x + 0.03, 0.35, 0.41, 0.84, 0.95, d < 0 ? cream : c, 'b');
  }
}

/** A zinc or terracotta trough. The leaves are two planes meeting at a ridge. */
function flowers(w: Front, s: number, c: RGB, seed: number): void {
  w.box(s - 0.46, s + 0.46, 0.15, 0.55, 0, 0.39, c, 'tb');
  w.box(s - 0.49, s + 0.49, 0.12, 0.58, 0.35, 0.42, c, 'b');
  w.box(s - 0.44, s + 0.44, 0.17, 0.53, 0.42, 0.43, iron, 'b');
  const petals: readonly RGB[] = [[0.93, 0.083, 0.062], [0.98, 0.57, 0.07], [0.87, 0.16, 0.44], cream];
  const petal = petals[seed % 4]!;
  const trailing = seed % 3 === 0;
  // Raised bands on the glazed clay pots, and ribs on the zinc ones.
  for (const y of [0.07, 0.3]) w.face(s - 0.46, s + 0.46, 0.552, y, y + 0.022, c === iron ? [0.085, 0.096, 0.1] : oakLight);
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4 + seed;
    const dx = Math.sin(a), dz = Math.cos(a);
    const x = s + ((i % 7) - 3) * 0.119;
    const h = 0.57 + (trailing ? 0.12 : 0.36) * Math.sin(i * 3.7 + seed) ** 2;
    const u = x + 0.105 * dx, v = 0.35 + 0.15 * dz;
    const tip = [x + 0.184 * dx, 0.36 + 0.26 * dz, trailing ? h - 0.24 : h + 0.06 * Math.sin(a * 4)] as const;
    const base = [x, 0.35, 0.425] as const;
    const mid = [u, v, h] as const;
    w.quad([base, [u - dz * 0.083, v + dx * 0.083, h - 0.06], mid, [u + dz * 0.083, v - dx * 0.083, h - 0.06]], uv, leaf[i % 4]!);
    w.quad([mid, [u - dz * 0.083, v + dx * 0.083, h - 0.06], tip, [u + dz * 0.083, v - dx * 0.083, h - 0.06]], uv, leaf[(i + 1) % 4]!);
    if (i % 3 || seed % 5 === 2) continue;
    w.quad([[u - 0.055, v, h], [u, v + 0.05, h - 0.025], [u + 0.06, v, h], [u, v - 0.05, h + 0.04]], uv, petal);
    w.quad([[u, v, h - 0.05], [u + 0.047, v, h], [u, v, h + 0.055], [u - 0.047, v, h]], uv, petal);
  }
}

function produce(w: Front, signs: GeoBuilder, s: number, sheet: readonly [number, number, number]): void {
  const [width, height, top] = sheet;
  const left = (cardW * boards.length + 4) / width, right = left + 216 / width;
  // Slatted crates tilted toward the street on a timber stand.
  w.box(s - 1.09, s + 1.09, 0.12, 0.74, 0.54, 0.61, oak);
  for (const x of [s - 1.01, s + 1.01]) w.box(x - 0.046, x + 0.046, 0.19, 0.68, 0, 0.55, oak, 't');
  w.box(s - 1, s + 1, 0.22, 0.3, 0.17, 0.26, oak);
  for (let i = 0; i < 3; i++) {
    const x = s + (i - 1) * 0.705;
    const v = 1 - (top + 102 * i + 9) / height;
    const base = v - 85 / height;
    w.box(x - 0.343, x + 0.343, 0.15, 0.702, 0.61, 0.765, oakLight, 'b');
    w.face(x - 0.342, x + 0.342, 0.707, 0.655, 0.672, oak);
    w.box(x - 0.343, x + 0.343, 0.155, 0.19, 0.75, 1.03, oak);
    for (const edge of [x - 0.333, x + 0.333]) {
      w.quad([[edge, 0.695, 0.73], [edge, 0.17, 0.73], [edge, 0.17, 1.03], [edge, 0.695, 0.78]], uv, oakLight);
    }
    w.quad([[x - 0.334, 0.67, 0.775], [x + 0.334, 0.67, 0.775], [x + 0.334, 0.185, 1.011], [x - 0.334, 0.185, 1.011]],
      [left, base, right, base, right, v, left, v], [0.12, 0, 0], signs);
    w.face(x - 0.08, x + 0.08, 0.711, 0.667, 0.769, cream);
    w.face(x - 0.045, x + 0.045, 0.713, 0.705, 0.727, iron);
  }
}

function bench(w: Front, s: number, c: RGB): void {
  for (const x of [s - 0.65, s + 0.65]) {
    w.box(x - 0.03, x + 0.03, 0.15, 0.58, 0, 0.42, iron, 't');
    w.box(x - 0.03, x + 0.03, 0.14, 0.19, 0.42, 0.91, iron);
  }
  for (let i = 0; i < 4; i++) {
    const z = 0.18 + i * 0.123;
    w.box(s - 0.84, s + 0.84, z, z + 0.106, 0.42, 0.46, c);
  }
  for (const y of [0.62, 0.78]) w.box(s - 0.84, s + 0.84, 0.19, 0.226, y, y + 0.13, c);
}

/** Leave the shop entrance and the central pavement clear. Window edges already exclude doorposts. */
export function sidewalkShop(
  front: Front, signs: GeoBuilder, name: string, seed: number,
  windowLeft: number, windowRight: number, doorOnRight: boolean, sheet: readonly [number, number, number],
): void {
  const length = windowRight - windowLeft;
  if (length < 2.85) return;
  const w = front.close;
  const fromDoor = (distance: number) => doorOnRight ? windowRight - distance : windowLeft + distance;
  const variant = hashInts(seed, 71);
  const paint = enamel[variant % enamel.length]!;
  const hasMenu = name in MENUS && (name === 'CAFE' || name === 'DELI' || variant % 3 !== 0);
  if (hasMenu) {
    const x = fromDoor(0.72);
    easel(w, signs, x, name, sheet);
    front.afar.face(x - 0.34, x + 0.34, 0.43, 0.08, 1.13, oak);
  }
  const start = hasMenu ? 1.23 : 0.23;
  const span = length - start - 0.14;
  const centre = fromDoor(start + span / 2);
  const pot = (x: number) => flowers(w, fromDoor(x), variant % 3 ? oak : iron, variant);
  if (name === 'DELI' && span >= 2.25) {
    produce(w, signs, centre, sheet);
    front.afar.box(centre - 1.07, centre + 1.07, 0.15, 0.7, 0, 0.76, oak, 'b');
  } else if (['CAFE', 'DINER', 'PIZZA', 'POUTINE', 'BAR', 'DONUTS'].includes(name) && span >= 1.9) {
    const extra = span >= 3.1;
    bistro(w, extra ? fromDoor(start + (span - 1.13) / 2) : centre, paint);
    if (extra) pot(length - 0.72);
  } else if (name === 'LAUNDROMAT' || (name === 'PHARMACY' && variant % 2)) {
    bench(w, centre, variant % 2 ? oakLight : paint);
  } else if (['NAILS', 'TATTOO', 'PHARMACY'].includes(name) || variant % 5 === 0) {
    pot(length - 0.72);
    if (span > 3 && variant % 4 === 1) flowers(w, fromDoor(start + 0.59), variant % 3 ? oak : iron, variant + 4);
  }
}

/** Two short spans of festoon lights under the canopy, on the shop's opening-hours circuit. */
export function festoon(front: Front, signs: GeoBuilder, name: string, depth: number, lip: number): void {
  if (!['CAFE', 'DINER', 'BAR', 'PIZZA', 'DONUTS', 'POUTINE'].includes(name) || lip < 2.43) return;
  const w = front.close;
  const spans = Math.max(2, Math.round(w.len / 3.4));
  const n = spans * 4;
  const at = (i: number) => 0.3 + (w.len - 0.6) * i / n;
  const h = (i: number) => lip + 0.02 - 0.132 * Math.abs(Math.sin(i * Math.PI / 4));
  const o = depth - 0.058;
  for (let i = 0; i < n; i++) {
    const a = at(i), b = at(i + 1);
    w.quad([[a, o, h(i)], [b, o, h(i + 1)], [b, o, h(i + 1) + 0.015], [a, o, h(i) + 0.015]], uv, iron);
    if (i % 4 === 0) continue;
    const y = h(i) - 0.11;
    w.box(a - 0.027, a + 0.027, o - 0.022, o + 0.022, y + 0.043, h(i) + 0.014, iron, 'tb');
    // Round frosted lens in the sign shader, with room for a bright edge.
    w.quad([[a - 0.07, o, y - 0.07], [a + 0.07, o, y - 0.07], [a + 0.07, o, y + 0.07], [a - 0.07, o, y + 0.07]], uv, [3, 0, 0], signs);
  }
}
