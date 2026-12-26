// Street furniture and landmarks as instanced meshes, with night lighting,
// live traffic signal bulbs and breakable props.

import * as THREE from 'three';
import { PropBatch } from './passRange';
import { TideglassTrees } from './country/tideglassLight';
import { mooredCruiser } from './boatBodies';
import { paletteMaterial } from './shapeKit';
import { busStops } from '../world/busStops';
import { BusStopSigns } from './busStops';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smoothstep, type V3 } from '../core/math';
import { Rng } from '../core/rng';
import { isTrunk, type StaticCollider } from '../world/colliders';
import { SEABED_Y } from '../world/constants';
import { isTurned } from '../world/containers';
import { attractionOf } from '../world/attractions';
import { landmarkTowers } from './city/landmarks';
import { LAMP_Y } from './city/lighthouse';
import { streetModel } from './city/streetModel';
import { BeachLitter } from './city/beachLitter';
import { buildFountain, fountainKind } from './fountain';
import { GrassBlades } from './city/grassBlades';
import type { PlanterSpot } from './city/shared';
import { countyBrush, type Brush } from '../world/country/brush';
import { FENCE_GATE, FENCE_NOTICE } from '../world/dockFence';
import { inPlanRect, worldBounds, worldX, worldZ } from '../world/frame';
import { hashInts, rectContains, type Prop, type PropKind, type Rect } from '../world/layout';
import { PARK_LAMP } from '../world/parkLamps';
import { wallLamps } from '../world/wallLamps';
import { FERRIS_HUB, FERRIS_LEG_X, FERRIS_LEG_Z, type StaticWorld } from '../world/staticWorld';
import { riseAt } from '../world/terrain';
import { adsTexture, adUv, barkTextures, groundTexture, radialTexture, signalAtlas, signalGlowTexture, SIGNAL_TILE_RECTS } from './textures';
import { DARK_SIGNAL, hasOpposite, LIT, LIT_COLORS, quadLit, showKey, showScratch, signalQuads, signalShow, signalStyle, walkAxes, type QuadRole, type SignalShow } from './signalHeads';
import { spatialKey, STATIC_CHUNK_SIZE, StaticVisibility } from './spatial';
import { OCCLUDER_AXIS, OCCLUDER_FADE_EDGES, OCCLUDER_GLSL, OCCLUDER_LENS_FAR, OCCLUDER_SEGMENTS, PINE_REACH, occluderAxisPoints, occluderOpacityPath, type OccluderKind } from './occluderFade';
import { assets } from './assets';
import { farVertices, MAPLE_TRUNK, type BroadleafKind, broadleafClusters, broadleafGeometry, broadleafSamples, broadleafTexture, PALM_BEND, CARD_VERTICES, LOBE_GLSL, PALM_CROWN, scaledLeaves, PALM_TOP, cypressTrunkGeometry, LEAF_CARDS_FAR, PALM_BARK_ID, PALM_FROND_ID, palmBarkTrunkGeometry, palmCrownGeometry, palmFrondsGeometry, palmTrunkGeometry, treeTrunkFarGeometry, treeTrunkGeometry, wholeCrown } from './foliage';
import {
  benchGeometry, binGeometry, bollardGeometry, drumGeometry, fenceFarGeometry, fenceGeometry, hydrantGeometry, jackGeometry, lampHeadGeometry, lampHousingGeometry, lampLensGeometry, lampShadowGeometry,
  lampPoleGeometry, lampTubeGeometry, lifeguardGeometry, loungerGeometry, mailboxGeometry, planterGeometry, posterGeometry, railGeometry, shelvingGeometry, shrubGeometry,
  signalFarGeometry, signalGeometry, signalLayout, surfboardGeometry, toolChestGeometry, toolWallGeometry, towelGeometry, tyreRackGeometry, tyreStackGeometry, umbrellaGeometry,
  volleyballGeometry, wheelieBinGeometry, workbenchGeometry,
} from './furniture';
import { dressingItems, type DressingItem, type DressingKind } from './dressing';
import { WIND_GLSL, windAmplitude } from './wind';
import { SHADOW_LAYER } from './vehicleBatches';
import { containerGeometry, containerMaterial, containerPaint } from './city/container';
import { boxMatrix, dockLight } from './city/dockLight';
import { ferrisLegsGeometry, ferrisWheelGeometry, gondolaGeometry } from './setPieceModels';
import { CORN_H, cornGeometry, cornTexture, headstoneGeometry, headstoneLetters, HEADSTONE_NAMES, HEADSTONE_SHAPES, lettered, pumpkinGeometry } from './attractionModels';
import { weathered } from './city/masonry';
import { EPITAPHS } from '../sim/epitaphs';
import { speakerGeometry } from './country/driveIn';
import { applesGeometry, baleTexture, COW_NECK, cowGeometry, cowTexture, farmFenceGeometry, propaneGeometry, scarecrowGeometry } from './country/farmModels';
import { roadsideAtlas, roadsideGeometry } from './country/roadside';
import { PINE_H, CONIFER_ID, coniferGeometry, patchPine, PINE_BARK_ID, pineDepthMaterial, pineGeometry } from './country/pineModels';
import { stopSignGeometry } from './country/stopSign';
import { shelterGeometry, shelterGlassGeometry, wirePoleGeometry } from './streetcarModels';
import { pumpGeometry } from './country/town';
import { chainFrameGeometry, chainFrameMaterial, chainWireGeometry, chainWireMaterial, noticeGeometry, noticeMaterial } from './city/chainLink';

/** A billboard on posts is a closed case, thicker (m) than its posts. */
const BOARD_THICK = 0.72;

interface InstanceRef {
  mesh: THREE.InstancedMesh;
  index: number;
  base: THREE.Matrix4;
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of prepared) {
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.getAttribute('position').count) * 2), 2));
  }
  const m = mergeGeometries(prepared, false);
  if (!m) throw new Error('mergeGeometries failed');
  return m;
}

function box(w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function cyl(rt: number, rb: number, h: number, seg: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  g.translate(x, y + h / 2, z);
  return g;
}

/** Foliage dissolves within this distance (m) of the camera, completely nearer than FADE_NEAR. */
export const FOLIAGE_FADE_FAR = 2.5;
/**
 * The distance level's two edges (m, in plan, as the camera sees it at its base field of view): a tree or lamp batch
 * draws its far model once every instance is past LOD_FAR and its near one again once one is inside LOD_NEAR
 * (PropsView.pickLods). Between them it keeps what it draws: a camera turning or shaking at 60 m would otherwise flip a
 * whole cell of a hundred trees every frame.
 */
export const LOD_NEAR = 55;
/**
 * What the leaves of trees and shrubs draw below High (Medium, Low, software): 'far', the first cards of the crown at
 * any distance (the street trees' sprays are large, so half of them still make an airy crown), or 'near', all of them.
 */
export const CROWNS_BELOW_HIGH: 'near' | 'far' = 'far';
export const LOD_FAR = 65;
/** Past this (m) a batch of the county's brush or maples draws its least model: a thicket is a few pixels high there, and there are thousands. (Below High from LOD_FAR on, the brush from BRUSH_NEAR_BELOW on, and past this its dark inside alone, `brushBelow`: on the integrated GPU its leaves cost 1 to 3 ms a frame.) */
const LOD_LEAST = 130;
const BRUSH_NEAR_BELOW = 20;
/** Past this (m) a cell of the county's brush is not drawn: a line three pixels high, in the haze. */
const BRUSH_GONE = 600;
/** Past this (m) a batch of towels or loungers is not drawn: there one is two pixels long and one high. */
export const DRESSING_GONE = 320;

/** A street planter's shrub (PropsView.planterInstances): its length along the planter's front, its depth, its height, in metres. */
const PLANTER_SHRUB = { along: 1.1, deep: 0.5, high: 0.5 } as const;
/**
 * A planter's shrub is drawn within this distance (m, in plan) of the camera, where it is half a metre tall and so about
 * 5 pixels. They ride in other shrubs' batches, which are culled by the cell, and drew 300,000 triangles in a downtown
 * view with every one of them in it.
 */
export const PLANTER_REACH = 80;
/** The camera's move (m) after which the shrubs within reach are picked again. */
const PLANTER_STEP = 4;

/** A view of `g` (its own attributes, shared) that draws only its first `vertices`, with g's bounds. */
function firstOf(g: THREE.BufferGeometry, vertices: number, from = 0): THREE.BufferGeometry {
  const f = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) f.setAttribute(name, a);
  f.setDrawRange(from, vertices);
  f.name = `${g.name}-far`;
  f.userData = { ...g.userData };
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (!g.boundingBox) g.computeBoundingBox();
  f.boundingSphere = g.boundingSphere!.clone();
  f.boundingBox = g.boundingBox!.clone();
  return f;
}

const partOf = (g: THREE.BufferGeometry, [from, vertices]: [number, number]): THREE.BufferGeometry => firstOf(g, vertices, from);

/** `far` with `near`'s bounds, so the batch's frustum bounds hold for either. */
function boundedAs(far: THREE.BufferGeometry, near: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!near.boundingSphere) near.computeBoundingSphere();
  if (!near.boundingBox) near.computeBoundingBox();
  far.boundingSphere = near.boundingSphere!.clone();
  far.boundingBox = near.boundingBox!.clone();
  return far;
}
const FADE_NEAR = 1.2;

/** Share of foliage fragments at `d` m from the camera that the dissolve keeps (see fadeNearCamera). */
export function foliageKept(d: number): number {
  return smoothstep(FADE_NEAR, FOLIAGE_FADE_FAR, d);
}

/** Which leaves a prop bears, if a tree's or a bush's. */
const leavesOf = (q: Prop): BroadleafKind | null => (q.kind === 'tree' ? (q.maple ? 'maple' : 'tree') : q.kind === 'bush' ? 'bush' : null);

/** Shared envelopes for the actual smooth, irregular canopy geometry. */
function foliageParts(q: Prop) {
  const kind = leavesOf(q);
  return kind ? broadleafClusters(kind) : [];
}

/** PropsView.standard's placement of a point given in a prop's frame: turned by rot about Y, scaled, at the prop. */
export function placed(q: Prop, x: number, y: number, z: number): [number, number, number] {
  const cos = Math.cos(q.rot);
  const sin = Math.sin(q.rot);
  return [q.x + (x * cos + z * sin) * q.scale, q.y + y * q.scale, q.z + (z * cos - x * sin) * q.scale];
}

/** How far a bush is let down (at scale 1) until its lowest leaves lie on the ground. */
const BUSH_DROP = 0.2;

/** What a tree's or bush's foliage is let down by where it is drawn. */
export const letDown = (q: Prop): number => (q.kind === 'bush' ? BUSH_DROP : 0);

/** Spheres round the foliage of a tree or bush (none for other props), in world space: every leaf lies inside one. */
export function foliageSpheres(q: Prop): Array<{ x: number; y: number; z: number; r: number }> {
  return foliageParts(q).map(({ scale, at }) => {
    const [x, y, z] = placed(q, at[0], at[1] - letDown(q), at[2]);
    return { x, y, z, r: Math.max(...scale) * q.scale };
  });
}

/** Actual foliage corners and densely sampled faces, placed in world space for camera clearance. */
export function foliagePoints(q: Prop): number[] {
  const kind = leavesOf(q);
  if (!kind) return [];
  const points = broadleafSamples(kind);
  const out: number[] = [];
  for (let k = 0; k < points.length; k += 3) out.push(...placed(q, points[k]!, points[k + 1]! - letDown(q), points[k + 2]!));
  return out;
}

/**
 * Makes an instanced foliage material dissolve close to the camera: fragments within
 * FOLIAGE_FADE_FAR of it are thinned out by a 4x4 Bayer dither (all of them nearer than 1.2 m),
 * so a canopy the camera pushes into turns see-through instead of filling the screen. Opaque, so no
 * sorting and no extra draws; shadows come from the default depth material and are unaffected.
 */
export function fadeNearCamera(mat: THREE.Material, wind?: WindPatch, sidesAlike = false): void {
  mat.userData.contactShadow = false; // The normal override cannot reproduce the near-camera dissolve.
  mat.onBeforeCompile = (shader) => {
    if (wind) windVertex(shader, wind);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFadeWorld;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vec4 fadeWorld = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
fadeWorld = batchingMatrix * fadeWorld;
#endif
#ifdef USE_INSTANCING
fadeWorld = instanceMatrix * fadeWorld;
#endif
vFadeWorld = ( modelMatrix * fadeWorld ).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vFadeWorld;
uniform float uFoliageCoverage;
float fadeBayer4( vec2 frag ) {
  const float m[ 16 ] = float[ 16 ]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
  ivec2 p = ivec2( mod( floor( frag ), 4.0 ) );
  return ( m[ p.x + p.y * 4 ] + 0.5 ) / 16.0;
}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
{
  float fadeD = distance( vFadeWorld, cameraPosition );
  if ( fadeD < ${FOLIAGE_FADE_FAR.toFixed(2)} && fadeBayer4( gl_FragCoord.xy ) >= smoothstep( ${FADE_NEAR.toFixed(2)}, ${FOLIAGE_FADE_FAR.toFixed(2)}, fadeD ) ) discard;
}`,
      )
      .replace('#include <alphatest_fragment>', `${FOLIAGE_COVERAGE}\n#include <alphatest_fragment>`);
    if (sidesAlike) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );\nnonPerturbedNormal = normal;');
    shader.uniforms.uFoliageCoverage = foliageCoverage;
  };
}

/** The coverage boost per mip level (FOLIAGE_COVERAGE): a quarter on High, none on the lower tiers (PropsView.setDetail). */
const foliageCoverage = { value: 0.25 };

/**
 * Keeps alpha-tested leaves as full far away as near: a mip level averages a spray's leaves with the gaps between them,
 * so past a few levels most of its alpha falls under the test and a crown 40 m off thinned to a see-through scatter of
 * specks. Alpha is raised by a quarter for every level the texture is sampled down.
 */
export const FOLIAGE_COVERAGE = /* glsl */ `
#if defined( USE_MAP ) && defined( USE_ALPHATEST )
{
  vec2 coverageTexel = vMapUv * vec2( textureSize( map, 0 ) );
  vec2 coverageX = dFdx( coverageTexel ), coverageY = dFdy( coverageTexel );
  float coverageLod = max( 0.0, 0.5 * log2( max( dot( coverageX, coverageX ), dot( coverageY, coverageY ) ) ) );
  diffuseColor.a *= 1.0 + uFoliageCoverage * coverageLod;
}
#endif`;

/** The wind every foliage material shares (wind.ts), and where one material's foliage hangs from. */
export interface WindUniforms {
  uWindTime: { value: number };
  uWindAmp: { value: number };
  uWindDir: { value: THREE.Vector2 };
}

export interface WindPatch {
  shared: WindUniforms;
  /** Local point the foliage grows from and the reach (m) over which its sway builds up (w 0: none, full sway). */
  pivot: THREE.Vector4;
}

/**
 * Sways foliage vertices (leaf cards, palm fronds) by wind.ts's windOffset, in world space, before anything else reads
 * `transformed`. Uniforms only, so the weather and the time change no program. Shadows keep the unswayed shape.
 */
function windVertex(shader: THREE.WebGLProgramParametersWithUniforms, wind: WindPatch): void {
  Object.assign(shader.uniforms, wind.shared, { uWindPivot: { value: wind.pivot } });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
uniform vec4 uWindPivot;
${WIND_GLSL}`)
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
{
  mat4 windFrame = modelMatrix;
  #ifdef USE_INSTANCING
  windFrame = modelMatrix * instanceMatrix;
  #endif
  vec3 windWorld = ( windFrame * vec4( transformed, 1.0 ) ).xyz;
  float windReach = uWindPivot.w > 0.0 ? clamp( distance( transformed, uWindPivot.xyz ) / uWindPivot.w, 0.0, 1.0 ) : 1.0;
  transformed += inverse( mat3( windFrame ) ) * windOffset( windWorld, windWorld.y - windFrame[ 3 ].y, windReach );
}`,
    );
}

/** The camera and the subject it frames, and the fade edges (OCCLUDER_FADE_EDGES; all negative: no dissolve). */
interface OccluderUniforms {
  uOccCam: { value: THREE.Vector3 };
  uOccSubject: { value: THREE.Vector3 };
  uOccFade: { value: THREE.Vector4 };
}

const OCCLUDER_OFF = [-2, -1, -2, -1] as const;

/**
 * Makes an instanced pole or trunk material dissolve where it stands between the camera and what it frames, or right
 * at the lens (occluderFade.ts): each instance's axis, `axis` in its own frame, is tested once per vertex against the
 * shared camera and subject uniforms, and its fragments are thinned out by a 4x4 Bayer dither, as fadeNearCamera does
 * for foliage. Opaque, so no sorting; uniforms only, so switching it on and off compiles nothing. Shadows come from
 * the default depth material and are unaffected; PropsView keeps a dissolving batch out of the contact-shadow pass.
 */
function dissolveOccluder(mat: THREE.Material, axis: { readonly from: number; readonly to: number }, shared: OccluderUniforms, bend = 0, reach = 0): void {
  const span = { value: new THREE.Vector2(axis.from, axis.to) };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uOccSpan: span, uOccBend: { value: bend }, uOccReach: { value: reach } });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uOccCam;
uniform vec3 uOccSubject;
uniform vec4 uOccFade;
uniform vec2 uOccSpan;
uniform float uOccBend;
uniform float uOccReach;
varying float vOccKeep;
${OCCLUDER_GLSL}`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{
  mat4 occFrame = modelMatrix;
  #ifdef USE_INSTANCING
  occFrame = modelMatrix * instanceMatrix;
  #endif
  // The axis in its own frame: straight up, or leaning uOccBend * y^2 along +x (a curved palm), in segments.
  int occN = uOccBend == 0.0 ? 1 : ${OCCLUDER_SEGMENTS};
  vec3 occA = ( occFrame * vec4( uOccBend * uOccSpan.x * uOccSpan.x, uOccSpan.x, 0.0, 1.0 ) ).xyz;
  float occLine = 1e9;
  float occLens = 1e9;
  for ( int occI = 1; occI <= ${OCCLUDER_SEGMENTS}; occI ++ ) {
    if ( occI > occN ) break;
    float occY = mix( uOccSpan.x, uOccSpan.y, float( occI ) / float( occN ) );
    vec3 occB = ( occFrame * vec4( uOccBend * occY * occY, occY, 0.0, 1.0 ) ).xyz;
    occLine = min( occLine, occSegSeg( uOccCam, uOccSubject, occA, occB ) );
    occLens = min( occLens, occPointSeg( uOccCam, occA, occB ) );
    occA = occB;
  }
  vOccKeep = min( smoothstep( uOccFade.x, uOccFade.y, max( occLine - uOccReach, 0.0 ) ), smoothstep( uOccFade.z, uOccFade.w, occLens ) );
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vOccKeep;
float occBayer4( vec2 frag ) {
  const float m[ 16 ] = float[ 16 ]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
  ivec2 p = ivec2( mod( floor( frag ), 4.0 ) );
  return ( m[ p.x + p.y * 4 ] + 0.5 ) / 16.0;
}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if ( vOccKeep < 1.0 && occBayer4( gl_FragCoord.xy ) >= vOccKeep ) discard;`,
      );
  };
  mat.customProgramCacheKey = () => 'gta7-occluder';
}

/**
 * Collapses the spare parts of a model (aSpare 1 on their vertices, furniture.ts ModelBuilder.spare) on the instances
 * that have no use for them (aSpareOff 1) to a point at the instance's foot, so they are not drawn. Patched after the
 * material's own patch, and keyed by `key`, as the program is no longer the other dissolving materials'.
 */
function collapseSpares(mat: THREE.Material, key: string): void {
  const patched = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    patched(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSpare;\nattribute float aSpareOff;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif ( aSpare * aSpareOff > 0.5 ) transformed = vec3( 0.0 );');
  };
  mat.customProgramCacheKey = () => key;
}

/**
 * Hot-dip zinc on a signal's steel, by its place on the pole (collapseSpares, patched after it, keys the program): the spangle's crystals
 * close by, rain streaks down the shaft and road dirt at its foot. The black housings and the yellow tape are left alone.
 */
function zinc(mat: THREE.Material): void {
  const patched = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    patched(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vZinc;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvZinc = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vZinc;
float gZinc = 0.0;
float zHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float zNoise( vec2 p ) {
  vec2 i = floor( p ); vec2 f = p - i; f *= f * ( 3.0 - 2.0 * f );
  return mix( mix( zHash( i ), zHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( zHash( i + vec2( 0.0, 1.0 ) ), zHash( i + 1.0 ), f.x ), f.y );
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float hi = max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) );
  float steel = smoothstep( 0.05, 0.1, hi ) * ( 1.0 - smoothstep( 0.08, 0.2, ( hi - diffuseColor.b ) / max( hi, 0.001 ) ) );
  vec2 q = vec2( vZinc.x * 1.3 + vZinc.z, vZinc.y );
  vec2 w = fwidth( q );
  float crystal = ( zHash( floor( q * 34.0 + 2.0 * zNoise( q * 21.0 ) ) ) - 0.5 ) * ( 1.0 - smoothstep( 0.008, 0.024, max( w.x, w.y ) ) );
  float streak = zNoise( vec2( q.x * 46.0, q.y * 0.9 ) );
  float cloud = zNoise( q * vec2( 5.0, 1.7 ) );
  float foot = exp( - max( vZinc.y, 0.0 ) * 2.6 );
  vec3 c = diffuseColor.rgb * ( 0.78 + 0.22 * crystal + 0.24 * streak + 0.22 * cloud );
  c = mix( c, vec3( 0.07, 0.06, 0.05 ), foot * ( 0.35 + 0.4 * cloud ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, c, steel );
  gZinc = steel * ( 0.25 * crystal + 0.18 * cloud );
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor + gZinc, 0.3, 1.0 );');
  };
}

/**
 * Draws the signals' lit parts (signalHeads.ts) from one instanced unit quad. Each instance carries its signal's own
 * matrix, so the quads stand, fall and dissolve with their pole (dissolveOccluder, patched first); in that frame, its
 * place and turn (aQuad) and size (aSize); and what it shows (aLit: an atlas tile and a palette entry), so a light that
 * changes rewrites two floats. The atlas's red is the LEDs lit in the palette colour, its green the faint grid of all.
 */
function litQuads(mat: THREE.MeshBasicMaterial, colors: readonly THREE.Color[], dots: { value: number }): void {
  const occluder = mat.onBeforeCompile;
  const tiles = SIGNAL_TILE_RECTS.map((r) => new THREE.Vector4(...r));
  mat.onBeforeCompile = (shader, renderer) => {
    occluder(shader, renderer);
    Object.assign(shader.uniforms, { uLitTiles: { value: tiles }, uLitColors: { value: colors }, uLitDots: dots });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aQuad;
attribute vec2 aSize;
attribute vec2 aLit;
uniform vec4 uLitTiles[ ${tiles.length} ];
uniform vec3 uLitColors[ ${colors.length} ];
varying vec3 vLit;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
{
  vec4 tile = uLitTiles[ int( aLit.x + 0.5 ) ];
  vMapUv = tile.xy + uv * tile.zw;
  vLit = uLitColors[ int( aLit.y + 0.5 ) ];
}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  // The unit quad sized, turned about y (0 faces +z) and set in its place in the signal's frame.
  vec2 q = position.xy * aSize;
  transformed = vec3( q.x * cos( aQuad.w ), q.y, - q.x * sin( aQuad.w ) ) + aQuad.xyz;
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLitDots;\nvarying vec3 vLit;')
      .replace(
        '#include <map_fragment>',
        `vec4 ledTexel = texture2D( map, vMapUv );
diffuseColor.rgb = vLit * ledTexel.r + uLitDots * ledTexel.g;`,
      );
  };
  mat.customProgramCacheKey = () => 'gta7-signal-lit';
}

/**
 * The signals' lit quads' palette (update sets the unlit lenses'): every lit part on every tier just where AgX keeps
 * its hue (brighter, it pales towards white: a red light must read red), far under the bloom threshold, so the
 * countdowns' digits stay sharp; at night a halo glows round a lit lens.
 */
function litPalette(): THREE.Color[] {
  const c = Array.from({ length: LIT_COLORS }, () => new THREE.Color(0, 0, 0));
  c[LIT.red]!.setRGB(0.8, 0.006, 0.003);
  c[LIT.yellow]!.setRGB(0.7, 0.36, 0);
  c[LIT.green]!.setRGB(0, 0.55, 0.2);
  c[LIT.countRed]!.setRGB(0.8, 0.02, 0.006);
  c[LIT.countGreen]!.setRGB(0, 0.55, 0.2);
  c[LIT.walk]!.setRGB(0.07, 0.58, 0.3);
  c[LIT.hand]!.setRGB(0.85, 0.15, 0);
  return c;
}

/** A pole or trunk the camera may dissolve: its axis now (world space) and whether it is gone (a knocked-down lamp). */
interface Occluder {
  index: number;
  kind: OccluderKind;
  base: V3;
  top: V3;
  /** The axis as a polyline from base to top (two points unless it bends). */
  path: V3[];
  hidden: boolean;
  fallen: boolean;
}

/** A palm trunk's built-in curve as the occluder shader takes it: the lean is PALM_BEND x (y / PALM_TOP)^2. */
const PALM_OCC_BEND = PALM_BEND / (PALM_TOP * PALM_TOP);

/** How far (m) a palm's trunk top stands off its foot, by a hash of its position: 0.45 to 1.4 m. */
export function palmLean(p: Prop): number {
  let h = Math.imul(Math.round(p.x * 10) | 0, 0x27d4eb2d) ^ Math.imul(Math.round(p.z * 10) | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return 0.45 + 0.95 * ((h >>> 0) / 4294967296);
}

/** A palm's instance matrix: its turn and scale, and a shear that sets the lean of its top to palmLean (see palmCurve). */
export function palmMatrix(p: Prop, m: THREE.Matrix4): THREE.Matrix4 {
  const a = (palmLean(p) / p.scale - PALM_BEND) / PALM_TOP;
  const shear = new THREE.Matrix4().set(1, a, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  m.compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot), new THREE.Vector3(p.scale, p.scale, p.scale));
  return m.multiply(shear);
}

/** The centre line of a palm's trunk in world space, OCCLUDER_SEGMENTS straight pieces from its foot to its crown. */
export function palmAxis(p: Prop): V3[] {
  const m = palmMatrix(p, new THREE.Matrix4());
  const v = new THREE.Vector3();
  return occluderAxisPoints(OCCLUDER_AXIS.palm, PALM_OCC_BEND).map(([x, y, z]) => {
    v.set(x, y, z).applyMatrix4(m);
    return { x: v.x, y: v.y, z: v.z };
  });
}

/** Bucket size (m) of PropsView's occluder lookup. */
const OCC_CELL = 16;

const BEAM_LENGTH = 90;
const GLOW_COLOR = new THREE.Color(0xffe6b0);

type Rgb = readonly [number, number, number];

/**
 * The aircraft warning lights, lit. AgX tone-maps a lamp far above 1 to a near-white core, so with bloom its luminance
 * stays above the bloom threshold (2.6) and the halo round it carries the colour (the red leans a little orange to get
 * there). Without bloom (Low, or no half-float target) only that core is drawn, so it stays where AgX keeps the hue.
 * The signals' lenses keep a saturated core on every tier instead (litPalette): a lens 30 cm across is many pixels of
 * that near-white core, and a red light must read red.
 */
const WARNING: Readonly<Record<'glow' | 'flat', Rgb>> = { glow: [9.5, 1.1, 0.22], flat: [0.8, 0.015, 0.01] };
/**
 * The Ferris wheel's lights: 64 bulbs round the rim, alternately on its front and back tube, standing
 * proud of the tube (centred FERRIS_BULB_Z out, the tubes' centre lines being 1.6 out with a 0.3 m
 * radius) so that a viewer sees the whole bulb rather than a sliver. Each is a saturated core (AgX
 * keeps its hue, as on Low) with its own additive halo FERRIS_HALO m across (never under
 * HALO_MIN_PX pixels), so the colour no longer hangs on the bloom pass catching a 2-3 px cap.
 */
const FERRIS_R = 22;
const FERRIS_LIGHTS = 64;
const FERRIS_BULB_Z = 1.95;
const FERRIS_BULB_R = 0.26;
const FERRIS_HALO = 1.5;
const HALO_MIN_PX = 3;
/** The halo's strength against its core: under the bloom threshold, so it does not flicker in and out. */
const FERRIS_HALO_I = 0.9;
/**
 * A street lamp's glow: its own additive halo LAMP_HALO m across (never under HALO_MIN_PX pixels) just under the bulb, at
 * full night LAMP_HALO_COLOR at its centre, on every tier, as the Ferris wheel's lights have. The bulb is a 4 cm plate seen
 * edge-on, 1-2 px tall at 30 m, so a glow that hung on the bloom pass catching it switched on and off as the camera moved.
 * The bulb (see update) and its halo together stay under the bloom threshold (2.6), so bloom no longer toggles on a lamp.
 */
const LAMP_HALO = 1.05;
/**
 * A street lamp's luminaire in the prop's frame (before its scale): the underside of its lens `y` m up, `reach` m out
 * along the arm (local +z). The halo, the light pool and StreetLighting's spot all hang off this point.
 */
export const LAMP_HEAD = { y: 6.3, reach: 1.55 } as const;
/**
 * A street lamp's light, from LAMP_HEAD: its colour and the cone it throws down, as High's real lamp spots draw it on
 * the cars and facades near the camera (StreetLighting) and as every tier's light pool lays it on the ground.
 */
export const LAMP_LIGHT = { color: 0xffd09a, intensity: 55, angle: 1.12, penumbra: 0.75 } as const;
/** The light pool under a lamp: LAMP_POOL m across, at full night LAMP_POOL_GAIN of LAMP_LIGHT's colour at its centre. */
export const LAMP_POOL = 18;
const LAMP_POOL_GAIN = 0.22;
/** What the ground sends back of a lantern's light: brick and grass, or slabs. */
const LANTERN_POOL = { park: [0.34, 0.29, 0.2], square: [0.8, 0.76, 0.66], quay: [0.75, 0.7, 0.6] };
/** The share of it that wet ground swallows: at full strength the pool lay over a wet road as dry dust. */
const WET_POOL_LOSS = 0.8;

/**
 * The lamp's light on flat ground `r` m from straight under its head, 1 there: from a point LAMP_HEAD.y up, falling as the
 * cube of the cosine of the angle off the vertical, inside LAMP_LIGHT's cone and its soft edge (three's spot light). So
 * the pool is broad and flat-topped, 0.71 at 3 m and 0.22 at 6 m: a lamp over 6 m up lights no hot spot under itself.
 */
export function lampPoolShape(r: number): number {
  const c = LAMP_HEAD.y / Math.hypot(LAMP_HEAD.y, r);
  return c ** 3 * THREE.MathUtils.smoothstep(c, Math.cos(LAMP_LIGHT.angle), Math.cos(LAMP_LIGHT.angle * (1 - LAMP_LIGHT.penumbra)));
}

/** The light pool's decal at `u`, the distance from its centre over its half size: lampPoolShape, faded out over its last quarter. */
export function lampPoolDecal(u: number): number {
  return lampPoolShape((u * LAMP_POOL) / 2) * (1 - THREE.MathUtils.smoothstep(u, 0.75, 1));
}

const LAMP_HALO_Y = LAMP_HEAD.y - 0.08;
const LAMP_HALO_COLOR = new THREE.Color(0.65, 0.52, 0.33);

/** A small deterministic fixture variation keeps long streets from reading as one cloned light source. */
function lampTint(p: Prop, c: THREE.Color): void {
  const variant = Math.abs(hashInts(Math.round(p.x), Math.round(p.z))) % 10;
  if (variant < 2) c.setRGB(0.78, 0.9, 1.0); // cooler retrofit
  else if (variant === 2) c.setRGB(1.0, 0.78, 0.52); // older amber bulb
  else c.setRGB(1.0, 0.92, 0.78);
}
/**
 * A lit signal lens's glow at night: its own additive halo SIGNAL_HALO m across (never under HALO_MIN_PX pixels), as a
 * street lamp's, in the lens's colour at full night (red, yellow, green), but a ring round the lens (the atlas's glow tile)
 * so it leaves the lens's own colour saturated, both under the bloom threshold; seen only from in front of the lens,
 * so a cross street's lights glow at their own traffic, not at you.
 */
const SIGNAL_HALO = 1.1;
const SIGNAL_HALO_COLORS: readonly Rgb[] = [[0.94, 0.04, 0.015], [0.8, 0.4, 0.02], [0.03, 0.7, 0.35]];
const NO_HALO: Rgb = [0, 0, 0];

/**
 * More update ranges than this on a buffer are worth less than all of it: the whole buffer as one range, which the
 * renderer uploads in one call (the ranges merge, so later ones still add up to it until it is uploaded).
 */
export const SIGNAL_UPLOAD_RANGES = 32;

/** Sends `attr` to the GPU at the next render: the ranges added to it, or all of it when there are too many. */
function uploadRanges(attr: THREE.BufferAttribute): void {
  if (attr.updateRanges.length > SIGNAL_UPLOAD_RANGES) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, attr.array.length);
  }
  attr.needsUpdate = true;
}

/** A halo is depth-tested as if this much (m) nearer the camera, so the lamp it glows round (its head, a tube) cannot cut into it. */
const HALO_PULL = 0.6;

/**
 * A halo's glow without a texture (none to upload when the lights come on at night): glowTexture's profile, 1 at the
 * centre, 0.45 at 0.35 of the radius and nothing at its edge.
 */
const HALO_GLOW = /* glsl */ `
float haloU = length( gl_PointCoord - 0.5 ) * 2.0;
diffuseColor.a *= haloU < 0.35 ? 1.0 - haloU * ( 0.55 / 0.35 ) : max( 0.0, 0.45 * ( 1.0 - haloU ) / 0.65 );`;

/**
 * The additive glow round each point of a Points, coloured by its vertex colours, `size` m across but never under
 * HALO_MIN_PX pixels: `map`'s, or with none HALO_GLOW. A signal lens's halo takes `occluder`: it shows only to a camera
 * in front of its lens (its `aFacing` direction per point), fading out from 60 degrees off its axis to a little past
 * 90, and it dissolves with its signal's pole (`aFoot`, the signal's foot per point, the same axis and uniforms as the
 * pole's: dissolveOccluder).
 */
function haloMaterial(map: THREE.Texture | null, size: number, occluder: OccluderUniforms | null = null): THREE.PointsMaterial {
  const mat = new THREE.PointsMaterial({ size, map, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const span = { value: new THREE.Vector2(OCCLUDER_AXIS.signal.from, OCCLUDER_AXIS.signal.to) };
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aLampTint;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= aLampTint;');
    shader.vertexShader = shader.vertexShader.replace(
      '#include <fog_vertex>',
      `#include <fog_vertex>
gl_PointSize = max( gl_PointSize, ${HALO_MIN_PX.toFixed(1)} );
gl_Position = projectionMatrix * vec4( mvPosition.xyz * max( 0.0, 1.0 - ${HALO_PULL.toFixed(2)} / length( mvPosition.xyz ) ), 1.0 );`,
    );
    if (!map) shader.fragmentShader = shader.fragmentShader.replace('#include <map_particle_fragment>', HALO_GLOW);
    if (occluder) {
      Object.assign(shader.uniforms, occluder, { uOccSpan: span });
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute vec3 aFacing;
attribute vec3 aFoot;
uniform vec3 uOccCam;
uniform vec3 uOccSubject;
uniform vec4 uOccFade;
uniform vec2 uOccSpan;
${OCCLUDER_GLSL}`,
        )
        .replace(
          '#include <color_vertex>',
          `#include <color_vertex>
vColor *= smoothstep( -0.15, 0.5, dot( aFacing, normalize( cameraPosition - ( modelMatrix * vec4( position, 1.0 ) ).xyz ) ) );
{
  vec3 occA = aFoot + vec3( 0.0, uOccSpan.x, 0.0 );
  vec3 occB = aFoot + vec3( 0.0, uOccSpan.y, 0.0 );
  vColor *= min( smoothstep( uOccFade.x, uOccFade.y, occSegSeg( uOccCam, uOccSubject, occA, occB ) ), smoothstep( uOccFade.z, uOccFade.w, occPointSeg( uOccCam, occA, occB ) ) );
}`,
        );
    }
  };
  mat.customProgramCacheKey = () => (occluder ? 'gta7-halo-facing' : 'gta7-halo');
  return mat;
}

const BEAM_VS = /* glsl */ `
varying float vT;
varying vec3 vNormalV;
varying vec3 vViewV;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  // Both beams run along local +-X from the lantern: 0 there, 1 at the tip.
  vT = abs( position.x ) / ${BEAM_LENGTH.toFixed(1)};
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  vNormalV = normalize( normalMatrix * normal );
  vViewV = -mvPosition.xyz;
  vWorld = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const BEAM_FS = /* glsl */ `
uniform float uNight;
uniform float uTime;
uniform vec3 uColor;
varying float vT;
varying vec3 vNormalV;
varying vec3 vViewV;
varying vec3 vWorld;
#include <fog_pars_fragment>
float beamHash( vec3 p ) {
  p = fract( p * 0.3183099 + 0.1 );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float beamNoise( vec3 x ) {
  vec3 i = floor( x );
  vec3 f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( beamHash( i ), beamHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( beamHash( i + vec3( 0, 1, 0 ) ), beamHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( beamHash( i + vec3( 0, 0, 1 ) ), beamHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( beamHash( i + vec3( 0, 1, 1 ) ), beamHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
void main() {
  // Brightest where the cone faces the viewer, fading to nothing at its silhouette (no hard outline)
  // and along its length; end-on the surface is edge-on, so there is no disc.
  float facing = abs( dot( normalize( vNormalV ), normalize( vViewV ) ) );
  float a = uNight * 0.35 * pow( 1.0 - clamp( vT, 0.0, 1.0 ), 1.5 ) * facing * facing;
  // Faint dust drifting through the light.
  a *= 0.8 + 0.2 * beamNoise( vWorld * 0.35 + vec3( 0.0, uTime * 0.35, uTime * 0.2 ) );
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      a *= exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    #else
      a *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
    #endif
  #endif
  gl_FragColor = vec4( uColor, a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Makes an instanced material discard fragments whose world x / z fall outside the instance's `aClip`
 * rectangle (min x, min z, max x, max z): a light pool stays on the deck or the land its lamp stands
 * on, at no cost and without distorting its falloff.
 */
function clipToRect(mat: THREE.Material): void {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aClip;\nvarying vec4 vClipRect;\nvarying vec2 vClipXZ;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vec4 clipWorld = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
clipWorld = instanceMatrix * clipWorld;
#endif
vClipXZ = ( modelMatrix * clipWorld ).xz;
vClipRect = aClip;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vClipRect;\nvarying vec2 vClipXZ;')
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if ( vClipXZ.x < vClipRect.x || vClipXZ.y < vClipRect.y || vClipXZ.x > vClipRect.z || vClipXZ.y > vClipRect.w ) discard;`,
      );
  };
  mat.customProgramCacheKey = () => 'gta7-clip-rect';
}

/** The garage posters: two designs side by side (a tyre brand and a hot-rod pin-up), drawn once. */
function posterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const sheet = (x: number, bg: string, fg: string, title: string, sub: string) => {
      ctx.fillStyle = '#ece6d6';
      ctx.fillRect(x, 0, 256, 256);
      ctx.fillStyle = bg;
      ctx.fillRect(x + 14, 14, 228, 228);
      ctx.fillStyle = fg;
      ctx.font = '700 46px Anton, Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, x + 128, 70, 210);
      ctx.font = '600 22px Inter, Arial, sans-serif';
      ctx.fillText(sub, x + 128, 226, 210);
      ctx.beginPath();
      ctx.arc(x + 128, 140, 52, 0, Math.PI * 2);
      ctx.lineWidth = 22;
      ctx.strokeStyle = fg;
      ctx.stroke();
    };
    sheet(0, '#b8241c', '#f4d03f', 'AZUR', 'TYRES & RUBBER');
    sheet(256, '#1d3557', '#f1faee', 'V8 CLUB', 'SAINT-AZUR 1987');
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class PropsView {
  readonly group = new THREE.Group();
  private readonly busStops: BusStopSigns;
  /**
   * The batches holding any of the city's props, and those of Les Collines County's alone (from country.firstProp up to
   * layout.firstQuaySignal, where the city's signals on the drowned cells' corners follow them).
   */
  private readonly visibility = new StaticVisibility();
  private readonly countyVisibility = new StaticVisibility();
  private readonly tideglassTrees = new TideglassTrees();
  private readonly fallingTrees = new Map<number, (time: number) => boolean>();
  /** Crown position at the break and on its first contact with the ground. */
  onTreeContact?: (tree: Prop, crown: THREE.Vector3, dx: number, dz: number, landed: boolean) => void;
  private propTime = 0;
  private readonly refs = new Map<number, InstanceRef[]>();
  /** Shadow-only stand-ins (SHADOW_LAYER) by prop index, moved with their prop by breakProp and restoreAll. */
  private readonly shadowRefs = new Map<number, InstanceRef[]>();
  private readonly bulbMat = new THREE.MeshBasicMaterial({ color: 0x333333 });
  private readonly poolMat: THREE.MeshBasicMaterial;
  /** How wet the ground is (0..1), for the lamps' pools on it. */
  wet = 0;
  /** Every signal's lit parts citywide, one quad each (litQuads), and by signal its first quad, their roles and what they show. */
  private signalLit: THREE.InstancedMesh | null = null;
  private readonly signalSlots: Array<{ first: number; roles: readonly QuadRole[]; blank: readonly boolean[]; halo: number; lenses: number; pole: THREE.Object3D; shown: boolean }> = [];
  /** The lit quads' sizes (aSize), a blank one 0: what a signal's quads are drawn at while its pole's batch is (cull). */
  private signalSizes: Float32Array = new Float32Array(0);
  /** A halo round every signal lens (SIGNAL_HALO), from each signal's slot `halo` on, three to a head; dark unless lit. */
  private signalHalos: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null = null;
  private signalKeys: Float64Array = new Float64Array(0);
  /**
   * When each signal's show is next looked at (sim time): a show changes at multiples of half a second of its junction's
   * own clock (the cycle's phases and the countdowns' digits are whole seconds after its offset) and of the sim's (the
   * walk hands flash twice a second), so between two such edges nothing needs asking. Reset by a hold, a knock-over,
   * a restore and a clock that runs back.
   */
  private signalNext: Float64Array = new Float64Array(0);
  private signalOffsets: Float64Array = new Float64Array(0);
  private signalClock = -Infinity;
  private signalHeld = 0;
  private holdHash = 0;
  /** Folds one held junction into holdHash (a number, so a hold that lasts costs no string or closure a frame). */
  private readonly foldHold = (axis: string, node: number): void => {
    this.holdHash = (this.holdHash * 31 + node * 2 + (axis === 'NS' ? 0 : 1)) >>> 0;
  };
  /** The show of the signal being looked at (showOf). */
  private readonly scratch = showScratch();
  /** The lit quads' palette by LIT entry and the faint grid of their unlit LEDs. */
  private readonly litColors = litPalette();
  private readonly litDots = { value: 0 };
  private signalProps: Prop[] = [];
  private signalPropIndex: number[] = [];
  private readonly brokenSignals = new Set<number>();
  /** The fountains' lamps under water: 0 by day, 1 at night. */
  private readonly fountainLight = { value: 0 };
  private lanternPools: THREE.InstancedMesh | null = null;
  private lampHalos: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null = null;
  /** The vertex of lampHalos for each lamp's prop index. */
  private readonly lampHaloIndex = new Map<number, number>();
  private ferris: { wheel: THREE.Group; gondolas: THREE.InstancedMesh; lights: THREE.InstancedMesh; halos: THREE.Points; x: number; y: number; z: number; rot: number } | null = null;
  private lighthouseBeam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private lighthouseGlow: THREE.Sprite | null = null;
  private antennaLights: THREE.InstancedMesh | null = null;
  private readonly antennaMat = new THREE.MeshBasicMaterial({ color: 0x220000 });
  private readonly tmpM = new THREE.Matrix4();
  private readonly ferrisQ = new THREE.Quaternion();
  private readonly ferrisUp = new THREE.Vector3(0, 1, 0);
  private readonly ferrisLocal = new THREE.Vector3();
  private readonly ferrisAt = new THREE.Vector3();
  private readonly ferrisOne = new THREE.Vector3(1, 1, 1);
  private readonly tmpC = new THREE.Color();
  /** Whether a bloom pass draws halos round bright lights, which picks the warning lights' colour (see WARNING). */
  private glow = true;
  /** Shared by every pole and trunk material (dissolveOccluder). */
  private readonly occUniforms: OccluderUniforms = {
    uOccCam: { value: new THREE.Vector3() },
    uOccSubject: { value: new THREE.Vector3() },
    uOccFade: { value: new THREE.Vector4(...OCCLUDER_OFF) },
  };
  private readonly occluders: Occluder[] = [];
  /**
   * Batches with a far model (pickLods): the near and far geometry, the plan box (min x, min z, max x, max z) of their
   * instances, and what they draw below High whatever the distance (`below`: a trunk its far model, leaves their near one).
   */
  private readonly lods: Array<{ mesh: THREE.InstancedMesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry; box: [number, number, number, number]; below: 'far' | 'near' | null; beyond: boolean; gone?: number; least?: THREE.BufferGeometry; brushBelow?: THREE.BufferGeometry }> = [];
  /** Full detail (High): see setDetail. */
  private detail = true;
  private readonly occByProp = new Map<number, Occluder>();
  /** Standing occluders by OCC_CELL cell of their foot; fallen ones (a knocked-over signal) are looked at separately. */
  private readonly occCells = new Map<string, Occluder[]>();
  /** Batches holding an occluder that is dissolving now: kept out of the contact-shadow pass (see setOccluderView). */
  private readonly occFlagged = new Set<THREE.Object3D>();
  private readonly occFallen = new Set<Occluder>();
  /** Shared by every foliage material (windVertex; the county's crops too, render/country/fields.ts); setWind and setWindEnabled drive it. */
  readonly windUniforms: WindUniforms = { uWindTime: { value: 0 }, uWindAmp: { value: windAmplitude(0) }, uWindDir: { value: new THREE.Vector2(1, 0) } };
  private windOn = true;
  private windSpeed = 0;
  /** The dressing's instanced meshes by kind (beach, yards, decks, garages). */
  readonly dressing = new Map<DressingKind, THREE.InstancedMesh[]>();

  /**
   * `chunk`: the cell size instances are batched in (one draw per prop shape and cell). `planters`: the shrubs of the
   * city's street planters (CityView.planters), drawn as one more batch.
   */
  /** Standing grass round the camera, High only. */
  private readonly grass: GrassBlades;
  private readonly litter: BeachLitter;

  constructor(private readonly world: StaticWorld, private readonly chunk = STATIC_CHUNK_SIZE, planters: readonly PlanterSpot[] = []) {
    this.busStops = new BusStopSigns(busStops(world));
    this.group.name = 'props';
    this.grass = new GrassBlades(world.layout);
    this.litter = new BeachLitter(world.layout);
    this.group.add(this.grass.group);
    this.group.add(this.litter.group);
    // Each pool's tint is its instance colour; vertexColors would multiply it by a `color` the quad does not have, which reads as black.
    this.poolMat = new THREE.MeshBasicMaterial({ map: radialTexture(lampPoolDecal), color: LAMP_LIGHT.color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    clipToRect(this.poolMat);
    const byKind = new Map<PropKind, number[]>();
    world.layout.props.forEach((p, i) => {
      let l = byKind.get(p.kind);
      if (!l) {
        l = [];
        byKind.set(p.kind, l);
      }
      l.push(i);
    });
    const get = (k: PropKind) => byKind.get(k) ?? [];

    // The valley's farms' oaks and bushes (world/country/valley.ts) are one batch each, as the orchard's trees are: the props
    // between its first and its end. (The lakeland's oaks and bushes, appended before it, stay in the cells' batches.)
    const { firstProp, endProp } = world.layout.country.valley;
    const ofValley = (list: number[], mine: boolean) => list.filter((i) => (i >= firstProp && i < endProp) === mine);
    const dressItems = dressingItems(world);
    this.assignPlanters(planters, ofValley(get('bush'), false), dressItems);
    const maple = (i: number) => world.layout.props[i]!.maple === true;
    const street = (list: number[]) => list.filter((i) => !maple(i));
    this.buildTrees(street(ofValley(get('tree'), false)), ofValley(get('bush'), false), get('cypress'), get('orchardTree'), street(ofValley(get('tree'), true)), ofValley(get('bush'), true), ofValley(get('tree').filter(maple), false), ofValley(get('tree').filter(maple), true));
    this.buildPalms(get('palm'));
    this.buildLamps(get('lamp'));
    this.buildSignals(get('signal'));
    this.group.add(this.busStops.mesh);
    const hydrant = streetModel('street.hydrant');
    const hydrantFar = streetModel('street.hydrant_far');
    if (hydrant) this.makeInstanced(hydrant.geometry, hydrant.material, get('hydrant'), PropsView.standard, hydrantFar ? { far: boundedAs(hydrantFar.geometry, hydrant.geometry), below: 'far' } : {});
    else this.buildSimple(get('hydrant'), hydrantGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.1 }));
    this.buildSimple(get('bench'), benchGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.78, metalness: 0.15 }));
    this.buildSimple(get('bin'), binGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.3 }));
    this.buildContainers(get('container'));
    this.buildChainLink(get('chainlink'));
    this.buildCorn(get('corn'));
    this.makeInstanced(pumpkinGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55 }), get('pumpkin'), PropsView.standard, {
      color: (p, c) => c.setHSL(0.05 + (p.rot % 1) * 0.02, 0.95, 0.3 + (p.scale - 1) * 0.1),
    });
    this.buildHeadstones(get('headstone'));
    this.buildFarmProps(get);
    this.buildRoadside(get('roadside'));
    // Les Collines County's two stop signs, the drive-in's speaker posts and its apple trees (buildTrees) are few, each in
    // one place: one batch each, not one per cell, as the farms' props are.
    this.makeInstanced(stopSignGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.2 }), get('stopSign'), PropsView.standard, { chunked: true });
    // The streetcar's poles and shelters, on the plan that has a line: one batch each, they stand along one loop.
    this.makeInstanced(wirePoleGeometry(), new THREE.MeshStandardMaterial({ color: 0x3d4a45, vertexColors: true, roughness: 0.6, metalness: 0.3 }), get('wirePole'), PropsView.standard, { chunked: true });
    this.makeInstanced(shelterGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.2 }), get('tramShelter'), PropsView.standard, { chunked: true });
    this.makeInstanced(shelterGlassGeometry(), new THREE.MeshStandardMaterial({ color: 0x8fa3a0, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false }), get('tramShelter'), PropsView.standard, { chunked: true, shadow: false });
    for (const i of get('fountain')) this.buildFountain(world.layout.props[i]!);
    for (const i of get('lighthouse')) this.buildLighthouse(world.layout.props[i]!);
    for (const i of get('ferris')) this.buildFerris(world.layout.props[i]!);
    for (const i of get('boat')) this.buildBoat(world.layout.props[i]!);
    // Les Collines County's billboards carry its own ads (render/country/town.ts).
    get('billboard').filter((i) => world.layout.props[i]!.x >= world.layout.bounds.landMinX).forEach((i, k) => this.addBillboard(world.layout.props[i]!, k));
    this.makeInstanced(pumpGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.2 }), get('pump'), PropsView.standard);
    this.makeInstanced(speakerGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.3 }), get('speaker'), PropsView.standard, { chunked: true });
    this.buildPines(get('pine'));
    this.buildRoofProps();
    this.buildBoards();
    this.buildDressing(dressItems);
    world.layout.props.forEach((p, i) => {
      if (p.kind !== 'lamp' && p.kind !== 'signal' && p.kind !== 'tree' && p.kind !== 'palm' && p.kind !== 'pine') return;
      if (p.kind === 'pine' || p.kind === 'tree') this.tideglassTrees.add(p, this.refs.get(i) ?? []);
      const o: Occluder = { index: i, kind: p.kind, base: { x: 0, y: 0, z: 0 }, top: { x: 0, y: 0, z: 0 }, path: [], hidden: false, fallen: false };
      this.standUp(o);
      this.occluders.push(o);
      this.occByProp.set(i, o);
      const key = `${Math.floor(p.x / OCC_CELL)},${Math.floor(p.z / OCC_CELL)}`;
      let cell = this.occCells.get(key);
      if (!cell) this.occCells.set(key, cell = []);
      cell.push(o);
    });
    // Also cover unique signs/landmarks, which are not created by makeInstanced.
    const first = world.layout.country.firstProp;
    const end = world.layout.firstQuaySignal;
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const county = (o.userData.propIndices as number[] | undefined)?.every((i) => i >= first && i < end) ?? o.name === 'county-brush';
      (county ? this.countyVisibility : this.visibility).add(o, 8);
    });
    // Nothing in the view is moved through its own matrix but the Ferris wheel's turn and the lighthouse beam's (a knocked-over
    // prop is drawn through its instance matrix), so three's matrix walk need not recompose the rest every frame: 675 meshes.
    const moving = new Set<THREE.Object3D>();
    this.ferris?.wheel.traverse((o) => moving.add(o));
    if (this.lighthouseBeam) moving.add(this.lighthouseBeam);
    this.group.traverse((o) => {
      if (o === this.group || moving.has(o)) return;
      o.updateMatrix();
      o.matrixAutoUpdate = false;
    });
  }

  /**
   * Each frame: hides the batches farther than `city` m from (x, z), and those of Les Collines County's props alone farther
   * than `county` m. `zoom` is how much narrower the camera's field of view is than its base (a scope's 8x): the distance
   * level sees a tree 80 m off through it as 10 m away.
   */
  cull(x: number, z: number, city: number, county: number, zoom = 1, camera?: THREE.Camera): void {
    this.visibility.update(x, z, city);
    this.countyVisibility.update(x, z, county);
    this.cullSignalQuads();
    this.pickLods(x, z, zoom);
    this.pickPlanters(x, z, zoom);
    this.grass.update(x, z, camera);
    this.litter.update(x, z);
  }

  /** Draws the planter shrubs within PLANTER_REACH of (x, z), by the zoom as pickLods has it: each host's own instances, then those. */
  private pickPlanters(x: number, z: number, zoom: number): void {
    const at = this.plantersAt;
    if (Math.hypot(x - at.x, z - at.z) < PLANTER_STEP && zoom === at.zoom) return;
    at.x = x;
    at.z = z;
    at.zoom = zoom;
    const reach = PLANTER_REACH * Math.max(1, zoom);
    for (const h of this.planterHosts) {
      let n = h.own;
      for (const e of h.shrubs) {
        if (Math.hypot(e.m.elements[12]! - x, e.m.elements[14]! - z) > reach) continue;
        h.mesh.setMatrixAt(n, e.m);
        h.mesh.setColorAt(n, e.c);
        n++;
      }
      h.mesh.count = n;
      if (n === h.own) continue;
      h.mesh.instanceMatrix.needsUpdate = true;
      h.mesh.instanceColor!.needsUpdate = true;
    }
  }

  /** Puts the planter shrubs `shrubs` after `mesh`'s `own` instances (all of them, for the batch's bounds; pickPlanters picks). */
  private hostPlanters(mesh: THREE.InstancedMesh, own: number, shrubs: ReadonlyArray<{ m: THREE.Matrix4; c: THREE.Color }>): void {
    if (shrubs.length === 0) return;
    shrubs.forEach((e, k) => {
      mesh.setMatrixAt(own + k, e.m);
      mesh.setColorAt(own + k, e.c);
    });
    const bounds = new THREE.Sphere().setFromPoints(shrubs.map((e) => new THREE.Vector3().setFromMatrixPosition(e.m)));
    bounds.radius += PLANTER_SHRUB.along;
    mesh.userData.planterBounds = bounds;
    this.planterHosts.push({ mesh, own, shrubs });
  }

  /**
   * The distance level: a tree or lamp batch whose every instance stands more than LOD_FAR m from the camera (in plan)
   * draws its far model, the same batch with a cheaper geometry, so no draw is added. A city view's frustum takes 250 to
   * 700 trees and 250 to 1,000 lamps in whole 256 m cells, most of them far. The leaves' far model, with fewer cards, is
   * High's alone (see setDetail). The distance is divided by `zoom` (a scope shows a tree 80 m off as it would at 10 m;
   * a wider field of view than the base counts as 1) and has hysteresis (LOD_NEAR, LOD_FAR).
   */
  private pickLods(x: number, z: number, zoom: number): void {
    const k = 1 / Math.max(1, zoom);
    for (const l of this.lods) {
      const dx = Math.max(l.box[0] - x, 0, x - l.box[2]);
      const dz = Math.max(l.box[1] - z, 0, z - l.box[3]);
      const d = Math.hypot(dx, dz) * k;
      if (d > LOD_FAR) l.beyond = true;
      else if (d < LOD_NEAR) l.beyond = false;
      // Below High a trunk always draws its far model, and leaves the near one: the far crown's fewer cards were paid for by the coverage boost, which only High has.
      const geo = l.brushBelow && !this.detail && d > LOD_LEAST ? l.brushBelow : l.least && d > (this.detail ? LOD_LEAST : l.brushBelow ? BRUSH_NEAR_BELOW : LOD_FAR) ? l.least : (this.detail || !l.below ? l.beyond : l.below === 'far') ? l.far : l.near;
      if (l.mesh.geometry !== geo) l.mesh.geometry = geo;
      // cull() has just shown what its own reach shows.
      if (l.gone !== undefined && d > l.gone) l.mesh.visible = false;
    }
  }

  /**
   * High draws the trees in full; Medium, Low and the software tier draw every trunk with its far model (54 triangles,
   * 84 before the trees' pass) and keep the leaves' alpha as the atlas has it, so their trees cost no more than before it:
   * on the integrated GPU at Medium the full trees cost 2 to 6 fps in the county's tree-heavy scenes. Without the coverage
   * boost a crown of fewer cards thins, so there the leaves always draw their near model. Uniforms and geometry only: no
   * program changes.
   */
  setDetail(full: boolean): void {
    this.detail = full;
    this.grass.setEnabled(full);
    this.litter.setEnabled(full);
    foliageCoverage.value = full ? 0.25 : 0;
  }

  /**
   * Whether a batch holding prop `index`'s instance draws its far model now (tests): any of its batches, or only those
   * that draw (`below`) their far model (a tree's trunk) or their near one (its leaves) below High.
   */
  drawnFar(index: number, below?: 'far' | 'near'): boolean {
    return (this.refs.get(index) ?? []).some((r) => this.lods.some((l) => l.mesh === r.mesh && l.mesh.geometry === l.far && (below === undefined || l.below === below)));
  }

  /** The plan box (min x, min z, max x, max z) of the batch a part of prop `index` is drawn in, as the distance level measures it (tests). */
  lodBox(index: number, below?: 'far' | 'near'): readonly [number, number, number, number] | undefined {
    for (const r of this.refs.get(index) ?? []) {
      const l = this.lods.find((o) => o.mesh === r.mesh && (below === undefined || o.below === below));
      if (l) return l.box;
    }
    return undefined;
  }

  /**
   * The signals' lit quads are one citywide batch, so culling cannot hide them with their poles: the quads of a signal
   * whose pole's batch is hidden are collapsed (size 0), and restored when it shows again.
   */
  private cullSignalQuads(): void {
    const quads = this.signalLit;
    if (!quads) return;
    const size = quads.geometry.getAttribute('aSize') as THREE.InstancedBufferAttribute;
    let changed = false;
    for (const slot of this.signalSlots) {
      if (slot.pole.visible === slot.shown) continue;
      slot.shown = slot.pole.visible;
      const from = slot.first * 2;
      const to = from + slot.roles.length * 2;
      if (slot.shown) (size.array as Float32Array).set(this.signalSizes.subarray(from, to), from);
      else (size.array as Float32Array).fill(0, from, to);
      changed = true;
    }
    if (changed) size.needsUpdate = true;
  }

  private makeInstanced(geo: THREE.BufferGeometry, mat: THREE.Material, props: number[], matrixFor: (p: Prop, m: THREE.Matrix4) => void, opts: { shadow?: boolean; color?: (p: Prop, c: THREE.Color) => void; chunked?: boolean; depth?: THREE.Material; far?: THREE.BufferGeometry; least?: THREE.BufferGeometry; below?: 'far' | 'near'; planters?: ReadonlyMap<string, PlanterSpot[]> } = {}): THREE.InstancedMesh | null {
    if (props.length === 0) return null;
    if (opts.far && Object.values(opts.far.attributes).some((a) => a instanceof THREE.InstancedBufferAttribute)) {
      throw new Error(`the far model of ${geo.name || 'a batch'} has instanced attributes: a batch split into cells gives each cell its own copy of the near geometry's values, and the far model would read the first cell's`);
    }
    if (!opts.chunked) {
      const buckets = new Map<string, number[]>();
      props.forEach((pi, i) => {
        const p = this.world.layout.props[pi]!;
        const key = spatialKey(p.x, p.z, this.chunk);
        let bucket = buckets.get(key);
        if (!bucket) buckets.set(key, bucket = []);
        bucket.push(i);
      });
      if (buckets.size > 1) {
        let first: THREE.InstancedMesh | null = null;
        const attributes = Object.entries(geo.attributes).filter(([, a]) => a instanceof THREE.InstancedBufferAttribute);
        for (const slots of buckets.values()) {
          // Lamp light pools carry one clip rectangle per instance. It must follow the prop
          // into its new cell, just like the break/restore references built below.
          const part = attributes.length ? geo.clone() : geo;
          for (const [name, attr] of attributes) {
            const values = new Float32Array(slots.length * attr.itemSize);
            slots.forEach((old, i) => {
              for (let k = 0; k < attr.itemSize; k++) values[i * attr.itemSize + k] = attr.getComponent(old, k);
            });
            part.setAttribute(name, new THREE.InstancedBufferAttribute(values, attr.itemSize));
          }
          const mesh = this.makeInstanced(part, mat, slots.map((i) => props[i]!), matrixFor, { ...opts, chunked: true });
          first ??= mesh;
        }
        if (attributes.length) geo.dispose();
        return first;
      }
    }
    // The street planters' shrubs this cell's batch draws, after its props' own instances (assignPlanters).
    const lead = this.world.layout.props[props[0]!]!;
    const extra = this.planterInstances(opts.planters?.get(spatialKey(lead.x, lead.z, this.chunk)) ?? [], geo);
    const mesh = new PropBatch(geo, mat, props.length + extra.length);
    mesh.userData.propIndices = props;
    mesh.userData.planterShrubs = extra.length;
    mesh.castShadow = opts.shadow ?? true;
    mesh.receiveShadow = true;
    if (opts.depth) mesh.customDepthMaterial = opts.depth;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    props.forEach((pi, k) => {
      const p = this.world.layout.props[pi]!;
      matrixFor(p, m);
      mesh.setMatrixAt(k, m);
      if (opts.color) {
        opts.color(p, c);
        mesh.setColorAt(k, c);
      }
      let l = this.refs.get(pi);
      if (!l) this.refs.set(pi, l = []);
      l.push({ mesh, index: k, base: m.clone() });
    });
    this.hostPlanters(mesh, props.length, extra);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    this.group.add(mesh);
    if (opts.far) {
      const box = [Infinity, Infinity, -Infinity, -Infinity] as [number, number, number, number];
      for (const pi of props) {
        const p = this.world.layout.props[pi]!;
        box[0] = Math.min(box[0], p.x);
        box[1] = Math.min(box[1], p.z);
        box[2] = Math.max(box[2], p.x);
        box[3] = Math.max(box[3], p.z);
      }
      for (const sp of opts.planters?.get(spatialKey(lead.x, lead.z, this.chunk)) ?? []) {
        box[0] = Math.min(box[0], sp.x);
        box[1] = Math.min(box[1], sp.z);
        box[2] = Math.max(box[2], sp.x);
        box[3] = Math.max(box[3], sp.z);
      }
      this.lods.push({ mesh, near: geo, far: opts.far, box, below: opts.below ?? null, beyond: false, ...(opts.least && { least: opts.least }) });
    }
    return mesh;
  }

  private static standard(p: Prop, m: THREE.Matrix4): void {
    m.compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot), new THREE.Vector3(p.scale, p.scale, p.scale));
    if (p.lean) m.multiply(new THREE.Matrix4().makeRotationX(p.lean));
  }

  /** Uploads the instances of meshes whose props were moved, and bounds each once (the signals' lit quads span the city). */
  private static moved(meshes: ReadonlySet<THREE.InstancedMesh>): void {
    for (const mesh of meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      // The planter shrubs it draws are only those near the camera (pickPlanters): its bounds hold all of them.
      const shrubs = mesh.userData.planterBounds as THREE.Sphere | undefined;
      if (shrubs) mesh.boundingSphere!.union(shrubs);
    }
  }

  /**
   * A low-poly shadow caster for detailed props, one instanced mesh per cell drawn only into the shadow map
   * (SHADOW_LAYER; the renderer's shadow pass enables it). `mat` is never drawn by the camera; reusing the prop's own
   * material keeps the program set unchanged.
   */
  private shadowProxies(geo: THREE.BufferGeometry, mat: THREE.Material, props: number[], matrixFor: (p: Prop, m: THREE.Matrix4) => void): void {
    const buckets = new Map<string, number[]>();
    for (const pi of props) {
      const p = this.world.layout.props[pi]!;
      const key = spatialKey(p.x, p.z, this.chunk);
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, bucket = []);
      bucket.push(pi);
    }
    const m = new THREE.Matrix4();
    for (const cell of buckets.values()) {
      const mesh = new PropBatch(geo, mat, cell.length);
      mesh.name = geo.name;
      mesh.layers.set(SHADOW_LAYER);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.userData.contactShadow = false;
      cell.forEach((pi, k) => {
        matrixFor(this.world.layout.props[pi]!, m);
        mesh.setMatrixAt(k, m);
        let l = this.shadowRefs.get(pi);
        if (!l) this.shadowRefs.set(pi, l = []);
        l.push({ mesh, index: k, base: m.clone() });
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  private buildSimple(props: number[], geo: THREE.BufferGeometry, mat: THREE.Material): void {
    this.makeInstanced(geo, mat, props, PropsView.standard);
  }

  private buildTrees(trees: number[], bushes: number[], cypresses: number[], orchard: number[], valleyTrees: number[], valleyBushes: number[], maples: number[], valleyMaples: number[]): void {
    const rng = new Rng(77);
    // Grey-brown bark (textures/misc.ts barkTextures), its plates and furrows in the normal map, on every broadleaf trunk.
    const { map, normalMap } = barkTextures();
    const trunk = new THREE.MeshStandardMaterial({ color: 0xffffff, map, normalMap, vertexColors: true, roughness: 0.94 });
    dissolveOccluder(trunk, OCCLUDER_AXIS.tree, this.occUniforms);
    // Far batches (pickLods) draw a 54-triangle trunk and the canopies' first cards.
    const trunkGeo = treeTrunkGeometry();
    const trunkFar = boundedAs(treeTrunkFarGeometry(), trunkGeo);
    this.makeInstanced(trunkGeo, trunk, trees, PropsView.standard, { far: trunkFar, below: 'far' });
    this.makeInstanced(cypressTrunkGeometry(), trunk, cypresses, (p, m) => {
      PropsView.standard(p, m);
      m.multiply(this.tmpM.makeScale(0.6, 0.4, 0.6));
    });
    const boughs = (shader: { vertexShader: string }): void => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aLobe;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${LOBE_GLSL}`);
    };
    // The crown's shadow has the boughs the tree has.
    const depth = new THREE.MeshDepthMaterial({ map: broadleafTexture(), alphaTest: 0.5, side: THREE.DoubleSide });
    depth.onBeforeCompile = boughs;
    depth.customProgramCacheKey = () => 'gta7-foliage-depth';
    // Leaf cards: alpha-tested (never sorted), the atlas's own greens with a per-tree tint, swaying in the wind.
    const leafMaterial = (name: string): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: broadleafTexture(), alphaTest: 0.5, roughness: 0.86, side: THREE.DoubleSide });
      m.name = name;
      fadeNearCamera(m, { shared: this.windUniforms, pivot: new THREE.Vector4(0, 0, 0, 0) }, true);
      const prior = m.onBeforeCompile.bind(m);
      m.onBeforeCompile = (shader, renderer) => {
        prior(shader, renderer);
        boughs(shader);
      };
      m.customProgramCacheKey = () => 'gta7-foliage-leaves';
      return m;
    };
    const tint = new THREE.Color();
    const canopy = broadleafGeometry('tree');
    const canopyFar = firstOf(canopy, LEAF_CARDS_FAR.tree * CARD_VERTICES);
    const canopyMat = leafMaterial('broadleaf-canopy');
    this.makeInstanced(canopy, canopyMat, trees, PropsView.standard, {
      depth,
      far: canopyFar,
      below: CROWNS_BELOW_HIGH,
      color: (_p, c) => c.setRGB(1, 1, 1).lerp(tint.setHSL(0.26 + rng.range(-0.04, 0.04), rng.range(0.4, 0.55), rng.range(0.4, 0.5)), 0.5),
    });
    const shrub = broadleafGeometry('bush');
    const shrubFar = firstOf(shrub, LEAF_CARDS_FAR.bush * CARD_VERTICES);
    const shrubMat = leafMaterial('broadleaf-shrub');
    this.shrubMat = shrubMat;
    const onGround = (p: Prop, m: THREE.Matrix4) => {
      PropsView.standard(p, m);
      m.multiply(this.tmpM.makeTranslation(0, -BUSH_DROP, 0));
    };
    this.makeInstanced(shrub, shrubMat, bushes, onGround, {
      planters: this.planterBush,
      far: shrubFar,
      below: CROWNS_BELOW_HIGH,
      color: (_p, c) => c.setRGB(1, 1, 1).lerp(tint.setHSL(0.27 + rng.range(-0.03, 0.03), 0.43, rng.range(0.4, 0.5)), 0.5),
      shadow: false,
    });
    // Cypresses: a tight crown drawn tall and narrow, its leaves from about a metre up to eight, dark, over a short trunk; none
    // of its boughs missing, which would leave a hole through the whole column.
    this.makeInstanced(wholeCrown(broadleafGeometry('cypress')), canopyMat, cypresses, (p, m) => {
      PropsView.standard(p, m);
      m.multiply(this.tmpM.makeScale(0.5, 2.4, 0.5)).multiply(this.tmpM.makeTranslation(0, -2.95, 0));
    }, {
      depth,
      color: (_p, c) => c.setRGB(1, 1, 1).lerp(tint.setHSL(0.31 + rng.range(-0.02, 0.02), 0.38, rng.range(0.2, 0.26)), 0.75),
    });
    // Les Collines County's apple trees: the trees' trunk, short, under the shrubs' leaves grown into a round crown, apples on
    // it. Pippin Hollow's rows alone: one batch each, not one per cell.
    const apple = (p: Prop, m: THREE.Matrix4) => PropsView.standard(p, m);
    this.makeInstanced(treeTrunkGeometry(), trunk, orchard, (p, m) => {
      apple(p, m);
      m.multiply(this.tmpM.makeScale(0.5, 0.42, 0.5));
    }, { chunked: true, far: trunkFar, below: 'far' });
    const appleCrown = wholeCrown(shrub);
    const crownFit = new THREE.Matrix4().makeTranslation(0, 1.55, 0).multiply(new THREE.Matrix4().makeScale(1.85, 2.1, 1.85));
    this.makeInstanced(appleCrown, shrubMat, orchard, (p, m) => {
      apple(p, m);
      m.multiply(crownFit);
    }, {
      color: (_p, c) => c.setRGB(1, 1, 1).lerp(tint.setHSL(0.26 + rng.range(-0.03, 0.03), 0.5, rng.range(0.36, 0.44)), 0.5),
      chunked: true,
      far: firstOf(appleCrown, LEAF_CARDS_FAR.bush * CARD_VERTICES),
      below: CROWNS_BELOW_HIGH,
    });
    const apples = applesGeometry(appleCrown, CARD_VERTICES, LEAF_CARDS_FAR.bush, crownFit);
    this.makeInstanced(apples, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45 }), orchard, apple, {
      shadow: false, chunked: true, far: boundedAs(applesGeometry(appleCrown, CARD_VERTICES, LEAF_CARDS_FAR.bush, crownFit, true), apples),
    });
    // The valley's farms' oaks and bushes: the same trunk and leaves, drawn after everything above so no older tree's tint moves.
    this.makeInstanced(treeTrunkGeometry(), trunk, valleyTrees, PropsView.standard, { chunked: true, far: trunkFar, below: 'far' });
    this.makeInstanced(canopy, canopyMat, valleyTrees, PropsView.standard, {
      depth,
      color: (_p, c) => c.setRGB(1, 1, 1).lerp(tint.setHSL(0.26 + rng.range(-0.04, 0.04), rng.range(0.4, 0.55), rng.range(0.4, 0.5)), 0.5),
      chunked: true,
      far: canopyFar,
      below: CROWNS_BELOW_HIGH,
    });
    this.makeInstanced(shrub, shrubMat, valleyBushes, onGround, {
      color: (_p, c) => c.setRGB(1, 1, 1).lerp(tint.setHSL(0.27 + rng.range(-0.03, 0.03), 0.43, rng.range(0.4, 0.5)), 0.5),
      shadow: false,
      chunked: true,
      far: shrubFar,
      below: CROWNS_BELOW_HIGH,
    });
    // The county's maples: the street tree's trunk grown, under a crown of their own. Their tints come from where they stand,
    // most of them the green of late summer, a few on the turn.
    const at = (x: number, z: number, salt: number) => (hashInts(Math.round(x * 8), Math.round(z * 8), salt) >>> 0) / 4294967296;
    const green = (x: number, z: number, c: THREE.Color, turned: number): THREE.Color => {
      const [u, v] = [at(x, z, 5), at(x, z, 6)];
      if (at(x, z, 7) < turned) return c.setRGB(1.4 + 0.25 * u, 1.12 - 0.2 * u, 0.5);
      return c.setRGB(0.92 + 0.34 * u, 1.04 + 0.2 * v, 0.8 + 0.3 * u);
    };
    const crown = broadleafGeometry('maple');
    const [crownFar, crownLeast] = [false, true].map((least) => partOf(crown, farVertices('maple', least)));
    // The valley's farms' are one batch, as its oaks are: they are few, and a cell of them each is a draw and a shadow's draw more.
    for (const [list, chunked] of [[maples, false], [valleyMaples, true]] as const) {
      this.makeInstanced(treeTrunkGeometry(), trunk, list, (p, m) => {
        PropsView.standard(p, m);
        m.multiply(this.tmpM.makeScale(MAPLE_TRUNK, MAPLE_TRUNK, MAPLE_TRUNK));
      }, { far: trunkFar, below: 'far', chunked });
      this.makeInstanced(crown, canopyMat, list, PropsView.standard, { depth, far: crownFar, least: crownLeast, below: CROWNS_BELOW_HIGH, color: (p, c) => green(p.x, p.z, c, 0.07), chunked });
    }
    this.buildBrush(shrubMat, (b, c) => {
      // A stretch of one kind, then of another: grey dogwood, hawthorn's dark green, and here and there sumac on the turn.
      green(b.x, b.z, c, b.kind > 0.72 ? 0.16 : 0.01);
      if (b.kind < 0.4) c.multiply(tint.setRGB(1.06, 1.0, 1.35));
      else c.multiplyScalar(0.92);
    });
  }

  /** The county's brush (world/country/brush.ts): one batch to a cell, the leaves' shrubs, casting no shadow of its own as they do not. */
  private buildBrush(mat: THREE.Material, colour: (b: Brush, c: THREE.Color) => void): void {
    const cells = new Map<string, Brush[]>();
    for (const b of countyBrush(this.world.layout)) {
      const key = spatialKey(b.x, b.z, this.chunk / 2);
      const cell = cells.get(key);
      if (cell) cell.push(b);
      else cells.set(key, [b]);
    }
    if (cells.size === 0) return;
    const near = broadleafGeometry('brush');
    const far = partOf(near, farVertices('brush'));
    const least = partOf(near, farVertices('brush', true));
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    for (const cell of cells.values()) {
      const mesh = new PropBatch(near, mat, cell.length);
      mesh.name = 'county-brush';
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      cell.forEach((b, k) => {
        m.compose(new THREE.Vector3(b.x, b.y - 0.1, b.z), new THREE.Quaternion().setFromAxisAngle(up, b.rot), new THREE.Vector3(b.wide, b.high, b.wide));
        mesh.setMatrixAt(k, m);
        colour(b, c);
        mesh.setColorAt(k, c);
        box[0] = Math.min(box[0], b.x);
        box[1] = Math.min(box[1], b.z);
        box[2] = Math.max(box[2], b.x);
        box[3] = Math.max(box[3], b.z);
      });
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      this.lods.push({ mesh, near, far, box, below: CROWNS_BELOW_HIGH, beyond: false, least, brushBelow: partOf(near, farVertices('brush', 'core')), gone: BRUSH_GONE });
    }
  }

  /**
   * Pinewood's pines and the valley's (world/country/lakeland.ts): one model each (trunk and seven skirts of needles, one
   * material, one instanced draw per cell), the tint of each its own, its top swaying in the wind (its foot does not) and
   * dissolving, like every foliage, within a couple of metres of the camera. The skirts are single cones, so both faces draw.
   */
  private buildPines(pines: number[]): void {
    const rng = new Rng(78);
    const boughs = assets.texture(CONIFER_ID) ?? null;
    const bark = boughs ? (assets.texture(PINE_BARK_ID) ?? null) : null;
    if (boughs && bark) {
      boughs.wrapS = boughs.wrapT = THREE.ClampToEdgeWrapping;
      boughs.anisotropy = 4;
    }
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, ...(bark ? { map: boughs, alphaTest: 0.4 } : {}) });
    fadeNearCamera(mat, { shared: this.windUniforms, pivot: new THREE.Vector4(0, 0, 0, PINE_H) }, !!bark);
    // A pine between the camera and what it frames dissolves whole (its skirts reach about 1.3 m past its axis where the camera looks through them).
    const fade = mat.onBeforeCompile;
    dissolveOccluder(mat, OCCLUDER_AXIS.pine, this.occUniforms, 0, PINE_REACH);
    const occ = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      fade.call(mat, shader, renderer);
      occ.call(mat, shader, renderer);
    };
    mat.customProgramCacheKey = () => 'gta7-pine';
    patchPine(mat, bark);
    const depth = bark ? pineDepthMaterial(boughs, bark) : pineDepthMaterial();
    const tint = new THREE.Color();
    // In cells of half the usual side: a batch is drawn whole (the camera's frustum and the sun's shadow take the batch or leave
    // it) and a pine is a hundred triangles, so the forest's batches are kept to a few hundred pines.
    const cells = new Map<string, number[]>();
    for (const i of pines) {
      const p = this.world.layout.props[i]!;
      const key = spatialKey(p.x, p.z, this.chunk / 2);
      let cell = cells.get(key);
      if (!cell) cells.set(key, (cell = []));
      cell.push(i);
    }
    const geo = bark ? coniferGeometry() : pineGeometry();
    const far = bark ? boundedAs(coniferGeometry(true), geo) : undefined;
    for (const cell of cells.values()) {
      this.makeInstanced(geo, mat, cell, PropsView.standard, {
        color: (_p, c) => {
          c.setRGB(1, 1, 1).lerp(tint.setHSL(0.37 + rng.range(-0.04, 0.03), rng.range(0.3, 0.5), rng.range(0.4, 0.52)), 0.3);
          if (bark) c.multiplyScalar(1.3).multiply(tint.setRGB(1, 1, 0.88));
        },
        chunked: true,
        depth,
        ...(far ? { far, below: 'far' as const } : {}),
      });
    }
  }

  /**
   * Les Collines County's farm props (world/country/farms.ts; the silos, bins and the windpump are the farms' own drawing,
   * render/country/farms.ts): fences, the propane tank, the scarecrows and the bale stacks, and the cows, which nod
   * as they graze (their heads turned about the neck by the foliage's clock). Few and small, spread over the county's
   * four farms: one batch each, not one per cell.
   */
  private buildFarmProps(get: (k: PropKind) => number[]): void {
    const painted = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8 });
    const one = { chunked: true } as const;
    this.makeInstanced(farmFenceGeometry(), painted, get('fence'), PropsView.standard, one);
    this.makeInstanced(propaneGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.4, metalness: 0.2 }), get('propane'), PropsView.standard, one);
    this.makeInstanced(scarecrowGeometry(), painted, get('scarecrow'), PropsView.standard, one);
    const bale = new THREE.MeshStandardMaterial({ map: baleTexture(), roughness: 0.95 });
    this.makeInstanced(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), bale, get('bale'), (p, m) => m.compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot), new THREE.Vector3(p.w, p.h, p.d)), one);
    const hide = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: cowTexture(), roughness: 0.85 });
    const time = this.windUniforms.uWindTime;
    hide.onBeforeCompile = (shader) => {
      shader.uniforms.uCowTime = time;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uCowTime;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  float ph = 0.0;
  #ifdef USE_INSTANCING
  ph = instanceMatrix[ 3 ].x * 0.37 + instanceMatrix[ 3 ].z * 0.61;
  #endif
  // Head down to graze for a while, up to chew, down again; only what is forward of the neck turns.
  float graze = smoothstep( -0.2, 0.6, sin( uCowTime * 0.23 + ph ) ) * 0.8 + 0.08 * sin( uCowTime * 2.1 + ph );
  float a = graze * smoothstep( ${COW_NECK.z.toFixed(2)} - 0.1, ${COW_NECK.z.toFixed(2)} + 0.1, position.z );
  vec3 q = transformed - vec3( 0.0, ${COW_NECK.y.toFixed(2)}, ${COW_NECK.z.toFixed(2)} );
  transformed = vec3( q.x, q.y * cos( a ) - q.z * sin( a ), q.y * sin( a ) + q.z * cos( a ) ) + vec3( 0.0, ${COW_NECK.y.toFixed(2)}, ${COW_NECK.z.toFixed(2)} );
}`,
      );
    };
    hide.customProgramCacheKey = () => 'gta7-cow';
    const coats = [0xffffff, 0xffffff, 0xb07a48, 0x2a2624];
    this.makeInstanced(cowGeometry(), hide, get('cow'), PropsView.standard, { ...one, color: (p, c) => c.setHex(coats[p.color]!) });
  }

  /**
   * Les Collines County's roadside furniture (world/country/oddities.ts): its mailboxes and hand-painted signs, every make of them
   * one batch (render/country/roadside.ts), each instance naming its own shape in `aPick`: the vertices of every other shape
   * are sent off the screen. They cast no shadow, which would be every shape's at every instance. A car knocks one over.
   */
  private buildRoadside(items: number[]): void {
    const { texture, blank, bands } = roadsideAtlas();
    const geo = roadsideGeometry(blank, bands);
    geo.setAttribute('aPick', new THREE.InstancedBufferAttribute(Float32Array.from(items, (pi) => this.world.layout.props[pi]!.color), 1));
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: texture, roughness: 0.85 });
    mat.name = 'roadside';
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aShape;\nattribute float aPick;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nif ( aShape != aPick ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );');
    };
    mat.customProgramCacheKey = () => 'gta7-roadside';
    // The contact-shadow pass draws a batch with the normal override, which would not hide the other shapes.
    mat.userData.contactShadow = false;
    this.makeInstanced(geo, mat, items, PropsView.standard, { chunked: true, shadow: false });
  }

  /**
   * The corn maze's walls: one instance of ten stalks' cross-cards per segment, alpha-tested on the leaves' program and
   * swaying from the ground up (still on Low and software, where the wind is off). A car lays a segment flat (breakProp).
   */
  private buildCorn(corn: number[]): void {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: cornTexture(), alphaTest: 0.5, roughness: 0.86 });
    mat.name = 'corn';
    fadeNearCamera(mat, { shared: this.windUniforms, pivot: new THREE.Vector4(0, 0, 0, CORN_H) });
    mat.customProgramCacheKey = () => 'gta7-foliage-leaves';
    this.makeInstanced(cornGeometry(), mat, corn, PropsView.standard, { color: (p, c) => c.setRGB(0.92 + (p.color % 7) * 0.012, 0.95 + (p.color % 5) * 0.01, 0.9) });
  }

  /**
   * Headstones, one batch per shape: six by a hash of the place, the epitaph stones their own. The old ones are of marble,
   * granite, brownstone or slate, lean a little, have sunk, and wear a name; the epitaph stones wear their line.
   */
  private buildHeadstones(stones: number[]): void {
    const { epitaphs } = attractionOf(this.world.layout, 'cemetery').anchors;
    const own = new Map(epitaphs.map((e, k) => [e.prop, k]));
    const letters = headstoneLetters(EPITAPHS);
    const old = lettered(weathered(1, 0.9, false), letters, false);
    const polished = lettered(weathered(0.25, 0.3, false), letters, true);
    old.name = 'headstones';
    polished.name = 'headstones-polished';
    const unit = (p: Prop, salt: number) => (hashInts(Math.round(p.x * 10), Math.round(p.z * 10), salt) >>> 0) / 4294967296;
    const shape = (i: number) => (own.has(i) ? HEADSTONE_SHAPES - 1 : Math.floor((unit(this.world.layout.props[i]!, 1) ** 1.35) * (HEADSTONE_SHAPES - 1)));
    const lean = new THREE.Matrix4();
    const leaning = (p: Prop, m: THREE.Matrix4) => {
      PropsView.standard(p, m);
      const [a, b] = [unit(p, 2) - 0.5, unit(p, 3) - 0.5];
      m.multiply(lean.makeTranslation(0, -0.07 * unit(p, 4), 0));
      m.multiply(lean.makeRotationFromEuler(new THREE.Euler(a * Math.abs(a) * 0.42, (unit(p, 5) - 0.5) * 0.1, b * Math.abs(b) * 0.36)));
      m.multiply(lean.makeScale(0.88 + 0.12 * unit(p, 6), 0.78 + 0.22 * unit(p, 7), 1));
    };
    const STONES = [[0.5, 0.49, 0.45], [0.58, 0.57, 0.53], [0.4, 0.39, 0.37], [0.36, 0.29, 0.22], [0.24, 0.25, 0.26]] as const;
    for (let k = 0; k < HEADSTONE_SHAPES; k++) {
      const list = stones.filter((i) => shape(i) === k);
      if (!list.length) continue;
      const last = k === HEADSTONE_SHAPES - 1;
      const geo = headstoneGeometry(k);
      geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(list.map((i) => (last ? HEADSTONE_NAMES + own.get(i)! : Math.floor(unit(this.world.layout.props[i]!, 8) * HEADSTONE_NAMES)))), 1));
      this.makeInstanced(geo, last ? polished : old, list, last ? PropsView.standard : leaning, {
        color: (p, c) => {
          if (last) return void c.setScalar(1);
          const s = STONES[Math.floor(unit(p, 9) ** 1.4 * STONES.length)]!;
          c.setRGB(s[0], s[1], s[2]).multiplyScalar(0.9 + 0.25 * unit(p, 10));
        },
      });
    }
  }

  private buildPalms(palms: number[]): void {
    const rng = new Rng(78);
    const trunk = new THREE.MeshStandardMaterial({ color: 0xb29875, vertexColors: true, roughness: 0.95 });
    dissolveOccluder(trunk, OCCLUDER_AXIS.palm, this.occUniforms, PALM_OCC_BEND);
    const lean = (p: Prop, m: THREE.Matrix4) => palmMatrix(p, m);
    const frondMap = assets.texture(PALM_FROND_ID);
    const barkMap = assets.texture(`${PALM_BARK_ID}.albedo`);
    if (frondMap && barkMap) {
      frondMap.wrapS = frondMap.wrapT = THREE.ClampToEdgeWrapping;
      frondMap.anisotropy = 4;
      trunk.color.set(0xffffff);
      trunk.color.multiplyScalar(1.9);
      trunk.map = barkMap;
      trunk.normalMap = assets.texture(`${PALM_BARK_ID}.normal`) ?? null;
      const bark = palmBarkTrunkGeometry();
      this.makeInstanced(bark, trunk, palms, lean, { far: boundedAs(palmBarkTrunkGeometry(true), bark) });
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: frondMap, alphaTest: 0.36, roughness: 0.62, side: THREE.DoubleSide });
      mat.name = 'palm-crown';
      fadeNearCamera(mat, { shared: this.windUniforms, pivot: new THREE.Vector4(PALM_CROWN[0], PALM_CROWN[1], PALM_CROWN[2], 3) }, true);
      mat.customProgramCacheKey = () => 'gta7-foliage-palm-crown';
      const crown = palmCrownGeometry();
      this.makeInstanced(crown, mat, palms, lean, {
        far: boundedAs(palmCrownGeometry(true), crown),
        color: (_p, c) => c.setHSL(0.23 + rng.range(-0.03, 0.03), 0.42, rng.range(0.6, 0.72)).multiplyScalar(1.2),
      });
      return;
    }
    this.makeInstanced(palmTrunkGeometry(), trunk, palms, lean);
    const frondMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.84, side: THREE.DoubleSide });
    frondMat.name = 'palm-fronds';
    // The fronds sway more the further they reach from the crown (3 m to full sway).
    fadeNearCamera(frondMat, { shared: this.windUniforms, pivot: new THREE.Vector4(PALM_CROWN[0], PALM_CROWN[1], PALM_CROWN[2], 3) });
    frondMat.customProgramCacheKey = () => 'gta7-foliage-fronds';
    this.makeInstanced(palmFrondsGeometry(), frondMat, palms, lean, {
      color: (_p, c) => c.setHSL(0.25 + rng.range(-0.025, 0.025), 0.48, rng.range(0.29, 0.37)),
    });
  }

  /**
   * Where a lamp's light pool may lie: the deck or headland its pole stands on, else the land (not the sea or the
   * sloping beach, which lie below it). The pool is a flat sheet at the pole's foot, so past that it
   * would hang in the air.
   */
  poolClip(p: { x: number; z: number }): Rect {
    const L = this.world.layout;
    if (L.shape) {
      // On a plan the shore runs any way: as far along each axis as there is ground (or a bridge) under it.
      const dry = (dx: number, dz: number) => {
        let d = 0;
        while (d < 16 && this.world.groundHeight(p.x + dx * d, p.z + dz * d) > -0.3) d += 0.5;
        return d;
      };
      return { minX: p.x - dry(-1, 0), minZ: p.z - dry(0, -1), maxX: p.x + dry(1, 0), maxZ: p.z + dry(0, 1) };
    }
    const deck = L.decks.find((d) => inPlanRect(d.frame, d.rect, p.x, p.z));
    if (deck) return worldBounds(deck.frame, deck.rect);
    const head = L.headlands.flatMap((h) => h.rects).find((r) => rectContains(r, p.x, p.z));
    if (head) return head;
    const b = L.bounds;
    const clip = { minX: b.landMinX, minZ: b.landMinZ, maxX: b.beachStartX, maxZ: b.landMaxZ };
    // Short of the water beside it: the canal next to a sidewalk, a cove or basin next to a quay.
    for (const r of L.water.flatMap((w) => w.rects)) {
      if (p.z >= r.minZ && p.z <= r.maxZ) {
        if (r.minX >= p.x) clip.maxX = Math.min(clip.maxX, r.minX);
        else if (r.maxX <= p.x) clip.minX = Math.max(clip.minX, r.maxX);
      }
      if (p.x >= r.minX && p.x <= r.maxX) {
        if (r.minZ >= p.z) clip.maxZ = Math.min(clip.maxZ, r.minZ);
        else if (r.maxZ <= p.z) clip.minZ = Math.max(clip.minZ, r.maxZ);
      }
    }
    return clip;
  }

  private buildLamps(lamps: number[]): void {
    // Cast base, tapered pole with collars and an arm curving up and out to the back of the head (furniture.ts).
    const pole = lampPoleGeometry(LAMP_HEAD);
    const poleFar = boundedAs(lampPoleGeometry(LAMP_HEAD, true), pole);
    // The pole, its head and its lens dissolve together, all by the pole's axis.
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a4d4c, vertexColors: true, roughness: 0.62, metalness: 0.35 });
    dissolveOccluder(poleMat, OCCLUDER_AXIS.lamp, this.occUniforms);
    // The drawn pole and head cast no shadow: a low-poly stand-in does (shadowProxies), one draw per cell.
    this.makeInstanced(pole, poleMat, lamps, PropsView.standard, { shadow: false, far: poleFar });
    this.shadowProxies(lampShadowGeometry(LAMP_HEAD), poleMat, lamps, PropsView.standard);
    // The cobra head: a low dome 0.78 m long and 0.36 m wide on a closed rim, the lens set into its underside.
    const head = lampHeadGeometry(LAMP_HEAD);
    const headMat = new THREE.MeshStandardMaterial({ color: 0x6b6e6d, vertexColors: true, roughness: 0.55, metalness: 0.4 });
    dissolveOccluder(headMat, OCCLUDER_AXIS.lamp, this.occUniforms);
    this.makeInstanced(head, headMat, lamps, PropsView.standard, { shadow: false, far: boundedAs(lampHeadGeometry(LAMP_HEAD, true), head) });
    const lens = lampLensGeometry(LAMP_HEAD);
    dissolveOccluder(this.bulbMat, OCCLUDER_AXIS.lamp, this.occUniforms);
    this.makeInstanced(lens, this.bulbMat, lamps, PropsView.standard, { shadow: false });
    const pool = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    // Per pool: the world rectangle (min x, min z, max x, max z) outside which it draws nothing (poolClip).
    const clip = new Float32Array(lamps.length * 4);
    lamps.forEach((pi, k) => {
      const r = this.poolClip(this.world.layout.props[pi]!);
      clip.set([r.minX, r.minZ, r.maxX, r.maxZ], k * 4);
    });
    pool.setAttribute('aClip', new THREE.InstancedBufferAttribute(clip, 4));
    // On a rise (the path up Azur Point's bluff, world/terrain.ts) a pool lies along the slope under it.
    const rises = this.world.layout.rises;
    const up = new THREE.Vector3(0, 1, 0);
    this.makeInstanced(pool, this.poolMat, lamps, (p, m) => {
      const fx = Math.sin(p.rot);
      const fz = Math.cos(p.rot);
      const r = LAMP_HEAD.reach * p.scale;
      const x = p.x + fx * r;
      const z = p.z + fz * r;
      const h = (dx: number, dz: number) => riseAt(rises, x + dx, z + dz);
      const slope = new THREE.Quaternion().setFromUnitVectors(up, new THREE.Vector3(h(-1, 0) - h(1, 0), 2, h(0, -1) - h(0, 1)).normalize());
      m.compose(new THREE.Vector3(x, p.y + 0.04 + h(0, 0) - riseAt(rises, p.x, p.z), z), slope, new THREE.Vector3(LAMP_POOL, 1, LAMP_POOL));
    }, { shadow: false, color: lampTint });
    // Each lamp's halo (LAMP_HALO), just under its bulb; a knocked-over lamp's goes dark (breakProp). Then the lanterns'.
    const lanterns = this.world.parkLamps;
    const walls = wallLamps(this.world.layout);
    const count = lamps.length + lanterns.length + walls.length;
    if (count === 0) return;
    this.buildLanternPools(pool);
    const haloPos = new Float32Array(count * 3);
    const lampTints = new Float32Array(count * 3).fill(1);
    lanterns.forEach((p, k) => haloPos.set([p.x, p.y + PARK_LAMP.light, p.z], (lamps.length + k) * 3));
    walls.forEach((p, k) => haloPos.set([p.x, p.y, p.z], (lamps.length + lanterns.length + k) * 3));
    lamps.forEach((pi, k) => {
      haloPos.set(placed(this.world.layout.props[pi]!, 0, LAMP_HALO_Y, LAMP_HEAD.reach), k * 3);
      this.lampHaloIndex.set(pi, k);
    });
    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
    haloGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage));
    const tint = new THREE.Color();
    lamps.forEach((pi, k) => {
      lampTint(this.world.layout.props[pi]!, tint);
      lampTints.set([tint.r, tint.g, tint.b], k * 3);
    });
    haloGeo.setAttribute('aLampTint', new THREE.BufferAttribute(lampTints, 3));
    const halos = new THREE.Points(haloGeo, haloMaterial(null, LAMP_HALO));
    halos.name = 'lampHalos';
    halos.visible = false;
    this.group.add(halos);
    this.lampHalos = halos;
  }

  /** The lanterns' pools (world/parkLamps.ts): a street lamp's, as much smaller as they hang lower, taking the ground's own colour. */
  private buildLanternPools(plane: THREE.BufferGeometry): void {
    const lanterns = this.world.parkLamps;
    const geo = plane.clone();
    const clip = new Float32Array(lanterns.length * 4);
    const pools = new THREE.InstancedMesh(geo, this.poolMat, lanterns.length);
    const side = (LAMP_POOL * PARK_LAMP.light) / LAMP_HEAD.y;
    const at = new THREE.Matrix4();
    const c = new THREE.Color();
    const g = (x: number, z: number) => this.world.groundHeight(x, z);
    lanterns.forEach((p, k) => {
      const slope = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(g(p.x - 1, p.z) - g(p.x + 1, p.z), 2, g(p.x, p.z - 1) - g(p.x, p.z + 1)).normalize());
      pools.setMatrixAt(k, at.compose(new THREE.Vector3(p.x, p.y + 0.04, p.z), slope, new THREE.Vector3(side, 1, side)));
      pools.setColorAt(k, c.fromArray(LANTERN_POOL[p.on]));
      const r = this.poolClip(p);
      clip.set([r.minX, r.minZ, r.maxX, r.maxZ], k * 4);
    });
    geo.setAttribute('aClip', new THREE.InstancedBufferAttribute(clip, 4));
    pools.name = 'lantern-pools';
    pools.computeBoundingSphere();
    this.group.add(pools);
    this.lanternPools = pools;
  }

  private buildSignals(signals: number[]): void {
    const L = this.world.layout;
    // One model per style (signalStyle: a mast arm on an avenue, a bracket on a street, Dry Creek's span wire), the
    // heads' black and their borders' yellow in its vertex colours.
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.35 });
    dissolveOccluder(poleMat, OCCLUDER_AXIS.signal, this.occUniforms);
    zinc(poleMat);
    collapseSpares(poleMat, 'gta7-signal-pole');
    const depth = new THREE.MeshDepthMaterial();
    collapseSpares(depth, 'gta7-signal-depth');
    const styles = signals.map((i) => signalStyle(this.world.roads, L.props[i]!));
    for (const style of ['mast', 'bracket', 'span'] as const) {
      const own = signals.filter((_, k) => styles[k] === style);
      // A pole's second walk head faces the road to its approach's right: none at a T junction (walkAxes), and there it goes.
      const geo = signalGeometry(style);
      geo.setAttribute('aSpareOff', new THREE.InstancedBufferAttribute(Float32Array.from(own, (i) => (walkAxes(this.world.roads, L.props[i]!)[1] === null ? 1 : 0)), 1));
      this.makeInstanced(geo, poleMat, own, PropsView.standard, { depth, far: boundedAs(signalFarGeometry(style), geo) });
    }
    this.signalProps = signals.map((i) => L.props[i]!);
    this.signalPropIndex = signals;
    // Every signal's lenses, countdown digits and walk figures citywide in one draw: a few thousand quads cost the GPU
    // nothing, and one buffer keeps a changed light to a few floats. Each quad takes its signal's matrix (tracked with
    // the pole, whose refs entry exists by now, so it falls with it and a new game stands it up again).
    const byStyle = new Map((['mast', 'bracket', 'span'] as const).map((style) => [style, signalQuads(signalLayout(style))]));
    const quads = styles.map((style) => byStyle.get(style)!);
    const count = quads.reduce((n, q) => n + q.length, 0);
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.name = 'signal-lit';
    const place = new Float32Array(count * 4);
    const size = new Float32Array(count * 2);
    const lit = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage);
    const atlas = signalAtlas();
    const mat = new THREE.MeshBasicMaterial({ map: atlas });
    mat.name = 'signal-lit';
    dissolveOccluder(mat, OCCLUDER_AXIS.signal, this.occUniforms);
    litQuads(mat, this.litColors, this.litDots);
    mat.userData.contactShadow = false;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.name = 'signal-lit';
    mesh.castShadow = false;
    mesh.userData.propIndices = signals;
    // The quads stand round their signal's foot, not on the unit quad: its sphere is theirs.
    const reach = new THREE.Box3();
    const m = new THREE.Matrix4();
    const halos: number[] = [];
    const facing: number[] = [];
    const feet: number[] = [];
    let at = 0;
    signals.forEach((pi, k) => {
      const p = L.props[pi]!;
      PropsView.standard(p, m);
      const base = m.clone();
      // A walk head facing no crosswalk (a T junction's) stays blank, and so does the back of an arm's head where no
      // traffic comes from the other way (a T junction's stem).
      const crosses = walkAxes(this.world.roads, p);
      const opposite = hasOpposite(this.world.roads, p);
      const blank = quads[k]!.map((q) => ((q.role.kind === 'walk' || q.role.kind === 'walkCount') && crosses[q.role.walk] === null) || (q.back && !opposite));
      this.signalSlots.push({ first: at, roles: quads[k]!.map((q) => q.role), blank, halo: halos.length / 3, lenses: quads[k]!.filter((q) => q.role.kind === 'lens').length, pole: this.refs.get(pi)![0]!.mesh, shown: true });
      for (const q of quads[k]!) {
        if (q.role.kind !== 'lens') continue;
        halos.push(...placed(p, ...q.at));
        facing.push(Math.sin(p.rot + q.turn), 0, Math.cos(p.rot + q.turn));
        feet.push(p.x, p.y, p.z);
      }
      for (const [j, q] of quads[k]!.entries()) {
        place.set([q.at[0], q.at[1], q.at[2], q.turn], at * 4);
        size.set(blank[j] ? [0, 0] : [q.w, q.h], at * 2);
        reach.expandByPoint(new THREE.Vector3(...q.at));
        mesh.setMatrixAt(at, base);
        this.refs.get(pi)?.push({ mesh, index: at, base });
        at++;
      }
    });
    geo.setAttribute('aQuad', new THREE.InstancedBufferAttribute(place, 4));
    geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 2));
    this.signalSizes = size.slice();
    geo.setAttribute('aLit', lit);
    geo.boundingSphere = reach.getBoundingSphere(new THREE.Sphere());
    geo.boundingSphere.radius += 0.5;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    this.group.add(mesh);
    this.signalLit = mesh;
    this.signalKeys = new Float64Array(signals.length).fill(-1);
    this.signalNext = new Float64Array(signals.length);
    this.signalOffsets = Float64Array.from(signals, (pi) => this.world.roads.nodes[this.world.layout.props[pi]!.node!]!.offset);
    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(halos), 3));
    haloGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(halos.length), 3).setUsage(THREE.DynamicDrawUsage));
    haloGeo.setAttribute('aLampTint', new THREE.BufferAttribute(new Float32Array(halos.length).fill(1), 3));
    haloGeo.setAttribute('aFacing', new THREE.BufferAttribute(new Float32Array(facing), 3));
    haloGeo.setAttribute('aFoot', new THREE.BufferAttribute(new Float32Array(feet), 3));
    const glow = new THREE.Points(haloGeo, haloMaterial(signalGlowTexture(atlas), SIGNAL_HALO, this.occUniforms));
    glow.name = 'signalHalos';
    glow.visible = false;
    this.group.add(glow);
    this.signalHalos = glow;
  }

  /** What signal `i` shows at sim time `t`: the one scratch show, rewritten for each (read it before the next). */
  private showOf(i: number, t: number): SignalShow {
    if (this.brokenSignals.has(this.signalPropIndex[i]!)) return DARK_SIGNAL;
    return signalShow(this.world.roads, this.signalProps[i]!, t, this.scratch);
  }

  /**
   * Signal `i`'s lens `k` (0 red, 1 yellow, 2 green) of head `head` (0 the head on its pole): where it is drawn (world
   * space) and the colour it shows now (tests).
   */
  signalLens(i: number, head: number, k: number): { at: THREE.Vector3; color: THREE.Color } {
    const mesh = this.signalLit!;
    const slot = this.signalSlots[i]!;
    const q = slot.first + slot.roles.findIndex((r) => r.kind === 'lens' && r.head === head && r.k === k);
    const place = mesh.geometry.getAttribute('aQuad');
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(q, m);
    const at = new THREE.Vector3(place.getX(q), place.getY(q), place.getZ(q)).applyMatrix4(m);
    return { at, color: this.litColors[mesh.geometry.getAttribute('aLit').getY(q)]!.clone() };
  }

  /** The docks' fences (city/chainLink.ts): the wire casts no shadow, only what holds it up. All in one place: a batch each, not one per cell. */
  private buildChainLink(list: number[]): void {
    const kind = (i: number) => this.world.layout.props[i]!.color;
    const [frame, wire] = [chainFrameMaterial(), chainWireMaterial()];
    for (const gate of [false, true]) {
      const own = list.filter((i) => (kind(i) === FENCE_GATE) === gate);
      this.makeInstanced(chainFrameGeometry(gate), frame, own, PropsView.standard, { chunked: true });
      this.makeInstanced(chainWireGeometry(gate), wire, own, PropsView.standard, { shadow: false, chunked: true });
    }
    this.makeInstanced(noticeGeometry(), noticeMaterial(), list.filter((i) => kind(i) === FENCE_NOTICE), PropsView.standard, { shadow: false, chunked: true });
  }

  /**
   * The docks' containers (city/container.ts), the length turned along the prop's long side and scaled to its box, one
   * instanced batch per cell. By their place, half of them show their doors to the other end.
   */
  private buildContainers(list: number[]): void {
    const light = dockLight(this.world.layout);
    const geo = containerGeometry();
    geo.setAttribute('aBoxRow', new THREE.InstancedBufferAttribute(Float32Array.from(list, (i) => light.row.get(i)!), 1));
    this.makeInstanced(geo, containerMaterial(light), list, (p, m) => void boxMatrix(p, isTurned(p), m), { color: (p, c) => c.setHex(containerPaint(p.color)) });
  }

  private buildFountain(p: Prop): void {
    const block = this.world.layout.blocks.find((b) => inPlanRect(b.frame, b.rect, p.x, p.z));
    const g = buildFountain(fountainKind(block?.zone ?? ''), this.windUniforms.uWindTime, this.fountainLight);
    g.position.set(p.x, p.y, p.z);
    this.group.add(g);
  }

  /** The lighthouse's light; the tower is the city's (city/lighthouse.ts). */
  private buildLighthouse(p: Prop): void {
    // Two opposite beams in one mesh: open cones from the lantern (apex) out along local +-X.
    const cone = new THREE.ConeGeometry(5, BEAM_LENGTH, 16, 1, true);
    cone.translate(0, -BEAM_LENGTH / 2, 0);
    cone.rotateZ(Math.PI / 2);
    const beamGeo = mergeGeometries([cone, cone.clone().rotateY(Math.PI)], false);
    if (!beamGeo) throw new Error('mergeGeometries failed');
    // Only the near side of each cone draws (FrontSide): no double layer and no disc seen end-on.
    const beamMat = new THREE.ShaderMaterial({
      vertexShader: BEAM_VS,
      fragmentShader: BEAM_FS,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uNight: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(0xfff1c8) } }]),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      fog: true,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.name = 'lighthouseBeam';
    beam.position.set(p.x, p.y + LAMP_Y, p.z);
    beam.visible = false;
    this.lighthouseBeam = beam;
    // A halo round the lantern; bright lights carry through the haze, so it is not fogged. It falls off
    // like haze round a lamp, to nothing with no edge: the common glow is a disc at this size.
    const glowMat = new THREE.SpriteMaterial({ map: radialTexture((u) => (1 - u) ** 3), color: GLOW_COLOR, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0 });
    const glow = new THREE.Sprite(glowMat);
    glow.name = 'lighthouseGlow';
    glow.position.set(p.x, p.y + LAMP_Y, p.z);
    glow.scale.set(11, 11, 1);
    glow.visible = false;
    // It flares as a beam sweeps across the viewer (end-on the beam itself is edge-on and unseen).
    glow.onBeforeRender = (_r, _s, camera) => {
      const e = camera.matrixWorld.elements;
      const dx = e[12]! - glow.position.x;
      const dz = e[14]! - glow.position.z;
      const r = beam.rotation.y;
      // Local +-X turned by r about Y points along +-(cos r, -sin r).
      const along = Math.abs(dx * Math.cos(r) - dz * Math.sin(r)) / (Math.hypot(dx, dz) || 1);
      glowMat.color.copy(GLOW_COLOR).multiplyScalar(1 + 2 * smoothstep(0.94, 1, along));
    };
    this.lighthouseGlow = glow;
    this.group.add(beam, glow);
  }

  private buildFerris(p: Prop): void {
    const R = FERRIS_R;
    const hubY = p.y + FERRIS_HUB;
    const steel = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4, metalness: 0.5 });
    const wheel = new THREE.Group();
    // The braced rims, spokes and hub, and the axle out to the A-frames' legs (setPieceModels.ts).
    const rim = new THREE.Mesh(ferrisWheelGeometry(R, FERRIS_LEG_Z + 0.3), steel);
    rim.castShadow = true;
    wheel.add(rim);
    const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(FERRIS_BULB_R, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), FERRIS_LIGHTS);
    lights.name = 'ferrisLights';
    const haloPos = new Float32Array(FERRIS_LIGHTS * 3);
    for (let i = 0; i < FERRIS_LIGHTS; i++) {
      const a = (i / FERRIS_LIGHTS) * Math.PI * 2;
      const side = i % 2 === 0 ? 1 : -1;
      this.tmpM.makeTranslation(Math.cos(a) * R, Math.sin(a) * R, side * FERRIS_BULB_Z);
      lights.setMatrixAt(i, this.tmpM);
      lights.setColorAt(i, new THREE.Color(0x222222));
      // The halo sits at the bulb's outer face, so the tube behind does not cut into it.
      haloPos.set([Math.cos(a) * R, Math.sin(a) * R, side * (FERRIS_BULB_Z + FERRIS_BULB_R)], i * 3);
    }
    wheel.add(lights);
    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
    haloGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(FERRIS_LIGHTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    haloGeo.setAttribute('aLampTint', new THREE.BufferAttribute(new Float32Array(FERRIS_LIGHTS * 3).fill(1), 3));
    const halos = new THREE.Points(haloGeo, haloMaterial(null, FERRIS_HALO));
    halos.name = 'ferrisHalos';
    wheel.add(halos);
    wheel.position.set(p.x, hubY, p.z);
    wheel.rotation.y = p.rot;
    this.group.add(wheel);
    const gondolas = new THREE.InstancedMesh(gondolaGeometry(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5 }), 16);
    for (let i = 0; i < 16; i++) gondolas.setColorAt(i, new THREE.Color().setHSL(i / 16, 0.7, 0.55));
    gondolas.castShadow = true;
    this.group.add(gondolas);
    // A-frame supports: each leg straight from the hub through x = +-FERRIS_LEG_X at the prop's y, beside the deck, and on
    // down to the seabed (StaticWorld stands a post round it where it meets the water).
    const rise = hubY - p.y;
    const sink = p.y - SEABED_Y;
    const out = FERRIS_LEG_X * (1 + sink / rise);
    const legMesh = new THREE.Mesh(ferrisLegsGeometry(out, sink, rise, FERRIS_LEG_Z), steel);
    legMesh.name = 'ferrisLegs';
    legMesh.position.set(p.x, p.y, p.z);
    legMesh.rotation.y = p.rot;
    legMesh.castShadow = true;
    this.group.add(legMesh);
    // The cabins ride a circle of FERRIS_R about the hub, whichever way the wheel has turned, and hang from their pivots (the
    // geometry's centre is 1.27 m below it): one bound for every position.
    gondolas.geometry.computeBoundingSphere();
    gondolas.boundingSphere = new THREE.Sphere(new THREE.Vector3(p.x, hubY, p.z), FERRIS_R + gondolas.geometry.boundingSphere!.center.length() + gondolas.geometry.boundingSphere!.radius);
    this.ferris = { wheel, gondolas, lights, halos, x: p.x, y: hubY, z: p.z, rot: p.rot };
  }

  /** A moored cabin cruiser on the hull and cabin the sim's colliders use (boatBodies.ts). */
  private buildBoat(p: Prop): void {
    const g = mooredCruiser(p.color, paletteMaterial());
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = p.rot + Math.PI / 2;
    this.group.add(g);
  }

  /** The big billboards' printed faces and their steel (rims and legs), each kept in the world until buildBoards. */
  private readonly boardFaces: THREE.BufferGeometry[] = [];
  private readonly boardSteel: THREE.BufferGeometry[] = [];

  /** One board: `ad` printed on both faces of a panel of w by h and `thick`, its middle `y` over the foot, on `legs`. */
  private addBoard(at: { x: number; y: number; z: number; rot: number }, w: number, h: number, y: number, ad: number, legs: THREE.BufferGeometry[], steel: number, thick = 0.3): void {
    const m = new THREE.Matrix4().makeRotationY(at.rot).setPosition(at.x, at.y, at.z);
    const panel = box(w, h, thick, 0, y, 0).toNonIndexed();
    // A box's faces run +x, -x, +y, -y, +z, -z, six vertices each: the last two carry the print, the rest is the rim.
    const part = (from: number, to: number): THREE.BufferGeometry => {
      const g = new THREE.BufferGeometry();
      for (const [name, attr] of Object.entries(panel.attributes)) g.setAttribute(name, new THREE.Float32BufferAttribute((attr.array as Float32Array).slice(from * attr.itemSize, to * attr.itemSize), attr.itemSize));
      return g;
    };
    const faces = part(24, 36);
    const uv = faces.getAttribute('uv');
    const [u0, v0, u1, v1] = adUv(ad);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
    this.boardFaces.push(faces.applyMatrix4(m));
    const frame = merged([part(0, 24), ...legs]).applyMatrix4(m);
    const c = new THREE.Color(steel);
    frame.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: frame.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3));
    this.boardSteel.push(frame);
  }

  private addBillboard(p: Prop, k: number): void {
    // The posts end inside it: through a thinner one they stood before the print, on both faces.
    this.addBoard(p, 12, 6, 8.2, k, [cyl(0.25, 0.3, 9, 8, -4.5, 0, 0), cyl(0.25, 0.3, 9, 8, 4.5, 0, 0), box(11, 0.3, 0.3, 0, 4.6, 0)], 0x55585e, BOARD_THICK);
  }

  /** Every billboard of the map, on its roof or on its posts, in two draws: seven each for some forty of them was a sixth of a street view. */
  private buildBoards(): void {
    const ads = adsTexture();
    const print = new THREE.MeshStandardMaterial({ map: ads, emissiveMap: ads, emissive: 0xffffff, emissiveIntensity: 0.15, roughness: 0.6 });
    this.adMaterials.push(print);
    const steel = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.4 });
    for (const [name, parts, mat] of [['billboard-ads', this.boardFaces, print], ['billboard-steel', this.boardSteel, steel]] as const) {
      const mesh = new THREE.Mesh(merged(parts), mat);
      mesh.name = name;
      mesh.castShadow = true;
      this.group.add(mesh);
    }
  }

  private readonly adMaterials: THREE.MeshStandardMaterial[] = [];

  private buildRoofProps(): void {
    // A landmark's roof is the crown's (render/city/landmarks.ts): the layout's units and antennas stood where the crown rises (on tower 307 a 7.5 m antenna in a pyramid whose surface is 5.8 m up there).
    const crowned = new Set(landmarkTowers(this.world.layout).map((l) => l.id));
    const all = this.world.layout.buildings.filter((b) => !crowned.has(b.id)).flatMap(({ frame, roofProps }) => roofProps.map((r) => ({ ...r, x: worldX(frame, r.x, r.z), z: worldZ(frame, r.x, r.z), rot: r.rot + frame.rot })));
    // A dozen boxes to a block: cells of twice the usual side, half the draws.
    const side = this.chunk * 2;
    const ac = all.filter((r) => r.kind === 'ac');
    const tanks = all.filter((r) => r.kind === 'tank');
    const antennas = all.filter((r) => r.kind === 'antenna');
    const boards = all.filter((r) => r.kind === 'billboard');
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: typeof all, scaleY = true, chunked = false): THREE.InstancedMesh | null => {
      if (list.length === 0) return null;
      if (!chunked) {
        const cells = new Map<string, typeof all>();
        for (const r of list) {
          const key = spatialKey(r.x, r.z, side);
          let cell = cells.get(key);
          if (!cell) cells.set(key, cell = []);
          cell.push(r);
        }
        if (cells.size > 1) {
          let first: THREE.InstancedMesh | null = null;
          for (const cell of cells.values()) {
            const mesh = inst(geo, mat, cell, scaleY, true);
            first ??= mesh;
          }
          return first;
        }
      }
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((r, i) => {
        this.tmpM.compose(new THREE.Vector3(r.x, r.y, r.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.rot), new THREE.Vector3(r.w, scaleY ? r.h : 1, r.d));
        mesh.setMatrixAt(i, this.tmpM);
      });
      mesh.castShadow = true;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      return mesh;
    };
    inst(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ map: groundTexture('metal', 4), color: 0xb0b4b8, roughness: 0.6, metalness: 0.3 }), ac);
    inst(merged([cyl(0.5, 0.5, 0.8, 10), new THREE.ConeGeometry(0.55, 0.25, 10).translate(0, 0.92, 0), cyl(0.04, 0.04, 0.2, 4, 0.4, -0.2, 0)]), new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 }), tanks);
    inst(box(1, 1, 1, 0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.5, metalness: 0.6 }), antennas);
    if (antennas.length > 0) {
      const cells = new Map<string, typeof antennas>();
      for (const r of antennas) {
        const key = spatialKey(r.x, r.z, side);
        let cell = cells.get(key);
        if (!cell) cells.set(key, cell = []);
        cell.push(r);
      }
      const geometry = new THREE.SphereGeometry(0.35, 8, 6);
      for (const cell of cells.values()) {
        const lights = new THREE.InstancedMesh(geometry, this.antennaMat, cell.length);
        cell.forEach((r, i) => {
          this.tmpM.makeTranslation(r.x, r.y + r.h + 0.2, r.z);
          lights.setMatrixAt(i, this.tmpM);
        });
        lights.instanceMatrix.needsUpdate = true;
        lights.computeBoundingSphere();
        this.group.add(lights);
        this.antennaLights ??= lights;
      }
    }
    boards.forEach((r, k) => {
      this.addBoard(r, r.w, r.h, 1.6 + r.h / 2, k + 2, [box(0.2, 1.7, 0.2, -r.w / 3, 0.85, 0), box(0.2, 1.7, 0.2, r.w / 3, 0.85, 0)], 0x4a4d52);
    });
  }

  /**
   * The render-only dressing (dressing.ts): one instanced mesh per kind and cell, sharing one vertex-coloured material
   * (posters and the garage lamps' tubes have their own). Nothing here is tracked by breakProp or the occluders.
   */
  private buildDressing(items: readonly DressingItem[]): void {
    const builders: Record<DressingKind, () => THREE.BufferGeometry> = {
      umbrella: umbrellaGeometry, towel: towelGeometry, lounger: loungerGeometry, lifeguard: lifeguardGeometry, volleyball: volleyballGeometry, surfboard: surfboardGeometry,
      fence: fenceGeometry, mailbox: mailboxGeometry, shrub: shrubGeometry, planter: planterGeometry, wheelie: wheelieBinGeometry,
      rail: railGeometry, bollard: bollardGeometry,
      workbench: workbenchGeometry, toolwall: toolWallGeometry, shelving: () => shelvingGeometry(0.5), wallshelf: () => shelvingGeometry(0.26), tyres: tyreStackGeometry,
      tyrerack: tyreRackGeometry, drum: drumGeometry, chest: toolChestGeometry, jack: jackGeometry, poster: posterGeometry, lamphousing: lampHousingGeometry, lamptube: lampTubeGeometry,
    };
    const byKind = new Map<DressingKind, DressingItem[]>();
    for (const it of items) {
      let l = byKind.get(it.kind);
      if (!l) byKind.set(it.kind, l = []);
      l.push(it);
    }
    // Flat or small pieces cast no shadow map shadow; the flattest also stay out of the contact-shadow pass.
    const shadowless: ReadonlySet<DressingKind> = new Set(['towel', 'poster', 'lamptube', 'toolwall', 'fence', 'mailbox', 'planter', 'shrub', 'bollard', 'surfboard']);
    const noContact: ReadonlySet<DressingKind> = new Set(['towel', 'poster', 'lamptube', 'toolwall', 'fence']);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    const c = new THREE.Color();
    const c2 = new THREE.Color();
    // The yards' shrubs are the parks' bushes, leaf cards on the bushes' material, 1.2 m across and 0.9 m tall, as the lumps they replace.
    // They cast no contact shadow, as no foliage does: the contact pass redraws the frame's opaque draws with a normal material
    // that has neither the leaves' alpha test nor their near-camera dissolve (fadeNearCamera opts the material out), so a shrub
    // would enter it as 72 opaque cards, and a stand-in (the old lumps, drawn under the leaves) is one more batch in each of
    // the cells with yards, when the cap on prop batches has two to spare.
    const leafy = (k: DressingKind): boolean => k === 'shrub' && this.shrubMat !== null;
    for (const [kind, list] of byKind) {
      const geo = leafy(kind) ? scaledLeaves(broadleafGeometry('bush'), 0.55, 0.75, 0.55) : builders[kind]();
      if (leafy(kind)) geo.name = 'shrub';
      const mat = leafy(kind) ? this.shrubMat! : kind === 'poster' ? this.posterMat : kind === 'lamptube' ? this.tubeMat : this.dressMat;
      const cells = new Map<string, DressingItem[]>();
      for (const it of list) {
        const key = spatialKey(it.x, it.z, this.chunk);
        let cell = cells.get(key);
        if (!cell) cells.set(key, cell = []);
        cell.push(it);
      }
      const meshes: THREE.InstancedMesh[] = [];
      // A picket fence draws its cheaper run past the distance level, as a tree or lamp batch does, and so do the beach's
      // umbrellas and towels; what lies flat on the sand is not drawn from downtown at all.
      const coarse = kind === 'fence' ? fenceFarGeometry() : kind === 'umbrella' ? umbrellaGeometry(true) : kind === 'towel' ? towelGeometry(true) : kind === 'lounger' ? geo : null;
      const far = coarse && coarse !== geo ? boundedAs(coarse, geo) : coarse;
      const gone = kind === 'towel' || kind === 'lounger' ? DRESSING_GONE : undefined;
      for (const cell of cells.values()) {
        // The street planters' shrubs this cell's yard shrubs' batch draws (assignPlanters).
        const key = spatialKey(cell[0]!.x, cell[0]!.z, this.chunk);
        const extra = leafy(kind) ? this.planterInstances(this.planterDress.get(key) ?? [], geo) : [];
        const mesh = new PropBatch(geo, mat, cell.length + extra.length);
        mesh.userData.planterShrubs = extra.length;
        mesh.name = `dress-${kind}`;
        mesh.userData.dressing = kind;
        mesh.castShadow = !shadowless.has(kind);
        mesh.receiveShadow = kind !== 'lamptube';
        if (noContact.has(kind)) mesh.userData.contactShadow = false;
        cell.forEach((it, k) => {
          m.compose(new THREE.Vector3(it.x, it.y, it.z), q.setFromAxisAngle(up, it.rot), one);
          mesh.setMatrixAt(k, m);
          // Each shrub's green its own, by a hash of where it stands.
          if (leafy(kind)) c.setRGB(1, 1, 1).lerp(c2.setHSL(0.26 + (hashInts(Math.round(it.x * 10), Math.round(it.z * 10)) % 60) / 1000, 0.45, 0.36 + (hashInts(Math.round(it.z * 10), 7) % 10) / 100), 0.5);
          else c.setHex(it.color);
          mesh.setColorAt(k, c);
        });
        this.hostPlanters(mesh, cell.length, extra);
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        this.group.add(mesh);
        meshes.push(mesh);
        if (far) {
          const box = [Math.min(...cell.map((it) => it.x)), Math.min(...cell.map((it) => it.z)), Math.max(...cell.map((it) => it.x)), Math.max(...cell.map((it) => it.z))] as [number, number, number, number];
          this.lods.push({ mesh, near: geo, far, box, below: null, beyond: false, gone });
        }
      }
      this.dressing.set(kind, meshes);
    }
  }

  /** The batches that draw planter shrubs, after their own instances, and where the camera stood when they were last picked. */
  private readonly planterHosts: Array<{ mesh: THREE.InstancedMesh; own: number; shrubs: ReadonlyArray<{ m: THREE.Matrix4; c: THREE.Color }> }> = [];
  private readonly plantersAt = { x: Infinity, z: Infinity, zoom: 0 };
  /** The shrubs of the street planters by the cell batch that draws them, and which kind of batch it is (assignPlanters). */
  private readonly planterBush = new Map<string, PlanterSpot[]>();
  private readonly planterDress = new Map<string, PlanterSpot[]>();

  /**
   * Gives each street planter's shrub (CityView.planters: the shop and lobby fronts') to a batch of leaf cards that already
   * exists, the shrubs' own: the parks' bushes of its cell, else the yards' shrubs of its cell, else the nearest cell's
   * (seven of the fifteen cells with a planter have neither, in the downtown core, and a batch of their own each would be
   * seven over the cap on prop batches). A batch is culled by its bounds, which hold its planters' shrubs, so a camera in the
   * county or a street away from them draws none.
   */
  private assignPlanters(spots: readonly PlanterSpot[], bushes: readonly number[], items: readonly DressingItem[]): void {
    const cellOf = (x: number, z: number) => spatialKey(x, z, this.chunk);
    const bush = new Set(bushes.map((i) => cellOf(this.world.layout.props[i]!.x, this.world.layout.props[i]!.z)));
    const dress = new Set(items.filter((it) => it.kind === 'shrub').map((it) => cellOf(it.x, it.z)));
    const hosts = [...new Set([...bush, ...dress])].map((k) => [k, ...k.split(',').map(Number)] as const);
    for (const sp of spots) {
      const key = cellOf(sp.x, sp.z);
      let host = key;
      if (!bush.has(key) && !dress.has(key)) {
        const [i, j] = key.split(',').map(Number) as [number, number];
        let best = Infinity;
        for (const [k, hi, hj] of hosts) {
          const d = Math.hypot(hi! - i, hj! - j);
          if (d < best) {
            best = d;
            host = k;
          }
        }
      }
      const into = bush.has(host) ? this.planterBush : this.planterDress;
      let list = into.get(host);
      if (!list) into.set(host, list = []);
      list.push(sp);
    }
  }

  /** One instance matrix and green for each planter shrub of `spots`, for a batch whose geometry is `geo` (a bush's or a yard shrub's cards): 1.1 m along the planter's front, 0.55 m deep, 0.5 m tall, on the soil. */
  private planterInstances(spots: readonly PlanterSpot[], geo: THREE.BufferGeometry): Array<{ m: THREE.Matrix4; c: THREE.Color }> {
    if (!geo.boundingBox) geo.computeBoundingBox();
    const b = geo.boundingBox!;
    const size = b.getSize(new THREE.Vector3());
    const c0 = b.getCenter(new THREE.Vector3());
    const out: Array<{ m: THREE.Matrix4; c: THREE.Color }> = [];
    const tint = new THREE.Color();
    for (const sp of spots) {
      // The geometry's own long axis is x: turned so it runs along the planter, centred on its spot, its foot on the soil.
      const k = new THREE.Vector3(PLANTER_SHRUB.along / size.x, PLANTER_SHRUB.high / size.y, PLANTER_SHRUB.deep / size.z).multiplyScalar(0.9 + 0.2 * ((sp.hash * 13) % 1));
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(sp.x, sp.y, sp.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(sp.ux, sp.uz) - Math.PI / 2),
        k,
      );
      m.multiply(new THREE.Matrix4().makeTranslation(-c0.x, -b.min.y, -c0.z));
      out.push({ m, c: new THREE.Color(1, 1, 1).lerp(tint.setHSL(0.26 + sp.hash * 0.05, 0.45, 0.34 + ((sp.hash * 7) % 1) * 0.1), 0.5) });
    }
    return out;
  }

  /** The bushes' leaf material, which the yards' shrubs share (buildDressing). */
  private shrubMat: THREE.Material | null = null;
  private readonly dressMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.78, metalness: 0.05 });
  private readonly posterMat = new THREE.MeshStandardMaterial({ map: posterTexture(), roughness: 0.7 });
  /** Garage strip lights: always on, a soft white just under the bloom threshold. */
  private readonly tubeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.45, 1.3) });

  /** Move all parts together, including the apple crop and the shadow caster. Only moving trees need a tick. */
  private fellTree(c: StaticCollider, dirX: number, dirZ: number): void {
    const index = c.propIndex;
    const p = this.world.layout.props[index]!;
    const refs = [...this.refs.get(index)!, ...(this.shadowRefs.get(index) ?? [])];
    const speed = Math.hypot(dirX, dirZ);
    // A late joiner's snapshot has no direction. Show a settled tree, without replaying a crash.
    const dx = speed ? dirX / speed : Math.sin(p.rot);
    const dz = speed ? dirZ / speed : Math.cos(p.rot);
    const axis = new THREE.Vector3(dz, 0, -dx);
    const reach = (c.y1 - c.y0) * 0.8;
    const slide = 1.45;
    const baseY = this.world.groundHeight(p.x + dx * slide, p.z + dz * slide);
    const rise = this.world.groundHeight(p.x + dx * (slide + reach), p.z + dz * (slide + reach)) - baseY;
    const rest = Math.PI / 2 - Math.atan2(rise + reach * 0.09, reach);
    const start = this.propTime;
    const duration = 0.57 + 0.05 * reach;
    const origin = new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z);
    const pivot = new THREE.Matrix4();
    const turn = new THREE.Matrix4();
    const occ = this.occByProp.get(index);
    const point = new THREE.Vector3();
    const path = occ?.path.map(q => new THREE.Vector3(q.x, q.y, q.z));
    const height = p.maple ? 7.1 : p.kind === 'pine' ? 7.5 : p.kind === 'palm' ? PALM_TOP : p.kind === 'orchardTree' ? 2.8 : p.kind === 'cypress' ? 4.2 : 5.8;
    const crown = p.kind === 'palm' && path ? path[path.length - 1]! : new THREE.Vector3(p.x, p.y + height * p.scale, p.z);
    let airborne = speed > 0;
    if (airborne) this.onTreeContact?.(p, crown, dx, dz, false);
    if (occ) {
      occ.fallen = true;
      this.occFallen.add(occ);
    }
    // Cover the sweep once instead of recomputing the whole forest batch's bounds every frame.
    const sweep = new THREE.Sphere(new THREE.Vector3(p.x, p.y, p.z), 2 * reach);
    for (const r of refs) r.mesh.boundingSphere?.union(sweep);
    const animate = (time: number) => {
      const t = Math.max(0, (time - start) / duration);
      const f = Math.min(1, t);
      const rebound = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 1) * 4)));
      const angle = rest * (0.52 * f + 0.48 * f * f) - 0.055 * rebound;
      // The broken end rides over the bonnet, then drops to the slope as the crown comes down.
      const travel = 1 - (1 - f) ** 4;
      const lift = 1.54 * Math.sin(Math.PI * Math.min(1, t * duration / 0.51));
      const y = p.y + (baseY - p.y) * travel + lift + Math.sin(angle) * c.r * 0.6;
      pivot.makeTranslation(p.x + dx * slide * travel, y, p.z + dz * slide * travel)
        .multiply(turn.makeRotationAxis(axis, angle)).multiply(origin);
      if (airborne && t >= 1) {
        airborne = false;
        this.onTreeContact?.(p, point.copy(crown).applyMatrix4(pivot), dx, dz, true);
      }
      for (const r of refs) {
        r.mesh.setMatrixAt(r.index, this.tmpM.multiplyMatrices(pivot, r.base));
        r.mesh.instanceMatrix.needsUpdate = true;
      }
      if (occ && path) {
        for (let i = 0; i < path.length; i++) {
          point.copy(path[i]!).applyMatrix4(pivot);
          const q = occ.path[i]!;
          q.x = point.x;
          q.y = point.y;
          q.z = point.z;
        }
      }
      return t >= 1.25;
    };
    if (speed) this.fallingTrees.set(index, animate);
    else animate(start + 2 * duration);
  }

  /** Knocks over a breakable prop in the given direction. */
  breakProp(index: number, dirX: number, dirZ: number): void {
    this.busStops.fell(index, true);
    const refs = this.refs.get(index);
    if (!refs) return;
    const p = this.world.layout.props[index]!;
    const collider = this.world.grid.colliders[this.world.propColliders[index]!];
    if (collider && isTrunk(collider)) return this.fellTree(collider, dirX, dirZ);
    const l = Math.hypot(dirX, dirZ) || 1;
    const axis = new THREE.Vector3(dirZ / l, 0, -dirX / l);
    let fall = new THREE.Matrix4().makeRotationAxis(axis, Math.PI / 2 - 0.08);
    // A cow goes over on her side, whichever way she was pushed, legs out.
    if (p.kind === 'cow') fall = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.sin(p.rot), 0, Math.cos(p.rot)), -Math.sign(dirX * Math.cos(p.rot) - dirZ * Math.sin(p.rot) || 1) * (Math.PI / 2));
    const toOrigin = new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z);
    const back = new THREE.Matrix4().makeTranslation(p.x, p.y + (p.kind === 'lamp' || p.kind === 'signal' ? 0.15 : p.kind === 'cow' ? 0.4 : 0.2), p.z);
    // A knocked-down lamp goes completely, light and all, so no head, lens or glow is left hanging where it stood; a
    // smashed pumpkin goes in a burst of orange, the propane tank in its blast (renderer.ts), a pump up in its blast
    // (sim/dryCreek.ts).
    // A hidden instance shrinks in place: shrunk at the origin it would drag its batch's bounding sphere out to it.
    const hide = p.kind === 'hydrant' || p.kind === 'lamp' || p.kind === 'pumpkin' || p.kind === 'propane' || p.kind === 'pump';
    const moved = new Set<THREE.InstancedMesh>();
    for (const r of [...refs, ...(this.shadowRefs.get(index) ?? [])]) {
      let m: THREE.Matrix4;
      if (hide || r.mesh.material === this.poolMat || r.mesh.material === this.bulbMat) m = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(p.x, p.y, p.z);
      else m = back.clone().multiply(fall).multiply(toOrigin).multiply(r.base);
      r.mesh.setMatrixAt(r.index, m);
      moved.add(r.mesh);
    }
    PropsView.moved(moved);
    if (p.kind === 'signal') {
      this.brokenSignals.add(index);
      const k = this.signalPropIndex.indexOf(index);
      if (k >= 0) this.signalNext[k] = 0;
    }
    const occ = this.occByProp.get(index);
    if (occ) {
      this.standUp(occ);
      if (hide) occ.hidden = true;
      else {
        const m = back.clone().multiply(fall).multiply(toOrigin);
        const v = new THREE.Vector3();
        occ.path = occ.path.map((q) => {
          v.set(q.x, q.y, q.z).applyMatrix4(m);
          return { x: v.x, y: v.y, z: v.z };
        });
        occ.base = occ.path[0]!;
        occ.top = occ.path[occ.path.length - 1]!;
        occ.fallen = true;
        this.occFallen.add(occ);
      }
    }
    const halo = this.lampHaloIndex.get(index);
    if (this.lampHalos && halo !== undefined) {
      const c = this.lampHalos.geometry.getAttribute('color') as THREE.BufferAttribute;
      c.setXYZ(halo, 0, 0, 0);
      c.needsUpdate = true;
    }
  }

  /**
   * The street lamps' lights, for wet-road streaks: each head's position (x, y, z), its colour attribute (1, 1, 1, or 0, 0, 0
   * once knocked over) and the colour they shine now (black by day). Null without lamps.
   */
  get lampLights(): { positions: Float32Array; on: Float32Array; color: THREE.Color } | null {
    const h = this.lampHalos;
    if (!h) return null;
    return {
      positions: h.geometry.getAttribute('position').array as Float32Array,
      on: h.geometry.getAttribute('color').array as Float32Array,
      color: h.material.color,
    };
  }

  /** An occluder's axis as it was built, upright at its prop. */
  private standUp(o: Occluder): void {
    const p = this.world.layout.props[o.index]!;
    const a = OCCLUDER_AXIS[o.kind];
    o.path = o.kind === 'palm' ? palmAxis(p) : [{ x: p.x, y: p.y + a.from * p.scale, z: p.z }, { x: p.x, y: p.y + a.to * p.scale, z: p.z }];
    o.base = o.path[0]!;
    o.top = o.path[o.path.length - 1]!;
    o.hidden = false;
    o.fallen = false;
    this.occFallen.delete(o);
  }

  /**
   * The camera's position and the subject it frames (the player's head on foot, the car when driving; null on the
   * title screen and with no game: nothing dissolves), for dissolving the poles and trunks in between (occluderFade).
   * The shader does the dissolve; here the batches holding one that is dissolving are kept out of the contact-shadow
   * depth pass, whose override material would draw them whole. Returns the prop indices dissolving now.
   */
  setOccluderView(cam: V3, subject: V3 | null): number[] {
    const u = this.occUniforms;
    for (const m of this.occFlagged) delete m.userData.contactShadow;
    this.occFlagged.clear();
    const out: number[] = [];
    if (!subject) {
      u.uOccFade.value.set(...OCCLUDER_OFF);
      return out;
    }
    u.uOccFade.value.set(...OCCLUDER_FADE_EDGES);
    u.uOccCam.value.set(cam.x, cam.y, cam.z);
    u.uOccSubject.value.set(subject.x, subject.y, subject.z);
    const check = (o: Occluder) => {
      if (o.hidden || occluderOpacityPath(cam, subject, o.path, o.kind === 'pine' ? PINE_REACH : 0) >= 1) return;
      out.push(o.index);
      for (const r of this.refs.get(o.index) ?? []) {
        r.mesh.userData.contactShadow = false;
        this.occFlagged.add(r.mesh);
      }
    };
    // A curved palm's top leans up to 1.5 m off its foot.
    const pad = OCCLUDER_LENS_FAR + 1.5;
    const x0 = Math.floor((Math.min(cam.x, subject.x) - pad) / OCC_CELL);
    const x1 = Math.floor((Math.max(cam.x, subject.x) + pad) / OCC_CELL);
    const z0 = Math.floor((Math.min(cam.z, subject.z) - pad) / OCC_CELL);
    const z1 = Math.floor((Math.max(cam.z, subject.z) + pad) / OCC_CELL);
    // (A camera far from its subject, as on a cut, is not worth a sweep across the city: the shader still dissolves.)
    if ((x1 - x0 + 1) * (z1 - z0 + 1) <= 16) {
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          for (const o of this.occCells.get(`${cx},${cz}`) ?? []) if (!o.fallen) check(o);
        }
      }
    }
    for (const o of this.occFallen) check(o);
    return out;
  }

  /** The weather's wind (m/s, sim.weather.state.wind) for the foliage sway; none on the title screen. */
  setWind(wind: { readonly x: number; readonly z: number }): void {
    const speed = Math.hypot(wind.x, wind.z);
    this.windSpeed = speed;
    if (speed > 1e-3) this.windUniforms.uWindDir.value.set(wind.x / speed, wind.z / speed);
    this.windUniforms.uWindAmp.value = this.windOn ? windAmplitude(speed) : 0;
  }

  /** Foliage sways on High and Medium; Low and the software tier keep it still (GameRenderer.setQuality). */
  setWindEnabled(on: boolean): void {
    this.windOn = on;
    this.windUniforms.uWindAmp.value = on ? windAmplitude(this.windSpeed) : 0;
  }

  /** The wind uniforms now (tests, debug). */
  get wind(): { time: number; amp: number; dir: [number, number] } {
    const u = this.windUniforms;
    return { time: u.uWindTime.value, amp: u.uWindAmp.value, dir: [u.uWindDir.value.x, u.uWindDir.value.y] };
  }

  /** Whether bloom draws halos round bright lights (GameRenderer.setQuality): without it the warning lights use WARNING.flat. */
  setGlow(on: boolean): void {
    this.glow = on;
  }

  /** Stands the props `indices` up again (the county's cows at dawn). */
  restoreProps(indices: readonly number[]): void {
    const moved = new Set<THREE.InstancedMesh>();
    for (const i of indices) {
      this.fallingTrees.delete(i);
      const occ = this.occByProp.get(i);
      if (occ) this.standUp(occ);
      for (const r of [...(this.refs.get(i) ?? []), ...(this.shadowRefs.get(i) ?? [])]) {
        r.mesh.setMatrixAt(r.index, r.base);
        moved.add(r.mesh);
      }
    }
    PropsView.moved(moved);
  }

  /** Puts every knocked-over prop back in place (new game). */
  restoreAll(): void {
    this.fallingTrees.clear();
    this.busStops.restoreAll();
    const moved = new Set<THREE.InstancedMesh>();
    for (const refs of [...this.refs.values(), ...this.shadowRefs.values()]) {
      for (const r of refs) {
        r.mesh.setMatrixAt(r.index, r.base);
        moved.add(r.mesh);
      }
    }
    PropsView.moved(moved);
    this.brokenSignals.clear();
    this.signalNext.fill(0);
    for (const o of this.occFallen) this.standUp(o);
    this.occFallen.clear();
    for (const o of this.occluders) o.hidden = false;
    if (this.lampHalos) {
      const c = this.lampHalos.geometry.getAttribute('color') as THREE.BufferAttribute;
      (c.array as Float32Array).fill(1);
      c.needsUpdate = true;
    }
  }

  /**
   * `time` drives the decorative animation only. `signalTime` must be the simulation clock
   * (sim.time) so the bulbs show the phase that drivers and pedestrians obey. `lamps`: how strongly the street lamps shine.
   */
  update(time: number, night: number, signalTime: number, lamps = night): void {
    this.propTime = signalTime;
    this.tideglassTrees.update(night);
    if (this.fallingTrees.size) {
      for (const [i, animate] of this.fallingTrees) if (animate(signalTime)) this.fallingTrees.delete(i);
    }
    this.windUniforms.uWindTime.value = time;
    // Lamps: the bulb, its halo added on top and the pool under it (see LAMP_HALO).
    const k = lamps;
    // By day the lens is frosted glass, a pale grey under the dark housing that shows from a car below; lit at night as before.
    this.bulbMat.color.setRGB(0.5 + k * 1.1, 0.5 + k * 0.84, 0.49 + k * 0.43);
    this.poolMat.opacity = k * LAMP_POOL_GAIN * (1 - WET_POOL_LOSS * this.wet);
    this.fountainLight.value = k;
    if (this.lanternPools) this.lanternPools.count = k > 0.02 ? this.world.parkLamps.length : 0;
    if (this.lampHalos) {
      this.lampHalos.material.color.copy(LAMP_HALO_COLOR).multiplyScalar(k);
      this.lampHalos.visible = k > 0.02;
    }
    for (const m of this.adMaterials) m.emissiveIntensity = 0.12 + night * 1.1;
    // Signals: unlit LEDs dimmer at night, with no daylight on them.
    const palette = this.litColors;
    const dim = 1 - 0.75 * night;
    palette[LIT.redOff]!.setRGB(0.12 * dim, 0.012 * dim, 0.01 * dim);
    palette[LIT.yellowOff]!.setRGB(0.11 * dim, 0.06 * dim, 0.008 * dim);
    palette[LIT.greenOff]!.setRGB(0.01 * dim, 0.09 * dim, 0.05 * dim);
    this.litDots.value = 0.045 * dim;
    // Each signal is rewritten only when what it shows changes: most frames a few signals (each junction counts down at
    // its own offset), the flashing hands of every junction in that phase twice a second. A lit lens's halo takes its
    // colour, a dark one none; at night they glow (see SIGNAL_HALO). Only the changed signals' slices go to the GPU (a
    // buffer's update ranges), or the whole buffer when too many changed (uploadRanges).
    const quads = this.signalLit;
    const glow = this.signalHalos;
    if (quads && glow) {
      const attr = quads.geometry.getAttribute('aLit') as THREE.InstancedBufferAttribute;
      const a = attr.array as Float32Array;
      const halo = glow.geometry.getAttribute('color') as THREE.BufferAttribute;
      const out: [number, number] = [0, 0];
      let changed = false;
      // A hold (a mission's, the junction kept green) is the roads' and changes with no schedule: noticed by what is held.
      const held = this.world.roads.heldSignals.size;
      this.holdHash = held;
      if (held > 0) this.world.roads.heldSignals.forEach(this.foldHold);
      if (this.holdHash !== this.signalHeld || signalTime < this.signalClock) {
        this.signalHeld = this.holdHash;
        this.signalNext.fill(0);
      }
      this.signalClock = signalTime;
      const edge = (x: number) => (Math.floor(x * 2) + 1) / 2;
      for (let i = 0; i < this.signalSlots.length; i++) {
        if (signalTime < this.signalNext[i]!) continue;
        this.signalNext[i] = Math.min(edge(signalTime), edge(signalTime + this.signalOffsets[i]!) - this.signalOffsets[i]!);
        const slot = this.signalSlots[i]!;
        const show = this.showOf(i, signalTime);
        const key = showKey(show);
        if (key === this.signalKeys[i]) continue;
        this.signalKeys[i] = key;
        for (let j = 0; j < slot.roles.length; j++) {
          const role = slot.roles[j]!;
          a.set(quadLit(role, show, out), (slot.first + j) * 2);
          if (role.kind === 'lens') halo.setXYZ(slot.halo + role.head * 3 + role.k, ...(out[1] >= LIT.red && out[1] <= LIT.green && !slot.blank[j] ? SIGNAL_HALO_COLORS[role.k]! : NO_HALO));
        }
        attr.addUpdateRange(slot.first * 2, slot.roles.length * 2);
        halo.addUpdateRange(slot.halo * 3, slot.lenses * 3);
        changed = true;
      }
      if (changed) {
        uploadRanges(attr);
        uploadRanges(halo);
      }
      glow.material.color.setScalar(night);
      glow.visible = night > 0.02;
    }
    // Ferris wheel.
    const f = this.ferris;
    if (f) {
      const ang = time * 0.06;
      f.wheel.rotation.z = ang;
      const R = FERRIS_R;
      const q = this.ferrisQ.setFromAxisAngle(this.ferrisUp, f.rot);
      for (let i = 0; i < 16; i++) {
        const a = ang + (i / 16) * Math.PI * 2;
        const local = this.ferrisLocal.set(Math.cos(a) * R, Math.sin(a) * R, 0).applyQuaternion(q);
        this.tmpM.compose(this.ferrisAt.set(f.x + local.x, f.y + local.y, f.z + local.z), q, this.ferrisOne);
        f.gondolas.setMatrixAt(i, this.tmpM);
      }
      f.gondolas.instanceMatrix.needsUpdate = true;
      const lit = night > 0.2;
      const halo = f.halos.geometry.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < FERRIS_LIGHTS; i++) {
        const hue = (i / FERRIS_LIGHTS + time * 0.05) % 1;
        // The same saturated core on every tier, with or without bloom, and its own halo.
        if (lit) this.tmpC.setHSL(hue, 1, 0.5);
        else this.tmpC.setRGB(0.15, 0.15, 0.15);
        f.lights.setColorAt(i, this.tmpC);
        const k = lit ? FERRIS_HALO_I : 0;
        halo.setXYZ(i, this.tmpC.r * k, this.tmpC.g * k, this.tmpC.b * k);
      }
      if (f.lights.instanceColor) f.lights.instanceColor.needsUpdate = true;
      halo.needsUpdate = true;
      f.halos.visible = lit;
    }
    if (this.lighthouseBeam) {
      const beam = this.lighthouseBeam;
      beam.rotation.y = time * 0.9;
      beam.material.uniforms.uNight!.value = night;
      beam.material.uniforms.uTime!.value = time;
      beam.visible = night > 0.05;
    }
    if (this.lighthouseGlow) {
      this.lighthouseGlow.material.opacity = Math.min(1, night * 0.9);
      this.lighthouseGlow.visible = night > 0.05;
    }
    if (this.antennaLights) {
      const on = night > 0.3 && Math.floor(time * 1.2) % 2 === 0;
      if (on) this.antennaMat.color.setRGB(...WARNING[this.glow ? 'glow' : 'flat']);
      else this.antennaMat.color.setRGB(0.25, 0.02, 0.02);
    }
  }
}
