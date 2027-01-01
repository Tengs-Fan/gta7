// The county's asphalt: not the city's dark streets but a chip-sealed road bleached by the sun, laid over the ground
// surfaces' own asphalt (city/surfaces.ts: its patches, cracks and grain): pale stone in its binder, two darker polished
// wheel paths to a lane, a line of tar here and there over a crack, a lane relaid now and then, and an edge that
// crumbles into the gravel. The paint over it is worn through where the wheels cross it.

import * as THREE from 'three';
import { LANE_W } from '../../world/constants';
import { assets } from '../assets';
import type { HeadAlbedo } from '../lightSprites';
import { landScan } from './land';

const TONE = 'diffuseColor.rgb *= tone;';

/** Reads gp, gpx, gRough, gN, gHash and vGround (across, from start, to end, half width; half 0 on a junction's pad). */
const HIGHWAY = /* glsl */ `
{
  // What the asphalt under it has: its grain, repairs and cracks, as a multiplier about 1.
  float under = dot( diffuseColor.rgb, vec3( 0.333 ) ) / 0.078;
  float seg = step( 0.5, vGround.w );
  float across = vGround.x;
  float run = vGround.y;
  float side = step( 0.0, across );
  float broad = gN( gp * 0.0171 + 0.23 );
  float fine2 = gN( vec2( across * 0.31 + side * 0.4, run * 0.0137 ) + 0.11 );
  // Pale chips and dark ones in the binder, until they are smaller than a pixel.
  vec2 cc = gp / 0.017;
  float chip = gHash( mod( floor( cc + vec2( 0.4 * gHash( mod( floor( cc.yy ), 251.0 ) ), 0.0 ) ), 251.0 ) );
  float near = 1.0 - smoothstep( 0.006, 0.02, gpx );
  vec3 road = mix( vec3( 0.148, 0.143, 0.133 ), vec3( 0.205, 0.198, 0.182 ), smoothstep( 0.3, 0.72, broad ) );
  road *= mix( 1.0, 0.62 + 0.76 * chip, near * 0.75 );
  // A stretch in nine had a lane relaid some summers ago: darker still, its ends sealed ragged.
  float cellL = floor( run / 74.0 );
  // (The half width is a whole number that arrives a hair under or over it, pixel by pixel.)
  float relay = gHash( vec2( cellL, 3.0 + floor( vGround.w + 0.5 ) ) );
  float from = ( cellL + 0.08 + 0.3 * gHash( vec2( cellL, 9.0 ) ) ) * 74.0;
  float runs = 18.0 + 30.0 * gHash( vec2( cellL, 14.0 ) );
  float rag = 0.5 * ( fine2 - 0.5 ) + 0.09 * sin( across * 5.1 ) + 0.05 * sin( across * 13.7 + 1.0 );
  float fresh = seg * step( relay, 0.11 ) * smoothstep( 0.0, 0.35 + gpx, run - from + rag ) * smoothstep( 0.0, 0.35 + gpx, from + runs - run + rag );
  fresh *= abs( side - step( relay, 0.055 ) ) * ( 0.55 + 0.3 * fine2 );
  road = mix( road, vec3( 0.082, 0.081, 0.08 ) * mix( 1.0, 0.7 + 0.6 * chip, near * 0.6 ), fresh );
  if ( vGround.w > 0.5 ) {
    float a = abs( across );
    float k = min( floor( a / ${LANE_W.toFixed(3)} ), ( vGround.w > 6.5 ? 2.0 : 1.0 ) - 1.0 );
    float off = a - ${LANE_W.toFixed(3)} * ( k + 0.5 );
    // Where the wheels run the chips are pressed down and the tar comes up, streaked along the way they go.
    float track = exp( - pow( ( abs( off ) - 0.85 ) / 0.34, 2.0 ) ) * ( 0.55 + 0.75 * smoothstep( 0.3, 0.7, fine2 ) );
    road *= mix( vec3( 1.0 ), vec3( 0.74, 0.745, 0.755 ), clamp( track, 0.0, 1.0 ) );
    road *= 1.0 - 0.1 * exp( - pow( off / 0.42, 2.0 ) );
    gRough -= 0.14 * track;
    // Tar poured along the cracks: beside the joints between the lanes, and across the road, wandering as the cracks do.
    float cell = floor( run / 23.0 );
    float wob = 0.16 * sin( run * 0.53 + cell ) + 0.07 * sin( run * 2.3 + cell * 3.0 ) + 0.045 * sin( run * 6.1 ) + 0.02 * sin( run * 17.0 );
    float d1 = abs( a - ${(LANE_W * 0.98).toFixed(3)} - wob );
    float on1 = step( gHash( vec2( cell, 21.0 + side ) ), 0.2 );
    float d2 = abs( a - 0.62 - wob * 0.8 );
    float on2 = step( gHash( vec2( cell, 31.0 + side ) ), 0.12 );
    float tc = floor( run / 13.0 );
    float th = gHash( vec2( tc, 41.0 ) );
    float d3 = abs( run - ( tc + 0.2 + 0.6 * th ) * 13.0 - 0.28 * sin( across * 1.1 + tc ) - 0.09 * sin( across * 4.3 + th * 9.0 ) );
    float on3 = step( th, 0.22 ) * ( th < 0.07 ? 1.0 : step( 0.5, abs( side - step( th, 0.15 ) ) ) );
    float w = 0.011 + 0.006 * sin( run * 1.7 + across * 2.0 );
    float aa = 0.006 + gpx * 0.7;
    float tar = max( on1 * ( 1.0 - smoothstep( w, w + aa, d1 ) ), max( on2 * ( 1.0 - smoothstep( w, w + aa, d2 ) ), on3 * ( 1.0 - smoothstep( w, w + aa, d3 ) ) ) ) * clamp( 0.022 / gpx, 0.0, 1.0 ) * ( 1.0 - fresh ) * 0.8;
    road = mix( road, vec3( 0.045, 0.044, 0.043 ), tar );
    gRough -= 0.42 * tar;
    // Square repairs cut into one lane, each with its bead of tar round it; the older ones greyed again.
    float pc = floor( run / 17.0 ) + 0.37 * side;
    float ph = gHash( vec2( pc, 61.0 ) );
    vec2 mend = vec2( 0.55 + 0.75 * gHash( vec2( pc, 62.0 ) ), 0.7 + 1.9 * gHash( vec2( pc, 63.0 ) ) );
    vec2 pd = abs( vec2( a - 1.75 - 0.5 * ( gHash( vec2( pc, 64.0 ) ) - 0.5 ), run - ( floor( run / 17.0 ) + 0.25 + 0.5 * gHash( vec2( pc, 65.0 ) ) ) * 17.0 ) ) - mend + 0.05 * ( fine2 - 0.5 );
    float inside = max( pd.x, pd.y );
    if ( ph < 0.3 ) {
      road = mix( road, mix( vec3( 0.07, 0.069, 0.068 ), road * 0.8, ph * 2.6 ) * mix( 1.0, 0.7 + 0.6 * chip, near ), 1.0 - smoothstep( -0.01, 0.01 + gpx, inside ) );
      float bead = ( 1.0 - smoothstep( 0.022, 0.032 + gpx, abs( inside ) ) ) * clamp( 0.045 / gpx, 0.0, 1.0 );
      road = mix( road, vec3( 0.04 ), bead * 0.8 );
      gRough -= 0.3 * bead;
    }
    // Where the bed under a wheel track has given way the surface is broken into scales, and here and there some are gone.
    float weak = smoothstep( 0.56, 0.7, gN( vec2( run * 0.021, side * 0.37 + 0.17 ) ) * 0.75 + gN( gp * 0.11 ) * 0.25 ) * clamp( track * 1.3, 0.0, 1.0 ) * ( 1.0 - fresh );
    if ( weak > 0.01 && gpx < 0.05 ) {
      vec2 sp = gp * 3.6 + 1.3 * vec2( gN( gp * 0.63 ), gN( gp.yx * 0.63 + 0.5 ) );
      vec2 sc = floor( sp );
      float d1st = 9.0, d2nd = 9.0;
      for ( int i = - 1; i <= 1; i ++ ) for ( int j = - 1; j <= 1; j ++ ) {
        vec2 c0 = sc + vec2( float( i ), float( j ) );
        vec2 m0 = mod( c0, 251.0 );
        float dd = length( c0 + vec2( gHash( m0 ), gHash( m0.yx + 7.0 ) ) - sp );
        if ( dd < d1st ) { d2nd = d1st; d1st = dd; } else d2nd = min( d2nd, dd );
      }
      float split = ( 1.0 - smoothstep( 0.03, 0.09 + gpx * 5.0, d2nd - d1st ) ) * ( 1.0 - smoothstep( 0.02, 0.05, gpx ) );
      road = mix( road, vec3( 0.05, 0.047, 0.043 ), split * weak * 0.85 );
      float hole = smoothstep( 0.93, 1.0, weak ) * smoothstep( 0.6, 0.66, gN( gp * 0.47 + 0.2 ) );
      road = mix( road, vec3( 0.13, 0.115, 0.095 ) * ( 0.5 + 0.9 * chip ), hole );
    }
    // The edge breaks up into the shoulder, and the gravel is thrown over it.
    float bite = vGround.w - a - 0.5 * gN( vec2( run * 0.071, side + 0.3 ) ) + 0.12;
    float spill = 1.0 - smoothstep( 0.0, 0.16, bite - 0.12 * chip );
    // Out to its end it is the shoulder's own dust, and some of that lies in over the line, so the asphalt stops nowhere in particular.
    float lip = vGround.w - a;
    float dusty = gN( vec2( run * 0.19, side * 0.5 + lip * 0.35 ) );
    vec3 dust = vec3( 0.235, 0.193, 0.15 ) * ( 0.62 + 0.76 * chip ) * ( 0.8 + 0.4 * gN( gp * 0.23 ) );
    road = mix( road, mix( vec3( 0.245, 0.225, 0.195 ) * ( 0.6 + 0.8 * chip ), dust, 1.0 - smoothstep( 0.02, 0.42, lip ) ), spill );
    road = mix( road, dust, 0.6 * smoothstep( 0.35, 0.75, dusty ) * ( 1.0 - smoothstep( 0.1, 1.3, lip ) ) * ( 1.0 - spill ) );
    gRough += 0.15 * spill;
  }
  diffuseColor.rgb = road * mix( 1.0, clamp( under, 0.25, 1.7 ), 0.6 );
}`;

/** Its chips by day, and in the headlights, where so pale a road glared white. */
const HEAD_ALBEDO: HeadAlbedo = { day: 0.17, lamps: 0.036 };

/** Lays the county's asphalt over a patched road material (surfaces.patch 'road'); without the scans it stays the city's. */
export function withHighway<T extends THREE.MeshStandardMaterial>(mat: T): T {
  if (!assets.texture('tex.land.orm')) return mat;
  const prior = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prior(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(TONE, `${TONE}\n${HIGHWAY}`);
  };
  mat.userData.headAlbedo = HEAD_ALBEDO;
  mat.customProgramCacheKey = () => `${key()}|gta7-highway`;
  return mat;
}

/** Wears the county's road paint: chipped to the asphalt in patches, dulled by dust. */
export function withWornPaint<T extends THREE.MeshStandardMaterial>(mat: T): T {
  if (!assets.texture('tex.land.orm')) return mat;
  const prior = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prior(shader, renderer);
    shader.uniforms.uLandScan = { value: landScan() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorn;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorn = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uLandScan;\nvarying vec3 vWorn;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  float grain = texture2D( uLandScan, vWorn.xz / 1.3 ).r;
  float broad = texture2D( uLandScan, vWorn.xz / 23.0 + 0.4 ).r;
  if ( grain + 0.8 * ( broad - 0.5 ) < 0.36 ) discard;
  diffuseColor.rgb *= mix( vec3( 0.5, 0.47, 0.42 ), vec3( 0.82 ), smoothstep( 0.3, 0.62, grain ) );
}`);
  };
  mat.customProgramCacheKey = () => `${key()}|gta7-worn-paint`;
  return mat;
}
