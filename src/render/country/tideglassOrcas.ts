// The Tideglass projection. +Z towards the rostrum, +X towards the centre of the turn.
// The spine drives the whole skin, fins included. One opaque draw per animal.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const NOSE = 3.15;
export const CALF = 0.635;
type Section = readonly [number, number, number, number, number];
type Point = [x: number, y: number, z: number];

// Catmull-Rom through the sections of the body / hydrofoil. The first coordinate
// need not be evenly spaced, so we can turn tightly around the lip and fin tips.
function section(rows: readonly Section[], t: number): Section {
  const q = (rows.length - 1) * t;
  const i = Math.min(rows.length - 2, Math.floor(q));
  const a = rows[Math.max(0, i - 1)]!, b = rows[i]!, c = rows[i + 1]!, d = rows[Math.min(rows.length - 1, i + 2)]!;
  const s = q - i;
  const mix = (k: number) => b[k]! + 0.5 * s * ((c[k]! - a[k]!) + s * ((2 * a[k]! - 5 * b[k]! + 4 * c[k]! - d[k]!)
    + s * (3 * (b[k]! - c[k]!) + d[k]! - a[k]!)));
  return [mix(0), mix(1), mix(2), mix(3), mix(4)];
}

// Metres from lip, half breadth, crown, belly, dorsal keel. The tail stock is tall and
// laterally flattened until the vertebrae run out between the roots of the two flukes.
const BODY: Section[] = [
  [0.00, 0.003, -0.109, -0.115, 0],
  [0.03, 0.170, -0.013, -0.205, 0],
  [0.12, 0.335, 0.105, -0.319, 0],
  [0.27, 0.467, 0.341, -0.421, 0],
  [0.49, 0.574, 0.549, -0.532, 0],
  [0.79, 0.667, 0.694, -0.628, 0],
  [1.21, 0.751, 0.785, -0.715, 0],
  [1.69, 0.820, 0.825, -0.787, 0.01],
  [2.23, 0.856, 0.845, -0.827, 0.02],
  [2.84, 0.836, 0.813, -0.813, 0.04],
  [3.39, 0.769, 0.728, -0.755, 0.05],
  [4.05, 0.634, 0.562, -0.638, 0.05],
  [4.66, 0.472, 0.420, -0.487, 0.04],
  [5.15, 0.322, 0.314, -0.367, 0.04],
  [5.65, 0.198, 0.246, -0.276, 0.04],
  [6.04, 0.124, 0.168, -0.212, 0.03],
  [6.28, 0.116, 0.101, -0.157, 0.01],
  [6.51, 0.145, 0.047, -0.119, 0],
  [6.69, 0.073, 0.002, -0.071, 0],
  [6.76, 0.006, -0.030, -0.041, 0],
];

// Span, rise, leading and trailing edges measured from the lip, half thickness.
const FLIPPER: Section[] = [
  [0.46, -0.29, 1.10, 2.01, 0.12],
  [0.76, -0.42, 1.22, 2.06, 0.135],
  [0.98, -0.57, 1.41, 2.09, 0.109],
  [1.19, -0.76, 1.57, 2.30, 0.085],
  [1.37, -0.96, 1.77, 2.52, 0.069],
  [1.49, -1.12, 1.98, 2.58, 0.050],
  [1.55, -1.21, 2.16, 2.50, 0.033],
  [1.57, -1.24, 2.33, 2.34, 0.003],
];
const FLUKE: Section[] = [
  [0.00, -0.035, 6.27, 6.75, 0.113],
  [0.09, -0.035, 6.26, 6.87, 0.108],
  [0.27, -0.027, 6.29, 6.93, 0.095],
  [0.50, -0.008, 6.36, 6.92, 0.075],
  [0.80, 0.028, 6.51, 6.90, 0.062],
  [1.05, 0.061, 6.71, 6.97, 0.047],
  [1.23, 0.075, 6.95, 7.06, 0.031],
  [1.31, 0.036, 7.14, 7.16, 0.005],
];
const DORSAL: Section[] = [
  [0.000, 0.560, 2.54, 4.18, 0.20],
  [0.000, 0.760, 2.63, 3.86, 0.165],
  [0.002, 0.895, 2.76, 3.57, 0.113],
  [0.009, 1.065, 2.84, 3.40, 0.087],
  [0.020, 1.262, 2.94, 3.35, 0.059],
  [0.032, 1.438, 3.07, 3.37, 0.042],
  [0.047, 1.575, 3.21, 3.43, 0.035],
  [0.062, 1.666, 3.36, 3.48, 0.022],
  [0.073, 1.699, 3.46, 3.47, 0.003],
];

function skin(calf: boolean): THREE.BufferGeometry {
  const xyz: number[] = [], index: number[] = [], markings: number[] = [];
  // Continuous rings with a shared seam so that the reflection runs all the way around.
  function loft(part: number, along: number, around: number,
    ring: (t: number) => (cos: number, sin: number) => Point, reverse = false): void {
    const first = xyz.length / 3;
    for (let i = 0; i <= along; i++) {
      const t = i / along;
      const at = ring(t);
      for (let j = 0; j < around; j++) {
        const a = TAU * j / around;
        const s = Math.sin(a), c = Math.cos(a);
        xyz.push(...at(c, s));
        markings.push(part, t, s, c);
        if (i === along) continue;
        const k = first + i * around + j;
        const l = first + i * around + (j + 1) % around;
        if (reverse) index.push(k, l, k + around, l, l + around, k + around);
        else index.push(k, k + around, l, l, k + around, l + around);
      }
    }
    // Close the tiny end rings at the nose and at each foil tip. The eye
    // already closes to a point and the two flukes meet at the midline.
    if (part === 4) return;
    for (const end of [0, 1]) {
      if (!end && part !== 0) continue;
      const centre = xyz.length / 3;
      xyz.push(...ring(end)(0, 0));
      markings.push(part, end, 0, 0);
      const base = first + end * along * around;
      for (let j = 0; j < around; j++) {
        const k = base + j, l = base + (j + 1) % around;
        if (reverse === !!end) index.push(centre, k, l);
        else index.push(centre, l, k);
      }
    }
  }

  loft(0, 76, 48, (t) => {
    const [d, width, high, low, keel] = section(BODY, t);
    const plump = calf ? 1 + 0.085 * Math.exp(-((d - 1.35) ** 2) / 3) : 1;
    return (c, s) => {
      const y = (high + low + s * (high - low)) * 0.5;
      const crease = Math.exp(-(((y + 0.107 - d * 0.021) / 0.031) ** 2)) * Math.max(0, 1 - d);
      return [c * (width * plump - 0.009 * crease), y * plump + keel * Math.max(0, s) ** 12, NOSE - d - 0.007 * crease];
    };
  });

  // A female's falcate dorsal, the pup's shorter and more gently swept.
  loft(1, 25, 22, (t) => {
    const [x, h, fore, aft, w] = section(DORSAL, t);
    return (c, s) => {
      const u = (1 - s) * 0.5;
      const nick = calf ? 0 : 0.039 * Math.exp(-(((t - 0.56) / 0.029) ** 2)) * u ** 5;
      return [x + w * c * (1.35 - 0.8 * u), calf ? h - 0.23 * t : h, NOSE - fore - u * (aft - fore) + nick];
    };
  });
  for (const side of [-1, 1]) {
    loft(2, 21, 24, (t) => {
      const [x, h, fore, aft, thickness] = section(FLIPPER, t);
      return (c, s) => {
        const r = c * thickness * (1 + 0.37 * s);
        return [side * (x + 0.65 * r), h + 0.76 * r, NOSE - (fore + aft) * 0.5 + (aft - fore) * 0.5 * s];
      };
    }, side > 0);
    loft(3, 21, 20, (t) => {
      const [x, h, fore, aft, thickness] = section(FLUKE, t);
      return (c, s) => [side * x, h + thickness * c * (1 + 0.25 * s), NOSE - (fore + aft) * 0.5 + (aft - fore) * 0.5 * s];
    }, side > 0);
    // The actual eye is tucked just ahead of and below the white field.
    loft(4, 10, 16, (t) => {
      const r = Math.sin(Math.PI * t);
      const x = Math.cos(Math.PI * t);
      return (c, s) => [side * ((calf ? 0.703 : 0.657) + 0.041 * x - 0.013 * s * r), 0.018 + 0.052 * c * r, NOSE - 0.80 + 0.069 * s * r];
    }, side < 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('aSkin', new THREE.Float32BufferAttribute(markings, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 1.2; // caudal stroke and the inside curve of the turn
  return g;
}

// The projection and the pair off Pilot Rock use the same immutable meshes.
// Only their poses, light and surroundings differ.
const skins: THREE.BufferGeometry[] = [];
export function orcaSkin(calf: boolean) {
  return skins[Number(calf)] ??= skin(calf);
}

export const ORCA_VERTEX = /* glsl */`
attribute vec4 aSkin;
uniform vec4 uSwim; // seconds, phase, power, curvature in model space
#ifdef SURFACING
  uniform float uArch;
#endif
varying vec4 vSkin;
varying vec3 vRest;
varying vec3 vN;
varying vec3 vWorld;

mat2 turn(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, s, -s, c);
}

void main() {
  vRest = position;
  vSkin = aSkin;
  vec3 p = position, n = normal;
  float phase = uSwim.y;
  // Ease the highlight across the roots where the fins blend into the trunk.
  if (abs(aSkin.x - 1.0) < 0.5) {
    vec3 back = normalize(vec3(1.3 * p.x, p.y, -0.16));
    n = normalize(mix(back, n, smoothstep(0.10, 0.31, aSkin.y)));
  }
  if (abs(aSkin.x - 2.0) < 0.5) {
    // Roll the paddles independently about their shoulders.
    float side = sign(p.x);
    vec2 shoulder = vec2(side * 0.64, -0.36);
    mat2 stroke = turn(side * (0.11 * sin(phase * 0.5 + side) + 0.035 * sin(phase)));
    p.xy = shoulder + stroke * (p.xy - shoulder);
    n.xy = stroke * n.xy;
    vec3 chest = normalize(vec3(p.xy, 0.11 * (p.z - 0.88)));
    n = normalize(mix(chest, n, smoothstep(0.09, 0.36, aSkin.y)));
  }

  // A dorso-ventral travelling wave, followed by the pitch of the flukes
  // about the end of the stock. Apply its inverse transpose to the normals.
  float t = max(0.0, (0.81 - p.z) / 4.75);
  float wave = phase - 2.15 * t;
  float power = uSwim.z;
  float heave = 0.0045 * sin(phase + 1.5);
  float hinge = power * 0.31 * cos(phase - 1.64);
  float slope = power * t * (2.0 * sin(wave) - 2.15 * t * cos(wave)) / -4.75;
  float nose = max(0.0, p.z);
  p.y += power * t * t * sin(wave) + hinge * max(0.0, -3.13 - p.z) + heave * nose * nose;
  slope += 2.0 * heave * nose - hinge * step(p.z, -3.13);
  #ifdef SURFACING
    // Bow the back over the crest. The head starts down before the fin,
    // with the tail stock still trailing below the water.
    float arch = uArch * (p.z > 0.0 ? 0.019 : 0.074);
    p.y -= arch * p.z * p.z;
    slope -= 2.0 * arch * p.z;
  #endif
  n.z -= slope * n.y;

  // Wrap the whole length onto the swim path so the tail follows the head.
  float r = 1.0 / uSwim.w;
  float a = p.z * uSwim.w;
  float width = r - p.x;
  p.xz = vec2(r - width * cos(a), width * sin(a));
  n.z *= r / width;
  n.xz = turn(-a) * n.xz;
  vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
  vN = normalize(mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

export const ORCA_MARKINGS = /* glsl */`
uniform float uYoung;
uniform mat4 uDisplay;
uniform vec4 uSwim;
varying vec4 vSkin;
varying vec3 vRest;
varying vec3 vN;
varying vec3 vWorld;

float ink(float edge) {
  float aa = max(fwidth(edge) * 0.65, 0.002);
  return 1.0 - smoothstep(-aa, aa, edge);
}

void main() {
  vec3 n = normalize(vN);
  vec3 v = cameraPosition - vWorld;
  float depth = length(v);
  v /= depth;
  float face = max(0.0, dot(n, v));
  float d = ${NOSE} - vRest.z;
  float y = vRest.y;
  float h = vSkin.z;
  float cream = 0.0, grey = 0.0, crease = 0.0, silver = 0.0;

  if (vSkin.x < 0.5) {
    // A sharp lip, fading at the corner of the jaw into the throat and
    // the slim ventral field that curls up each flank behind the dorsal.
    float q = min(d / 0.90, 1.0);
    float lip = -0.112 - 0.039 * sin(3.14 * q) + 0.072 * q * q;
    float belly = h + 0.88 + 0.22 * smoothstep(4.67, 5.54, d);
    float jaw = mix(y - lip, belly, smoothstep(0.83, 1.40, d));
    float b = (h + 1.0) * 0.90;
    float sweep = (d - 3.98 - 0.15 * b - 0.91 * b * b) / (0.86 - 0.33 * min(1.0, b));
    float flank = length(vec2(sweep, b)) - 1.0;
    float blend = max(0.0, 0.24 - abs(flank - jaw));
    cream = ink(min(jaw, flank) - blend * blend / 0.96);
    crease = ink(abs(y - lip) - 0.013) * (1.0 - smoothstep(0.80, 0.97, d));

    // White post-ocular fields, different on each flank and each animal.
    float eye = (d - 1.403 + 0.028 * sign(vRest.x)) / (0.51 + 0.033 * uYoung);
    float arc = 0.211 + 0.069 * eye - 0.032 * eye * eye;
    float marking = length(vec2(eye, (y - arc) / (0.18 - 0.036 * clamp(eye, -1.0, 1.0)))) - 1.0;
    cream = max(cream, ink(marking));
    float socket = length(vec2((d - 0.80) / 0.105, (y - 0.018) / 0.069));
    crease = max(crease, 0.60 * (1.0 - smoothstep(0.68, 1.19, socket)));

    // Open, smoke-grey saddle behind the fin with two pointed lower ends.
    float horn = clamp((h - 0.18) * 1.22, 0.0, 1.0);
    float saddle = abs(d - 3.57 - 0.59 * horn + uYoung * 0.09) - (0.39 + 0.11 * sin(3.14 * horn)) * sqrt(horn);
    float fork = length(vec2((d - 3.64) / 0.38, (h - 0.66) / 0.18));
    grey = (1.0 - smoothstep(-0.055, 0.045, saddle)) * smoothstep(0.16, 0.30, h);
    grey *= mix(0.18, 1.0, smoothstep(0.81, 1.12, fork));
    // A few pale healed rakes identify the mother even in silhouette changes.
    float sweepY = y - 0.31 + 0.43 * (d - 2.64) + 0.22 * (d - 2.64) * (d - 2.64);
    float stria = abs(fract(sweepY * 29.0 + 0.5) - 0.5);
    silver = (1.0 - smoothstep(0.32, 0.57, abs(d - 2.64 - 1.9 * sweepY)))
      * (1.0 - smoothstep(0.034, 0.079, abs(sweepY))) * (1.0 - uYoung);
    silver *= (1.0 - smoothstep(0.035, 0.19, stria)) * (1.0 - smoothstep(0.013, 0.057, fwidth(sweepY)));
    // Blowhole in the crown of the melon.
    float blow = length(vec2(vRest.x / 0.107, (d - 1.15 - 2.4 * vRest.x * vRest.x) / 0.024));
    if (y > 0.5) crease = max(crease, ink(blow - 1.0));
  } else if (abs(vSkin.x - 3.0) < 0.5) {
    // The underside of each fluke shows white inside a dark trailing margin.
    cream = smoothstep(0.28, 0.49, -vSkin.w) * (1.0 - smoothstep(0.75, 0.96, vSkin.y));
  }

`;

const FRAGMENT = ORCA_MARKINGS + /* glsl */`
  float time = uSwim.x;
  // A pair of refracted wave trains fixed in the water, not painted on the animal.
  vec3 pool = vWorld - uDisplay[3].xyz;
  vec2 w = pool.xz + pool.y * vec2(0.29, -0.41);
  vec2 p = 4.1 * w + 1.1 * sin(w.yx * 3.52 + time * vec2(0.54, -0.73));
  vec2 lines = abs(sin(p + 0.55 * sin(p.yx + 0.88 * time) + time * vec2(-0.32, 0.49)));
  float light = exp(-10.0 * min(lines.x, lines.y)) * smoothstep(-0.2, 0.83, n.y);
  float shimmer = sin(dot(w, vec2(9.3, 16.1)) + 2.5 * sin(p.x + p.y) + time);
  light *= 0.93 + 0.32 * shimmer;
  vec3 l = normalize(vec3(-0.40, 1.0, -0.26));
  float sun = smoothstep(-0.72, 0.86, dot(n, l));
  float sky = n.y * 0.5 + 0.5;
  vec3 halfV = normalize(l + v);
  vec3 r = reflect(-v, n);
  float strip = 0.68 + 0.075 * sin(p.x * 0.55 + time);
  float glint = pow(max(dot(halfV, n), 0.0), 55.0);
  float gloss = 0.51 * smoothstep(0.27, 1.0, r.y) + 0.49 * exp(-13.0 * abs(r.y - strip));
  float rim = pow(1.0 - face, 3.1);

  vec3 dark = vec3(0.002, 0.005, 0.012) + vec3(0.006, 0.017, 0.030) * sky;
  vec3 white = mix(vec3(0.81, 0.96, 1.0), vec3(1.0, 0.92, 0.76), uYoung);
  vec3 pigment = mix(dark, vec3(0.145, 0.240, 0.298), grey * (1.0 - 0.28 * uYoung));
  pigment = mix(pigment, white, cream);
  pigment += vec3(0.032, 0.065, 0.077) * silver;

  // Soft blue-green bounce from the reef below and a deep contact shadow
  // under each paddle. Give even the underside some volume at visitor height.
  vec3 fill = vec3(0.08, 0.22, 0.32) + vec3(0.88, 0.81, 0.74) * sun;
  float grain = sin(18.0 * y + 2.4 * sin(5.0 * d)) * sin(24.0 * vRest.x + 10.0 * d);
  float root = length(vec3(abs(vRest.x) - 0.77, y + 0.45, (d - 1.67) * 0.55));
  float shade = smoothstep(0.04, 0.40, root);
  vec3 col = pigment * fill * (0.60 + 0.4 * sqrt(face));
  col += vec3(0.09, 0.32, 0.45) * (0.17 * gloss + 0.66 * glint + 0.30 * light);
  col += vec3(0.38, 0.83, 0.91) * pow(glint, 4.0) * 0.25;
  col += vec3(0.0, 0.039, 0.042) * pow(max(-r.y, 0.0), 6.0);
  col *= (0.57 + 0.43 * shade) * (1.0 + 0.039 * grain);
  col *= 1.0 + cream * (0.045 * shimmer + 0.065 * sin(1.25 * p.y + 1.8 * sin(0.65 * p.x)));
  col += vec3(0.09, 0.47, 0.64) * rim * (0.27 + 0.73 * sky);
  col *= 1.0 - 0.91 * crease;
  if (vSkin.x > 3.5) {
    float iris = smoothstep(0.60, 0.85, cos(3.14 * vSkin.y));
    col = vec3(0.002, 0.004, 0.008) + vec3(0.052, 0.031, 0.017) * iris * (1.0 - smoothstep(0.90, 0.97, cos(3.14 * vSkin.y)));
    col += vec3(0.67, 0.94, 1.0) * pow(max(dot(n, halfV), 0.0), 36.0);
  }
  col = mix(col, vec3(0.003, 0.096, 0.125), 0.33 * smoothstep(7.0, 40.0, depth));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Come alongside, then fall back to the mother's wake. The calf rises a beat later.
function track(t: number, calf: boolean, out: THREE.Vector3): number {
  const close = (0.5 + 0.5 * Math.sin(0.24 * t - 0.8)) ** 3;
  const a = TAU / 27 * t + 0.047 * Math.sin(0.48 * t) + 0.09 - (calf ? 0.44 - 0.29 * close : 0);
  const r = 8.09 + 0.30 * Math.sin(0.26 * t) + (calf ? 2.63 - 0.12 * close : 0);
  const arc = (0.5 + 0.5 * Math.cos(0.24 * (t - (calf ? 4.7 : 3.5)))) ** 4;
  const y = calf ? 4.92 + 0.38 * Math.sin(0.55 * t) + 1.19 * arc - 0.34 * close
    : 3.99 + 0.21 * Math.sin(0.34 * t) + 1.44 * arc;
  out.set(-r * Math.cos(a), y, r * Math.sin(a));
  return close;
}

export function buildOrcas() {
  const group = new THREE.Group();
  group.name = 'Tideglass • The pod';
  const velocity = new THREE.Vector3(), last = new THREE.Vector3();

  // Shared with the reef for the soft shadows on the sand, mother first.
  const casters: [THREE.Vector4, THREE.Vector4] = [new THREE.Vector4(), new THREE.Vector4()];

  function swimmer(calf: boolean, shadow: THREE.Vector4) {
    const swim = new THREE.Vector4();
    const mat = new THREE.ShaderMaterial({
      name: 'Tideglass • Orca',
      vertexShader: ORCA_VERTEX, fragmentShader: FRAGMENT,
      uniforms: { uSwim: { value: swim }, uYoung: { value: calf ? 1 : 0 }, uDisplay: { value: group.matrixWorld } },
    });
    const mesh = new THREE.Mesh(orcaSkin(calf), mat);
    mesh.name = calf ? 'Calf' : 'Mother';
    const size = calf ? CALF : 1;
    mesh.scale.setScalar(size);
    group.add(mesh);
    return (t: number) => {
      const pos = mesh.position;
      const close = track(t, calf, pos);
      track(t - 0.05, calf, last);
      track(t + 0.05, calf, velocity);
      velocity.sub(last).normalize();
      // As the calf catches up it rolls in towards her. She turns her head
      // and lifts the inside paddle, then both settle back into the glide.
      const bank = calf ? -0.14 + 0.15 * Math.sin(t * 0.68) - 0.17 * close
        : -0.102 + 0.067 * Math.cos(t * 0.41) + 0.12 * close;
      const heading = Math.atan2(velocity.x, velocity.z) + (calf ? 0.115 : -0.047) * close;
      shadow.set(pos.x, pos.z, heading, pos.y);
      mesh.rotation.set(-Math.asin(velocity.y), heading, bank, 'YXZ');
      const phase = calf ? 3.19 * t + 0.41 * Math.sin(0.73 * t) + 1.24 : 2.43 * t + 0.49 * Math.sin(0.58 * t);
      const glide = 0.5 + 0.5 * Math.sin(calf ? 0.64 * t : 0.55 * t - 1.32);
      swim.set(t, phase, 0.36 + 0.49 * glide, size / Math.hypot(pos.x, pos.z));
    };
  }

  const adult = swimmer(false, casters[0]), young = swimmer(true, casters[1]);
  const update = (seconds: number) => {
    adult(seconds);
    young(seconds);
  };
  update(0);
  return { group, update, casters };
}
