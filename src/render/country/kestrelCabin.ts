// The Kestrel Sky Tram's cabin: an orange enamel hull under a black band of glass, hung from a steel arm on a cable bogie.
// The hull is a skin, a point for every place round the plan and every height. The livery, windows, seals, doors and lining
// are all cut from that skin at different depths, so they meet wherever the shape is changed.
// Eight draws: hull, lining, lamps, glass and bogie, and the door leaves' skin, lining and glass (one instanced pair each).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp } from '../../core/math';
import { block, cylinder, gridSurface, lathe, loft, pair, rod, sweep, V } from '../shapeKit';
import { canvas, toTexture } from '../textures/misc';

const FLOOR = 0.22;
const HEAD = 2.36;
const CABLE = 7;
/** Depth of the lining behind the hull, and of a door leaf's two faces in front of it. */
const LINING = -0.07;
const LEAF = { inner: 0.03, outer: 0.062, foot: 0.255, top: 2.345, travel: 0.68 } as const;

// ---------------------------------------------------------------------------
// Finishes and atlas

/** sRGB colour, roughness, metalness, clearcoat. */
const FINISHES = {
  orange: [0xf0440c, 0.4, 0, 1],
  cream: [0xf4e6c6, 0.42, 0, 1],
  navy: [0x10233f, 0.4, 0.05, 1],
  black: [0x0b0d10, 0.26, 0, 1],
  rubber: [0x17181a, 0.88, 0, 0],
  chrome: [0xe0e4e8, 0.13, 1, 0],
  steel: [0x929aa2, 0.36, 0.85, 0],
  charcoal: [0x2b2f35, 0.58, 0.25, 0],
  lining: [0xe8dcc2, 0.72, 0, 0],
  ceiling: [0xf3ecdc, 0.8, 0, 0],
  teak: [0xa3693a, 0.55, 0, 0.3],
  cushion: [0x1f4269, 0.86, 0, 0],
  red: [0xb3160f, 0.35, 0, 1],
  lens: [0xfff0d2, 0.25, 0, 1],
  amber: [0xff9a2a, 0.25, 0, 1],
} as const;
type Finish = keyof typeof FINISHES;
const NAMES = Object.keys(FINISHES) as Finish[];

const ATLAS = { w: 2048, h: 1024 } as const;
const SIGN = { x: 0, y: 0, w: 2048, h: 141 } as const;
const DECK = { x: 0, y: 160, w: 1200, h: 840 } as const;
const BADGE = { x: 1230, y: 160, w: 480, h: 480 } as const;
/** One column per finish, from black at its foot to the full colour at its top: v is the part's baked shade. */
const SWATCH = { x: 1230, y: 670, w: 50, h: 330 } as const;
const css = (f: Finish): string => `#${FINISHES[f][0].toString(16).padStart(6, '0')}`;

/** The falcon from above in a stoop, beak at the top: the right half of its outline, for a disc of radius 1. */
const FALCON = [
  [0, -0.66], [0.07, -0.55], [0.1, -0.42], [0.1, -0.31], [0.34, -0.36], [0.6, -0.17], [0.84, 0.25], [0.61, 0.09], [0.56, 0.22],
  [0.4, 0.06], [0.34, 0.19], [0.18, 0.08], [0.1, 0.3], [0.2, 0.68], [0.07, 0.61], [0, 0.7],
] as const;

function drawFalcon(c: CanvasRenderingContext2D, x: number, y: number, r: number, turn = 0): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.scale(r, r);
  const fill = (color: Finish, points: ReadonlyArray<readonly [number, number]>) => {
    c.fillStyle = css(color);
    c.beginPath();
    for (const [px, py] of points) c.lineTo(px, py);
    c.fill();
  };
  fill('cream', [...FALCON, ...FALCON.map(([px, py]) => [-px, py] as const).reverse()]);
  for (const s of [-1, 1]) {
    fill('orange', [[s * 0.14, -0.2], [s * 0.34, -0.25], [s * 0.56, -0.08], [s * 0.68, 0.09], [s * 0.36, -0.06]]);
    fill('navy', [[0, 0.47], [s * 0.15, 0.51], [s * 0.165, 0.56], [0, 0.52]]);
    fill('navy', [[s * 0.03, -0.5], [s * 0.075, -0.45], [s * 0.04, -0.42]]);
  }
  c.restore();
}

/** Our own lettering: strokes through a unit square, y down. */
const GLYPHS: Record<string, number[][]> = {
  K: [[0, 0, 0, 1], [1, 0, 0.1, 0.5, 1, 1]],
  E: [[1, 0, 0, 0, 0, 1, 1, 1], [0, 0.5, 0.82, 0.5]],
  S: [[1, 0, 0, 0, 0, 0.5, 1, 0.5, 1, 1, 0, 1]],
  T: [[0, 0, 1, 0], [0.5, 0, 0.5, 1]],
  R: [[0, 1, 0, 0, 1, 0, 1, 0.52, 0, 0.52], [0.42, 0.52, 1, 1]],
  L: [[0, 0, 0, 1, 1, 1]],
};

function drawSign(c: CanvasRenderingContext2D): void {
  c.fillStyle = css('navy');
  c.fillRect(SIGN.x, SIGN.y, SIGN.w, SIGN.h);
  c.save();
  // Leaning forward, about the middle of the board.
  c.transform(1, 0, -0.2, 1, SIGN.w / 2 + 14, 28);
  c.strokeStyle = css('cream');
  c.lineWidth = 21;
  [...'KESTREL'].forEach((letter, i) => {
    for (const stroke of GLYPHS[letter]) {
      c.beginPath();
      for (let k = 0; k < stroke.length; k += 2) c.lineTo((i - 3) * 152 - 50 + stroke[k] * 100, stroke[k + 1] * 85);
      c.stroke();
    }
  });
  for (const s of [-1, 1]) {
    ['orange', 'cream', 'orange'].forEach((f, i) => {
      c.fillStyle = css(f as Finish);
      const [a, b] = [600, 900 - i * 70];
      c.fillRect(s > 0 ? a : -b, 12 + i * 25, b - a, 11);
    });
  }
  c.restore();
}

/** Studded rubber round a teak deck, with the falcon let into its middle flying to the summit. Canvas x runs along z. */
function drawDeck(c: CanvasRenderingContext2D): void {
  const { x, y, w, h } = DECK;
  const [cx, cy] = [x + w / 2, y + h / 2];
  c.fillStyle = '#24282d';
  c.fillRect(x, y, w, h);
  c.fillStyle = '#343a41';
  for (let i = 12; i < w; i += 20) for (let j = 12; j < h; j += 20) c.fillRect(x + i - 4, y + j - 4, 8, 8);
  c.fillStyle = css('cream');
  c.fillRect(cx - 372, cy - 182, 744, 364);
  c.fillStyle = css('navy');
  c.fillRect(cx - 367, cy - 177, 734, 354);
  const tones = ['#a56b3c', '#94592d', '#b17645', '#9c6234', '#a97040'];
  for (let i = 0; i < 10; i++) for (let j = -1; j < 4; j++) {
    // Boards of 230 px, each row's joints staggered from the last's.
    const a = Math.max(-355, -355 + j * 230 + (i % 3) * 77);
    const b = Math.min(355, -355 + (j + 1) * 230 + (i % 3) * 77);
    if (b <= a) continue;
    c.fillStyle = tones[(i * 7 + j * 3 + 3) % 5];
    c.fillRect(cx + a, cy - 165 + i * 33, b - a - 2, 31);
    c.fillStyle = 'rgba(62, 31, 12, 0.2)';
    for (let g = 0; g < 4; g++) c.fillRect(cx + a, cy - 160 + i * 33 + g * 7 + ((i + j + g) % 3), b - a - 2, 1.5);
  }
  for (const [r, f] of [[132, 'cream'], [125, 'navy']] as const) {
    c.fillStyle = css(f);
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fill();
  }
  drawFalcon(c, cx, cy, 122, -Math.PI / 2);
  // The edge to stand behind at either door.
  c.fillStyle = css('cream');
  for (const s of [-1, 1]) c.fillRect(cx - 190, cy + s * 322 - 5, 380, 10);
}

function drawBadge(c: CanvasRenderingContext2D): void {
  const [cx, cy] = [BADGE.x + BADGE.w / 2, BADGE.y + BADGE.h / 2];
  c.fillStyle = css('navy');
  c.fillRect(BADGE.x, BADGE.y, BADGE.w, BADGE.h);
  c.lineWidth = 9;
  c.strokeStyle = css('cream');
  c.beginPath();
  c.arc(cx, cy, 214, 0, Math.PI * 2);
  c.stroke();
  drawFalcon(c, cx, cy, 208);
}

/** The colour sheet, and a quarter-size sheet of clearcoat (red), roughness (green) and metalness (blue). */
function paintAtlas(): [THREE.Texture, THREE.Texture] {
  const [sheet, c] = canvas(ATLAS.w, ATLAS.h);
  const [finish, f] = canvas(ATLAS.w / 4, ATLAS.h / 4);
  f.scale(0.25, 0.25);
  f.fillStyle = 'rgb(255, 102, 0)';
  f.fillRect(0, 0, ATLAS.w, ATLAS.h);
  f.fillStyle = 'rgb(0, 178, 0)';
  f.fillRect(DECK.x, DECK.y, DECK.w, DECK.h);
  drawSign(c);
  drawDeck(c);
  drawBadge(c);
  const tone = new THREE.Color();
  NAMES.forEach((name, i) => {
    const [color, rough, metal, coat] = FINISHES[name];
    const x = SWATCH.x + i * SWATCH.w;
    const ramp = c.createLinearGradient(0, SWATCH.y, 0, SWATCH.y + SWATCH.h);
    // Shade is a share of the light, so darken in linear light and let the canvas run between close stops.
    for (let k = 0; k <= 16; k++) ramp.addColorStop(k / 16, `#${tone.setHex(color).multiplyScalar(1 - k / 16).getHexString()}`);
    c.fillStyle = ramp;
    c.fillRect(x, SWATCH.y, SWATCH.w, SWATCH.h);
    f.fillStyle = `rgb(${[coat, rough, metal].map((v) => Math.round(v * 255)).join()})`;
    f.fillRect(x, SWATCH.y - 8, SWATCH.w, SWATCH.h + 16);
  });
  const surface = toTexture(finish, false, false);
  surface.generateMipmaps = false;
  surface.minFilter = THREE.LinearFilter;
  return [toTexture(sheet, true, false), surface];
}

// ---------------------------------------------------------------------------
// Parts

type Copies = 'one' | 'turn' | 'pair' | 'quad';
const turned = (g: THREE.BufferGeometry): THREE.BufferGeometry[] => [g, g.clone().rotateY(Math.PI)];
const COPIES: Record<Copies, (g: THREE.BufferGeometry) => THREE.BufferGeometry[]> = {
  one: (g) => [g],
  turn: turned,
  pair,
  quad: (g) => pair(g).flatMap(turned),
};

/** The parts of one draw. The cabin is alike turned half round and mirrored, so most are modelled once and copied. */
class Kit {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, finish: Finish, copies: Copies = 'one', shade: number | ((p: THREE.Vector3) => number) = 1): void {
    const x = SWATCH.x + (NAMES.indexOf(finish) + 0.5) * SWATCH.w;
    this.art(g, (p) => [x, SWATCH.y + SWATCH.h * (1 - clamp(typeof shade === 'number' ? shade : shade(p), 0.02, 0.98))], copies);
  }

  /** A part painted from the atlas: `at` gives the pixel for each vertex. */
  art(g: THREE.BufferGeometry, at: (p: THREE.Vector3) => readonly [number, number], copies: Copies = 'one'): void {
    const position = g.getAttribute('position');
    const uv = new Float32Array(position.count * 2);
    const p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      const [x, y] = at(p.fromBufferAttribute(position, i));
      uv.set([x / ATLAS.w, 1 - y / ATLAS.h], i * 2);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.parts.push(...COPIES[copies](g));
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false);
    if (!g) throw new Error('Kestrel cabin: parts do not merge');
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const bar = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry => block(w, h, d, x, y, z, 8, 12);
/** An upright cylinder. */
const can = (x: number, y0: number, y1: number, z: number, r: number, seg = 10): THREE.BufferGeometry =>
  cylinder(0, y1 - y0, r, seg).rotateZ(Math.PI / 2).translate(x, y0, z);

// ---------------------------------------------------------------------------
// The skin

/** Height, half width, half length. */
type Knot = readonly [number, number, number];
/** A height, fixed or following the plan. */
type Along = number | ((u: number) => number);
const value = (a: Along, u: number): number => (typeof a === 'number' ? a : a(u));

const WALL: readonly Knot[] = [[0.09, 1.22, 1.72], [0.16, 1.34, 1.83], [0.34, 1.46, 1.94], [0.56, 1.5, 2], [0.66, 1.5, 2.03], [HEAD, 1.36, 1.8]];
const ROOF: readonly Knot[] = [
  [HEAD, 1.36, 1.8], [2.37, 1.455, 1.9], [2.385, 1.465, 1.91], [2.575, 1.445, 1.885], [2.6, 1.42, 1.86],
  [2.7, 1.25, 1.66], [2.79, 0.95, 1.3], [2.845, 0.5, 0.8], [2.86, 0.02, 0.02],
];
const CEILING: readonly Knot[] = [[HEAD, 1.29, 1.73], [2.43, 1.18, 1.6], [2.47, 0.93, 1.35]];

/** Half the length of the flat side the doors run along. */
const SIDE = 1.5;
/** The door's jamb round the plan: 0.7 m from the middle. */
const JAMB = 0.7 / SIDE;
/** Where each corner starts and stops bending. */
const BENDS = [[1, 0.05, 0.1], [2, 0.1, 0.075]] as const;
/** Where a part running round a quarter of the plan has vertices. */
const STATIONS = [0, 0.25, JAMB, 0.7, 0.95, 0.98, 1, 1.03, 1.06, 1.1, 1.5, 1.9, 1.94, 1.97, 2, 2.025, 2.05, 2.075, 2.5, 3];

/** A quarter of the plan: along the side (t 0 to 1), over the cut corner (to 2) and along the end to its middle (3). */
function plan(w: number, l: number, t: number): readonly [number, number] {
  const cut = Math.min(0.42, w * 0.42);
  const corners = [[w, 0], [w, Math.min(SIDE, Math.max(l - 0.25, l * 0.6))], [w - cut, l], [0, l]];
  const on = (s: number): readonly [number, number] => {
    const i = Math.min(2, Math.floor(s));
    return [lerp(corners[i][0], corners[i + 1][0], s - i), lerp(corners[i][1], corners[i + 1][1], s - i)];
  };
  for (const [k, before, after] of BENDS) {
    if (t <= k - before || t >= k + after) continue;
    const s = t < k ? (t - k + before) / (2 * before) : 0.5 + (t - k) / (2 * after);
    const [a, b, c] = [on(k - before), on(k), on(k + after)];
    const bend = (i: 0 | 1) => (1 - s) ** 2 * a[i] + 2 * s * (1 - s) * b[i] + s * s * c[i];
    return [bend(0), bend(1)];
  }
  return on(t);
}

/** The whole way round is u = 0 to 12, from the middle of the +x side by the +z end. Quarters run there and back. */
function quarter(u: number): { q: number; t: number } {
  const n = Math.floor(u / 3);
  const q = ((n % 4) + 4) % 4;
  return { q, t: q % 2 ? 3 * n + 3 - u : u - 3 * n };
}

interface Skin {
  normal: (u: number, y: number) => THREE.Vector3;
  /** The point at u and y, `d` out from the skin. */
  at: (u: number, y: number, d?: number) => THREE.Vector3;
}

function skin(knots: readonly Knot[]): Skin {
  const on = (u: number, y: number): THREE.Vector3 => {
    let i = 1;
    while (i < knots.length - 1 && y > knots[i][0]) i++;
    const [a, b] = [knots[i - 1], knots[i]];
    const f = (y - a[0]) / (b[0] - a[0]);
    const { q, t } = quarter(u);
    const [x, z] = plan(lerp(a[1], b[1], f), lerp(a[2], b[2], f), t);
    return V(q === 0 || q === 3 ? x : -x, y, q < 2 ? z : -z);
  };
  const e = 0.003;
  const normal = (u: number, y: number) =>
    on(u, y + e).sub(on(u, y - e)).cross(on(u + e, y).sub(on(u - e, y))).normalize();
  return { normal, at: (u, y, d = 0) => (d ? on(u, y).addScaledVector(normal(u, y), d) : on(u, y)) };
}

const wall = skin(WALL);
const roof = skin(ROOF);
const ceiling = skin(CEILING);

function stations(u0: number, u1: number): number[] {
  const out = new Set([u0, u1]);
  for (let n = -1; n < 5; n++) for (const t of STATIONS) {
    const u = 3 * n + (n % 2 ? 3 - t : t);
    if (u > u0 + 1e-6 && u < u1 - 1e-6) out.add(u);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * A surface through rows of points that run the way u does. It faces out where the rows climb, and in where they descend;
 * round an opening's loop it faces out where they close in on the middle.
 */
function grid(rows: THREE.Vector3[][], wrap = false, normals?: THREE.Vector3[][]): THREE.BufferGeometry {
  const m = rows[0].length;
  const index: number[] = [];
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < (wrap ? m : m - 1); j++) {
    const [a, c] = [i * m + j, i * m + ((j + 1) % m)];
    index.push(a, a + m, c, c, a + m, c + m);
  }
  const g = new THREE.BufferGeometry().setFromPoints(rows.flat());
  g.setIndex(index);
  if (normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(normals.flat().flatMap((n) => n.toArray()), 3));
  else g.computeVertexNormals();
  return g;
}

/** The skin between two heights in `n` rows, `d` out from it, seen from outside or from within. */
function patch(s: Skin, u0: number, u1: number, lo: Along, hi: Along, { n = 1, d = 0, inside = false } = {}): THREE.BufferGeometry {
  const us = stations(u0, u1);
  const heights = Array.from({ length: n + 1 }, (_, i) => us.map((u) => lerp(value(lo, u), value(hi, u), (inside ? n - i : i) / n)));
  return grid(
    heights.map((row) => row.map((y, j) => s.at(us[j], y, d))),
    false,
    heights.map((row) => row.map((y, j) => s.normal(us[j], y).multiplyScalar(inside ? -1 : 1))),
  );
}

/** A moulding along the skin: its section as heights over `base` and depths. */
function strip(s: Skin, u0: number, u1: number, section: ReadonlyArray<readonly [number, number]>, base: Along = 0): THREE.BufferGeometry {
  const us = stations(u0, u1);
  return grid(section.map(([y, d]) => us.map((u) => s.at(u, value(base, u) + y, d))));
}

/** The upright edge of a panel at u, between two depths. */
function edge(u: number, y0: number, y1: number, d0: number, d1: number, toward: number): THREE.BufferGeometry {
  const heights = Array.from({ length: 11 }, (_, i) => lerp(y0, y1, i / 10));
  return gridSurface([d0, d1].map((d) => heights.map((y) => wall.at(u, y, d))), V(0, 0, toward));
}

// ---------------------------------------------------------------------------
// Livery and windows

const knotted = (points: ReadonlyArray<readonly [number, number]>) => (u: number): number => {
  const { t } = quarter(u);
  let i = 1;
  while (i < points.length - 1 && t > points[i][0]) i++;
  const [a, b] = [points[i - 1], points[i]];
  return lerp(a[1], b[1], clamp((t - a[0]) / (b[0] - a[0]), 0, 1));
};

/** The windows' foot: at 0.94 m along the sides, falling over the corners to 0.66 at the ends. */
const sill = knotted([[1.1, 0.94], [1.9, 0.66]]);
/** The cream flash: slim over the doors, flaring to a wing at the corners, then a chevron down the nose. */
const flashFoot = knotted([[0, 0.46], [1, 0.46], [2, 0.5], [3, 0.4]]);
const flashTop = knotted([[0, 0.58], [JAMB, 0.6], [1, 0.8], [2, 0.62], [3, 0.5]]);

function livery(kit: Kit, u0: number, u1: number, foot: number, d: number, copies: Copies): void {
  const under = (gap: number) => (u: number) => flashFoot(u) - gap;
  const bands: ReadonlyArray<readonly [Along, Along, Finish, number]> = [
    [foot, under(0.055), 'orange', 3],
    [under(0.055), under(0.025), 'navy', 1],
    [under(0.025), flashFoot, 'orange', 1],
    [flashFoot, flashTop, 'cream', 3],
    [flashTop, sill, 'orange', 2],
  ];
  for (const [lo, hi, finish, n] of bands) kit.add(patch(wall, u0, u1, lo, hi, { n, d }), finish, copies, (p) => 0.7 + p.y * 0.6);
  kit.add(strip(wall, u0, u1, [[-0.014, d], [-0.01, d + 0.011], [0.006, d + 0.011], [0.012, d]], sill), 'chrome', copies);
}

interface Opening { u0: number; u1: number; hi: number; margin: number; radius: number }
/** Each corner of an opening in turn: which edges it is by, and the directions its arc starts and ends in. */
const CORNERS = [[1, 0, 0, -1, 1, 0], [1, 1, 1, 0, 0, 1], [0, 1, 0, 1, -1, 0], [0, 0, -1, 0, 0, -1]] as const;
const ARC = 4;

interface Kits { hull: Kit; lining: Kit; glass: Kit }

/** A round-cornered window over the sill: its black surround, chrome bead, rubber gasket, pane, reveal and inner surround. */
function glaze(k: Kits, o: Opening, outer: number, inner: number, copies: Copies): void {
  const mid = (o.u0 + o.u1) / 2;
  const h = o.hi - sill(mid);
  const w = wall.at(o.u0, o.hi - h / 2).distanceTo(wall.at(o.u1, o.hi - h / 2));
  const place = (a: number, b: number, d: number) => {
    const u = lerp(o.u0, o.u1, a / w);
    return wall.at(u, lerp(sill(u), o.hi, b / h), d);
  };
  const reach = o.margin + o.radius;
  /** Round the opening grown by `grow`, or round the whole panel it is cut in. */
  const loop = (grow: number | 'panel', d: number) => CORNERS.flatMap(([right, top, ax, ay, bx, by]) =>
    Array.from({ length: ARC + 1 }, (_, i) => {
      const f = i / ARC;
      const [p, q] = grow === 'panel'
        ? [Math.min(1, 2 - 2 * f) * reach, Math.min(1, 2 * f) * reach]
        : [Math.cos(f * Math.PI / 2) * (o.radius + grow), Math.sin(f * Math.PI / 2) * (o.radius + grow)];
      return place((right ? w - reach : reach) + ax * p + bx * q, (top ? h - reach : reach) + ay * p + by * q, d);
    }));
  const ring = (section: ReadonlyArray<readonly [number | 'panel', number]>) => grid(section.map(([grow, d]) => loop(grow, d)), true);

  k.hull.add(ring([['panel', outer], [0, outer]]), 'black', copies);
  k.hull.add(ring([[0.041, outer], [0.038, outer + 0.01], [0.032, outer + 0.011], [0.029, outer]]), 'chrome', copies);
  k.hull.add(ring([[0.03, outer], [0.026, outer + 0.013], [0.004, outer + 0.015], [-0.01, outer + 0.004], [-0.01, outer - 0.024]]), 'rubber', copies);
  const rim = loop(-0.006, outer - 0.022);
  const centre = place(w / 2, h / 2, outer - 0.022);
  k.glass.add(grid([rim, rim.map(() => centre)], true), 'lens', copies);
  k.lining.add(ring([[-0.01, outer - 0.02], [-0.01, inner - 0.01], [0.02, inner - 0.01], [0.026, inner]]), 'charcoal', copies, 0.8);
  k.lining.add(ring([[0, inner], ['panel', inner]]), 'lining', copies, 0.72);
}

// ---------------------------------------------------------------------------
// Body

const SIGN_U = 0.92;

function buildShell(k: Kits, lamps: Kit): void {
  const { hull, lining } = k;
  livery(hull, JAMB, 3, FLOOR, 0, 'quad');
  hull.add(patch(wall, 0, 3, WALL[0][0], FLOOR, { n: 2 }), 'navy', 'quad', 0.8);
  hull.add(strip(wall, JAMB, 3, [[0.262, 0], [0.27, 0.02], [0.314, 0.022], [0.325, 0]]), 'rubber', 'quad');

  glaze(k, { u0: JAMB, u1: 0.95, hi: HEAD, margin: 0.06, radius: 0.09 }, 0, LINING, 'quad');
  glaze(k, { u0: 1.1, u1: 1.9, hi: HEAD, margin: 0.045, radius: 0.09 }, 0, LINING, 'quad');
  glaze(k, { u0: 2.075, u1: 3.925, hi: HEAD, margin: 0.045, radius: 0.13 }, 0, LINING, 'turn');
  for (const [a, b] of [[0.95, 1.1], [1.9, 2.075]]) {
    hull.add(patch(wall, a, b, sill, HEAD), 'black', 'quad');
    lining.add(patch(wall, a, b, sill, HEAD, { d: LINING, inside: true }), 'lining', 'quad', 0.72);
  }
  hull.add(edge(JAMB, FLOOR, HEAD, 0, LINING, -1), 'rubber', 'quad');
  hull.add(bar(0.17, 0.022, 1.36, 1.365, 0.214, 0), 'steel', 'pair');

  // The roof: a brim that throws rain clear of the doors, the name board on its face, and a crown over it.
  const step = (a: number, b: number, from: number, to: number) => strip(roof, from, to, [[a, 0], [b, 0]]);
  hull.add(step(HEAD, 2.37, 0, 3), 'charcoal', 'quad', 0.7);
  hull.add(step(2.37, 2.385, 0, 3), 'chrome', 'quad');
  hull.add(step(2.385, 2.575, SIGN_U, 3), 'navy', 'quad');
  hull.add(step(2.575, 2.6, 0, 3), 'orange', 'quad');
  lamps.art(step(2.385, 2.575, -SIGN_U, SIGN_U), (p) => [
    SIGN.x + SIGN.w * (0.5 - p.z / (2 * SIGN_U * SIDE)), SIGN.y + SIGN.h * (2.575 - p.y) / 0.19,
  ], 'turn');
  const crown = ROOF.slice(4).map(([y]) => [y, 0] as const);
  hull.add(strip(roof, 0, 2.5, crown), 'cream', 'quad');
  hull.add(strip(roof, 2.5, 3, crown), 'orange', 'quad');

  // The enamel badge leans with the side it is set in, clear of an opened door.
  const lean = Math.atan2(1.5 - 1.36, HEAD - 0.66);
  const at = wall.at(1.06 / SIDE, 0.74);
  const set = (g: THREE.BufferGeometry) => g.rotateZ(lean).translate(at.x, at.y, at.z);
  hull.add(set(cylinder(-0.03, 0.02, 0.17, 32, 0.155)), 'chrome', 'quad');
  hull.art(set(new THREE.CircleGeometry(0.157, 32).rotateY(Math.PI / 2).translate(0.017, 0, 0)), (p) => [
    BADGE.x + BADGE.w * (0.5 - (p.z - at.z) / 0.33), BADGE.y + BADGE.h * (0.5 - (p.y - at.y) / 0.33),
  ], 'quad');

  const nose = (g: THREE.BufferGeometry) => g.rotateY(-Math.PI / 2).translate(0.72, 0.47, 0);
  hull.add(nose(cylinder(1.92, 2.044, 0.095, 20, 0.07)), 'chrome', 'quad');
  lamps.add(nose(cylinder(1.92, 2.032, 0.072, 14)), 'lens', 'quad');
  lamps.add(bar(0.2, 0.035, 0.03, 0.74, 2.48, 1.897), 'amber', 'quad');

  // Underneath: the pan, two landing skids and the frame between them.
  const us = stations(0, 3);
  hull.add(grid([us.map(() => V(0, 0.075, 0)), us.map((u) => wall.at(u, WALL[0][0]))]), 'charcoal', 'quad', 0.6);
  hull.add(bar(0.13, 0.06, 2.7, 0.72, 0.065, 0), 'rubber', 'pair');
  for (const z of [0.42, 1.12]) hull.add(bar(1.5, 0.035, 0.1, 0, 0.068, z), 'steel', 'turn', 0.7);
  hull.add(bar(0.56, 0.035, 0.5, 0, 0.062, 0), 'orange', 'one', 0.8);
}

function buildInterior(lining: Kit, lamps: Kit): void {
  const all = stations(0, 12);
  lining.art(grid([all.map((u) => wall.at(u, FLOOR)), all.map(() => V(0, FLOOR, 0))]), (p) => [
    DECK.x + DECK.w * (0.5 + p.z / 4.2), DECK.y + DECK.h * (0.5 + p.x / 2.9),
  ]);
  lining.add(patch(wall, JAMB, 3, FLOOR, 0.33, { d: LINING, inside: true }), 'charcoal', 'quad', 0.6);
  lining.add(patch(wall, JAMB, 3, 0.33, sill, { n: 3, d: LINING, inside: true }), 'lining', 'quad', (p) => 0.4 + p.y * 0.38);

  // The ceiling, coved into the walls, with a slatted teak spine between two long lamps.
  const us = stations(0, 3);
  const cove = [2.47, 2.43, HEAD].map((y) => us.map((u) => ceiling.at(u, y)));
  lining.add(grid([us.map(() => V(0, 2.47, 0)), ...cove]), 'ceiling', 'quad', 0.78);
  lining.add(grid([us.map((u) => ceiling.at(u, HEAD)), us.map((u) => wall.at(u, HEAD))]), 'charcoal', 'quad', 0.7);
  for (let i = -2; i <= 2; i++) lining.add(bar(0.09, 0.02, 2.5, i * 0.125, 2.463, 0), 'teak', 'one', 0.85);
  lining.add(bar(0.17, 0.024, 2.5, 0.52, 2.464, 0), 'steel', 'pair', 0.9);
  lamps.add(bar(0.11, 0.03, 2.42, 0.52, 2.457, 0), 'lens', 'pair');

  // Rails: one to lean on at either end, one overhead along each side, and a pole by every jamb.
  const hoop = [[-0.72, 0.55, 1.95], [-0.72, 0.6, 1.86], [-0.72, 0.87, 1.83], [-0.62, 0.97, 1.83], [0, 0.97, 1.83], [0.62, 0.97, 1.83], [0.72, 0.87, 1.83], [0.72, 0.6, 1.86], [0.72, 0.55, 1.95]];
  lining.add(sweep(hoop.map(([x, y, z]) => V(x, y, z)), 0.018, 8, { segments: 30 }), 'chrome', 'turn');
  lining.add(rod(V(0.9, 2.22, -1.2), V(0.9, 2.22, 1.2), 0.016, 10), 'chrome', 'pair');
  lining.add(rod(V(0.9, 2.22, 1.05), V(0.9, 2.475, 1.05), 0.012), 'chrome', 'quad');
  lining.add(rod(V(1.17, FLOOR, 0.77), V(1.17, 2.45, 0.77), 0.017, 10), 'chrome', 'quad');
  lining.add(can(1.17, FLOOR, 0.25, 0.77, 0.036), 'steel', 'quad');

  // A slatted bench in each quarter beside the doors, off the wall so that the floor runs on under it.
  for (let i = 0; i < 5; i++) lining.add(bar(0.083, 0.028, 0.64, 0.88 + i * 0.102, 0.645, 1.13), 'teak', 'quad', 0.92);
  lining.add(rod(V(0.815, 0.643, 0.81), V(0.815, 0.643, 1.45), 0.016), 'chrome', 'quad');
  for (const z of [0.88, 1.38]) {
    lining.add(bar(0.56, 0.034, 0.035, 1.1, 0.614, z), 'steel', 'quad', 0.8);
    lining.add(rod(V(0.95, 0.6, z), V(1.38, 0.4, z), 0.014), 'steel', 'quad', 0.7);
  }
  for (const z of [0.97, 1.29]) lining.add(bar(0.055, 0.21, 0.3, 1.392, 0.79, z), 'cushion', 'quad', 0.9);
  lining.add(can(1.24, 0.24, 0.52, 1.12, 0.055), 'red', 'turn', 0.8);
  lining.add(can(1.24, 0.52, 0.57, 1.12, 0.024, 10), 'charcoal', 'turn');
}

/** The two leaves that open towards +z, one on each side. The other two are the same turned half round. */
function buildLeaves(k: Kits): void {
  const { hull, lining } = k;
  const { inner, outer, foot, top } = LEAF;
  const [seal, back] = [0.018 / SIDE, 0.74 / SIDE];
  livery(hull, seal, back, foot, outer, 'pair');
  glaze(k, { u0: seal, u1: back, hi: top, margin: 0.085, radius: 0.08 }, outer, inner, 'pair');
  lining.add(patch(wall, seal, back, foot, sill, { n: 4, d: inner, inside: true }), 'lining', 'pair', (p) => 0.4 + p.y * 0.38);
  hull.add(strip(wall, seal, back, [[foot, inner], [foot, outer]]), 'rubber', 'pair');
  hull.add(edge(back, foot, top, inner, outer, 1), 'black', 'pair');
  // The soft leading edges, which meet in a black seam.
  hull.add(patch(wall, 0, seal, foot - 0.005, top, { n: 10, d: outer + 0.005 }), 'rubber', 'pair');
  hull.add(patch(wall, 0, seal, foot - 0.005, top, { n: 10, d: inner - 0.003, inside: true }), 'rubber', 'pair');
  hull.add(edge(0, foot - 0.005, top, inner - 0.003, outer + 0.005, -1), 'rubber', 'pair');
  const handle = 0.04 / SIDE;
  hull.add(rod(wall.at(handle, 1.02, 0.08), wall.at(handle, 1.5, 0.08), 0.008), 'chrome', 'pair');
  for (const y of [1.05, 1.47]) hull.add(rod(wall.at(handle, y, 0.058), wall.at(handle, y, 0.08), 0.006, 6), 'chrome', 'pair');
}

// ---------------------------------------------------------------------------
// Roof gear, hanger and bogie

/** The hanger: height, middle, half thickness (x) and half depth (z). It leans out to pass the cable on its +x side. */
const ARM = [
  [2.9, 0, 0.17, 0.42], [3.12, 0, 0.125, 0.31], [4.2, 0, 0.1, 0.24], [5.4, 0.02, 0.082, 0.195],
  [6, 0.13, 0.076, 0.175], [6.45, 0.27, 0.07, 0.16], [6.8, 0.33, 0.065, 0.15], [CABLE, 0.34, 0.06, 0.15],
] as const;

function arm(y: number): { x: number; depth: number } {
  let i = 1;
  while (i < ARM.length - 1 && y > ARM[i][0]) i++;
  const [a, b] = [ARM[i - 1], ARM[i]];
  const f = (y - a[0]) / (b[0] - a[0]);
  return { x: lerp(a[1], b[1], f), depth: lerp(a[3], b[3], f) };
}

function buildHanger(hull: Kit, lamps: Kit): void {
  hull.add(bar(0.86, 0.06, 1.12, 0, 2.855, 0), 'navy');
  hull.add(bar(0.5, 0.05, 0.98, 0, 2.905, 0), 'steel');
  for (const z of [0.1, 0.27, 0.44]) hull.add(can(0.215, 2.92, 2.95, z, 0.02, 6), 'chrome', 'quad');
  // Lofted along z, then stood up.
  hull.add(loft(ARM.map(([y, x, w, d]) => ({ z: y, y: 0, x, w, up: d, down: d, n: 7 })), 20).rotateX(-Math.PI / 2), 'steel');
  hull.add(bar(0.25, 0.09, 0.56, 0, 3.75, 0), 'orange');
  hull.add(rod(V(0.62, 2.82, 0.72), V(0.08, 3.75, 0.2), 0.03, 10), 'steel', 'quad');
  hull.add(can(0.62, 2.78, 2.85, 0.72, 0.065), 'charcoal', 'quad');
  for (let i = 0; i < 6; i++) {
    const y = 4 + i * 0.34;
    const { x, depth } = arm(y);
    hull.add(rod(V(x - 0.15, y, depth + 0.1), V(x + 0.15, y, depth + 0.1), 0.012, 6), 'chrome');
    for (const s of [-0.07, 0.07]) hull.add(rod(V(x + s, y, depth - 0.03), V(x + s, y, depth + 0.1), 0.01, 6), 'steel');
  }
  const conduit = [2.96, 3.4, 4.2, 5.2, 5.9, 6.4, 6.75].map((y) => V(arm(y).x, y, -arm(y).depth - 0.012));
  hull.add(sweep(conduit, 0.015, 6, { segments: 18 }), 'rubber');

  // The bearing the bogie's trunnion turns in, on the axis across the cable.
  hull.add(cylinder(0.25, 0.44, 0.19, 28).translate(0, CABLE, 0), 'charcoal');
  hull.add(cylinder(0.44, 0.465, 0.105, 20).translate(0, CABLE, 0), 'chrome');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    hull.add(cylinder(0.43, 0.454, 0.018, 6).translate(0, CABLE + Math.cos(a) * 0.148, Math.sin(a) * 0.148), 'steel');
  }

  // Air handlers, grab rails, the whip and loop aerials, and the beacon.
  hull.add(bar(0.74, 0.1, 0.46, 0, 2.85, 1.02), 'cream', 'turn');
  for (let i = 0; i < 5; i++) hull.add(bar(0.58, 0.014, 0.03, 0, 2.901, 0.88 + i * 0.07), 'charcoal', 'turn');
  const grab = [[1.02, 2.74, 0.56], [1.02, 2.84, 0.5], [1.02, 2.85, 0.3], [1.02, 2.85, -0.3], [1.02, 2.84, -0.5], [1.02, 2.74, -0.56]];
  hull.add(sweep(grab.map(([x, y, z]) => V(x, y, z)), 0.013, 6, { segments: 20 }), 'chrome', 'pair');
  hull.add(can(-0.78, 2.77, 2.88, -0.98, 0.042), 'charcoal');
  hull.add(sweep([V(-0.78, 2.87, -0.98), V(-0.8, 3.3, -1.01), V(-0.86, 3.72, -1.09)], (t) => 0.011 - t * 0.007, 6), 'chrome');
  hull.add(can(0.78, 2.77, 2.86, 0.98, 0.032), 'charcoal');
  hull.add(new THREE.TorusGeometry(0.11, 0.01, 6, 24).translate(0.78, 2.965, 0.98), 'chrome');
  hull.add(can(0.78, 2.77, 2.82, -0.98, 0.06), 'charcoal');
  lamps.add(can(0.78, 2.82, 2.89, -0.98, 0.045), 'amber');
}

/** About the pivot, the cable running through it along z: four grooved rollers on top of the cable and the grip beneath. */
function buildBogie(): Kit {
  const kit = new Kit();
  const roller = [
    [[-0.06, 0], [-0.06, 0.172]],
    [[-0.06, 0.172], [-0.046, 0.185], [-0.022, 0.152], [0.022, 0.152], [0.046, 0.185], [0.06, 0.172]],
    [[0.06, 0.172], [0.06, 0]],
  ] as const;
  for (const z of [0.21, 0.63]) {
    kit.add(lathe(roller, 22).translate(0, 0.185, z), 'steel', 'turn');
    kit.add(cylinder(0.145, 0.18, 0.045, 8).translate(0, 0.185, z), 'chrome', 'quad');
  }
  const cheek = [[-0.82, 0.06, 0.06], [-0.5, 0.15, 0.11], [0, 0.17, 0.24], [0.5, 0.15, 0.11], [0.82, 0.06, 0.06]];
  kit.add(loft(cheek.map(([z, up, down]) => ({ z, y: 0.165, x: 0.135, w: 0.018, up, down, n: 6 })), 16), 'orange', 'pair');
  for (const z of [-0.42, 0, 0.42]) kit.add(bar(0.29, 0.05, 0.09, 0, 0.332, z), 'navy');
  kit.add(bar(0.24, 0.08, 0.05, 0, 0.165, 0.84), 'rubber', 'turn');
  kit.add(bar(0.05, 0.12, 0.3, 0.078, -0.02, 0), 'steel', 'pair');
  kit.add(bar(0.26, 0.035, 0.26, 0, -0.096, 0), 'charcoal');
  for (const z of [0.08, -0.08]) kit.add(can(0.078, -0.135, -0.11, z, 0.018, 6), 'chrome', 'pair');
  kit.add(cylinder(0.12, 0.17, 0.15, 24), 'charcoal');
  kit.add(cylinder(0.16, 0.26, 0.085, 20), 'chrome');
  return kit;
}

// ---------------------------------------------------------------------------
// Assembly

const kits = (): Kits => ({ hull: new Kit(), lining: new Kit(), glass: new Kit() });

export function kestrelCabins() {
  const [body, leaves, lamps] = [kits(), kits(), new Kit()];
  buildShell(body, lamps);
  buildInterior(body.lining, lamps);
  buildHanger(body.hull, lamps);
  buildLeaves(leaves);

  const [map, surface] = paintAtlas();
  const paint = new THREE.MeshPhysicalMaterial({
    name: 'kestrel-paint', map, roughnessMap: surface, metalnessMap: surface, clearcoatMap: surface,
    roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.06,
  });
  // No light is cast, so after dark the lining gives back its own colours, as if the lamps lit it.
  const lit = paint.clone();
  lit.name = 'kestrel-lining';
  lit.emissive.setHex(0xffc98c);
  lit.emissiveMap = map;
  const lamp = lit.clone();
  lamp.name = 'kestrel-lamps';
  lamp.emissive.setHex(0xffe2b8);
  const pane = new THREE.MeshStandardMaterial({
    name: 'kestrel-glass', color: 0x8fa9a6, roughness: 0.04, transparent: true, opacity: 0.15, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true,
  });
  // The leaves' own copies: a material shared by plain and instanced meshes changes program at every draw.
  const leafPaint = paint.clone();
  const leafLit = lit.clone();
  const leafPane = pane.clone();

  const group = new THREE.Group();
  group.name = 'kestrel-cabin';
  const bogie = new THREE.Group();
  bogie.name = 'kestrel-bogie';
  bogie.position.y = CABLE;
  group.add(bogie);
  const show = <T extends THREE.Mesh>(mesh: T, parent: THREE.Group, name: string, cast: boolean, receive = true): T => {
    mesh.name = `kestrel-${name}`;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    parent.add(mesh);
    return mesh;
  };
  show(new THREE.Mesh(body.hull.build(), paint), group, 'hull', true);
  show(new THREE.Mesh(body.lining.build(), lit), group, 'interior', false);
  show(new THREE.Mesh(lamps.build(), lamp), group, 'lights', false);
  show(new THREE.Mesh(body.glass.build(), pane), group, 'windows', false, false);
  show(new THREE.Mesh(buildBogie().build(), paint), bogie, 'carriage', true);
  const sliding = [
    show(new THREE.InstancedMesh(leaves.hull.build(), leafPaint, 2), group, 'doors', true),
    show(new THREE.InstancedMesh(leaves.lining.build(), leafLit, 2), group, 'door-linings', false),
    show(new THREE.InstancedMesh(leaves.glass.build(), leafPane, 2), group, 'door-windows', false, false),
  ];

  // Same geometry, materials, sign sheet and lights, one transform at each end of the haul rope.
  const down = group.clone();
  const downBogie = down.getObjectByName('kestrel-bogie')!;
  down.traverse(o => { if (o instanceof THREE.InstancedMesh) sliding.push(o); });
  const slide = new THREE.Matrix4();
  const across = new THREE.Matrix4();
  let opening = -1;
  const doors = (open: number): void => {
    if (opening === open) return;
    opening = open;
    slide.makeTranslation(0, 0, clamp(open, 0, 1) * LEAF.travel);
    across.makeRotationY(Math.PI).multiply(slide);
    for (const mesh of sliding) {
      mesh.setMatrixAt(0, slide);
      mesh.setMatrixAt(1, across);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };
  const night = (amount: number): void => {
    const a = clamp(amount, 0, 1);
    lit.emissiveIntensity = leafLit.emissiveIntensity = 0.42 * a;
    lamp.emissiveIntensity = 0.08 + 1.9 * a;
  };
  doors(0);
  night(0);

  return { up: group, bogie, down, downBogie, doors, night, map, surface };
}
