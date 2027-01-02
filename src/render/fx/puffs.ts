// Volume puffs: camera-facing quads shaded with tileable noise into soft, billowing lumps that burn (an HDR temperature
// ramp) or smoke (a dark-to-pale albedo lit as a ball: by the sun on one side by day, by the fire under it at night).
// One instanced draw carries every fireball lobe, flame tongue, smoke and dust puff, ember, the fires' light pools on the
// ground and the blasts' flashes, drawn back to front with premultiplied alpha: smoke occludes, hot cores glow, and an
// instance with no cover (alpha 0) adds light. Puffs fade where they meet the ground, the car the player drives (softBy) and
// when the eye is inside them.
//
// The emitters (vehicle, fire, groundFire, tyre, driving, blastDust, trail, debrisTrail, burst) decide what a fire, a
// damaged car or a skid gives off; each puff's turn, size and timing comes from a hash of its serial, never Math.random.
// A puff born small and dense grows, thins and pales as it ages, drifts with the game's wind (setAir) more the older it
// is, wobbles a little, and starts with a share of its source's velocity, so a moving car leaves a trail and a stopped one
// a column. The emitters lay puffs closer than their birth size, so a column reads as one body, not a string of beads.

import { inPlanRect, type Frame } from '../../world/frame';
import * as THREE from 'three';
import type { Vehicle } from '../../sim/entities';
import { hash01, puffNoiseTexture } from './noise';

const VS = /* glsl */ `
attribute vec4 iPos;
attribute vec4 iParam;
attribute vec4 iTint;
attribute vec4 iLook;
attribute vec3 iAxis;
uniform vec3 uSunDir;
uniform vec4 uCar;
varying vec2 vUv;
varying vec4 vParam;
varying vec3 vTint;
varying vec4 vLook;
varying vec4 vBasis;
varying vec3 vSunV;
varying vec3 vUpV;
varying float vAbove;
varying float vNear;
varying float vFlame;
varying vec3 vAt;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vParam = iParam;
  vTint = iTint.rgb;
  vLook = iLook;
  float size = iPos.w;
  float c = cos(iParam.x);
  float s = sin(iParam.x);
  vec2 q = position.xy * size;
  vec4 mvPosition;
  vec2 right = vec2(c, s);
  vec2 up = vec2(-s, c);
  // A flame: hot and stretched upright.
  vFlame = step(0.02, iParam.y) * step(1.2, iAxis.y);
  vAt = iPos.xyz;
  if (iLook.z > 1.5) {
    // A pool of light lying on the ground, turned by rot. The quad's up runs towards -z, so that it faces up: towards
    // +z it faced the ground and was culled from above.
    mvPosition = modelViewMatrix * vec4(iPos.x + q.x * c - q.y * s, iPos.y, iPos.z - q.x * s - q.y * c, 1.0);
    vAbove = 1.0;
    vNear = 1.0;
  } else {
    mvPosition = modelViewMatrix * vec4(iPos.xyz, 1.0);
    // Stretched along a world axis as it is seen (a flame up, a rocket's trail along its flight; round end on), the
    // rot a small lean off it; without an axis the rot turns it freely.
    float al = length(iAxis);
    float stretch = 1.0;
    if (al > 0.001) {
      vec2 av = (viewMatrix * vec4(iAxis / al, 0.0)).xy;
      float l = length(av);
      vec2 u = l > 0.0001 ? av / l : vec2(0.0, 1.0);
      up = vec2(u.x * c - u.y * s, u.x * s + u.y * c);
      right = vec2(up.y, -up.x);
      stretch = mix(1.0, al, min(l, 1.0));
    }
    vec2 r = right * q.x + up * q.y * stretch;
    mvPosition.xy += r;
    vAt += r.x * vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) + r.y * vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    // A glow can be pulled towards the eye (a fire's light over the near side of its car).
    mvPosition.z += iLook.w;
    // World height of this corner: the quad lies in the view plane (camera right and up are viewMatrix rows).
    float wy = iPos.y + r.x * viewMatrix[1][0] + r.y * viewMatrix[1][1];
    vAbove = (wy - iTint.w) / max(size * 0.3, 0.05);
    vNear = -mvPosition.z / max(size, 0.05);
    // Smoke in the way from the eye to the car he drives (uCar, w 1 while he does) thins out to a haze; what lies low,
    // off his tyres or a crash, does not hide the road ahead and stays.
    vec3 way = uCar.xyz - cameraPosition;
    float far = max(length(way), 0.01);
    float along = clamp(dot(iPos.xyz - cameraPosition, way) / (far * far), 0.0, 1.0);
    float off = length(iPos.xyz - cameraPosition - way * along);
    float in_ = uCar.w * (1.0 - smoothstep(1.4 + size * 0.5, 2.4 + size, off)) * (1.0 - vFlame) * smoothstep(-0.35, 0.6, iPos.y - uCar.y);
    vParam.z *= 1.0 - 0.6 * in_;
  }
  vBasis = vec4(right, up);
  vSunV = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
  vUpV = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FS = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uLight;
uniform float uFire;
uniform float uSun;
uniform float uTime;
varying vec2 vUv;
varying vec4 vParam;
varying vec3 vTint;
varying vec4 vLook;
varying vec4 vBasis;
varying vec3 vSunV;
varying vec3 vUpV;
varying float vAbove;
varying float vNear;
varying float vFlame;
varying vec3 vAt;
uniform vec4 uBody;
uniform vec4 uBodyAt;
#include <fog_pars_fragment>
// How far \`q\` lies outside a box of half sizes \`b\`.
float outside(vec3 q, vec3 b) {
  return length(max(abs(q) - b, 0.0));
}
vec3 fireRamp(float t) {
  vec3 c = mix(vec3(0.0), vec3(0.55, 0.06, 0.01), smoothstep(0.0, 0.3, t));
  c = mix(c, vec3(1.0, 0.3, 0.035), smoothstep(0.25, 0.55, t));
  c = mix(c, vec3(1.0, 0.68, 0.22), smoothstep(0.5, 0.85, t));
  return mix(c, vec3(1.0, 0.93, 0.78), smoothstep(0.85, 1.15, t));
}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float seed = vParam.w;
  if (vLook.z > 0.5) {
    // Light only (embers, a fire's glow and its pool on the ground, a blast's flash): added, covering nothing.
    float k = vLook.z > 1.5 ? (1.0 - r) * (1.0 - r) * (0.75 + 0.25 * texture2D(uNoise, vUv * 0.7 + seed).r) : exp(-5.0 * r * r) - 0.0067;
    float fogK = 1.0;
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        fogK = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        fogK = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
      #endif
    #endif
    vec3 add = vTint * max(k, 0.0) * vParam.z * fogK * uFire;
    if (max(add.r, max(add.g, add.b)) < 0.002) discard;
    gl_FragColor = vec4(add, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb, 0.0);
    return;
  }
  float heat = vParam.y;
  float age = vLook.x;
  // A flame (stretched, hot): its noise climbs, so tongues lick upward and break off at the top.
  float flame = vFlame;
  vec2 o = vec2(fract(seed * 13.17), fract(seed * 7.73));
  vec2 ua = vUv * 0.55 + o;
  vec2 ub = vUv * 1.3 + o.yx * 1.7;
  ua.y -= uTime * 0.45 * flame;
  ub.y -= uTime * 1.1 * flame;
  vec4 a = texture2D(uNoise, ua);
  vec4 b = texture2D(uNoise, ub);
  float n = a.r * 0.6 + b.g * 0.4;
  float h01 = vUv.y;
  // Flames narrow to the top; their ridged noise cuts the top into tongues.
  vec2 pf = vec2(p.x / mix(1.0, mix(1.2, 0.5, h01), flame), p.y);
  float rf = length(pf);
  float tongue = flame * smoothstep(0.15, 0.95, h01) * (b.b - 0.3) * 1.2;
  float shape = 1.0 - rf + (n - 0.5) * 0.85 + (a.a - 0.5) * 0.3 - tongue;
  // Soft edged, softer with age as it thins; never cut by the quad's circle.
  float soft = mix(mix(0.3, 0.75, age), 0.22, flame);
  float dens = smoothstep(0.0, soft, shape) * smoothstep(1.0, 0.62, r);
  // Smoke is deepest through the middle of a puff: least light comes out there, and its rim is a thin veil.
  float deep = mix(smoothstep(0.05, 0.8, shape), 1.0, flame);
  dens *= mix(0.45, 1.0, deep);
  float cover = dens * vParam.z * clamp(vAbove, 0.0, 1.0) * smoothstep(0.15, 0.6, vNear);
  if (uBody.w > 0.0) {
    // Thins to nothing where it meets the player's car (its body and its cabin as boxes), not cut off along its panels.
    vec3 w = vAt - uBodyAt.xyz;
    float s = sin(uBodyAt.w);
    float c = cos(uBodyAt.w);
    vec3 q = vec3(w.x * c - w.z * s, w.y, w.x * s + w.z * c);
    float gap = min(outside(q - vec3(0.0, uBody.y * 0.3, 0.0), vec3(uBody.x, uBody.y * 0.32, uBody.z)), outside(q - vec3(0.0, uBody.y * 0.5, -uBody.z * 0.1), vec3(uBody.x * 0.72, uBody.y * 0.48, uBody.z * 0.45)));
    cover *= mix(1.0, smoothstep(0.0, 0.4, gap), 1.0 - flame);
  }
  if (cover < 0.003) discard;
  // A ball's normal in view space, bumped by the noise.
  vec2 sp = p.x * vBasis.xy + p.y * vBasis.zw;
  float z = sqrt(max(1.0 - r * r, 0.0));
  vec3 nrm = normalize(vec3(sp * 0.9 + vec2(a.r - a.a, b.g - a.r) * 0.7, z + 0.3));
  // The sun lights one side and leaves the other in the puff's own shade; the sky lights it from above.
  float sunSide = mix(0.86, mix(0.58, 1.2, clamp(dot(nrm, vSunV) * 0.5 + 0.5, 0.0, 1.0)), uSun);
  float sky = 0.82 + 0.18 * dot(nrm, vUpV);
  // Pale grey smoke reads white even in a low sun's warm light, as the eye takes that light for white.
  float most = max(vTint.r, max(vTint.g, vTint.b));
  float pale = 0.9 * smoothstep(0.35, 0.6, most) * (1.0 - smoothstep(0.03, 0.12, 1.0 - min(vTint.r, min(vTint.g, vTint.b)) / max(most, 0.01)));
  vec3 smoke = vTint * sunSide * sky * (0.86 + 0.28 * n) * mix(1.2, mix(0.62, 0.95, pale), deep) * mix(uLight, vec3(dot(uLight, vec3(0.3, 0.59, 0.11))), pale);
  // The fire under it lights its underside: plain by night, swamped by daylight.
  float under = clamp(0.35 - dot(nrm, vUpV) * 0.8, 0.0, 1.0);
  float dark = 1.0 / (1.0 + 3.0 * dot(uLight, vec3(0.3, 0.59, 0.11)));
  smoke += vec3(1.0, 0.42, 0.12) * (0.9 * dark * vLook.y * under * uFire);
  float t = heat * (0.3 + 0.95 * n + 0.3 * b.b) * (1.0 - 0.5 * r) * mix(1.0, mix(1.3, 0.55, h01), flame);
  float hot = smoothstep(0.08, 0.5, t);
  vec3 col = mix(smoke, fireRamp(t) * (0.9 + 3.2 * t * t) * uFire, hot);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  // Premultiplied: fire a little see-through, smoke opaque where dense.
  gl_FragColor = vec4(gl_FragColor.rgb * cover, cover * mix(1.0, 0.7, hot));
}`;

/** How much of its rise the smoke of the player's own car keeps at `speed` (m/s): all of it standing, two fifths from 14 m/s. */
function smoothOwn(speed: number): number {
  return 1 - 0.6 * Math.min(1, speed / 14);
}

/** What a puff is, for the counters (Effects.stats). Embers and fire light count as flames. */
export const PuffKind = { Flame: 0, Smoke: 1, Dust: 2, Fireball: 3 } as const;
export type PuffKind = (typeof PuffKind)[keyof typeof PuffKind];

/** How a puff is drawn: a lit volume, an added glow facing the eye, or an added pool of light lying on the ground. */
export const PuffMode = { Volume: 0, Glow: 1, Pool: 2 } as const;
export type PuffMode = (typeof PuffMode)[keyof typeof PuffMode];

/**
 * The look of an emitted puff beyond emit's arguments: the albedo it pales to (r1, g1, b1), how much a fire lights it from
 * below at birth (glow), its mode, the world axis it is stretched along (its length the height:width ratio; 0 round), how
 * much the wind carries it (wind, 0..1), how hard it wobbles (turb, m/s^2) and how far a glow is drawn towards the eye.
 */
export interface PuffStyle {
  r1: number;
  g1: number;
  b1: number;
  glow: number;
  mode: PuffMode;
  ax: number;
  ay: number;
  az: number;
  wind: number;
  turb: number;
  pull: number;
}

/** One puff to draw this frame (fireballs are computed, not simulated, and hand theirs over through `push`). */
export interface PuffDraw {
  x: number;
  y: number;
  z: number;
  size: number;
  rot: number;
  heat: number;
  alpha: number;
  seed: number;
  r: number;
  g: number;
  b: number;
  ground: number;
  /** Set by push to a fireball lobe's defaults (Fireball, Volume, no glow or axis); the fires' light sets its own. */
  kind: PuffKind;
  mode: PuffMode;
  glow: number;
  pull: number;
}

/** A burning wreck burns hard, then dies down over its last WRECK_THIN..WRECK_BURN seconds (the sim's burn is 25 s). */
export const WRECK_BURN = 25;
const WRECK_THIN = 15;
/** After its burn a wreck smoulders (a few embers, a thin smoke) for this long (s), and is cold after. */
export const WRECK_SMOULDER = 40;
/**
 * Pushed instances of their own beside the fireballs' lobes, for the fires' light pools and glows and the smouldering
 * wrecks' embers: they are pushed earlier in the frame than the lobes, and never take a lobe's slot.
 */
const LIGHT_SLOTS = 160;

/**
 * The drawn colour of a smoke puff's texel (linear, before tone mapping), as the fragment shader works it out: albedo
 * `albedo` in scene light `light` (Environment.smokeLight), the sun's strength `sun` 0..1 and the texel's facing to it
 * `sunDot` -1..1, its facing up `upDot` -1..1, noise `n` 0..1 and the fire light under it `glow` 0..1. Tests keep it
 * finite and under the bloom threshold.
 */
export function smokeTexel(albedo: number, light: number, sun: number, sunDot: number, upDot: number, n: number, glow: number): [number, number, number] {
  const side = 0.86 + (0.58 + 0.62 * Math.min(1, Math.max(0, sunDot * 0.5 + 0.5)) - 0.86) * sun;
  const sky = 0.82 + 0.18 * upDot;
  const v = albedo * side * sky * (0.86 + 0.28 * n) * light;
  const under = (Math.min(1, Math.max(0, 0.35 - upDot * 0.8)) * 0.9 * glow) / (1 + 3 * light);
  return [v + under, v + 0.42 * under, v + 0.12 * under];
}

/** The drawn colour of a burning texel at temperature `t` (the fragment shader's fireRamp times its HDR gain). */
export function fireTexel(t: number): [number, number, number] {
  const sm = (a: number, b: number, x: number) => {
    const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i]! - v) * k);
  let c = mix([0, 0, 0], [0.55, 0.06, 0.01], sm(0, 0.3, t));
  c = mix(c, [1, 0.3, 0.035], sm(0.25, 0.55, t));
  c = mix(c, [1, 0.68, 0.22], sm(0.5, 0.85, t));
  c = mix(c, [1, 0.93, 0.78], sm(0.85, 1.15, t));
  const g = 0.9 + 3.2 * t * t;
  return [c[0]! * g, c[1]! * g, c[2]! * g];
}

/** What dustAt reads of the world (StaticWorld has it; a bare test world without it throws no dust). */
interface DustWorld {
  isOnRoad?(x: number, z: number): boolean;
  districtAt?(x: number, z: number, levelY?: number): string;
  layout?: { ground: ReadonlyArray<{ frame: Frame; rect: { minX: number; minZ: number; maxX: number; maxZ: number }; kind: string }> };
}

/**
 * Whether a wheel at (x, z) throws up dust, and its colour (linear) into `out`: dry earth off the county's roads and on
 * the city's dirt yards, sand on the beach. Paving (any road, the city's streets, lots, plazas and docks) throws none.
 */
export function dustAt(from: object | null, x: number, z: number, out: THREE.Color, levelY?: number): boolean {
  const world = from as DustWorld | null;
  if (!world?.districtAt || !world.isOnRoad) return false;
  // The gravel track and the channel beneath it share the same XZ.
  const d = world.districtAt(x, z, levelY);
  if (d === 'sea' || d === 'docks' || world.isOnRoad(x, z)) return false;
  if (d === 'country') {
    out.setRGB(0.5, 0.42, 0.31);
    return true;
  }
  if (d === 'beach') {
    out.setRGB(0.62, 0.55, 0.43);
    return true;
  }
  for (const g of world.layout?.ground ?? []) {
    if (g.kind === 'dirt' && inPlanRect(g.frame, g.rect, x, z)) {
      out.setRGB(0.46, 0.39, 0.29);
      return true;
    }
  }
  return false;
}

const BASE_STYLE: PuffStyle = { r1: -1, g1: 0, b1: 0, glow: 0, mode: PuffMode.Volume, ax: 0, ay: 0, az: 0, wind: 1, turb: 0, pull: 0 };
const ATTR = [['iPos', 4], ['iParam', 4], ['iTint', 4], ['iLook', 4], ['iAxis', 3]] as const;
const STRIDE = 19;

export class PuffLayer {
  readonly mesh: THREE.Mesh;
  readonly light: THREE.Color;
  private readonly fireGain: { value: number };
  private readonly sunDir: THREE.Vector3;
  private readonly sunAmt: { value: number };
  private readonly time: { value: number };
  private readonly car: THREE.Vector4;
  private readonly body: THREE.Vector4;
  private readonly bodyAt: THREE.Vector4;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly iPos: Float32Array;
  private readonly iParam: Float32Array;
  private readonly iTint: Float32Array;
  private readonly iLook: Float32Array;
  private readonly iAxis: Float32Array;
  // Simulated puffs.
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly s0: Float32Array;
  private readonly s1: Float32Array;
  private readonly h0: Float32Array;
  private readonly h1: Float32Array;
  private readonly a0: Float32Array;
  private readonly col: Float32Array;
  private readonly col1: Float32Array;
  private readonly seed: Float32Array;
  private readonly rot: Float32Array;
  private readonly spin: Float32Array;
  private readonly drag: Float32Array;
  private readonly grav: Float32Array;
  private readonly ground: Float32Array;
  private readonly glow: Float32Array;
  private readonly axis: Float32Array;
  private readonly windK: Float32Array;
  private readonly turb: Float32Array;
  private readonly pull: Float32Array;
  private readonly kind: Uint8Array;
  private readonly mode: Uint8Array;
  private readonly fresh: Uint8Array;
  private next = 0;
  /** How many simulated puffs may be alive (the tier's cap, at most `max`). */
  private cap: number;
  // Per-frame draw list (simulated + pushed), sorted back to front.
  private readonly order: Uint32Array;
  private readonly depth: Float32Array;
  private readonly extra: PuffDraw[] = [];
  private extraCount = 0;
  /** Lights pushed this frame, in `extra` from `maxLobes` on. */
  private lightCount = 0;
  /** Simulated puffs holding a slot. */
  private live = 0;
  private readonly maxPushed: number;
  private readonly maxLobes: number;
  private readonly farFirst = (a: number, b: number): number => this.depth[a]! - this.depth[b]!;
  /** Emission scale of the tier (its cap over the pool's): fewer puffs on Medium and Low. */
  private rate = 1;
  /** The wind (m/s) the puffs drift in, and this layer's clock (s). */
  private windX = 0;
  private windZ = 0;
  private clock = 0;
  /** Puffs emitted since the session began (their hashes), and draws of the layer's own hash. */
  private serial = 0;
  private draws = 0;
  private readonly style: PuffStyle = { ...BASE_STYLE };
  private readonly c0 = new THREE.Color();
  private readonly c1 = new THREE.Color();
  /** Drawn this frame, by kind; and pushed (fireball) puffs. */
  readonly counts = { flame: 0, smoke: 0, dust: 0, fireball: 0, total: 0 };

  constructor(readonly max: number, readonly maxExtra: number) {
    const base = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = base.index;
    this.geo.setAttribute('position', base.getAttribute('position'));
    this.geo.setAttribute('uv', base.getAttribute('uv'));
    this.maxLobes = maxExtra;
    this.maxPushed = maxExtra + LIGHT_SLOTS;
    const n = max + this.maxPushed;
    this.iPos = new Float32Array(n * 4);
    this.iParam = new Float32Array(n * 4);
    this.iTint = new Float32Array(n * 4);
    this.iLook = new Float32Array(n * 4);
    this.iAxis = new Float32Array(n * 3);
    const arrays = { iPos: this.iPos, iParam: this.iParam, iTint: this.iTint, iLook: this.iLook, iAxis: this.iAxis };
    for (const [name, size] of ATTR) this.geo.setAttribute(name, new THREE.InstancedBufferAttribute(arrays[name], size).setUsage(THREE.DynamicDrawUsage));
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      name: 'fx-puffs',
      vertexShader: VS,
      fragmentShader: FS,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        { uNoise: { value: null }, uLight: { value: new THREE.Color(1, 1, 1) }, uFire: { value: 1 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: 0 }, uTime: { value: 0 }, uCar: { value: new THREE.Vector4() }, uBody: { value: new THREE.Vector4() }, uBodyAt: { value: new THREE.Vector4() } },
      ]),
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      fog: true,
    });
    mat.uniforms.uNoise!.value = puffNoiseTexture();
    this.light = mat.uniforms.uLight!.value as THREE.Color;
    this.fireGain = mat.uniforms.uFire as { value: number };
    this.sunDir = mat.uniforms.uSunDir!.value as THREE.Vector3;
    this.sunAmt = mat.uniforms.uSun as { value: number };
    this.time = mat.uniforms.uTime as { value: number };
    this.car = mat.uniforms.uCar!.value as THREE.Vector4;
    this.body = mat.uniforms.uBody!.value as THREE.Vector4;
    this.bodyAt = mat.uniforms.uBodyAt!.value as THREE.Vector4;
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.name = 'fx-puffs';
    const f = () => new Float32Array(max);
    this.px = f();
    this.py = f();
    this.pz = f();
    this.vx = f();
    this.vy = f();
    this.vz = f();
    this.life = f();
    this.maxLife = f();
    this.s0 = f();
    this.s1 = f();
    this.h0 = f();
    this.h1 = f();
    this.a0 = f();
    this.col = new Float32Array(max * 3);
    this.col1 = new Float32Array(max * 3);
    this.seed = f();
    this.rot = f();
    this.spin = f();
    this.drag = f();
    this.grav = f();
    this.ground = f();
    this.glow = f();
    this.axis = new Float32Array(max * 3);
    this.windK = f();
    this.turb = f();
    this.pull = f();
    this.kind = new Uint8Array(max);
    this.mode = new Uint8Array(max);
    this.fresh = new Uint8Array(max);
    this.order = new Uint32Array(n);
    this.depth = new Float32Array(n);
    this.cap = max;
    for (let i = 0; i < this.maxPushed; i++) {
      this.extra.push({ x: 0, y: 0, z: 0, size: 0, rot: 0, heat: 0, alpha: 0, seed: 0, r: 0, g: 0, b: 0, ground: 0, kind: PuffKind.Fireball, mode: PuffMode.Volume, glow: 0, pull: 0 });
    }
  }

  /** The tier's cap on simulated puffs; puffs past a lowered cap go at once. The emitters scale with it. */
  setCap(cap: number): void {
    this.cap = Math.max(1, Math.min(this.max, cap));
    for (let i = this.cap; i < this.max; i++) {
      if (this.life[i]! > 0) this.live--;
      this.life[i] = 0;
    }
    if (this.next >= this.cap) this.next = 0;
    this.rate = this.cap / this.max;
  }

  get capacity(): number {
    return this.cap;
  }

  /** Brightness of the flames: 1 with an HDR target (bloom), lower when drawn straight to the 8-bit canvas. */
  setFireGain(k: number): void {
    this.fireGain.value = k;
  }

  /**
   * The sun's direction (world, towards the sun; the side of the smoke it lights, faded out as it sets) and the wind
   * (m/s) the smoke drifts in.
   */
  setAir(sun: { x: number; y: number; z: number } | null, wind: { x: number; z: number } | null): void {
    if (sun) {
      const l = Math.hypot(sun.x, sun.y, sun.z);
      if (l > 1e-6) this.sunDir.set(sun.x / l, sun.y / l, sun.z / l);
      this.sunAmt.value = l > 1e-6 ? Math.min(1, Math.max(0, (sun.y / l + 0.02) / 0.22)) : 0;
    }
    if (wind && Number.isFinite(wind.x) && Number.isFinite(wind.z)) {
      this.windX = wind.x;
      this.windZ = wind.z;
    }
  }

  /** See Effects.seeThrough. */
  seeThrough(car: { x: number; y: number; z: number } | null): void {
    if (car) this.car.set(car.x, car.y + 0.7, car.z, 1);
    else this.car.w = 0;
  }

  /** The smoke fades out where it meets `car` (null: none). */
  softBy(car: Vehicle | null): void {
    if (car) {
      this.body.set(car.halfW, car.spec.height, car.halfL, 1);
      this.bodyAt.set(car.pos.x, car.pos.y, car.pos.z, car.heading);
    } else this.body.w = 0;
  }

  /** A fresh copy-on-write style for the next emits (the layer's own; never allocated per puff). */
  private look(glow = 0, wind = 1, turb = 0.6): PuffStyle {
    const s = this.style;
    s.r1 = -1;
    s.glow = glow;
    s.mode = PuffMode.Volume;
    s.ax = s.ay = s.az = 0;
    s.wind = wind;
    s.turb = turb;
    s.pull = 0;
    return s;
  }

  /**
   * A simulated puff: size s0 -> s1 and heat h0 -> h1 over its life, opacity `alpha`, albedo `color` (linear, lit by the
   * scene light; pales to `style`'s r1, g1, b1 when given), `grav` > 0 pulls down (negative: buoyant), `ground` is the
   * height its bottom fades out at. It takes the next free slot, and a live puff's only when every slot is taken.
   */
  emit(kind: PuffKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, h0: number, h1: number, alpha: number, color: THREE.Color, seed: number, rot: number, spin: number, drag: number, grav: number, ground: number, style: PuffStyle = BASE_STYLE): void {
    if (!(life > 0)) return;
    let i = this.next;
    if (this.live < this.cap) {
      while (this.life[i]! > 0) i = (i + 1) % this.cap;
      this.live++;
    }
    this.next = (i + 1) % this.cap;
    this.serial++;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.s0[i] = s0;
    this.s1[i] = s1;
    this.h0[i] = h0;
    this.h1[i] = h1;
    this.a0[i] = alpha;
    this.col[i * 3] = color.r;
    this.col[i * 3 + 1] = color.g;
    this.col[i * 3 + 2] = color.b;
    const pale = style.r1 >= 0;
    this.col1[i * 3] = pale ? style.r1 : color.r;
    this.col1[i * 3 + 1] = pale ? style.g1 : color.g;
    this.col1[i * 3 + 2] = pale ? style.b1 : color.b;
    this.seed[i] = seed;
    this.rot[i] = rot;
    this.spin[i] = spin;
    this.drag[i] = drag;
    this.grav[i] = grav;
    this.ground[i] = ground;
    this.glow[i] = style.glow;
    this.axis[i * 3] = style.ax;
    this.axis[i * 3 + 1] = style.ay;
    this.axis[i * 3 + 2] = style.az;
    this.windK[i] = style.wind;
    this.turb[i] = style.turb;
    this.pull[i] = style.pull;
    this.kind[i] = kind;
    this.mode[i] = style.mode;
    this.fresh[i] = 1;
  }

  /** A fireball lobe for this frame only; dropped past the lobes' slots. */
  push(): PuffDraw | null {
    return this.extraCount < this.maxLobes ? this.fresh_(this.extra[this.extraCount++]!) : null;
  }

  /** A fire's light or a wreck's ember for this frame only; dropped past the lights' slots. */
  private pushLight(): PuffDraw | null {
    return this.maxLobes + this.lightCount < this.maxPushed ? this.fresh_(this.extra[this.maxLobes + this.lightCount++]!) : null;
  }

  private fresh_(d: PuffDraw): PuffDraw {
    d.kind = PuffKind.Fireball;
    d.mode = PuffMode.Volume;
    d.glow = 0;
    d.pull = 0;
    return d;
  }

  /** Simulated puffs alive now. */
  get active(): number {
    let n = 0;
    for (let i = 0; i < this.max; i++) if (this.life[i]! > 0) n++;
    return n;
  }

  /** Ages the simulated puffs, then writes them with this frame's pushed ones, sorted back to front from `eye`. */
  update(dt: number, eye: THREE.Vector3 | null): void {
    const c = this.counts;
    c.flame = c.smoke = c.dust = c.fireball = 0;
    this.clock += Math.max(0, dt);
    // Wrapped so the flames' scrolling noise stays precise in float32.
    this.time.value = this.clock % 1000;
    const T = this.clock;
    let n = 0;
    const ex = eye?.x ?? 0;
    const ey = eye?.y ?? 0;
    const ez = eye?.z ?? 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i]! <= 0) continue;
      let step = dt;
      if (this.fresh[i] && dt > 0) {
        this.fresh[i] = 0;
        step = Math.min(dt, this.maxLife[i]! * 0.1);
      }
      this.life[i] = this.life[i]! - step;
      if (this.life[i]! <= 0) {
        this.live--;
        continue;
      }
      const t = 1 - this.life[i]! / this.maxLife[i]!;
      const k = Math.exp(-this.drag[i]! * step);
      const sd = this.seed[i]!;
      const tb = this.turb[i]! * step;
      this.vx[i] = this.vx[i]! * k + Math.sin(T * 1.7 + sd * 41) * tb;
      this.vy[i] = this.vy[i]! * k - this.grav[i]! * step;
      this.vz[i] = this.vz[i]! * k + Math.cos(T * 1.3 + sd * 29) * tb;
      // The wind carries it more the older (and higher) it is.
      const w = this.windK[i]! * (0.35 + 0.65 * t) * step;
      this.px[i] = this.px[i]! + this.vx[i]! * step + this.windX * w;
      this.py[i] = this.py[i]! + this.vy[i]! * step;
      this.pz[i] = this.pz[i]! + this.vz[i]! * step + this.windZ * w;
      this.rot[i] = this.rot[i]! + this.spin[i]! * step;
      const o = n * 4;
      // Grows fast at first and slower later (smoke billowing out), whatever the sizes.
      const g = 1 - (1 - t) * (1 - t);
      this.iPos[o] = this.px[i]!;
      this.iPos[o + 1] = this.py[i]!;
      this.iPos[o + 2] = this.pz[i]!;
      this.iPos[o + 3] = this.s0[i]! + (this.s1[i]! - this.s0[i]!) * g;
      this.iParam[o] = this.rot[i]!;
      this.iParam[o + 1] = this.h0[i]! + (this.h1[i]! - this.h0[i]!) * t;
      const md = this.mode[i]!;
      // Volumes fade in within a tenth of a second (a long-lived plume puff is dense right off its fire) and out long; a
      // glow burns down from full.
      this.iParam[o + 2] = this.a0[i]! * (md === PuffMode.Volume ? Math.min(1, Math.max(t * 12, t * this.maxLife[i]! * 10)) * (1 - t) * (1 + t) : (1 - t) * (1 - t));
      this.iParam[o + 3] = sd;
      // Pales as it ages (dark smoke greys out as it thins).
      const pt = t * (2 - t);
      for (let ch = 0; ch < 3; ch++) this.iTint[o + ch] = this.col[i * 3 + ch]! + (this.col1[i * 3 + ch]! - this.col[i * 3 + ch]!) * pt;
      this.iTint[o + 3] = this.ground[i]!;
      this.iLook[o] = t;
      // The fire's light under a puff fades fast as it rises off the flames (to a tenth in a second).
      this.iLook[o + 1] = this.glow[i]! * Math.exp(-2.3 * t * this.maxLife[i]!);
      this.iLook[o + 2] = md;
      this.iLook[o + 3] = this.pull[i]!;
      const a = n * 3;
      this.iAxis[a] = this.axis[i * 3]!;
      this.iAxis[a + 1] = this.axis[i * 3 + 1]!;
      this.iAxis[a + 2] = this.axis[i * 3 + 2]!;
      const kd = this.kind[i]!;
      if (kd === PuffKind.Flame) c.flame++;
      else if (kd === PuffKind.Smoke) c.smoke++;
      else if (kd === PuffKind.Dust) c.dust++;
      else c.fireball++;
      n++;
    }
    for (let j = 0; j < this.extraCount + this.lightCount; j++) {
      const p = this.extra[j < this.extraCount ? j : this.maxLobes + j - this.extraCount]!;
      if (!(p.alpha > 0.002) || !(p.size > 0)) continue;
      const o = n * 4;
      this.iPos[o] = p.x;
      this.iPos[o + 1] = p.y;
      this.iPos[o + 2] = p.z;
      this.iPos[o + 3] = p.size;
      this.iParam[o] = p.rot;
      this.iParam[o + 1] = p.heat;
      this.iParam[o + 2] = p.alpha;
      this.iParam[o + 3] = p.seed;
      this.iTint[o] = p.r;
      this.iTint[o + 1] = p.g;
      this.iTint[o + 2] = p.b;
      this.iTint[o + 3] = p.ground;
      this.iLook[o] = 0.5;
      // A fireball's lobes are lit from below by its fire while it burns, and darken as it cools.
      this.iLook[o + 1] = p.kind === PuffKind.Fireball ? Math.min(0.9, 0.1 + 2.5 * p.heat) : p.glow;
      this.iLook[o + 2] = p.mode;
      this.iLook[o + 3] = p.pull;
      this.iAxis[n * 3] = this.iAxis[n * 3 + 1] = this.iAxis[n * 3 + 2] = 0;
      if (p.kind === PuffKind.Flame) c.flame++;
      else if (p.kind === PuffKind.Smoke) c.smoke++;
      else if (p.kind === PuffKind.Dust) c.dust++;
      else c.fireball++;
      n++;
    }
    c.total = n;
    this.extraCount = this.lightCount = 0;
    if (eye && n > 1) this.sort(n, ex, ey, ez);
    this.geo.instanceCount = n;
    // Only what is alive goes up to the GPU, and nothing at all while nothing is (instanceCount 0 draws none of it).
    if (n > 0) {
      for (const [name, size] of ATTR) {
        const at = this.geo.getAttribute(name) as THREE.InstancedBufferAttribute;
        at.clearUpdateRanges();
        at.addUpdateRange(0, n * size);
        at.needsUpdate = true;
      }
    }
  }

  /** Reorders the first n instances far to near (blending needs it). */
  private sort(n: number, ex: number, ey: number, ez: number): void {
    const order = this.order;
    const depth = this.depth;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      depth[i] = -((this.iPos[o]! - ex) ** 2 + (this.iPos[o + 1]! - ey) ** 2 + (this.iPos[o + 2]! - ez) ** 2);
      order[i] = i;
    }
    const sub = order.subarray(0, n);
    sub.sort(this.farFirst);
    // Permute in place through a scratch copy of the attributes.
    const tmp = scratch(n * STRIDE);
    for (let i = 0; i < n; i++) {
      const s = sub[i]!;
      const d = i * STRIDE;
      for (let k = 0; k < 4; k++) {
        tmp[d + k] = this.iPos[s * 4 + k]!;
        tmp[d + 4 + k] = this.iParam[s * 4 + k]!;
        tmp[d + 8 + k] = this.iTint[s * 4 + k]!;
        tmp[d + 12 + k] = this.iLook[s * 4 + k]!;
      }
      for (let k = 0; k < 3; k++) tmp[d + 16 + k] = this.iAxis[s * 3 + k]!;
    }
    for (let i = 0; i < n; i++) {
      const s = i * STRIDE;
      for (let k = 0; k < 4; k++) {
        this.iPos[i * 4 + k] = tmp[s + k]!;
        this.iParam[i * 4 + k] = tmp[s + 4 + k]!;
        this.iTint[i * 4 + k] = tmp[s + 8 + k]!;
        this.iLook[i * 4 + k] = tmp[s + 12 + k]!;
      }
      for (let k = 0; k < 3; k++) this.iAxis[i * 3 + k] = tmp[s + 16 + k]!;
    }
  }

  clear(): void {
    this.life.fill(0);
    this.fresh.fill(0);
    this.next = 0;
    this.live = 0;
    this.extraCount = this.lightCount = 0;
    this.geo.instanceCount = 0;
    const c = this.counts;
    c.flame = c.smoke = c.dust = c.fireball = c.total = 0;
  }

  // ---- Emitters ----

  /** The layer's own hash, 0..1: a fresh value per draw, the same sequence every session. */
  private h(): number {
    return hash01(++this.draws * 0x9e37 + 0x51ed);
  }

  private range(a: number, b: number): number {
    return a + (b - a) * this.h();
  }

  /** How many puffs `rate` a second makes over dt: its whole part, and one more with the chance of the rest. */
  private count(rate: number, dt: number): number {
    const n = Math.max(0, rate * dt);
    const whole = Math.floor(n);
    return whole + (this.h() < n - whole ? 1 : 0);
  }

  /** Per-puff variety from a hash of the next puff's serial: a turn (rad) and a size factor about 1. */
  private turn(): number {
    return hash01(this.serial * 7 + 3) * Math.PI * 2;
  }

  private vary(spread = 0.35): number {
    return 1 + (hash01(this.serial * 7 + 5) - 0.5) * spread;
  }

  /**
   * A flame tongue at (x, y, z) `size` m across, rising at vy and cooling into a wisp of smoke over `life` s: stretched
   * upward and narrowing, its noise licking up, now and then a small tongue breaking off its top.
   */
  flame(x: number, y: number, z: number, size: number, vy: number, life: number, ground: number, vx = 0, vz = 0): void {
    const st = this.look(0, 0.3, 1.2);
    const tall = this.range(1.5, 2.3);
    st.ay = tall;
    this.c0.setRGB(0.06, 0.055, 0.05);
    st.r1 = st.g1 = st.b1 = 0.14;
    const s = size * this.vary(0.3);
    this.emit(PuffKind.Flame, x, y, z, vx + this.range(-0.25, 0.25), vy, vz + this.range(-0.25, 0.25), life, s, s * this.range(0.45, 0.65), this.range(0.9, 1.05), this.range(0.05, 0.15), 0.95, this.c0, hash01(this.serial * 7 + 1), this.range(-0.2, 0.2), 0, 0.8, -1.2, ground, st);
    if (this.h() < 0.3) {
      // A tongue breaking off the top, rising faster and burning out.
      st.ay = 1.6;
      const b = s * this.range(0.3, 0.42);
      this.emit(PuffKind.Flame, x, y + s * tall * 0.4, z, vx + this.range(-0.3, 0.3), vy * 1.6, vz + this.range(-0.3, 0.3), life * this.range(0.4, 0.55), b, b * 0.5, 0.85, 0, 0.9, this.c0, hash01(this.serial * 7 + 1), this.range(-0.25, 0.25), 0, 0.6, -2, ground, st);
    }
  }

  /**
   * A puff of dark smoke from a fire at (x, y, z), `s0` -> `s1` m across over `life` s, grey `grey` (linear) paling as it
   * thins; lit from below by the fire (`glow`) as it leaves it.
   */
  smoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, alpha: number, grey: number, ground: number, heat = 0, glow = 0.8): void {
    const st = this.look(glow, 1, 0.5);
    st.r1 = grey * 2.4 + 0.035;
    st.g1 = st.r1 * 0.97;
    st.b1 = st.r1 * 0.94;
    this.c0.setRGB(grey, grey * 0.96, grey * 0.92);
    const v = this.vary(0.3);
    this.emit(PuffKind.Smoke, x, y, z, vx, vy, vz, life, s0 * v, s1 * v, heat, 0, alpha, this.c0, hash01(this.serial * 7 + 1), this.turn(), this.range(-0.25, 0.25), 0.18, -0.32, ground, st);
  }

  /** An ember: a hot speck rising off a fire, wandering and burning out. */
  private ember(x: number, y: number, z: number, ground: number): void {
    const st = this.look(0, 0.8, 2.5);
    st.mode = PuffMode.Glow;
    const k = this.range(0.6, 1.4);
    this.c0.setRGB(3.2 * k, 1.1 * k, 0.22 * k);
    this.emit(PuffKind.Flame, x, y, z, this.range(-0.5, 0.5), this.range(1.6, 3.6), this.range(-0.5, 0.5), this.range(1, 2.4), this.range(0.06, 0.1), 0.03, 0, 0, 1, this.c0, hash01(this.serial * 7 + 1), 0, 0, 0.6, -0.4, ground, st);
  }

  /**
   * A fire's light this frame: a flickering orange pool on the ground under it (`r` m round) and a soft glow over it,
   * drawn towards the eye so it lies over the near side of what burns. Light only: nothing is lit for real.
   */
  private fireLight(x: number, y: number, z: number, ground: number, r: number, strength: number, poolShare = 1): void {
    const T = this.clock;
    const ph = (x * 3.1 + z * 1.7) % 6.283;
    const flick = 0.78 + 0.22 * Math.sin(T * 21 + ph) * Math.sin(T * 7.7 + ph * 2);
    // Daylight swamps a fire's light: it shows by night.
    const day = 1 / (1 + 3 * (0.3 * this.light.r + 0.59 * this.light.g + 0.11 * this.light.b));
    strength *= day * 1.6;
    const pool = this.pushLight();
    if (pool) {
      pool.kind = PuffKind.Flame;
      pool.mode = PuffMode.Pool;
      pool.x = x;
      pool.y = ground + 0.06;
      pool.z = z;
      pool.size = r * 2;
      pool.rot = ph;
      pool.heat = 0;
      pool.alpha = strength * flick * poolShare;
      pool.seed = (ph / 6.283 + 1) % 1;
      pool.r = 0.36;
      pool.g = 0.13;
      pool.b = 0.036;
      pool.ground = ground;
    }
    // The glow over it on High only (Medium and Low keep the pool).
    const halo = this.rate > 0.9 ? this.pushLight() : null;
    if (halo) {
      halo.kind = PuffKind.Flame;
      halo.mode = PuffMode.Glow;
      halo.x = x;
      halo.y = y + 0.3;
      halo.z = z;
      halo.size = r * 1.2;
      halo.rot = 0;
      halo.heat = 0;
      halo.alpha = strength * flick;
      halo.seed = 0;
      halo.r = 0.12;
      halo.g = 0.045;
      halo.b = 0.012;
      halo.ground = ground;
      halo.pull = Math.min(1.2, r * 0.35);
    }
  }

  /**
   * A fire `scale` across (1: a car) at (x, y, z) over ground `ground`: flame tongues, embers and the light, at `k` of a
   * car fire's rate (the tier's and the fire's own strength). A fire on the move takes its flames with it at (vx, vz):
   * left where they were lit, they stood between a chasing camera and the car.
   */
  fire(x: number, y: number, z: number, scale: number, k: number, dt: number, ground: number, vx = 0, vz = 0): void {
    const spread = 0.7 * scale;
    for (let i = this.count(16 * k * scale, dt); i > 0; i--) {
      this.flame(x + this.range(-spread, spread), y + this.range(-0.2, 0.3), z + this.range(-spread, spread), this.range(0.9, 1.4) * Math.sqrt(scale), this.range(1.8, 3), this.range(0.55, 0.9), ground, vx, vz);
    }
    for (let i = this.count(8 * k * scale, dt); i > 0; i--) this.ember(x + this.range(-spread, spread), y + this.range(0, 0.5), z + this.range(-spread, spread), ground);
    this.fireLight(x, y, z, ground, 3.2 * Math.sqrt(scale), Math.min(1, 0.35 + k));
  }

  /**
   * A vehicle's smoke and fire (per frame), at (x, y, z) (its bonnet, or its middle once wrecked), moving at (vx, vz):
   * light damage (condition under 0.45) gives thin grey wisps off the bonnet's edge, heavy (under 0.25) thick dark smoke;
   * on fire or wrecked, flames, embers, their light and a thick dark plume; a burnt-out wreck smoulders a while, then is
   * cold. Smoke leaves a moving car with some of its speed and is laid along the way it came, so it trails behind it.
   * `plume` is the tier's plume rate; `wreckAge` the seconds since it blew up (-1: it has not); `ground` the height of
   * what the vehicle stands on, where its fire's light lies.
   *
   * At speed each puff is shorter-lived, smaller and drawn out along the way, and few more are made: the trail stays one
   * line and a car driven burning at 25 m/s holds no more puffs than a stopped one.
   *
   * The car the player drives (`own`) smokes thinner and lower: the chase camera looks along its whole trail.
   */
  vehicle(x: number, y: number, z: number, condition: number, burning: boolean, wreck: boolean, dt: number, wreckAge: number, vx: number, vz: number, plume: number, ground: number, own = false): void {
    const speed = Math.hypot(vx, vz);
    if (burning || wreck) {
      const k = plume * (wreck ? Math.max(0.15, Math.min(1, (WRECK_BURN - wreckAge) / (WRECK_BURN - WRECK_THIN))) : 0.55);
      this.fire(x, y, z, 1, k, dt, ground, vx, vz);
      // The plume: thick, dark, rising well above the car and widening as it goes. Eight puffs a second at full burn
      // (ten, less the share the old ring overwrote mid-life at the cap), shorter-lived on the lower tiers, so a street of
      // wrecks costs no more fill than it did.
      const life = 0.6 + 0.4 * this.rate;
      const wide = 0.85 + 0.15 * this.rate;
      // Harder on the lower tiers, whose fill is the dearer: the chase camera looks through the whole trail.
      const fade = 1 + (speed * 0.2) / this.rate;
      const thin = 1 + (speed * 0.05) / this.rate;
      for (let i = this.count(8 * k + Math.min(speed, 8) * plume, dt); i > 0; i--) {
        const lag = this.range(0, dt);
        this.smoke(x - vx * lag + this.range(-0.5, 0.5), y + this.range(0.8, 1.4), z - vz * lag + this.range(-0.5, 0.5), vx * 0.3 + this.range(-0.8, 0.8), this.range(3.8, 4.8), vz * 0.3 + this.range(-0.8, 0.8), (this.range(6.5, 8) * life) / fade, this.range(1.5, 2.2), (this.range(8.5, 12) * wide) / thin, 0.92, this.range(0.028, 0.05), ground, 0, 1);
      }
      return;
    }
    if (wreckAge >= WRECK_BURN) {
      this.smoulder(x, y, z, ground, wreckAge - WRECK_BURN, dt);
      return;
    }
    if (!(condition < 0.45)) return;
    const heavy = condition < 0.25;
    const st = this.look(0, 1, heavy ? 0.5 : 0.8);
    // Close enough to overlap up the column; along a trail, more of them up to 15 m/s, each drawn out past that.
    const rate = ((heavy ? 15 : 13) + Math.min(speed, 15) * 2) * Math.max(0.45, plume);
    if (speed > 8) {
      const stretch = Math.min(2.2, 1 + (speed - 8) * 0.07) / speed;
      st.ax = vx * stretch;
      st.az = vz * stretch;
    }
    // Its own driver's: thinner (the heavy smoke less so: it is the warning that the car is about to go), smaller, and
    // laid down past the flanks instead of rising over the roof.
    const [thin, low] = own ? [heavy ? 0.85 : 0.55, smoothOwn(speed)] : [1, 1];
    for (let i = this.count(rate, dt); i > 0; i--) {
      const lag = this.range(0, dt);
      const v = this.vary(0.4) * (own ? 0.75 : 1);
      const edge = heavy ? 0.25 : 0.3;
      const px = x - vx * lag + this.range(-edge, edge);
      const pz = z - vz * lag + this.range(-edge, edge);
      const life = this.range(2.2, 3) / (1 + speed * 0.08);
      if (heavy) {
        this.c0.setRGB(0.035, 0.034, 0.032);
        st.r1 = 0.15;
        st.g1 = 0.147;
        st.b1 = 0.142;
        this.emit(PuffKind.Smoke, px, y + 0.05, pz, vx * 0.35 + this.range(-0.3, 0.3), this.range(1.1, 1.7) * low, vz * 0.35 + this.range(-0.3, 0.3), life * 1.2, 0.5 * v, 2.2 * v, 0, 0, 0.8 * thin, this.c0, hash01(this.serial * 7 + 1), this.turn(), this.range(-0.3, 0.3), 0.6, -0.15, ground, st);
      } else {
        this.c0.setRGB(0.28, 0.275, 0.27);
        st.r1 = 0.52;
        st.g1 = 0.52;
        st.b1 = 0.52;
        this.emit(PuffKind.Smoke, px, y + 0.05, pz, vx * 0.35 + this.range(-0.25, 0.25), this.range(0.7, 1.1) * low, vz * 0.35 + this.range(-0.25, 0.25), life, 0.3 * v, 1.5 * v, 0, 0, 0.6 * thin, this.c0, hash01(this.serial * 7 + 1), this.turn(), this.range(-0.4, 0.4), 0.7, -0.08, ground, st);
      }
    }
  }

  /** A burnt-out wreck `age` s after its burn: a few embers glowing in it and a thin smoke, both dying away. */
  private smoulder(x: number, y: number, z: number, ground: number, age: number, dt: number): void {
    const k = Math.max(0, 1 - age / WRECK_SMOULDER);
    if (!(k > 0)) return;
    const T = this.clock;
    const seed = Math.round(x * 7 + z * 13);
    for (let i = 0; i < 6; i++) {
      const e = this.pushLight();
      if (!e) break;
      const a = hash01(seed * 31 + i) * Math.PI * 2;
      // Within a car's body, so none hangs in the air beside it.
      const d = 0.15 + hash01(seed * 31 + i + 7) * 0.6;
      const flick = 0.6 + 0.4 * Math.sin(T * (2.3 + i) + i * 1.9);
      e.kind = PuffKind.Flame;
      e.mode = PuffMode.Glow;
      e.x = x + Math.cos(a) * d;
      e.y = y - 0.45 + hash01(seed * 31 + i + 3) * 0.5;
      e.z = z + Math.sin(a) * d;
      e.size = 0.16 + 0.12 * hash01(seed + i);
      e.rot = 0;
      e.heat = 0;
      e.alpha = k * k * flick;
      e.seed = 0;
      e.r = 2.6;
      e.g = 0.75;
      e.b = 0.12;
      e.ground = ground;
    }
    if (this.h() < dt * 5 * k) this.smoke(x + this.range(-0.5, 0.5), y + 0.3, z + this.range(-0.5, 0.5), 0, this.range(1.1, 1.6), 0, this.range(3.5, 4.5), 0.5, 2.6, 0.45 * k, 0.07, ground, 0, 0.3 * k);
  }

  /**
   * Burning ground (a patch of a molotov's fire, radius r), a person on fire (a small r) or a bottle's lit rag at
   * (x, y, z): flame tongues licking up across it, embers, its light, and a little dark smoke. `strength` 0..1 thins it as
   * it dies down; `plume` is the tier's rate.
   */
  groundFire(x: number, y: number, z: number, r: number, dt: number, strength: number, plume: number): void {
    const k = plume * strength;
    for (let i = this.count((5 + 7 * r) * k, dt); i > 0; i--) {
      const a = this.range(0, Math.PI * 2);
      const d = Math.sqrt(this.h()) * r * 0.8;
      this.flame(x + Math.sin(a) * d, y + 0.15, z + Math.cos(a) * d, this.range(0.5, 0.85) * (0.55 + 0.45 * Math.min(1, r)), this.range(1.2, 2.2), this.range(0.4, 0.7), y);
    }
    for (let i = this.count(3 * r * k, dt); i > 0; i--) this.ember(x + this.range(-r, r) * 0.6, y + 0.3, z + this.range(-r, r) * 0.6, y);
    // A molotov burns in up to 26 patches whose pools overlap: each is small and faint, and together they light the ground.
    if (r > 0.2) this.fireLight(x, y + 0.2, z, y, 0.9 + 1.5 * r, 0.6 * strength, 0.35);
    if (r > 0.3) {
      for (let i = this.count(2.4 * r * k, dt); i > 0; i--) {
        this.smoke(x + this.range(-r, r) * 0.4, y + 1.2, z + this.range(-r, r) * 0.4, this.range(-0.3, 0.3), this.range(1.8, 2.6), this.range(-0.3, 0.3), this.range(3.5, 4.5), 0.9, 3.6, 0.8, this.range(0.035, 0.055), y);
      }
    }
  }

  /**
   * Tyre smoke off a wheel spinning or sliding at (x, y, z) (y its contact): low and wide, hugging the ground and hanging
   * there, pale rubber smoke on paving, the ground's own dust off it (dustAt). It thickens with `hard`, how hard the tyre
   * slides (0..1), and is dragged along a little by a wheel moving at (vx, vz).
   */
  tyre(x: number, y: number, z: number, world: object | null, hard = 0.5, vx = 0, vz = 0, lit = 0, tail = 0): void {
    // (The renderer calls each wheel 20 times a second: the puffs are big and live long.)
    if (this.h() > (0.25 + 0.65 * hard) * Math.max(0.6, this.rate)) return;
    const dusty = dustAt(world, x, z, this.c0, y);
    if (!dusty) this.c0.setRGB(0.78, 0.78, 0.79);
    // (A street lamp over it, warm.)
    this.c0.setRGB(this.c0.r * (1 + 1.3 * lit), this.c0.g * (1 + 1.05 * lit), this.c0.b * (1 + 0.75 * lit));
    const st = this.look(0, 1, 0.7);
    st.r1 = this.c0.r * 1.15;
    st.g1 = this.c0.g * 1.15;
    st.b1 = this.c0.b * 1.15;
    // (The tail lamps shine into it as it leaves them.)
    this.c0.r += tail;
    const v = this.vary(0.5);
    // It keeps less of the car's speed than it did of the tyre's, and hangs where the slide was for a few seconds.
    this.emit(dusty ? PuffKind.Dust : PuffKind.Smoke, x + this.range(-0.25, 0.25), y + 0.3, z + this.range(-0.25, 0.25), vx * 0.3 + this.range(-0.8, 0.8), this.range(0.35, 0.9), vz * 0.3 + this.range(-0.8, 0.8), this.range(2.8, 4.6) * (0.65 + 0.35 * hard), (0.6 + 0.4 * hard) * v, (2.6 + 3.2 * hard) * v, 0, 0, 0.16 + 0.34 * hard, this.c0, hash01(this.serial * 7 + 1), this.turn(), this.range(-0.25, 0.25), 1.5, -0.03, y, st);
  }

  /** Steam boiling off a broken radiator, `hard` 0..1, and carried back as the car goes (vx, vz). */
  steam(x: number, y: number, z: number, hard: number, vx: number, vz: number, dt: number, ground: number): void {
    const st = this.look(0, 1, 0.9);
    st.r1 = st.g1 = st.b1 = 0.95;
    this.c0.setRGB(0.88, 0.89, 0.9);
    for (let i = this.count((8 + 22 * hard) * this.rate, dt); i > 0; i--) {
      const lag = this.range(0, dt);
      const s = this.vary(0.4);
      this.emit(PuffKind.Smoke, x - vx * lag + this.range(-0.35, 0.35), y, z - vz * lag + this.range(-0.35, 0.35), vx * 0.55 + this.range(-0.3, 0.3), this.range(1.1, 2.1), vz * 0.55 + this.range(-0.3, 0.3), this.range(1.3, 2.4), 0.28 * s, (1.3 + 0.9 * hard) * s, 0, 0, 0.2 + 0.25 * hard, this.c0, hash01(this.serial * 7 + 1), this.turn(), this.range(-0.5, 0.5), 1, -0.15, ground, st);
    }
  }

  /**
   * A vehicle driving (per frame): dust thrown up behind its rear wheels off unpaved ground (dustAt), growing with its
   * speed, and on High a faint puff of exhaust as it pulls away under throttle. `plume` is the tier's rate.
   */
  driving(v: Vehicle, world: object | null, dt: number, plume: number): void {
    if (!(dt > 0) || v.removed || v.destroyed || v.airborne || v.inWater || v.spec.class === 'boat') return;
    const speed = Math.hypot(v.vel.x, v.vel.z);
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const lx = fz;
    const lz = -fx;
    const go = Math.min(1, Math.max(0, (speed - 2.5) / 14));
    if (go > 0 && dustAt(world, v.pos.x - fx * v.halfL, v.pos.z - fz * v.halfL, this.c1, v.pos.y)) {
      const st = this.look(0, 0.7, 0.6);
      st.ay = 0.7;
      st.r1 = this.c1.r * 1.15;
      st.g1 = this.c1.g * 1.15;
      st.b1 = this.c1.b * 1.15;
      for (let side = 1; side >= -1; side -= 2) {
        const wx = v.pos.x - fx * v.halfL * 0.62 + lx * (v.halfW - 0.18) * side;
        const wz = v.pos.z - fz * v.halfL * 0.62 + lz * (v.halfW - 0.18) * side;
        for (let i = this.count(20 * go * plume, dt); i > 0; i--) {
          const lag = this.range(0, dt);
          const out = this.range(0.2, 1);
          const s = this.vary(0.4);
          this.emit(PuffKind.Dust, wx - v.vel.x * lag, v.pos.y + 0.35, wz - v.vel.z * lag, v.vel.x * 0.2 + lx * side * out, this.range(0.6, 1.6) * (0.5 + 0.5 * go), v.vel.z * 0.2 + lz * side * out, this.range(2.4, 3.4), 0.7 * s, (2.6 + 2 * go) * s, 0, 0, 0.5 * (0.5 + 0.5 * go), this.c1, hash01(this.serial * 7 + 1), this.turn(), this.range(-0.3, 0.3), 1.1, 0.03, v.pos.y, st);
        }
      }
    }
    const throttle = v.controls.throttle;
    if (!v.isElectric && this.rate > 0.9 && throttle > 0.3 && speed < 12) {
      const st = this.look(0, 1, 0.4);
      st.r1 = st.g1 = st.b1 = 0.62;
      this.c0.setRGB(0.42, 0.42, 0.42);
      const ex = v.pos.x - fx * v.halfL * 0.98 + lx * v.halfW * 0.45;
      const ez = v.pos.z - fz * v.halfL * 0.98 + lz * v.halfW * 0.45;
      for (let i = this.count(9 * throttle * plume, dt); i > 0; i--) {
        const lag = this.range(0, dt);
        this.emit(PuffKind.Smoke, ex - v.vel.x * lag, v.pos.y + 0.32, ez - v.vel.z * lag, v.vel.x * 0.5 - fx * 1.2, this.range(0.1, 0.35), v.vel.z * 0.5 - fz * 1.2, this.range(0.7, 1.1), 0.08, 0.55, 0, 0, 0.16, this.c0, hash01(this.serial * 7 + 1), this.turn(), 0, 1.6, -0.1, v.pos.y, st);
      }
    }
  }

  /**
   * A blast's dust and flash at (x, y, z) over ground `ground`, `s` its size (1: a car's 7.5 m blast): a flash that lights
   * the street round it for a moment (a pool of light on the ground and a glow, behind whatever stands in
   * front of it), and a ring of dust in the ground's colour rolling out low along it (none off the sea).
   */
  blastDust(x: number, y: number, z: number, ground: number, s: number, water: boolean, world: object | null): void {
    const st = this.look(0, 0, 0);
    st.mode = PuffMode.Pool;
    this.c0.setRGB(0.3, 0.16, 0.075);
    this.emit(PuffKind.Flame, x, ground + 0.08, z, 0, 0, 0, 0.35, 26 * s, 30 * s, 0, 0, 1, this.c0, 0.5, this.turn(), 0, 0, 0, ground, st);
    st.mode = PuffMode.Glow;
    // At four times this, and the pool at twice, the night bloom washed half the frame white.
    this.c0.setRGB(1.6, 0.95, 0.42);
    this.emit(PuffKind.Flame, x, y + 1.2 * s, z, 0, 0, 0, 0.16, 11 * s, 16 * s, 0, 0, 1, this.c0, 0.5, 0, 0, 0, 0, ground, st);
    if (water) return;
    // Dark smoke lingering low over the blast and rising slowly, so the cloud the blast throws up stands on a stem of
    // its own smoke and does not float off as a ball.
    for (let i = Math.round(6 * Math.max(0.5, this.rate)); i > 0; i--) {
      this.smoke(x + this.range(-1, 1) * s, ground + this.range(0.6, 1.4) * s, z + this.range(-1, 1) * s, this.range(-0.4, 0.4), this.range(0.8, 2), this.range(-0.4, 0.4), this.range(3, 4.2), 1.6 * s, 4.6 * s, 0.75, this.range(0.04, 0.06), ground, 0, 0.6);
    }
    if (!dustAt(world, x, z, this.c0, ground)) this.c0.setRGB(0.2, 0.19, 0.17);
    const ds = this.look(0, 0.5, 0.4);
    ds.ay = 0.5;
    ds.r1 = this.c0.r * 1.4;
    ds.g1 = this.c0.g * 1.4;
    ds.b1 = this.c0.b * 1.4;
    const n = Math.round(16 * Math.max(0.5, this.rate));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.range(-0.2, 0.2);
      const sp = this.range(7, 11) * s;
      const v = this.vary(0.4);
      this.emit(PuffKind.Dust, x + Math.cos(a) * 1.2 * s, ground + 0.45 * s, z + Math.sin(a) * 1.2 * s, Math.cos(a) * sp, this.range(0.2, 0.9), Math.sin(a) * sp, this.range(1.8, 2.8), 1.1 * s * v, 3.8 * s * v, 0, 0, 0.5, this.c0, hash01(this.serial * 7 + 1), this.turn(), this.range(-0.4, 0.4), 2.4, 0.05, ground, ds);
    }
  }

  /** A puff of a rocket's trail at (x, y, z), its flight along the unit (dx, dy, dz): long along it, so the trail is one line. */
  trail(x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
    const st = this.look(0, 1, 0.5);
    st.ax = dx * 2.2;
    st.ay = dy * 2.2;
    st.az = dz * 2.2;
    this.c0.setRGB(0.5, 0.48, 0.45);
    st.r1 = 0.68;
    st.g1 = 0.67;
    st.b1 = 0.65;
    const v = this.vary(0.3);
    this.emit(PuffKind.Smoke, x, y, z, this.range(-0.2, 0.2), this.range(0.1, 0.4), this.range(-0.2, 0.2), this.range(2.2, 3.2), 0.35 * v, 1.7 * v, 0, 0, 0.55, this.c0, hash01(this.serial * 7 + 1), this.range(-0.1, 0.1), 0, 1.2, -0.15, y - 20, st);
  }

  /**
   * A piece of debris in flight at (x, y, z), `age` s after it was thrown: a dark smoke trail (flames on it read as
   * loose orange balls in the sky). Called every DEBRIS_TRAIL m of its flight.
   */
  debrisTrail(x: number, y: number, z: number, dx: number, dy: number, dz: number, age: number, ground: number): void {
    // High only: on the lower tiers the trails would be most of a blast's puffs.
    if (this.rate < 0.9) return;
    // Each puff is drawn out along the flight (dx, dy, dz), so puffs a metre apart still make one line.
    const st = this.look(0.4, 1, 0.5);
    st.ax = dx * 2.2;
    st.ay = dy * 2.2;
    st.az = dz * 2.2;
    st.r1 = 0.13;
    st.g1 = 0.126;
    st.b1 = 0.122;
    this.c0.setRGB(0.04, 0.038, 0.037);
    this.emit(PuffKind.Smoke, x, y, z, 0, 0.4, 0, this.range(0.7, 1.1), 0.4, 1.3, 0, 0, 0.6 * Math.max(0, 1 - age / 1.6), this.c0, hash01(this.serial * 7 + 1), this.range(-0.1, 0.1), 0, 0.18, -0.32, ground, st);
  }

  /** A puff of grit and dust knocked off at (x, y, z) (a hard crash into a wall, a lamp knocked down), hugging the ground. */
  burst(x: number, y: number, z: number, ground: number): void {
    const st = this.look(0, 0.6, 0.6);
    st.ay = 0.75;
    this.c0.setRGB(0.36, 0.34, 0.31);
    st.r1 = 0.5;
    st.g1 = 0.48;
    st.b1 = 0.45;
    for (let i = 0; i < 9; i++) {
      const a = this.range(0, Math.PI * 2);
      const v = this.vary(0.4);
      this.emit(PuffKind.Dust, x + Math.cos(a) * 0.4, Math.max(ground + 0.3, y - 0.3), z + Math.sin(a) * 0.4, Math.cos(a) * this.range(1.5, 3.5), this.range(0.3, 1.2), Math.sin(a) * this.range(1.5, 3.5), this.range(1.6, 2.6), 0.7 * v, 2.8 * v, 0, 0, 0.5, this.c0, hash01(this.serial * 7 + 1), this.turn(), this.range(-0.4, 0.4), 2.2, 0.15, ground, st);
    }
  }
}

let scratchBuf = new Float32Array(0);
function scratch(n: number): Float32Array {
  if (scratchBuf.length < n) scratchBuf = new Float32Array(n);
  return scratchBuf;
}
