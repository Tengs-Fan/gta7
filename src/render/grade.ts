// Time-of-day colour grade applied by FinishPass in linear HDR, before three's ACES tone mapping.
// Pure and three-free. Keys are spaced so no parameter moves more than 1e-3 per game minute.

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
   * shadows read as surfaces at night instead of the ACES toe's black. 0 by day.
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
 * Night black level (Grade.lift) at full night: black comes out at sRGB 9 to 12. The night is made readable by what lights
 * it (the lamps, the hemisphere's fill, which keeps each surface's colour), not by this grey floor: at 0.025 black was
 * 24, 25, 28, and over the county and in a storm the whole frame was one grey veil with the player lost in it.
 */
export const NIGHT_LIFT = 0.012;

// Night keeps cool shadow structure while letting sodium lamps and taillights stay warm.
const NIGHT = { sat: 0.92, contrast: 1.06, tint: [0.95, 0.99, 1.06], vignette: 0.26, splitTone: 0.12, lift: NIGHT_LIFT } as const;
// The day is graded like a postcard of the coast it is set on: fuller colour, a firmer curve, sunlit faces a little
// warm against shadows a little cool. Ungraded (it was all but neutral) the city read as a model of itself.
const DAY = { sat: 1.12, contrast: 1.07, tint: [1.029, 1.01, 0.98], vignette: 0.1, splitTone: 0.12, lift: 0 } as const;

// The golden hour leans yellow (green kept up against red and blue) rather than towards magenta, and saturates less:
// the low sun's red sky already colours the scene. The 19:00 key (its other values on the 18.4-19.3 line) holds the
// green lean at the sunset itself, where wet streets mirror the red sky, within the grade's per-minute rate limit.
const KEYS: readonly Key[] = [
  { h: 0, ...NIGHT },
  { h: 3.5, ...NIGHT },
  { h: 6, sat: 1.04, contrast: 1.03, tint: [1.03, 1.01, 0.95], vignette: 0.18, splitTone: 0.051, lift: 0.002 },
  { h: 9, ...DAY },
  { h: 16, ...DAY },
  { h: 18.4, sat: 0.992, contrast: 1.04, tint: [0.97, 1.08, 0.91], vignette: 0.15, splitTone: 0.034, lift: 0.0015 },
  { h: 19, sat: 0.94 + 0.052 / 3, contrast: 1.05 - 0.01 / 3, tint: [0.945, 1.105, 0.935], vignette: 0.19 - 0.04 / 3, splitTone: 0.051 - 0.017 / 3, lift: 0.002 },
  { h: 19.3, sat: 0.94, contrast: 1.05, tint: [0.955, 1.09, 0.95], vignette: 0.19, splitTone: 0.051, lift: 0.003 },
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
