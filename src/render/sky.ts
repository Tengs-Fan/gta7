// The sky dome's shader and the rules it draws by: the clouds (cumulus in a slab over a flat base, cirrus above them,
// scud and rain shafts under a rain deck), the dusk's and dawn's colours, the sun's and moon's discs, and the stars.
// Environment (environment.ts) owns the dome and sets its uniforms each frame from the clock and the weather.

import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math';
import { SKY_GLOW_FALL, SKY_MOON_HALO, SKY_SUN_HALO } from './sea';
import { COAST_WEIGHT, STRAIT } from './coastalRange';
import { CLOUD_MAP_READ } from './cloudMap';
import { DUSK_SKY_GLSL, HAZE_GLSL, SEA_HAZE_GLSL } from './haze';
import { SKY_NOISE_SIZE } from './skyNoise';
import { AURORA_SKY } from './aurora';

/** Game hours since midnight before day 1: the one clock every moving part of the sky runs on, shared by every client. */
export function skyHours(day: number, hours: number): number {
  return (day - 1) * 24 + hours;
}

/** Real seconds `T` game hours take at the default clock (a game minute a second): the clouds drift and the stars twinkle in these. */
export const SKY_SECONDS_PER_HOUR = 60;

/**
 * The cloud layers' tiles (m across): the cumulus's plan (`base`, clouds 600 m to 2 km) and the broad noise that fills
 * some fields and bares others (`sway`, read turned by SWAY_TURN, so the two never line up again within sight), the
 * crumble on their edges (`detail`), the cirrus's fibres (`fibre`, drawn out FIBRE_STRETCH times along their wind) and
 * where the cirrus lies (`patch`), and the scud under a rain deck (`scud`). All but the billows are the one tile of skyNoise.
 */
export const CLOUD_TILE = { base: 9500, sway: 31000, detail: 1300, fibre: 16000, patch: 40000, scud: 3200 } as const;
export const SWAY_TURN = 0.65;
export const FIBRE_STRETCH = 3;
/** The field's values from a cloud's edge to its full height, above the threshold. */
export const CLOUD_RISE = 0.2;
/** Height of the cirrus (m above the sea), and of the scud. */
export const CIRRUS_ALT = 8500;
export const SCUD_ALT = 550;
/**
 * How fast each layer drifts (m/s at the default clock): the cumulus, its billows a little slower and rising (so the
 * heads boil as they go), the cirrus faster and CIRRUS_VEER rad off, the scud faster than the deck above it.
 */
export const CLOUD_DRIFT = { base: 12, billow: 10.5, rise: 1.5, fibre: 26, scud: 22 } as const;
export const CIRRUS_VEER = 0.45;
/**
 * The clouds' heading (rad from +z towards +x), the same always. The street's wind swings up to 15 degrees a game hour
 * and every change of weather bends it; turning the field with it would swing clouds ten kilometres off sideways at
 * 45 m/s, so the air up there keeps its own course.
 */
export const CLOUD_HEADING = 0.9;

/**
 * The clouds' slab by weather (m): its flat base, how tall a cloud may stand over it, and how far the clouds close into a
 * deck. Fair weather: a base at 1400 m and heads up to 1100 m over it; overcast lowers and flattens it, rain lowers it
 * further, and a storm's is the lowest and the deepest.
 */
export const CLOUD_DECK = { base: 1400, overcastBase: 1150, rainDrop: 300, stormDrop: 150, thick: 1100, overcastThick: 900, rainThick: 300, stormThick: 700 } as const;

/** The slab's shape for a weather (cloud, rain, storm 0..1): base, thickness, flatness. */
export function cloudDeck(cloud: number, rain: number, storm: number, out: { base: number; thick: number; flat: number }): { base: number; thick: number; flat: number } {
  const c = clamp(cloud, 0, 1);
  const r = clamp(rain, 0, 1);
  const s = clamp(storm, 0, 1);
  out.base = CLOUD_DECK.base + (CLOUD_DECK.overcastBase - CLOUD_DECK.base) * c - CLOUD_DECK.rainDrop * r - CLOUD_DECK.stormDrop * s;
  out.thick = CLOUD_DECK.thick + (CLOUD_DECK.overcastThick - CLOUD_DECK.thick) * c + CLOUD_DECK.rainThick * r + CLOUD_DECK.stormThick * s;
  out.flat = smoothstep(0.35, 0.95, c);
  return out;
}

/** x mod 1, in 0..1. */
function frac(x: number): number {
  return x - Math.floor(x);
}

/**
 * A layer's texture offset: the camera's place in the layer's frame (along `u` and across it) less how far the layer has
 * drifted (`along` and `across` m), in tiles of `tileU` by `tileV` m, wrapped to one tile in double precision (the
 * tile repeats, so the wrap shows nothing). The shader adds the view ray's own offset in the same frame.
 */
export function layerOffset(camX: number, camZ: number, u: THREE.Vector2, along: number, across: number, tileU: number, tileV: number, out: THREE.Vector2): THREE.Vector2 {
  const a = camX * u.x + camZ * u.y;
  const b = -camX * u.y + camZ * u.x;
  return out.set(frac((a - along) / tileU), frac((b - across) / tileV));
}

/**
 * The moon: one cycle of phases every MOON_CYCLE game days, about a waxing gibbous on the first night; its phase
 * angle (0 full) stops at MOON_MAX_PHASE, a thin crescent, because the night's moonlight (MOON_I) does not wane with it.
 */
export const MOON_CYCLE = 29.53;
const MOON_AGE0 = 0.4;
export const MOON_MAX_PHASE = (150 / 180) * Math.PI;

/** The moon's phase angle (rad, 0 full, MOON_MAX_PHASE at its thinnest) at game hours T (skyHours). */
export function moonPhaseAngle(T: number): number {
  const age = frac(T / 24 / MOON_CYCLE + MOON_AGE0);
  return Math.min(MOON_MAX_PHASE, Math.PI * Math.abs(1 - 2 * age));
}

/** The lit share of the moon's disc at a phase angle. */
export function moonLit(angle: number): number {
  return (1 + Math.cos(angle)) / 2;
}

/** Latitude of the sky's pole: the stars turn about the north (-z) this far above the horizon. */
const STAR_LAT = (34 * Math.PI) / 180;
const STAR_POLE = new THREE.Vector3(0, Math.sin(STAR_LAT), -Math.cos(STAR_LAT));
/** Sidereal turns per solar day. */
const SIDEREAL = 366.2422 / 365.2422;
const tmpM4 = new THREE.Matrix4();

/** The rotation from a view direction into the stars' own frame at game hours T: the sky turns east to west once a sidereal day. */
export function starRotation(T: number, out: THREE.Matrix3): THREE.Matrix3 {
  const turns = frac((T / 24) * SIDEREAL);
  return out.setFromMatrix4(tmpM4.makeRotationAxis(STAR_POLE, turns * Math.PI * 2));
}

/**
 * The sun's disc (radius as a chord, about the angle in rad): 0.55 degrees high in the sky, swelling to 0.9 at the
 * horizon, where it is also flattened and softer; its radiance at its centre (scene-linear, before the palette's
 * colour): high in the sky it blooms (above the bloom's 2.6 threshold, under its 6 cap), at the horizon it is a
 * soft orange disc that does not.
 */
export const SUN_DISC = { radius: 0.0096, lowRadius: 0.0157, peak: 4.2, lowPeak: 1.9 } as const;

/** 0..1: how low the sun is for its disc, 1 on the horizon, 0 from 14 degrees up. */
export function sunLow(sunY: number): number {
  return 1 - smoothstep(0, 0.24, sunY);
}

/** The disc's radiance at its centre for a sun height (before its colour and visibility). */
export function sunDiscPeak(sunY: number): number {
  const k = sunLow(sunY);
  return SUN_DISC.peak + (SUN_DISC.lowPeak - SUN_DISC.peak) * k;
}

/** Elevation (sine) at which the dome's haze band meets the sky: below it the dome fades to the fog's colour, at 0 it is the fog's. */
export const HAZE_BAND = 0.045;
/** Distance (m) over which a cloud sinks into the haze by 1 - 1/e: 15 km out (8 degrees up) a third of it is haze. */
export const CLOUD_HAZE = 36000;
/**
 * How the sky's own gradient climbs (the exponent of the elevation): up to 17 degrees as the sea regrades its reflection
 * (sea.ts), and faster above, so the sky between the clouds is blue; dusk narrows it away from the sun.
 */
const GRADIENT_POW = { low: 0.55, high: 0.4 } as const;

/** Channels in a strike: the one the thunder comes from, one ahead of the viewer and one behind. */
export const BOLTS = 3;

/**
 * A strike's channels, seen from (camX, camZ), for the shader (unit bearing xz, distance in m, seed): the first where the
 * strike is, the second within a few degrees of where the viewer looks (`facing`, the camera's heading), so it falls
 * into the strip of sky a street leaves open, and the third behind them. Seeds come from the strike's place, so the
 * first is the same bolt for every client.
 */
export function boltChannels(x: number, z: number, camX: number, camZ: number, facing: number, out: THREE.Vector4[]): void {
  const dx = x - camX;
  const dz = z - camZ;
  const dist = clamp(Math.hypot(dx, dz), 450, 1600);
  const bearing = Math.atan2(dx, dz);
  const seed = frac(x * 0.0137 + z * 0.0291) * 50 + 1;
  for (let i = 0; i < BOLTS; i++) {
    const at = i === 0 ? bearing : i === 1 ? facing + 0.12 * (frac(seed * 3.17) - 0.5) : facing + Math.PI + 1.2 * (frac(seed * 6.34) - 0.5);
    const far = i === 0 ? dist : 900 + 500 * frac(seed * 1.73 * i);
    out[i]!.set(Math.sin(at), Math.cos(at), far, seed + 17 * i);
  }
}

export const SKY_VS = /* glsl */ `
varying vec3 vDir;
void main() {
  // The sphere is centred on the camera: the interpolated (not normalised) position is the exact
  // point of each pixel's view ray on its triangle, so patterns never bend at the triangle edges.
  vDir = position;
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w; // keep at far plane
}`;

const f = (x: number, d = 1): string => x.toFixed(d);

/**
 * The dome's fragment shader. `sunLo`, `sunHi`: the sun's visibility ramp (environment's sunVisibility); `starsAway`:
 * how much brighter the stars grow off the city's land.
 */
export function skyFragmentShader(c: { sunLo: number; sunHi: number; starsAway: number }): string {
  const T = CLOUD_TILE;
  return /* glsl */ `
#define BOLTS ${BOLTS}
#define SUN_LO ${c.sunLo.toFixed(4)}
#define SUN_HI ${c.sunHi.toFixed(4)}
#define TEXELS ${f(SKY_NOISE_SIZE)}
#define BASE_TILE ${f(T.base)}
#define DETAIL_TILE ${f(T.detail)}
#define FIBRE_TILE ${f(T.fibre)}
#define PATCH_TILE ${f(T.patch)}
#define SCUD_TILE ${f(T.scud)}
#define CLOUD_RISE ${f(CLOUD_RISE, 3)}
#define FIBRE_STRETCH ${f(FIBRE_STRETCH)}
#define CIRRUS_ALT ${f(CIRRUS_ALT)}
#define SCUD_ALT ${f(SCUD_ALT)}
#define HAZE_BAND ${HAZE_BAND.toFixed(3)}
#define CLOUD_HAZE ${f(CLOUD_HAZE)}
uniform vec3 uTop;
uniform vec3 uHorizon;
// The fog's colour (the same object as scene.fog.color): the sky's gradient meets it at the horizon.
uniform vec3 uFog;
// ...and the haze's by bearing at dusk and dawn, which it meets then (haze.ts).
${HAZE_GLSL}${DUSK_SKY_GLSL}
${SEA_HAZE_GLSL}
uniform vec3 uGlow;
uniform vec3 uCityGlow;
// Towards the city's centre (xz), and how far off the city's land the camera is (cityAway).
uniform vec2 uCityGlowDir;
uniform float uCityAway;
// The city's centre from the camera (m, xz), its reach, and the sodium light it throws up on the clouds' undersides.
uniform vec2 uCityRel;
uniform float uCityReach;
uniform vec3 uCityUnder;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
// The sun's disc: its colour times radiance (visibility included), its radius, and how low it stands (sunLow).
uniform vec3 uSunDisc;
uniform float uSunSize;
uniform float uSunLow;
uniform vec3 uMoonDir;
uniform vec3 uLightDir;
uniform float uLightAmt;
uniform float uStars;
uniform float uNoon;
uniform float uMoon;
// The moon's phase angle (0 full), and the light that the thin cloud's ring round it takes (22 degrees out).
uniform float uMoonPhase;
uniform float uHalo;
uniform float uNight;
// Dusk and dawn: how strongly the horizon warms towards the sun and cools away from it, the gold along the
// horizon towards it, the horizon's colour towards the sun (pinker at dawn) and away from it, the earth's shadow on the eastern sky after sunset (strength, its top as a sine, its colour) and the pink
// band above it.
uniform float uDusk;
uniform vec3 uDuskGlow;
uniform vec3 uHorizonSun;
uniform vec3 uHorizonAway;
uniform float uEarthShadow;
uniform float uEarthShadowH;
uniform vec3 uEarthShadowCol;
uniform vec3 uBeltCol;
// The night's darkest sky: deep blue, never black.
uniform vec3 uNightFloor;
// The clouds' two maps (cloudMap.ts): red the sun's (or the moon's) light on them, green the sky's, blue the ground's,
// all times the alpha; how far the second has faded in, where each was drawn from, and the height they are held at.
uniform sampler2D uCloudA;
uniform sampler2D uCloudB;
uniform float uCloudFade;
uniform vec3 uCloudOffA;
uniform vec3 uCloudOffB;
uniform float uCloudHold;
// The field value a cloud starts at, for the software sky, which draws the plan alone at the slab's base (m).
uniform float uCloudT;
uniform float uCloudBase;
// 1 on High and Medium, whose clouds' edges crumble finer than their maps' texels; Low saves the read.
uniform float uFine;
// The clouds' light: the sun (or the moon) on them, the sky's light and the ground's; and the light the cirrus takes (it
// sees the sun longer after sunset).
uniform vec3 uCloudSun;
uniform vec3 uCloudAmb;
uniform vec3 uCloudBounce;
// The last red of the west on the undersides over there, once the sun has left the clouds.
uniform vec3 uCloudWarm;
uniform vec3 uHighSun;
uniform float uHighAmt;
uniform float uScud;
uniform float uRainShaft;
uniform sampler2D uSkyNoise;
// The layers' frames: the wind's heading (xz) and the cirrus's; each read's offset in its tiles (layerOffset).
uniform vec2 uWindDir;
uniform vec2 uHighDir;
uniform vec2 uOffBase;
uniform vec2 uOffDetail;
uniform vec2 uOffFibre;
uniform vec2 uOffPatch;
uniform vec2 uOffScud;
uniform float uShaftOff;
uniform mat3 uStarRot;
uniform float uTwinkle;
uniform float uCamY;
// Weather: cloud greyness 0..1, lightning flash 0..1.
uniform float uOvercast;
uniform float uFlash;
// The strike's channels: each one's bearing (unit xz), how far off it stands (m) and its seed; how brightly they glow
// (they outlast the flash a little); and where the first enters the clouds, which light up most round it.
uniform vec4 uBolt[BOLTS];
uniform float uBoltGlow;
uniform vec3 uBoltTop;
uniform float uSouthOpen;
varying vec3 vDir;

${AURORA_SKY}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
${CLOUD_MAP_READ}
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// A horizontal offset (m, world xz) in a layer's frame: along its heading, and across it.
vec2 frameOf(vec2 xz, vec2 u) { return vec2(dot(xz, u), dot(xz, vec2(-u.y, u.x))); }

// The mip level for a read of a tile \`tile\` m across at \`dist\` m along the ray: the pixel's footprint there in texels,
// stretched by the grazing angle (half way, so the far clouds keep some shape).
float lodAt(float dist, float tile, float pix, float graze) {
  return max(0.0, log2(max(dist * pix * graze * TEXELS / tile, 1e-6)));
}

// One jittered point star per cell of a cube-face grid, sized in pixels via fwidth so stars stay 1-2 px wide at any
// field of view; denser and with a faint glow along the band (the galaxy's plane), coloured from blue-white to orange,
// most of them faint.
vec3 stars(vec3 d, float pix, float band) {
  const float K = 160.0;
  vec3 a = abs(d);
  float face;
  vec2 uv;
  if (a.x >= a.y && a.x >= a.z) { face = d.x > 0.0 ? 0.0 : 1.0; uv = d.zy / a.x; }
  else if (a.y >= a.z) { face = d.y > 0.0 ? 2.0 : 3.0; uv = d.xz / a.y; }
  else { face = d.z > 0.0 ? 4.0 : 5.0; uv = d.xy / a.z; }
  vec2 cell = floor((uv * 0.5 + 0.5) * K);
  vec2 key = cell + vec2(face * 211.0, face * 97.0);
  if (hash12(key + 0.5) > 0.05 + 0.16 * band) return vec3(0.0);
  vec2 jit = hash22(key);
  vec2 c = (cell + 0.25 + 0.5 * jit) / K * 2.0 - 1.0;
  vec3 s;
  if (face < 1.5) s = vec3(face < 0.5 ? 1.0 : -1.0, c.y, c.x);
  else if (face < 3.5) s = vec3(c.x, face < 2.5 ? 1.0 : -1.0, c.y);
  else s = vec3(c.x, c.y, face < 4.5 ? 1.0 : -1.0);
  float mag = pow(hash12(key * 1.7 + 3.1), 9.0);
  float r = length(d - normalize(s)) / pix;
  float core = 1.0 - smoothstep(0.25 + 0.4 * mag, 0.85 + 0.75 * mag, r);
  float tw = 0.75 + 0.25 * sin(uTwinkle * (1.5 + 3.0 * jit.x) + jit.y * 40.0);
  float temp = hash12(key * 2.3);
  vec3 tint = temp < 0.55 ? mix(vec3(0.66, 0.76, 1.0), vec3(1.0, 0.97, 0.92), temp / 0.55) : mix(vec3(1.0, 0.97, 0.92), vec3(1.0, 0.72, 0.45), (temp - 0.55) / 0.45);
  return tint * core * (0.07 + 2.2 * mag) * tw;
}

// The clouds along a ray, laid over the sky behind them: the maps' light in this frame's colours.
vec3 layClouds(vec3 sky, vec3 d, vec3 haze, float pix) {
  if (d.y <= 0.012) return sky;
  vec4 m = mix(cloudMap(uCloudA, d, uCloudOffA), cloudMap(uCloudB, d, uCloudOffB), uCloudFade);
  if (m.a < 0.004) return sky;
  float dist = (uCloudHold - uCamY) / d.y;
  vec3 light = m.rgb / m.a;
  float a = m.a;
  if (uFine > 0.5) {
    // The map's texels are up to a tenth of a degree: the edge crumbles below that by a finer noise in the clouds' own place.
    vec2 w = frameOf(d.xz * dist, uWindDir);
    float det = textureLod(uSkyNoise, uOffDetail + w / DETAIL_TILE, lodAt(dist, DETAIL_TILE, pix, 1.0)).b;
    a = clamp(a + (a * (1.0 - a)) * 3.2 * (det - 0.45), 0.0, 1.0);
    light *= 0.94 + 0.12 * det;
  }
  // By night only the thick of a cloud stands out from the sky: its edges go over into it.
  a *= mix(1.0, 0.45 + 0.4 * a, uNight);
  // Thin edges towards the light glow (the droplets scatter forwards).
  float ahead = max(dot(d, uLightDir), 0.0);
  float ahead2 = ahead * ahead;
  float sun = light.r * (0.9 + (0.35 + 1.5 * (1.0 - a)) * ahead2 * ahead2 * ahead2);
  // The city's sodium light on the undersides over it.
  float overCity = 1.0 - smoothstep(uCityReach * 0.5, uCityReach * 1.6, length(d.xz * dist - uCityRel));
  vec3 c = uCloudSun * sun + uCloudAmb * light.g + (uCloudBounce + uCityUnder * overCity) * light.b;
  float west = clamp(0.5 + 0.5 * dot(normalize(d.xz + vec2(1e-5)), normalize(uSunDir.xz + vec2(1e-5))), 0.0, 1.0);
  c += uCloudWarm * light.b * west * west * west * west;
  // Against a low sun their bodies are dark and only the edges burn.
  c *= 1.0 - 0.55 * uDusk * (1.0 - uOvercast) * west * west * west * west * west * west * smoothstep(0.45, 1.0, a);
  // Lightning lights the clouds from inside, most round the strike.
  float near = max(dot(d, uBoltTop), 0.0);
  c += vec3(0.5, 0.55, 0.72) * uFlash * (0.2 + 0.9 * near * near * near * near) * (0.2 + 1.0 * light.g);
  // Under the bloom's threshold: in the sky only the sun's disc blooms.
  c *= min(1.0, 2.2 / max(max(c.r, max(c.g, c.b)), 1e-4));
  c = mix(c, haze, 1.0 - exp(-dist / CLOUD_HAZE));
  return mix(sky, c, a * smoothstep(0.012, 0.05, d.y));
}

// The cirrus: fibres drawn out along their own wind, high and thin, lit long after the sun has left the cumulus.
vec4 cirrus(vec3 d, float pix) {
  if (d.y <= 0.02) return vec4(0.0);
  float dist = (CIRRUS_ALT - uCamY) / d.y;
  vec2 w = frameOf(d.xz * dist, uHighDir);
  float graze = mix(1.0, 1.0 / d.y, 0.5);
  float fib = textureLod(uSkyNoise, uOffFibre + vec2(w.x / (FIBRE_TILE * FIBRE_STRETCH), w.y / FIBRE_TILE), lodAt(dist, FIBRE_TILE, pix, graze)).a;
  float field = textureLod(uSkyNoise, uOffPatch + w / PATCH_TILE, lodAt(dist, PATCH_TILE, pix, graze)).g;
  float a = smoothstep(0.25, 0.75, fib) * smoothstep(0.62 - 0.4 * uHighAmt, 0.85 - 0.2 * uHighAmt, field) * uHighAmt * 0.55;
  vec3 col = uHighSun * (1.0 + 0.8 * pow(max(dot(d, uSunDir), 0.0), 8.0)) + uCloudAmb * 0.5;
  return vec4(col, a * smoothstep(0.02, 0.12, d.y));
}

// Scud under a rain deck: low ragged cloud, darker than the deck and racing under it.
vec3 scud(vec3 sky, vec3 d, vec3 haze, float pix) {
  if (d.y <= 0.012) return sky;
  float dist = max(SCUD_ALT - uCamY, 40.0) / d.y;
  vec2 w = frameOf(d.xz * dist, uWindDir);
  float det = textureLod(uSkyNoise, uOffScud + w / SCUD_TILE, lodAt(dist, SCUD_TILE, pix, mix(1.0, 1.0 / d.y, 0.5))).b;
  float a = smoothstep(0.5, 0.95, det) * uScud * 0.6 * smoothstep(0.012, 0.09, d.y);
  return mix(sky, mix(uCloudAmb * 0.62 + uCloudBounce * 0.3, haze, 1.0 - exp(-dist / CLOUD_HAZE)), a);
}

// A channel's sideways wander (m) at a height (m): straight runs between random kinks, in three sizes.
float kinks(float y, float seed) {
  float s = 0.0;
  float amp = 62.0;
  float cell = 170.0;
  for (int i = 0; i < 3; i++) {
    float u = y / cell + seed * 7.0;
    float k = floor(u);
    s += amp * (mix(hash12(vec2(k, seed)), hash12(vec2(k + 1.0, seed)), u - k) - 0.5);
    amp *= 0.36;
    cell *= 0.31;
    seed += 3.7;
  }
  return s * 2.0;
}

// Lightning: channels from the clouds' base to the ground, each kinked, with three forks that die out on their way down.
// A channel is a few metres wide and never under two pixels and a half, with a faint glow round it.
vec3 bolts(vec3 d, vec2 hz, float pix) {
  float level = max(length(d.xz), 1e-3);
  float light = 0.0;
  for (int b = 0; b < BOLTS; b++) {
    vec4 B = uBolt[b];
    float ahead = dot(hz, B.xy);
    if (ahead < 0.3) continue;
    float X = (hz.y * B.x - hz.x * B.y) / ahead * B.z;
    float Y = d.y / level / ahead * B.z + uCamY;
    if (Y < 0.0 || Y > uCloudBase + 60.0 || abs(X) > 700.0) continue;
    float w = max(2.4 * pix * B.z, 2.4);
    float dim = b == 0 ? 1.0 : 0.85;
    float r = abs(X - kinks(Y, B.w));
    float up = smoothstep(uCloudBase + 60.0, uCloudBase - 60.0, Y);
    light += dim * up * ((1.0 - smoothstep(0.5 * w, 1.5 * w, r)) + 0.1 * exp(-r / 22.0) * smoothstep(0.0, 40.0, Y));
    for (int k = 0; k < 3; k++) {
      float seed = B.w + 11.0 * float(k + 1);
      float from = uCloudBase * (0.9 - 0.27 * float(k) + 0.12 * hash12(vec2(seed, 1.0)));
      float span = uCloudBase * (0.24 + 0.22 * hash12(vec2(seed, 2.0)));
      float down = (from - Y) / span;
      if (down < 0.0 || down > 1.0) continue;
      float side = hash12(vec2(seed, 3.0)) < 0.5 ? -1.0 : 1.0;
      float x = kinks(from, B.w) + side * (from - Y) * (0.5 + 0.6 * hash12(vec2(seed, 4.0))) + (kinks(Y, seed) - kinks(from, seed)) * 0.6;
      light += dim * 0.55 * (1.0 - down) * (1.0 - smoothstep(0.35 * w, 1.1 * w, abs(X - x)));
    }
  }
  return vec3(3.6, 3.9, 4.6) * min(light, 1.0) * uBoltGlow;
}

// A ridge of hills at a distance (metres) with heights (metres above the sea) between lo and hi:
// 1 inside its silhouette, which sits on the sea at its true angle below the horizon.
float ridge(float h, vec2 hz, float dist, float lo, float hi, float present, float pix, float seed) {
#ifdef SOFTWARE_SKY
  float shape = 0.45 + 0.2 * sin(hz.x * 19.0 + seed) + 0.15 * sin(hz.y * 31.0 + seed);
#else
  float shape = 0.5 + 1.6 * (textureLod(uSkyNoise, (hz * (dist / 1100.0) + seed) * 0.25, 0.0).g - 0.5);
#endif
  float top = (lo + (hi - lo) * shape) * present;
  float above = (top - uCamY) / dist;
  float base = -uCamY / dist;
  return (1.0 - smoothstep(above - pix, above + pix, h)) * smoothstep(base - pix, base + pix, h) * step(0.001, present);
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -1.0, 1.0);
  float hp = max(h, 0.0);
  vec2 hz = normalize(d.xz + vec2(1e-5));
  float pix = max(length(fwidth(d)), 1e-6);
  // The city's warm glow hangs low over the horizon at night: all round it on the city's land, gathering over the city
  // as the camera leaves it (exactly 1 while uCityAway is 0).
  float toCity = max(dot(hz, uCityGlowDir), 0.0);
  float cityK = mix(1.0, toCity * toCity * toCity, uCityAway);
  // Towards the sun's bearing (1) or away from it (-1).
  float toSun = dot(hz, normalize(uSunDir.xz + vec2(1e-5)));
  float warm = clamp(0.5 + 0.5 * toSun, 0.0, 1.0);
  // The sky's gradient, and the low sun's (haze.ts).
  float t = pow(clamp(h, 0.0, 1.0), ${f(GRADIENT_POW.low, 2)});
  t = mix(t, pow(hp, ${f(GRADIENT_POW.high, 2)}), smoothstep(0.3, 0.55, hp));
  vec3 col = mix(mix(uHorizon, uTop, t), gta7DuskSky(uHorizonSun, uHorizonAway, uTop, warm, hp), uDusk);
  // After sunset the earth's shadow rises in the east as a blue-grey band, with the pink of the sunlit air above it.
  if (uEarthShadow > 0.0) {
    float away = (1.0 - warm) * (1.0 - warm);
    col = mix(col, uEarthShadowCol, away * uEarthShadow * (1.0 - smoothstep(uEarthShadowH - 0.01, uEarthShadowH + 0.03, hp)));
    float bh = (hp - uEarthShadowH - 0.05) / 0.06;
    col += uBeltCol * away * uEarthShadow * exp(-bh * bh);
  }
  col = max(col, uNightFloor * (0.8 + 0.2 * hp));
  // The haze: the gradient meets the fog's colour at the horizon, so whatever fades into the fog fades into the sky.
  vec3 air = gta7Air(uFog, vec3(d.x, 0.0, d.z));
  vec3 fog = gta7LowerHaze(air, h);
  col = mix(fog, col, smoothstep(0.0, HAZE_BAND, hp));
  // (Under the horizon the glows end at once: from high up they shone in the gap between the sea's end and the hills.)
  float sunk = exp(60.0 * min(h, 0.0));
  // The glows of light on top: the night's horizon glow and the city's, and the sun's.
  col = max(col + uGlow * exp(-max(h, 0.0) * ${f(SKY_GLOW_FALL.horizon)}) * sunk + uCityGlow * cityK * exp(-max(h, 0.0) * ${f(SKY_GLOW_FALL.city, 2)}) * sunk, vec3(0.0));
  vec3 hazeCol = mix(col, air, 0.35);
  float sd = max(dot(d, uSunDir), 0.0);
  float sunUp = smoothstep(SUN_LO, SUN_HI, uSunDir.y);
  col += uSunColor * (pow(sd, ${f(SKY_SUN_HALO.tight.pow)}) * ${f(SKY_SUN_HALO.tight.gain, 2)} + pow(sd, ${f(SKY_SUN_HALO.wide.pow)}) * ${f(SKY_SUN_HALO.wide.gain, 2)} * (1.0 - 0.75 * uDusk)) * sunUp;
  // At dusk and dawn the sky glows along the horizon towards the sun.
  col += uDuskGlow * uDusk * (1.0 - uOvercast) * pow(warm, 8.0) * (0.16 * exp(-hp * 9.0) + 1.7 * exp(-hp * 24.0) * pow(warm, 10.0)) * sunk;
  // The disc: limb-darkened, larger, flatter and softer low down.
  vec3 sv = d - uSunDir;
  sv.y *= 1.0 + 0.5 * uSunLow;
  float r = length(sv) / uSunSize;
  float soft = pix / uSunSize + 0.06 + 0.3 * uSunLow;
  float disc = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, r);
  float rr = min(r * r, 1.0);
  col += uSunDisc * disc * (0.45 + 0.55 * sqrt(1.0 - rr));
  if (uAurora.x > 0.0 && h > 0.025 && d.z < 0.12) col += northernLights(d, pix);
  // The stars' band, and the stars, fading near the horizon and drowned where the sky is bright (the city's glow, the moon).
  if (h > 0.0 && uStars > 0.0) {
    vec3 ds = uStarRot * d;
    float bandX = dot(ds, normalize(vec3(0.42, 0.21, 0.88)));
    float band = exp(-bandX * bandX * 18.0);
    float mottle = textureLod(uSkyNoise, ds.xz * 0.6 + ds.y * 0.3, 2.0).g;
    float drown = 1.0 - smoothstep(0.004, 0.05, lum(col));
    vec3 glowBand = vec3(0.55, 0.6, 0.75) * band * smoothstep(0.35, 0.8, mottle) * 0.006;
    col += (stars(ds, pix, band * smoothstep(0.3, 0.7, mottle)) + glowBand) * uStars * (1.0 + ${f(c.starsAway)} * uCityAway) * smoothstep(0.02, 0.25, h) * drown;
  }
  if (uMoon > 0.0) {
    vec3 md = d - uMoonDir;
    float m = length(md);
    const float R = 0.012;
    float disc = 1.0 - smoothstep(R - pix, R + pix, m);
    if (disc > 0.0) {
      vec3 mt = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
      vec3 mb = cross(mt, uMoonDir);
      vec2 l = vec2(dot(md, mt), dot(md, mb)) / R;
      float maria = 0.6 * vnoise(l * 2.6 + 3.0) + 0.4 * vnoise(l * 6.0 + 1.0);
      float limb = sqrt(max(0.0, 1.0 - dot(l, l)));
      // The sunlit half, turned towards the sun by the phase angle: its lit limb faces where the sun is.
      vec2 sp = vec2(dot(uSunDir, mt), dot(uSunDir, mb));
      vec2 toward = sp - vec2(0.0, 0.05);
      toward /= max(length(toward), 1e-4);
      vec3 n = vec3(l, limb);
      vec3 L = vec3(toward * sin(uMoonPhase), cos(uMoonPhase));
      float lit = smoothstep(-0.04, 0.12, dot(n, L));
      vec3 face = vec3(1.0, 0.97, 0.9) * (0.72 + 0.28 * limb) * (0.8 + 0.2 * maria) * 2.2;
      col = mix(col, face * (lit + 0.025), disc * uMoon);
    }
    col += vec3(${SKY_MOON_HALO.color.map((x) => x.toFixed(2)).join(', ')}) * (exp(-m * ${f(SKY_MOON_HALO.tight.fall)}) * ${f(SKY_MOON_HALO.tight.gain, 2)} + exp(-m * ${f(SKY_MOON_HALO.wide.fall)}) * ${f(SKY_MOON_HALO.wide.gain, 2)}) * uMoon;
  }
  // The clouds over the sky: the cirrus, the cumulus, the scud; further off they sink into the haze.
#ifdef SOFTWARE_SKY
  vec2 q = uOffBase + frameOf(d.xz / max(d.y, 0.05) * (uCloudBase - uCamY), uWindDir) / BASE_TILE;
  float e = (texture2D(uSkyNoise, q).r - uCloudT) / CLOUD_RISE;
  if (h > 0.0) {
    float a = smoothstep(0.0, 0.25, e) * smoothstep(0.01, 0.25, d.y);
    vec3 cc = mix(uCloudBounce, uCloudAmb, 0.4) + uCloudSun * 0.55;
    col = mix(col, cc, a);
  }
#else
  if (uHighAmt > 0.0) {
    vec4 ci = cirrus(d, pix);
    col = mix(col, mix(ci.rgb, hazeCol, 1.0 - smoothstep(0.02, 0.25, hp)), ci.a);
    float ring = (length(d - uMoonDir) - 0.384) / 0.02;
    col += vec3(${SKY_MOON_HALO.color.map((x) => x.toFixed(2)).join(', ')}) * uHalo * uMoon * ci.a * exp(-ring * ring);
  }
  // Behind a closed deck there is more of it: a thin place in the map was a hole with the sunset in it.
  col = mix(col, mix(uCloudAmb * 0.62 + uCloudBounce * 0.3, hazeCol, 0.25), smoothstep(0.8, 1.0, uOvercast) * smoothstep(0.02, 0.12, hp));
  col = layClouds(col, d, hazeCol, pix);
  if (uScud > 0.0) col = scud(col, d, hazeCol, pix);
  // Rain hangs in grey shafts from the deck to the horizon.
  if (uRainShaft > 0.0 && h < 0.16) {
    // Two reads round the horizon in whole turns of different length, leaning with the wind: no shaft comes round twice.
    float az = atan(hz.y, hz.x) * 0.15915494;
    float streak = textureLod(uSkyNoise, vec2(az * 5.0 + uShaftOff + h * 0.35, 0.31 + h * 0.25), 1.0).g + 0.45 * textureLod(uSkyNoise, vec2(az * 12.0 + uShaftOff * 2.0 + h * 0.6, 0.77 + h * 0.4), 1.0).g;
    float veil = uRainShaft * smoothstep(0.16, 0.01, h) * smoothstep(0.62, 0.95, streak);
    col = mix(col, mix(air, uCloudAmb * 0.7, 0.5), veil * 0.55);
  }
#endif
  // Let the atmospheric flash, halo and rain shafts fade into the water's haze before drawing distant hills and bolts.
  col += vec3(0.55, 0.6, 0.75) * uFlash * 0.22;
  if (h < 0.0) col = mix(col, fog, gta7SeaHaze(h, uCamY));
#ifndef FAR_RANGE
  // Drawn where the baked range (farRange.ts) is not loaded.
  // Hills across the bay to the north, west and south (the open ocean lies east): a far ridge about
  // 6 km out and a nearer one at 3.5 km, both standing on the sea, hazed towards the fog's colour.
  if (h < 0.12) {
    // The plan's open south (StreetPlan.mountainsFrom), roughly.
    float present = (1.0 - smoothstep(0.05, 0.85, hz.x)) * (1.0 - uSouthOpen * smoothstep(0.0, 0.5, hz.y));
    // Leave the same open water as the baked range on the west coast.
    float strait = smoothstep(${(-Math.sin(STRAIT * Math.PI / 180)).toFixed(5)}, 0.86603, -hz.y);
    present *= mix(1.0, strait, uSouthOpen * ${COAST_WEIGHT});
    if (present > 0.0) {
      float lightK = (1.0 - 0.92 * uNight) * (1.0 - 0.45 * uOvercast);
      vec3 land = vec3(0.2, 0.27, 0.21) * lightK;
      float far = ridge(h, hz, 6000.0, 120.0, 420.0, present, pix, 11.0);
      float near = ridge(h, hz, 3500.0, 42.0, 150.0, present, pix, 3.0);
      // By day the hills keep their own green-blue under the haze; by night and under a deck they fall back into it.
      float day = (1.0 - uNight) * (1.0 - uOvercast);
      col = mix(col, mix(land, air, mix(0.74, 0.45, day)), far);
      vec3 nearCol = mix(land * 0.8, air, mix(0.52, 0.28, day));
      // A few house lights on the nearer hills at night, a few pixels apart.
      float lights = smoothstep(0.5, 0.9, uNight);
      if (lights > 0.0 && near > 0.0) {
        // Azimuth with its wrap-around seam facing east, where there are no hills.
        vec2 g = vec2(atan(hz.y, -hz.x), h) * 300.0;
        vec2 cell = floor(g);
        if (hash12(cell + 3.7) < 0.035) {
          vec2 c = cell + 0.25 + 0.5 * hash22(cell + 7.0);
          float r = length(g - c) / 300.0 / pix;
          nearCol += vec3(1.0, 0.72, 0.42) * (1.0 - smoothstep(0.35, 1.0, r)) * 0.7 * lights;
        }
      }
      col = mix(col, nearCol, near);
    }
  }
#endif
  if (uBoltGlow > 0.004) col += bolts(d, hz, pix);
  // The painted sky at noon, for an eye stopped down to the sunlit ground; the horizon stays the fog's.
  // At dusk the sky overhead is darker than its foot, where the last light is: as bright all over it was one pale pink.
  col *= (1.0 + uNoon * smoothstep(0.0, 0.2, d.y)) * (1.0 - 0.44 * uDusk * smoothstep(0.03, 0.35, d.y));
  gl_FragColor = vec4(col, 1.0);
  // No-ops when three draws into its HDR target (its output pass tone-maps); else this is the output.
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
}
