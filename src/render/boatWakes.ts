// Boat wakes on the sea: the churned water trailing behind each boat under way, and the two arms of its Kelvin wake
// spreading from its track at 19.5 degrees either side, fading out over WAKE_LIFE s. One draw for every boat: ribbons
// over each boat's recent stern points, rewritten on the CPU each frame from a fixed pool and laid on the sea's drawn
// waves (render/waves.ts) in the vertex shader. Presentation only: nothing here feeds back into the sim.

import * as THREE from 'three';
import { smoothstep } from '../core/math';
import { WATER_Y } from '../world/constants';
import { seaWaveUniforms, waveUniformsOf, type SeaUniforms, type SeaWaveUniforms } from './sea';
import { SEA_WAVES_GLSL, WAVE_UNIFORMS } from './waves';

/** How long a stretch of wake lasts (s): the churned trail fades first, the arms by then. */
export const WAKE_LIFE = 10;
const TRAIL_LIFE = WAKE_LIFE * 0.75;
/**
 * A new boat takes the least recently used slot that has not already been fed this frame.
 * Rooms hold eight players. Twin floats only fly in single player.
 */
export const WAKE_BOATS = 8;
export const WAKE_POINTS = 40;
/** A boat leaves a stern point every WAKE_STEP m; one that jumps further than WAKE_JUMP m (a teleport) starts afresh. */
export const WAKE_STEP = 1.6;
const WAKE_JUMP = 20;
/** The Kelvin wake's half-angle, whatever the speed: tan(19.47 degrees). */
export const KELVIN = Math.tan((19.47 * Math.PI) / 180);
/** Ribbons per boat: the trail down the middle, and the two arms. */
const RIBBONS = 3;
/** Vertices per ribbon: two per stern point, and two for the head that follows the stern between points. */
const RIBBON_VERTS = (WAKE_POINTS + 1) * 2;

/**
 * How long (s) the fresh wash boils after it was left by the stern.
 */
export const WAKE_BOIL = 2.5;

const WAKE_VS = /* glsl */ `
attribute vec4 aFoam;
uniform vec2 uWakeDrift;
varying vec4 vFoam;
varying vec2 vXZ;
#include <common>
#include <fog_pars_vertex>
${SEA_WAVES_GLSL}
void main() {
  vFoam = aFoam;
  vXZ = position.xz - uWakeDrift * aFoam.w;
  vec3 d = uDisplace * seaDisplace(position.xz);
  // A few centimetres over the surface it follows, under the hull's own foam ring.
  vec4 mvPosition = viewMatrix * vec4(position.x + d.x, ${WATER_Y.toFixed(1)} + 0.04 + d.y, position.z + d.z, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const WAKE_FS = /* glsl */ `
varying vec4 vFoam;
varying vec2 vXZ;
uniform vec3 uLight;
uniform float uTime;
uniform float uSeaNear;
#include <common>
#include <fog_pars_fragment>
float wakeHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float wakeNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wakeHash(i), wakeHash(i + vec2(1.0, 0.0)), f.x), mix(wakeHash(i + vec2(0.0, 1.0)), wakeHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  // Strength, signed distance across the strip, crest (1) or wash (0), age.
  float k = vFoam.x;
  float crest = vFoam.z;
  float age = vFoam.w;
  float px = max(length(dFdx(vXZ)), length(dFdy(vXZ)));
  if (k <= 0.004) discard;

  // Stretch the patches around larger eddies. All four scales ride the water.
  // Fade the finest two before their bubbles get smaller than a pixel.
  float swell = wakeNoise(vXZ * 0.93);
  float curl = wakeNoise(vXZ * 2.76 + vec2(1.9, -0.8) * swell);
  float film = mix(wakeNoise(vXZ * 7.8 + curl * 1.3), 0.5, smoothstep(0.055, 0.16, px));
  float fine = mix(wakeNoise(vXZ * 22.0 + 1.7), 0.5, smoothstep(0.016, 0.065, px));

  // Near the hull the bubbles roll over each other. Blend two moving fields
  // through their wraps without raising the whole centre to solid white.
  float boil = uSeaNear * (1.0 - smoothstep(0.0, ${WAKE_BOIL.toFixed(1)}, age)) * (1.0 - crest) * k;
  if (boil > 0.0) {
    float ta = fract(uTime * 1.3);
    float tb = fract(uTime * 1.3 + 0.5);
    vec2 roll = vec2(1.9, -1.3);
    vec2 p = vXZ * 4.1 + vec2(curl, swell);
    float churn = mix(wakeNoise(p + roll * ta), wakeNoise(p + 11.3 + roll * tb), abs(ta * 2.0 - 1.0));
    curl = mix(curl, churn, 0.72 * boil);
  }

  // The crest wanders a little inside its ribbon. Behind the stern the foam
  // expands into a ragged fan, with cooler aerated water visible through it.
  float wobble = (swell - 0.5) * 0.63 + (curl - 0.5) * 0.33;
  float edge = 1.0 - smoothstep(0.58, 1.0, abs(vFoam.y));
  float u = abs(vFoam.y + wobble);
  float fan = 1.0 - smoothstep(0.04, 0.98, u + 0.21 * (film - 0.5));
  float lip = 1.0 - smoothstep(0.025, 0.53 + 0.31 * curl, u);
  float shape = mix(fan, lip, crest) * edge;
  float lace = 1.0 - smoothstep(0.017, 0.17, abs(0.64 * film + 0.36 * curl - 0.53));
  float density = 0.22 * swell + 0.29 * curl + 0.23 * film + 0.21 * fine + 0.13 * lace;
  float threshold = 0.6 - 0.16 * k * shape + 0.034 * crest;
  float bubbles = smoothstep(threshold - 0.085, threshold + 0.11, density);
  float haze = mix(0.28, 0.09, crest) * (0.64 + 0.72 * curl);
  float alpha = k * shape * mix(haze, 0.89, bubbles);
  if (alpha < 0.004) discard;
  vec3 white = vec3(0.85, 0.93, 0.96) * (0.77 + 0.25 * fine + 0.13 * film);
  gl_FragColor = vec4(mix(vec3(0.28, 0.66, 0.72), white, bubbles) * uLight, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** One boat's stern points, oldest overwritten first, and what it fed this frame. */
interface WakeSlot {
  id: number;
  /** Stern points: position, unit heading of travel, speed (m/s), wake strength 0..1 and the time each was left. */
  x: Float32Array;
  z: Float32Array;
  dx: Float32Array;
  dz: Float32Array;
  speed: Float32Array;
  k: Float32Array;
  t: Float32Array;
  count: number;
  next: number;
  /** Half the hull's width (m), and the stern as fed this frame (fed false: not under way this frame). */
  halfW: number;
  /** Port (+1) or starboard (-1) pontoon. A single hull is 0. */
  floatSide: number;
  fed: boolean;
  hx: number;
  hz: number;
  hdx: number;
  hdz: number;
  hSpeed: number;
  hk: number;
  /** When it last fed a point (renderer time), for handing its slot to a new boat. */
  seen: number;
  /** Points drawn in the last update (0: its ribbons lie collapsed). */
  drawn: number;
}

export class BoatWakes {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly pos: Float32Array;
  private readonly foam: Float32Array;
  private readonly slots: WakeSlot[] = [];
  private readonly drift = new THREE.Vector2();
  /** The scene light the foam takes (Effects.setLight). */
  readonly light: THREE.Color;
  /** Stern points drawn in the last update, for tests and probes. */
  points = 0;

  constructor() {
    const verts = WAKE_BOATS * RIBBONS * RIBBON_VERTS;
    this.pos = new Float32Array(verts * 3);
    this.foam = new Float32Array(verts * 4);
    const index = new Uint16Array(WAKE_BOATS * RIBBONS * WAKE_POINTS * 6);
    let k = 0;
    for (let r = 0; r < WAKE_BOATS * RIBBONS; r++) {
      const base = r * RIBBON_VERTS;
      for (let i = 0; i < WAKE_POINTS; i++) {
        const a = base + i * 2;
        index.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], k);
        k += 6;
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aFoam', new THREE.BufferAttribute(this.foam, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setIndex(new THREE.BufferAttribute(index, 1));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: WAKE_VS,
      fragmentShader: WAKE_FS,
      uniforms: { uWakeDrift: { value: this.drift }, ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uLight: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 }, uSeaNear: { value: 0 } }]), ...waveUniformsOf(seaWaveUniforms()) },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    this.light = this.mat.uniforms.uLight!.value as THREE.Color;
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.name = 'boat-wakes';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const f = () => new Float32Array(WAKE_POINTS);
    for (let i = 0; i < WAKE_BOATS; i++) {
      this.slots.push({ id: -1, x: f(), z: f(), dx: f(), dz: f(), speed: f(), k: f(), t: f(), count: 0, next: 0, halfW: 1, floatSide: 0, fed: false, hx: 0, hz: 0, hdx: 0, hdz: 1, hSpeed: 0, hk: 0, seen: -Infinity, drawn: 0 });
    }
  }

  /**
   * Shares the sea's wave uniforms, so the wakes ride the waves the sea draws, and its near detail's switch (High's
   * boiling wash) where it has one. Before the first render.
   */
  bindSea(u: SeaWaveUniforms & Partial<Pick<SeaUniforms, 'uSeaNear'>>): void {
    for (const k of WAVE_UNIFORMS) this.mat.uniforms[k] = u[k];
    if (u.uSeaNear) this.mat.uniforms.uSeaNear = u.uSeaNear;
  }

  /** The wind carries older foam a little way downwind. The head stays attached. */
  setWind(wind: { x: number; z: number } | null): void {
    this.drift.set((wind?.x ?? 0) * 0.018, (wind?.z ?? 0) * 0.018);
  }

  /**
   * Boat `id`, its stern at (x, z) going along the unit (dx, dz) at `speed` m/s with wake strength `k` (boatWakeLevel)
   * and half its hull's width `halfW`, is under way this frame. The point is taken in the next update.
   */
  feed(id: number, x: number, z: number, dx: number, dz: number, speed: number, k: number, halfW: number, floatSide = 0): void {
    let slot: WakeSlot | null = null;
    // Two pontoons can arrive on the same frame. Reserve their slots as
    // they feed, before update() has stamped either with the current time.
    let oldest: WakeSlot | null = null;
    for (const s of this.slots) {
      if (s.id === id) slot = s;
      if (!s.fed && (!oldest || s.seen < oldest.seen)) oldest = s;
    }
    if (!slot) {
      if (!oldest) return;
      slot = oldest;
      slot.id = id;
      slot.count = 0;
      slot.next = 0;
      slot.seen = -Infinity;
    }
    slot.fed = true;
    slot.halfW = halfW;
    slot.floatSide = floatSide;
    slot.hx = x;
    slot.hz = z;
    slot.hdx = dx;
    slot.hdz = dz;
    slot.hSpeed = speed;
    slot.hk = k;
  }

  /** Takes the points fed since the last update and rewrites the ribbons for renderer time `now`. */
  update(now: number): void {
    let drawn = 0;
    let used = 0;
    for (let b = 0; b < WAKE_BOATS; b++) {
      const s = this.slots[b]!;
      if (s.fed) {
        s.seen = now;
        this.take(s, now);
      }
      const points = this.lay(s, b, now);
      if (points) used = b + 1;
      drawn += points;
      s.fed = false;
    }
    this.geo.setDrawRange(0, used * RIBBONS * WAKE_POINTS * 6);
    this.points = drawn;
    this.mesh.visible = drawn > 0;
    // The boil's cross-fade repeats every 1 / 1.3 s, so the clock wraps there without a jump (and stays precise).
    this.mat.uniforms.uTime!.value = now % (1 / 1.3);
    if (drawn > 0) {
      (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.geo.getAttribute('aFoam') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  /** Stores the fed stern as a new point once it is WAKE_STEP m past the last, or as the first after a jump. */
  private take(s: WakeSlot, now: number): void {
    const last = (s.next + WAKE_POINTS - 1) % WAKE_POINTS;
    const gap = s.count > 0 ? Math.hypot(s.hx - s.x[last]!, s.hz - s.z[last]!) : Infinity;
    // A reversal moves the trailing end from the stern to the bow. Never
    // connect their opposite-facing crests across the hull.
    if (gap > WAKE_JUMP || s.hdx * s.dx[last]! + s.hdz * s.dz[last]! < -0.5) s.count = 0;
    else if (gap < WAKE_STEP) return;
    const i = s.next;
    s.x[i] = s.hx;
    s.z[i] = s.hz;
    s.dx[i] = s.hdx;
    s.dz[i] = s.hdz;
    s.speed[i] = s.hSpeed;
    s.k[i] = s.hk;
    s.t[i] = now;
    s.next = (i + 1) % WAKE_POINTS;
    s.count = Math.min(WAKE_POINTS, s.count + 1);
  }

  /**
   * Writes boat slot `b`'s three ribbons, newest point (the head, while it is under way) first; the vertices past its
   * last live point collapse onto it with no strength, so their triangles have no area. Returns the points drawn.
   */
  private lay(s: WakeSlot, b: number, now: number): number {
    let n = 0;
    let x = 0;
    let z = 0;
    let lastDx = 0, lastDz = 0, lastAge = 0;
    for (let j = 0; j <= WAKE_POINTS; j++) {
      let dx: number;
      let dz: number;
      let speed: number;
      let k: number;
      let age: number;
      if (s.fed && j === 0) {
        x = s.hx;
        z = s.hz;
        dx = s.hdx;
        dz = s.hdz;
        speed = s.hSpeed;
        k = s.hk;
        age = 0;
      } else {
        const back = s.fed ? j - 1 : j;
        if (back >= s.count) break;
        const i = (s.next + WAKE_POINTS - 1 - back) % WAKE_POINTS;
        age = Math.max(0, now - s.t[i]!);
        if (!(age < WAKE_LIFE)) break;
        x = s.x[i]!;
        z = s.z[i]!;
        dx = s.dx[i]!;
        dz = s.dz[i]!;
        speed = s.speed[i]!;
        k = s.k[i]!;
      }
      n++;
      // At high speed the distance budget can run out before the age
      // budget. Taper the last few samples instead of cutting a square end.
      k *= Math.min(1, (WAKE_POINTS - j - (s.fed ? 0 : 1)) / 6);
      x += this.drift.x * age;
      z += this.drift.y * age;
      const trail = k * Math.max(0, 1 - age / TRAIL_LIFE) ** 2;
      const arm = 0.8 * k * Math.max(0, 1 - age / WAKE_LIFE) ** 1.5;
      const distance = speed * age;
      const trailW = s.halfW * 0.97 + 0.50 * (distance / (distance + 3)) + 0.31 * age;
      const out = s.halfW * 0.85 + KELVIN * distance;
      const armW = 0.34 + 0.12 * age;
      // Once the inner wave approaches the turn radius, its successive
      // crests would fold back over each other. Shed it through the turn.
      const bend = (lastDx * dz - lastDz * dx) * out / Math.max(0.4, speed * (age - lastAge));
      lastDx = dx;
      lastDz = dz;
      lastAge = age;
      this.vertex(b, 0, j, x, z, -dz * trailW, dx * trailW, trail, 0, age);
      for (let r = 1; r <= 2; r++) {
        const side = r === 1 ? -1 : 1;
        // Only the outboard crests of twin floats fan out into open water.
        // Their inboard waves dissipate in the narrow gap between hulls.
        const inner = s.floatSide === -side;
        const spread = side * (inner ? Math.min(0.78, out) : out);
        const energy = inner ? 0.42 * arm * (1 - smoothstep(0, 1.6, distance)) : arm * (1 - smoothstep(0.36, 0.9, side * bend));
        const width = inner ? 0.22 : armW;
        this.vertex(b, r, j, x + dz * spread, z - dx * spread, -dz * width, dx * width, energy, 1, age);
      }
    }
    // Collapse each strip at its own tip. Pulling the last crest all the way
    // back to the centre makes a long triangle when the waves lift one side.
    if (n > 0 || s.drawn > 0) for (let r = 0; r < RIBBONS; r++) {
      const tip = ((b * RIBBONS + r) * RIBBON_VERTS + Math.max(0, n - 1) * 2) * 3;
      for (let j = n; j <= WAKE_POINTS; j++) this.vertex(b, r, j, this.pos[tip]!, this.pos[tip + 2]!, 0, 0, 0, 0, WAKE_LIFE);
    }
    s.drawn = n;
    return n;
  }

  /** Point j of ribbon r of boat slot b: its two edges at (x, z) +- (wx, wz), with strength k, on the trail (0) or an arm (1), left `age` s ago. */
  private vertex(b: number, r: number, j: number, x: number, z: number, wx: number, wz: number, k: number, kind: number, age: number): void {
    const v = (b * RIBBONS + r) * RIBBON_VERTS + j * 2;
    const p = this.pos;
    const f = this.foam;
    p[v * 3] = x + wx;
    p[v * 3 + 2] = z + wz;
    p[v * 3 + 3] = x - wx;
    p[v * 3 + 5] = z - wz;
    f[v * 4] = k;
    f[v * 4 + 1] = 1;
    f[v * 4 + 2] = kind;
    f[v * 4 + 3] = age;
    f[v * 4 + 4] = k;
    f[v * 4 + 5] = -1;
    f[v * 4 + 6] = kind;
    f[v * 4 + 7] = age;
  }

  /** Forgets every boat's wake (a new session). */
  clear(): void {
    for (const s of this.slots) {
      s.id = -1;
      s.count = 0;
      s.next = 0;
      s.fed = false;
      s.seen = -Infinity;
    }
    this.points = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
