// Time-of-day colour grade applied by FinishPass in linear HDR, before three's AgX tone mapping.
// Pure and three-free. Keys are spaced so no parameter moves more than 1e-3 per game minute.

import * as THREE from 'three';

export interface GradeWeather {
  cloud: number;
  rain: number;
  storm: number;
}

export interface Grade {
  /** White balance; FinishPass normalises it to unit luminance, so it shifts hue, not brightness. */
  tint: [number, number, number];
  sat: number;
  /** Exponent of a log-space contrast curve around mid grey (0.18). */
  contrast: number;
  /** Corner darkening, 0..1. */
  vignette: number;
  /** Cool shadows / warm highlights, as a mix amount. */
  splitTone: number;
  /**
   * Night black level: scene-linear light added before tone mapping (in a cool moonlit grey), so dark asphalt and
   * shadows read as surfaces at night instead of the tone curve's black. 0 by day.
   */
  lift: number;
}

export const CLEAR_WEATHER: Readonly<GradeWeather> = { cloud: 0, rain: 0, storm: 0 };

interface Key {
  h: number;
  sat: number;
  contrast: number;
  tint: readonly [number, number, number];
  vignette: number;
  splitTone: number;
  lift: number;
}

/**
 * AgX's look: the saturation put back after its curve (three leaves the step empty). The curve fades whatever is bright and
 * pure, so a traffic light came out salmon; given back here rather than before the curve, lamps keep their hue and a sunlit
 * wall keeps the colour it had.
 */
export const AGX_LOOK = 1.4;
const LOOK_LINE = 'color = agxDefaultContrastApprox( color );';

/** Patches the look into three's AgX, once, before any program is compiled. Throws if three's chunk changed. */
export function installAgxLook(): void {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
  const pars = chunks.tonemapping_pars_fragment!;
  if (pars.includes('gta7Look')) return;
  if (!pars.includes(LOOK_LINE)) throw new Error("grade: three's AgX no longer has its contrast step");
  chunks.tonemapping_pars_fragment = pars.replace(LOOK_LINE, `${LOOK_LINE}\n\tfloat gta7Look = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );\n\tcolor = max( vec3( gta7Look ) + ${AGX_LOOK.toFixed(2)} * ( color - gta7Look ), 0.0 );`);
}

/**
 * Night black level (Grade.lift) at full night: a trace. The night is made readable by what lights it (the lamps, the shop
 * fronts, the city's sky), not by a grey floor: at 0.025 the county and a storm were one grey veil with the player lost in it.
 */
export const NIGHT_LIFT = 0.002;

// Night keeps cool shadow structure while letting sodium lamps and taillights stay warm.
const NIGHT = { sat: 0.85, contrast: 1.22, tint: [0.97, 1, 1.03], vignette: 0.2, splitTone: 0.04, lift: NIGHT_LIFT } as const;
// AgX comes out flat and a little grey: the grade puts back a firm curve before it and AGX_LOOK the colour after it, which is
// why the saturations here are under 1. Warm sun against cool shade is the
// light's own (Environment.lightCity), not the grade's.
const DAY = { sat: 0.94, contrast: 1.3, tint: [1.01, 1, 0.99], vignette: 0.1, splitTone: 0.03, lift: 0 } as const;

// The golden hour leans a trace to yellow rather than magenta: the low sun's red already colours the scene.
/** Under the high sun: AgX pales what it lights, and the colour is put back. */
const NOON = { ...DAY, sat: 1, tint: [1, 1, 1] } as const;
const KEYS: readonly Key[] = [
  { h: 0, ...NIGHT },
  { h: 3.5, ...NIGHT },
  { h: 6, sat: 0.89, contrast: 1.25, tint: [1.015, 1.005, 0.975], vignette: 0.15, splitTone: 0.035, lift: 0.001 },
  { h: 9, ...DAY },
  { h: 10.5, ...NOON },
  { h: 14.5, ...NOON },
  { h: 16, ...DAY },
  { h: 18.4, sat: 0.925, contrast: 1.28, tint: [1.012, 1.004, 0.982], vignette: 0.13, splitTone: 0.03, lift: 0.0005 },
  { h: 19.3, sat: 0.89, contrast: 1.25, tint: [1.008, 1.008, 0.98], vignette: 0.16, splitTone: 0.035, lift: 0.001 },
  { h: 21.2, ...NIGHT },
  { h: 24, ...NIGHT },
];

const OVERCAST = [0.97, 1, 1.03] as const;

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The grade at a time of day (hours, any range) and weather (clear by default). Writes into `out` when given. */
export function gradeAt(hours: number, weather: Readonly<GradeWeather> = CLEAR_WEATHER, out?: Grade): Grade {
  const h = ((hours % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1]!.h <= h) i++;
  const a = KEYS[i]!;
  const b = KEYS[i + 1]!;
  const t = clamp01((h - a.h) / (b.h - a.h));
  const cloud = clamp01(weather.cloud);
  const rain = clamp01(weather.rain);
  const storm = clamp01(weather.storm);
  const g = out ?? { tint: [1, 1, 1], sat: 1, contrast: 1, vignette: 0, splitTone: 0, lift: 0 };
  const toward = 0.6 * cloud;
  for (let c = 0; c < 3; c++) g.tint[c] = lerp(lerp(a.tint[c]!, b.tint[c]!, t), OVERCAST[c]!, toward);
  g.sat = lerp(a.sat, b.sat, t) * (1 - 0.15 * cloud) * (1 - 0.05 * storm);
  g.contrast = lerp(a.contrast, b.contrast, t) * (1 - 0.05 * cloud);
  g.vignette = lerp(a.vignette, b.vignette, t) + 0.05 * rain + 0.03 * storm;
  g.splitTone = lerp(a.splitTone, b.splitTone, t);
  // A cloud deck lit by the city is already brighter than a clear night sky: a little less lift under it.
  g.lift = lerp(a.lift, b.lift, t) * (1 - 0.1 * cloud);
  return g;
}
