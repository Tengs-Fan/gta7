// The sea surface: the Gerstner waves (render/waves.ts) and the analytic shoreline patched into the sea's standard
// material, the camera-snapped wave grid drawn on High and Medium, and the software sea's shader. The sea is lit as
// water: a dark body, and the sky it mirrors by Fresnel above the horizon; the sun and moon glint in its ripples, light
// glows through its crests and whitecaps break on the steep ones in a storm. The body's colour follows a render-only
// shelf that keeps falling offshore (turquoise shallows, dark open water), its five ripple layers are warped and
// modulated by low-frequency noise so their tiles do not line up and fade with distance into its roughness, and foam
// rings the piers' pilings. Les Collines County's beaches come from a depth map baked from its ground (countyShore), sampled
// once per fragment; the waves' shelter and depth from the shelter map (render/seaShelter.ts).

import * as THREE from 'three';
import { BEACH_W, CURB_H, SAND_DROP, SEABED_Y, WATER_Y } from '../world/constants';
import { countryGround, type Country } from '../world/country';
import { CROWN_BOX, OPAL_BASIN } from '../world/country/crown';
import { OPAL_FALLS } from '../world/country/opalFalls';
import { CROWN_WEST } from '../world/country/crownSeam';
import { CAVERN_TUNNEL } from '../world/country/cavern';
import { GROTTO_BOX, GROTTO_MOUTH } from '../world/country/grotto';
import { rectCentre, type Frame } from '../world/frame';
import { rectContains, type Rect } from '../world/layout';
import type { StaticWorld } from '../world/staticWorld';
import { WATER_TILE, WATER_TILT } from './textures';
import { AURORA_REFLECTION } from './aurora';
import { DUSK_SKY_GLSL } from './haze';
import { DROP_OFF, SHORE_CELL, type SeaShore } from './seaShore';
import { foamLaceGlsl, foamTexture } from './shoreFoam';
import { BANK_READ_GLSL, waterMirrorUniforms, type WaterMirrorUniforms } from './waterMirror';
import {
  CALM_SEA, OPEN_SEA, SEA_GRIDS, SEA_SLOPE2_GLSL, SEA_WAVES_GLSL, SKIRT_EXTENT, SURF_DEPTH, SURF_REACH, SURF_BAR, SURF_GAMMA, SURF_SHELVE, SURF_SHOAL, SWELL, seaHeight,
  surfPhases as breakerPhases, wavePhases, WAVES, type SeaGridSpec, type SeaSurface, type ShelterMap, type WaveUniform,
} from './waves';

/** The light scattered back by shallow water, and the wet sand seen through it (sRGB). */
const SHALLOW = 0x3d6f68;
const SAND_TINT = 0x8b7a62;
/** How fast the sand's colour is lost in the water, red, green and blue (1 / m of depth, there and back). */
export const BED_EXTINCTION = [1.15, 0.5, 0.46] as const;
/** Fresh water inside Lake Collines's box: its shallows, the muddy bed seen through the thinnest water, and the body's colour (sRGB). */
const LAKE_SHALLOW = new THREE.Color(0x4f7d57);
const LAKE_MUD = new THREE.Color(0x6b6a47);
const LAKE_MID = new THREE.Color(0x143f3c);
// Limestone in suspension scatters light through the full depth of Opal Lake.
const OPAL_SHALLOW = new THREE.Color(0x46705f);
const OPAL_FLOUR = new THREE.Color(0x26363b);
const OPAL_TROUGH = new THREE.Color(0x122028);
const OPAL_PLUME = new THREE.Color(0x5c8580);
const OPAL_BED = new THREE.Color(0x9d9f87);
/** The share of the surf bands and the swash taken off inside the lake's box (a lake has ripples at its shore, not breakers). */
const LAKE_SURF = 0.85;
/**
 * The water's own colour by the quays (the material's), in open water past ~9 m and far offshore (sRGB): the light
 * scattered back up out of the water body, dark and greyed, so that most of what open water shows is the sky's
 * reflection (seaShallows).
 */
export const SEA_MID = 0x12424a;
const DEEP = 0x0c2b38;
const ABYSS = 0x071923;
/** Water's reflectance looking straight down (Schlick's F0 for an index of 1.33). */
export const SEA_F0 = 0.02;
/**
 * The water's own roughness, under the ripples it draws: near the floor three allows (0.0525), so the sun and moon
 * glint in the ripples round the camera; the ripples faded out with distance add theirs on top (patchSeaMaterial).
 */
export const SEA_ROUGHNESS = 0.06;
/**
 * Water no swell reaches (the shelter map's share under these: the canal, the basin, the coves, the lee of a quay) lies
 * still: its ripples are this share of the sea's, and its body is what a city's water is, a dark green brown.
 */
const STILL_SHELTER = [0.04, 0.3] as const;
/** That look fades this far (m) out from the walls, and over the county's shoals, these depths (m), into the shallows' own. */
const STILL_OUT = [40, 150] as const;
const STILL_SHOAL = [4, 6.5] as const;
const STILL_RIPPLES = 0.2;
const STILL_BODY = [0.011, 0.016, 0.0105] as const;
/** Along the open shore, however still it lies there, the water takes no more of that than this: the rest is the sea's blue. */
const STILL_OPEN = 0.45;
/** The share of the sunlight in the water that a shadow on its surface leaves in it. */
const SHADE_GLOW = 0.4;
/** The quay's top stands this high over the water (m), and the fronts behind it this far back (m). */
const BANK_TOP = CURB_H - WATER_Y + 0.9;
const BANK_BACK = 15;
/** The reads of the shore map a mirrored ray takes to find it. */
const BANK_STEPS = 8;
/**
 * The baked sky's sun (Environment's envMat): its colour times gain times pow(cos, pow) of the angle from it, a glow
 * some 28 degrees across, far brighter than the dome's own (SKY_SUN_HALO). The sea takes `taken` of it back out of the
 * sky it reflects (seaSkyRadiance), widened as the lookup blurs it, and mirrors the dome's glow instead: the sun's own
 * light glints off the ripples, sharply, as the key light, and the map's glow would smear a second sun path under it.
 * The map holds a little less of it than the formula gives (at 16:00 taking all of it clamped some 12,000 pixels of
 * the sun path to black, taking 0.8 none), so less is taken.
 */
export const SKY_SUN_GLOW = { pow: 24, gain: 2.5, taken: 0.7 } as const;
/**
 * The dome's own glow round the sun (Environment's sky): its colour times the sum of gain times pow(cos, pow) of the
 * angle from it, a tight and a wide part, as the sun shows (sunVisibility). The sea mirrors it, so the water round the
 * sun's glitter is lit as the sky round the sun is.
 */
export const SKY_SUN_HALO = { tight: { pow: 26, gain: 0.36 }, wide: { pow: 4, gain: 0.11 } } as const;
/**
 * The sky dome's glows (Environment's sky) fall off with the sine of the elevation at these rates: the night's glow
 * all round the horizon, and the city's light over it (half strength about 6 degrees up). The environment map holds
 * neither, so the sea adds them to the sky it reflects as the dome draws them.
 */
export const SKY_GLOW_FALL = { horizon: 9, city: 6.5 } as const;
/**
 * How much of those night glows the sea mirrors. The city's light lies over the land, so the water takes it only looking
 * towards the city (gathered as the dome gathers it off the land, by the cube of the cosine of the bearing), broken by
 * bearing into the lights along the shore (CITY_STREAKS), each of which the ripples draw out into a warm streak; the glow
 * all round the horizon it takes faintly, so the open night sea stays blue-black rather than mirroring the warm horizon
 * band on every ripple turned away from the eye.
 */
export const SEA_NIGHT_GLOW = { horizon: 0.1, city: 1.2 } as const;
/**
 * The shore's lights as the night sea mirrors them: the city's glow on the water varies with the bearing in cells of
 * 360 / cells degrees, each cell's strength a random number to this power times gain (mean gain / (power + 1)).
 */
export const CITY_STREAKS = { cells: 160, power: 4, gain: 3 } as const;
/**
 * The moon's halo on the sea: `gain` times the dome's (SKY_MOON_HALO), and stretched in elevation (an elevation
 * difference counts `stretch` of its size). The halo stands in for the moonlight the waves' unresolved slopes spread
 * round its glints, which the drawn ripples alone leave sparse; at grazing angles a slope spreads a reflection up and
 * down far more than sideways, so the halo is drawn out into a column from the glints to the horizon.
 */
export const SEA_MOON_PATH = { gain: 5, stretch: 0.3 } as const;
/**
 * By night the sea's mirrored sky takes this colour (at its own luminance): the moonlit blue of the night sky's light
 * (Environment's NIGHT_SKY_LIGHT) under the dark clouds the dome draws by night, rather than the map's dusk palette,
 * which still mixes in the sunset's red at 20:30 and turned the night sea mauve.
 */
export const SEA_NIGHT_SKY = [0.78, 0.99, 1.73] as const;
/** The darkness (uNight) over which the last of the sunset goes: until then the sea mirrors it, and the haze has its colours. */
export const LAST_LIGHT = [0.85, 1] as const;
/**
 * The dome's moon halo (Environment's sky): its colour, and the strength and falloff with the distance from the moon of
 * its tight and wide parts. The environment map has no moon, so the sea adds the halo to the sky it reflects: the
 * moon's glints sit in a soft column of its light.
 */
export const SKY_MOON_HALO = { color: [0.55, 0.62, 0.8], tight: { gain: 0.16, fall: 30 }, wide: { gain: 0.05, fall: 6 } } as const;
/**
 * The brightest a sun or moon glint on the sea is drawn (linear, before exposure): its true peak is a hundred times
 * this, and bloom spreads anything that bright into a solid white column.
 */
export const SEA_GLINT_MAX = 6;
/**
 * Whitecaps break on the crests whose compression (seaWave's steep, the sum of Gerstner's steepness times slope: how near
 * they are to breaking) passes the first of these, and cover them by the second. The crests reach at most 0.16 at calm
 * and in plain rain (sea state 0.3: no whitecaps), 0.69 in a storm; they start breaking from about sea state 0.55.
 */
export const WHITECAP_STEEP = [0.2, 0.45] as const;
/**
 * The whitecaps' threshold widens by this many standard deviations of the compression of the waves a pixel cannot show
 * (seaWave's spread), and by the compression's own change across the pixel, so a pixel draws the cover it would have on
 * average instead of sampling a sharp edge on waves it cannot resolve.
 */
export const WHITECAP_SPREAD = 1.5;
/**
 * No cover at all where even every crest meeting would compress the water less than the first of these, fully allowed by
 * the second: the widened threshold must never put whitecaps on a calm day.
 */
export const WHITECAP_MOST = [0.18, 0.25] as const;
/** The lace's holes in the whitecaps (0.3-1.2 m across) fade out as a pixel grows from the first to the second (m). */
export const WHITECAP_LACE_PX = [0.08, 0.35] as const;
/**
 * The light that shines through a thin crest towards an eye looking into the sun or moon (linear, per unit of light):
 * the water's green-blue glow on the backs of the waves (SEA_DIRECT_GLSL).
 */
export const CREST_GLOW = [0.02, 0.16, 0.12] as const;
/**
 * The software sea draws its body unlit: the shallows' colour times this share of daylight, about what the sun and sky
 * give the lit sea's water body at noon.
 */
export const SOFTWARE_BODY = 1.5;
/** The ripples' normal scale (the material's): chop steep enough to break the sky's reflection up round the camera. */
export const SEA_RIPPLE = 0.36;
/**
 * The drawn seabed keeps falling offshore past the sim's flat SEABED_Y (render only; the sim's waterDepth stays as it
 * is): SHELF_SLOPE m per m beyond SHELF_START m out from the land and its sand (where the beach's drop-off ends).
 */
export const SHELF_SLOPE = 0.11;
export const SHELF_START = DROP_OFF;

/** The piers' pilings (CityView.buildCoast): along each deck from minX + PILING_START every PILING_STEP m, PILING_INSET in from both long sides. */
export const PILING_START = 2;
export const PILING_STEP = 7;
export const PILING_INSET = 0.6;
export const PILING_RADIUS = 0.25;
/** Decks the sea shader looks for pilings under (the layout has eight: Azur Pier, the Marina's four, Smuggler's Isle's and Lake Collines's two). */
export const MAX_PILING_DECKS = 12;
/** Points along x and along z of Les Collines County's depth map (countyShore): 1.65 m and 2.4 m apart over its 1690 x 1250 m box. */
export const COUNTY_TEXELS_X = 1024;
export const COUNTY_TEXELS_Z = 512;
/** The same for the islands off a city that has some (Country.isles), along z: 2 m apart over their box. */
export const ISLE_TEXELS_Z = 192;
/** Rectangles of the county's land the drawn shelf falls away from (Country.shelf has fourteen). */
export const MAX_COUNTY_LAND = 14;
/** Water depths (m) over which the beach's surf foam fades in seaward of the swash (4.1-7.6 m out on the 1:34 sand). */
export const SURF_BAND_FADE = [0.12, 0.22] as const;
/**
 * The surf's whitewater (seaSurfFoam): a broken wave's roller on its front rises over this share of a wave's length
 * before its crest, and the foam it trails seaward behind it thins by e per SURF_TRAIL of a wave's length.
 */
export const SURF_ROLLER = 0.09;
export const SURF_TRAIL = 0.12;
/** A breaker's shoreward face darkens by up to this share as it rears up before it breaks (seaSurfFace). */
export const SURF_FACE = 0.4;
/**
 * The bed seen through the shallows on High (patchSeaMaterial): shallower than `depth` m, the sun focused by the
 * ripples into a net of lines on it (the tile at `scale` per m, its lines where a sample is within 1 / `sharp` of
 * zero), brightening the water's albedo by `gain` on a line and darkening it by `shade` between them, through water
 * that hides the bed by e every `clear` m.
 */
export const SEA_BED = { depth: 1.5, scale: 0.52, sharp: 5, gain: 0.9, shade: 0.15, clear: 0.55 } as const;
/** Piling foam reaches at most this far (m) out from a piling's side. */
export const PILING_FOAM = 0.7;
/** The quay's foam is no wider than 1.5 m from the wall (seaFoam's width), so none shows further out. */
export const QUAY_FOAM_REACH = 1.5;
/**
 * Far off, the ring widens to cover at least PILING_FOAM_PX screen pixels (its footprint, m per pixel, grows with
 * distance and grazing angle), up to PILING_FOAM_FAR m: at 0.7 m it thins to a pixel at 30 m and vanishes.
 */
export const PILING_FOAM_PX = 2.5;
export const PILING_FOAM_FAR = 1.1;
/**
 * Foam scatters the sky's light more than the water's albedo does: its indirect light is raised by this share. Under a
 * deck (in the sun's shadow) that keeps it a white ring rather than a faint arc against the sky the water reflects;
 * at night it scales the dim sky light, so it does not glow.
 */
export const FOAM_SKY_LIFT = 1.6;

/**
 * World-space scales of the sea's ripple warp and macro modulation samples (1 / m), see patchSeaMaterial. The gains
 * (in ripple tiles) keep the warp gentle enough not to fold the tile: about twice these fold it into streaks that fan
 * out across the foreground, and a third of them leaves the tiles' repeats lined up a few metres apart.
 */
export const RIPPLE_WARP = { a: 1 / 263, b: 1 / 97, gainA: 1.1, gainB: 0.35, macro: 1 / 181 } as const;
/** The third ripple layer: its tile (m) against the first layer's 6000 / 900 m, and its turn. */
export const RIPPLE_C = { tile: 2.43, cos: 0.37, sin: 0.93, weight: 0.5 } as const;
/**
 * The fourth ripple layer: the first layer's tile turned 53 degrees the other way and shrunk by `scale` (tile 4.0 m;
 * against the other layers 1.66, 4.46 and 1.65 times, all far from whole numbers). Its share of the ripple power, with
 * the first two layers turned down by RIPPLE_AB_GAIN, keeps the longest trains of the first layer from showing as a
 * regular pattern a few metres across.
 */
export const RIPPLE_D = { scale: 1.66, cos: 0.6, sin: 0.8, weight: 0.55 } as const;
/** The first two (Environment) ripple layers' strength under the third and fourth. */
export const RIPPLE_AB_GAIN = 0.8;
/** The first ripple layer's tile (m): the 6 km plane's UV repeated 900 times (Environment). */
export const RIPPLE_A_TILE = 6000 / 900;
/**
 * The fifth and finest ripple layer, the capillary ripples that glitter round the camera: its tile (m; against the
 * others' 7.66, 20.6, 2.79 and 4.6 times) and its turn.
 */
export const RIPPLE_E = { tile: 0.87, cos: -0.83, sin: 0.56, weight: 0.45 } as const;
/**
 * Each ripple layer fades out as a pixel's footprint on the water grows from the first to the second of these shares
 * of its tile (a tile holds 4 to 14 ripples), before its ripples shrink to a pixel and shimmer; the first two layers
 * fade together, as one tile of RIPPLE_AB_TILE m. What a layer loses goes into the roughness instead (seaLost), so
 * the far sea calms into a sheen whose sun path widens rather than vanishing.
 */
export const RIPPLE_FADE = [0.04, 0.25] as const;
export const RIPPLE_AB_TILE = 10.7;
/**
 * The ripples' strength by sea state: this share of the material's normal scale at sea state 0, rising by
 * RIPPLE_SEA_GAIN at 1 (a storm's chop is rougher than a calm's).
 */
export const RIPPLE_SEA_BASE = 0.75;
export const RIPPLE_SEA_GAIN = 0.5;
/**
 * Near the camera on High (SeaGridSpec.near) the ripple tile is read as a cubic B-spline (four bilinear taps) where a
 * pixel spans less than a texel of it, fully from the first of these texels per pixel (along the pixel's shorter step)
 * down, not at all from the second up. Read bilinearly, a magnified tile's normal bends at every texel's edge and the
 * light it shades turns those bends into steps: the first two layers' texels are 26 and 70 mm, three to thirty-five
 * pixels across from a boat's chase camera or a quay, and drew the sea under the camera as square blocks.
 */
export const RIPPLE_CUBIC_TEXELS = [0.5, 1] as const;
/**
 * The warp, the strength's modulation and the foam's noise read the tile at 1 m to 13 cm a texel, magnified wherever
 * the sea is seen: as cubics only where a pixel spans less than the first of these (m), not past the second, where the
 * ripples they move are drawn sharply enough to show the bends at their texels' edges.
 */
export const RIPPLE_CUBIC_NEAR_PX = [0.05, 0.1] as const;

/** Centres of a deck's pilings that stand in water deeper than -0.1 m (as drawn by CityView.buildCoast). */
export function pilingCentres(rect: Rect, baseGround: (x: number, z: number) => number): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  for (let x = rect.minX + PILING_START; x < rect.maxX; x += PILING_STEP) {
    for (const z of [rect.minZ + PILING_INSET, rect.maxZ - PILING_INSET]) if (WATER_Y > baseGround(x, z) - 0.1) out.push({ x, z });
  }
  return out;
}

/** CPU twin of the shader's seaShelf: the drawn seabed's depth at sim depth `simDepth`, `outside` m out from the land. */
export function seaShelfDepth(simDepth: number, outside: number): number {
  return simDepth + SHELF_SLOPE * Math.max(0, outside - SHELF_START);
}

/**
 * Les Collines County's shore as the sea draws it: the water depth over its land and beaches (Country.bounds) on a
 * COUNTY_TEXELS_X by COUNTY_TEXELS_Z lattice from corner to corner, rounded to the half floats its texture holds, and
 * the land's rectangles the shelf falls away from.
 */
export interface CountyShore {
  box: Rect;
  /** The western relief is sampled on the wave lattice, outside the old beach map. */
  westernDepth?: (x: number, z: number) => number;
  /** The box round Lake Collines's water, which the sea shader draws as fresh water. */
  lake: Rect;
  /** WATER_Y less the county's ground (m, negative on land), row by row along +x, the rows going +z. */
  depth: Float32Array;
  /** How open the water by the shore lies, 0 in a marsh to 1 on an open coast (countyOpen), point by point as the depth. */
  open: Float32Array;
  land: readonly Rect[];
  /** The islands off the city, which have a box and a map of their own: ISLE_TEXELS_Z rows, laid under the county's in the texture. */
  isles: { box: Rect; depth: Float32Array; open: Float32Array } | null;
}

/**
 * Bakes the county's shore from its ground: countryGround is baseGround off the city's land, but for the causeway,
 * whose quay walls are no beach (its headland's ground would draw swash along them up to the box's edge).
 */
export function countyShore(country: Country, world?: StaticWorld): CountyShore {
  const { bounds: box, isles } = country;
  // (The islands' box ends in the north where the city's quays begin: their harbour side is no open coast.)
  const bake = (b: Rect, NZ: number, northOpen: boolean) => {
    const depth = bakeDepth(country, b, NZ);
    return { box: b, depth, open: countyOpen(b, depth, northOpen) };
  };
  const westernDepth = world?.layout.plan.name === 'lakefront' ? (x: number, z: number) => Math.max(-1, WATER_Y - world.baseGround(x, z)) : undefined;
  return { ...bake(box, COUNTY_TEXELS_Z, true), westernDepth, lake: country.lake, land: country.shelf, isles: isles && bake(isles, ISLE_TEXELS_Z, false) };
}

function bakeDepth(country: Country, b: Rect, NZ: number): Float32Array {
  const NX = COUNTY_TEXELS_X;
  const depth = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) {
    const z = b.minZ + ((b.maxZ - b.minZ) * j) / (NZ - 1);
    for (let i = 0; i < NX; i++) {
      const x = b.minX + ((b.maxX - b.minX) * i) / (NX - 1);
      depth[j * NX + i] = THREE.DataUtils.fromHalfFloat(THREE.DataUtils.toHalfFloat(WATER_Y - countryGround(country, x, z)));
    }
  }
  return depth;
}

/** Waves need open water to grow: the shore counts it out to this far (m)... */
const FETCH = 300;
/** ...in this many directions, and is sheltered to open between these shares of it (a straight coast has half of it all round). */
const FETCH_WAYS = 16;
const FETCH_OPEN = [0.14, 0.42] as const;
/** The depths (m) between which a texel is asked: the waterline and what the wash reaches, a texel more either way. */
const FETCH_BAND = [-0.6, 1.3] as const;

/** How open the water lies along the county's waterline (CountyShore.open), from its depth map; 1 away from it. */
function countyOpen(b: Rect, depth: Float32Array, northOpen: boolean): Float32Array {
  const NX = COUNTY_TEXELS_X;
  const NZ = depth.length / NX;
  const open = new Float32Array(NX * NZ).fill(1);
  const step = 5;
  const ways = Array.from({ length: FETCH_WAYS }, (_, k) => {
    const a = ((k + 0.5) * 2 * Math.PI) / FETCH_WAYS;
    return [(Math.cos(a) * step * (NX - 1)) / (b.maxX - b.minX), (Math.sin(a) * step * (NZ - 1)) / (b.maxZ - b.minZ)] as const;
  });
  const last = FETCH / step;
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const d = depth[j * NX + i]!;
      if (d < FETCH_BAND[0] || d > FETCH_BAND[1]) continue;
      let sum = 0;
      for (const [di, dj] of ways) {
        // From two steps out: the shore the texel lies on is no land across the water.
        let r = 2;
        for (; r < last; r++) {
          const u = Math.round(i + di * r);
          const v = Math.round(j + dj * r);
          if (v < 0 && !northOpen) break;
          if (u < 0 || v < 0 || u >= NX || v >= NZ) r = last;
          else if (depth[v * NX + u]! < 0) break;
        }
        sum += Math.min(r, last);
      }
      open[j * NX + i] = THREE.MathUtils.smoothstep(sum / (last * FETCH_WAYS), FETCH_OPEN[0], FETCH_OPEN[1]);
    }
  }
  return open;
}

/** CPU twin of the depth of the shader's seaCountyAt: the county's map sampled bilinearly at (x, z) inside its box, else Infinity. */
export function countyDepthAt(c: CountyShore, x: number, z: number): number {
  const at = rectContains(c.box, x, z) ? c : c.isles && rectContains(c.isles.box, x, z) ? c.isles : null;
  if (!at) return Infinity;
  const { box: b, depth: d } = at;
  const NX = COUNTY_TEXELS_X;
  const NZ = d.length / NX;
  const u = ((x - b.minX) / (b.maxX - b.minX)) * (NX - 1);
  const v = ((z - b.minZ) / (b.maxZ - b.minZ)) * (NZ - 1);
  const i = Math.min(Math.floor(u), NX - 2);
  const j = Math.min(Math.floor(v), NZ - 2);
  const tu = u - i;
  const tv = v - j;
  const k = j * NX + i;
  return (d[k]! * (1 - tu) + d[k + 1]! * tu) * (1 - tv) + (d[k + NX]! * (1 - tu) + d[k + NX + 1]! * tu) * tv;
}

/** Distance (m) of (x, z) outside the county's land (the shader's seaCountyOut). */
export function outsideCounty(c: CountyShore, x: number, z: number): number {
  let d2 = Infinity;
  for (const r of c.land) {
    const dx = Math.max(r.minX - x, 0, x - r.maxX);
    const dz = Math.max(r.minZ - z, 0, z - r.maxZ);
    d2 = Math.min(d2, dx * dx + dz * dz);
  }
  return Math.sqrt(d2);
}

/** Distance (m) of (x, z) out from the city's land and sand; with `county`, from the county's where that is nearer (seaShelf's distance). */
export function outsideLand(shore: SeaShore, x: number, z: number, county?: CountyShore): number {
  const city = shore.outside(x, z);
  return county ? Math.min(city, outsideCounty(county, x, z)) : city;
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** The sea's depth at (x, z) as the shader's seaDepthAt has it: over the beach and the deep; with `county`, the county's map where it is shallower. */
export function seaDepthCpu(shore: SeaShore, x: number, z: number, county?: CountyShore): number {
  if (county?.westernDepth && x < CROWN_BOX.maxX) return county.westernDepth(x, z);
  const depth = shore.depth(x, z);
  return county ? Math.min(depth, countyDepthAt(county, x, z)) : depth;
}

/** The depth the sea's colour is drawn with at (x, z): seaDepthCpu, falling on along the shelf offshore. */
export function seaDrawnDepth(shore: SeaShore, x: number, z: number, county?: CountyShore): number {
  const depth = seaDepthCpu(shore, x, z, county);
  if (county?.westernDepth && rectContains(OPAL_BASIN, x, z)) return depth;
  const shelf = seaShelfDepth(depth, outsideLand(shore, x, z, county));
  return county?.westernDepth && x < CROWN_BOX.maxX ? depth + smooth(5, 7, depth) * (shelf - depth) : shelf;
}

/** CPU twin of the shader's seaOnBeach: 1 where the surf bands and the swash may run, fading to 0 off the city's beach, and mostly off in Lake Collines's box. */
export function seaOnBeach(shore: SeaShore, x: number, z: number, county?: CountyShore): number {
  if (county?.westernDepth && x < CROWN_BOX.maxX) return rectContains(OPAL_BASIN, x, z) ? 1 - LAKE_SURF : 1;
  if (county?.isles && rectContains(county.isles.box, x, z)) return 1;
  if (county && rectContains(county.box, x, z)) return rectContains(county.lake, x, z) ? 1 - LAKE_SURF : 1;
  return shore.onBeach(x, z);
}

/**
 * CPU twin of the shader's seaShallows: the sea's albedo over water `depth` m deep with the drawn shelf `shelf` m deep,
 * for the material's own colour `mid` (linear), into `out`. Use true for Lake Collines, 'opal' for the glacial lake with a 0..1 share of pale suspended sediment (`plume`).
 */
export function seaShallowsCpu(u: SeaUniforms, mid: THREE.Color, depth: number, shelf: number, out: THREE.Color, lake: boolean | 'opal' = false, plume = 0): THREE.Color {
  if (lake === 'opal') {
    const d = Math.max(0, depth);
    return out.copy(OPAL_FLOUR).lerp(OPAL_TROUGH, smooth(5, 32, d))
      .lerp(OPAL_SHALLOW, Math.exp(-0.34 * d)).lerp(OPAL_PLUME, plume)
      .lerp(OPAL_BED, Math.exp(-2.2 * d));
  }
  out.copy(lake ? LAKE_SHALLOW : u.uShallow.value).lerp(lake ? LAKE_MID : mid, smooth(0, 3, depth));
  out.lerp(u.uSeaDeep.value, smooth(3, 9, shelf));
  out.lerp(u.uSeaAbyss.value, smooth(9, 30, shelf));
  const bed = lake ? LAKE_MUD : u.uSandTint.value;
  const through = BED_EXTINCTION.map((k) => Math.exp(-k * Math.max(depth, 0)));
  return out.setRGB(out.r + (bed.r - out.r) * through[0]!, out.g + (bed.g - out.g) * through[1]!, out.b + (bed.b - out.b) * through[2]!);
}

/**
 * The analytic sky's colours and strength: the sky the sea reflects where there is no environment map (no float colour
 * buffers), and the gradient it regrades the map's sky to.
 */
export interface SeaSky {
  top: { value: THREE.Color };
  horizon: { value: THREE.Color };
  intensity: { value: number };
}

/**
 * The waves' uniforms (SEA_WAVES_GLSL), shared by every material that follows the sea: the sea itself, and the foam
 * rings and boat wakes on it. uSeaShelter's `map` is the shelter map the texture holds, for the CPU twin.
 */
export interface SeaWaveUniforms {
  uWavePhase: { value: THREE.Vector4 };
  uChopPhase: { value: THREE.Vector4 };
  uSeaAmp: { value: number };
  uDisplace: { value: number };
  uSeaOrigin: { value: THREE.Vector2 };
  /** Each wave's vertex displacement fades (SeaGridSpec): the swell's starts and ends, then the chop's. */
  uSeaFade: { value: THREE.Vector4[] };
  /** The breakers' phases (waves.ts surfPhases), the surf's foam's and the swash's. */
  uSurfPhase: { value: THREE.Vector3 };
  uSeaShelter: { value: THREE.DataTexture; map: ShelterMap | null };
  uSeaShelterBox: { value: THREE.Vector4 };
}

/** Uniforms shared by the sea's own materials: the waves', and the shore's and the sky's. */
export interface SeaUniforms extends SeaWaveUniforms, WaterMirrorUniforms {
  /** 1 where the sea leaves out what deep water cannot show (SeaGridSpec.skip), else 0. */
  uSeaSkip: { value: number };
  /** 1 where the sea draws its near detail (SeaGridSpec.near: High), else 0. */
  uSeaNear: { value: number };
  /** The quay-foam pulse's phase (rad, wrapped after its own rate), and the foam noise's drift. */
  uQuayPhase: { value: number };
  uFoamDrift: { value: THREE.Vector2 };
  /** The city's shore (seaShore.ts ShoreMap): depth, metres out from a wall and from the land, the surf's share; its box: minX, minZ, 1 / width, 1 / depth. */
  uShore: { value: THREE.DataTexture };
  uShoreBox: { value: THREE.Vector4 };
  /** The beach's mean top (x), and the heights (z) it runs between. */
  uShoreBeach: { value: THREE.Vector3 };
  /** The foam's threads (foamTexture). */
  uFoamTex: { value: THREE.Texture };
  uShallow: { value: THREE.Color };
  uSandTint: { value: THREE.Color };
  uSeaDeep: { value: THREE.Color };
  uSeaAbyss: { value: THREE.Color };
  /** The decks whose pilings get foam: their middles and the way they run (a unit), and half their length and width; unused slots have none. */
  uPilings: { value: THREE.Vector4[] };
  uPilingSize: { value: THREE.Vector2[] };
  /** The baked sky's sun as the environment map holds it (colour, and direction), for the sea to take back out of it. */
  uSkySun: { value: THREE.Color };
  uSkySunDir: { value: THREE.Vector3 };
  /** The dome's sun glow colour as it shows (SKY_SUN_HALO), for the sea to mirror. */
  uSkySunHalo: { value: THREE.Color };
  /**
   * What lifts the reflected environment map (or baked sky) back to the sky dome's own brightness by day, 1 / the
   * scene's daytime environment intensity: grazing water mirrors the sky as brightly as it shines, with no seam.
   */
  uSkyLift: { value: number };
  /** The colours the environment map's sky has at its top and its horizon, as last baked (its evening leans to a neutral white). */
  uMapTop: { value: THREE.Color };
  uMapHorizon: { value: THREE.Color };
  /** The dome's horizon towards the low sun and away from it, and how far they show (shared with it). */
  uHorizonSun: { value: THREE.Color };
  uHorizonAway: { value: THREE.Color };
  uDusk: { value: number };
  /** The sky dome's horizon glow and city glow (shared with it: SKY_GLOW_FALL), and its bearing to the city. */
  uSkyGlow: { value: THREE.Color };
  uCityGlow: { value: THREE.Color };
  uCityGlowDir: { value: THREE.Vector2 };
  /** The moon's direction and the strength of its disc and halo on the dome (shared with it: SKY_MOON_HALO), and the darkness. */
  uMoonDir: { value: THREE.Vector3 };
  uMoon: { value: number };
  uNight: { value: number };
  /** Northern lights, shared with the dome (visibility after city glow, seconds). */
  uAurora: { value: THREE.Vector2 };
  /** Les Collines County's depth map (countyShore; none until setCountyShore), and its box: minX, minZ, 1 / width, 1 / depth. */
  uCountyDepth: { value: THREE.DataTexture | null };
  uCountyBox: { value: THREE.Vector4 };
  /** The islands' box, as uCountyBox, and where the two maps' rows lie in the texture: scale and offset of the county's, then the islands'. */
  uIsleBox: { value: THREE.Vector4 };
  uCountyRows: { value: THREE.Vector4 };
  /** Lake Collines's box (minX, minZ, maxX, maxZ; far away until setCountyShore), whose water is fresh. */
  uLakeBox: { value: THREE.Vector4 };
  /** The county's land rectangles (minX, minZ, maxX, maxZ) the drawn shelf falls away from; unused slots lie far away. */
  uCountyLand: { value: THREE.Vector4[] };
}

/** A map's texture: its four values per point as half floats, filtered bilinearly, clamped at its edge. */
function mapTexture(data: Float32Array, nx: number, nz: number): THREE.DataTexture {
  const half = new Uint16Array(data.length);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]!);
  const tex = new THREE.DataTexture(half, nx, nz, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Feeds the vertex displacement the fades of a tier's wave grid (SeaGridSpec). */
export function setSeaFade(u: SeaWaveUniforms, g: SeaGridSpec): void {
  const v = u.uSeaFade.value;
  v[0]!.fromArray(g.fadeStart, 0);
  v[1]!.fromArray(g.fadeEnd, 0);
  v[2]!.fromArray(g.fadeStart, SWELL);
  v[3]!.fromArray(g.fadeEnd, SWELL);
}

/** Fresh wave uniforms: calm, flat, and open sea everywhere until setSeaShelter, with High's fades. */
export function seaWaveUniforms(): SeaWaveUniforms {
  const u: SeaWaveUniforms = {
    uWavePhase: { value: new THREE.Vector4() },
    uChopPhase: { value: new THREE.Vector4() },
    uSeaAmp: { value: CALM_SEA },
    uDisplace: { value: 0 },
    uSeaOrigin: { value: new THREE.Vector2() },
    uSeaFade: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    uSurfPhase: { value: new THREE.Vector3() },
    uSeaShelter: { value: mapTexture(new Float32Array(OPEN_SEA), 1, 1), map: null },
    uSeaShelterBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  setSeaFade(u, SEA_GRIDS.fine);
  return u;
}

/** The wave uniforms of `u`, for a material that follows the sea to share. */
export function waveUniformsOf(u: SeaWaveUniforms): Pick<SeaWaveUniforms, WaveUniform> {
  return { uWavePhase: u.uWavePhase, uChopPhase: u.uChopPhase, uSeaAmp: u.uSeaAmp, uDisplace: u.uDisplace, uSeaOrigin: u.uSeaOrigin, uSeaFade: u.uSeaFade, uSurfPhase: u.uSurfPhase, uSeaShelter: u.uSeaShelter, uSeaShelterBox: u.uSeaShelterBox };
}

export function seaUniforms(): SeaUniforms {
  return {
    ...seaWaveUniforms(),
    ...waterMirrorUniforms(),
    uSeaSkip: { value: 0 },
    uSeaNear: { value: 0 },
    uQuayPhase: { value: 0 },
    uFoamDrift: { value: new THREE.Vector2() },
    // No land until setShore: deep water everywhere.
    uShore: { value: mapTexture(Float32Array.of(WATER_Y - SEABED_Y, 1e4, 1e4, 0), 1, 1) },
    uShoreBox: { value: new THREE.Vector4(0, 0, 1, 1) },
    uShoreBeach: { value: new THREE.Vector3(1e6, 0, 0) },
    uFoamTex: { value: foamTexture() },
    uShallow: { value: new THREE.Color(SHALLOW) },
    uSandTint: { value: new THREE.Color(SAND_TINT) },
    uSeaDeep: { value: new THREE.Color(DEEP) },
    uSeaAbyss: { value: new THREE.Color(ABYSS) },
    uPilings: { value: Array.from({ length: MAX_PILING_DECKS }, () => new THREE.Vector4(1e6, 1e6, 1, 0)) },
    uPilingSize: { value: Array.from({ length: MAX_PILING_DECKS }, () => new THREE.Vector2()) },
    uSkySun: { value: new THREE.Color(0, 0, 0) },
    uSkySunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSkySunHalo: { value: new THREE.Color(0, 0, 0) },
    uSkyLift: { value: 1 },
    uMapTop: { value: new THREE.Color(1, 1, 1) },
    uMapHorizon: { value: new THREE.Color(1, 1, 1) },
    uHorizonSun: { value: new THREE.Color() },
    uHorizonAway: { value: new THREE.Color() },
    uDusk: { value: 0 },
    uSkyGlow: { value: new THREE.Color(0, 0, 0) },
    uCityGlow: { value: new THREE.Color(0, 0, 0) },
    uCityGlowDir: { value: new THREE.Vector2() },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoon: { value: 0 },
    uNight: { value: 0 },
    uAurora: { value: new THREE.Vector2() },
    uCountyDepth: { value: null },
    uCountyBox: { value: new THREE.Vector4(1e6, 1e6, 1, 1) },
    uIsleBox: { value: new THREE.Vector4(1e6, 1e6, 1, 1) },
    uCountyRows: { value: new THREE.Vector4(1, 0, 1, 0) },
    uLakeBox: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) },
    uCountyLand: { value: Array.from({ length: MAX_COUNTY_LAND }, () => new THREE.Vector4(1e6, 1e6, 1e6, 1e6)) },
  };
}

/** Feeds the shoreline the city's coast and beach: a new texture (the caller disposes the old). */
export function setShore(u: SeaUniforms, shore: SeaShore): void {
  const m = shore.map;
  u.uShore.value = mapTexture(m.data, m.nx, m.nz);
  u.uShoreBox.value.set(m.minX, m.minZ, 1 / (m.nx * SHORE_CELL), 1 / (m.nz * SHORE_CELL));
  u.uShoreBeach.value.set(shore.beachX, shore.z0, shore.z1);
}

/**
 * Feeds the sea Les Collines County's shore (countyShore): its depth and how open it lies as a half-float texture, filtered bilinearly with
 * no mipmaps (the caller disposes it), its box and its land.
 */
export function setCountyShore(u: SeaUniforms, c: CountyShore): void {
  const maps = c.isles ? [c, c.isles] : [c];
  const rows = maps.reduce((s, m) => s + m.depth.length, 0) / COUNTY_TEXELS_X;
  const half = new Uint16Array(rows * COUNTY_TEXELS_X * 2);
  let at = 0;
  for (const { depth, open } of maps) {
    for (let i = 0; i < depth.length; i++) {
      half[at++] = THREE.DataUtils.toHalfFloat(depth[i]!);
      half[at++] = THREE.DataUtils.toHalfFloat(open[i]!);
    }
  }
  const tex = new THREE.DataTexture(half, COUNTY_TEXELS_X, rows, THREE.RGFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  u.uCountyDepth.value = tex;
  const b = c.box;
  u.uCountyBox.value.set(b.minX, b.minZ, 1 / (b.maxX - b.minX), 1 / (b.maxZ - b.minZ));
  if (c.isles) {
    const i = c.isles.box;
    u.uIsleBox.value.set(i.minX, i.minZ, 1 / (i.maxX - i.minX), 1 / (i.maxZ - i.minZ));
  }
  u.uCountyRows.value.set((COUNTY_TEXELS_Z - 1) / rows, 0.5 / rows, (ISLE_TEXELS_Z - 1) / rows, (COUNTY_TEXELS_Z + 0.5) / rows);
  u.uLakeBox.value.set(c.lake.minX, c.lake.minZ, c.lake.maxX, c.lake.maxZ);
  u.uCountyLand.value.forEach((v, i) => {
    const r = c.land[i];
    if (r) v.set(r.minX, r.minZ, r.maxX, r.maxZ);
    else v.set(1e6, 1e6, 1e6, 1e6);
  });
}

/** Feeds the waves the shelter map (render/seaShelter.ts) and its box: a new texture (the caller disposes the old). */
export function setSeaShelter(u: SeaWaveUniforms, m: ShelterMap): void {
  u.uSeaShelter.value = mapTexture(m.data, m.nx, m.nz);
  u.uSeaShelter.map = m;
  u.uSeaShelterBox.value.set(m.minX, m.minZ, 1 / (m.nx * m.cell), 1 / (m.nz * m.cell));
}

/** Feeds the piling foam the piers' decks (layout.decks). */
export function setPilings(u: SeaUniforms, decks: ReadonlyArray<{ frame: Frame; rect: Rect }>): void {
  u.uPilings.value.forEach((v, i) => {
    const d = decks[i];
    if (!d) return;
    const m = rectCentre(d.frame, d.rect);
    v.set(m.x, m.z, d.frame.cos, -d.frame.sin);
    u.uPilingSize.value[i]!.set((d.rect.maxX - d.rect.minX) / 2, (d.rect.maxZ - d.rect.minZ) / 2);
  });
}

const tmpPhases = wavePhases(0);
const tmpSurf = [0, 0, 0];
/** The quay foam's pulse (rad/s). */
const QUAY_RATE = 1.68;

/**
 * The breakers' phases (waves.ts surfPhases: in step with the swell over the east beach, whose start is `beachStartX`)
 * and the quay pulse's at renderer time `time`, each wrapped to [0, 2pi). `surf` is reused from call to call.
 */
export function surfPhases(time: number, beachStartX: number): { surf: readonly number[]; quay: number } {
  return { surf: breakerPhases(wavePhases(time, tmpPhases), beachStartX, tmpSurf), quay: (time * QUAY_RATE) % (Math.PI * 2) };
}

/** Per frame: the waves' phases at renderer time `time`, the sea state, and the grid's centre. */
export function updateSea(u: SeaUniforms, time: number, seaState: number, originX: number, originZ: number): void {
  const p = wavePhases(time, tmpPhases);
  u.uWavePhase.value.set(p[0]!, p[1]!, p[2]!, p[3]!);
  u.uChopPhase.value.set(p[SWELL]!, p[SWELL + 1]!, p[SWELL + 2]!, p[SWELL + 3]!);
  u.uSeaAmp.value = Math.min(1, Math.max(0, seaState));
  u.uSeaOrigin.value.set(originX, originZ);
  const phases = surfPhases(time, u.uShoreBeach.value.x);
  u.uSurfPhase.value.fromArray(phases.surf);
  u.uQuayPhase.value = phases.quay;
  u.uFoamDrift.value.set((time * 0.013) % 1, (time * 0.009) % 1);
}

/** The sea as the CPU twin needs it this frame, read off the wave uniforms (into `out`). */
export function seaSurface(u: SeaWaveUniforms, out: SeaSurface = { phases: wavePhases(0), surf: [0, 0, 0], sea: 0, ox: 0, oz: 0, fadeStart: Array.from(WAVES, () => 0), fadeEnd: Array.from(WAVES, () => 0), shelter: null }): SeaSurface {
  const a = u.uWavePhase.value;
  const b = u.uChopPhase.value;
  const p = out.phases;
  p[0] = a.x;
  p[1] = a.y;
  p[2] = a.z;
  p[3] = a.w;
  p[SWELL] = b.x;
  p[SWELL + 1] = b.y;
  p[SWELL + 2] = b.z;
  p[SWELL + 3] = b.w;
  u.uSurfPhase.value.toArray(out.surf);
  out.sea = u.uSeaAmp.value;
  out.ox = u.uSeaOrigin.value.x;
  out.oz = u.uSeaOrigin.value.y;
  const f = u.uSeaFade.value;
  f[0]!.toArray(out.fadeStart, 0);
  f[1]!.toArray(out.fadeEnd, 0);
  f[2]!.toArray(out.fadeStart, SWELL);
  f[3]!.toArray(out.fadeEnd, SWELL);
  out.shelter = u.uSeaShelter.map;
  return out;
}

const scratchSurface = seaSurface(seaWaveUniforms());

/** The drawn sea's height over WATER_Y at world (x, z) (seaHeight); 0 everywhere where the sea is drawn flat. */
export function seaHeightAt(u: SeaWaveUniforms | null, x: number, z: number): number {
  const displace = u ? u.uDisplace.value : 0;
  if (!u || displace <= 0) return 0;
  return seaHeight(seaSurface(u, scratchSurface), x, z) * displace;
}

const vec3Glsl = (c: THREE.Color): string => `vec3(${[c.r, c.g, c.b].map((v) => v.toFixed(4)).join(', ')})`;
const n = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));

/**
 * The sea by the shore: water depth over the beach's sand slope and its drop-off, deep water elsewhere, and how far the
 * walls and the land are, all from the city's shore map (seaShore.ts), read once a fragment (seaShoreAt) and handed on. Les Collines County's beaches come from its depth map inside its box, whose edge lies where its
 * seabed is already flat.
 */
export const SHORE_GLSL = /* glsl */ `
uniform sampler2D uShore;
uniform vec4 uShoreBox;
uniform vec3 uShoreBeach;
uniform sampler2D uCountyDepth;
uniform vec4 uCountyBox;
uniform vec4 uIsleBox;
uniform vec4 uCountyRows;
uniform vec4 uLakeBox;
uniform vec4 uCountyLand[${MAX_COUNTY_LAND}];
uniform float uQuayPhase;
uniform vec2 uFoamDrift;
uniform vec3 uShallow;
uniform vec3 uSandTint;
uniform vec3 uSeaDeep;
uniform vec3 uSeaAbyss;
uniform vec4 uPilings[${MAX_PILING_DECKS}];
uniform vec2 uPilingSize[${MAX_PILING_DECKS}];
/** The western terrain shares the depth channel of the wave shelter texture. */
float seaPacific(vec2 p) {
  return step(uSeaShelterBox.x, ${n(CROWN_WEST)}) * step(p.x, ${n(CROWN_BOX.maxX)});
}
float seaOpal(vec2 p) {
  vec2 d = abs(p - vec2(${n((OPAL_BASIN.minX + OPAL_BASIN.maxX) / 2)}, ${n((OPAL_BASIN.minZ + OPAL_BASIN.maxZ) / 2)}));
  return seaPacific(p) * step(d.x, ${n((OPAL_BASIN.maxX - OPAL_BASIN.minX) / 2)}) * step(d.y, ${n((OPAL_BASIN.maxZ - OPAL_BASIN.minZ) / 2)});
}
float seaInLake(vec2 p) {
  float collines = step(uLakeBox.x, p.x) * step(p.x, uLakeBox.z) * step(uLakeBox.y, p.y) * step(p.y, uLakeBox.w);
  return max(collines, seaOpal(p));
}
/** 1 inside the box round the islands off the city, else 0. */
float seaByIsles(vec2 p) {
  vec2 t = (p - uIsleBox.xy) * uIsleBox.zw;
  return step(0.0, min(t.x, t.y)) * step(max(t.x, t.y), 1.0);
}
/** 1 inside Les Collines County's box (its land and beaches) or the islands', else 0. */
float seaInCounty(vec2 p) {
  vec2 t = (p - uCountyBox.xy) * uCountyBox.zw;
  return max(step(0.0, min(t.x, t.y)) * step(max(t.x, t.y), 1.0), seaByIsles(p));
}
/**
 * The county's water from its map (countyShore), its first and last texels' centres on the box's edges: x, its depth, 1e3 off
 * the box; y, how open it lies by the shore, 0..1. Fetched everywhere, so the lookup stays in uniform control flow.
 */
vec2 seaCountyAt(vec2 p) {
  float isle = seaByIsles(p);
  vec4 box = mix(uCountyBox, uIsleBox, isle);
  vec2 rows = mix(uCountyRows.xy, uCountyRows.zw, isle);
  vec2 t = (p - box.xy) * box.zw * vec2(${n((COUNTY_TEXELS_X - 1) / COUNTY_TEXELS_X)}, rows.x) + vec2(${n(0.5 / COUNTY_TEXELS_X)}, rows.y);
  vec2 d = textureLod(uCountyDepth, t, 0.0).rg;
  return seaInCounty(p) > 0.5 ? d : vec2(1e3, 1.0);
}
/** Distance outside the county's land (0 on it). */
float seaCountyOut(vec2 p) {
  float best = 1e12;
  for (int i = 0; i < ${MAX_COUNTY_LAND}; i++) {
    vec4 r = uCountyLand[i];
    vec2 q = max(max(r.xy - p, p - r.zw), 0.0);
    best = min(best, dot(q, q));
  }
  return sqrt(best);
}
/**
 * The city's shore at a point: x, the depth; y, the metres out from the nearest wall, z, from the land and its sand (both
 * less than 0 inside them, and past the map's edge going on from there); w, 1 over the beach, fading off its ends, and below
 * 0 in the water cut into the land, to -1 in the middle of it.
 */
vec4 seaShoreAt(vec2 p) {
  vec2 t = (p - uShoreBox.xy) * uShoreBox.zw;
  vec2 half_ = ${n(SHORE_CELL / 2)} * uShoreBox.zw;
  vec2 c = clamp(t, half_, 1.0 - half_);
  vec4 s = textureLod(uShore, c, 0.0);
  s.yz += length((t - c) / uShoreBox.zw);
  return s;
}
/** 1 where the surf bands and the swash may run: over the city's beach and off its ends, and round the county, all beach. */
float seaOnBeach(vec2 p, vec4 shore) {
  return max(max(shore.w, seaPacific(p)), seaInCounty(p)) * (1.0 - ${n(LAKE_SURF)} * seaInLake(p));
}
/** The depth at a point (x), and how open the shore there lies, 0..1 (y: the county's; the city's is 1). */
vec2 seaDepthAt(vec2 p, vec4 shore) {
  vec2 county = seaCountyAt(p);
  return vec2(min(shore.x, county.x), county.y);
}
/** The drawn seabed's depth: the sim's near land, falling on along the shelf offshore of the city or the county (seaShelfDepth). */
float seaShelf(vec2 p, float depth, vec4 shore) {
  float reach = mix(1.0, smoothstep(5.0, 7.0, depth), seaPacific(p));
  return depth + reach * ${n(SHELF_SLOPE)} * max(min(shore.z, seaCountyOut(p)) - ${n(SHELF_START)}, 0.0);
}
/** Foam 0..1 round the pilings of the decks in uPilings (the lattice of CityView.buildCoast); px: m per screen pixel. */
float seaPilingFoam(vec2 p, float noise, float px) {
  float best = 1e3;
  for (int i = 0; i < ${MAX_PILING_DECKS}; i++) {
    vec4 d = uPilings[i];
    vec2 h = uPilingSize[i];
    // Along the deck and across it, from its middle.
    vec2 q = vec2(dot(p - d.xy, d.zw), dot(p - d.xy, vec2(-d.w, d.z)));
    if (h.x <= 0.0 || abs(q.x) > h.x + 2.0 || abs(q.y) > h.y + 2.0) continue;
    float last = floor((2.0 * h.x - ${n(PILING_START)} - 1e-3) / ${n(PILING_STEP)});
    float k = clamp(floor((q.x + h.x - ${n(PILING_START)}) / ${n(PILING_STEP)} + 0.5), 0.0, last);
    vec2 c = vec2(${n(PILING_START)} + ${n(PILING_STEP)} * k - h.x, (q.y < 0.0 ? -1.0 : 1.0) * (h.y - ${n(PILING_INSET)}));
    best = min(best, length(q - c));
  }
  float side = best - ${n(PILING_RADIUS)};
  float far = smoothstep(0.03, 0.15, px);
  float width = max(min(0.3 + 0.35 * noise, ${n(PILING_FOAM)}), min(${n(PILING_FOAM_PX)} * px, ${n(PILING_FOAM_FAR)}));
  float pulse = mix(0.75 + 0.25 * sin(uQuayPhase * 1.3 - best * 5.0), 1.0, far);
  return clamp((1.0 - smoothstep(width * 0.55, width, side)) * step(-0.05, side) * pulse * (0.8 + 0.4 * mix(noise, 1.0, far)), 0.0, 1.0);
}
/**
 * The breakers at a point from their phases there (seaSurfPhases, the three summed as one wave of their combined height
 * and phase): x, where the point lies against the nearest crest (0 on it, growing seaward behind it to 0.5, and from
 * -0.5 on the next one's front back up to 0); y, their height in the set (0 in a lull, 1 when all three crest
 * together, and less between the pieces it breaks in along the beach, at z); z, the depth at which a set this high breaks (its height, SURF_SHOAL times the sea's significant
 * half-height at the shelter here, over SURF_GAMMA of the depth), never deeper than SURF_DEPTH[1].
 */
vec3 seaSurfAt(vec3 ph, float z, float shelter) {
  vec2 c = vec2(dot(SURF_W3, cos(ph)), dot(SURF_W3, sin(ph)));
  float u = fract(atan(c.y, c.x) * ${n(1 / (2 * Math.PI))} - 0.25);
  float set = length(c);
  // No wave breaks along the whole beach at once: it rises in pieces some tens of metres long, each breaking at its own depth
  // and dying at its own time (the beats of the breakers' phases, slow against a wave's run in, and whole turns of them, which
  // the phases' wrap leaves alone).
  float beat = uSurfPhase.x - uSurfPhase.y;
  float piece = 0.5 + 0.5 * sin(z * 0.061 + 1.9 * sin(z * 0.019 + 0.7) + beat) * sin(z * 0.027 + 2.1 - (uSurfPhase.y - uSurfPhase.z));
  piece = smoothstep(0.18, 0.72, piece);
  set *= mix(0.3, 1.0, piece);
  return vec3(u < 0.5 ? u : u - 1.0, set, min(${n(SURF_DEPTH[1])}, shelter * seaHalfHeight() * ${n(SURF_SHOAL / SURF_GAMMA)}) * set);
}
/**
 * The surf's whitewater 0..1 where the breakers b (seaSurfAt) are felt e deep (seaSurfDepth) over sand depth deep, one
 * pixel spanning cyc of a wave: a wave that has broken (felt shallower than its set breaks at; its set's height rides in
 * with it, so once broken it stays broken) carries a roller up its front (SURF_ROLLER) and trails foam seaward behind it
 * (SURF_TRAIL), brightest just after it breaks and over a bar, thinner in a rip, and a lace that dies out before the next bore;
 * just before it breaks a thin lip whitens along its crest. Where a pixel spans much of a wave it draws the foam's average.
 */
float seaSurfFoam(vec3 b, float e, float depth, float noise, float cyc) {
  float broken = 1.0 - smoothstep(0.9 * b.z, 1.02 * b.z + 0.02, e);
  float patchy = (noise - 0.5) * 12.0;
  float bore = b.x < 0.0 ? smoothstep(-${n(SURF_ROLLER)}, -0.01, b.x) : exp(-b.x / ${n(SURF_TRAIL)});
  bore *= clamp(1.0 + 0.6 * patchy * smoothstep(0.0, 0.08, b.x), 0.25, 1.2);
  // What a bore leaves behind it lies as lace that thins out seaward and is gone before the next one: never patches strewn
  // over the whole surf.
  float behind = fract(b.x);
  float lingering = 0.32 * exp(-behind * 3.2) * (1.0 - smoothstep(0.45, 0.8, behind)) * clamp(0.75 + 0.5 * patchy, 0.0, 1.0);
  // +1 in a rip, -1 over a bar (seaSurfDepth's stretch of the depth).
  float rip = clamp((e / max(depth, 0.05) - 1.0) * ${n(1 / SURF_BAR)}, -1.0, 1.0);
  float fresh = (0.75 + 0.25 * smoothstep(0.3 * b.z, b.z + 0.01, e)) * clamp(0.75 - 0.3 * rip, 0.0, 1.0);
  // The lulls between the sets are green water.
  float set = smoothstep(0.12, 0.42, b.y);
  float white = broken * set * max(bore * fresh, lingering);
  float lip = (1.0 - smoothstep(0.0, 0.03 + cyc, abs(b.x))) * (1.0 - smoothstep(1.04 * b.z, 1.35 * b.z + 0.01, e)) * (1.0 - broken) * set;
  return mix(max(white, 0.85 * lip), broken * set * 0.35, smoothstep(0.12, 0.35, cyc));
}
/** How much a breaker's shoreward face darkens, 0..1, as it rears up just before it breaks (b = seaSurfAt, as above). */
float seaSurfFace(vec3 b, float e, float cyc) {
  float rearing = (1.0 - smoothstep(1.05 * b.z, 1.7 * b.z + 0.01, e)) * smoothstep(0.95 * b.z, 1.03 * b.z + 0.01, e);
  return rearing * smoothstep(-0.4, -0.22, b.x) * (1.0 - smoothstep(-0.06, -0.01, b.x)) * smoothstep(0.1, 0.35, b.y) * (1.0 - smoothstep(0.12, 0.35, cyc));
}
/** Where the breakers roll in, 1, fading out where the seabed shelves too steeply for them (SURF_SHELVE; sh = seaShelterAt). */
float seaSurfShelve(vec4 sh) {
  return 1.0 - smoothstep(${n(SURF_SHELVE[0])}, ${n(SURF_SHELVE[1])}, length(sh.zw));
}
/**
 * Foam 0..1: the surf's whitewater over the beach (seaSurfFoam, where the breakers b are felt e deep, a pixel spanning
 * cyc of a wave), on a steep shore a wash pulsing at the waterline instead, the swash running up the sand and back
 * with the breakers that reach it (seaSwash), a pulsing strip along the quay walls, and rings round the pilings (sh:
 * seaShelterAt; px: m per screen pixel). Where the shore lies less than open (seaDepthAt) the wash is narrower, fainter and in pieces.
 */
float seaFoam(vec2 p, vec4 shore, float depth, float open, vec4 sh, vec3 b, float e, float noise, float sea, float px, float cyc, float deep) {
  // Where deep (SeaWave.deep) none of the beach's foam can show, and the quay's ends within 1.5 m of the wall.
  float beach = 0.0;
  if (deep < 0.5) {
    float onBeach = seaOnBeach(p, shore);
    float shelve = seaSurfShelve(sh);
    float surge = seaSwash(uSurfPhase + noise * 1.5, p.y);
    // The whitewater dissolves 4-8 m out (0.12-0.22 m deep), short of the swash, so the two never merge into a sheet and the
    // foam at the waterline stays a band that hugs it.
    float surf = seaSurfFoam(b, e, depth, noise, cyc) * shelve * smoothstep(${n(SURF_BAND_FADE[0])}, ${n(SURF_BAND_FADE[1])}, depth);
    float reach = mix(0.2, 1.0, open);
    // Against the western cliffs the swell breaks wider, and hangs there torn.
    float cliff = seaPacific(p);
    float band = (0.4 + 0.3 * sea) * mix(reach, (0.9 + 2.9 * smoothstep(0.35, 0.65, noise)) * (0.75 + 0.5 * surge), cliff);
    float wash = (1.0 - shelve) * (1.0 - smoothstep(0.05 * reach, band, depth)) * (0.35 + 0.5 * surge);
    // The swash surges up the sand and draws back with the breakers: seaward of the waterline its threads thin out as the
    // sand's do behind the front (surfaces.ts FS_SAND, the same cover at depth 0), so no line shows where the two meet.
    float swash = swashCover(0.7 + 2.4 * seaSwash(uSurfPhase, p.y) + depth * ${n(BEACH_W / SAND_DROP)}) * (1.0 - smoothstep(0.0, (0.1 + 0.1 * sea) * (0.65 + 0.6 * surge), depth));
    float pieces = mix(0.6 * smoothstep(-0.1, 0.7, (noise - 0.5) * 12.0), 1.0, open);
    beach = clamp((max(surf, wash) * (0.95 + 0.25 * sea) + swash) * onBeach * pieces, 0.0, 1.0);
  }
  float d = shore.y;
  float quay = 0.0;
  if (deep < 0.5 || d < ${n(QUAY_FOAM_REACH)}) {
    float width = 0.5 + 1.0 * smoothstep(0.3, 0.7, noise);
    float pulse = 0.8 + 0.2 * sin(uQuayPhase + (p.x + p.y) * 0.21);
    quay = (1.0 - smoothstep(width * 0.4, width, d)) * step(1e-3, d) * pulse * (0.85 + 0.3 * sea) * (0.75 + 0.5 * noise);
  }
  return clamp(max(max(beach, quay), seaPilingFoam(p, noise, px)), 0.0, 1.0);
}
/**
 * The sea's albedo by depth: the wet sand through the water over it, lost red first (BED_EXTINCTION), into the shallows' own green, the material's own colour (mid)
 * by 3 m, then the dark open-water body by 9 m (the quays' 7 m water is most of the way there) and the darker
 * offshore one as the drawn shelf falls away (seaShelf).
 */
#if defined(SEA_FRAGMENT) && defined(USE_NORMALMAP)
vec2 seaEddy(vec2 uv);
#endif
vec3 seaShallows(vec3 mid, float depth, vec2 p, vec4 shore) {
  if (seaOpal(p) > 0.5) {
    float d = max(0.0, depth);
    vec3 basin = mix(${vec3Glsl(OPAL_FLOUR)}, ${vec3Glsl(OPAL_TROUGH)}, smoothstep(5.0, 32.0, d));
    vec3 flour = mix(basin, ${vec3Glsl(OPAL_SHALLOW)}, exp(-0.34 * d));
    // Fine rock flour fans out from the falls. Follow the current round the
    // submerged ridge, with a feathered, slowly drifting mixing boundary.
    vec2 q = p - vec2(${n(OPAL_FALLS.x)}, ${n(OPAL_FALLS.impactZ)});
    float run = max(0.0, q.y);
    q.x += smoothstep(0.0, 59.0, run) * (14.0 + 7.0 * sin(run * 0.061));
#if defined(SEA_FRAGMENT) && defined(USE_NORMALMAP)
    vec2 drift = 0.023 * sin(6.283185 * uFoamDrift);
    q += seaEddy(vec2(q.x, q.y * 0.65) * 0.003 - drift) * (6.0 + 0.18 * run);
#endif
    float edge = abs(q.x) / (8.0 + 0.42 * run);
    float plume = (1.0 - smoothstep(0.06, 1.0, edge)) * (1.0 - smoothstep(0.0, 107.0, q.y));
    flour = mix(flour, ${vec3Glsl(OPAL_PLUME)}, 0.56 * plume * plume);
    return mix(flour, ${vec3Glsl(OPAL_BED)}, exp(-2.2 * d));
  }
  // The beach's sand drops off along the shore's line, seven metres in twenty-five. The colour goes by a gentler bed off it, some
  // six metres in a hundred, sand lying farther out here than there, so that turquoise turns to blue over a hundred metres.
  float shelf = seaShelf(p, depth, shore);
  float out_ = p.x > uShoreBeach.x ? max(shore.z, 0.0) : 0.0;
  float fall = 0.055 + 0.018 * sin(p.y * 0.021 + out_ * 0.012) + 0.014 * sin(p.y * 0.053 + 1.3 + out_ * 0.03) + 0.0001 * out_;
  float bed = ${n(WATER_Y - CURB_H + SAND_DROP)} + out_ * fall;
  float off = step(0.001, out_) * smoothstep(-20.0, 20.0, p.y - uShoreBeach.y) * smoothstep(-20.0, 20.0, uShoreBeach.z - p.y);
  shelf = mix(shelf, min(shelf, bed), off);
  depth = mix(depth, min(depth, bed), off);
  // Inside Lake Collines's box (its water lies in holes in the land; the box holds no sea) the water is fresh: greener and darker, over mud.
  float lake = seaInLake(p);
  vec3 c = mix(mix(uShallow, ${vec3Glsl(LAKE_SHALLOW)}, lake), mix(mid, ${vec3Glsl(LAKE_MID)}, lake), smoothstep(0.0, 3.0, depth));
  // Overlapping ramps, so the colour keeps darkening steadily with depth rather than pausing between them.
  c = mix(c, uSeaDeep, smoothstep(3.0, 9.0, shelf));
  c = mix(c, uSeaAbyss, smoothstep(9.0, 30.0, shelf));
  return mix(c, mix(uSandTint, ${vec3Glsl(LAKE_MUD)}, lake), exp(-max(depth, 0.0) * vec3(${BED_EXTINCTION.map(n).join(', ')})));
}
`;

/**
 * The sea's direct light, in place of three's RE_Direct_Physical: a Beckmann specular lobe, the Gaussian slopes of a
 * wind-blown sea (Cox and Munk) that end where GGX's long tails would spread a low sun across the whole sea, capped at
 * SEA_GLINT_MAX; three's Lambert diffuse for the water body under it; and the glow through the crests (seaGlow, set
 * by the patch per fragment) for an eye that looks towards the light.
 */
const SEA_DIRECT_GLSL = /* glsl */ `
float seaGlow;
void RE_Direct_Sea( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
  float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
  vec3 halfDir = normalize( directLight.direction + geometryViewDir );
  float dotNH = saturate( dot( geometryNormal, halfDir ) );
  float F = F_Schlick( ${n(SEA_F0)}, 1.0, saturate( dot( geometryViewDir, halfDir ) ) );
  float alpha = pow2( material.roughness );
  float a2 = pow2( alpha );
  float c2 = max( dotNH * dotNH, 1e-4 );
  float D = exp( ( c2 - 1.0 ) / ( a2 * c2 ) ) / ( PI * a2 * c2 * c2 );
  vec3 irradiance = dotNL * directLight.color;
  reflectedLight.directSpecular += min( irradiance * F * V_GGX_SmithCorrelated( alpha, dotNL, dotNV ) * D, vec3( ${n(SEA_GLINT_MAX)} ) );
  reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - F );
  float through = pow4( saturate( dot( - geometryViewDir, directLight.direction ) ) );
  reflectedLight.directDiffuse += directLight.color * vec3( ${CREST_GLOW.map(n).join(', ')} ) * through * seaGlow;
}
#define GTA7_ALL_SIDES
#undef RE_Direct
#define RE_Direct RE_Direct_Sea
`;

/**
 * The sky along the sea's reflected ray, as bright as the sky dome draws it (uSkyLift): the environment map less most
 * of its sun's glow (SKY_SUN_GLOW) and regraded from the horizon up as the dome grades it (uSkyTop, uSkyHorizon), or without
 * one the analytic sky graded as the dome grades it (uSkyI too); by night in the night sky's blue (SEA_NIGHT_SKY); with
 * a share of the dome's night glows (SKY_GLOW_FALL, SEA_NIGHT_GLOW), the city's broken into its lights (CITY_STREAKS),
 * its moon halo drawn out into a path (SKY_MOON_HALO, SEA_MOON_PATH) and its sun glow (SKY_SUN_HALO) on top. A ripple turned away from the eye
 * reflects the face of the next wave rather than the sky under the horizon, which the map holds as a dark haze: the ray
 * folds back up, so grazing water shows the bright horizon sky and never dark blotches.
 */
/**
 * What still water mirrors along the world ray `r` from `p`: the far bank out of the last frame (waterMirror.ts), where
 * the ray meets the quay or, over its top, the fronts behind it, or far out past any wall, where parallax no longer
 * tells; `sky` where that frame does not reach. Three reads up the wall, as far apart as the ripples there would smear it.
 */
const SEA_BANK_GLSL = /* glsl */ `
uniform sampler2D uBankTex;
uniform mat4 uBankView;
uniform float uBankOn;
${BANK_READ_GLSL}
#ifdef SEA_NEAR
// Across open water there is no single wall to mirror. Project one point along the reflected ray
// into the previous view, then move along the ray to the forward depth found there. Reject close
// foreground objects, offscreen rays and silhouettes where the two depths disagree.
vec3 seaCoast( vec3 p, vec3 r, vec3 sky, float footprint ) {
  vec4 origin = uBankView * vec4( p, 1.0 );
  vec4 ray = uBankView * vec4( r, 0.0 );
  if ( ray.w <= 0.23 || origin.w < 0.0 || r.y > 0.8 ) return sky;
  float lod = clamp( log2( 1.0 + footprint ) * 0.68, 1.12, 2.7 );
  // The sky with its own clouds, where the last frame shows that much of it: behind a mirrored ridge the plain gradient
  // stood as a dark sheet, and the ridge ended in it as if cut out.
  float low = ( 1.0 - smoothstep( 14.0, 32.0, cameraPosition.y ) ) * ( 1.0 - smoothstep( 0.45, 0.8, r.y ) );
  vec2 above = ray.xy / ray.w * 0.5 + 0.5;
  vec2 rim = abs( above - 0.5 );
  vec4 seen = textureLod( uBankTex, above, lod );
  if ( seen.a > - 10.0 ) sky = mix( sky, seen.rgb, 0.92 * low * ( 1.0 - smoothstep( 0.38, 0.5, max( rim.x, rim.y ) ) ) );
  vec4 probe = origin + ray * 160.0;
  vec2 uv = probe.xy / probe.w * 0.5 + 0.5;
  float metres = textureLod( uBankTex, uv, 0.0 ).a;
  if ( metres <= origin.w + 5.0 ) return sky;
  vec4 hit = origin + ray * ( ( metres - origin.w ) / ray.w );
  vec2 st = hit.xy / metres * 0.5 + 0.5;
  vec4 land = textureLod( uBankTex, st, 0.0 );
  vec2 edge = abs( st - 0.5 );
  float confidence = ( 1.0 - smoothstep( 0.435, 0.50, max( edge.x, edge.y ) ) )
    * smoothstep( 5.0, 19.0, land.a - origin.w )
    * ( 1.0 - smoothstep( 0.33, 0.68, abs( land.a - metres ) / max( land.a, metres ) ) )
    * low;
  // Test depths at full resolution, but average the colour over the patch the ripple reflects.
  // A single bright window otherwise skips from crest to crest with every camera movement.
  vec3 reflected = textureLod( uBankTex, st, lod ).rgb;
  return mix( sky, reflected, 0.87 * confidence );
}
#endif
vec3 seaBank( vec3 p, vec3 r, vec3 sky ) {
  if ( uBankOn < 0.5 ) return sky;
  // To the wall the ray meets first, as far at each step as no wall is nearer (at most BANK_STEPS), then to the fronts behind it.
  float flat2 = length( r.xz ) + 1e-4;
  float t = 0.0;
  float d = 1.0;
  for ( int i = 0; i < ${BANK_STEPS} && d > 0.4; i ++ ) {
    d = seaShoreAt( p.xz + r.xz * t ).y;
    t += max( d, 0.0 ) / flat2;
  }
  t += ${n(BANK_BACK)} / flat2 * smoothstep( ${n(BANK_TOP - 0.3)}, ${n(BANK_TOP + 0.3)}, r.y * t );
  vec4 sum = vec4( 0.0 );
  for ( int i = - 1; i <= 1; i ++ ) sum += bankRead( p + ( r + vec3( 0.0, float( i ) * 0.022, 0.0 ) ) * t );
  return ( sum.rgb + sky * ( 3.0 - sum.a ) ) / 3.0;
}
`;

// In Cathedral Reach the ambient sky comes through two arches. Follow the long curves of
// cavernLip, softening over the short steps in the rock. The grid map has no western strait.
const SEA_VAULT_GLSL = /* glsl */ `
float seaRoofAt( vec2 p ) {
  if ( uSeaShelterBox.x > ${n(CAVERN_TUNNEL.minX)} ) return 0.0;
  if ( p.x > ${n(GROTTO_BOX.minX)} && p.x < ${n(GROTTO_BOX.maxX)} && p.y > ${n(GROTTO_BOX.minZ)} )
    return 1.0 - smoothstep( ${n(GROTTO_MOUTH.z - 3)}, ${n(GROTTO_MOUTH.z + 2)}, p.y );
  if ( abs( p.x + 3192.0 ) > 56.0 || abs( p.y + 182.0 ) > 124.0 ) return 0.0;
  float u = p.x + 3192.0;
  float north = -281.0 + 6.0 * sin( u * 0.09 ) - 0.18 * u;
  float south = -83.0 + 10.0 * cos( u * 0.069 ) - 0.11 * u;
  return smoothstep( -6.0, 16.0, min( p.y - north, south - p.y ) ) * ( 1.0 - smoothstep( 46.0, 56.0, abs( u ) ) );
}
// Scattered light in the pool and pinpoints of amber reflected in its ripples.
vec3 opalPool( vec2 p ) {
  vec2 q = p - vec2(-2431., -74.);
  vec2 cove = p - vec2(-2442., -78.);
  vec2 post = p - vec2(-2438.2, -75.6);
  float glow = 1.0 / (1. + 0.049 * dot(q,q));
  float seep = 1. / (1. + 0.21 * dot(cove,cove));
  // The shore lookup stores the mountain above the water, so approximate the
  // roll of the submerged shelf separately here. Wrap at whole turns.
  float shore = 1. - smoothstep(-0.6,4.8,p.y+79.45-0.12*q.x+4.4*(1.-smoothstep(-10.,-1.,q.x)));
  float t = uQuayPhase;
  vec2 u = q * vec2(2.94, 3.79);
  u += 0.7 * sin(0.64 * u.yx + sin(u * 0.82) + vec2(t, -t));
  float focus = sin(u.x + 0.53 * sin(u.y + t)) + sin(u.y - 0.87 * cos(u.x - t));
  float caustic = 0.26 * cos(focus*2.) + pow(max(0.,1. - abs(focus)*1.62),3.);
  float light = 0.2 + glow + 1.43 * seep + 0.49 * shore;
  float shade = smoothstep(1.58,3.5,length(post*vec2(1.,0.81)));
  vec3 under = mix(vec3(0.001,0.041,0.058),vec3(0.033,0.136,0.122),shore);
  return vec3(0.0014,0.006,0.009) + under * light * shade * (1. + (0.21 + shore * 0.42 + seep * 0.56) * caustic);
}
float opalReflection( vec3 toLight, vec3 ray ) {
  float miss = max(1. - dot(normalize(toLight), ray), 0.);
  return (0.6 / (1. + 120. * miss) + 7. / (1. + 8500. * miss)) / (1. + 0.007 * dot(toLight, toLight));
}
// Project the reflection ray onto the nearer arch in its direction. Outside it the
// sky lookup sees shaded stone. Screen-space reflections still take precedence.
vec3 seaVault( vec2 p, vec3 ray, float cover, float night, vec3 sky ) {
  if ( p.x > ${n(GROTTO_BOX.minX)} ) {
    vec3 q = vec3(p.x + 2430., -1., p.y + 80.);
    vec3 vault = vec3(0.003,0.019,0.034) * (1.15 - 0.76 * abs(ray.y));
    if (p.y < -64.) {
      // Sample the wall around the lagoon in the direction of reflection.
      // Small changes in ripple angle stretch the calcite into wavering bands.
      vec2 dir = ray.xz;
      float b = dot(q.xz,dir);
      float a = max(dot(dir,dir),0.001);
      float t = (sqrt(max(0.,b*b + a * (182. - dot(q.xz,q.xz))))-b) / a;
      vec3 wall = q + ray * min(t, (10.-q.y)/max(ray.y,0.02));
      float band = sin(1.8*wall.x + wall.z + 2.6*sin(2.8*wall.y + 0.7*wall.z));
      float glint = smoothstep(0.43,0.97,band) + 0.17;
      float wet = 1. - smoothstep(-1.,5.,wall.y);
      vault += vec3(0.012,0.12,0.145) * glint * (0.12 + wet);
      float amber = opalReflection(vec3(-5.3,1.6,-2.8) - q, ray) +
          opalReflection(vec3(5.7,2.1,-3.5) - q, ray) +
          opalReflection(vec3(-0.8,3.8,-6.5) - q, ray);
      vault += amber * vec3(1.,0.39,0.072);
    }
    if ( p.y > -61. && ray.z > 0. ) {
      vec2 arch = vec2(p.x + 2450., -1.) + ray.xy * max(-49. - p.y, 0.) / ray.z;
      vault = mix(vault, sky, 1. - smoothstep(2.2, 3.7, length(arch)));
    }
    return mix(sky, vault, cover);
  }
  float t = max( 0.0, ray.z > 0.0 ? -76.0 - p.y : p.y + 280.0 ) / max( abs( ray.z ), 0.015 );
  vec2 q = ( vec2( p.x + 3193.0, 0.0 ) + ray.xy * t ) / vec2( 38.0, 29.0 );
  vec3 stone = vec3( 0.033, 0.052, 0.059 ) * ( 1.0 - night * 0.87 );
  return mix( sky, stone, cover * smoothstep( 0.67, 1.39, dot( q, q ) ) );
}
`;

const SEA_SKY_GLSL = /* glsl */ `
${DUSK_SKY_GLSL}
${AURORA_REFLECTION}
${SEA_VAULT_GLSL}
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform float uSkyI;
uniform vec3 uSkySun;
uniform vec3 uSkySunDir;
uniform vec3 uSkySunHalo;
uniform float uSkyLift;
uniform vec3 uMapTop;
uniform vec3 uMapHorizon;
uniform vec3 uHorizonSun;
uniform vec3 uHorizonAway;
uniform float uDusk;
uniform vec3 uSkyGlow;
uniform vec3 uCityGlow;
uniform vec2 uCityGlowDir;
uniform vec3 uMoonDir;
uniform float uMoon;
uniform float uNight;
vec3 seaSkyRadiance( vec3 viewDir, vec3 normal, float roughness ) {
  vec3 r = transformDirectionByInverseViewMatrix( reflect( - viewDir, normal ), viewMatrix );
  r.y = abs( r.y );
  // The ray's bearing, defined even straight up (where atan( 0, 0 ) is not).
  vec2 bearingDir = normalize( r.xz + vec2( 1e-5 ) );
  float toCity = max( dot( bearingDir, uCityGlowDir ), 0.0 );
  float toSun = max( dot( r, uSkySunDir ), 0.0 );
  float moonUp = r.y - uMoonDir.y;
  vec3 moonOff = r - uMoonDir;
  float moon = sqrt( max( dot( moonOff, moonOff ) - moonUp * moonUp, 0.0 ) + moonUp * moonUp * ${n(SEA_MOON_PATH.stretch * SEA_MOON_PATH.stretch)} );
  float bearing = atan( bearingDir.y, bearingDir.x ) * ${n(CITY_STREAKS.cells / (2 * Math.PI))};
  float cell = floor( bearing );
  float lights = mix( fract( sin( cell * 12.9898 ) * 43758.5453 ), fract( sin( ( cell + 1.0 ) * 12.9898 ) * 43758.5453 ), smoothstep( 0.0, 1.0, bearing - cell ) );
  vec3 glow = uSkyGlow * ${n(SEA_NIGHT_GLOW.horizon)} * exp( - r.y * ${n(SKY_GLOW_FALL.horizon)} )
    + uCityGlow * ${n(SEA_NIGHT_GLOW.city)} * toCity * toCity * toCity * pow( lights, ${n(CITY_STREAKS.power)} ) * ${n(CITY_STREAKS.gain)} * exp( - r.y * ${n(SKY_GLOW_FALL.city)} )
    + vec3( ${SKY_MOON_HALO.color.map(n).join(', ')} ) * ( ${n(SKY_MOON_HALO.tight.gain)} * exp( - moon * ${n(SKY_MOON_HALO.tight.fall)} ) + ${n(SKY_MOON_HALO.wide.gain)} * exp( - moon * ${n(SKY_MOON_HALO.wide.fall)} ) ) * ${n(SEA_MOON_PATH.gain)} * uMoon
    + uSkySunHalo * ( ${n(SKY_SUN_HALO.tight.gain)} * pow( toSun, ${n(SKY_SUN_HALO.tight.pow)} ) + ${n(SKY_SUN_HALO.wide.gain)} * ( 1.0 - 0.75 * uDusk ) * pow( toSun, ${n(SKY_SUN_HALO.wide.pow)} ) );
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
  // The map's sun glow as the lookup blurs it: a Gaussian lobe of variance 1 / pow per axis, widened by the GGX lobe's
  // 2 alpha^2 and dimmed to keep its light.
  float sunPow = 1.0 / ( ${n(1 / SKY_SUN_GLOW.pow)} + 2.0 * pow4( roughness ) );
  vec3 sun = uSkySun * ${n(SKY_SUN_GLOW.gain * SKY_SUN_GLOW.taken / SKY_SUN_GLOW.pow)} * sunPow * pow( toSun, sunPow );
  // The map grades its sky from the horizon colour by smoothstep( 0, 0.6, h ), the dome by pow( h, 0.55 ): a few degrees
  // up the map is still the horizon's colour where the dome has turned towards its top; and the map's own colours lean
  // to white at dusk, for the streets' light (uMapTop, uMapHorizon). Regraded as the dome draws it,
  // up to some 20 degrees: higher, the map has reached its top colour while the dome still holds some of the horizon's,
  // and the ratio of a near-black channel would multiply the clouds and the sun's glow several times over.
  float warm = clamp( 0.5 + 0.5 * dot( bearingDir, normalize( uSkySunDir.xz + vec2( 1e-5 ) ) ), 0.0, 1.0 );
  vec3 clear = mix( mix( uSkyHorizon, uSkyTop, pow( r.y, 0.55 ) ), gta7DuskSky( uHorizonSun, uHorizonAway, uSkyTop, warm, r.y ), uDusk );
  vec3 dome = mix( clear / max( mix( uMapHorizon, uMapTop, smoothstep( 0.0, 0.6, r.y ) ), vec3( 1e-4 ) ), vec3( 1.0 ), smoothstep( 0.3, 0.5, r.y ) );
  vec3 sky = max( textureCubeUV( envMap, envMapRotation * r, roughness ).rgb - sun, 0.0 ) * dome * envMapIntensity;
#else
  vec3 sky = mix( uSkyHorizon, uSkyTop, pow( r.y, 0.55 ) ) * uSkyI;
#endif
  sky = mix( sky, dot( sky, vec3( 0.2126, 0.7152, 0.0722 ) ) * vec3( ${SEA_NIGHT_SKY.map(n).join(', ')} ), smoothstep( ${n(LAST_LIGHT[0])}, ${n(LAST_LIGHT[1])}, uNight ) );
  return sky * uSkyLift + glow + auroraReflection(r);
}
`;

/**
 * The whitecaps on the waves' crests, 0..1 (WHITECAP_STEEP), from the crests' compression here (steep), the spread of
 * what the pixel cannot show of it (spread) and where every crest meets (most; seaWave): broken into patches by the foam
 * noise and lace, every threshold widened by what one pixel spans of its input (WHITECAP_SPREAD), and softened, as a
 * pixel grows past their size (px: m per pixel), into a faint even cover as thick as the sea's tallest crests break.
 * fwidth needs the calls in uniform control flow: never call it under a branch that varies per pixel.
 */
const SEA_CREST_GLSL = /* glsl */ `
float seaWhitecap(float steep, float spread, float most, float noise, float lace, float px) {
  // The noise and lace are ripple slopes, a few hundredths either side of 0.5: stretched to about -1..1.
  float patchy = (noise - 0.5) * 12.0;
  float fine = (lace - 0.5) * 8.0 * (1.0 - smoothstep(${n(WHITECAP_LACE_PX[0])}, ${n(WHITECAP_LACE_PX[1])}, px));
  float x = steep + 0.05 * patchy;
  float wx = fwidth(x) + ${n(WHITECAP_SPREAD)} * sqrt(spread);
  float cap = smoothstep(${n(WHITECAP_STEEP[0])} - wx, ${n(WHITECAP_STEEP[1])} + wx, x) * smoothstep(${n(WHITECAP_MOST[0])}, ${n(WHITECAP_MOST[1])}, most);
  // Holes open in the lace where the cap thins out, and its thin edges let the water show through.
  float y = fine + cap - 0.6;
  float wy = fwidth(y);
  cap *= smoothstep(-0.4 - wy, 0.6 + wy, y);
  return 0.75 * mix(cap, 0.08 * smoothstep(${n(WHITECAP_STEEP[0])}, ${n(WHITECAP_STEEP[1])}, 0.6 * most), smoothstep(0.6, 2.5, px));
}
`;

/**
 * CPU twin of seaTileCubic along one axis: for a point `st` texels into the tile (texel k's centre at k + 0.5), the two
 * bilinear taps' positions (in the same texels) and weights that sum the cubic B-spline of the four texels round it.
 */
export function rippleCubicTaps(st: number): { p0: number; p1: number; g0: number; g1: number } {
  const s = st - 0.5;
  const i = Math.floor(s);
  const f = s - i;
  const w0 = (1 - f) ** 3 / 6;
  const w1 = (4 - 6 * f * f + 3 * f * f * f) / 6;
  const w3 = (f * f * f) / 6;
  const g0 = w0 + w1;
  return { p0: i - 0.5 + w1 / g0, p1: i + 1.5 + w3 / (1 - g0), g0, g1: 1 - g0 };
}

/**
 * The ripple tile (the material's normalMap, WATER_TILE texels square) read smoothly however near it is seen.
 * seaTileCubic(uv, gx, gy): its cubic B-spline at uv from four bilinear taps (each tap's weights make the bilinear
 * filter sum two texels in the spline's proportion), with the pixel's UV steps gx, gy so a tap that is minified one way
 * still filters that way. seaTile(uv): the tile, as that cubic where a pixel spans less than a texel (RIPPLE_CUBIC_TEXELS),
 * else as the one filtered tap it always was (the cubic's four taps in place of it, not on top). seaTileNear(uv, cubic):
 * the tile, as the cubic by the share cubic (for the tile's slow samples, magnified everywhere). Call them in uniform
 * control flow (their derivatives), or behind a test at whose edge their weight is nought. Compiled only into High's program (SEA_NEAR, see patchSeaMaterial): elsewhere both
 * are the one bilinear read, so Medium's and Low's shaders are as they were.
 */
const SEA_TILE_GLSL = /* glsl */ `
uniform float uSeaNear;
#ifdef SEA_NEAR
vec4 seaTileCubic( vec2 uv, vec2 gx, vec2 gy ) {
  vec2 st = uv * ${n(WATER_TILE)} - 0.5;
  vec2 i = floor( st );
  vec2 f = st - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = ( 1.0 - 3.0 * f + 3.0 * f2 - f3 ) / 6.0;
  vec2 w1 = ( 4.0 - 6.0 * f2 + 3.0 * f3 ) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = 1.0 - g0;
  vec2 p0 = ( i - 0.5 + w1 / g0 ) * ${n(1 / WATER_TILE)};
  vec2 p1 = ( i + 1.5 + w3 / g1 ) * ${n(1 / WATER_TILE)};
  return g0.y * ( g0.x * textureGrad( normalMap, p0, gx, gy ) + g1.x * textureGrad( normalMap, vec2( p1.x, p0.y ), gx, gy ) )
    + g1.y * ( g0.x * textureGrad( normalMap, vec2( p0.x, p1.y ), gx, gy ) + g1.x * textureGrad( normalMap, p1, gx, gy ) );
}
vec4 seaTileNear( vec2 uv, float cubic ) {
  vec2 gx = dFdx( uv );
  vec2 gy = dFdy( uv );
  if ( cubic >= 1.0 ) return seaTileCubic( uv, gx, gy );
  vec4 c = textureGrad( normalMap, uv, gx, gy );
  if ( cubic > 0.0 ) c = mix( c, seaTileCubic( uv, gx, gy ), cubic );
  return c;
}
vec4 seaTile( vec2 uv ) {
  float texels = ${n(WATER_TILE)} * sqrt( min( dot( dFdx( uv ), dFdx( uv ) ), dot( dFdy( uv ), dFdy( uv ) ) ) );
  return seaTileNear( uv, 1.0 - smoothstep( ${n(RIPPLE_CUBIC_TEXELS[0])}, ${n(RIPPLE_CUBIC_TEXELS[1])}, texels ) );
}
#else
#define seaTile( uv ) texture2D( normalMap, uv )
#define seaTileNear( uv, cubic ) texture2D( normalMap, uv )
#endif
`;

/**
 * Patches the sea's (already ripple-patched) standard material: world-anchored ripple UVs (the mesh follows the
 * camera), vertex displacement scaled by uDisplace (sheltered and shoaled in seaDisplace), the ripples warped and their
 * strength modulated by low-frequency samples of the ripple tile itself and by the sea state, a third, fourth and fifth
 * ripple layer, every layer faded out with distance into the roughness (RIPPLE_FADE), the wave slopes added to the
 * ripple normal, the shallows' colour and foam, water's reflectance (SEA_F0), its direct light (SEA_DIRECT_GLSL) and the sky
 * it reflects (SEA_SKY_GLSL; `sky`, the analytic sky's colours). Three's lighting then splits each pixel by
 * Fresnel between the dark body looking down and the sky towards the horizon. Only uniforms change at runtime: the
 * grid on or off and the sea state never rebuild the program. The near detail (SEA_NEAR: the cubic ripple tile and the
 * shallows' bed) is compiled into High's program only, so Medium's and Low's read the tile as they did.
 */
export function patchSeaMaterial(mat: THREE.MeshStandardMaterial, u: SeaUniforms, sky: SeaSky): void {
  const ripples = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  const c = RIPPLE_C;
  const cScale = RIPPLE_A_TILE / c.tile;
  const d = RIPPLE_D;
  const e = RIPPLE_E;
  const eScale = RIPPLE_A_TILE / e.tile;
  /** GLSL: 1 for the layer with this tile (m) while the pixel's footprint seaPx is small against it, fading to 0. */
  const kept = (tile: number) => `( 1.0 - smoothstep( ${n(RIPPLE_FADE[0] * tile)}, ${n(RIPPLE_FADE[1] * tile)}, seaPx ) )`;
  mat.onBeforeCompile = (shader, renderer) => {
    ripples(shader, renderer);
    Object.assign(shader.uniforms, u);
    Object.assign(shader.uniforms, { uSkyTop: sky.top, uSkyHorizon: sky.horizon, uSkyI: sky.intensity });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SEA_WAVES_GLSL}\n${SHORE_GLSL}\nattribute vec2 aEdge;\nvarying vec2 vSeaXZ;`)
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
  vec4 seaBase = modelMatrix * vec4( position, 1.0 );
  vSeaXZ = seaBase.xz;
#ifdef USE_NORMALMAP
  // The ripple tile is anchored to the world (one plane 6 km across had UV 0..1), not to the moving mesh.
  vNormalMapUv = ( normalMapTransform * vec3( seaBase.x / 6000.0 + 0.5, 0.5 - seaBase.z / 6000.0, 1.0 ) ).xy;
#endif`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += uDisplace * seaDisplaceEdge( seaBase.xz, aEdge );');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <fog_fragment>', '#define GTA7_SEA\n#include <fog_fragment>')
      .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>
#ifdef USE_NORMALMAP
vec2 seaEddy(vec2 uv) {
  return textureLod(normalMap, uv, 2.0).xy - 0.5;
}
#endif
${SEA_TILE_GLSL}`)
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n#define SEA_FRAGMENT\n${SEA_WAVES_GLSL}\n${SHORE_GLSL}\n${SEA_SKY_GLSL}\n${SEA_BANK_GLSL}\n${SEA_CREST_GLSL}\n#ifdef SEA_NEAR\n${foamLaceGlsl(2)}\n#else\n${foamLaceGlsl(1)}\n#endif\nuniform float uSeaSkip;\nvarying vec2 vSeaXZ;`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${SEA_DIRECT_GLSL}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n  material.specularColor = vec3( ${n(SEA_F0)} );\n  material.specularColorBlended = material.specularColor;`)
      .replace(
        '#include <lights_fragment_maps>',
        `#if defined( RE_IndirectDiffuse ) && defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
  iblIrradiance += getIBLIrradiance( geometryNormal );
#endif
#ifdef RE_IndirectSpecular
  // Inland water is calmer and carries less of the bright sky column than open sea. Without this
  // separation Lake Collines turns into a white, noisy mirror at sunset instead of reading as a deep
  // freshwater body.
  vec3 seaMirrored = seaSkyRadiance( geometryViewDir, geometryNormal, material.roughness ) * mix( 1.0, 0.56, lake );
  if ( seaRoof > 0.0 ) {
    vec3 ray = transformDirectionByInverseViewMatrix( reflect( -geometryViewDir, geometryNormal ), viewMatrix );
    seaMirrored = seaVault( vSeaXZ, ray, seaRoof, uNight, seaMirrored );
  }
#ifdef SEA_NEAR
  float seaFootprint = length( fwidth( geometryNormal.xy ) ) * float( textureSize( uBankTex, 0 ).y );
#endif
  if ( uBankOn > 0.5 && (seaRoof < 1.0 || vSeaXZ.x < ${n(GROTTO_BOX.minX)}) ) {
    vec3 seaR = transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
    vec3 surface = vec3( vSeaXZ.x, ${n(WATER_Y)}, vSeaXZ.y );
    vec3 openSky = seaMirrored;
#ifdef SEA_NEAR
    if ( seaStill < 1.0 && cameraPosition.y < 32.0 ) {
      // Calm swells carry the distant skyline. Smaller ripples still catch the full sky and sun.
      vec3 eye = transformDirectionByInverseViewMatrix( geometryViewDir, viewMatrix );
      float scatter = mix( 0.5, 1.0, smoothstep( 0.31, 0.9, uSeaAmp ) );
      vec3 coastRay = normalize( mix( eye * vec3( -1.0, 1.0, -1.0 ), seaR, scatter ) );
      coastRay.y = max( abs( coastRay.y ), 0.01 );
      seaMirrored = seaCoast( surface, coastRay, openSky, seaFootprint );
    }
#endif
    seaR.y = max( abs( seaR.y ), 0.01 );
    if ( seaStill > 0.0 ) seaMirrored = mix( seaMirrored, seaBank( surface, seaR, openSky ), seaStill );
  }
  radiance += seaMirrored;
  // The ripples faded into the roughness blur the sky they mirror but do not dim it: drawn as normals near the camera,
  // the same slopes reflect by Schlick's Fresnel, unmasked, so the far sea is weighed at the water's own roughness too.
  material.dfg = texture2D( dfgLUT, vec2( ${n(SEA_ROUGHNESS)}, dotNVms ) ).rg;
#endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  float seaRoof = seaRoofAt( vSeaXZ );
  vec4 seaShore = seaShoreAt( vSeaXZ );
  vec2 seaDepthOpen = seaDepthAt( vSeaXZ, seaShore );
  vec4 seaSh = seaShelterAt( vSeaXZ );
  float seaDepth = mix( seaDepthOpen.x, seaSh.y, seaPacific(vSeaXZ) );
  // The city beach's waterline bends (shoreBay): short of it the sea is not drawn and the wet sand under it shows.
  float seaBay = shoreBay( vSeaXZ.y ) * max( seaShore.w, 0.0 ) * ( 1.0 - smoothstep( 0.0, 1.5, seaDepth ) );
  if ( seaBay > 0.0 && seaDepth < seaBay ) discard;
  seaDepth -= seaBay;
  float lake = seaInLake( vSeaXZ );
  // Metres of water per screen pixel.
  float seaPx = length( fwidth( vSeaXZ ) );
#ifdef SEA_NEAR
  // How much of the tile's slow samples (the foam's noise, the ripples' warp and strength) are read as cubics.
  float seaSlowCubic = 1.0 - smoothstep( ${n(RIPPLE_CUBIC_NEAR_PX[0])}, ${n(RIPPLE_CUBIC_NEAR_PX[1])}, seaPx );
#endif
  float seaFoamAmt = 0.0;
  SeaWave seaW = seaWave( vSeaXZ, dFdx( vSeaXZ ), dFdy( vSeaXZ ), uSeaSkip * step( ${n(SURF_REACH)}, seaDepth ) );
  // How far the water lies still here (and is not the beaches', nor the lake's, which has its own look): out from the walls it
  // turns into the open sea, whatever its shelter.
  float seaStill = ( 1.0 - smoothstep( ${n(STILL_SHELTER[0])}, ${n(STILL_SHELTER[1])}, seaSh.x ) ) * ( 1.0 - lake ) * ( 1.0 - smoothstep( ${n(STILL_OUT[0])}, ${n(STILL_OUT[1])}, seaShore.y ) )
    * ( 1.0 - max( seaShore.w, seaInCounty( vSeaXZ ) * ( 1.0 - smoothstep( ${n(STILL_SHOAL[0])}, ${n(STILL_SHOAL[1])}, seaDepth ) ) ) );
  // The reaches among the western cliffs lie as still, dark over their stones and clear at the edge.
  float seaReach = seaPacific( vSeaXZ ) * ( 1.0 - seaOpal( vSeaXZ ) ) * ( 1.0 - smoothstep( ${n(STILL_SHELTER[0])}, ${n(STILL_SHELTER[1])}, seaSh.x ) );
  seaStill = max( seaStill, 0.85 * seaReach );
  vec3 seaBrk = vec3( 0.0 );
  if ( seaW.deep < 0.5 ) seaBrk = seaSurfAt( seaW.surf, vSeaXZ.y, seaSh.x );
  // How much of a breaker one pixel spans.
  float seaCyc = fwidth( seaW.surf.x ) * ${n(1 / (2 * Math.PI))};
  // Thin crests glow when the eye looks through them into the light; steep ones more.
  seaGlow = saturate( seaW.height ) * saturate( seaW.height ) * ( 0.3 + 0.7 * smoothstep( 0.0, ${n(WHITECAP_STEEP[1])}, seaW.steep ) );
#ifdef USE_NORMALMAP
  {
    vec2 fuv = vSeaXZ * 0.031 + uFoamDrift;
    float seaNoise = seaTileNear( fuv, seaSlowCubic ).x * 0.6 + seaTileNear( fuv * 2.37 + 0.31, seaSlowCubic ).y * 0.4;
    seaFoamAmt = seaFoam( vSeaXZ, seaShore, seaDepth, seaDepthOpen.y, seaSh, seaBrk, seaW.surfDepth, seaNoise, uSeaAmp, seaPx, seaCyc, seaW.deep ) * mix( 1.0, 0.18, max( lake, seaStill ) );
    // The whitewater is a net of threads, pushed about by the ripples' own noise.
    if ( seaFoamAmt > 0.0 ) seaFoamAmt = foamLace( vSeaXZ + ( ( seaNoise - 0.5 ) * 0.9 + uFoamDrift * 6.0 ) * smoothstep( 0.02, 0.25, seaDepth ), seaFoamAmt, seaPx );
    // No whitecap stands in the shallows, and no ripple layer is read where it has faded out (below).
    if ( seaDepth > 0.5 ) {
    float seaLace = seaTile( vSeaXZ * 0.21 + uFoamDrift.yx * 4.0 ).y;
    seaFoamAmt = max( seaFoamAmt, seaWhitecap( seaW.steep, seaW.spread, seaW.most, seaNoise, seaLace, seaPx ) * smoothstep( 0.5, 2.0, seaDepth ) );
    }
  }
#endif
  seaFoamAmt *= 1.0 - 0.78 * seaRoof;
  // A breaker's face darkens as it rears up before it breaks.
  float seaFace = 0.0;
  if ( seaW.deep < 0.5 ) seaFace = ${n(SURF_FACE)} * seaSurfFace( seaBrk, seaW.surfDepth, seaCyc ) * seaSurfShelve( seaSh ) * seaOnBeach( vSeaXZ, seaShore );
  vec3 seaBody = mix( seaShallows( diffuseColor.rgb, seaDepth, vSeaXZ, seaShore ) * ( 1.0 - seaFace ), vec3( ${STILL_BODY.map(n).join(', ')} ), max( seaStill * mix( ${n(STILL_OPEN)}, 1.0, max( - seaShore.w, 0.0 ) ), seaReach * smoothstep( 0.2, 2.4, seaDepth ) ) );
#if defined( USE_NORMALMAP ) && defined( SEA_NEAR )
  {
    // On High the bed shows through the shallows (SEA_BED): the surface's ripples focus the sun into a net of bright
    // lines on it, two drifting samples of the tile whose zero crossings are the lines (whole tiles a wrap of uFoamDrift).
    vec2 bedA = vSeaXZ * ${n(SEA_BED.scale)} + uFoamDrift * 7.0;
    vec2 bedB = mat2( 0.6, -0.8, 0.8, 0.6 ) * vSeaXZ * ${n(SEA_BED.scale * 1.37)} - uFoamDrift.yx * 6.0;
    vec2 bedAx = dFdx( bedA );
    vec2 bedAy = dFdy( bedA );
    vec2 bedBx = dFdx( bedB );
    vec2 bedBy = dFdy( bedB );
    if ( seaDepth > 0.0 && seaDepth < ${n(SEA_BED.depth)} ) {
      float a = seaTileCubic( bedA, bedAx, bedAy ).x * 2.0 - 1.0;
      float b = seaTileCubic( bedB, bedBx, bedBy ).y * 2.0 - 1.0;
      // Where the two nets cross, no brighter than one line (twice it sparkled past the bloom's threshold at noon).
      float lines = min( pow( saturate( 1.0 - abs( a ) * ${n(SEA_BED.sharp)} ), 6.0 ) + pow( saturate( 1.0 - abs( b ) * ${n(SEA_BED.sharp)} ), 6.0 ), 1.0 );
      // Seen through less water the more of it there is, and blurred away as a pixel outgrows the lines.
      float through = exp( - seaDepth * ${n(1 / SEA_BED.clear)} ) * smoothstep( 0.0, 0.04, seaDepth ) * ( 1.0 - smoothstep( 0.02, 0.06, seaPx ) );
      seaBody *= 1.0 + through * ( ${n(SEA_BED.gain)} * lines - ${n(SEA_BED.shade)} );
    }
  }
#endif
  diffuseColor.rgb = mix( seaBody, vec3( 0.82, 0.86, 0.86 ), seaFoamAmt );`,
      )
      .replace('#include <clearcoat_normal_fragment_begin>', '#if defined( USE_NORMALMAP ) && defined( SEA_NEAR )\n#undef texture2D\n#define texture2D texture\n#endif\n#include <clearcoat_normal_fragment_begin>')
      .replace('#include <aomap_fragment>', `#if NUM_DIR_LIGHTS > 0
  // Water is lit through its depth: in the shadow of a pier or a wall it keeps light from the sunlit water round it.
  // The glacial flour also scatters light into the long shadow of the west ridge.
  float seaFill = ${n(SHADE_GLOW)} + 0.32 * seaOpal(vSeaXZ) * smoothstep(1.0, 14.0, seaDepth);
  reflectedLight.directDiffuse = max( reflectedLight.directDiffuse, seaFill * ( 1.0 - seaFoamAmt ) * directionalLights[ 0 ].color * saturate( dot( geometryNormal, directionalLights[ 0 ].direction ) ) * BRDF_Lambert( material.diffuseColor ) );
#endif
  reflectedLight.indirectDiffuse *= 1.0 + ${n(FOAM_SKY_LIFT)} * seaFoamAmt;
  // Light scattered from the night sky fills the dark troughs between the specular highlights.
  // The sheltered canal sees far less sky and Lake Collines retains its own colour.
  float nightSea = uNight * ( 1.0 - seaFoamAmt ) * ( 1.0 - lake ) * ( 1.0 - 0.88 * seaStill );
  float roll = 1.0 - smoothstep( 0.125, 0.85, dot( geometryNormal, geometryViewDir ) );
  vec3 glow = mix( vec3( 0.003, 0.0068, 0.013 ), vec3( 0.010, 0.0063, 0.012 ), uDusk * 0.76 );
  reflectedLight.indirectDiffuse += glow * ( 0.35 + 1.32 * roll ) * ( 1.36 * nightSea );
  if ( seaRoof > 0.0 ) {
    if ( vSeaXZ.x > ${n(GROTTO_BOX.minX)} ) {
      reflectedLight.directDiffuse *= 1. - seaRoof;
      reflectedLight.directSpecular *= 1. - seaRoof;
      reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, opalPool(vSeaXZ), seaRoof);
    } else {
    reflectedLight.directDiffuse *= 1.0 - 0.91 * seaRoof;
    reflectedLight.directSpecular *= 1.0 - 0.99 * seaRoof;
    reflectedLight.indirectDiffuse *= 1.0 - 0.48 * seaRoof;
    // Blue light scattered through the cut keeps the hull against the water at short range.
    reflectedLight.indirectDiffuse += vec3( 0.004, 0.018, 0.025 ) * seaRoof * ( 1.0 - 0.91 * uNight ) * ( 1.24 - 0.88 * roll );
    }
  }
#include <aomap_fragment>`)
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
#ifdef USE_NORMALMAP
  // Low-frequency samples of the ripple tile warp its UV (so its repeats never line up) and scale its strength.
  vec2 seaWarp = ( seaTileNear( vSeaXZ * ${n(RIPPLE_WARP.a)} + vec2( 0.21, 0.57 ), seaSlowCubic ).xy - 0.5 ) * ${n(RIPPLE_WARP.gainA)}
    + ( seaTileNear( vSeaXZ * ${n(RIPPLE_WARP.b)} + vec2( 0.63, 0.12 ), seaSlowCubic ).yx - 0.5 ) * ${n(RIPPLE_WARP.gainB)};
  vec2 seaRippleUv = vNormalMapUv + seaWarp;
  vec2 seaNormalScale = normalScale * mix( 1.0, 0.38, lake ) * mix( 1.0, ${n(STILL_RIPPLES)}, seaStill ) * ( 0.85 + 0.3 * smoothstep( 0.4, 0.6, seaTileNear( vSeaXZ * ${n(RIPPLE_WARP.macro)} + vec2( 0.4, 0.9 ), seaSlowCubic ).x ) )
    * ( ${n(RIPPLE_SEA_BASE)} + ${n(RIPPLE_SEA_GAIN)} * uSeaAmp );
  seaNormalScale *= 1.0 - (vSeaXZ.x > ${n(GROTTO_BOX.minX)} ? 0.14 : 0.56) * seaRoof;
#ifdef SEA_NEAR
  // Calmer open water keeps the wind ripples, but breaks up less of a skyline. Storms keep full chop.
  seaNormalScale *= 1.0 - 0.39 * ( 1.0 - seaStill ) * ( 1.0 - lake ) * ( 1.0 - smoothstep( 0.30, 0.97, uSeaAmp ) );
#endif
  float seaKeptAB = ${kept(RIPPLE_AB_TILE)};
  vec2 seaNormalScaleAB = seaNormalScale * ${n(RIPPLE_AB_GAIN)} * seaKeptAB;
#define vNormalMapUv seaRippleUv
#define normalScale seaNormalScaleAB
#ifdef SEA_NEAR
// The environment's two ripple samples (twoLayerRipples, the next step) read through seaTile too; three's texture2D
// (WebGL 2's texture) is back for what follows.
#undef texture2D
#define texture2D( map, uv ) seaTile( uv )
#endif
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `{
    vec2 seaS = seaW.slope * ( 1.0 - 0.6 * seaFoamAmt );
    // The mean square slope of everything faded out with distance, which the roughness takes over.
    float seaLost = seaW.lost;
#ifdef USE_NORMALMAP
    // A third, finer ripple layer, turned and drifting its own way (uFoamDrift wraps at 1: whole tiles of this layer).
    float seaKeptC = ${kept(c.tile)};
    vec2 seaCuv = mat2( ${n(c.cos)}, ${n(-c.sin)}, ${n(c.sin)}, ${n(c.cos)} ) * seaRippleUv * ${n(cScale)} + uFoamDrift.yx * 3.0;
    if ( seaKeptC > 0.0 ) seaS += ( seaTile( seaCuv ).xy * 2.0 - 1.0 ) * seaNormalScale * ${n(c.weight)} * seaKeptC;
    // A fourth layer at the first one's scale, turned the other way (uFoamDrift times a whole number wraps by whole tiles).
    float seaKeptD = ${kept(RIPPLE_A_TILE / d.scale)};
    vec2 seaDuv = mat2( ${n(d.cos)}, ${n(d.sin)}, ${n(-d.sin)}, ${n(d.cos)} ) * seaRippleUv * ${n(d.scale)} - uFoamDrift * 2.0 + vec2( 0.37, 0.71 );
    if ( seaKeptD > 0.0 ) seaS += ( seaTile( seaDuv ).xy * 2.0 - 1.0 ) * seaNormalScale * ${n(d.weight)} * seaKeptD;
    // The fine capillary ripples, near the camera only.
    float seaKeptE = ${kept(e.tile)};
    vec2 seaEuv = mat2( ${n(e.cos)}, ${n(-e.sin)}, ${n(e.sin)}, ${n(e.cos)} ) * seaRippleUv * ${n(eScale)} + uFoamDrift * 5.0;
    if ( seaKeptE > 0.0 ) seaS += ( seaTile( seaEuv ).xy * 2.0 - 1.0 ) * seaNormalScale * ${n(e.weight)} * seaKeptE;
    // A layer at normal scale s has a mean square slope of (WATER_TILT s)^2; the first two sum to one layer's.
    seaLost += ${n(WATER_TILT * WATER_TILT)} * seaNormalScale.x * seaNormalScale.x * (
      ${n(RIPPLE_AB_GAIN * RIPPLE_AB_GAIN)} * ( 1.0 - seaKeptAB * seaKeptAB ) + ${n(c.weight * c.weight)} * ( 1.0 - seaKeptC * seaKeptC )
      + ${n(d.weight * d.weight)} * ( 1.0 - seaKeptD * seaKeptD ) + ${n(e.weight * e.weight)} * ( 1.0 - seaKeptE * seaKeptE ) );
    // Seen from the air, evenly spaced swell crests can fill the whole bay
    // with parallel stripes. Break up their reflected light with two scales
    // of wind ripples. Reuse the same filtered tile, drifting by whole wraps.
    if ( cameraPosition.y > 26.0 ) {
      float above = smoothstep( 26.0, 102.0, cameraPosition.y ) * ( 1.0 - seaStill ) * ( 1.0 - 0.8 * lake );
      vec2 bands = texture( normalMap, vSeaXZ * 0.00183 + uFoamDrift ).xy - 0.5;
      vec2 peaks = texture( normalMap, mat2( 0.6, -0.8, 0.8, 0.6 ) * vSeaXZ * 0.0091 + bands * 0.15 - uFoamDrift.yx ).xy - 0.5;
      vec2 wind = ( 0.125 * bands + 0.32 * peaks ) * ( 0.7 + uSeaAmp ) * ( 1.0 - seaFoamAmt );
      seaS = mix( seaS, 0.24 * seaS + wind, above );
    }
#endif
    // Gerstner's normal rises less at a crest, where the water bunches up (seaW.kept): the crests sharpen.
    normal = normalize( normal + mat3( viewMatrix ) * vec3( -seaS.x, - min( seaW.kept, 0.6 ) * ( 1.0 - 0.6 * seaFoamAmt ), -seaS.y ) );
    // Beckmann's alpha squared is the facets' mean square slope: the lost slopes add to the material's own (alpha = r^2).
    roughnessFactor = mix( sqrt( sqrt( pow4( roughnessFactor ) + seaLost ) ), 0.85, seaFoamAmt );
  }
#include <emissivemap_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `${key()}-waves`;
  // The near detail is compiled into its own program, High's (uSeaNear): switching tier switches program.
  mat.onBeforeRender = () => {
    const near = u.uSeaNear.value > 0.5;
    const defines = (mat.defines ??= {});
    if (near === 'SEA_NEAR' in defines) return;
    if (near) defines.SEA_NEAR = '';
    else delete defines.SEA_NEAR;
    mat.needsUpdate = true;
  };
}

/**
 * The software sea: two waves on a warped ripple, the shallows and the beach's surf, unlit but for the key light's glint:
 * its body (the shallows' colour under a fixed share of daylight, SOFTWARE_BODY) and the baked sky's gradient, folded
 * above the horizon, lifted to the dome's brightness and by night in the night sky's blue (SEA_NIGHT_SKY), split by
 * Schlick's Fresnel. Shares SeaUniforms (the night
 * among them); `extra` brings the ripple tile and its drift, the sky's colours and the key light (uKeyDir, uKeyLight:
 * colour times intensity).
 */
export function softwareSeaMaterial(u: SeaUniforms, extra: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  const mid = new THREE.Color(SEA_MID);
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog!), ...extra, ...u },
    vertexShader: `varying vec3 vWorld;\n#include <common>\n#include <fog_pars_vertex>
      void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `varying vec3 vWorld;
      uniform sampler2D uNormal; uniform vec2 uDrift;
      uniform vec3 uTop, uHorizon; uniform float uNight, uSkyLift;
      uniform vec3 uKeyDir, uKeyLight;
      #include <common>
      #include <fog_pars_fragment>
      ${SEA_WAVES_GLSL}
      ${SEA_SLOPE2_GLSL}
      ${AURORA_REFLECTION}
      ${SHORE_GLSL}
      ${SEA_VAULT_GLSL}
      void main() {
        vec2 warp = (texture2D(uNormal, vWorld.xz * ${n(RIPPLE_WARP.a)} + vec2(0.21, 0.57)).xy - 0.5) * ${n(RIPPLE_WARP.gainA)};
        vec3 ripple = texture2D(uNormal, vWorld.xz * 0.15 + uDrift + warp).xyz;
        float roof = seaRoofAt(vWorld.xz);
        vec2 wave = (ripple.xy * 2.0 - 1.0) * (1.0 - 0.56 * roof) * (1.0 - 0.62 * seaOpal(vWorld.xz));
        vec2 swell = seaSlope2(vWorld.xz);
        vec3 n = normalize(vec3(wave.x * 0.18 - swell.x, 1.0, wave.y * 0.18 - swell.y));
        vec3 eye = normalize(cameraPosition - vWorld);
        vec3 reflection = reflect(-eye, n);
        reflection.y = abs(reflection.y);
        vec3 sky = mix(uHorizon, uTop, pow(reflection.y, 0.55)) * uSkyLift;
        sky = mix(sky, dot(sky, vec3(0.2126, 0.7152, 0.0722)) * vec3(${SEA_NIGHT_SKY.map(n).join(', ')}), uNight);
        sky += auroraReflection(reflection);
        sky *= 1.0 - 0.44 * seaOpal(vWorld.xz);
        float fresnel = ${n(SEA_F0)} + ${n(1 - SEA_F0)} * pow(1.0 - max(dot(n, eye), 0.0), 5.0);
        vec4 shore = seaShoreAt(vWorld.xz);
        vec4 sh = seaShelterAt(vWorld.xz);
        float depth = mix(seaDepthAt(vWorld.xz, shore).x, sh.y, seaPacific(vWorld.xz));
        float light = 1.0 - uNight * 0.94;
        vec3 sea = seaShallows(vec3(${[mid.r, mid.g, mid.b].map((c) => c.toFixed(4)).join(', ')}), depth, vWorld.xz, shore) * ${n(SOFTWARE_BODY)} * light;
        float onBeach = seaOnBeach(vWorld.xz, shore);
        float felt = seaSurfDepth(vWorld.xz, depth);
        vec3 ph = seaSurfPhases(vWorld.xz, felt);
        float surf = seaSurfFoam(seaSurfAt(ph, vWorld.z, sh.x), felt, depth, ripple.x, fwidth(ph.x) * ${n(1 / (2 * Math.PI))}) * seaSurfShelve(sh) * smoothstep(${n(SURF_BAND_FADE[0])}, ${n(SURF_BAND_FADE[1])}, depth);
        float foam = clamp(surf * onBeach * (0.95 + 0.25 * uSeaAmp), 0.0, 1.0);
        vec3 glint = uKeyLight * pow(max(dot(reflection, uKeyDir), 0.0), 600.0) * 40.0 * fresnel;
        if (roof > 0.0) {
          sky = seaVault(vWorld.xz, reflection, roof, uNight, sky);
          vec3 sheltered = vWorld.x > ${n(GROTTO_BOX.minX)} ? opalPool(vWorld.xz) : sea * 0.28 + vec3(0.004, 0.018, 0.025) * light;
          sea = mix(sea, sheltered, roof);
          foam *= 1.0 - 0.78 * roof;
          glint *= 1.0 - roof;
        }
        vec3 col = mix(sea, sky, fresnel * (1.0 - foam)) + min(glint, vec3(${n(SEA_GLINT_MAX)})) * (1.0 - foam);
        gl_FragColor = vec4(mix(col, vec3(0.8) * light, foam), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}
/** The plane drawn on Low (and on software), centred on the camera like the grid. */
export function seaPlane(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(SKIRT_EXTENT * 2, SKIRT_EXTENT * 2).rotateX(-Math.PI / 2);
  g.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  return g;
}

/**
 * The wave grid (High and Medium) in XZ around its centre: the rings of `spec`, then a flat skirt to SKIRT_EXTENT whose
 * inner rim shares the outer ring's vertices. A ring's rim vertices that fall between the next ring's carry aEdge (the
 * rim's direction times the next ring's cell), so the shader puts them on the next ring's edges. The mesh is moved in
 * whole steps of spec.snap (Environment), so every vertex stays on a fixed world lattice. Its normal is up everywhere, one
 * byte a component (the contact shading's normal pass reads it); the shading's own normals come from the waves.
 */
export function seaGrid(spec: SeaGridSpec = SEA_GRIDS.fine): THREE.BufferGeometry {
  const rings = spec.rings;
  const pos: number[] = [];
  const edge: number[] = [];
  const index: number[] = [];
  const vertex = (x: number, z: number, ex = 0, ez = 0): number => {
    pos.push(x, 0, z);
    edge.push(ex, ez);
    return pos.length / 3 - 1;
  };
  const grid = (half: number, cell: number, hole: number, next: number): void => {
    const cells = Math.round((half * 2) / cell);
    const ids: number[] = [];
    for (let j = 0; j <= cells; j++) {
      for (let i = 0; i <= cells; i++) {
        const x = -half + i * cell;
        const z = -half + j * cell;
        if (Math.max(Math.abs(x), Math.abs(z)) < hole) {
          ids.push(-1);
          continue;
        }
        let ex = 0;
        let ez = 0;
        // On the rim and between two of the next ring's vertices: slide along the rim.
        if (next > cell) {
          if (Math.abs(z) === half && x % next !== 0) ex = next;
          else if (Math.abs(x) === half && z % next !== 0) ez = next;
        }
        ids.push(vertex(x, z, ex, ez));
      }
    }
    const at = (i: number, j: number) => ids[j * (cells + 1) + i]!;
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const cx = -half + (i + 0.5) * cell;
        const cz = -half + (j + 0.5) * cell;
        if (Math.max(Math.abs(cx), Math.abs(cz)) < hole) continue;
        const a = at(i, j);
        const b = at(i + 1, j);
        const c = at(i, j + 1);
        const d = at(i + 1, j + 1);
        // Counter-clockwise seen from above (+y).
        index.push(a, c, b, b, c, d);
      }
    }
  };
  rings.forEach((r, i) => grid(r.extent, r.cell, i > 0 ? rings[i - 1]!.extent : 0, rings[i + 1]?.cell ?? 0));
  // The skirt: per side, a strip of quads from the outer rim out to SKIRT_EXTENT, flat (the waves have faded out).
  const { cell: outer, extent: coarse } = rings[rings.length - 1]!;
  const steps = Math.round((coarse * 2) / outer);
  const k = SKIRT_EXTENT / coarse;
  const sides: Array<(t: number) => [number, number]> = [
    (t) => [t, -coarse],
    (t) => [coarse, t],
    (t) => [-t, coarse],
    (t) => [-coarse, -t],
  ];
  for (const side of sides) {
    for (let i = 0; i < steps; i++) {
      const [x0, z0] = side(-coarse + i * outer);
      const [x1, z1] = side(-coarse + (i + 1) * outer);
      const a = vertex(x0, z0);
      const b = vertex(x1, z1);
      const c = vertex(x0 * k, z0 * k);
      const d = vertex(x1 * k, z1 * k);
      index.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  const count = pos.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const normals = new Int8Array(count * 3);
  for (let i = 0; i < count; i++) normals[i * 3 + 1] = 127;
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3, true));
  // No uv: the shader works the ripple UV out from the world position.
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 2));
  g.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), SKIRT_EXTENT * Math.SQRT2);
  return g;
}

/** Where the grid's centre goes for a camera at (x, z): whole steps of `snap` (SeaGridSpec), so its vertices never swim. */
export function snapSea(v: number, snap: number): number {
  return Math.round(v / snap) * snap;
}
