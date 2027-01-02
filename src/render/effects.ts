// Particles (instanced billboards), bullet tracers, skid marks, flash lights and rockets in flight.

import * as THREE from 'three';
import { clamp } from '../core/math';
import { Rng } from '../core/rng';
import { boardsFromWater } from '../sim/entry';
import type { Character, Projectile, Vehicle } from '../sim/entities';
import type { SimEvents } from '../sim/events';
import { flashSizeOf, WEAPONS, type WeaponId } from '../sim/specs';
import { WATER_Y } from '../world/constants';
import type { Prop } from '../world/layout';
import { registerDebug } from '../debug';
import type { AvatarCrowd } from './avatars';
import { BoatWakes } from './boatWakes';
import { FoamRings } from './foamRings';
import { ARMS, LEGS, PELVIS } from './people/rig';
import { seaHeightAt, type SeaWaveUniforms } from './sea';
import { burntMaterial } from './fx/burnt';
import { PANEL } from './carPanels';
import { FX_BUDGETS, FX_POOL_SIZES, type FxBudget, type FxTier } from './fx/budget';
import { Debris, type DebrisShape, type DebrisWorld } from './fx/debris';
import { Banknotes } from './fx/banknotes';
import { Fireworks } from './fx/fireworks';
import { FIREBALL_LIFE, FIREBALL_SCALE, fireballLobes, lobeAt, type FireballLobe, type LobeState } from './fx/fireball';
import { hash01 } from './fx/noise';
import { mixedPaint } from './paintColors';
import { dustAt, PuffKind, PuffLayer } from './fx/puffs';
import { ScorchDecals, type ScorchGround } from './fx/scorch';
import { Casings } from './fx/casings';
import { FLASH_STYLE, Flashes, type FlashStyle } from './fx/flash';
import { ejectDelay } from './fx/gunMotion';
import { EJECT_PORT } from './fx/gunParts';
import { Marks, marks } from './fx/marks';
import { uploadItem, uploadLive } from './fx/upload';
import { surfaceAt, type Surface, type SurfaceWorld } from './fx/surfaces';

/** Muzzle flash size (m, across the star) per weapon: WeaponSpec.flashSize, DEFAULT_FLASH_SIZE for a weapon without. */
export const flashSize = flashSizeOf;
/** The current weapons' flash sizes, by weapon (read from the specs when this module loads); flashSize also answers weapons added later. */
export const FLASH_SIZE: { readonly [K in WeaponId]: number } = Object.fromEntries(
  Object.values(WEAPONS).map((w) => [w.id, flashSizeOf(w.id)]),
) as { readonly [K in WeaponId]: number };
/** The muzzle light's intensity per metre of flash, and its cap (a shotgun used to white the screen out). */
const FLASH_LIGHT = 55;
const FLASH_LIGHT_MAX = 30;
/** How long a muzzle flash (its sprites and its light) lasts (s). */
const FLASH_LIFE = 0.05;
/**
 * The muzzle light shines from this far ahead of the barrel tip along the shot, out in the flash's plume:
 * at the tip itself it sat a hand's breadth from the shooter's face.
 */
const FLASH_LIGHT_AHEAD = 0.6;
/** ...but stays this far short of the first thing the shot hits (Effects.shotLanded), so a wall in front of the gun is lit. */
const FLASH_LIGHT_CLEAR = 0.15;
/**
 * Most light the flash may throw on the shooter's own head (irradiance; the noon sun gives 3.3).
 * The light is dimmed to keep under it, so a short gun held close to the face does not burn the head out to white.
 */
const FLASH_HEAD_LIGHT = 6;
/**
 * A shot farther than this from the camera (m) is drawn cheaper: its flash, its tracer and its impacts, no cases and no
 * smoke, and the light only when no nearer flash holds it.
 */
export const GUNFIRE_NEAR = 30;
/** How hot a shot leaves a gun (fx gun smoke: it smokes while the heat is over GUN_SMOKE_HEAT, cooling over GUN_COOL s). */
const GUN_HEAT: Readonly<Partial<Record<WeaponId, number>>> = { pistol: 0.22, smg: 0.12, rifle: 0.14, shotgun: 0.6, sniper: 0.5, rocket: 1 };
const GUN_SMOKE_HEAT = 0.3;
const GUN_COOL = 1.4;
/** Wisps a second off a gun at a heat of 1. */
const GUN_SMOKE_RATE = 16;
/** A spent case per gun: how far across (times the pistol's 11 mm), how much longer, and whether a shotgun hull. */
const CASE_OF: Readonly<Partial<Record<WeaponId, { scale: number; stretch: number; hull: boolean }>>> = {
  pistol: { scale: 0.9, stretch: 0.85, hull: false },
  smg: { scale: 0.9, stretch: 0.85, hull: false },
  rifle: { scale: 0.85, stretch: 1.8, hull: false },
  sniper: { scale: 1.1, stretch: 2.6, hull: false },
  shotgun: { scale: 1, stretch: 1, hull: true },
};

/** Which way a shot went, who fired it and with what, for its flash, light and cases (a 'weaponFired' event fits). */
export interface FlashAim {
  dx: number;
  dy: number;
  dz: number;
  shooter: Character | null;
  weapon?: WeaponId;
}

/** Where a shooter's head is, near enough for lighting: over his feet when standing, over his seat when riding. */
function headOf(c: Character): { x: number; y: number; z: number } {
  return { x: c.pos.x, y: c.pos.y + c.height * (c.vehicle ? 0.55 : 0.9), z: c.pos.z };
}

/**
 * Tracer streak: its head flies at TRACER_SPEED (m/s), the tail TRACER_STREAK (m) behind.
 * On the frame it is fired the streak reaches TRACER_REACH of the way to the hit (TRACER_REACH_MAX m at most):
 * a shot seen from behind the shooter runs almost straight away from the view, and only a streak over most of its
 * path shows on screen (from the hip camera a 3 m one is a few pixels). That long streak stays up for TRACER_HOLD
 * (s, about two frames) before its tail leaves the muzzle; its head waits there until the tail has caught up to the
 * usual streak, which flies on.
 * Ribbons are TRACER_WIDTH (m) wide, but never under TRACER_MIN_PX pixels.
 */
const TRACER_SPEED = 300;
const TRACER_STREAK = 3;
const TRACER_HOLD = 0.03;
const TRACER_REACH = 0.8;
const TRACER_REACH_MAX = 20;
const TRACER_WIDTH = 0.03;
const TRACER_MIN_PX = 1.5;
/** HDR orange, far above the bloom threshold. */
const TRACER_COLOR = new THREE.Color(6, 3, 1);
/**
 * Grinding sparks: streaks this many times longer than wide along their flight, born at full strength this many times
 * brighter than white-hot (past the renderer's 2.6 bloom threshold, so they glow) before they cool to a bright orange.
 */
const SPARK_STRETCH = 6;
const SPARK_GLOW = 3.5;
const STAR_STYLE: EmitStyle = { align: true, glow: 2.6, glowEnd: 1.2, instant: true };
const STAR_BY_DAY: EmitStyle = { align: true, instant: true };
const FLARE_STYLE: EmitStyle = { glow: 2.6, glowEnd: 1.2, instant: true };
const SPARK_STYLE: EmitStyle = { align: true, glow: SPARK_GLOW, glowEnd: 1.5, instant: true };

/**
 * A vehicle wading (its wheels on the sand under WADE_MIN to WADE_MAX m of the sea; deeper, the sim floods it) throws
 * spray off each wheel and leaves a wake (Effects.wade): at most these many particles a second (per wheel, per side of
 * the wake), reached at WADE_FULL_SPEED m/s and WADE_MAX deep. Nothing below WADE_MIN_SPEED.
 */
export const WADE_MIN = 0.1;
const WADE_MAX = 0.8;
const WADE_SPRAY_RATE = 60;
const WADE_WAKE_RATE = 16;
const WADE_MIN_SPEED = 1.5;
const WADE_FULL_SPEED = 14;
/** Tyre spray on a wet road (Effects.tyreSpray): from this speed (m/s), full at TYRE_SPRAY_FULL, particles a second per wheel. */
export const TYRE_SPRAY_SPEED = 8;
const TYRE_SPRAY_FULL = 28;
const TYRE_SPRAY_RATE = 60;

/**
 * A boat under way (Effects.boatWake) leaves foam behind its stern and throws spray off its bow: from BOAT_WAKE_MIN m/s,
 * full at BOAT_WAKE_FULL; particles a second per emitter at full strength.
 */
export const BOAT_WAKE_MIN = 1.5;
const BOAT_WAKE_FULL = 18;
const BOAT_FOAM_RATE = 34;
const BOAT_SPRAY_RATE = 40;
const BOAT_TAIL_RATE = 30;

/** How strong a boat's wake is at `speed` m/s, 0 (none: at rest or drifting) to 1. */
export function boatWakeLevel(speed: number): number {
  return clamp((speed - BOAT_WAKE_MIN) / (BOAT_WAKE_FULL - BOAT_WAKE_MIN), 0, 1);
}

/** How big a splash is: a bullet, a person falling in, a car or a crash, a blast on the water. */
export type SplashSize = 'small' | 'body' | 'big' | 'plume';
/** Per size: scale of the droplet crown, droplets, mist puffs, and the foam ring's final radius (m) and life (s). */
const SPLASH: Readonly<Record<SplashSize, { k: number; drops: number; mist: number; ring: number; ringLife: number }>> = {
  small: { k: 0.5, drops: 10, mist: 2, ring: 1.5, ringLife: 1.5 },
  body: { k: 0.8, drops: 18, mist: 4, ring: 2.4, ringLife: 1.8 },
  big: { k: 1.2, drops: 34, mist: 8, ring: 4, ringLife: 2.4 },
  plume: { k: 1.8, drops: 44, mist: 14, ring: 7, ringLife: 3.2 },
};
const DROPLET_STYLE: EmitStyle = { align: true };
const LEAF_STYLE: EmitStyle = { leaf: true, instant: true };
const CHIP_STYLE: EmitStyle = { chip: true, instant: true };

const PARTICLE_VS = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iColor;
attribute vec3 iSizeRot;
#ifdef ALIGN
attribute vec4 iVel;
#ifdef LIT
varying float vLeaf;
#endif
#endif
varying vec2 vUv;
varying vec4 vColor;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vColor = iColor;
  vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
  // iSizeRot: size (the long side), rotation, and how many times longer than wide the sprite is.
  float rot = iSizeRot.y;
  float width = iSizeRot.x / iSizeRot.z;
  float len = iSizeRot.x;
  #ifdef ALIGN
  #ifdef LIT
  vLeaf = step(1.5, iVel.w) + step(2.5, iVel.w);
  if (vLeaf > 0.5) {
    // A tumbling leaf or chip flashes brighter and thinner as it twists edge-on.
    float face = abs(cos(rot * 1.65));
    width *= 0.17 + 0.83 * face;
    vColor.rgb *= 1.26 - 0.62 * face;
  } else
  #endif
  if (iVel.w > 0.5) {
    // A streak along its motion on screen: d/dt of xy / -z for a point at mvPosition moving with v (view space).
    vec3 v = (modelViewMatrix * vec4(iVel.xyz, 0.0)).xyz;
    vec2 sv = v.xy * -mvPosition.z + mvPosition.xy * v.z;
    float sl = length(sv);
    if (sl > 1e-6) rot = atan(sv.y, sv.x);
    // Flying straight at or away from the camera it shortens, to a third of its length end on.
    len *= mix(0.35, 1.0, clamp(sl / max(length(v) * -mvPosition.z, 1e-6), 0.0, 1.0));
    // Sparks thrown back past the camera fade out rather than flare up across the view.
    vColor.a *= smoothstep(1.5, 4.0, -mvPosition.z);
  }
  #endif
  float c = cos(rot);
  float s = sin(rot);
  vec2 q = vec2(position.x * len, position.y * width);
  mvPosition.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const PARTICLE_FS = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
uniform float uSoft;
#if defined(ALIGN) && defined(LIT)
varying float vLeaf;
#endif
#ifdef LIT
uniform vec3 uLight;
#endif
#include <fog_pars_fragment>
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = smoothstep(1.0, uSoft, d);
  #if defined(ALIGN) && defined(LIT)
  if (vLeaf > 0.5) {
    vec2 p = vUv * 2.0 - 1.0;
    float rib = p.y + 0.16 * (1.0 - p.x * p.x);
    a = 1.0 - smoothstep(0.72, 1.0, p.x * p.x + 1.23 * abs(rib));
    // A chip or a crumb of glass: a hard-edged lopsided splinter.
    if (vLeaf > 1.5) a = 1.0 - smoothstep(0.72, 0.84, max(max(p.x * 0.9 + p.y * 0.55, -p.y * 1.25 + p.x * 0.2), -p.x * 1.05 + p.y * 0.35));
  }
  #endif
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  #ifdef LIT
  // Smoke, spray and dust scatter the scene's light (Effects.setLight): dim at night, tinted at dusk.
  gl_FragColor.rgb *= uLight;
  #endif
  if (gl_FragColor.a < 0.004) discard;
  // No-ops when three draws into its HDR target (its output pass tone-maps); else this is the output.
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** Optional looks of a particle (ParticleLayer.emit). */
interface EmitStyle {
  /** Tapered and turning edge-on in free fall. */
  leaf?: boolean;
  /** A hard-edged splinter tumbling as a leaf does. */
  chip?: boolean;
  /** Streak along the way it moves on screen (on a layer made `aligned`); emit's `stretch` sets its length:width. */
  align?: boolean;
  /** Scale the starting and the final colour, which may so go past 1 (HDR, to bloom). */
  glow?: number;
  glowEnd?: number;
  /** At full strength from its first frame, without the fade-in over the first eighth of its life. */
  instant?: boolean;
}

class ParticleLayer {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly iPos: Float32Array;
  private readonly iColor: Float32Array;
  private readonly iSizeRot: Float32Array;
  /** Velocity and sprite style (1 = streak, 2 = leaf, 3 = chip) on an aligned layer. */
  private readonly iVel: Float32Array | null;
  // Simulation state.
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
  private readonly c0: Float32Array;
  private readonly c1: Float32Array;
  private readonly a0: Float32Array;
  private readonly grav: Float32Array;
  private readonly drag: Float32Array;
  private readonly rot: Float32Array;
  private readonly spin: Float32Array;
  private readonly stretch: Float32Array;
  private readonly align: Uint8Array;
  private readonly instant: Uint8Array;
  /** Emitted since the last update: not aged before it is first drawn. */
  private readonly fresh: Uint8Array;
  private next = 0;
  active = 0;
  /** How many may be alive (a tier's cap, at most `max`). */
  private cap: number;

  /** The scene light the particles scatter (a `lit` layer's uniform), or null for a self-lit layer. */
  readonly light: THREE.Color | null;

  /**
   * `aligned` lets particles streak along their motion on screen (emit's `align`). A `lit` layer
   * multiplies its colours by the scene's light level (setLight); the others glow by themselves.
   */
  constructor(readonly max: number, additive: boolean, aligned = false, lit = false) {
    const base = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = base.index;
    this.geo.setAttribute('position', base.getAttribute('position'));
    this.geo.setAttribute('uv', base.getAttribute('uv'));
    this.iPos = new Float32Array(max * 3);
    this.iColor = new Float32Array(max * 4);
    this.iSizeRot = new Float32Array(max * 3);
    this.iVel = aligned ? new Float32Array(max * 4) : null;
    this.geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(this.iPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('iColor', new THREE.InstancedBufferAttribute(this.iColor, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('iSizeRot', new THREE.InstancedBufferAttribute(this.iSizeRot, 3).setUsage(THREE.DynamicDrawUsage));
    if (this.iVel) this.geo.setAttribute('iVel', new THREE.InstancedBufferAttribute(this.iVel, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.instanceCount = 0;
    const defines: Record<string, string> = {};
    if (aligned) defines.ALIGN = '';
    if (lit) defines.LIT = '';
    const mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VS,
      fragmentShader: PARTICLE_FS,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uSoft: { value: additive ? 0.0 : 0.25 } }, lit ? { uLight: { value: new THREE.Color(1, 1, 1) } } : {}]),
      defines,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: true,
    });
    this.light = lit ? (mat.uniforms.uLight!.value as THREE.Color) : null;
    this.cap = max;
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 5 : 4;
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
    this.c0 = new Float32Array(max * 3);
    this.c1 = new Float32Array(max * 3);
    this.a0 = f();
    this.grav = f();
    this.drag = f();
    this.rot = f();
    this.spin = f();
    this.stretch = f();
    this.align = new Uint8Array(max);
    this.instant = new Uint8Array(max);
    this.fresh = new Uint8Array(max);
  }

  /** `stretch` > 1 draws an elongated sprite (length:width), turned by `rot` on screen (or see `style.align`). */
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size0: number, size1: number, color0: number, color1: number, alpha: number, gravity = 0, drag = 0, spin = 0, stretch = 1, rot = Math.random() * 6.28, style?: EmitStyle): number {
    const glow0 = style?.glow ?? 1;
    const glow1 = style?.glowEnd ?? 1;
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.s0[i] = size0;
    this.s1[i] = size1;
    this.c0[i * 3] = (((color0 >> 16) & 255) / 255) * glow0;
    this.c0[i * 3 + 1] = (((color0 >> 8) & 255) / 255) * glow0;
    this.c0[i * 3 + 2] = ((color0 & 255) / 255) * glow0;
    this.c1[i * 3] = (((color1 >> 16) & 255) / 255) * glow1;
    this.c1[i * 3 + 1] = (((color1 >> 8) & 255) / 255) * glow1;
    this.c1[i * 3 + 2] = ((color1 & 255) / 255) * glow1;
    this.a0[i] = alpha;
    this.grav[i] = gravity;
    this.drag[i] = drag;
    this.rot[i] = rot;
    this.spin[i] = spin;
    this.stretch[i] = Math.max(1, stretch);
    this.align[i] = style?.chip ? 3 : style?.leaf ? 2 : style?.align && this.iVel ? 1 : 0;
    this.instant[i] = style?.instant ? 1 : 0;
    this.fresh[i] = 1;
    return i;
  }

  /** Moves live particle i by (dx, dy, dz) (a muzzle flash riding its kicking gun). */
  shift(i: number, dx: number, dy: number, dz: number): void {
    if (!(this.life[i]! > 0)) return;
    this.px[i] = this.px[i]! + dx;
    this.py[i] = this.py[i]! + dy;
    this.pz[i] = this.pz[i]! + dz;
  }

  update(dt: number, intensity: number): void {
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i]! <= 0) continue;
      // Drawn at least once whatever the frame time.
      // On the frame it was emitted a particle ages at most through its fade-in (an eighth of its life),
      // which leaves even a 0.05 s flash visible at 10 fps.
      let step = dt;
      if (this.fresh[i] && dt > 0) {
        this.fresh[i] = 0;
        step = Math.min(dt, this.maxLife[i]! * 0.125);
      }
      this.life[i] = this.life[i]! - step;
      if (this.life[i]! <= 0) continue;
      const k = Math.exp(-this.drag[i]! * step);
      this.vx[i] = this.vx[i]! * k;
      this.vy[i] = this.vy[i]! * k - this.grav[i]! * step;
      this.vz[i] = this.vz[i]! * k;
      this.px[i] = this.px[i]! + this.vx[i]! * step;
      this.py[i] = this.py[i]! + this.vy[i]! * step;
      this.pz[i] = this.pz[i]! + this.vz[i]! * step;
      this.rot[i] = this.rot[i]! + this.spin[i]! * step;
      const t = 1 - this.life[i]! / this.maxLife[i]!;
      this.iPos[n * 3] = this.px[i]!;
      this.iPos[n * 3 + 1] = this.py[i]!;
      this.iPos[n * 3 + 2] = this.pz[i]!;
      this.iColor[n * 4] = (this.c0[i * 3]! + (this.c1[i * 3]! - this.c0[i * 3]!) * t) * intensity;
      this.iColor[n * 4 + 1] = (this.c0[i * 3 + 1]! + (this.c1[i * 3 + 1]! - this.c0[i * 3 + 1]!) * t) * intensity;
      this.iColor[n * 4 + 2] = (this.c0[i * 3 + 2]! + (this.c1[i * 3 + 2]! - this.c0[i * 3 + 2]!) * t) * intensity;
      // Fade in quickly, out smoothly.
      this.iColor[n * 4 + 3] = this.a0[i]! * (this.instant[i] ? 1 : Math.min(1, t * 8)) * (1 - t * t);
      this.iSizeRot[n * 3] = this.s0[i]! + (this.s1[i]! - this.s0[i]!) * t;
      this.iSizeRot[n * 3 + 1] = this.rot[i]!;
      this.iSizeRot[n * 3 + 2] = this.stretch[i]!;
      const vel = this.iVel;
      if (vel) {
        vel[n * 4] = this.vx[i]!;
        vel[n * 4 + 1] = this.vy[i]!;
        vel[n * 4 + 2] = this.vz[i]!;
        vel[n * 4 + 3] = this.align[i]!;
      }
      n++;
    }
    this.active = n;
    this.geo.instanceCount = n;
    // The live part only; nothing from an idle layer.
    uploadLive(this.geo.getAttribute('iPos') as THREE.InstancedBufferAttribute, n);
    uploadLive(this.geo.getAttribute('iColor') as THREE.InstancedBufferAttribute, n);
    uploadLive(this.geo.getAttribute('iSizeRot') as THREE.InstancedBufferAttribute, n);
    if (this.iVel) uploadLive(this.geo.getAttribute('iVel') as THREE.InstancedBufferAttribute, n);
  }

  /** The tier's cap; particles past a lowered cap go at once. */
  setCap(cap: number): void {
    this.cap = Math.max(1, Math.min(this.max, cap));
    for (let i = this.cap; i < this.max; i++) this.life[i] = 0;
    if (this.next >= this.cap) this.next = 0;
  }

  get capacity(): number {
    return this.cap;
  }

  /** Drops every particle (a new session). */
  clear(): void {
    this.life.fill(0);
    this.fresh.fill(0);
    this.next = 0;
    this.active = 0;
    this.geo.instanceCount = 0;
  }
}

/** Tyre marks lie this long (s), fading over the last part of it. */
const SKID_LIFE = 120;
const SKID_VS = /* glsl */ `
attribute float aBirth;
attribute vec2 aMark;
uniform float uNow;
varying float vA;
varying vec2 vMark;
#include <fog_pars_vertex>
void main() {
  vMark = aMark;
  vA = clamp((${SKID_LIFE.toFixed(1)} - (uNow - aBirth)) / 40.0, 0.0, 1.0) * abs(aMark.y);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const SKID_FS = /* glsl */ `
varying float vA;
varying vec2 vMark;
uniform vec3 uLight;
#include <fog_pars_fragment>
void main() {
  // Rubber on the road takes the scene's light like the road does: not lighter than the asphalt at night.
  // (Two darker bands where the shoulders press, soft at the edges; on earth a rut in its own colour.)
  float x = abs(vMark.x);
  float bands = (0.6 + 0.4 * smoothstep(0.25, 0.6, x)) * (1.0 - smoothstep(0.78, 1.0, x));
  gl_FragColor = vec4((vMark.y < 0.0 ? vec3(0.085, 0.06, 0.04) : vec3(0.04)) * uLight, vA * bands);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

class SkidMarks {
  readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array;
  private readonly birth: Float32Array;
  /** Across the mark (-1..1), and how dark it is (below 0 on bare earth). */
  private readonly mark: Float32Array;
  private next = 0;
  private count = 0;
  private newest = -Infinity;
  private readonly mat: THREE.ShaderMaterial;
  private readonly last = new Map<string, { x: number; y: number; z: number; t: number }>();

  constructor(private readonly max: number) {
    this.pos = new Float32Array(max * 4 * 3);
    this.birth = new Float32Array(max * 4).fill(-1e6);
    this.mark = new Float32Array(max * 8);
    const idx = new Uint32Array(max * 6);
    for (let i = 0; i < max; i++) {
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aBirth', new THREE.BufferAttribute(this.birth, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aMark', new THREE.BufferAttribute(this.mark, 2).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: SKID_VS,
      fragmentShader: SKID_FS,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uNow: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) } }]),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      fog: true,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Adds a segment for wheel `key` if it moved enough since its previous point; `dark` 0..1: how hard it slides, on bare `earth` or paving. */
  add(key: string, x: number, y: number, z: number, now: number, dark = 0.55, earth = false): void {
    const prev = this.last.get(key);
    if (!prev || now - prev.t > 0.25 || Math.hypot(x - prev.x, z - prev.z) > 4) {
      this.last.set(key, { x, y, z, t: now });
      return;
    }
    const dx = x - prev.x;
    const dz = z - prev.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.35) return;
    const w = 0.13;
    const nx = (-dz / l) * w;
    const nz = (dx / l) * w;
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.count = Math.min(this.max, this.count + 1);
    this.newest = now;
    const yy = y + 0.025;
    this.pos.set([prev.x + nx, prev.y + 0.025, prev.z + nz, prev.x - nx, prev.y + 0.025, prev.z - nz, x - nx, yy, z - nz, x + nx, yy, z + nz], i * 12);
    this.birth.fill(now, i * 4, i * 4 + 4);
    const k = earth ? -dark : dark;
    this.mark.set([-1, k, 1, k, 1, k, -1, k], i * 8);
    const g = this.mesh.geometry;
    g.setDrawRange(0, this.count * 6);
    this.mesh.visible = true;
    // The one segment written.
    uploadItem(g.getAttribute('position') as THREE.BufferAttribute, i * 4);
    uploadItem(g.getAttribute('position') as THREE.BufferAttribute, i * 4 + 1);
    uploadItem(g.getAttribute('position') as THREE.BufferAttribute, i * 4 + 2);
    uploadItem(g.getAttribute('position') as THREE.BufferAttribute, i * 4 + 3);
    const birth = g.getAttribute('aBirth') as THREE.BufferAttribute;
    birth.addUpdateRange(i * 4, 4);
    birth.needsUpdate = true;
    const mark = g.getAttribute('aMark') as THREE.BufferAttribute;
    mark.addUpdateRange(i * 8, 8);
    mark.needsUpdate = true;
    this.last.set(key, { x, y, z, t: now });
  }

  break(key: string): void {
    this.last.delete(key);
  }

  update(now: number): void {
    this.mat.uniforms.uNow!.value = now;
    if (now - this.newest >= SKID_LIFE) {
      this.mesh.visible = false;
      this.mesh.geometry.setDrawRange(0, 0);
      this.count = 0;
      this.next = 0;
    }
  }

  /** The scene light the marks are seen in (Effects.setLight). */
  get light(): THREE.Color {
    return this.mat.uniforms.uLight!.value as THREE.Color;
  }

  /** Wipes every mark and forgets every wheel's last point (a new session). */
  clear(): void {
    this.birth.fill(-1e6);
    (this.mesh.geometry.getAttribute('aBirth') as THREE.BufferAttribute).needsUpdate = true;
    this.last.clear();
    this.next = 0;
    this.count = 0;
    this.newest = -Infinity;
    this.mesh.geometry.setDrawRange(0, 0);
    this.mesh.visible = false;
  }
}

const TRACER_VS = /* glsl */ `
uniform float uHalfWidth;
uniform float uMinPx;
uniform float uViewH;
attribute vec3 iFrom;
attribute vec3 iTo;
varying float vAlong;
varying float vAcross;
#include <fog_pars_vertex>
void main() {
  // position.x: 0 at the tail, 1 at the head; position.y: -1 / +1 for the two edges of the ribbon.
  vec4 a = modelViewMatrix * vec4(iFrom, 1.0);
  vec4 b = modelViewMatrix * vec4(iTo, 1.0);
  vec4 mvPosition = mix(a, b, position.x);
  // Face the camera: widen across both the streak and the line of sight.
  vec3 side = cross(b.xyz - a.xyz, mvPosition.xyz);
  float sl = length(side);
  side = sl > 1e-9 ? side / sl : vec3(1.0, 0.0, 0.0);
  // One pixel at this depth (projectionMatrix[1][1] is 1 / tan(fov / 2)): far streaks keep a minimum width.
  float px = 2.0 * max(-mvPosition.z, 0.01) / (projectionMatrix[1][1] * uViewH);
  mvPosition.xyz += side * position.y * max(uHalfWidth, uMinPx * 0.5 * px);
  vAlong = position.x;
  vAcross = position.y;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const TRACER_FS = /* glsl */ `
uniform vec3 uColor;
varying float vAlong;
varying float vAcross;
#include <fog_pars_fragment>
void main() {
  // Brightest at the head, fading to the tail and to the edges.
  float a = (0.15 + 0.85 * vAlong * vAlong) * (1.0 - vAcross * vAcross);
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      a *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Bullet tracers: camera-facing ribbons (one instanced draw).
 * Each streak's tail leaves the muzzle at TRACER_SPEED once the tracer is TRACER_HOLD old. On the frame it is fired the
 * head is already most of the way to the hit (TRACER_REACH); it stays there until it is TRACER_STREAK ahead of the tail,
 * and then keeps that lead. The tracer ends when the tail reaches the hit.
 * A tracer is drawn from the muzzle on the frame it was fired, however long that frame was.
 */
class Tracers {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly iFrom: Float32Array;
  private readonly iTo: Float32Array;
  private readonly from: Float32Array;
  private readonly dir: Float32Array;
  private readonly len: Float32Array;
  private readonly age: Float32Array;
  /** 0 = free, 1 = flying, 2 = fired since the last update (not aged yet). */
  private readonly state: Uint8Array;
  private readonly size = new THREE.Vector2();
  private next = 0;
  active = 0;

  constructor(private readonly max: number) {
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3));
    this.geo.setIndex([0, 2, 1, 1, 2, 3]);
    this.iFrom = new Float32Array(max * 3);
    this.iTo = new Float32Array(max * 3);
    this.geo.setAttribute('iFrom', new THREE.InstancedBufferAttribute(this.iFrom, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('iTo', new THREE.InstancedBufferAttribute(this.iTo, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: TRACER_VS,
      fragmentShader: TRACER_FS,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        { uColor: { value: TRACER_COLOR.clone() }, uHalfWidth: { value: TRACER_WIDTH / 2 }, uMinPx: { value: TRACER_MIN_PX }, uViewH: { value: 720 } },
      ]),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: true,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    // The minimum width is in pixels of whatever the frame is drawn at.
    this.mesh.onBeforeRender = (renderer) => {
      this.mat.uniforms.uViewH!.value = Math.max(1, renderer.getDrawingBufferSize(this.size).y);
    };
    this.from = new Float32Array(max * 3);
    this.dir = new Float32Array(max * 3);
    this.len = new Float32Array(max);
    this.age = new Float32Array(max);
    this.state = new Uint8Array(max);
  }

  add(fx: number, fy: number, fz: number, tx: number, ty: number, tz: number): void {
    const dx = tx - fx;
    const dy = ty - fy;
    const dz = tz - fz;
    const l = Math.hypot(dx, dy, dz);
    if (l <= 1e-3) return;
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.from.set([fx, fy, fz], i * 3);
    this.dir.set([dx / l, dy / l, dz / l], i * 3);
    this.len[i] = l;
    this.age[i] = 0;
    this.state[i] = 2;
  }

  /** Moves the start of the tracers leaving (x, y, z) that are still held at the muzzle by (dx, dy, dz). */
  shiftHeld(x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
    for (let i = 0; i < this.max; i++) {
      if (this.state[i] === 0 || this.age[i]! > TRACER_HOLD) continue;
      const o = i * 3;
      if (Math.abs(this.from[o]! - x) + Math.abs(this.from[o + 1]! - y) + Math.abs(this.from[o + 2]! - z) > 1e-4) continue;
      this.from[o] = this.from[o]! + dx;
      this.from[o + 1] = this.from[o + 1]! + dy;
      this.from[o + 2] = this.from[o + 2]! + dz;
    }
  }

  update(dt: number): void {
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      const st = this.state[i]!;
      if (st === 0) continue;
      if (st === 2) this.state[i] = 1;
      else this.age[i] = this.age[i]! + dt;
      const l = this.len[i]!;
      const tail = TRACER_SPEED * Math.max(0, this.age[i]! - TRACER_HOLD);
      if (tail >= l) {
        this.state[i] = 0;
        continue;
      }
      const head = Math.min(l, Math.max(tail + TRACER_STREAK, Math.min(TRACER_REACH_MAX, l * TRACER_REACH)));
      for (let k = 0; k < 3; k++) {
        const f = this.from[i * 3 + k]!;
        const d = this.dir[i * 3 + k]!;
        this.iFrom[n * 3 + k] = f + d * tail;
        this.iTo[n * 3 + k] = f + d * head;
      }
      n++;
    }
    this.active = n;
    this.geo.instanceCount = n;
    uploadLive(this.geo.getAttribute('iFrom') as THREE.InstancedBufferAttribute, n);
    uploadLive(this.geo.getAttribute('iTo') as THREE.InstancedBufferAttribute, n);
  }

  clear(): void {
    this.state.fill(0);
    this.active = 0;
    this.geo.instanceCount = 0;
  }
}

/** Body parts a hard crash knocks off, and the debris shape each is drawn with. */
const PART_SHAPES = { bumper: 'bumper', hood: 'panel', mirror: 'mirror', trim: 'chunk' } as const;
export type PartKind = keyof typeof PART_SHAPES;
/** Crash parts lie where they fell this long (the oldest make room for new ones), then shrink away over PART_FADE. */
const PART_LIFE = 60;
/** The broken plastic of a car's trim. */
const TRIM_COLOR = 0x17181a;
const PART_FADE = 1;
/** Explosion debris. */
const DEBRIS_LIFE = 45;
const DEBRIS_FADE = 1.5;
const BURNT_COLOR = 0x1d1b19;
/** Drift of smoke plumes (m/s): a light sea breeze. */
const WIND_X = 0.55;
const WIND_Z = 0.25;
/** Scorch radius per metre of blast radius, and the least a blast near the ground leaves. */
const SCORCH_PER_RADIUS = 0.5;

interface Fireball {
  x: number;
  y: number;
  z: number;
  ground: number;
  R: number;
  age: number;
  fresh: boolean;
  lobes: FireballLobe[];
}

/** The world the effects land in: ground height, water, walls (StaticWorld). */
export type EffectsWorld = DebrisWorld & ScorchGround & SurfaceWorld;

// Rocket parts, shared by every rocket view. The body points along local +Z.
const rocketBodyGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.62, 8).rotateX(Math.PI / 2);
const rocketNoseGeo = new THREE.ConeGeometry(0.075, 0.2, 8).rotateX(Math.PI / 2).translate(0, 0, 0.41);
const rocketFinGeo = new THREE.BoxGeometry(0.3, 0.02, 0.14).translate(0, 0, -0.24);
const rocketFlameGeo = new THREE.SphereGeometry(0.1, 8, 6).scale(1, 1, 2.2).translate(0, 0, -0.5);
const rocketBodyMat = new THREE.MeshStandardMaterial({ color: 0x3d4a2f, roughness: 0.5, metalness: 0.5 });
// Far above the bloom threshold so the exhaust glows.
const rocketFlameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.6, 1.4) });
const ROCKET_FWD = new THREE.Vector3(0, 0, 1);
/** Distance between trail puffs, so the trail is continuous at any frame rate. */
const ROCKET_PUFF = 0.6;

/**
 * How a round's impact looks on each surface: sparks, chips (how many, how big, their colours, and how many times longer
 * than wide: a splinter, a shard), dust puffs (how many, their colour and size), and whether metal rings.
 */
const IMPACT: Readonly<Record<Surface, { sparks: number; chips: number; chip: number; chipColor: number; chipColor2: number; stretch: number; dust: number; dustColor: number; dustSize: number; ring: boolean }>> = {
  brick: { sparks: 1, chips: 7, chip: 0.04, chipColor: 0x9c5a40, chipColor2: 0x6e3c2a, stretch: 1, dust: 2, dustColor: 0xa77a62, dustSize: 0.55, ring: false },
  concrete: { sparks: 2, chips: 6, chip: 0.035, chipColor: 0xa9a59c, chipColor2: 0x77736c, stretch: 1, dust: 2, dustColor: 0xb4b0a6, dustSize: 0.5, ring: false },
  plaster: { sparks: 1, chips: 6, chip: 0.04, chipColor: 0xe6dfd0, chipColor2: 0xb8b0a0, stretch: 1, dust: 2, dustColor: 0xddd6c8, dustSize: 0.55, ring: false },
  glass: { sparks: 0, chips: 0, chip: 0, chipColor: 0, chipColor2: 0, stretch: 1, dust: 0, dustColor: 0, dustSize: 0, ring: false },
  metal: { sparks: 8, chips: 0, chip: 0, chipColor: 0, chipColor2: 0, stretch: 1, dust: 0, dustColor: 0, dustSize: 0, ring: true },
  wood: { sparks: 0, chips: 7, chip: 0.06, chipColor: 0xc9a06a, chipColor2: 0x8a6a42, stretch: 4, dust: 1, dustColor: 0xa48868, dustSize: 0.4, ring: false },
  asphalt: { sparks: 2, chips: 5, chip: 0.03, chipColor: 0x3c3b39, chipColor2: 0x262524, stretch: 1, dust: 1, dustColor: 0x8a857c, dustSize: 0.5, ring: false },
  dirt: { sparks: 0, chips: 7, chip: 0.04, chipColor: 0x6a5238, chipColor2: 0x4a3826, stretch: 1, dust: 2, dustColor: 0x8c7556, dustSize: 0.75, ring: false },
  leaves: { sparks: 0, chips: 8, chip: 0.05, chipColor: 0x4f7a32, chipColor2: 0x3a5a24, stretch: 1.5, dust: 0, dustColor: 0, dustSize: 0, ring: false },
};

interface RocketView {
  group: THREE.Group;
  /** Tail position at the last frame, and distance travelled since the last puff. */
  x: number;
  y: number;
  z: number;
  carry: number;
}

export class Effects {
  readonly group = new THREE.Group();
  private readonly glow = new ParticleLayer(2500, true, true);
  private readonly smoke = new ParticleLayer(3000, false, true, true);
  private waterExit: 'dry' | 'soaked' | 'draining' = 'dry';
  // Both sleeves, the hem of the jacket and both trouser cuffs shed water at different heights.
  private readonly cuffs = [...ARMS, ...LEGS].flatMap(root => [root + 2, root < LEGS[0] ? root + 1 : root])
    .map(bone => ({ bone, prev: new THREE.Vector3(), age: 0, acc: 0 }));
  private readonly notes = new Banknotes();
  private readonly fireworks = new Fireworks({
    star: (x, y, z, vx, vy, vz, life, size, color, drag, solid) => {
      const moving = Math.abs(vx) + Math.abs(vy) + Math.abs(vz) > 1.5;
      this.glow.emit(x, y, z, vx, vy, vz, life, size, size * 0.3, color, color, 1, drag > 0 ? 6 : 0, drag, 0, moving ? 3 : 1, 0, moving ? STAR_STYLE : FLARE_STYLE);
      if (solid) this.smoke.emit(x, y, z, vx, vy, vz, life, size, size * 0.4, color, color, 1, drag > 0 ? 6 : 0, drag, 0, 3, 0, STAR_BY_DAY);
    },
    smoke: (x, y, z, vx, vy, vz, life, s0, s1, color, alpha) => {
      this.smoke.emit(x, y, z, vx + WIND_X, vy, vz + WIND_Z, life, s0, s1, color, color, alpha, 0.3, 2.1);
    },
  });
  readonly skids = new SkidMarks(5000);
  private readonly tracers = new Tracers(160);
  private readonly parts = new Debris(FX_POOL_SIZES.debris);
  private readonly puffs = new PuffLayer(FX_POOL_SIZES.puffs, FX_POOL_SIZES.fireballs * FX_POOL_SIZES.fireballPuffs);
  readonly scorch = new ScorchDecals(FX_POOL_SIZES.scorches);
  private readonly fireballs: Fireball[] = [];
  private readonly fireballPool: Fireball[] = [];
  private readonly lobe: LobeState = { x: 0, y: 0, z: 0, size: 0, heat: 0, alpha: 0, rot: 0 };
  private budget: FxBudget = FX_BUDGETS.high;
  private tierName: FxTier = 'high';
  private world: EffectsWorld | null = null;
  /** Presentation seeds: a count of blasts, hashed (never the sim's rng). */
  private blasts = 0;
  private readonly tmpColor = new THREE.Color();
  private readonly tmpColor2 = new THREE.Color();
  private readonly tmpSpin = new THREE.Vector3();
  /** Peaks of the per-type counters since the last stats read (debug, budgets). */
  private readonly peak = { fireballs: 0, puffs: 0, debris: 0, sparks: 0, scorches: 0, flashes: 0, casings: 0, marks: 0 };
  /** The latest muzzle flash: its sprites and point, kept on the shooter's drawn muzzle while it kicks (trackMuzzles). */
  private readonly flashTrack = { shooter: null as Character | null, a: 0, b: 0, f: -1, x: 0, y: 0, z: 0, age: 0 };
  private shadowProbeGroup: THREE.Group | null = null;
  private warmupProbeGroup: THREE.Group | null = null;
  private muzzleOf: ((c: Character) => { x: number; y: number; z: number } | null) | null = null;
  /** The weapon frame of a character's gun as drawn (CrowdView.gunFrameOf), for where his cases leave. */
  private gunFrameOf: ((c: Character) => THREE.Matrix4 | null) | null = null;
  /** Shaped muzzle flashes and metal's rings (High), cases, and bullet marks. */
  private readonly flashes = new Flashes(FX_POOL_SIZES.flashes);
  readonly casings = new Casings(FX_POOL_SIZES.casings);
  readonly marks = new Marks(FX_POOL_SIZES.marks);
  /** Cases still to leave their guns (a shotgun's after the pump, a sniper's after the bolt): a fixed pool. */
  private readonly ejects = Array.from({ length: 16 }, () => ({ shooter: null as Character | null, weapon: 'pistol' as WeaponId, t: 0 }));
  /** Guns hot from firing, smoking at the muzzle (gunSmoke): a fixed pool. */
  private readonly hot = Array.from({ length: 6 }, () => ({ shooter: null as Character | null, heat: 0, since: 0, acc: 0 }));
  /** The camera, as last given to update (how near a shot is; every shot is near until one is given). */
  private readonly eye = new THREE.Vector3();
  private eyeKnown = false;
  private readonly frameScratch = new THREE.Vector3();
  /** Rings and flashes struck so far, and impacts by surface (tests, the debug hook). */
  readonly struck: Partial<Record<Surface, number>> = {};
  private time = 0;
  readonly foam = new FoamRings();
  /** The trails and Kelvin wakes of boats under way (boatWake feeds them). */
  readonly wakes = new BoatWakes();
  readonly flash: THREE.PointLight;
  readonly muzzle: THREE.PointLight;
  private flashLife = 0;
  /** Age of the muzzle light (s) and its intensity when lit; it fades out over FLASH_LIFE. */
  private muzzleAge = FLASH_LIFE;
  private muzzlePeak = 0;
  /** The explosion / muzzle light was lit since the last update: it is not aged before its first frame. */
  private flashFresh = false;
  private muzzleFresh = false;
  /**
   * The trigger pull the muzzle light was last placed for: its flash point, unit shot direction (`aimed` when it has one),
   * how far ahead of the flash the light sits, its unshaded intensity and the shooter. Its shots land right after it.
   */
  private readonly pull = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, aimed: false, ahead: 0, peak: 0, shooter: null as Character | null };
  private readonly rng = new Rng(5);
  private readonly sprays: Array<{ x: number; y: number; z: number; t: number; acc: number }> = [];
  private readonly rockets = new Map<number, RocketView>();
  private readonly rocketPool: RocketView[] = [];
  private readonly rocketSeen = new Set<number>();
  private readonly rocketDir = new THREE.Vector3();
  private launch: { x: number; y: number; z: number } | null = null;
  /** Boats that left a wake, and the wake particles they emitted, in the last update (boatWake counts into the open frame). */
  wakeBoats = 0;
  wakeSprites = 0;
  private wakeBoatsOpen = 0;
  private wakeSpritesOpen = 0;

  constructor() {
    this.group.add(this.glow.mesh, this.smoke.mesh, this.skids.mesh, this.tracers.mesh);
    this.group.add(this.parts.mesh, this.foam.mesh, this.wakes.mesh, this.puffs.mesh, this.scorch.mesh);
    this.group.add(this.flashes.mesh, this.casings.mesh, this.marks.mesh, this.notes.mesh);
    for (let i = 0; i < FX_POOL_SIZES.fireballs; i++) this.fireballPool.push({ x: 0, y: 0, z: 0, ground: 0, R: 1, age: 0, fresh: false, lobes: [] });
    this.flash = new THREE.PointLight(0xffa040, 0, 40, 1.6);
    this.muzzle = new THREE.PointLight(0xffd080, 0, 12, 2);
    this.group.add(this.flash, this.muzzle);
    // One pooled rocket up front, so the renderer's warm-up compiles its materials.
    this.rocketPool.push(this.newRocket());
    // __gta7.ext.fx: counters and caps, live fireball lobes (world spheres), debris and scorch lives.
    registerDebug('fx', {
      stats: () => this.stats(),
      lobes: () => this.liveLobes(),
      debris: () => this.debrisProbe(),
      scorches: () => ({ clock: this.scorch.clock, lives: this.scorch.lives() }),
      scorchAt: (x: number, z: number, r: number, k?: number) => this.scorchAt(x, z, r, k),
    });
  }

  /**
   * Clears per-simulation state when a new simulation is attached (props are restored then): nothing
   * of the last session's smoke, fire, skid marks or flash lights carries over into the next one.
   */
  reset(): void {
    this.sprays.length = 0;
    this.wakeBoats = this.wakeSprites = this.wakeBoatsOpen = this.wakeSpritesOpen = 0;
    this.syncRockets([]);
    this.tracers.clear();
    this.flashes.clear();
    this.casings.clear();
    this.marks.clear();
    for (const e of this.ejects) e.shooter = null;
    for (const h of this.hot) h.shooter = null;
    this.parts.clear();
    this.puffs.clear();
    this.scorch.clear();
    while (this.fireballs.length) this.fireballPool.push(this.fireballs.pop()!);
    this.blasts = 0;
    for (const k of Object.keys(this.peak) as Array<keyof typeof this.peak>) this.peak[k] = 0;
    this.foam.clear();
    this.waterExit = 'dry';
    this.wakes.clear();
    this.glow.clear();
    this.smoke.clear();
    this.fireworks.clear();
    this.notes.clear();
    this.skids.clear();
    this.flash.intensity = 0;
    this.flashLife = 0;
    this.flashFresh = false;
    this.muzzle.intensity = 0;
    this.muzzlePeak = 0;
    this.muzzleAge = FLASH_LIFE;
    this.muzzleFresh = false;
    this.launch = null;
    // The last pull belongs to the old simulation (and holds on to its shooter).
    this.pull.aimed = false;
    this.pull.shooter = null;
    this.flashTrack.shooter = null;
    this.flashTrack.f = -1;
  }

  /**
   * The scene's light level relative to noon (Environment.smokeLight): smoke, spray, dust, debris, blood
   * and skid marks are drawn in it, while fire, sparks, flashes and tracers glow by themselves.
   */
  setLight(c: THREE.Color, sun: THREE.Vector3 | null = null, wind: { x: number; z: number } | null = null): void {
    this.smoke.light!.copy(c);
    this.puffs.light.copy(c);
    this.puffs.setAir(sun, wind);
    this.skids.light.copy(c);
    this.foam.light.copy(c);
    this.wakes.light.copy(c);
    this.wakes.setWind(wind);
    this.marks.light.copy(c);
  }

  private r(a: number, b: number): number {
    return this.rng.range(a, b);
  }

  /** The tier's effect caps (fx/budget.ts): pools keep their size, only the caps change. */
  setTier(tier: FxTier): void {
    this.tierName = tier;
    this.budget = FX_BUDGETS[tier];
    this.puffs.setCap(this.budget.puffs);
    this.parts.setCap(this.budget.debris, this.budget.debrisShadows);
    this.scorch.setCap(this.budget.scorches);
    this.glow.setCap(this.budget.sparks);
    this.fireworks.scale = this.budget.sparks / FX_BUDGETS.high.sparks;
    if (this.budget.flashes > 0) this.flashes.setCap(this.budget.flashes);
    else this.flashes.clear();
    if (this.budget.casings > 0) this.casings.setCap(this.budget.casings);
    else this.casings.clear();
    if (this.budget.marks > 0) this.marks.setCap(this.budget.marks);
    else this.marks.clear();
    while (this.fireballs.length > this.budget.fireballs) this.fireballPool.push(this.fireballs.shift()!);
  }

  get tier(): FxTier {
    return this.tierName;
  }

  /** Where a character's drawn gun has its muzzle now (CrowdView.muzzleOf): flashes and held tracers follow its recoil. */
  trackMuzzles(fn: ((c: Character) => { x: number; y: number; z: number } | null) | null): void {
    this.muzzleOf = fn;
  }

  /** Where a character's drawn gun is (CrowdView.gunFrameOf): his cases leave its port. */
  trackGuns(fn: ((c: Character) => THREE.Matrix4 | null) | null): void {
    this.gunFrameOf = fn;
  }

  /** Keeps the latest flash's sprites and held tracers on its shooter's drawn muzzle as the gun kicks. */
  private followMuzzle(dt: number): void {
    const t = this.flashTrack;
    if (!t.shooter || !this.muzzleOf) return;
    t.age += dt;
    if (t.age > FLASH_LIFE * 2) {
      t.shooter = null;
      return;
    }
    const p = this.muzzleOf(t.shooter);
    if (!p) return;
    const dx = p.x - t.x;
    const dy = p.y - t.y;
    const dz = p.z - t.z;
    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-6 || Math.hypot(dx, dy, dz) > 0.6) return;
    if (t.f >= 0) this.flashes.follow(t.f, dx, dy, dz);
    else {
      this.glow.shift(t.a, dx, dy, dz);
      this.glow.shift(t.b, dx, dy, dz);
    }
    this.tracers.shiftHeld(t.x, t.y, t.z, dx, dy, dz);
    // The light stays where the shot placed it (shotLanded, the shooter's head limit).
    t.x = p.x;
    t.y = p.y;
    t.z = p.z;
  }

  /** The world blasts land in (ground heights for scorches and debris, water, walls). */
  bindWorld(world: EffectsWorld | null): void {
    this.world = world;
  }

  /** Live counts and caps of every effect type (state().render.effects). */
  stats(): Record<string, number | string> {
    const b = this.budget;
    const c = this.puffs.counts;
    const live = { fireballs: this.fireballs.length, puffs: this.puffs.active, debris: this.parts.active, sparks: this.glow.active, scorches: this.scorch.live, flashes: this.flashes.active, casings: this.casings.active, marks: this.marks.live };
    for (const k of Object.keys(live) as Array<keyof typeof live>) this.peak[k] = Math.max(this.peak[k], live[k]);
    return {
      tier: this.tierName,
      ...live,
      fireballPuffs: c.fireball, flamePuffs: c.flame, smokePuffs: c.smoke, dustPuffs: c.dust,
      fireballCap: b.fireballs, puffCap: this.puffs.capacity, debrisCap: this.parts.capacity, sparkCap: this.glow.capacity, scorchCap: this.scorch.capacity,
      peakFireballs: this.peak.fireballs, peakPuffs: this.peak.puffs, peakDebris: this.peak.debris, peakSparks: this.peak.sparks, peakScorches: this.peak.scorches,
      scorchesPlaced: this.scorch.placed,
      flashCap: b.flashes, casingCap: b.casings, markCap: b.marks, marksPlaced: this.marks.placed,
      peakFlashes: this.peak.flashes, peakCasings: this.peak.casings,
    };
  }

  /** Debris pieces now: lowest point, ground under it, resting (tests and the debug hook). */
  debrisProbe(): ReturnType<Debris['probe']> {
    return this.parts.probe();
  }

  /**
   * Stand-ins compiled by the renderer's warm-up (added to the scene only while it compiles): the debris shadow
   * material, and the burnt-wreck material as a plain mesh, an instanced one (far batches) and a fade copy.
   */
  warmupProbes(fade: (m: THREE.Material) => THREE.Material): THREE.Group {
    // Built once and kept (like shadowProbes): every warm-up (tier switch, context restore) reuses them, and the fade
    // copy keeps its program alive for the session.
    if (this.warmupProbeGroup) return this.warmupProbeGroup;
    const g = new THREE.Group();
    g.name = 'fx-warmup';
    const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const burnt = burntMaterial();
    const inst = new THREE.InstancedMesh(box, burnt, 1);
    inst.setMatrixAt(0, new THREE.Matrix4());
    const meshes: THREE.Mesh[] = [new THREE.Mesh(box, burnt), inst, new THREE.Mesh(box, fade(burnt))];
    for (const m of meshes) {
      m.position.set(0, -60, 0);
      m.frustumCulled = false;
      g.add(m);
    }
    this.warmupProbeGroup = g;
    return g;
  }

  /**
   * Stand-ins for the shadow pass of instanced meshes with their own depth material (the debris; the vehicle parts' far
   * bodies, passed in): compiling the scene builds no shadow programs. The shadow pass draws back faces (shadowSide) with
   * no fog, so these stand-ins are back-sided, fog-less copies, compiled with the scene's lights (compile's targetScene).
   */
  shadowProbes(instancedDepth: Iterable<THREE.Material>): THREE.Group {
    // Built once and kept: a program lives only while a material using it does, so the copies stay for the session.
    if (this.shadowProbeGroup) return this.shadowProbeGroup;
    const g = new THREE.Group();
    const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    geo.setAttribute('instanceFade', new THREE.InstancedBufferAttribute(new Float32Array([1]), 1));
    const copy = (d: THREE.Material): THREE.Material => {
      const c = d.clone();
      c.onBeforeCompile = d.onBeforeCompile;
      c.customProgramCacheKey = d.customProgramCacheKey;
      c.side = THREE.BackSide;
      // The shadow pass draws without fog.
      (c as THREE.Material & { fog: boolean }).fog = false;
      return c;
    };
    for (const d of [...instancedDepth, this.parts.depth]) {
      // Instanced, tinted (instance colours, as the paint batches) and plain, each with its own copy: compiling builds
      // a material's program for its first object only.
      const m = new THREE.InstancedMesh(geo, copy(d), 1);
      m.setMatrixAt(0, new THREE.Matrix4());
      const tinted = new THREE.InstancedMesh(geo, copy(d), 1);
      tinted.setMatrixAt(0, new THREE.Matrix4());
      tinted.setColorAt(0, new THREE.Color(1, 1, 1));
      for (const o of [m, tinted, new THREE.Mesh(geo, copy(d))]) {
        o.position.set(0, -60, 0);
        o.frustumCulled = false;
        g.add(o);
      }
    }
    this.shadowProbeGroup = g;
    return g;
  }

  /** A flame tongue at (x, y, z) `size` m across, rising and cooling into a wisp of smoke. */
  private flame(x: number, y: number, z: number, size: number, vy: number, life: number, ground: number): void {
    this.puffs.flame(x, y, z, size, vy, life, ground);
  }

  /** A puff of thick dark smoke at (x, y, z), `s0` -> `s1` m across over `life` s. */
  private smokePuff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, alpha: number, grey: number, ground: number, heat = 0): void {
    this.puffs.smoke(x, y, z, vx, vy, vz, life, s0, s1, alpha, grey, ground, heat);
  }

  /** The surface under (x, z): ground, a deck, or the sea's surface over water. */
  private groundAt(x: number, y: number, z: number): number {
    const g = this.world?.groundHeight(x, z);
    if (g === undefined || g > y + 0.5) return y - 0.6;
    const depth = this.world?.waterDepth?.(x, z) ?? -1;
    return depth > 0 ? g + depth : g;
  }

  private overWater(x: number, z: number): boolean {
    return (this.world?.waterDepth?.(x, z) ?? -1) > 0;
  }

  /**
   * A muzzle flash `size` m across (FLASH_SIZE) at the barrel tip (x, y, z): two crossed, stretched glow sprites and a
   * short light that fades with them. Given the shot (`aim`), the light shines from FLASH_LIGHT_AHEAD further along it
   * (less once its shots land: shotLanded) and is dimmed to throw at most FLASH_HEAD_LIGHT on the shooter's own head.
   */
  muzzleFlash(x: number, y: number, z: number, size: number, aim: FlashAim | null = null): void {
    if (size <= 0) return;
    const tr = this.flashTrack;
    const l0 = aim ? Math.hypot(aim.dx, aim.dy, aim.dz) : 0;
    const weapon = aim?.weapon;
    const near = !this.eyeKnown || this.eye.distanceToSquared(this.frameScratch.set(x, y, z)) < GUNFIRE_NEAR * GUNFIRE_NEAR;
    const seed = this.rng.next();
    if (this.budget.flashes > 0 && l0 > 1e-6 && weapon) {
      // Shaped by the gun (fx/flash.ts), along the shot.
      const style: FlashStyle = weapon && weapon in FLASH_STYLE ? FLASH_STYLE[weapon as keyof typeof FLASH_STYLE] : FLASH_STYLE.pistol;
      tr.f = this.flashes.add(style, x, y, z, aim!.dx / l0, aim!.dy / l0, aim!.dz / l0, size, seed, near ? 5 : 3);
      tr.a = tr.b = -1;
    } else {
      const rot = seed * Math.PI;
      tr.a = this.glow.emit(x, y, z, 0, 0, 0, FLASH_LIFE, size, size * 1.3, 0xfff0b0, 0xff8020, 1, 0, 0, 0, 3, rot);
      tr.b = this.glow.emit(x, y, z, 0, 0, 0, FLASH_LIFE, size, size * 1.3, 0xfff0b0, 0xff8020, 1, 0, 0, 0, 3, rot + Math.PI / 2);
      tr.f = -1;
    }
    if (aim && l0 > 1e-6 && weapon) this.gunfire(x, y, z, aim.dx / l0, aim.dy / l0, aim.dz / l0, weapon, aim.shooter, near);
    tr.shooter = aim?.shooter ?? null;
    tr.x = x;
    tr.y = y;
    tr.z = z;
    tr.age = 0;
    // A shot far off does not take the light from a nearer one still lit.
    if (!near && this.muzzleAge < FLASH_LIFE) return;
    const p = this.pull;
    p.x = x;
    p.y = y;
    p.z = z;
    p.peak = Math.min(FLASH_LIGHT_MAX, FLASH_LIGHT * size);
    p.shooter = aim?.shooter ?? null;
    const l = aim ? Math.hypot(aim.dx, aim.dy, aim.dz) : 0;
    p.aimed = !!aim && l > 1e-6;
    p.dx = p.aimed ? aim!.dx / l : 0;
    p.dy = p.aimed ? aim!.dy / l : 0;
    p.dz = p.aimed ? aim!.dz / l : 0;
    p.ahead = p.aimed ? FLASH_LIGHT_AHEAD : 0;
    this.placeMuzzleLight();
    this.muzzleAge = 0;
    this.muzzleFresh = true;
  }

  /**
   * What a shot of `weapon` along the unit (dx, dy, dz) from (x, y, z) does besides its flash, near the camera on
   * High: its case leaves the port (now, or after the pump or the bolt), the gun heats and smokes after the burst, a
   * shotgun throws burning grains ahead, the launcher's back blast.
   */
  private gunfire(x: number, y: number, z: number, dx: number, dy: number, dz: number, weapon: WeaponId, shooter: Character | null, near: boolean): void {
    if (weapon === 'shotgun') {
      for (let i = 0; i < 6; i++) this.glow.emit(x, y, z, dx * this.r(9, 16) + this.r(-1.5, 1.5), dy * 12 + this.r(-1, 1.5), dz * this.r(9, 16) + this.r(-1.5, 1.5), this.r(0.08, 0.16), 0.05, 0.02, 0xfff0c0, 0xff7010, 1, 4, 1, 0, 5, 0, SPARK_STYLE);
    }
    if (!near || !shooter) return;
    if (weapon === 'rocket') {
      // The back blast out of the tube's rear: a short flare and a spreading cloud thrown back and out to the
      // shooter's left, away from the camera over his right shoulder (straight back, its first puffs filled the view).
      const bx = x - dx * 1.2;
      const by = y - dy * 1.2;
      const bz = z - dz * 1.2;
      // His left, level: (dz, -dx) turned a quarter from the shot.
      const lx = dz;
      const lz = -dx;
      this.glow.emit(bx, by, bz, -dx * 3, 0, -dz * 3, 0.08, 0.3, 0.7, 0xffd890, 0xff7020, 0.6, 0, 0, 0, 1, 0, { instant: true });
      if (this.budget.gunSmoke) {
        for (let i = 0; i < 5; i++) {
          const back = this.r(2, 4);
          const out = this.r(2.5, 5);
          this.smokePuff(bx + lx * 0.4, by, bz + lz * 0.4, -dx * back + lx * out, this.r(0, 0.8), -dz * back + lz * out, this.r(1.2, 1.8), 0.3, this.r(1.2, 1.8), 0.35, this.r(0.5, 0.62), this.groundAt(bx, by, bz));
        }
      }
    }
    const delay = ejectDelay(weapon);
    if (this.budget.casings > 0 && delay !== null && CASE_OF[weapon]) {
      // A free slot, or the one due soonest.
      let e = this.ejects[0]!;
      for (const q of this.ejects) {
        if (!q.shooter) {
          e = q;
          break;
        }
        if (q.t < e.t) e = q;
      }
      e.shooter = shooter;
      e.weapon = weapon;
      e.t = delay;
    }
    if (this.budget.gunSmoke) {
      const heat = GUN_HEAT[weapon] ?? 0.2;
      // His gun's slot, or a free one, or the coolest.
      let h = this.hot[0]!;
      let mine = false;
      for (const q of this.hot) {
        if (q.shooter === shooter) {
          h = q;
          mine = true;
          break;
        }
        if (!q.shooter ? h.shooter !== null : h.shooter !== null && q.heat < h.heat) h = q;
      }
      if (!mine) {
        h.shooter = shooter;
        h.heat = 0;
        h.acc = 0;
      }
      h.heat = Math.min(2, h.heat + heat);
      h.since = 0;
      // A puff of the shot's own smoke at the muzzle, thrown ahead.
      if (heat >= 0.4) this.smokePuff(x + dx * 0.2, y + dy * 0.2, z + dz * 0.2, dx * 2.5, 0.3, dz * 2.5, this.r(0.7, 1.1), 0.12, 0.7, 0.32, 0.6, y - 1.5);
    }
  }

  /** The case of a shot of `weapon` leaves `shooter`'s gun as drawn now: to its right, up and back, tumbling. */
  private ejectCase(shooter: Character, weapon: WeaponId): void {
    const m = this.gunFrameOf?.(shooter);
    const port = EJECT_PORT[weapon as keyof typeof EJECT_PORT];
    const kind = CASE_OF[weapon];
    if (!m || !port || !kind || !this.world) return;
    const e = m.elements;
    // Weapon frame columns: x its left, y up, z along the barrel.
    const px = e[0]! * port[0] + e[4]! * port[1] + e[8]! * port[2] + e[12]!;
    const py = e[1]! * port[0] + e[5]! * port[1] + e[9]! * port[2] + e[13]!;
    const pz = e[2]! * port[0] + e[6]! * port[1] + e[10]! * port[2] + e[14]!;
    const right = this.r(2, 3.2);
    const up = this.r(1.3, 2.3);
    const back = this.r(0.2, 0.8);
    const vx = -e[0]! * right + e[4]! * up - e[8]! * back + shooter.vel.x;
    const vy = -e[1]! * right + e[5]! * up - e[9]! * back;
    const vz = -e[2]! * right + e[6]! * up - e[10]! * back + shooter.vel.z;
    // Tumbling end over end about a turn of the gun's up axis.
    const sx = e[4]! + this.r(-0.3, 0.3);
    const sy = e[5]! + this.r(-0.3, 0.3);
    const sz = e[6]! + this.r(-0.3, 0.3);
    const sl = Math.hypot(sx, sy, sz) || 1;
    this.casings.eject(kind.hull ? 'hull' : 'case', px, py, pz, vx, vy, vz, -e[0]!, -e[1]!, -e[2]!, sx / sl, sy / sl, sz / sl, this.r(18, 32), kind.scale, kind.stretch, this.world);
  }

  /** Cases due to leave, and the smoke off hot guns. */
  private updateGunfire(dt: number): void {
    for (const e of this.ejects) {
      if (!e.shooter) continue;
      e.t -= dt;
      if (e.t > 0) continue;
      // (Not out of a gun taken up since, nor on a tier switched to that draws no cases.)
      if (!e.shooter.removed && this.budget.casings > 0 && e.shooter.inventory.current === e.weapon) this.ejectCase(e.shooter, e.weapon);
      e.shooter = null;
    }
    if (!(dt > 0)) return;
    for (const h of this.hot) {
      if (!h.shooter) continue;
      h.since += dt;
      h.heat *= Math.exp(-dt / GUN_COOL);
      if (h.heat < 0.05 || h.shooter.removed) {
        h.shooter = null;
        continue;
      }
      // Wisps while the gun is hot and not firing.
      if (h.since < 0.1 || h.heat < GUN_SMOKE_HEAT) continue;
      const p = this.muzzleOf?.(h.shooter);
      if (!p) continue;
      h.acc += dt * GUN_SMOKE_RATE * Math.min(1, h.heat);
      for (; h.acc >= 1; h.acc--) {
        this.smokePuff(p.x + this.r(-0.02, 0.02), p.y + 0.02, p.z + this.r(-0.02, 0.02), WIND_X * 0.4 + this.r(-0.1, 0.1), this.r(0.25, 0.5), WIND_Z * 0.4 + this.r(-0.1, 0.1), this.r(1.2, 1.9), 0.05, this.r(0.3, 0.45), 0.22 * Math.min(1, h.heat), 0.62, p.y - 1.5);
      }
    }
  }

  /**
   * A bullet or pellet that left (fx, fy, fz) hit a surface at (tx, ty, tz) facing (nx, ny, nz). When it belongs to the
   * latest muzzle flash (it left from that flash point), the light is kept FLASH_LIGHT_CLEAR in front of that surface:
   * pushed on past a wall (or a car, or a man) right in front of the gun, it would light the far side of it and leave
   * its face dark.
   */
  shotLanded(fx: number, fy: number, fz: number, tx: number, ty: number, tz: number, nx: number, ny: number, nz: number): void {
    const p = this.pull;
    if (!p.aimed || this.muzzleAge > 0 || Math.abs(fx - p.x) + Math.abs(fy - p.y) + Math.abs(fz - p.z) > 1e-6) return;
    // How far in front of the flash the surface lies, and how fast the light's way along the shot closes on it.
    const depth = (fx - tx) * nx + (fy - ty) * ny + (fz - tz) * nz;
    const closing = -(p.dx * nx + p.dy * ny + p.dz * nz);
    if (closing <= 1e-3) return;
    const ahead = Math.max(0, (depth - FLASH_LIGHT_CLEAR) / closing);
    if (ahead >= p.ahead) return;
    p.ahead = ahead;
    // Moved after it was lit (the same frame): its first frame keeps full strength.
    this.placeMuzzleLight();
  }

  /** Puts the muzzle light where the latest pull's flash and first hit leave it, dimmed for the shooter's head. */
  private placeMuzzleLight(): void {
    const p = this.pull;
    const lx = p.x + p.dx * p.ahead;
    const ly = p.y + p.dy * p.ahead;
    const lz = p.z + p.dz * p.ahead;
    let intensity = p.peak;
    if (p.aimed && p.shooter) {
      const h = headOf(p.shooter);
      const d2 = (lx - h.x) ** 2 + (ly - h.y) ** 2 + (lz - h.z) ** 2;
      intensity = Math.min(intensity, FLASH_HEAD_LIGHT * d2);
    }
    this.muzzle.position.set(lx, ly, lz);
    this.muzzle.intensity = intensity;
    this.muzzlePeak = intensity;
  }

  tracer(fx: number, fy: number, fz: number, tx: number, ty: number, tz: number): void {
    this.tracers.add(fx, fy, fz, tx, ty, tz);
  }

  /**
   * A round struck at (x, y, z), facing (nx, ny, nz), fired from (fx, fy, fz) when known. A person bleeds (a spatter
   * and a fine red mist, in the game's mild tone); the world and vehicles by what the round struck (fx/surfaces.ts):
   * chips and dust off brick, concrete and plaster, grit and a low puff off asphalt or dirt, splinters off wood, leaves
   * off a hedge, shards off glass, sparks off metal and off cars with a ring of light on High, and on High a mark
   * left where it struck (fx/marks.ts; not on cars). A ricochet's sparks glance off along the round's way.
   */
  impact(x: number, y: number, z: number, nx: number, ny: number, nz: number, kind: 'world' | 'vehicle' | 'flesh', fx = NaN, fy = NaN, fz = NaN): void {
    const near = !this.eyeKnown || this.eye.distanceToSquared(this.frameScratch.set(x, y, z)) < GUNFIRE_NEAR * GUNFIRE_NEAR;
    if (kind === 'flesh') {
      for (let i = 0; i < 6; i++) this.smoke.emit(x, y, z, nx * 1.5 + this.r(-1, 1), ny + this.r(0, 1.5), nz * 1.5 + this.r(-1, 1), this.r(0.3, 0.6), 0.12, 0.35, 0x8a0e0e, 0x4a0606, 0.9, 6, 1);
      if (near) {
        // A fine mist hanging a moment where he was hit, and a few drops falling away.
        for (let i = 0; i < 2; i++) this.smoke.emit(x + this.r(-0.05, 0.05), y + this.r(-0.05, 0.05), z + this.r(-0.05, 0.05), nx * 0.6, ny * 0.3 + 0.2, nz * 0.6, this.r(0.35, 0.55), 0.1, 0.45, 0x7a1010, 0x3a0808, 0.35, 0, 3);
        for (let i = 0; i < 3; i++) this.smoke.emit(x, y, z, nx * 2 + this.r(-0.8, 0.8), this.r(0.5, 1.8), nz * 2 + this.r(-0.8, 0.8), this.r(0.4, 0.7), 0.035, 0.025, 0x6e0b0b, 0x420606, 0.95, 9.8, 0.3, 0, 3, 0, DROPLET_STYLE);
      }
      return;
    }
    const surface = surfaceAt(this.world, x, y, z, nx, ny, nz, kind === 'vehicle');
    this.struck[surface] = (this.struck[surface] ?? 0) + 1;
    // The way the round went, for a glancing spray; along the normal when not known.
    let dx = x - fx;
    let dy = y - fy;
    let dz = z - fz;
    const dl = Math.hypot(dx, dy, dz);
    if (dl > 1e-6) {
      dx /= dl;
      dy /= dl;
      dz /= dl;
    } else {
      dx = -nx;
      dy = -ny;
      dz = -nz;
    }
    // The bounce off the face: the round's way mirrored in it.
    const dn = dx * nx + dy * ny + dz * nz;
    const rx = dx - 2 * dn * nx;
    const ry = dy - 2 * dn * ny;
    const rz = dz - 2 * dn * nz;
    const ox = x + nx * 0.03;
    const oy = y + ny * 0.03;
    const oz = z + nz * 0.03;
    const look = IMPACT[surface];
    const k = near ? 1 : 0.5;
    // Sparks: many off metal, a few off masonry, none off wood, dirt or leaves.
    for (let i = Math.round(look.sparks * k); i > 0; i--) {
      const sp = this.r(3, 7);
      this.glow.emit(ox, oy, oz, (rx * 0.6 + nx * 0.5) * sp + this.r(-1.5, 1.5), (ry * 0.6 + ny * 0.5) * sp + this.r(0, 2), (rz * 0.6 + nz * 0.5) * sp + this.r(-1.5, 1.5), this.r(0.12, 0.3), this.r(0.14, 0.24), 0.05, 0xfff0c0, 0xff6a00, 1, 12, 0.6, 0, 5, 0, SPARK_STYLE);
    }
    // Chips, grit, splinters, shards or leaves thrown out of it, falling.
    for (let i = Math.round(look.chips * k); i > 0; i--) {
      const sp = this.r(1.5, 4);
      this.smoke.emit(ox, oy, oz, (nx * 0.8 + rx * 0.4) * sp + this.r(-0.8, 0.8), (ny * 0.8 + ry * 0.4) * sp + this.r(0.3, 1.8), (nz * 0.8 + rz * 0.4) * sp + this.r(-0.8, 0.8), this.r(0.35, 0.7), look.chip, look.chip * 0.7, look.chipColor, look.chipColor2, 1, 9.8, 0.4, this.r(-12, 12), look.stretch, this.r(0, 6.28), look.stretch > 1 ? DROPLET_STYLE : undefined);
    }
    // Dust: a puff off the face, hanging and settling (High: on the tiers below, the chips alone).
    if (look.dust > 0 && this.budget.gunSmoke) {
      const ground = this.groundAt(x, y, z);
      const c = this.tmpColor2.setHex(look.dustColor);
      for (let i = 0; i < look.dust; i++) {
        this.puffs.emit(PuffKind.Dust, ox + nx * 0.05, oy + ny * 0.05, oz + nz * 0.05, nx * this.r(0.6, 1.4) + this.r(-0.2, 0.2), ny * 0.8 + this.r(0.05, 0.35), nz * this.r(0.6, 1.4) + this.r(-0.2, 0.2), this.r(0.7, 1.2), look.dustSize * 0.35, look.dustSize * this.r(0.9, 1.3), 0, 0, 0.5, c, this.rng.next(), this.r(0, 6.28), this.r(-0.5, 0.5), 1.8, -0.05, ground);
      }
    }
    if (surface === 'glass') this.glassChips(ox, oy, oz, nx, nz, near ? 8 : 4);
    if (!near) return;
    // A ring of light off metal (High).
    if (look.ring && this.budget.flashes > 0) this.flashes.add(FLASH_STYLE.ring, ox, oy, oz, nx, ny, nz, 0.35, this.rng.next(), 2.2);
    if (kind === 'world' && this.budget.marks > 0 && marks(surface)) this.marks.add(surface, x, y, z, nx, ny, nz, this.rng.next(), this.time);
  }

  /** A few bright shards of glass falling off a struck pane. */
  private glassChips(x: number, y: number, z: number, nx: number, nz: number, n: number): void {
    for (let i = 0; i < n; i++) this.smoke.emit(x, y, z, nx * this.r(0.5, 2.5) + this.r(-0.8, 0.8), this.r(0, 1.5), nz * this.r(0.5, 2.5) + this.r(-0.8, 0.8), this.r(0.5, 0.9), this.r(0.03, 0.06), 0.03, 0xf0f8ff, 0xa8cde6, 0.95, 9.8, 0.5, this.r(-9, 9));
  }

  /**
   * A blast at (x, y, z) of `radius` m. `water`: on the sea's surface, a column of water and spray instead. Otherwise a
   * fireball (fx/fireball.ts) scaled to the radius, spark streaks, a dust ring along the ground, the first dark smoke,
   * the flash light, and a scorch mark when it went off near the ground.
   */
  explosion(x: number, y: number, z: number, radius: number, water = false): void {
    const s = radius / 7.5;
    if (water) {
      this.waterPlume(x, y, z, s);
      return;
    }
    const ground = this.groundAt(x, y, z);
    const seed = Math.floor(hash01(++this.blasts * 7919 + Math.round(x * 3) * 31 + Math.round(z * 3)) * 1e6);
    this.addFireball(x, Math.max(y, ground + 0.4), z, ground, radius * FIREBALL_SCALE, seed);
    // A short white flash core under the fireball (it blooms) on the first frames.
    this.glow.emit(x, y + 0.6, z, 0, 0, 0, 0.09, 2 * s, 4.5 * s, 0xffd890, 0xff8030, 0.55, 0, 0, 0, 1, 0, { instant: true });
    // Sparks and burning bits flung out, falling and gone within 0.6 s.
    const sparks = Math.round(26 * Math.min(1.5, Math.max(0.6, s)));
    for (let i = 0; i < sparks; i++) {
      const a = this.r(0, Math.PI * 2);
      const sp = this.r(7, 17) * Math.sqrt(s);
      this.glow.emit(x, y + 0.5, z, Math.cos(a) * sp, this.r(4, 14), Math.sin(a) * sp, this.r(0.3, 0.6), this.r(0.3, 0.5) * Math.sqrt(s), 0.1, 0xfff4cc, 0xff6010, 1, 16, 0.4, 0, 6, 0, SPARK_STYLE);
    }
    // The flash on the street round it, and dust and grit thrown along the ground in a ring (not off the sea's surface).
    this.puffs.blastDust(x, y, z, ground, s, this.overWater(x, z), this.world);
    // The first of the smoke: dark, still warm, rolling up through the fireball.
    for (let i = 0; i < 8; i++) {
      this.smokePuff(x + this.r(-1.2, 1.2) * s, y + this.r(1.5, 3.5) * s, z + this.r(-1.2, 1.2) * s, this.r(-1, 1) + WIND_X, this.r(3, 5.5), this.r(-1, 1) + WIND_Z, this.r(3.5, 5.5), this.r(2, 3) * s, this.r(5.5, 8) * s, 0.85, this.r(0.03, 0.055), ground, this.r(0.08, 0.14));
    }
    this.flash.position.set(x, y + 2, z);
    this.flash.intensity = 900 * s;
    this.flashLife = 0.5;
    this.flashFresh = true;
    // A blast near the ground scorches it (not one high on a wall or in the air).
    if (y - ground < Math.max(1.5, radius * 0.6)) this.scorchAt(x, z, Math.max(1.4, radius * SCORCH_PER_RADIUS), Math.min(1, 0.65 + s * 0.3));
  }

  /** Banknotes fly up out of (x, y, z). */
  cash(x: number, y: number, z: number, notes: number): void {
    this.notes.burst(x, y, z, notes);
  }

  /** A rocket goes up (sim/missions/fireworks.ts). */
  firework(e: SimEvents['firework']): void {
    this.fireworks.launch(e);
  }

  /** A scorch mark `radius` m round at (x, z), darkness 0..1 (nothing over water). */
  scorchAt(x: number, z: number, radius: number, strength = 0.85): boolean {
    if (!this.world) return false;
    return this.scorch.add(x, z, radius, strength, this.r(0, Math.PI * 2), this.world);
  }

  private addFireball(x: number, y: number, z: number, ground: number, R: number, seed: number): void {
    if (this.fireballs.length >= this.budget.fireballs) this.fireballPool.push(this.fireballs.shift()!);
    const f = this.fireballPool.pop();
    if (!f) return;
    f.x = x;
    f.y = y;
    f.z = z;
    f.ground = ground;
    f.R = R;
    f.age = 0;
    f.fresh = true;
    fireballLobes(seed, this.budget.fireballPuffs, f.lobes);
    this.fireballs.push(f);
  }

  /**
   * A vehicle blew up: modelled debris (fx/debris.ts) flung out of it, panels in its scorched paint, wheels, struts and
   * charred chunks, which bounce, settle on the ground and shrink away after DEBRIS_LIFE.
   */
  vehicleExploded(v: Vehicle): void {
    const n = this.budget.vehicleDebris;
    const paint = this.tmpColor.set(v.color);
    const char = this.tmpColor2.set(BURNT_COLOR);
    // A boat has no wheels or axles to lose.
    const kinds: DebrisShape[] = v.spec.class === 'boat'
      ? ['panel', 'panel', 'chunk', 'panel', 'chunk', 'chunk', 'panel', 'chunk', 'mirror', 'chunk', 'panel', 'chunk']
      : ['panel', 'panel', 'bumper', 'wheel', 'chunk', 'chunk', 'strut', 'panel', 'chunk', 'mirror', 'chunk', 'wheel'];
    const world: DebrisWorld | ((x: number, z: number) => number) = this.world ?? (() => v.pos.y - v.spec.height * 0.5);
    const scale = Math.min(1.3, Math.max(0.55, (v.halfL * 2) / 4.6));
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const kind = kinds[i % kinds.length]!;
      const a = (i / n) * Math.PI * 2 + this.r(-0.35, 0.35);
      const sp = this.r(5, 11);
      const spin = this.tmpSpin.set(this.r(-12, 12), this.r(-8, 8), this.r(-12, 12));
      // Panels keep some of their paint under the soot; the rest is charred.
      if (kind === 'panel' || kind === 'bumper' || kind === 'mirror') col.copy(paint).lerp(char, this.r(0.25, 0.55));
      else if (kind === 'wheel' || kind === 'strut') col.setRGB(1, 1, 1);
      else col.copy(char).multiplyScalar(this.r(0.9, 1.6));
      const px = v.pos.x + Math.cos(a) * v.halfW * 0.6;
      const pz = v.pos.z + Math.sin(a) * v.halfW * 0.6;
      this.parts.spawn(kind, px, v.pos.y + v.spec.height * this.r(0.4, 0.9), pz, Math.cos(a) * sp + v.vel.x, this.r(5, 12), Math.sin(a) * sp + v.vel.z, spin, scale * this.r(0.8, 1.15), col, DEBRIS_LIFE + this.r(0, 2), DEBRIS_FADE, world, i % 2 === 0);
    }
  }

  /** Muzzle point of a rocket just fired, where the next new rocket's trail starts. */
  rocketLaunched(x: number, y: number, z: number): void {
    this.launch = { x, y, z };
  }

  /** Mirrors the rockets in flight: a pooled body oriented along the velocity plus a smoke trail. */
  syncRockets(projectiles: readonly Projectile[]): void {
    const seen = this.rocketSeen;
    seen.clear();
    const dir = this.rocketDir;
    for (const p of projectiles) {
      if (p.removed) continue;
      const sp = Math.hypot(p.vel.x, p.vel.y, p.vel.z);
      if (sp > 1e-6) dir.set(p.vel.x / sp, p.vel.y / sp, p.vel.z / sp);
      else dir.copy(ROCKET_FWD);
      const tx = p.pos.x - dir.x * 0.4;
      const ty = p.pos.y - dir.y * 0.4;
      const tz = p.pos.z - dir.z * 0.4;
      seen.add(p.id);
      let r = this.rockets.get(p.id);
      if (!r) {
        r = this.rocketPool.pop() ?? this.newRocket();
        // The sim has already moved the rocket once, so start the trail at the launcher.
        const from = this.launch;
        this.launch = null;
        r.x = from ? from.x - dir.x * 0.4 : tx;
        r.y = from ? from.y - dir.y * 0.4 : ty;
        r.z = from ? from.z - dir.z * 0.4 : tz;
        r.carry = 0;
        r.group.visible = true;
        this.rockets.set(p.id, r);
      }
      r.group.position.set(p.pos.x, p.pos.y, p.pos.z);
      r.group.quaternion.setFromUnitVectors(ROCKET_FWD, dir);
      r.carry = this.rocketTrail(r, tx, ty, tz);
    }
    for (const [id, r] of this.rockets) {
      if (seen.has(id)) continue;
      r.group.visible = false;
      this.rocketPool.push(r);
      this.rockets.delete(id);
    }
    // A rocket that exploded before it was ever drawn must not hand its launch point to the next one.
    this.launch = null;
  }

  /** Lays puffs every ROCKET_PUFF metres from the view's last tail position to (x, y, z); returns the leftover distance. */
  private rocketTrail(r: RocketView, x: number, y: number, z: number): number {
    const dx = x - r.x;
    const dy = y - r.y;
    const dz = z - r.z;
    const len = Math.hypot(dx, dy, dz);
    r.x = x;
    r.y = y;
    r.z = z;
    if (len < 1e-6) return r.carry;
    let d = ROCKET_PUFF - r.carry;
    for (; d <= len; d += ROCKET_PUFF) {
      const k = d / len - 1;
      const px = x + dx * k;
      const py = y + dy * k;
      const pz = z + dz * k;
      this.puffs.trail(px, py, pz, dx / len, dy / len, dz / len);
      this.glow.emit(px, py, pz, 0, 0, 0, 0.1, 0.35, 0.12, 0xffe0a0, 0xff6a10, 0.9);
    }
    return len - (d - ROCKET_PUFF);
  }

  private newRocket(): RocketView {
    const g = new THREE.Group();
    g.name = 'rocket';
    const fin = new THREE.Mesh(rocketFinGeo, rocketBodyMat);
    const fin2 = new THREE.Mesh(rocketFinGeo, rocketBodyMat);
    fin2.rotation.z = Math.PI / 2;
    g.add(new THREE.Mesh(rocketBodyGeo, rocketBodyMat), new THREE.Mesh(rocketNoseGeo, rocketBodyMat), fin, fin2, new THREE.Mesh(rocketFlameGeo, rocketFlameMat));
    g.visible = false;
    this.group.add(g);
    return { group: g, x: 0, y: 0, z: 0, carry: 0 };
  }

  /**
   * A shot-down helicopter on its way down (called every frame): flames on the fuselage and a puff of thick smoke each
   * frame, which hang where it was and so trail behind the fall. The particle systems are the tier's own (fewer and
   * simpler on Low and software renderers).
   */
  heliCrash(x: number, y: number, z: number, dt: number): void {
    const flames = 1 + (this.rng.next() < dt * 30 ? 1 : 0);
    for (let i = 0; i < flames; i++) this.glow.emit(x + this.r(-1, 1), y + this.r(-0.4, 0.8), z + this.r(-1, 1), this.r(-0.6, 0.6), this.r(0.5, 2), this.r(-0.6, 0.6), this.r(0.3, 0.6), this.r(1.1, 1.7), this.r(0.3, 0.5), 0xffc040, 0xd02000, 1, -0.5, 1, this.r(-1, 1));
    const k = this.budget.plumeRate;
    const ground = y - 3;
    for (let i = this.count(26 * k, dt); i > 0; i--) this.flame(x + this.r(-1, 1), y + this.r(-0.3, 0.6), z + this.r(-1, 1), this.r(1.2, 1.9), this.r(1.5, 3), this.r(0.5, 0.8), ground);
    for (let i = this.count(12 * k, dt); i > 0; i--) this.smokePuff(x + this.r(-0.6, 0.6), y + this.r(0.3, 1), z + this.r(-0.6, 0.6), this.r(-0.4, 0.4) + WIND_X, this.r(1, 2.5), this.r(-0.4, 0.4) + WIND_Z, this.r(4, 5.5), 1.8, 6.5, 0.88, this.r(0.03, 0.05), ground);
  }

  /**
   * Damaged, burning and burnt-out vehicle smoke and fire (called per frame, fx/puffs.ts PuffLayer.vehicle), at its bonnet
   * (its middle once wrecked) moving at (vx, vz); `own`: the car the player drives. `wreckAge`: seconds since it blew up, or -1 when it has not.
   */
  vehicleSmoke(x: number, y: number, z: number, condition: number, burning: boolean, wreck: boolean, dt: number, wreckAge = -1, vx = 0, vz = 0, ground = this.groundAt(x, y, z), own = false): void {
    this.puffs.vehicle(x, y, z, condition, burning, wreck, dt, wreckAge, vx, vz, this.budget.plumeRate, ground, own);
  }

  /** The vehicle the player drives (its position), which smoke between it and the lens thins out before; null on foot. */
  seeThrough(car: { x: number; y: number; z: number } | null): void {
    this.puffs.seeThrough(car);
  }

  /** Whether the tyres are on bare earth or sand at this height. */
  bareGround(x: number, z: number, levelY?: number): boolean {
    return dustAt(this.world, x, z, this.tmpColor, levelY);
  }

  /** Dust off unpaved ground unless it is wet, and exhaust when pulling away. */
  driving(v: Vehicle, dt: number, wet = false): void {
    this.puffs.driving(v, wet ? null : this.world, dt, this.budget.plumeRate);
  }

  /**
   * Lends the explosion light to a fire at (x, y, z) for this frame, while no explosion flash needs it (a fire needs no
   * light of its own, so the scene's light count, and every shader, stays as it was). Returns whether it took it.
   */
  fireLight(x: number, y: number, z: number, intensity: number): boolean {
    if (this.flashFresh || this.flashLife > 0) return false;
    this.flash.position.set(x, y, z);
    this.flash.intensity = intensity;
    return true;
  }

  /**
   * Burning ground (a patch of a molotov's fire, radius r) or a person on fire (a small r) at (x, y, z): flames licking up
   * from points across it, and a little dark smoke. `strength` 0..1 thins the flames as the patch dies down.
   */
  groundFire(x: number, y: number, z: number, r: number, dt: number, strength = 1): void {
    this.puffs.groundFire(x, y, z, r, dt, strength, this.budget.plumeRate);
  }

  /**
   * Sparks of metal grinding on a wall or another car, thrown along (vx, vz): streaks along their flight on screen,
   * white-hot past the bloom threshold at first (SPARK_GLOW), cooling to orange, short-lived.
   */
  sparks(x: number, y: number, z: number, n: number, vx = 0, vz = 0): void {
    for (let i = 0; i < n; i++) {
      this.glow.emit(x + this.r(-0.15, 0.15), y + this.r(-0.1, 0.15), z + this.r(-0.15, 0.15), vx + this.r(-1.5, 1.5), this.r(1, 4.5), vz + this.r(-1.5, 1.5), this.r(0.25, 0.45), this.r(0.35, 0.5), 0.12, 0xfff4cc, 0xff7a14, 1, 14, 0.8, 0, SPARK_STRETCH, 0, SPARK_STYLE);
    }
  }

  /**
   * Sparks for a vehicle scraping at (x, y, z) at `speed`: more the faster it grinds. They are shed along the body face
   * the contact is on, behind the contact, and trail the sliding motion along that face at about half its speed, so
   * they stream out behind the vehicle instead of dying under its body (or inside it when it slides sideways).
   */
  scrapeSparks(v: Vehicle, x: number, y: number, z: number, speed: number): void {
    const n = Math.round(Math.min(24, Math.max(4, speed / 1.2)));
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const ox = x - v.pos.x;
    const oz = z - v.pos.z;
    const along = ox * fx + oz * fz;
    const across = ox * fz - oz * fx;
    // Outward normal of the face the contact is on: a side (local +-X) or an end.
    const onSide = Math.abs(across) / v.halfW > Math.abs(along) / v.halfL;
    const nx = onSide ? fz * Math.sign(across) : fx * Math.sign(along);
    const nz = onSide ? -fx * Math.sign(across) : fz * Math.sign(along);
    // Only the sliding part of the velocity, along that face.
    const vn = v.vel.x * nx + v.vel.z * nz;
    const tx = v.vel.x - vn * nx;
    const tz = v.vel.z - vn * nz;
    const tl = Math.hypot(tx, tz);
    const reach = onSide ? v.halfL : v.halfW;
    for (let i = 0; i < n; i++) {
      const back = tl > 1e-3 ? this.r(0.3, 1) * reach : 0;
      const k = this.r(0.45, 0.75);
      this.sparks(x - (back * tx) / (tl || 1), y + this.r(0, 0.2), z - (back * tz) / (tl || 1), 1, tx * k, tz * k);
    }
  }

  /** A burst of `n` light blue glass fragments from a smashed window or lamp, thrown on at (vx, vz). */
  glassShards(x: number, y: number, z: number, n = 16, vx = 0, vz = 0): void {
    for (let i = 0; i < n; i++) {
      const on = this.r(0.4, 1.1);
      this.smoke.emit(x + this.r(-0.35, 0.35), y + this.r(0, 0.45), z + this.r(-0.35, 0.35), vx * on + this.r(-3, 3), this.r(1.5, 4.5), vz * on + this.r(-3, 3), this.r(0.5, 0.95), this.r(0.03, 0.08), 0.03, 0xe4f4ff, 0x9fc8e6, 0.95, 9, 0.6, this.r(-9, 9), this.r(1, 2), undefined, CHIP_STYLE);
    }
  }

  /**
   * A vehicle's blow of `strength` m/s at (x, y, z): chips of its paint and broken trim fly on the way it was going, a flash
   * of sparks where metal met metal, and dust knocked off both; as many as the blow was hard.
   */
  crash(v: Vehicle, x: number, y: number, z: number, strength: number): void {
    const hard = Math.min(1, (strength - 4) / 20);
    if (hard <= 0) return;
    // (The sim has already taken the speed: what flies goes the way the car pushed, out past the contact.)
    const dx = x - v.pos.x;
    const dz = z - v.pos.z;
    const d = Math.hypot(dx, dz);
    const ox = d > 0.3 ? dx / d : 0;
    const oz = d > 0.3 ? dz / d : 0;
    const on = strength * 0.28;
    for (let i = Math.round(8 + 34 * hard); i > 0; i--) {
      const paint = this.r(0, 1) < 0.45;
      const k = this.r(-0.5, 1);
      const color = paint ? v.color : 0x1b1c1e;
      const size = this.r(0.05, 0.15);
      this.smoke.emit(x + this.r(-0.3, 0.3), y + this.r(-0.2, 0.35), z + this.r(-0.3, 0.3), v.vel.x * 0.5 + ox * on * k + this.r(-2.5, 2.5), this.r(1.5, 3.5 + 3 * hard), v.vel.z * 0.5 + oz * on * k + this.r(-2.5, 2.5), this.r(0.6, 1.1), size, size, color, color, 1, 11, 0.4, this.r(-14, 14), this.r(1, 2), undefined, CHIP_STYLE);
    }
    if (strength > 7) this.sparks(x, y - 0.1, z, Math.round(22 * hard), v.vel.x * 0.5 + ox * 2, v.vel.z * 0.5 + oz * 2);
    this.puffs.burst(x, y, z, this.groundAt(x, y, z));
  }

  /**
   * Knocks 1-3 body parts in the vehicle's colour off a hard crash at (x, y, z): bumpers and the hood from the ends,
   * mirrors from the sides. Crushed off between the car and what it hit, they squeeze out from the contact sideways, up
   * and back towards the car (never into the obstacle) on top of the car's own velocity, then bounce and settle.
   */
  shedParts(v: Vehicle, x: number, y: number, z: number, strength: number, ground: (x: number, z: number) => number, panels = true): void {
    const n = Math.max(1, Math.min(3, 1 + Math.floor((strength - 16) / 7)));
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const dx = x - v.pos.x;
    const dz = z - v.pos.z;
    const along = dx * fx + dz * fz;
    const across = dx * fz - dz * fx;
    const end = Math.abs(along) / v.halfL >= Math.abs(across) / v.halfW;
    const kinds: PartKind[] = end ? (along > 0 ? ['bumper', 'hood', 'mirror'] : ['bumper', 'mirror', 'mirror']) : ['mirror', 'bumper', 'mirror'];
    // (A car whose own bumpers and bonnet come loose, carWear, sheds those when they go: shedPanel.)
    if (!panels) kinds.splice(0, 3, 'trim', end ? 'trim' : 'mirror', 'trim');
    // Outward through the hit face (from the centre, or straight up for a hit at the centre, e.g. a landing).
    const hl = Math.hypot(dx, dz);
    const ox = hl > 1e-6 ? dx / hl : 0;
    const oz = hl > 1e-6 ? dz / hl : 0;
    const color = v.destroyed ? BURNT_COLOR : v.color;
    for (let i = 0; i < n; i++) {
      const side = (i % 2 === 0 ? 1 : -1) * this.r(1.5, 4);
      const back = this.r(0.3, 1.5);
      const spin = new THREE.Vector3(this.r(-9, 9), this.r(-6, 6), this.r(-9, 9));
      const px = x + this.r(-0.2, 0.2);
      const pz = z + this.r(-0.2, 0.2);
      const py = Math.max(y + 0.1, ground(px, pz) + 0.3);
      const vx = v.vel.x - oz * side - ox * back + this.r(-0.5, 0.5);
      const vz = v.vel.z + ox * side - oz * back + this.r(-0.5, 0.5);
      this.parts.spawn(PART_SHAPES[kinds[i]!], px, py, pz, vx, this.r(2.5, 5), vz, spin, kinds[i] === 'hood' ? 0.85 : kinds[i] === 'trim' ? this.r(0.25, 0.5) : 1, this.tmpColor.set(kinds[i] === 'trim' ? TRIM_COLOR : color), PART_LIFE, PART_FADE, this.world ?? ground);
    }
  }

  /** A panel of `v` came off at its front or rear `end` (1 or -1): its bonnet or boot `lid`, that wide and long (m), or its bumper. */
  shedPanel(v: Vehicle, lid: readonly [number, number] | null, end: 1 | -1, ground: (x: number, z: number) => number): void {
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const at = end * v.halfL * (lid ? 0.7 : 0.98);
    // A lid flies up over the car and is left behind it; a bumper drops and is run over or pushed ahead.
    const keep = lid ? this.r(0.35, 0.6) : this.r(0.5, 0.8);
    const spin = lid ? new THREE.Vector3(this.r(-5, 5), this.r(-3, 3), this.r(-5, 5)) : new THREE.Vector3(this.r(-2, 2), this.r(-4, 4), this.r(-2, 2));
    const scale = lid ? Math.min(lid[0], (lid[1] / 0.72) * 1.2) : (v.halfW * 1.9) / 1.4;
    const side = this.r(-1.5, 1.5);
    this.parts.spawn(PART_SHAPES[lid ? 'hood' : 'bumper'], v.pos.x + fx * at, v.pos.y + (lid ? v.spec.height * 0.75 : 0.45), v.pos.z + fz * at, v.vel.x * keep + fz * side, lid ? this.r(3, 5) : this.r(0.5, 1.5),
      v.vel.z * keep - fx * side, spin, scale, this.tmpColor.set(v.destroyed ? BURNT_COLOR : mixedPaint(v.color)), PART_LIFE, PART_FADE, this.world ?? ground);
  }

  /**
   * The panel `id` of `v` came off as `piece` (VehicleView.shedPiece): from where it sat, a lid up over the car, a door and a
   * mirror out to their side, a bumper down under the nose.
   */
  throwPiece(v: Vehicle, id: number, piece: { geometry: THREE.BufferGeometry; at: THREE.Vector3 }, body: THREE.Object3D, ground: (x: number, z: number) => number): void {
    const at = body.localToWorld(piece.at);
    const lx = Math.cos(v.heading);
    const lz = -Math.sin(v.heading);
    const side = id === PANEL.doorL || id === PANEL.mirrorL ? 1 : id === PANEL.doorR || id === PANEL.mirrorR ? -1 : 0;
    const lid = id === PANEL.bonnet || id === PANEL.boot;
    const out = side * this.r(1.8, 3.4) + (side ? 0 : this.r(-1.4, 1.4));
    const keep = lid ? this.r(0.35, 0.6) : side ? this.r(0.55, 0.8) : this.r(0.5, 0.8);
    const up = lid ? this.r(3, 5) : side ? this.r(1.2, 2.4) : this.r(0.4, 1.3);
    const spin = new THREE.Vector3(this.r(-4, 4), this.r(-4, 4), side ? side * this.r(-6, -2) : this.r(-3, 3));
    this.parts.throwOwn(piece.geometry, body.getWorldQuaternion(new THREE.Quaternion()), at.x, at.y, at.z, v.vel.x * keep + lx * out, up, v.vel.z * keep + lz * out, spin,
      this.tmpColor.set(v.destroyed ? BURNT_COLOR : mixedPaint(v.color)), lid || id === PANEL.doorL || id === PANEL.doorR, PART_LIFE, PART_FADE, this.world ?? ground);
  }

  /** See PuffLayer.softBy. */
  softBy(car: Vehicle | null): void {
    this.puffs.softBy(car);
  }

  /** Vehicles run over what lies on the road. */
  rollOver(cars: readonly Vehicle[]): void {
    this.parts.rollOver(cars);
  }

  /** Called as a part knocked off a car meets the road or a wheel. */
  set onKnock(f: (x: number, y: number, z: number, speed: number, sheet: boolean) => void) {
    this.parts.onKnock = f;
  }

  /** Steam from a broken radiator at (x, y, z), `hard` 0..1, carried on at (vx, vz). */
  steam(x: number, y: number, z: number, hard: number, vx: number, vz: number, dt: number, ground: number): void {
    this.puffs.steam(x, y, z, hard, vx, vz, dt, ground);
  }

  get partCount(): number {
    return this.parts.active;
  }

  /** White vapour rising from a mug or drifting away from a stovepipe. */
  vapour(x: number, y: number, z: number, dt: number, stack: boolean): void {
    for (let i = this.count(stack ? 7 : 9, dt); i > 0; i--) {
      if (stack) {
        this.smoke.emit(x, y, z, this.r(0.74, 1.23), this.r(1.45, 2.14), -0.34, this.r(4.9, 7.2), 0.54, 5.2, 0xb6b0a7, 0x9eb0c1, 0.23, 0.5);
      } else {
        this.smoke.emit(x, y + 0.013, z, this.r(-0.026, 0.023), this.r(0.15, 0.26), 0, this.r(0.85, 1.45), 0.036, 0.154, 0xffebd1, 0xf4e7e1, 0.19, 0.4);
      }
    }
  }

  tireSmoke(x: number, y: number, z: number, hard = 0.5, vx = 0, vz = 0, lit = 0, tail = 0): void {
    this.puffs.tyre(x, y, z, this.world, hard, vx, vz, lit, tail);
  }

  /** The lit end of a cigarette for this frame, brighter as he draws on it (0..1). */
  ember(x: number, y: number, z: number, draw: number): void {
    this.glow.emit(x, y, z, 0, 0, 0, 0.03, 0.022 + 0.016 * draw, 0.02 + 0.014 * draw, 0xff7a28, 0xff4a10, 0.55 + 0.45 * draw);
  }

  /** One puff of a plume the countryside lets off (render/country/life): crop spray, the combine's dust. On the smoke layer, in the scene's light. */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size0: number, size1: number, color0: number, color1: number, alpha: number, gravity: number, drag: number): void {
    this.smoke.emit(x, y, z, vx, vy, vz, life, size0, size1, color0, color1, alpha, gravity, drag);
  }

  /** A few threads of water follow the local swimmer up the rail or onto the beach. */
  runoff(c: Character, avatars: Pick<AvatarCrowd, 'jointsOf'>, sea: SeaWaveUniforms, dt: number): void {
    if (!(dt > 0)) return;
    if (c.state === 'swimming') {
      this.waterExit = 'soaked';
      return;
    }
    if (this.waterExit === 'dry') return;
    const climb = c.state === 'entering' && c.enterTarget?.spec.class === 'boat' && boardsFromWater(c.pos.y);
    const shore = c.state === 'normal' && c.pos.y <= WATER_Y + 0.4;
    if ((!climb && !shore) || this.tierName === 'low' || this.tierName === 'software') {
      this.waterExit = 'dry';
      return;
    }
    const joints = avatars.jointsOf(c);
    if (!joints) return;
    const hip = joints[PELVIS]!;
    const surface = WATER_Y + seaHeightAt(sea, hip.x, hip.z);
    const drain = climb ? 0.7 : 1.55;
    for (const d of this.cuffs) {
      const p = joints[d.bone]!;
      const y = p.y - (d.bone < LEGS[0] ? 0.055 : 0.09);
      const h = y - surface;
      if (h < 0.025 || this.waterExit === 'soaked') {
        if (d.age || this.waterExit === 'soaked') d.acc = this.r(0, 0.85);
        d.age = 0;
        d.prev.copy(p);
        if (h < 0.025) continue;
      }
      if (d.age >= drain) continue;
      d.acc += dt * (climb ? 21 : 14) * (1 - (d.age + dt * 0.5) / drain);
      d.age += dt;
      if (d.acc >= 1) {
        d.acc %= 1;
        // A little of the swinging limb's velocity, then gravity. Fade by the time the bead hits the sea.
        const vx = clamp((p.x - d.prev.x) * 0.4 / dt, -1.6, 1.6) + this.r(-0.2, 0.2);
        const vz = clamp((p.z - d.prev.z) * 0.4 / dt, -1.6, 1.6) + this.r(-0.2, 0.2);
        const vy = clamp((p.y - d.prev.y) * 0.3 / dt, -0.55, 0.68) - this.r(0.14, 0.44);
        const life = Math.min(0.38, (vy + Math.sqrt(vy * vy + 19.6 * h)) / 9.8);
        this.smoke.emit(p.x + this.r(-0.04, 0.04), y, p.z + this.r(-0.04, 0.04), vx, vy, vz,
          life, this.r(0.044, 0.081), 0.025, 0xf4fcff, 0xc3e8f6, 0.88, 9.8, 0.2, 0, 3.25, 0, DROPLET_STYLE);
      }
      d.prev.copy(p);
    }
    this.waterExit = 'draining';
  }

  /** A hand entering the water throws a few small droplets, without the mist and column of a full splash. */
  swimDrops(x: number, y: number, z: number, outX = 0, outZ = 0): void {
    for (let i = 0; i < 11; i++) {
      // A low fan thrown outward. Each bead fades by the time it drops back to the surface.
      const rise = this.r(0.8, 1.9);
      const vx = outX * 0.5 + this.r(-0.7, 0.7);
      const vz = outZ * 0.5 + this.r(-0.7, 0.7);
      this.smoke.emit(x + vx * 0.04, y + 0.012, z + vz * 0.04, vx, rise, vz, 2 * rise / 9.8, this.r(0.045, 0.085), 0.014, 0xffffff, 0xc9e8f0, 0.86, 9.8, 0.2, 0, 2.5, 0, DROPLET_STYLE);
    }
  }

  /**
   * Something hit the water at (x, y, z) (`big` true: a car or a crash, false: a person): a crown of droplets streaking
   * out and falling back, a mist puff, and a foam ring spreading on the surface. On the smoke layer, in the scene's light.
   */
  splash(x: number, y: number, z: number, size: boolean | SplashSize): void {
    const kind: SplashSize = size === true ? 'big' : size === false ? 'body' : size;
    const p = SPLASH[kind];
    const k = p.k;
    const body = kind === 'body';
    for (let i = 0; i < p.drops; i++) {
      const a = this.r(0, Math.PI * 2);
      const out = this.r(0.8, 2.6) * k;
      const r0 = this.r(0.05, 0.25) * k;
      this.smoke.emit(x + Math.cos(a) * r0, y + 0.05, z + Math.sin(a) * r0, Math.cos(a) * out, this.r(2.5, 5.5) * Math.sqrt(k), Math.sin(a) * out, this.r(0.45, 0.85), this.r(0.07, 0.12) * k, 0.05, 0xffffff, 0xd6eaf4, 0.85, 9.8, 0.4, 0, 4, 0, DROPLET_STYLE);
    }
    if (kind !== 'small') {
      // A swimmer throws up short streaks of spray. A car drives a broad column into the air.
      const n = body ? 8 : 18;
      for (let i = 0; i < n; i++) {
        this.smoke.emit(x + this.r(-0.4, 0.4) * k, y + 0.1, z + this.r(-0.4, 0.4) * k,
          this.r(-1, 1), this.r(3, 6.5) * k, this.r(-1, 1), this.r(0.6, 1.1),
          0.25 * k, (body ? 0.48 : 0.7) * k, 0xffffff, 0xcfe8f5, 0.75, 12, 0.3,
          0, body ? 2.3 : 1, undefined, body ? DROPLET_STYLE : undefined);
      }
    }
    // Settle before the swim camera comes in over his head. A metre of lingering
    // mist filled over half the screen long after the last droplets landed.
    const mist = body ? 0.42 : 1;
    for (let i = 0; i < p.mist; i++) {
      this.smoke.emit(x + this.r(-0.3, 0.3) * k, y + this.r(0.1, 0.4) * k, z + this.r(-0.3, 0.3) * k,
        this.r(-0.4, 0.4), this.r(0.3, 0.9), this.r(-0.4, 0.4), this.r(1.2, 2) * mist,
        0.4 * k, 1.8 * k * mist, 0xf2f8fb, 0xdfeaf0, 0.28 * mist, 0, 1.2, this.r(-0.3, 0.3));
    }
    this.foam.add(x, z, p.ring, p.ringLife);
  }

  /** A blast on the water: a white column, a ring of spray, a drifting cloud of mist and a wide foam ring. */
  private waterPlume(x: number, y: number, z: number, s: number): void {
    for (let i = 0; i < 34; i++) {
      const a = this.r(0, Math.PI * 2);
      const r0 = this.r(0, 1.2) * s;
      this.smoke.emit(x + Math.cos(a) * r0, y + this.r(0, 1.5) * s, z + Math.sin(a) * r0, this.r(-1.2, 1.2), this.r(8, 17) * s, this.r(-1.2, 1.2), this.r(1.3, 2.3), this.r(0.6, 1) * s, this.r(1.8, 3) * s, 0xffffff, 0xd9e9f2, 0.85, 9.8, 0.5, this.r(-0.5, 0.5));
    }
    this.splash(x, y, z, 'plume');
    for (let i = 0; i < 40; i++) {
      const a = this.r(0, Math.PI * 2);
      const out = this.r(5, 11) * s;
      this.smoke.emit(x + Math.cos(a) * 0.8 * s, y + 0.2, z + Math.sin(a) * 0.8 * s, Math.cos(a) * out, this.r(3, 7) * s, Math.sin(a) * out, this.r(0.7, 1.2), this.r(0.14, 0.22) * s, 0.1, 0xffffff, 0xd2e4ee, 0.8, 9.8, 0.3, 0, 5, 0, DROPLET_STYLE);
    }
    for (let i = 0; i < 12; i++) {
      this.smoke.emit(x + this.r(-2.5, 2.5) * s, y + this.r(1, 6) * s, z + this.r(-2.5, 2.5) * s, this.r(-1, 1), this.r(0.4, 1.4), this.r(-1, 1), this.r(2.8, 4.2), this.r(2, 3) * s, this.r(6, 9) * s, 0xeef5f9, 0xd8e3ea, 0.32, -0.1, 0.6, this.r(-0.3, 0.3));
    }
  }

  /**
   * Spray off the wheels and a wake behind a vehicle wading through `depth` m of water (from WADE_MIN until it floods),
   * whose surface is at `surfaceY`. Both grow with its speed and with the depth. The spray is thrown out and up from
   * each wheel (back from the trailing ones) and trails the vehicle; the wake is foam spreading out on the surface from
   * its trailing end (its nose when it reverses), in flat sprites. Each particle starts somewhere along the way its
   * wheel went this frame, so the trail is even at any frame rate. On the smoke layer: in the scene's light.
   */
  wade(v: Vehicle, surfaceY: number, depth: number, dt: number): void {
    const go = clamp((Math.hypot(v.vel.x, v.vel.z) - WADE_MIN_SPEED) / (WADE_FULL_SPEED - WADE_MIN_SPEED), 0, 1);
    if (!(go > 0) || !(dt > 0) || !(depth >= WADE_MIN)) return;
    const deep = clamp((depth - WADE_MIN) / (WADE_MAX - WADE_MIN), 0, 1);
    const k = go * (0.25 + 0.75 * deep);
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    // The vehicle's left (its local +X).
    const lx = fz;
    const lz = -fx;
    // 1 going forwards, -1 reversing: the end it leaves behind.
    const dir = v.vel.x * fx + v.vel.z * fz < 0 ? -1 : 1;
    const along = v.halfL * 0.62;
    const across = v.halfW - 0.18;
    for (const front of [1, -1]) {
      for (const side of [1, -1]) {
        const wx = v.pos.x + fx * along * front + lx * across * side;
        const wz = v.pos.z + fz * along * front + lz * across * side;
        for (let n = this.count(WADE_SPRAY_RATE * k, dt); n > 0; n--) {
          const lag = this.r(0, dt);
          const out = this.r(0.6, 2.2) * (0.5 + 0.5 * k);
          const up = this.r(1.2, 3.4) * (0.45 + 0.75 * k);
          // The trailing wheels' rooster tail.
          const tail = front === dir ? 0 : this.r(0.5, 2) * dir;
          this.smoke.emit(
            wx - v.vel.x * lag + this.r(-0.15, 0.15),
            surfaceY + 0.05,
            wz - v.vel.z * lag + this.r(-0.15, 0.15),
            v.vel.x * 0.5 + lx * side * out - fx * tail,
            up,
            v.vel.z * 0.5 + lz * side * out - fz * tail,
            this.r(0.3, 0.6),
            0.1,
            0.3 + 0.25 * k,
            0xf4faff,
            0xd0e6f2,
            0.35 + 0.2 * k,
            9.8,
            0.8,
            0,
            1,
            this.r(0, Math.PI * 2),
          );
        }
      }
    }
    for (const side of [1, -1]) {
      const cx = v.pos.x - fx * dir * (v.halfL + 0.3) + lx * v.halfW * 0.8 * side;
      const cz = v.pos.z - fz * dir * (v.halfL + 0.3) + lz * v.halfW * 0.8 * side;
      for (let n = this.count(WADE_WAKE_RATE * k, dt); n > 0; n--) {
        const lag = this.r(0, dt);
        const out = this.r(0.4, 1.3) * (0.4 + 0.6 * k);
        // Four times wider than tall and level on screen: foam lying on the water.
        this.smoke.emit(
          cx - v.vel.x * lag + this.r(-0.2, 0.2),
          surfaceY + 0.06,
          cz - v.vel.z * lag + this.r(-0.2, 0.2),
          v.vel.x * 0.12 + lx * side * out,
          0,
          v.vel.z * 0.12 + lz * side * out,
          this.r(0.9, 1.5),
          0.6,
          1.2 + 1.0 * deep,
          0xeef7fb,
          0xd6e8f0,
          0.22 + 0.2 * deep,
          0,
          1.4,
          0,
          4,
          0,
        );
      }
    }
  }

  /**
   * The wake of a boat under way over a sea whose surface is `surfaceY` here: its trail and Kelvin wake (BoatWakes),
   * foam spreading from its stern (its bow when it backs), spray thrown out and up off the bow, and a mist tail behind it
   * at speed. All grow with its speed (boatWakeLevel). Rising foam and spray on the smoke layer, so in the scene's light;
   * the layer and the wakes are fixed pools, so nothing is allocated here.
   */
  boatWake(v: Pick<Vehicle, 'pos' | 'vel' | 'heading' | 'id' | 'halfL' | 'halfW'>, surfaceY: number, dt: number, floatSide = 0): void {
    const speed = Math.hypot(v.vel.x, v.vel.z);
    const k = boatWakeLevel(speed);
    if (!(k > 0)) return;
    this.wakeBoatsOpen++;
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const lx = fz;
    const lz = -fx;
    // 1 going forwards, -1 backing: which end trails.
    const dir = v.vel.x * fx + v.vel.z * fz < 0 ? -1 : 1;
    const hl = v.halfL;
    const hw = v.halfW;
    // The trail and Kelvin wake run back from the trailing end along the way the boat is going (paused too, so the
    // trail keeps its head at the stern).
    // A float planes on its forward keel. Its upswept tail rides clear of the water.
    const stern = hl * (floatSide ? 0.27 : 0.92);
    this.wakes.feed(v.id, v.pos.x - fx * dir * stern, v.pos.z - fz * dir * stern, v.vel.x / speed, v.vel.z / speed, speed, k, hw, floatSide);
    if (!(dt > 0)) return;
    const y = surfaceY + 0.06;
    let n = 0;
    for (const side of [1, -1, 0]) {
      const sx = v.pos.x - fx * dir * stern + lx * hw * 0.7 * side;
      const sz = v.pos.z - fz * dir * stern + lz * hw * 0.7 * side;
      for (let c = this.count(BOAT_FOAM_RATE * k * (side === 0 ? 1 : 0.7), dt); c > 0; c--, n++) {
        const lag = this.r(0, dt);
        // The ribbon already covers the surface. Throw the tips of its
        // bubbles out and up, then let them settle before the next swell.
        const out = this.r(0.5, 2.2) * (0.4 + 0.6 * k);
        const rise = this.r(0.55, 1.5) * (0.45 + 0.55 * k);
        this.smoke.emit(
          sx - v.vel.x * lag + this.r(-0.2, 0.2), y, sz - v.vel.z * lag + this.r(-0.2, 0.2),
          v.vel.x * 0.17 + lx * side * out, rise, v.vel.z * 0.17 + lz * side * out,
          2 * rise / 5, 0.08, hw * (0.36 + 0.34 * k), 0xf2f9fc, 0xd6e8f0, 0.12 + 0.12 * k, 5, 1.2, 0, 1.8, 0, DROPLET_STYLE,
        );
      }
    }
    for (const side of [1, -1]) {
      const bx = v.pos.x + fx * dir * hl * (floatSide ? 0.36 : 0.75) + lx * hw * 0.9 * side;
      const bz = v.pos.z + fz * dir * hl * (floatSide ? 0.36 : 0.75) + lz * hw * 0.9 * side;
      for (let c = this.count(BOAT_SPRAY_RATE * k, dt); c > 0; c--, n++) {
        const lag = this.r(0, dt);
        const out = this.r(1, 2.8) * (0.5 + 0.5 * k);
        this.smoke.emit(bx - v.vel.x * lag + this.r(-0.1, 0.1), y, bz - v.vel.z * lag + this.r(-0.1, 0.1), v.vel.x * 0.45 + lx * side * out, this.r(1.8, 4) * (0.5 + 0.5 * k), v.vel.z * 0.45 + lz * side * out, this.r(0.4, 0.75), 0.07 + 0.05 * k, 0.04, 0xffffff, 0xd6eaf4, 0.7, 9.8, 0.5, 0, 4, 0, DROPLET_STYLE);
      }
    }
    if (k > 0.45) {
      const tx = v.pos.x - fx * dir * (stern + 0.2);
      const tz = v.pos.z - fz * dir * (stern + 0.2);
      for (let c = this.count(BOAT_TAIL_RATE * (k - 0.45), dt); c > 0; c--, n++) {
        const lag = this.r(0, dt);
        const side = this.r(-1, 1);
        const out = side * 1.8;
        this.smoke.emit(
          tx - v.vel.x * lag + lx * hw * side, y, tz - v.vel.z * lag + lz * hw * side,
          v.vel.x * 0.35 + lx * out, this.r(1.5, 3.2) * k, v.vel.z * 0.35 + lz * out,
          this.r(0.4, 0.75), 0.11, 0.48 + 0.54 * k, 0xf4faff, 0xdce9f0, 0.17, 5, 1, 0, 1.65, 0, DROPLET_STYLE,
        );
      }
    }
    this.wakeSpritesOpen += n;
  }

  /**
   * Spray thrown up behind the rear wheels of a car driving on a wet road (`wet` 0..1): none below TYRE_SPRAY_SPEED,
   * growing with speed to TYRE_SPRAY_FULL and with wetness. A fine mist on the smoke layer, so in the scene's light.
   */
  tyreSpray(v: Vehicle, wet: number, dt: number): void {
    const speed = Math.hypot(v.vel.x, v.vel.z);
    const k = clamp((speed - TYRE_SPRAY_SPEED) / (TYRE_SPRAY_FULL - TYRE_SPRAY_SPEED), 0, 1) * clamp(wet, 0, 1);
    if (!(k > 0) || !(dt > 0)) return;
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const lx = fz;
    const lz = -fx;
    // The wheels trailing the motion (the front ones when reversing).
    const back = v.vel.x * fx + v.vel.z * fz < 0 ? 1 : -1;
    const along = v.halfL * 0.62 * back;
    const across = v.halfW - 0.18;
    const ux = v.vel.x / speed;
    const uz = v.vel.z / speed;
    for (const side of [1, -1]) {
      const wx = v.pos.x + fx * along + lx * across * side;
      const wz = v.pos.z + fz * along + lz * across * side;
      for (let n = this.count(TYRE_SPRAY_RATE * k, dt); n > 0; n--) {
        const lag = this.r(0, dt);
        const out = this.r(0.2, 1.2);
        this.smoke.emit(
          wx - v.vel.x * lag + this.r(-0.15, 0.15),
          v.pos.y + 0.12,
          wz - v.vel.z * lag + this.r(-0.15, 0.15),
          v.vel.x * 0.35 - ux * this.r(1, 3) + lx * side * out,
          this.r(0.6, 1.8) * (0.5 + 0.5 * k),
          v.vel.z * 0.35 - uz * this.r(1, 3) + lz * side * out,
          this.r(0.45, 0.9),
          0.25,
          1.1 + 0.9 * k,
          0xe6edf2,
          0xc8d2da,
          0.20 + 0.18 * k,
          1.5,
          1.6,
          this.r(-0.5, 0.5),
        );
      }
    }
  }

  /** How many particles `rate` a second makes over dt: its whole part, and one more with the chance of the rest. */
  private count(rate: number, dt: number): number {
    const n = rate * dt;
    const whole = Math.floor(n);
    return whole + (this.rng.next() < n - whole ? 1 : 0);
  }

  hydrantSpray(x: number, y: number, z: number): void {
    this.sprays.push({ x, y, z, t: 12, acc: 0 });
  }

  /** A trunk splitting at the bumper, then its crown striking the ground. Both use the live tree's transform. */
  treeContact(tree: Prop, crown: THREE.Vector3, dx: number, dz: number, landed: boolean): void {
    if (this.eyeKnown && this.eye.distanceToSquared(crown) > 130 * 130) return;
    const rate = this.budget.plumeRate;
    if (!landed) {
      // Larger splits tumble and settle on the slope. Small chips fan out across the bonnet.
      const large = Math.round(6 * rate);
      const count = Math.round(24 * rate);
      const ground = this.world ?? (() => tree.y);
      for (let i = 0; i < 4; i++) {
        this.smoke.emit(tree.x, tree.y + 0.68, tree.z, this.r(-2, 2), this.r(0.9, 2.4), this.r(-2, 2), this.r(0.42, 0.85), 0.28, 1.4, 0x976037, 0x54361b, 0.4, 1, 1.5);
      }
      for (let i = 0; i < count; i++) {
        const across = (i % 2 ? 1 : -1) * this.r(1.6, 5.4);
        const along = this.r(-2, 4.5);
        const vx = dx * along + dz * across;
        const vz = dz * along - dx * across;
        const y = tree.y + this.r(0.48, 1.05);
        const up = this.r(1.2, 5.7);
        if (i < large) {
          const spin = this.tmpSpin.set(this.r(-12, 12), this.r(-10, 10), this.r(-15, 15));
          const tint = this.tmpColor.set(i % 3 ? 0xeab56d : 0x996739);
          this.parts.spawn('splinter', tree.x, y, tree.z, vx, up, vz, spin, this.r(0.52, 1.1), tint, this.r(3.5, 5), 0.75, ground);
        } else {
          this.smoke.emit(tree.x, y, tree.z, vx * 1.3, up, vz * 1.3, this.r(0.48, 0.9), this.r(0.09, 0.24), 0.05, 0xd08a40, 0x4d2811, 1, 11, 0.8, this.r(-15, 15), 4);
        }
      }
    }

    const { x, y, z } = crown;
    const ground = landed ? this.groundAt(x, y, z) : tree.y;
    if (landed && (this.world?.waterDepth?.(x, z) ?? 0) <= 0) this.puffs.burst(x, ground + 0.35, z, ground);
    const needles = tree.kind === 'pine' || tree.kind === 'cypress';
    const palm = tree.kind === 'palm';
    const radius = (tree.maple ? 3.1 : needles ? 1 : 1.5) * tree.scale;
    const count = Math.round((landed ? 52 : 28) * rate);
    for (let i = 0; i < count; i++) {
      const a = this.r(0, Math.PI * 2);
      const ax = Math.sin(a), az = Math.cos(a);
      const r = radius * this.r(0.35, 1);
      const speed = landed ? this.r(2.5, 7.5) : this.r(0.6, 2.7);
      const up = landed ? this.r(1.4, 5.5) : this.r(-1.1, 0.6);
      const high = landed ? ground + this.r(0.3, 1.1) : y + this.r(-0.8, 0.8);
      const life = landed ? this.r(0.9, 1.6) : 0.65 + (high - ground) * this.r(0.28, 0.46);
      const size = this.r(0.10, 0.2) * (palm ? 1.6 : tree.maple ? 1.3 : 1);
      const tint = needles ? 0x112407 : i % 4 ? 0x273a08 : 0x7c6813;
      this.smoke.emit(x + ax * r, high, z + az * r, ax * speed + dx, up, az * speed + dz, life, size, size * 0.76, tint, 0x18220a, 1,
        landed ? 7.8 : 4.7, 1.5, this.r(-11, 11), needles ? 4 : palm ? 3 : 1.4, a, LEAF_STYLE);
    }
  }

  /** Bits thrown up from (x, y, z) and falling back: grey by default (a knocked lamp), in any colour (a smashed pumpkin). */
  debris(x: number, y: number, z: number, color0 = 0x555555, color1 = 0x333333): void {
    for (let i = 0; i < 8; i++) this.smoke.emit(x, y + 0.8, z, this.r(-3, 3), this.r(2, 5), this.r(-3, 3), this.r(0.4, 0.8), 0.12, 0.08, color0, color1, 1, 16);
    this.puffs.burst(x, y, z, this.groundAt(x, y, z));
  }

  /** Every drawn lobe of the live fireballs: world centre, quad size, heat and opacity. */
  liveLobes(): Array<{ x: number; y: number; z: number; size: number; heat: number; alpha: number; age: number }> {
    const out: Array<{ x: number; y: number; z: number; size: number; heat: number; alpha: number; age: number }> = [];
    for (const f of this.fireballs) {
      for (const l of f.lobes) {
        const s = lobeAt(l, f.R, f.age, this.lobe);
        if (s.alpha > 0.002 && s.size > 0) out.push({ x: f.x + s.x, y: f.y + s.y, z: f.z + s.z, size: s.size, heat: s.heat, alpha: s.alpha, age: f.age });
      }
    }
    return out;
  }

  /** Ages the fireballs and hands this frame's lobes to the puff layer. */
  private updateFireballs(dt: number): void {
    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const f = this.fireballs[i]!;
      // Drawn at its very start on its first frame, whatever the frame time.
      if (f.fresh) {
        if (dt > 0) f.fresh = false;
      } else {
        f.age += dt;
      }
      if (f.age >= FIREBALL_LIFE) {
        this.fireballs.splice(i, 1);
        this.fireballPool.push(f);
        continue;
      }
      for (const l of f.lobes) {
        const s = lobeAt(l, f.R, f.age, this.lobe);
        if (s.alpha <= 0.002 || s.size <= 0) continue;
        const d = this.puffs.push();
        if (!d) return;
        d.x = f.x + s.x;
        d.y = f.y + s.y;
        d.z = f.z + s.z;
        d.size = s.size;
        d.rot = s.rot;
        d.heat = s.heat;
        d.alpha = s.alpha;
        d.seed = l.seed;
        d.r = l.grey;
        d.g = l.grey * 0.96;
        d.b = l.grey * 0.92;
        d.ground = f.ground;
      }
    }
  }

  update(dt: number, now: number, eye: THREE.Vector3 | null = null): void {
    if (eye) {
      this.eye.copy(eye);
      this.eyeKnown = true;
    }
    this.time = now;
    this.updateGunfire(dt);
    this.flashes.update(dt);
    this.casings.update(dt, this.world);
    this.marks.update(now);
    for (let i = this.sprays.length - 1; i >= 0; i--) {
      const s = this.sprays[i]!;
      s.t -= dt;
      if (s.t <= 0) {
        this.sprays.splice(i, 1);
        continue;
      }
      // A fixed rate (3 per frame at 60 Hz) rather than per call: nothing while paused, same at any frame rate.
      s.acc += dt * 180;
      for (; s.acc >= 1; s.acc--) this.smoke.emit(s.x + this.r(-0.1, 0.1), s.y + 0.6, s.z + this.r(-0.1, 0.1), this.r(-0.8, 0.8), this.r(7, 10), this.r(-0.8, 0.8), this.r(1, 1.6), 0.2, 0.7, 0xffffff, 0xd8ecf8, 0.75, 9, 0.1);
    }
    this.wakeBoats = this.wakeBoatsOpen;
    this.wakeSprites = this.wakeSpritesOpen;
    this.wakeBoatsOpen = this.wakeSpritesOpen = 0;
    this.followMuzzle(dt);
    this.fireworks.update(dt);
    this.notes.update(dt, this.world, WIND_X, WIND_Z);
    this.glow.update(dt, 1);
    this.smoke.update(dt, 1);
    this.updateFireballs(dt);
    this.puffs.update(dt, eye);
    this.scorch.update(dt);
    this.parts.update(dt, this.puffs);
    this.foam.update(dt);
    this.wakes.update(now);
    this.tracers.update(dt);
    this.skids.update(now);
    if (this.flashFresh) {
      if (dt > 0) this.flashFresh = false;
    } else if (this.flashLife > 0) {
      this.flashLife -= dt;
      this.flash.intensity *= Math.exp(-8 * dt);
      if (this.flashLife <= 0) this.flash.intensity = 0;
    }
    if (this.muzzleFresh) {
      if (dt > 0) this.muzzleFresh = false;
    } else if (this.muzzleAge < FLASH_LIFE) {
      // Fades with the flash sprites (quadratically, so the second frame is already well down).
      this.muzzleAge += dt;
      const k = Math.max(0, 1 - this.muzzleAge / FLASH_LIFE);
      this.muzzle.intensity = this.muzzlePeak * k * k;
    }
  }

  get particleCount(): number {
    return this.glow.active + this.smoke.active + this.puffs.counts.total;
  }

  /** Fireballs burning now. */
  get fireballCount(): number {
    return this.fireballs.length;
  }

  /** Glow particles (flashes, sparks, fire) drawn this frame. */
  get glowCount(): number {
    return this.glow.active;
  }

  /** Tracer streaks drawn this frame. */
  get tracerCount(): number {
    return this.tracers.active;
  }
}
