// Dry Creek's two landmarks share one painted mark. Everything here goes into the town mesh and its existing atlas.
import { Rng } from '../../core/rng';
import type { TownAnchors } from '../../world/country/places';
import { prism } from '../city/rooftops';
import type { GeoBuilder, RGB } from '../geo';
import { beam, paddedBand, TIN_TILE } from './farms';
import type { PlacePieces, PlacesKit } from './kit';
import { boxC, face, tri, type V } from './parts';

type Elevator = TownAnchors['elevator'];
type Ctx = CanvasRenderingContext2D;
type Band = [number, number];
const FONT = 'Anton, Impact, "Arial Black", sans-serif';
const CREAM = '#fff0cb';
const BLUE = '#134353';
const TAU = 2 * Math.PI;

/** Three ears of wheat at sunrise, the creek cutting back through the furrows below them. */
function crest(c: Ctx, x: number, y: number, radius: number, height = radius): void {
  c.save();
  c.translate(x, y);
  c.scale(radius / 100, height / 100);
  for (const [r, color] of [[100, CREAM], [93, BLUE], [80, '#ce502e'], [68, '#f4a23b']] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(0, 0, r, 0, TAU);
    c.fill();
  }
  c.clip();
  c.fillStyle = BLUE;
  c.fillRect(-70, 7, 140, 70);
  c.fillStyle = CREAM;
  c.beginPath();
  c.moveTo(-70, 0);
  c.quadraticCurveTo(-15, 16, 70, -5);
  c.lineTo(70, 3);
  c.bezierCurveTo(-10, 24, -10, 13, 12, 23);
  c.bezierCurveTo(61, 43, -24, 43, 42, 67);
  c.lineTo(-11, 69);
  c.bezierCurveTo(-40, 34, 42, 41, -12, 24);
  c.quadraticCurveTo(-37, 16, -70, 11);
  c.fill();
  for (const side of [-1, 0, 1]) {
    c.save();
    c.translate(side * 15, 8);
    c.rotate(side * 0.47);
    c.scale(1, side ? 0.8 : 1);
    c.fillStyle = BLUE;
    c.fillRect(-2, -53, 4, 56);
    for (let i = 0; i < 7; i++) {
      c.save();
      c.translate(0, -16 - 10 * Math.floor(i / 2));
      c.rotate(i === 6 ? 0 : i % 2 ? 0.87 : -0.87);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(-8, -6, 0, -18);
      c.quadraticCurveTo(8, -6, 0, 0);
      c.fill();
      c.restore();
    }
    c.restore();
  }
  c.restore();
}

/** Full-height material strips turned on their sides, so the long runs of rain stain and the footings need no extra lifts. */
function upright(c: Ctx): void {
  c.translate(1024, 0);
  c.rotate(Math.PI / 2);
}

function runoff(c: Ctx, rng: Rng, w: number, h: number, length: number, n: number, color: string): void {
  c.fillStyle = color;
  for (let i = 0; i < n; i++) {
    c.fillRect(rng.range(0, w), i < n / 5 ? 0 : rng.range(0, h), rng.range(0.5, 4), rng.range(4, length));
  }
}

function concrete(c: Ctx): void {
  upright(c);
  const rng = new Rng(4420);
  c.fillStyle = '#ccc6b8';
  c.fillRect(0, 0, 120, 1024);
  for (const [y, h, color] of [[0, 48, '#aaad9f'], [48, 17, BLUE], [72, 6, BLUE], [983, 41, '#938b7b']] as const) {
    c.fillStyle = color;
    c.fillRect(0, y, 120, h);
  }
  for (let y = 13; y < 983; y += 46) {
    c.fillStyle = 'rgba(51,42,25,.19)';
    c.fillRect(0, y, 120, 1);
    c.fillStyle = 'rgba(255,245,211,.38)';
    c.fillRect(0, y + 1, 120, 1);
  }
  runoff(c, rng, 120, 1024, 223, 170, 'rgba(76,55,42,.09)');
  runoff(c, rng, 120, 1024, 223, 140, 'rgba(255,254,237,.15)');
  const grime = c.createLinearGradient(0, 0, 0, 1024);
  grime.addColorStop(0, 'rgba(36,30,27,.62)');
  grime.addColorStop(0.14, 'rgba(70,60,32,0)');
  grime.addColorStop(0.8, 'rgba(70,60,32,0)');
  grime.addColorStop(1, 'rgba(43,34,21,.57)');
  c.fillStyle = grime;
  c.fillRect(0, 0, 120, 1024);
}

function timber(c: Ctx): void {
  upright(c);
  const rng = new Rng(607);
  c.fillStyle = '#a63724';
  c.fillRect(0, 0, 304, 1024);
  crest(c, 48, 83, 29, 44);
  crest(c, 200, 137, 79);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '400 65px ' + FONT;
  c.save();
  c.translate(48, 199);
  c.scale(1.6, 1);
  for (const [i, letter] of [...'DRY CREEK'].entries()) {
    const y = 73 * i;
    c.fillStyle = '#632416';
    c.fillText(letter, 2, y + 4);
    c.fillStyle = CREAM;
    c.fillText(letter, 0, y);
  }
  c.restore();
  // Lap shadows, board ends and chips along their exposed lower edges. The paint flakes off the lettering as well.
  for (let y = 0; y < 1024; y += 5) {
    c.fillStyle = rng.chance(0.5) ? 'rgba(249,181,102,.12)' : 'rgba(78,24,17,.12)';
    c.fillRect(0, y, 304, 5);
    c.fillStyle = 'rgba(47,14,11,.32)';
    c.fillRect(0, y, 304, 1);
    for (let x = rng.int(0, 85); x < 304; x += rng.int(68, 122)) {
      c.fillStyle = 'rgba(45,11,9,.4)';
      c.fillRect(x, y, 1, 5);
      if (rng.chance(0.42)) {
        c.fillStyle = 'rgba(211,164,113,.73)';
        c.fillRect(x - 4, y + 1, rng.range(4, 16), 1);
        c.fillRect(x + 1, y + 2, rng.range(1, 4), rng.range(1, 3));
      }
    }
  }
  runoff(c, rng, 304, 1024, 94, 175, 'rgba(244,195,144,.15)');
  runoff(c, rng, 304, 1024, 94, 175, 'rgba(66,24,19,.2)');
  for (const y of [0, 360, 738, 1024]) {
    const g = c.createLinearGradient(0, y - 32, 0, y + 26);
    g.addColorStop(0, 'rgba(51,27,14,0)');
    g.addColorStop(0.55, 'rgba(38,19,14,.62)');
    g.addColorStop(1, 'rgba(51,27,14,0)');
    c.fillStyle = g;
    c.fillRect(y === 0 || y === 1024 ? 0 : 96, y - 32, 304, 58);
  }
  // At eye level, a small enamel warning plate on the bin below the spout.
  c.fillStyle = '#eee3c5';
  c.fillRect(4, 873, 88, 126);
  c.fillStyle = '#b6291d';
  c.fillRect(7, 876, 82, 29);
  c.font = '400 23px ' + FONT;
  c.fillStyle = '#fff';
  c.fillText('DANGER', 48, 893, 75);
  c.fillStyle = '#2b211e';
  c.font = '400 38px ' + FONT;
  c.fillText('NO', 48, 938);
  c.font = '400 24px ' + FONT;
  c.fillText('SMOKING', 48, 977, 76);
  // The last corner holds the leg's shutter and the loft windows. Each has its own gutter for the smaller mip levels.
  c.fillStyle = '#483b2e';
  c.fillRect(96, 746, 208, 278);
  c.fillStyle = '#536262';
  c.fillRect(109, 757, 182, 132);
  for (let y = 761; y < 889; y += 8) {
    c.fillStyle = '#324143';
    c.fillRect(109, y, 182, 3);
    c.fillStyle = '#7c8a84';
    c.fillRect(109, y + 3, 182, 1);
  }
  c.fillStyle = '#eab14d';
  for (let x = 118; x < 285; x += 24) {
    c.beginPath();
    c.moveTo(x, 764);
    c.lineTo(x + 10, 764);
    c.lineTo(x + 2, 776);
    c.lineTo(x - 8, 776);
    c.fill();
  }
  c.fillStyle = '#ded1ad';
  c.fillRect(104, 913, 192, 103);
  for (let x = 110; x < 282; x += 46) for (const y of [919, 965]) {
    c.fillStyle = y === 919 ? '#29404b' : '#142932';
    c.fillRect(x, y, 41, 41);
    c.fillStyle = '#526574';
    c.fillRect(x + 3, y + 3, 35, 5);
  }
}

export function grainBands(kit: PlacesKit): { concrete: Band; timber: Band } {
  return { concrete: paddedBand(kit.atlas, 120, concrete), timber: paddedBand(kit.atlas, 304, timber) };
}

/** UV order from bottom left, for a rectangle in one of the two rotated strips. */
function crop(v: Band, width: number, x: number, y: number, w: number, h: number): number[] {
  const left = v[1] - x / width * (v[1] - v[0]);
  const right = v[1] - (x + w) / width * (v[1] - v[0]);
  const foot = 1 - (y + h) / 1024;
  const top = 1 - y / 1024;
  return [foot, left, foot, right, top, right, top, left];
}

const PAINT: RGB = [1, 1, 1];
const TRIM: RGB = [0.82, 0.68, 0.44];
const RED: RGB = [0.37, 0.043, 0.02];
const ROOF: RGB = [0.16, 0.21, 0.22];
const IRON: RGB = [0.11, 0.145, 0.16];
const ZINC: RGB = [0.41, 0.44, 0.42];
const OCHRE: RGB = [0.84, 0.39, 0.066];

function panel(p: PlacePieces, a: V, b: V, top: number, uv: number[]): void {
  p.painted.quad(...a, ...b, b[0], top, b[2], a[0], top, a[2], uv, PAINT);
}

function soffit(g: GeoBuilder, a: V, b: V, c: V, d: V): void {
  const under = ([x, y, z]: V): V => [x, y - 0.11, z];
  face(g, under(a), under(b), under(c), under(d), [0, -1, 0], IRON);
}

/** Corrugated sheet on top, dark soffit below and a pale fascia along each gable. */
function roof(p: PlacePieces, r: Elevator['head'], eave: number, ridge: number, tin: Band): void {
  const mid = (r.minZ + r.maxZ) / 2;
  const left = r.minX - 0.3;
  const right = r.maxX + 0.3;
  const run = (right - left) / TIN_TILE;
  for (const s of [-1, 1]) {
    const z = (s > 0 ? r.maxZ : r.minZ) + 0.27 * s;
    const y = eave - 0.13;
    const a: V = [left, y, z], b: V = [right, y, z], c: V = [right, ridge, mid], d: V = [left, ridge, mid];
    face(p.painted, a, b, c, d, [0, 1, s], ROOF, [0, tin[0], run, tin[0], run, tin[1], 0, tin[1]]);
    soffit(p.plain, a, b, c, d);
    beam(p.plain, [left, y - 0.09, z], [right, y - 0.09, z], 0.2, TRIM);
    for (const x of [left, right]) beam(p.plain, [x, y - 0.1, z], [x, ridge - 0.12, mid], 0.18, TRIM);
  }
  for (const x of [r.minX, r.maxX]) tri(p.plain, [x, eave, r.minZ], [x, eave, r.maxZ], [x, ridge, mid], [x === r.minX ? -1 : 1, 0, 0], RED);
}

/** The bin roofs and the exposed concrete below the timber. Preserve all four circular profiles at pavement level. */
function bins(p: PlacePieces, e: Elevator, v: Band, base: number): void {
  const n = 24;
  for (const [i, s] of e.silos.entries()) {
    const top = i < 2 ? base : e.height;
    const point = (a: number): V => [s.x + e.r * Math.cos(a), 0, s.z + e.r * Math.sin(a)];
    const h = top / e.height * 1016;
    for (let k = 0; k < n; k++) {
      // Three repeats round the wall. All four bases use exactly the same strip of weathered footings.
      const uv = crop(v, 120, 2 + k % 8 * 14.5, 1020 - h, 14.5, h);
      panel(p, point(-k * TAU / n), point(-(k + 1) * TAU / n), top, uv);
    }
    if (i < 2) continue;
    prism(p.plain, s.x, s.z, e.r + 0.04, e.r + 0.04, top - 0.25, top, n, ZINC, false);
    prism(p.plain, s.x, s.z, e.r + 0.04, 0.48, top, top + 0.81, n, ROOF);
  }
}

/** A covered spout over the loading lane, with a braced service platform and yellow guard rails. */
function loading(p: PlacePieces, x: number, z: number, tin: Band): void {
  const g = p.plain;
  const at = (dx: number, y: number, dz: number): V => [x + dx, y, z + dz];
  boxC(g, x - 5.7, 6.62, z, x + 5.7, 6.91, z + 1.28, IRON, true);
  for (const dx of [-5.5, -2.7, 0, 2.7, 5.5]) {
    if (dx !== 0) beam(g, at(dx, 5.05, -1.68), at(dx, 6.7, 1.23), 0.19, IRON);
    beam(g, at(dx, 6.91, 1.17), at(dx, 10.57, 1.17), 0.13, RED);
    beam(g, at(dx, 10.84, 0), at(dx, 10.31, 2.32), 0.15, TRIM);
  }
  for (const s of [-1, 1]) {
    for (const y of [7.45, 7.97]) beam(g, at(s * 5.5, y, 1.17), at(s * 2.22, y, 1.17), 0.07, OCHRE);
    beam(g, at(s * 2.22, 6.9, 1.17), at(s * 2.22, 8, 1.17), 0.08, OCHRE);
    const inlet = x + s * 3.3;
    boxC(g, inlet - 0.58, 9.11, z, inlet + 0.58, 10.34, z + 0.16, IRON, true);
    beam(g, at(s * 3.3, 9.77, -0.13), at(0, 7.18, 2.1), 0.54, ZINC);
    beam(g, at(s * 5.5, 8, 1.17), at(s * 5.5, 8, 0), 0.08, OCHRE);
  }
  const a = at(-5.85, 10.4, 2.36), b = at(5.85, 10.4, 2.36), c = at(5.85, 10.94, 0), d = at(-5.85, 10.94, 0);
  face(p.painted, a, b, c, d, [0, 1, 0], ROOF, [0, tin[0], 1, tin[0], 1, tin[1], 0, tin[1]]);
  soffit(g, a, b, c, d);
  beam(g, a, b, 0.19, TRIM);
  for (const s of [-1, 1]) beam(g, at(s * 5.8, 10.35, 2.36), at(s * 5.8, 10.89, 0), 0.13, TRIM);
  boxC(g, x - 0.57, 6.82, z + 1.23, x + 0.57, 7.56, z + 2.49, OCHRE, true);
  boxC(g, x - 0.62, 7.42, z + 1.18, x + 0.62, 7.54, z + 2.54, IRON, true);
  prism(g, x, z + 1.86, 0.33, 0.59, 6.05, 6.84, 8, ZINC, false);
  prism(g, x, z + 1.86, 0.33, 0.33, 5.14, 6.06, 8, IRON, false);
  prism(g, x, z + 1.86, 0.38, 0.38, 5.12, 5.24, 8, OCHRE, false);
  prism(g, x, z + 1.86, 0.27, 0.38, 5.19, 5.12, 8, [0.018, 0.016, 0.012]);
}

/** Cyclone separator on the field side. The duct enters at the top and the dust drops back into the crib. */
function cyclone(g: GeoBuilder, x: number, wall: number): void {
  const z = wall - 1.29;
  prism(g, x, z, 0.92, 0.92, 20, 23.5, 12, ZINC);
  prism(g, x, z, 0.22, 0.92, 17.16, 20, 12, ZINC, false);
  prism(g, x, z, 0.39, 0.39, 23.5, 24.48, 8, IRON);
  for (const y of [19.87, 23.3]) prism(g, x, z, 0.96, 0.96, y, y + 0.19, 12, IRON, false);
  for (const s of [-1, 1]) {
    const u = x + 0.57 * s;
    beam(g, [u, 18.46, wall], [u, 20, z], 0.16, IRON);
    beam(g, [u, 23.13, wall], [u, 23.13, z], 0.17, IRON);
  }
  beam(g, [x + 3.92, 25.62, wall + 0.18], [x, 22.17, z], 0.64, ZINC);
  beam(g, [x, 17.32, z], [x, 16.09, wall + 0.15], 0.39, IRON);
}

/** The disconnect box and its conduits sit tight against the second bin, out of the truck lane. */
function switchgear(g: GeoBuilder, x: number, z: number, base: number): void {
  const enamel: RGB = [0.25, 0.33, 0.31];
  boxC(g, x - 0.44, 1.1, z - 0.06, x + 0.44, 2.35, z + 0.13, IRON, true);
  boxC(g, x - 0.4, 1.14, z + 0.13, x + 0.4, 2.31, z + 0.17, enamel);
  for (const y of [1.24, 1.35, 1.46]) beam(g, [x - 0.29, y, z + 0.18], [x + 0.29, y, z + 0.18], 0.05, IRON);
  boxC(g, x + 0.23, 1.7, z + 0.16, x + 0.3, 1.94, z + 0.24, OCHRE, true);
  for (const dx of [-0.27, -0.06, 0.23]) beam(g, [x + dx, 2.34, z + 0.06], [x + dx, base, z + 0.06], 0.08, ZINC);
  for (const y of [2.66, 4.25, 5.5]) boxC(g, x - 0.37, y, z - 0.07, x + 0.37, y + 0.08, z + 0.106, IRON);
}

/** The ladder reaches the east bin's deck. Keep the cage above head height. */
function ladder(g: GeoBuilder, x: number, z: number, top: number): void {
  const back = z + 0.21;
  const front = back + 0.7;
  boxC(g, x - 0.69, top - 0.99, z - 1.17, x + 0.69, top - 0.83, z + 0.18, IRON, true);
  for (const s of [-1, 1]) {
    beam(g, [x + s * 0.29, 1.13, back], [x + s * 0.29, top, back], 0.08, ZINC);
    beam(g, [x + s * 0.44, 4, front], [x + s * 0.44, top, front], 0.058, ZINC);
    beam(g, [x + s * 0.29, 1.19, back], [x + s * 0.29, 1.19, z - 0.04], 0.09, ZINC);
    beam(g, [x + s * 0.6, top - 0.84, z - 1.05], [x + s * 0.6, top, z - 1.05], 0.09, ZINC);
    beam(g, [x + s * 0.6, top, z - 1.05], [x + s * 0.29, top, back], 0.08, OCHRE);
  }
  for (let y = 1.32; y < top - 0.8; y += 0.4) beam(g, [x - 0.29, y, back], [x + 0.29, y, back], 0.048, IRON);
  for (let y = 4; y < top; y += 2.25) {
    beam(g, [x - 0.46, y, front], [x + 0.46, y, front], 0.08, OCHRE);
    for (const s of [-1, 1]) beam(g, [x + s * 0.28, y, z - 0.05], [x + s * 0.44, y, front], 0.08, ZINC);
  }
}

function conveyor(g: GeoBuilder, e: Elevator, z: number): void {
  const a = e.head.maxX;
  const b = e.leg.minX;
  const y = e.headTop - 2.5;
  boxC(g, a, y, z - 0.92, b, y + 0.2, z + 0.92, IRON, true);
  boxC(g, a, y + 0.2, z - 0.44, b, y + 0.76, z + 0.15, ZINC, true);
  for (const side of [-1, 1]) {
    const u = z + 0.89 * side;
    for (const dy of [0.7, 1.23]) beam(g, [a, y + dy, u], [b, y + dy, u], 0.071, OCHRE);
    for (let j = 1; j < 4; j++) {
      const x = a + j * (b - a) / 4;
      beam(g, [x, y + 0.2, u], [x, y + 1.24, u], 0.08, IRON);
    }
    beam(g, [a, y - 1.48, u], [a + 2, y, u], 0.19, IRON);
    beam(g, [b, y - 1.48, u], [b - 2, y, u], 0.19, IRON);
  }
  // The tall leg feeds both the belt house and a separate gravity spout to the round bin.
  beam(g, [b + 0.14, e.top - 2.45, z], [a - 0.21, e.headTop - 1.5, z], 0.63, ZINC);
  beam(g, [a + 1.1, y, z], [e.silos[3]!.x, e.height + 0.64, z], 0.55, ZINC);
}

/** Fit the lettering to the fascia in both the daytime paint and the quarter-size glow. */
function coOp(kit: PlacesKit, strength: number): Band {
  return kit.atlas.band(128, (c) => {
    const glow = c.canvas !== kit.atlas.canvas;
    c.fillStyle = glow ? '#000' : '#742518';
    c.fillRect(0, 0, 1024, 128);
    if (glow) c.globalAlpha = strength;
    else {
      c.strokeStyle = '#e6b462';
      c.lineWidth = 4;
      c.strokeRect(10, 10, 1004, 108);
    }
    const name = 'DRY CREEK CO-OP';
    c.font = '400 93px ' + FONT;
    const text = c.measureText(name);
    c.textAlign = 'center';
    c.translate(512, 64 + (text.actualBoundingBoxAscent - text.actualBoundingBoxDescent) / 2);
    c.scale(893 / text.width, 1);
    c.fillStyle = CREAM;
    c.fillText(name, 0, 0);
  }, true);
}

export function grainElevator(p: PlacePieces, e: Elevator, tin: Band, bands: ReturnType<typeof grainBands>, kit: PlacesKit, glow: number): void {
  const g = p.plain;
  const { head, headTop, leg, height } = e;
  const z = e.silos[0]!.z;
  const base = 6;
  const left = e.silos[0]!.x - e.r;
  const right = e.silos[1]!.x + e.r;
  const f = z + e.r;
  const b = z - e.r;
  const shoulder = height - 3.6;
  const wood = (x: number, y: number, w: number, h: number) => crop(bands.timber, 304, x, y, w, h);
  const planks = wood(102, 367, 196, 366);
  const sash = wood(104, 913, 192, 103);
  bins(p, e, bands.concrete, base);

  // The timber crib sits on the first pair of bins. Its single pitched shoulder climbs into the head house.
  panel(p, [left, base, f], [right, base, f], shoulder, wood(102, 4, 196, 304));
  panel(p, [right, base, b], [left, base, b], shoulder, planks);
  // The west end is shorter and broader than the leg. Centre just the name here, with boards either side.
  panel(p, [left, base, b], [left, base, z - 1.83], shoulder, wood(104, 370, 27, 360));
  panel(p, [left, base, z - 1.83], [left, base, z + 1.83], shoulder, wood(4, 132, 88, 718));
  panel(p, [left, base, z + 1.83], [left, base, f], shoulder, wood(195, 370, 27, 360));
  panel(p, [right, base, f], [right, base, b], height, planks);
  boxC(g, left - 0.17, base - 0.22, b - 0.16, right + 0.17, base + 0.1, f + 0.16, IRON, true);
  for (const side of [-1, 1]) {
    const u = side > 0 ? f : b;
    const uv = wood(102, 430, 196, 61);
    uv[7] += (uv[3]! - uv[1]!) * (head.minX - left) / (right - left);
    face(p.painted, [left, shoulder, u], [right, shoulder, u], [right, height, u], [head.minX, height, u], [0, 0, side], PAINT, uv);
    for (const x of [left, right]) beam(g, [x, base, u], [x, x === left ? shoulder : height, u], 0.22, TRIM);
    beam(g, [left - 0.32, shoulder - 0.21, u + side * 0.14], [head.minX, height, u + side * 0.14], 0.24, TRIM);
  }
  const a: V = [left - 0.33, shoulder - 0.2, f + 0.27], d: V = [left - 0.33, shoulder - 0.2, b - 0.27];
  const c: V = [head.minX, height + 0.1, b - 0.27], h: V = [head.minX, height + 0.1, f + 0.27];
  face(p.painted, a, d, c, h, [0, 1, 0], ROOF, [0, tin[0], 0.6, tin[0], 0.6, tin[1], 0, tin[1]]);
  soffit(g, a, d, c, h);
  beam(g, a, d, 0.18, TRIM);
  boxC(g, head.minX, height - 0.18, b - 0.19, right, height + 0.1, f + 0.19, TRIM, true);
  panel(p, [left + 1.51, 6.9, f + 0.04], [left + 2.85, 6.9, f + 0.04], 9.2, wood(104, 750, 192, 146));
  loading(p, (left + right) / 2, f, tin);
  cyclone(g, e.silos[0]!.x, b);
  const west = e.silos[0]!.x;
  boxC(g, west - 0.44, 1.28, f - 0.07, west + 0.44, 2.53, f + 0.06, IRON);
  panel(p, [west - 0.41, 1.31, f + 0.073], [west + 0.41, 1.31, f + 0.073], 2.5, wood(4, 873, 88, 126));
  switchgear(g, e.silos[1]!.x, f, base);
  ladder(g, e.silos[3]!.x, f, height + 1.12);
  conveyor(g, e, z);

  for (const [r, y, top, ridge] of [[leg, 0, e.top - 1.65, e.top], [head, height, headTop - 0.78, headTop + 0.75]] as const) {
    const { minX, maxX, minZ, maxZ } = r;
    const tiers = r === leg ? 2 : 1;
    for (let i = 0; i < tiers; i++) {
      const lo = y + (top - y) * i / tiers;
      const hi = y + (top - y) * (i + 1) / tiers;
      const skin = r === leg ? wood(104 + i * 88, 368, 86, 360) : wood(102, 370, 196, 94);
      panel(p, [minX, lo, maxZ], [maxX, lo, maxZ], hi, skin);
      panel(p, [maxX, lo, minZ], [minX, lo, minZ], hi, skin);
      panel(p, [minX, lo, minZ], [minX, lo, maxZ], hi, skin);
    }
    if (r === leg) {
      panel(p, [maxX, y, maxZ], [maxX, y, minZ], 6, wood(105, 629, 87, 105));
      panel(p, [maxX, 6, maxZ], [maxX, 6, minZ], top, wood(4, 4, 88, 854));
    } else {
      panel(p, [maxX, y, maxZ], [maxX, y, minZ], top, wood(102, 370, 92, 94));
      panel(p, [minX - 0.04, top - 2.2, z - 1.29], [minX - 0.04, top - 2.2, z + 1.29], top - 0.83, sash);
    }
    for (const u of [minZ, maxZ]) for (const x of [minX, maxX]) beam(g, [x, y, u], [x, top, u], 0.17, TRIM);
    roof(p, r, top, ridge, tin);
  }
  boxC(g, head.minX, height - 0.13, head.minZ, head.maxX, height + 0.1, head.maxZ, IRON, true);
  boxC(g, head.minX + 0.78, height + 0.77, head.maxZ, head.maxX - 0.78, height + 3.02, head.maxZ + 0.14, IRON, true);
  kit.board(p, coOp(kit, glow), 13.28, 2.09, (head.minX + head.maxX) / 2, height + 1.895, head.maxZ + 0.16, 0);
  for (const s of [-1, 1]) {
    const u = (s === 1 ? head.maxZ : head.minZ) + 0.04 * s;
    for (let x = head.minX + 1.5; x < head.maxX; x += 3) panel(p, [x - s, headTop - 2.46, u], [x + s, headTop - 2.46, u], headTop - 1.38, sash);
    beam(g, [head.minX, headTop - 2.57, u], [head.maxX, headTop - 2.57, u], 0.2, TRIM);
  }
  const cx = (leg.minX + leg.maxX) / 2;
  const u = leg.maxZ;
  for (let y = 6; y < e.top - 3; y += 6) {
    panel(p, [cx - 0.9, y, u + 0.04], [cx + 0.9, y, u + 0.04], y + 1, sash);
    beam(g, [cx - 1, y - 0.05, u + 0.03], [cx + 1, y - 0.05, u + 0.03], 0.13, TRIM);
    if (y % 12 === 0) panel(p, [cx + 0.9, y, leg.minZ - 0.04], [cx - 0.9, y, leg.minZ - 0.04], y + 1, sash);
  }
  boxC(g, leg.minX - 0.1, 0, leg.minZ - 0.1, leg.maxX + 0.1, 0.77, leg.maxZ + 0.1, ZINC);
  boxC(g, cx - 1.37, 0, u, cx + 1.37, 3.42, u + 0.12, TRIM);
  panel(p, [cx - 1.25, 0, u + 0.14], [cx + 1.25, 0, u + 0.14], 3.31, wood(104, 750, 192, 146));
}

/** Three different panels on one continuous skin. The causeway sees the town seal, the crossroads see the old joke. */
function enamel(c: Ctx): void {
  const rng = new Rng(4423);
  c.fillStyle = '#dfdeca';
  c.fillRect(0, 0, 1024, 248);
  for (const [y, h, color] of [[0, 11, BLUE], [14, 4, '#bf4b2c'], [210, 4, '#bf4b2c'], [218, 30, BLUE]] as const) {
    c.fillStyle = color;
    c.fillRect(0, y, 1024, h);
  }
  crest(c, 183, 81, 54);
  crest(c, 853, 113, 87);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = BLUE;
  c.font = '400 56px ' + FONT;
  c.fillText('DRY CREEK', 183, 176, 263);
  c.font = '400 63px ' + FONT;
  c.fillText('DRY CREEK.', 499, 75, 264);
  c.fillStyle = '#92331f';
  c.font = '400 34px ' + FONT;
  c.fillText("YOU'RE ALMOST", 499, 130, 245);
  c.fillText('SOMEWHERE.', 499, 169, 228);
  // Riveted laps, drain streaks down from the cap, small spots where the enamel has oxidised away.
  for (let i = 0; i < 24; i++) {
    const x = Math.round(i * 1024 / 24);
    c.fillStyle = 'rgba(53,41,32,.13)';
    c.fillRect(x, 0, 1, 248);
    for (let y = 9; y < 248; y += 12) c.fillRect(x + 2, y, 2, 2);
    c.fillStyle = 'rgba(115,57,20,.22)';
    c.fillRect(x, 0, rng.range(1, 3), rng.range(15, 108));
  }
  runoff(c, rng, 1024, 248, 84, 295, 'rgba(113,78,54,.12)');
  runoff(c, rng, 1024, 248, 84, 125, 'rgba(255,246,201,.23)');
}

export function waterTower(p: PlacePieces, t: TownAnchors['tower'], kit: PlacesKit): void {
  const g = p.plain;
  const { x, z, r, y0, y1, legs } = t;
  const steel: RGB = [0.34, 0.45, 0.46];
  const post = (sx: number, y: number, sz: number): V => [x + sx * legs, y, z + sz * legs];
  // The first course of ties and the riser elbow clear the walkable square between the four posts.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const [a, , b] = post(sx, 0, sz);
    boxC(g, a - 0.22, 0, b - 0.22, a + 0.22, 0.58, b + 0.22, ZINC);
    beam(g, post(sx, 0.57, sz), post(sx, y0, sz), 0.36, steel);
    for (const y of [4.5, 11.25]) {
      boxC(g, a - 0.25, y - 0.22, b - 0.25, a + 0.25, y + 0.22, b + 0.25, ROOF, true);
      beam(g, post(sx, y, sz), post(-sz, y, sx), 0.2, steel);
      beam(g, post(sx, y, sz), post(-sz, y + 6.75, sx), 0.082, IRON);
      beam(g, post(-sz, y, sx), post(sx, y + 6.75, sz), 0.082, IRON);
    }
  }
  beam(g, post(1, 11.25, 1), [x, 11.25, z], 0.42, steel);
  boxC(g, x - 0.37, 10.9, z - 0.37, x + 0.37, 11.58, z + 0.37, ROOF, true);
  prism(g, x, z, 0.34, 0.34, 11.04, y0 - 1.98, 8, steel, false);
  prism(g, x, z, 0.34, r + 0.7, y0 - 2, y0 - 0.18, 24, ZINC, false);
  prism(g, x, z, r + 0.7, r + 0.7, y0 - 0.18, y0 + 0.04, 24, ROOF);

  const v = paddedBand(kit.atlas, 248, enamel);
  // U increases clockwise as seen from above. Keep the two name panels centred on the two approaches.
  const point = (i: number, n: number, y: number, radius: number): V => {
    const angle = TAU * (1 / 12 - i / n);
    return [x + radius * Math.cos(angle), y, z + radius * Math.sin(angle)];
  };
  for (let i = 0; i < 24; i++) panel(p, point(i, 24, y0, r), point(i + 1, 24, y0, r), y1,
    [i / 24, v[0], (i + 1) / 24, v[0], (i + 1) / 24, v[1], i / 24, v[1]]);
  for (let i = 0; i < 16; i++) {
    const rail = point(i, 16, y0 + 1.03, r + 0.56);
    beam(g, rail, point(i + 1, 16, y0 + 1.03, r + 0.56), 0.08, TRIM);
    beam(g, rail, point(i, 16, y0, r + 0.56), 0.07, IRON);
  }
  prism(g, x, z, r + 0.08, 0.43, y1 - 0.04, y1 + 1.84, 24, ROOF);
  prism(g, x, z, 0.43, 0.43, y1 + 1.83, y1 + 2.27, 8, TRIM, false);
  prism(g, x, z, 0.58, 0, y1 + 2.26, y1 + 2.4, 8, ROOF);
}
