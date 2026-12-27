// Harbour Hop's single-ended passenger launch. The origin is on the waterline,
// +Z points to the bow, and the skipper stands to starboard (negative X).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { kingfisherArt, printUV, type Print } from './kingfisherArt';
import { block, gridSurface, lathe, sheet, sweep, V } from './shapeKit';
import { vehicleGlass } from './vehicleView';

const sides = [-1, 1] as const;
const TAU = Math.PI * 2, UP = V(0, 1, 0), FORE = V(0, 0, 1), DECK = 1.24;
const ink = 0x10212c, navy = 0x082f3e, deep = 0x025365, teal = 0x00838b, aqua = 0x12b3af;
const coral = 0xf34329, orange = 0xff8227, gold = 0xffca37, cream = 0xfff2cd, warm = 0xffba62;
const steel = 0x9eafb0, brass = 0xca8d46, white = 0xf0f2df, oak = 0x99532e, rubber = 0x19232c;
type Point = THREE.Vector3;
type Geometry = THREE.BufferGeometry;
const seq = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

/** Group by finish, preserving the smooth normals of the rolled edges and tubes. */
class Parts {
  readonly pieces: Geometry[] = [];

  add(color: number, g: Geometry, shade = 1): void {
    const c = new THREE.Color(color).multiplyScalar(shade);
    const n = g.getAttribute('normal'), rgb = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) {
      const k = 0.93 + n.getY(i) * 0.07;
      rgb[i * 3] = k * c.r;
      rgb[i * 3 + 1] = k * c.g;
      rgb[i * 3 + 2] = k * c.b;
    }
    g.deleteAttribute('uv');
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    this.pieces.push(g);
  }

  box(color: number, x: number, y: number, z: number, w: number, h: number, d: number): void {
    this.add(color, new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  }

  pipe(color: number, r: number, ...points: Point[]): void {
    this.add(color, sweep(points, r, 6, { segments: points.length === 2 ? 1 : (points.length - 1) * 2, caps: false }));
  }

  drum(color: number, x: number, z: number, a: number, b: number, r: number, top = r): void {
    this.add(color, new THREE.CylinderGeometry(top, r, b - a, 10).translate(x, (a + b) / 2, z));
  }
}

class Launch extends Parts {
  readonly bulbs = new Parts();
  readonly glass: Geometry[] = [];
  readonly paint: Geometry[] = [];

  sign(key: Print, x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, pitch = 0): void {
    const g = key === 'bird' ? new THREE.CircleGeometry(w / 2, 36) : new THREE.PlaneGeometry(w, h);
    const [u, v, r, , , t] = printUV(key);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * (r - u), v + uv.getY(i) * (t - v));
    this.paint.push(g.rotateX(pitch).rotateY(Math.atan2(nx, nz)).translate(x, y, z));
  }
}

// A flared hull with a broad, radiused transom and a much finer bow.
// Carry the boot stripe up the stem along the same sections as the shell.
function outline(y: number, w: number, l: number, hull: boolean, rise = 0): Point[] {
  return [0, 1, 2, 3].flatMap((q) => {
    const dx = q < 2 ? 1 : -1, dz = q === 0 || q === 3 ? 1 : -1;
    const rx = hull ? w * (dz > 0 ? 0.91 : 0.44) : 0.58;
    const rz = hull ? l * (dz > 0 ? 0.356 : 0.19) : 0.58;
    const n = dz > 0 && hull ? 10 : 6;
    return seq(n + 1, (i) => {
      const a = (q + i / n) * TAU / 4;
      const x = dx * (w - rx) + rx * Math.sin(a), z = dz * (l - rz) + rz * Math.cos(a);
      return V(x, y + rise * (Math.max(0, (z / l - 0.64) / 0.36) ** 2), z);
    });
  });
}

function lid(rim: Point[], side: number): Geometry {
  const n = rim.length;
  return sheet([0, rim[0]!.y, 0, ...rim.flatMap((p) => p.toArray())],
    rim.flatMap((_, i) => [0, i + 1, (i + 1) % n + 1]), V(0, side, 0));
}

function hull(g: Launch): void {
  let last = outline(-0.77, 1.12, 3.54, true);
  g.add(ink, lid(last, -1));
  const band = (color: number, ...sections: [number, number, number, number?][]) => {
    const rows = [last, ...sections.map(([y, w, l, rise]) => outline(y, w, l, true, rise))];
    g.add(color, gridSurface(rows, FORE, true));
    last = rows[rows.length - 1]!;
  };
  band(ink, [-0.46, 1.56, 3.98], [-0.14, 1.73, 4.17], [0.09, 1.82, 4.28]);
  band(deep, [0.21, 1.855, 4.32, 0.07]);
  band(cream, [0.25, 1.865, 4.335, 0.09]);
  band(teal, [0.46, 1.91, 4.42, 0.15], [0.72, 1.94, 4.49, 0.12]);
  band(aqua, [0.79, 1.946, 4.51, 0.095]);
  band(navy, [0.94, 1.96, 4.56, 0.025]);
  band(rubber, [0.965, 2, 4.60], [1, 2.026, 4.64], [1.095, 2.026, 4.64], [1.128, 2, 4.60]);
  band(cream, [1.137, 1.96, 4.55], [1.208, 1.96, 4.55], [DECK, 1.925, 4.52]);
  g.add(navy, gridSurface([last, outline(DECK, 1.785, 4.38, true)], UP, true));
  // The continuous teak sole is cut to the hull, including the two open balconies.
  const sole = lid(outline(DECK, 1.785, 4.38, true), 1);
  const p = sole.getAttribute('position'), uv: number[] = [];
  const [u, v, r, , , t] = printUV('teak');
  for (let i = 0; i < p.count; i++) uv.push(u + (r - u) * (0.5 + p.getZ(i) / 8.76), v + (t - v) * (0.5 + p.getX(i) / 3.57));
  sole.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.paint.push(sole);
}

function fender(g: Launch, s: number, z: number): void {
  const x = s * 2.026;
  const float = lathe([[[0.285, 0.045], [0.312, 0.09], [0.36, 0.109], [0.809, 0.109], [0.873, 0.076], [0.9, 0.04]]], 10, 'y');
  g.add(white, float.rotateY(Math.PI / 10).translate(x, 0, z));
  g.drum(navy, x, z, 0.248, 0.33, 0.04, 0.099);
  g.drum(navy, x, z, 0.841, 0.933, 0.101, 0.041);
  g.drum(teal, x, z, 0.386, 0.416, 0.112);
  g.pipe(cream, 0.016, V(x, 0.91, z), V(s * 2.067, 1.123, z), V(s * 1.93, 1.28, z), V(s * 1.791, 1.31, z));
}

function deckRails(g: Launch): void {
  for (const end of sides) {
    const posts = end > 0 ? [[1.819, 2.67], [1.76, 3.24], [1.45, 3.81], [0.88, 4.204], [0.4, 4.325]]
      : [[1.819, 2.67], [1.819, 3.46], [1.737, 4], [1.31, 4.322], [0.54, 4.37]];
    const rail = (y: number) => sides.flatMap((s) => {
      const row = posts.map(([x, z]) => V(s * x, y, end * z));
      return s > 0 ? row.reverse() : row;
    });
    for (const p of rail(DECK)) {
      g.drum(steel, p.x, p.z, DECK, 2.166, 0.023);
      g.drum(navy, p.x, p.z, DECK, DECK + 0.055, 0.055);
    }
    for (const y of [1.567, 1.86]) g.pipe(steel, 0.014, ...rail(y));
    g.pipe(oak, 0.042, ...rail(2.18));
    for (const s of sides) {
      // A low two-horn cleat and a light beneath each end of the varnished cap rail.
      const x = s * 1.39, z = end * 3.325;
      g.box(ink, x, 1.273, z, 0.19, 0.065, 0.39);
      for (const d of sides) g.drum(steel, x, z + 0.082 * d, 1.3, 1.42, 0.046);
      g.add(steel, block(0.094, 0.061, 0.43, x, 1.424, z));
      g.drum(navy, s * 1.819, 2.67 * end, 2.033, 2.222, 0.071);
      g.bulbs.drum(warm, s * 1.819, 2.67 * end, 2.068, 2.17, 0.074);
      fender(g, s, end * 2.67);
    }
  }
}

/** One run of the deckhouse. The two short diagonal runs join the side
 * windows to the raked windscreens without a blind box at either corner. */
function windows(g: Launch, x0: number, z0: number, x1: number, z1: number, count: number): void {
  const dx = x1 - x0, dz = z1 - z0, width = Math.hypot(dx, dz), yaw = Math.atan2(-dz, dx);
  const at = (u: number, y: number, d: number) => V(
    x0 + (u * dx - d * dz) / width, y,
    z0 + (u * dz + d * dx) / width + 0.108 * Math.max(0, y - 1.99) * Math.max(0, (z0 + dz * u / width - 2.4) / 0.47),
  );
  const strip = (color: number, low: number, high: number, depth: number) => {
    const p = at(width / 2, (low + high) / 2, 0);
    g.add(color, new THREE.BoxGeometry(width + 0.012, high - low, depth).rotateY(yaw).translate(p.x, p.y, p.z));
  };
  strip(deep, DECK, 1.29, 0.15);
  strip(coral, 1.29, 1.365, 0.146);
  strip(orange, 1.365, 1.43, 0.146);
  strip(gold, 1.43, 1.472, 0.146);
  strip(navy, 1.472, 1.966, 0.146);
  strip(cream, 1.966, 2.011, 0.164);
  const span = width / count;
  for (let i = 0; i < count; i++) {
    // Concentric profiles carry the same sixteen vertices around each opening.
    const rim = (margin: number, radius: number, depth: number) =>
      [0, 1, 2, 3].flatMap((q) => seq(4, (j) => {
        const a = (q + j / 3) * TAU / 4;
        const u = (i + (q < 2 ? 1 : 0)) * span - (q < 2 ? 1 : -1) * (margin + radius) + radius * Math.sin(a);
        const v = q === 0 || q === 3 ? 3.355 - margin - radius : 2.01 + margin + radius;
        return at(u, v + radius * Math.cos(a), depth);
      }));
    const edge = rim(0, 0.002, 0.062), inner = rim(0, 0.002, -0.062);
    const reveal = rim(0.054, 0.121, 0.062), back = rim(0.054, 0.121, -0.062);
    const seal = rim(0.065, 0.11, 0.071), pane = rim(0.089, 0.099, 0.003);
    const normal = V(-dz, 0, dx).normalize();
    g.add(cream, gridSurface([edge, reveal], normal, true));
    g.add(cream, gridSurface([inner, back], normal.clone().negate(), true), 0.79);
    g.add(ink, gridSurface([reveal, seal, pane, back], normal, true));
    g.glass.push(sheet([...at((i + 0.5) * span, 2.68, 0.003).toArray(), ...pane.flatMap((p) => p.toArray())],
      pane.flatMap((_, j) => [0, j + 1, (j + 1) % pane.length + 1]), normal));
  }
}

function ring(g: Launch, s: number): void {
  const x = s * 1.899, z = -1.755, y = 1.666;
  const hoop = (color: number, r: number, width: number, start: number, arc: number, n: number) =>
    g.add(color, new THREE.TorusGeometry(r, width, 7, n, arc).rotateZ(start).rotateY(Math.PI / 2).translate(x, y, z));
  hoop(coral, 0.267, 0.069, 0, TAU, 32);
  hoop(cream, 0.37, 0.012, 0, TAU, 32);
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * TAU / 4;
    hoop(white, 0.267, 0.072, a - 0.17, 0.34, 4);
    g.pipe(cream, 0.017, V(x, y + 0.289 * Math.sin(a), z - 0.289 * Math.cos(a)),
      V(x, y + 0.369 * Math.sin(a), z - 0.369 * Math.cos(a)));
  }
  g.box(steel, x, 1.966, z, 0.203, 0.04, 0.068);
}

function cabin(g: Launch): void {
  for (const s of sides) {
    const x = s * 1.74;
    const sideWindow = (a: number, b: number, panes: number) =>
      windows(g, x, s > 0 ? b : a, x, s > 0 ? a : b, panes);
    sideWindow(-2.4, -1.05, 1);
    sideWindow(-0.05, 2.4, 2);
    windows(g, -s * 1.27, s * 2.87, s * 1.27, s * 2.87, 3);
    for (const end of sides) {
      const a = V(x, 0, end * 2.4), b = V(s * 1.27, 0, end * 2.87);
      const [p, q] = s === end ? [b, a] : [a, b];
      windows(g, p.x, p.z, q.x, q.z, 1);
      g.pipe(cream, 0.091, V(a.x, DECK, a.z), V(a.x, 3.35, a.z));
      g.pipe(cream, 0.091, V(b.x, DECK, b.z), V(b.x, 2, b.z), V(b.x, 3.35, b.z + (end > 0 ? 0.147 : 0)));
    }
    g.sign('bird', x + s * 0.078, 1.719, 1.175 + s * 0.896, s, 0, 0.464, 0.464);
    g.sign('fleet', x + s * 0.078, 1.719, 1.175 - s * 0.25, s, 0, 1.72, 0.408);
    g.sign('name', 0, 1.719, s * 2.949, 0, s, 2.26, 0.339);
    ring(g, s);
    // A pair of grab irons either side of the boarding step. The toe of
    // the deck runs flush to the outside of the rubbing strip here.
    for (const z of [-1.05, -0.05]) {
      g.box(cream, x, 2.298, z, 0.19, 2.116, 0.093);
      g.pipe(gold, 0.021, V(s * 1.802, 1.67, z), V(s * 1.925, 1.78, z), V(s * 1.925, 2.629, z), V(s * 1.802, 2.74, z));
    }
    g.box(gold, s * 1.822, 1.252, -0.55, 0.362, 0.029, 0.9);
    for (let j = 0; j < 7; j++) g.box(rubber, s * 1.813, 1.27, -0.919 + j * 0.123, 0.224, 0.008, 0.066);
    // Aft and forward glazed doors on the centreline.
    g.box(steel, 0.409, 2.22, s * 2.95, 0.033, 0.399, 0.101);
    g.box(brass, 0.409, 2.22, s * 3.011, 0.047, 0.203, 0.042);
  }
  // The parked blade follows the rake of the skipper's pane.
  g.pipe(ink, 0.017, V(-0.83, 3.308, 3.088), V(-1.129, 2.676, 2.996));
  g.pipe(ink, 0.022, V(-1.145, 2.167, 2.939), V(-1.111, 3.108, 3.048));
}

function interior(g: Launch): void {
  for (const s of sides) {
    for (const [z, len] of [[-1.727, 1.23], [1.175, 2.31]]) {
      // Slatted benches against the windows with clear standing room on the aisle.
      g.box(deep, s * 1.469, 1.445, z, 0.318, 0.41, len - 0.1);
      g.box(oak, s * 1.445, 1.674, z, 0.425, 0.083, len);
      g.sign('teak', s * 1.445, 1.719, z, s, 0, len, 0.41, -Math.PI / 2);
      g.box(teal, s * 1.634, 1.879, z, 0.077, 0.227, len);
      g.box(brass, s * 1.639, 1.999, z, 0.086, 0.022, len);
    }
    // Ceiling boards and recessed strips catch a warm wash at night.
    g.sign('teak', s * 0.85, 3.342, 0, s, 0, 5.05, 1.7, Math.PI / 2);
    for (const z of [-1.77, 0.19, 1.82]) {
      g.box(brass, s * 1.111, 3.324, z, 0.225, 0.049, 0.823);
      g.bulbs.box(warm, s * 1.111, 3.298, z, 0.17, 0.033, 0.762);
    }
    g.box(brass, s * 0.846, 1.666, -2.77, 0.711, 0.614, 0.083);
    g.sign('route', s * 0.846, 1.666, -2.722, 0, 1, 0.677, 0.569);
  }

  const x = -0.82;
  g.box(deep, x, 1.724, 2.613, 0.765, 0.96, 0.397);
  g.add(oak, block(0.853, 0.14, 0.543, x, 2.194, 2.55));
  g.add(ink, block(0.495, 0.416, 0.143, 0, 0, 0).rotateX(0.19).translate(x, 2.439, 2.659));
  g.sign('instruments', x, 2.454, 2.582, 0, -1, 0.419, 0.355, -0.19);
  g.pipe(steel, 0.021, V(x - 0.342, 2.225, 2.482), V(x - 0.342, 2.44, 2.537));
  g.add(coral, new THREE.SphereGeometry(0.046, 8, 6).translate(x - 0.342, 2.44, 2.537));

  const hub = V(x, 2.328, 2.288);
  g.pipe(steel, 0.05, V(x, 2.179, 2.427), hub);
  g.add(ink, new THREE.TorusGeometry(0.214, 0.024, 7, 24).rotateX(0.51).translate(hub.x, hub.y, hub.z));
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3;
    g.pipe(steel, 0.014, hub, V(x + 0.213 * Math.sin(a), hub.y - 0.186 * Math.cos(a), hub.z - 0.104 * Math.cos(a)));
  }
  g.add(brass, new THREE.SphereGeometry(0.058, 8, 6).translate(hub.x, hub.y, hub.z));
}

function roof(g: Launch): void {
  const rim = (y: number, w: number, l: number) => outline(y, w, l, false);
  const bottom = rim(3.35, 1.921, 3.161), lip = rim(3.388, 1.988, 3.23);
  const gutter = rim(3.459, 2, 3.235), brow = rim(3.508, 1.978, 3.209), top = rim(3.669, 1.764, 2.995);
  g.add(cream, lid(bottom, -1));
  g.add(navy, gridSurface([bottom, lip], FORE, true));
  g.add(cream, gridSurface([lip, gutter], FORE, true));
  g.add(gold, gridSurface([gutter, brow], FORE, true));
  g.add(orange, gridSurface([brow, rim(3.57, 1.962, 3.19), rim(3.65, 1.875, 3.11), top], FORE, true));
  g.add(orange, lid(top, 1));
  for (const s of sides) {
    // The red lamp belongs to port as the launch comes towards the dock.
    const x = s * 1.634, z = 2.375;
    g.add(navy, block(0.386, 0.115, 0.588, x, 3.704, z));
    g.bulbs.drum(s > 0 ? 0xff3021 : 0x13ffa3, x, z, 3.76, 3.91, 0.104);
    g.drum(ink, x, z, 3.91, 3.957, 0.128, 0.089);
    g.box(navy, x - s * 0.133, 3.809, z - 0.07, 0.047, 0.218, 0.405);
    // Low grab rails and the moulded ribs of the coach roof.
    g.add(cream, new THREE.CylinderGeometry(0.027, 0.027, 3.95, 8).rotateX(Math.PI / 2).translate(s * 1.427, 3.797, -0.33));
    for (const z of [-2.24, -0.307, 1.58]) g.drum(cream, s * 1.427, z, 3.669, 3.799, 0.024);
    for (const a of [0.63, 1.045]) g.add(orange, block(0.073, 0.049, 5.32, s * a, 3.669, 0));
    g.bulbs.box(warm, s * 1.908, 3.337, -0.55, 0.096, 0.044, 0.631);
    g.add(navy, block(0.34, 0.126, 0.173, 0, 3.342, s * 3.083));
    g.bulbs.box(0xffedc1, 0, 3.335, s * 3.173, 0.269, 0.076, 0.023);
  }
  // Mushroom vent, radio whip and a small jackstaff carrying a swallowtail.
  g.drum(navy, 0, -1.695, 3.668, 3.724, 0.374);
  g.drum(cream, 0, -1.695, 3.724, 3.867, 0.233);
  g.drum(ink, 0, -1.695, 3.859, 3.94, 0.261);
  g.drum(cream, 0, -1.695, 3.926, 4.024, 0.332, 0.252);
  g.drum(navy, -0.8, -2.33, 3.665, 3.768, 0.092, 0.065);
  g.pipe(ink, 0.012, V(-0.8, 3.731, -2.33), V(-0.8, 4.635, -2.52));
  g.drum(navy, 0, 1.351, 3.669, 3.813, 0.232, 0.16);
  g.drum(cream, 0, 1.351, 3.813, 4.664, 0.086, 0.049);
  g.drum(navy, 0, 1.351, 4.612, 4.695, 0.124);
  g.bulbs.drum(0xffecd0, 0, 1.351, 4.695, 4.845, 0.09);
  g.drum(navy, 0, 1.351, 4.845, 4.908, 0.117, 0.062);
  for (const s of sides) for (const d of sides) {
    const middle = [V(0, 4.294, 1.331), V(0.133, 4.261, 0.95), V(0.128, 4.223, 0.69)];
    const edge = [V(0, 4.294 + d * 0.194, 1.331), V(0.133, 4.261 + d * 0.176, 0.95), V(-0.02, 4.21 + d * 0.196, 0.37)];
    g.add(d > 0 ? teal : gold, gridSurface([middle, edge], V(s, 0, 0)));
  }
}

export function makeKingfisher() {
  const g = new Launch();
  hull(g);
  deckRails(g);
  cabin(g);
  interior(g);
  roof(g);
  const group = new THREE.Group();
  group.name = 'Kingfisher';
  const enamel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.085 });
  const atlas = kingfisherArt();
  const paint = new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlas, emissive: 0xffdaac, roughness: 0.59 });
  const bulbs = new THREE.MeshBasicMaterial({ vertexColors: true });
  // The streetcar's one-sided glass keeps the view out of the cabin clear.
  const glass = vehicleGlass.saloon.clone();
  glass.map = null;
  glass.emissive.set(0xffa540);
  const draw = (name: string, pieces: Geometry[], material: THREE.Material) => {
    const mesh = new THREE.Mesh(mergeGeometries(pieces)!, material);
    mesh.name = 'Kingfisher-' + name;
    mesh.castShadow = material === enamel;
    mesh.receiveShadow = material === enamel || material === paint;
    group.add(mesh);
  };
  draw('body', g.pieces, enamel);
  draw('paint', g.paint, paint);
  draw('lamps', g.bulbs.pieces, bulbs);
  draw('glass', g.glass, glass);
  const lights = (level: number) => {
    bulbs.color.setScalar(0.84 + 2.42 * level);
    paint.emissiveIntensity = 0.02 + 0.51 * level;
    glass.emissiveIntensity = 0.29 * level;
  };
  lights(0);
  return { group, lights };
}
