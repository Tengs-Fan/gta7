// One material draws a tree at every distance: barked wood and sprays of leaves near and in the middle, and flat pictures of the whole tree
// (pictures.ts) far off. What a vertex is stands in aPart (build.ts). Between two distances a tree is both: the next model comes in over the last
// one, which goes only when it stands, so nothing pops and nothing is seen through.
import * as THREE from 'three';
import { OCCLUDER_GLSL, type OCCLUDER_AXIS } from '../occluderFade';
import { WIND_GLSL } from '../wind';
import type { OccluderUniforms, WindUniforms } from '../props';
import { AZIMUTHS, TILT, type TreePictures } from './pictures';

/** What every tree's material shares: where the eye is, and how far each model reaches. */
export const treeView = {
  uTreeEye: { value: new THREE.Vector3() },
};

export interface TreeLook {
  readonly name: string;
  readonly sprays: THREE.Texture;
  readonly bark: THREE.Texture;
  readonly barkNormal: THREE.Texture;
  readonly pictures: TreePictures;
  /** The light leaves let through, on their own colour. */
  readonly through: THREE.Color;
  /** The share of the sun that a far tree's own boughs let on to it, where it is turned from the sun, and how much more where it faces it. */
  readonly own: THREE.Vector2;
  /** The axis the camera looks through, how far off it the whole tree dissolves with it, and whether its leaves do. */
  readonly axis: (typeof OCCLUDER_AXIS)['tree'];
  readonly reach: number;
  readonly leavesDissolve: boolean;
  /** The height over which the wood sways with the wind (m; 0: it stands still). */
  readonly sway: number;
  readonly fadeNear: readonly [number, number];
}

/** How far towards the light a tree without shadows of its own asks for it (m, at scale 1). */
const ASK = 6;

const BAYER = /* glsl */ `
float treeBayer( vec2 frag ) {
  const float m[ 16 ] = float[ 16 ]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
  ivec2 p = ivec2( mod( floor( frag ), 4.0 ) );
  return ( m[ p.x + p.y * 4 ] + 0.5 ) / 16.0;
}`;

const VERTEX_PARS = /* glsl */ `
attribute float aPart;
attribute float aKind;
uniform vec3 uTreeEye;
uniform vec4 uTreeLod;
uniform vec3 uTreeBox[ 4 ];
uniform float uTreeRows;
// The part, how much of this model shows, and how far between two pictures the eye stands.
varying vec3 vTree;
varying vec4 vTreePic;
vec3 treeUp, treeRight;
vec3 treeShape( mat4 frame, vec3 p, vec3 toEye ) {
  float away = distance( uTreeEye, frame[ 3 ].xyz );
  float n = ( away - uTreeLod.x ) / ( uTreeLod.y - uTreeLod.x ), m = ( away - uTreeLod.z ) / ( uTreeLod.w - uTreeLod.z );
  #ifdef TREE_SHADOW
  // The middle distance casts the pictures' shadows.
  float shown = ( aPart < 1.5 ) == ( n < 0.5 ) ? 1.0 : 0.0;
  #else
  float shown = aPart < 1.5 ? 1.0 - smoothstep( 0.5, 1.0, n ) : aPart < 2.5 ? smoothstep( 0.0, 0.5, m ) : smoothstep( 0.0, 0.5, n ) * ( 1.0 - smoothstep( 0.5, 1.0, m ) );
  #endif
  vTree = vec3( aPart, shown, 0.0 );
  vTreePic = vec4( 0.0 );
  if ( shown <= 0.0 ) return vec3( 0.0 );
  if ( aPart < 1.5 || aPart > 2.5 ) return p;
  // A picture stands on the tree's own axis and turns to the eye.
  vec3 box = uTreeBox[ int( aKind + 0.5 ) ];
  float tall = 0.5 * ( box.z - box.y );
  vec3 middle = vec3( 0.0, 0.5 * ( box.y + box.z ), 0.0 );
  #ifdef TREE_SHADOW
  vec3 e = normalize( inverse( mat3( frame ) ) * toEye );
  #else
  vec3 e = normalize( inverse( mat3( frame ) ) * ( toEye - ( frame * vec4( middle, 1.0 ) ).xyz ) );
  #endif
  float a = atan( e.x, e.z );
  float tilt = clamp( asin( clamp( e.y, -1.0, 1.0 ) ), 0.0, 1.2 );
  float at = mod( a / 6.2831853 * ${AZIMUTHS.toFixed(1)} + ${AZIMUTHS.toFixed(1)}, ${AZIMUTHS.toFixed(1)} );
  float row = aKind * 2.0 + step( ${TILT.toFixed(3)} * ( 0.35 + 0.3 * fract( frame[ 3 ].x * 0.37 + frame[ 3 ].z * 0.71 ) ), tilt );
  vec2 q = p.xy * 0.5 + 0.5;
  vTreePic = vec4( ( floor( at ) + q.x ) / ${AZIMUTHS.toFixed(1)}, ( row + q.y ) / uTreeRows, ( mod( floor( at ) + 1.0, ${AZIMUTHS.toFixed(1)} ) + q.x ) / ${AZIMUTHS.toFixed(1)}, ( row + q.y ) / uTreeRows );
  vTree.z = fract( at );
  treeRight = vec3( cos( a ), 0.0, - sin( a ) );
  treeUp = vec3( - sin( a ) * sin( tilt ), cos( tilt ), - cos( a ) * sin( tilt ) );
  vec3 at3 = middle + treeRight * p.x * box.x + treeUp * p.y * ( tall * cos( tilt ) + box.x * sin( tilt ) );
  return at3;
}`;

const frameOf = /* glsl */ `
  mat4 treeFrame = modelMatrix;
  #ifdef USE_INSTANCING
  treeFrame = modelMatrix * instanceMatrix;
  #endif`;

/** Where a vertex of a tree is, for the pass that lights it and the one before it: the same words in both, or their depths would differ. */
const BODY_PARS = /* glsl */ `${VERTEX_PARS}
${WIND_GLSL}
uniform vec3 uOccCam;
uniform vec3 uOccSubject;
uniform vec4 uOccFade;
uniform vec2 uOccSpan;
uniform vec3 uTreeHabit;
varying vec3 vTreeRight;
varying vec3 vTreeWorld;
varying float vTreeKeep;
vec3 treeAt;
${OCCLUDER_GLSL}`;
const BODY = /* glsl */ `vec3 transformed = treeAt;
{${frameOf}
  vec3 world = ( treeFrame * vec4( transformed, 1.0 ) ).xyz;
  bool wood = aPart < 0.5 || abs( aPart - 3.0 ) < 0.5;
  float reach = uTreeHabit.z > 0.0 ? clamp( transformed.y / uTreeHabit.z, 0.0, 1.0 ) : wood ? 0.0 : 1.0;
  if ( abs( aPart - 2.0 ) > 0.5 ) transformed += inverse( mat3( treeFrame ) ) * windOffset( world, world.y - treeFrame[ 3 ].y, reach );
  vTreeWorld = world;
  vTreeKeep = 1.0;
  if ( wood || uTreeHabit.y > 0.5 ) {
    vec3 a = ( treeFrame * vec4( 0.0, uOccSpan.x, 0.0, 1.0 ) ).xyz, b = ( treeFrame * vec4( 0.0, uOccSpan.y, 0.0, 1.0 ) ).xyz;
    vTreeKeep = min( smoothstep( uOccFade.x, uOccFade.y, max( occSegSeg( uOccCam, uOccSubject, a, b ) - uTreeHabit.x, 0.0 ) ), smoothstep( uOccFade.z, uOccFade.w, occPointSeg( uOccCam, a, b ) ) );
  }
}`;
const KEEP_PARS = /* glsl */ `varying vec3 vTree;
varying vec4 vTreePic;
varying vec3 vTreeWorld;
varying float vTreeKeep;
uniform sampler2D uTreePic;
${BAYER}
bool treeWood, treePic;`;
/** What the camera looks through, or stands in. */
const keep = (look: TreeLook): string => /* glsl */ `treePic = abs( vTree.x - 2.0 ) < 0.5;
treeWood = vTree.x < 0.5 || abs( vTree.x - 3.0 ) < 0.5;
{
  float b = treeBayer( gl_FragCoord.xy );
  #ifdef ALPHA_TO_COVERAGE
  if ( b >= vTreeKeep ) discard;
  #else
  if ( b >= min( vTree.y, vTreeKeep ) ) discard;
  #endif
  float d = distance( vTreeWorld, cameraPosition );
  if ( ! treeWood && d < ${look.fadeNear[1].toFixed(2)} && b >= smoothstep( ${look.fadeNear[0].toFixed(2)}, ${look.fadeNear[1].toFixed(2)}, d ) ) discard;
}`;
const EDGE_ON = /* glsl */ `  // A card seen along its own plane is a smear of needles on a sheet of paper.
  vec3 plane = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
  diffuseColor.a *= smoothstep( 0.06, 0.3, abs( dot( plane, normalize( vViewPosition ) ) ) );`;
const COVERAGE = /* glsl */ `#ifdef ALPHA_TO_COVERAGE
// Near, an edge a pixel wide; far, as much of the pixel as leaves cover.
if ( ! treeWood ) diffuseColor.a = treePic ? min( 1.0, diffuseColor.a * 1.35 ) : saturate( ( diffuseColor.a - alphaTest ) / max( fwidth( diffuseColor.a ), 0.0001 ) + 0.5 );
diffuseColor.a *= vTree.y;
if ( diffuseColor.a < 0.05 ) discard;
#else
if ( diffuseColor.a < alphaTest ) discard;
#endif`;

/** How far a level's pictures and models reach: the near model's band of change, and the middle one's. */
export type TreeReach = THREE.Vector4;

const shared = (look: TreeLook, reach: { value: TreeReach }, wind: WindUniforms, occ: OccluderUniforms) => ({
  ...treeView, ...wind, ...occ, uTreeLod: reach, uTreeBox: { value: look.pictures.boxes }, uTreeRows: { value: look.pictures.rows }, uTreePic: look.pictures.albedo,
  uOccSpan: { value: new THREE.Vector2(look.axis.from, look.axis.to) }, uTreeHabit: { value: new THREE.Vector3(look.reach, look.leavesDissolve ? 1 : 0, look.sway) },
});

export function treeMaterial(look: TreeLook, reach: { value: TreeReach }, wind: WindUniforms, occ: OccluderUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, map: look.sprays, normalMap: look.barkNormal, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.92, side: THREE.DoubleSide, alphaTest: 0.5,
    // Under multisampling a leaf's edge covers the samples it covers. The picture's own alpha stays as it was: what follows reads it.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  mat.name = look.name;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared(look, reach, wind, occ), {
      uTreeBark: { value: look.bark }, uTreePicNormal: look.pictures.normal, uTreeThrough: { value: look.through }, uTreeOwn: { value: look.own },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
${BODY_PARS}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
#if defined( USE_COLOR ) && defined( USE_INSTANCING_COLOR )
// The leaves' tint is not the wood's.
if ( aPart < 0.5 || abs( aPart - 3.0 ) < 0.5 ) vColor.rgb = color;
#endif`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
{${frameOf}
  treeUp = normal;
  treeRight = vec3( 1.0, 0.0, 0.0 );
  treeAt = treeShape( treeFrame, position, cameraPosition );
  if ( abs( aPart - 2.0 ) < 0.5 ) objectNormal = treeUp;
  vTreeRight = normalize( mat3( viewMatrix ) * mat3( treeFrame ) * treeRight );
}`)
      .replace('#include <begin_vertex>', `${BODY}`);
    // A far tree's shadow is its picture as the light sees it, upright through its middle: the tree asks for its light from before that, or
    // half of it would lie in its own shadow with a straight edge.
    shader.vertexShader = shader.vertexShader.replace('#include <shadowmap_vertex>', `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
vec3 treeAsk = vec3( 0.0 );
if ( aPart > 1.5 ) treeAsk = ${ASK.toFixed(1)} * length( instanceMatrix[ 1 ].xyz ) * normalize( - vec3( directionalShadowMatrix[ 0 ][ 0 ][ 2 ], directionalShadowMatrix[ 0 ][ 1 ][ 2 ], directionalShadowMatrix[ 0 ][ 2 ][ 2 ] ) );
worldPosition.xyz += treeAsk;
#endif
#include <shadowmap_vertex>
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
worldPosition.xyz -= treeAsk;
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
${KEEP_PARS}
varying vec3 vTreeRight;
uniform sampler2D uTreeBark;
uniform sampler2D uTreePicNormal;
uniform vec3 uTreeThrough;
uniform vec2 uTreeOwn;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
${keep(look)}`)
      .replace('#include <map_fragment>', `
if ( treeWood ) diffuseColor.rgb *= texture2D( uTreeBark, vMapUv ).rgb;
else if ( treePic ) {
  // Weighted by its alpha, and stored as its root.
  vec4 pic = mix( texture2D( uTreePic, vTreePic.xy ), texture2D( uTreePic, vTreePic.zw ), vTree.z );
  pic.rgb /= max( pic.a, 0.02 );
  diffuseColor *= vec4( pic.rgb * pic.rgb, pic.a );
} else {
  diffuseColor *= texture2D( map, vMapUv );
${EDGE_ON}
}`)
      .replace('#include <alphatest_fragment>', `
${COVERAGE}`)
      // Both faces of a leaf have the crown's light: a card turned from the sun is not a black one.
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
normal = normalize( vNormal );
if ( treePic ) {
  vec4 pn = texture2D( uTreePicNormal, vTree.z < 0.5 ? vTreePic.xy : vTreePic.zw );
  vec3 n = pn.xyz / max( pn.a, 0.02 ) * 2.0 - 1.0;
  normal = normalize( vTreeRight * n.x + normal * n.y + cross( vTreeRight, normal ) * n.z );
}
nonPerturbedNormal = normal;`)
      .replace('#include <normal_fragment_maps>', `
#ifdef USE_NORMALMAP_TANGENTSPACE
if ( treeWood ) normal = normalize( tbn * ( ( texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0 ) * vec3( normalScale, 1.0 ) ) );
#endif`)
      // Leaves have little gloss, seen at a slant least of all; what shines on their far side comes through them.
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
if ( ! treeWood ) { material.specularF90 = 0.15; material.specularColorBlended *= 0.6; }`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
#undef RE_Direct
// What a crown's own boughs keep off it, where no shadow of theirs is drawn.
#define TREE_OWN ( uTreeOwn.x + uTreeOwn.y * saturate( dot( geometryNormal, light.direction ) ) )
#define RE_Direct( lit, position, normal, viewDir, clearcoatNormal, material, reflected ) { IncidentLight light = lit; if ( vTree.x > 1.5 ) light.color *= TREE_OWN; RE_Direct_Physical( light, position, normal, viewDir, clearcoatNormal, material, reflected ); if ( ! treeWood ) reflected.directDiffuse += light.color * BRDF_Lambert( material.diffuseColor ) * uTreeThrough * ( 0.45 * saturate( 0.45 - dot( normal, light.direction ) ) + 0.8 * pow( saturate( - dot( viewDir, light.direction ) ), 3.0 ) ); }`);
  };
  mat.customProgramCacheKey = () => 'gta7-tree';
  return mat;
}

/**
 * The leaves' depth, before anything else is drawn: a pixel of a wood has five of them and more over one another, and each was lit in full to be
 * painted over by the next. After this pass only the foremost is lit, and nothing behind a crown is.
 */
export function treeFirstMaterial(look: TreeLook, reach: { value: TreeReach }, wind: WindUniforms, occ: OccluderUniforms): THREE.MeshBasicMaterial {
  // (A hair behind where the lit pass draws the same leaf.)
  const mat = new THREE.MeshBasicMaterial({ map: look.sprays, alphaTest: 0.5, side: THREE.DoubleSide, colorWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 2 });
  mat.name = `${look.name}-first`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared(look, reach, wind, occ));
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vViewPosition;\n${BODY_PARS}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvViewPosition = - mvPosition.xyz;')
      .replace('#include <begin_vertex>', `{${frameOf}
  treeAt = treeShape( treeFrame, position, cameraPosition );
}
${BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vViewPosition;\n${KEEP_PARS}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${keep(look)}`)
      .replace('#include <map_fragment>', `
if ( treePic ) diffuseColor.a = mix( texture2D( uTreePic, vTreePic.xy ), texture2D( uTreePic, vTreePic.zw ), vTree.z ).a;
else if ( ! treeWood ) {
  diffuseColor.a = texture2D( map, vMapUv ).a;
${EDGE_ON}
}`)
      .replace('#include <alphatest_fragment>', `${COVERAGE}
gl_FragColor = vec4( 0.0, 0.0, 0.0, diffuseColor.a );
return;`);
  };
  mat.customProgramCacheKey = () => 'gta7-tree-first';
  return mat;
}

/** The trees' shadows: the near ones' own leaves, the others' pictures as the light sees them. */
export function treeDepthMaterial(look: TreeLook, reach: { value: TreeReach }): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ map: look.sprays, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, treeView, { uTreeLod: reach, uTreeBox: { value: look.pictures.boxes }, uTreeRows: { value: look.pictures.rows }, uTreePic: look.pictures.albedo });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n#define TREE_SHADOW\n${VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `vec3 transformed;
{${frameOf}
  transformed = treeShape( treeFrame, position, vec3( viewMatrix[ 0 ][ 2 ], viewMatrix[ 1 ][ 2 ], viewMatrix[ 2 ][ 2 ] ) );
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTree;\nvarying vec4 vTreePic;\nuniform sampler2D uTreePic;')
      .replace('#include <map_fragment>', `
if ( abs( vTree.x - 2.0 ) < 0.5 ) diffuseColor.a = texture2D( uTreePic, vTree.z < 0.5 ? vTreePic.xy : vTreePic.zw ).a;
else if ( vTree.x > 0.5 && vTree.x < 1.5 ) diffuseColor.a = texture2D( map, vMapUv ).a;`);
  };
  mat.customProgramCacheKey = () => 'gta7-tree-depth';
  return mat;
}
