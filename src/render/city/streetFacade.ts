// The realistic facades: scanned walls, window joinery baked from modelled windows (tex.window_atlas), rooms behind the
// glass drawn by interior mapping (tex.room_atlas), near-black glass that mirrors the sky over a skyline of roofs, and
// weathering under sills and cornices. Drawn on the same walls, cells and night rule as facadeShader.ts, which stays as
// the fallback where the atlases are not loaded (Node tests, `?assets=0`).

import * as THREE from 'three';
import { traceStreet, TRACE } from './glassTrace';
import { hashInts, type Building, type FacadeStyle } from '../../world/layout';
import { assets } from '../assets';
import { FACADE_CELL, FACADE_COLS, FACADE_ROWS, FACADE_TOP, FACADE_TOP_SCALE, FACADE_WINDOW } from '../textures';
import { FACADE_NIGHT, FACADE_STYLE_NIGHT, NIGHT_HASH, patchBuildingFog, type BuildingUniforms, type FacadeMaterialUniforms } from './facadeShader';

/** One window design of the atlas: its tile, and how far (m) the tile runs past the opening at the sides, foot and head. */
type Design = readonly [tile: number, side: number, foot: number, head: number];
const HOOD: Design = [0, 0.16, 0.2, 0.32];
const LINTEL: Design = [1, 0.16, 0.2, 0.32];
const ARCH: Design = [2, 0.16, 0.2, 0.42];
const PAIR: Design = [4, 0.2, 0.22, 0.22];
const CASEMENT: Design = [5, 0.2, 0.22, 0.22];
const RIBBON: Design = [6, 0, 0.1, 0.02];
const PUNCHED: Design = [7, 0, 0.1, 0.02];
const HOTEL: Design = [8, 0.1, 0.52, 0.06];
const HOUSE: Design = [9, 0.22, 0.22, 0.24];
const FACTORY: Design = [10, 0.1, 0.14, 0.06];
const CURTAIN: Design = [11, 0.1, 0.08, 0.08];
const CURTAIN_TALL: Design = [12, 0.1, 0.08, 0.08];

export interface StreetWall {
  set: string;
  /** Metres one repeat covers. */
  tile: number;
  /** Multiplies the scan's own colour (linear). */
  tint: readonly [number, number, number];
  /** Mean linear luminance of the scan. */
  luma: number;
  /** Courses of cut stone: block width and height (m), 0 for none. */
  joint: readonly [number, number];
  /** The scan's own colour is dropped (a red-painted sheet), its light and shade kept. */
  grey?: boolean;
  /** The mirror of this wall's glass head on, where it is not the style's (curtain walls come clear, silvered, bronze or blue). */
  f0?: readonly [number, number, number];
  /** Share of a style's buildings. */
  share: number;
}

const RED: StreetWall = { set: 'red_brick', tile: 1.4, tint: [1.2, 1.18, 1.2], luma: 0.163, joint: [0, 0], share: 0.45 };
const DARK: StreetWall = { set: 'red_brick_03', tile: 1, tint: [1.55, 1.5, 1.45], luma: 0.101, joint: [0, 0], share: 0.3 };
const BUFF: StreetWall = { set: 'bricks105', tile: 1.75, tint: [0.84, 1.06, 1.45], luma: 0.329, joint: [0, 0], share: 0.25 };
const LIME: StreetWall = { set: 'concrete_wall_008', tile: 2.7, tint: [2.05, 2.05, 2.5], luma: 0.242, joint: [1.2, 0.555], share: 0.4 };
/** Lapped boards, about 0.15 m to the weather, in the house's paint. */
const SIDING: StreetWall = { set: 'woodsiding009', tile: 1.2, tint: [1.42, 1.42, 1.4], luma: 0.534, joint: [0, 0], share: 0.6, grey: true };
const RENDER: StreetWall = { set: 'plastered_wall', tile: 2, tint: [1.25, 1.24, 1.26], luma: 0.404, joint: [0, 0], share: 0.35 };
const SPANDREL: StreetWall = { set: 'concrete_wall_008', tile: 2.7, tint: [0.13, 0.145, 0.17], luma: 0.242, joint: [0, 0], share: 1 };
const METAL: StreetWall = { set: 'box_profile_metal_sheet', tile: 3, tint: [6.6, 7.0, 7.2], luma: 0.045, joint: [0, 0], share: 0.5, grey: true };

export const STREET_WALLS: Record<FacadeStyle, readonly StreetWall[]> = {
  brick: [RED, DARK, BUFF],
  stucco: [RENDER, { ...BUFF, share: 0.3 }, { ...LIME, share: 0.35 }],
  office: [
    { ...LIME, share: 0.36 },
    { ...BUFF, share: 0.16 },
    // White precast, dark granite and red brick.
    { ...RENDER, tint: [1.62, 1.63, 1.66], joint: [1.5, 1.2], share: 0.22 },
    { ...LIME, tint: [0.52, 0.5, 0.55], joint: [1.5, 0.75], f0: [0.2, 0.21, 0.22], share: 0.14 },
    { ...RED, share: 0.12 },
  ],
  hotel: [{ ...RENDER, share: 1 }],
  house: [SIDING, { ...RENDER, share: 0.2 }, { ...RED, share: 0.12 }, { ...BUFF, share: 0.08 }],
  warehouse: [METAL, { ...DARK, share: 0.5 }],
  glassBlue: [
    { ...SPANDREL, share: 0.3 },
    { ...SPANDREL, tint: [1.9, 1.95, 2.0], f0: [0.4, 0.42, 0.43], share: 0.3 },
    { ...SPANDREL, tint: [0.2, 0.15, 0.1], f0: [0.25, 0.2, 0.15], share: 0.2 },
    { ...SPANDREL, tint: [0.3, 0.42, 0.6], f0: [0.2, 0.31, 0.45], share: 0.2 },
  ],
  glassTeal: [
    { ...SPANDREL, share: 0.4 },
    { ...SPANDREL, tint: [1.6, 1.62, 1.62], f0: [0.36, 0.41, 0.41], share: 0.35 },
    { ...SPANDREL, tint: [0.12, 0.13, 0.14], f0: [0.16, 0.18, 0.2], share: 0.25 },
  ],
};

interface StyleLook {
  designs: readonly Design[];
  /** Mirror strength of the glass head on: clear panes 0.08, coated curtain walls more, with their tint. */
  f0: readonly [number, number, number];
  /** First room of the atlas and how many (homes 0 to 4 and 7, offices 5 and 6). */
  rooms: readonly [number, number];
  roomDepth: number;
}
const CLEAR = [0.12, 0.125, 0.13] as const;
const LOOK: Record<FacadeStyle, StyleLook> = {
  brick: { designs: [LINTEL, HOOD, ARCH], f0: CLEAR, rooms: [0, 5], roomDepth: 4 },
  stucco: { designs: [CASEMENT, PAIR], f0: CLEAR, rooms: [0, 5], roomDepth: 4 },
  office: { designs: [RIBBON, PUNCHED], f0: [0.115, 0.117, 0.113], rooms: [5, 2], roomDepth: 6 },
  hotel: { designs: [HOTEL], f0: CLEAR, rooms: [0, 5], roomDepth: 4 },
  house: { designs: [HOUSE], f0: CLEAR, rooms: [0, 5], roomDepth: 4 },
  warehouse: { designs: [FACTORY], f0: CLEAR, rooms: [5, 2], roomDepth: 6 },
  glassBlue: { designs: [CURTAIN], f0: [0.24, 0.29, 0.34], rooms: [5, 2], roomDepth: 6 },
  glassTeal: { designs: [CURTAIN_TALL], f0: [0.23, 0.3, 0.3], rooms: [5, 2], roomDepth: 6 },
};

// The loader needs the same complete set as the renderer. Even one missing
// channel would switch every street and storefront back to painted facades.
const wallSets = new Set(Object.values(STREET_WALLS).flatMap((w) => w.map((x) => x.set)));
export const STREET_TEXTURES = [
  'tex.window_atlas.albedo', 'tex.window_atlas.normal', 'tex.room_atlas.albedo', 'tex.shop_atlas.albedo',
  ...[...wallSets].flatMap((s) => [`tex.${s}.albedo`, `tex.${s}.normal`, `tex.${s}.orm`]),
];

export function streetKitReady(): boolean {
  return STREET_TEXTURES.every((id) => !!assets.texture(id));
}

/** House paints, for boards: whites and creams by far the most, then greys, blues, greens and the odd strong one (linear). */
const SIDING_PAINTS: ReadonlyArray<readonly [number, number, number]> = [
  [0.92, 0.91, 0.88], [0.92, 0.91, 0.88], [0.86, 0.79, 0.64], [0.68, 0.69, 0.69], [0.45, 0.55, 0.62], [0.24, 0.3, 0.36], [0.47, 0.52, 0.4], [0.62, 0.5, 0.36], [0.82, 0.66, 0.36], [0.17, 0.22, 0.18], [0.34, 0.09, 0.07],
];

/** A boarded house's paint, or null for a house of another wall. */
export function sidingPaint(b: Building): readonly [number, number, number] | null {
  if (b.style !== 'house' || STREET_WALLS.house[streetWallOf(b)] !== SIDING) return null;
  return SIDING_PAINTS[hashInts(b.id, 0x9a17) % SIDING_PAINTS.length]!;
}

/** Which of its style's walls a building has. */
export function streetWallOf(b: Building, style: FacadeStyle = b.style): number {
  const walls = STREET_WALLS[style];
  if ((b.gabled ?? b.shed) && style === 'brick') return (b.gabled ?? b.shed)!.wall;
  // The bank is limestone.
  if (b.special === 'bank') return 0;
  let r = hashInts(b.id, 0x3a11) / 4294967296;
  for (let i = 0; i < walls.length - 1; i++) {
    r -= walls[i]!.share;
    if (r < 0) return i;
  }
  return walls.length - 1;
}

/** Paint and render colours that a real street has (linear multipliers of the wall): off-whites, greys, sand, a few faded tints. */
export const STREET_TINTS: Record<FacadeStyle, readonly number[]> = {
  glassBlue: [0xffffff, 0xf2f4f6, 0xe6e8ea],
  glassTeal: [0xffffff, 0xeef2f0],
  office: [0xffffff, 0xefe9de, 0xe4e2dc, 0xd8d8d6],
  brick: [0xffffff, 0xf0e4dc, 0xe2dcd8],
  stucco: [0xf6f1e8, 0xe6dccb, 0xdcdad4, 0xd6cbb6, 0xcfd2cf, 0xe0cdbb],
  house: [0xf4efe6, 0xdcd3c0, 0xc8cfd2, 0xd9c9b2, 0xcfd3c6, 0xe8e4dc, 0xbfb8ac, 0xd8bfae],
  warehouse: [0xffffff, 0xd8dcde, 0xe0dacf],
  hotel: [0xf8f5ef, 0xece4d6, 0xe4e6e6],
};

const COLS = FACADE_COLS.toFixed(1);
const ROWS = FACADE_ROWS.toFixed(1);

/**
 * Trace the city where its light map is available. On Low, outside the map and in
 * the distance, approximate it with a row of buildings 27 m across the street.
 */
export const GLASS_MIRROR = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
${TRACE}
if (gGlass > 0.01
#ifdef GTA7_PANE
    && paneWeight < 0.99
#endif
) {
  vec3 gR = normalize((vec4(reflect(-geometryViewDir, geometryNormal), 0.0) * viewMatrix).xyz);
  float gT = 27.0 / max(dot(gR, gN), 0.02);
  float gDown = gR.y < -1e-3 ? (gPos.y - 0.1) / -gR.y : 1e6;
  vec3 gP = gPos + gR * min(gT, gDown);
  // Along the row: lots of 19 m, and every building its own height and stone.
  float gU = dot(gP, vec3(gN.z, 0.0, -gN.x));
  float gLot = floor(gU / 19.0 + gSky.y);
  float gK = nightHash(vec2(gLot, 3.0 + floor(gSky.y * 7.0)));
  float gK2 = fract(gK * 17.3);
  float gTop = gSky.x * (0.3 + 0.85 * gK);
  float gA = clamp(fwidth(gP.y) * 0.6, 0.02, 40.0);
  float gRoof = gT < gDown ? 1.0 - smoothstep(gTop - gA, gTop + gA, gP.y) : 1.0;
  // Far down the street the haze has it.
  float gHaze = clamp(1.0 - gT / 260.0, 0.0, 1.0);
  vec3 gIrr = iblIrradiance * RECIPROCAL_PI;
  vec3 gSun = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
    vec3 gL = normalize((vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz);
    gSun = directionalLights[0].color * RECIPROCAL_PI;
    float gFace = max(-dot(gL, gN), 0.0) * smoothstep(0.0, 0.5, gP.y / max(gTop, 1.0) + 0.35);
  #else
    vec3 gL = vec3(0.0, 1.0, 0.0);
    float gFace = 0.0;
  #endif
  vec3 gC;
  if (gT < gDown) {
    vec2 gW = vec2(gU / 2.9, gP.y / 3.5);
    vec2 gF = clamp(fwidth(gW), 0.0, 1.0);
    vec2 gE = abs(fract(gW) - vec2(0.5, 0.55));
    vec2 gH = gK2 < 0.4 ? vec2(0.6, 0.24) : vec2(0.27, 0.3);
    vec2 gIn = 1.0 - smoothstep(gH - gF * 0.5 - 0.02, gH + gF * 0.5 + 0.02, gE);
    float gWin = mix(gIn.x * gIn.y, 0.38, smoothstep(0.35, 0.9, max(gF.x, gF.y)));
    vec3 gStone = gK2 < 0.25 ? vec3(0.27, 0.12, 0.08) : gK2 < 0.6 ? vec3(0.42, 0.37, 0.3) : gK2 < 0.8 ? vec3(0.5, 0.5, 0.48) : vec3(0.2, 0.22, 0.25);
    gC = (gIrr * 0.75 + gSun * gFace * 0.8) * mix(gStone, vec3(0.055, 0.06, 0.065), gWin);
    // Lamps behind some of its windows once the sky is dark.
    float gDark = 1.0 - smoothstep(0.02, 0.16, dot(gIrr, vec3(0.333)));
    gC += vec3(1.0, 0.72, 0.42) * 0.42 * gDark * gWin * step(0.72, nightHash(floor(gW) + gLot));
  } else {
    // The pavement near the wall, then the road.
    gC = (gIrr + gSun * max(gL.y, 0.0) * 0.45) * (gDown * dot(gR, gN) < 5.0 ? vec3(0.3, 0.29, 0.27) : vec3(0.1));
  }
  radiance = mix(radiance, mix(radiance, gC, gRoof * gHaze), gGlass);
}
#endif`;

/** Glass mirrors as f0 says; everything else stays an ordinary dielectric. After three's physical material is set up. */
export const GLASS_F0 = /* glsl */ `
material.specularColor = mix(material.specularColor, gF0, gGlass);
material.specularColorBlended = mix(material.specularColorBlended, gF0, gGlass);`;

export const GLASS_VARS = /* glsl */ `
float gGlass = 0.0;
vec3 gF0 = vec3(0.04);
// How tall the row across the street is and the pane's own building's number; the pane's place and the way it faces.
vec2 gSky = vec2(0.0);
vec3 gPos = vec3(0.0);
vec3 gN = vec3(0.0, 0.0, 1.0);`;

const ROOM_AT = /* glsl */ `
// The room behind a pane: the ray from p (m, from the room's lower left corner in the plane of the glass) along d (z into
// the room) to a wall of a box w by h by D, looked up in the picture taken from D in front of the glass.
vec3 roomAt(sampler2D tex, vec3 p, vec3 d, vec3 box, vec2 cell, vec2 grid, float flip, vec2 gx, vec2 gy, out float deep) {
  vec3 q = p / box;
  vec3 e = d / box;
  e = mix(e, vec3(1e-4), vec3(lessThan(abs(e), vec3(1e-4))));
  float t = min(min((step(0.0, e.x) - q.x) / e.x, (step(0.0, e.y) - q.y) / e.y), 1.0 / max(e.z, 1e-3));
  vec3 r = q + e * max(t, 0.0);
  deep = clamp(r.z, 0.0, 1.0);
  float k = 1.0 / (1.0 + deep);
  vec2 uv = clamp(0.5 + (r.xy - 0.5) * k, 0.004, 0.996);
  if (flip > 0.5) uv.x = 1.0 - uv.x;
  return textureGrad(tex, (cell + uv) / grid, gx * k / grid, gy * k / grid).rgb;
}`;

/** The room lookup for another glass material, with the hash the mirrored street needs. */
export const roomGlsl = (hash: boolean): string => `${hash ? NIGHT_HASH : ''}${ROOM_AT}`;

const PARS = /* glsl */ `
uniform sampler2D uJoin;
uniform sampler2D uJoinN;
uniform sampler2D uRooms;
uniform vec4 uDesign[3];
uniform float uDesigns;
uniform vec4 uWinRect;
uniform vec4 uWinShape;
uniform vec2 uCellM;
uniform vec4 uWallS;
uniform float uBlotch;
uniform vec3 uWallTint;
uniform vec3 uF0;
uniform vec3 uRoom;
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
varying vec2 vFUv;
varying vec3 vFWorld;
varying vec3 vFNormal;
${NIGHT_HASH}
float fPresent(vec2 cid) {
  float col = mod(cid.x, ${COLS});
  float row = ${(FACADE_ROWS - 1).toFixed(1)} - mod(cid.y, ${ROWS});
  if (uWinShape.w > 1.5) return abs(mod(col + row, 3.0) - 1.0) < 0.5 ? 0.0 : 1.0;
  if (uWinShape.w > 0.5) return mod(row, 2.0) < 0.5 ? 1.0 : 0.0;
  return 1.0;
}
void windowDressing(vec2 cid, float sN, out float hB, out float hW, out float hF, out float blind, out float curtain, out vec3 cloth) {
  hB = nightHash(vec2(sN, 91.0));
  hW = nightHash(cid * 0.73 + vec2(9.0, sN));
  hF = nightHash(vec2(cid.y * 1.13 + sN, sN * 0.71 + 17.0));
  blind = 0.0;
  curtain = 0.0;
  cloth = vec3(0.42, 0.4, 0.36);
  float hc = fract(hW * 11.7);
  if (uFloorShare > 0.0) {
    blind = fract(hF * 5.7) < 0.7 ? clamp(0.08 + 0.4 * fract(hF * 3.1) + 0.9 * (fract(hW * 7.0) - 0.5), 0.0, 0.95) : 0.0;
  } else if (hc < 0.55) {
    blind = hc < 0.1 ? 1.0 : 0.15 + 0.55 * fract(hc * 31.0);
  } else if (hc < 0.8) {
    curtain = 0.12 + 0.26 * fract(hc * 23.0);
    float k = fract(hc * 7.7);
    cloth = k < 0.5 ? vec3(0.46, 0.43, 0.38) : k < 0.7 ? vec3(0.3, 0.26, 0.2) : k < 0.85 ? vec3(0.2, 0.21, 0.22) : vec3(0.26, 0.15, 0.11);
  }
}
float fBox(float x, float a, float b, float h) {
  return smoothstep(a - h, a + h, x) * (1.0 - smoothstep(b - h, b + h, x));
}
float fLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// The room one bay wide behind a pane (as roomAt above has it), and where in it the eye's ray ends (at, 0..1). n is its
// number on the atlas: four pictures across and two down, and under them, half as tall, each room's left and right side wall
// seen straight on (scripts/assets/bake/roomwalls.py). From the pavement a side wall is nearly all one sees; the room's own
// picture has hardly a texel of it. A flipped room is its mirror image, so its walls change sides.
vec3 cellRoom(sampler2D tex, vec3 p, vec3 d, vec3 box, float n, float flip, vec2 gx, vec2 gy, out vec3 at) {
  vec3 q = p / box;
  vec3 e = d / box;
  e = mix(e, vec3(1e-4), vec3(lessThan(abs(e), vec3(1e-4))));
  vec2 s = (step(vec2(0.0), e.xy) - q.xy) / e.xy;
  float back = 1.0 / max(e.z, 1e-3);
  at = clamp(q + e * max(min(min(s.x, s.y), back), 0.0), 0.0, 1.0);
  if (s.x < min(s.y, back)) {
    float hand = abs(step(0.0, e.x) - flip);
    vec2 uv = clamp(vec2(hand > 0.5 ? 1.0 - at.z : at.z, at.y), 0.006, 0.994);
    float k = n * 2.0 + hand;
    vec2 along = vec2(min(abs(e.z / e.x), 1.0), 1.0);
    const vec2 g = vec2(4.0, 8.0);
    return textureGrad(tex, (vec2(mod(k, 4.0), 3.0 - floor(k / 4.0)) + uv) / g, gx * along / g, gy * along / g).rgb;
  }
  float k = 1.0 / (1.0 + at.z);
  vec2 uv = clamp(0.5 + (at.xy - 0.5) * k, 0.004, 0.996);
  if (flip > 0.5) uv.x = 1.0 - uv.x;
  return textureGrad(tex, (vec2(mod(n, 4.0), 3.0 - floor(n / 4.0)) + uv) / 4.0, gx * k / 4.0, gy * k / 4.0).rgb;
}`;
const MAIN = /* glsl */ `
vec3 fAlb;
float fRough;
float fMetal = 0.0;
vec3 fNW;
vec3 fEm = vec3(0.0);
vec2 fCell;
vec2 fPane = vec2(0.5);
vec2 fPaneW = vec2(0.03);
float fBig = 0.0;
float fSN = 0.0;
vec3 fGlow = vec3(0.0);
float fHB = 0.0;
float fHW = 0.0;
float fHF = 0.0;
float fBlind = 0.0;
float fCurtain = 0.0;
vec3 fCloth = vec3(0.0);
${GLASS_VARS}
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
  float roofY = floor(vSeed) / ${FACADE_TOP_SCALE.toFixed(1)};
  float sN = floor(fract(vSeed) * 1000.0 + 0.5);
  fSN = sN;
  vec2 h = fwidth(cc);
  vec2 gx = dFdx(cc) * uCellM;
  vec2 gy = dFdy(cc) * uCellM;
  vec2 px = max(h * uCellM, vec2(1e-4));
  float big = smoothstep(0.35, 1.0, max(h.x, h.y));
  fBig = big;

  // --- the window's opening, fitted under the roof as shaderWindowFit has it
  float pres = fPresent(cid);
  bool ribbon = uWinShape.z > 0.5;
  vec2 m0 = uWinRect.xy * uCellM;
  vec2 m1 = uWinRect.zw * uCellM;
  float cellY0 = vFWorld.y - pm.y;
  float over = cellY0 + m1.y - (roofY - uTop.x);
  float keep = step(over, 0.0);
  float shiftM = 0.0;
  if (over > 0.0 && uTop.y > 0.5) {
    shiftM = clamp(over, 0.0, max(m0.y - uTop.z, 0.0));
    m1.y -= over - shiftM;
    keep = step(uTop.w - 0.01, m1.y - m0.y);
  }
  float overN = over + uCellM.y;
  float keepN = overN <= 0.0 ? 1.0 : (uTop.y > 0.5 ? step(uTop.w - 0.01, (uWinRect.w - uWinRect.y) * uCellM.y - (overN - min(overN, max(uWinRect.y * uCellM.y - uTop.z, 0.0)))) : 0.0);
  float topRow = keep * (1.0 - keepN);
  vec2 wpm = pm + vec2(0.0, shiftM);
  windowDressing(cid, sN, fHB, fHW, fHF, fBlind, fCurtain, fCloth);
  float every = 0.0;
  if (uDeco.x > 2.5 && uDeco.x < 3.5) {
    float v = mod(sN, 3.0);
    every = topRow > 0.5 ? 1.0 : (v < 0.5 ? 0.0 : (v < 1.5 ? 2.0 : 1.0));
  }
  float lP = every > 0.5 && mod(cid.x, every) < 0.5 ? 1.0 : 0.0;
  float rP = every > 0.5 && mod(cid.x + 1.0, every) < 0.5 ? 1.0 : 0.0;
  vec2 o0 = m0;
  vec2 o1 = m1;
  if (ribbon) {
    o0.x = mix(-1.0, uDeco.y, lP);
    o1.x = mix(uCellM.x + 1.0, uCellM.x - uDeco.y, rP);
  }
  float louvre = uDeco.x > 3.5 && roofY > 30.0 ? topRow : 0.0;
  // Walls past BLANK_V (houses.ts: gables, dormers' cheeks) have no windows.
  float presK = pres * keep * (1.0 - louvre) * step(vFUv.y, 500.0);
  float win = fBox(wpm.x, o0.x, o1.x, px.x * 0.5) * fBox(wpm.y, o0.y, o1.y, px.y * 0.5) * presK;
  vec2 size = m1 - m0;
  fPane = clamp((wpm - m0) / max(size, vec2(1e-3)), 0.0, 1.0);
  fPaneW = max(h * uCellM / max(size, vec2(1e-3)), vec2(0.02));

  // --- the wall, varied over metres so that no repeat shows, and weathered
  vec2 wm = vec2(vFUv.x * uCellM.x * ${COLS}, vFWorld.y);
  vec2 wuv = wm / uWallS.x;
  vec2 bOff = vec2(fHB * 7.3, fHB * 3.1);
  vec4 wt = texture2D(map, wuv);
  wt.rgb = mix(wt.rgb, vec3(fLuma(wt.rgb)), uWinShape.y);
  float blotch = fLuma(textureLod(map, wm / (uWallS.x * 7.3) + bOff, uBlotch).rgb) / uWallS.y;
  float broad = fLuma(textureLod(map, wm.yx / (uWallS.x * 23.0) + bOff.yx, min(uBlotch + 1.0, 6.0)).rgb) / uWallS.y;
  vec3 wall = wt.rgb * uWallTint * clamp(mix(1.0, blotch, 0.42), 0.6, 1.4) * clamp(mix(1.0, broad, 0.5), 0.7, 1.3);
  float run = fLuma(textureLod(map, vec2(wm.x / (uWallS.x * 1.7), wm.y / (uWallS.x * 30.0)) + bOff, 2.0).rgb) / uWallS.y;
  run = clamp(1.35 - run * 0.75, 0.0, 1.0);
  // Soot and rain: under the sills, under the cornice, above the pavement and in the lee of the string courses.
  float under = m0.y - wpm.y;
  float sillX = ribbon ? 1.0 : fBox(wpm.x, m0.x - 0.12, m1.x + 0.12, 0.1);
  float grime = presK * sillX * step(0.0, under) * exp(-max(under, 0.0) * 1.7) * 0.62;
  float side = ribbon ? 0.0 : (fBox(wpm.x, m0.x - 0.2, m0.x + 0.02, 0.08) + fBox(wpm.x, m1.x - 0.02, m1.x + 0.2, 0.08)) * step(0.0, under) * presK;
  grime += side * exp(-max(under, 0.0) * 1.1) * 0.4;
  float drop = max(roofY - 0.3 - vFWorld.y, 0.0);
  // Under a house's eaves the wall stays dry.
  if (uWinShape.w < 1.5) grime += exp(-drop * 0.75) * 0.75;
  grime += 0.18 * smoothstep(0.25, 0.8, run);
  wall *= mix(vec3(1.0), vec3(0.42, 0.39, 0.36), clamp(grime * (0.25 + run), 0.0, 0.8));
  float wallRough = 0.85;
  #ifdef USE_ROUGHNESSMAP
    vec3 orm = texture2D(roughnessMap, wuv).rgb;
    wallRough = clamp(orm.g, 0.35, 1.0);
    wall *= mix(1.0, orm.r, 0.7);
  #endif
  vec3 wallN = N;
  #ifdef USE_NORMALMAP
    vec3 tn = texture2D(normalMap, wuv).xyz * 2.0 - 1.0;
    wallN = normalize(U * tn.x + Yv * tn.y + N * max(tn.z, 0.2));
  #endif
  if (uWallS.z > 0.0) {
    // Cut stone in running bond.
    float row = floor(wm.y / uWallS.w);
    vec2 j = vec2(fract(wm.x / uWallS.z + 0.5 * mod(row, 2.0)) * uWallS.z, fract(wm.y / uWallS.w) * uWallS.w);
    vec2 e = min(j, uWallS.zw - j);
    float vis = 1.0 - smoothstep(0.03, 0.09, max(px.x, px.y));
    float gap = 1.0 - min(smoothstep(0.004, 0.012 + px.x, e.x), smoothstep(0.004, 0.012 + px.y, e.y));
    float blk = nightHash(vec2(floor(wm.x / uWallS.z + 0.5 * mod(row, 2.0)), row + sN));
    wall *= mix(1.0, 0.9 + 0.2 * blk, vis) * (1.0 - 0.5 * gap * vis);
  }
  fAlb = wall;
  fRough = wallRough;
  fNW = wallN;
  if (louvre > 0.5) {
    float lk = fBox(pm.x, uWinRect.x * uCellM.x, uWinRect.z * uCellM.x, px.x) * fBox(pm.y, uWinRect.y * uCellM.y, uWinRect.w * uCellM.y, px.y);
    float s = fract(pm.y / 0.16);
    float blade = mix(0.55, smoothstep(0.0, 0.45, s) * (1.0 - smoothstep(0.7, 1.0, s)), 1.0 - smoothstep(0.03, 0.06, px.y));
    fAlb = mix(fAlb, mix(vec3(0.02), vec3(0.14, 0.145, 0.15), blade), lk);
    fGlow += vec3(0.05, 0.065, 0.06) * (1.0 - blade) * lk;
  }
  if (uDeco.x > 2.5 && uDeco.x < 3.5 && mod(sN, 3.0) > 1.5 && roofY < 17.0) {
    float q = fract(cc.x);
    float up = max(vFWorld.y - 4.0, 0.0);
    float spread = 0.1 + 0.05 * up;
    float dq = min(q, 1.0 - q);
    fGlow += fAlb * vec3(0.95, 0.72, 0.45) * 0.5 * exp(-dq * dq / (spread * spread)) * exp(-up / 5.0) * (1.0 - win);
  }
  if (roofY > uFlood) {
    float fromTop = roofY - vFWorld.y;
    fGlow += fAlb * vec3(1.0, 0.8, 0.52) * 0.55 * (0.35 + 0.65 * clamp(fromTop / 5.0, 0.0, 1.0)) * (1.0 - win);
  }

  // --- the joinery, and the glass behind it
  float pick = floor(fract(fHB * 23.7) * uDesigns);
  vec4 ds = pick < 0.5 ? uDesign[0] : pick < 1.5 ? uDesign[1] : uDesign[2];
  // One sash window in three is pushed up a little.
  if (ds.x == 1.0 && fract(fHW * 31.0) < 0.3) ds.x = 3.0;
  vec3 Vw = normalize(vFWorld - cameraPosition);
  vec3 Vt = vec3(dot(Vw, U), Vw.y, max(-dot(Vw, N), 0.02));
  float far = 1.0 - smoothstep(0.05, 0.14, max(h.x, h.y));
  float d = uWinShape.x * uParallax * far;
  vec2 hit = wpm;
  float hd = 0.0;
  float kind = 0.0;
  vec3 revN = N;
  if (win > 0.001 && d > 0.001) {
    float tg = d / Vt.z;
    float tx = 1e6;
    float ty = 1e6;
    bool sideR = Vt.x > 0.0 ? o1.x < uCellM.x + 0.5 : o0.x > -0.5;
    if (sideR && abs(Vt.x) > 1e-5) tx = max(((Vt.x > 0.0 ? o1.x : o0.x) - wpm.x) / Vt.x, 0.0);
    if (abs(Vt.y) > 1e-5) ty = max(((Vt.y > 0.0 ? o1.y : o0.y) - wpm.y) / Vt.y, 0.0);
    float t = min(tg, min(tx, ty));
    hit = wpm + Vt.xy * t;
    hd = Vt.z * t;
    if (t < tg) {
      if (tx < ty) { kind = 1.0; revN = Vt.x > 0.0 ? -U : U; }
      else { kind = 2.0; revN = Vt.y > 0.0 ? -Yv : Yv; }
    }
  }
  float lit = 1.0;
  #if NUM_DIR_LIGHTS > 0
    if (hd > 0.001) {
      vec3 L = normalize((vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz);
      float lz = dot(L, N);
      if (lz > 0.02) {
        vec2 ex = hit + vec2(dot(L, U), L.y) * (hd / lz);
        vec2 sf = vec2(0.012) + px * 0.5;
        lit = mix(1.0, fBox(ex.x, o0.x, o1.x, sf.x) * fBox(ex.y, o0.y, o1.y, sf.y), smoothstep(0.0, 0.02, hd));
      }
    }
  #endif
  // The atlas tile: the opening, however tall it is here, and the margins round it in metres.
  vec2 tq = win > 0.5 ? hit : wpm;
  if (ribbon) tq.x = mod(tq.x, uCellM.x);
  vec2 full = size + vec2(2.0 * ds.y, ds.z + ds.w);
  vec2 q = (tq - m0 + ds.yz) / full;
  float inT = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0) * presK;
  vec4 join = vec4(0.0);
  vec3 jn = vec3(0.5, 0.5, 1.0);
  vec2 at = vec2(mod(ds.x, 4.0), 3.0 - floor(ds.x / 4.0));
  if (inT > 0.5) {
    vec2 tuv = (at + clamp(q, 0.003, 0.997)) * 0.25;
    vec2 tgx = gx / full * 0.25;
    vec2 tgy = gy / full * 0.25;
    join = textureGrad(uJoin, tuv, tgx, tgy);
    jn = textureGrad(uJoinN, tuv, tgx, tgy).rgb;
    join.a = smoothstep(0.02, 1.0, join.a);
  }
  // Painted joinery takes the building's paint; the hoods come black.
  float inside = win;
  vec3 paint = vec3(1.0);
  float pk = fract(fHB * 61.0);
  if (ds.x > 0.5 && ds.x < 5.5 && ds.x != 4.0) paint = pk < 0.35 ? vec3(1.0) : pk < 0.55 ? vec3(0.09, 0.1, 0.1) : pk < 0.7 ? vec3(0.1, 0.17, 0.13) : pk < 0.85 ? vec3(0.3, 0.2, 0.13) : vec3(0.72, 0.66, 0.52);
  else if (ds.x > 5.5 && ds.x < 8.5) paint = pk < 0.45 ? vec3(0.13, 0.13, 0.13) : pk < 0.75 ? vec3(0.8) : vec3(0.24, 0.17, 0.11);
  else if (ds.x > 9.5) paint = ds.x < 10.5 ? vec3(0.16, 0.19, 0.18) : vec3(0.42, 0.44, 0.46);
  vec3 jAlb = join.rgb * mix(vec3(1.0), paint, inside);
  vec3 tnj = jn * 2.0 - 1.0;
  vec3 jN = normalize(U * tnj.x + Yv * tnj.y + N * sqrt(max(1.0 - dot(tnj.xy, tnj.xy), 0.05)));

  if (win > 0.001) {
    vec3 a;
    float r;
    vec3 n;
    float gl = 0.0;
    vec3 em = vec3(0.0);
    if (kind > 0.5) {
      // (A boarded house's openings are lined with painted wood, not with its boards.)
      a = (uDeco.x > 3.5 ? vec3(0.1) : uWinShape.w > 1.5 ? vec3(0.62, 0.6, 0.56) : wall) * mix(0.95, 0.5, hd / max(uWinShape.x, 1e-3));
      // A head sees the street before it as well as under it: facing straight down it was black at night, a row of dots
      // where it is thinner than a pixel. And a lit room lights its own reveal, most at the glass.
      n = kind > 1.5 && Vt.y > 0.0 ? normalize(revN + 0.7 * N) : revN;
      r = wallRough;
      em = a * mix(0.3, 0.7, clamp(hd / d, 0.0, 1.0));
    } else {
      // Behind the glass: the room, a blind let down in front of it or curtains drawn in.
      vec2 pane = clamp((hit - m0) / max(size, vec2(1e-3)), 0.0, 1.0);
      if (ribbon) pane.x = fract(hit.x / uCellM.x);
      fPane = pane;
      float cover = 0.0;
      vec3 cl = vec3(0.0);
      if (fBlind > 0.0) {
        cover = smoothstep(1.0 - fBlind - fPaneW.y, 1.0 - fBlind + fPaneW.y, pane.y);
        float sl = fract(hit.y / 0.05);
        float fine = 1.0 - smoothstep(0.012, 0.03, px.y);
        cl = (fract(fHB * 47.0) < 0.5 ? vec3(0.52, 0.5, 0.45) : vec3(0.4, 0.37, 0.31)) * mix(1.0, 0.62 + 0.5 * sl, fine * step(0.35, fract(fHB * 53.0)));
      } else if (fCurtain > 0.0) {
        float ed = min(pane.x, 1.0 - pane.x);
        cover = 1.0 - smoothstep(fCurtain - fPaneW.x, fCurtain + fPaneW.x, ed + 0.02 * sin(pane.y * 5.0 + fHW * 20.0));
        float fold = sin(hit.x * 62.0 + 1.7 * sin(hit.x * 17.0 + fHW * 9.0));
        cl = fCloth * (0.72 + 0.28 * fold * (1.0 - smoothstep(0.012, 0.03, px.x)));
      }
      float room = uRoom.x + floor(nightHash(cid + vec2(sN * 0.31, 5.0)) * uRoom.y);
      if (uFloorShare < 0.01 && fract(fHW * 41.0) < 0.14) room = 7.0;
      float deep;
      vec3 rm = vec3(0.16, 0.14, 0.12);
      // Its light: from the ceiling, or in one room of three from a lamp low in a corner, and so much less farther off.
      float lamp = 1.0;
      deep = 0.5;
      // (Nothing is looked up behind a blind, a curtain or a bar.)
      if (uParallax > 0.5 && far > 0.01 && max(cover, join.a) < 0.995) {
        vec3 rp = vec3(clamp(ribbon ? mod(hit.x, uCellM.x) : hit.x, 0.02, uCellM.x - 0.02), clamp(hit.y - shiftM, 0.05, uCellM.y - 0.1), 0.0);
        vec3 box = vec3(uCellM.x, uCellM.y - 0.2, uRoom.z);
        vec3 end;
        rm = cellRoom(uRooms, rp, Vt, box, room, step(0.5, fract(fHW * 19.0)), gx / uCellM, gy / uCellM, end);
        deep = end.z;
        bool low = fract(fHW * 53.0) < 0.33;
        vec3 off = (end - (low ? vec3(fract(fHW * 67.0) < 0.5 ? 0.2 : 0.8, 0.34, 0.6) : vec3(0.5, 0.86, 0.42))) * box;
        lamp = low ? 0.24 + 1.9 / (1.0 + dot(off, off) * 1.1) : 0.34 + 1.25 / (1.0 + dot(off, off) * 0.45);
      }
      vec3 day = rm * mix(0.42, 0.13, deep);
      a = mix(day, cl * 0.95, cover) * mix(0.45, 1.0, lit);
      em = mix(rm * 2.4 * lamp, cl * 1.7 + 0.12, cover);
      gl = 1.0;
      vec2 leaf = floor(pane * vec2(2.0, 2.0));
      float ph = nightHash(cid * 1.37 + leaf * 3.1 + vec2(3.0, 7.0));
      vec2 wob = vec2(sin(hit.y * 3.1 + ph * 20.0), sin(hit.x * 3.7 + ph * 31.0)) * 0.0014;
      n = normalize(N + U * ((ph - 0.5) * 0.009 + wob.x) + Yv * ((fract(ph * 7.31) - 0.5) * 0.009 + wob.y));
      r = 0.03 + 0.05 * grime;
      // Dust in the corners of the panes.
      float ao = jn.b;
      a = mix(a, vec3(0.16, 0.15, 0.13), 0.16 * (1.0 - ao));
      a *= mix(0.5, 1.0, ao);
      // The joinery in front.
      vec3 ja = jAlb * mix(0.4, 1.0, jn.b) * mix(0.42, 1.0, lit);
      a = mix(a, ja, join.a);
      n = normalize(mix(n, jN, join.a));
      r = mix(r, 0.55, join.a);
      gl *= 1.0 - join.a;
      em *= gl;
      // The sky's mirror is cut off in the depth of the reveal.
      gl *= mix(0.75, 1.0, ao);
    }
    fAlb = mix(fAlb, a, win);
    fNW = normalize(mix(fNW, n, win));
    fRough = mix(fRough, r, win);
    gGlass = gl * win;
    fEm = em * win;
  }
  if (win < 0.999) {
    // Lintels, hoods, sills and frames that stand on the wall round the opening, with their shade on it.
    float oc = inT > 0.5 ? jn.b : 1.0;
    vec3 onWall = fAlb * mix(0.35, 1.0, oc);
    vec3 stoneC = join.rgb * (0.62 + 0.38 * clamp(blotch, 0.6, 1.3)) * mix(vec3(1.0), vec3(0.62, 0.59, 0.55), clamp(grime, 0.0, 1.0)) * mix(0.45, 1.0, oc);
    // A ribbon's own bars stop at its ends: none on the pier between two.
    float onA = ribbon && wpm.y > m0.y && wpm.y < m1.y ? 0.0 : join.a;
    vec3 c = mix(onWall, stoneC, onA);
    fAlb = mix(c, fAlb, win);
    fNW = normalize(mix(mix(fNW, jN, onA), fNW, win));
    fRough = mix(mix(fRough, 0.7, onA), fRough, win);
  }
  // Far off, a cell of a few pixels goes to its mean.
  if (big > 0.0) {
    vec2 ar = (ribbon ? vec2(1.0, size.y) : size) / (ribbon ? vec2(1.0, uCellM.y) : uCellM);
    float share = step(vFUv.y, 500.0) * ar.x * ar.y * keep * (uWinShape.w > 1.5 ? 0.667 : (uWinShape.w > 0.5 ? 0.5 : 1.0));
    fAlb = mix(fAlb, mix(wall, vec3(0.09, 0.09, 0.088), share), big);
    gGlass = mix(gGlass, share, big);
    fRough = mix(fRough, mix(wallRough, 0.2, share), big);
    fNW = normalize(mix(fNW, N, big));
    fEm = mix(fEm, vec3(0.5) * share, big);
  }
  gF0 = uF0;
  // A tower stands among towers.
  gSky = vec2(clamp(roofY, 14.0, 120.0), sN * 0.37);
  gPos = vFWorld;
  gN = N;
  diffuseColor.rgb *= mix(fAlb, fAlb / max(vColor.rgb, vec3(0.05)), clamp(gGlass + join.a, 0.0, 1.0));
}`;

/** The street kit's material for one style and one of its walls. All of them share one program. */
export function createStreetFacade(style: FacadeStyle, wallIx: number, night: FacadeMaterialUniforms, bu: BuildingUniforms, flood = 1e6): THREE.MeshStandardMaterial {
  const wall = STREET_WALLS[style][wallIx]!;
  const look = LOOK[style];
  const win = FACADE_WINDOW[style];
  const cell = FACADE_CELL[style];
  const top = FACADE_TOP[style];
  const sn = FACADE_STYLE_NIGHT[style];
  const tex = (id: string, repeat: boolean): THREE.Texture => {
    const t = assets.texture(id)!.clone();
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.userData = { ...t.userData, assetId: id };
    t.needsUpdate = true;
    return t;
  };
  const maps = { map: tex(`tex.${wall.set}.albedo`, true), normal: tex(`tex.${wall.set}.normal`, true), orm: tex(`tex.${wall.set}.orm`, true), pbr: true };
  const join = sharedAtlas('tex.window_atlas.albedo');
  const joinN = sharedAtlas('tex.window_atlas.normal');
  const rooms = sharedAtlas('tex.room_atlas.albedo');
  const mat = new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normal, roughnessMap: maps.orm, emissive: 0xffffff, emissiveIntensity: 0, roughness: 1, metalness: 0, vertexColors: true });
  mat.name = `facade-${style}`;
  const design = [0, 1, 2].map((i) => new THREE.Vector4(...look.designs[Math.min(i, look.designs.length - 1)]!));
  const uniforms = {
    uJoin: { value: join },
    uJoinN: { value: joinN },
    uRooms: { value: rooms },
    uDesign: { value: design },
    uDesigns: { value: look.designs.length },
    uWinRect: { value: new THREE.Vector4(win.x0, win.y0, win.x1, win.y1) },
    uWinShape: { value: new THREE.Vector4(style === 'glassBlue' || style === 'glassTeal' ? 0.1 : style === 'office' ? 0.18 : style === 'house' ? 0.08 : 0.2, wall.grey ? 1 : 0, win.ribbon ? 1 : 0, win.skip) },
    uCellM: { value: new THREE.Vector2(cell.w, cell.h) },
    uWallS: { value: new THREE.Vector4(wall.tile, wall.luma, wall.joint[0], wall.joint[1]) },
    uWallTint: { value: new THREE.Vector3(...wall.tint) },
    uF0: { value: new THREE.Vector3(...(wall.f0 ?? look.f0)) },
    uRoom: { value: new THREE.Vector3(look.rooms[0], look.rooms[1], look.roomDepth) },
    uParallax: bu.parallax,
    uBlotch: bu.blotch,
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
  };
  mat.userData.facade = { style, uniforms, maps, textures: [join, joinN, rooms] };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSeed;\nflat varying float vSeed;\nvarying vec2 vFUv;\nvarying vec3 vFWorld;\nvarying vec3 vFNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeed = aSeed;\nvFUv = uv;\nvFWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFNormal = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nflat varying float vSeed;')
      .replace('void main() {', `${PARS}\nvoid main() {`)
      .replace('#include <map_fragment>', MAIN)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = min(fRough, mix(1.0, 0.3, uRain * 0.8));')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(fNW, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', FACADE_NIGHT.replace('#ifdef USE_EMISSIVEMAP', '#if 1'))
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${GLASS_F0}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${GLASS_MIRROR}`);
    traceStreet(shader, bu);
    patchBuildingFog(shader, bu);
    shader.fragmentShader = '#define GTA7_GLOW_THROUGH_FOG\n' + shader.fragmentShader;
  };
  mat.customProgramCacheKey = () => 'gta7-street-facade';
  return mat;
}

const atlasCache = new Map<string, { source: THREE.Texture; copy: THREE.Texture }>();

/** One copy of an atlas (clamped, or a repeating scan) for every material that samples it. */
export function sharedAtlas(id: string, repeat = false): THREE.Texture {
  const source = assets.texture(id)!;
  const got = atlasCache.get(id);
  if (got?.source === source) return got.copy;
  const copy = source.clone();
  copy.wrapS = copy.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  copy.userData = { ...copy.userData, assetId: id };
  copy.needsUpdate = true;
  atlasCache.set(id, { source, copy });
  return copy;
}
