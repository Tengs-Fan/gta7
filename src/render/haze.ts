// The haze between the camera and what is far off, for everything that takes three's fog. By day it is three's own: one
// colour, by distance alone. From sundown to the last glow, and at dawn, it is the colour of the sky behind it: warm
// towards the sun, blue-violet away from it and overhead, darker where one looks down; and from dusk till dawn it lies
// low, so a tower's upper floors stand clearer than its feet and a city seen from the air is not a wall of one colour.
// three's fog chunks are patched, so no material needs to know of it. The dome (sky.ts) and the far range take their foot
// from the same function: what fades into the haze fades into the sky.

import * as THREE from 'three';

/**
 * Four vec4, written each frame by Environment and shared by every material (three clones a material's uniforms but
 * keeps a typed array as it is):
 * 0 the haze towards the sun, and how much of the haze is by bearing at all (0: the plain fog, all of it);
 * 1 the haze away from the sun, and how much it darkens downwards;
 * 2 the haze overhead, and one over the height (1/m) in which it thins to 1/e;
 * 3 the sun's bearing (unit xz), how much of the haze a light brighter than it cuts through, and whether the heights keep
 *   their outline in it (1; 0 for the software renderer).
 */
export const HAZE_SKY = new Float32Array(16);
const uniform = { value: HAZE_SKY };
/** For a shader that includes HAZE_GLSL without three's fog. */
export const hazeUniforms = { gta7Haze: uniform };

/** In how many metres of height the evening's and the night's haze thins to 1/e. */
export const HAZE_HEIGHT = 120;
/** Fraction of the haze light retained 14 degrees below the horizon at full dusk or night. */
export const HAZE_BELOW = 0.55;

/** The haze's colour along a unit ray `d`, where the plain fog's is `plain`. */
export const HAZE_GLSL = /* glsl */ `
uniform vec4 gta7Haze[ 4 ];
// How far a bearing (warm: 1 towards the low sun, 0 away from it) has the sun's side of the evening sky: a third of the round.
float gta7Sunside( float warm ) {
  float w = warm * warm;
  return w * w;
}
vec3 gta7Air( vec3 plain, vec3 d ) {
  float warm = clamp( 0.5 + 0.5 * dot( d.xz, gta7Haze[ 3 ].xy ) / max( length( d.xz ), 1e-4 ), 0.0, 1.0 );
  vec3 c = mix( gta7Haze[ 1 ].rgb, gta7Haze[ 0 ].rgb, gta7Sunside( warm ) );
  c = mix( gta7Haze[ 2 ].rgb, c, exp( - 6.0 * max( d.y, 0.0 ) ) );
  return mix( plain, c, gta7Haze[ 0 ].w );
}
vec3 gta7LowerHaze( vec3 air, float elevation ) {
  return air * ( 1.0 - ${(1 - HAZE_BELOW).toFixed(2)} * gta7Haze[ 1 ].w * clamp( - 4.0 * elevation, 0.0, 1.0 ) );
}`;

/**
 * The clear sky while the sun is low, which the dome draws and the sea mirrors: at the horizon the colours of the sun's
 * side and of the side away from it, over the sun gold and then a pale straw before it is blue (straight from red to blue
 * it was pink all the way up), and the blue overhead. `up` is the sine of the elevation. Needs HAZE_GLSL.
 */
export const DUSK_SKY_GLSL = /* glsl */ `
vec3 gta7DuskSky( vec3 west, vec3 east, vec3 top, float warm, float up ) {
  float side = gta7Sunside( warm );
  float lit = dot( west, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec3 blue = top * vec3( 1.5, 1.22, 0.84 );
  // The red keeps to the sun's own bearing and the lowest degrees.
  vec3 fire = mix( lit * vec3( 2.2, 0.84, 0.14 ), west, 0.8 * smoothstep( 0.4, 1.0, side ) * ( 1.0 - smoothstep( 0.01, 0.08, up ) ) );
  fire = mix( fire, lit * vec3( 1.28, 0.93, 0.48 ), smoothstep( 0.04, 0.2, up ) );
  float over = smoothstep( 0.1, 0.5, up );
  fire = mix( fire, blue * vec3( 0.75, 1.3, 0.92 ), over );
  // Where two of these colours meet, up the sky and round it, the air is a pale green and not the mauve of their mean.
  vec3 pale = lit * vec3( - 0.22, 0.2, - 0.04 );
  return max( mix( mix( east, blue, 1.0 - exp( - up / 0.13 ) ), fire + pale * 2.0 * over * ( 1.0 - over ), side ) + pale * 1.6 * side * ( 1.0 - side ) * ( 1.0 - over ), vec3( 0.0 ) );
}`;

// From above, the sky fills a strip between the horizon and the sea's far clip.
// Reach fully fogged water at the angle of a point 4 km away, beyond even the
// wide camera's 2.4 km far plane at the sides. Keep a soft rim at beach height.
export const SEA_HAZE_BAND = { metres: 4000, min: 0.009, max: 0.045 } as const;
export const SEA_HAZE_GLSL = /* glsl */ `
float gta7SeaHaze( float elevation, float height ) {
  float width = clamp( height / ${SEA_HAZE_BAND.metres.toFixed(1)}, ${SEA_HAZE_BAND.min}, ${SEA_HAZE_BAND.max} );
  return smoothstep( 0.0, width, -elevation );
}`;

/** The mean share of the ground's haze between a height (m) and one `dy` above it, `k` being gta7Haze[ 2 ].w. */
export function hazeThin(y: number, dy: number, k: number): number {
  const x = dy * k;
  return Math.min(1, Math.exp(-Math.max(y, 0) * k) * (Math.abs(x) < 1e-3 ? 1 : (1 - Math.exp(-x)) / x));
}

const VERT_PARS = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWay;
  uniform vec4 gta7Haze[ 4 ];
#endif`;

// (Every shader that reads vFogDepth, the lights' sprites too, takes the thinner haze up there by it.)
const VERT = /* glsl */ `
#ifdef USE_FOG
  vFogWay = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
  float gta7Rise = vFogWay.y * gta7Haze[ 2 ].w;
  vFogDepth = - mvPosition.z * min( 1.0, exp( - max( cameraPosition.y, 0.0 ) * gta7Haze[ 2 ].w ) * ( abs( gta7Rise ) < 1e-3 ? 1.0 : ( 1.0 - exp( - gta7Rise ) ) / gta7Rise ) );
#endif`;

const FRAG_PARS = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogWay;
  ${HAZE_GLSL}
  vec3 gta7FogColor() {
    vec3 d = normalize( vFogWay + vec3( 0.0, 0.0, 1e-5 ) );
    return gta7LowerHaze( gta7Air( fogColor, d ), d.y );
  }
#endif`;

const MIX = 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );';
const FRAG_MIX = /* glsl */ `#ifndef FOG_EXP2
    // What stands on a mountain keeps as much of itself as the mountain does (TERRAIN_FOG, city/facadeShader.ts): the far
    // woods stood on green slopes as rows of pale teeth.
    if ( gta7Haze[ 3 ].w > 0.5 ) {
      float gta7Cap = mix( 0.97, 0.45, smoothstep( 350.0, 760.0, fogFar ) );
      gta7Cap += ( 1.0 - gta7Cap ) * 0.5 * smoothstep( fogFar, fogFar * 3.2, vFogDepth );
      fogFactor = mix( fogFactor, min( fogFactor, gta7Cap ), smoothstep( 8.0, 20.0, cameraPosition.y + vFogWay.y ) );
    }
  #endif
  vec3 gta7Fog = gta7FogColor();
  // By night a lit street carries further than a dark one. (The floor is a dry night's haze: rain's is a third as bright, and
  // pale steel and wave crests passed for lights in it.)
  vec3 gta7Lit = gl_FragColor.rgb / ( max( max( gta7Fog.r, 0.06 ), max( gta7Fog.g, gta7Fog.b ) ) + 0.01 );
  float gta7Through = gta7Haze[ 3 ].z * smoothstep( 1.5, 6.0, max( gta7Lit.r, max( gta7Lit.g, gta7Lit.b ) ) );
  #ifdef GTA7_SEA
    // Let moonlit crests disappear into the haze before the sea ends at the 2400 m clip.
    gta7Through *= 1.0 - smoothstep( 1550.0, 2200.0, vViewPosition.z );
  #endif
  fogFactor *= 1.0 - gta7Through;
  gl_FragColor.rgb = mix( gl_FragColor.rgb, gta7Fog, fogFactor );`;

/** Patches three's fog, once, before any program is compiled. Throws if three's chunk changed. */
export function installHaze(): void {
  const c = THREE.ShaderChunk as unknown as Record<string, string>;
  if (c.fog_fragment!.includes('gta7Fog')) return;
  if (!c.fog_fragment!.includes(MIX) || !c.fog_vertex!.includes('vFogDepth = - mvPosition.z;')) throw new Error("haze: three's fog has changed");
  c.fog_pars_vertex = VERT_PARS;
  c.fog_vertex = VERT;
  c.fog_pars_fragment += FRAG_PARS;
  c.fog_fragment = c.fog_fragment!.replace(MIX, FRAG_MIX);
  const lib = THREE.UniformsLib as unknown as Record<string, Record<string, THREE.IUniform>>;
  lib.fog!.gta7Haze = uniform;
  for (const s of Object.values(THREE.ShaderLib)) if (s.uniforms?.fogColor) s.uniforms.gta7Haze = uniform;
}
