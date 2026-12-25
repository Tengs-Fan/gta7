// The Raven Head pavilion: two cedar sails on four clustered columns, the western one sweeping up over the eastern to a
// prow above the sea, with a slot of sky between them and a raven for a weathervane. Laminated ribs follow the sails'
// curves, held up by three curved fingers from each column. Everything but the columns stays over 4 m from the ground.
// Drawn in five batches: the frame and its laths (one cedar), the shake roof, the fittings, and the light on the ground.
// The lamps are baked: each cedar vertex carries in uv1 how much of their light it takes, which the glow sheet turns into
// lit boards after dark (CityMaterials.facadeWalls), so the pavilion needs no light and no shader of its own.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import { GeoBuilder, type RGB } from '../geo';
import { block, strut, texel } from '../setPieceModels';
import { canvas, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { Atlas, boxC, face, tri, type V } from './parts';

/** Where the columns stand from the centre, and half the footprint of one (m). */
const COLUMN = { x: 8, z: 5, half: 0.36 } as const;
/** Metres to a repeat of the timber sheets, whose 16 boards are 15 cm wide; laminations are packed closer. */
const TILE = 2.4;
const LAMINATED = 0.75;
/** The roof's thickness between its shakes and its soffit. */
const SKIN = 0.2;
/** Steps along a sail's slope and across it, and where its ribs stand across it. */
const RISE = 16;
const SPAN = 12;
const RIBS = [-0.985, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 0.985] as const;
/** The tie beams' underside and top; the name stands on them. */
const TIE = [4.42, 4.7] as const;

const SOFFIT: RGB = [1.05, 1, 0.94];
const RIB: RGB = [0.76, 0.6, 0.46];
const LATH: RGB = [0.88, 0.74, 0.6];
const POST: RGB = [0.82, 0.67, 0.53];
const BATTEN: RGB = [0.72, 0.7, 0.67];
const STEEL: RGB = [0.055, 0.06, 0.062];
const BRASS: RGB = [0.5, 0.3, 0.1];
/** What a painted sheet alone colours. */
const WHITE: RGB = [1, 1, 1];

/**
 * A sail: from its eave out on `side` (t = 0) up to its ridge near the middle (t = 1), and from its north edge (s = -1) to
 * its south (s = 1). It hangs flat at the eave and steepens to the ridge, and flares to north and south as it climbs.
 */
interface Sail { readonly side: -1 | 1; readonly ridge: (s: number) => number; readonly high: (s: number) => number; readonly flare: number }
const WEST: Sail = { side: -1, ridge: (s) => 1.4 - 0.7 * s, high: (s) => 11.2 - s + 0.3 * s * s, flare: 1.3 };
const EAST: Sail = { side: 1, ridge: (s) => 0.2 - 0.7 * s, high: (s) => 8 + 0.2 * s + 0.2 * s * s, flare: 0.7 };

const eave = (sail: Sail, s: number): number => sail.side * (11.6 - 0.9 * s * s);

/** A point of the sail's upper face, `drop` m below it. */
function on(sail: Sail, t: number, s: number, drop = 0): V {
  const [x, y] = [eave(sail, s), 5.15 + 0.75 * s * s];
  return [x + (sail.ridge(s) - x) * t, y + (sail.high(s) - y) * t * t - drop, s * (6.9 + sail.flare * t * t)];
}

/** How deep a rib is along its sail: deepest over the columns, slender at the eave and the ridge. */
const ribDepth = (t: number): number => 0.2 + 0.26 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.12));

/** How far below the sail's upper face its ribs reach. */
const ribFoot = (t: number): number => SKIN + ribDepth(t);

/** The underside of the sail's ribs over the girder's line at z. */
function girderTop(sail: Sail, z: number): number {
  let [t, s] = [0.27, z / 7];
  for (let i = 0; i < 5; i++) {
    s = z / (6.9 + sail.flare * t * t);
    const x = eave(sail, s);
    t = (sail.side * COLUMN.x - x) / (sail.ridge(s) - x);
  }
  return on(sail, t, s)[1] - ribFoot(t) + 0.03;
}

const vec = (v: THREE.Vector3, k = 1): V => [v.x * k, v.y * k, v.z * k];
const steps = (n: number, a = 0, b = 1): number[] => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** A smooth sheet through rows of points, facing `toward`: the grain runs along the rows, `across` m to a repeat over them. */
function sheet(rows: ReadonlyArray<readonly V[]>, toward: V, color: RGB, across = TILE): THREE.BufferGeometry {
  const n = rows[0]!.length;
  const [pos, uv, col, idx]: number[][] = [[], [], [], []];
  const gap = (a: V, b: V) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const [a, b, c] = [rows[0]![0]!, rows[0]![1]!, rows[1]![0]!];
  // Each member starts at boards of its own, so that no two neighbours show the same grain.
  let v = across === TILE ? 0 : (Math.floor(Math.abs(a[0] * 7 + a[2] * 5)) % 16) / 16;
  rows.forEach((row, j) => {
    if (j > 0) v += gap(rows[j - 1]![n >> 1]!, row[n >> 1]!) / across;
    let u = a[0] * 0.31 + a[2] * 0.17;
    row.forEach((p, i) => {
      if (i > 0) u += gap(row[i - 1]!, p) / TILE;
      pos!.push(...p);
      uv!.push(u, v);
      col!.push(...color);
    });
  });
  const normal = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
  const front = normal.dot(new THREE.Vector3(...toward)) >= 0;
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < n; i++) {
    const [p, q, r, s] = [j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i];
    if (front) idx!.push(p, q, r, p, r, s);
    else idx!.push(p, r, q, p, s, r);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos!, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv!, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col!, 3));
  g.setIndex(idx!);
  g.computeVertexNormals();
  return g;
}

/** A laminated beam whose upper edge follows `path`, `depth` deep along it (0 to 1), without the face that is `hidden`. */
function beam(path: readonly V[], w: number, depth: (k: number) => number, color: RGB, hidden: 'top' | 'bottom' | '' = ''): THREE.BufferGeometry[] {
  const pts = path.map((p) => new THREE.Vector3(...p));
  const last = pts.length - 1;
  const run = pts[last]!.clone().sub(pts[0]!).normalize();
  const side = new THREE.Vector3().crossVectors(run, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(w / 2);
  const edges: [V[], V[], V[], V[]] = [[], [], [], []];
  pts.forEach((p, k) => {
    const down = pts[Math.min(k + 1, last)]!.clone().sub(pts[Math.max(k - 1, 0)]!).cross(side).normalize();
    down.multiplyScalar(down.y > 0 ? -depth(k / last) : depth(k / last));
    const [l, r] = [p.clone().sub(side), p.clone().add(side)];
    [l, r, r.clone().add(down), l.clone().add(down)].forEach((q, i) => edges[i]!.push(vec(q)));
  });
  const [tl, tr, br, bl] = edges;
  const out = [sheet([tr, br], vec(side), color, LAMINATED), sheet([tl, bl], vec(side, -1), color, LAMINATED)];
  if (hidden !== 'top') out.push(sheet([tl, tr], [0, 1, 0], color, LAMINATED));
  if (hidden !== 'bottom') out.push(sheet([bl, br], [0, -1, 0], color, LAMINATED));
  for (const [k, d] of [[0, -1], [last, 1]] as const) out.push(sheet([[tl[k]!, tr[k]!], [bl[k]!, br[k]!]], vec(run, d), color, LAMINATED));
  return out;
}

/** A square post, its grain upright. */
function post(x: number, z: number, w: number, top: number, color: RGB): THREE.BufferGeometry[] {
  const h = w / 2;
  const edge = (dx: number, dz: number) => steps(3, 0, top).map((y): V => [x + dx * h, y, z + dz * h]);
  return ([[0, 1], [0, -1], [1, 0], [-1, 0]] as const).map(([dx, dz]) => sheet([edge(dx - dz, dz + dx), edge(dx + dz, dz - dx)], [dx, 0, dz], color, LAMINATED));
}

const COLUMNS = [WEST, EAST].flatMap((sail) => [-1, 1].map((end) => ({ sail, end, x: sail.side * COLUMN.x, z: end * COLUMN.z })));

/** What carries the roof, and the soffit: all that should cast a shadow. */
function frame(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const sail of [WEST, EAST]) {
    out.push(sheet(steps(RISE).map((t) => steps(SPAN, -1, 1).map((s) => on(sail, t, s, SKIN))), [0, -1, 0], SOFFIT));
    // The roof's edges: eave and ridge, then its north and south ends.
    for (const [t, d] of [[0, sail.side], [1, -sail.side]] as const) out.push(sheet([0, SKIN].map((drop) => steps(SPAN, -1, 1).map((s) => on(sail, t, s, drop))), [d, 0, 0], RIB, LAMINATED));
    for (const s of [-1, 1]) out.push(sheet([0, SKIN].map((drop) => steps(RISE).map((t) => on(sail, t, s, drop))), [0, 0, s], RIB, LAMINATED));
    for (const s of RIBS) out.push(...beam(steps(12).map((t) => on(sail, t, s, SKIN)), 0.16, ribDepth, RIB, 'top'));
    out.push(...beam(steps(10, -6.9, 6.9).map((z): V => [sail.side * COLUMN.x, girderTop(sail, z), z]), 0.3, () => 0.42, RIB));
  }
  for (const { sail, end, x, z } of COLUMNS) {
    // Four posts to a column. They run on down inside the stone, whose shadow is theirs.
    for (const dx of [-0.18, 0.18]) for (const dz of [-0.18, 0.18]) out.push(...post(x + dx, z + dz, 0.25, girderTop(sail, z) - 0.27, POST));
    for (const [t, s] of [[0.6, 0.25], [0.68, 0.5], [0.6, 0.75]] as const) {
      const [a, b] = [[x - sail.side * 0.2, 4.52, z] as const, on(sail, t, end * s, ribFoot(t) - 0.06)];
      out.push(...beam(steps(5).map((k): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k ** 1.3, a[2] + (b[2] - a[2]) * k]), 0.18, (k) => 0.26 - 0.1 * k, RIB));
    }
  }
  for (const z of [-COLUMN.z, COLUMN.z]) out.push(...beam([[-7.75, TIE[1], z], [7.75, TIE[1], z]], 0.2, () => TIE[1] - TIE[0], RIB));
  return out;
}

/** The laths across the soffit, too fine to cast. */
function laths(): THREE.BufferGeometry[] {
  return ([[WEST, 18], [EAST, 15]] as const).flatMap(([sail, n]) => Array.from({ length: n }, (_, j) => beam(steps(6, -0.97, 0.97).map((s) => on(sail, (j + 0.5) / n, s, SKIN)), 0.06, () => 0.05, LATH, 'top')).flat());
}

/** The shakes, and over them the battens that run up each sail like a real one's. */
function shakes(): THREE.BufferGeometry[] {
  return [WEST, EAST].flatMap((sail) => [
    sheet(steps(RISE).map((t) => steps(SPAN, -1, 1).map((s) => on(sail, t, s))), [0, 1, 0], WHITE),
    ...RIBS.flatMap((s) => beam(steps(12).map((t) => on(sail, t, s, -0.07)), 0.08, () => 0.1, BATTEN, 'bottom')),
  ]);
}

/** The lamps, as x, y, z and power: an uplight on each column, the light in its joints, and the line along the slot. */
const LAMPS: ReadonlyArray<readonly [number, number, number, number]> = [
  ...COLUMNS.flatMap(({ sail, x, z }) => [[x - sail.side * 0.7, 4.3, z, 6], [x, 1.6, z, 1.4], [x, 3.4, z, 1.4]] as const),
  ...[-0.8, -0.4, 0, 0.4, 0.8].map((s) => {
    const [x, y, z] = on(EAST, 1, s, -0.3);
    return [x, y, z, 3] as const;
  }),
];

/** Writes the lamps' light on each vertex to uv1, as the glow sheet reads it: brightness along u, the boards over v. */
function bake(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const [p, n, c, uv] = ['position', 'normal', 'color', 'uv'].map((name) => geo.getAttribute(name));
  const out = new Float32Array(p!.count * 2);
  for (let i = 0; i < p!.count; i++) {
    let light = 0;
    for (const [x, y, z, power] of LAMPS) {
      const [dx, dy, dz] = [x - p!.getX(i), y - p!.getY(i), z - p!.getZ(i)];
      const d2 = dx * dx + dy * dy + dz * dz;
      const facing = (n!.getX(i) * dx + n!.getY(i) * dy + n!.getZ(i) * dz) / Math.sqrt(d2 + 1e-6);
      // Lamps have a size: softened, so that none burns a hole in the timber next to it.
      if (facing > 0) light += (power * facing) / (d2 + 6);
    }
    const tint = (c!.getX(i) + c!.getY(i) + c!.getZ(i)) / 3;
    // The sheet is sRGB, so it is read at the light's root.
    out[i * 2] = Math.min(0.98, (light * tint) ** (1 / 2.2));
    out[i * 2 + 1] = uv!.getY(i);
  }
  geo.setAttribute('uv1', new THREE.BufferAttribute(out, 2));
  return geo;
}

/** Cedar boards with their grain along u, and their glow: black to fully lit along u, the same boards over v. */
function cedarSheets(): { map: THREE.Texture; glow: THREE.Texture } {
  const rng = new Rng(7406);
  const [c, ctx] = canvas(512, 512);
  const [g, lit] = canvas(64, 64);
  for (let b = 0; b < 16; b++) {
    const [hue, sat, light, y] = [rng.int(23, 31), rng.int(44, 56), rng.int(50, 63), b * 32];
    ctx.fillStyle = `hsl(${hue},${sat}%,${light}%)`;
    ctx.fillRect(0, y, 512, 32);
    // Growth rings run the board's length; short flecks, wrapped at the sheet's edge, break them up.
    for (let k = 0; k < 13; k++) {
      ctx.fillStyle = `rgba(${rng.chance(0.7) ? '84,38,14' : '255,214,160'},${rng.range(0.05, 0.2)})`;
      ctx.fillRect(0, y + rng.int(2, 30), 512, rng.int(1, 2));
    }
    for (let k = 0; k < 26; k++) {
      ctx.fillStyle = `rgba(70,30,10,${rng.range(0.06, 0.2)})`;
      const [x, fy, w] = [rng.int(0, 511), y + rng.int(2, 30), rng.int(30, 150)];
      for (const wrap of [0, -512]) ctx.fillRect(x + wrap, fy, w, 1);
    }
    ctx.fillStyle = 'rgba(38,16,6,0.62)';
    ctx.fillRect(0, y, 512, 2);
    const ramp = lit.createLinearGradient(0, 0, 64, 0);
    ramp.addColorStop(0, '#000');
    ramp.addColorStop(1, `hsl(${hue + 4},${sat + 22}%,${light + 6}%)`);
    lit.fillStyle = ramp;
    lit.fillRect(0, b * 4, 64, 4);
  }
  const glow = toTexture(g);
  glow.wrapS = THREE.ClampToEdgeWrapping;
  // No mipmaps: far off they would average the ramp, and light what stands in the dark.
  glow.generateMipmaps = false;
  glow.minFilter = THREE.LinearFilter;
  glow.channel = 1;
  return { map: toTexture(c), glow };
}

/** Split cedar shakes gone silver in the salt air, eight courses with their butts towards the eave. */
function shakeSheet(): THREE.Texture {
  const rng = new Rng(2217);
  const [c, ctx] = canvas(512, 512);
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    for (let x = 0; x < 512;) {
      const w = Math.min(rng.int(22, 52), 512 - x);
      ctx.fillStyle = `hsl(${rng.int(28, 42)},${rng.int(6, 15)}%,${rng.int(50, 67)}%)`;
      ctx.fillRect(x, y, w, 64);
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = `rgba(52,46,40,${rng.range(0.06, 0.2)})`;
        ctx.fillRect(x + rng.int(1, w), y, 1, 64);
      }
      ctx.fillStyle = 'rgba(34,30,27,0.75)';
      ctx.fillRect(x, y, 2, 64);
      ctx.fillRect(x, y + 59 - rng.int(0, 4), w, 9);
      x += w;
    }
  }
  return toTexture(c);
}

/** The raven in flight, beak to tail along u (m). */
const RAVEN: ReadonlyArray<readonly [number, number]> = [
  [1, 0.05], [0.8, 0.16], [0.62, 0.2], [0.45, 0.15], [0.3, 0.14], [0.12, 0.5], [-0.1, 0.72], [-0.38, 0.75], [-0.28, 0.6], [-0.54, 0.57], [-0.4, 0.43], [-0.62, 0.35],
  [-0.34, 0.13], [-0.5, 0.05], [-0.98, 0.13], [-0.9, 0.01], [-1, -0.1], [-0.5, -0.1], [0, -0.2], [0.4, -0.14], [0.66, -0.03], [0.98, 0.01],
];

/** Stone, steel, brass, the lamps' lenses, the name over both entrances and the raven on the prow. */
function fittings(): { geo: THREE.BufferGeometry; atlas: Atlas } {
  const atlas = new Atlas(512);
  const byDay = (ctx: CanvasRenderingContext2D) => ctx.canvas.width === 1024;
  const white = atlas.band(16, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1024, 16);
  });
  const lens = atlas.band(32, (ctx) => {
    ctx.fillStyle = byDay(ctx) ? '#ffdca6' : '#c98f4c';
    ctx.fillRect(0, 0, 1024, 32);
  }, true);
  const name = atlas.band(146, (ctx) => {
    const day = byDay(ctx);
    ctx.fillStyle = day ? '#1c1815' : '#000';
    ctx.fillRect(0, 0, 1024, 146);
    ctx.fillStyle = 'rgba(120,98,80,0.16)';
    if (day) for (let y = 5; y < 146; y += 7) ctx.fillRect(0, y, 1024, 2);
    ctx.fillStyle = day ? '#f3dfb2' : '#8a6230';
    ctx.font = '700 112px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    // Set letter by letter, for the wide spacing of a name cut in timber.
    const letters = [...'RAVEN HEAD'];
    const widths = letters.map((l) => ctx.measureText(l).width);
    const total = widths.reduce((a, b) => a + b, 0);
    const space = Math.min(20, (960 - total) / (letters.length - 1));
    let x = (1024 - total - space * (letters.length - 1)) / 2;
    letters.forEach((l, i) => {
      ctx.fillText(l, x, 78);
      x += widths[i]! + space;
    });
  }, true);
  const stone = atlas.band(256, (ctx) => {
    const wash = ctx.createLinearGradient(0, 0, 0, 256);
    wash.addColorStop(0, '#3c2614');
    wash.addColorStop(1, '#000');
    ctx.fillStyle = byDay(ctx) ? '#4b4a47' : wash;
    ctx.fillRect(0, 0, 1024, 256);
    if (!byDay(ctx)) return;
    const rng = new Rng(918);
    for (let row = 0; row < 6; row++) for (let x = 0; x < 1024;) {
      // No stone runs over a corner: the pier's four faces are a quarter of the band each.
      const w = Math.min(rng.int(56, 138), 256 - (x % 256));
      ctx.fillStyle = `hsl(${rng.int(28, 210)},${rng.int(3, 8)}%,${rng.int(40, 60)}%)`;
      ctx.fillRect(x + 2, row * 43 + 2, w - 4, 38);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x + 2, row * 43 + 2, w - 4, 3);
      for (let k = 0; k < 14; k++) {
        ctx.fillStyle = `rgba(${rng.chance(0.5) ? '20,20,22' : '230,228,220'},0.16)`;
        ctx.fillRect(x + rng.int(3, Math.max(3, w - 12)), row * 43 + rng.int(5, 36), rng.int(2, 9), 2);
      }
      x += w;
    }
  }, true);

  const [plain, painted] = [new GeoBuilder(true), new GeoBuilder(true)];
  const glass = texel(0.5, (lens[0] + lens[1]) / 2);
  for (const { x, z } of COLUMNS) {
    const h = COLUMN.half;
    const box = (r: number, y0: number, y1: number, color: RGB) => boxC(plain, x - r, y0, z - r, x + r, y1, z + r, color, true);
    box(h, 0, 0.1, [0.2, 0.2, 0.19]);
    const r = h - 0.015;
    const corners = [[-r, r], [r, r], [r, -r], [-r, -r]] as const;
    corners.forEach(([ax, az], i) => {
      const [bx, bz] = corners[(i + 1) % 4]!;
      painted.quad(x + ax, 0.1, z + az, x + bx, 0.1, z + bz, x + bx, 0.92, z + bz, x + ax, 0.92, z + az, [i / 4, stone[0], (i + 1) / 4, stone[0], (i + 1) / 4, stone[1], i / 4, stone[1]], WHITE);
    });
    box(h, 0.92, 1, [0.36, 0.35, 0.32]);
    // A steel shoe and a collar hold the posts; a steel cross fills the joints between them.
    box(0.335, 1, 1.09, STEEL);
    box(0.32, 2.94, 3.02, STEEL);
    boxC(plain, x - 0.2, 1.09, z - 0.02, x + 0.2, 4.6, z + 0.02, STEEL);
    boxC(plain, x - 0.02, 1.09, z - 0.2, x + 0.02, 4.6, z + 0.2, STEEL);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      // Light in each joint from the waist to over a head, set back from the timber, and brass bolts either side.
      const [cx, cz] = [x + dx * 0.235, z + dz * 0.235];
      block(painted, cx - 0.026, 1.24, cz - 0.026, cx + 0.026, 2.8, cz + 0.026, WHITE, glass, 'y');
      for (const k of [-0.18, 0.18]) {
        const [bx, bz] = [x + dx * 0.335 + dz * k, z + dz * 0.335 + dx * k];
        boxC(plain, bx - 0.018, 1.027, bz - 0.018, bx + 0.018, 1.063, bz + 0.018, BRASS, true);
      }
    }
  }

  // Place the name on the outward face alone. Let the skyline show through from inside.
  for (const z of [-COLUMN.z, COLUMN.z]) {
    boxC(plain, -3.58, TIE[1], z - 0.06, 3.58, TIE[1] + 1.08, z + 0.06, BRASS, true);
    {
      const d = Math.sign(z);
      const [l, f, y0, y1] = [-3.5 * d, z + d * 0.066, TIE[1] + 0.04, TIE[1] + 1.04];
      painted.quad(l, y0, f, -l, y0, f, -l, y1, f, l, y1, f, [0, name[0], 1, name[0], 1, name[1], 0, name[1]], WHITE);
    }
  }

  // Along the slot: a line of light on the lower ridge, and the pins that prop one sail on the other.
  const line = steps(8, -0.96, 0.96).map((s) => on(EAST, 1, s, -0.05));
  for (let i = 0; i + 1 < line.length; i++) strut(painted, line[i]!, line[i + 1]!, 0.06, WHITE, glass, false);
  for (const s of RIBS.slice(1, -1)) {
    const foot = on(EAST, 0.985, s, 0.05);
    const t = (foot[0] - eave(WEST, s)) / (WEST.ridge(s) - eave(WEST, s));
    strut(plain, foot, on(WEST, t, s, ribFoot(t) - 0.08), 0.075, STEEL, texel(0, 0), false);
  }

  // The weathervane at the prow, its beak into the westerly.
  const [mx, my, mz] = on(WEST, 0.985, -0.75);
  strut(plain, [mx, my - 0.1, mz], [mx, my + 1.1, mz], 0.07, STEEL, texel(0, 0), false);
  const [ux, uz] = [-Math.cos(0.35), Math.sin(0.35)];
  const at = (i: number, off: number): V => [mx + ux * RAVEN[i]![0] - uz * off, my + 1.25 + RAVEN[i]![1], mz + uz * RAVEN[i]![0] + ux * off];
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(RAVEN.map(([u, v]) => new THREE.Vector2(u, v)), [])) {
    for (const d of [-1, 1]) tri(plain, at(a!, d * 0.03), at(b!, d * 0.03), at(c!, d * 0.03), [-uz * d, 0, ux * d], STEEL);
  }
  RAVEN.forEach((p, i) => {
    const j = (i + 1) % RAVEN.length;
    const [du, dv] = [RAVEN[j]![0] - p[0], RAVEN[j]![1] - p[1]];
    face(plain, at(i, -0.03), at(j, -0.03), at(j, 0.03), at(i, 0.03), [ux * dv, -du, uz * dv], BRASS);
  });

  const [solid, faces] = [plain.build(), painted.build()];
  const uv = solid.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, (white[0] + white[1]) / 2);
  return { geo: join([solid, faces]), atlas };
}

/** The lamps' light on the plaza: a wide warm pool, and a brighter one round each column's foot. */
function poolSheet(): THREE.Texture {
  const M = 10;
  const [c, ctx] = canvas(26 * M, 18 * M);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 26 * M, 18 * M);
  ctx.globalCompositeOperation = 'lighter';
  const pool = (x: number, z: number, r: number, color: string) => {
    const [px, pz] = [(13 + x) * M, (9 + z) * M];
    const g = ctx.createRadialGradient(px, pz, 0, px, pz, r * M);
    g.addColorStop(0, color);
    g.addColorStop(1, '#000');
    ctx.fillStyle = g;
    ctx.fillRect(px - r * M, pz - r * M, 2 * r * M, 2 * r * M);
  };
  pool(0, 0, 8.8, '#4e331a');
  for (const { x, z } of COLUMNS) pool(x, z, 3.8, '#5c3b1d');
  return toTexture(c, true, false);
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geo = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return geo;
}

/** Builds the pavilion centred at (x, z) on flat ground at height y; its four columns are the caller's colliders. */
export function buildRavenPavilion(view: CountryView, x: number, z: number, y: number): void {
  const { materials, kitTextures } = view.city;
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string, shadow: boolean, receive = true) =>
    view.add(geo.translate(x, y, z), mat, { name: `raven-pavilion-${name}`, shadow, receive, split: false });

  const { map, glow } = cedarSheets();
  const cedar = new THREE.MeshStandardMaterial({ name: 'raven-pavilion-cedar', map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: 0.7 });
  add(bake(join(frame())), cedar, 'frame', true);
  add(bake(join(laths())), cedar, 'laths', false);

  const roof = new THREE.MeshStandardMaterial({ name: 'raven-pavilion-shakes', map: shakeSheet(), vertexColors: true, roughness: 0.92 });
  add(join(shakes()), roof, 'roof', true);

  const { geo, atlas } = fittings();
  const metal = new THREE.MeshStandardMaterial({ name: 'raven-pavilion-fittings', map: atlas.texture(), emissiveMap: atlas.texture(true), emissive: 0xffffff, emissiveIntensity: 0.35, vertexColors: true, roughness: 0.55, metalness: 0.1 });
  add(geo, metal, 'fittings', false);

  // Black and without a specular, which only the physical material can be rid of: by day the pool adds nothing to the ground.
  const pool = new THREE.MeshPhysicalMaterial({
    name: 'raven-pavilion-pool', color: 0x000000, specularIntensity: 0, roughness: 1, emissiveMap: poolSheet(), emissive: 0xffffff, emissiveIntensity: 0,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const ground = new GeoBuilder();
  ground.flat(-13, -9, 13, 9, 0.02, { kind: 'unit' });
  add(ground.build(), pool, 'pool', false, false);

  // Lit after dark: the timber and the ground with the city's windows, the lamps and the name with its signs.
  materials.facadeWalls.push(cedar, pool);
  materials.signs.push(metal);
  kitTextures.push(roof.map!, metal.map!);
}
