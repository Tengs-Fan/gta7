// The sky dome's shader and the rules it draws by: the clouds (cumulus in a slab over a flat base, cirrus above them,
// scud and rain shafts under a rain deck), the dusk's and dawn's colours, the sun's and moon's discs, and the stars.
// Environment (environment.ts) owns the dome and sets its uniforms each frame from the clock and the weather.

import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math';
import { SKY_GLOW_FALL, SKY_MOON_HALO, SKY_SUN_HALO } from './sea';
import { SKY_NOISE_SIZE, SLOPE_GAIN } from './skyNoise';

/** Game hours since midnight before day 1: the one clock every moving part of the sky runs on, shared by every client. */
export function skyHours(day: number, hours: number): number {
  return (day - 1) * 24 + hours;
}

/** Real seconds `T` game hours take at the default clock (a game minute a second): the clouds drift and the stars twinkle in these. */
export const SKY_SECONDS_PER_HOUR = 60;

/**
 * The cloud field's tiles (m across): the cumulus (`base`, billows 750 m to 3 km), what eats into their edges (`detail`),
 * the cirrus's fibres (`fibre`, drawn out FIBRE_STRETCH times along their wind) and where the cirrus lies (`patch`),
 * and the scud under a rain deck (`scud`). Each is the one RGBA tile of skyNoise, read at that scale.
 */
export const CLOUD_TILE = { base: 12000, detail: 2600, fibre: 16000, patch: 40000, scud: 3200 } as const;
export const FIBRE_STRETCH = 3;
/** Height of the cirrus (m above the sea), and of the scud. */
export const CIRRUS_ALT = 8500;
export const SCUD_ALT = 550;
/**
 * How fast each layer drifts (m/s at the default clock): the cumulus with the wind, its detail a little slower and
 * across (so the clouds' edges change as they go), the cirrus faster and CIRRUS_VEER rad off the wind, the scud faster
 * than the deck above it.
 */
export const CLOUD_DRIFT = { base: 12, detail: [9.5, 1.8], fibre: 26, scud: 22 } as const;
export const CIRRUS_VEER = 0.45;
/** The clouds' heading when the weather has no wind (rad from +z towards +x, as the weather's own). */
const CALM_HEADING = 0.9;

/**
 * The cumulus slab by weather (m): its flat base and how tall a full column stands over it, and how far the columns
 * flatten into a deck. Fair weather: a base at 1500 m and puffs up to 900 m tall; overcast lowers the base and
 * flattens the deck; rain lowers it further; a storm's cells tower 7 km.
 */
export const CLOUD_DECK = { base: 1500, overcastBase: 1100, rainDrop: 380, thick: 900, overcastThick: 600, rainThick: 700, stormThick: 6400 } as const;

/** The slab's shape for a weather (cloud, rain, storm 0..1): base, thickness, flatness. */
export function cloudDeck(cloud: number, rain: number, storm: number, out: { base: number; thick: number; flat: number }): { base: number; thick: number; flat: number } {
  const c = clamp(cloud, 0, 1);
  const r = clamp(rain, 0, 1);
  const s = clamp(storm, 0, 1);
  out.base = CLOUD_DECK.base + (CLOUD_DECK.overcastBase - CLOUD_DECK.base) * c - CLOUD_DECK.rainDrop * Math.max(r, s);
  out.thick = CLOUD_DECK.thick + (CLOUD_DECK.overcastThick - CLOUD_DECK.thick) * c + CLOUD_DECK.rainThick * r + CLOUD_DECK.stormThick * s;
  out.flat = smoothstep(0.35, 0.95, c) * (1 - 0.3 * s);
  return out;
}

/** The clouds' heading (unit xz) from the weather's wind: the way it blows. */
export function cloudHeading(wind: { x: number; z: number } | undefined, out: THREE.Vector2): THREE.Vector2 {
  const x = wind?.x ?? 0;
  const z = wind?.z ?? 0;
  const l = Math.hypot(x, z);
  return l > 1e-3 ? out.set(x / l, z / l) : out.set(Math.sin(CALM_HEADING), Math.cos(CALM_HEADING));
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
/** How the sky's own gradient climbs (the exponent of the elevation): main's 0.55 by day; dusk narrows it away from the sun. */
const GRADIENT_POW = 0.55;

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
#define SUN_LO ${c.sunLo.toFixed(4)}
#define SUN_HI ${c.sunHi.toFixed(4)}
#define TEXELS ${f(SKY_NOISE_SIZE)}
#define BASE_TILE ${f(T.base)}
#define DETAIL_TILE ${f(T.detail)}
#define FIBRE_TILE ${f(T.fibre)}
#define PATCH_TILE ${f(T.patch)}
#define SCUD_TILE ${f(T.scud)}
#define FIBRE_STRETCH ${f(FIBRE_STRETCH)}
#define SLOPE_GAIN ${f(SLOPE_GAIN)}
#define CIRRUS_ALT ${f(CIRRUS_ALT)}
#define SCUD_ALT ${f(SCUD_ALT)}
#define HAZE_BAND ${HAZE_BAND.toFixed(3)}
#define CLOUD_HAZE ${f(CLOUD_HAZE)}
uniform vec3 uTop;
uniform vec3 uHorizon;
// The fog's colour (the same object as scene.fog.color): the sky's gradient meets it at the horizon.
uniform vec3 uFog;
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
uniform float uMoon;
// The moon's phase angle (0 full), and the light that the thin cloud's ring round it takes (22 degrees out).
uniform float uMoonPhase;
uniform float uHalo;
uniform float uNight;
uniform float uGolden;
// Dusk and dawn: how strongly the horizon warms towards the sun and cools away from it, the horizon's colour towards
// the sun (pinker at dawn) and away from it, the earth's shadow on the eastern sky after sunset (strength, its top as a sine, its colour) and the pink
// band above it.
uniform float uDusk;
uniform vec3 uHorizonSun;
uniform vec3 uHorizonAway;
uniform float uEarthShadow;
uniform float uEarthShadowH;
uniform vec3 uEarthShadowCol;
uniform vec3 uBeltCol;
// The night's darkest sky: deep blue, never black.
uniform vec3 uNightFloor;
// Cumulus: the base value a share of the sky exceeds (baseThreshold), the value range from a column's edge to its full
// height, the slab (m), its flatness, the samples up through it (1: the base only) and the taps towards the light.
uniform float uCloudT;
uniform float uCloudW;
uniform float uCloudBase;
uniform float uCloudThick;
uniform float uCloudFlat;
uniform int uSteps;
uniform int uLightTaps;
// The clouds' light: the sun (or the moon) on them, the sun low under them, the sky's light from above and the ground's
// from below; and the light the cirrus takes (it sees the sun longer after sunset).
uniform vec3 uCloudSun;
uniform vec3 uCloudUnder;
uniform vec3 uCloudAmb;
uniform vec3 uCloudBounce;
uniform vec3 uHighSun;
uniform float uHighAmt;
uniform float uScud;
uniform float uRainShaft;
uniform float uStormCells;
uniform sampler2D uSkyNoise;
// The cumulus field's slope (skySlopeTexture).
uniform sampler2D uSkySlope;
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
// Weather: cloud greyness 0..1, darkening of rain clouds 0..1, lightning flash 0..1.
uniform float uOvercast;
uniform float uStormDark;
uniform float uFlash;
varying vec3 vDir;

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
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// A horizontal offset (m, world xz) in a layer's frame: along its heading, and across it.
vec2 frameOf(vec2 xz, vec2 u) { return vec2(dot(xz, u), dot(xz, vec2(-u.y, u.x))); }

// The mip level for a read of a tile \`tile\` m across at \`dist\` m along the ray: the pixel's footprint there in texels,
// stretched by the grazing angle (half way, so the far clouds keep some shape).
float lodAt(float dist, float tile, float pix, float graze) {
  return max(0.0, log2(max(dist * pix * graze * TEXELS / tile, 1e-6)));
}

// A column's height (share of the slab) over a base value: a dome over the threshold, as tall as the broad noise read
// with it (\`g\`) lets that cloud grow, so neighbours stand to different heights; a level deck as uCloudFlat rises.
float column(float e, float g) {
  float dome = sqrt(clamp(e / 1.4, 0.0, 1.0)) * clamp(0.3 + 1.1 * (g - 0.3), 0.3, 1.0);
  return mix(dome, clamp(e * 3.0, 0.0, 1.0) * 0.4, uCloudFlat);
}

// The storm's deck ends some 10 to 20 km out (where the broad noise read with the cumulus, \`g\`, says), so the cells
// standing on the horizon (towers()) show under its edge.
float stormCarve(float g, float dist) {
  return uStormCells * smoothstep(9000.0, 21000.0, dist * (0.8 + 0.6 * g)) * 1.6;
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
  float mag = pow(hash12(key * 1.7 + 3.1), 6.0);
  float r = length(d - normalize(s)) / pix;
  float core = 1.0 - smoothstep(0.4 + 0.5 * mag, 1.1 + 0.9 * mag, r);
  float tw = 0.75 + 0.25 * sin(uTwinkle * (1.5 + 3.0 * jit.x) + jit.y * 40.0);
  float temp = hash12(key * 2.3);
  vec3 tint = temp < 0.55 ? mix(vec3(0.66, 0.76, 1.0), vec3(1.0, 0.97, 0.92), temp / 0.55) : mix(vec3(1.0, 0.97, 0.92), vec3(1.0, 0.72, 0.45), (temp - 0.55) / 0.45);
  return tint * core * (0.12 + 2.2 * mag) * tw;
}

// The cumulus. Where the ray meets the base plane the cloud field is read at full detail: a cloud there is its flat
// base. Elsewhere the ray climbs on through the slab in uSteps - 1 samples of the field blurred to features twice a
// step wide (so the columns between two samples are never lost and the crossing between them is placed smoothly), and
// a column whose dome (column()) stands above the ray is the side of a cloud it meets: its normal comes from the
// blurred field's slope (uSkySlope), its fraying edge from the field read at full detail. rgb colour, a coverage, and
// the distance (m).
vec4 cumulus(vec3 d, vec2 hz, float pix, float toSun, out float dist) {
  dist = 0.0;
  if (d.y <= 0.012) return vec4(0.0);
  vec2 run = d.xz / d.y;
  float graze = mix(1.0, 1.0 / d.y, 0.5);
  float below = max(uCloudBase - uCamY, 60.0);
  float H = uCloudThick;
  int n = max(uSteps, 1);
  // The base plane, at full detail.
  vec2 w = frameOf(run * below, uWindDir);
  dist = below / d.y;
  vec4 b = textureLod(uSkyNoise, uOffBase + w / BASE_TILE, lodAt(dist, BASE_TILE, pix, graze));
  float eFine = (b.r - uCloudT - stormCarve(b.g, dist)) / uCloudW;
  float gHit = b.g;
  bool side = false;
  float hitY = eFine > 0.0 ? 0.0 : -1.0;
  vec2 hitW = w;
  float climbHit = below;
  float hitLod = 0.0;
  // A deck (overcast, rain, a storm's) is drawn by its base alone: its few gaps open on the sky, not on walls.
  if (hitY < 0.0 && n > 1 && uCloudFlat < 0.5) {
    float stepY = 1.0 / float(n - 1);
    // A step's run across the ground, in texels of the field: the blur that keeps a column twice a step wide.
    float stepLod = log2(max(2.0 * H * stepY * length(run) * TEXELS / BASE_TILE, 1.0));
    float prevG = -1.0;
    float prevY = 0.0;
    vec2 prevW = w;
    for (int i = 1; i < 12; i++) {
      if (i >= n) break;
      float y = float(i) * stepY;
      float climb = below + y * H;
      vec2 wi = frameOf(run * climb, uWindDir);
      float di = climb / d.y;
      float lod = max(lodAt(di, BASE_TILE, pix, graze), stepLod);
      vec4 bi = textureLod(uSkyNoise, uOffBase + wi / BASE_TILE, lod);
      float g = column((bi.r - uCloudT - stormCarve(bi.g, di)) / uCloudW, bi.g) - y;
      if (g > 0.0) {
        float k = i == 1 ? 1.0 : prevG / (prevG - g);
        hitY = mix(prevY, y, k);
        hitW = mix(prevW, wi, k);
        climbHit = below + hitY * H;
        hitLod = lod;
        side = true;
        break;
      }
      prevG = g;
      prevY = y;
      prevW = wi;
    }
    if (side) {
      dist = climbHit / d.y;
      vec4 bh = textureLod(uSkyNoise, uOffBase + hitW / BASE_TILE, lodAt(dist, BASE_TILE, pix, graze) + 1.0);
      eFine = (bh.r - uCloudT) / uCloudW;
      gHit = bh.g;
    }
  }
  if (hitY < 0.0) return vec4(0.0);
  // The edges: small billows eat into the base's rim and fray the sides.
  float det = textureLod(uSkyNoise, uOffDetail + hitW / DETAIL_TILE, lodAt(dist, DETAIL_TILE, pix, graze) + (side ? 1.0 : 0.0)).b;
  float fray = 0.5 * (det - 0.6) * (1.0 - 0.6 * uCloudFlat);
  float a = side ? smoothstep(-0.55, -0.1, eFine + fray) : mix(smoothstep(0.0, 0.2, eFine + fray + 0.6 * column(eFine, gHit)), smoothstep(-0.05, 0.6, eFine + fray), uCloudFlat);
  a *= smoothstep(0.012, 0.05, d.y);
  // The surface's normal: down on the base; on a side, up the dome's slope from the field's (the blurred field's
  // slope in the layer's frame, turned back into the world's).
  vec3 nrm = vec3(0.0, -1.0, 0.0);
  float wall = 0.0;
  if (side) {
    vec2 sl = (textureLod(uSkySlope, uOffBase + hitW / BASE_TILE, hitLod).rg - 0.5) / SLOPE_GAIN * TEXELS / BASE_TILE;
    float eC = column(eFine + 0.02, gHit) - column(eFine - 0.02, gHit);
    vec2 grad = sl * (eC / 0.04) / uCloudW * H;
    vec2 gw = grad.x * uWindDir + grad.y * vec2(-uWindDir.y, uWindDir.x);
    nrm = normalize(vec3(-gw.x, 1.0, -gw.y));
    // A side seen from below faces back towards the eye at least a little.
    nrm = normalize(nrm + vec3(-hz.x, 0.0, -hz.y) * 0.35);
    wall = 1.0 - uCloudFlat * 0.7;
  }
  // The light on the point: through the cloud above it (thicker is darker), and blocked by the columns towards it.
  vec2 lxz = uLightDir.xz + vec2(1e-4, 0.0);
  float lh = length(lxz);
  float rise = uLightDir.y / max(lh, 0.08);
  float thick = clamp(mix(column(eFine + 0.5 * fray, gHit), max(eFine, 0.0) * 0.6, uCloudFlat), 0.0, 1.0);
  float depth = max(thick - hitY, 0.0) * H;
  float through = exp(-depth / max(uLightDir.y, 0.1) / 380.0);
  float blocked = 0.0;
  if (uLightTaps > 0) {
    vec2 lw = frameOf(lxz / lh, uWindDir);
    for (int k = 1; k <= 2; k++) {
      if (k > uLightTaps) break;
      float reach = float(k) * 420.0;
      vec2 tw = hitW + lw * reach;
      vec2 tb = textureLod(uSkyNoise, uOffBase + tw / BASE_TILE, lodAt(dist, BASE_TILE, pix, graze) + 0.5).rg;
      float tc = column((tb.x - uCloudT) / uCloudW, tb.y) * H;
      blocked = max(blocked, clamp((tc - hitY * H - rise * reach) / (0.3 * H + 150.0), 0.0, 1.0) / float(k));
    }
  }
  // A side takes the light by its facing, a base what passes through the cloud.
  float facing = 0.25 + 0.75 * max(dot(nrm, uLightDir), 0.0);
  float sunlit = (side ? mix(through, facing, wall) : through) * (1.0 - 0.8 * blocked);
  // Forward scatter: thin edges towards the light glow.
  float fwd = pow(max(dot(d, uLightDir), 0.0), 6.0) * (1.0 - smoothstep(0.0, 0.5, eFine + fray));
  // A low sun lights the undersides, most towards it; the city's sodium light those over it.
  vec2 hitXZ = run * climbHit;
  float overCity = 1.0 - smoothstep(uCityReach * 0.5, uCityReach * 1.6, length(hitXZ - uCityRel));
  float up = 0.5 + 0.5 * nrm.y;
  float underK = (1.0 - 0.7 * up) * (0.3 + 0.7 * pow(0.5 + 0.5 * toSun, 2.0)) * (1.0 - 0.5 * blocked);
  // A deck's lighter and darker patches: thin is light, thick dark.
  float patches = mix(1.0, mix(1.2, 0.72, smoothstep(0.0, 1.4, eFine)), uCloudFlat);
  vec3 col = (mix(uCloudBounce, uCloudAmb, 0.2 + 0.8 * up) * (0.85 + 0.3 * det) + uCloudSun * (sunlit + 0.9 * fwd)) * patches
    + uCloudUnder * underK * (0.7 + 0.3 * det)
    + uCityUnder * overCity * (1.0 - up) * (0.6 + 0.4 * thick);
  // Lightning lights the deck from inside.
  col += vec3(0.5, 0.55, 0.72) * uFlash * (0.4 + 0.8 * (1.0 - up));
  // Stays under the bloom's threshold (only the sun's disc blooms in the sky).
  col *= min(1.0, 2.2 / max(max(col.r, max(col.g, col.b)), 1e-4));
  return vec4(col, a);
}

// The storm's far cells: towers standing on the horizon beyond the deck's edge, their crowns lit and their feet dark,
// some spreading at the top into an anvil. rgb colour, a coverage.
vec4 towers(vec2 hz, float h) {
  if (h > 0.22 || h < -0.01) return vec4(0.0);
  float az = atan(hz.y, hz.x) * ${f(6 / (2 * Math.PI), 6)};
  vec4 cell = textureLod(uSkyNoise, vec2(az, 0.37), 0.0);
  float shape = smoothstep(0.42, 0.72, cell.g);
  float topH = shape * (0.06 + 0.12 * cell.a);
  float a = (1.0 - smoothstep(topH - 0.006, topH + 0.004, h)) * step(0.001, shape) * uStormCells;
  float crown = smoothstep(0.0, max(topH, 1e-3), h);
  vec3 col = mix(uCloudBounce * 0.8, uCloudAmb * 1.15 + uCloudSun * 0.8 + uCloudUnder * 0.6, crown * crown);
  return vec4(col, a);
}

// The cirrus: fibres drawn out along their own wind, high and thin, lit long after the sun has left the cumulus.
vec4 cirrus(vec3 d, float pix) {
  if (d.y <= 0.02) return vec4(0.0);
  float dist = (CIRRUS_ALT - uCamY) / d.y;
  vec2 w = frameOf(d.xz * dist, uHighDir);
  float graze = mix(1.0, 1.0 / d.y, 0.5);
  float fib = textureLod(uSkyNoise, uOffFibre + vec2(w.x / (FIBRE_TILE * FIBRE_STRETCH), w.y / FIBRE_TILE), lodAt(dist, FIBRE_TILE, pix, graze)).a;
  float field = uSteps > 1 ? textureLod(uSkyNoise, uOffPatch + w / PATCH_TILE, lodAt(dist, PATCH_TILE, pix, graze)).g : 0.6;
  float a = smoothstep(0.25, 0.75, fib) * smoothstep(0.62 - 0.4 * uHighAmt, 0.85 - 0.2 * uHighAmt, field) * uHighAmt * 0.55;
  vec3 col = uHighSun * (1.0 + 0.8 * pow(max(dot(d, uSunDir), 0.0), 8.0)) + uCloudAmb * 0.5;
  return vec4(col, a * smoothstep(0.02, 0.12, d.y));
}

// Scud under a rain deck: low ragged cloud, darker than the deck and racing under it.
vec4 scud(vec3 d, float pix) {
  if (d.y <= 0.012) return vec4(0.0);
  float dist = max(SCUD_ALT - uCamY, 40.0) / d.y;
  vec2 w = frameOf(d.xz * dist, uWindDir);
  float det = textureLod(uSkyNoise, uOffScud + w / SCUD_TILE, lodAt(dist, SCUD_TILE, pix, mix(1.0, 1.0 / d.y, 0.5))).b;
  float a = smoothstep(0.6, 0.85, det) * uScud * 0.8;
  return vec4(uCloudAmb * 0.62 + uCloudBounce * 0.3, a);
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
  float warm = 0.5 + 0.5 * toSun;
  // The sky's gradient. At dusk and dawn the horizon's colour hugs the horizon away from the sun, where it cools, and
  // climbs towards it.
  vec3 horizon = mix(uHorizon, mix(uHorizonSun, uHorizonAway, 1.0 - warm * warm), uDusk);
  float t = pow(clamp(h, 0.0, 1.0), ${f(GRADIENT_POW, 2)});
  t = mix(t, 1.0 - exp(-hp / mix(0.07, 0.3, warm * warm)), uDusk);
  vec3 col = mix(horizon, uTop, t);
  // After sunset the earth's shadow rises in the east as a blue-grey band, with the pink of the sunlit air above it.
  if (uEarthShadow > 0.0) {
    float away = (1.0 - warm) * (1.0 - warm);
    col = mix(col, uEarthShadowCol, away * uEarthShadow * (1.0 - smoothstep(uEarthShadowH - 0.01, uEarthShadowH + 0.03, hp)));
    float bh = (hp - uEarthShadowH - 0.05) / 0.06;
    col += uBeltCol * away * uEarthShadow * exp(-bh * bh);
  }
  col = max(col, uNightFloor * (0.8 + 0.2 * hp));
  // The haze: the gradient meets the fog's colour at the horizon, so whatever fades into the fog fades into the sky.
  col = mix(uFog, col, smoothstep(0.0, HAZE_BAND, hp));
  // Below the horizon a darker haze.
  if (h < 0.0) col = mix(uFog, uFog * 0.55, clamp(-h * 4.0, 0.0, 1.0));
  // The glows of light on top: the night's horizon glow and the city's, and the sun's.
  col = max(col + uGlow * exp(-max(h, 0.0) * ${f(SKY_GLOW_FALL.horizon)}) + uCityGlow * cityK * exp(-max(h, 0.0) * ${f(SKY_GLOW_FALL.city, 2)}), vec3(0.0));
  vec3 hazeCol = mix(col, uFog, 0.35);
  float sd = max(dot(d, uSunDir), 0.0);
  float sunUp = smoothstep(SUN_LO, SUN_HI, uSunDir.y);
  col += uSunColor * (pow(sd, ${f(SKY_SUN_HALO.tight.pow)}) * ${f(SKY_SUN_HALO.tight.gain, 2)} + pow(sd, ${f(SKY_SUN_HALO.wide.pow)}) * ${f(SKY_SUN_HALO.wide.gain, 2)}) * sunUp;
  // At dusk and dawn the sky glows along the horizon towards the sun.
  col += uSunColor * uDusk * 0.32 * pow(warm, 5.0) * exp(-hp * 7.0);
  // The disc: limb-darkened, larger, flatter and softer low down.
  vec3 sv = d - uSunDir;
  sv.y *= 1.0 + 0.5 * uSunLow;
  float r = length(sv) / uSunSize;
  float soft = pix / uSunSize + 0.06 + 0.3 * uSunLow;
  float disc = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, r);
  float rr = min(r * r, 1.0);
  col += uSunDisc * disc * (0.45 + 0.55 * sqrt(1.0 - rr));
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
  float e = (texture2D(uSkyNoise, q).r - uCloudT) / uCloudW;
  if (h > 0.0) {
    float a = smoothstep(0.0, 0.25, e) * smoothstep(0.01, 0.25, d.y);
    vec3 cc = mix(uCloudBounce, uCloudAmb, 0.4) + uCloudSun * 0.7 + uCloudUnder * 0.6;
    col = mix(col, cc, a);
  }
#else
  if (uHighAmt > 0.0) {
    vec4 ci = cirrus(d, pix);
    col = mix(col, mix(ci.rgb, hazeCol, 1.0 - smoothstep(0.02, 0.25, hp)), ci.a);
    float ring = (length(d - uMoonDir) - 0.384) / 0.02;
    col += vec3(${SKY_MOON_HALO.color.map((x) => x.toFixed(2)).join(', ')}) * uHalo * uMoon * ci.a * exp(-ring * ring);
  }
  if (uStormCells > 0.0 && uSteps > 1) {
    vec4 tw = towers(hz, h);
    col = mix(col, mix(tw.rgb, hazeCol, 0.45), tw.a);
  }
  float cuDist;
  vec4 cu = cumulus(d, hz, pix, toSun, cuDist);
  col = mix(col, mix(cu.rgb, hazeCol, 1.0 - exp(-cuDist / CLOUD_HAZE)), cu.a);
  if (uScud > 0.0) {
    vec4 sc = scud(d, pix);
    col = mix(col, mix(sc.rgb, hazeCol, 1.0 - exp(-max(SCUD_ALT - uCamY, 40.0) / d.y / CLOUD_HAZE)), sc.a);
  }
  // Rain hangs in grey shafts from the deck to the horizon.
  if (uRainShaft > 0.0 && h < 0.16) {
    float az = atan(hz.y, hz.x) * ${f(16 / (2 * Math.PI), 6)};
    float streak = textureLod(uSkyNoise, vec2(az + uShaftOff, h * 0.6), 1.0).g;
    float veil = uRainShaft * smoothstep(0.16, 0.01, h) * smoothstep(0.45, 0.7, streak);
    col = mix(col, mix(uFog, uCloudAmb * 0.7, 0.5), veil * 0.55);
  }
#endif
  // Hills across the bay to the north, west and south (the open ocean lies east): a far ridge about
  // 6 km out and a nearer one at 3.5 km, both standing on the sea, hazed towards the fog's colour.
  if (h < 0.12) {
    float present = 1.0 - smoothstep(0.05, 0.85, hz.x);
    if (present > 0.0) {
      float lightK = 1.0 - 0.92 * uNight;
      vec3 land = vec3(0.2, 0.27, 0.21) * lightK;
      float far = ridge(h, hz, 6000.0, 120.0, 420.0, present, pix, 11.0);
      float near = ridge(h, hz, 3500.0, 42.0, 150.0, present, pix, 3.0);
      col = mix(col, mix(land, uFog, 0.74), far);
      vec3 nearCol = mix(land * 0.8, uFog, 0.52);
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
  // Lightning lights the whole sky.
  col += vec3(0.55, 0.6, 0.75) * uFlash * 0.6;
  gl_FragColor = vec4(col, 1.0);
  // No-ops when three draws into its HDR target (its output pass tone-maps); else this is the output.
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
}
