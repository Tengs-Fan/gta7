// Railings, gratings, mesh and glass balustrades: single faces whose bars are drawn in the shader, each pixel covered by the
// share of it the bars take. Thin iron therefore neither shimmers nor vanishes however far off it stands, for two triangles
// a panel. A face's uv is in metres: u along it, v up it from its foot, plus the pattern's place in PATTERNS times BAND.

import * as THREE from 'three';
import type { GeoBuilder, RGB } from '../geo';
import { withBuildingFog, type BuildingUniforms } from './facadeShader';

/** solid: sheet and flat bar. pickets: upright bars under a top rail. grate: a landing's or a tread's deck. mesh: chain link. glass: a clear pane under a rail. rails: three level tubes. balusters: turned timber, thicker and closer. */
const PATTERNS = ['solid', 'pickets', 'grate', 'mesh', 'glass', 'rails', 'balusters'] as const;
export type IronPattern = (typeof PATTERNS)[number];
const BAND = 16;

/** A face from its foot (a to b) to its head (c over b, d over a), `len` m along and `tall` m up; `rail`: its own height as the pattern sees it. */
export function ironFace(
  g: GeoBuilder, pattern: IronPattern,
  a: readonly [number, number, number], b: readonly [number, number, number], c: readonly [number, number, number], d: readonly [number, number, number],
  color: RGB, u0 = 0,
): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const tall = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  const v = PATTERNS.indexOf(pattern) * BAND + 1;
  // The seed carries the panel's height, for its top rail.
  g.seed = tall;
  g.quad(...a, ...b, ...c, ...d, [u0, v, u0 + len, v, u0 + len, v + tall, u0, v + tall], color);
  g.seed = 0;
}

const PARS = /* glsl */ `
varying vec2 vIron;
flat varying float vTall;
// The share of [x - f/2, x + f/2] taken by bars w wide, one every p.
float ironBars( float x, float p, float w, float f ) {
  f = max( f, 1e-4 );
  float a = x - 0.5 * f + 0.5 * w;
  float b = a + f;
  return clamp( ( floor( b / p ) * w + min( mod( b, p ), w ) - floor( a / p ) * w - min( mod( a, p ), w ) ) / f, 0.0, 1.0 );
}
float ironBand( float x, float a, float b, float f ) {
  return clamp( ( min( x + 0.5 * f, b ) - max( x - 0.5 * f, a ) ) / max( f, 1e-4 ), 0.0, 1.0 );
}
/** Cover of the pattern at vIron; glass gets its own share in 'glass'. */
float ironCover( out float glass ) {
  float k = floor( vIron.y / ${BAND.toFixed(1)} );
  vec2 p = vec2( vIron.x, vIron.y - k * ${BAND.toFixed(1)} - 1.0 );
  vec2 f = fwidth( vIron );
  glass = 0.0;
  if ( k < 0.5 ) return 1.0;
  float top = ironBand( p.y, vTall - 0.045, vTall + 1.0, f.y );
  if ( k < 1.5 ) return max( max( top, ironBand( p.y, 0.05, 0.085, f.y ) ), ironBars( p.x, 0.115, 0.016, f.x ) );
  if ( k < 2.5 ) return 1.0 - ( 1.0 - ironBars( p.y, 0.05, 0.012, f.y ) ) * ( 1.0 - ironBars( p.x, 0.1, 0.012, f.x ) ) * ( 1.0 - ironBars( p.x, 0.9, 0.05, f.x ) ) * 0.94;
  if ( k < 3.5 ) {
    vec2 q = vec2( p.x + p.y, p.x - p.y ) * 0.7071;
    vec2 g = fwidth( q );
    return max( max( top, ironBand( p.y, -1.0, 0.04, f.y ) ), 1.0 - ( 1.0 - ironBars( q.x, 0.05, 0.0045, g.x ) ) * ( 1.0 - ironBars( q.y, 0.05, 0.0045, g.y ) ) );
  }
  if ( k < 4.5 ) {
    float iron = max( top, ironBars( p.x, 1.4, 0.035, f.x ) );
    glass = 1.0 - iron;
    return iron + glass * 0.3;
  }
  if ( k > 5.5 ) return max( max( ironBand( p.y, vTall - 0.07, vTall + 1.0, f.y ), ironBand( p.y, 0.05, 0.11, f.y ) ), ironBars( p.x, 0.125, 0.036, f.x ) );
  return max( top, max( ironBars( p.x, 1.8, 0.04, f.x ), ironBars( p.y - vTall + 0.022, vTall / 3.0, 0.03, f.y ) ) );
}`;

const VERTEX = ['#include <common>', '#include <common>\nattribute float aSeed;\nvarying vec2 vIron;\nflat varying float vTall;'] as const;
const VERTEX_MAIN = ['#include <begin_vertex>', '#include <begin_vertex>\nvIron = uv;\nvTall = aSeed;'] as const;

export function ironMaterial(bu: BuildingUniforms): THREE.MeshStandardMaterial {
  // Each panel is a single sheet. Both sides use the same coverage and
  // can be drawn together, including at the edges of the glass.
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.62, metalness: 0.1, side: THREE.DoubleSide,
    transparent: true, depthWrite: false, forceSinglePass: true,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(...VERTEX).replace(...VERTEX_MAIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <map_fragment>', `float ironGlass;
  diffuseColor.a *= ironCover( ironGlass );
  if ( diffuseColor.a < 0.004 ) discard;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.05, 0.075, 0.075 ), ironGlass );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( roughness, 0.05, ironGlass );');
  };
  return withBuildingFog(mat, 'gta7-ironwork', bu);
}

/** The ironwork's shadow: what is solid at the shadow map's grain. Pickets and mesh let the light by, their rails too thin to catch. */
export function ironDepth(): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(...VERTEX).replace(...VERTEX_MAIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  float ironGlass;
  float cover = ironCover( ironGlass ) - 0.3 * ironGlass;
  if ( cover < 0.75 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.5, 0.25 ) ) ) + 0.12 ) discard;`);
  };
  mat.customProgramCacheKey = () => 'gta7-ironwork-depth';
  return mat;
}
