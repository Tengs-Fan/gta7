// What a car's paint, glass and chrome mirror. The scene's environment map holds the sky alone, so a car in a street
// mirrored open sky on every side, which is what made its paint read as matt plastic. This changes what a
// material mirrors: reflections near the horizon meet the fronts of a street some metres off (blocks of varying height and
// tone with rows of windows in them), those below it the road. It is worked out from the reflected ray and the fragment's
// place, so the blocks slide over the bodywork as a car drives; it needs no pass and no texture. A material with its own
// environment map (the player's car, localReflections) mirrors the real street and leaves it out.

import * as THREE from 'three';

/** How far off the mirrored fronts stand (m), the width of one, and how far apart the lamps before them are. */
const STREET_REACH = 13;
const FRONT_WIDTH = 11;
const LAMP_STEP = 24;

const LOOKUP = 'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );';

/**
 * A probe of its own (the player's car) is 128 texels a side: sharp, a kerb's white line ran over the doors in jagged steps, and
 * through every ripple of the body. Its street is looked up softly, and softest below the horizon.
 */
const SOFT_LOOKUP = `if ( streetMirror < 0.5 ) streetRough = max( roughness, mix( 0.42, 0.078, smoothstep( - 0.13, 0.09, reflectVec.y ) ) );`;

/** The last lookup is kept: the city's light (canyonLight) comes after it, and lays one flat tone of the street over it. */
const CHUNK = THREE.ShaderChunk.envmap_physical_pars_fragment
  .replace('vec3 getIBLRadiance(', 'uniform float streetMirror;\n\tvec3 streetRaw = vec3( 0.0 );\n\n\tvec3 getIBLRadiance(')
  .replace(LOOKUP, `float streetRough = roughness;\n\t\t\t${SOFT_LOOKUP}\n\t\t\t${LOOKUP.replace('roughness )', 'streetRough )')}\n\t\t\tstreetRaw = envMapColor.rgb * envMapIntensity;`);

/**
 * What a smooth surface mirrors, put in place of that flat tone: `level`, the radiance the city's light gives the
 * reflection, says how bright the street is; the picture in it is worked out here.
 */
const STREET = `
#ifdef USE_ENVMAP
float streetHash( float n ) { return fract( sin( n * 12.9898 ) * 43758.5453 ); }
// How red the paint is: a blue sky mirrored in it makes violet, which no red car is seen to be.
float paintRed = 0.0;
vec3 streetPale( const in vec3 sky, const in float share ) {
  float blue = smoothstep( 1.1, 1.8, sky.b / max( sky.r, 1e-4 ) );
  return mix( sky, dot( sky, vec3( 0.2126, 0.7152, 0.0722 ) ) * vec3( 0.97, 1.0, 1.05 ), share * blue );
}
vec3 streetSeen( const in vec3 level, const in vec3 normal, const in vec3 viewDir, const in float rough ) {
  // (A matt surface shows no picture, and on Medium looks none up: interiorLight, mattReflection.)
  if ( rough > 0.5 ) return level;
  // (A probe's sky is the bare blue one, without the haze and cloud of the scene's map.)
  if ( streetMirror < 0.5 ) return streetPale( streetRaw, 0.8 * smoothstep( 0.0, 0.25, transformDirectionByInverseViewMatrix( reflect( - viewDir, normal ), viewMatrix ).y ) );
  // (Under a roof the light is a fraction of the sky's, and no sky is seen.)
  vec3 sky = streetPale( min( streetRaw, level * 10.0 ), 0.85 * paintRed );
  vec3 r = transformDirectionByInverseViewMatrix( reflect( - viewDir, normal ), viewMatrix );
  if ( r.y > 0.72 ) return sky;
  // (The band of sky over the roofs is the bright one: haze and cloud near the horizon.)
  sky *= 1.0 + 0.3 * ( 1.0 - smoothstep( 0.45, 0.72, r.y ) );
  float away = length( vViewPosition );
  vec3 at = cameraPosition - transformDirectionByInverseViewMatrix( viewDir, viewMatrix ) * away;
  // Where the ray meets the street's fronts: the nearer of the walls across x and z.
  vec2 d = r.xz + vec2( 1e-4 );
  vec2 t = ( ${STREET_REACH.toFixed(1)} * sign( d ) - ( fract( at.xz / 97.0 + 0.5 ) - 0.5 ) * 6.0 ) / d;
  bool ew = t.x < t.y;
  float reach = min( ew ? t.x : t.y, 60.0 );
  float along = ew ? at.z + d.y * reach : at.x + d.x * reach;
  float up = r.y * reach + 0.8;
  float cell = along / ${FRONT_WIDTH.toFixed(1)};
  float wall = ( ew ? 17.0 : 53.0 ) * ( ew ? sign( d.x ) : sign( d.y ) );
  float id = floor( cell ) + wall;
  float next = smoothstep( 0.6, 1.0, fract( cell ) );
  // Houses of 4 to 9 m with gaps between some of them: above the row there is sky, on a car's shoulders and lids.
  vec2 h = vec2( streetHash( id ), streetHash( id + 1.0 ) );
  h = mix( vec2( 1.2 ), 4.0 + 5.0 * h, step( 0.22, h ) );
  float soft = 0.35 + rough * 14.0 + away * 0.03;
  float open = smoothstep( - soft, soft, up - mix( h.x, h.y, next ) );
  // Out of town the city's light leaves the sky's as it was: then the fronts are a tree line in the sky's light.
  vec3 light = mix( streetRaw * 0.35, level, smoothstep( 0.02, 0.2, distance( level, streetRaw ) / ( length( streetRaw ) + 1e-4 ) ) );
  vec3 tint = mix( vec3( 1.1, 0.96, 0.84 ), vec3( 0.88, 0.96, 1.06 ), streetHash( id + 7.0 ) );
  vec3 front = light * tint * mix( 0.7 + 0.6 * streetHash( id + 3.0 ), 0.7 + 0.6 * streetHash( id + 4.0 ), next );
  #if NUM_DIR_LIGHTS > 0
  // The side of the street the sun is on is the bright one.
  vec3 sunAt = transformDirectionByInverseViewMatrix( directionalLights[ 0 ].direction, viewMatrix );
  front *= 0.6 + 1.2 * max( ew ? - sign( d.x ) * sunAt.x : - sign( d.y ) * sunAt.z, 0.0 );
  #endif
  // (Windows on what looks sideways, the doors and the glass; stretched over a bonnet or a roof they were blotches.)
  float sharp = ( 1.0 - smoothstep( 0.08, 0.3, rough ) ) * ( 1.0 - smoothstep( 0.12, 0.4, r.y ) ) * ( 1.0 - smoothstep( 12.0, 30.0, away ) );
  vec2 grid = vec2( along / 1.9, up / 3.1 );
  // (Round a corner of the body the whole street is squeezed into a hand's breadth: a comb, not windows.)
  vec2 crowd = fwidth( vec2( along, up ) ) / vec2( 1.9, 3.1 );
  sharp *= 1.0 - smoothstep( 0.05, 0.16, max( crowd.x, crowd.y ) );
  vec2 pane = abs( fract( grid ) - 0.5 );
  // (Soft at their edges: the finest steps of a flat tailgate's normals cut a crisp edge into stairs.)
  float panes = smoothstep( 0.35, 0.13, pane.x ) * smoothstep( 0.39, 0.17, pane.y ) * sharp;
  front *= 1.0 - 0.36 * panes;
  #if defined( GTA7_LAMPS )
  if ( GTA7_LAMPS.x > 0.0 ) {
    // After dark: some of the windows, and the lamps along the kerb, drawn over the car as it passes under them.
    front += GTA7_LAMPS.x * panes * step( 0.62, streetHash( floor( grid.x ) + 31.0 * floor( grid.y ) + wall ) ) * vec3( 0.55, 0.36, 0.18 );
    vec2 lamp = vec2( ( fract( along / ${LAMP_STEP.toFixed(1)} ) - 0.5 ) * ${LAMP_STEP.toFixed(1)}, up - 7.0 );
    float wide = 0.5 + rough * 6.0;
    vec3 glow = GTA7_LAMPS.x * exp( - dot( lamp, lamp ) / ( wide * wide ) ) * vec3( 5.0, 3.6, 2.2 );
    front += glow;
    sky += glow;
  }
  #endif
  // The road: a crisp edge at the horizon, and darker towards the car's own shade.
  vec3 road = light * mix( 0.5, 0.34, smoothstep( 0.0, 0.5, - r.y ) );
  return mix( mix( front, sky, open ), road, smoothstep( 0.022 + rough * 0.4, - 0.022 - rough * 0.4, r.y ) );
}
#undef RE_IndirectSpecular
#ifdef USE_CLEARCOAT
#define RE_IndirectSpecular( radiance, irradiance, coat, position, normal, viewDir, coatNormal, material, light ) RE_IndirectSpecular_Physical( radiance, irradiance, streetSeen( coat, coatNormal, viewDir, material.clearcoatRoughness ), position, normal, viewDir, coatNormal, material, light )
#else
#define RE_IndirectSpecular( radiance, irradiance, coat, position, normal, viewDir, coatNormal, material, light ) RE_IndirectSpecular_Physical( streetSeen( radiance, normal, viewDir, material.roughness ), irradiance, coat, position, normal, viewDir, coatNormal, material, light )
#endif
#endif`;

/**
 * Car paint: a satin metallic base under a glossy clearcoat that mirrors the sky and street, shared by the near bodies, the
 * far batches (so a car keeps its colour across the switch), and the bikes and boats: one shader program for all.
 */
export const PAINT = { roughness: 0.42, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03, vertexColors: true } as const;
/**
 * The lacquer mirrors two to four times what 4 % glass does face on (a screen shows a tenth of the sky's range, and the street was lost in
 * it); the colour under it has no gloss of its own, only its flakes, and is deeper at flat angles.
 */
export const COAT = `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= 1.0 - paintSeam;
// (A light colour drowns what the lacquer mirrors, which black shows at once.)
material.clearcoatF0 = vec3( 0.1 + 0.05 * smoothstep( 0.02, 0.2, max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ) ) );
// (A probe's sky is the bare blue one, without the haze the scene's map has: at that strength red paint went violet.)
#ifdef USE_ENVMAP
paintRed = smoothstep( 2.0, 6.0, diffuseColor.r / ( max( diffuseColor.g, diffuseColor.b ) + 0.004 ) );
if ( streetMirror < 0.5 ) material.clearcoatF0 = vec3( mix( 0.155, 0.09, paintRed ) );
#endif
material.specularColor *= 0.15;
material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
material.diffuseContribution *= mix( 0.45, 0.82, smoothstep( 0.0, 0.75, abs( dot( normal, normalize( vViewPosition ) ) ) ) );
#endif`;
/** The vertex tone of a body's shut lines, which are part of the paint: a dark gap close by, gone from 15 m on. */
export const SEAM_TONE = 0.03;
const SEAM = `#include <color_fragment>
float paintSeam = 0.0;
#if defined( USE_CLEARCOAT ) && defined( USE_COLOR )
if ( vColor.r < ${(SEAM_TONE * 2).toFixed(2)} ) {
  paintSeam = 1.0 - smoothstep( 7.0, 15.0, length( vViewPosition ) );
  diffuseColor.rgb *= mix( ${(1 / SEAM_TONE).toFixed(2)}, 0.25, paintSeam );
}
#endif`;
export const PAINT_PROGRAM = 'vehicle-paint';

/** The paint's shader patch (onBeforeCompile): the street it mirrors. */
export function paintPatch(this: THREE.Material, shader: THREE.WebGLProgramParametersWithUniforms): void {
  mirrorStreet(shader, this);
  shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', SEAM).replace('#include <lights_physical_fragment>', COAT);
}

/** Patches a lit material's shader (in its onBeforeCompile) so it mirrors a street; `m`: the material being compiled. */
export function mirrorStreet(shader: THREE.WebGLProgramParametersWithUniforms, m: THREE.Material): void {
  shader.uniforms.streetMirror = { value: (m as THREE.MeshStandardMaterial).envMap ? 0 : 1 };
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <envmap_physical_pars_fragment>', CHUNK)
    .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${STREET}`);
}
