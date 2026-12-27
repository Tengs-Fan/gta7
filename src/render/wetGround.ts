// Wet ground: one shader patch, shared by the road, pavement and plaza materials, that darkens them and makes them
// glossy as the sim's wetness rises. In 'full' mode (High, Medium) puddles gather where a world-space noise exceeds
// a threshold that falls as the ground gets wetter, rain rings ripple in them, and cells under a roof (the rain cover
// map) stay dry; 'simple' mode (Low, software) only darkens and smooths. Everything is driven by uniforms, so weather
// and tier changes never rebuild a program. On a software rasteriser the Lambert stand-ins run the same patch, where
// only the darkening has anything to act on.

import * as THREE from 'three';
import type { RGB } from './geo';
import { WET_LIGHTS, type LightSprites, type WetLightUniforms } from './lightSprites';
import { COVER_NONE, RAIN_EXPOSURE_GLSL } from './rainCover';
import { STREET_AT, WET_REFLECTION_GLSL } from './wetReflection';
import { BANK_READ_GLSL, waterMirrorUniforms, type WaterMirrorUniforms } from './waterMirror';
import { CLOUD_NOISE_SIZE, cloudNoiseTexture } from './textures';

export type WetMode = 'full' | 'simple';
type StreetReflection = boolean | 'high';

/** How much albedo full wetness takes off, and a puddle more on top. */
export const WET_DARKEN = 0.6;
const PUDDLE_DARKEN = 0.2;
/** Roughness at full wetness, and in a puddle. */
export const WET_ROUGHNESS = 0.12;
const PUDDLE_ROUGHNESS = 0.03;
/** Soil soaks the water up: it darkens, but only its puddles shine. */
const SOIL_ROUGHNESS = 0.6;
/** Puddles fade in over the first 1 / PUDDLE_FADE_IN of wetness. */
const PUDDLE_FADE_IN = 8;
/** World normal Y. Street grades retain the whole reflection. Water drains off steep slopes and walls. */
const DRAINED = 0.86;
const LEVEL = 0.99;
/** A roof this far above the ground keeps it dry. */
const COVER_CLEARANCE = 0.3;
/** World-space scales and offset of the two puddle-noise samples, and their weights. */
const PUDDLE_UV_A = 0.045;
const PUDDLE_UV_B = 0.13;
const PUDDLE_UV_B_OFFSET = 0.37;

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** CPU mirror of the full-mode shader: ground wetness at height y under a roof at `roof` (COVER_NONE when open). */
export function coverWetness(wet: number, roof: number, y: number): number {
  return roof > y + COVER_CLEARANCE ? 0 : wet;
}

/** CPU mirror of the shader's puddle mask for cover-adjusted wetness wetK, noise n and surface pitch. */
export function puddleMask(wetK: number, n: number, normalY = 1): number {
  const th = 0.8 + (0.6 - 0.8) * smoothstep(0.35, 1, wetK);
  return smoothstep(th, th + 0.05, n) * Math.min(1, wetK * PUDDLE_FADE_IN) * smoothstep(DRAINED, LEVEL, normalY);
}

/** CPU mirror of the gain the shader puts on the rain rings' slope (zero outside puddles or when dry above). */
export function rippleGain(puddle: number, rain: number): number {
  return puddle > 0 && rain > 0.01 ? 1.15 * puddle * rain : 0;
}

/** CPU mirror of the shader's puddle noise at (x, z), sampled bilinearly from the base level of cloudNoiseData(). */
export function puddleNoise(data: Uint8Array, x: number, z: number): number {
  const S = CLOUD_NOISE_SIZE;
  const tex = (u: number, v: number) => {
    const tx = u * S - 0.5;
    const ty = v * S - 0.5;
    const x0 = Math.floor(tx);
    const y0 = Math.floor(ty);
    const fx = tx - x0;
    const fy = ty - y0;
    const at = (i: number, j: number) => data[(((j % S) + S) % S) * S + (((i % S) + S) % S)]! / 255;
    const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
    const bot = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
    return top * (1 - fy) + bot * fy;
  };
  return tex(x * PUDDLE_UV_A, z * PUDDLE_UV_A) * 0.65 + tex(x * PUDDLE_UV_B + PUDDLE_UV_B_OFFSET, z * PUDDLE_UV_B + PUDDLE_UV_B_OFFSET) * 0.35;
}

const VS_PARS = /* glsl */ `
varying vec4 vWetPos;`;

// Store the capacity for standing water in w. Projecting the view-space normal onto world up also works
// on the flat-shaded rocks. A wet wall keeps its darkening and gloss, without a horizontal mirror.
const VS_MAIN = /* glsl */ `
vWetPos = modelMatrix * vec4( transformed, 1.0 );
vWetPos.w = smoothstep( ${DRAINED}, ${LEVEL}, dot( normalize( transformedNormal ), viewMatrix[1].xyz ) );`;

const FS_PARS = (street: StreetReflection): string => /* glsl */ `
uniform float uWet;
uniform float uRainNow;
uniform float uWetTime;
uniform float uWetMode;
uniform sampler2D uPuddleTex;
${RAIN_EXPOSURE_GLSL}
uniform vec4 uWetLightA[ ${WET_LIGHTS} ];
uniform vec4 uWetLightC[ ${WET_LIGHTS} ];
uniform int uWetLightN;
uniform float uWetSoil;
uniform float uWetNight;
${street ? `uniform sampler2D uBankTex;
uniform mat4 uBankView;
uniform float uBankOn;
uniform float uWetDepth;
uniform int uWetReads;
${street === 'high' ? '' : BANK_READ_GLSL}
${WET_REFLECTION_GLSL}` : ''}
varying vec4 vWetPos;
vec2 wetHash( vec2 c ) {
  return fract( sin( vec2( dot( c, vec2( 127.1, 311.7 ) ), dot( c, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 );
}`;

/** After map_fragment: the wetness here, the puddle mask, the ripple slope, and the darkened albedo. */
const FS_ALBEDO = /* glsl */ `
float wetK = 0.0;
float wetPuddle = 0.0;
vec2 wetRipple = vec2( 0.0 );
vec2 wetNoise = vec2( 0.5 );
float wetRipplePulse = 0.0;
if ( uWet > 0.001 ) {
  wetK = uWet * rainExposure(vWetPos.xz, vWetPos.y + ${COVER_CLEARANCE.toFixed(1)});
  if ( uWetMode > 0.5 ) {
    wetNoise = vec2( texture2D( uPuddleTex, vWetPos.xz * ${PUDDLE_UV_A} ).r, texture2D( uPuddleTex, vWetPos.xz * ${PUDDLE_UV_B} + ${PUDDLE_UV_B_OFFSET} ).r );
    float n = dot( wetNoise, vec2( 0.65, 0.35 ) );
    float th = mix( 0.8, 0.6, smoothstep( 0.35, 1.0, wetK ) );
    // Scaled by the cover-adjusted wetness: dry ground under a roof gets no puddle, however high the noise.
    wetPuddle = smoothstep( th, th + 0.05, n ) * min( 1.0, wetK * ${PUDDLE_FADE_IN.toFixed(1)} ) * vWetPos.w;
    if ( wetPuddle > 0.0 && uRainNow > 0.01 ) {
      // Rain rings: one per 0.6 m cell in each of two offset grids, each expanding and fading on its own phase.
      for ( int k = 0; k < 2; k++ ) {
        vec2 q = vWetPos.xz / 0.6 + float( k ) * vec2( 0.5, 0.31 );
        vec2 cell = floor( q );
        vec2 h = wetHash( cell + float( k ) * 17.0 );
        float ph = fract( uWetTime * 1.3 + h.x );
        vec2 dv = fract( q ) - 0.5 - ( h - 0.5 ) * 0.4;
        float dd = length( dv );
        float x = ( dd - ph * 0.3 ) / 0.035;
        float pulse = - x * exp( - x * x );
        wetRipple += dv / max( dd, 0.001 ) * pulse * ( 1.0 - ph );
        wetRipplePulse += abs( pulse ) * ( 1.0 - ph );
      }
      wetRipple *= 1.15 * wetPuddle * uRainNow;
    }
  }
  diffuseColor.rgb *= 1.0 - ${WET_DARKEN} * wetK - ${PUDDLE_DARKEN} * wetPuddle;
  diffuseColor.rgb += vec3( 0.032, 0.044, 0.064 ) * wetRipplePulse * wetPuddle * uRainNow;
}`;

const FS_ROUGHNESS = /* glsl */ `
roughnessFactor = mix( roughnessFactor, mix( ${WET_ROUGHNESS}, ${SOIL_ROUGHNESS}, uWetSoil ), wetK );
roughnessFactor = mix( roughnessFactor, ${PUDDLE_ROUGHNESS}, wetPuddle );`;

/** Water filling the surface's pores flattens WET_FLATTEN of its relief (no glitter off the normal map at roughness 0.12). */
export const WET_FLATTEN = 0.8;

/** In a puddle the water's surface is flat (the texture's relief is under it) but for the ripples. */
const FS_NORMAL = /* glsl */ `
normal = normalize( mix( normal, nonPerturbedNormal, ${WET_FLATTEN} * wetK ) );
if ( wetPuddle > 0.0 ) {
  vec3 wetN = normalize( ( viewMatrix * vec4( normalize( vec3( wetRipple.x, 1.0, wetRipple.y ) ), 0.0 ) ).xyz );
  normal = normalize( mix( normal, wetN, wetPuddle ) );
}`;

/**
 * How far the film of water on asphalt and paving tilts from place to place (a slope, metres a metre), where it is thin
 * over the stones and where it is deep enough to level out; and a puddle's. The tilts draw a lamp out into a streak, long
 * towards the eye and narrow across.
 */
const FILM_SLOPE = [0.08, 0.035] as const;
const PUDDLE_SLOPE = 0.022;
/** Spacing (slope) of the fallback colour samples along the reflection. */
const STREET_SMEAR = 0.07;
export const STREET_READS = 4;
/** The share of a mirror's light that comes back off the film, broken by the stones; and off a puddle. */
const FILM_MIRROR = 0.5;
const PUDDLE_MIRROR = 0.95;
/** Without that frame (Low, and what it does not show): what a street mirrors by night, against the city's mean light. */
const NIGHT_MIRROR = 0.25;
/** What the stones of a dry road or pavement, standing in one another's way, take of its shine towards a high sun at the flattest angle. */
const DRY_SHADE = 0.7;
/** The share of the lamps' light a wet road does not scatter back, over what its darker albedo loses. */
const LAMP_SINK = 0.25;
/** How bright a lamp's image is against the lamp, where the water mirrors all it can: in the film, and in a puddle. */
const FILM_IMAGE = 0.32;
const PUDDLE_IMAGE = 0.8;
/** How far off a lamp (m, and a front so much more for each metre of its width) its image has half its strength. */
const LAMP_NEAR = 32;
const LAMP_WIDE = 12;

/** High can locate the source with depth and keep a pedestrian's reflection at their feet. */
const FS_STREET_HIGH = /* glsl */ `    if ( uBankOn > 0.5 && uWetDepth > 0.5 && uWetReads == ${STREET_READS} ) {
      float contact;
      vec3 direction = mix( wetR, vec3( -wetV.x, wetV.y, -wetV.z ), mix( 0.68, 0.45, wetPuddle ) );
      vec4 found = wetReflection( vWetPos.xyz, direction, wetFilm, wetPuddle, contact );
      wetStreet = found.rgb;
      wetSeen = found.a;
      // A nearby subject in the reflection covers part of the broad lamp streak.
      wetGain *= 1.0 - 0.6 * contact;
    }`;

/** Without depth the road keeps its existing approximation. */
const FS_STREET = /* glsl */ `${FS_STREET_HIGH} else if ( uBankOn > 0.5 ) {
      float smear = ${STREET_SMEAR} * ( 1.0 - 0.85 * wetPuddle );
      float share = 1.0 / float( uWetReads );
      for ( int i = 0; i < ${STREET_READS}; i ++ ) {
        if ( i >= uWetReads ) break;
        vec4 c = bankRead( vWetPos.xyz + ( wetR + vec3( 0.0, ( ( float( i ) + 0.5 ) * 4.0 * share - 1.3 ) * smear, 0.0 ) ) * ${STREET_AT.toFixed(1)} );
        wetStreet += c.rgb * share;
        wetSeen += c.a * share;
      }
    }`;

/**
 * After the lights: the lamps, signals, car lights and lit shop fronts the water mirrors (LightSprites.wetLights). For each,
 * the slope the water needs here to show the lamp to the eye, against the slopes it has (a normal distribution about the
 * ripples'): the streaks' length, their taper and their place follow from that alone. Schlick's Fresnel dims what the eye
 * looks down into, so they die out towards the camera. The film's depth, by the puddles' noise, breaks them up.
 */
export const FS_LIGHTS = (street: StreetReflection): string => /* glsl */ `
#include <lights_fragment_end>
#ifdef STANDARD
#ifdef USE_LIGHT_PROBES
  // Dry, by day (a low sun may gild it, and the lamps' light on it is as it was).
  float dryFlat = 1.0 - max( dot( normal, geometryViewDir ), 0.0 );
  float dryKept = 1.0 - ${DRY_SHADE} * dryFlat * dryFlat * ( 1.0 - wetK ) * ( 1.0 - metalnessFactor ) * ( 1.0 - uWetNight ) * smoothstep( 0.12, 0.45, GTA7_SUNY );
  reflectedLight.directSpecular *= dryKept;
  reflectedLight.indirectSpecular *= dryKept;
#endif
if ( wetK > 0.0 ) {
  float wetShine = mix( 1.0 - uWetSoil, 1.0, wetPuddle ) * wetK * vWetPos.w;
  if ( wetShine > 0.0 ) {
    vec3 wetV = normalize( cameraPosition - vWetPos.xyz );
    float wetFilm = smoothstep( 0.25, 0.78, wetNoise.x * 0.4 + wetNoise.y * 0.6 );
    float wetSl = mix( mix( ${FILM_SLOPE[0]}, ${FILM_SLOPE[1]}, wetFilm ), ${PUDDLE_SLOPE}, wetPuddle );
    float wetGain = mix( mix( 0.45, 1.0, wetFilm ) * ${FILM_IMAGE}, ${PUDDLE_IMAGE}, wetPuddle ) * wetShine;
    // (What the film leaves of the stones' own relief roughens the streaks' edges.)
    vec2 wetTilt = wetRipple * 0.5 + ( ( wetNoise - 0.5 ) * 0.1 + ( vec4( normal - nonPerturbedNormal, 0.0 ) * viewMatrix ).xz * 0.35 ) * ( 1.0 - wetPuddle );
    // The street itself. The city's light (canyonLight.ts) gives a mirror only the mean of what is lit round here, which laid
    // a grey sheet over the road by night.
    vec3 wetR = reflect( - wetV, normalize( vec3( wetTilt.x, 1.0, wetTilt.y ) ) );
    wetR.y = max( abs( wetR.y ), 0.015 );
    vec3 wetStreet = vec3( 0.0 );
    float wetSeen = 0.0;
${street === 'high' ? FS_STREET_HIGH : street ? FS_STREET : ''}
    float wetF = 1.0 - max( wetV.y, 0.0 );
    float wetF2 = wetF * wetF;
    wetF = ( 0.02 + 0.98 * wetF2 * wetF2 * wetF ) * mix( ${FILM_MIRROR} * mix( 0.6, 1.0, wetFilm ), ${PUDDLE_MIRROR}, wetPuddle );
    // The film also dims the ambient light where the previous frame has no reflection.
    float wetHeld = mix( ${FILM_MIRROR} * mix( 0.6, 1.0, wetFilm ), 1.0, wetPuddle );
    vec3 wetElse = reflectedLight.indirectSpecular * mix( wetHeld, ${NIGHT_MIRROR}, uWetNight );
    reflectedLight.indirectSpecular = mix( reflectedLight.indirectSpecular, wetStreet * wetF + wetElse * ( 1.0 - wetSeen ), wetShine );
    // Under a lamp a wet road stays dark: the film keeps in much of the light that a dry one scatters back.
    float wetSink = 1.0 - ${LAMP_SINK} * uWetNight * wetShine;
    reflectedLight.directDiffuse *= wetSink;
    reflectedLight.indirectDiffuse *= wetSink;
    vec3 wetSum = vec3( 0.0 );
    for ( int i = 0; i < ${WET_LIGHTS}; i ++ ) {
      if ( i >= uWetLightN ) break;
      vec3 l = uWetLightA[ i ].xyz - vWetPos.xyz;
      float d = length( l );
      l /= d;
      vec3 h = l + wetV;
      vec2 off = h.xz / max( h.y, 1e-3 ) - wetTilt;
      float size = uWetLightA[ i ].w / d;
      float s2 = wetSl * wetSl + size * size;
      // The farther the lamp, the smaller it looks from here, and the less of the water shows it.
      float far = d / ( ${LAMP_NEAR.toFixed(1)} + ${LAMP_WIDE.toFixed(1)} * uWetLightA[ i ].w );
      // A front as wide as a shop is a lamp's worth of light spread over its width.
      float f = 1.0 - dot( l, h ) / length( h );
      float f2 = f * f;
      wetSum += uWetLightC[ i ].rgb * ( step( 0.0, l.y ) * min( 1.0, ( 0.02 + 0.98 * f2 * f2 * f ) * 2.5 ) * exp( - 0.5 * dot( off, off ) / s2 ) / ( 1.0 + far * far ) );
    }
    reflectedLight.directSpecular += wetSum * wetGain;
  }
}
#endif`;

export interface WetUniforms extends WetLightUniforms, WaterMirrorUniforms {
  /** Colour samples without depth. High (STREET_READS) can instead trace the depth in the same texture. */
  uWetReads: { value: number };
  /** 0 by day .. 1 at full night. */
  uWetNight: { value: number };
  uWet: { value: number };
  uRainNow: { value: number };
  uWetTime: { value: number };
  uWetMode: { value: number };
  uPuddleTex: { value: THREE.Texture };
  uCover: { value: THREE.Texture };
  uCoverRect: { value: THREE.Vector4 };
}

/** A luminous sign or shopfront placed with its geometry, facing out into the street. */
type Fixture = { x: number; y: number; z: number; nx: number; nz: number; color: RGB; size: number };

export class WetGround {
  readonly uniforms: WetUniforms;
  readonly materials: THREE.MeshStandardMaterial[] = [];
  readonly fixtures: Fixture[] = [];
  private readonly noCover: THREE.DataTexture;

  constructor() {
    this.noCover = new THREE.DataTexture(new Float32Array([COVER_NONE]), 1, 1, THREE.RedFormat, THREE.FloatType);
    this.noCover.needsUpdate = true;
    this.uniforms = {
      uWet: { value: 0 },
      uRainNow: { value: 0 },
      uWetTime: { value: 0 },
      uWetMode: { value: 1 },
      uPuddleTex: { value: cloudNoiseTexture() },
      uCover: { value: this.noCover },
      uCoverRect: { value: new THREE.Vector4(0, 0, 1, 1) },
      uWetLightA: { value: new Float32Array(WET_LIGHTS * 4) },
      uWetLightC: { value: new Float32Array(WET_LIGHTS * 4) },
      uWetLightN: { value: 0 },
      uWetNight: { value: 0 },
      uWetReads: { value: STREET_READS },
      ...waterMirrorUniforms(),
    };
  }

  /** What the ground mirrors: the lights (LightSprites writes them each frame) and the last frame (waterMirror.ts); before the first program is built. */
  mirror(lights: WetLightUniforms, frame: WaterMirrorUniforms): void {
    const { uBankTex, uBankView, uBankOn, uWetDepth } = frame;
    Object.assign(this.uniforms, lights, { uBankTex, uBankView, uBankOn, uWetDepth });
  }

  /**
   * Patch before the first draw. Soil mirrors only in puddles. Set `street` to false for materials without
   * a spare texture unit, or 'high' for pavements where only a depth-matched reflection belongs.
   */
  patch(mat: THREE.MeshStandardMaterial, soil = false, street: StreetReflection = true): THREE.MeshStandardMaterial {
    const uniforms = this.uniforms;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, { uWetSoil: { value: soil ? 1 : 0 } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>${VS_PARS}`)
        .replace('#include <project_vertex>', `#include <project_vertex>${VS_MAIN}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>${FS_PARS(street)}`)
        .replace('#include <map_fragment>', `#include <map_fragment>${FS_ALBEDO}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${FS_ROUGHNESS}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${FS_NORMAL}`)
        .replace('#include <lights_fragment_end>', FS_LIGHTS(street));
    };
    mat.customProgramCacheKey = () => (street === 'high' ? 'gta7-wet-ground-depth' : street ? 'gta7-wet-ground' : 'gta7-wet-ground-plain');
    this.materials.push(mat);
    return mat;
  }

  /** A faint, broad reflection can outlive the image of a sign as it leaves the screen.
   * Share the regular lamp budget. Fade near the edge of the street and behind the light. */
  offerFixtures(lights: LightSprites, eye: THREE.Vector3): void {
    const night = this.uniforms.uWetNight.value;
    if (night <= 0.01 || lights.pools) return;
    for (const f of this.fixtures) {
      const dx = eye.x - f.x, dz = eye.z - f.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= 52 * 52) continue;
      // Reserve the scarce slots for sources ahead. Taper off as the reflected
      // image travels out of view at the sides and bottom of the frame.
      const ahead = -dx * lights.look.x - dz * lights.look.y;
      if (ahead <= 0) continue;
      const direct = smoothstep(0.1 * d2, 0.31 * d2, ahead * ahead) * smoothstep(0.7 * f.y, 1.5 * f.y, ahead);
      const side = f.nx * dx + f.nz * dz;
      const range = smoothstep(27 * 27, 52 * 52, d2);
      const c = f.color;
      // Leave LightSprites' 1.4× fade margin for a red signal (0.79) or single
      // tail lamp (0.985) at the same distance, even beside a broad window.
      const gain = night * direct * smoothstep(0, 3, side) * (1 - range);
      if (gain <= 0.001) continue;
      lights.offerStreakLight(f.x, f.y, f.z, c[0] * gain, c[1] * gain, c[2] * gain, f.size, 0.55 * gain);
    }
  }

  setCover(texture: THREE.Texture, rect: THREE.Vector4): void {
    this.uniforms.uCover.value = texture;
    this.uniforms.uCoverRect.value.copy(rect);
  }

  /** 'full': puddles, ripples and dry cover (High, Medium); 'simple': darkening and gloss only (Low, software). */
  setMode(mode: WetMode): void {
    this.uniforms.uWetMode.value = mode === 'full' ? 1 : 0;
  }

  get mode(): WetMode {
    return this.uniforms.uWetMode.value > 0.5 ? 'full' : 'simple';
  }

  /** Ground wetness and rain intensity 0..1 (sim weather), and the render time in seconds (ripples). */
  update(wet: number, rain: number, time: number): void {
    this.uniforms.uWet.value = Math.max(0, Math.min(1, wet));
    this.uniforms.uRainNow.value = Math.max(0, Math.min(1, rain));
    // Wrapped so the ripple phase keeps its float precision; 3600 s x 1.3 rings/s is whole, so the wrap is seamless.
    this.uniforms.uWetTime.value = time % 3600;
  }

  dispose(): void {
    this.uniforms.uPuddleTex.value.dispose();
    this.noCover.dispose();
  }
}
