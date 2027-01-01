// Ground surface materials for the city: PBR sets from the asset library (asphalt, grass, sand) with procedural
// fallbacks, and a world-space detail patch per surface (repairs, cracks, lane wear, kerb grime, lawn edges, sand
// ripples and the wet band along the shore). Uniforms only at runtime; the software tier keeps the plain procedural
// surfaces. Every ground texture follows the tier's anisotropic filtering (setAnisotropy).

import * as THREE from 'three';
import { registerDebug } from '../../debug';
import { BEACH_W, CURB_H, LANE_W, SAND_DROP, WATER_Y } from '../../world/constants';
import type { StaticWorld } from '../../world/staticWorld';
import { assets } from '../assets';
import { cloudNoiseTexture, groundSurface, type GroundTex } from '../textures';
import { countyShore, seaDrawnDepth, surfPhases, type CountyShore } from '../sea';
import { seaShore } from '../seaShore';
import { foamLaceGlsl, foamTexture, sandRipplesTexture } from '../shoreFoam';
import { SURF_SWASH_GLSL } from '../waves';
import { streetFrom, streetTo } from './shapes';
import { KERBSTONE_W, LAWN_OVERHANG } from './verges';
import { cityRoadGlsl, COURT_GLSL, crackGlsl, DETAIL_PARS_GLSL, grassHighGlsl, KERB_HIGH_GLSL, LOT_HIGH_GLSL, PAINT_HIGH_GLSL, PAVING_HIGH_GLSL, ROAD_DECODE_GLSL, PLAIN_HIGH_GLSL, ROAD_HIGH_GLSL, SAND_HIGH_GLSL, SAND_NORMAL_HIGH_GLSL, STREET_WEAR_GLSL } from './groundDetail';

// Our scanned ground uses the same ORM texture and UVs for occlusion (red) and roughness
// (green). Reuse the existing sample in the two materials at WebGL 2's sampler limit.
export function groundOcclusion(mat: THREE.MeshStandardMaterial): string {
  if (!mat.aoMap || mat.aoMap !== mat.roughnessMap) return '#include <aomap_fragment>';
  return THREE.ShaderChunk.aomap_fragment.replace('texture2D( aoMap, vAoMapUv )', 'texelRoughness');
}

export type GroundDetail = 'road' | 'lot' | 'kerb' | 'curb' | 'grass' | 'sand' | 'paving' | 'plain';
export type AnisoTier = 'high' | 'medium' | 'low' | 'software';

/** Anisotropic filtering per tier, capped by the GPU (min(cap, maxAnisotropy)). */
export const ANISOTROPY_CAP: Readonly<Record<AnisoTier, number>> = { high: 16, medium: 8, low: 4, software: 1 };

export function anisotropyFor(tier: AnisoTier, maxAnisotropy: number): number {
  const max = maxAnisotropy >= 1 ? Math.floor(maxAnisotropy) : 1;
  return Math.max(1, Math.min(ANISOTROPY_CAP[tier], max));
}

/** PBR sets in src/assets/textures and the world size (m) of one repeat, with their tint (linear multiplier). */
interface PbrSpec {
  set: string;
  tile: number;
  tint: [number, number, number];
  normalScale: number;
  /** How much the set's ambient-occlusion channel darkens the indirect (sky) light; 0.6 when left out. */
  ao?: number;
}

/**
 * Tints are linear multipliers on each set's mean albedo: roads come to about 0.085 (worn grey asphalt), pavements and
 * kerbs to about 0.28 (city concrete), lawns to a mid green. The asphalt keeps little of its AO channel, which would
 * darken only the sky-lit part of the road.
 */
export const ASPHALT_AO = 0.1;
export const PBR_SURFACES: Readonly<Partial<Record<GroundDetail, PbrSpec>>> = {
  road: { set: 'asphalt_04', tile: 4, tint: [0.35, 0.37, 0.39], normalScale: 1.3, ao: ASPHALT_AO },
  lot: { set: 'asphalt_04', tile: 4, tint: [0.35, 0.37, 0.39], normalScale: 1.3, ao: ASPHALT_AO },
  kerb: { set: 'asphalt_04', tile: 2.6, tint: [1.2, 1.22, 1.2], normalScale: 0.8, ao: 0.4 },
  curb: { set: 'asphalt_04', tile: 2.6, tint: [1.0, 1.02, 1.02], normalScale: 1, ao: 0.4 },
  grass: { set: 'leafy_grass', tile: 3, tint: [0.23, 0.5, 0.26], normalScale: 1 },
  sand: { set: 'ground054', tile: 2.7, tint: [1.12, 1.18, 1.34], normalScale: 1 },
};
/** Surfaces whose set shows its own repeat (light patches, spots): sampled twice (FS_UNTILE). */
const UNTILED: ReadonlySet<GroundDetail> = new Set(['sand', 'road', 'lot', 'kerb', 'curb']);

export { KERBSTONE_W, LAWN_OVERHANG } from './verges';
/** Sand within this distance (m) of the waterline is wet and dark (the shader frays the band's inland edge). */
export const WET_SAND_BAND = 8.8;
/** Wet sand keeps this share less of its albedo, and its roughness falls to WET_SAND_ROUGHNESS (dry sand is rougher). */
export const WET_SAND_DARKEN = 0.5;
export const WET_SAND_ROUGHNESS = 0.5;
/** The film of water the last wave left, which mirrors the sky: how far (m) inland it reaches, and its roughness. */
export const SAND_FILM = 3.4;
export const SAND_FILM_ROUGHNESS = 0.09;
/** Beyond this (m inland) neither the swash's foam nor the film ever comes: their furthest is SAND_FILM + 2.4 / 2 + 1.3 / 2 + 0.5, and the last wave's line fades within half a metre. */
export const SHORE_REACH = 7;

const n = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));

const VS_PARS = /* glsl */ `
attribute vec4 aGround;
varying vec4 vGround;
varying vec3 vGroundPos;`;

const VS_MAIN = /* glsl */ `
vGroundPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vGround = aGround;`;

const FS_PARS = /* glsl */ `
uniform sampler2D uGroundNoise;
uniform vec3 uGroundSurf;
uniform float uLaneW;
${SURF_SWASH_GLSL}
varying vec4 vGround;
varying vec3 vGroundPos;
float gN( vec2 p ) { return texture2D( uGroundNoise, p ).r; }
float gHash( vec2 c ) { return fract( sin( dot( c, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
/** How far (m) in from the nearest of the four edges vGround counts from: negative past one. */
float gRect() { return min( min( vGround.x, vGround.y ), min( vGround.z, vGround.w ) ); }
${DETAIL_PARS_GLSL}`;

/** High only: the city's beach rectangle and the pavements' gum and stains. */
const FS_PARS_HIGH = /* glsl */ `
uniform vec4 uGroundBeach;
uniform sampler2D uGroundPits;
uniform vec4 uGroundPitRect;
${STREET_WEAR_GLSL}`;

/** High only, the city's variants: which half of a road comes in at its start (roads), a car park's own number (lots), how a lawn lies in its own four sides (grass). */
const CITY_VS: Partial<Record<GroundDetail, { pars: string; main: string }>> = {
  road: { pars: 'attribute float aRoadSide;\nvarying float vRoadSide;', main: 'vRoadSide = aRoadSide;' },
  lot: { pars: 'attribute vec2 aLot;\nvarying vec2 vLot;', main: 'vLot = aLot;' },
  grass: { pars: 'attribute vec4 aLawn;\nattribute vec4 aLawnPaths;\nvarying vec4 vLawn;\nvarying vec4 vLawnPaths;', main: 'vLawn = aLawn;\nvLawnPaths = aLawnPaths;' },
};
const CITY_FS: Partial<Record<GroundDetail, string>> = { road: 'varying float vRoadSide;', lot: 'varying vec2 vLot;', grass: 'varying vec4 vLawn;\nvarying vec4 vLawnPaths;' };

/** Shared head of every albedo chunk: declares what the roughness and normal chunks read later in main(). */
const FS_HEAD = /* glsl */ `
float gRough = 0.0;
float gWetSand = 0.0;
float gFilm = 0.0;
vec3 gRip = vec3( 0.0 );
float gFoam = 0.0;
vec2 gp = vGroundPos.xz;
float gpx = max( length( fwidth( gp ) ), 1e-4 );`;

/** High: a footprint's depth and slope on the sand, and how trodden it is, for the normal chunk. */
const FS_HEAD_HIGH = /* glsl */ `
float gPrint = 0.0;
vec2 gPrintN = vec2( 0.0 );
float gTrample = 0.0;`;

/**
 * A second sample of the albedo, turned and at a scale no whole number away, averaged in: the set's own repeat (its
 * spots and stains) no longer lines up into a visible grid.
 */
const FS_UNTILE = /* glsl */ `
#ifdef USE_MAP
{
  vec2 auv = mat2( 0.8, -0.6, 0.6, 0.8 ) * vMapUv * 1.37 + vec2( 0.31, 0.77 );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuse * texture2D( map, auv ).rgb, 0.5 );
}
#endif`;

/**
 * Asphalt: macro tone, repair patches with sealed seams, cracks (groundDetail.crackGlsl), and on road segments lane wear
 * (vGround: across, from start, to end, and half the width with the street's number, roadW). High adds the wear of groundDetail: streaks along the wheel paths,
 * and on the city's roads (`city`) oil before the stop lines, trenches and the junction boxes' detail, and in its car parks
 * the bays' oil.
 */
const FS_ASPHALT = (lanes: boolean, high: boolean, city: boolean) => /* glsl */ `
{
${lanes ? ROAD_DECODE_GLSL : ''}
  float macro = gN( gp * 0.0113 ) * 0.6 + gN( gp * 0.0291 + 0.37 ) * 0.4;
  float tone = ${lanes ? 'mix( 0.86, 1.12, smoothstep( 0.25, 0.75, macro ) ) * mix( 0.9, 1.07,' : 'mix( 0.75, 1.2, smoothstep( 0.25, 0.75, macro ) ) * mix( 0.85, 1.12,'} gN( gp * 0.137 + 0.61 ) );
  float br = gN( gp * 0.093 + 0.29 );
  float oilN = gN( gp * 0.21 + 0.47 );
  // Repairs: in one in eight of the 9 m cells a patch of fresher, darker asphalt, at most 3 by 4 m, cut along the street, its
  // sealed seam none too straight.
  vec2 rp = gp;
  vec2 cell = floor( gp / 9.0 );
${lanes ? `  if ( road.w > 0.5 ) {
    rp = road.xy;
    cell = floor( rp / 9.0 );
    rp -= cell * 9.0;
    cell += vec2( mod( roadId, 211.0 ) * 3.0, 0.0 );
  } else rp -= cell * 9.0;` : '  rp -= cell * 9.0;'}
  if ( gHash( cell ) < 0.12 ) {
    vec2 c = ( 0.5 + ( vec2( gHash( cell + 5.1 ), gHash( cell + 9.3 ) ) - 0.5 ) * 0.5 ) * 9.0;
    vec2 hs = mix( vec2( 0.4, 0.6 ), vec2( 1.3, 1.8 ), vec2( gHash( cell + 2.3 ), gHash( cell + 7.7 ) ) );
    vec2 q = abs( rp - c ) - hs + 0.9 * ( vec2( br, oilN ) - 0.5 );
    float sd = max( q.x, q.y );
    float aa = gpx * 0.75;
    float inside = 1.0 - smoothstep( - aa, aa, sd );
    float seam = clamp( 0.05 / gpx, 0.0, 1.0 ) * ( 1.0 - smoothstep( 0.025, 0.025 + aa, abs( sd ) ) );
    tone *= mix( 1.0, 0.66, inside ) * ( 1.0 - 0.5 * seam );
    gRough -= 0.08 * inside;
  }
${crackGlsl(lanes, high)}
${lanes ? `  if ( road.w > 0.5 ) {
    // Lane wear: polished wheel paths either side of each lane's centre, and a dark oil strip mid-lane, heaviest near the junctions.
    float a = abs( road.x );
    float lanes = road.w > 6.5 ? 2.0 : 1.0;
    float k = min( floor( a / gLane ), lanes - 1.0 );
    float off = a - gLane * ( k + 0.5 );
    float track = exp( - pow( ( abs( off ) - 0.85 ) / 0.3, 2.0 ) ) * smoothstep( 0.3, 0.7, br + 0.25 );
    float nearJ = 1.0 - smoothstep( 6.0, 30.0, min( road.y, road.z ) );
    float oil = exp( - pow( off / 0.38, 2.0 ) ) * ( 0.35 + 0.65 * nearJ ) * smoothstep( 0.35, 0.65, oilN );
    // Grit and dust swept to the edge, in the 0.6 m beside the gutter (road.w - |across| is the distance to the kerb),
    // only on the city's streets, which have gutters and kerbs (and a number); not the county's roads.
    float grit = step( 0.5, roadId ) * ( 1.0 - smoothstep( 0.3, 0.9 + 0.5 * br, road.w - a ) ) * ( 0.6 + 0.4 * oilN );
    tone *= ( 1.0 + 0.12 * track ) * ( 1.0 - 0.32 * oil ) * ( 1.0 + 0.16 * grit );
    gRough -= 0.1 * track + 0.14 * oil - 0.06 * grit;
  }` : ''}
${high && lanes ? ROAD_HIGH_GLSL : ''}
${high && lanes && city ? cityRoadGlsl() : ''}
${high && !lanes && city ? LOT_HIGH_GLSL : ''}
  diffuseColor.rgb *= tone;
}`;

/**
 * How the sidewalk shader reads its paving from vGround: how far in from the kerb, how far along from the corner its slabs
 * count from and how far in from that corner's leg, and kerbCode's number.
 */
export const KERB_DECODE_GLSL = /* glsl */ `
  float code = floor( vGround.w + 0.5 );
  bool pad = mod( code, 2.0 ) > 0.5;
  float walled = step( 0.5, mod( floor( code / 2.0 ), 2.0 ) );
  float into = step( 0.5, mod( floor( code / 4.0 ), 2.0 ) );
  float corner = floor( code / 8.0 );`;

/** What a piece of paving is, in the one number the shader takes: a number for its corner, whether it lies on the leg into that corner, whether walls stand behind it, whether it is a tactile pad. */
export interface KerbCode {
  seed: number;
  into: boolean;
  walled: boolean;
  pad: boolean;
}
export const kerbCode = (c: KerbCode): number => c.seed * 8 + (c.into ? 4 : 0) + (c.walled ? 2 : 0) + (c.pad ? 1 : 0);
/** KERB_DECODE_GLSL on the CPU, for tests. */
export const decodeKerb = (w: number): KerbCode => {
  const code = Math.floor(w + 0.5);
  return { pad: code % 2 > 0.5, walled: Math.floor(code / 2) % 2 > 0.5, into: Math.floor(code / 4) % 2 > 0.5, seed: Math.floor(code / 8) };
};

/** Side (m) of a poured pavement slab: two between the kerbstones and the wall. */
export const SLAB = 1.85;
/**
 * The scanned pavement is poured concrete: slabs of SLAB m laid out from the kerb and its corners, so their joints run
 * square to it all round a block and meet at the corners, each slab a pour of its own tone; tooled joints a centimetre wide with worn, paler edges,
 * every fourth one an expansion joint packed with tar, and the odd slab replaced in fresher concrete or stained.
 */
const SLAB_GLSL = /* glsl */ `
  vec2 sq = ( vGround.yz - ${n(KERBSTONE_W)} ) / ${n(SLAB)};
  vec2 slab = floor( sq );
  // Past the corner's own square its two legs are different paving.
  slab.x += 500.0 * into * step( slab.y + 0.5, slab.x );
  float lot = 64.0 * corner;
  vec2 flag = slab;
  vec2 inFlag = ( fract( sq ) - 0.5 ) * ${n(SLAB)};
  vec2 sj = abs( fract( sq + 0.5 ) - 0.5 ) * ${n(SLAB)};
  vec2 sline = floor( sq + 0.5 );
  float tar = max( gBand( sj.x, 0.02, gpx ) * step( mod( sline.x, 4.0 ), 0.5 ), gBand( sj.y, 0.02, gpx ) * step( mod( sline.y, 4.0 ), 0.5 ) );
  float groove = max( gBand( sj.x, 0.012, gpx ), gBand( sj.y, 0.012, gpx ) );
  float rim = max( gBand( sj.x, 0.07, gpx ), gBand( sj.y, 0.07, gpx ) ) * ( 1.0 - smoothstep( 0.03, 0.08, gpx ) );
  float sh = gH( vec3( slab, 61.0 + lot ) );
  float relaid = step( 0.94, sh );
  float stain = step( sh, 0.09 );
  float patina = gN( gp * 0.071 + 0.13 ) * 0.55 + gN( gp * 0.23 + 0.52 ) * 0.45;
  vec3 flagTone = mix( 0.9, 1.07, gH( vec3( slab, 62.0 + lot ) ) ) * mix( vec3( 1.03, 1.0, 0.95 ), vec3( 0.98, 1.0, 1.02 ), gH( vec3( slab, 63.0 + lot ) ) );
  flagTone *= ( 1.0 + 0.16 * relaid ) * mix( vec3( 1.0 ), vec3( 0.84, 0.82, 0.78 ), stain );
  flagTone *= mix( vec3( 0.72, 0.7, 0.67 ), vec3( 1.1 ), smoothstep( 0.28, 0.68, patina ) );
  flagTone *= ( 1.0 + 0.07 * rim ) * ( 1.0 - 0.6 * groove ) * ( 1.0 - 0.62 * tar );
`;

/**
 * Sidewalks, in from the kerb: a band of pale kerbstones with a joint behind it, flags whose tone changes from one to the
 * next (a few relaid, a few weathered), grime gathered along the kerb, and faint stains. A tactile pad where a crossing
 * lands (ground.ts) is drawn as buff paving studded with domes.
 */
const FS_KERB = (high: boolean, scanned: boolean) => /* glsl */ `
{
${KERB_DECODE_GLSL}
  float d = abs( vGround.x );
  float jaa = gpx * 0.75;
${scanned ? SLAB_GLSL : /* glsl */ `  // Flags on the texture's 1 m joints: each its own tone and warmth, about one in twenty relaid paler, one in fifteen weathered
  // darker and warmer.
  vec2 flag = floor( gp );
  vec2 inFlag = gp - flag - 0.5;
  float lot = 0.0;
  float relaid = step( 0.95, gHash( flag + 7.7 ) );
  float stain = step( 0.93, gHash( flag + 1.3 ) );
  vec3 flagTone = mix( 0.86, 1.1, gHash( flag ) ) * mix( vec3( 1.02, 1.0, 0.96 ), vec3( 0.97, 0.99, 1.03 ), gHash( flag + 3.1 ) );
  flagTone *= ( 1.0 + 0.14 * relaid ) * mix( vec3( 1.0 ), vec3( 0.84, 0.8, 0.74 ), stain );
  flagTone = mix( flagTone, vec3( 1.0 ), smoothstep( 0.25, 0.6, gpx ) );
`}  // Kerbstones: paler, cooler granite with a fine speckle, smoother than the flags, a mortar joint behind them.
  float stone = ( 1.0 - smoothstep( ${n(KERBSTONE_W)} - jaa, ${n(KERBSTONE_W)} + jaa, d ) );
  float speck = mix( mix( 0.88, 1.1, gN( gp * 3.7 + 0.21 ) ), 1.0, smoothstep( 0.04, 0.12, gpx ) );
  float joint = clamp( 0.03 / gpx, 0.0, 1.0 ) * ( 1.0 - smoothstep( 0.015, 0.015 + jaa, abs( d - ${n(KERBSTONE_W)} ) ) );
  diffuseColor.rgb *= mix( flagTone, vec3( ${scanned ? '0.86, 0.87, 0.9' : '1.2, 1.2, 1.22'} ) * speck, stone ) * ( 1.0 - 0.55 * joint );
  gRough -= 0.1 * stone;
  if ( pad ) {
    // Domes 6.5 cm apart, shaded on their far side, fading to the pad's flat tone once they are smaller than a pixel.
    vec2 dc = fract( vGround.yx / 0.065 ) - 0.5;
    float dome = ( 1.0 - smoothstep( 0.2, 0.32, length( dc ) ) ) * ( 1.0 - smoothstep( 0.006, 0.014, gpx ) );
    diffuseColor.rgb = vec3( 0.86, 0.66, 0.34 ) * ( 1.0 - 0.22 * dome * ( 0.5 + dc.y ) ) * mix( 0.9, 1.05, gN( gp * 0.37 + 0.4 ) );
    gRough += 0.05;
  }
  float nk = gN( gp * 0.31 + 0.11 ) * 0.6 + gN( gp * 1.13 + 0.57 ) * 0.4;
  // The rain washes the kerbstones' tops; the grime gathers in their joint and on the flags behind.
  float grime = clamp( ( 1.0 - smoothstep( 0.1, 0.42 + 0.3 * nk, d ) ) * ( 0.75 + 0.5 * nk ), 0.0, 1.0 ) * ( 1.0 - 0.45 * relaid ) * ( 1.0 - 0.65 * stone );
  float macro = gN( gp * 0.043 + 0.77 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.5, 0.46, 0.4 ), grime * 0.8 ) * mix( 0.94, 1.05, macro );
${high ? KERB_HIGH_GLSL : ''}
}`;

/**
 * Kerb faces and gutters: road dirt, heaviest at the foot of the kerb. A kerb face is the front of the kerbstones, so it
 * takes their joints every metre along the kerb (vGround.x).
 */
const FS_CURB = /* glsl */ `
{
  float nc = gN( gp * 0.47 + vGroundPos.y * 1.7 ) * 0.6 + gN( gp * 1.9 + 0.2 ) * 0.4;
  float low = 1.0 - smoothstep( 0.0, 0.15, vGroundPos.y );
  float grime = clamp( 0.3 + 0.45 * low + 0.6 * ( nc - 0.5 ), 0.0, 1.0 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.55, 0.52, 0.47 ), grime );
  vec3 cn = normalize( cross( dFdx( vGroundPos ), dFdy( vGroundPos ) ) );
  float face = 1.0 - smoothstep( 0.3, 0.6, abs( cn.y ) );
  float cjoint = face * clamp( 0.02 / gpx, 0.0, 1.0 ) * ( 1.0 - smoothstep( 0.008, 0.008 + gpx * 0.75, abs( fract( vGround.x + 0.5 ) - 0.5 ) ) );
  diffuseColor.rgb *= ( 1.0 - 0.5 * cjoint ) * mix( 1.0, 1.12, face * smoothstep( 0.06, 0.14, vGroundPos.y ) );
}`;

/** Lawns: dry and lush patches, and where a lawn meets a sidewalk (vGround counts in from there) a soil band and a frayed overhang. */
const FS_GRASS = (high: boolean, city: boolean) => /* glsl */ `
{
  float m1 = gN( gp * 0.061 + 0.21 );
  float m2 = gN( gp * 0.19 + 0.66 );
  float clover = smoothstep( 0.52, 0.68, gN( gp * 0.93 + 0.27 ) );
  diffuseColor.rgb *= mix( vec3( 0.9, 1.0, 0.9 ), vec3( 1.2, 1.05, 0.78 ), smoothstep( 0.4, 0.78, m1 ) ) * mix( 0.72, 1.22, m2 ) * mix( vec3( 1.0 ), vec3( 0.72, 0.84, 0.68 ), clover );
  float f = gRect();
  // The lawn's lip: it creeps over the paving in soft tongues half a metre long, never a ragged cut.
  float ne = 0.65 * gN( gp * 0.047 + 0.4 ) + 0.35 * gN( gp * 0.23 + 0.7 );
  if ( f < - ${n(LAWN_OVERHANG)} * smoothstep( 0.3, 0.7, ne ) ) discard;
  float ns = gN( gp * 0.31 + 0.15 );
  float lip = f + ${n(LAWN_OVERHANG)} * smoothstep( 0.3, 0.7, ne );
  float soil = ( 1.0 - smoothstep( 0.0, 0.05 + 0.22 * ns, lip ) ) * 0.85;
${high ? grassHighGlsl(city) : ''}
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.085, 0.066, 0.045 ), soil );
  // Ground steeper than a lawn grows on is bare rock, in layers: the carved walls of Coyote Pass (up to 48 degrees), where
  // the ridge's own flanks (under 20) stay green.
  vec3 gn = normalize( cross( dFdx( vGroundPos ), dFdy( vGroundPos ) ) );
  float rock = smoothstep( 0.9, 0.8, abs( gn.y ) );
  float layer = 0.5 + 0.5 * sin( vGroundPos.y * 4.4 + 5.0 * gN( gp * 0.045 + 0.2 ) );
  float strata = 0.55 + 0.5 * layer * ( 0.5 + gN( vec2( gp.x * 0.07 + gp.y * 0.05, vGroundPos.y * 0.55 ) ) );
  float grain = 0.7 + 0.6 * gN( gp * 0.9 + vGroundPos.y * 0.4 );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.14, 0.115, 0.09 ) * strata * grain, rock );
}`;

/** What the sand alone declares: the foam's threads and the tide's ripples. */
const FS_PARS_SAND = (high: boolean) => `${foamLaceGlsl(high ? 2 : 1)}\nuniform sampler2D uSandRipples;`;

/** Sand: colour variation, a wet band from the waterline inland with a frayed edge, and the surf's lace running up and back. */
const FS_SAND = (high: boolean) => /* glsl */ `
{
  float inland = ( vGroundPos.y - ( ${n(WATER_Y)} ) + shoreBay( gp.y ) ) * ${n(BEACH_W / SAND_DROP)};
  float m1 = gN( gp * 0.037 + 0.15 );
  float m2 = gN( gp * 0.13 + 0.45 );
  float edgeN = gN( vec2( gp.y * 0.021, 0.61 ) ) * 0.7 + gN( gp * 0.27 + 0.33 ) * 0.3;
  diffuseColor.rgb *= mix( 0.9, 1.08, m1 ) * mix( vec3( 0.97, 0.98, 1.02 ), vec3( 1.04, 1.01, 0.95 ), m2 );
  float edge = ${n(WET_SAND_BAND)} + 2.6 * edgeN;
  gWetSand = 1.0 - smoothstep( edge, edge + 2.6, inland );
  // The foam and the film end short of SHORE_REACH; beyond it lies most of a beach's sand, which goes without their work.
  if ( inland < ${n(SHORE_REACH)} ) {
  // The swash's reach runs up and back with the breakers that reach the waterline (seaSwash, as the sea's own swash),
  // scalloped along the shore (cusps of a few metres, and the front's own lobes).
  float cusp = gN( vec2( gp.y * 0.021, 0.71 ) ) * 0.7 + gN( vec2( gp.y * 0.067, 0.29 ) ) * 0.3;
  float lobes = 0.3 * sin( gp.y * 0.83 + 9.0 * cusp ) + 0.2 * sin( gp.y * 2.1 + 14.0 * cusp + 1.0 );
  float reach = 0.7 + 2.4 * seaSwash( uGroundSurf, gp.y ) + ( 3.0 * ( cusp - 0.5 ) + 0.9 * lobes ) * smoothstep( 0.0, 1.5, inland );
  // Behind the front (metres): a bright lip, then threads thinning out down the slope; ahead of it, a line the last wave left.
  float back = reach - inland;
  float cover = swashCover( back );
  float left = ${n(SAND_FILM)} + 2.4 * ( cusp - 0.5 ) + 1.3 * lobes;
  cover = max( cover, 0.3 * exp( - abs( inland - left ) * 9.0 ) * smoothstep( 0.42, 0.6, gN( vec2( gp.y * 0.031, 0.47 ) ) ) );
  gFoam = foamLace( gp, cover, gpx ) * step( - 0.4, inland );
  // The film of water: whole where the sheet lies, draining off up to the line of the last wave.
  gFilm = 1.0 - smoothstep( left - 1.2, left + 0.5, inland );
  }
  // The tide's ripples in the damp sand, and in patches where the wind has laid them further up: their lee sides hold the damp.
  ${high ? '' : 'if ( gWetSand > 0.0 ) '}gRip = texture2D( uSandRipples, vec2( gp.y, gp.x ) * 0.36 ).xyz * 2.0 - 1.0;
  gRip *= ( 1.0 - gFilm ) * ${high ? 'mix( 0.5 * smoothstep( 0.52, 0.7, gN( gp * 0.013 + 0.23 ) ), 1.0, gWetSand )' : 'gWetSand'};
  diffuseColor.rgb *= clamp( 1.0 + 1.1 * gRip.y, 0.55, 1.35 )${high ? ' * mix( 1.0, 0.72 + 0.56 * gN( gp * 0.21 + 0.6 ), 0.7 * gWetSand * ( 1.0 - gFilm ) )' : ''};
${high ? SAND_HIGH_GLSL : ''}
  diffuseColor.rgb *= 1.0 - ${n(WET_SAND_DARKEN)} * gWetSand;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.8, 0.83, 0.83 ), gFoam );
}`;

/**
 * Plazas, forecourts and park paths: the texture's 0.75 m pavers each take their own tone, about one in twenty-five
 * weathered darker and warmer, under the plain surface's broad variation; the per-paver tone fades out before it would shimmer. The city's courts wear COURT_GLSL as well.
 */
const FS_PAVING = (high: boolean, city: boolean) => /* glsl */ `
{
  vec2 pv = floor( gp / 0.75 );
  float fade = 1.0 - smoothstep( 0.2, 0.45, gpx );
  float stain = step( 0.96, gHash( pv + 4.2 ) );
  vec3 tone = mix( 0.88, 1.08, gHash( pv ) ) * mix( vec3( 1.03, 1.0, 0.95 ), vec3( 0.96, 0.99, 1.04 ), gHash( pv + 2.7 ) ) * mix( vec3( 1.0 ), vec3( 0.84, 0.8, 0.74 ), stain );
  float slow = gN( gp * 0.05 + 0.3 );
  float quick = gN( gp * 0.21 + 0.8 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), tone, fade ) * mix( 0.9, 1.06, slow ) * mix( 0.95, 1.03, quick );
${city ? COURT_GLSL : ''}${high ? PAVING_HIGH_GLSL : ''}
}`;

const FS_PLAIN = (high: boolean) => /* glsl */ `
{
  diffuseColor.rgb *= mix( 0.92, 1.06, gN( gp * 0.05 + 0.3 ) ) * mix( 0.96, 1.03, gN( gp * 0.21 + 0.8 ) );
${high ? PLAIN_HIGH_GLSL : ''}
}`;

const FS_ROUGH_ALL = /* glsl */ `
roughnessFactor = clamp( roughnessFactor + gRough, 0.04, 1.0 );`;

const FS_ROUGH_SAND = /* glsl */ `
roughnessFactor = mix( roughnessFactor, ${n(WET_SAND_ROUGHNESS)}, gWetSand );
roughnessFactor = mix( roughnessFactor, ${n(SAND_FILM_ROUGHNESS)}, gFilm );
roughnessFactor = mix( roughnessFactor, 0.75, gFoam );`;

/** Wind ripples on dry sand: a warped crest train whose slope tilts the normal, faded where it would alias and on wet sand. */
const FS_NORMAL_SAND = (high: boolean) => /* glsl */ `
{
  // Wet sand packs smooth: the scan's dents are lost towards the water and gone under its film.
  normal = normalize( mix( normal, nonPerturbedNormal, max( 0.45 * gWetSand, 0.97 * gFilm ) ) );
  // The ripples${high ? ', and a slow swell under it all' : ''}.
  vec2 swell = ${high ? 'vec2( gN( gp * 0.021 + vec2( 0.02, 0.0 ) ) - gN( gp * 0.021 - vec2( 0.02, 0.0 ) ), gN( gp * 0.021 + vec2( 0.0, 0.02 ) ) - gN( gp * 0.021 - vec2( 0.0, 0.02 ) ) ) * ( 1.0 - 0.8 * gFilm )' : 'vec2( 0.0 )'};
  normal = normalize( normal + mat3( viewMatrix ) * vec3( gRip.y * 0.9 - swell.x * 0.35, 0.0, gRip.x * 0.9 - swell.y * 0.35 ) );
  vec2 rw = vec2( gN( gp * 0.019 + 0.1 ), gN( gp * 0.019 + 0.6 ) ) - 0.5;
  float field = smoothstep( 0.3, 0.6, gN( gp * 0.029 + 0.42 ) );
  vec2 rdir = vec2( 0.929, 0.37 );
  float ph = ${n((2 * Math.PI) / 0.46)} * dot( gp + rw * 2.2, rdir ) + gN( gp * 0.11 + 0.3 ) * 2.5;
  float fade = ( 1.0 - smoothstep( 0.035, 0.1, gpx ) ) * ( 0.35 + 0.65 * field ) * ( 1.0 - 0.8 * gWetSand );${high ? '\n  fade *= 1.0 - 0.75 * gTrample;' : ''}
  float s = ( cos( ph ) + 0.5 * cos( 2.0 * ph + 1.2 ) ) * 0.22 * fade;
  normal = normalize( normal + mat3( viewMatrix ) * vec3( - rdir.x * s, 0.0, - rdir.y * s ) );
}${high ? SAND_NORMAL_HIGH_GLSL : ''}`;

/** A surface's albedo chunk for the tier (High or not) and the variant (the city's or the shared one). */
export function albedoGlsl(detail: GroundDetail, high: boolean, city: boolean, scanned = false): string {
  switch (detail) {
    case 'road':
      return FS_ASPHALT(true, high, city);
    case 'lot':
      return FS_ASPHALT(false, high, city);
    case 'kerb':
      return FS_KERB(high, scanned);
    case 'curb':
      return FS_CURB;
    case 'grass':
      return FS_GRASS(high, city);
    case 'sand':
      return FS_SAND(high);
    case 'paving':
      return FS_PAVING(high, city);
    case 'plain':
      return FS_PLAIN(high);
  }
}

/** Fallback procedural tile per surface, and its metres per repeat (as at d98da7b). */
const FALLBACK: Record<GroundDetail, { tex: GroundTex; tile: number }> = {
  road: { tex: 'asphalt', tile: 8 },
  lot: { tex: 'asphalt', tile: 8 },
  kerb: { tex: 'sidewalk', tile: 4 },
  curb: { tex: 'concrete', tile: 2 },
  grass: { tex: 'grass', tile: 8 },
  sand: { tex: 'sand', tile: 8 },
  paving: { tex: 'plaza', tile: 6 },
  plain: { tex: 'plaza', tile: 6 },
};

export interface GroundUniforms {
  /** How wide (m) a lane of the city's streets is, for the wear its wheels leave. */
  uLaneW: { value: number };
  uGroundNoise: { value: THREE.Texture };
  /** The breakers' phases (sea.ts surfPhases), for the swash's lace. */
  uGroundSurf: { value: THREE.Vector3 };
  /** The foam's threads, and the tide's ripples in the damp sand. */
  uFoamTex: { value: THREE.Texture };
  uSandRipples: { value: THREE.Texture };
  /** The city's beach (minX, minZ, maxX, maxZ), its promenade along minX: trodden sand and trails (High; set by buildGround). */
  uGroundBeach: { value: THREE.Vector4 };
  /** Round the tree grates, the soil and leaf stain on the paving (setPits: 1 at a grate's edge, 0 PIT_REACH m out). */
  uGroundPits: { value: THREE.Texture };
  /** The pit map's world rectangle: minX, minZ, 1 / width, 1 / depth. */
  uGroundPitRect: { value: THREE.Vector4 };
}

/** The pit map's texel (m), and how far (m) past a grate's edge its stain reaches. */
export const PIT_TEXEL = 1;
export const PIT_REACH = 1;

/**
 * The pit map's values (row-major, `w` x `h` texels of PIT_TEXEL m from (minX, minZ)): at each texel centre, 1 at the
 * edge of the nearest grate of half side `half` (and inside it) falling linearly to 0 PIT_REACH m out (square, as the
 * grates are).
 */
export function pitMapData(points: ReadonlyArray<{ x: number; z: number }>, half: number, minX: number, minZ: number, w: number, h: number): Uint8Array {
  const data = new Uint8Array(w * h);
  const r = half + PIT_REACH;
  for (const p of points) {
    const i0 = Math.max(0, Math.floor((p.x - r - minX) / PIT_TEXEL));
    const i1 = Math.min(w - 1, Math.ceil((p.x + r - minX) / PIT_TEXEL));
    const j0 = Math.max(0, Math.floor((p.z - r - minZ) / PIT_TEXEL));
    const j1 = Math.min(h - 1, Math.ceil((p.z + r - minZ) / PIT_TEXEL));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = Math.max(Math.abs(minX + (i + 0.5) * PIT_TEXEL - p.x), Math.abs(minZ + (j + 0.5) * PIT_TEXEL - p.z));
        const v = Math.round(255 * Math.max(0, Math.min(1, 1 - (d - half) / PIT_REACH)));
        if (v > data[j * w + i]!) data[j * w + i] = v;
      }
    }
  }
  return data;
}

export class GroundSurfaces {
  readonly uniforms: GroundUniforms;
  /** Every texture the ground materials sample (anisotropy follows the tier). */
  readonly textures = new Set<THREE.Texture>();
  readonly materials: THREE.MeshStandardMaterial[] = [];
  /** Service covers and junction tyre marks as the road builder placed them (tests, debug hook). */
  readonly manholes: Array<{ x: number; z: number; segment: number }> = [];
  readonly tyreMarks: Array<{ node: number; points: Array<{ x: number; z: number }> }> = [];
  private anisotropy = 0;
  /** High's detail is compiled in (setDetail); Medium and Low compile the shared chunks only. */
  private high = false;
  /** Every material patch() or paint() touched: recompiled when the tier crosses High. */
  private readonly patched: THREE.Material[] = [];

  constructor(readonly software: boolean, laneWidth = LANE_W) {
    this.uniforms = { uLaneW: { value: laneWidth }, uGroundNoise: { value: cloudNoiseTexture() }, uGroundSurf: { value: new THREE.Vector3() }, uFoamTex: { value: foamTexture() }, uSandRipples: { value: sandRipplesTexture().texture }, uGroundBeach: { value: new THREE.Vector4() }, uGroundPits: { value: GroundSurfaces.noPits() }, uGroundPitRect: { value: new THREE.Vector4(0, 0, 1, 1) } };
  }

  private static noPits(): THREE.DataTexture {
    const t = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
    t.needsUpdate = true;
    return t;
  }

  /**
   * The tree grates' stain on the paving (High's sidewalks read it): a map of PIT_TEXEL m over `rect` (the city with its
   * sidewalk ring), about 0.9 MB for the whole city.
   */
  setPits(points: ReadonlyArray<{ x: number; z: number }>, half: number, rect: { minX: number; minZ: number; maxX: number; maxZ: number }): void {
    const w = Math.ceil((rect.maxX - rect.minX) / PIT_TEXEL);
    const h = Math.ceil((rect.maxZ - rect.minZ) / PIT_TEXEL);
    const t = new THREE.DataTexture(pitMapData(points, half, rect.minX, rect.minZ, w, h), w, h, THREE.RedFormat, THREE.UnsignedByteType);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    this.uniforms.uGroundPits.value.dispose();
    this.uniforms.uGroundPits.value = t;
    this.uniforms.uGroundPitRect.value.set(rect.minX, rect.minZ, 1 / (w * PIT_TEXEL), 1 / (h * PIT_TEXEL));
  }

  /** The PBR set of a surface when it loaded (never on the software tier). */
  pbr(detail: GroundDetail): { map: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture; spec: PbrSpec } | null {
    const spec = PBR_SURFACES[detail];
    if (!spec || this.software) return null;
    const map = assets.texture(`tex.${spec.set}.albedo`);
    const normal = assets.texture(`tex.${spec.set}.normal`);
    const orm = assets.texture(`tex.${spec.set}.orm`);
    return map && normal && orm ? { map, normal, orm, spec } : null;
  }

  /** Metres per texture repeat for a surface's UVs. */
  tile(detail: GroundDetail): number {
    return this.pbr(detail)?.spec.tile ?? FALLBACK[detail].tile;
  }

  /**
   * The material of a ground surface: the PBR set when loaded (else the procedural tile with `tex`), with the detail
   * patch on hardware tiers. Call after any wet-ground patch so the wet look applies on top of the detail.
   */
  material(detail: GroundDetail, tex: GroundTex = FALLBACK[detail].tex, seed = 1): THREE.MeshStandardMaterial {
    const set = this.pbr(detail);
    let mat: THREE.MeshStandardMaterial;
    if (set) {
      mat = new THREE.MeshStandardMaterial({
        map: set.map,
        normalMap: set.normal,
        normalScale: new THREE.Vector2(set.spec.normalScale, set.spec.normalScale),
        roughnessMap: set.orm,
        aoMap: set.orm,
        aoMapIntensity: set.spec.ao ?? 0.6,
        roughness: 1,
        metalness: 0,
      });
      mat.color.setRGB(...set.spec.tint);
    } else {
      const s = groundSurface(tex, seed);
      mat = new THREE.MeshStandardMaterial({ map: s.map, roughnessMap: s.rough, normalMap: s.normal, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 1, metalness: 0 });
    }
    mat.name = `ground-${detail}`;
    for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.aoMap]) if (t) this.textures.add(t);
    this.materials.push(mat);
    return mat;
  }

  /**
   * Adds the surface's detail patch (no-op on the software tier). Chains any patch already on the material. `city`: the
   * city's own variant, whose High detail reads the city's attributes (aRoadSide on its roads, aLawn on its lawns) and
   * draws what belongs to a kerbed street (oil at the stop lines, trenches, junction boxes, car parks' bays, mown parks);
   * Les Collines County's materials never take it. Below High both variants compile the same program, but for the city's paved courts (COURT_GLSL on every tier).
   */
  patch(mat: THREE.MeshStandardMaterial, detail: GroundDetail, city = false): THREE.MeshStandardMaterial {
    if (this.software) return mat;
    const prior = mat.onBeforeCompile;
    const priorKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey.bind(mat) : null;
    const uniforms = this.uniforms;
    const scanned = this.pbr(detail) !== null;
    const untile = scanned && UNTILED.has(detail);
    mat.onBeforeCompile = (shader, renderer) => {
      prior.call(mat, shader, renderer);
      const high = this.high;
      const cityVs = high && city ? CITY_VS[detail] : undefined;
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>${VS_PARS}${cityVs ? `\n${cityVs.pars}` : ''}`)
        .replace('#include <project_vertex>', `#include <project_vertex>${VS_MAIN}${cityVs ? `\n${cityVs.main}` : ''}`);
      let fs = shader.fragmentShader
        .replace('#include <common>', `#include <common>${FS_PARS}${detail === 'sand' ? FS_PARS_SAND(high) : ''}${high ? FS_PARS_HIGH : ''}${cityVs ? `\n${CITY_FS[detail]}` : ''}`)
        .replace('#include <map_fragment>', `#include <map_fragment>${FS_HEAD}${high ? FS_HEAD_HIGH : ''}${untile && (high || detail === 'sand') ? FS_UNTILE : ''}${albedoGlsl(detail, high, city, scanned)}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${FS_ROUGH_ALL}${detail === 'sand' ? FS_ROUGH_SAND : ''}`);
      if (detail === 'sand') fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${FS_NORMAL_SAND(high)}`);
      // WetGround and GroundSurfaces use identical seeded cloud noise. Bind it just once.
      shader.fragmentShader = fs.replace('uniform sampler2D uPuddleTex;', '').replaceAll('uPuddleTex', 'uGroundNoise');
    };
    mat.customProgramCacheKey = () => `${priorKey ? priorKey() : ''}|gta7-ground-${detail}${this.high ? (city ? '-high-city' : '-high') : city && detail === 'paving' ? '-city' : ''}`;
    this.patched.push(mat);
    return mat;
  }

  /**
   * The city's road paint on High: chips and wear (groundDetail PAINT_HIGH_GLSL), reading the marking's own aGround
   * (across, the road's half width, the stripe's -1..1 across, kind). Below High the paint is left as it is.
   */
  paint(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    if (this.software) return mat;
    const prior = mat.onBeforeCompile;
    const priorKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey.bind(mat) : null;
    const uniforms = this.uniforms;
    mat.onBeforeCompile = (shader, renderer) => {
      prior.call(mat, shader, renderer);
      if (!this.high) return;
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>${VS_PARS}`)
        .replace('#include <project_vertex>', `#include <project_vertex>${VS_MAIN}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>${FS_PARS}`)
        .replace('#include <map_fragment>', `#include <map_fragment>${FS_HEAD}${PAINT_HIGH_GLSL}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${FS_ROUGH_ALL}`);
    };
    mat.customProgramCacheKey = () => `${priorKey ? priorKey() : ''}${this.high ? '|gta7-ground-paint-high' : ''}`;
    this.patched.push(mat);
    return mat;
  }

  /** Whether High's detail is compiled in; a change marks every patched material for a recompile (no mesh changes). */
  setDetail(high: boolean): void {
    if (high === this.high) return;
    this.high = high;
    for (const m of this.patched) m.needsUpdate = true;
  }

  get detailHigh(): boolean {
    return this.high;
  }

  /**
   * Sets the tier: High's detail (setDetail, which recompiles the ground's programs once when it crosses High) and every
   * ground texture's anisotropic filtering (re-uploaded once when it changes).
   */
  setAnisotropy(tier: AnisoTier, maxAnisotropy: number): number {
    // The tier's detail first: High to Medium must not wait on the anisotropy changing too.
    this.setDetail(tier === 'high');
    const a = anisotropyFor(tier, maxAnisotropy);
    if (a === this.anisotropy) return a;
    this.anisotropy = a;
    for (const t of this.textures) {
      if (t.anisotropy === a) continue;
      t.anisotropy = a;
      t.needsUpdate = true;
    }
    return a;
  }

  get currentAnisotropy(): number {
    return this.anisotropy;
  }

  /** Per frame: the breakers' phases (as the sea's, for the east beach whose sand begins at `beachX`), for the sand's lace. */
  update(time: number, beachX: number): void {
    this.uniforms.uGroundSurf.value.fromArray(surfPhases(time, beachX).surf);
  }

  /** Estimated GPU bytes of the ground textures (w x h x 4 x 1.33 for the mip chain). */
  textureBytes(): number {
    let sum = 0;
    for (const t of this.textures) {
      const img = t.image as { width?: number; height?: number } | undefined;
      sum += (img?.width ?? 0) * (img?.height ?? 0) * 4 * 1.33;
    }
    return sum;
  }

  dispose(): void {
    this.uniforms.uGroundNoise.value.dispose();
    this.uniforms.uGroundPits.value.dispose();
  }
}

/** A per-vertex detail attribute (aGround, a vec4, unless named otherwise) for a geometry built from ranges of vertices; `fill` gives the value at a vertex. */
export interface GroundRange {
  start: number;
  end: number;
  fill: (x: number, y: number, z: number, out: number[]) => void;
}

/** So far in that no edge is near (vertices outside every range, and ground that meets no sidewalk). */
export const NO_EDGE: readonly [number, number, number, number] = [1e5, 1e5, 1e5, 1e5];

export function setGroundAttribute(geo: THREE.BufferGeometry, ranges: readonly GroundRange[], fallback: readonly number[] = [0, 0, 0, 0], name = 'aGround'): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const size = fallback.length;
  const values = new Float32Array(pos.count * size);
  for (let i = 0; i < pos.count; i++) values.set(fallback, i * size);
  const tmp = [...fallback];
  for (const r of ranges) {
    for (let i = r.start; i < r.end; i++) {
      r.fill(pos.getX(i), pos.getY(i), pos.getZ(i), tmp);
      values.set(tmp.slice(0, size), i * size);
    }
  }
  geo.setAttribute(name, new THREE.BufferAttribute(values, size));
  return geo;
}

/** A range whose vertices carry how far in they lie from the sides of `rect` (minX, minZ, maxX, maxZ), as gRect reads it. */
export function rectRange(start: number, end: number, rect: readonly [number, number, number, number]): GroundRange {
  return { start, end, fill: (x, _y, z, out) => { out[0] = x - rect[0]; out[1] = rect[2] - x; out[2] = z - rect[1]; out[3] = rect[3] - z; } };
}

/** Read-outs for validators: `__gta7.ext.ground`. */
export function registerGroundDebug(view: { world: StaticWorld; ground: GroundSurfaces }): void {
  const g = view.ground;
  const b = view.world.layout.bounds;
  let county: CountyShore | null = null;
  registerDebug('ground', {
    /** Anisotropy, every ground texture with its size and filtering, their GPU estimate, and the decal counts. */
    info: () => ({
      anisotropy: g.currentAnisotropy,
      software: g.software,
      pbr: Object.fromEntries((Object.keys(PBR_SURFACES) as GroundDetail[]).map((k) => [k, g.pbr(k) !== null])),
      textures: [...g.textures].map((t) => {
        const img = t.image as { width?: number; height?: number } | undefined;
        return { name: t.name, anisotropy: t.anisotropy, width: img?.width ?? 0, height: img?.height ?? 0 };
      }),
      textureMB: g.textureBytes() / 1e6,
      manholes: g.manholes.length,
      tyreMarks: g.tyreMarks.length,
      roadCentreline: view.world.layout.streets.reduce((sum, st) => sum + streetTo(st) - streetFrom(st), 0),
    }),
    manholes: () => g.manholes.map((m) => ({ ...m })),
    tyreMarks: () => g.tyreMarks.map((m) => ({ node: m.node, points: m.points.map((p) => ({ ...p })) })),
    /**
     * The sim's water depth at (x, z) and the depth the sea is drawn with (the render-only shelf offshore, Les Collines
     * County's beaches from its depth map, baked on the first call).
     */
    seaDepth: (x: number, z: number) => ({ sim: view.world.waterDepth(x, z), drawn: seaDrawnDepth(seaShore(view.world.layout), x, z, (county ??= countyShore(view.world.layout.country, view.world))) }),
    /** The beach's waterline (waterDepth 0 contour) and the wet sand band's inland reach (frayed up to +2.6 m). */
    shore: () => ({ waterlineX: b.beachStartX + (BEACH_W * (CURB_H - WATER_Y)) / SAND_DROP, wetBand: WET_SAND_BAND, landMinZ: b.landMinZ, landMaxZ: b.landMaxZ }),
  });
}
