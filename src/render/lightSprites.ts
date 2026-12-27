// Vehicle lights that read at night without real light sources: camera-facing lamp glows, the light of lit cars'
// headlights on the ground ahead of them, and light streaks on a wet road. The glows and streaks are a batch each, one
// draw call, on every tier; the headlights light the ground in its own shading (lightGround: uniforms, no draw), and on
// the software tier, which has no such shading, they are a painted batch.

import * as THREE from 'three';
import { FRONT_LIGHT, FRONT_LIT_GLSL, type FrontLight } from './city/openHours';

/** UnrealBloomPass's luminance threshold (GameRenderer). Every glow stays under it, so bloom never toggles on one. */
export const BLOOM_THRESHOLD = 2.6;

export type GlowKind = 'head' | 'tail' | 'brake' | 'reverse' | 'sirenRed' | 'sirenBlue'
  | 'reflector' | 'navRed' | 'navGreen' | 'navWhite' | 'beacon' | 'searchlight';

type Rgb = readonly [number, number, number];

/**
 * Each glow's colour at its centre (linear, intensity included) and its size in metres. The brake glow is 2.2 times the
 * running tail glow; reverse lamps are white.
 */
export const GLOW: Readonly<Record<GlowKind, { readonly color: Rgb; readonly size: number }>> = {
  /** (HEAD_WARM or HEAD_COOL where the lamp says; its core is as large as the lamp, and its halo follows the view: headBeam.) */
  head: { color: [1.5, 1.38, 1.1], size: 0.9 },
  tail: { color: [0.9, 0.06, 0.025], size: 0.48 },
  brake: { color: [1.98, 0.13, 0.055], size: 0.55 },
  /** (As large as its lamp, with a faint halo.) */
  reverse: { color: [1.1, 1.1, 1.05], size: 0.5 },
  sirenRed: { color: [3, 0.12, 0.05], size: 1.7 },
  sirenBlue: { color: [0.08, 0.35, 3.2], size: 1.7 },
  /** A roadside post's amber reflector caught full in a car's headlights (render/country/reflectors.ts). */
  reflector: { color: [1.6, 0.82, 0.22], size: 0.45 },
  /** The police helicopter's lamps (render/helicopter.ts): its navigation lights and its flashing beacons. */
  navRed: { color: [1.7, 0.07, 0.04], size: 0.5 },
  navGreen: { color: [0.05, 1.1, 0.32], size: 0.5 },
  navWhite: { color: [1.2, 1.2, 1.25], size: 0.45 },
  beacon: { color: [3.2, 0.14, 0.06], size: 0.95 },
  /** The harbour patrol's lamp, as one sees it from afar over the water. */
  searchlight: { color: [2.7, 2.3, 1.7], size: 2.2 },
};

/** A head lamp's light: a halogen bulb's, and an LED's or a xenon burner's. */
export const HEAD_WARM: Rgb = [1.62, 1.3, 0.84];
export const HEAD_COOL: Rgb = [1.2, 1.36, 1.62];
/** A reversing lamp's halo, of a head lamp's in its beam. */
const REVERSE_HALO = 0.3;
/** Half the width and height (m) of a head lamp that gives none. */
const HEAD_HALF: readonly [number, number] = [0.13, 0.06];

/**
 * How a head lamp looks from `facing`, the cosine of the angle off its axis: `core`, the lit lens, which is seen from
 * anywhere ahead of the car, and `halo`, the dazzle round it, strong for an eye in the beam (within some 20 degrees),
 * a tenth of that from the front quarter and nothing from the side.
 */
export function headBeam(facing: number): { core: number; halo: number } {
  const off = Math.acos(THREE.MathUtils.clamp(facing, -1, 1));
  return { core: THREE.MathUtils.smoothstep(facing, 0.05, 0.4), halo: (0.12 + 0.88 * Math.exp(-((off / 0.3) ** 2))) * THREE.MathUtils.smoothstep(facing, 0.1, 0.6) };
}

/** One lamp's glow: its world position and the horizontal direction it shines (fx = fz = 0: all round). */
export interface LampGlow {
  kind: GlowKind;
  x: number;
  y: number;
  z: number;
  fx: number;
  fz: number;
  /** A head lamp's: half the lens's width and height (m), and its light's colour. */
  halfW?: number;
  halfH?: number;
  tint?: Rgb;
}

export const GLOW_CAPACITY = 512;
export const STREAK_CAPACITY = 64;
/**
 * The lights the wet ground mirrors in its own shading (wetGround.ts), as uniforms: at most this many, those that count
 * most from where the camera stands. The software tier, whose ground has no such shading, lays painted streaks instead.
 */
export const WET_LIGHTS = 24;
/** A light this far behind the camera (m) mirrors out of its view. */
const WET_BEHIND = 3;
/** Height and width (m) of an ordinary lamp in the water: its image is never drawn sharper than this. */
const WET_LAMP_SIZE = 0.14;

/** x, y, z and size (m) of each mirrored light; its colour; how many there are. */
export interface WetLightUniforms {
  uWetLightA: { value: Float32Array };
  uWetLightC: { value: Float32Array };
  uWetLightN: { value: number };
}
/** Lights farther than this (m) from the camera, and ground drier than STREAK_MIN_WET, get no streak. */
export const STREAK_RANGE = 90;
const STREAK_MIN_WET = 0.01;
/** Streaks of lights nearer the camera than this (m) are faded out, full from three times as far. */
const STREAK_NEAR = 4;
/**
 * A wet road mirrors a light as water does, by Schlick's Fresnel with water's 0.02 head on: barely where the camera
 * looks down at the mirror point (a lamp beside it), strongly at grazing angles (a lamp down the street). A streak is
 * at full strength where that reflectance reaches STREAK_FRESNEL, about 73 degrees off the vertical (a street lamp 30 m
 * off), and weaker in proportion above that.
 */
const STREAK_FRESNEL = 0.2;
/**
 * A wet-road streak's length and width (m) under a light `h` m up, `dist` m off across the ground. A rough wet road
 * draws a lamp out into a streak a few metres long; longer and wider (12 by 0.55) they stood up from the chase camera
 * as neon columns, much shorter and narrower (4 by 0.15) they shrank to dots.
 */
export function streakSize(h: number, dist: number): { length: number; width: number } {
  return { length: Math.min(8, dist * 0.34, 0.8 + h * 3.5), width: 0.34 + 0.16 * THREE.MathUtils.smoothstep(dist, 8, 40) };
}

/** Schlick's Fresnel reflectance of water at a view `cos` the angle off the surface's normal. */
export function waterFresnel(cos: number): number {
  return 0.02 + 0.98 * (1 - cos) ** 5;
}
/** Fixed lights (street lamps) offered for streaks in a frame. */
const LIGHT_CAPACITY = 512;
/** Glows, and headlights on the ground, farther than this from the camera are not drawn (a few pixels, mostly fogged). */
export const GLOW_RANGE = 140;
/** Head lamps are what one sees of a car far down a street at night: drawn this far, fading over the last quarter. */
export const HEAD_GLOW_RANGE = 320;
/** The helicopter's lamps, which show it at night from right across the city. */
const AIR_GLOW_RANGE = 700;
const AIRBORNE: ReadonlySet<GlowKind> = new Set(['navRed', 'navGreen', 'navWhite', 'beacon', 'searchlight']);
export const POOL_RANGE = 90;
/**
 * The cars whose headlights light the ground, on every tier: the player's own, when its lamps are lit, always at its full
 * strength, and the lit ones nearest the camera for the rest of the HEADLIGHTS. Each of those fades out over the last
 * POOL_FADE m before the cut (the next car's distance, or POOL_RANGE), so cars coming into the nearest few, or leaving
 * them, do not pop. The player's is outside the ranking: its bumper is about 11 m from the chase camera, so in a queue
 * of lit cars it would otherwise rank among the farthest and dim.
 */
export const HEADLIGHTS = 8;
const REAR_LAMPS = 6;
export const POOL_FADE = 5;
/**
 * The headlight pool on the ground: from POOL_START m ahead of the bumper, POOL_LENGTH m long (the light ends 50 m out), and
 * POOL_WIDTH m wide at the bumper, widening with distance (POOL_SHAPE's `widen`).
 */
export const POOL_START = 2;
export const POOL_LENGTH = 48;
export const POOL_WIDTH = 9;
/**
 * The headlights' irradiance where the pool is brightest (a `poolShape` of 1), at full strength (both head lamps, full
 * night), in three's light units: the ground there gains its albedo / pi times this, as from any other light, so the
 * same headlights add the same light to a dark county road and to lamp-lit asphalt. Warm, so the light is a little yellow.
 */
export const POOL_LIGHT: Rgb = [14.5, 12.2, 8.8];
/** The colour a painted pool (the software tier's) adds at a `poolShape` of 1, at full strength. */
export const POOL_PAINT: Rgb = [0.17, 0.15, 0.11];
/**
 * The most luminance (three's light units, before tone mapping) the headlights add to a field's ground or plants. Lit as
 * asphalt is, by albedo times irradiance, pale straw takes ten times the asphalt's light and reads as a shining patch
 * (luma 210 to 250 where the asphalt reads 78), so a field keeps what the headlights add where that is small (up to 0.05
 * within 3 per cent: dark soil, furrows) and takes `fieldLight` of it where it is large, never more than this however
 * pale the straw or many the lights: the straw then reads as bright as lit pavement (luma 140).
 */
export const FIELD_LIGHT_MAX = 0.2;
/** What a field keeps of a luminance `y` that the headlights would add: the fragment shader's maths, for tests. */
export function fieldLight(y: number): number {
  return y / Math.sqrt(1 + (y / FIELD_LIGHT_MAX) ** 2);
}
/** The head lamps sit this far (m) either side of the car's axis, and this high (m) over the road. */
const POOL_LAMP_X = 0.72;
const POOL_LAMP_Y = 0.65;
/** Ground this far (m) off the road's plane under the beam (a bridge deck over the road, the foot of a quay) gets none. */
const POOL_BAND = 1.5;
/**
 * The pool's shape: each lamp's lobe is `lobe` m wide (sigma) at the bumper and widens by `spread` per metre; the light
 * holds up to about `reach` m and falls away beyond it as 1 / (1 + (d / reach) ** power) with the distance d from the
 * bumper (a low beam throws its light well down the road and then cuts off), rises from nothing over the first `rise` of
 * the decal's length and dies away from `taper` of it to the far end; the sides fade out from `side` of the half width,
 * which is POOL_WIDTH / 2 at the bumper and `widen` more per metre of d. `peak` scales the sum of the two lobes.
 */
const POOL_SHAPE = { lobe: 0.22, spread: 0.05, reach: 30, power: 4, rise: 0.12, taper: 0.75, side: 0.6, peak: 0.42, widen: 0.08 };
/** The painted pool's decal is as wide as the light is at the far end, where it ends. */
const POOL_DECAL_WIDTH = POOL_WIDTH + 2 * POOL_SHAPE.widen * (POOL_START + POOL_LENGTH);
/** The half width (m) of the pool at `d` m ahead of the bumper. */
export const poolHalfWidth = (d: number): number => POOL_WIDTH / 2 + POOL_SHAPE.widen * d;

/**
 * A pool's light 0..1 at `d` m ahead of the bumper and `x` m off the car's axis: the fragment shader's maths, for tests.
 * Two lobes, one per lamp, show just ahead of the bumper and run into one a few metres on; the light climbs over the first
 * metres to a broad hot zone 13 to 25 m out, where it is within about a fifth of its best, then falls away to half of it
 * by 33 m, and to nothing at the far end, 50 m out, in a beam that widens all the way.
 */
export function poolShape(d: number, x: number): number {
  const S = POOL_SHAPE;
  const t = (d - POOL_START) / POOL_LENGTH;
  const sigma = S.lobe + S.spread * d;
  const lobes = Math.exp(-0.5 * ((x + POOL_LAMP_X) / sigma) ** 2) + Math.exp(-0.5 * ((x - POOL_LAMP_X) / sigma) ** 2);
  const along = (THREE.MathUtils.smoothstep(t, 0, S.rise) / (1 + (d / S.reach) ** S.power)) * (1 - THREE.MathUtils.smoothstep(t, S.taper, 1));
  return S.peak * lobes * along * (1 - THREE.MathUtils.smoothstep(Math.abs(x) / poolHalfWidth(d), S.side, 1));
}
/** Glows never shrink under this many pixels, so a distant lamp does not flicker as it crosses pixel boundaries. */
const GLOW_MIN_PX = 3;
/** Depth-tested as if this much (m) nearer the camera, so the lamp's own lens does not cut into its glow. */
const GLOW_PULL = 0.3;

const FOG_FADE = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    a *= exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    a *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
  #endif
#endif`;

const GLOW_VS = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
attribute vec3 aLamp;
uniform float uPixelsPerMetre;
varying vec3 vColor;
varying vec3 vLamp;
#include <fog_pars_vertex>
void main() {
  vColor = aColor;
  vLamp = aLamp;
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  gl_PointSize = max( aSize * uPixelsPerMetre / max( 0.05, - mvPosition.z ), ${GLOW_MIN_PX.toFixed(1)} );
  gl_Position = projectionMatrix * vec4( mvPosition.xyz * max( 0.0, 1.0 - ${GLOW_PULL.toFixed(2)} / length( mvPosition.xyz ) ), 1.0 );
  #include <fog_vertex>
}`;

/**
 * aLamp is a head or reversing lamp's half width and height over the sprite's, and its halo's strength; 0 for every other glow. A head
 * lamp's core is that shape, soft at its edge, and fades as the lens itself grows on the screen (never thinner than about a pixel and a half, or it would flicker far
 * off); its halo falls off as light scattered in an eye does, steeply and then slowly.
 */
const GLOW_FS = /* glsl */ `
varying vec3 vColor;
varying vec3 vLamp;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot( c, c );
  if ( r2 >= 1.0 ) discard;
  // A bright core in a soft skirt; 1 at the centre, so the centre colour is GLOW's.
  float skirt = ( 1.0 - r2 ) * ( 1.0 - r2 );
  // Keep a compact hot bulb inside a broader, low-energy halo so street lights read as sources instead of flat discs.
  float a = skirt * ( 0.22 + 0.78 * exp( - r2 * 12.0 ) );
  vec3 col = vColor;
  if ( vLamp.x > 0.0 ) {
    float px = fwidth( c.x );
    vec2 q = c / max( vLamp.xy * 0.6, vec2( 1.5 * px ) );
    // (Close by the lit lens itself is seen, and needs little on top; far off it is a pixel or two, and this is the lamp.)
    float core = exp( - dot( q, q ) ) * mix( 1.0, 0.22, smoothstep( 1.5, 8.0, vLamp.y / px ) ) * min( 1.0, 4.0 * skirt );
    // (Measured from the lamp's outline, not its middle: the halo of a wide lamp is wide.)
    vec2 out2 = max( abs( c ) - vLamp.xy * 0.4, 0.0 );
    float d2 = dot( out2, out2 );
    float halo = vLamp.z * skirt * ( 0.42 / ( 1.0 + 90.0 * d2 ) + 0.05 );
    a = core + halo;
    // The core burns out to near white; what it scatters keeps the lamp's colour.
    col = mix( vColor, vec3( max( vColor.r, vColor.b ) ), 0.55 * core );
  }
  ${FOG_FADE}
  gl_FragColor = vec4( col * a, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Instanced flat decals: uv.x across, uv.y along (0 near the light, 1 far). */
const DECAL_VS = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vColor = vec3( 1.0 );
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #endif
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

/** poolShape's maths in GLSL, as `float poolShape( float d, float x )`. */
function poolShapeGlsl(): string {
  const S = POOL_SHAPE;
  const f = (n: number): string => n.toFixed(3);
  return /* glsl */ `
float poolShape( float d, float x ) {
  float t = ( d - ${f(POOL_START)} ) / ${f(POOL_LENGTH)};
  float sigma = ${f(S.lobe)} + ${f(S.spread)} * d;
  vec2 off = ( x - vec2( -${f(POOL_LAMP_X)}, ${f(POOL_LAMP_X)} ) ) / sigma;
  vec2 lobe = exp( -0.5 * off * off );
  float along = smoothstep( 0.0, ${f(S.rise)}, t ) / ( 1.0 + pow( d / ${f(S.reach)}, ${f(S.power)} ) ) * ( 1.0 - smoothstep( ${f(S.taper)}, 1.0, t ) );
  return ${f(S.peak)} * ( lobe.x + lobe.y ) * along * ( 1.0 - smoothstep( ${f(S.side)}, 1.0, abs( x ) / ( ${f(POOL_WIDTH / 2)} + ${f(S.widen)} * d ) ) );
}`;
}

/**
 * The software tier's painted pool: an 8-bit canvas has no ground shading to light, and its road is nearly black, so the
 * pool is a colour (POOL_PAINT) added like the glows, with the same shape, fading in fog.
 */
export function poolFragment(): string {
  return /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
#include <fog_pars_fragment>
${poolShapeGlsl()}
void main() {
  float a = poolShape( ${POOL_START.toFixed(3)} + vUv.y * ${POOL_LENGTH.toFixed(3)}, ( vUv.x - 0.5 ) * ${POOL_DECAL_WIDTH.toFixed(3)} );
  ${FOG_FADE}
  gl_FragColor = vec4( vColor * a, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
}

/**
 * The headlights of the HEADLIGHTS cars nearest the camera, for the ground's shading: per car the bumper on the ground
 * (x, y, z) and the strength (0..1), and its heading (fx, fz) and the ground's rise per metre ahead. The first
 * `uHeadCount` are this frame's; the rest are stale.
 */
export interface HeadlightUniforms {
  uHeadA: { value: Float32Array };
  uHeadB: { value: Float32Array };
  uHeadCount: { value: number };
}

/** A cross-section through a pair of low beams. The air pass and falling
 * drops use the same bumper, road grade and lamp spacing as the road shader. */
export const HEADLIGHT_AIR = /* glsl */ `
uniform vec4 uHeadA[ ${HEADLIGHTS} ];
uniform vec4 uHeadB[ ${HEADLIGHTS} ];
uniform int uHeadCount;
vec3 beamFrame(vec3 p, vec3 heading) {
  float along = dot(p.xz, heading.xy);
  return vec3(dot(p.xz, vec2(heading.y, -heading.x)), p.y - along * heading.z, along);
}
float beamAt(vec3 q) {
  float d = max(0.0, q.z);
  float x = (abs(q.x) - ${POOL_LAMP_X}) / (0.16 + d * 0.12);
  float y = (q.y - ${POOL_LAMP_Y} + 0.025 * d) / (0.11 + d * 0.051);
  float lobe = max(0.0, 1.0 - x*x - y*y);
  return lobe * lobe * smoothstep(0.0, 0.35, d) * (1.0 - smoothstep(12.0, 24.0, d)) / (1.0 + 0.026 * d*d);
}
`;

/**
 * The ground's light from the headlights (lightGround): at each fragment, the pool's shape in the car's frame times its
 * strength, nothing off the road's plane, and nothing on ground facing away from the lamps (a kerb's far side, the road
 * past a crest); then added to the direct diffuse light, so it takes the surface's albedo, wetness and fog like every
 * other light. A field's (`field`) is held under FIELD_LIGHT_MAX first.
 */
function headlightGlsl(field: boolean, albedo = 'material.diffuseColor'): { vertexPars: string; vertex: string; fragmentPars: string; fragment: string } {
  const f = (n: number): string => n.toFixed(3);
  return {
    vertexPars: /* glsl */ `
varying vec3 vHeadPos;`,
    vertex: /* glsl */ `
vec4 headWorld = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
headWorld = instanceMatrix * headWorld;
#endif
vHeadPos = ( modelMatrix * headWorld ).xyz;`,
    fragmentPars: /* glsl */ `
uniform vec4 uHeadA[ ${HEADLIGHTS} ];
uniform vec4 uHeadB[ ${HEADLIGHTS} ];
uniform int uHeadCount;
uniform vec4 uRearPos[ ${REAR_LAMPS} ];
uniform vec4 uRearAim[ ${REAR_LAMPS} ];
uniform int uRearCount;
varying vec3 vHeadPos;
${poolShapeGlsl()}`,
    fragment: /* glsl */ `
{
  vec3 headN = inverseTransformDirection( nonPerturbedNormal, viewMatrix );
  float headE = 0.0;
  for ( int i = 0; i < ${HEADLIGHTS}; i ++ ) {
    if ( i >= uHeadCount ) break;
    vec4 a = uHeadA[ i ];
    vec4 b = uHeadB[ i ];
    vec3 r = vHeadPos - a.xyz;
    float d = dot( r.xz, b.xy );
    float x = r.x * b.y - r.z * b.x;
    if ( d <= ${f(POOL_START)} || d >= ${f(POOL_START + POOL_LENGTH)} || abs( x ) >= ${f(POOL_WIDTH / 2)} + ${f(POOL_SHAPE.widen)} * d ) continue;
    float band = 1.0 - smoothstep( ${f(POOL_BAND)}, ${f(POOL_BAND * 2)}, abs( r.y - b.z * d ) );
    float facing = clamp( dot( headN, vec3( 0.0, ${f(POOL_LAMP_Y)}, 0.0 ) - r ) * 4.0, 0.0, 1.0 );
    headE += a.w * poolShape( d, x ) * band * facing;
  }
  // Diffuse spill behind each working lamp, separate from the sharp
  // reflection in standing water. Falls off across the bumper and with height.
  vec3 rear = vec3(0.0);
  for (int i = 0; i < ${REAR_LAMPS}; i++) {
    if (i >= uRearCount) break;
    vec3 r = vHeadPos - uRearPos[i].xyz;
    float d2 = dot(r, r);
    if (d2 >= 16.0) continue;
    vec4 aim = uRearAim[i];
    float back = dot(r.xz, aim.xy);
    float side = dot(r.xz, vec2(aim.y, -aim.x));
    float facing = max(dot(headN, -r), 0.0);
    float fall = smoothstep(-0.12, 0.54, back) * (1.0 - smoothstep(6.0, 16.0, d2));
    float energy = facing * fall / (0.36 + d2 + 1.9 * side * side);
    rear += mix(vec3(1.0, 0.016, 0.004), vec3(1.0, 0.91, 0.77), aim.z) * uRearPos[i].w * energy;
  }
  vec3 headLit = BRDF_Lambert( ${albedo} ) * (vec3( ${POOL_LIGHT.map(f).join(', ')} ) * headE + rear);${field ? `
  float headY = dot( headLit, vec3( 0.2126, 0.7152, 0.0722 ) ) / ${f(FIELD_LIGHT_MAX)};
  headLit *= inversesqrt( 1.0 + headY * headY );` : ''}
  reflectedLight.directDiffuse += headLit;
}`,
  };
}

/** A surface's albedo by day, and what the headlights find it to be. */
export interface HeadAlbedo { day: number; lamps: number }

/** The heads of three's loops over the sun's lights and over the spot lights in `lights_fragment_begin`. */
const SUN_LOOP = '#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )';
const SPOT_LOOP = '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )';

/**
 * three's lights with the spots' (the player's own head lamps' among them) and the pools' light falling on `headAlbedo`,
 * the surface's own albedo brought down so that `day` becomes `lamps`, what is darker by less, so its seams and wheel paths
 * stay in sight: a road paler than asphalt is grey in the lamps, not white, and by day as pale as it is.
 */
const paleLights = ({ day, lamps }: HeadAlbedo): string => THREE.ShaderChunk.lights_fragment_begin
  .replace(SPOT_LOOP, `vec3 headAlbedo = material.diffuseColor;
{
  float pale = max( dot( headAlbedo, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.001 ) / ${day.toFixed(3)};
  headAlbedo *= min( 1.0, ${(lamps / day).toFixed(4)} * pow( pale, -0.45 ) );
}
vec3 dayAlbedo = material.diffuseContribution;
material.diffuseContribution = headAlbedo;
${SPOT_LOOP}`)
  .replace(SUN_LOOP, `material.diffuseContribution = dayAlbedo;\n${SUN_LOOP}`);

const STREAK_FS = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
#include <fog_pars_fragment>
void main() {
  float s = abs( vUv.x - 0.5 ) * 2.0;
  float t = abs( vUv.y - 0.5 ) * 2.0;
  float across = 1.0 - smoothstep( 0.1, 0.9, s );
  float along = 1.0 - smoothstep( 0.2, 0.95, t );
  // Wet reflections taper at both ends, with a soft hot centre instead of reading as a solid neon column.
  float ends = pow( max( 0.0, sin( 3.14159265 * vUv.y ) ), 0.7 );
  // Water breaks the reflection into uneven bands as the surface ripples. This keeps the decal luminous while removing
  // the perfectly uniform pillar that a flat additive quad produces in the foreground.
  float breakup = 0.74 + 0.26 * ( 0.5 + 0.5 * sin( vUv.y * 31.0 + vColor.r * 4.0 + vColor.b * 2.0 ) );
  float a = across * along * ends * breakup * 0.9;
  ${FOG_FADE}
  gl_FragColor = vec4( vColor * a, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function additive(vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform> = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, uniforms]),
    fog: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
}

/** A unit decal on the ground plane: x across (-0.5..0.5), z along (0..1), uv.y running with z. */
function decalGeometry(): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5);
}

/** Luminance with the weights of three's bloom high pass. */
export function glowLuminance(kind: GlowKind): number {
  const w = THREE.ColorManagement.getLuminanceCoefficients(new THREE.Vector3());
  const [r, g, b] = GLOW[kind].color;
  return w.x * r + w.y * g + w.z * b;
}

/** A car offering a headlight pool: bumper position on the ground, heading, strength 0..1, squared distance to the camera. */
interface PoolCandidate {
  x: number;
  z: number;
  heading: number;
  strength: number;
  d2: number;
}

export class LightSprites {
  readonly group = new THREE.Group();
  readonly glows: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The software tier's painted pools (see poolFragment); null where the ground's shading takes the headlights. */
  readonly pools: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null;
  readonly streaks: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The nearest lit cars' headlights for the ground's shading (lightGround), written by finish. */
  readonly headlights: HeadlightUniforms = {
    uHeadA: { value: new Float32Array(HEADLIGHTS * 4) },
    uHeadB: { value: new Float32Array(HEADLIGHTS * 4) },
    uHeadCount: { value: 0 },
  };
  // Per lamp, including the actual positions of a bike's one lens or
  // the surviving side of a damaged car. The last aim component holds range.
  readonly rearLights = {
    uRearPos: { value: Array.from({ length: REAR_LAMPS }, () => new THREE.Vector4()) },
    uRearAim: { value: Array.from({ length: REAR_LAMPS }, () => new THREE.Vector4()) },
    uRearCount: { value: 0 },
  };
  /** The lights the wet ground mirrors, written by finish. */
  readonly wetLights: WetLightUniforms = {
    uWetLightA: { value: new Float32Array(WET_LIGHTS * 4) },
    uWetLightC: { value: new Float32Array(WET_LIGHTS * 4) },
    uWetLightN: { value: 0 },
  };
  /** How many lights the wet ground may mirror (by tier). */
  wetLimit = WET_LIGHTS;
  /** Where the camera looks, across the ground (set before finish; zero: all round). */
  readonly look = new THREE.Vector2();
  /** The street lamps' haze (see LampHaze), attached once the props are built. */
  readonly haze: LampHaze;
  /** Ground wetness 0..1 (set before begin): streaks are drawn only on a wet road. */
  wet = 0;
  /**
   * How dark the scene is (max(night, weather dim)), set before finish. Streaks scale with it once more: by day the
   * sky-lit road outshines a lamp's reflection, and lamps lit only by the weather's dimming would otherwise streak as
   * brightly as at night.
   */
  dark = 1;
  private glowCount = 0;
  private poolCount = 0;
  private streakCount = 0;
  /** Fixed lights offered this frame (offerStreakLight): x, y, z, r, g, b, size each. */
  private readonly lights = new Float32Array(LIGHT_CAPACITY * 7);
  private readonly lightCap = new Float32Array(LIGHT_CAPACITY);
  private lightCount = 0;
  private readonly bestD = new Float32Array(STREAK_CAPACITY);
  private readonly bestI = new Int32Array(STREAK_CAPACITY);
  private readonly glowPos: THREE.BufferAttribute;
  private readonly glowColor: THREE.BufferAttribute;
  private readonly glowSize: THREE.BufferAttribute;
  private readonly glowLamp: THREE.BufferAttribute;
  /** The other cars, kept nearest first, at most HEADLIGHTS + 1 long (the last is where the light of the others has faded out). */
  private readonly candidates: PoolCandidate[] = [];
  /** The player's own car, when it offered its headlights this frame. */
  private readonly own: PoolCandidate = { x: 0, z: 0, heading: 0, strength: 0, d2: 0 };
  private hasOwn = false;
  private readonly spare: PoolCandidate[] = [];
  private readonly cam = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  /** `paint`: on an 8-bit canvas with no ground shading to light (the software tier), the pools are painted (see poolFragment). */
  constructor(paint = false) {
    this.group.name = 'light-sprites';
    const geo = new THREE.BufferGeometry();
    this.glowPos = new THREE.BufferAttribute(new Float32Array(GLOW_CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.glowColor = new THREE.BufferAttribute(new Float32Array(GLOW_CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.glowSize = new THREE.BufferAttribute(new Float32Array(GLOW_CAPACITY), 1).setUsage(THREE.DynamicDrawUsage);
    this.glowLamp = new THREE.BufferAttribute(new Float32Array(GLOW_CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.glowPos);
    geo.setAttribute('aLamp', this.glowLamp);
    geo.setAttribute('aColor', this.glowColor);
    geo.setAttribute('aSize', this.glowSize);
    geo.setDrawRange(0, 0);
    this.glows = new THREE.Points(geo, additive(GLOW_VS, GLOW_FS, { uPixelsPerMetre: { value: 800 } }));
    this.glows.name = 'lamp-glows';
    this.pools = paint ? this.decals('headlight-pools', additive(DECAL_VS, poolFragment()), HEADLIGHTS) : null;
    this.streaks = this.decals('light-streaks', additive(DECAL_VS, STREAK_FS), STREAK_CAPACITY);
    for (const o of [this.glows, this.streaks, ...(this.pools ? [this.pools] : [])]) {
      // Positions change every frame; the bounds would always be stale.
      o.frustumCulled = false;
      o.renderOrder = 2;
      this.group.add(o);
    }
    this.haze = new LampHaze(this.group);
  }

  private decals(name: string, material: THREE.ShaderMaterial, capacity: number): THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const mesh = new THREE.InstancedMesh(decalGeometry(), material, capacity);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Created now so the instanced-colour variant is the one compiled at warm-up.
    mesh.setColorAt(0, this.c.setRGB(0, 0, 0));
    mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    return mesh;
  }

  get counts(): { glows: number; pools: number; streaks: number } {
    return { glows: this.glowCount, pools: this.poolCount, streaks: this.streakCount };
  }

  /**
   * Has the ground's own shading take the headlights (headlightGlsl): patches each material, before it is first drawn,
   * on top of any patch already on it. They all share `headlights`, so no program changes while the cars move.
   * `field`: the crop fields' ground and plants, whose pale straw and many upright leaves the road's rule would turn into a
   * shining patch: what the headlights add is held under FIELD_LIGHT_MAX, and no spot light shines on them: the player's,
   * whose inverse square a plant in front of the bumper takes in full, is the only one in reach (a street lamp's spot
   * reaches 22 m, and the nearest lamp is 72 m from a field); the headlights' own light lights them, as it lights the soil.
   * A material with `userData.headAlbedo` (the county's bleached road) takes them at a lower albedo than the day's (paleLights).
   */
  lightGround(materials: Iterable<THREE.Material>, field = false): void {
    for (const mat of materials) {
      const pale = mat.userData.headAlbedo as HeadAlbedo | undefined;
      const glsl = headlightGlsl(field, pale ? 'headAlbedo' : undefined);
      const prev = mat.onBeforeCompile.bind(mat);
      const prevKey = mat.customProgramCacheKey.bind(mat);
      mat.onBeforeCompile = (shader, renderer) => {
        prev(shader, renderer);
        Object.assign(shader.uniforms, this.headlights, this.rearLights);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>${glsl.vertexPars}`)
          .replace('#include <project_vertex>', `#include <project_vertex>${glsl.vertex}`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>${glsl.fragmentPars}`)
          .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${glsl.fragment}`);
        if (field) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(SPOT_LOOP, '#if 0'));
        else if (pale) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', paleLights(pale));
      };
      mat.customProgramCacheKey = () => `${prevKey()}|gta7-headlights${field ? '-field' : pale ? `-pale${pale.day}-${pale.lamps}` : ''}`;
    }
  }

  /** Starts a frame. `pixelsPerMetre`: drawing-buffer height / (2 tan(fov / 2)), a metre's size in pixels 1 m away. */
  begin(camera: THREE.Vector3, pixelsPerMetre: number): void {
    this.cam.copy(camera);
    this.glows.material.uniforms.uPixelsPerMetre!.value = pixelsPerMetre;
    this.glowCount = 0;
    this.rearLights.uRearCount.value = 0;
    this.lightCount = 0;
    this.hasOwn = false;
    for (const c of this.candidates) this.spare.push(c);
    this.candidates.length = 0;
  }

  private rearSpill(g: LampGlow, distance: number): void {
    const { uRearPos: pos, uRearAim: aim, uRearCount: count } = this.rearLights;
    let index = count.value;
    if (index < REAR_LAMPS) count.value++;
    else {
      index = 0;
      for (let i = 1; i < REAR_LAMPS; i++) if (aim.value[i]!.w > aim.value[index]!.w) index = i;
      if (distance >= aim.value[index]!.w) return;
    }
    const power = g.kind === 'brake' ? 12 : g.kind === 'reverse' ? 7 : 3.2;
    const fade = 1 - THREE.MathUtils.smoothstep(distance, 19, 30);
    pos.value[index]!.set(g.x, g.y, g.z, power * fade * this.dark);
    aim.value[index]!.set(g.fx, g.fz, g.kind === 'reverse' ? 1 : 0, distance);
  }

  /** Adds a lamp's glow, dimmed as it turns away from the camera; false when it is not drawn. */
  addGlow(g: LampGlow): boolean {
    if (this.glowCount >= GLOW_CAPACITY) return false;
    const dx = this.cam.x - g.x;
    const dy = this.cam.y - g.y;
    const dz = this.cam.z - g.z;
    const d = Math.hypot(dx, dy, dz);
    // The ground can see a lamp even when the camera faces its back.
    if (d < 30 && this.dark > 0 && (g.kind === 'tail' || g.kind === 'brake' || g.kind === 'reverse')) this.rearSpill(g, d);
    const head = g.kind === 'head';
    if (d > (head ? HEAD_GLOW_RANGE : AIRBORNE.has(g.kind) ? AIR_GLOW_RANGE : GLOW_RANGE)) return false;
    let k = 1;
    let halo = head ? 1 : g.kind === 'reverse' ? REVERSE_HALO : 0;
    if (g.fx !== 0 || g.fz !== 0) {
      const h = Math.hypot(dx, dz) || 1;
      const facing = (dx * g.fx + dz * g.fz) / h;
      if (head) ({ core: k, halo } = headBeam(facing));
      else k = THREE.MathUtils.smoothstep(facing, -0.25, 0.35);
      if (k < 0.01) return false;
    }
    const spec = GLOW[g.kind];
    const color = (head && g.tint) || spec.color;
    if (head) k *= 1 - THREE.MathUtils.smoothstep(d, 0.75 * HEAD_GLOW_RANGE, HEAD_GLOW_RANGE);
    const i = this.glowCount++;
    this.glowPos.setXYZ(i, g.x, g.y, g.z);
    this.glowColor.setXYZ(i, color[0] * k, color[1] * k, color[2] * k);
    this.glowSize.setX(i, spec.size);
    if (head || g.kind === 'reverse') this.glowLamp.setXYZ(i, (g.halfW ?? HEAD_HALF[0]) / (spec.size / 2), (g.halfH ?? HEAD_HALF[1]) / (spec.size / 2), halo);
    else this.glowLamp.setXYZ(i, 0, 0, 0);
    return true;
  }

  /** Adds a reflector's glow, shining back at `gain` (0..1) of its full strength all round; false when it is not drawn. */
  addReflector(x: number, y: number, z: number, gain: number): boolean {
    if (this.glowCount >= GLOW_CAPACITY || gain < 0.02) return false;
    if (Math.hypot(this.cam.x - x, this.cam.y - y, this.cam.z - z) > GLOW_RANGE) return false;
    const spec = GLOW.reflector;
    const i = this.glowCount++;
    this.glowPos.setXYZ(i, x, y, z);
    this.glowColor.setXYZ(i, spec.color[0] * gain, spec.color[1] * gain, spec.color[2] * gain);
    this.glowSize.setX(i, spec.size);
    this.glowLamp.setXYZ(i, 0, 0, 0);
    return true;
  }

  /**
   * Offers a lit car's headlights (its bumper on the ground, heading, strength 0..1); the nearest to the camera light the
   * ground. The player's own car (`own`) always does, at its strength, in a slot of its own.
   */
  offerPool(x: number, z: number, heading: number, strength: number, own = false): void {
    if (strength <= 0) return;
    if (own) {
      const c = this.own;
      c.x = x;
      c.z = z;
      c.heading = heading;
      c.strength = strength;
      this.hasOwn = true;
      return;
    }
    const d2 = (x - this.cam.x) ** 2 + (z - this.cam.z) ** 2;
    if (d2 > POOL_RANGE * POOL_RANGE) return;
    const list = this.candidates;
    if (list.length > HEADLIGHTS && d2 >= list[list.length - 1]!.d2) return;
    let i = list.length;
    while (i > 0 && list[i - 1]!.d2 > d2) i--;
    const c = this.spare.pop() ?? { x: 0, z: 0, heading: 0, strength: 0, d2: 0 };
    c.x = x;
    c.z = z;
    c.heading = heading;
    c.strength = strength;
    c.d2 = d2;
    list.splice(i, 0, c);
    if (list.length > HEADLIGHTS + 1) this.spare.push(list.pop()!);
  }

  /** Writes the frame's headlights (on `ground`) and, on a wet road, the streaks under the nearest glows. */
  finish(ground: (x: number, z: number) => number): void {
    const glowGeo = this.glows.geometry;
    glowGeo.setDrawRange(0, this.glowCount);
    // An empty update range would upload the whole array (WebGL 2 bufferSubData reads a length of 0 as "to the end").
    if (this.glowCount > 0) for (const a of [this.glowPos, this.glowColor, this.glowSize, this.glowLamp]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.glowCount * a.itemSize);
      a.needsUpdate = true;
    }
    const list = this.candidates;
    const first = this.hasOwn ? 1 : 0;
    const n = Math.min(list.length, HEADLIGHTS - first);
    const cut = list.length > n ? Math.sqrt(list[n]!.d2) : POOL_RANGE;
    if (this.hasOwn) this.setHeadlight(0, this.own, this.own.strength, ground);
    for (let i = 0; i < n; i++) {
      const c = list[i]!;
      this.setHeadlight(first + i, c, c.strength * THREE.MathUtils.smoothstep(cut - Math.sqrt(c.d2), 0, POOL_FADE), ground);
    }
    const count = first + n;
    this.poolCount = count;
    this.headlights.uHeadCount.value = count;
    if (this.pools) {
      this.pools.count = count;
      if (count > 0) {
        this.pools.instanceMatrix.needsUpdate = true;
        this.pools.instanceColor!.needsUpdate = true;
      }
    }
    if (this.pools) this.layStreaks(ground);
    else this.layWetLights();
  }

  /** Slot `i` of the headlights (and of the software tier's painted pools): car `c` at strength `k`, on `ground`. */
  private setHeadlight(i: number, c: PoolCandidate, k: number, ground: (x: number, z: number) => number): void {
    const end = POOL_START + POOL_LENGTH;
    const fx = Math.sin(c.heading);
    const fz = Math.cos(c.heading);
    const y0 = ground(c.x, c.z);
    // The light follows the slope; past a drop (a ramp's end, the quay) it tips down 1.5 m at most, so the ground far below stays dark.
    const y1 = Math.max(ground(c.x + fx * end, c.z + fz * end), y0 - 1.5);
    const A = this.headlights.uHeadA.value;
    const B = this.headlights.uHeadB.value;
    A[i * 4] = c.x;
    A[i * 4 + 1] = y0;
    A[i * 4 + 2] = c.z;
    A[i * 4 + 3] = k;
    B[i * 4] = fx;
    B[i * 4 + 1] = fz;
    B[i * 4 + 2] = (y1 - y0) / end;
    if (this.pools) {
      this.q.setFromEuler(this.e.set(-Math.atan2(y1 - y0, end), c.heading, 0, 'YXZ'));
      this.m.compose(this.p.set(c.x + fx * POOL_START, y0 + (y1 - y0) * (POOL_START / end) + 0.05, c.z + fz * POOL_START), this.q, this.s.set(POOL_DECAL_WIDTH, 1, POOL_LENGTH));
      this.pools.setMatrixAt(i, this.m);
      this.pools.setColorAt(i, this.c.setRGB(POOL_PAINT[0] * k, POOL_PAINT[1] * k, POOL_PAINT[2] * k));
    }
  }

  /**
   * Offers a fixed light (a street lamp's head, a signal's lens, a lit shop front) for the wet ground to mirror this frame:
   * its position, linear colour and size (m). These and the vehicle glows compete for the WET_LIGHTS places.
   * A cap limits a light's rank without clipping the colour of the reflection itself.
   */
  offerStreakLight(x: number, y: number, z: number, r: number, g: number, b: number, size = WET_LAMP_SIZE, cap = Infinity): void {
    if (this.wet <= STREAK_MIN_WET || this.lightCount >= LIGHT_CAPACITY) return;
    const dx = x - this.cam.x;
    const dz = z - this.cam.z;
    if (dx * dx + dz * dz > STREAK_RANGE * STREAK_RANGE) return;
    const L = this.lights;
    this.lightCap[this.lightCount] = cap;
    const o = this.lightCount++ * 7;
    L[o] = x;
    L[o + 1] = y;
    L[o + 2] = z;
    L[o + 3] = r;
    L[o + 4] = g;
    L[o + 5] = b;
    L[o + 6] = size;
  }

  /** Keeps candidate `id` at squared distance d2 if it is among the STREAK_CAPACITY nearest so far. */
  private rank(id: number, d2: number, n: number): number {
    const bd = this.bestD;
    const bi = this.bestI;
    if (n >= STREAK_CAPACITY && d2 >= bd[n - 1]!) return n;
    let i = Math.min(n, STREAK_CAPACITY - 1);
    while (i > 0 && bd[i - 1]! > d2) {
      bd[i] = bd[i - 1]!;
      bi[i] = bi[i - 1]!;
      i--;
    }
    bd[i] = d2;
    bi[i] = id;
    return Math.min(n + 1, STREAK_CAPACITY);
  }

  /**
   * The lights the wet ground mirrors this frame: the brightest for their distance, none from behind the camera, the last
   * of them faded out against the first left out, so none comes or goes at once.
   */
  private layWetLights(): void {
    const u = this.wetLights;
    const n0 = Math.min(this.wetLimit, WET_LIGHTS);
    let n = 0;
    if (this.wet > STREAK_MIN_WET && this.dark > 0 && n0 > 0) {
      const { cam, look, lights: L } = this;
      const pos = this.glowPos.array as Float32Array;
      const col = this.glowColor.array as Float32Array;
      // bestD holds minus the score, so rank() keeps the highest.
      const score = (id: number, x: number, z: number, power: number): void => {
        const dx = x - cam.x;
        const dz = z - cam.z;
        const d = Math.hypot(dx, dz);
        if (d > STREAK_RANGE || dx * look.x + dz * look.y < -WET_BEHIND) return;
        const s = (power * (1 - THREE.MathUtils.smoothstep(d, STREAK_RANGE * 0.75, STREAK_RANGE))) / (d + 8);
        if (s > 1e-4) n = this.rank(id, -s, n);
      };
      for (let i = 0; i < this.glowCount; i++) score(i, pos[i * 3]!, pos[i * 3 + 2]!, col[i * 3]! + col[i * 3 + 1]! + col[i * 3 + 2]!);
      for (let j = 0; j < this.lightCount; j++) {
        const o = j * 7;
        const power = (L[o + 3]! + L[o + 4]! + L[o + 5]!) * (1 + L[o + 6]!);
        score(GLOW_CAPACITY + j, L[o]!, L[o + 2]!, Math.min(power, this.lightCap[j]!));
      }
      const cut = n > n0 ? -this.bestD[n0]! : 0;
      n = Math.min(n, n0);
      const A = u.uWetLightA.value;
      const C = u.uWetLightC.value;
      for (let r = 0; r < n; r++) {
        const id = this.bestI[r]!;
        const glow = id < GLOW_CAPACITY;
        const o = glow ? id * 3 : (id - GLOW_CAPACITY) * 7;
        const p = glow ? pos : L;
        for (let k = 0; k < 3; k++) A[r * 4 + k] = p[o + k]!;
        A[r * 4 + 3] = glow ? WET_LAMP_SIZE : L[o + 6]!;
        const fade = this.dark * (cut > 0 ? THREE.MathUtils.smoothstep(-this.bestD[r]! / cut, 1, 1.4) : 1);
        for (let k = 0; k < 3; k++) C[r * 4 + k] = (glow ? col[o + k]! : L[o + 3 + k]!) * fade;
      }
    }
    u.uWetLightN.value = n;
    this.lightCount = 0;
    this.streakCount = n;
    this.streaks.count = 0;
  }

  /**
   * The software tier's wet-road reflections: a flat streak under each of the nearest lights, centred on the mirror point (h / (h + c) of
   * the way from the light's foot to the camera's, h the light's height and c the camera's) and stretched towards the
   * camera. Their brightness follows the wetness and the water's Fresnel at the mirror point (STREAK_FRESNEL).
   */
  private layStreaks(ground: (x: number, z: number) => number): void {
    const s = this.streaks;
    let n = 0;
    if (this.wet > STREAK_MIN_WET) {
      const pos = this.glowPos.array as Float32Array;
      const cam = this.cam;
      let ranked = 0;
      for (let i = 0; i < this.glowCount; i++) {
        const d2 = (cam.x - pos[i * 3]!) ** 2 + (cam.z - pos[i * 3 + 2]!) ** 2;
        if (d2 <= STREAK_RANGE * STREAK_RANGE) ranked = this.rank(i, d2, ranked);
      }
      const L = this.lights;
      for (let j = 0; j < this.lightCount; j++) ranked = this.rank(GLOW_CAPACITY + j, (cam.x - L[j * 7]!) ** 2 + (cam.z - L[j * 7 + 2]!) ** 2, ranked);
      const col = this.glowColor.array as Float32Array;
      for (let r = 0; r < ranked; r++) {
        const id = this.bestI[r]!;
        const glow = id < GLOW_CAPACITY;
        const src = glow ? pos : L;
        const o = glow ? id * 3 : (id - GLOW_CAPACITY) * 7;
        const x = src[o]!;
        const y = src[o + 1]!;
        const z = src[o + 2]!;
        const dx = cam.x - x;
        const dz = cam.z - z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.5) continue;
        const gy = ground(x, z);
        const h = Math.max(0.05, y - gy);
        const c = Math.max(0.2, cam.y - gy);
        const t = h / (h + c);
        const { length, width } = streakSize(h, dist);
        const heading = Math.atan2(dx, dz);
        const mx = x + dx * t;
        const mz = z + dz * t;
        this.q.setFromEuler(this.e.set(0, heading, 0, 'YXZ'));
        this.m.compose(this.p.set(mx - (Math.sin(heading) * length) / 2, ground(mx, mz) + 0.04, mz - (Math.cos(heading) * length) / 2), this.q, this.s.set(width, 1, length));
        s.setMatrixAt(n, this.m);
        // The camera sees the mirror point (h + c) down over `dist` across, so at that angle off the vertical.
        const fresnel = Math.min(1, waterFresnel((h + c) / Math.hypot(dist, h + c)) / STREAK_FRESNEL);
        // Faded out close to the camera, where the mirror point runs under it and a streak would fill the view.
        const k = this.wet * this.dark * 0.5 * fresnel * THREE.MathUtils.smoothstep(dist, STREAK_NEAR, STREAK_NEAR * 3);
        if (glow) s.setColorAt(n, this.c.setRGB(col[o]! * k, col[o + 1]! * k, col[o + 2]! * k));
        else s.setColorAt(n, this.c.setRGB(L[o + 3]! * k, L[o + 4]! * k, L[o + 5]! * k));
        n++;
      }
    }
    this.lightCount = 0;
    this.streakCount = n;
    s.count = n;
    if (n > 0) {
      s.instanceMatrix.needsUpdate = true;
      s.instanceColor!.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const o of [this.glows, this.streaks, ...(this.pools ? [this.pools] : [])]) {
      o.geometry.dispose();
      o.material.dispose();
    }
    this.pools?.dispose();
    this.streaks.dispose();
    this.haze.dispose();
  }
}

/**
 * Street-lamp haze: a wide, faint glow round every lamp head at night, on top of the lamp's own halo (props.ts), as the
 * air scatters the light. In rain the drops scatter far more: the haze grows by HAZE_RAIN_SIZE and brightens by
 * HAZE_RAIN_GAIN. It shares the lamp halos' position and on/off attributes (a knocked-over lamp's goes dark with its
 * halo), so it is one static batch, one draw call, on every tier. Depth-tested: a lamp behind a building shows none.
 */
export const HAZE_SIZE = 2.1;
export const HAZE_COLOR: Rgb = [0.34, 0.27, 0.17];
export const HAZE_RAIN_SIZE = 1.3;
export const HAZE_RAIN_GAIN = 1.6;
/** The haze never draws larger than this many pixels across (a lamp next to the camera would fill the screen). */
const HAZE_MAX_PX = 300;
const HAZE_PULL = 0.6;

const HAZE_VS = /* glsl */ `
uniform float uPixelsPerMetre;
uniform float uSize;
varying float vOn;
#include <fog_pars_vertex>
void main() {
  vOn = color.r;
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  gl_PointSize = vOn > 0.5 ? min( uSize * uPixelsPerMetre / max( 0.05, - mvPosition.z ), ${HAZE_MAX_PX.toFixed(1)} ) : 0.0;
  gl_Position = projectionMatrix * vec4( mvPosition.xyz * max( 0.0, 1.0 - ${HAZE_PULL.toFixed(2)} / length( mvPosition.xyz ) ), 1.0 );
  #include <fog_vertex>
}`;

const HAZE_FS = /* glsl */ `
uniform vec3 uColor;
varying float vOn;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  // Rain stretches the scattered lamp haze vertically, keeping the halo atmospheric instead of perfectly circular.
  vec2 hazeShape = c * vec2( 0.82, 1.12 );
  float r2 = dot( hazeShape, hazeShape );
  if ( r2 >= 1.0 || vOn < 0.5 ) discard;
  float a = exp( - r2 * 6.5 ) * pow( max( 0.0, 1.0 - r2 ), 1.6 );
  ${FOG_FADE}
  gl_FragColor = vec4( uColor * a, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The haze's size (m) and brightness (0 by day) at a darkness and rain. */
export function hazeLevel(night: number, rain: number): { size: number; gain: number } {
  const r = Math.max(0, Math.min(1, rain));
  return { size: HAZE_SIZE * (1 + (HAZE_RAIN_SIZE - 1) * r), gain: THREE.MathUtils.smoothstep(night, 0.35, 0.8) * (1 + (HAZE_RAIN_GAIN - 1) * r) };
}

export class LampHaze {
  readonly material: THREE.ShaderMaterial;
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  gain = 0;
  size = HAZE_SIZE;

  constructor(private readonly group: THREE.Group) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: HAZE_VS,
      fragmentShader: HAZE_FS,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uPixelsPerMetre: { value: 800 }, uSize: { value: HAZE_SIZE }, uColor: { value: new THREE.Color() } }]),
      vertexColors: true,
      fog: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.material.name = 'lamp-haze';
  }

  /** Draws round the lamp halos' points (PropsView's 'lampHalos'), sharing their position and on/off colour attributes. */
  attach(halos: THREE.Object3D | undefined): void {
    const src = (halos as THREE.Points | undefined)?.geometry;
    if (!src?.getAttribute('position') || !src.getAttribute('color')) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', src.getAttribute('position'));
    geo.setAttribute('color', src.getAttribute('color'));
    const points = new THREE.Points(geo, this.material);
    points.name = 'lamp-haze';
    points.frustumCulled = false;
    points.renderOrder = 3;
    points.visible = false;
    this.group.add(points);
    this.points = points;
  }

  update(night: number, rain: number, pixelsPerMetre: number): void {
    const { size, gain } = hazeLevel(night, rain);
    this.gain = gain;
    this.size = size;
    const u = this.material.uniforms;
    u.uSize!.value = size;
    u.uPixelsPerMetre!.value = pixelsPerMetre;
    const rainCool = 0.28 * Math.max(0, Math.min(1, rain));
    (u.uColor!.value as THREE.Color).setRGB(
      ((1 - rainCool) * HAZE_COLOR[0] + rainCool * 0.24) * gain,
      ((1 - rainCool) * HAZE_COLOR[1] + rainCool * 0.31) * gain,
      ((1 - rainCool) * HAZE_COLOR[2] + rainCool * 0.48) * gain,
    );
    if (this.points) this.points.visible = gain > 0.005;
  }

  dispose(): void {
    // The attributes belong to the lamp halos.
    this.material.dispose();
  }
}

/**
 * The city's fixed lights after dark, on High: a halo round each lamp that the city's geometry lights by its own glow
 * (aircraft beacons, porch lamps, the lamps over the garage doors and in the shops' doorways), and the light that falls
 * on the ground in front of a lit shop window, a doorway, a porch or a garage door, an additive decal fading over two or
 * three metres. Each goes on and off with the glass and the lamp it belongs to (`frontLit`, city/openHours.ts), so there is
 * no pool in front of a closed shop. Two draws in all (the halos' points and the pools' instances), static: nothing is
 * written per frame. Medium and Low draw the lamps' own glow (the trim's) without them.
 */
export type CityLightClass = FrontLight | 'beacon';
export const CITY_LIGHT_CLASS: Readonly<Record<CityLightClass, number>> = { ...FRONT_LIGHT, beacon: 5 };

/** A pool of light on the ground before a wall: its middle at the wall's foot, `w` m along the wall, `reach` m out along (nx, nz). */
export interface CityPool {
  cls: CityLightClass;
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  w: number;
  reach: number;
  /** When it goes off: a shop's packed hours (packHours), else the frontage's seed 0..1; for a beacon its phase. */
  seed: number;
  color: Rgb;
}

/** A halo round a lamp: its centre, size (m) and colour at full night (each under BLOOM_THRESHOLD). */
export interface CityHalo {
  cls: CityLightClass;
  x: number;
  y: number;
  z: number;
  size: number;
  seed: number;
  color: Rgb;
}

/** The most halos and pools the city may have (a build that wants more is a mistake, and the test says so). */
export const CITY_HALO_CAP = 8192;
export const CITY_POOL_CAP = 8192;
/** Beacons fog as if this much nearer: they are meant to be seen across the bay. */
const BEACON_FOG = 0.4;

/** A frontage's light by its hours or seed, or a beacon's pulse. */
const CITY_LIGHT_ON = /* glsl */ `
uniform float uNight;
uniform float uOccupancy;
uniform float uHour;
uniform float uTime;
${FRONT_LIT_GLSL}
float cityLightOn(float cls, float sd) {
  if (cls < 4.5) return frontLit(cls, sd, uHour, uOccupancy);
  float x = fract(uTime / (2.6 + 0.8 * sd) + sd);
  return 0.06 + smoothstep(0.0, 0.06, x) * (1.0 - smoothstep(0.22, 0.45, x));
}`;

const CITY_HALO_VS = /* glsl */ `
attribute vec3 aColor;
attribute vec3 aHalo;
uniform float uPixelsPerMetre;
varying vec3 vColor;
${CITY_LIGHT_ON}
#include <fog_pars_vertex>
void main() {
  vColor = aColor * cityLightOn(aHalo.y, aHalo.z) * uNight;
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  gl_PointSize = dot( vColor, vec3( 1.0 ) ) > 0.002 ? max( aHalo.x * uPixelsPerMetre / max( 0.05, - mvPosition.z ), ${GLOW_MIN_PX.toFixed(1)} ) : 0.0;
  gl_Position = projectionMatrix * vec4( mvPosition.xyz * max( 0.0, 1.0 - ${GLOW_PULL.toFixed(2)} / length( mvPosition.xyz ) ), 1.0 );
  #include <fog_vertex>
  #ifdef USE_FOG
    if ( aHalo.y > 4.5 ) vFogDepth *= ${BEACON_FOG.toFixed(2)};
  #endif
}`;

const CITY_HALO_FS = /* glsl */ `
varying vec3 vColor;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot( c, c );
  if ( r2 >= 1.0 ) discard;
  float skirt = ( 1.0 - r2 ) * ( 1.0 - r2 );
  float a = skirt * ( 0.25 + 0.75 * exp( - r2 * 10.0 ) );
  ${FOG_FADE}
  gl_FragColor = vec4( vColor * a, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The pools: uv.x across the wall (0..1), uv.y out from it (0 at the wall, 1 at its reach). */
const CITY_POOL_VS = /* glsl */ `
attribute vec2 aPool;
varying vec2 vUv;
varying vec3 vColor;
${CITY_LIGHT_ON}
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vColor = instanceColor * cityLightOn(aPool.x, aPool.y) * uNight;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  // An unlit pool (by day, a dark porch) is moved out of the view: it would add nothing at a fill cost.
  if ( dot( vColor, vec3( 1.0 ) ) < 0.002 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  #include <fog_vertex>
}`;

const CITY_POOL_FS = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
#include <fog_pars_fragment>
void main() {
  float across = abs( vUv.x - 0.5 ) * 2.0;
  // Clamped: with multisampling a pixel's centre may lie outside the triangle that covers one of its samples, and on a
  // pool seen edge on from across the bay the uv there runs to hundreds below 0, whose exp is infinite.
  float out01 = clamp( vUv.y, 0.0, 1.0 );
  // Strongest at the wall, about a third of it 1.2 m out on a 3 m reach, nothing at its end; soft at the window's ends.
  float a = ( 1.0 - smoothstep( 0.55, 1.0, across ) ) * exp( - 2.6 * out01 ) * ( 1.0 - smoothstep( 0.6, 1.0, out01 ) );
  ${FOG_FADE}
  gl_FragColor = vec4( vColor * a, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** How much of a pool's colour reaches the ground `out` m from its wall on a `reach` m pool, along its middle: the shader's maths. */
export function cityPoolShape(out: number, reach: number): number {
  const v = Math.min(1, Math.max(0, out / reach));
  const k = Math.min(1, Math.max(0, (v - 0.6) / 0.4));
  return Math.exp(-2.6 * v) * (1 - k * k * (3 - 2 * k));
}

export interface CityLightUniforms {
  night: { value: number };
  occupancy: { value: number };
  hour: { value: number };
  time: { value: number };
}

export class CityLights {
  readonly group = new THREE.Group();
  readonly halos: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly pools: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly size = new THREE.Vector2();

  constructor(halos: readonly CityHalo[], pools: readonly CityPool[], u: CityLightUniforms) {
    if (halos.length > CITY_HALO_CAP || pools.length > CITY_POOL_CAP) throw new Error(`city lights over their caps: ${halos.length} halos, ${pools.length} pools`);
    this.group.name = 'city-lights';
    const shared = { uNight: u.night, uOccupancy: u.occupancy, uHour: u.hour, uTime: u.time };
    const geo = new THREE.BufferGeometry();
    const hp = new Float32Array(halos.length * 3);
    const hc = new Float32Array(halos.length * 3);
    const hk = new Float32Array(halos.length * 3);
    halos.forEach((h, i) => {
      hp.set([h.x, h.y, h.z], i * 3);
      hc.set(h.color, i * 3);
      hk.set([h.size, CITY_LIGHT_CLASS[h.cls], h.seed], i * 3);
    });
    geo.setAttribute('position', new THREE.BufferAttribute(hp, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(hc, 3));
    geo.setAttribute('aHalo', new THREE.BufferAttribute(hk, 3));
    const haloMat = additive(CITY_HALO_VS, CITY_HALO_FS, { uPixelsPerMetre: { value: 800 } });
    Object.assign(haloMat.uniforms, shared);
    haloMat.side = THREE.FrontSide;
    haloMat.name = 'city-halos';
    this.halos = new THREE.Points(geo, haloMat);
    this.halos.name = 'city-halos';
    this.halos.frustumCulled = false;
    this.halos.renderOrder = 2;
    // A metre's size in pixels 1 m away, from the camera this draw is for.
    this.halos.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getDrawingBufferSize(this.size);
      const p = (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5]!;
      haloMat.uniforms.uPixelsPerMetre!.value = (this.size.y / 2) * p;
    };
    const poolMat = additive(CITY_POOL_VS, CITY_POOL_FS);
    Object.assign(poolMat.uniforms, shared);
    poolMat.name = 'city-pools';
    // Drawn from either side in one pass: three draws a double-sided transparent material twice, back then front.
    poolMat.forceSinglePass = true;
    // x across the wall (-0.5..0.5), z out from it (0..1), uv.y running with z (drawn from both sides).
    const plane = decalGeometry();
    const kinds = new Float32Array(Math.max(1, pools.length) * 2);
    pools.forEach((p, i) => {
      kinds[i * 2] = CITY_LIGHT_CLASS[p.cls];
      kinds[i * 2 + 1] = p.seed;
    });
    plane.setAttribute('aPool', new THREE.InstancedBufferAttribute(kinds, 2));
    this.pools = new THREE.InstancedMesh(plane, poolMat, Math.max(1, pools.length));
    this.pools.name = 'city-pools';
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    const at = new THREE.Vector3();
    const size = new THREE.Vector3();
    pools.forEach((p, i) => {
      // The decal's +z runs out from the wall: turn it to (nx, nz).
      q.setFromAxisAngle(up, Math.atan2(p.nx, p.nz));
      m.compose(at.set(p.x, p.y, p.z), q, size.set(p.w, 1, p.reach));
      this.pools.setMatrixAt(i, m);
      this.pools.setColorAt(i, c.setRGB(p.color[0], p.color[1], p.color[2]));
    });
    if (pools.length === 0) this.pools.setColorAt(0, c.setRGB(0, 0, 0));
    this.pools.count = pools.length;
    this.pools.frustumCulled = false;
    this.pools.castShadow = false;
    this.pools.receiveShadow = false;
    this.pools.renderOrder = 2;
    this.group.add(this.halos, this.pools);
  }

  dispose(): void {
    this.halos.geometry.dispose();
    this.halos.material.dispose();
    this.pools.geometry.dispose();
    this.pools.material.dispose();
    this.pools.dispose();
  }
}
