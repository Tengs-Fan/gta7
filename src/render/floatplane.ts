// A Westwind Air high-wing floatplane. Port is +x, the propeller points +z.
// The waterline between the two float steps is the origin of the view.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { block, gridSurface, lathe, rod, sweep } from './shapeKit';
import { WATER_Y } from '../world/constants';
import { type flightAt, propellerRPM, WESTWIND } from '../world/westwind';
import { instrumentArc, instrumentFaces, markings, PANEL, type Panel } from './floatplanePaint';

type Point = THREE.Vector3;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const signs = [-1, 1];
const up = V(0, 1, 0), fore = V(0, 0, 1);
const red = 0xf6461b, gold = 0xffb32b, cream = 0xfff2d6, petrol = 0x083646, teal = 0x068384;
const rubber = 0x101e27, slate = 0x304955, aluminum = 0xb0bfbd, bright = 0xe4eeeb;
const axis = 2.1;
const seq = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
const oval = (p: Point, x: number, y: number, z: number, n = 10) =>
  new THREE.SphereGeometry(1, n, Math.ceil(n * 0.6)).scale(x, y, z).translate(p.x, p.y, p.z);
const box = (p: Point, x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z).translate(p.x, p.y, p.z);

/** One indexed draw per finish. Bake a soft occlusion gradient on each surface,
 * including recesses which the world shadow map is too coarse to resolve. */
class Finish {
  readonly pieces: THREE.BufferGeometry[] = [];

  constructor(private readonly interior = false) {}

  add(color: number, g: THREE.BufferGeometry, shade = 1): void {
    const c = new THREE.Color(color);
    const normals = g.getAttribute('normal');
    const rgb = new Float32Array(3 * normals.count);
    for (let i = 0; i < normals.count; i++) {
      const ny = normals.getY(i);
      // The cabin has no direct key light. Its strongest fill comes from
      // the windows on either side, with a weaker bounce from the dash.
      const k = shade * (this.interior
        ? 0.31 + 0.74 * Math.max(0, 0.71 * ny + 0.51 * Math.abs(normals.getX(i)) + 0.42 * normals.getZ(i))
        : 0.89 + 0.11 * ny);
      rgb[3 * i] = c.r * k;
      rgb[3 * i + 1] = c.g * k;
      rgb[3 * i + 2] = c.b * k;
    }
    g.deleteAttribute('uv');
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    this.pieces.push(g);
  }

  tube(color: number, p: Point[], r: number, n = 6): void {
    this.add(color, p.length === 2 ? rod(p[0]!, p[1]!, r, n) : sweep(p, r, n, { segments: 2 * (p.length - 1) }));
  }

  geometry(): THREE.BufferGeometry {
    return mergeGeometries(this.pieces)!;
  }
}

class Airframe {
  readonly enamel = new Finish();
  readonly alloy = new Finish();
  readonly cabin = new Finish(true);
  readonly glass = new Finish();
  readonly labels: Panel[] = [];
}

// Cross-section from keel to crown. The straight sides take a row of
// portholes and a continuous belt below them, sweeping up the tail cone.
const section: [number, number][] = [
  [0, 1.25], [0.40, 1.286], [0.66, 1.375], [0.80, 1.49], [0.875, 1.63],
  [0.906, 1.76], [0.915, 1.82], [0.915, 1.85], [0.915, 1.92], [0.915, 1.95],
  [0.915, 2.36], [0.915, 2.40], [0.915, 2.445], [0.915, 3.125],
  [0.91, 3.18], [0.886, 3.25], [0.80, 3.345], [0.665, 3.398], [0.45, 3.425], [0, 3.448],
];
// z, width scale, height scale, waist height.
const stations: [number, number, number, number][] = [
  [-5.53, 0.04, 0.07, 2.73], [-5.44, 0.12, 0.117, 2.735], [-5.16, 0.19, 0.18, 2.73],
  [-4.68, 0.25, 0.26, 2.705], [-3.8, 0.39, 0.4, 2.64], [-3.1, 0.55, 0.54, 2.56],
  [-2.4, 0.735, 0.72, 2.45], [-1.92, 0.88, 0.872, 2.39], [-1.59, 0.978, 0.968, 2.355],
  [-1.32, 1, 1, 2.34], [2.46, 1, 1, 2.34],
];
const belts = [
  [0, 5, red], [5, 6, cream], [6, 7, gold], [7, 8, petrol],
  [8, 9, teal], [9, 10, cream], [10, 11, petrol],
] as const;
const sections = (s: number) => stations.map(([z, w, h, y]) => section.map(([x, t]) => V(s * x * w, y + (t - 2.34) * h, z)));

function fuselage(a: Airframe): void {
  const { enamel, alloy, glass, labels } = a;
  for (const s of signs) {
    const normal = V(s, 0, 0), rows = sections(s);
    const band = (start: number, end: number, color: number) => {
      const ring = start === 12 ? rows.slice(0, -1) : rows;
      enamel.add(color, gridSurface(ring.map((r) => r.slice(start, end + 1)), normal));
    };
    for (const [i, j, color] of belts) band(i, j, color);
    band(11, 12, cream);
    band(12, 13, cream);
    band(13, 16, cream);
    band(16, 19, red);

    // The apertures are holes in the skin. Seal, raised trim and recessed pane
    // continue round the inside of the opening so the frames have real depth.
    const window = (z0: number, z1: number, pilot: boolean) => {
      const z = (z0 + z1) / 2, half = (z1 - z0) / 2;
      const ring = (d: number, scale: number, frame = false) => seq(32, (j) => {
        const t = TAU * j / 32, c = Math.cos(t), sn = Math.sin(t);
        const k = frame ? Math.max(Math.abs(c), Math.abs(sn)) : pilot ? (c ** 6 + sn ** 6) ** (1 / 6) : 1;
        return V(s * (0.915 + d), 2.785 + (frame ? 0.34 : 0.302 * scale) * sn / k, z + (frame ? half : (pilot ? 0.545 : 0.313) * scale) * c / k);
      });
      const outside = ring(0, 1, true), lip = ring(0, 1);
      const rim = ring(0.021, 0.952), groove = ring(0.021, 0.9), inset = ring(-0.022, 0.859);
      enamel.add(cream, gridSurface([outside, lip], normal, true));
      // Padded trim faces the inside. The reverse of the exterior enamel
      // would catch sunlight through the cabin and flatten the seats.
      const inside = V(-s, 0, 0);
      a.cabin.add(0x665448, gridSurface([ring(-0.01, 1, true), ring(-0.018, 0.954)], inside, true));
      a.cabin.add(0xc99351, gridSurface([ring(-0.018, 0.954), ring(-0.024, 0.93)], inside, true));
      alloy.add(aluminum, gridSurface([lip, rim], normal, true));
      enamel.add(petrol, gridSurface([rim, groove, inset], normal, true));
      glass.add(0x9ed4e5, gridSurface([inset, ring(-0.012, 0.45), ring(-0.006, 0)], normal, true));
      for (let i = 0; i < 32; i += 4) {
        const q = rim[i]!.clone().lerp(groove[i]!, 0.44);
        alloy.add(aluminum, new THREE.CircleGeometry(0.0084, 6).rotateY(s * Math.PI / 2).translate(q.x + s * 0.002, q.y, q.z));
      }
    };
    window(-1.32, -0.44, false);
    window(-0.44, 0.38, false);
    window(0.38, 1.22, false);
    window(1.22, 2.46, true);

    // Cabin sill rivets, boarding doors, rain gutters and recessed latches.
    for (let i = 0; i <= 27; i++) {
      const z = -1.30 + i * 0.138;
      for (const y of [2.437, 3.137]) {
        alloy.add(0x93988b, new THREE.CircleGeometry(0.0087, 6).rotateY(s * Math.PI / 2).translate(s * 0.918, y, z));
      }
    }
    for (const [lo, hi] of [[-1.29, -0.462], [1.245, 2.42]] as const) {
      const edge = (z: number, y: number) => V(0.918 * s, y, z);
      const seal = (d: number) => [
        edge(lo + d, 1.901 + d), edge(lo + d, 3.076 - d), edge(lo + 0.06 + d, 3.133 - d),
        edge(hi - 0.06 - d, 3.133 - d), edge(hi - d, 3.076 - d), edge(hi - d, 1.901 + d),
        edge(hi - 0.045 - d, 1.864 + d), edge(lo + 0.045 + d, 1.864 + d),
      ];
      enamel.add(slate, gridSurface([seal(0), seal(0.009)], normal, true));
      alloy.tube(bright, [edge(lo, 3.15), edge(hi, 3.15)], 0.013);
      const catchZ = lo + 0.15;
      enamel.add(petrol, oval(edge(catchZ, 2.395), 0.024, 0.04, 0.122, 8));
      alloy.tube(bright, [V(0.949 * s, 2.39, catchZ - 0.083), V(0.949 * s, 2.39, catchZ + 0.066)], 0.016);
      for (const y of [1.94, 2.46, 3.035]) alloy.add(aluminum, box(edge(hi, y), 0.025, 0.067, 0.043));
    }
    labels.push({ id: 'name', normal, at: (u, v) => V(s * 0.921, 1.946 + v * 0.42, 0.537 + s * (0.5 - u) * 3.51) });

    labels.push({
      id: 'serial', normal, nx: 16,
      at: (u, v) => {
        const z = -2.59 + s * (0.5 - u) * 1.815;
        const next = stations.findIndex((a) => a[0] > z);
        const [z0, w0, , y0] = stations[next - 1]!, [z1, w1, , y1] = stations[next]!;
        const t = (z - z0) / (z1 - z0);
        return V(s * (0.915 * (w0 + t * (w1 - w0)) + 0.01), y0 + t * (y1 - y0) + 0.129 + 0.26 * v, z);
      },
    });
    // Rounded glazing ahead of the cockpit and a sloping glare shield.
    const sill = seq(9, (j) => {
      const t = j * Math.PI / 16;
      return V(s * 0.915 * Math.cos(t), 2.445 + 0.304 * Math.sin(t), 2.46 + 1.104 * Math.sin(t));
    });
    const header = seq(9, (j) => {
      const t = j * Math.PI / 16;
      return V(s * 0.915 * Math.cos(t), 3.125 + 0.225 * Math.sin(t), 2.46 + 0.373 * Math.sin(t));
    });
    const wind = V(s, 0.25, 1);
    glass.add(0xb3dfec, gridSurface([sill, header], wind));
    for (const edge of [sill, header]) enamel.tube(petrol, edge, 0.032);
    for (const j of [0, 3, 8]) {
      if (j === 8 && s < 0) continue;
      enamel.tube(cream, [sill[j]!, header[j]!], j === 0 ? 0.034 : 0.021, 8);
    }
    const last = rows.at(-1)!;
    const crown = last.slice(13);
    enamel.add(cream, gridSurface([header, seq(9, (i) => {
      const f = i * (crown.length - 1) / 8;
      const k = Math.min(crown.length - 2, Math.floor(f));
      return crown[k]!.clone().lerp(crown[k + 1]!, f - k);
    })], up));
    const cowl = (t: number) => V(s * 0.756 * Math.cos(t), axis + 0.756 * Math.sin(t), 3.68);
    const chine = last.slice(0, 13);
    // The cabin's belt narrows around the cheek of the cowling. Match the
    // full cross-sections so the bright bands continue around either side.
    const rim = [-Math.PI / 2, -1.17, -0.895, -0.654, -0.41, -0.143, -0.093, -0.065, -0.018, 0.007, 0.218, 0.252, 0.42].map(cowl);
    const cheeks = [0, 0.28, 0.665, 1].map((t) => chine.map((q, i) => {
      const p = q.clone().lerp(rim[i]!, t);
      const bulge = 0.056 * Math.sin(Math.PI * i / 12) * Math.sin(Math.PI * t);
      p.x += s * bulge;
      return p;
    }));
    const trim = (i: number, j: number, tone: number) => enamel.add(tone, gridSurface(cheeks.map((row) => row.slice(i, j + 1)), normal));
    for (const [i, j, color] of belts) trim(i, j, color);
    trim(11, 12, red);
    enamel.add(petrol, gridSurface([sill, seq(9, (j) => cowl(0.42 + (Math.PI / 2 - 0.42) * j / 8))], wind));
    const inners = sill.map((q) => V(q.x * 0.809, 2.063, 2.398));
    a.cabin.add(0x364149, gridSurface([inners, sill.map((q) => q.clone().add(V(0, -0.013, 0)))], up));
    // Two sweep arms above the anti-glare panel.
    const wiper = (i: number, t: number) => sill[i]!.clone().lerp(header[i]!, t).add(V(s * 0.009, 0, 0.012));
    alloy.tube(rubber, [wiper(7, 0), wiper(5, 0.054)], 0.009);
    enamel.tube(rubber, [wiper(4, 0.108), wiper(5, 0.088), wiper(7, 0.071)], 0.009);
  }
  enamel.add(red, oval(V(0, 2.73, -5.52), 0.063, 0.101, 0.10));
}

// Thickness peaks ahead of mid-chord. The slight camber, incidence and
// dihedral matter in the silhouette as the aircraft banks past the dock.
function wing(tail: boolean, x: number, u: number, face: number): Point {
  const span = Math.abs(x);
  const f = span / (tail ? 2.77 : 7.70);
  const cap = Math.max(0, (f - 0.914) / 0.086);
  const scale = Math.sqrt(1 - 0.995 * cap ** 2);
  const chord = (tail ? 1.62 - 0.49 * f : 2.62 - 0.50 * f) * scale;
  const centre = tail ? -4.377 - 0.29 * f : 1.055 - 0.196 * f;
  const thickness = 0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u ** 2 + 0.2843 * u ** 3 - 0.1036 * u ** 4;
  const camber = tail ? 0 : 0.079 * u * (1 - u) + 0.017 * (0.5 - u);
  const y = (tail ? 2.72 : 3.467 + 0.272 * f ** 1.6) + chord * (camber + face * (tail ? 0.54 : 0.67) * thickness);
  return V(x, y, centre + chord * (0.5 - u));
}

function wings(a: Airframe): void {
  const { enamel, alloy, labels } = a;
  const chord = [0, 0.005, 0.018, 0.042, 0.078, 0.128, 0.21, 0.32, 0.45, 0.6, 0.708, 0.72, 0.734, 0.83, 0.94, 1];
  for (const s of signs) {
    for (const tail of [false, true]) {
      const point = (x: number, u: number, face: number) => wing(tail, x * s, u, face);
      const span = tail
        ? [0, 1.4, 1.92, 1.98, 2.11, 2.19, 2.53, 2.61, 2.70, 2.75, 2.77]
        : [0, 0.9, 1.9, 3.05, 4.1, 5.1, 5.57, 5.64, 5.87, 6.03, 7, 7.25, 7.46, 7.61, 7.675, 7.70];
      const start = tail ? 2 : 6;
      for (const side of signs) {
        const plate = (i: number, j: number, first: number, last: number, color: number) => {
          const rows = span.slice(i, j + 1).map((x) => chord.slice(first, last + 1).map((u) => point(x, u, side)));
          enamel.add(color, gridSurface(rows, up.clone().multiplyScalar(side)), side === -1 ? 0.78 : 1);
        };
        plate(0, start, 0, 3, tail ? red : petrol);
        plate(0, start, 3, 4, red);
        plate(0, start, 4, 15, cream);
        plate(start, start + 1, 0, 15, gold);
        plate(start + 1, start + 2, 0, 15, petrol);
        plate(start + 2, start + 3, 0, 15, cream);
        plate(start + 3, span.length - 1, 0, 15, red);
        const panel = (x: number, u: number) => point(x, u, side).add(V(0, 0.0045 * side, 0));
        const out = tail ? 2.57 : 7.04;
        const inner = tail ? 0.20 : 0.875;
        const mid = tail ? 1.96 : 4.37;
        enamel.tube(slate, [panel(inner, 0.72), panel(mid, 0.72), panel(out, 0.72)], 0.009, 4);
        for (const x of [inner, mid, out]) enamel.tube(slate, [panel(x, 0.72), panel(x, 0.875), panel(x, 0.995)], 0.008, 4);
      }
      // Skin laps repeat along the main spar, with removable access panels
      // and a narrow maintenance walkway below the fuel caps.
      for (const x of tail ? [0.52, 1.62] : [0.88, 2.023, 3.11, 4.203, 5.29, 6.227, 6.96]) {
        const row = (dx: number) => chord.slice(1, 12).map((u) => point(x + dx, u, 1).add(V(0, 0.003, 0)));
        enamel.add(x > (tail ? 2.19 : 6.03) ? 0xb8361e : 0xcfc2af, gridSurface([row(-0.004), row(0.004)], up));
      }
      for (const x of tail ? [0.63, 2.22] : [1.22, 2.56, 3.89, 4.65, 5.9, 6.86]) {
        alloy.add(aluminum, oval(point(x, 0.732, -1), 0.039, 0.047, 0.146, 6));
      }
      if (tail) {
        alloy.tube(aluminum, [V(s * 0.264, 2.36, -4.1), point(1.77, 0.22, -1)], 0.023);
      } else {
        // Inspection hatches behind the fuel lines.
        for (const x of [2.35, 4.975, 6.43]) {
          const hatch = point(x, 0.45, -1);
          alloy.add(slate, oval(hatch, 0.131, 0.012, 0.131, 8));
          enamel.add(x > 6 ? red : cream, oval(hatch.clone().add(V(0, -0.007, 0)), 0.11, 0.012, 0.11, 8));
        }
        for (const x of [1.16, 1.31, 1.46]) {
          enamel.tube(slate, seq(5, (j) => point(x, 0.26 + j * 0.094, 1)), 0.022, 4);
        }
        const cap = point(1.86, 0.44, 1);
        alloy.add(slate, oval(cap, 0.136, 0.023, 0.136, 10));
        enamel.add(red, oval(cap.clone().add(V(0, 0.018, 0)), 0.081, 0.021, 0.081, 8));
        for (const u of [0.23, 0.60]) {
          const socket = V(s * 0.855, 1.648, u < 0.5 ? 1.24 : -0.08);
          const wingEnd = point(4.34, u, -1);
          const stay = (t: number) => socket.clone().lerp(wingEnd, t);
          const cross = V(0, 0, 0.084);
          const row = (t: number) => seq(10, (i) => {
            const angle = i * TAU / 10;
            return stay(t).addScaledVector(cross, Math.cos(angle)).add(V(-s * 0.018, 0.036, 0).multiplyScalar(Math.sin(angle)));
          });
          enamel.add(cream, gridSurface([row(0), row(1)], fore, true));
          for (const t of [0, 0.98]) alloy.add(slate, oval(stay(t), 0.102, 0.106, 0.129, 8));
          alloy.tube(aluminum, [stay(0.59), point(2.91, u, -1)], 0.022);
        }
      }
    }
    // Registration on the upper starboard wing, sun roundel to port.
    const id = s < 0 ? 'reg' : 'roundel';
    const width = s < 0 ? 3.21 : 1.37;
    labels.push({
      id, normal: up, nx: 6, ny: 8,
      at: (u, v) => wing(false, (s < 0 ? -3.75 : 4.14) + (0.5 - u) * width, 0.417 - (v - 0.5) * (s < 0 ? 0.31 : 0.58), 1).add(V(0, 0.014, 0)),
    });
  }
  // An aerial behind the cabin and a pitot head under the port wing.
  alloy.tube(slate, [V(0, 3.38, -0.85), V(0, 3.815, -0.991)], 0.016);
  enamel.add(cream, oval(V(0, 3.438, -0.88), 0.058, 0.061, 0.12, 8));
  alloy.tube(slate, [wing(false, 5.2, 0.135, -1), V(5.20, 3.36, 1.95), V(5.20, 3.36, 2.34)], 0.02);
}

function fin(a: Airframe): void {
  const { enamel, alloy, labels } = a;
  // height, leading and trailing edges, thickness. The rudder sweeps back,
  // with a short horn balance at its top.
  const sections = [
    [2.62, -2.99, -5.49, 0.124], [2.83, -3.12, -5.65, 0.121], [3.064, -3.39, -5.70, 0.11],
    [3.21, -3.729, -5.70, 0.106], [3.46, -3.94, -5.69, 0.098], [4.25, -4.25, -5.63, 0.077],
    [4.52, -4.39, -5.60, 0.061], [4.648, -4.56, -5.55, 0.049], [4.71, -4.74, -5.47, 0.035],
    [4.732, -4.87, -5.38, 0.014],
  ] as const;
  for (const s of signs) {
    const side = V(s, 0, 0);
    const at = (i: number, u: number) => {
      const [y, z, end, w] = sections[i]!;
      return V(s * w * Math.sqrt(4 * u * (1 - u)), y, z + (end - z) * u);
    };
    const u = [0, 0.012, 0.048, 0.12, 0.24, 0.42, 0.58, 0.654, 0.675, 0.705, 0.81, 0.954, 1];
    const strip = (start: number, end: number, paint: number) => {
      enamel.add(paint, gridSurface(sections.map((_, i) => u.slice(start, end + 1).map((t) => at(i, t))), side));
    };
    strip(0, 7, red);
    strip(7, 8, cream);
    strip(8, 9, gold);
    strip(9, 12, petrol);
    alloy.tube(rubber, sections.map((_, i) => at(i, 0.706)), 0.009, 4);
    for (const i of [2, 4, 6]) alloy.add(aluminum, oval(at(i, 0.706), 0.027, 0.063, 0.031, 6));
    labels.push({
      id: 'roundel', normal: side, nx: 8, ny: 8,
      at: (u, v) => {
        const y = 3.43 + 0.91 * v;
        const z = -4.636 + s * (0.5 - u) * 0.91;
        const i = y < 3.46 ? 3 : y < 4.25 ? 4 : 5;
        const lo = sections[i]!, hi = sections[i + 1]!;
        const f = (y - lo[0]) / (hi[0] - lo[0]);
        const mix = (j: 1 | 2 | 3) => lo[j] + (hi[j] - lo[j]) * f;
        const t = THREE.MathUtils.clamp((z - mix(1)) / (mix(2) - mix(1)), 0, 1);
        return V(s * (mix(3) * Math.sqrt(4 * t * (1 - t)) + 0.005), y, z);
      },
    });
  }
  enamel.add(petrol, oval(V(0, 4.72, -5.27), 0.067, 0.046, 0.133, 8));
}
function engine(a: Airframe): void {
  const { enamel, alloy } = a;
  const turn = (path: [number, number][], n = 40) => lathe([path], n, 'z').translate(0, axis, 0);
  // Rolled lip, cowling bands and the deep, open throat of a nine-cylinder radial.
  enamel.add(petrol, turn([[3.57, 0.754], [3.62, 0.772], [3.718, 0.78]]));
  enamel.add(cream, turn([[3.718, 0.78], [3.765, 0.785]]));
  enamel.add(red, turn([[3.765, 0.785], [4.46, 0.793], [4.597, 0.78], [4.67, 0.75]]));
  enamel.add(gold, turn([[4.67, 0.75], [4.71, 0.719]]));
  enamel.add(cream, turn([[4.71, 0.719], [4.741, 0.664], [4.76, 0.622]]));
  alloy.add(bright, turn([[4.76, 0.622], [4.753, 0.58], [4.717, 0.561]]));
  enamel.add(rubber, turn([[4.717, 0.561], [4.42, 0.566], [4.385, 0.55], [4.385, 0]]), 0.31);
  alloy.add(slate, turn([[4.426, 0.22], [4.624, 0.278], [4.745, 0.233], [4.819, 0.185], [4.996, 0.154]], 24));
  alloy.add(bright, turn([[4.723, 0.249], [4.764, 0.228]], 24));
  alloy.add(aluminum, turn([[4.917, 0.157], [4.972, 0.157], [4.988, 0.217], [5.112, 0.231]]));
  enamel.add(red, turn([[5.112, 0.231], [5.139, 0.228]]));
  alloy.add(bright, turn([[5.139, 0.228], [5.239, 0.202], [5.347, 0.154], [5.44, 0.091], [5.473, 0.04], [5.484, 0]]));
  for (let i = 0; i < 9; i++) {
    const t = TAU * i / 9;
    const p = (r: number, z: number, offset = 0) => V(Math.sin(t) * r + offset * Math.cos(t), axis + Math.cos(t) * r - offset * Math.sin(t), z);
    alloy.tube(slate, [p(0.18, 4.52), p(0.609, 4.52)], 0.103, 8);
    for (const r of [0.377, 0.433, 0.489, 0.545]) alloy.tube(aluminum, [p(r, 4.52), p(r + 0.016, 4.52)], 0.116, 8);
    for (const s of signs) alloy.tube(bright, [p(0.238, 4.68, s * 0.032), p(0.542, 4.65, s * 0.085)], 0.014, 5);
    alloy.add(bright, oval(p(0.219, 4.762), 0.022, 0.022, 0.021, 5));
    // Cooling louvers and fasteners set into the red cowling.
    for (let j = 0; j < 3; j++) {
      const z = 3.853 + j * 0.073;
      const slot = new THREE.BoxGeometry(0.233, 0.026, 0.036).translate(0, 0.782, z).rotateZ(-t).translate(0, axis, 0);
      enamel.add(petrol, slot);
    }
    for (const z of [3.793, 4.438]) alloy.add(aluminum, oval(p(0.789, z), 0.021, 0.021, 0.017, 5));
  }
  // Oil cooler and a short, rear-facing exhaust stack.
  enamel.add(petrol, oval(V(0, 1.349, 4.042), 0.247, 0.141, 0.49, 12));
  alloy.add(aluminum, oval(V(0, 1.335, 4.456), 0.226, 0.108, 0.122, 10));
  enamel.add(rubber, oval(V(0, 1.335, 4.51), 0.186, 0.083, 0.093, 10));
  const pipe = [V(-0.21, 1.46, 3.873), V(-0.277, 1.181, 3.64), V(-0.289, 1.136, 3.275)];
  alloy.tube(0x886146, pipe, 0.095, 12);
  enamel.add(rubber, oval(pipe[2]!, 0.081, 0.081, 0.009, 8));
}

const propZ = 5.04;

function propeller(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const blade = new Finish();
  for (let k = 0; k < 3; k++) {
    // Each aerofoil thins and twists towards the painted tip.
    const row = (r: number, chord: number, skew: number) => seq(10, (i) => {
      const t = TAU * i / 10;
      const p = V(Math.cos(t) * chord, 0, Math.sin(t) * (0.014 + 0.114 * chord));
      return p.applyAxisAngle(up, 0.88 - r * 0.435).add(V(skew, r, 0)).applyAxisAngle(fore, k * TAU / 3);
    });
    const sections = [row(0.115, 0.061, 0), row(0.31, 0.069, 0), row(0.455, 0.115, 0.01),
      row(0.672, 0.136, 0.029), row(0.944, 0.117, 0.041), row(1.16, 0.088, 0.049),
      row(1.185, 0.087, 0.049), row(1.246, 0.084, 0.049), row(1.351, 0.069, 0.048),
      row(1.383, 0.04, 0.038), row(1.387, 0.003, 0.035)];
    const band = (i: number, j: number, c: number) => blade.add(c, gridSurface(sections.slice(i, j + 1), fore, true));
    band(0, 1, aluminum);
    band(1, 5, rubber);
    band(5, 6, cream);
    band(6, 7, rubber);
    band(7, 10, gold);
    blade.tube(aluminum, sections.slice(1, 6).map((row) => row[5]!), 0.008, 4);
  }
  const m = new THREE.Mesh(blade.geometry(), new THREE.MeshStandardMaterial({
    roughness: 0.38, metalness: 0.31, side: THREE.DoubleSide, vertexColors: true, transparent: true, depthWrite: false,
  }));
  m.position.set(0, axis, propZ);
  m.material.forceSinglePass = true;
  m.name = 'Three-blade propeller';
  m.renderOrder = 2;
  return m;
}

/** Integrate the dark swept area of the three blades into a translucent
 * annulus. The stencilled tips and three fading wakes remain in the blur. */
function propWash(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const rings = [
    [0.2, 0.28, 0x9ab0b8], [0.35, 0.29, rubber], [0.57, 0.23, rubber], [0.96, 0.165, rubber],
    [1.156, 0.105, rubber], [1.174, 0.074, cream], [1.19, 0.08, rubber],
    [1.238, 0.089, rubber], [1.265, 0.113, gold], [1.347, 0.09, gold], [1.39, 0, gold],
  ] as const;
  const rgba: number[] = [];
  const rows = rings.map(([r, opacity, tone]) => {
    const c = new THREE.Color(tone);
    return seq(72, (i) => {
      const angle = i / 72 * TAU;
      const wake = Math.pow(0.5 + 0.5 * Math.cos(3 * angle + 0.35 * r), 3);
      rgba.push(c.r, c.g, c.b, opacity * (0.74 + wake * 0.8));
      return V(Math.sin(angle) * r, Math.cos(angle) * r, 0.046 - 0.048 * r);
    });
  });
  const g = gridSurface(rows, fore, true);
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  material.forceSinglePass = true;
  const m = new THREE.Mesh(g, material);
  m.name = 'Propeller blur';
  m.position.set(0, axis, propZ);
  m.renderOrder = 3;
  return m;
}

// Narrow, stepped V-bottom floats. Two sections close together form the
// abrupt break beneath the step, where the hull lifts onto the front keel.
function floats(a: Airframe): void {
  const { enamel, alloy, labels } = a;
  // z, half beam, deck height, chine height, keel.
  const stations = [
    [-3.14, 0.176, 0.34, 0.175, 0.131], [-2.85, 0.216, 0.369, 0.133, 0.08],
    [-2.21, 0.267, 0.409, 0.086, 0.009], [-1.49, 0.322, 0.436, 0.021, -0.078],
    [-0.676, 0.366, 0.452, -0.045, -0.151], [-0.101, 0.38, 0.452, -0.068, -0.18],
    [-0.094, 0.38, 0.452, -0.163, -0.324], [1.01, 0.38, 0.452, -0.147, -0.312],
    [2.24, 0.356, 0.46, -0.11, -0.276], [2.91, 0.33, 0.478, -0.071, -0.222],
    [3.45, 0.279, 0.519, -0.004, -0.137], [3.96, 0.206, 0.572, 0.125, -0.009],
    [4.32, 0.129, 0.625, 0.283, 0.153], [4.545, 0.065, 0.663, 0.42, 0.336],
    [4.655, 0.009, 0.659, 0.546, 0.53],
  ] as const;
  for (const s of signs) {
    const x = 1.36 * s;
    const p = (dx: number, y: number, z: number) => V(x + dx * s, y, z);
    for (const side of signs) {
      const normal = V(s * side, 0, 0);
      const rows = stations.map(([z, w, deck, chine, keel]) => {
        const q = (u: number, y: number) => p(u * side * w, y, z);
        const k = Math.min(1, (deck - chine) / 0.31);
        return [
          q(0, keel), q(0.60, keel + 0.705 * (chine - keel)), q(0.961, chine), q(1, chine + 0.022),
          q(1, deck - 0.279 * k), q(1, deck - 0.256 * k), q(1, deck - 0.094 * k),
          q(1, deck - 0.063 * k), q(1.01, deck - 0.041 * k), q(0.92, deck - 0.006), q(0, deck),
        ];
      });
      const panel = (i: number, j: number, color: number) => {
        const g = gridSurface(rows.map((r) => r.slice(i, j + 1)), normal);
        (color === aluminum ? alloy : enamel).add(color, g, side > 0 ? 1 : 0.82);
      };
      panel(0, 3, slate);
      panel(3, 4, aluminum);
      panel(4, 5, cream);
      panel(5, 6, petrol);
      panel(6, 7, red);
      panel(7, 8, rubber);
      panel(8, 10, aluminum);
      for (const row of [rows[0]!, rows.at(-1)!]) {
        const centre = row.map((v) => V(x, v.y, v.z));
        enamel.add(slate, gridSurface([row, centre], fore));
      }
      alloy.tube(aluminum, rows.slice(7).map((r) => r[2]!), 0.016, 5);
      const loc = (u: number, v: number) => {
        const z = 1.637 + s * side * (0.5 - u) * 1.73;
        const i = z < 1.01 ? 6 : z < 2.24 ? 7 : 8;
        const t = (z - stations[i]![0]) / (stations[i + 1]![0] - stations[i]![0]);
        return rows[i]![5]!.clone().lerp(rows[i + 1]![5]!, t).addScaledVector(normal, 0.004).add(V(0, v * 0.162, 0));
      };
      labels.push({ id: 'float', normal, at: loc, nx: 6 });
    }
    const bollard = (z: number, y: number) => {
      alloy.tube(slate, [p(0, y, z), p(0, y + 0.085, z)], 0.036);
      alloy.tube(bright, [p(0, y + 0.084, z - 0.154), p(0, y + 0.084, z + 0.154)], 0.024);
      enamel.add(slate, box(p(0, y, z), 0.109, 0.024, 0.22));
    };
    bollard(-2.515, 0.392);
    bollard(3.55, 0.533);
    // Anti-slip tread panels, deck hardware and inspection ports.
    for (const z of [-0.638, 0.39, 1.403]) {
      enamel.add(slate, box(p(0.059, 0.451, z), 0.465, 0.018, 0.923));
      for (let i = 0; i < 11; i++) alloy.add(0x6c8081, box(p(0.057, 0.462, z - 0.394 + i * 0.079), 0.4, 0.009, 0.023));
    }
    for (const [z, y] of [[2.952, 0.482], [-1.744, 0.433]] as const) {
      alloy.add(slate, oval(p(0, y, z), 0.17, 0.034, 0.17));
      alloy.add(aluminum, oval(p(0, y + 0.01, z), 0.145, 0.035, 0.145));
      enamel.add(rubber, box(p(0, y + 0.044, z), 0.035, 0.013, 0.117));
    }
    // Raked water rudders, tiller heads, connecting bar, and lift cables.
    const rudder = [
      [0.322, -3.199, -3.297], [0.069, -3.203, -3.572], [-0.18, -3.28, -3.677],
      [-0.287, -3.345, -3.617], [-0.318, -3.425, -3.553],
    ] as const;
    const blade = (dx: number) => rudder.map(([y, z, end]) => [p(dx, y, z), p(dx, y, end)]);
    const left = blade(-0.021), right = blade(0.021);
    for (const side of [left, right]) enamel.add(petrol, gridSurface(side, V(s, 0, 0)));
    for (const j of [0, 1]) alloy.add(bright, gridSurface(rudder.map((_, i) => [left[i]![j]!, right[i]![j]!]), fore));
    alloy.tube(aluminum, [p(0, 0.481, -3.233), p(0, -0.032, -3.233)], 0.036);
    alloy.tube(slate, [p(0, 0.285, -3.01), p(0, 0.285, -3.273)], 0.046);
    alloy.tube(slate, [p(0, 0.475, -3.233), p(-0.114, 0.475, -3.391)], 0.023);
    alloy.tube(slate, [p(-0.098, 0.467, -3.36), V(s * 0.48, 1.79, -2.047)], 0.009, 4);
    // Two cross-braced trestles attach the floats to the hull.
    for (const z of [-1.21, 2.156]) {
      const attach = V(s * 0.715, 1.462, z < 0 ? -0.822 : 1.801);
      const deck = p(-0.074, 0.463, z);
      enamel.tube(cream, [deck, attach], 0.073, 8);
      alloy.add(slate, oval(attach, 0.124, 0.122, 0.149, 8));
      alloy.add(slate, oval(deck, 0.123, 0.103, 0.143, 8));
      alloy.tube(aluminum, [deck, V(-s * 0.572, 1.345, attach.z)], 0.014, 5);
      alloy.tube(aluminum, [deck, V(s * 0.684, 1.428, 0.305)], 0.045);
    }
    for (const z of [-0.808, 1.789]) {
      for (const d of [-0.185, 0.185]) {
        alloy.tube(aluminum, [p(-0.384, 0.771, z + d), p(-0.381, 1.582, z + d), p(-0.576, 1.66, z + d)], 0.026);
      }
      for (const y of [0.803, 1.221]) {
        enamel.add(petrol, box(p(-0.323, y, z), 0.253, 0.042, 0.484));
        alloy.add(aluminum, box(p(-0.19, y, z), 0.031, 0.043, 0.485));
        enamel.add(gold, box(p(-0.236, y + 0.023, z), 0.021, 0.006, 0.458));
      }
    }
  }
  for (const z of [-1.21, 2.156]) alloy.tube(slate, [V(-1.325, 0.48, z), V(1.325, 0.48, z)], 0.047);
  alloy.tube(slate, [V(-1.264, 0.474, -3.391), V(1.264, 0.474, -3.391)], 0.018);
}
// The cabin uses a baked, warm fill. A face below the wing would otherwise
// disappear into shadow, particularly through the smoked windscreen.
function interior(a: Airframe): void {
  const room = a.cabin;
  const leather = 0x19515a, piping = 0xaf7743, headrest = 0xda975a;
  room.add(0x1e2c2f, box(V(0, 1.56, 0.50), 1.42, 0.06, 3.97));
  room.add(0x3d3937, block(1.71, 1.61, 0.07, 0, 2.41, -1.43));
  room.add(0x514842, box(V(0, 3.24, 0.585), 1.62, 0.05, 4.08));
  for (const s of signs) {
    const x = s * 0.443;
    for (const z of [-0.91, -0.055, 0.80, 1.829]) {
      room.add(leather, block(0.579, 0.154, 0.524, x, 1.949, z));
      room.add(leather, block(0.587, 0.712, 0.134, x, 2.263, z - 0.236));
      room.add(piping, block(0.482, 0.565, 0.071, x, 2.312, z - 0.176));
      room.add(leather, block(0.389, 0.152, 0.152, x, 2.65, z - 0.242));
      room.add(headrest, block(0.362, 0.18, 0.127, x, 2.672, z - 0.189, 3, 12));
      room.add(0x73442f, box(V(x, 2.602, z - 0.113), 0.31, 0.012, 0.02));
    }
    // Map light and hand rail.
    room.add(0xb67e41, box(V(s * 0.77, 3.148, 0.396), 0.038, 0.034, 3.597));
    room.add(0xffdd93, box(V(s * 0.68, 3.189, 1.827), 0.127, 0.027, 0.238));

    room.add(0x343f42, block(0.713, 0.406, 0.569, s * 0.355, 2.244, 2.837));
    room.tube(slate, [V(x, 2.21, 2.577), V(x, 2.29, 2.317)], 0.034);
    const hand = (t: number) => V(x + 0.162 * Math.cos(t), 2.372 + 0.098 * Math.sin(t), 2.298);
    room.tube(rubber, seq(10, (i) => hand(2.54 + i * 0.478)), 0.021);
  }

  // Captain in the port seat, hands on the yoke, bronze aviators and a
  // padded headset with a boom mic. Clothes and cap echo the hull colours.
  const seat = 0.443;
  const p = (dx: number, y: number, z: number) => V(seat + dx, y, z);
  const skin = 0xc27b50, darkHair = 0x39291f;
  room.add(petrol, oval(p(0, 2.291, 1.884), 0.228, 0.386, 0.161, 12));
  room.add(0xf1dab2, oval(p(0, 2.549, 1.943), 0.135, 0.137, 0.119, 8));
  room.add(skin, oval(p(0, 2.677, 1.948), 0.075, 0.148, 0.089));
  room.add(darkHair, oval(p(0, 2.852, 1.914), 0.143, 0.188, 0.129, 12));
  room.add(skin, oval(p(0, 2.821, 1.987), 0.136, 0.181, 0.152, 14));
  room.add(skin, oval(p(0, 2.786, 2.138), 0.034, 0.037, 0.029, 7));
  room.add(0x713830, oval(p(0, 2.732, 2.114), 0.042, 0.009, 0.009, 6));
  room.add(cream, oval(p(0, 2.965, 1.954), 0.151, 0.094, 0.182, 12));
  room.add(petrol, oval(p(0, 2.918, 2.065), 0.155, 0.024, 0.178, 12));
  room.add(red, oval(p(0, 2.957, 2.133), 0.029, 0.025, 0.008, 7));
  room.tube(gold, [p(-0.029, 2.861, 2.139), p(0.029, 2.861, 2.139)], 0.005, 4);
  for (const s of signs) {
    room.add(gold, oval(p(s * 0.066, 2.852, 2.126), 0.061, 0.043, 0.022, 9));
    room.add(0x102738, oval(p(s * 0.066, 2.851, 2.131), 0.057, 0.039, 0.024, 9));
    room.add(0x90bfc7, oval(p(s * 0.064, 2.86, 2.155), 0.033, 0.007, 0.003, 5));
    room.tube(gold, [p(s * 0.112, 2.862, 2.125), p(s * 0.129, 2.864, 1.97)], 0.006, 4);
    room.add(rubber, oval(p(s * 0.143, 2.809, 1.961), 0.044, 0.092, 0.074, 9));
    room.add(0x658978, oval(p(s * 0.163, 2.803, 1.965), 0.035, 0.075, 0.063, 8));
    room.tube(rubber, [p(s * 0.166, 2.868, 1.96), p(s * 0.139, 2.996, 1.964), p(s * 0.088, 3.042, 1.965), p(0, 3.06, 1.965)], 0.019);
    room.tube(0x223337, [p(s * 0.16, 2.556, 1.862), p(s * 0.138, 2.513, 2.034), p(s * 0.067, 2.285, 2.062)], 0.028);
    room.tube(petrol, [p(s * 0.131, 2.526, 1.89), p(s * 0.236, 2.443, 1.991), p(s * 0.238, 2.237, 2.097)], 0.077);
    room.tube(gold, [p(s * 0.222, 2.31, 2.048), p(s * 0.224, 2.334, 2.039)], 0.089, 7);
    room.tube(skin, [p(s * 0.238, 2.237, 2.097), p(s * 0.168, 2.371, 2.29)], 0.044, 7);
    room.add(skin, oval(p(s * 0.16, 2.37, 2.295), 0.047, 0.061, 0.053, 8));
  }
  room.tube(rubber, [p(0.174, 2.795, 2.001), p(0.172, 2.736, 2.065), p(0.042, 2.731, 2.172)], 0.008, 5);
  room.add(rubber, oval(p(0.04, 2.731, 2.168), 0.029, 0.019, 0.014, 7));
}

type CabinPose = ReturnType<typeof flightAt>;

/** The moving parts of the panel are the first vertices of the cabin draw.
 * Move three pointers and scroll the two cards and number drums by their
 * texture coordinates. No canvas redraw or material changes during a flight. */
function instruments(room: Finish) {
  const { speed, attitude, altitude, heading, tach, axis, horizon, compass, cardY, digitX } = PANEL;
  const xyz: number[] = [], uv: number[] = [], rgb: number[] = [], index: number[] = [];
  const vertex = (x: number, y: number, d: number, color: number) => {
    const i = xyz.length / 3;
    xyz.push(0.699 - 1.398 * x / 1024, 2.705 - 0.235 * y / 184, 3.052 - 0.068 * y / 184 - d);
    uv.push(0.91, 0.25);
    new THREE.Color(color).toArray(rgb, i * 3);
    return i;
  };
  const rect = (x: number, y: number, w: number, h: number, d: number, color = 0xffffff) => {
    const first = vertex(x, y, d, color);
    vertex(x + w, y, d, color);
    vertex(x, y + h, d, color);
    vertex(x + w, y + h, d, color);
    index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
    return first;
  };
  const pointer = (color: number) => {
    const i = vertex(1, 0, 0, color);
    vertex(0, 1, 0, color);
    vertex(0, 0, 0, color);
    index.push(i, i + 2, i + 1);
    return i;
  };
  const revs = pointer(0xffba39), speedHand = pointer(0xffe989), height = pointer(0xfff3d1);
  const movingHands = xyz.length / 3;
  const unit = seq(40, (i) => ({ x: Math.cos(i * TAU / 40), y: Math.sin(i * TAU / 40) }));
  const disc = (x: number, r: number, depth = 0.001, color = 0xffffff, stride = 1) => {
    const i = vertex(x, axis, depth, color);
    const count = unit.length / stride;
    for (let j = 0; j < count; j++) {
      const v = unit[j * stride]!;
      vertex(x + v.x * r, axis + v.y * r, depth, color);
      index.push(i, i + 1 + (j + 1) % count, i + 1 + j);
    }
    return i;
  };
  const gyro = disc(attitude, 51), track = disc(heading, 55);
  const drum = (x: number, y: number) => rect(x - 16.5, y - 8, 11, 16, 0.005);
  const drums = (x: number) => [drum(x, axis + 16), drum(x + 11, axis + 16), drum(x + 22, axis + 16)];
  const knots = drums(speed), feet = drums(altitude), degrees = drums(heading);
  const moving = xyz.length / 3;
  for (const x of [speed, altitude, tach]) {
    disc(x, 5.8, 0.0035, 0x14202b, 4);
    disc(x, 3.9, 0.004, 0xc0c8bc, 4);
  }
  // Fixed miniature aircraft and the heading index sit above the cards.
  for (const s of [-1, 1]) {
    rect(attitude + 23 * s - 13, axis - 3.3, 26, 7.5, 0.002, rubber);
    rect(attitude + 12 * s - 3, axis, 6, 9, 0.002, rubber);
    rect(attitude + 23 * s - 12, axis - 2, 24, 5, 0.003, gold);
    rect(attitude + 12 * s - 2, axis, 4, 8, 0.003, gold);
  }
  rect(attitude - 3, axis - 3, 6, 6, 0.003, gold);
  rect(heading - 2, axis - 17, 4, 22, 0.003, gold);
  rect(heading - 17, axis - 6, 34, 4, 0.003, gold);
  const panel = rect(0, 0, 1024, 184, 0);
  const faces = new THREE.BufferGeometry();
  faces.setIndex(index);
  faces.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  faces.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  faces.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  faces.computeVertexNormals();

  room.add(rubber, block(1.453, 0.046, 0.13, 0, 2.713, 3.042, 4, 14));
  room.add(slate, block(1.421, 0.248, 0.143, 0, 2.582, 3.133));
  const idle = room.geometry();
  const plain = new THREE.Float32BufferAttribute(new Float32Array(2 * idle.getAttribute('position').count), 2);
  for (let i = 0; i < plain.count; i++) plain.setXY(i, 0.91, 0.25);
  idle.setAttribute('uv', plain);
  const geometry = mergeGeometries([faces, idle])!;
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const map = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const pixel = (i: number, x: number, y: number) => map.setXY(i, x / 1024, 1 - y / 384);
  const sample = (i: number, x: number, y: number, w: number, h: number) => {
    pixel(i, x, y);
    pixel(i + 1, x + w, y);
    pixel(i + 2, x, y + h);
    pixel(i + 3, x + w, y + h);
  };
  sample(panel, 0, 0, 1024, 184);
  const readout = (ids: number[], n: number) => {
    for (let j = 2; j >= 0; j--) {
      sample(ids[j]!, digitX + 36 * (n % 10) + 4, cardY - 18, 28, 36);
      n = Math.floor(n / 10);
    }
  };
  const roll = (i: number, x: number, y: number, r: number, angle: number) => {
    const c = Math.cos(angle) * r, s = Math.sin(angle) * r;
    pixel(i, x, y);
    for (let j = 0; j < unit.length; j++) {
      const v = unit[j]!;
      pixel(i + j + 1, x + v.x * c - v.y * s, y + v.x * s + v.y * c);
    }
  };
  const place = (i: number, x: number, y: number) => pos.setXYZ(i, 0.699 - 1.398 * x / 1024, 2.705 - 0.235 * y / 184, 3.049 - 0.068 * y / 184);
  const aim = (i: number, x: number, a: number) => {
    const c = Math.cos(a), s = Math.sin(a);
    place(i, x + 54 * c, axis + 54 * s);
    place(i + 1, x - 8 * c - 4 * s, axis - 8 * s + 4 * c);
    place(i + 2, x - 8 * c + 4 * s, axis - 8 * s - 4 * c);
  };

  let last = -1;
  function show(rpm: number, pose?: CabinPose) {
    if (rpm === last && !pose) return;
    last = pose ? -1 : rpm;
    // The flight path has no wind field. Use its speed as the airspeed proxy.
    const kt = (pose?.speed ?? 0) * (3600 / 1852);
    const ft = Math.max(0, (pose?.y ?? WATER_Y) - WATER_Y) / 0.3048;
    // World north is -z, and aviation bearings increase clockwise.
    const bearing = Math.PI - (pose?.heading ?? WESTWIND[0].heading);
    aim(revs, tach, instrumentArc(rpm / 2500));
    aim(speedHand, speed, instrumentArc(kt / 160));
    aim(height, altitude, TAU * (ft / 1000 - 0.25));
    roll(gyro, horizon, cardY - (pose?.pitch ?? 0) * 1.6 * 180 / Math.PI, 51, -(pose?.bank ?? 0));
    roll(track, compass, cardY, 55, bearing);
    readout(knots, Math.round(kt));
    readout(feet, Math.round(ft));
    readout(degrees, Math.round(bearing * 180 / Math.PI) % 360);
    pos.clearUpdateRanges();
    pos.addUpdateRange(0, 3 * movingHands);
    pos.needsUpdate = true;
    map.clearUpdateRanges();
    map.addUpdateRange(2 * movingHands, 2 * (moving - movingHands));
    map.needsUpdate = true;
  }
  return { geometry, show };
}

// Lenses and their soft translucent shells share a draw. The anti-collision
// light has its own pulse, independent of the steady port and starboard lamps.
function lights(a: Airframe) {
  const steady: THREE.BufferGeometry[] = [], beacon: THREE.BufferGeometry[] = [];
  const lens = (parts: THREE.BufferGeometry[], center: Point, color: number, r: number) => {
    const c = new THREE.Color(color);
    for (const [scale, alpha] of [[1, 1], [1.45, 0.091], [2.18, 0.032], [3.35, 0.011]] as const) {
      const size = r * scale;
      const g = oval(center, size, size, size, 9);
      g.deleteAttribute('uv');
      const rgba = new Float32Array(4 * g.getAttribute('position').count);
      for (let i = 0; i < rgba.length; i += 4) {
        const ny = g.getAttribute('normal').getY(i / 4);
        const light = scale === 1 ? 1.21 + 0.86 * ny : 1;
        const reflection = scale === 1 ? Math.max(0, ny - 0.64) * 1.28 : 0;
        rgba[i] = c.r * light + reflection;
        rgba[i + 1] = c.g * light + reflection;
        rgba[i + 2] = c.b * light + reflection;
        rgba[i + 3] = alpha;
      }
      g.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
      parts.push(g);
    }
  };
  for (const s of signs) {
    const p = V(s * 7.713, 3.739, 1.261);
    a.alloy.add(slate, oval(V(s * 7.63, 3.738, 1.161), 0.11, 0.084, 0.207));
    lens(steady, p, s > 0 ? 0xff1107 : 0x04ff41, 0.073);
    const lamp = wing(false, 3.488 * s, 0, 1);
    a.enamel.add(petrol, oval(lamp, 0.204, 0.092, 0.073));
    a.alloy.add(aluminum, oval(lamp.clone().add(V(0, 0, 0.029)), 0.147, 0.075, 0.061, 9));
    lens(steady, lamp.add(V(0, 0, 0.081)), 0xffe5bc, 0.068);
  }
  lens(steady, V(0, 3.029, -5.704), 0xfff4de, 0.044);
  lens(beacon, V(0, 4.781, -5.27), 0xff1908, 0.066);
  const lit = (parts: THREE.BufferGeometry[], name: string) => {
    const m = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false,
    }));
    m.name = name;
    m.renderOrder = 4;
    return m;
  };
  return { positions: lit(steady, 'Position lights'), beacon: lit(beacon, 'Anti-collision beacon') };
}

export function buildFloatplane() {
  const a = new Airframe();
  fuselage(a);
  wings(a);
  fin(a);
  engine(a);
  floats(a);
  interior(a);
  const { positions, beacon } = lights(a);

  const group = new THREE.Group();
  group.name = 'Westwind Air • C-WZ07';
  const part = (name: string, finish: Finish, params: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.Mesh(finish.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...params }));
    m.material.forceSinglePass = true;
    m.castShadow = m.receiveShadow = !params.transparent;
    m.name = name;
    group.add(m);
  };
  part('Airframe', a.enamel, { roughness: 0.34, metalness: 0.08 });
  part('Hardware', a.alloy, { roughness: 0.25, metalness: 0.65 });
  part('Glazing', a.glass, { side: THREE.FrontSide, roughness: 0.09, metalness: 0.14, opacity: 0.34, transparent: true, depthWrite: false });
  const panel = instruments(a.cabin);
  const inside = new THREE.Mesh(panel.geometry, new THREE.MeshBasicMaterial({ vertexColors: true, map: instrumentFaces() }));
  inside.name = 'Passenger cabin';
  group.add(inside);
  const transfers = markings(a.labels);
  group.add(transfers);

  const prop = propeller(), blur = propWash();
  group.add(prop, blur, positions, beacon);
  let last = 0, angle = -0.65;
  function update(seconds: number, throttle: number, night: number, pose?: CabinPose): void {
    inside.material.color.setRGB(0.82 - night * 0.31, 0.755 - night * 0.495, 0.705 - night * 0.59);
    const rpm = propellerRPM(throttle);
    positions.material.color.setScalar(0.81 + 1.5 * night + Math.min(1, throttle * 6) * 2.2);
    beacon.visible = rpm > 0;
    const pulse = Math.pow(0.5 + 0.5 * Math.cos(seconds * TAU / 1.34), 29);
    beacon.material.color.setScalar(0.4 + 18 * pulse);
    panel.show(rpm, pose);
    const amount = THREE.MathUtils.smoothstep(rpm, 60, 1000);
    const dt = Math.max(0, seconds - last);
    last = seconds;
    angle = (angle - dt * rpm * TAU / 60) % TAU;
    prop.rotation.z = angle;
    prop.material.opacity = 1 - 0.959 * amount;
    blur.rotation.z = angle;
    blur.material.opacity = amount;
    blur.visible = amount > 0;
  }
  update(0, 0, 0);
  function dispose() {
    transfers.material.map!.dispose();
    inside.material.map!.dispose();
    for (const obj of group.children) if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      obj.material.dispose();
    }
  }
  return { group, update, dispose };
}
