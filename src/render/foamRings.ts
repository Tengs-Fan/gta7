// Foam rings spreading on the sea where something splashed: one instanced draw of flat quads that ride the sea's
// waves (the sea's own displacement, render/waves.ts), lit by the scene like the smoke layer.

import * as THREE from 'three';
import { WATER_Y } from '../world/constants';
import type { BoatWakes } from './boatWakes';
import { seaWaveUniforms, waveUniformsOf, type SeaWaveUniforms } from './sea';
import { SEA_WAVES_GLSL, WAVE_UNIFORMS } from './waves';

const RING_VS = /* glsl */ `
attribute vec4 iRing;
varying vec2 vQ;
varying float vA;
#include <common>
#include <fog_pars_vertex>
${SEA_WAVES_GLSL}
void main() {
  vQ = position.xz;
  vA = iRing.w;
  vec2 p = iRing.xy + position.xz * iRing.z;
  vec3 d = uDisplace * seaDisplace(p);
  // A hand's breadth over the surface it follows, so the sea never cuts through it.
  vec4 mvPosition = viewMatrix * vec4(p.x + d.x, ${WATER_Y.toFixed(1)} + 0.05 + d.y, p.y + d.z, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const RING_FS = /* glsl */ `
varying vec2 vQ;
varying float vA;
uniform vec3 uLight;
#include <common>
#include <fog_pars_fragment>
void main() {
  float r = length(vQ);
  float ring = smoothstep(0.5, 0.86, r) * (1.0 - smoothstep(0.88, 1.0, r));
  // Foam breaks up round the ring, and a faint film stays inside it. The bearing is left at 0 at the centre, where
  // atan(0, 0) is undefined (a NaN there would be spread over the frame by the bloom).
  ring *= 0.7 + 0.3 * sin((r > 1e-4 ? atan(vQ.y, vQ.x) : 0.0) * 7.0 + r * 11.0);
  float a = vA * max(ring, 0.18 * (1.0 - smoothstep(0.6, 0.9, r)));
  if (a < 0.004) discard;
  gl_FragColor = vec4(vec3(0.9, 0.94, 0.95) * uLight, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class FoamRings {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly iRing: Float32Array;
  private readonly x: Float32Array;
  private readonly z: Float32Array;
  private readonly radius: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly alpha: Float32Array;
  private next = 0;
  active = 0;
  /** The scene light the foam takes (Effects.setLight). */
  readonly light: THREE.Color;

  constructor(readonly max = 64) {
    const base = new THREE.PlaneGeometry(2, 2, 6, 6).rotateX(-Math.PI / 2);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = base.index;
    this.geo.setAttribute('position', base.getAttribute('position'));
    this.iRing = new Float32Array(max * 4);
    this.geo.setAttribute('iRing', new THREE.InstancedBufferAttribute(this.iRing, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: RING_VS,
      fragmentShader: RING_FS,
      uniforms: { ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uLight: { value: new THREE.Color(1, 1, 1) } }]), ...waveUniformsOf(seaWaveUniforms()) },
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.light = this.mat.uniforms.uLight!.value as THREE.Color;
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    const f = () => new Float32Array(max);
    this.x = f();
    this.z = f();
    this.radius = f();
    this.age = f();
    this.life = f();
    this.alpha = f();
  }

  /** Shares the sea's wave uniforms, so the rings ride the waves the sea draws. Before the first render. */
  bindSea(u: SeaWaveUniforms): void {
    for (const k of WAVE_UNIFORMS) this.mat.uniforms[k] = u[k];
  }

  /** A ring at (x, z) on the sea spreading to `radius` m over `life` s. */
  add(x: number, z: number, radius: number, life: number, alpha = 0.8): void {
    if (radius <= 0 || life <= 0) return;
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.x[i] = x;
    this.z[i] = z;
    this.radius[i] = radius;
    this.age[i] = 0;
    this.life[i] = life;
    this.alpha[i] = alpha;
  }

  update(dt: number): void {
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      if (!(this.life[i]! > 0)) continue;
      this.age[i] = this.age[i]! + dt;
      const t = this.age[i]! / this.life[i]!;
      if (t >= 1) {
        this.life[i] = 0;
        continue;
      }
      // Fast at first, slowing as it spreads; fading as it goes.
      const grow = 1 - (1 - t) * (1 - t);
      this.iRing[n * 4] = this.x[i]!;
      this.iRing[n * 4 + 1] = this.z[i]!;
      this.iRing[n * 4 + 2] = Math.max(0.05, this.radius[i]! * grow);
      this.iRing[n * 4 + 3] = this.alpha[i]! * Math.min(1, t * 10) * (1 - t * t);
      n++;
    }
    this.active = n;
    this.geo.instanceCount = n;
    (this.geo.getAttribute('iRing') as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.next = 0;
    this.active = 0;
    this.geo.instanceCount = 0;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** Swimmers make ripples within this distance (m) of the camera, the nearest SWIM_MAX of them. */
export const SWIM_RANGE = 60;
export const SWIM_MAX = 3;
/**
 * A swimmer's strokes: one arm then the other enters the water every SWIM_STROKE s under way (a ring spreading to
 * SWIM_RING m over SWIM_RING_LIFE s off his shoulder), and treading water he pushes a wider, fainter ring out every
 * SWIM_TREAD s. Under way he trails a small V like a slow boat's (BoatWakes), as strong as his speed over SWIM_WAKE_FULL.
 */
export const SWIM_STROKE = 0.55;
export const SWIM_RING = 0.9;
export const SWIM_RING_LIFE = 1.4;
export const SWIM_TREAD = 1.6;
export const SWIM_WAKE_FULL = 6;

/** The swimmers near the camera: how far each is through his stroke (0..1, a ring goes out as it passes 1), and his strokes so far. */
const strokes = new Map<number, { phase: number; n: number }>();
const near: Array<{ c: SwimmerLike; d2: number }> = [];

/** What swimRipples reads of a character. */
interface SwimmerLike {
  readonly id: number;
  readonly state: string;
  readonly removed?: boolean;
  readonly pos: { x: number; z: number };
  readonly vel: { x: number; z: number };
  readonly heading: number;
}

/**
 * Ripples round the swimmers near the camera (`cam`), on the tiers that draw the sea's near detail (`sea.uSeaNear`):
 * a foam ring off each stroke and a slow boat's wake under way (`fx`'s foam rings and wakes, which ride the drawn sea).
 * Per frame, `dt` s.
 */
export function swimRipples(characters: readonly SwimmerLike[], fx: { foam: FoamRings; wakes: BoatWakes }, sea: { uSeaNear: { value: number } }, dt: number, cam: { x: number; z: number }): void {
  if (sea.uSeaNear.value < 0.5 || !(dt > 0)) return;
  near.length = 0;
  for (const c of characters) {
    if (c.state !== 'swimming' || c.removed) continue;
    const d2 = (c.pos.x - cam.x) ** 2 + (c.pos.z - cam.z) ** 2;
    if (d2 < SWIM_RANGE * SWIM_RANGE) near.push({ c, d2 });
  }
  near.sort((a, b) => a.d2 - b.d2);
  if (near.length > SWIM_MAX) near.length = SWIM_MAX;
  for (const id of strokes.keys()) if (!near.some((s) => s.c.id === id)) strokes.delete(id);
  for (const { c } of near) {
    const speed = Math.hypot(c.vel.x, c.vel.z);
    const moving = speed > 0.3;
    const period = moving ? SWIM_STROKE : SWIM_TREAD;
    let s = strokes.get(c.id);
    if (!s) strokes.set(c.id, (s = { phase: 0, n: 0 }));
    s.phase += dt / period;
    if (s.phase >= 1) {
      s.phase -= Math.floor(s.phase);
      s.n++;
      const fx0 = Math.sin(c.heading);
      const fz0 = Math.cos(c.heading);
      if (moving) {
        // Each stroke lands ahead of a shoulder, the two arms taking turns.
        const side = s.n % 2 === 0 ? 1 : -1;
        fx.foam.add(c.pos.x + fx0 * 0.5 + fz0 * 0.35 * side, c.pos.z + fz0 * 0.5 - fx0 * 0.35 * side, SWIM_RING, SWIM_RING_LIFE, 0.45);
      } else {
        fx.foam.add(c.pos.x, c.pos.z, SWIM_RING * 1.6, SWIM_RING_LIFE * 1.5, 0.22);
      }
    }
    // A wake slot apart from the boats' (their ids are vehicles', from 0 up; -1 marks a free slot), and only a free or
    // faded one: a swimmer never takes a boat's live wake.
    if (moving) fx.wakes.feed(-2 - c.id, c.pos.x, c.pos.z, c.vel.x / speed, c.vel.z / speed, speed, Math.min(1, speed / SWIM_WAKE_FULL), 0.3, false);
  }
}
