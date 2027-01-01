// Graphics quality tiers: one fixed table of what each tier costs, and the Auto pick made
// once at boot from the GPU (no runtime governor, so frame-time measurements stay deterministic).
// Pure apart from probeGpu(), and free of three.js so the sim side and tests can import it.

export type QualityTier = 'low' | 'medium' | 'high';
/** What the player picks in SETTINGS; 'auto' is resolved once at boot with pickTier(). */
export type QualitySetting = 'auto' | QualityTier;

export const QUALITY_TIERS: readonly QualityTier[] = ['low', 'medium', 'high'];

export interface TierSpec {
  /** Highest devicePixelRatio rendered at. */
  dprCap: number;
  /** Fraction of that pixel ratio actually rendered (the browser scales the canvas up). */
  renderScale: number;
  /** 4× MSAA on the HDR scene target or the LDR canvas, chosen when the renderer is created. */
  msaa: boolean;
  /** Scene MSAA or FXAA in FinishPass (hardware HDR renderers only). */
  aa: 'msaa' | 'fxaa' | 'none';
  /** Time-of-day colour grade and vignette in FinishPass. */
  grade: boolean;
  shadows: boolean;
  shadowSize: number;
  bloom: boolean;
  /** 'all': every dynamic point light (siren, muzzle flash, explosion); 'few': they share FEW_POINT_LIGHTS; 'none': none. */
  pointLights: 'all' | 'few' | 'none';
  /** The player's headlight spot. */
  headlight: boolean;
  /** Rain streaks drawn at full rain (a software rasteriser draws SOFTWARE_RAIN_DROPS instead). */
  rainDrops: number;
  /** Wet ground: 'full' puddles, ripples and dry cover under roofs; 'simple' darkening and gloss only. */
  wetGround: 'full' | 'simple';
  /** Spray thrown up behind fast cars on a wet road. */
  tyreSpray: boolean;
  /** The sea as a displaced wave grid around the camera (else a flat plane with the waves in its shading only). */
  waterGrid: boolean;
  /** The grid's rings (waves.ts SEA_GRIDS): High's fine cells far out into the fog, or Medium's coarse ones, which an integrated GPU can shade. */
  waterRings: 'fine' | 'coarse';
  /** AzurLink's light pool on the canal under the train after dark (render/monorail.ts; its lit windows and underglow are on every tier). */
  railGlow: boolean;
  /** Ambient (traffic and parked) cars farther than this from the camera are not drawn. */
  vehicleDistance: number;
  /** Cars parked along the kerbs are drawn this far (m), past where the sim keeps them (kerbCars.ts). */
  kerbCars: number;
  /**
   * The share of the sim's traffic and of its crowd this tier runs (TrafficSystem.density, PedSystem.density). Medium
   * and Low took 90% and 75% of both until round 8 filled the lone player's streets; of those fuller streets they take
   * less, more of the cars than of the people, which leaves them a little busier than they were at about a frame a
   * second less on an integrated GPU (docs/graphics.md).
   */
  trafficDensity: number;
  pedDensity: number;
}

/** The lighting and sky features and what each tier draws of them (docs/graphics.md has the same table). */
export type LightingFeature = 'hdriIbl' | 'lampHalos' | 'tintedReflections' | 'cityGlow' | 'nightBlackLevel' | 'cityLight' | 'streetHaze' | 'sunsetGrade' | 'garageDarkening' | 'contactShadows';
export type LightingTier = QualityTier | 'software';

export const LIGHTING_TIERS: Readonly<Record<LightingFeature, Readonly<Record<LightingTier, string>>>> = {
  hdriIbl: { high: 'sky HDRI blended into the baked environment map', medium: 'sky HDRI blended into the baked environment map', low: 'sky HDRI blended into the baked environment map', software: 'none: analytic hemisphere fill (no environment map)' },
  lampHalos: { high: 'lamp halo + haze, stronger in rain', medium: 'lamp halo + haze, stronger in rain', low: 'lamp halo + haze, stronger in rain', software: 'lamp halo + haze, stronger in rain' },
  tintedReflections: { high: 'wet-road streaks in each light\'s colour (lamps, signals, car lamps)', medium: 'wet-road streaks in each light\'s colour (lamps, signals, car lamps)', low: 'wet-road streaks in each light\'s colour (lamps, signals, car lamps)', software: 'wet-road streaks in each light\'s colour (lamps, signals, car lamps)' },
  cityGlow: { high: 'warm glow on the night sky over the horizon', medium: 'warm glow on the night sky over the horizon', low: 'warm glow on the night sky over the horizon', software: 'warm glow on the night sky over the horizon' },
  nightBlackLevel: { high: 'trace of black-level lift; lamp and shop light', medium: 'trace of black-level lift; lamp and shop light', low: 'trace of black-level lift; lamp and shop light', software: 'night city fill only (no FinishPass)' },
  cityLight: { high: 'baked sky, bounce and lamp volume, updated a layer a frame', medium: 'the same volume baked coarser, in strips, read in one texel', low: 'the same volume baked coarser, read in one texel, with its shade for the sun', software: 'none: hemisphere fill' },
  streetHaze: { high: 'ray-marched air with the buildings\' shade in it', medium: 'fog that starts nearer under a low sun', low: 'fog that starts nearer under a low sun', software: 'fog' },
  sunsetGrade: { high: 'golden key light + yellow-leaning grade', medium: 'golden key light + yellow-leaning grade', low: 'golden key light + yellow-leaning grade', software: 'golden key light only (no FinishPass)' },
  garageDarkening: { high: 'sky and sun light cut under garage roofs', medium: 'sky and sun light cut under garage roofs', low: 'sky and sun light cut under garage roofs', software: 'none (vertex-lit stand-ins)' },
  contactShadows: { high: 'GTAO + wall-foot occlusion + foot contact shadows', medium: 'wall-foot occlusion + foot contact shadows', low: 'wall-foot occlusion + foot contact shadows', software: 'foot contact shadows' },
};

/**
 * Les Collines County (render/country) is drawn in cells of this many metres, on every tier alike: each is hidden once the
 * camera is COUNTRY_FOG_MARGIN m past the fog's far end from it (the fog's own distance already shrinks by night, in
 * haze and on the software tier).
 */
export const COUNTRY_CELL = 256;
export const COUNTRY_FOG_MARGIN = 60;
/**
 * Its ground is drawn twice per cell (render/country/ground.ts), on every tier alike: a cell whose nearest edge is within
 * this many metres of the camera shows its near mesh (2 m on the rises' slopes), farther ones their far mesh (16 m). On
 * the hardware tiers a cell under a rise keeps its far mesh past the fog's cull, for Coyote Ridge's outline in the haze.
 */
export const COUNTRY_NEAR = 450;

/**
 * Les Collines County's crops near the camera (render/country/fields.ts): within `ring` m of it the corn and sunflowers are
 * drawn plant by plant from pools of these sizes (a corn instance is a 2 m row of ten stalks), the wheat within
 * `wheatRing`; past them, the fields' canopies at the crops' height and their walls. Each pool holds every plant of its
 * crop within its ring of any point of the 8 m cell the camera is in (fields.ts poolRadius), wherever that is: on High
 * at most 2823 corn rows, 7436 wheat tufts and 5118 sunflowers, on Medium 1348, 2689 and 2777, on Low 743, 1337 and
 * 1447. Medium's and Low's rings are thin, the canopies carrying the crop from 24 and 16 m (the wheat from 18 and 11 m);
 * the software tier draws the canopies alone.
 */
export interface CropRing {
  ring: number;
  wheatRing: number;
  corn: number;
  wheat: number;
  sunflower: number;
}

export const CROP_RING: Readonly<Record<QualityTier | 'software', Readonly<CropRing>>> = {
  high: { ring: 38, wheatRing: 34, corn: 4096, wheat: 8192, sunflower: 6144 },
  medium: { ring: 24, wheatRing: 18, corn: 1536, wheat: 3072, sunflower: 3072 },
  low: { ring: 16, wheatRing: 11, corn: 1024, wheat: 1536, sunflower: 1536 },
  software: { ring: 0, wheatRing: 0, corn: 0, wheat: 0, sunflower: 0 },
};

/**
 * Pinewood's wildflowers and tussocks (render/country/woods.ts): about 50,000 alpha-tested cards, which cost most with the
 * camera inside a patch, so they are drawn within this many metres of it and not out to the fog. The wildflower patches
 * and the big patches of tall grass reach `patch`, the many small tussocks the shorter `tussock`; none on the software tier.
 */
export interface FlowerRing {
  patch: number;
  tussock: number;
}

export const FLOWER_RING: Readonly<Record<QualityTier | 'software', Readonly<FlowerRing>>> = {
  high: { patch: 600, tussock: 380 },
  medium: { patch: 260, tussock: 160 },
  low: { patch: 160, tussock: 100 },
  software: { patch: 0, tussock: 0 },
};

/** Dynamic point lights shared by the siren, muzzle flash and explosion flash on 'few'. */
export const FEW_POINT_LIGHTS = 2;

/** High is the original look; Medium and Low trade it away step by step for integrated GPUs and HiDPI laptops. */
export const QUALITY: Readonly<Record<QualityTier, Readonly<TierSpec>>> = {
  high: { dprCap: 1.5, renderScale: 1, msaa: true, aa: 'msaa', grade: true, shadows: true, shadowSize: 2048, bloom: true, pointLights: 'all', headlight: true, rainDrops: 6000, wetGround: 'full', tyreSpray: true, waterGrid: true, waterRings: 'fine', railGlow: true, vehicleDistance: Infinity, kerbCars: 420, trafficDensity: 1, pedDensity: 1 },
  medium: { dprCap: 1, renderScale: 0.85, msaa: true, aa: 'msaa', grade: true, shadows: true, shadowSize: 1024, bloom: true, pointLights: 'few', headlight: true, rainDrops: 3500, wetGround: 'full', tyreSpray: true, waterGrid: true, waterRings: 'coarse', railGlow: true, vehicleDistance: Infinity, kerbCars: 300, trafficDensity: 0.8, pedDensity: 0.7 },
  // Tone mapping and the output colour space are untouched, so Low keeps the same colours.
  // Low keeps the feature cuts, but retains enough source pixels for a clean 720p image.
  low: { dprCap: 1, renderScale: 0.75, msaa: false, aa: 'fxaa', grade: true, shadows: false, shadowSize: 1024, bloom: false, pointLights: 'none', headlight: false, rainDrops: 1500, wetGround: 'simple', tyreSpray: false, waterGrid: false, waterRings: 'coarse', railGlow: false, vehicleDistance: 150, kerbCars: 150, trafficDensity: 0.65, pedDensity: 0.55 },
};

/**
 * Most pixels High draws (its drawing buffer). A Retina laptop at High's dprCap of 1.5 would draw 2880 x 1620 = 4.7 MP
 * for a 1920 x 1080 window and be held back by the GPU; at a 1080p dpr-1 window (2.1 MP) the budget changes nothing.
 */
// Keep a 1440p display at a 1:1 scale. A slightly smaller cap forced
// resampling across the whole image, even with resolution scale at 100%.
export const HIGH_PIXEL_BUDGET = 2560 * 1440;

/**
 * The renderer's pixel ratio at a tier on a display with this devicePixelRatio. Given the canvas size in CSS pixels,
 * High also keeps its drawing buffer within HIGH_PIXEL_BUDGET.
 */
export function pixelRatioFor(tier: QualityTier, devicePixelRatio: number, cssWidth?: number, cssHeight?: number): number {
  const t = QUALITY[tier];
  const r = Math.min(devicePixelRatio, t.dprCap) * t.renderScale;
  if (tier !== 'high' || !cssWidth || !cssHeight || !(cssWidth > 0) || !(cssHeight > 0)) return r;
  return Math.min(r, Math.sqrt(HIGH_PIXEL_BUDGET / (cssWidth * cssHeight)));
}

/**
 * Software rasterisers have a separate pixel budget. UI text stays at native CSS resolution;
 * Low favours responsive driving, while Medium/High let the player spend more on world detail.
 * Bound the drawing buffer as well as its scale so maximising the window does not multiply cost.
 */
export function softwarePixelRatioFor(tier: QualityTier, width: number, height: number, devicePixelRatio = 1): number {
  const scale = tier === 'high' ? 0.67 : tier === 'medium' ? 0.5 : 0.45;
  const pixels = tier === 'high' ? 350_000 : tier === 'medium' ? 200_000 : 130_000;
  const area = Math.max(1, width) * Math.max(1, height);
  return Math.min(pixelRatioFor(tier, devicePixelRatio), scale, Math.sqrt(pixels / area));
}

/** Pixels in the drawing buffer at a tier for a canvas of cssWidth x cssHeight CSS pixels. */
export function drawingBufferPixels(tier: QualityTier, cssWidth: number, cssHeight: number, devicePixelRatio: number): number {
  const r = pixelRatioFor(tier, devicePixelRatio);
  return Math.floor(cssWidth * r) * Math.floor(cssHeight * r);
}

/** Auto picks Low for an integrated GPU whose Medium drawing buffer would exceed this. */
export const AUTO_MAX_PIXELS = 3.5e6;

export type GpuClass = 'software' | 'integrated' | 'discrete' | 'unknown';

/** Rough GPU class from a WebGL renderer string (UNMASKED_RENDERER_WEBGL or RENDERER). */
export function gpuClass(renderer: string): GpuClass {
  const s = renderer.toLowerCase();
  if (!s.trim()) return 'unknown';
  if (/swiftshader|llvmpipe|softpipe|lavapipe|basic render|software/.test(s)) return 'software';
  // Phones, tablets and ARM laptops.
  if (/mali|adreno|powervr|imgtec|videocore|tegra/.test(s)) return 'integrated';
  const apple = /apple m\d+(\s+(pro|max|ultra))?/.exec(s);
  if (apple) return apple[2] ? 'discrete' : 'integrated';
  if (/nvidia|geforce|quadro|\brtx\b|\bgtx\b/.test(s)) {
    // GeForce MX parts are entry-level laptop chips, about as fast as a good integrated GPU.
    return /geforce\s*mx/.test(s) ? 'integrated' : 'discrete';
  }
  if (/radeon|\bamd\b/.test(s)) {
    if (/radeon(\s*\(tm\))?\s+pro\b/.test(s)) return 'discrete';
    // Ryzen APUs report 'Vega 3' to 'Vega 11' (some as 'RX Vega 10'); the desktop cards are
    // 'RX Vega 56 / 64', plain 'RX Vega' and 'RX Vega M'.
    const vega = /vega\s*(\d+)?/.exec(s);
    if (vega) return vega[1] && Number(vega[1]) <= 11 ? 'integrated' : 'discrete';
    if (/radeon(\s*\(tm\))?\s+graphics/.test(s)) return 'integrated';
    if (/radeon(\s*\(tm\))?\s+rx\b/.test(s)) return 'discrete';
    return 'unknown';
  }
  if (/intel/.test(s)) return /arc(\s*\(tm\))?\s+[ab]\d{3}\b/.test(s) ? 'discrete' : 'integrated';
  return 'unknown';
}

export interface DisplayInfo {
  /** UNMASKED_RENDERER_WEBGL, or RENDERER where that is unavailable; '' when unknown. */
  renderer: string;
  devicePixelRatio?: number;
  /** Screen size in CSS pixels (what window.screen reports). */
  screenWidth?: number;
  screenHeight?: number;
}

/**
 * The tier 'auto' stands for, picked once at boot: software rasterisers get Low, integrated and
 * mobile GPUs Medium (Low when Medium's drawing buffer for a full-screen canvas would exceed
 * AUTO_MAX_PIXELS), discrete GPUs High and anything unrecognised Medium.
 */
export function pickTier(info: DisplayInfo): QualityTier {
  switch (gpuClass(info.renderer)) {
    case 'software':
      return 'low';
    case 'discrete':
      return 'high';
    case 'integrated': {
      const w = info.screenWidth && info.screenWidth > 0 ? info.screenWidth : 1920;
      const h = info.screenHeight && info.screenHeight > 0 ? info.screenHeight : 1080;
      return drawingBufferPixels('medium', w, h, info.devicePixelRatio ?? 1) > AUTO_MAX_PIXELS ? 'low' : 'medium';
    }
    default:
      return 'medium';
  }
}

export interface GpuProbe {
  /** Renderer string for pickTier ('' when WebGL 2 or the string is unavailable). */
  renderer: string;
  /** Half-float colour buffers can be rendered to (needed for the HDR output and bloom). */
  halfFloat: boolean;
}

/** Strings browsers report in RENDERER instead of the real GPU. */
const MASKED_RENDERER = /^(webkit webgl|mozilla|apple gpu)?$/i;

/**
 * Asks a throwaway WebGL 2 context (same power preference as the game's) what GPU it runs on and
 * whether half-float targets work, then releases it. Never throws.
 */
export function probeGpu(): GpuProbe {
  const out: GpuProbe = { renderer: '', halfFloat: false };
  let gl: WebGL2RenderingContext | null = null;
  try {
    if (typeof document === 'undefined') return out;
    const canvas = document.createElement('canvas');
    gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' }) as WebGL2RenderingContext | null;
    if (!gl) return out;
    out.halfFloat = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    // Firefox reports the real (sanitised) GPU in RENDERER and deprecates the debug extension, so
    // the extension is only asked for when RENDERER is masked.
    const plain = gl.getParameter(gl.RENDERER) as unknown;
    let name = typeof plain === 'string' ? plain : '';
    if (MASKED_RENDERER.test(name.trim())) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null;
      const unmasked = dbg ? (gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) as unknown) : null;
      if (typeof unmasked === 'string' && unmasked) name = unmasked;
    }
    out.renderer = name;
  } catch {
    // No usable probe: unknown GPU (and no half-float targets unless that answer came first).
  } finally {
    // Release the throwaway context whatever happened, so it does not count against the page's limit.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return out;
}
