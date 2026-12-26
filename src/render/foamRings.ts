// Expanding impact rings and streaks of churn behind swimmers share one instanced draw.
// Both follow the sea's own displacement (render/waves.ts), lit by the scene like the smoke layer.

import * as THREE from 'three';
import { smoothstep } from '../core/math';
import type { Character } from '../sim/entities';
import type { StaticWorld } from '../world/staticWorld';
import { BootContacts } from '../world/country/kestrelBoots';
import type { AvatarCrowd } from './avatars';
import { strokePeriod } from './people/swim';
import type { SwimContacts } from './people/swimContacts';
import { SWIM_DEPTH, WATER_Y } from '../world/constants';
import { seaHeightAt, seaSurface, seaWaveUniforms, waveUniformsOf, type SeaWaveUniforms } from './sea';
import { foamLaceGlsl, foamTexture } from './shoreFoam';
import { SEA_WAVES_GLSL, WAVE_UNIFORMS, waveRestAt } from './waves';

const RING_VS = /* glsl */ `
attribute vec4 iRing;
attribute vec4 iWash;
varying vec2 vQ;
varying float vA;
varying vec4 vWash;
#include <common>
#include <fog_pars_vertex>
${SEA_WAVES_GLSL}
void main() {
  vQ = position.xz;
  vA = iRing.w;
  vWash = vec4(iWash.w, iRing.z, 0.0, 0.0);
  vec2 p = iRing.xy + position.xz * iRing.z;
  float lift = 0.05;
  if (iWash.w > 0.0) {
    // A narrow patch aligned with the stroke. Back out the horizontal swell at contact so the
    // patch starts under the hand, then let the wave carry it as it breaks up.
    p = iRing.xy + iWash.xy * vQ.x + vec2(-iWash.y, iWash.x) * (iWash.z * vQ.y);
    p -= uDisplace * seaDisplace(p).xz * (1.0 - iRing.z);
    lift = 0.014 + 0.027 * max(0.0, 1.0 - dot(vQ, vQ)) * (1.0 - iRing.z);
  } else {
    // Age, diameter in frame heights before perspective division, and a seed.
    vWash.yzw = vec3(iWash.x, projectionMatrix[1][1] * iRing.z, fract(dot(iRing.xy, vec2(0.37, 0.73))));
  }
  vec3 d = uDisplace * seaDisplace(p);
  vec4 mvPosition = viewMatrix * vec4(p.x + d.x, ${WATER_Y.toFixed(1)} + lift + d.y, p.y + d.z, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const RING_FS = /* glsl */ `
varying vec2 vQ;
varying float vA;
varying vec4 vWash;
uniform vec3 uLight;
#include <common>
#include <fog_pars_fragment>
${foamLaceGlsl(2)}
float bubble(vec2 p) {
  vec3 v = fract(p.xyx * 0.1031);
  v += dot(v, v.yzx + 33.33);
  return fract((v.x + v.y) * v.z);
}
float froth(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f *= f * (3.0 - 2.0 * f);
  return mix(mix(bubble(i), bubble(i + vec2(1,0)), f.x),
             mix(bubble(i + vec2(0,1)), bubble(i + 1.0), f.x), f.y);
}
float impact() {
  float t = vWash.y;
  float size = vWash.z * gl_FragCoord.w;
  float r = length(vQ);
  vec2 uv = vQ * 5.1 + vec2(8.4, 15.1) * vWash.w;
  float curl = froth(uv * 0.73 + vec2(0.0, t * 0.6));
  float roll = froth(mat2(1.7, -1.1, 1.1, 1.7) * uv + curl * 1.3);
  // A breaking lip and a smaller retreating wash. Leave the centre open around the swimmer.
  float d = r + 0.14 * (curl - 0.5) + 0.07 * (roll - 0.5);
  float lip = smoothstep(0.59, 0.80, d) * (1.0 - smoothstep(0.80, 0.93, d));
  float trail = smoothstep(0.20, 0.47, d) * (1.0 - smoothstep(0.47, 0.69, d));
  float edge = (lip + 0.54 * (1.0 - t) * trail) * (1.0 - smoothstep(0.90, 1.0, r));
  // Resolve flecks when close and keep their average further out. With the lens
  // just over the rail the crest can fill the frame, so let water show through.
  vec2 net = uv * 0.83 + vec2(roll * 0.085, curl * 0.10 + 0.15 * t);
  float pixel = max(length(dFdx(net)), length(dFdy(net)));
  float flecks = foamLace(net, 0.19 + 0.39 * roll + 0.28 * curl - 0.28 * t, pixel);
  float film = mix(0.48 + 0.45 * curl, 0.08 + 0.92 * flecks, smoothstep(0.09, 0.40, size));
  return edge * film * (1.0 - 0.42 * smoothstep(0.38, 1.36, size));
}
float churn() {
  float t = vWash.y;
  vec2 uv = vQ * vec2(5.2, 8.4) + vWash.x * vec2(3.8, 7.7);
  float curl = froth(uv * 0.56 + vec2(0.0, t));
  float foam = froth(mat2(0.8, 0.6, -0.6, 0.8) * uv + vec2(curl * 1.8, t * 0.7));
  float beads = froth(mat2(2.7, -1.4, 1.4, 2.7) * uv + vec2(curl * 2.0, t * 1.8));
  // Feather the irregular outside of the boil and dissolve into flecks of foam.
  vec2 q = vec2(vQ.x * (1.05 + 0.18 * vQ.y) + 0.4 * (curl - 0.5), vQ.y);
  float cover = 1.0 - smoothstep(0.25, 0.99, dot(q, q) + 0.37 * (0.5 - curl));
  cover *= 1.0 - smoothstep(0.64, 1.0, dot(vQ, vQ));
  float swirl = smoothstep(0.24 + 0.22 * t, 0.82, mix(foam, beads, 0.38));
  float tips = smoothstep(0.50 + 0.15 * t, 0.80, beads);
  return cover * (0.12 * (1.0 - t) + 0.88 * swirl) * (0.44 + 0.56 * tips);
}
void main() {
  bool wash = vWash.x > 0.0;
  float a = vA * (wash ? churn() : impact());
  if (a < 0.004) discard;
  vec3 foam = wash ? vec3(0.58, 0.85, 0.95) : mix(vec3(0.45, 0.78, 0.87), vec3(0.92, 0.96, 1.0), smoothstep(0.12, 0.52, a));
  gl_FragColor = vec4(foam * uLight, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** Swimmers make ripples within this distance (m) of the camera, the nearest SWIM_MAX of them. */
export const SWIM_RANGE = 60;
export const SWIM_MAX = 3;
export { SWIM_STROKE, SWIM_TREAD } from './people/swim';
// Leave the whole impact pool available even with three swimmers kicking six times a cycle.
const WASH_SLOTS = SWIM_MAX * 12;

export class FoamRings {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly iRing: Float32Array;
  private readonly iWash: Float32Array;
  private readonly wash = new Float32Array(WASH_SLOTS * 3);
  private nextWash = 0;
  private wader?: BootContacts;
  private readonly feet = new THREE.Vector4();
  private sea = seaWaveUniforms();
  private readonly surface = seaSurface(this.sea);
  private readonly rest: [number, number] = [0, 0];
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
    this.iRing = new Float32Array((max + WASH_SLOTS) * 4);
    this.iWash = new Float32Array(this.iRing.length);
    this.geo.setAttribute('iRing', new THREE.InstancedBufferAttribute(this.iRing, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('iWash', new THREE.InstancedBufferAttribute(this.iWash, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: RING_VS,
      fragmentShader: RING_FS,
      uniforms: {
        ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uLight: { value: new THREE.Color(1, 1, 1) } }]),
        ...waveUniformsOf(this.sea),
        uFoamTex: { value: foamTexture() },
      },
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.light = this.mat.uniforms.uLight!.value as THREE.Color;
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    const f = () => new Float32Array(max + WASH_SLOTS);
    this.x = f();
    this.z = f();
    this.radius = f();
    this.age = f();
    this.life = f();
    this.alpha = f();
  }

  /** Shares the sea's wave uniforms, so the rings ride the waves the sea draws. Before the first render. */
  bindSea(u: SeaWaveUniforms): void {
    this.sea = u;
    for (const k of WAVE_UNIFORMS) this.mat.uniforms[k] = u[k];
  }

  /** A ring at (x, z) on the sea spreading to `radius` m over `life` s. */
  add(x: number, z: number, radius: number, life: number, alpha = 0.8): void {
    if (radius <= 0 || life <= 0) return;
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    // Choose the patch once at impact and let the swell carry it. Placing the
    // ring at the uncorrected world point could start it a metre from the spray.
    if (this.sea.uDisplace.value) {
      const p = waveRestAt(seaSurface(this.sea, this.surface), x, z, this.rest);
      x = p[0];
      z = p[1];
    }
    this.x[i] = x;
    this.z[i] = z;
    this.radius[i] = radius;
    this.age[i] = 0;
    this.life[i] = life;
    this.alpha[i] = alpha;
  }

  /** A stroke leaves a narrow patch along the course (fx, fz). Width and length are half extents. */
  churn(x: number, z: number, fx: number, fz: number, width: number, length: number, life: number, alpha: number): void {
    const j = this.nextWash;
    this.nextWash = (j + 1) % WASH_SLOTS;
    const i = this.max + j;
    this.x[i] = x;
    this.z[i] = z;
    this.radius[i] = width;
    this.age[i] = 0;
    this.life[i] = life;
    this.alpha[i] = alpha;
    this.wash[j * 3] = fx;
    this.wash[j * 3 + 1] = fz;
    this.wash[j * 3 + 2] = length;
  }

  /** Follow the local walker's planted foot across the shallows between the crawl and dry sand. */
  wade(c: Character, avatars: Pick<AvatarCrowd, 'stridePhaseOf' | 'feetOf'>, world: Pick<StaticWorld, 'waterDepth'>,
    sea: SeaWaveUniforms & { uSeaNear: { value: number } }, dt: number, sound?: SwimContact): void {
    // Start tracking just before touchdown so a jump lands once, with both feet.
    if (c.state !== 'normal' || c.pos.y > WATER_Y + 0.4) {
      this.wader = undefined;
      return;
    }
    if (!(dt > 0)) return;
    this.wader ??= new BootContacts();
    const hit = this.wader.update(dt, avatars.stridePhaseOf(c), c.onGround, c.speed, c.vel.y);
    if (!hit || c.pos.y >= WATER_Y || !avatars.feetOf(c, this.feet)) return;
    const land = hit === 'land';
    const x = land ? c.pos.x : hit === 'left' ? this.feet.x : this.feet.z;
    const z = land ? c.pos.z : hit === 'left' ? this.feet.y : this.feet.w;
    const bottom = world.waterDepth(x, z, c.pos.y);
    if (bottom <= 0 || bottom > SWIM_DEPTH + 0.2) return;
    const swell = seaHeightAt(sea, x, z);
    const depth = bottom + swell;
    if (depth < 0.015) return;
    // Strongest at the shins. Once the boot stays submerged it pushes a quieter swell.
    const force = (land ? 1 : 0.53 + 0.4 * smoothstep(0.6, 6, c.speed))
      * (0.23 + 0.77 * smoothstep(0.015, 0.18, depth)) * (1 - 0.47 * smoothstep(0.31, 0.98, depth));
    sound?.(c.id, 'wade', x, WATER_Y + swell, z, force);
    if (sea.uSeaNear.value < 0.5) return;
    this.add(x, z, 0.42 + 0.58 * force, 0.55 + 0.37 * force, 0.56 * force);
    this.churn(x, z, Math.sin(c.heading), Math.cos(c.heading), 0.14 + 0.12 * force, 0.36, 0.54, 0.72 * force);
  }

  update(dt: number): void {
    let n = 0;
    for (let i = 0; i < this.life.length; i++) {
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
      if (i < this.max) {
        this.iWash[n * 4] = t;
        this.iWash[n * 4 + 3] = 0;
        this.iRing[n * 4 + 2] = Math.max(0.05, this.radius[i]! * grow);
        this.iRing[n * 4 + 3] = this.alpha[i]! * Math.min(1, t * 10) * (1 - t * t);
      } else {
        const j = i - this.max;
        const w = this.radius[i]! * (0.55 + 0.65 * grow);
        this.iRing[n * 4 + 2] = t;
        this.iRing[n * 4 + 3] = this.alpha[i]! * Math.min(1, t * 20) * (1 - t);
        this.iWash[n * 4] = this.wash[j * 3 + 1]! * w;
        this.iWash[n * 4 + 1] = -this.wash[j * 3]! * w;
        this.iWash[n * 4 + 2] = this.wash[j * 3 + 2]! * (0.8 + 0.25 * grow) / w;
        this.iWash[n * 4 + 3] = j + 1;
      }
      n++;
    }
    this.active = n;
    this.geo.instanceCount = n;
    (this.geo.getAttribute('iRing') as THREE.InstancedBufferAttribute).needsUpdate = true;
    if (n) (this.geo.getAttribute('iWash') as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.wader = undefined;
    this.life.fill(0);
    this.next = 0;
    this.nextWash = 0;
    this.active = 0;
    this.geo.instanceCount = 0;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** Only swimmers outside the pose pass need to estimate hand timing. */
const strokes = new Map<number, { phase: number; n: number }>();
const near: Array<{ c: SwimmerLike; d2: number }> = [];

interface SwimmerLike {
  readonly id: number;
  readonly state: string;
  readonly removed?: boolean;
  readonly pos: { x: number; z: number };
  readonly vel: { x: number; z: number };
  readonly heading: number;
}

interface SwimEffects {
  foam: FoamRings;
  swimDrops(x: number, y: number, z: number, outX: number, outZ: number): void;
}

export type SwimContact = (id: number, kind: 'hand' | 'kick' | 'scull' | 'wade', x: number, y: number, z: number, strength: number) => void;

/** Hands and feet disturb the water where they touch the swell. Sound works even on tiers without foam. */
export function swimRipples(
  characters: readonly SwimmerLike[], fx: SwimEffects, sea: SeaWaveUniforms & { uSeaNear: { value: number } },
  dt: number, cam: { x: number; z: number }, crowd?: { swimContacts(id: number): SwimContacts | undefined },
  onContact?: SwimContact,
): void {
  const visible = sea.uSeaNear.value >= 0.5;
  if ((!visible && !onContact) || !(dt > 0)) return;
  near.length = 0;
  for (const c of characters) {
    if (c.state !== 'swimming' || c.removed) continue;
    const d2 = (c.pos.x - cam.x) ** 2 + (c.pos.z - cam.z) ** 2;
    if (d2 < SWIM_RANGE * SWIM_RANGE) near.push({ c, d2 });
  }
  near.sort((a, b) => a.d2 - b.d2);
  if (near.length > SWIM_MAX) near.length = SWIM_MAX;
  for (const id of strokes.keys()) if (!near.some((s) => s.c.id === id)) strokes.delete(id);
  for (const { c, d2 } of near) {
    const sound = d2 < 22 * 22 ? onContact : undefined;
    if (!visible && !sound) continue;
    const pose = crowd?.swimContacts(c.id);
    const dx = Math.sin(c.heading);
    const dz = Math.cos(c.heading);
    if (pose) {
      strokes.delete(c.id);
      if (pose.scullSide && sound) {
        const { x, z } = pose.hand;
        sound(c.id, 'scull', x, WATER_Y + seaHeightAt(sea, x, z), z, 0.24);
      }
      if (pose.kickSide) {
        // The heel tops out just under the surface. Deeper kicks barely stir the surface.
        const { x, y, z } = pose.heel;
        const depth = WATER_Y + seaHeightAt(sea, x, z) - y;
        const strength = pose.crawl * (1 - THREE.MathUtils.smoothstep(depth, 0.12, 0.44));
        // Spread over the shin and trailing toes so successive kicks overlap.
        const inset = pose.kickSide * 0.055;
        if (strength > 0.04) {
          sound?.(c.id, 'kick', x, y + depth, z, strength);
          if (visible) fx.foam.churn(x + dx * 0.19 - dz * inset, z + dz * 0.19 + dx * inset, dx, dz, 0.28, 0.84, 1.16, strength * 0.59);
        }
      }
      if (pose.handSide) {
        const { x, y, z } = pose.hand;
        const surface = WATER_Y + seaHeightAt(sea, x, z);
        if (Math.abs(surface - y) < 0.16) {
          if (!pose.lifting) sound?.(c.id, 'hand', x, surface, z, pose.crawl);
          if (!visible) continue;
          if (pose.lifting) fx.foam.churn(x, z, dx, dz, 0.15, 0.4, 0.55, 0.36);
          else {
            fx.foam.churn(x, z, dx, dz, 0.18, 0.4, 0.88, 0.68);
            fx.swimDrops(x, surface, z, dz * pose.handSide, -dx * pose.handSide);
          }
        }
      }
      continue;
    }

    // Off camera, where a swimmer is not posed, keep a light shoulder disturbance in view.
    if (!visible) continue;
    const speed = Math.hypot(c.vel.x, c.vel.z);
    let s = strokes.get(c.id);
    if (!s) strokes.set(c.id, (s = { phase: 0, n: 0 }));
    s.phase += dt / strokePeriod(speed);
    if (s.phase < 1) continue;
    s.phase %= 1;
    const side = ++s.n % 2 === 0 ? 1 : -1;
    if (speed > 0.3) {
      const x = c.pos.x + dx * 1.06 + dz * 0.24 * side;
      const z = c.pos.z + dz * 1.06 - dx * 0.24 * side;
      fx.foam.churn(x, z, dx, dz, 0.27, 0.43, 1.1, 0.54);
      fx.swimDrops(x, WATER_Y + seaHeightAt(sea, x, z), z, dz * side, -dx * side);
    } else {
      fx.foam.churn(c.pos.x + dz * 0.4 * side, c.pos.z - dx * 0.4 * side, dx, dz, 0.17, 0.28, 0.7, 0.14);
    }
  }
}
