// Below Opal Falls. The same triangles that keep the swimmer inside the
// winding passage close the roof over it. No backdrops across the openings.
import * as THREE from 'three';
import type { ViewState } from '../../sim/viewState';
import { buildStillhouse } from './stillhouse';
import { smoothstep, TAU } from '../../core/math';
import { Rng } from '../../core/rng';
import { LANTERNS, STILL } from '../../world/country/stillhouse';
import { GROTTO_BOX, GROTTO_MOUTH, GROTTO_STEP, atGrottoMouth, grottoBed, grottoRoof } from '../../world/country/grotto';
import { assets } from '../assets';
import { ROCK_ID } from '../city/rockScan';
import type { Camera, CountryView } from './index';
import { landScan } from './land';

// Ridges of fluted stone hang clear of the swimming and walking envelope.
// They use the same triplanar rock and baked light as the roof in one draw.
function dripstone(pos: number[], indices: number[]): void {
  const rng = new Rng(885097);
  const fans = [
    // x, z, bearing, length of fissure, longest tooth
    [-2433, -71.5, 0.64, 5, 3.37],
    [-2423, -72.4, -0.48, 3.91, 3.52],
    [-2437, -77.8, 0.74, 3.4, 3.17],
    [-2439.9, -75.3, 0.38, 3.11, 2.74],
    [-2442.1, -78.1, -0.82, 3.16, 3.9],
    [-2440, -81.2, 0.13, 3.52, 2.35],
    [-2426, -84.6, 0.58, 6.5, 3.5],
    [-2434, -83.4, -0.21, 5.93, 4.21],
    [-2419.7, -79.4, -1.06, 5.42, 3.8],
    [-2430.3, -64.5, 0.84, 3.5, 1.21],
    [-2440, -61.7, 1.12, 2.8, 1.24],
    [-2449.3, -57, -0.61, 2.3, 0.78],
  ] as const;
  for (const [cx, cz, angle, width, fall] of fans) {
    const dx = Math.cos(angle),
      dz = Math.sin(angle);
    for (let t = -0.5; t < 0.5; t += rng.range(0.034, 0.097)) {
      const offset = rng.range(-0.17, 0.17);
      const x = cx + t * width * dx - dz * offset,
        z = cz + t * width * dz + dx * offset;
      const y = grottoRoof(x, z),
        safety = Math.max(2.75, grottoBed(x, z) + 3.15);
      const length = Math.min(y - safety, fall * rng.range(0.21, 1.24) * (1 - Math.abs(t) * 1.1));
      if (length < 0.25) continue;
      const r = length * rng.range(0.093, 0.194),
        lean = rng.range(-0.09, 0.09);
      const rings = [
        [-0.64 * r, 1.94],
        [0.08 * length, 1],
        [0.32 * length, 0.59],
        [0.83 * length, 0.26],
        [length, 0.024],
      ] as const;
      const sides = 8;
      for (let k = 0; k < rings.length; k++) {
        const [h, radius] = rings[k]!,
          base = pos.length / 3;
        for (let i = 0; i < sides; i++) {
          const a = angle + (i * TAU) / sides;
          const s = r * radius * rng.range(0.81, 1.14) * (i % 2 ? 1 : 0.68);
          pos.push(x + Math.cos(a) * s + lean * h, y - h, z + Math.sin(a) * s);
          if (!k) continue;
          const a0 = base + i,
            a1 = base + ((i + 1) % sides);
          indices.push(a0 - sides, a1 - sides, a0, a1 - sides, a1, a0);
        }
      }
    }
  }
}

export function grottoSkin(dress = false): THREE.BufferGeometry {
  const { minX, minZ, maxX, maxZ } = GROTTO_BOX;
  const s = GROTTO_STEP,
    nx = (maxX - minX) / s + 1,
    nz = (maxZ - minZ) / s + 1;
  const pos: number[] = [],
    indices: number[] = [];
  const vertices = new Int32Array(2 * nx * nz).fill(-1);
  const span = new Float32Array(nx * nz);
  const vertex = (k: number, top: number) => {
    const key = k * 2 + top;
    if (vertices[key] !== -1) return vertices[key]!;
    const x = minX + s * (k % nx),
      z = minZ + s * Math.floor(k / nx);
    vertices[key] = pos.length / 3;
    pos.push(x, top ? grottoRoof(x, z) : grottoBed(x, z), z);
    return vertices[key]!;
  };
  const face = (a: number, b: number, c: number, apron: boolean) => {
    if (!apron && !span[a] && !span[b] && !span[c]) return;
    indices.push(vertex(a, 0), vertex(b, 0), vertex(c, 0));
    if (!apron) indices.push(vertex(c, 1), vertex(b, 1), vertex(a, 1));
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = minX + s * i,
        z = minZ + s * j,
        k = j * nx + i;
      span[k] = grottoRoof(x, z) - grottoBed(x, z);
      if (!i || !j) continue;
      const apron = z > GROTTO_MOUTH.z;
      if (apron && !atGrottoMouth(x - s / 2, z)) continue;
      face(k - nx - 1, k - 1, k - nx, apron);
      face(k - nx, k - 1, k, apron);
    }
  if (dress) dripstone(pos, indices);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Cold light scatters through the flooded passage. The small cove to the
// west and the copper still on the shelf cast separate pools of light.
const sources = [
  [-2450, 0.55, -47.5, 4.4, 0.21, 0.49, 0.61],
  [-2449, -1.2, -58, 4.9, 0.038, 0.34, 0.41],
  [-2439, -1.4, -61, 3.9, 0.028, 0.29, 0.34],
  [-2431, -1.1, -68, 5.4, 0.075, 0.27, 0.45],
  [-2432, -2.1, -76, 8.5, 0.055, 0.52, 0.55],
  [-2442, -0.8, -78, 5.7, 0.07, 0.59, 0.58],
  [-2442.1, 1.3, -78.3, 2.84, 0.21, 0.86, 1.16],
  [-2432, 3.24, -73.6, 5.43, 0.056, 0.24, 0.27],
  [-2422.3, 2.8, -76.6, 4.63, 0.08, 0.17, 0.33],
  [-2420.4, -0.9, -76.2, 4.8, 0.095, 0.32, 0.42],
  [-2430.8, 3.8, -86.5, 5.8, 0.56, 0.19, 0.049],
  [-2424.3, 2.1, -83.5, 3.7, 0.35, 0.11, 0.028],
  [-2435.3, 1.6, -82.8, 3.4, 0.49, 0.19, 0.039],
] as const;

// A vertex light field keeps the cost of extra shafts and warm lamps off
// the pixel shader. None are scene lights that could shine through the hill.
function contactLight(x: number, y: number, z: number): number {
  if (z > -81.6 || y > 1.4 || y < -0.32) return 1;
  let factor = 1;
  for (const c of [STILL.boiler, STILL.tub]) {
    const d = Math.hypot(x - c.x, z - c.z) - c.radius;
    factor *= 0.08 + 0.92 * smoothstep(-0.12, 0.85, d);
  }
  for (const r of [STILL.pump, STILL.bench, STILL.casks]) {
    const d = Math.hypot(Math.max(0, r.minX - x, x - r.maxX), Math.max(0, r.minZ - z, z - r.maxZ));
    const dark = r === STILL.bench ? 0.51 : 0.94;
    factor *= 1 - dark * (1 - smoothstep(0, 0.72, d));
  }
  for (const [u, , v] of LANTERNS) factor *= 0.21 + 0.79 * smoothstep(0.11, 0.57, Math.hypot(x - u, z - v));
  return factor;
}

function bakeLight(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position'),
    n = g.getAttribute('normal');
  const light = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const gap = grottoRoof(x, z) - grottoBed(x, z);
    const ao = 0.42 + 0.58 * smoothstep(0, 4.5, gap);
    let r = 0.017,
      green = 0.032,
      b = 0.049;
    for (const [u, h, v, radius, red, jade, blue] of sources) {
      const dx = u - x,
        dy = h - y,
        dz = v - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const cos = (dx * n.getX(i) + dy * n.getY(i) + dz * n.getZ(i)) / Math.sqrt(0.16 + d2);
      const strength = (0.23 + 0.77 * Math.max(0, cos)) / (1 + d2 / (radius * radius)) ** 2;
      r += red * strength;
      green += jade * strength;
      b += blue * strength;
    }
    light[4 * i] = r * ao;
    light[4 * i + 1] = green * ao;
    light[4 * i + 2] = b * ao;
    light[4 * i + 3] = contactLight(x, y, z);
  }
  g.setAttribute('aIrradiance', new THREE.BufferAttribute(light, 4));
}

const rockVertex = /* glsl */ `
attribute vec4 aIrradiance;
varying vec4 vLight;
varying vec3 vP, vN;
void main() {
  vP = position;
  vN = normal;
  vLight = aIrradiance;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;

const rockFragment = /* glsl */ `
uniform sampler2D uStone;
uniform float uClock, uPower;
varying vec4 vLight;
varying vec3 vP, vN;

float rock(vec3 p, vec3 w) {
  vec3 stone = texture2D(uStone, p.zy).rgb * w.x + texture2D(uStone, p.xz).rgb * w.y
             + texture2D(uStone, p.xy).rgb * w.z;
  return dot(stone, vec3(0.2126,0.7152,0.0722));
}

void main() {
  vec3 p = vP - vec3(-2430.,-1.,-78.);
  vec3 n = normalize(vN + vec3(1.e-6));
  vec3 w = pow(abs(n),vec3(5.));
  w /= dot(w,vec3(1.));
  vec3 q = vec3(p.x,p.y + 0.19 * p.x - 0.14 * p.z,p.z);
  float wide = rock(q * vec3(0.089,0.153,0.13),w);
  float fine = rock(q * vec3(0.32,0.42,0.35),w);
  float seam = sin(q.y * 2.4 + 3.6 * wide + 0.27 * sin(p.z*2.));
  float vein = smoothstep(0.84,1.,seam) * smoothstep(0.17,0.32,wide);
  vec3 colour = mix(vec3(0.56,0.58,0.64),vec3(0.83,0.74,0.6),smoothstep(0.04,0.255,wide));
  colour *= (0.076 + fine * 1.48) * (0.44 + wide * 3.1) * (0.88 + 0.12 * seam);
  colour += vec3(0.4,0.49,0.45) * vein;
  vec3 eye = cameraPosition - vP;
  vec3 view = normalize(eye);
  vec3 normal = normalize(n - 0.25 * (dFdx(fine) * normalize(dFdx(p)) + dFdy(fine) * normalize(dFdy(p))));
  float wet = 1. - smoothstep(0.2, 3.1, p.y - wide * 3.);
  float gleam = pow(1. - clamp(dot(view,normal),0.,1.),3.) * (0.046 + 0.21 * wet);
  // The caustics track the waterline, then spread out and lose contrast with height.
  vec2 u = p.xz * 3.3 + p.y * vec2(1.14,1.92);
  float a = sin(u.x + sin(u.y * 0.9 + 0.61 * uClock) + 0.65 * uClock);
  float b = sin(u.y * 1.3 + sin(u.x - uClock * 0.43) - uClock * 0.78);
  float focus = pow(max(0.,1. - abs(a + b) * 1.55), 3.);
  float pool = (1. - smoothstep(0.1,4.6,p.y)) * smoothstep(0.002,0.108,vLight.g - vLight.r);
  float haze = 1. - exp(-0.016 * length(eye));
  vec3 base = colour * (0.87 + 0.21 * (1. - wet)) + gleam;
  vec3 lamp = vec3(0.61,0.26,0.067) * (uPower / (1. + 0.051 * dot(p-vec3(0.,4.,-8.),p-vec3(0.,4.,-8.))));
  vec3 lit = base * (vLight.rgb + lamp) * vLight.a * (1. + pool * (0.1 + 2.1 * focus));
  gl_FragColor = vec4(mix(lit,vec3(0.008,0.044,0.062),haze),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function buildGrotto(view: CountryView) {
  const stone = assets.texture(ROCK_ID) ?? landScan();
  stone.wrapS = stone.wrapT = THREE.RepeatWrapping;
  const clock = { value: 0 },
    power = { value: 0 };
  const updateStill = buildStillhouse(view, clock);
  const skin = grottoSkin(true);
  bakeLight(skin);
  const shell = new THREE.Mesh(
    skin,
    new THREE.ShaderMaterial({
      uniforms: { uStone: { value: stone }, uClock: clock, uPower: power },
      vertexShader: rockVertex,
      fragmentShader: rockFragment,
    }),
  );
  shell.name = 'opal-limestone';
  shell.visible = false;
  view.moving.add(shell);
  return (_night: number, time: number, sim: ViewState | null, cam: Camera) => {
    const { x, y, z } = cam;
    shell.visible = y < 24 && z < 150 && z > -109 && Math.abs(x - GROTTO_MOUTH.x) < 145;
    if (shell.visible) clock.value = time;
    power.value = updateStill(sim, shell.visible && z < -55 && x < -2408 && x > -2458);
  };
}
