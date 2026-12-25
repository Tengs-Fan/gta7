// The intertidal shelf in the Tideglass projection. A single draw, in metres from the
// centre of the tank. Only the blades move. Their holdfasts stay attached to the rocks.
import * as THREE from 'three';
import { Rng } from '../../core/rng';

const TAU = 2 * Math.PI;
const RIM = 14.64;
const { cos, sin } = Math;
const SAND = 0, ROCK = 1, KELP = 2, STAR = 3, URCHIN = 4;

// The shallow, scalloped bed left between outcrops by the current.
function sand(x: number, z: number): number {
  return 0.18 + 0.017 * cos(x * 0.72 + 0.4 * sin(z)) * sin(z * 0.84) + 0.009 * sin(x * 1.66 - z);
}

interface Stone {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  tilt: number;
  slope: number;
}

// Give the animal exactly the same profile as the rock it clings to.
function shell(s: Stone, dx: number, dz: number): number {
  const r2 = (dx / s.w) ** 2 + (dz / s.d) ** 2;
  return sand(s.x, s.z) + s.h * Math.max(0, 1 - r2) ** 0.62 * (1 + s.tilt * (dx / s.w * cos(s.slope) + dz / s.d * sin(s.slope)));
}

// A soft shadow under each pebble, down to a few centimetres across. The map
// belongs to the sand only. Projecting it up the rocks would darken their tops.
function footprint(stones: Stone[]): THREE.DataTexture {
  const n = 512, scale = n / (2 * RIM);
  const data = new Uint8Array(n * n).fill(255);
  for (const s of stones) {
    const cx = n * 0.5 + (s.x + s.h * 0.25) * scale;
    const cz = n * 0.5 + (s.z + s.h * 0.18) * scale;
    const w = (s.w * 1.45 + 0.07) * scale, d = (s.d * 1.45 + 0.07) * scale;
    for (let j = Math.max(0, Math.floor(cz - d)); j <= Math.min(n - 1, cz + d); j++) {
      for (let i = Math.max(0, Math.floor(cx - w)); i <= Math.min(n - 1, cx + w); i++) {
        const q = ((i + 0.5 - cx) / w) ** 2 + ((j + 0.5 - cz) / d) ** 2;
        if (q < 1) data[j * n + i] *= 0.18 + 0.82 * q * q * (3 - 2 * q);
      }
    }
  }
  const map = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function reefGeometry() {
  const rng = new Rng(719937);
  const pos: number[] = [], rgb: number[] = [], detail: number[] = [], index: number[] = [];
  const color = new THREE.Color();
  let lastTone = -1;
  const vertex = (x: number, y: number, z: number, kind: number, tone: number, gain = 1, u = 0, v = 0, surge = 0) => {
    const k = pos.length / 3;
    // Leave room for the surge at the rim. The displacement is tangential.
    const r = kind === KELP ? 14.56 : RIM;
    const d2 = x * x + z * z;
    const scale = d2 > r * r ? r / Math.sqrt(d2) : 1;
    pos.push(x * scale, y, z * scale);
    if (tone !== lastTone) {
      color.setHex(tone);
      lastTone = tone;
    }
    rgb.push(gain * color.r, gain * color.g, gain * color.b);
    detail.push(kind, u, v, surge);
    return k;
  };
  const quad = (a: number, b: number, c: number, d: number) => index.push(a, b, c, a, c, d);

  // Partly buried basalt. Gravel uses the same profile with fewer rings.
  const stones: Stone[] = [];
  function stone(x: number, z: number, w: number, h: number): Stone {
    const s = {
      x, z, w, h, d: w * rng.range(0.62, 1.23),
      tilt: rng.range(-0.62, -0.23), slope: Math.atan2(z, x) + rng.range(-0.56, 0.56),
    };
    stones.push(s);
    const tone = rng.pick([0x547568, 0x4f6170, 0x857582, 0x675e6e, 0x40565d, 0x58575f]);
    const n = w > 0.5 ? 12 : w > 0.25 ? 9 : 6;
    const phase = rng.range(0, TAU);
    const c = vertex(x, shell(s, 0, 0), z, ROCK, tone, 1.08);
    let ring = c;
    for (const r of n === 6 ? [0.61, 1] : [0.39, 0.69, 0.9, 1]) {
      const row = pos.length / 3;
      for (let i = 0; i < n; i++) {
        const a = phase + TAU * i / n;
        const f = r * (1 + 0.076 * sin(3 * a + phase) + 0.065 * cos(5 * a - phase));
        const dx = f * s.w * cos(a), dz = f * s.d * sin(a);
        const y = r === 1 ? sand(x + dx, z + dz) - 0.03 : shell(s, dx, dz);
        vertex(x + dx, y, z + dz, ROCK, tone, (r === 1 ? 0.11 : 1.02 - r * r * 0.63) * rng.range(0.83, 1.15));
        const j = (i + 1) % n;
        if (ring === c) index.push(c, row + j, row + i);
        else quad(ring + i, ring + j, row + j, row + i);
      }
      ring = row;
    }
    return s;
  }

  // The five arms curve independently, with a raised central spine and rows of ossicles.
  function star(s: Stone, angle: number, tone: number): void {
    const size = Math.min(s.w, s.d) * rng.range(0.40, 0.69);
    const centre = vertex(s.x, shell(s, 0, 0) + size * 0.21, s.z, STAR, tone, 1);
    for (let arm = 0; arm < 5; arm++) {
      const base = angle + TAU * arm / 5;
      const reach = rng.range(0.87, 1.05), curve = rng.range(-0.56, 0.56);
      let prev = centre;
      for (const t of [0, 0.17, 0.4, 0.66, 0.86, 1]) {
        const a = base + curve * t * t;
        const out = size * (0.24 + t * (reach - 0.24)), width = size * (0.1744 * (1 - t) + 0.041 * sin(Math.PI * t) + 0.011);
        const row = pos.length / 3;
        for (const u of [-1, 0, 1]) {
          const x = out * cos(a) - width * u * sin(a), z = out * sin(a) + width * u * cos(a);
          const crown = (1 - Math.abs(u)) * (1 - t) * 0.14;
          vertex(s.x + x, shell(s, x, z) + (0.018 + crown) * size, s.z + z, STAR, tone, 1.13 - 0.29 * Math.abs(u), u, t);
        }
        if (prev === centre) index.push(centre, row + 1, row, centre, row + 2, row + 1);
        else for (let k = 0; k < 2; k++) quad(prev + k, prev + k + 1, row + k + 1, row + k);
        prev = row;
      }
    }
  }

  function urchin(s: Stone): void {
    const size = Math.min(0.21, s.w * 0.6);
    const y = shell(s, 0, 0);
    const tone = rng.pick([0x76388c, 0xb451a8, 0x7642a8]);
    // Evenly spaced thorns over the exposed hemisphere.
    for (let i = 0; i < 56; i++) {
      const a = i * 2.39996, dy = (i + 0.5) / 56, r = Math.sqrt(1 - dy * dy);
      const length = rng.range(0.8, 1.1) * size;
      const x = cos(a) * r, z = sin(a) * r;
      const top = vertex(s.x + x * length, y + (0.21 + dy) * length, s.z + z * length, URCHIN, tone, 1.52);
      for (let j = 0; j < 3; j++) {
        const p = j * TAU / 3;
        vertex(s.x + (0.37 * x + 0.13 * cos(p + a)) * size, y + size * (0.18 + 0.35 * dy + 0.11 * sin(p)), s.z + (0.37 * z + 0.13 * sin(p + a)) * size, URCHIN, tone, 0.17);
        index.push(top, top + 1 + j, top + 1 + (j + 1) % 3);
      }
    }
  }

  // Folded, crimped ribbons. The blade narrows to its stipe at the foot and the
  // outer edge curls out of phase with the midrib. Tall kelp follows the glass.
  function kelp(x: number, y: number, z: number, height: number, tall: boolean): void {
    const r = Math.hypot(x, z), nx = x / r, nz = z / r;
    const count = tall ? 8 : rng.int(5, 8);
    const base = rng.pick([0x699831, 0x2d8349, 0x15704a, 0x867c17, 0x3a682a]);
    const angle = rng.range(0, TAU);
    for (let i = 0; i < count; i++) {
      const a = angle + TAU * i / count;
      const phase = rng.range(0, TAU), curl = rng.range(-1.1, 1.1);
      const h = height * (i === 0 ? 1 : rng.range(0.42, 0.94));
      const w = rng.range(0.067, 0.137) * (tall ? 1.38 : Math.min(1, h * 1.45));
      const tone = rng.chance(0.23) ? rng.pick([0xccaa32, 0xb97d2e, 0x83b642]) : base;
      const spread = height * rng.range(0.22, 0.71);
      const steps = tall ? 20 : 11;
      for (let j = 0; j <= steps; j++) {
        const t = j / steps;
        const wave = 0.065 * sin(phase + t * 12) * t + 0.18 * t * sin(phase * 2 + t * 4.6);
        const side = spread * cos(a) * t ** 1.5 + wave * Math.min(h * 1.1, 1.3);
        const across = (tall ? 0.13 : spread) * sin(a) * t;
        const twist = a + 1.2 + curl * t * 3 + 0.35 * sin(t * 13 + phase);
        const width = w * (0.09 + Math.max(0, sin(Math.PI * t ** 1.35)) ** 0.72);
        const row = pos.length / 3;
        const angleCos = cos(twist), angleSin = sin(twist);
        const surge = t ** 1.5 * (tall ? 0.29 : 0.14);
        const light = 0.09 + 1.03 * t ** 0.75;
        for (const u of [-1, 0, 1]) {
          const crimp = sin(phase + t * 41 + u) * Math.abs(u);
          const edge = u * width * (1 + 0.23 * crimp);
          const ridge = width * (1 - Math.abs(u)) * 0.37;
          const dt = side + edge * angleCos - ridge * angleSin;
          const dr = across + edge * angleSin + ridge * angleCos;
          const radius = tall ? Math.max(13.96, Math.min(14.42, r + dr)) : r + dr;
          const lift = t * h + 0.016 * crimp * t;
          vertex(radius * nx - dt * nz, y + lift, radius * nz + dt * nx, KELP, tone, light * (u === 0 ? 1.17 : 0.92), u, t, surge);
        }
        if (j) for (let k = 0; k < 2; k++) quad(row + k - 3, row + k - 2, row + k + 1, row + k);
      }
    }
  }

  function eelgrass(x: number, z: number): void {
    const angle = rng.range(0, TAU);
    const tone = rng.pick([0x32866c, 0x417e54, 0x89a844, 0xbc6844]);
    const height = rng.range(0.28, 0.64);
    for (let i = 0; i < 13; i++) {
      const a = angle + 2.4 * i, dx = cos(a), dz = sin(a);
      const length = height * rng.range(0.45, 1.1);
      const bend = rng.range(0.13, 0.39);
      const w = rng.range(0.012, 0.038);
      const y = sand(x, z) - 0.04;
      for (const t of [0, 0.47, 0.76]) {
        const drift = bend * (0.33 + t * t);
        const row = pos.length / 3;
        for (const u of [-1, 1]) {
          const edge = w * u * (1 - t * t);
          vertex(x + dx * drift - dz * edge, y + length * t, z + dz * drift + dx * edge, KELP, tone, 0.09 + 1.04 * t, u, t, 0.082 * t * t);
        }
        if (t > 0) quad(row - 2, row - 1, row + 1, row);
      }
      const tip = vertex(x + dx * bend * 1.33, y + length, z + dz * bend * 1.33, KELP, tone, 1.13, 0, 1, 0.082);
      index.push(tip - 2, tip - 1, tip);
    }
  }

  // Open up the view down the sand channel from the west door. A bed of low
  // stars in the foreground, then broken islands of tall kelp at the back.
  for (const [degrees, height] of [
    [-142, 1.94], [-123, 2.85], [-119, 2.11], [-78, 3.06], [-73, 2.63], [-68, 1.94],
    [-28, 2.4], [-24, 2.94], [11, 2.34], [18, 1.86], [56, 2.29], [62, 3.09], [66, 2.47],
    [79, 1.54], [107, 3.11], [111, 2.26], [136, 2.69], [140, 1.74],
  ]) {
    const a = degrees * TAU / 360;
    const x = cos(a) * 14.2, z = sin(a) * 14.2;
    stone(x, z, 0.42, 0.19);
    kelp(x, 0.24, z, height, true);
  }

  const stars = [0xef7328, 0xda355a, 0xbc41ae, 0xff922a];
  for (const [degrees, r, w, h, count] of [
    [-170, 12.1, 1.02, 0.43, 4], [-152, 12.8, 0.75, 0.37, 4], [-142, 11.1, 1.42, 0.52, 5],
    [-122, 12.7, 1.3, 1.02, 6], [-91, 9.03, 0.84, 0.55, 3], [-73, 12.4, 1.39, 0.83, 6],
    [-60, 11.33, 1.12, 0.44, 4], [-33, 13.03, 0.82, 0.35, 4], [-25, 11.91, 1.13, 0.91, 6],
    [9, 12.7, 1.34, 0.9, 4], [17, 11.33, 1.0, 0.62, 5], [32, 9.54, 0.74, 0.32, 2],
    [58, 12.6, 1.3, 0.92, 6], [73, 11.4, 1.07, 0.62, 4], [103, 12.58, 1.46, 0.78, 6],
    [114, 10.51, 0.83, 0.48, 3], [136, 12.6, 1.21, 0.79, 5], [146, 12.1, 0.76, 0.42, 3],
    [163, 11.94, 1.12, 0.52, 5],
  ]) {
    const a = degrees * TAU / 360;
    const boulder = stone(cos(a) * r, sin(a) * r, w, h);
    const front = Math.abs(degrees) > 155;
    if (front || rng.chance(0.32)) {
      const tone = rng.pick(stars);
      star(boulder, a, degrees === -170 ? 0xf47a28 : tone);
    }
    for (let i = 0; i < count; i++) {
      const theta = a + (i % 2 ? 1 : -1) * rng.range(0.054, 0.175);
      const rr = Math.min(13.9, r + rng.range(-1.64, 1.57));
      const size = rng.range(0.28, 0.74);
      const s = stone(cos(theta) * rr, sin(theta) * rr, size, size * rng.range(0.39, 0.78));
      if (i === 0) urchin(s);
      else if (i < count - 1 && !front) {
        const top = rng.range(0.94, 1.35);
        kelp(s.x, s.h + 0.15, s.z, top - s.h - 0.15, false);
      } else if (rng.chance(0.37)) star(s, theta, rng.pick(stars));
      if (i % 2 === 0) eelgrass(s.x + size * cos(a), s.z + size * sin(a));
    }
  }

  // Small pebble bars break up the sand but leave the middle for the pod.
  for (let bar = 0; bar < 23; bar++) {
    const a = rng.range(0, TAU), r = rng.range(5.4, 13.7);
    const x = cos(a) * r, z = sin(a) * r;
    for (let i = 0; i < 9; i++) {
      const d = rng.range(0.048, 0.24);
      stone(x + rng.range(-0.91, 0.91), z + rng.range(-0.47, 0.47), d, d * rng.range(0.29, 0.63));
    }
  }

  // Bull kelp: a long flexible stipe, the amber float and a crown of blades
  // trailing in the current. Work along arcs so the fronds stay inside the glass.
  for (const [degrees, top] of [[-136, 2.78], [-118, 3.02], [-65, 2.86], [-18, 2.69], [12, 3.05], [61, 2.86], [110, 2.94], [143, 2.48]]) {
    const a = degrees * TAU / 360;
    stone(14.2 * cos(a), 14.2 * sin(a), 0.29, 0.16);
    const stem = (t: number) => a + 0.044 * t * t + 0.012 * sin(t * 6.7);
    let prev = -1;
    for (const [t, width] of [[0, 0.044], [0.2, 0.024], [0.4, 0.019], [0.6, 0.022], [0.79, 0.027], [0.88, 0.034], [0.93, 0.075], [0.96, 0.106], [0.99, 0.077], [1, 0.03]]) {
      const row = pos.length / 3;
      const y = 0.24 + t * (top - 0.24);
      for (let i = 0; i < 7; i++) {
        const phi = i * TAU / 7;
        vertex(14.2 * cos(stem(t)) + width * cos(phi), y, 14.2 * sin(stem(t)) + width * sin(phi),
          KELP, t >= 0.93 ? 0xc5902b : 0x638748, 0.96, 0.6, t, t * t * 0.18);
        const j = (i + 1) % 7;
        if (prev >= 0) quad(prev + i, row + i, row + j, prev + j);
      }
      prev = row;
    }
    for (let i = 0; i < 5; i++) {
      const reach = rng.range(1.07, 2.27), drop = rng.range(0.07, 0.79);
      const phase = rng.range(0, TAU);
      const tone = rng.pick([0x6b8c27, 0x989523, 0xb6982a]);
      for (let j = 0; j <= 15; j++) {
        const t = j / 15, row = pos.length / 3;
        const theta = stem(1) + t * reach / 14.2;
        const width = 0.012 + 0.076 * sin(t * Math.PI) * (1.0 + 0.2 * cos(41 * t));
        const r = 14.2 + t * (0.06 * (i - 2) + 0.11 * sin(phase + t * 5));
        const y = top + 0.22 * sin(t * 4) - drop * t * t + 0.14 * t * sin(phase + t * 11);
        for (const u of [-1, 1]) {
          const radius = r + width * u * sin(phase + t * 5);
          vertex(radius * cos(theta), y + width * u * cos(phase + t * 5), radius * sin(theta), KELP, tone, 1, u, 1 - 0.56 * t, 0.18 + 0.13 * t);
        }
        if (j) quad(row - 2, row - 1, row + 1, row);
      }
    }
  }

  // The skirts of the sand meet the base of the glass without a gap.
  const centre = vertex(0, sand(0, 0), 0, SAND, 0xcac4a5);
  const n = 144;
  for (let ring = 1; ring <= 28; ring++) {
    const row = pos.length / 3, r = RIM * ring / 28;
    for (let i = 0; i < n; i++) {
      const x = r * cos(TAU * i / n), z = r * sin(TAU * i / n);
      vertex(x, sand(x, z), z, SAND, 0xcac4a5);
      const j = (i + 1) % n;
      if (ring === 1) index.push(centre, row + j, row + i);
      else quad(row + i - n, row + j - n, row + j, row + i);
    }
  }
  const edge = pos.length / 3;
  for (let i = 0; i < n; i++) {
    const x = RIM * cos(TAU * i / n), z = RIM * sin(TAU * i / n);
    vertex(x, sand(x, z), z, ROCK, 0x586663);
    vertex(x, 0, z, ROCK, 0x12272b);
    const a = edge + 2 * i, b = edge + 2 * ((i + 1) % n);
    quad(a, b, b + 1, a + 1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geometry.setAttribute('aReef', new THREE.Float32BufferAttribute(detail, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return { geometry, shadow: footprint(stones) };
}

const VERTEX = /* glsl */ `
uniform float uTime;
attribute vec4 aReef;
varying vec3 vPoint, vNormalReef, vPaint, vReef;
varying float vDepth;
void main() {
  vec3 p = position;
  if (aReef.w > 0.0) {
    // A travelling surge along the tank. Adjacent blades share the long swell.
    float phase = uTime * 1.06 + 0.68 * p.x - 0.33 * p.z;
    float wave = sin(phase - 1.7 * aReef.z) + 0.24 * sin(2.7 * phase - p.y * 6.5);
    p.xz += normalize(vec2(-p.z, p.x)) * (aReef.w * wave);
    p.y -= aReef.w * wave * wave * 0.13;
  }
  vPoint = p;
  vPaint = color;
  vNormalReef = normal;
  vReef = aReef.xyz;
  vec4 eye = modelViewMatrix * vec4(p, 1.0);
  vDepth = length(eye.xyz);
  gl_Position = projectionMatrix * eye;
}`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform sampler2D uShadow;
uniform vec4 uPod[2];
varying vec3 vPoint, vNormalReef, vPaint, vReef;
varying float vDepth;
float grain(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.x + q.y) * q.z);
}
float mottle(vec2 p) {
  vec2 q = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(grain(q), grain(q + vec2(1, 0)), f.x),
             mix(grain(q + vec2(0, 1)), grain(q + 1.0), f.x), f.y);
}
// The thin filaments of light are where successive wave fronts focus. A long,
// slowly moving envelope picks out pools of sand beneath breaks in the canopy.
vec2 sunlit(vec2 w) {
  vec2 p = 4.1 * w + 1.1 * sin(w.yx * 3.52 + uTime * vec2(0.54, -0.73));
  vec2 q = p + 0.55 * sin(p.yx + 0.88 * uTime) + uTime * vec2(-0.32, 0.49);
  vec2 band = abs(sin(q));
  float caustic = exp(-8.0 * min(band.x, band.y)) + 0.19 * exp(-3.0 * abs(sin(q.x + q.y)));
  float light = mottle(0.29 * w + vec2(0.059, 0.032) * uTime);
  float shafts = sin(1.13 * w.y + 0.55 * w.x + 0.61 * sin(0.45 * w.x + 0.63 * uTime));
  return vec2(smoothstep(0.31, 1.06, light + 0.34 * shafts), caustic);
}
// Broad penumbra at this depth. The head, paddles and flukes break up the
// shadow on the sand, without putting the projection in the game's shadow map.
float eclipse(vec4 animal, float size) {
  vec2 d = (vPoint.xz - animal.xy) / size;
  vec2 p = vec2(dot(d, animal.zw), abs(dot(d, animal.wz * vec2(1.0, -1.0))));
  float body = length(vec2(p.x * 0.295, p.y)) - 0.99;
  float fins = length(vec2(p.x - 0.75 + p.y * 0.37, p.y * 0.33)) - 0.56;
  float tail = length(vec2(p.x + 3.35 + p.y * 0.3, p.y * 0.36)) - 0.38;
  return 1.0 - smoothstep(-0.72, 0.81, min(body, min(fins, tail)));
}
void main() {
  vec3 n = normalize(vNormalReef);
  float sun = dot(n, normalize(vec3(-0.4, 1.0, -0.26)));
  vec2 w = vPoint.xz + vPoint.y * vec2(0.29, -0.41);
  vec2 beam = sunlit(w);
  vec2 rock = vPoint.xz + vPoint.y * vec2(0.38, 0.65);
  vec3 base = vPaint;
  float ao = 1.0;
  // Suppress subpixel grit on the far side and at grazing angles.
  float close = 1.0 - smoothstep(0.018, 0.1, length(fwidth(rock)));
  vec2 uv = vReef.yz;
  if (vReef.x < 0.5) {
    // Ripples in the sand, shell grit, and dark mineral seams between crests.
    float shade = max(eclipse(uPod[0], 1.0), 0.77 * eclipse(uPod[1], 0.635));
    ao = texture2D(uShadow, 0.5 + vPoint.xz / ${RIM * 2}).r * (1.0 - 0.41 * shade);
    beam *= 1.0 - 0.43 * shade;
    float stain = mottle(rock * 1.19);
    float crest = 14.0 * rock.y + 4.2 * rock.x + 7.3 * stain + 1.7 * sin(rock.x * 1.73);
    float clarity = 1.0 - smoothstep(0.6, 4.1, fwidth(crest));
    float ripple = clarity * (0.128 * sin(crest) - 0.059 * sin(2.0 * crest));
    float grit = grain(floor(rock * 112.0)) - 0.5;
    base *= mix(vec3(0.46, 0.77, 0.89), vec3(0.92, 0.96, 0.87), stain);
    base *= 0.77 + ripple + 0.19 * stain + 0.24 * grit * close;
  } else if (vReef.x < 1.5) {
    // Avoid streaks on steep faces with a second, differently inclined plane.
    vec2 face = vPoint.xy + vPoint.z * vec2(-0.47, 0.38);
    float speck = 0.46 * mottle(rock * 13.7) + 0.57 * mottle(face * 19.4)
      + 0.43 * mottle(rock * 37.2) + 0.26 * mix(0.5, grain(floor(face * 118.0)), close);
    float algae = smoothstep(0.55, 0.91, mottle(rock * 4.13) + 0.13 * speck);
    base *= mix(vec3(0.77, 0.86, 1.08), vec3(0.69, 1.08, 0.56), algae) * (0.21 + 1.11 * speck);
    ao = 0.48 + 0.52 * smoothstep(0.18, 0.42, vPoint.y);
  } else if (vReef.x < 2.5) {
    // Backlighting through the blade is nearly as strong as the top light.
    sun = 0.19 + 0.97 * abs(sun);
    ao = 0.5 + 0.5 * uv.y;
    float rib = exp(-23.0 * abs(uv.x));
    float vein = 0.07 * sin(uv.y * 122.0 - 5.2 * abs(uv.x));
    float margin = smoothstep(0.83, 1.0, abs(uv.x));
    base *= 1.17 + vein + 0.48 * rib + 0.59 * margin;
    base += vec3(0.16, 0.14, 0.019) * uv.y * (rib + 0.68 * margin);
    base *= mix(vec3(0.49, 0.81, 0.75), vec3(1.55, 1.4, 1.2), uv.y);
  } else if (vReef.x < 3.5) {
    vec2 rows = fract(vec2(uv.x * 1.9 + 0.5, uv.y * 8.0)) - 0.5;
    float spots = 1.0 - smoothstep(0.09, 0.27, length(rows));
    float freckle = grain(floor(uv * vec2(19.0, 46.0)));
    base = base * (1.11 + 0.46 * freckle) + vec3(0.38, 0.29, 0.25) * spots;
    ao = 1.0 - 0.48 * smoothstep(0.64, 1.0, abs(uv.x));
  }
  vec3 sky = vec3(0.115, 0.238, 0.32);
  vec3 key = vec3(0.83, 0.99, 0.97) * (0.095 + 1.15 * beam.x) * max(0.0, sun);
  vec3 ray = vec3(0.53, 0.77, 0.91) * beam.y * (0.21 + 0.74 * beam.x) * max(0.0, sun);
  vec3 light = base * sky + ao * (base * key + ray * (vec3(0.08) + base));
  light *= ao;
  light += vec3(0.001, 0.007, 0.013);
  // Red light falls off fastest in the water. Match the tint on the pod.
  float depth = smoothstep(8.0, 34.0, vDepth);
  light *= 1.0 - vec3(0.44, 0.15, 0.03) * depth;
  light = mix(light, vec3(0.003, 0.095, 0.14), 0.32 * depth);
  gl_FragColor = vec4(light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function buildReef(casters?: [THREE.Vector4, THREE.Vector4]): { group: THREE.Group; update: (seconds: number) => void } {
  const group = new THREE.Group();
  const time = { value: 0 };
  const pod = [new THREE.Vector4(50, 0, 0, 1), new THREE.Vector4(50, 0, 0, 1)];
  const { geometry, shadow } = reefGeometry();
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uShadow: { value: shadow }, uPod: { value: pod } }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    side: THREE.DoubleSide, vertexColors: true,
  });
  material.addEventListener('dispose', () => shadow.dispose());
  const mesh = new THREE.Mesh(geometry, material);
  group.name = 'Tideglass • Pacific reef';
  material.name = mesh.name = 'Tideglass • Kelp and sand';
  group.add(mesh);
  const update = (seconds: number) => {
    time.value = seconds;
    if (!casters) return;
    // Project the centres along the key light onto the bed, and pass the heading axis.
    for (let i = 0; i < 2; i++) {
      const { x, y: z, z: heading, w: height } = casters[i]!;
      pod[i]!.set(x + 0.4 * height, z + 0.26 * height, sin(heading), cos(heading));
    }
  };
  update(0);
  return { group, update };
}
