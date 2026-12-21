// Muzzle flashes with a shape, and the bright ring a round strikes off metal: one instanced draw of oriented quads.
//
// A flash is three quads at the barrel end: two crossed petals along the barrel (the flame thrown forward, seen from
// the side) and a face across it (the star seen from behind or in front), each shaded in the fragment shader into a
// gun's own flash: a pistol's short round burst, an SMG's quick four-point star, a rifle's three thin prongs from its
// flash hider, a shotgun's wide ragged bloom, a sniper rifle's jets out of the sides of its brake, the launcher's
// blast. Its shape is drawn from a seed per shot, so no two are alike. It burns for a frame or two (FLASH_LIFE): its
// first frame at full HDR heat (the bloom takes it), the next half as hot and a fifth larger. The ring is the face alone,
// a thin band spreading over FLASH_LIFE.

import * as THREE from 'three';
import { uploadLive } from './upload';

/** How long a flash burns (s): two frames at 60 fps, one at 30; its first is drawn whole whatever the frame time. */
export const FLASH_LIFE = 0.03;

/** The shapes: a gun's flash, or a ring struck off metal. */
export const FLASH_STYLE = { pistol: 0, smg: 1, rifle: 2, shotgun: 3, sniper: 4, rocket: 5, ring: 6 } as const;
export type FlashStyle = (typeof FLASH_STYLE)[keyof typeof FLASH_STYLE];

/** Per style: petal length and half-width, face radius (m, for a flash size of 1), and the face's points. */
const SHAPE: ReadonlyArray<{ len: number; wide: number; face: number }> = [
  { len: 0.75, wide: 0.24, face: 0.55 },
  { len: 0.8, wide: 0.2, face: 0.55 },
  { len: 1.05, wide: 0.14, face: 0.75 },
  { len: 1.0, wide: 0.42, face: 0.7 },
  { len: 0.55, wide: 0.16, face: 0.95 },
  { len: 1.2, wide: 0.45, face: 0.8 },
  { len: 0, wide: 0, face: 1 },
];

const VS = /* glsl */ `
attribute float aQuad;
attribute vec3 iPos;
attribute vec3 iDir;
attribute vec4 iShape;
attribute vec4 iLook;
varying vec2 vUv;
varying float vQuad;
varying vec4 vLook;
varying float vSeed;
#include <fog_pars_vertex>
void main() {
  vec3 d = normalize(iDir);
  vec3 r = abs(d.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 p1 = normalize(cross(d, r));
  vec3 p2 = cross(d, p1);
  float c = cos(iLook.w);
  float s = sin(iLook.w);
  vec3 a = c * p1 + s * p2;
  vec3 b = -s * p1 + c * p2;
  // Its second frame is a fifth larger.
  float grow = 1.0 + 0.2 * iLook.y;
  vec3 w;
  if (aQuad < 1.5) {
    // A petal: position.x 0 at the barrel end to 1 at the tip, position.y -1 to 1 across.
    vec3 across = aQuad < 0.5 ? a : b;
    w = iPos + d * (position.x * iShape.x * grow) + across * (position.y * iShape.y * grow);
    vUv = vec2(position.x, position.y);
  } else {
    // The face: -1 to 1 both ways, a hair ahead of the barrel end.
    w = iPos + d * 0.01 + (a * position.x + b * position.y) * iShape.z * grow;
    vUv = position.xy;
  }
  vQuad = aQuad;
  vLook = iLook;
  vSeed = iShape.w;
  vec4 mvPosition = modelViewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FS = /* glsl */ `
varying vec2 vUv;
varying float vQuad;
varying vec4 vLook;
varying float vSeed;
#include <fog_pars_fragment>
float h1(float x) { return fract(sin(x * 127.1 + vSeed * 311.7) * 43758.5453); }
void main() {
  float style = vLook.x;
  float age = vLook.y;
  vec3 hot = vec3(1.0, 0.93, 0.72);
  vec3 warm = vec3(1.0, 0.55, 0.16);
  float a = 0.0;
  float t = 0.0;
  if (style > 5.5) {
    // The ring: a thin band spreading out and fading.
    float r = length(vUv);
    float rad = 0.25 + 0.7 * age;
    a = smoothstep(0.12, 0.0, abs(r - rad)) * (1.0 - age);
    t = 0.3 + 0.5 * age;
    hot = vec3(1.0, 0.95, 0.85);
  } else if (vQuad < 1.5) {
    // A petal: a tongue of flame, widest a third of the way out, ragged at its edges.
    float u = vUv.x;
    float v = abs(vUv.y);
    // (At the tip the sine is a rounding error either side of nothing, and pow of a negative is a NaN the bloom would
    // spread over the frame; at the root the width is nothing, and smoothstep between equal edges divides 0 by 0.)
    float w = pow(max(sin(3.14159 * pow(clamp(u, 0.0, 1.0), 0.6)), 0.0), 0.9) * (1.0 - 0.45 * u);
    float lobes = style > 2.5 && style < 3.5 ? 7.0 : 4.0;
    w *= 0.72 + 0.28 * sin(u * lobes * 6.2831 + vSeed * 40.0 + vQuad * 2.1);
    // A rifle's flash hider splits it into thin prongs; a brake throws its fire out of the sides, not ahead.
    if (style > 1.5 && style < 2.5) w *= 0.55 + 0.45 * smoothstep(0.3, 0.9, abs(sin(u * 3.0 + vQuad)));
    if (style > 3.5 && style < 4.5) w *= 1.0 - 0.6 * u;
    w = max(w, 1e-3);
    a = smoothstep(w, w * 0.35, v) * smoothstep(1.0, 0.55, u);
    t = clamp(u * 0.9 + v * 0.6, 0.0, 1.0);
  } else {
    // The face: a star of points about a hot core.
    float r = length(vUv);
    // (No atan at the very centre: atan(0, 0) is undefined, and a NaN there would bloom over the frame.)
    float th = r > 1e-4 ? atan(vUv.y, vUv.x) : 0.0;
    float k = style < 0.5 ? 5.0 : style < 1.5 ? 4.0 : style < 2.5 ? 3.0 : style < 3.5 ? 8.0 : style < 4.5 ? 2.0 : 6.0;
    float sector = floor((th + 3.14159) / 6.28318 * k);
    float len = 0.55 + 0.45 * h1(sector + 1.0);
    float sharp = style < 1.5 ? 6.0 : style < 2.5 ? 14.0 : style < 3.5 ? 3.0 : style < 4.5 ? 18.0 : 4.0;
    float spike = pow(abs(cos(th * k * 0.5 + vSeed * 6.2831)), sharp) * len;
    float core = style > 2.5 && style < 3.5 ? 0.45 : 0.28;
    float edge = core + (1.0 - core) * spike;
    a = smoothstep(edge, edge * 0.45, r);
    t = clamp(r * 1.2, 0.0, 1.0);
  }
  // First frame white-hot, the second cooler and half as bright.
  float heat = vLook.z * (1.0 - 0.5 * age);
  vec3 col = mix(hot, warm, clamp(t + 0.35 * age, 0.0, 1.0)) * heat;
  a *= (1.0 - 0.4 * age);
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      a *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif
  if (!(a >= 0.003)) discard;
  gl_FragColor = vec4(col * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const ATTRS = ['iPos', 'iDir', 'iShape', 'iLook'] as const;

/** One quad: x 0..1 (or -1..1 for the face) along, y -1..1 across. */
function quadGeometry(): THREE.InstancedBufferGeometry {
  const pos: number[] = [];
  const quad: number[] = [];
  const idx: number[] = [];
  for (let q = 0; q < 3; q++) {
    const x0 = q < 2 ? 0 : -1;
    const base = pos.length / 3;
    pos.push(x0, -1, 0, 1, -1, 0, 1, 1, 0, x0, 1, 0);
    quad.push(q, q, q, q);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aQuad', new THREE.Float32BufferAttribute(quad, 1));
  g.setIndex(idx);
  return g;
}

/** A pool of flashes and rings drawn in one instanced draw. */
export class Flashes {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly iPos: Float32Array;
  private readonly iDir: Float32Array;
  private readonly iShape: Float32Array;
  private readonly iLook: Float32Array;
  // Live state per slot.
  private readonly px: Float32Array;
  private readonly dir: Float32Array;
  private readonly shape: Float32Array;
  private readonly look: Float32Array;
  private readonly age: Float32Array;
  private readonly fresh: Uint8Array;
  private next = 0;
  active = 0;
  private cap: number;

  constructor(readonly max: number) {
    this.geo = quadGeometry();
    this.iPos = new Float32Array(max * 3);
    this.iDir = new Float32Array(max * 3);
    this.iShape = new Float32Array(max * 4);
    this.iLook = new Float32Array(max * 4);
    this.geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(this.iPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('iDir', new THREE.InstancedBufferAttribute(this.iDir, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('iShape', new THREE.InstancedBufferAttribute(this.iShape, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('iLook', new THREE.InstancedBufferAttribute(this.iLook, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: FS,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: true,
    });
    mat.name = 'fx-flash';
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = 'fx-flash';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    this.px = new Float32Array(max * 3);
    this.dir = new Float32Array(max * 3);
    this.shape = new Float32Array(max * 4);
    this.look = new Float32Array(max * 4);
    this.age = new Float32Array(max).fill(Infinity);
    this.fresh = new Uint8Array(max);
    this.cap = max;
  }

  /**
   * A flash of `style` `size` m across at (x, y, z) along the unit (dx, dy, dz), as hot as `heat` (HDR), its shape from
   * `seed` (0..1). A ring is the same with its normal as the direction. Returns its slot (for follow()).
   */
  add(style: FlashStyle, x: number, y: number, z: number, dx: number, dy: number, dz: number, size: number, seed: number, heat: number): number {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    const sh = SHAPE[style]!;
    this.px[i * 3] = x;
    this.px[i * 3 + 1] = y;
    this.px[i * 3 + 2] = z;
    this.dir[i * 3] = dx;
    this.dir[i * 3 + 1] = dy;
    this.dir[i * 3 + 2] = dz;
    this.shape[i * 4] = sh.len * size;
    this.shape[i * 4 + 1] = sh.wide * size;
    this.shape[i * 4 + 2] = sh.face * size * 0.5;
    this.shape[i * 4 + 3] = seed;
    this.look[i * 4] = style;
    this.look[i * 4 + 2] = heat;
    this.look[i * 4 + 3] = seed * Math.PI * 2;
    this.age[i] = 0;
    this.fresh[i] = 1;
    return i;
  }

  /** Moves live flash `i` by (dx, dy, dz) (it rides the gun as it kicks). */
  follow(i: number, dx: number, dy: number, dz: number): void {
    if (!(this.age[i]! < FLASH_LIFE)) return;
    this.px[i * 3] = this.px[i * 3]! + dx;
    this.px[i * 3 + 1] = this.px[i * 3 + 1]! + dy;
    this.px[i * 3 + 2] = this.px[i * 3 + 2]! + dz;
  }

  /** Where live flash `i` is (tests). */
  at(i: number): THREE.Vector3 | null {
    return this.age[i]! < FLASH_LIFE ? new THREE.Vector3(this.px[i * 3], this.px[i * 3 + 1], this.px[i * 3 + 2]) : null;
  }

  update(dt: number): void {
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      if (!(this.age[i]! < FLASH_LIFE)) continue;
      // Drawn whole on the frame it was struck, whatever the frame time; then aged.
      if (this.fresh[i]) {
        if (dt > 0) this.fresh[i] = 0;
      } else {
        this.age[i] = this.age[i]! + dt;
        if (!(this.age[i]! < FLASH_LIFE)) continue;
      }
      for (let k = 0; k < 3; k++) {
        this.iPos[n * 3 + k] = this.px[i * 3 + k]!;
        this.iDir[n * 3 + k] = this.dir[i * 3 + k]!;
      }
      for (let k = 0; k < 4; k++) {
        this.iShape[n * 4 + k] = this.shape[i * 4 + k]!;
        this.iLook[n * 4 + k] = this.look[i * 4 + k]!;
      }
      this.iLook[n * 4 + 1] = Math.min(1, this.age[i]! / FLASH_LIFE);
      n++;
    }
    this.active = n;
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    for (const name of ATTRS) uploadLive(this.geo.getAttribute(name) as THREE.InstancedBufferAttribute, n);
  }

  setCap(cap: number): void {
    this.cap = Math.max(1, Math.min(this.max, cap));
    for (let i = this.cap; i < this.max; i++) this.age[i] = Infinity;
    if (this.next >= this.cap) this.next = 0;
  }

  clear(): void {
    this.age.fill(Infinity);
    this.fresh.fill(0);
    this.next = 0;
    this.active = 0;
    this.geo.instanceCount = 0;
    this.mesh.visible = false;
  }
}
