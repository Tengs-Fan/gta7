// The landmarks (world/sights.ts): each is one mesh, near by its full model and from afar one of some 1,400 triangles
// (scripts/assets/landmarks), both in one material that draws every surface the models have: weathered concrete with the joints of its
// castings and the streaks of the rain, brick, rubble and slates from the city's scans, copper gone green, stone paving, glass whose rooms are lit by night, steel, water, lines of light and red
// warning lamps. After dark the tower's lines of light go slowly through a few colours, and what they light goes with them.

import * as THREE from 'three';
import type { Sight, SightId } from '../../world/sights';
import { createGltfLoader, parseGlb } from '../assets/gltf';
import { NIGHT_HASH, patchBuildingFog, type BuildingUniforms } from './facadeShader';
import type { NightUniforms } from './shared';
import { assets } from '../assets';
import { sharedAtlas } from './streetFacade';
import type { QualityTier } from '../quality';

const URLS = import.meta.glob('../../assets/landmarks/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

interface Model {
  near: THREE.Mesh;
  far: THREE.Mesh;
}

const TIMEOUT_MS = 20_000;
const models = new Map<SightId, Model>();

/** Fetches a plan's landmarks for the loading screen, for they are the skyline. Never rejects: one that fails, or takes longer than TIMEOUT_MS, is not drawn. */
export async function fetchSights(sights: ReadonlyArray<{ id: SightId }>): Promise<void> {
  const loader = createGltfLoader();
  const all = Promise.all(sights.map(async ({ id }) => {
    if (models.has(id)) return;
    try {
      const data = await (await fetch(URLS[`../../assets/landmarks/${id}.glb`]!)).arrayBuffer();
      const { scene } = await parseGlb(loader, data);
      const of = (name: string) => scene.getObjectByName(name) as THREE.Mesh;
      models.set(id, { near: of('near'), far: of('far') });
    } catch (e) {
      console.warn(`landmark ${id} not loaded`, e);
    }
  }));
  await Promise.race([all, new Promise((r) => setTimeout(r, TIMEOUT_MS))]);
}

/** From how far (m) on the great concrete surfaces go without their scans, and windows without the rooms behind them, on Medium and below: they fill the view at the city hall. */
const PLAIN = 40;
/** How far (m) from its middle the full model is drawn, against the reach of the shop fronts' detail on the tier (kitLod.ts). */
const REACH = 2.4;

const VERT_PARS = /* glsl */ `
attribute vec4 _tint;
attribute vec4 _kind;
varying vec4 vTint;
varying vec2 vSurf;
varying vec3 vOwn;
flat varying vec3 vKind;
varying float vLight;
uniform float uStep;
uniform vec3 uMid;
// To the last bit the same in the program that lays down the depth.
invariant gl_Position;`;

const VERT_BEGIN = /* glsl */ `
vTint = vec4( _tint.rgb * _tint.rgb, _tint.a );
vSurf = uv / 64.0;
vKind = vec3( _kind.x, 0.0, step( 127.0, _kind.z ) );
vLight = _kind.y / 255.0;
// The point in the landmark's own frame: its origin on the pavement, z out to the street.
vOwn = transformed * uStep + uMid;
#ifndef DEPTH_PACKING
if ( _kind.x > 6.5 && _kind.x < 7.5 ) {
  // A warning lamp never gets thinner than a few pixels.
  float away = distance( cameraPosition, ( modelMatrix * vec4( transformed, 1.0 ) ).xyz );
  transformed += normal * max( 0.0, away * 0.0016 - 0.4 ) / uStep;
}
#endif`;

/** What lies beyond the camera's far plane is squeezed in before it (the far mountains stand just behind). */
const VERT_FAR = /* glsl */ `
#include <project_vertex>
{
  const float FROM = 1900.0;
  float was = ( projectionMatrix[ 3 ][ 2 ] - projectionMatrix[ 2 ][ 2 ] * FROM ) / FROM;
  if ( gl_Position.w > FROM && projectionMatrix[ 2 ][ 3 ] < 0.0 ) gl_Position.z = gl_Position.w * mix( was, 1.0 - 3e-5, min( 1.0, ( gl_Position.w - FROM ) / 3000.0 ) );
}`;

const FRAG_PARS = /* glsl */ `
varying vec4 vTint;
varying vec2 vSurf;
varying vec3 vOwn;
flat varying vec3 vKind;
varying float vLight;
uniform sampler2D uScan;
uniform float uNight;
uniform float uOccupancy;
uniform float uTime;
uniform float uTower;
uniform vec3 uWash;
uniform vec3 uLamps;
uniform float uOpen;
uniform float uGroup;
uniform float uDusk;
uniform float uPlain;
#ifdef SIGHT_MASONRY
uniform sampler2D uBrick;
uniform sampler2D uBrickRelief;
uniform sampler2D uStone;
uniform sampler2D uStoneRelief;
uniform sampler2D uSlate;
/** The normal n with a scan's relief on it, whose picture lies along uv. */
vec3 relief( vec3 n, vec3 way, vec2 uv, float strength ) {
  vec3 q0 = dFdx( - vViewPosition );
  vec3 q1 = dFdy( - vViewPosition );
  vec2 s0 = dFdx( uv );
  vec2 s1 = dFdy( uv );
  vec3 a = cross( q1, n );
  vec3 b = cross( n, q0 );
  vec3 t = a * s0.x + b * s1.x;
  vec3 u = a * s0.y + b * s1.y;
  float most = max( dot( t, t ), dot( u, u ) );
  float k = most == 0.0 ? 0.0 : inversesqrt( most );
  way = way * 2.0 - 1.0;
  return normalize( ( t * way.x + u * way.y ) * k * strength + n * way.z );
}
#endif
${NIGHT_HASH}
/**
 * The room behind a lit pane, by where the eye's ray goes in it: on its back wall, its ceiling with rows of lamps, or its
 * floor. on: the point on the glass in bays and storeys; way: how far the ray goes along the glass for a metre into the
 * room; room: the room's own number.
 */
vec3 inside( vec2 on, vec2 way, float room ) {
  const float DEEP = 7.0;
  float up = fract( on.y );
  float top = ( 1.0 - up ) / max( way.y, 1e-4 );
  float low = up / max( - way.y, 1e-4 );
  float d = min( DEEP, min( top, low ) );
  float x = on.x + way.x * d;
  float far = d / DEEP;
  if ( d == top ) return vec3( 0.55 + 2.2 * step( 0.72, fract( d / 1.6 + 0.3 ) ) * step( 0.3, fract( x ) ) );
  if ( d == low ) return vec3( 0.24, 0.2, 0.16 ) * ( 1.0 - 0.4 * far );
  // The back wall: panels of several tones, and things that stand before it to the height of a man or more.
  float y = up + way.y * d;
  float panel = nightHash( vec2( floor( x / 2.0 ), room ) );
  float thing = nightHash( vec2( floor( x * 1.3 ), room + 9.0 ) );
  vec3 wall = mix( vec3( 0.72, 0.66, 0.56 ), vec3( 0.5, 0.36, 0.24 ), step( 0.62, panel ) ) * ( 0.65 + 0.45 * y );
  return mix( wall, wall * 0.3, step( y, 0.2 + 0.45 * thing ) * step( 0.35, thing ) );
}
/**
 * The scan's lightness against its mean, one look at the level of detail that fits a pixel away m off: read as usual, a scan
 * drawn out into streaks would cost up to sixteen looks. dense: the scan's points to a metre along its finer way.
 * Beyond uPlain it is its own mean.
 */
float scanAt( vec2 uv, float dense, float away ) {
  if ( away > uPlain ) return 1.0;
  return mix( textureLod( uScan, uv, log2( max( 1.0, away * 0.0021 * dense ) ) ).g / 0.242, 1.0, smoothstep( 0.6 * uPlain, uPlain, away ) );
}
/** How much of a pixel round x lies in the first w of each whole step. */
float bars( float x, float w ) {
  float f = max( fwidth( x ), 1e-4 );
  float a = x - 0.5 * f;
  float b = x + 0.5 * f;
  return clamp( ( floor( b ) * w + min( fract( b ), w ) - floor( a ) * w - min( fract( a ), w ) ) / f, 0.0, 1.0 );
}
/** The colour of the tower's lights, going round in five minutes; a little ahead the higher up. */
vec3 towerLight( float y ) {
  float t = fract( uTime / 300.0 + y / 1500.0 ) * 5.0;
  vec3 c0 = vec3( 0.10, 0.28, 1.0 );
  vec3 c1 = vec3( 0.46, 0.12, 1.0 );
  vec3 c2 = vec3( 1.0, 0.10, 0.22 );
  vec3 c3 = vec3( 1.0, 0.44, 0.10 );
  vec3 c4 = vec3( 0.06, 0.72, 0.62 );
  float k = smoothstep( 0.55, 1.0, fract( t ) );
  return t < 1.0 ? mix( c0, c1, k ) : t < 2.0 ? mix( c1, c2, k ) : t < 3.0 ? mix( c2, c3, k ) : t < 4.0 ? mix( c3, c4, k ) : mix( c4, c0, k );
}
float sightRough;
float sightMetal;
vec3 sightF0;
vec3 sightGlow;`;

const FRAG_COLOR = /* glsl */ `
int layer = int( vKind.x + 0.5 );
float away = length( vViewPosition );
sightRough = 0.86;
sightMetal = 0.0;
sightF0 = vec3( 0.04 );
sightGlow = vec3( 0.0 );
vec3 tone = vTint.rgb;
if ( layer <= 1 ) {
  // The scan's grain up close (from afar it is its own mean), and what the rain and the castings did to it.
  float grain = away < 70.0 ? mix( scanAt( vSurf / 4.0, 256.0, away ), 1.0, smoothstep( 45.0, 70.0, away ) ) : 1.0;
  if ( layer == 0 ) {
    float pour = floor( vSurf.y / 6.0 );
    float joint = bars( vSurf.y / 6.0, 0.012 );
    float board = bars( vSurf.x / 0.24, 0.07 ) * ( 1.0 - smoothstep( 12.0, 45.0, away ) );
    float streak = scanAt( vec2( vSurf.x * 0.21, vSurf.y * 0.006 ), 215.0, away );
    float cloud = scanAt( vec2( vSurf.x * 0.013, vSurf.y * 0.009 ) + 0.37, 13.0, away );
    tone *= mix( 1.0, grain, 0.8 ) * ( 1.0 - 0.34 * joint ) * ( 1.0 - 0.2 * board ) * ( 0.94 + 0.12 * nightHash( vec2( pour, 7.0 ) ) );
    tone *= mix( 1.0, clamp( streak, 0.5, 1.5 ), 0.55 ) * mix( 1.0, clamp( cloud, 0.6, 1.4 ), 0.6 );
    tone *= 0.62;
  } else {
    float slab = max( bars( vSurf.x / 1.2, 0.012 ), bars( vSurf.y / 1.2, 0.012 ) );
    float each = nightHash( floor( vSurf / 1.2 ) + 3.0 );
    tone *= mix( 1.0, grain, 0.7 ) * ( 1.0 - 0.4 * slab ) * mix( 1.0, 0.88 + 0.24 * each, 1.0 - smoothstep( 40.0, 140.0, away ) ) * 0.46;
  }
} else if ( layer == 2 ) {
  vec2 cell = floor( vSurf );
  float h = nightHash( cell + 11.0 );
  // Too far to tell one window from the next, all of them are their mean.
  float blur = smoothstep( 0.35, 1.1, max( fwidth( vSurf.x ), fwidth( vSurf.y ) ) );
  float blind = mix( step( 0.7, h ), 0.3, blur );
  tone = tone * tone * ( 0.12 + 0.3 * blind );
  sightRough = 0.09;
  sightF0 = vec3( 0.15, 0.17, 0.19 );
  if ( uNight > 0.0 ) {
    // Lit by the room, as many windows wide on every floor as uGroup says and a few more or less, one here and there not as its neighbours.
    float wide = uGroup * ( 0.7 + 0.6 * nightHash( vec2( cell.y, 3.0 ) ) );
    vec2 room = vec2( floor( ( cell.x + 40.0 * nightHash( vec2( cell.y, 17.0 ) ) ) / wide ), cell.y );
    float k = nightHash( room * 1.7 + 5.0 );
    float dark = nightHash( room + 23.0 );
    dark = mix( dark, h, step( 0.93, nightHash( cell * 2.3 + 1.0 ) ) );
    float share = uOpen < 0.0 ? 0.1 + 0.75 * uOccupancy : uOpen;
#ifdef SIGHT_MASONRY
    // Shops at the street are lit, all of them.
    if ( uOpen < 0.0 && vOwn.y < 4.7 ) share = 0.96;
#endif
    // One great room behind all its windows is lit evenly.
    k = mix( k, 0.55, step( 0.9, share ) );
    float lit = mix( step( 1.0 - share, dark ) * ( 0.28 + 0.5 * k ), share * 0.5, blur );
    vec3 warm = mix( vec3( 1.0, 0.68, 0.38 ), vec3( 1.0, 0.86, 0.66 ), mix( k, 0.5, blur ) );
    // The room behind: brighter to its ceiling, a dark floor.
    float up = fract( vSurf.y );
    lit *= mix( 0.35 + 0.8 * smoothstep( 0.1, 0.85, up ), 0.8, blur );
    if ( uTower > 0.5 && vOwn.y < 190.0 && vOwn.y > 11.0 ) {
      // The shaft's three lifts, each a lit cabin on its way up or down, behind glass that is dark else.
      float which = floor( mod( atan( - vOwn.z, vOwn.x ) / 2.0944 + 0.25, 3.0 ) );
      float way = abs( fract( uTime / 96.0 + which * 0.37 ) * 2.0 - 1.0 );
      float cabin = 14.0 + 172.0 * smoothstep( 0.04, 0.96, way );
      lit = 0.05 + 2.2 * ( 1.0 - smoothstep( 1.3, 1.7, abs( vOwn.y - cabin ) ) );
    }
    sightGlow = warm * lit * uNight * 0.95;
    // Up close one looks into the room.
    float close = 1.0 - smoothstep( min( 30.0, 0.6 * uPlain ), min( 75.0, uPlain ), away );
    if ( close > 0.0 && lit > 0.0 && vKind.z < 0.5 && ( uTower < 0.5 || vOwn.y < 11.0 || vOwn.y > 190.0 ) ) {
      vec3 n = normalize( vNormal );
      vec3 q0 = dFdx( - vViewPosition );
      vec3 q1 = dFdy( - vViewPosition );
      vec2 s0 = dFdx( vSurf );
      vec2 s1 = dFdy( vSurf );
      vec3 a = cross( q1, n );
      vec3 b = cross( n, q0 );
      float det = dot( q0, a );
      vec3 ray = normalize( - vViewPosition );
      float into = max( 0.08, - dot( ray, n ) );
      if ( abs( det ) > 1e-12 ) {
        vec2 way = vec2( dot( ray, a * s0.x + b * s1.x ), dot( ray, a * s0.y + b * s1.y ) ) / ( det * into );
        sightGlow *= mix( vec3( 1.0 ), inside( vSurf, way, room.x + room.y * 7.0 ) / max( 0.35, 0.35 + 0.8 * smoothstep( 0.1, 0.85, up ) ), close );
      }
    }
  }
  if ( vKind.z > 0.5 ) {
    // The far model's windows: the edge of every floor and the posts between them, as the near one has them.
    float edge = max( bars( vSurf.y + 0.134, 0.134 ), bars( vSurf.x, 0.09 ) * 0.8 );
    tone = mix( tone, vec3( 0.5 ), edge );
    sightF0 = mix( sightF0, vec3( 0.04 ), edge );
    sightRough = mix( sightRough, 0.7, edge );
    sightGlow *= 1.0 - edge;
  }
} else if ( layer == 3 ) {
  sightRough = 0.42;
  sightMetal = 0.35;
  tone *= 0.8;
} else if ( layer == 4 ) {
  sightRough = 0.5;
  tone *= 0.72 * mix( 1.0, scanAt( vSurf * vec2( 0.09, 0.011 ), 92.0, away ), 0.22 );
} else if ( layer == 5 ) {
  tone = vec3( 0.012, 0.034, 0.04 );
  sightRough = 0.05;
  sightF0 = vec3( 0.03 );
  // Lamps under water along its edges, broken by the ripples.
  sightGlow = vec3( 0.006, 0.04, 0.046 ) * uNight * ( 0.7 + 0.5 * sin( vOwn.x * 1.9 + sin( vOwn.z * 1.3 + uTime ) ) * sin( vOwn.z * 1.6 + sin( vOwn.x * 1.1 - uTime * 0.8 ) ) );
} else if ( layer == 6 ) {
  tone = vec3( mix( 0.8, 0.5, uTower ) );
  sightRough = 0.3;
  sightGlow = ( uTower > 0.5 ? towerLight( vOwn.y ) * 2.6 : uWash * 3.0 ) * uNight;
} else if ( layer == 7 ) {
  float beat = fract( uTime / 3.0 );
  float flash = 0.12 + smoothstep( 0.0, 0.08, beat ) * ( 1.0 - smoothstep( 0.45, 0.7, beat ) );
  tone = vec3( 0.35, 0.02, 0.015 );
  sightGlow = vec3( 1.0, 0.045, 0.025 ) * flash * mix( 0.5, 3.6, uNight );
}
#ifdef SIGHT_MASONRY
else if ( layer == 9 ) {
  // Copper sheet, green where the rain stands on it, browner in its runs.
  float runs = scanAt( vSurf * vec2( 0.31, 0.012 ), 317.0, away );
  tone *= vec3( 0.74, 0.8, 0.78 ) * mix( 1.0, runs, 0.5 ) * mix( 1.0, scanAt( vSurf * 0.05, 51.0, away ), 0.6 );
  sightRough = 0.58;
} else if ( layer >= 8 ) {
  float streak = scanAt( vec2( vSurf.x * 0.21, vSurf.y * 0.006 ), 215.0, away );
  float cloud = scanAt( vSurf * 0.017 + 0.37, 17.0, away );
  if ( layer == 8 ) tone = texture2D( uBrick, vSurf ).rgb * vec3( 1.55, 1.5, 1.45 );
  else if ( layer == 12 ) tone *= 0.8 * mix( 1.0, texture2D( uBrick, vSurf ).g / 0.1, 0.4 );
  else if ( layer == 10 ) {
    vec3 stone = texture2D( uStone, vSurf / 2.2 ).rgb;
    tone *= mix( vec3( stone.g / 0.231 ), stone / vec3( 0.278, 0.231, 0.152 ), 0.6 );
    // The rain runs down its towers in dark stripes.
    tone *= mix( 1.0, smoothstep( 0.72, 1.02, streak ), 0.38 );
  } else tone *= texture2D( uSlate, vSurf / 4.0 ).g / 0.148 * mix( 1.0, cloud, 0.8 );
  tone *= mix( 1.0, clamp( streak, 0.6, 1.3 ), 0.3 ) * mix( 1.0, clamp( cloud, 0.6, 1.4 ), 0.5 );
  if ( layer == 11 ) sightRough = 0.7;
}
#endif
// The building's own light on its walls.
if ( uNight > 0.0 ) {
vec3 wash = uTower > 0.5 ? towerLight( vOwn.y ) * 0.36 : uWash;
float over = vOwn.y - uLamps.x;
float reach = vLight * exp( - abs( over ) / ( over > 0.0 ? uLamps.y : uLamps.z ) );
#ifdef SIGHT_MASONRY
// The painted wall has lamps of its own at its foot.
if ( layer == 12 ) reach = 0.6 * exp( - max( 0.0, vOwn.y - 4.0 ) / 13.0 );
#endif
sightGlow += tone * wash * reach * uNight * 1.3;
}
// Lit from below only, a great pale roof goes dark towards its top.
tone *= 1.0 - uDusk * uNight * smoothstep( uLamps.x, uLamps.x + 17.0, vOwn.y );
diffuseColor.rgb = tone;`;

/** Rings on the water. */
const FRAG_NORMAL = /* glsl */ `
if ( layer == 5 ) {
  vec2 p = vOwn.xz * 2.1;
  vec2 w = vec2( sin( p.x * 1.3 + uTime * 1.1 ) + sin( p.y * 2.7 - uTime * 1.7 ), sin( p.y * 1.7 + uTime * 1.3 ) + sin( p.x * 2.3 + uTime * 1.9 ) ) * 0.012 / ( 1.0 + away * 0.03 );
  normal = normalize( ( viewMatrix * vec4( normalize( vec3( w.x, 1.0, w.y ) ), 0.0 ) ).xyz );
}
#ifdef SIGHT_MASONRY
if ( away < 70.0 && ( layer == 8 || layer == 12 ) ) normal = relief( normal, texture2D( uBrickRelief, vSurf ).xyz, vSurf, 1.0 - away / 70.0 );
else if ( away < 130.0 && layer == 10 ) normal = relief( normal, texture2D( uStoneRelief, vSurf / 2.2 ).xyz, vSurf, 1.3 * ( 1.0 - away / 130.0 ) );
#endif`;

/** Those of brick and stone; the others are of concrete, and their program does without the scans of these. */
const MASONRY: ReadonlySet<SightId> = new Set<SightId>(['flatiron', 'market', 'castle']);
/** How high (m) a landmark's lamps stand and how far up and down from them their light reaches (the tower's is in its model). */
const LAMPS: Readonly<Record<SightId, readonly [number, number, number]>> = { tower: [0, 1e6, 1e6], hall: [7.6, 11, 9], dome: [18.4, 5, 5], flatiron: [4.9, 3, 3], market: [4, 5, 5], castle: [1, 8, 10] };
/** The share of its windows lit by night; -1: as the city's. */
const OPEN: Readonly<Record<SightId, number>> = { tower: 0.86, hall: -1, dome: 0.93, flatiron: -1, market: 0.96, castle: 0.5 };
/** How many windows side by side have one room behind them. */
const GROUP: Readonly<Record<SightId, number>> = { tower: 9, hall: 6, dome: 14, flatiron: 1, market: 60, castle: 2 };
/** The colour of a landmark's own light on its walls (the tower's goes round). */
const WASH = { warm: new THREE.Vector3(0.5, 0.4, 0.28), white: new THREE.Vector3(0.36, 0.42, 0.52) } as const;

export function sightMaterial(id: SightId, of: THREE.Object3D, bu: BuildingUniforms, nu: NightUniforms, plain: { value: number } = { value: 1e6 }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial();
  mat.name = 'landmark';
  // Brick and slate add surface relief. Keep the baked colours, windows
  // and lighting if the specialized scans arrive too late for this boot.
  const masonry = MASONRY.has(id) && ['red_brick_03.albedo', 'red_brick_03.normal', 'castle_wall_slates.albedo',
    'castle_wall_slates.normal', 'shingles.albedo'].every(s => assets.texture(`tex.${s}`));
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uScan: { value: sharedAtlas('tex.concrete_wall_008.albedo', true) }, uNight: nu.night, uOccupancy: nu.occupancy, uTime: nu.time,
      uTower: { value: id === 'tower' ? 1 : 0 }, uWash: { value: id === 'dome' ? WASH.white : WASH.warm }, uLamps: { value: new THREE.Vector3(...LAMPS[id]) }, uOpen: { value: OPEN[id] }, uGroup: { value: GROUP[id] }, uDusk: { value: id === 'dome' ? 0.8 : 0 }, uPlain: masonry ? { value: 1e6 } : plain, uStep: { value: of.scale.x }, uMid: { value: of.position },
    });
    if (masonry) {
      const scan = (name: string) => ({ value: sharedAtlas(`tex.${name}`, true) });
      Object.assign(shader.uniforms, { uBrick: scan('red_brick_03.albedo'), uBrickRelief: scan('red_brick_03.normal'), uStone: scan('castle_wall_slates.albedo'), uStoneRelief: scan('castle_wall_slates.normal'), uSlate: scan('shingles.albedo') });
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BEGIN}`)
      .replace('#include <project_vertex>', VERT_FAR);
    shader.fragmentShader = '#define GTA7_GLOW_THROUGH_FOG\n' + (masonry ? '#define SIGHT_MASONRY\n' : '') + shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <map_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sightRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sightMetal;')
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sightGlow;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = sightF0;\nmaterial.specularColorBlended = mix( sightF0, diffuseColor.rgb, metalnessFactor );')
      // What of the sky each corner sees, as baked; never none, for the corners of a great wall lie hidden under its eaves and in the ground.
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nfloat sky = mix( 0.42, 1.0, vTint.a );\nreflectedLight.indirectDiffuse *= sky;\nreflectedLight.indirectSpecular *= mix( 1.0, vTint.a, 0.7 );');
    patchBuildingFog(shader, bu);
  };
  mat.customProgramCacheKey = () => (masonry ? 'landmark-masonry' : 'landmark');
  return mat;
}

/** Lays down a landmark's depth alone, by its own program's vertices, so that no surface is worked out that another of its own hides. */
export function depthFirst(like: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ colorWrite: false });
  mat.name = 'landmark-depth';
  mat.onBeforeCompile = (shader, renderer) => {
    like.onBeforeCompile(shader, renderer);
    shader.fragmentShader = 'void main() {}';
  };
  mat.customProgramCacheKey = () => 'landmark-depth';
  return mat;
}

/** The landmarks of a city, for CityView: near (its depth first) or far by the camera, seen from as far as one gets. */
export class SightViews {
  readonly group = new THREE.Group();
  /** PLAIN on the tiers that have it, else out of reach. */
  private readonly plainFrom = { value: 1e6 };
  private readonly views: Array<{ sight: Sight; near: THREE.Mesh; far: THREE.Mesh }> = [];

  constructor(sights: readonly Sight[], bu: BuildingUniforms, nu: NightUniforms, private readonly software: boolean) {
    this.group.name = 'landmarks';
    const plain = software || !assets.texture('tex.concrete_wall_008.albedo');
    for (const sight of sights) {
      const model = models.get(sight.id);
      if (!model) continue;
      const at = new THREE.Matrix4().makeRotationY(sight.frame.rot).setPosition(sight.frame.x, sight.y, sight.frame.z);
      const put = (of: THREE.Mesh, lod: string): THREE.Mesh => {
        of.updateMatrix();
        const mat = plain ? new THREE.MeshLambertMaterial({ color: 0xa9a49a }) : sightMaterial(sight.id, of, bu, nu, this.plainFrom);
        const mesh = new THREE.Mesh(of.geometry, mat);
        mesh.name = `landmark-${sight.id}-${lod}`;
        mesh.castShadow = mesh.receiveShadow = !software;
        // After the other solid things: much of a landmark stands behind them, and its surface costs more than theirs.
        mesh.renderOrder = 1;
        if (lod === 'near' && mat instanceof THREE.MeshStandardMaterial) {
          const depth = new THREE.Mesh(of.geometry, depthFirst(mat));
          depth.name = `${mesh.name}-depth`;
          depth.renderOrder = 0.5;
          mesh.add(depth);
        }
        mesh.matrixAutoUpdate = false;
        mesh.matrix.multiplyMatrices(at, of.matrix);
        mesh.matrixWorldNeedsUpdate = true;
        this.group.add(mesh);
        return mesh;
      };
      const view = { sight, near: put(model.near, 'near'), far: put(model.far, 'far') };
      // (The frustum ends at its far plane; the tower is drawn past it.)
      view.far.frustumCulled = false;
      this.views.push(view);
    }
    this.update(0, 0, 0);
  }

  setQuality(tier: QualityTier): void {
    this.plainFrom.value = tier === 'high' ? 1e6 : PLAIN;
  }

  update(x: number, z: number, reach: number): void {
    for (const { sight, near, far } of this.views) {
      near.visible = !this.software && Math.hypot(x - sight.frame.x, z - sight.frame.z) < reach * REACH;
      far.visible = !near.visible;
    }
  }
}
