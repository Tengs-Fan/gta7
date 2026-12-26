// Facade, trim and storefront shading shared by the city's building materials: PBR walls from the WebP sets with
// recessed windows (an analytic box recess per window cell, so the glass shifts with the view and the reveals
// shade and shadow themselves), relief sills, the night windows, and the building fog that keeps tall towers
// legible against the sky at a distance.

import * as THREE from 'three';
import type { FacadeStyle } from '../../world/layout';
import { assets } from '../assets';
import { FACADE_CELL, FACADE_COLS, FACADE_LOOK, FACADE_ROWS, FACADE_TOP, FACADE_TOP_SCALE, FACADE_WINDOW, facadeMapIds, facadeTextures, facadeWallFallback } from '../textures';
import { FRONT_LIGHT, FRONT_LIT_GLSL, type FrontLight } from './openHours';
import type { NightUniforms } from './shared';

/** Per-view switches the tiers drive through uniforms, so no tier change recompiles a program. */
export interface BuildingUniforms {
  /** CanyonLight owns the city height and albedo map. */
  streetMap?: { value: THREE.Texture };
  /** 1: recessed windows and interiors (High, Medium); 0: flat-mapped (Low, software). */
  parallax: { value: number };
  /** 1: the skyline fog (hardware tiers); 0: three's own linear fog (software, which culls at its fog horizon). */
  skyline: { value: number };
  /** The mip level the walls' metre-wide blotches are read at: the scan's bricks, seven times too large, show in them below 6 (a plaid on dark walls); the older plans keep theirs. */
  blotch: { value: number };
}

export const NIGHT_HASH = /* glsl */ `
float nightHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`;

/**
 * Fog on buildings: three's linear fog, capped so a tower never fully dissolves into the haze while nearer ground
 * does, with the cap rising slowly with distance (aerial perspective) and less fog on high floors (the haze sits
 * low). Thick weather (a short fog distance) lifts the cap back towards full fog.
 */
const BUILDING_FOG = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    // When looking down from above the roofs, a low building should fade
    // with the ground at its foot. Keep the cap for towers against the sky.
    if ( uSkyline > 0.5 ) {
      float clearAir = smoothstep( 350.0, 760.0, fogFar );
      float cap = mix( 0.97, 0.45, clearAir );
      cap += ( 1.0 - cap ) * 0.5 * smoothstep( fogFar, fogFar * 3.2, vFogDepth );
      float skyline = min( fogFactor, cap ) * ( 1.0 - 0.55 * clearAir * smoothstep( 15.0, 140.0, vBFogY ) );
      // Across the whole prairie the city is behind two layers of hills.
      // Fade the cap out too, or distant houses float above invisible ground.
      float above = smoothstep( 24.0, 96.0, cameraPosition.y - vBFogY );
      fogFactor = mix( skyline, fogFactor, max( above, smoothstep( 1450.0, 1900.0, vFogDepth ) ) );
    }
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, gta7FogColor(), fogFactor );
  #ifdef GTA7_GLOW_THROUGH_FOG
    // Light of its own (lit windows, floodlit crowns, beacons) carries through the haze: it keeps 60% of what the fog
    // takes from it, so the towers' lights still draw the skyline from across the bay.
    gl_FragColor.rgb += totalEmissiveRadiance * fogFactor * 0.6 * ( 1.0 - smoothstep( 0.8, 1.0, fogFactor ) );
  #endif
#endif`;

/** Adds the building fog to a shader (vertex world height varying, the uSkyline uniform, the fog chunk). */
export function patchBuildingFog(shader: THREE.WebGLProgramParametersWithUniforms, u: BuildingUniforms): void {
  shader.uniforms.uSkyline = u.skyline;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vBFogY;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBFogY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vBFogY;\nuniform float uSkyline;')
    .replace('#include <fog_fragment>', BUILDING_FOG);
}

/**
 * Fog on Les Collines County's ground (render/country/ground.ts): three's linear fog on the flat fields and the beaches, so
 * they fade into the haze as the city's ground does and their cells vanish unseen past it, and the building fog's cap on
 * the rises from 2 m up, so Coyote Ridge keeps its outline and some green out to 1-2 km, as the towers do.
 */
const TERRAIN_FOG = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    if ( uSkyline > 0.5 ) {
      float clearAir = smoothstep( 350.0, 760.0, fogFar );
      float cap = mix( 0.97, 0.45, clearAir );
      cap += ( 1.0 - cap ) * 0.5 * smoothstep( fogFar, fogFar * 3.2, vFogDepth );
      fogFactor = mix( fogFactor, min( fogFactor, cap ), smoothstep( 2.0, 12.0, vBFogY ) );
    }
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, gta7FogColor(), fogFactor );
#endif`;

/** A ground material with the terrain fog (TERRAIN_FOG) chained after its own patches, in a program of its own. */
export function withTerrainFog<T extends THREE.Material>(mat: T, u: BuildingUniforms): T {
  const prev = mat.onBeforeCompile.bind(mat);
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uSkyline = u.skyline;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vBFogY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBFogY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBFogY;\nuniform float uSkyline;')
      .replace('#include <fog_fragment>', TERRAIN_FOG);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|gta7-terrain-fog`;
  return mat;
}

/** The program of the street decor (awnings, planters): vertex colours, double sided, the building fog. */
export const DECOR_PROGRAM = 'gta7-building-decor';

/**
 * Building-fog uniforms that leave three's own fog as it is (uSkyline 0), for a city material that shares a building
 * program without taking the skyline fog.
 */
export const PLAIN_FOG: BuildingUniforms = { parallax: { value: 0 }, skyline: { value: 0 }, blotch: { value: 3 } };

/** A material (trim, roofs, decor) that only takes the building fog; `key` names its program. */
export function withBuildingFog<T extends THREE.Material>(mat: T, key: string, u: BuildingUniforms): T {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    patchBuildingFog(shader, u);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

const COLS = FACADE_COLS.toFixed(1);
/** Mip level (of the wall set) of the blurred sample whose light and shade FacadeLook.stain scales. */
const STAIN_LOD = '4.0';
const ROWS = FACADE_ROWS.toFixed(1);
const TOP_SCALE = FACADE_TOP_SCALE.toFixed(1);

const FACADE_PARS = /* glsl */ `
uniform sampler2D uWinMap;
uniform vec4 uWinRect;
uniform vec4 uWinShape;
uniform vec2 uCellM;
uniform vec4 uWallLook;
uniform float uWallStain;
uniform vec3 uWallBase;
uniform vec4 uGlassLook;
uniform vec3 uGlassAvg;
uniform float uGlassScale;
uniform float uParallax;
uniform float uOccupancy;
uniform float uTime;
uniform float uRain;
uniform float uStyleOcc;
uniform float uFloorShare;
uniform float uLate;
uniform float uStair;
uniform vec3 uTints;
uniform float uTV;
uniform float uFlood;
uniform vec4 uTop;
uniform vec4 uDeco;
uniform vec3 uStone;
varying vec2 vFUv;
varying vec3 vFWorld;
varying vec3 vFNormal;
${NIGHT_HASH}
// Integral of a period-1 pulse train that is 1 on [a, a + w): box-filtering it gives the window coverage of a pixel.
float fPulse(float x, float a, float w) {
  return floor(x) * w + clamp(fract(x) - a, 0.0, w);
}
float fCover(float x, float h, float a, float w) {
  h = max(h, 1e-4);
  return (fPulse(x + 0.5 * h, a, w) - fPulse(x - 0.5 * h, a, w)) / h;
}
float fPresent(vec2 cid) {
  float col = mod(cid.x, ${COLS});
  float row = ${(FACADE_ROWS - 1).toFixed(1)} - mod(cid.y, ${ROWS});
  if (uWinShape.w > 1.5) return abs(mod(col + row, 3.0) - 1.0) < 0.5 ? 0.0 : 1.0;
  if (uWinShape.w > 0.5) return mod(row, 2.0) < 0.5 ? 1.0 : 0.0;
  return 1.0;
}
// A window's dressing from the building's (hB), its own (hW) and its floor's (hF) hash: a blind's length, or curtains
// drawn in and their colour.
void windowDressing(vec2 cid, float sN, out float hB, out float hW, out float hF, out float blind, out float curtain, out vec3 cloth) {
  hB = nightHash(vec2(sN, 91.0));
  hW = nightHash(cid * 0.73 + vec2(9.0, sN));
  hF = nightHash(vec2(cid.y * 1.13 + sN, sN * 0.71 + 17.0));
  blind = 0.0;
  curtain = 0.0;
  cloth = vec3(0.0);
  float hc = fract(hW * 11.7);
  if (uFloorShare > 0.0) {
    // Offices: a blind on most floors, let down to a line that wanders from floor to floor, a little from bay to bay.
    blind = fract(hF * 5.7) < 0.75 ? 0.1 + 0.6 * fract(hF * 3.1) + 0.12 * (fract(hW * 7.0) - 0.5) : 0.0;
  } else if (hc < 0.3) {
    blind = 0.2 + 0.55 * fract(hc * 31.0);
  } else if (hc < 0.48) {
    curtain = 0.12 + 0.24 * fract(hc * 23.0);
    float k = fract(hc * 7.7);
    cloth = k < 0.3 ? vec3(0.62, 0.55, 0.42) : k < 0.55 ? vec3(0.36, 0.08, 0.06) : k < 0.8 ? vec3(0.24, 0.27, 0.13) : vec3(0.18, 0.24, 0.34);
  }
}
// The painted glass at uv, a fifth of its style's mean mixed in: the atlas alone is a strong blue.
vec3 paneGlass(vec2 uv, vec2 dux, vec2 duy) {
  return mix(textureGrad(uWinMap, uv, dux, duy).rgb * uGlassScale, uGlassAvg, 0.22);
}
// A pane's look by day: its coating's tone (lighter or darker, a little greener or bluer), a blind let down from the top,
// curtains drawn in from the sides; their mean where the panes are a few pixels across (big). slats: how far the
// blind's slats show (none once a slat is under two pixels, where they would crawl).
vec3 paneLook(vec3 g, vec2 pane, vec2 w, vec3 tone, float blind, float curtain, vec3 cloth, float slats, float big) {
  g *= tone;
  if (blind > 0.0) {
    float down = mix(smoothstep(1.0 - blind - w.y, 1.0 - blind + w.y, pane.y), blind, big);
    g = mix(g, vec3(0.5, 0.48, 0.44) * (1.0 + 0.3 * (fract(pane.y * 9.0) - 0.5) * slats), down);
  } else if (curtain > 0.0) {
    float open = smoothstep(curtain - w.x, curtain + w.x, pane.x) * smoothstep(curtain - w.x, curtain + w.x, 1.0 - pane.x);
    g = mix(cloth, g, mix(open, 1.0 - 2.0 * curtain, big));
  }
  return g;
}
float fBox(float x, float a, float b, float h) {
  return smoothstep(a - h, a + h, x) * (1.0 - smoothstep(b - h, b + h, x));
}`;

/**
 * Runs where three samples the colour map: works out this fragment's wall, reveal or glass, and leaves the
 * results in f* variables for the roughness, metalness, normal and emissive chunks that follow.
 */
const FACADE_MAIN = /* glsl */ `
vec3 fAlb;
float fRough;
float fMetal;
vec3 fNW;
vec3 fEm = vec3(0.0);
vec2 fCell;
// For the night (FACADE_NIGHT): where this fragment is on its window's pane (0..1 across and up), how far the cells are
// (1: a few pixels or less), the building's night seed, its kind of trim and whether this is a bay of every-bay piers,
// and light of the wall's own (louvres lit from inside, floodlit and uplit stone), scaled by the night there.
vec2 fPane = vec2(0.5);
vec2 fPaneW = vec2(0.03);
float fBig = 0.0;
float fSN = 0.0;
vec3 fGlow = vec3(0.0);
// The window's dressing, by day and by night alike (its pane's tone, a blind's line, curtains drawn in and their colour),
// and the hashes it comes from: the building's (fHB), the window's (fHW) and its floor's (fHF).
float fHB = 0.0;
float fHW = 0.0;
float fHF = 0.0;
float fBlind = 0.0;
float fCurtain = 0.0;
vec3 fCloth = vec3(0.0);
{
  vec2 cc = vFUv * vec2(${COLS}, ${ROWS});
  vec2 cid = floor(cc);
  fCell = cid;
  vec2 pm = (cc - cid) * uCellM;
  vec3 N = normalize(vFNormal);
  vec3 U = vec3(N.z, 0.0, -N.x);
  float ul = length(U);
  U = ul > 1e-3 ? U / ul : vec3(1.0, 0.0, 0.0);
  vec3 Yv = vec3(0.0, 1.0, 0.0);
  vec2 wuv = vec2(vFUv.x * uCellM.x * ${COLS}, vFWorld.y) / uWallLook.x;
  vec4 wt = texture2D(map, wuv);
  float lum = dot(wt.rgb, vec3(0.2126, 0.7152, 0.0722)) / uWallLook.z;
  // The set's broad light and shade: its mip ${STAIN_LOD} levels down (16 texels, about 8 cm on the plaster), or one
  // past the mip in use where that is coarser. Dividing it out keeps the grain; uWallStain of it is put back.
  vec2 wtx = wuv * vec2(textureSize(map, 0));
  float wLod = 0.5 * log2(max(max(dot(dFdx(wtx), dFdx(wtx)), dot(dFdy(wtx), dFdy(wtx))), 1e-6));
  if (uWallStain < 0.999) {
    float broad = dot(textureLod(map, wuv, max(wLod + 1.0, ${STAIN_LOD})).rgb, vec3(0.2126, 0.7152, 0.0722)) / uWallLook.z;
    lum *= mix(1.0, broad, uWallStain) / max(broad, 0.05);
  }
  vec3 wall = mix(wt.rgb, uWallBase * lum, uWallLook.y);
  float wallRough = uGlassLook.z;
  #ifdef USE_ROUGHNESSMAP
    wallRough *= texture2D(roughnessMap, wuv).g;
  #endif
  wallRough = clamp(wallRough, 0.05, 1.0);
  vec3 wallN = N;
  #ifdef USE_NORMALMAP
    vec3 tn = texture2D(normalMap, wuv).xyz * 2.0 - 1.0;
    tn.xy *= uWallLook.w;
    wallN = normalize(U * tn.x + Yv * tn.y + N * tn.z);
  #endif
  vec2 r0 = uWinRect.xy;
  vec2 r1 = uWinRect.zw;
  bool ribbon = uWinShape.z > 0.5;
  vec2 h = fwidth(cc);
  vec2 dux = dFdx(vFUv);
  vec2 duy = dFdy(vFUv);
  float pres = fPresent(cid);
  float big = smoothstep(0.3, 1.0, max(h.x, h.y));
  fBig = big;
  float avgPres = uWinShape.w > 1.5 ? 0.6667 : (uWinShape.w > 0.5 ? 0.5 : 1.0);
  // This cell's opening (m from the cell's corner), fitted under the tier's roof: the seed's whole part is the roof in
  // decimetres, its fraction the building's night seed. A window whose head comes within uTop.x of the roof is lowered
  // (keeping uTop.z over its floor) and shortened if the style allows (uTop.y) and it stays uTop.w tall, else left out.
  vec2 m0 = r0 * uCellM;
  vec2 m1 = r1 * uCellM;
  float roofY = floor(vSeed) / ${TOP_SCALE};
  float sN = floor(fract(vSeed) * 1000.0 + 0.5);
  fSN = sN;
  float cellY0 = vFWorld.y - pm.y;
  float headLine = roofY - uTop.x;
  float over = cellY0 + m1.y - headLine;
  float keep = step(over, 0.0);
  float shiftM = 0.0;
  if (over > 0.0 && uTop.y > 0.5) {
    shiftM = clamp(over, 0.0, max(m0.y - uTop.z, 0.0));
    m1.y -= over - shiftM;
    // A hair under minH: a fitted height lands on a 5 cm lattice, often exactly on minH, and cellY0's float noise
    // would otherwise flip such a window (and through topRow the row under it) from pixel to pixel.
    keep = step(uTop.w - 0.01, m1.y - m0.y);
  }
  // The top floor: the row under the one left out (the next row up kept only if lowering it leaves it uTop.w tall).
  float overN = over + uCellM.y;
  float keepN = overN <= 0.0 ? 1.0 : (uTop.y > 0.5 ? step(uTop.w - 0.01, (r1.y - r0.y) * uCellM.y - (overN - min(overN, max(r0.y * uCellM.y - uTop.z, 0.0)))) : 0.0);
  float topRow = keep * (1.0 - keepN);
  // Where this fragment falls on the painted window (a lowered window shows the painted one moved down).
  vec2 wpm = pm + vec2(0.0, shiftM);
  fPane = clamp((wpm - m0) / max(m1 - m0, vec2(1e-3)), 0.0, 1.0);
  // From h, which runs on across the cells' edges, where the pane's coordinate jumps back to 0 (see px).
  fPaneW = max(h * uCellM / max(m1 - m0, vec2(1e-3)), vec2(0.03));
  // Three hashes a pixel on High and Medium; on Low only a lit window's glass works them out (FACADE_NIGHT).
  if (uParallax > 0.5) windowDressing(cid, sN, fHB, fHW, fHF, fBlind, fCurtain, fCloth);
  float kind = uDeco.x;
  // Offices: piers between the bays, none (a ribbon), every other bay or every bay by building; every bay on the top floor.
  float every = 0.0;
  if (kind > 2.5 && kind < 3.5) {
    float v = mod(sN, 3.0);
    every = topRow > 0.5 ? 1.0 : (v < 0.5 ? 0.0 : (v < 1.5 ? 2.0 : 1.0));
  }
  float lP = every > 0.5 && mod(cid.x, every) < 0.5 ? 1.0 : 0.0;
  float rP = every > 0.5 && mod(cid.x + 1.0, every) < 0.5 ? 1.0 : 0.0;
  // A ribbon runs on through the cell's sides (no reveal there); a pier closes it.
  if (ribbon) {
    m0.x = mix(-1.0, uDeco.y, lP);
    m1.x = mix(uCellM.x + 1.0, uCellM.x - uDeco.y, rP);
  }
  // Towers: a louvred plant floor in place of a tier's top row of glass.
  float louvre = kind > 3.5 && roofY > 30.0 ? topRow : 0.0;
  float presK = pres * keep * (1.0 - louvre);
  float covX = ribbon ? 1.0 : fCover(cc.x, h.x, r0.x, r1.x - r0.x);
  if (every > 0.5) {
    float P = every * uCellM.x;
    covX = fCover(cc.x / every, h.x / every, uDeco.y / P, 1.0 - 2.0 * uDeco.y / P);
  }
  float covY = fCover(cc.y + shiftM / uCellM.y, h.y, r0.y, m1.y / uCellM.y - r0.y);
  float cov = covX * covY * mix(pres, avgPres, big) * keep * (1.0 - louvre);
  // The masonry round the openings and under the roof, painted on the wall (every tier, Low's flat facades too).
  // From the cell coordinate, which runs on across cell edges: pm jumps back to 0 at each, and its fwidth there is a
  // whole cell, which smeared every box below across the edge as a line of trim colour (and of glow on the office piers).
  vec2 px = max(h * uCellM, vec2(1e-4));
  vec3 deco = wall;
  vec3 stone = uStone * mix(1.0, clamp(lum, 0.6, 1.4), 0.3);
  vec3 trimC = kind < 1.5 ? stone : min(wall * 1.12 + 0.02, vec3(1.0));
  if (kind > 0.5 && kind < 2.5) {
    float hw = 0.5 * (m1.x - m0.x);
    float dx = abs(wpm.x - 0.5 * (m0.x + m1.x));
    float y = wpm.y - m1.y;
    float on = pres * keep;
    if (uParallax < 0.5) {
      // Low's flat facades: a plain head over each opening (a lintel on masonry, a hood's face on render), no arches,
      // keystones, mortar or sill course; these took 40 to 60 more operations a pixel on the tier with the least to spend.
      float k = fBox(dx, -1.0, hw + uDeco.z, px.x) * fBox(y, 0.0, uDeco.y, px.y) * on;
      deco = mix(deco, kind < 1.5 ? trimC : wall * 0.9, k);
    } else if (kind < 1.5 && nightHash(vec2(sN, 17.0)) < 0.5) {
      // A soldier-course arch: gauged bricks on end, splaying out from the opening, paler and more orange than the wall.
      float k = fBox(dx, -1.0, hw + 0.03 + uDeco.z * clamp(y / uDeco.y, 0.0, 1.0), px.x) * fBox(y, 0.0, uDeco.y, px.y) * on;
      float j = abs(fract(wpm.x / 0.085 + 0.5) - 0.5) * 0.085;
      float mortar = (1.0 - smoothstep(0.007, 0.007 + px.x, j)) * (1.0 - smoothstep(0.02, 0.04, px.x));
      deco = mix(deco, mix(min(wall * vec3(1.45, 1.08, 0.86), vec3(1.0)), vec3(0.5, 0.48, 0.44), mortar), k);
    } else if (kind < 1.5) {
      // A stone lintel with a keystone standing above it.
      float k = max(fBox(dx, -1.0, hw + uDeco.z, px.x) * fBox(y, 0.0, uDeco.y, px.y), fBox(dx, -1.0, 0.12, px.x) * fBox(y, 0.0, uDeco.y + 0.09, px.y)) * on;
      float lit = fBox(y, uDeco.y - 0.035, uDeco.y, px.y) * (1.0 - fBox(dx, -1.0, 0.12, px.x)) + fBox(y, uDeco.y + 0.055, uDeco.y + 0.09, px.y);
      deco = mix(deco, trimC * (1.0 + 0.18 * lit), k);
    } else {
      // A moulded hood: its shadow on the wall over the opening, the hood's face, its lit top.
      float k = fBox(dx, -1.0, hw + uDeco.z, px.x) * on;
      deco = mix(deco, wall * 0.5, k * fBox(y, 0.0, 0.06, px.y));
      deco = mix(deco, wall * 0.9, k * fBox(y, 0.06, uDeco.y, px.y));
      deco = mix(deco, trimC * 1.15, k * fBox(y, uDeco.y, uDeco.y + 0.04, px.y));
    }
    // A sill course under the top floor's windows, the full width of the wall (not on Low).
    float sl = m0.y - uWinShape.y;
    if (uParallax > 0.5) deco = mix(deco, trimC * (1.0 + 0.15 * fBox(wpm.y, sl - 0.03, sl, px.y)), topRow * fBox(wpm.y, sl - 0.17, sl, px.y));
    // Under the cornice: a corbel table (masonry) or a painted frieze over a fillet (render).
    float zy = roofY - 0.34 - vFWorld.y;
    if (kind < 1.5) {
      float f = fract(vFUv.x * uCellM.x * ${COLS} / 0.42) * 0.42;
      float block = fBox(f, 0.06, 0.3, px.x);
      vec3 corbel = mix(wall * 0.3, mix(min(wall * 1.35, vec3(1.0)), wall * 0.5, fBox(zy, 0.27, 0.35, px.y)), block);
      deco = mix(deco, corbel, fBox(zy, 0.0, 0.35, px.y));
      deco = mix(deco, trimC, fBox(zy, 0.35, 0.46, px.y));
    } else {
      deco = mix(deco, wall * 0.86, fBox(zy, 0.0, 0.32, px.y));
      deco = mix(deco, trimC, fBox(zy, 0.32, 0.38, px.y));
    }
  } else if (kind > 2.5 && kind < 3.5) {
    // A groove under the cornice, setting off the attic.
    float zy = roofY - 0.34 - vFWorld.y;
    deco = mix(deco, wall * 0.55, fBox(zy, 0.2, 0.25, px.y));
  } else if (louvre > 0.5) {
    // Louvre blades 0.16 m apart (their mean colour once they are under 3 pixels), in the glass's frame.
    float lk = fBox(pm.x, r0.x * uCellM.x, r1.x * uCellM.x, px.x) * fBox(pm.y, r0.y * uCellM.y, r1.y * uCellM.y, px.y);
    float s = fract(pm.y / 0.16);
    float blade = mix(0.55, smoothstep(0.0, 0.45, s) * (1.0 - smoothstep(0.7, 1.0, s)), 1.0 - smoothstep(0.03, 0.06, px.y));
    deco = mix(deco, mix(vec3(0.03, 0.035, 0.04), vec3(0.2, 0.21, 0.22), blade), lk);
    // The plant floor lit faintly from inside: a cool glow through the slots between the blades.
    fGlow += vec3(0.05, 0.065, 0.06) * (1.0 - blade) * lk;
  }
  // A glass tower's stone podium (and every low office block with a pier at every bay): uplit from the street, a cone
  // of warm light rising from each pier's foot, fading over the first two or three floors.
  if (kind > 2.5 && kind < 3.5 && mod(sN, 3.0) > 1.5 && roofY < 17.0) {
    float q = fract(cc.x);
    float up = max(vFWorld.y - 4.0, 0.0);
    float spread = 0.1 + 0.05 * up;
    float dq = min(q, 1.0 - q);
    fGlow += deco * vec3(0.95, 0.72, 0.45) * 0.5 * exp(-dq * dq / (spread * spread)) * exp(-up / 5.0) * (1.0 - cov);
  }
  // The stepped landmark's setbacks (the only walls whose roof stands over uFlood): floodlit from the roof under each,
  // brightest at its foot.
  if (roofY > uFlood) {
    float fromTop = roofY - vFWorld.y;
    fGlow += deco * vec3(1.0, 0.8, 0.52) * 0.55 * (0.35 + 0.65 * clamp(fromTop / 5.0, 0.0, 1.0)) * (1.0 - cov);
  }
  // Far glass: the painted panes while a cell still spans a few pixels, their mean colour beyond.
  vec2 lower = vec2(0.0, shiftM / (uCellM.y * ${ROWS}));
  vec3 farGlass = mix(paneGlass(vFUv + lower, dux, duy), uGlassAvg, big);
  const vec3 TONE_MEAN = vec3(0.74, 0.92, 1.03);
  vec3 tone = mix(vec3(0.6, 0.8, 0.92), vec3(0.88, 1.04, 1.14), fract(fHW * 5.3));
  float slats = 1.0 - smoothstep(0.015, 0.035, h.y);
  if (uParallax > 0.5) {
    farGlass = paneLook(farGlass, fPane, fPaneW, tone, fBlind, fCurtain, fCloth, slats, big);
    // Once a floor is under two pixels one window's value would stand for several: the mean of them all instead.
    vec3 meanLook = mix(uGlassAvg * TONE_MEAN, uFloorShare > 0.0 ? vec3(0.5, 0.48, 0.44) : vec3(0.44, 0.41, 0.36), uFloorShare > 0.0 ? 0.3 : 0.2);
    farGlass = mix(farGlass, meanLook, smoothstep(0.4, 1.0, max(h.x, h.y)));
  } else farGlass *= TONE_MEAN;
  fAlb = mix(deco, farGlass, cov);
  fRough = mix(wallRough, uGlassLook.x, cov);
  fMetal = mix(uGlassLook.w, uGlassLook.y, cov);
  fNW = normalize(mix(wallN, N, cov));
  #ifdef USE_EMISSIVEMAP
    fEm = texture2D(emissiveMap, vFUv + lower).rgb * keep * (1.0 - louvre) * step(wpm.y, m1.y) * (every > 0.5 ? fBox(pm.x, m0.x, m1.x, px.x) : 1.0);
  #endif
  float nearK = (1.0 - smoothstep(0.04, 0.1, max(h.x, h.y))) * uParallax * (1.0 - step(0.5, abs(N.y)));
  if (nearK > 0.001) {
    vec2 aa = h * uCellM * 0.5;
    float open = fBox(wpm.x, m0.x, m1.x, aa.x) * fBox(wpm.y, m0.y, m1.y, aa.y) * presK;
    vec3 V = normalize(vFWorld - cameraPosition);
    vec3 Vt = vec3(dot(V, U), V.y, -dot(V, N));
    float d = uWinShape.x;
    vec2 hit = wpm;
    float hd = d;
    float kind = 0.0;
    vec3 revN = N;
    if (Vt.z > 0.02) {
      float tg = d / Vt.z;
      float tx = 1e6;
      float ty = 1e6;
      // A ribbon's open sides (bounds a metre past the cell) have no reveal.
      bool side = Vt.x > 0.0 ? m1.x < uCellM.x + 0.5 : m0.x > -0.5;
      if (side && abs(Vt.x) > 1e-5) tx = max(((Vt.x > 0.0 ? m1.x : m0.x) - wpm.x) / Vt.x, 0.0);
      if (abs(Vt.y) > 1e-5) ty = max(((Vt.y > 0.0 ? m1.y : m0.y) - wpm.y) / Vt.y, 0.0);
      float t = min(tg, min(tx, ty));
      hit = wpm + Vt.xy * t;
      hd = Vt.z * t;
      if (t < tg) {
        if (tx < ty) { kind = 1.0; revN = Vt.x > 0.0 ? -U : U; }
        else { kind = 2.0; revN = Vt.y > 0.0 ? -Yv : Yv; }
      }
    }
    hit = clamp(hit, m0 + 0.002, m1 - 0.002);
    float lit = 1.0;
    #if NUM_DIR_LIGHTS > 0
      vec3 L = normalize((vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz);
      float lz = dot(L, N);
      if (lz > 0.02) {
        vec2 ex = hit + vec2(dot(L, U), L.y) * (hd / lz);
        float inside = step(m0.x, ex.x) * step(ex.x, m1.x) * step(m0.y, ex.y) * step(ex.y, m1.y);
        lit = mix(1.0, inside, smoothstep(0.0, 0.02, hd));
      }
    #endif
    vec2 gUv = (cid + hit / uCellM) / vec2(${COLS}, ${ROWS});
    vec3 nAlb;
    float nRough;
    float nMetal;
    vec3 nN;
    float glassK = 0.0;
    if (kind < 0.5) {
      nAlb = paneLook(paneGlass(gUv, dux, duy), clamp((hit - m0) / max(m1 - m0, vec2(1e-3)), 0.0, 1.0), fPaneW, tone, fBlind, fCurtain, fCloth, slats, 0.0);
      float ph = nightHash(cid * 1.37 + vec2(3.0, 7.0));
      nN = normalize(N + U * (ph - 0.5) * 0.04 + Yv * (fract(ph * 7.31) - 0.5) * 0.04);
      nRough = uGlassLook.x;
      nMetal = uGlassLook.y;
      glassK = 1.0;
      fPane = mix(fPane, clamp((hit - m0) / max(m1 - m0, vec2(1e-3)), 0.0, 1.0), nearK);
    } else {
      nAlb = wall * mix(0.9, 0.55, hd / max(d, 1e-3));
      nN = revN;
      nRough = wallRough;
      nMetal = uGlassLook.w;
    }
    nAlb *= mix(0.38, 1.0, lit);
    // The sill: a ledge under each opening (stone on masonry; its lit top and its face), and the shadow it drops on the wall.
    vec3 sAlb = deco;
    vec3 sN = wallN;
    float sill = uWinShape.y;
    float sx = step(m0.x - 0.07, wpm.x) * step(wpm.x, m1.x + 0.07) * presK;
    float sy = m0.y - sill;
    if (sx > 0.5 && wpm.y < m0.y && wpm.y >= sy) {
      float top = smoothstep(sy + sill * 0.5, sy + sill * 0.75, wpm.y);
      sN = normalize(mix(N, Yv + N * 0.25, top));
      sAlb = uDeco.x > 0.5 && uDeco.x < 1.5 ? stone * 1.1 : min(deco * 1.2 + 0.03, vec3(1.0));
    } else if (sx > 0.5 && wpm.y < sy && wpm.y > sy - sill * 2.0) {
      sAlb = deco * mix(0.62, 1.0, (sy - wpm.y) / (sill * 2.0));
    }
    vec3 eNear = vec3(0.0);
    #ifdef USE_EMISSIVEMAP
      eNear = textureGrad(emissiveMap, gUv, dux, duy).rgb * glassK * open;
    #endif
    fAlb = mix(fAlb, mix(sAlb, nAlb, open), nearK);
    fRough = mix(fRough, mix(wallRough, nRough, open), nearK);
    fMetal = mix(fMetal, mix(uGlassLook.w, nMetal, open), nearK);
    fNW = normalize(mix(fNW, normalize(mix(sN, nN, open)), nearK));
    fEm = mix(fEm, eNear, nearK);
  }
  diffuseColor.rgb *= fAlb;
}`;

/** The share of windows lit at the busiest of the evening (`occupancy` in buildings.ts, 18:00 to 20:00). */
export const PEAK_OCCUPANCY = 0.6;

/**
 * Lit windows at night. The emissive map is only a glass mask; which windows glow is decided per window (its cell on the
 * building, never wrapping) and per building (its night seed) against the time of day's occupancy, by the same rule as
 * `windowLight`. Each building has its habits by its seed: busy or quiet, early to bed or late, warm or cool light, a
 * stairwell lit all the way up; an office lights whole floors edge to edge; rooms are warm or cool, some dim, some with
 * a blind half down or the curtains drawn in, a few flickering with a television. The recessed glass carries the glow,
 * so lit panes stay inside their reveals. Then the wall's own light (fGlow), at night only.
 */
export const FACADE_NIGHT = /* glsl */ `
float nightK = totalEmissiveRadiance.r;
#ifdef USE_EMISSIVEMAP
  totalEmissiveRadiance *= fEm;
#endif
if (dot(totalEmissiveRadiance, vec3(1.0)) > 0.001) {
  vec2 cell = fCell;
  float s = fSN;
  if (uParallax < 0.5) windowDressing(cell, s, fHB, fHW, fHF, fBlind, fCurtain, fCloth);
  // The building's habits.
  float hB = fHB;
  float busy = 0.6 + 0.75 * fract(hB * 3.7);
  float lateK = 0.6 + 0.9 * fract(hB * 5.9);
  float share = min(uOccupancy * uStyleOcc * busy, 0.95) * pow(clamp(uOccupancy / ${PEAK_OCCUPANCY.toFixed(2)}, 0.0, 1.0), uLate * lateK);
  float hCell = nightHash(cell + vec2(s, s * 1.37 + 11.0));
  float hFloor = fHF;
  float wholeFloor = step(nightHash(vec2(cell.y + 41.0, s + 3.0)), uFloorShare);
  float lit = step(mix(hCell, hFloor, wholeFloor), share);
  // A stairwell: one column in every 9 to 13 round the building, lit from dusk to dawn.
  float stairP = 9.0 + floor(fract(hB * 13.1) * 5.0);
  float stair = step(fract(hB * 29.3), uStair) * step(abs(mod(cell.x, stairP) - floor(fract(hB * 17.9) * stairP)), 0.5) * step(0.01, uOccupancy);
  lit = max(lit, stair);
  float ht = nightHash(cell * 1.71 + vec2(s * 0.37 + 5.0, 9.0));
  float pick = clamp(ht + (fract(hB * 7.13) - 0.5) * 0.5, 0.0, 1.0);
  // Stronger than the lamps' own colours, and short of full brightness: the tone mapping bleaches a bright window.
  vec3 tint = pick < uTints.x ? vec3(1.0, 0.42, 0.12) : pick < uTints.y ? vec3(1.0, 0.55, 0.22) : pick < uTints.z ? vec3(1.0, 0.74, 0.44) : vec3(0.32, 0.66, 1.0);
  float hb = fHW;
  // One room in five or so lit only by a lamp somewhere inside.
  float bright = hb < 0.22 ? 0.25 + hb : 0.56 + 0.4 * (hb - 0.22);
  float shade = 1.0;
  if (stair > 0.5) {
    tint = mix(vec3(0.78, 0.92, 0.84), vec3(1.0, 0.8, 0.55), step(0.6, fract(hB * 41.3)));
    bright = 0.55;
  } else if (wholeFloor > 0.5) {
    // An office floor lit edge to edge: one light, one level.
    tint = mix(vec3(1.0, 0.5, 0.18), vec3(0.34, 0.68, 1.0), step(0.6, fract(hFloor * 9.1)));
    bright = 0.74;
  } else if (uTV > 0.5 && fract(ht * 17.3) < 0.07) {
    // A television in a dark room: blue-white, changing with the picture.
    float f = nightHash(vec2(floor(uTime * 5.0 + ht * 37.0), s + cell.x));
    tint = mix(vec3(0.3, 0.45, 1.0), vec3(0.78, 0.84, 1.0), f);
    bright = 0.28 + 0.22 * f;
  }
  // The two storeys one looks into from the street: every room has its own lamps, some only the light of the landing.
  bool tv = uTV > 0.5 && fract(ht * 17.3) < 0.07;
  if (stair < 0.5 && !tv && vFWorld.y - fract(vFUv.y * ${ROWS}) * uCellM.y < 6.5) {
    float hr = fract(hCell * 7.3);
    float hl = fract(hCell * 31.7);
    tint = hr < 0.42 ? vec3(1.0, 0.62, 0.32) : hr < 0.72 ? vec3(1.0, 0.78, 0.54) : vec3(0.55, 0.78, 1.0);
    bright = hl < 0.17 ? 0.12 : 0.5 + 0.35 * hl;
  }
  if (stair < 0.5 && fBlind > 0.0) {
    // The blind let down by day, the room's light dimly through it.
    float down = mix(smoothstep(1.0 - fBlind - fPaneW.y, 1.0 - fBlind + fPaneW.y, fPane.y), fBlind, fBig);
    shade = mix(1.0, 0.3, down);
  } else if (stair < 0.5 && fCurtain > 0.0) {
    // The curtains drawn in, the light through them in their colour.
    float open = smoothstep(fCurtain - fPaneW.x, fCurtain + fPaneW.x, fPane.x) * smoothstep(fCurtain - fPaneW.x, fCurtain + fPaneW.x, 1.0 - fPane.x);
    open = mix(open, 1.0 - 2.0 * fCurtain, fBig);
    shade = mix(0.4, 1.0, open);
    tint *= mix(normalize(fCloth + 0.25) * 1.2, vec3(1.0), open);
  }
  totalEmissiveRadiance *= lit * bright * shade * tint;
}
totalEmissiveRadiance += fGlow * nightK;`;

const fract = (x: number): number => x - Math.floor(x);

/** NIGHT_HASH in JavaScript (in double precision: a value within a float32's rounding of a threshold may differ). */
export function nightHash(x: number, y: number): number {
  let a = fract(x * 0.1031);
  let b = fract(y * 0.1031);
  let c = fract(x * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}

/**
 * Whether FACADE_NIGHT lights the window of cell (`cx`, `cy`) of a building of `style` whose night seed is `s` (whole
 * thousandths), at a window occupancy `occ` (`occupancy(hours)`), and whether it is its stairwell's: the shader's rule
 * line for line, for tests. The shader lights only glass the emissive mask draws, so this says nothing of whether the cell
 * has a window.
 */
export function windowLight(style: FacadeStyle, cx: number, cy: number, s: number, occ: number): { lit: boolean; stair: boolean } {
  const n = FACADE_STYLE_NIGHT[style];
  const hB = nightHash(s, 91);
  const busy = 0.6 + 0.75 * fract(hB * 3.7);
  const lateK = 0.6 + 0.9 * fract(hB * 5.9);
  const share = Math.min(occ * n.occ * busy, 0.95) * Math.min(Math.max(occ / PEAK_OCCUPANCY, 0), 1) ** (n.late * lateK);
  const hCell = nightHash(cx + s, cy + s * 1.37 + 11);
  const hFloor = nightHash(cy * 1.13 + s, s * 0.71 + 17);
  const whole = nightHash(cy + 41, s + 3) <= n.floors;
  const P = 9 + Math.floor(fract(hB * 13.1) * 5);
  const mod = cx - P * Math.floor(cx / P);
  const stair = fract(hB * 29.3) <= n.stair && Math.abs(mod - Math.floor(fract(hB * 17.9) * P)) <= 0.5 && occ >= 0.01;
  return { lit: (whole ? hFloor : hCell) <= share || stair, stair };
}

/**
 * The shader's fit of a cell's window under its tier's roof (FACADE_MAIN's keep, keepN and topRow), line for line in
 * JavaScript for tests: whether the window of the cell whose floor is at `cellY0` is drawn, whether the one over it is,
 * and whether this is the top floor's (drawn, the one over it not). `facadeWindowFit` is the same rule for geometry.
 */
export function shaderWindowFit(style: FacadeStyle, cellY0: number, roofY: number): { keep: boolean; keepN: boolean; topRow: boolean } {
  const top = FACADE_TOP[style];
  const cell = FACADE_CELL[style];
  const win = FACADE_WINDOW[style];
  const roof = Math.floor(Math.round(roofY * FACADE_TOP_SCALE)) / FACADE_TOP_SCALE;
  const m0 = win.y0 * cell.h;
  let m1 = win.y1 * cell.h;
  const over = cellY0 + m1 - (roof - top.headroom);
  let keep = over <= 0;
  if (over > 0 && top.minH > 0) {
    const shift = Math.min(Math.max(over, 0), Math.max(m0 - top.sill, 0));
    m1 -= over - shift;
    keep = m1 - m0 >= top.minH - 0.01;
  }
  const overN = over + cell.h;
  const keepN = overN <= 0 ? true : top.minH > 0 ? (win.y1 - win.y0) * cell.h - (overN - Math.min(overN, Math.max(win.y0 * cell.h - top.sill, 0))) >= top.minH - 0.01 : false;
  return { keep, keepN, topRow: keep && !keepN };
}

/**
 * Each style's night habits: `occ` scales the share of windows lit, `floors` is the share of floors lit or dark as a
 * whole (offices), `late` how fast its lights go out after the evening's peak (the share is multiplied by the
 * occupancy's fall from its peak to this power, times 0.6 to 1.5 by building: offices empty first, hotels last),
 * `stair` the share of buildings with a stairwell lit all night, `tints` the cumulative shares of warm, warm white and
 * neutral rooms (the rest cool), `tv` whether some rooms flicker with a television.
 */
export interface FacadeNight {
  occ: number;
  floors: number;
  late: number;
  stair: number;
  tints: readonly [number, number, number];
  tv: boolean;
}

const HOMES = [0.42, 0.72, 0.88] as const;
const WORK = [0.32, 0.56, 0.7] as const;

export const FACADE_STYLE_NIGHT: Record<FacadeStyle, FacadeNight> = {
  glassBlue: { occ: 0.85, floors: 0.5, late: 1, stair: 0, tints: WORK, tv: false },
  glassTeal: { occ: 0.85, floors: 0.5, late: 1, stair: 0, tints: WORK, tv: false },
  office: { occ: 0.85, floors: 0.5, late: 1, stair: 0.35, tints: WORK, tv: false },
  brick: { occ: 1, floors: 0, late: 0.6, stair: 0.55, tints: HOMES, tv: true },
  stucco: { occ: 1, floors: 0, late: 0.6, stair: 0.55, tints: HOMES, tv: true },
  house: { occ: 1.05, floors: 0, late: 0.9, stair: 0, tints: HOMES, tv: true },
  warehouse: { occ: 0.35, floors: 0, late: 0.3, stair: 0, tints: [0.1, 0.3, 0.5], tv: false },
  hotel: { occ: 1.1, floors: 0, late: 0.4, stair: 0.6, tints: [0.3, 0.8, 0.92], tv: true },
};

export const FACADE_PROGRAM = 'gta7-facade-v3';

/** The textures a facade material draws from, with where they came from (asset ids for the WebP sets). */
export interface FacadeMaps {
  map: THREE.Texture;
  normal: THREE.Texture;
  orm: THREE.Texture;
  /** True when all three came from the WebP sets in src/assets/textures. */
  pbr: boolean;
}

/** Own copies of the loaded wall maps (anisotropy is set per tier on them), or the procedural stand-ins. */
export function facadeMaps(style: FacadeStyle): FacadeMaps {
  const ids = facadeMapIds(style);
  const a = assets.texture(ids.albedo);
  const n = assets.texture(ids.normal);
  const o = assets.texture(ids.orm);
  if (a && n && o) {
    const copy = (t: THREE.Texture, id: string): THREE.Texture => {
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.userData = { ...c.userData, assetId: id };
      c.needsUpdate = true;
      return c;
    };
    return { map: copy(a, ids.albedo), normal: copy(n, ids.normal), orm: copy(o, ids.orm), pbr: true };
  }
  const f = facadeWallFallback(style);
  return { map: f.map, normal: f.normal, orm: f.orm, pbr: false };
}

export interface FacadeMaterialUniforms {
  occupancy: { value: number };
  time: { value: number };
  rain?: { value: number };
}

const linear = (hex: number): THREE.Color => new THREE.Color(hex);

/**
 * The material of one facade style. Every style shares one program (per-style values are uniforms). `flood`: walls whose
 * roof stands over this height (m) are floodlit at night (the stepped landmark's setbacks).
 */
export function createFacadeMaterial(style: FacadeStyle, seed: number, night: FacadeMaterialUniforms, bu: BuildingUniforms, flood = 1e6): THREE.MeshStandardMaterial {
  const look = FACADE_LOOK[style];
  const win = FACADE_WINDOW[style];
  const cell = FACADE_CELL[style];
  const tex = facadeTextures(style, seed);
  const maps = facadeMaps(style);
  const mat = new THREE.MeshStandardMaterial({
    map: maps.map,
    normalMap: maps.normal,
    roughnessMap: maps.orm,
    emissiveMap: tex.emissive,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0,
    roughness: look.roughness,
    metalness: look.metalness,
    normalScale: new THREE.Vector2(look.normalScale, look.normalScale),
    vertexColors: true,
  });
  mat.name = `facade-${style}`;
  // The old painted facade is now the glass layer: blinds, curtains and tinted panes seen in the recesses.
  tex.map.name = `facade-${style}-glass`;
  const sn = FACADE_STYLE_NIGHT[style];
  const top = FACADE_TOP[style];
  const uniforms = {
    uWinMap: { value: tex.map },
    uWinRect: { value: new THREE.Vector4(win.x0, win.y0, win.x1, win.y1) },
    uWinShape: { value: new THREE.Vector4(win.depth, win.sill, win.ribbon ? 1 : 0, win.skip) },
    uCellM: { value: new THREE.Vector2(cell.w, cell.h) },
    uWallLook: { value: new THREE.Vector4(look.tile, look.desaturate, look.meanLuma, look.normalScale) },
    uWallStain: { value: look.stain },
    uWallBase: { value: linear(look.base) },
    uGlassLook: { value: new THREE.Vector4(look.glassRoughness, look.glassMetalness, look.roughness, look.metalness) },
    uGlassAvg: { value: linear(look.glassAlbedo) },
    // Daylight should reveal the pane tint and reflections instead of turning every upper floor into one dark slab.
    uGlassScale: { value: style === 'glassBlue' || style === 'glassTeal' ? 0.72 : 0.86 },
    uParallax: bu.parallax,
    uOccupancy: night.occupancy,
    uTime: night.time,
    uRain: night.rain ?? { value: 0 },
    uStyleOcc: { value: sn.occ },
    uFloorShare: { value: sn.floors },
    uLate: { value: sn.late },
    uStair: { value: sn.stair },
    uTints: { value: new THREE.Vector3(...sn.tints) },
    uTV: { value: sn.tv ? 1 : 0 },
    uFlood: { value: flood },
    uTop: { value: new THREE.Vector4(top.headroom, top.minH > 0 ? 1 : 0, top.sill, top.minH) },
    uDeco: { value: new THREE.Vector4(top.deco, top.head, top.reach, 0) },
    uStone: { value: linear(top.stone) },
  };
  mat.userData.facade = { style, uniforms, maps, glass: tex.map };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSeed;\nflat varying float vSeed;\nvarying vec2 vFUv;\nvarying vec3 vFWorld;\nvarying vec3 vFNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeed = aSeed;\nvFUv = uv;\nvFWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFNormal = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nflat varying float vSeed;')
      .replace('void main() {', `${FACADE_PARS}\nvoid main() {`)
      .replace('#include <map_fragment>', FACADE_MAIN)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = min(fRough, mix(1.0, 0.22, uRain * 0.8));')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(fNW, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', FACADE_NIGHT);
    patchBuildingFog(shader, bu);
    shader.fragmentShader = '#define GTA7_GLOW_THROUGH_FOG\n' + shader.fragmentShader;
  };
  mat.customProgramCacheKey = () => FACADE_PROGRAM;
  return mat;
}

/** Every texture a facade material samples (for anisotropy per tier). */
export function facadeTexturesOf(mat: THREE.MeshStandardMaterial): THREE.Texture[] {
  const facade = mat.userData.facade as { glass?: THREE.Texture; textures?: THREE.Texture[] } | undefined;
  const out = [mat.map, mat.normalMap, mat.roughnessMap, mat.emissiveMap, facade?.glass, ...(facade?.textures ?? [])];
  return out.filter((t): t is THREE.Texture => !!t);
}

/**
 * Light of the trim's own after dark, carried in the trim batch's per-vertex seed as `kind * 10000 + param` (no mesh or
 * draw of its own): a landmark's crown floodlit from the roof it stands on (param: that roof in decimetres), warm on the
 * stepped crown's stone and gold, cool white on the others' steel and slate; an aircraft beacon's slow red pulse (param:
 * its phase in thousandths of a pulse); a plant room's louvres lit faintly from inside; glazing lit from inside (a
 * lantern, a glass roof's steps, a roof monitor: param its strength in thousandths); a lamp's lens over a door, a porch or
 * a garage, whose kind is `lamp` plus the FRONT_LIGHT it burns by (`lampGlow`).
 */
export const TRIM_GLOW = { warmFlood: 1, coolFlood: 2, beacon: 3, louvre: 4, glazing: 5, lamp: 6 } as const;
export type TrimGlowKind = keyof typeof TRIM_GLOW;

/** The trim seed of a glow of `kind` with its `param` (whole, 0 to 9999). */
export function trimGlow(kind: TrimGlowKind, param = 0): number {
  return TRIM_GLOW[kind] * 10000 + Math.max(0, Math.min(9999, Math.round(param)));
}

/** Seconds of one beacon's pulse: 2.6 to 3.4 by its phase, so no two blink in step for long. */
export function beaconPeriod(phase: number): number {
  return 2.6 + 0.8 * phase;
}

/** A beacon's light 0..1 at time `t` (s) and phase 0..1: a quick rise, a held flash, a slow fade, then dark. */
export function beaconPulse(t: number, phase: number): number {
  const p = beaconPeriod(phase);
  const x = (t / p + phase) % 1;
  const ss = (a: number, b: number, v: number) => {
    const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };
  return ss(0, 0.06, x) * (1 - ss(0.22, 0.45, x));
}

/**
 * The trim seed of a lamp's lens that burns as `kind`'s light does (city/openHours.ts): `sd` is a shop's packed hours, else
 * the front's seed (0 to 1).
 */
export function lampGlow(kind: FrontLight, sd = 0): number {
  return (TRIM_GLOW.lamp + FRONT_LIGHT[kind]) * 10000 + Math.max(0, Math.min(9999, Math.round(kind === 'shop' ? sd : sd * 1000)));
}

const TRIM_GLOW_GLSL = /* glsl */ `
if (vTGlow > 0.5) {
  float gk = floor((vTGlow + 0.5) / 10000.0);
  float gp = vTGlow - gk * 10000.0;
  vec3 g = vec3(0.0);
  if (gk < 2.5) {
    // Floodlights at the foot of the crown, aimed up its faces: strongest low, on the upright faces, none on the undersides.
    float up = max(vTWorldY - gp * 0.1, 0.0);
    float f = (0.3 + 0.7 * exp(-up / 12.0)) * clamp(1.0 - 0.55 * max(vTUp, 0.0) - max(-vTUp, 0.0), 0.0, 1.0);
    g = diffuseColor.rgb * (gk < 1.5 ? vec3(1.0, 0.78, 0.5) : vec3(0.78, 0.88, 1.0)) * 2.6 * f;
  } else if (gk < 3.5) {
    float ph = gp * 0.001;
    float x = fract(uGlowTime / (2.6 + 0.8 * ph) + ph);
    float pulse = smoothstep(0.0, 0.06, x) * (1.0 - smoothstep(0.22, 0.45, x));
    g = vec3(2.3, 0.1, 0.04) * (0.06 + pulse);
  } else if (gk < 4.5) {
    g = vec3(0.1, 0.13, 0.12);
  } else if (gk < 5.5) {
    g = vec3(1.0, 0.82, 0.58) * gp * 0.001;
  } else {
    float cls = gk - 6.0;
    g = vec3(1.6, 1.25, 0.8) * frontLit(cls, cls < 0.5 ? gp : gp * 0.001, uGlowHour, uGlowOcc);
  }
  totalEmissiveRadiance += g * uGlowNight;
}`;

/**
 * The trim's night light (TRIM_GLOW) on its material, after its other patches: how dark it is, the time in seconds for the
 * beacons, the hour and the windows' occupancy for the lamps. The faces' slope comes from the vertices, not the fragment's
 * `normal`: the software tier's stand-in material has none.
 */
export function withTrimGlow<T extends THREE.Material>(mat: T, u: Pick<NightUniforms, 'night' | 'time' | 'hour' | 'occupancy'>): T {
  const prev = mat.onBeforeCompile.bind(mat);
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uGlowNight = u.night;
    shader.uniforms.uGlowTime = u.time;
    shader.uniforms.uGlowHour = u.hour;
    shader.uniforms.uGlowOcc = u.occupancy;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSeed;\nflat varying float vTGlow;\nvarying float vTWorldY;\nvarying float vTUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTGlow = aSeed;\nvTWorldY = (modelMatrix * vec4(transformed, 1.0)).y;\nvTUp = normalize(mat3(modelMatrix) * objectNormal).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nflat varying float vTGlow;\nvarying float vTWorldY;\nvarying float vTUp;\nuniform float uGlowNight;\nuniform float uGlowTime;\nuniform float uGlowHour;\nuniform float uGlowOcc;${FRONT_LIT_GLSL}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${TRIM_GLOW_GLSL}`);
    shader.fragmentShader = '#define GTA7_GLOW_THROUGH_FOG\n' + shader.fragmentShader;
  };
  mat.customProgramCacheKey = () => `${prevKey()}|gta7-trim-glow`;
  return mat;
}
