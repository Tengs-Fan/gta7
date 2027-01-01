// The wheel in the driver's view. Draw in millimetres on the face of the wheel,
// +x to the driver's right, +h towards them. Convert once to the car's left/up/ahead frame.
import * as THREE from 'three';
import { likeOf, type VehicleKind } from '../sim/specs';
import type { SteeringWheel } from './vehicleView';

type Point = readonly [number, number];
type Outline = readonly Point[];
const TAU = 2 * Math.PI;
const BLACK = 0x17191d;
const RUBBER = 0x292b2f;
const CHROME = 0x98a2a8;
const STEEL = 0x586169;

// Surface numbers shared with the single wheel shader.
const LEATHER = 0, METAL = 1, WOOD = 2, CARBON = 3, ENAMEL = 4;
const HIDE = 5, PERFORATED = 6, LEGEND = 7, STAMP = 8;

function trim(kind: VehicleKind) {
  switch (kind) {
    case 'compact': return { leather: 0x514c47, thread: 0x64c7bf, light: 0x72ffff };
    case 'taxi': return { leather: 0x252528, thread: 0xf6be39, light: 0xffc350 };
    case 'muscle': return { leather: 0x39261f, thread: 0xed772d, light: 0xff9d43 };
    case 'sports': return { leather: 0x242429, thread: 0xe33231, light: 0xff634d };
    case 'police': return { leather: 0x222831, thread: 0x70869d, light: 0x86cbff };
    case 'pickup': return { leather: 0x804933, thread: 0xecba79, light: 0xf9c88c };
    default: return { leather: 0x322e2a, thread: 0xdac6a5, light: 0xffefcd };
  }
}

function oval(x: number, y: number, rx: number, ry = rx, n = 24): Point[] {
  return Array.from({ length: n }, (_, i) => [x + rx * Math.cos(i * TAU / n), y + ry * Math.sin(i * TAU / n)]);
}

function rect(x: number, y: number, w: number, h: number): Outline {
  return [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
}

/** Round off the corners of a convex pad. Run counter-clockwise even on the mirrored spoke. */
function rounded(points: Outline, radius: number): Outline {
  let area = 0;
  const result: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i]!;
    const prev = points[(i + points.length - 1) % points.length]!;
    const next = points[(i + 1) % points.length]!;
    area += x * next[1] - y * next[0];
    if (!radius) {
      result.push([x, y]);
      continue;
    }
    const toward = ([px, py]: Point) => Math.min(0.48, radius / Math.hypot(px - x, py - y));
    const a = toward(prev), b = toward(next);
    for (let k = 0; k <= 4; k++) {
      const u = a * (1 - k / 4) ** 2, v = b * (k / 4) ** 2;
      result.push([x + (prev[0] - x) * u + (next[0] - x) * v, y + (prev[1] - y) * u + (next[1] - y) * v]);
    }
  }
  return area < 0 ? result.reverse() : result;
}

/** All finishes share a draw. The rim's UVs are arc lengths, so its thread pitch stays constant. */
class WheelMesh {
  private readonly pos: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly colors: number[] = [];
  private readonly surface: number[] = [];
  private readonly index: number[] = [];
  private readonly color = new THREE.Color();
  private paint = -1;

  constructor(private readonly scale: number) {}

  vertex(x: number, y: number, h: number, nx: number, ny: number, nh: number, color: number, surface: number, u = x, v = y): number {
    this.pos.push(-x * this.scale, y * this.scale, -h * this.scale);
    this.normal.push(-nx, ny, -nh);
    this.uv.push(u, v);
    if (color !== this.paint) {
      this.color.setHex(color);
      this.paint = color;
    }
    this.color.toArray(this.colors, this.colors.length);
    return this.surface.push(surface) - 1;
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.index.push(a, b, c, a, c, d);
  }

  /** A convex pad, rolled over at its lip. Only the drilled alloy wheel needs triangulation around bores. */
  pad(points: Outline, h: number, depth: number, radius: number, bevel: number, color: number, finish = LEATHER, holes?: Outline[]): void {
    const outline = rounded(points, radius);
    const start = this.surface.length;
    this.wall(outline, h, depth, bevel, color, finish, !holes);
    if (!holes) return;
    for (const bore of holes) this.wall(bore, h, depth, bevel, color, finish, false);
    for (const face of [0, 4]) {
      let k = start + face;
      const section = (path: Outline) => path.map(() => {
        const p = new THREE.Vector2(-this.pos[3 * k]!, this.pos[3 * k + 1]!);
        k += 5;
        return p;
      });
      const vertex = (i: number) => start + 5 * i + face;
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(section(outline), holes.map(section))) {
        this.index.push(vertex(a!), vertex(face ? b! : c!), vertex(face ? c! : b!));
      }
    }
  }

  private wall(outline: Outline, h: number, depth: number, bevel: number, color: number, finish: number, cap: boolean): void {
    const n = outline.length, start = this.surface.length;
    const back = h - depth;
    for (let i = 0; i < n; i++) {
      const [x, y] = outline[i]!;
      const a = outline[(i + n - 1) % n]!, b = outline[(i + 1) % n]!;
      // Bisect the corner, even where a short fillet meets a long edge.
      const da = Math.hypot(x - a[0], y - a[1]), db = Math.hypot(b[0] - x, b[1] - y);
      const dx = (x - a[0]) / da + (b[0] - x) / db, dy = (y - a[1]) / da + (b[1] - y) / db;
      const d = Math.hypot(dx, dy);
      const nx = dy / d, ny = -dx / d;
      const lip = (t: number) => {
        const s = Math.sin(t), c = Math.cos(t);
        const inset = bevel * (1 - c);
        this.vertex(x - nx * inset, y - ny * inset, h - bevel * (1 - s), nx * c, ny * c, s, color, finish);
      };
      this.vertex(x, y, back, 0, 0, -1, color, finish);
      this.vertex(x, y, back, nx, ny, 0, color, finish);
      lip(0);
      lip(Math.PI / 4);
      lip(Math.PI / 2);
      const here = start + i * 5, next = start + ((i + 1) % n) * 5;
      for (let j = 1; j < 4; j++) this.quad(here + j, next + j, next + j + 1, here + j + 1);
      if (cap && i > 0 && i < n - 1) this.index.push(start, next, here, start + 4, here + 4, next + 4);
    }
  }

  disc(x: number, y: number, h: number, r: number, color: number, finish = METAL, n = 24): void {
    this.pad(oval(x, y, r, r, n), h, Math.min(3, r), 0, Math.min(1.35, r * 0.35), color, finish);
  }

  symbol(x: number, y: number, h: number, w: number, height: number, tile: number, color: number, finish = LEGEND): void {
    const k = this.surface.length;
    // The last two are wide stamps. Preserve the lettering's aspect at smaller mip levels.
    const u = tile < 14 ? tile % 4 : 2, v = tile < 14 ? Math.floor(tile / 4) : 3 + (tile - 14) / 2;
    const end = u + (tile < 14 ? 1 : 2), bottom = v + (tile < 14 ? 1 : 0.5);
    this.vertex(x - w / 2, y - height / 2, h, 0, 0, 1, color, finish, u, bottom);
    this.vertex(x + w / 2, y - height / 2, h, 0, 0, 1, color, finish, end, bottom);
    this.vertex(x + w / 2, y + height / 2, h, 0, 0, 1, color, finish, end, v);
    this.vertex(x - w / 2, y + height / 2, h, 0, 0, 1, color, finish, u, v);
    this.quad(k, k + 1, k + 2, k + 3);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('surface', new THREE.Float32BufferAttribute(this.surface, 1));
    g.setIndex(this.index);
    return g;
  }
}

function rim(g: WheelMesh, kind: VehicleKind, leather: number, thread: number): void {
  const muscle = kind === 'muscle', racing = kind === 'sports';
  // Shoulder swells and thumb rests sit above three and nine. The actual grips stay on the circle.
  const n = 128, tube = 18;
  let last = -1, row = 0;
  for (let i = 0; i < n; i++) {
    const t = Math.abs(i + 0.5 - n / 2);
    const wood = muscle || (kind === 'sedan' && t < 19);
    const carbon = racing && (t < 18 || t > 50);
    const stripe = racing && t < 1;
    const cuff = (wood && !muscle && t > 18) || (carbon && t > 17 && t < 51);
    const finish = cuff ? METAL : stripe ? ENAMEL : wood ? WOOD : carbon ? CARBON : t > 18 && t < 46 && kind !== 'pickup' ? PERFORATED : HIDE;
    const color = cuff ? STEEL : stripe ? thread : wood ? (muscle ? 0x944723 : 0x775039) : carbon ? BLACK : leather;
    // Duplicate the cross-section only at a finish boundary.
    for (let end = finish !== last ? 0 : 1; end <= 1; end++) {
      const a = ((i + end) / n - 0.5) * TAU;
      const s = Math.sin(a), c = Math.cos(a);
      const swell = Math.exp(-((Math.abs(a) - 1.06) ** 2) * 34);
      const thickness = muscle ? 15.5 : 17.5 + (racing ? 2.5 : 1.4) * s * s;
      const flat = racing ? 17 * Math.max(0, (-c - 0.7) / 0.3) ** 2 : 0;
      const prev = row;
      for (let j = 0; j <= tube; j++) {
        const q = (j / tube - 0.5) * TAU;
        const b = Math.sin(q), f = Math.cos(q);
        const thumb = muscle ? 0 : (racing ? 5 : 4) * swell * Math.min(0, b) ** 3;
        const r = 160 + b * thickness + thumb;
        const h = f * (thickness + (muscle ? 0 : 1.2));
        const at = g.vertex(s * r, c * r + flat, h, b * s, b * c, f, color, finish, a * 160, q * 18);
        if (!j) row = at;
        else if (end) g.quad(prev + j - 1, at - 1, at, prev + j);
      }
    }
    last = finish;
  }
  if (muscle) for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) * TAU / 12;
    g.disc(160 * Math.sin(a), 160 * Math.cos(a), 16.1, 2.15, 0xb59268, METAL, 10);
  }
}

/** Walnut-and-aluminium wheel. Drilled spokes and a thin enamel ring around the horn. */
function classic(g: WheelMesh, accent: number): void {
  for (const angle of [-1.48, 0, 1.48]) {
    const s = Math.sin(angle), c = Math.cos(angle);
    const edge: Outline = [[-24, -24], [24, -24], [14, -148], [-14, -148]];
    const holes = [61, 88, 113].map((r) => {
      const d = 12 - r * 0.047;
      return oval(r * s, -r * c, d, d, 20).reverse();
    });
    g.pad(edge.map(([x, y]) => [x * c - y * s, x * s + y * c]), 4, 8, 7, 2, CHROME, METAL, holes);
  }
  g.pad(oval(0, 0, 44, 44, 40), 12, 46, 0, 5, BLACK);
  g.disc(0, 0, 14, 40, CHROME, METAL, 40);
  g.disc(0, 0, 15.5, 37, accent, ENAMEL, 40);
  g.pad(oval(0, 0, 34, 34, 40), 21, 6, 0, 4, 0x302322, ENAMEL);
  g.symbol(0, 2, 21.2, 47, 42, 12, 0xffdb98, STAMP);
  g.symbol(0, -17, 21.3, 39, 10, 15, 0xfbc787, STAMP);
}

/** Controls on the horizontal spokes. Each rocker sits in its own recess with a backlit legend. */
function switches(g: WheelMesh, kind: VehicleKind, side: number, accent: number): void {
  const x = 95 * side;
  if (kind === 'compact') {
    g.disc(x, -9, 11, 19, 0x162329);
    g.disc(x, -9, 12, 16, accent);
    g.disc(x, -9, 14, 14, BLACK, LEATHER);
    g.symbol(x, -9, 14.25, 21, 21, side > 0 ? 3 : 4, 0xf0f9ff);
    return;
  }
  const service = kind === 'police' || kind === 'taxi';
  const two = service || kind === 'pickup';
  const keys = two ? (side < 0 ? [0, 1] : service ? [6, 7] : [2, 3]) : (side < 0 ? [1, 4, 0] : [2, 5, 3]);
  const width = two ? 19 : 13;
  const offset = (width + 1.2) * (keys.length - 1) / 2;
  g.pad(rect(x, -10, 49, 25), 11, 5, 6, 2, 0x111317, ENAMEL);
  for (let i = 0; i < keys.length; i++) {
    const u = x - offset + (width + 1.2) * i;
    const paint = service && side > 0 && i === 1 ? (kind === 'police' ? 0x7a2725 : 0xbe7c19) : RUBBER;
    g.pad(rect(u, -10, width, 19), 13.6, 4, 3.8, 1.35, paint);
    g.symbol(u, -10, 13.8, width * 0.85, 12, keys[i]!, 0xe2e9eb);
  }
}

function frame(g: WheelMesh, kind: VehicleKind, leather: number, accent: number): void {
  const sports = kind === 'sports', compact = kind === 'compact';
  const pickup = kind === 'pickup', police = kind === 'police';
  const four = pickup || police || kind === 'taxi';
  const metal = police ? STEEL : CHROME;
  const trim = sports || compact ? accent : metal;
  for (const side of [-1, 1]) {
    const mirror = (p: Outline): Outline => p.map(([x, y]) => [x * side, y]);
    if (four || sports) {
      // Two forks leave room for the driver's legs. The sportier wheel draws them closer.
      const fork: Outline = sports ? [[13, -39], [56, -26], [59, -139], [31, -145]] : [[18, -44], [52, -20], [120, -105], [94, -131]];
      const face: Outline = sports ? [[27, -41], [49, -35], [54, -131], [39, -133]] : [[28, -44], [48, -29], [105, -97], [94, -109]];
      g.pad(mirror(fork), 4, 23, 9, 4, BLACK);
      g.pad(mirror(face), 6, 6, 5, 2, trim, METAL);
    }
    g.pad(mirror([[34, 16], [94, 13], [157, -9], [153, -40], [53, -47]]), 6, 26, 13, 6, BLACK);
    g.pad(mirror([[48, 11], [99, 8], [143, -8], [135, -30], [55, -38]]), 8, 8, 9, 3, trim, METAL);
    g.pad(mirror([[52, 8], [106, 5], [135, -6], [128, -25], [54, -30]]), 9.5, 5, 6, 2.3, sports ? BLACK : RUBBER, sports ? CARBON : LEATHER);
    switches(g, kind, side, accent);
  }
  if (!four && !sports && !compact) {
    g.pad([[-38, -35], [38, -35], [17, -153], [-17, -153]], 4, 22, 12, 4, BLACK);
    g.pad([[-34, -38], [34, -38], [12, -136], [-12, -136]], 6, 5, 8, 3, metal, METAL);
    g.pad([[-23, -42], [23, -42], [6, -123], [-6, -123]], 8, 4, 7, 2, 0x78543a, WOOD);
  }
  // The airbag has a shadow gap, a rolled leather edge and a separate horn push.
  const pad: Outline = sports || compact ? oval(0, -7, sports ? 55 : 57, 50, 40)
    : police ? [[-68, 27], [-28, 39], [28, 39], [68, 27], [62, -36], [31, -59], [-31, -59], [-62, -36]]
    : pickup ? rect(0, -9, 138, 96)
    : four ? [[-69, 30], [-33, 43], [33, 43], [69, 30], [66, -43], [44, -55], [-44, -55], [-66, -43]]
    : [[-70, 25], [-34, 43], [34, 43], [70, 25], [61, -32], [29, -65], [-29, -65], [-61, -32]];
  const shrink = (t: number) => pad.map(([x, y]): Point => [x * t, y * t]);
  const corner = sports || compact ? 0 : pickup ? 14 : 18;
  g.pad(pad, 12, 48, corner, 5, 0x111216);
  g.pad(shrink(0.96), 14, 6, corner, 2, sports ? STEEL : leather, METAL);
  g.pad(shrink(0.93), 23, 10, corner, 6, sports ? BLACK : leather);
  const size = sports ? 24 : compact || pickup ? 21 : 18;
  g.disc(0, 0, 23.8, size + 2, BLACK);
  g.disc(0, 0, 25.2, size, compact ? accent : metal);
  g.disc(0, 0, 26, size - 2.5, sports ? 0x8e181b : 0x19202a, ENAMEL);
  g.symbol(0, 0, 26.2, 2 * size - 5, 2 * size - 5, sports ? 9 : pickup ? 10 : police ? 11 : compact ? 13 : 8, 0xe5e7e5, STAMP);
  g.symbol(0, -35, 23.3, 46, 12, 14, pickup ? 0x543b30 : compact ? 0x37312c : 0x646365, STAMP);
}

/** Green carries the 4×4 sheet of backlit keys, crests and stamps. Red is repeating fine grain. */
function details(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  // Put the grain down first, then add the markings in green without a canvas readback.
  const pixels = ctx.createImageData(512, 512);
  let seed = 0x17ad;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels.data[i] = seed >>> 24;
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = ctx.fillStyle = '#0f0';
  ctx.lineJoin = ctx.lineCap = 'round';
  const tile = (i: number) => ctx.setTransform(1, 0, 0, 1, (i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 64);
  const mark = (width: number, ...points: Point[]) => {
    ctx.beginPath();
    for (const p of points) ctx.lineTo(...p);
    if (width) {
      ctx.lineWidth = width;
      ctx.stroke();
    } else ctx.fill();
  };
  const type = (text: string, size: number, width: number) => {
    ctx.font = 'bold ' + size + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0, width);
  };
  tile(0);
  mark(14, [0, -34], [0, 34]);
  mark(14, [-34, 0], [34, 0]);
  tile(1);
  mark(14, [-34, 0], [34, 0]);
  for (const [i, sign] of [[2, -1], [3, 1]]) {
    tile(i);
    mark(15, [-18 * sign, -32], [15 * sign, 0], [-18 * sign, 32]);
  }
  tile(4);
  mark(0, [-45, -14], [-29, -14], [-8, -36], [-8, 36], [-29, 14], [-45, 14]);
  mark(8, [8, -16], [16, 0], [8, 16]);
  mark(8, [22, -28], [31, -17], [36, 0], [31, 17], [22, 28]);
  tile(5);
  mark(0, [-42, -38], [-23, -48], [-12, -20], [-22, -10], [-8, 10], [9, 21], [19, 11], [48, 24], [38, 43], [9, 41], [-16, 26], [-38, 1], [-47, -22]);
  tile(6);
  type('PTT', 70, 110);
  tile(7);
  mark(0, [-40, 30], [-37, -4], [-23, -24], [0, -29], [23, -24], [37, -4], [40, 30]);
  mark(10, [-49, 37], [49, 37]);
  mark(8, [-46, -23], [-54, -35]);
  mark(8, [46, -23], [54, -35]);
  mark(8, [0, -45], [0, -54]);
  tile(8);
  mark(0, [-50, -22], [-8, -8], [0, 2], [16, -16], [50, -24], [12, 3], [0, 26], [-19, 0]);
  mark(5, [-32, 3], [-10, 21]);
  tile(9);
  mark(0, [-53, -21], [-8, -10], [1, -33], [8, -11], [54, -25], [24, 2], [10, 4], [-13, 35], [-7, 5], [-33, 0]);
  tile(10);
  mark(8, [-48, 19], [-13, -27], [20, 19], [46, 19], [20, -16], [8, 0]);
  mark(6, [-26, 19], [-14, 3], [-2, 19]);
  tile(11);
  mark(7, [-36, -25], [0, -41], [36, -25], [31, 11], [0, 45], [-31, 11], [-36, -25]);
  mark(0, [-24, -3], [-5, -12], [0, -30], [6, -12], [24, -2], [6, 2], [0, 25], [-5, 2]);
  tile(12);
  mark(0, [4, -45], [32, -45], [5, -10], [30, -12], [-29, 43], [-6, 6], [-31, 6]);
  tile(13);
  mark(13, [-31, 26], [-31, -25], [7, -25], [25, -14], [25, 0], [9, 12], [-10, 12]);
  ctx.setTransform(1, 0, 0, 1, 384, 416);
  type('SRS AIRBAG', 41, 232);
  ctx.translate(0, 64);
  type('THUNDERHOOF', 40, 235);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.flipY = false;
  return map;
}

const vertexShader = `
attribute float surface;
uniform vec2 spin;
varying vec3 vN, vView, vTint;
varying vec2 vAt;
varying float vFinish;
// Wheel-local to the fixed plane facing the driver, even when they turn their head.
vec3 facing(vec3 v) {
  return vec3(-spin.x * v.x + spin.y * v.y, spin.y * v.x + spin.x * v.y, -v.z);
}
void main(){
  vec4 view = modelViewMatrix * vec4(position, 1.);
  vN = facing(normal);
  vView = facing(-view.xyz * mat3(modelViewMatrix));
  vAt = uv;
  vTint = color;
  vFinish = surface;
  gl_Position = projectionMatrix * view;
}
`;

// The windshield's broad reflection, the two side windows and a faint pool of instrument light.
// The highlights roll with the steering and the driver's lean.
const fragmentShader = `
uniform sampler2D details;
uniform vec3 thread, backlight;
uniform float night;
varying vec3 vN, vView, vTint;
varying vec2 vAt;
varying float vFinish;
void main(){
  vec3 n = normalize(vN), eye = normalize(vView);
  vec3 ray = reflect(-eye, n);
  vec3 base = vTint;
  float grain = texture2D(details, vAt / 220.).r - .5;
  float fleck = texture2D(details, vAt / 583.).r - .5;
  float gloss = .035, shine = 20.;
  float finish = floor(vFinish + .5);
  vec3 led = vec3(0.);
  if (finish >= 7.) {
    float mark = texture2D(details, vAt * .25).g;
    if (mark < .25) discard;
    base *= mark;
    if (finish < 8.) led = mark * backlight * (.09 + .86 * night);
    gloss = .01;
  } else if (finish == 1.) {
    // The satin metal picks up a dark band from the dash and a pin of sky along the bevel.
    float h = ray.y - .16 * ray.x;
    float dash = smoothstep(-.24, -.10, h) - smoothstep(-.10, .04, h);
    float edge = smoothstep(-.02, .045, h) - smoothstep(.045, .21, h);
    float brush = texture2D(details, vAt * vec2(.0006, .007)).r - .5;
    base *= .94 - .46 * dash + .55 * edge + .24 * brush + grain * .17;
    gloss = .58;
    shine = 33.;
  } else if (finish == 2.) {
    float curl = sin(.11 * vAt.y + .036 * vAt.x);
    float wood = vAt.y * 1.8 + 4.8 * curl + .84 * sin(.073 * vAt.x + vAt.y);
    base *= .83 + .15 * sin(wood + 1.7 * grain) + .12 * sin(.48 * wood) + .22 * fleck + .12 * curl;
    gloss = .31;
    shine = 55.;
  } else if (finish == 3.) {
    vec2 q = vAt * .46;
    float weave = step(1., mod(floor(q.x) + floor(q.y), 2.));
    float detail = .55 + .84 * weave + .42 * abs(sin(3.14159 * mix(q.x, q.y, weave)));
    base *= mix(detail, 1.24, smoothstep(.28, .92, length(fwidth(q))));
    gloss = .18;
    shine = 53.;
  } else if (finish == 4.) {
    gloss = .18;
    shine = 64.;
  } else {
    base *= 1. + .47 * grain + .21 * fleck;
    gloss += .024 * grain + .019 * fleck;
    if (finish == 6.) {
      vec2 p = vAt / 3.9;
      p.x += mod(floor(p.y), 2.) * .5;
      vec2 at = fract(p) - .5;
      float aa = max(.06, length(fwidth(vAt)) * .055);
      float holes = smoothstep(.18 - aa, .18 + aa, length(at));
      base *= .26 + .74 * holes;
      gloss *= holes;
    }
    if (finish >= 5.) {
      float seam = vAt.y + 12.;
      base *= .52 + .48 * smoothstep(.1, 1.1, abs(seam));
      float pitch = vAt.x + .38 * seam;
      vec2 stitch = vec2((fract(pitch / 5.) - .5) * 5., abs(seam) - 1.55);
      float cord = length(vec2(max(abs(stitch.x) - 1.26, 0.), stitch.y));
      float edge = max(.26, fwidth(seam) * .5);
      base = mix(base, thread, .83 * (1. - smoothstep(.63 - edge, .63 + edge, cord)));
    }
  }
  float key = max(0., dot(n, vec3(-.48, .77, .41)));
  float window = pow(max(0., ray.y * .94 + ray.z * .34), shine);
  float side = pow(max(0., abs(ray.x) * .965 + ray.y * .26), shine * .65);
  float fresnel = pow(1. - clamp(dot(n, eye), 0., 1.), 3.);
  vec3 sky = mix(vec3(1.12, 1.17, 1.25), vec3(.24, .32, .48), night);
  vec3 light = vec3(.48 + .64 * key + .19 * n.y);
  vec3 reflection = (gloss * (.16 * key + .8 * window + .65 * side) + .085 * fresnel) * vec3(.91, .95, 1.);
  vec3 glow = backlight * night * (.004 + .016 * max(0., n.y));
  gl_FragColor = vec4((base * light + reflection) * sky + led + glow, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class DriverWheel {
  readonly group = new THREE.Group();
  private readonly spin = new THREE.Vector2(1, 0);
  private readonly map = details();
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(car: VehicleKind, wheel: SteeringWheel) {
    const kind = likeOf(car);
    const palette = trim(kind);
    const g = new WheelMesh(wheel.radius / 160);
    rim(g, kind, palette.leather, palette.thread);
    if (kind === 'muscle') classic(g, palette.thread);
    else frame(g, kind, palette.leather, palette.thread);
    const material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, vertexColors: true,
      uniforms: {
        details: { value: this.map }, night: { value: 0 }, spin: { value: this.spin },
        thread: { value: new THREE.Color(palette.thread) },
        backlight: { value: new THREE.Color(palette.light) },
      },
    });
    this.mesh = new THREE.Mesh(g.build(), material);
    this.mesh.name = 'driver-wheel';
    this.group.position.set(wheel.x, wheel.y, wheel.z);
    this.group.rotation.x = wheel.tilt;
    this.group.add(this.mesh);
  }

  sync(turn: number, night: number): void {
    this.group.rotation.z = turn;
    this.spin.set(Math.cos(turn), Math.sin(turn));
    this.mesh.material.uniforms.night!.value = night;
  }

  dispose(): void {
    this.map.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
