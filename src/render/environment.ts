// Sky dome (clouds, stars, moon, hills across the bay), sun/moon lighting, fog, environment map and the ocean.

import * as THREE from 'three';
import { farRange, type FarRange } from './farRange';
import { clamp, lerp, smoothstep } from '../core/math';
import { auroraStrength, darkness, nightOf, sunIntensity } from '../sim/clock';
import { duskLamps } from '../sim/lamps';
import type { WeatherState } from '../sim/weather';
import { WATER_Y } from '../world/constants';
import { CAUSEWAY_NAME } from '../world/country';
import { mkRect, type CityLayout, type Rect } from '../world/layout';
import type { StaticWorld } from '../world/staticWorld';
import { countyShore, LAST_LIGHT, patchSeaMaterial, SEA_MID, SEA_RIPPLE, SEA_ROUGHNESS, seaGrid, seaPlane, seaUniforms, setCountyShore, setSeaFade, setSeaShelter, setShore, SKY_SUN_GLOW, snapSea, softwareSeaMaterial, updateSea, type SeaSky, type SeaUniforms } from './sea';
import { seaShore } from './seaShore';
import { bakeSeaShelter } from './seaShelter';
import { waterNormalTexture } from './textures';
import { fieldThreshold, skyNoiseTexture } from './skyNoise';
import { CloudMap, cloudHold, newCloudScene, BILLOW_TILE, type CloudMapTier } from './cloudMap';
import { BOLTS, CIRRUS_VEER, CLOUD_DRIFT, CLOUD_HEADING, CLOUD_RISE, CLOUD_TILE, FIBRE_STRETCH, SKY_SECONDS_PER_HOUR, SKY_VS, SUN_DISC, SWAY_TURN, boltChannels, cloudDeck, layerOffset, moonLit, moonPhaseAngle, skyFragmentShader, skyHours, starRotation, sunDiscPeak, sunLow } from './sky';
import { CALM_SEA, SEA_GRIDS, type SeaGridName, type SeaGridSpec } from './waves';
import { assets } from './assets';
import { snapToTexels } from './shadowCascade';
import { CanyonFrame, type CanyonLight } from './canyonLight';
import { newAir, type Air } from './air';
import { HAZE_HEIGHT, HAZE_SKY, hazeThin, hazeUniforms } from './haze';

interface Key {
  h: number;
  top: number;
  horizon: number;
  sun: number;
  hemiI: number;
  exposure: number;
}

// Palette keyframes over the day (hours). The warm morning light holds until about 08:30. The sun's intensity, and the
// darkness that follows from it, come from the simulation's clock (sim/clock.ts sunIntensity, darkness).
const KEYS: Key[] = [
  { h: 0, top: 0x03060f, horizon: 0x0b1530, sun: 0x8fa8ff, hemiI: 0.22, exposure: 1.0 },
  { h: 4.8, top: 0x060c1f, horizon: 0x1a2440, sun: 0x8fa8ff, hemiI: 0.25, exposure: 1.0 },
  { h: 6.0, top: 0x29457f, horizon: 0xf09a6a, sun: 0xffa060, hemiI: 0.5, exposure: 1.0 },
  { h: 7.5, top: 0x3a6fc0, horizon: 0xf2c49c, sun: 0xffc890, hemiI: 0.66, exposure: 1.0 },
  { h: 8.5, top: 0x3d7bd0, horizon: 0xd6dde6, sun: 0xffe2bc, hemiI: 0.74, exposure: 1.0 },
  { h: 12, top: 0x2b6cd4, horizon: 0xaed0f2, sun: 0xfff6e8, hemiI: 0.8, exposure: 1.0 },
  { h: 16.5, top: 0x3a78c8, horizon: 0xc6d8e8, sun: 0xffe2b0, hemiI: 0.74, exposure: 1.0 },
  { h: 17.4, top: 0x2f66b4, horizon: 0xd2a06c, sun: 0xffb070, hemiI: 0.66, exposure: 0.96 },
  { h: 18.4, top: 0x2a4a8c, horizon: 0xdc6c36, sun: 0xff7434, hemiI: 0.56, exposure: 0.88 },
  { h: 19.4, top: 0x161e44, horizon: 0xb44a3e, sun: 0xff5a30, hemiI: 0.36, exposure: 0.95 },
  // (An hour after sunset the sky's foot is dusky violet: halfway to the night from 19:24 by the straight way it was red still,
  // and every tower a kilometre off with it.)
  { h: 20, top: 0x0d1432, horizon: 0x463a68, sun: 0xb07890, hemiI: 0.3, exposure: 1.02 },
  { h: 20.6, top: 0x070c20, horizon: 0x1e2648, sun: 0x8fa8ff, hemiI: 0.24, exposure: 1.0 },
  { h: 24, top: 0x03060f, horizon: 0x0b1530, sun: 0x8fa8ff, hemiI: 0.22, exposure: 1.0 },
];

const cA = new THREE.Color();
const cB = new THREE.Color();

interface Palette {
  top: THREE.Color;
  horizon: THREE.Color;
  sun: THREE.Color;
  sunI: number;
  hemiI: number;
  exposure: number;
}

function newPalette(): Palette {
  return { top: new THREE.Color(), horizon: new THREE.Color(), sun: new THREE.Color(), sunI: 0, hemiI: 0, exposure: 1 };
}

/** The palette at an hour, into `out` (a new one when absent). */
function sample(hours: number, out: Palette = newPalette()): Palette {
  const h = ((hours % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1]!.h <= h) i++;
  const a = KEYS[i]!;
  const b = KEYS[i + 1]!;
  const t = clamp((h - a.h) / (b.h - a.h), 0, 1);
  out.top.copy(cA.setHex(a.top).lerp(cB.setHex(b.top), t));
  out.horizon.copy(cA.setHex(a.horizon).lerp(cB.setHex(b.horizon), t));
  out.sun.copy(cA.setHex(a.sun).lerp(cB.setHex(b.sun), t));
  out.sunI = sunIntensity(h);
  out.hemiI = lerp(a.hemiI, b.hemiI, t);
  out.exposure = lerp(a.exposure, b.exposure, t);
  return out;
}

/** Brightness 0..1 of the stars at a time of day (hours). */
export function starIntensity(hours: number): number {
  return starsAt(darkness(hours));
}

function starsAt(night: number): number {
  return smoothstep(0.5, 0.95, night);
}

/**
 * 0..1: the city's light glowing on the night sky above the horizon. Keyed on the clock rather than on darkness: it
 * rises over 3.2 h of dusk and falls over 3.1 h before dawn, so it never changes by more than 0.5% of its full value in
 * 0.01 h, and it is 0 through the day.
 */
export function cityGlow(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  return h >= 12 ? smoothstep(18.9, 22.1, h) : 1 - smoothstep(3.6, 6.7, h);
}

/** The city glow's colour on the sky at the horizon (linear), at full strength; it fades upwards over SKY_GLOW_FALL.city. */
const CITY_GLOW = new THREE.Color(0.078, 0.053, 0.022);
/**
 * Off the city's land the glow gathers over the city's own horizon: uCityAway runs from 0 on the land (the beach and
 * the city's headlands included) to 1 CITY_AWAY_RANGE m off it, and as it does the glow narrows to the cube of the cosine of the bearing off
 * the city's centre, the stars grow 1 + STARS_AWAY times as bright and the fog takes FOG_GLOW_AWAY less of the night's
 * horizon glow. On the land nothing changes.
 */
export const CITY_AWAY_RANGE = 600;
const STARS_AWAY = 1.5;
const FOG_GLOW_AWAY = 0.7;

/** uCityAway for a camera at (x, z): 0 on the city's land `land` (cityLand), rising smoothly to 1 CITY_AWAY_RANGE m off it. */
export function cityAway(land: readonly Rect[], x: number, z: number): number {
  let d = Infinity;
  for (const r of land) d = Math.min(d, Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ)));
  return smoothstep(0, CITY_AWAY_RANGE, d);
}

/**
 * The city's land for its glow: the land with its beach, and its headlands (Azur Point and Smuggler's Isle), not the
 * causeway that leads off it.
 */
export function cityLand(layout: CityLayout): Rect[] {
  const b = layout.bounds;
  return [mkRect(b.landMinX, b.landMinZ, b.beachEndX, b.landMaxZ), ...layout.headlands.filter((h) => h.name !== CAUSEWAY_NAME).flatMap((h) => h.rects)];
}

/**
 * How much of the image-based light's map comes from the sky HDRI (src/assets/env/sky_1k.hdr) rather than the analytic
 * sky: HDRI_MAX at every hour, less under cloud (an overcast deck has no structure to show). The HDRI is recoloured and
 * scaled to the time-of-day sky at each bake, so by night it is as dark as the night sky: it gives the reflections
 * clouds and a horizon, never the daytime photo's light. The hour argument keeps the curve's signature for a future
 * time-of-day weight.
 */
export const HDRI_MAX = 0.92;
export function hdriWeight(_hours: number, cloud = 0): number {
  return HDRI_MAX * (1 - 0.7 * clamp(cloud, 0, 1));
}

/** Width (hours) of the Gaussian that smooths the HDRI part's brightness over the day. */
const IBL_SMOOTH_SIGMA = 1.0;
const IBL_TABLE_STEP = 0.05;
let iblTable: { raw: Float64Array; smooth: Float64Array } | null = null;

/** The effective image-based light at an hour in clear weather: the analytic sky's up radiance (skyIrradiance, sun included) x envIntensity. */
function clearSkyUp(hours: number): number {
  const s = sample(hours);
  const sunDir = new THREE.Vector3();
  skyPath(hours, sunDir, new THREE.Vector3());
  const sun = s.sun.clone().multiplyScalar(Math.min(1.5, s.sunI / 2) * sunVisibility(sunDir.y));
  const up = new THREE.Color();
  skyIrradiance(s.top, s.horizon, sun, sunDir.y, up, new THREE.Color());
  return luminance(up) * envIntensity(darkness(hours));
}

/**
 * The HDRI part of the bake does not follow the palette's brightness hour by hour: the effective light it gives is the
 * analytic sky's smoothed over the day (a Gaussian of IBL_SMOOTH_SIGMA h), so the steep fall of the sky light around
 * sunset (and its rise at dawn) is spread out. Returns smoothed / analytic at an hour; about 1 at noon and at night.
 */
export function iblSmoothing(hours: number): number {
  if (!iblTable) {
    const n = Math.round(24 / IBL_TABLE_STEP);
    const raw = new Float64Array(n);
    for (let i = 0; i < n; i++) raw[i] = clearSkyUp(i * IBL_TABLE_STEP);
    const smooth = new Float64Array(n);
    const r = Math.ceil((3 * IBL_SMOOTH_SIGMA) / IBL_TABLE_STEP);
    for (let i = 0; i < n; i++) {
      let s = 0;
      let wsum = 0;
      for (let k = -r; k <= r; k++) {
        const w = Math.exp(-0.5 * ((k * IBL_TABLE_STEP) / IBL_SMOOTH_SIGMA) ** 2);
        s += w * raw[(((i + k) % n) + n) % n]!;
        wsum += w;
      }
      smooth[i] = s / wsum;
    }
    iblTable = { raw, smooth };
  }
  const { raw, smooth } = iblTable;
  const n = raw.length;
  const x = ((((hours % 24) + 24) % 24) / IBL_TABLE_STEP);
  const i = Math.floor(x) % n;
  const j = (i + 1) % n;
  const t = x - Math.floor(x);
  const a = raw[i]! + (raw[j]! - raw[i]!) * t;
  const b = smooth[i]! + (smooth[j]! - smooth[i]!) * t;
  return b / Math.max(a, 1e-5);
}

/** Size of the reduced, sun-clamped copy of the HDRI the bake samples (equirectangular, row 0 at the nadir). */
export const HDRI_W = 128;
export const HDRI_H = 64;
/** Texels brighter than this many times the upper hemisphere's mean luminance are clamped: the photo's own sun goes. */
const HDRI_CLAMP = 4;

export interface PreparedHdri {
  texture: THREE.DataTexture;
  /** Cosine-weighted mean radiance over the upper hemisphere (above the horizon blend): what an up-facing surface gets. */
  up: THREE.Color;
  /**
   * The same split by the analytic sky's gradient (top weight smoothstep(0, 0.6, elevation)): the up-facing light from
   * the HDRI's top part and from its horizon part (sum = up), and the mean radiance of each part by solid angle.
   */
  upTop: THREE.Color;
  upHorizon: THREE.Color;
  meanTop: THREE.Color;
  meanHorizon: THREE.Color;
}

/** Fades the HDRI in above the horizon; below it the bake keeps the analytic haze. Mirrored in the bake's shader. */
function hdriAbove(y: number): number {
  return smoothstep(-0.02, 0.06, y);
}

/**
 * Reduces the sky HDRI (an equirectangular DataTexture, half or full float, RGB or RGBA, rows top first as HDRLoader
 * writes them) to HDRI_W x HDRI_H, clamps its sun away, and measures its up-facing irradiance. Null when the texture
 * is not usable data.
 */
export function prepareHdri(src: THREE.Texture | null | undefined): PreparedHdri | null {
  const img = src?.image as { data?: ArrayLike<number>; width?: number; height?: number } | undefined;
  const data = img?.data;
  const w = img?.width ?? 0;
  const h = img?.height ?? 0;
  if (!data || w < HDRI_W || h < HDRI_H) return null;
  const ch = Math.round(data.length / (w * h));
  if (ch !== 3 && ch !== 4) return null;
  const half = data instanceof Uint16Array;
  const read = (i: number): number => (half ? THREE.DataUtils.fromHalfFloat(data[i]!) : data[i]!);
  const fx = w / HDRI_W;
  const fy = h / HDRI_H;
  const out = new Float32Array(HDRI_W * HDRI_H * 3);
  for (let j = 0; j < HDRI_H; j++) {
    // Output row j runs up from the nadir; the source's rows run down from the zenith.
    const sy0 = Math.floor((HDRI_H - 1 - j) * fy);
    for (let i = 0; i < HDRI_W; i++) {
      const sx0 = Math.floor(i * fx);
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let y = sy0; y < Math.min(h, sy0 + Math.ceil(fy)); y++) {
        for (let x = sx0; x < Math.min(w, sx0 + Math.ceil(fx)); x++) {
          const o = (y * w + x) * ch;
          r += read(o);
          g += read(o + 1);
          b += read(o + 2);
          n++;
        }
      }
      const o = (j * HDRI_W + i) * 3;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
    }
  }
  // Mean luminance of the upper hemisphere (by solid angle), then the clamp.
  const elev = (j: number) => ((j + 0.5) / HDRI_H - 0.5) * Math.PI;
  let lsum = 0;
  let wsum = 0;
  for (let j = HDRI_H / 2; j < HDRI_H; j++) {
    const sa = Math.cos(elev(j));
    for (let i = 0; i < HDRI_W; i++) {
      const o = (j * HDRI_W + i) * 3;
      lsum += (0.2126 * out[o]! + 0.7152 * out[o + 1]! + 0.0722 * out[o + 2]!) * sa;
      wsum += sa;
    }
  }
  const cap = HDRI_CLAMP * (lsum / Math.max(wsum, 1e-9));
  const up = new THREE.Color(0, 0, 0);
  const upTop = new THREE.Color(0, 0, 0);
  const upHorizon = new THREE.Color(0, 0, 0);
  const meanTop = new THREE.Color(0, 0, 0);
  const meanHorizon = new THREE.Color(0, 0, 0);
  let wt = 0;
  let wh = 0;
  let cw = 0;
  const texel = new Uint16Array(HDRI_W * HDRI_H * 4);
  for (let j = 0; j < HDRI_H; j++) {
    const e = elev(j);
    const y = Math.sin(e);
    // Solid angle x cosine to the zenith x the horizon blend: the up-facing irradiance the bake will see.
    const k = Math.cos(e) * Math.max(0, y) * hdriAbove(y);
    const st = smoothstep(0, 0.6, y);
    const sa = Math.cos(e) * hdriAbove(y) * (y > 0 ? 1 : 0);
    for (let i = 0; i < HDRI_W; i++) {
      const o = (j * HDRI_W + i) * 3;
      const l = 0.2126 * out[o]! + 0.7152 * out[o + 1]! + 0.0722 * out[o + 2]!;
      const s = l > cap ? cap / l : 1;
      const r = out[o]! * s;
      const g = out[o + 1]! * s;
      const b = out[o + 2]! * s;
      up.r += r * k;
      up.g += g * k;
      up.b += b * k;
      upTop.r += r * k * st;
      upTop.g += g * k * st;
      upTop.b += b * k * st;
      meanTop.r += r * sa * st;
      meanTop.g += g * sa * st;
      meanTop.b += b * sa * st;
      meanHorizon.r += r * sa * (1 - st);
      meanHorizon.g += g * sa * (1 - st);
      meanHorizon.b += b * sa * (1 - st);
      wt += sa * st;
      wh += sa * (1 - st);
      cw += Math.cos(e) * Math.max(0, y);
      const t = (j * HDRI_W + i) * 4;
      texel[t] = THREE.DataUtils.toHalfFloat(r);
      texel[t + 1] = THREE.DataUtils.toHalfFloat(g);
      texel[t + 2] = THREE.DataUtils.toHalfFloat(b);
      texel[t + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  }
  up.multiplyScalar(1 / Math.max(cw, 1e-9));
  upTop.multiplyScalar(1 / Math.max(cw, 1e-9));
  upHorizon.copy(up).sub(upTop);
  meanTop.multiplyScalar(1 / Math.max(wt, 1e-9));
  meanHorizon.multiplyScalar(1 / Math.max(wh, 1e-9));
  const texture = new THREE.DataTexture(texel, HDRI_W, HDRI_H, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.name = 'sky-hdri-reduced';
  texture.needsUpdate = true;
  return { texture, up, upTop, upHorizon, meanTop, meanHorizon };
}

/** Share of the sky covered by cloud at a time of day (hours): about 0.35 by day and 0.25 at night. */
export function cloudCover(hours: number): number {
  return coverAt(hours, darkness(hours));
}

function coverAt(hours: number, night: number): number {
  return lerp(0.22, 0.27, 1 - night) + 0.03 * Math.sin((hours / 24) * Math.PI * 4);
}

/** The cloud field's value that a share `cover` of the sky exceeds: where its clouds begin. */
export function cloudThreshold(cover: number): number {
  return fieldThreshold(clamp(cover, 0.01, 0.99));
}

/** 0..1: how strongly a low sun paints the cloud undersides (dusk 17:30-19:30, and a little at dawn). */
export function goldenHour(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  const dusk = smoothstep(17.3, 18.2, h) * (1 - smoothstep(19.2, 19.8, h));
  const dawn = smoothstep(5.6, 6.2, h) * (1 - smoothstep(7.4, 8.4, h));
  return Math.max(dusk, dawn * 0.8);
}

/**
 * The key light at the horizon, by the sun's height (sunDir.y, the sine of its elevation): the sky's sun
 * disc and the sun's light fade out together between SUN_HI and SUN_LO, and the moonlight comes up only
 * once the sun's light is gone (between SUN_LO and MOON_LO; the other way round at dawn). The one light
 * so changes direction and colour while it is dark.
 */
const SUN_HI = 0.03;
const SUN_LO = -0.05;
const MOON_LO = -0.15;
/** Moonlight intensity at full night, and its colour. */
const MOON_I = 0.32;
const MOON_COLOR = new THREE.Color(0x9fb4ff);
/**
 * The low sun's light is golden rather than the sky's red: at golden hour (goldenHour) the key light's colour moves this
 * far towards KEY_GOLD, keeping its intensity. The sky dome and the baked sky keep the palette's sunset colours.
 */
const KEY_GOLD = new THREE.Color(1, 0.56, 0.22);
const KEY_GOLD_MIX = 0.85;
/**
 * The sun's light follows the sky's sun down to the horizon and stays level (this sine of its elevation)
 * while it fades out under it: light from below would let the pier deck and other casters shade the scene.
 */
const KEY_MIN_Y = 0;

/**
 * The sun in the baked sky is gone when this much of the drawn one is left, a little over BAKE_INTERVAL before it sets at the
 * clock's pace: the bake that takes it out may come that much later, and none may show it under the horizon.
 */
const BAKED_SUN_LEAD = 0.005;

/** 0..1: how much of the sun the sky shows, and how much of its light reaches the scene, at a sun height sunDir.y. */
export function sunVisibility(y: number): number {
  return smoothstep(SUN_LO, SUN_HI, y);
}

/** 0..1: how far the moonlight has come up at a sun height sunDir.y. */
function moonRamp(y: number): number {
  return 1 - smoothstep(MOON_LO, SUN_LO, y);
}

/**
 * Sun and moon directions at a time of day (hours). The sun rises in the east (+X) at 06:00 and sets in
 * the west at 19:00. It is a summer sun: high in the south at noon, so it reaches the middle of the streets, and rising and setting well north of the east-west
 * line, so late in the day (17:00: 19 degrees up, 11 north of west) it rakes along the avenues and lights the walls that
 * face north, which a sun kept in the south left in shade all day. Through the night it carries on below the horizon back to the east,
 * so both paths run on through midnight without a jump. The moon stands opposite it, never lower than
 * 0.25 (sine of its elevation).
 */
export function skyPath(hours: number, sunDir: THREE.Vector3, moonDir: THREE.Vector3): void {
  const h = ((hours % 24) + 24) % 24;
  let az: number;
  let elev: number;
  let z = -0.4;
  if (h >= 6 && h <= 19) {
    const t = (h - 6) / 13;
    az = t * Math.PI;
    const s = Math.sin(t * Math.PI);
    elev = s * (0.403 + 0.677 * s);
    z = -0.4 + 0.8 * s ** 1.504;
  } else {
    const t = (h < 6 ? h + 5 : h - 19) / 11;
    az = Math.PI + t * Math.PI;
    elev = -Math.sin(t * Math.PI) * 1.15;
  }
  sunDir.set(Math.cos(az), Math.sin(elev), z).normalize();
  moonDir.set(-Math.cos(az) * 0.8, Math.max(0.25, -Math.sin(elev) * 0.9), -0.35).normalize();
}

/** Night colours: a moonlit blue sky light, sodium-lit streets bouncing up, and the city's warm glow on the horizon. */
const NIGHT_SKY_LIGHT = new THREE.Color(0.36, 0.46, 0.8);
const NIGHT_GROUND_LIGHT = new THREE.Color(0.35, 0.27, 0.18);
const NIGHT_HORIZON_GLOW = new THREE.Color(0.122, 0.108, 0.092);
/** The hemisphere fill's floor at full night: the city's light scattered back down from the sky and the facades. */
const NIGHT_FILL = 1;
/** How much of that glow the night sky takes on at the horizon. */
const GLOW_STRENGTH = 0.45;
/** ...and the fog: less, so the sea and distant buildings stay darker than the glowing sky above them. */
const FOG_GLOW_STRENGTH = 0.25;
const WHITE = new THREE.Color(0xffffff);

/**
 * By day the light the sky gives is this far on its way from the drawn sky's colour to a grey of the same luminance. The
 * drawn zenith is a poster blue, 27 times as blue as it is red at noon where a clear sky's is about three, and as light
 * it turned everything out of the sun violet: downtown's shaded pavement at 11:00 read sRGB 128, 140, 174. At 0.45 it
 * reads about 137, 140, 155, still cool; at 0.7 it is grey, and brown at 17:00. The dome, the fog and the sea's
 * reflection keep the drawn colour, and so does the night's moonlit blue.
 */
export const SKY_LIGHT_GREY = 0.45;
/** The zenith's colour as light, at a darkness (see SKY_LIGHT_GREY); its luminance is the drawn zenith's. */
export function skyLightTop(top: THREE.Color, night: number, out: THREE.Color): THREE.Color {
  const l = luminance(top);
  return out.copy(top).lerp(cA.setRGB(l, l, l), SKY_LIGHT_GREY * (1 - night));
}

/** The hemisphere fill for a palette sample and darkness: its sky and ground colours, and its intensity. */
function hemiLight(s: { top: THREE.Color; hemiI: number }, night: number, sky: THREE.Color, ground: THREE.Color): number {
  // Night fill: walls never go pitch black (moonlit sky above, sodium-lit streets below).
  skyLightTop(s.top, night, sky).lerp(WHITE, 0.45).lerp(NIGHT_SKY_LIGHT, night);
  ground.setRGB(0.32, 0.28, 0.24).multiplyScalar(0.6 + 0.4 * (1 - night)).lerp(NIGHT_GROUND_LIGHT, night);
  return Math.max(s.hemiI, NIGHT_FILL * night);
}

/**
 * Strength of the image-based light (the baked sky) for a darkness. three applies it, as
 * scene.environmentIntensity, to every material that has no environment map of its own (all of them
 * here), and it scales the sky's diffuse light as well as its reflections: it is the one reflection
 * knob, so no material sets an envMapIntensity of its own (three would ignore it).
 */
function envIntensity(night: number): number {
  return 0.4 + 0.35 * (1 - night);
}

/** By night the sea mirrors the map this much stronger than the ground takes it: about as bright as the clouds drawn over it. */
const SEA_NIGHT_LIFT = 0.73;
/** ...and this much more while the afterglow and the clouds in it shine over the dome's own dark blue. */
const SEA_AFTERGLOW = 1.8;

/** Colour of the baked sky's lower half (envMat): a dark haze under the horizon. */
const HAZE = new THREE.Color(0.16, 0.15, 0.14);

/**
 * Average radiance of the baked sky (envMat) over the half a surface facing straight up sees, and the
 * half one facing down sees, each weighted by the cosine: the diffuse part of the image-based light.
 * Upwards mix(horizon, top, smoothstep(0, 0.6, h)) weighs the top 0.892 and the horizon 0.108, and
 * the sun's lobe (2.5 pow(cos, 24) of its colour `sun`) adds 0.2 of it times the sun's height;
 * downwards it is the haze. For the path without an environment map (see Environment.envFill).
 */
function skyIrradiance(top: THREE.Color, horizon: THREE.Color, sun: THREE.Color, sunY: number, up: THREE.Color, down: THREE.Color): void {
  const k = 0.2 * Math.max(0, sunY);
  up.setRGB(0.892 * top.r + 0.108 * horizon.r + k * sun.r, 0.892 * top.g + 0.108 * horizon.g + k * sun.g, 0.892 * top.b + 0.108 * horizon.b + k * sun.b);
  down.setRGB(HAZE.r * (horizon.r + 0.2), HAZE.g * (horizon.g + 0.2), HAZE.b * (horizon.b + 0.2));
}

/** Relative change of any sky colour (top, horizon, baked sun) since the last bake that triggers a re-bake. */
const BAKE_REL = 0.02;
/**
 * Shortest real-time gap (seconds) between colour-triggered bakes: about two a second. A little over
 * half a second, as the renderer's clock runs slightly ahead of the wall clock when extra frames are
 * rendered (the debug samplePixels does).
 */
const BAKE_INTERVAL = 0.55;
/** The HDRI's colour at golden hour leans this far towards DUSK_NEUTRAL (see refreshEnv). */
const DUSK_NEUTRAL = new THREE.Color(1.0, 0.86, 0.62);
const DUSK_NEUTRAL_MIX = 0.9;
/** A change of the HDRI's share this large since the last bake triggers a re-bake (same rate limit). */
const HDRI_REBAKE = 0.03;
/** Below this a colour counts as this bright, so near-black night skies do not re-bake all the time. */
const BAKE_FLOOR = 0.002;

function luminance(c: THREE.Color): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/**
 * Largest change of an RGB channel from b to a, relative to b's strongest channel: a weak channel
 * (the red of the noon sky) drifting by half its value is not a visible change of the light.
 */
function relDiff(a: THREE.Color, b: THREE.Color): number {
  return Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) / Math.max(b.r, b.g, b.b, BAKE_FLOOR);
}

/** The weather inputs the atmosphere reads (sim/weather.ts WeatherState). */
export type EnvWeather = Pick<WeatherState, 'cloud' | 'rain' | 'storm' | 'fog'> & { seaState?: number; wind?: { x: number; z: number } };
const CLEAR_SKY: Readonly<EnvWeather> = { cloud: 0, rain: 0, storm: 0, fog: 0 };
/** Extra cloud cover at full cloud. */
const WEATHER_COVER = 0.68;
/** How far the sky's colours go to grey at full cloud, and how much rain and storm darken it. */
const SKY_GREY = 0.8;
const RAIN_DARK = 0.35;
const STORM_DARK = 0.3;
/** The sun's light lost at full cloud, and the shadows' strength left. */
const CLOUD_SUN_LOSS = 0.8;
const CLOUD_SHADOW = 0.4;
/**
 * The evening (and the early morning): how far it has come, 0 with the sun above SUNSET[1] (about 11 degrees), 1 once it is under
 * SUNSET[0]. Only what looks at the sun is gold then. All else is lit by the sky overhead, which is blue still: the haze takes its colour
 * from both sides of the horizon (EVENING_AIR), the clouds' shade from overhead, and the sun through so much air is weak, as strong as
 * EVENING_SUN of what the formula's shortest cut leaves. One orange for all of them lay over the picture as a filter.
 */
const SUNSET = [0.04, 0.19] as const;
const EVENING_AIR = 0.62;
const EVENING_SUN = 0.75;
/** ...and where its haze starts, on the tiers without the air pass: under a low sun the air close by is as clear as at noon. */
const FOG_NEAR_EVENING = 30;
export function evening(sunY: number): number {
  return 1 - smoothstep(SUNSET[0], SUNSET[1], sunY);
}
/** Without the air pass: where the fog starts (m, behind the lens: the first metres hold next to none) in air as thick as HAZY (per metre), an evening's. */
const FOG_NEAR_HAZY = -80;
/** ...and where little of the sky is seen: the air between towers is in shade as the street is, and drawn from the lens on it lay over it as an orange film. */
const FOG_NEAR_SHADED = 40;
/** ...and out in the open, where one looks a kilometre through it and no wall shades it: over the bay, on the beach. */
const FOG_NEAR_OPEN = 15;
/** The share of the low sun's haze, and of the light the sun throws in it, that is left out there: a skyline stands against the sun as a shape. */
const OPEN_HAZE = 0.72;
const OPEN_SUN = 0.55;
/** The night's haze by its light: among the lamps, and out in the open, where the sky lights it. */
const NIGHT_HAZE = new THREE.Vector3(1.1, 0.85, 0.62);
const NIGHT_HAZE_OPEN = new THREE.Vector3(0.36, 0.45, 0.66);
const HAZY = 0.0013;
/** Fog distances at full haze, as a share of the clear ones. */
const HAZE_FAR = 0.45;
const HAZE_NEAR = 0.5;
/** Exposure boost at full cloud: overcast light is flat, not dim. */
const CLOUD_EXPOSURE = 0.1;
/** Lightning: what a full flash adds to the hemisphere fill and to the sky (linear). */
const FLASH_HEMI = 1.0;
/** Seconds in which a bolt's glow falls by 1 - 1/e. */
const BOLT_COOL = 0.2;

/** How much rain and storm darken the sky's clouds. */
function stormDarkOf(rain: number, storm: number): number {
  return RAIN_DARK * rain + STORM_DARK * storm;
}

/**
 * The sky's own colours (linear). The moon's light on the clouds at full moon; the afterglow, the pink and red the
 * clouds and the band over the earth's shadow take once the sun is down; the dawn's rose, cooler than the dusk; the
 * horizon away from the sun at dusk (a cool blue) and at dawn (blue-grey), at the horizon's own luminance; the ground's
 * light on the clouds' undersides by day, and the night's; the city's sodium light on them; the night's darkest sky,
 * a deep blue (about sRGB 14, 22, 40 after the tone curve) rather than black; and the thin cloud's 22-degree ring.
 */
const MOON_ON_CLOUD = new THREE.Color(0.013, 0.019, 0.034);
const AFTERGLOW = new THREE.Color(1.0, 0.36, 0.42);
const DUSK_GOLD = new THREE.Color(1.0, 0.5, 0.15);
const DAWN_ROSE = new THREE.Color(1.0, 0.5, 0.62);
/** What the same sun puts on a cloud: yellower, for the blue air before it turns orange to pink. */
const CLOUD_GOLD = new THREE.Color(1.0, 0.75, 0.27);
const DUSK_AWAY = new THREE.Color(0.46, 0.62, 1.0);
const DAWN_AWAY = new THREE.Color(0.6, 0.66, 0.9);
const GROUND_BOUNCE = new THREE.Color(0.34, 0.32, 0.29);
const NIGHT_UNDERSIDE = new THREE.Color(0.0085, 0.0075, 0.0095);
const NIGHT_DECK = new THREE.Color(0.011, 0.017, 0.036);
const CITY_UNDERSIDE = new THREE.Color(0.04, 0.024, 0.016);
const NIGHT_FLOOR = new THREE.Color(0.0042, 0.0072, 0.019);
const MOON_RING = 0.12;

/** The sky's foot away from the sun once it is down, as a hue. */
const NIGHTFALL = new THREE.Color(0.42, 0.5, 1);
/** 0..1: the sun is down, and the red goes out of all but its own side of the sky. */
function sunGone(sunY: number): number {
  return smoothstep(0.02, -0.08, sunY);
}
/** By night: how much of the haze a light brighter than it cuts through. */
const LIGHT_THROUGH = 0.6;
/** From a height the haze shows at most this much ground (m), about what a clear noon does. */
const FOG_REACH = 960;

/** Moves a palette colour by `k` towards a cool grey of luminance `l`, then scales it. */
function weatherTint(c: THREE.Color, l: number, k: number, scale: number): void {
  c.lerp(cA.setRGB(l * 0.96, l, l * 1.05), k).multiplyScalar(scale);
}

/** Share of the key light a puff of smoke scatters, against a surface facing the light. */
const PUFF_KEY = 0.5;
/** The smoke light never drops below this luminance (lamps, headlights and lit windows light the smoke too). */
const SMOKE_FLOOR = 0.15;
const CITY_SMOKE_FLOOR = 0.05;

/**
 * Light (linear RGB) a diffuse puff scatters towards the viewer per unit albedo, near enough, as three
 * lights a Lambertian surface: the hemisphere light's sky and ground colours half each (a puff faces
 * every way), a share of the key light, and the image-based light of the baked sky (envMat: its upper
 * half runs from the horizon colour to the top, its lower half is a dark haze).
 */
function puffLight(hemiSky: THREE.Color, hemiGround: THREE.Color, hemiI: number, key: THREE.Color, keyI: number, envI: number, top: THREE.Color, horizon: THREE.Color, out: THREE.Color): THREE.Color {
  const h = (0.5 * hemiI) / Math.PI;
  const k = (PUFF_KEY * keyI) / Math.PI;
  const sky = (a: number, b: number, haze: number) => 0.25 * (a + b) + 0.5 * haze * (b + 0.2);
  return out.setRGB(
    (hemiSky.r + hemiGround.r) * h + key.r * k + sky(top.r, horizon.r, 0.16) * envI,
    (hemiSky.g + hemiGround.g) * h + key.g * k + sky(top.g, horizon.g, 0.15) * envI,
    (hemiSky.b + hemiGround.b) * h + key.b * k + sky(top.b, horizon.b, 0.14) * envI,
  );
}

let noonPuff: THREE.Color | null = null;

/** puffLight at noon: the smoke light's reference, at which the smoke shows its own colours. */
function noonPuffLight(): THREE.Color {
  if (!noonPuff) {
    const s = sample(12);
    const sunDir = new THREE.Vector3();
    skyPath(12, sunDir, new THREE.Vector3());
    const night = darkness(12);
    const sky = new THREE.Color();
    const ground = new THREE.Color();
    const hemiI = hemiLight(s, night, sky, ground);
    noonPuff = puffLight(sky, ground, hemiI, s.sun, s.sunI * sunVisibility(sunDir.y), envIntensity(night), s.top, s.horizon, new THREE.Color());
  }
  return noonPuff;
}

/**
 * The sea samples its ripple tile twice: as mapped (one tile per 6.67 m), and turned by atan2(sin, cos)
 * (37 degrees) and enlarged by 1 / scale (2.69, far from any simple fraction), so the two repeats never
 * line up and the sum shows no lattice; the second sample drifts its own way (see update).
 */
export const RIPPLE_B = { scale: 0.3719, cos: 0.8, sin: 0.6 } as const;

/** How fast the first ripple sample drifts, in its tiles per second. */
const RIPPLE_A_DRIFT = [0.012, 0.008] as const;
/**
 * ...and the second, in its own tiles per second: the first one's drift turned and scaled into those
 * tiles, plus a drift of its own, so the two samples slide apart.
 */
const RIPPLE_B_DRIFT = [
  RIPPLE_B.scale * (RIPPLE_B.cos * RIPPLE_A_DRIFT[0] - RIPPLE_B.sin * RIPPLE_A_DRIFT[1]) - 0.0061,
  RIPPLE_B.scale * (RIPPLE_B.sin * RIPPLE_A_DRIFT[0] + RIPPLE_B.cos * RIPPLE_A_DRIFT[1]) + 0.0093,
] as const;

/**
 * Patches the sea's standard material to sum the two ripple samples (see RIPPLE_B). Each sample adds its
 * own offset (`offsetA` in the first one's tiles, `offsetB` in the second one's) to the mapped UV, which
 * carries none (the normal map's own offset stays 0): an offset wraps by whole tiles of its own sample,
 * which that sample cannot show, but would move the other one by a fraction of its tile.
 */
function twoLayerRipples(mat: THREE.MeshStandardMaterial, offsetA: { value: THREE.Vector2 }, offsetB: { value: THREE.Vector2 }): void {
  const { scale, cos, sin } = RIPPLE_B;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRippleA = offsetA;
    shader.uniforms.uRippleB = offsetB;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uRippleA;\nuniform vec2 uRippleB;').replace(
      '#include <normal_fragment_maps>',
      `#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 rippleA = texture2D( normalMap, vNormalMapUv + uRippleA ).xyz * 2.0 - 1.0;
  vec2 rippleUv = mat2( ${cos.toFixed(4)}, ${sin.toFixed(4)}, ${(-sin).toFixed(4)}, ${cos.toFixed(4)} ) * vNormalMapUv * ${scale.toFixed(4)} + uRippleB;
  vec3 rippleB = texture2D( normalMap, rippleUv ).xyz * 2.0 - 1.0;
  // The second sample's slopes, turned back into the first one's frame.
  rippleB.xy = mat2( ${cos.toFixed(4)}, ${(-sin).toFixed(4)}, ${sin.toFixed(4)}, ${cos.toFixed(4)} ) * rippleB.xy;
  vec3 mapN = vec3( ( rippleA.xy + rippleB.xy ) * 0.7071, ( rippleA.z + rippleB.z ) * 0.5 );
  mapN.xy *= normalScale;
  normal = normalize( tbn * mapN );
#else
#include <normal_fragment_maps>
#endif`,
    );
  };
  mat.customProgramCacheKey = () => 'gta7-sea-ripples';
}

/** The shadow camera stands this far from its target, towards the light (m). */
const SHADOW_REACH = 220;

/**
 * The light over the city where the canyon volume (canyonLight.ts) spreads it: sunlight dimmed and reddened by the air it
 * crosses, and the sky's light as a share of it, both in three's units (a noon sun of SUN_NOON on a surface facing it).
 * A clear sky gives open ground a fifth of what the sun gives a wall that faces it, so shade between buildings is two to
 * three stops under the sun.
 */
export const SUN_NOON = 5.2;
const AIR_LOSS = [0.075, 0.2, 0.46] as const;
/** The sunlight on a surface facing the sun at a height `y` (the sine of its elevation), into `out`. */
export function sunLight(y: number, out: THREE.Color): THREE.Color {
  const mass = Math.min(6, 1 / Math.max(0.02, y + 0.06 * Math.exp(-14 * Math.max(0, y))));
  const c = (i: 0 | 1 | 2): number => SUN_NOON * Math.exp(-AIR_LOSS[i] * (mass - 1));
  return out.setRGB(c(0), c(1) * 0.965, c(2) * 0.9);
}
/** The street lamps' light by the clock at dusk (sim/lamps.ts), before it is dark: a warm hint in the shade, against their full strength at night. */
const DUSK_LAMPS = 0.15;
/** The share of the shops still lit at an hour: they shut between nine and one, but for the all-night ones, and open from six. */
export function shopsLit(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  return h < 12 ? lerp(0.2, 1, h < 1 ? 1 - smoothstep(-3, 1, h) : smoothstep(6, 9, h)) : lerp(0.2, 1, 1 - smoothstep(21, 25, h));
}
/**
 * The sky's light on open ground at a sun height `y`. Under a high sun and a `clear` sky it is over a third of the sun's, for the walls:
 * those facing away from it have only this and what the street sends up, and with less stood brown and dull over a white street.
 * It falls more slowly than the sun does: with the sun twenty degrees up a clear sky still gives half of what it does at noon, and
 * ten degrees up a third. With a fifth, everything in shade was nearly black from five o'clock on under a bright sky.
 */
export function skyShare(y: number, clear = 1): number {
  const up = Math.sqrt(Math.max(0, y));
  return SUN_NOON * (0.03 + 0.085 * up + clear * (0.015 + 0.025 * up + 0.211 * smoothstep(0, 0.85, y)));
}
/**
 * What colour a clear sky's light is, at its zenith and at its horizon: as light the drawn sky's colours turned the shade
 * mauve late in the day, when the painted zenith goes violet and the horizon pink.
 */
const SKY_ZENITH_LIGHT = new THREE.Color(0.48, 0.78, 1.38);
const SKY_HORIZON_LIGHT = new THREE.Color(1, 0.93, 0.84);
const DECK_COLOR = new THREE.Color(0.93, 1, 1.09);
const NIGHT_AIR_LIGHT = new THREE.Color(0.95, 0.97, 1.2);
/** The camera's exposure over the city: at noon for the sunlit ground, half as much again and more under the low sun or a closed deck. */
export const CITY_EXPOSURE = { noon: 0.5, deck: 1.18, low: 1.42, night: 1.15 } as const;
/** Seconds in which the eye goes most of the way to a new brightness. */
const EYE_SECONDS = 1.2;
/** The exposure's gain where a share `open` of the sky is seen (CanyonLight.openness): 1 in a street of low houses, near a stop between towers. */
export function eyeGain(open: number): number {
  return clamp((0.86 / (open + 0.1)) ** 0.75, 1, 2);
}
/** ...and its gain under a high sun where only a share `sunlit` of the ground looked at is in it: a street in shade at noon is read by its own light. */
export function shadeGain(sunlit: number): number {
  return 1 + 1.5 * (1 - clamp(sunlit, 0, 1));
}
/**
 * What the eye closes by out in the open while the sun is neither high nor low: the exposure of those hours is the shaded
 * street's, and under a whole sky, on sunlit ground, it washed the road, the water and the far shore into one pale grey.
 * A third towards the sun, a fifth away from it.
 */
export function afternoonEye(sun: THREE.Vector3, look: THREE.Vector3): number {
  const flat = Math.hypot(sun.x, sun.z) * Math.hypot(look.x, look.z);
  const towards = flat > 1e-4 ? smoothstep(0.2, 0.9, (sun.x * look.x + sun.z * look.z) / flat) : 0;
  return 1 - lerp(0.18, 0.33, towards) * smoothstep(0.2, 0.45, sun.y) * (1 - smoothstep(0.65, 0.88, sun.y));
}
/** How far out in the open an eye is that has opened so much (eyeGain): 1 under a whole sky, 0 between walls. */
function outdoors(gain: number): number {
  return 1 - clamp((gain - 1) / 0.3, 0, 1);
}
/** Overcast: what the closed deck gives open ground, a little more than the clear sky does. */
const DECK_LIGHT = 1.25;
/** The night sky's light on open ground: the moon's and the city's glow off the air. */
const NIGHT_SKY = 0.12;
/** What the sky still has of the day an hour after sunset and before sunrise, the moon hardly up: gone two hours after. */
const AFTERGLOW_SKY = 0.1;
/** Beside street lamps the moon plays a small part. On unlit roads let it model the cliffs,
 * and let the sky light the lane in their shadow. The dome and the lamps keep the same exposure. */
const CITY_MOON = 0.25;
const COUNTRY_MOON = 0.73;
const COUNTRY_NIGHT_SKY = 0.205;
/** What the walls and streets send back of the sky's light they catch. */
const SKY_BOUNCE = 0.2;

export function waterMaps(world: StaticWorld) {
  const county = countyShore(world.layout.country, world);
  return { county, shelter: bakeSeaShelter(world, county) };
}

export class Environment {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly sky: THREE.Mesh;
  readonly water: THREE.Mesh;
  readonly fog: THREE.Fog;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly waterNormal: THREE.Texture;
  private readonly software: boolean;
  /** The waves and shoreline the sea (and the foam rings on it) are drawn with. */
  readonly sea: SeaUniforms = seaUniforms();
  private readonly seaPlane = seaPlane();
  /** The wave grids (High's fine rings and Medium's coarse ones, SEA_GRIDS), each built when first shown (setWaterGrid). */
  private readonly seaGridGeos: Partial<Record<SeaGridName, THREE.BufferGeometry>> = {};
  /** The grid the sea is drawn with (High's while it is the plane): the step the mesh moves in. */
  private gridSpec: SeaGridSpec = SEA_GRIDS.fine;
  /** Offsets of the sea's two ripple samples (see RIPPLE_B), each in its own sample's tiles. */
  private readonly rippleA = { value: new THREE.Vector2() };
  private readonly rippleB = { value: new THREE.Vector2() };
  /** The key light's colour times its intensity, for the software sea's glint. */
  private readonly keyLight = { value: new THREE.Color() };
  /** The analytic sky the sea reflects without an environment map, and regrades the map's sky to (see patchSeaMaterial). */
  private readonly skyReflection: SeaSky = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, intensity: { value: 0 } };
  private readonly skyNoise = skyNoiseTexture();
  /** What this frame's clouds are drawn from, and their maps (null on the software tier, whose dome draws a flat layer itself). */
  private readonly cloudScene = newCloudScene();
  readonly clouds: CloudMap | null;
  /** The PMREM target holding the environment map: allocated by the first bake and refilled by every later one. */
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private cubeTarget: THREE.WebGLCubeRenderTarget | null = null;
  private cubeCamera: THREE.CubeCamera | null = null;
  night = 0;
  /** How strongly the street lamps shine: as the night, but lit from before sundown to after sunrise. */
  lamps = 0;
  sunDir = new THREE.Vector3(0, 1, 0);
  moonDir = new THREE.Vector3(0, 1, 0);
  /** Where the key light (this.sun: the sun, or the moon at night) comes from. */
  readonly keyDir = new THREE.Vector3(0, 1, 0);
  /**
   * Light falling on a diffuse puff of smoke, spray or dust relative to noon, which is (1, 1, 1): the
   * unlit particle layers are multiplied by it, so they dim at night with everything lit, and take on
   * the light's tint (orange at sunset, blue under the moon). See updateSmokeLight.
   */
  readonly smokeLight = new THREE.Color(1, 1, 1);
  /**
   * Without float colour buffers (hdr false) there is no environment map: three's PMREM targets are
   * half-float and would come out black, logging GL errors at every bake. This second hemisphere
   * light then gives the scene the baked sky's diffuse light instead (skyIrradiance); only sharp
   * reflections are missing on that path. Null when the environment map is baked.
   */
  readonly envFill: THREE.HemisphereLight | null;
  shadowsEnabled = true;
  private readonly onContextRestored = (): void => {
    // A restored WebGL context has lost the GPU copy of the environment map: re-bake on the next frame.
    this.envHours = Number.NaN;
    this.envSunVis = Number.NaN;
    this.clouds?.invalidate();
  };

  /** `hdr`: whether the GPU renders to half-float targets (probeGpu), which the environment map needs. */
  constructor(
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
    opts: { hdr?: boolean; software?: boolean; hdri?: PreparedHdri | null } = {},
  ) {
    this.software = opts.software ?? false;
    const hdr = opts.hdr ?? true;
    this.fog = new THREE.Fog(0xaed0f2, 180, 760);
    scene.fog = this.fog;

    this.clouds = this.software ? null : new CloudMap(renderer, this.skyNoise, { base: CLOUD_TILE.base, sway: CLOUD_TILE.sway, turn: SWAY_TURN, rise: CLOUD_RISE });
    const v2 = (): { value: THREE.Vector2 } => ({ value: new THREE.Vector2() });
    const col = (): { value: THREE.Color } => ({ value: new THREE.Color() });
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VS,
      fragmentShader: skyFragmentShader({ sunLo: SUN_LO, sunHi: SUN_HI, starsAway: STARS_AWAY }),
      defines: this.software ? { SOFTWARE_SKY: 1 } : {},
      uniforms: {
        uTop: col(),
        uHorizon: col(),
        // The fog's own colour object: the sky's horizon is whatever the fog is when the frame is drawn.
        uFog: { value: this.fog.color },
        ...hazeUniforms,
        // Shared with the sea, which reflects the same glows and moon halo, and takes the night's colour by night.
        uGlow: this.sea.uSkyGlow,
        uCityGlow: this.sea.uCityGlow,
        uCityGlowDir: this.sea.uCityGlowDir,
        uMoonDir: this.sea.uMoonDir,
        uMoon: this.sea.uMoon,
        uNight: this.sea.uNight,
        uAurora: this.sea.uAurora,
        uCityAway: { value: 0 },
        uCityRel: v2(),
        uCityReach: { value: 900 },
        uCityUnder: col(),
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: col(),
        uSunDisc: col(),
        uSunSize: { value: SUN_DISC.radius },
        uSunLow: { value: 0 },
        uLightDir: { value: new THREE.Vector3(0, 1, 0) },
        uStars: { value: 0 },
        uNoon: { value: 0 },
        uMoonPhase: { value: 0 },
        uHalo: { value: 0 },
        uDusk: this.sea.uDusk,
        uDuskGlow: col(),
        uHorizonSun: this.sea.uHorizonSun,
        uHorizonAway: this.sea.uHorizonAway,
        uEarthShadow: { value: 0 },
        uEarthShadowH: { value: 0 },
        uEarthShadowCol: col(),
        uBeltCol: col(),
        uNightFloor: col(),
        uCloudT: { value: 0.6 },
        uCloudBase: { value: 1400 },
        uCloudHold: { value: 1800 },
        uFine: { value: 1 },
        ...this.clouds?.uniforms,
        uCloudSun: col(),
        uCloudAmb: col(),
        uCloudBounce: col(),
        uCloudWarm: col(),
        uHighSun: col(),
        uHighAmt: { value: 0 },
        uScud: { value: 0 },
        uRainShaft: { value: 0 },
        uSkyNoise: { value: this.skyNoise },
        uWindDir: { value: new THREE.Vector2(1, 0) },
        uHighDir: { value: new THREE.Vector2(1, 0) },
        uOffBase: v2(),
        uOffDetail: v2(),
        uOffFibre: v2(),
        uOffPatch: v2(),
        uOffScud: v2(),
        uShaftOff: { value: 0 },
        uStarRot: { value: new THREE.Matrix3() },
        uTwinkle: { value: 0 },
        uCamY: { value: 2 },
        uOvercast: { value: 0 },
        uFlash: { value: 0 },
        uBolt: { value: Array.from({ length: BOLTS }, () => new THREE.Vector4(0, 1, 1000, 1)) },
        uBoltGlow: { value: 0 },
        uBoltTop: { value: new THREE.Vector3(0, 1, 0) },
        uSouthOpen: { value: 0 },
      },
      side: THREE.BackSide,
      // Drawn after the opaque scene at the far plane: pixels already covered fail the depth test
      // and are never shaded.
      depthTest: true,
      depthFunc: THREE.LessEqualDepth,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 1000;
    scene.add(this.sky);
    // The mountains across the bay, in place of the hills the sky paints without them.
    this.range = this.software ? null : farRange(this.sky);
    if (this.range) {
      this.sky.add(this.range.group);
      this.skyMat.defines.FAR_RANGE = 1;
    }

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -75;
    sc.right = 75;
    sc.top = 75;
    sc.bottom = -75;
    sc.near = 1;
    sc.far = 500;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x6b5a48, 1);
    scene.add(this.hemi);
    this.envFill = hdr ? null : new THREE.HemisphereLight(0x000000, 0x000000, 1);
    if (this.envFill) scene.add(this.envFill);

    this.waterNormal = waterNormalTexture();
    this.waterNormal.repeat.set(900, 900);
    const waterMat = new THREE.MeshStandardMaterial({ color: SEA_MID, roughness: SEA_ROUGHNESS, metalness: 0, normalMap: this.waterNormal, normalScale: new THREE.Vector2(SEA_RIPPLE, SEA_RIPPLE) });
    twoLayerRipples(waterMat, this.rippleA, this.rippleB);
    patchSeaMaterial(waterMat, this.sea, this.skyReflection);
    const simpleWater = this.software
      ? softwareSeaMaterial(this.sea, {
          uNormal: { value: this.waterNormal }, uDrift: this.rippleA,
          uTop: this.skyReflection.top, uHorizon: this.skyReflection.horizon,
          uKeyDir: { value: this.keyDir }, uKeyLight: this.keyLight,
        })
      : null;
    // By day the reflected sky is lifted to the dome's brightness; by night the map stays as much dimmer as the day's
    // lift leaves it, which stands in for the dark night clouds the dome draws over its sky and the map lacks.
    this.sea.uSkyLift.value = 1 / envIntensity(0);
    if (simpleWater) waterMat.dispose();
    const water = new THREE.Mesh(this.seaPlane, simpleWater ?? waterMat);
    // Displaced vertices leave the plane's bounds; the sea is always in view anyway.
    water.frustumCulled = false;
    water.position.y = WATER_Y;
    water.receiveShadow = true;
    // Streets/buildings cover most ocean pixels from within the city. Shade only exposed sea,
    // after opaque land has filled depth and before the sky at renderOrder 1000.
    water.renderOrder = 900;
    this.water = water;
    scene.add(water);

    // Image based lighting: a tiny sky scene re-baked whenever the palette changes. With the sky HDRI loaded, its
    // clouds and gradient replace the analytic sky above the horizon (uHdriMix), recoloured and scaled per channel and
    // by height (uHdriGain towards the zenith, uHdriGainH at the horizon, blended as the analytic gradient is) so that
    // surfaces facing up and sideways get the analytic sky's light: the HDRI adds structure to reflections, the time of
    // day keeps the colour and brightness.
    this.hdri = opts.hdri === undefined ? (hdr && !this.software ? prepareHdri(assets.texture('env.sky')) : null) : opts.hdri;
    this.noHdri = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.noHdri.needsUpdate = true;
    this.envMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uHdri: { value: this.hdri?.texture ?? this.noHdri }, uHdriMix: { value: 0 }, uHdriGain: { value: new THREE.Color(1, 1, 1) }, uHdriGainH: { value: new THREE.Color(1, 1, 1) },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSun; uniform vec3 uSunDir; varying vec3 vP;
        uniform sampler2D uHdri; uniform float uHdriMix; uniform vec3 uHdriGain; uniform vec3 uHdriGainH;
        void main(){ vec3 d = normalize(vP); float h = d.y;
          vec3 c = mix(uHorizon, uTop, smoothstep(0.0, 0.6, h));
          c = mix(c, vec3(0.16, 0.15, 0.14) * (uHorizon + 0.2), 1.0 - smoothstep(-0.25, 0.0, h));
          if (uHdriMix > 0.0) {
            vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(h, -1.0, 1.0)) * 0.31830989 + 0.5);
            vec3 gain = mix(uHdriGainH, uHdriGain, smoothstep(0.0, 0.6, h));
            c = mix(c, texture2D(uHdri, uv).rgb * gain, uHdriMix * smoothstep(-0.02, 0.06, h));
          }
          c += uSun * pow(max(dot(d, uSunDir), 0.0), ${SKY_SUN_GLOW.pow.toFixed(1)}) * ${SKY_SUN_GLOW.gain.toFixed(1)};
          gl_FragColor = vec4(c, 1.0); }`,
    });
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), this.envMat));
    this.pmrem = hdr ? new THREE.PMREMGenerator(renderer) : null;
    renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  /** The city's light volume, and the frame's light it is read with (null: three's own hemisphere fill). */
  private canyon: CanyonLight | null = null;
  readonly frame = new CanyonFrame();
  /** The haze between the buildings, for the air pass. */
  readonly air: Air = newAir();
  private readonly tmpSun = new THREE.Color();
  /** What the eye is used to (CanyonLight.openness, following the camera), and when it last looked. */
  private eyeOpen = 0;
  private readonly eyeDir = new THREE.Vector3();
  private eyeTime = 0;
  private readonly tmpGlow = new THREE.Vector3();

  /** Lights the city by its volume from now on (hardware tiers): the hemisphere light keeps the moon's and the lightning's fill. */
  setCanyon(canyon: CanyonLight): void {
    this.canyon = canyon;
    this.frame.mode.set(1, 60, SKY_BOUNCE);
    this.scene.add(this.frame.probe);
  }

  /** From how far (m) the city's baked shade stands in for the sun's shadow map (see CanyonFrame.mode). */
  setCityShade(from: number): void {
    this.frame.mode.y = from;
  }

  /** Whether the air pass (air.ts, High) draws the street's haze; without it the scene's fog starts nearer instead. */
  marchedAir = false;

  /** The palette and scratch colours update reuses each frame. */
  private readonly palette = newPalette();
  private readonly tmpGlowHorizon = new THREE.Color();
  private readonly tmpNight = new THREE.Color();
  private readonly tmpHaze = new THREE.Color();
  private readonly deck = { base: 0, thick: 0, flat: 0 };
  /** How far over the city its sodium light reaches the clouds' undersides (m from its centre). */
  private cityReach = 900;
  private readonly envScene = new THREE.Scene();
  /** The reduced sky HDRI the bake blends in (null: the analytic sky only, as without assets or on the software tier). */
  private readonly hdri: PreparedHdri | null;
  private readonly noHdri: THREE.DataTexture;
  /** The HDRI's share at the last bake, and now; and iblSmoothing at the last bake. */
  bakedHdriMix = 0;
  hdriMixNow = 0;
  private bakedRatio = 1;
  private ratioNow = 1;
  private bakedHourForTint = 12;
  private readonly lightTop = new THREE.Color();
  private readonly lightHorizon = new THREE.Color();
  private readonly tmpGrad = new THREE.Color();
  private readonly tmpTop = new THREE.Color();
  private readonly tmpHor = new THREE.Color();
  private readonly tmpGold = new THREE.Color();
  private readonly envMat: THREE.ShaderMaterial;
  private pmrem: THREE.PMREMGenerator | null;
  private envHours = Number.NaN;
  /** The baked sun's visibility at the last bake: the reflected sun is re-baked as it sets, not only every quarter hour. */
  private envSunVis = Number.NaN;
  private readonly envUp = new THREE.Color();
  private readonly envDown = new THREE.Color();
  private readonly envSun = new THREE.Color();
  /** The analytic sky the environment map was last baked from (see update). */
  private readonly bakedTop = new THREE.Color();
  private readonly bakedHorizon = new THREE.Color();
  private readonly bakedSun = new THREE.Color();
  /** skyIrradiance (up) of the baked sky, and of the sky as it is now. */
  readonly bakedUp = new THREE.Color();
  readonly upNow = new THREE.Color();
  /** Renderer time (real seconds) of the last bake. */
  private lastBakeTime = -Infinity;
  /** Environment-map bakes so far. */
  envBakes = 0;
  /** What lights the scene's image-based light: 'hdri' (the sky HDRI blended with the analytic sky), 'analytic', or 'fill' (no environment map). */
  get envSource(): 'hdri' | 'analytic' | 'fill' {
    if (this.envFill || !this.pmrem) return 'fill';
    return this.hdri ? 'hdri' : 'analytic';
  }

  /** Game hour of the last bake (NaN until the first, and after a context restore). */
  get lastBakeHour(): number {
    return this.envHours;
  }

  /**
   * Re-bakes the environment map for the current sky (cheap: a 24-segment sphere). The sky is
   * rendered with one reused cube camera into one cube target, then prefiltered into the PMREM
   * target of the first bake, so scene.environment never changes identity and the env-mapped
   * materials never re-resolve their programs. Never without half-float targets (no PMREM then).
   * `s` is the sky as light (skyLightTop), not the drawn sky.
   */
  private refreshEnv(s: { top: THREE.Color; horizon: THREE.Color }, sun: THREE.Color, sunDir: THREE.Vector3): void {
    if (!this.pmrem) return;
    const u = this.envMat.uniforms;
    (u.uTop!.value as THREE.Color).copy(s.top);
    (u.uHorizon!.value as THREE.Color).copy(s.horizon);
    u.uHdriMix!.value = this.hdri ? this.bakedHdriMix : 0;
    const mapTop = this.sea.uMapTop.value.copy(s.top);
    const mapHor = this.sea.uMapHorizon.value.copy(s.horizon);
    if (this.hdri) {
      // Per channel: what the HDRI must give an up-facing surface so the whole map gives the analytic sky's light (sun
      // included) times bakedRatio (iblSmoothing): the gradient's share, plus the change of the whole, over the HDRI's.
      // At golden hour the HDRI's colour leans from the sunset sky's red and violet towards a warm neutral (same
      // luminance), so the light it gives the streets is warm rather than magenta; the analytic part keeps the sky's.
      const all = this.envUp;
      const d = this.bakedRatio - 1;
      const grad = this.tmpGrad.setRGB(0.892 * s.top.r + 0.108 * s.horizon.r, 0.892 * s.top.g + 0.108 * s.horizon.g, 0.892 * s.top.b + 0.108 * s.horizon.b);
      const k = DUSK_NEUTRAL_MIX * goldenHour(this.bakedHourForTint);
      if (k > 0) grad.lerp(this.tmpGold.copy(DUSK_NEUTRAL).multiplyScalar(luminance(grad) / luminance(DUSK_NEUTRAL)), k);
      // The zenith and horizon gains follow the analytic top and horizon colours over the HDRI's own means (the
      // golden-hour lean applied to both), then one factor per channel brings the up-facing light to the target.
      const hdri = this.hdri;
      const top = this.tmpTop.copy(s.top);
      const hor = this.tmpHor.copy(s.horizon);
      if (k > 0) {
        top.lerp(this.tmpGold.copy(DUSK_NEUTRAL).multiplyScalar(luminance(top) / luminance(DUSK_NEUTRAL)), k);
        hor.lerp(this.tmpGold.copy(DUSK_NEUTRAL).multiplyScalar(luminance(hor) / luminance(DUSK_NEUTRAL)), k);
      }
      const gt = u.uHdriGain!.value as THREE.Color;
      const gh = u.uHdriGainH!.value as THREE.Color;
      for (const c of ['r', 'g', 'b'] as const) {
        const t0 = top[c] / Math.max(hdri.meanTop[c], 1e-6);
        const h0 = hor[c] / Math.max(hdri.meanHorizon[c], 1e-6);
        const got = t0 * hdri.upTop[c] + h0 * hdri.upHorizon[c];
        const kc = Math.max(0, grad[c] + all[c] * d) / Math.max(got, 1e-6);
        gt[c] = t0 * kc;
        gh[c] = h0 * kc;
        const mix = this.bakedHdriMix;
        mapTop[c] = lerp(s.top[c], hdri.meanTop[c] * gt[c], mix);
        mapHor[c] = lerp(s.horizon[c], hdri.meanHorizon[c] * gh[c], mix);
      }
    }
    (u.uSun!.value as THREE.Color).copy(sun);
    (u.uSunDir!.value as THREE.Vector3).copy(sunDir);
    this.sea.uSkySun.value.copy(sun);
    this.sea.uSkySunDir.value.copy(sunDir);
    if (!this.cubeTarget || !this.cubeCamera) {
      this.cubeTarget = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType });
      this.cubeCamera = new THREE.CubeCamera(0.1, 100, this.cubeTarget);
    }
    this.cubeCamera.update(this.renderer, this.envScene);
    const target = this.pmrem.fromCubemap(this.cubeTarget.texture, this.envTarget);
    if (target !== this.envTarget) {
      this.envTarget?.dispose();
      this.envTarget = target;
    }
    if (this.scene.environment !== target.texture) this.scene.environment = target.texture;
  }

  private readonly range: FarRange | null;
  /** The city's land for its glow (cityLand), and its centre; until setShore the whole world is the city's. */
  private glowLand = [mkRect(-Infinity, -Infinity, Infinity, Infinity)];
  private readonly cityCentre = new THREE.Vector2();

  /**
   * The shoreline's terrain (the layout's land and beach, and Les Collines County's beaches, baked from its ground), the
   * waves' shelter and depth (bakeSeaShelter), and the city's land and centre for its glow on the night sky.
   */
  setShore(world: StaticWorld, { county, shelter } = waterMaps(world)): void {
    const layout = world.layout;
    const from = layout.plan.mountainsFrom ?? null;
    this.range?.open(from);
    this.skyMat.uniforms.uSouthOpen!.value = from === null ? 0 : 1;
    const b = layout.bounds;
    this.sea.uShore.value.dispose();
    setShore(this.sea, seaShore(layout));
    setCountyShore(this.sea, county);
    this.sea.uSeaShelter.value.dispose();
    setSeaShelter(this.sea, shelter);
    this.glowLand = cityLand(layout);
    this.cityCentre.set((b.cityMinX + b.cityMaxX) / 2, (b.cityMinZ + b.cityMaxZ) / 2);
    this.cityReach = 0.95 * Math.max(b.cityMaxX - b.cityMinX, b.cityMaxZ - b.cityMinZ);
  }

  /**
   * High and Medium: the sea is the displaced wave grid, with the rings `rings` names (High's fine ones, Medium's coarse
   * ones); otherwise the flat plane with the same waves in its normals. Only the geometry and uniforms change, so the
   * sea's program is shared. Never on the software sea (it has no grid path).
   */
  setWaterGrid(on: boolean, rings: SeaGridName): void {
    const grid = on && !this.software;
    if (grid) {
      this.water.geometry = this.seaGridGeos[rings] ??= seaGrid(SEA_GRIDS[rings]);
      this.gridSpec = SEA_GRIDS[rings];
    } else {
      this.water.geometry = this.seaPlane;
      this.gridSpec = SEA_GRIDS.fine;
    }
    // Frees the GPU buffers of the grids not in use; they upload again if their tier comes back.
    for (const geo of Object.values(this.seaGridGeos)) if (geo !== this.water.geometry) geo.dispose();
    this.sea.uDisplace.value = grid ? 1 : 0;
    this.sea.uSeaSkip.value = grid && this.gridSpec.skip ? 1 : 0;
    this.sea.uSeaNear.value = grid && this.gridSpec.near ? 1 : 0;
    setSeaFade(this.sea, this.gridSpec);
  }

  get waterGrid(): boolean {
    return Object.values(this.seaGridGeos).includes(this.water.geometry);
  }

  setShadows(on: boolean): void {
    this.shadowsEnabled = on;
    this.sun.castShadow = on;
  }

  /** Sky detail per graphics quality: the clouds' maps (CLOUD_MAP), and on Low no crumble on their edges. */
  setQuality(q: CloudMapTier): void {
    this.clouds?.setTier(q);
    this.canyon?.setQuality(q);
    this.skyMat.uniforms.uFine!.value = q === 'low' ? 0 : 1;
  }

  private boltTime = 0;

  /** Lightning at (x, z), seen by `camera`: its channels stand there, and light the clouds they come from, while the flash lasts. */
  strike(x: number, z: number, camera: THREE.Camera): void {
    const u = this.skyMat.uniforms;
    const bolts = u.uBolt!.value as THREE.Vector4[];
    const look = camera.getWorldDirection(this.tmpLook);
    boltChannels(x, z, camera.position.x, camera.position.z, Math.atan2(look.x, look.z), bolts);
    const first = bolts[0]!;
    (u.uBoltTop!.value as THREE.Vector3).set(first.x * first.z, this.deck.base, first.y * first.z).normalize();
  }

  /** On a cut, expose the new location immediately. Keep adapting while walking. */
  resetExposure(): void {
    this.eyeOpen = 0;
  }

  /**
   * Updates lighting for the given time of day and weather (clear when absent), and moves the shadow frustum with the
   * camera focus. `flash` (0..1) is the lightning flash; the caller leaves it 0 when flashes are turned off.
   */
  update(hours: number, focus: THREE.Vector3, camera: THREE.Camera, time: number, renderer: THREE.WebGLRenderer, weather: Readonly<EnvWeather> = CLEAR_SKY, flash = 0, day = 1): void {
    const s = sample(hours, this.palette);
    const cloud = clamp(weather.cloud, 0, 1);
    const rain = clamp(weather.rain, 0, 1);
    const storm = clamp(weather.storm, 0, 1);
    const haze = clamp(weather.fog, 0, 1);
    if (cloud > 0 || rain > 0 || storm > 0) {
      // Cloud turns the sky one even grey; rain and storms darken it. Everything below (fog, fill, the baked sky) follows.
      const l = 0.5 * (luminance(s.top) + luminance(s.horizon));
      const darken = 1 - RAIN_DARK * rain - STORM_DARK * storm;
      // By night the zenith keeps its own darkness: a grey deck lit from below by the city, not a lighter sky.
      const n = darkness(hours);
      weatherTint(s.top, lerp(l * 0.85, luminance(s.top), n), SKY_GREY * cloud, darken);
      weatherTint(s.horizon, l * 1.05, SKY_GREY * cloud, darken);
    }
    skyPath(hours, this.sunDir, this.moonDir);
    const sunDir = this.sunDir;
    const moonDir = this.moonDir;
    this.night = darkness(hours);
    this.lamps = Math.max(this.night, DUSK_LAMPS * duskLamps(hours));
    const night = this.night;
    // At night the city's light glows warm on the horizon and the fog blends part of the way towards
    // it, so distant buildings fade into a warm haze rather than a navy wall. Only once it is
    // properly dark, so the sunset keeps its colours.
    const dark = smoothstep(0.55, 1, night);
    const horizon = this.tmpGlowHorizon.copy(s.horizon).lerp(NIGHT_HORIZON_GLOW, dark * GLOW_STRENGTH);
    // The sky adds the difference near the horizon only (it fades out with elevation).
    const glow = horizon.sub(s.horizon);

    const u = this.skyMat.uniforms;
    (u.uTop!.value as THREE.Color).copy(s.top);
    (u.uHorizon!.value as THREE.Color).copy(s.horizon);
    (u.uGlow!.value as THREE.Color).copy(glow);
    // From high up the lamps are under one, not all round; and it comes only as the last of the dusk goes.
    if (this.canyon) (u.uGlow!.value as THREE.Color).multiplyScalar((1 - 0.5 * smoothstep(-0.6, -0.3, sunDir.y)) * (1 - 0.6 * smoothstep(20, 150, camera.position.y)));
    // Overcast, the deck catches it from below instead (see clouds()); rain and storms keep it.
    (u.uCityGlow!.value as THREE.Color).copy(CITY_GLOW).multiplyScalar(cityGlow(hours) * (1 - 0.5 * cloud));
    const away = cityAway(this.glowLand, camera.position.x, camera.position.z);
    u.uCityAway!.value = away;
    const openMoon = away * (1 - cloud);
    (u.uCityGlowDir!.value as THREE.Vector2).set(this.cityCentre.x - camera.position.x, this.cityCentre.y - camera.position.z).normalize();
    (u.uSunDir!.value as THREE.Vector3).copy(sunDir);
    (u.uSunColor!.value as THREE.Color).copy(s.sun);
    (u.uMoonDir!.value as THREE.Vector3).copy(moonDir);
    // The key light: the sun while the sky shows it, else the moon once the sun's light is gone (see SUN_LO).
    const sunVis = sunVisibility(sunDir.y);
    // The dome's glow round the sun as it shows it, for the sea to mirror; overcast, the cloud deck hides it.
    this.sea.uSkySunHalo.value.copy(s.sun).multiplyScalar(sunVis * (1 - cloud));
    const sunI = s.sunI * sunVis * (1 - CLOUD_SUN_LOSS * cloud);
    const moonUp = moonRamp(sunDir.y);
    const moonI = MOON_I * night * moonUp * (1 - CLOUD_SUN_LOSS * cloud);
    const useMoon = moonI > sunI;
    (u.uLightDir!.value as THREE.Vector3).copy(useMoon ? moonDir : sunDir);
    u.uStars!.value = starsAt(night) * (1 - cloud);
    u.uMoon!.value = smoothstep(0.3, 0.85, night) * (1 - 0.8 * cloud);
    u.uNight!.value = night;
    u.uOvercast!.value = cloud;
    u.uFlash!.value = flash;
    // The channels cool a little slower than the flash fades, and glow only with one: with flashes turned off neither shows.
    u.uBoltGlow!.value = Math.max(flash, flash > 0 ? (u.uBoltGlow!.value as number) * Math.exp(-Math.max(time - this.boltTime, 0) / BOLT_COOL) : 0);
    this.boltTime = time;
    // The best viewing nights coincide with breaks in the fair-weather cloud
    // field. Leave the weather deck and its actual occlusion of the sky intact.
    const aurora = auroraStrength(day, hours, cloud);
    const clear = 1 - smoothstep(0.01, 0.33, cloud);
    const cover = Math.min(0.97, coverAt(hours, night) * (1 - 0.74 * aurora * clear) + WEATHER_COVER * cloud);
    // Use seconds around midnight for fine motion, even far into a save.
    const midnight = nightOf(day, hours);
    const offset = (hours < 12 ? hours : hours - 24) + 1;
    this.sea.uAurora.value.set(aurora * lerp(0.23, 1, away), offset * SKY_SECONDS_PER_HOUR + ((midnight - 1) % 17) * 43);
    u.uCloudT!.value = cloudThreshold(cover);
    u.uCamY!.value = Math.max(0.5, camera.position.y - WATER_Y);
    this.updateSky(u, s, hours, day, camera.position, weather, useMoon, moonUp);
    this.updateClouds(u, hours, day, camera.position);
    this.sky.position.copy(camera.position);

    // Daylight sun, or a dim bluish moon at night.
    const lightDir = this.keyDir;
    if (useMoon) lightDir.copy(moonDir);
    else if (sunDir.y > KEY_MIN_Y) lightDir.copy(sunDir);
    else lightDir.set(sunDir.x, KEY_MIN_Y, sunDir.z).normalize();
    if (useMoon) this.sun.color.copy(MOON_COLOR);
    else this.sun.color.copy(s.sun).lerp(KEY_GOLD, KEY_GOLD_MIX * goldenHour(hours));
    this.sun.intensity = Math.max(sunI, moonI);
    if (this.canyon) {
      if (useMoon) {
        this.sun.color.setRGB(0.68, 0.82, 1);
        this.sun.intensity = moonI * lerp(CITY_MOON, COUNTRY_MOON, openMoon);
      }
      else {
        // Colour and strength from the air the light crosses: the colour's strongest channel 1, the intensity the irradiance.
        const c = sunLight(sunDir.y, this.sun.color);
        const top = Math.max(c.r, c.g, c.b);
        c.multiplyScalar(1 / top);
        this.sun.intensity = top * sunVis * (1 - CLOUD_SUN_LOSS * cloud) * (1 - 0.5 * rain) * lerp(1, EVENING_SUN, evening(sunDir.y));
      }
    }
    this.keyLight.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    // Under cloud the light is diffuse: softer shadows.
    this.sun.shadow.intensity = 1 - (1 - CLOUD_SHADOW) * cloud;
    this.placeShadow(focus, lightDir, camera.position);

    this.hemi.intensity = hemiLight(s, night, this.hemi.color, this.hemi.groundColor) * (1 + 0.25 * cloud) * (1 - 0.15 * rain - 0.15 * storm) + FLASH_HEMI * flash;
    if (cloud > 0) weatherTint(this.hemi.color, luminance(this.hemi.color), 0.6 * cloud, 1);

    this.fog.color.copy(s.horizon).lerp(NIGHT_HORIZON_GLOW, dark * FOG_GLOW_STRENGTH * (1 - FOG_GLOW_AWAY * away)).lerp(s.top, 0.15 * (1 - night));
    // The dome's own horizon is orange on the sun's side alone (updateSky's uHorizonAway faces it).
    if (this.canyon) this.fog.color.lerp(u.uHorizonAway!.value as THREE.Color, EVENING_AIR * evening(sunDir.y) * (1 - smoothstep(...LAST_LIGHT, night)) * (1 - cloud));
    // Under a deck a low sun's sky has no colour at its foot, and the hills stand darker than the clouds, not paler.
    if (this.canyon && !this.marchedAir) {
      const deck = cloud * (1 - smoothstep(0.12, 0.75, sunDir.y));
      weatherTint(this.fog.color, luminance(this.fog.color), 0.75 * deck, 1 - 0.5 * deck);
    }
    this.lightHaze(s, night);
    this.fog.near = (this.software ? lerp(70, 50, night) : lerp(180, 90, night)) * (1 - (1 - HAZE_NEAR) * haze);
    // Clear daylight in the county needs a longer atmospheric runway so the far fields and ridge
    // settle into blue distance instead of collapsing into a pale strip at the camera's horizon.
    // Night keeps the tighter range that gives the city its lamp-and-neon depth.
    this.fog.far = (this.software ? 220 : lerp(960, 520, night)) * (1 - (1 - HAZE_FAR) * haze);
    // From the aircraft the lens can be 160 m above the water. Open a longer
    // sightline over the fields in clear daylight as it climbs out of the ground haze.
    // Keep the low ceiling in bad weather and the existing height falloff after sunset.
    if (!this.software) {
      const above = smoothstep(45, 145, camera.position.y) * (1 - HAZE_SKY[7]!) * (1 - haze) * (1 - cloud);
      this.fog.near += 96 * above;
      this.fog.far += 420 * above;
      this.fog.color.multiplyScalar(1 - 0.14 * above);
    }
    const envI = envIntensity(night);
    // The baked sky's sun, which sets with the sky's own (sunVisibility).
    const bakedVis = Math.max(0, (sunVis - BAKED_SUN_LEAD) / (1 - BAKED_SUN_LEAD));
    const envSun = this.envSun.copy(s.sun).multiplyScalar(Math.min(1.5, s.sunI / 2) * bakedVis);
    const skyLight = { top: skyLightTop(s.top, night, this.lightTop), horizon: s.horizon };
    if (this.canyon) {
      const day = (1 - night) * (1 - cloud);
      // A closed deck lights the street a cool white, and hides the sun's glow; the night's sky is the city's own light on the air.
      const deck = Math.max(cloud * (1 - night), 0.85 * night);
      const over = night > 0.5 ? NIGHT_AIR_LIGHT : DECK_COLOR;
      envSun.multiplyScalar(1 - cloud);
      skyLight.top.lerp(cA.copy(over).multiplyScalar(luminance(s.top) / luminance(over)), deck);
      skyLight.top.lerp(cA.copy(SKY_ZENITH_LIGHT).multiplyScalar(luminance(s.top) / luminance(SKY_ZENITH_LIGHT)), day);
      skyLight.horizon = this.lightHorizon.copy(s.horizon).lerp(cA.copy(SKY_HORIZON_LIGHT).multiplyScalar(luminance(s.horizon) / luminance(SKY_HORIZON_LIGHT)), lerp(0.75, 1, evening(sunDir.y)) * day)
        .lerp(cA.copy(over).multiplyScalar(luminance(s.horizon) / luminance(over)), deck);
    }
    skyIrradiance(skyLight.top, skyLight.horizon, envSun, sunDir.y, this.envUp, this.envDown);
    this.upNow.copy(this.envUp);
    if (this.hdri && !this.envFill) {
      // The map's up-facing light with the HDRI part brightened or dimmed to the smoothed curve (see iblSmoothing).
      this.hdriMixNow = hdriWeight(hours, cloud);
      this.ratioNow = iblSmoothing(hours);
      this.upNow.multiplyScalar(1 - this.hdriMixNow + this.hdriMixNow * this.ratioNow);
    }
    this.skyReflection.top.value.copy(s.top);
    this.skyReflection.horizon.value.copy(s.horizon);
    if (this.envFill) {
      this.scene.environmentIntensity = envI;
      // A hemisphere light's colour is irradiance; the sky's diffuse light is PI x its average radiance.
      this.envFill.color.copy(this.envUp).multiplyScalar(Math.PI * envI);
      this.envFill.groundColor.copy(this.envDown).multiplyScalar(Math.PI * envI);
      this.skyReflection.intensity.value = envI;
    } else {
      // Re-bake when the sky has visibly changed since the last bake or the sun has fully set or risen
      // (so its reflection is gone, or whole, with the sky's), at most every half real second (a bake
      // costs about a millisecond); and at once after a jump in time or a quarter game hour. NaN
      // (first frame, context restore) forces a bake.
      const diff = Math.abs(hours - this.envHours);
      const jumped = !(Math.min(diff, 24 - diff) <= 0.25);
      const settled = (bakedVis === 0 || bakedVis === 1) && bakedVis !== this.envSunVis;
      const changed = relDiff(s.top, this.bakedTop) > BAKE_REL || relDiff(s.horizon, this.bakedHorizon) > BAKE_REL || relDiff(envSun, this.bakedSun) > BAKE_REL
        || Math.abs(this.hdriMixNow - this.bakedHdriMix) > HDRI_REBAKE;
      const due = time - this.lastBakeTime >= BAKE_INTERVAL || time < this.lastBakeTime;
      if (jumped || ((changed || settled) && due)) {
        this.envHours = hours;
        this.envSunVis = bakedVis;
        this.lastBakeTime = time;
        this.envBakes++;
        this.bakedTop.copy(s.top);
        this.bakedHorizon.copy(s.horizon);
        this.bakedSun.copy(envSun);
        this.bakedUp.copy(this.upNow);
        this.bakedHdriMix = this.hdriMixNow;
        this.bakedRatio = this.ratioNow;
        this.bakedHourForTint = hours;
        this.refreshEnv(skyLight, envSun, sunDir);
      }
      // Between bakes the map holds an older sky: scale its light by how much brighter the sky is now,
      // so the scene brightens and darkens every frame rather than in a step at each bake.
      const k = clamp(luminance(this.upNow) / Math.max(luminance(this.bakedUp), 1e-4), 0.5, 2);
      this.scene.environmentIntensity = envI * k;
    }
    if (this.canyon) this.lightCity(hours, night, cloud, rain, storm, haze, flash, openMoon);
    this.updateSmokeLight(s);
    renderer.toneMappingExposure = s.exposure * (1 + CLOUD_EXPOSURE * cloud);
    if (this.canyon) {
      const e = CITY_EXPOSURE;
      this.skyMat.uniforms.uNoon!.value = 0.7 * smoothstep(0.32, 0.66, sunDir.y) * (1 - cloud);
      // The eye opens in the shade of towers, over about a second as one walks in, and a little more at sundown.
      const c = camera.position;
      // The low sun still lights the fronts over a shaded street, so there the sky alone sets it.
      const high = smoothstep(0.35, 0.7, sunDir.y) * (1 - cloud);
      const open = lerp(e.low * (1 + 0.58 * smoothstep(0.25, 0.02, sunDir.y)), lerp(e.noon, e.deck, cloud), smoothstep(0.25, 0.85, sunDir.y)) * (1 + 0.5 * cloud);
      // (In a room the lamps set it, whatever the hour and the sky.)
      const seen = this.roomEye > 0 ? (this.roomEye * e.noon) / open : eyeGain(this.canyon.openness(c.x, c.y, c.z)) * (high > 0 ? lerp(1, shadeGain(this.canyon.sunlit(c.x, c.z, camera.getWorldDirection(this.eyeDir), sunDir)), high) : 1)
        * lerp(1, afternoonEye(sunDir, camera.getWorldDirection(this.eyeDir)), smoothstep(0.8, 0.95, this.canyon.openness(c.x, c.y, c.z)) * (1 - cloud));
      const dt = time - this.eyeTime;
      this.eyeTime = time;
      this.eyeOpen = dt >= 0 && dt < 1 && this.eyeOpen > 0 ? seen + (this.eyeOpen - seen) * Math.exp(-dt / EYE_SECONDS) : seen;
      renderer.toneMappingExposure = lerp(open * this.eyeOpen, e.night, night);
      // In a lit room after dark the eye closes a little.
      if (this.roomEye > 0) renderer.toneMappingExposure *= lerp(1, 0.8, night);
    }

    // Each ripple sample's offset wraps by whole tiles of its own (see twoLayerRipples).
    this.rippleA.value.set((time * RIPPLE_A_DRIFT[0]) % 1, (time * RIPPLE_A_DRIFT[1]) % 1);
    this.rippleB.value.set((time * RIPPLE_B_DRIFT[0]) % 1, (time * RIPPLE_B_DRIFT[1]) % 1);
    const ox = snapSea(camera.position.x, this.gridSpec.snap);
    const oz = snapSea(camera.position.z, this.gridSpec.snap);
    this.water.position.set(ox, WATER_Y, oz);
    updateSea(this.sea, time, weather.seaState ?? CALM_SEA, ox, oz);
  }

  /** How far the eye opens in the room the camera is in (city/placeView.ts), 0 out of doors. */
  roomEye = 0;

  /** The frame's light for the canyon volume: the sky's strength on open ground sets the baked map's, whatever it was baked from. */
  private lightCity(hours: number, night: number, cloud: number, rain: number, storm: number, haze: number, flash: number, openMoon: number): void {
    const y = this.sunDir.y;
    const day = skyShare(y, 1 - cloud) * smoothstep(-0.2, 0.06, y) * lerp(1, DECK_LIGHT * (1 - 0.2 * rain - 0.12 * storm), cloud);
    const after = smoothstep(-0.55, -0.3, y) * (1 - 0.5 * cloud);
    const open = day + lerp(NIGHT_SKY, COUNTRY_NIGHT_SKY, openMoon) * night * (1 + 0.3 * cloud) + AFTERGLOW_SKY * night * after;
    const up = this.envFill ? this.upNow : this.bakedUp;
    this.scene.environmentIntensity = open / (Math.PI * Math.max(luminance(up), 1e-4));
    // The map is as strong as the light it gives the ground, more than the dome draws at noon; the sea mirrors the dome.
    if (this.scene.environment) {
      const gone = smoothstep(...LAST_LIGHT, night);
      const own = 1 / this.scene.environmentIntensity;
      // (The glow in the clouds only once the red has left the water, or it is pinker than the sky.)
      this.sea.uSkyLift.value = lerp(own, Math.max(own, SEA_NIGHT_LIFT) * (1 + SEA_AFTERGLOW * after * gone ** 3), gone);
    }
    const f = this.frame;
    f.sky.set(up.r, up.g, up.b).multiplyScalar(Math.PI * this.scene.environmentIntensity);
    f.veil.set(cloud, 0, 0);
    // The hemisphere light is the lightning's alone.
    this.hemi.color.setRGB(0.8, 0.88, 1);
    this.hemi.groundColor.setRGB(0.25, 0.27, 0.3);
    this.hemi.intensity = 2.2 * FLASH_HEMI * flash;
    const key = this.tmpSun.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    f.sun.set(key.r, key.g, key.b);
    f.sunY.x = this.keyDir.y;
    f.lamps.set(this.lamps, shopsLit(hours), lerp(-0.55, 1.2, night));
    this.canyon!.update(this.keyDir, night > 0.95, f);
    // Clear noon air shows its haze some way off; the low sun's evening air within the street; rain and fog close in.
    const low = 1 - smoothstep(0.12, 0.75, y);
    const a = this.air;
    a.density = (lerp(0.0005, 0.0013, low) * (1 - 0.5 * night) + 0.0011 * rain + 0.0006 * cloud) * (1 + 2.5 * haze);
    // How far out in the open the eye is: 1 on the water, the beach and the meadows, 0 between walls.
    const out = outdoors(this.eyeOpen);
    const clear = out * (1 - night) * (1 - cloud);
    a.density *= lerp(1, OPEN_HAZE, clear);
    if (!this.marchedAir) this.fog.near = lerp(this.fog.near, lerp(lerp(lerp(FOG_NEAR_HAZY, FOG_NEAR_OPEN, out), FOG_NEAR_SHADED, low * (1 - out)), FOG_NEAR_EVENING, evening(y)), clamp(a.density / HAZY, 0, 1));
    a.dir.copy(this.keyDir);
    a.sun.copy(f.sun).multiplyScalar(lerp(1, OPEN_SUN, clear * Math.max(low, 0.6)));
    const n = 0.03 * night;
    // (Under a low sun the haze takes less of the sky's light than the ground does, or it greys the gold out of the evening.)
    a.glow.copy(f.sky).multiplyScalar(0.115 * lerp(1, 0.5, low * (1 - night) * (1 - cloud))).add(this.tmpGlow.lerpVectors(NIGHT_HAZE, NIGHT_HAZE_OPEN, out).multiplyScalar(n));
  }

  /** The haze by bearing (haze.ts), from the dome's own two horizons this frame; the fog's one colour is their mean. */
  private lightHaze(s: Palette, night: number): void {
    HAZE_SKY.fill(0);
    if (!this.canyon) return;
    const u = this.skyMat.uniforms;
    const dusk = u.uDusk!.value as number;
    const under = sunGone(this.sunDir.y);
    const [west, east] = [u.uHorizonSun!.value as THREE.Color, u.uHorizonAway!.value as THREE.Color];
    // Lit by the sky alone once the sun is down, it is darker than the sky it stands before.
    const sun = this.tmpHaze.copy(DUSK_GOLD).multiplyScalar(luminance(west) / luminance(DUSK_GOLD)).lerp(west, 0.4).lerp(east, 0.2).multiplyScalar(lerp(1, 0.7, under));
    sun.lerp(cA.setScalar(luminance(sun)), 0.35 * under);
    // As the red leaves it the city's own light shows in it, as in the night's fog.
    const own = this.tmpGrad.copy(NIGHT_HORIZON_GLOW).multiplyScalar(FOG_GLOW_STRENGTH * smoothstep(-0.12, -0.3, this.sunDir.y));
    sun.add(own).toArray(HAZE_SKY, 0);
    const away = this.tmpNight.lerpColors(west, east, lerp(0.9, 1, under)).multiplyScalar(lerp(1, 0.8, under));
    away.add(own).toArray(HAZE_SKY, 4);
    this.fog.color.lerp(this.tmpHaze.lerpColors(away, sun, 0.3), dusk);
    this.tmpNight.copy(s.top).lerp(east, 0.12).toArray(HAZE_SKY, 8);
    const low = Math.max(dusk, night);
    HAZE_SKY[3] = dusk;
    HAZE_SKY[7] = low;
    HAZE_SKY[11] = low / HAZE_HEIGHT;
    const flat = Math.max(Math.hypot(this.sunDir.x, this.sunDir.z), 1e-6);
    HAZE_SKY[12] = this.sunDir.x / flat;
    HAZE_SKY[13] = this.sunDir.z / flat;
    HAZE_SKY[14] = LIGHT_THROUGH * night;
    HAZE_SKY[15] = this.software ? 0 : 1;
  }

  /** How far off the ground is lost in the haze (m): the fog's far end, further from high up, where the haze is thin. */
  get fogReach(): number {
    const y = Math.max(this.skyMat.uniforms.uCamY!.value as number, 0);
    return Math.min(Math.max(this.fog.far, FOG_REACH), this.fog.far / hazeThin(y, -y, HAZE_SKY[11]!));
  }

  /** Centres the sun's shadow map on the focus, snapped to whole texels (the live map size's: 1024 on Medium) as seen from `eye` (snapToTexels). */
  private placeShadow(focus: THREE.Vector3, L: THREE.Vector3, eye: THREE.Vector3): void {
    const shadow = this.sun.shadow;
    const sc = shadow.camera;
    const target = snapToTexels(focus, L, (sc.right - sc.left) / Math.max(1, shadow.mapSize.x), eye, this.sun.target.position);
    this.sun.position.copy(target).addScaledVector(L, SHADOW_REACH);
    this.sun.target.updateMatrixWorld();
  }

  /** smokeLight from the lights just set: puffLight relative to noon, never darker than SMOKE_FLOOR. */
  private updateSmokeLight(s: { top: THREE.Color; horizon: THREE.Color }): void {
    if (this.canyon) {
      // A puff sees the whole sky and half the sun; relative to noon, as below.
      const n = this.frame;
      const noon = 0.7 * skyShare(0.93) + PUFF_KEY * SUN_NOON;
      this.smokeLight.setRGB((0.7 * n.sky.x + PUFF_KEY * n.sun.x) / noon, (0.7 * n.sky.y + PUFF_KEY * n.sun.y) / noon, (0.7 * n.sky.z + PUFF_KEY * n.sun.z) / noon);
      const lum = luminance(this.smokeLight);
      if (lum < CITY_SMOKE_FLOOR) this.smokeLight.multiplyScalar(CITY_SMOKE_FLOOR / Math.max(lum, 1e-6));
      return;
    }
    const c = puffLight(this.hemi.color, this.hemi.groundColor, this.hemi.intensity, this.sun.color, this.sun.intensity, this.scene.environmentIntensity, s.top, s.horizon, this.smokeLight);
    const noon = noonPuffLight();
    c.setRGB(c.r / noon.r, c.g / noon.g, c.b / noon.b);
    const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    if (lum < SMOKE_FLOOR) c.multiplyScalar(SMOKE_FLOOR / Math.max(lum, 1e-6));
  }

  /**
   * The dome's clouds, dusk, discs and stars for this frame: everything here is a function of the game's clock (`day`,
   * `hours`), the weather and the camera's place, so every client sharing the clock and the weather draws the same sky.
   */
  private updateSky(u: Record<string, THREE.IUniform>, s: Palette, hours: number, day: number, cam: THREE.Vector3, weather: Readonly<EnvWeather>, useMoon: boolean, moonUp: number): void {
    const cloud = clamp(weather.cloud, 0, 1);
    const rain = clamp(weather.rain, 0, 1);
    const storm = clamp(weather.storm, 0, 1);
    const night = this.night;
    const sunY = this.sunDir.y;
    const T = skyHours(day, hours);
    const secs = T * SKY_SECONDS_PER_HOUR;
    const dawn = ((hours % 24) + 24) % 24 < 12;

    // The dome's own layers; the cumulus drift the same way (updateClouds).
    const wind = (u.uWindDir!.value as THREE.Vector2).set(Math.sin(CLOUD_HEADING), Math.cos(CLOUD_HEADING));
    const high = (u.uHighDir!.value as THREE.Vector2).set(Math.sin(CLOUD_HEADING - CIRRUS_VEER), Math.cos(CLOUD_HEADING - CIRRUS_VEER));
    const x = cam.x;
    const z = cam.z;
    layerOffset(x, z, wind, CLOUD_DRIFT.base * secs, 0, CLOUD_TILE.base, CLOUD_TILE.base, u.uOffBase!.value as THREE.Vector2);
    layerOffset(x, z, wind, CLOUD_DRIFT.base * secs, 0, CLOUD_TILE.detail, CLOUD_TILE.detail, u.uOffDetail!.value as THREE.Vector2);
    layerOffset(x, z, high, CLOUD_DRIFT.fibre * secs, 0, CLOUD_TILE.fibre * FIBRE_STRETCH, CLOUD_TILE.fibre, u.uOffFibre!.value as THREE.Vector2);
    layerOffset(x, z, high, CLOUD_DRIFT.fibre * secs, 0, CLOUD_TILE.patch, CLOUD_TILE.patch, u.uOffPatch!.value as THREE.Vector2);
    layerOffset(x, z, wind, CLOUD_DRIFT.scud * secs, 0, CLOUD_TILE.scud, CLOUD_TILE.scud, u.uOffScud!.value as THREE.Vector2);
    u.uShaftOff!.value = (secs * 0.002) % 16;
    u.uTwinkle!.value = secs % 3600;
    starRotation(T, u.uStarRot!.value as THREE.Matrix3);

    // The slab, by weather.
    const deck = cloudDeck(cloud, rain, storm, this.deck);
    u.uCloudBase!.value = deck.base;
    u.uCloudHold!.value = cloudHold(deck);
    // Cirrus comes and goes over a day or so, and hides above any deck.
    const cirrus = clamp(0.45 + 0.35 * Math.sin((T / 29) * Math.PI * 2) + 0.2 * Math.sin((T / 11.3) * Math.PI * 2), 0.1, 1);
    // The cirrus and the scud never show together (the cirrus is gone before a deck closes), so a pixel reads one or the other.
    u.uHighAmt!.value = cirrus * (1 - smoothstep(0.3, 0.85, cloud));
    u.uScud!.value = Math.max(rain, storm) * smoothstep(0.85, 1, cloud);
    u.uRainShaft!.value = rain;

    // The clouds' light. The cumulus see the sun until it is some 2.5 degrees under the horizon, the cirrus until 4.
    const dayK = clamp(s.sunI / 3.3, 0, 1);
    const darken = 1 - stormDarkOf(rain, storm);
    const cuSun = smoothstep(-0.045, 0.01, sunY) * lerp(0.75, 1.05, smoothstep(0, 0.4, sunY)) * (1 - 0.78 * cloud) * darken;
    const lit = moonLit(moonPhaseAngle(T));
    const cloudSun = u.uCloudSun!.value as THREE.Color;
    if (useMoon) cloudSun.copy(MOON_ON_CLOUD).multiplyScalar(moonUp * night * (0.25 + 0.75 * lit) * (1 - 0.7 * cloud));
    else cloudSun.copy(s.sun).multiplyScalar(cuSun);
    // Once it is down the clouds it still reaches take its red, pinker at dawn.
    if (!useMoon) {
      cloudSun.lerp(this.tmpNight.copy(dawn ? DAWN_ROSE : AFTERGLOW).multiplyScalar(cuSun), 0.55 * smoothstep(0.05, -0.03, sunY));
    }
    // The evening's clouds are brass where the low sun catches them, not pink.
    if (!useMoon) cloudSun.lerp(this.tmpNight.copy(CLOUD_GOLD).multiplyScalar(luminance(cloudSun) / luminance(CLOUD_GOLD)), 0.9 * evening(sunY) * (1 - sunGone(sunY)));
    // Sunlight through a closing sky is white: left warm, the walls of the last gaps look like sandstone.
    cloudSun.lerp(this.tmpNight.setScalar(luminance(cloudSun)), 0.8 * cloud);
    const highSun = u.uHighSun!.value as THREE.Color;
    highSun.copy(s.sun).lerp(AFTERGLOW, smoothstep(0.0, -0.05, sunY)).multiplyScalar(0.9 * smoothstep(-0.075, 0.0, sunY));
    if (useMoon) highSun.copy(cloudSun);
    // From above the sky's light; from below the ground's by day and the night's blue.
    const amb = u.uCloudAmb!.value as THREE.Color;
    amb.copy(s.top).lerp(s.horizon, lerp(0.45, 0.2, evening(sunY)) * (1 - 0.8 * sunGone(sunY))).multiplyScalar(0.85).addScalar(0.1 * dayK * (1 - 0.4 * cloud)).multiplyScalar(darken * (1 + 0.25 * storm));
    // ...and grey under a low sun: the sky's own blue with the gold on it made every cloud mauve.
    amb.lerp(this.tmpNight.setRGB(0.76, 1.06, 1.07).multiplyScalar(luminance(amb)), 0.8 * evening(sunY) * (1 - night));
    const bounce = u.uCloudBounce!.value as THREE.Color;
    bounce.copy(GROUND_BOUNCE).multiplyScalar((0.06 + 0.32 * dayK) * darken * (1 - 0.7 * cloud)).add(this.tmpNight.copy(NIGHT_UNDERSIDE).multiplyScalar(night));
    // Rain clouds at night keep a moonlit blue: lit by nothing but the city they turned muddy after the tone curve.
    amb.add(this.tmpNight.copy(NIGHT_DECK).multiplyScalar(night * cloud));
    // The city's sodium light on the undersides, stronger off a full deck.
    (u.uCityUnder!.value as THREE.Color).copy(CITY_UNDERSIDE).multiplyScalar(cityGlow(hours) * (0.5 + 0.6 * cloud));
    (u.uCityRel!.value as THREE.Vector2).set(this.cityCentre.x - x, this.cityCentre.y - z);
    u.uCityReach!.value = this.cityReach;

    // Dusk and dawn: the horizon warm towards the sun, cool away; the earth's shadow and the pink band above it after sunset.
    u.uDusk!.value = smoothstep(0.42, 0.14, sunY) * smoothstep(-0.55, -0.33, sunY) * (1 - 0.8 * cloud);
    const awayCol = u.uHorizonAway!.value as THREE.Color;
    awayCol.copy(s.horizon).lerp(s.top, 0.55);
    const al = luminance(awayCol);
    awayCol.lerp(this.tmpNight.copy(dawn ? DAWN_AWAY : DUSK_AWAY).multiplyScalar(al / luminance(dawn ? DAWN_AWAY : DUSK_AWAY)), dawn ? 0.6 : 0.85);
    (u.uDuskGlow!.value as THREE.Color).copy(s.sun).lerp(DUSK_GOLD, 0.7 * smoothstep(0.2, 0, sunY));
    // Once the sun is down the side away from it turns blue, and the red of its own side pales.
    const under = sunGone(sunY);
    awayCol.lerp(this.tmpNight.copy(NIGHTFALL).multiplyScalar((0.7 * luminance(awayCol)) / luminance(NIGHTFALL)), 0.75 * under);
    const sunSide = (u.uHorizonSun!.value as THREE.Color).copy(s.horizon);
    sunSide.lerp(this.tmpNight.setScalar(luminance(sunSide)), 0.3 * under).multiplyScalar(lerp(1, 0.75, under));
    (u.uCloudWarm!.value as THREE.Color).copy(sunSide).multiplyScalar(0.3 * under * smoothstep(-0.36, -0.12, sunY) * (1 - cloud));
    if (dawn) sunSide.lerp(this.tmpNight.copy(DAWN_ROSE).multiplyScalar(luminance(s.horizon) / luminance(DAWN_ROSE)), 0.3);
    u.uEarthShadow!.value = smoothstep(0.015, -0.025, sunY) * smoothstep(-0.2, -0.1, sunY) * (1 - cloud);
    u.uEarthShadowH!.value = clamp(-sunY * 0.9, 0, 0.2) + 0.005;
    (u.uEarthShadowCol!.value as THREE.Color).copy(s.top).multiplyScalar(0.85);
    (u.uBeltCol!.value as THREE.Color).copy(dawn ? DAWN_ROSE : AFTERGLOW).multiplyScalar(0.18 * luminance(s.horizon));
    (u.uNightFloor!.value as THREE.Color).copy(NIGHT_FLOOR).multiplyScalar(night * (1 - 0.4 * cloud));

    // The discs.
    const vis = sunVisibility(sunY);
    (u.uSunDisc!.value as THREE.Color).copy(s.sun).multiplyScalar(sunDiscPeak(sunY) * vis * (1 - cloud));
    const low = sunLow(sunY);
    u.uSunLow!.value = low;
    u.uSunSize!.value = lerp(SUN_DISC.radius, SUN_DISC.lowRadius, low);
    u.uMoonPhase!.value = moonPhaseAngle(T);
    u.uHalo!.value = MOON_RING * smoothstep(0.05, 0.3, cloud + 0.25 * cirrus);
  }

  /** The clouds' maps for this frame: one more tile of the next, drawn from the sky as it is now, and the two shown put in their place. */
  private updateClouds(u: Record<string, THREE.IUniform>, hours: number, day: number, cam: THREE.Vector3): void {
    if (!this.clouds) return;
    const c = this.cloudScene;
    const T = skyHours(day, hours);
    const secs = T * SKY_SECONDS_PER_HOUR;
    const wind = c.frame.copy(u.uWindDir!.value as THREE.Vector2);
    c.hours = T;
    c.camX = cam.x;
    c.camZ = cam.z;
    c.camY = u.uCamY!.value as number;
    c.driftX = CLOUD_DRIFT.base * secs * wind.x;
    c.driftZ = CLOUD_DRIFT.base * secs * wind.y;
    c.offBase.copy(u.uOffBase!.value as THREE.Vector2);
    const turned = this.tmpWind.set(Math.sin(CLOUD_HEADING - SWAY_TURN), Math.cos(CLOUD_HEADING - SWAY_TURN));
    layerOffset(cam.x, cam.z, turned, CLOUD_DRIFT.base * secs * Math.cos(SWAY_TURN), -CLOUD_DRIFT.base * secs * Math.sin(SWAY_TURN), CLOUD_TILE.sway, CLOUD_TILE.sway, c.offSway);
    this.billowOffset(cam, wind, secs, BILLOW_TILE.heads, c.offHeads);
    this.billowOffset(cam, wind, secs, BILLOW_TILE.crumble, c.offCrumble);
    c.threshold = u.uCloudT!.value as number;
    c.base = this.deck.base;
    c.thick = this.deck.thick;
    c.flat = this.deck.flat;
    // A low sun lights the clouds from beneath: from their height it stands over the edge of a round earth, some five
    // degrees lower against them than against the street.
    const L = c.light.copy(u.uLightDir!.value as THREE.Vector3);
    L.y -= 0.09 * smoothstep(0.3, 0, L.y);
    L.normalize();
    this.clouds.update(c);
  }

  /** The billows' offset in tiles: they drift a little slower than the plan of the clouds and rise through them. */
  private billowOffset(cam: THREE.Vector3, wind: THREE.Vector2, secs: number, tile: number, out: THREE.Vector3): void {
    const o = layerOffset(cam.x, cam.z, wind, CLOUD_DRIFT.billow * secs, 0, tile, tile, this.tmpOff);
    out.set(o.x, -(((CLOUD_DRIFT.rise * secs) / tile) % 1), o.y);
  }

  private readonly tmpWind = new THREE.Vector2();
  private readonly tmpLook = new THREE.Vector3();
  private readonly tmpOff = new THREE.Vector2();

  dispose(): void {
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.skyNoise.dispose();
    this.clouds?.dispose();
    this.seaPlane.dispose();
    for (const geo of Object.values(this.seaGridGeos)) geo.dispose();
    this.sea.uCountyDepth.value?.dispose();
    this.cubeTarget?.dispose();
    this.envTarget?.dispose();
    this.pmrem?.dispose();
    this.hdri?.texture.dispose();
    this.noHdri.dispose();
    this.envMat.dispose();
    this.canyon?.dispose();
  }

  /**
   * After a WebGL context restore the baked map is gone with the old context: drop it (disposing it
   * would delete objects of that context) and re-bake on the next update.
   */
  contextRestored(): void {
    this.envTarget = null;
    this.canyon?.invalidate();
    this.envHours = Number.NaN;
    this.envSunVis = Number.NaN;
  }
}
