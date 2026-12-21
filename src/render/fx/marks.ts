// The marks rounds leave where they strike: a hole chipped into brick, concrete or plaster with the paler stuff under
// the face showing round it, a dent ringed with bare metal, a splintered hole in wood, a scuff on asphalt or a pock in
// dirt, a star of cracks in glass. Small square decals laid on the surface (a hair off it and depth-offset), shaded in
// the fragment shader by surface and a seed, in the scene's light; one instanced draw, a capped ring of them, each
// fading out over its last MARK_FADE of MARK_LIFE. None on cars (they drive off) or people.

import * as THREE from 'three';
import { SURFACES, type Surface } from './surfaces';
import { uploadItem } from './upload';

export const MARK_LIFE = 40;
const MARK_FADE = 5;
/** How far off the surface a mark is laid (m). */
const MARK_LIFT = 0.006;

/** Per surface: the mark's size (m across) and its colours: the hole, the chipped ring round it. */
const LOOK: Readonly<Record<Surface, { size: number; hole: number; ring: number }>> = {
  brick: { size: 0.16, hole: 0x1c1410, ring: 0xc49272 },
  concrete: { size: 0.13, hole: 0x1e1e1e, ring: 0xb9b6ae },
  plaster: { size: 0.13, hole: 0x2a2622, ring: 0xe4dccb },
  glass: { size: 0.34, hole: 0x0d0f12, ring: 0xf2f6fa },
  metal: { size: 0.08, hole: 0x15171a, ring: 0xd8dde2 },
  wood: { size: 0.12, hole: 0x1a120b, ring: 0xc8a273 },
  asphalt: { size: 0.12, hole: 0x0c0c0c, ring: 0x6d6a66 },
  dirt: { size: 0.16, hole: 0x2a1f15, ring: 0x6e5a42 },
  leaves: { size: 0, hole: 0, ring: 0 },
};

/** Whether a surface keeps a mark. */
export const marks = (s: Surface): boolean => LOOK[s].size > 0;

const VS = /* glsl */ `
attribute vec4 iLook;
attribute vec3 iHole;
attribute vec3 iRing;
uniform float uNow;
varying vec2 vUv;
varying vec4 vLook;
varying vec3 vHole;
varying vec3 vRing;
varying float vFade;
#include <fog_pars_vertex>
void main() {
  vUv = uv * 2.0 - 1.0;
  vLook = iLook;
  vHole = iHole;
  vRing = iRing;
  float age = uNow - iLook.z;
  vFade = clamp((${MARK_LIFE.toFixed(1)} - age) / ${MARK_FADE.toFixed(1)}, 0.0, 1.0) * step(0.0, age);
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FS = /* glsl */ `
uniform vec3 uLight;
varying vec2 vUv;
varying vec4 vLook;
varying vec3 vHole;
varying vec3 vRing;
varying float vFade;
#include <fog_pars_fragment>
float h1(float x) { return fract(sin(x * 91.7 + vLook.y * 413.3) * 43758.5453); }
void main() {
  if (vFade <= 0.0) discard;
  float r = length(vUv);
  // (No atan at the very centre: atan(0, 0) is undefined, and a NaN there would bloom over the frame.)
  float th = r > 1e-4 ? atan(vUv.y, vUv.x) : 0.0;
  float glass = step(2.5, vLook.x) * step(vLook.x, 3.5);
  float metal = step(3.5, vLook.x) * step(vLook.x, 4.5);
  // A ragged edge: the radius wanders by sector.
  float sector = floor((th + 3.14159) / 6.28318 * 9.0);
  float rag = 0.8 + 0.4 * h1(sector);
  vec3 col;
  float a;
  if (glass > 0.5) {
    // A star: radial cracks of their own lengths, a ring of crazing, a small dark hole.
    float k = 7.0 + floor(h1(3.0) * 4.0);
    float ray = floor((th + 3.14159) / 6.28318 * k);
    float off = abs(fract((th + 3.14159) / 6.28318 * k) - 0.5);
    float crack = smoothstep(0.06, 0.0, off * r * 6.0) * step(r, 0.45 + 0.55 * h1(ray + 7.0));
    float craze = smoothstep(0.035, 0.0, abs(r - 0.32 - 0.08 * h1(ray))) * step(0.5, h1(ray + 2.0));
    float hole = smoothstep(0.11, 0.07, r);
    col = mix(vRing, vHole, hole);
    a = max(max(crack, craze) * 0.85, hole);
  } else {
    float hole = smoothstep(0.3 * rag, 0.22 * rag, r);
    float ring = smoothstep(0.85 * rag, 0.5 * rag, r);
    // Metal: a bright ring of bare metal round the dent; elsewhere the paler material chipped out round the hole.
    col = mix(vRing, vHole, hole);
    a = max(hole, ring * (metal > 0.5 ? 0.9 * smoothstep(0.2, 0.45, r) : 0.55));
  }
  a *= vFade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(col * uLight, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Marks {
  readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly iLook: THREE.InstancedBufferAttribute;
  private readonly iHole: THREE.InstancedBufferAttribute;
  private readonly iRing: THREE.InstancedBufferAttribute;
  private next = 0;
  private used = 0;
  private cap: number;
  private newest = -Infinity;
  /** Marks laid so far (tests). */
  placed = 0;
  private readonly m = new THREE.Matrix4();
  private readonly x = new THREE.Vector3();
  private readonly y = new THREE.Vector3();
  private readonly z = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor(readonly max: number) {
    const geo = new THREE.PlaneGeometry(1, 1);
    this.iLook = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iHole = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.iRing = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iLook', this.iLook);
    geo.setAttribute('iHole', this.iHole);
    geo.setAttribute('iRing', this.iRing);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: FS,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uNow: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) } }]),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      fog: true,
    });
    this.mat.name = 'fx-marks';
    this.mesh = new THREE.InstancedMesh(geo, this.mat, max);
    this.mesh.name = 'fx-marks';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    this.cap = max;
  }

  /** The scene's light the marks are seen in (Effects.setLight). */
  get light(): THREE.Color {
    return this.mat.uniforms.uLight!.value as THREE.Color;
  }

  /** A mark on `surface` at (x, y, z) facing (nx, ny, nz), its shape from `seed` (0..1), at time `now`. */
  add(surface: Surface, x: number, y: number, z: number, nx: number, ny: number, nz: number, seed: number, now: number): void {
    const look = LOOK[surface];
    if (!(look.size > 0)) return;
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    this.used = Math.min(this.cap, this.used + 1);
    this.placed++;
    const n = this.z.set(nx, ny, nz).normalize();
    const ref = Math.abs(n.y) < 0.9 ? this.x.set(0, 1, 0) : this.x.set(1, 0, 0);
    const u = this.y.crossVectors(ref, n).normalize();
    const v = this.x.crossVectors(n, u);
    // Turned by its seed, and a third larger or smaller.
    const a = seed * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const size = look.size * (0.8 + 0.5 * ((seed * 7.31) % 1));
    const ux = (u.x * ca + v.x * sa) * size;
    const uy = (u.y * ca + v.y * sa) * size;
    const uz = (u.z * ca + v.z * sa) * size;
    const vx = (v.x * ca - u.x * sa) * size;
    const vy = (v.y * ca - u.y * sa) * size;
    const vz = (v.z * ca - u.z * sa) * size;
    this.m.set(ux, vx, n.x, x + n.x * MARK_LIFT, uy, vy, n.y, y + n.y * MARK_LIFT, uz, vz, n.z, z + n.z * MARK_LIFT, 0, 0, 0, 1);
    this.mesh.setMatrixAt(i, this.m);
    this.iLook.setXYZW(i, SURFACES.indexOf(surface), seed, now, 0);
    this.c.setHex(look.hole);
    this.iHole.setXYZ(i, this.c.r, this.c.g, this.c.b);
    this.c.setHex(look.ring);
    this.iRing.setXYZ(i, this.c.r, this.c.g, this.c.b);
    this.newest = now;
    this.mesh.count = this.used;
    this.mesh.visible = true;
    // The one slot written.
    uploadItem(this.mesh.instanceMatrix, i);
    uploadItem(this.iLook, i);
    uploadItem(this.iHole, i);
    uploadItem(this.iRing, i);
  }

  update(now: number): void {
    this.mat.uniforms.uNow!.value = now;
    // All faded: no draw.
    if (this.used > 0 && now - this.newest > MARK_LIFE) this.clear();
  }

  get live(): number {
    return this.used;
  }

  setCap(cap: number): void {
    this.cap = Math.max(1, Math.min(this.max, cap));
    this.used = Math.min(this.used, this.cap);
    if (this.next >= this.cap) this.next = 0;
    this.mesh.count = this.used;
    this.mesh.visible = this.used > 0;
  }

  clear(): void {
    this.newest = -Infinity;
    this.next = 0;
    this.used = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }
}
