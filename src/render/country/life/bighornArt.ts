// A winter coat in sections, from the dock of the tail to the nose. In the
// bind pose the sheep looks along +z. Lengths are in metres on the ram.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, TAU } from '../../../core/math';
import { Rng } from '../../../core/rng';

const V = THREE.Vector3;
export const BODY = 0, NECK = 1, HEAD = 2, JAW = 3, TAIL = 4, EAR = 5, EYE = 7, LEG = 9;
export const pivots = [
  new V(0, 0.78, 0), new V(0, 0.865, 0.315), new V(0, 1.207, 0.738),
  new V(0, 1.135, 0.78), new V(0, 0.93, -0.544),
  new V(-0.083, 1.241, 0.67), new V(0.083, 1.241, 0.67),
  new V(-0.102, 1.196, 0.846), new V(0.102, 1.196, 0.846),
];

/** Shoulder, elbow, carpus, fetlock, sole. At the back, hip, stifle and hock
 * replace the first three. Both the skin and the gait use these landmarks. */
export function legPoints(i: number): THREE.Vector3[] {
  const s = i % 2 ? 1 : -1;
  return i < 2 ? [
    new V(s * 0.139, 0.861, 0.317), new V(s * 0.143, 0.608, 0.214),
    new V(s * 0.142, 0.325, 0.363), new V(s * 0.136, 0.096, 0.33), new V(s * 0.136, 0, 0.365),
  ] : [
    new V(s * 0.132, 0.843, -0.379), new V(s * 0.134, 0.563, -0.227),
    new V(s * 0.128, 0.327, -0.504), new V(s * 0.128, 0.101, -0.454), new V(s * 0.128, 0, -0.418),
  ];
}

// The same small swatch on both animals. Guard hairs follow u, wavy and
// broken into dark clumps. On the horns v runs along the keratin fibres.
const SIDE = 384;
const WOOL = [0.02, 0.64], HORN = [0.68, 0.93], PLAIN = [0.977, 0.977];
const increments = (t: number, count: number) => t * count + 0.36 * Math.sin(t * 9) + 0.17 * Math.sin(t * 37);
function swatch(): THREE.DataTexture {
  const data = new Uint8Array(SIDE * SIDE * 4);
  const rng = new Rng(16043);
  const grain = new Float32Array(256 * 256);
  for (let i = 0; i < grain.length; i++) grain[i] = rng.range(-1, 1);
  const rings = Array.from({ length: SIDE }, (_, i) => increments(i / SIDE, 31));
  function noise(x: number, y: number): number {
    const a = Math.floor(x), b = Math.floor(y);
    const u = a & 255, v = (a + 1) & 255, l = (b & 255) << 8, h = ((b + 1) & 255) << 8;
    const p = grain[l + u]!, q = grain[h + u]!;
    const lower = p + (grain[l + v]! - p) * (x - a), upper = q + (grain[h + v]! - q) * (x - a);
    return lower + (upper - lower) * (y - b);
  }
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const v = j / SIDE;
    let light = 1;
    if (v < 0.66) {
      const bend = j + 2.4 * noise(i / 19, j / 24) + 0.73 * noise(i / 9, j / 7);
      light = 0.81 + 0.19 * noise(i / 5.7, bend) + 0.12 * noise(i / 11, bend / 2.8)
        + 0.057 * noise(i / 33, bend / 9) + 0.093 * noise(i, j);
    } else if (v < 0.95) {
      const growth = rings[i]! + 0.22 * noise(i / 21, j / 12);
      const crease = Math.abs(growth - Math.round(growth));
      light = 0.75 + 0.12 * noise(i / 21, j) + 0.11 * noise(i / 3.5, j / 11)
        - 0.28 * (1 - smoothstep(0.02, 0.15, crease)) + 0.17 * (1 - smoothstep(0, 0.15, Math.abs(crease - 0.24)));
    }
    const k = 4 * (i + j * SIDE);
    data[k] = data[k + 1] = data[k + 2] = Math.round(clamp(light, 0, 1) * 255);
    data[k + 3] = 255;
  }
  const t = new THREE.DataTexture(data, SIDE, SIDE);
  t.name = 'Bighorn · guard hairs and horn';
  t.generateMipmaps = true;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

export function bighornMaterial(): THREE.MeshStandardMaterial {
  const map = swatch();
  return new THREE.MeshStandardMaterial({
    name: 'bighorn', vertexColors: true, map, bumpMap: map, bumpScale: 0.0024, roughness: 0.84,
  });
}

type Bind = number | [number, number, number];
type Tint = number | THREE.Color;
type Point = [number, number, number, Tint, Bind];
const tint = (c: Tint) => new THREE.Color(c);
const mix = (a: Tint, b: Tint, t: number) => tint(a).lerp(tint(b), t);
const sq = (x: number) => x * x;

/** A closed skin on successive rings. The last point repeats the first for
 * the UV seam. Smooth the two sides of the seam together after indexing. */
class Hide {
  readonly p: number[] = [];
  readonly c: number[] = [];
  readonly uv: number[] = [];
  readonly index: number[] = [];
  readonly joints: number[] = [];
  readonly weights: number[] = [];
  readonly seams: number[] = [];

  vertex([x, y, z, col, link]: Point, u: number, v: number): number {
    const id = this.p.length / 3;
    this.p.push(x, y, z);
    const color = tint(col);
    this.c.push(color.r, color.g, color.b);
    this.uv.push(u, v);
    const [a, b, t] = typeof link === 'number' ? [link, 0, 0] : link;
    this.joints.push(a, b, 0, 0);
    this.weights.push(1 - t, t, 0, 0);
    return id;
  }

  loft(n: number, sides: number, at: (i: number, a: number) => Point, band = WOOL,
    omit?: (i: number, j: number) => boolean, rim?: number[]): number[] {
    const rows: number[] = [];
    const w = sides + 1;
    let prev = 0;
    for (let i = 0; i <= n; i++) {
      const first = this.p.length / 3;
      rows.push(first);
      let x = 0, y = 0, z = 0;
      const u = i / n;
      const seam = at(i, 0);
      for (let j = 0; j <= sides; j++) {
        const p = j === 0 || j === sides ? seam : at(i, j / sides * TAU);
        const k = this.vertex(p, u, lerp(band[0]!, band[1]!, j / sides));
        if (j < sides) {
          x += p[0]; y += p[1]; z += p[2];
          if (i > 0 && !omit?.(i - 1, j)) {
            const a = prev + j;
            this.index.push(a, a + 1, k, a + 1, k + 1, k);
          }
        }
      }
      this.seams.push(first, first + w - 1);
      if (i === 0 && rim) {
        for (let j = 0; j < sides; j++) this.seams.push(first + j, rim[j]!);
      } else if (i === 0 || i === n) {
        const cap = this.vertex([x / sides, y / sides, z / sides, seam[3], seam[4]], u, band[0]!);
        for (let j = 0; j < sides; j++) {
          const a = first + j;
          if (i === 0) this.index.push(cap, a + 1, a);
          else this.index.push(cap, a, a + 1);
        }
      }
      prev = first;
    }
    return rows;
  }

  oval(bone: Bind, col: Tint, x: number, y: number, z: number, rx: number, ry: number, rz: number, tilt = 0, sides = 9): void {
    const rings = Math.ceil(sides * 0.53);
    this.loft(rings, sides, (i, a) => {
      const t = (i / rings - 0.5) * 2.78;
      const dx = rx * Math.cos(t) * Math.cos(a), dz = rz * Math.sin(t);
      return [x + dx * Math.cos(tilt) + dz * Math.sin(tilt), y + ry * Math.cos(t) * Math.sin(a),
        z + dz * Math.cos(tilt) - dx * Math.sin(tilt), col, bone];
    }, PLAIN);
  }

  /** Sweep a taper along a curve. Section x is the projection of the guide
   * onto its normal plane, keeping the horn's keel on the outside of the curl. */
  sweep(path: number[][], guide: THREE.Vector3, resolution: number, sides: number,
    profile: (t: number, a: number, radius: number) => [number, number, Tint, Bind], band = PLAIN): void {
    const axis = new THREE.CatmullRomCurve3(path.map(([x, y, z]) => new V(x, y, z)), false, 'catmullrom');
    const centre = new V(), u = new V(), v = new V();
    let radius = 0;
    this.loft(resolution, sides, (i, a) => {
      const t = i / resolution;
      if (a === 0) {
        axis.getPoint(t, centre);
        const dir = axis.getTangent(t);
        u.copy(guide).addScaledVector(dir, -dir.dot(guide)).normalize();
        v.crossVectors(dir, u);
        const k = t * (path.length - 1), j = Math.min(path.length - 2, Math.floor(k));
        radius = lerp(path[j]![3]!, path[j + 1]![3]!, k - j);
      }
      const [du, dv, color, bone] = profile(t, a, radius);
      return [centre.x + du * u.x + dv * v.x, centre.y + du * u.y + dv * v.y,
        centre.z + du * u.z + dv * v.z, color, bone];
    }, band);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.joints, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weights, 4));
    g.setIndex(this.index);
    g.computeVertexNormals();
    const n = g.getAttribute('normal');
    for (let i = 0; i < this.seams.length; i += 2) {
      const a = this.seams[i]!, b = this.seams[i + 1]!;
      const v = new V().fromBufferAttribute(n, a).add(new V().fromBufferAttribute(n, b)).normalize();
      n.setXYZ(a, v.x, v.y, v.z);
      n.setXYZ(b, v.x, v.y, v.z);
    }
    return g;
  }
}

const CREAM = 0xffeed4, BONE = 0xece0c8, SHALE = 0x48382f;
const X = new V(1, 0, 0), Y = new V(0, 1, 0);

// The shoulder and hip openings are rectangular in the section grid. Walk
// each border from the outermost point in the same order as the leg rings.
function limbRim(i: number, rows: number[]): number[] {
  const z = i < 2 ? 12 : 4;
  const side = i % 2 ? 1 : -1;
  const rim: number[] = [];
  const edge = (r: number, a: number) => rim.push(rows[z + r * side]! + 12 + (6 + a) * side);
  for (let r = 0; r < 2; r++) edge(r, 2);
  for (let a = 2; a > -4; a--) edge(2, a);
  for (let r = 2; r > -2; r--) edge(r, -4);
  for (let a = -4; a < 2; a++) edge(-2, a);
  for (let r = -2; r < 0; r++) edge(r, 2);
  return rim;
}

function coat(g: Hide, ram: boolean, young: boolean): void {
  // z, centre, breadth, back, belly, sweep of nape and chin. Carry the
  // continuous back from the dock over the withers and up to the poll.
  const sections = [
    [-0.612, 0.827, 0.037, 0.052, 0.065],
    [-0.587, 0.821, 0.109, 0.104, 0.134],
    [-0.537, 0.804, 0.157, 0.174, 0.186],
    [-0.461, 0.791, 0.19, 0.219, 0.211],
    [-0.38, 0.785, 0.208, 0.234, 0.224],
    [-0.29, 0.781, 0.196, 0.224, 0.221],
    [-0.222, 0.778, 0.192, 0.218, 0.231],
    [-0.138, 0.771, 0.204, 0.222, 0.25],
    [-0.032, 0.766, 0.222, 0.23, 0.255],
    [0.072, 0.761, 0.234, 0.248, 0.253],
    [0.158, 0.764, 0.235, 0.261, 0.265],
    [0.241, 0.77, 0.233, 0.279, 0.26],
    [0.332, 0.778, 0.229, 0.277, 0.254],
    [0.421, 0.784, 0.218, 0.284, 0.229, 0.02, 0.044],
    [0.489, 0.808, 0.194, 0.278, 0.21, 0.044, 0.073],
    [0.53, 0.854, 0.188, 0.257, 0.203, 0.042, 0.078],
    [0.573, 0.919, 0.177, 0.213, 0.216, 0.063, 0.094],
    [0.611, 0.974, 0.164, 0.189, 0.193, 0.066, 0.095],
    [0.647, 1.022, 0.158, 0.168, 0.173, 0.081, 0.114],
    [0.685, 1.073, 0.152, 0.147, 0.156, 0.091, 0.113],
    [0.712, 1.117, 0.147, 0.133, 0.133, 0.095, 0.094],
    [0.733, 1.158, 0.133, 0.127, 0.126, 0.085, 0.083],
    [0.748, 1.194, 0.117, 0.115, 0.095, 0.068, 0.07],
    [0.759, 1.212, 0.087, 0.09, 0.074, 0.045, 0.054],
  ];
  const tawny = ram ? 0xa28b79 : young ? 0xd4b189 : 0xbca28a;
  const rows = g.loft(sections.length - 1, 24, (i, a) => {
    const [z, y, width, back, belly, rear = 0, front = 0] = sections[i]!;
    const up = Math.cos(a), side = -Math.sin(a);
    const neck = smoothstep(12, 20, i);
    const dip = 0.02 * Math.sin(19 * z + up * 2.3) * smoothstep(0.07, 0.38, z);
    const x = width * side * (1 - 0.115 * sq(up) + dip) * (ram ? 1 : 0.92 - 0.095 * neck);
    const h = y + up * (up > 0 ? back : belly * (ram ? 1 : 0.94));
    const white = smoothstep(-0.341, -0.477, z + 0.067 * up + 0.092 * sq(up));
    const shoulder = smoothstep(0.07, 0.58, z);
    const color = mix(tawny, ram ? 0x715441 : young ? 0xb79067 : 0x987860, shoulder)
      .lerp(tint(0x564234), 0.51 * smoothstep(0.69, 1, up))
      .lerp(tint(0xd3bda2), 0.32 * smoothstep(0.31, -0.37, up))
      .lerp(tint(0x715643), 0.68 * smoothstep(-0.34, -0.6, up))
      .lerp(tint(BONE), 0.85 * smoothstep(-0.51, -0.88, up))
      .lerp(tint(CREAM), white);
    const mantle = mix(ram ? 0x795f4d : young ? 0xbd926a : 0x9a7f66,
      ram ? 0x463429 : 0x74543e, 0.13 + 0.6 * sq(up) + 0.11 * Math.cos(3.2 * a - 1.7 * neck));
    color.lerp(mantle, smoothstep(12, 16, i));
    const bind: Bind = i < 12 ? BODY : i < 18 ? [BODY, NECK, smoothstep(12, 18, i)]
      : [NECK, HEAD, smoothstep(18, 23, i)];
    return [x, h, z - up * (up > 0 ? rear : front), color, bind];
  }, WOOL, (i, j) => ((i >= 2 && i < 6) || (i >= 10 && i < 14))
    && ((j >= 4 && j < 10) || (j >= 14 && j < 20)));
  for (let i = 0; i < 4; i++) leg(g, ram, young, i, limbRim(i, rows));
  // One continuous flow of guard hairs over shoulders and thighs, turning
  // down the leg towards the hoof. Shared edges sample the same fibres.
  for (let k = 0; k < g.p.length / 3; k++) {
    if (g.uv[k * 2 + 1]! > WOOL[1]!) continue;
    const x = g.p[3 * k]!, y = g.p[3 * k + 1]!, z = g.p[3 * k + 2]!;
    const axis = z > 0 ? 0.324 : -0.41;
    const fall = smoothstep(0.74, 0.41, y) * smoothstep(0.278, 0.12, Math.abs(z - axis));
    g.uv[2 * k] = lerp(0.41 + 0.45 * z + 0.12 * (y - 0.7), 0.41 + 0.45 * axis + 0.51 * (0.48 - y), fall);
    g.uv[2 * k + 1] = lerp(0.19 + 0.55 * (y - 0.56 - 0.68 * Math.max(0, z - 0.36)) + 0.16 * x,
      0.19 + 0.72 * (z - axis) + 0.37 * (Math.abs(x) - 0.13), fall);
  }

  // A compact dark tail framed by the white rump.
  g.sweep([[0, 0.923, -0.522, 0.034], [0, 0.901, -0.592, 0.047], [0, 0.827, -0.635, 0.034],
    [0, 0.767, -0.631, 0.007]], X, 7, 10, (t, a, r) =>
    [r * Math.cos(a), r * 0.69 * Math.sin(a), mix(0x665042, 0x362721, t), TAIL], WOOL);
}

// Cross sections through the moving muscle and tendon. The fetlock is
// narrower than the knee and the pastern rakes forward into the split toe.
function leg(g: Hide, ram: boolean, young: boolean, i: number, rim: number[]): void {
  const front = i < 2;
  const points = legPoints(i);
  const x = points[0]!.x;
  const foot = points[4]!;
  const base = LEG + i * 4;
  const links = (y: number): Bind => {
    const joint = front ? 0.608 : 0.563;
    if (y > 0.702) return [BODY, base, smoothstep(0.914, 0.702, y)];
    if (y > 0.432) return [base, base + 1, smoothstep(joint + 0.095, joint - 0.088, y)];
    if (y > 0.19) return [base + 1, base + 2, smoothstep(0.394, 0.262, y)];
    return [base + 2, base + 3, smoothstep(0.138, 0.062, y)];
  };
  const rings = front ? [
    [0.49, 0.313, 0.057, 0.075], [0.448, 0.326, 0.047, 0.059],
    [0.399, 0.348, 0.038, 0.051], [0.354, 0.354, 0.039, 0.047],
    [0.324, 0.357, 0.042, 0.048], [0.287, 0.354, 0.035, 0.037],
    [0.192, 0.341, 0.028, 0.033], [0.137, 0.336, 0.03, 0.035],
    [0.095, 0.33, 0.036, 0.042], [0.066, 0.351, 0.033, 0.039],
    [0.043, 0.35, 0.036, 0.035],
  ] : [
    [0.489, -0.391, 0.073, 0.122], [0.449, -0.428, 0.063, 0.094],
    [0.399, -0.464, 0.046, 0.072], [0.354, -0.49, 0.04, 0.058],
    [0.327, -0.496, 0.041, 0.049], [0.28, -0.486, 0.034, 0.036],
    [0.191, -0.466, 0.028, 0.032], [0.134, -0.458, 0.029, 0.035],
    [0.101, -0.454, 0.035, 0.041], [0.072, -0.441, 0.031, 0.04],
    [0.043, -0.435, 0.036, 0.034],
  ];
  // Fill each opening with the bulk of the shoulder blade or the haunch,
  // borrowing exactly the border's skin weights, colours and normals.
  const rows = 5;
  g.loft(rings.length - 1 + rows, rim.length, (k, a) => {
    const [y, z, width, depth] = rings[Math.max(0, k - rows)]!;
    const f = Math.sin(a) * Math.sign(x), s = Math.cos(a) * Math.sign(x);
    const back = smoothstep(0.1, 0.9, -f);
    const lateral = foot.x + s * width * (ram ? 1 : 0.89);
    const forward = z + f * depth * (ram ? 1 : 0.89);
    const c = mix(young ? 0xa48664 : 0x816752, 0xe0c9a5, 0.22 + 0.69 * back)
      .lerp(tint(SHALE), 0.59 * smoothstep(0.14, 0.02, Math.abs(y - 0.34)) * (1 - back))
      .lerp(tint(BONE), front ? 0 : smoothstep(0.21, 0.89, -f));
    if (k >= rows) return [lateral, y, forward, c, links(y)];
    const edge = rim[Math.round(a * rim.length / TAU)]!;
    const p = edge * 3, j = edge * 4;
    const h = g.p[p + 1]!;
    const t = k / rows;
    const weight = Math.sin(t * Math.PI) * smoothstep(0.526, 0.78, h);
    const blend = new THREE.Color().fromArray(g.c, p).lerp(c, smoothstep(0.22, 1, t));
    if (!front) blend.lerp(tint(CREAM), smoothstep(0.29, 0.93, -f) * Math.sin(t * Math.PI));
    const joint: Bind = k === 0 ? [g.joints[j]!, g.joints[j + 1]!, g.weights[j + 1]!]
      : k <= 3 ? [BODY, base, smoothstep(0, 3.4, k)] : [base, base + 1, 0.45];
    const spread = Math.min(0.026, 0.18 * Math.abs(forward - g.p[p + 2]!));
    return [lerp(g.p[p]!, lateral, t) + weight * (s * 0.044 + Math.sign(x) * 0.012), lerp(h, y, t),
      lerp(g.p[p + 2]!, forward, t) + weight * f * spread, blend, joint];
  }, WOOL, undefined, rim);
  for (const side of [-1, 1]) {
    const toe = [[0.066, -0.014, 0.015, 0.029], [0.055, -0.007, 0.021, 0.042],
      [0.016, 0.003, 0.022, 0.055], [0, 0, 0.019, 0.055]];
    g.loft(3, 10, (k, a) => {
      const [y, z, w, d] = toe[k]!;
      const f = Math.sin(a);
      return [foot.x + side * (0.022 + 0.007 * f) + w * Math.cos(a), y, foot.z + z + d * f,
        [0x897663, 0x503f34, 0x332a25, 0x211d1b][k]!, base + 3];
    }, PLAIN);
    g.oval(base + 3, 0x4b4139, foot.x + side * 0.019, 0.071, foot.z - 0.056, 0.011, 0.02, 0.014, 0, 6);
  }
}

function horn(g: Hide, s: number, ram: boolean, young: boolean): void {
  // From high on the frontal bone the horn sweeps back, clearing the
  // cheek on the return. The older, smoother tip turns out at eye level.
  const rings = ram ? [
    [0.054, 1.274, 0.799, 0.063], [0.079, 1.346, 0.791, 0.082],
    [0.118, 1.409, 0.737, 0.092], [0.161, 1.425, 0.637, 0.091],
    [0.185, 1.381, 0.548, 0.083], [0.205, 1.288, 0.484, 0.075],
    [0.219, 1.179, 0.496, 0.063], [0.228, 1.096, 0.557, 0.057],
    [0.239, 1.058, 0.652, 0.049], [0.271, 1.079, 0.747, 0.039],
    [0.311, 1.144, 0.788, 0.028], [0.339, 1.207, 0.788, 0.016],
    [0.357, 1.249, 0.77, 0.005],
  ] : young ? [
    [0.06, 1.284, 0.782, 0.034], [0.066, 1.335, 0.77, 0.032],
    [0.071, 1.372, 0.752, 0.023], [0.079, 1.393, 0.727, 0.009],
  ] : [
    [0.061, 1.285, 0.782, 0.041], [0.071, 1.343, 0.768, 0.043],
    [0.086, 1.404, 0.73, 0.033], [0.11, 1.454, 0.674, 0.024],
    [0.14, 1.483, 0.599, 0.013], [0.154, 1.49, 0.55, 0.003],
  ];
  // The ram has worn one tip a little shorter and blunter.
  if (ram && s < 0) rings[rings.length - 1] = [0.347, 1.227, 0.78, 0.012];
  for (const row of rings) row[0]! *= s;
  g.sweep(rings, X, ram ? 124 : young ? 12 : 40, ram ? 12 : 9, (t, a, r) => {
    const wear = smoothstep(0.67, 1, t);
    const age = increments(t, ram ? 31 : young ? 3 : 10);
    const high = Math.cos(a) * s;
    const groove = Math.cos(TAU * age + 0.47 * Math.sin(a * 2 + age * 0.27) + 0.34 * Math.sin(age * 0.72));
    const band = Math.pow(0.5 + 0.5 * Math.cos(1.37 * age + 0.5 * Math.sin(13.6 * t) + 0.23 * high), 7);
    const section = 1 + s * Math.cos(3 * a + 0.9 * t) * 0.096 - 0.03 * Math.sin(2 * a);
    const size = r * section * (1 - (0.036 + 0.022 * band - 0.025 * wear) * groove);
    const shell = mix(0x6a5546, 0xd4b998, 0.32 + 0.21 * high + 0.28 * Math.sin(t * 3.8))
      .lerp(tint(0x5c4838), 1 - smoothstep(0.02, 0.17, t))
      .lerp(tint(0x75573e), wear * 0.62).multiplyScalar(1 - 0.18 * groove - 0.21 * band);
    return [size * Math.cos(a) * 0.9, size * Math.sin(a), shell, HEAD];
  }, HORN);
}

function face(g: Hide, ram: boolean, young: boolean): void {
  const skull = [
    [0.623, 1.171, 0.056, 0.086, 0.08], [0.68, 1.19, 0.11, 0.123, 0.11],
    [0.739, 1.19, 0.13, 0.139, 0.167], [0.783, 1.179, 0.127, 0.15, 0.186],
    [0.808, 1.17, 0.123, 0.15, 0.195], [0.833, 1.163, 0.118, 0.147, 0.196],
    [0.853, 1.152, 0.11, 0.142, 0.194], [0.876, 1.141, 0.103, 0.139, 0.187],
    [0.903, 1.129, 0.092, 0.123, 0.18], [0.937, 1.106, 0.086, 0.114, 0.158],
    [0.969, 1.08, 0.082, 0.111, 0.119], [1.002, 1.052, 0.085, 0.1, 0.082],
    [1.029, 1.035, 0.086, 0.085, 0.066], [1.047, 1.019, 0.081, 0.077, 0.052],
    [1.059, 1.014, 0.074, 0.055, 0.046], [1.066, 1.012, 0.057, 0.036, 0.041],
    [1.07, 1.009, 0.034, 0.028, 0.03],
  ];
  g.loft(skull.length - 1, 28, (k, a) => {
    const [z, center, w, top, bottom] = skull[k]!;
    const s = Math.sin(a);
    const y = center + s * (s < 0 ? bottom : top);
    const orbital = Math.exp(-sq((z - 0.845) / 0.06));
    const brow = orbital * Math.exp(-sq((y - 1.225) / 0.023));
    const eye = sq((z - 0.85) / 0.07) + sq((y - 1.19) / 0.046);
    const hollow = smoothstep(1.55, 0.16, eye);
    const x = Math.cos(a) * (w * (1 - 0.074 * s) + 0.017 * brow - 0.008 * hollow);
    const bridge = smoothstep(0.51, 1, s) * smoothstep(0.727, 0.893, z);
    const ivory = smoothstep(0.942, 1.012, z - 0.031 * s + 0.009 * Math.sin(a * 4));
    const color = mix(ram ? 0x8d6b51 : young ? 0xc69c70 : 0xad8662, SHALE, 0.78 * bridge)
      .lerp(tint(0xbda386), 0.73 * smoothstep(-0.04, -0.64, s))
      .lerp(tint(0x493022), 0.71 * Math.exp(-sq((y - 1.17 + 1.11 * (z - 0.855)) / 0.022)))
      .lerp(tint(0x36251c), hollow)
      .lerp(tint(0xc5a882), 0.93 * brow)
      .lerp(tint(CREAM), ivory);
    const cheek = smoothstep(-0.2, -0.91, s) * smoothstep(0.737, 0.954, z);
    color.lerp(tint(CREAM), cheek);
    const hinge = smoothstep(-0.32, -0.87, s) * smoothstep(0.736, 0.908, z) * smoothstep(1.0, 0.947, z);
    return [x, y, z, color, [HEAD, JAW, hinge]];
  });
  const jaw = [
    [0.888, 1.023, 0.048, 0.057], [0.934, 0.998, 0.061, 0.054],
    [0.974, 0.974, 0.064, 0.045], [1.012, 0.956, 0.065, 0.031],
    [1.04, 0.951, 0.055, 0.022], [1.051, 0.955, 0.036, 0.012],
  ];
  g.loft(jaw.length - 1, 16, (i, a) => {
    const [z, y, w, h] = jaw[i]!;
    const c = mix(0xbda086, CREAM, smoothstep(0.872, 0.971, z));
    return [w * Math.cos(a), y + h * Math.sin(a), z, c, JAW];
  });
  // A triangular nose pad, with flared nostrils just under the ridge.
  g.loft(4, 18, (i, a) => {
    const z = [1.042, 1.058, 1.069, 1.077, 1.08][i]!;
    const w = [0.064, 0.066, 0.06, 0.042, 0.021][i]!;
    const h = [0.037, 0.031, 0.028, 0.021, 0.01][i]!;
    const up = Math.sin(a);
    return [w * Math.cos(a) * (1 + 0.38 * up), 1.02 + h * up, z,
      mix(0x191614, 0x685551, 0.43 + 0.4 * up), HEAD];
  }, PLAIN);
  g.oval(HEAD, 0x382c2a, 0, 0.99, 1.068, 0.003, 0.018, 0.005, 0, 7);

  for (const s of [-1, 1]) {
    const turn = s * 0.49;
    g.oval(HEAD, 0xf1dfc3, s * 0.033, 0.989, 1.046, 0.037, 0.02, 0.028, turn);
    g.sweep([[s * 0.018, 1.013, 1.077, 0.003], [s * 0.03, 1.023, 1.077, 0.008],
      [s * 0.044, 1.03, 1.072, 0.007], [s * 0.056, 1.029, 1.064, 0.002]], Y, 6, 7,
      (_t, a, r) => [r * Math.cos(a), r * 0.66 * Math.sin(a), 0x110d0c, HEAD]);
    g.sweep([[0, 0.969, 1.058, 0.005], [s * 0.039, 0.968, 1.05, 0.006],
      [s * 0.061, 0.973, 1.021, 0.0035], [s * 0.067, 0.989, 0.986, 0.001]], Y, 8, 8,
      (_t, a, r) => [r * Math.cos(a), r * 1.29 * Math.sin(a), 0x39251d, JAW]);

    // Horizontal pupil deep under the brow. A sliver of sky breaks the
    // top of the iris. The eye and its upper lid close together.
    const eye = EYE + (s > 0 ? 1 : 0);
    const at = (bone: number, c: number, x: number, y: number, z: number, w: number, h: number, d: number) =>
      g.oval(bone, c, s * x, y, z, w, h, d, -turn, 10);
    at(HEAD, 0x533b2c, 0.102, 1.196, 0.843, 0.009, 0.019, 0.03);
    at(eye, 0x17100e, 0.111, 1.196, 0.846, 0.008, 0.016, 0.025);
    at(eye, 0x966332, 0.117, 1.196, 0.851, 0.005, 0.012, 0.016);
    at(eye, 0x100d0a, 0.121, 1.196, 0.853, 0.003, 0.005, 0.016);
    at(eye, 0xfff7e3, 0.123, 1.201, 0.859, 0.0022, 0.0022, 0.0022);
    g.sweep([[s * 0.122, 1.195, 0.82, 0.001], [s * 0.117, 1.208, 0.84, 0.004],
      [s * 0.109, 1.21, 0.857, 0.004], [s * 0.093, 1.2, 0.876, 0.002]], Y, 9, 6,
      (_t, a, r) => [r * Math.cos(a), r * Math.sin(a), 0x2a1b16, eye]);

    // Fold the rim around a cupped ear. The ewe carries hers high and wide.
    const ear = EAR + (s > 0 ? 1 : 0);
    g.sweep([[s * 0.076, 1.239, 0.674, 0.019], [s * 0.128, 1.243, 0.65, 0.033],
      [s * 0.187, ram ? 1.245 : 1.268, 0.643, 0.043], [s * 0.247, ram ? 1.254 : 1.302, 0.614, 0.029],
      [s * 0.281, ram ? 1.266 : 1.323, 0.604, 0.003]], Y, 10, 14, (t, a, r) => {
      const up = Math.cos(a), front = s * Math.sin(a);
      const inner = smoothstep(-0.03, 0.42, front);
      const depth = r * (0.35 * front - 0.43 * inner * (1 - sq(up)));
      const color = mix(0x876a53, 0xf2dcc0, smoothstep(0.59, 0.95, Math.abs(up)))
        .lerp(tint(0x633c34), inner * (1 - 0.43 * t));
      return [up * r, s * depth, color, ear];
    }, WOOL);
    horn(g, s, ram, young);
  }
}

export function bighornGeometry(ram: boolean, young: boolean): THREE.BufferGeometry {
  const g = new Hide();
  coat(g, ram, young);
  face(g, ram, young);
  const shape = g.build();
  shape.name = ram ? 'bighorn-ram' : young ? 'bighorn-yearling' : 'bighorn-ewe';
  return shape;
}
