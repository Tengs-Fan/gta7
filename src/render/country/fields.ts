// Les Collines County's fields (world/country/farms.ts) at field scale, priced by what the camera sees:
// - each field is drawn in its state (fieldLooks.ts: the tall crops and Halfmoon's wheat as they are, the other wheat
//   ripe, green or in stubble with its straw baled, the furrows ploughed, harrowed or fallow), so the farmland is a
//   patchwork;
// - every field's ground is a slab just over the grass, and over a standing crop its canopy at the crop's height: one
//   mesh for every field, its layer of an array texture (the rows, the tramlines every 24 m, the stubble's passes) and
//   what it does (its ring, its sway in the wind) per vertex, the canopies first so the ground under them is never shaded;
//   the wheat and canola canopies ripple, bands of sheen rolling downwind across it;
// - round a standing crop a wall of its stalks from the ground to a ragged top, and round the crop circle the wheat left
//   standing, one alpha-tested mesh; the stubble's small bales one more;
// - within the ring round the camera (quality.ts CROP_RING: smaller on Medium and Low, none in software or from RING_TOP
//   up), the plants, from fixed pools: Hollister Farm's corn (its ten-stalk cards, swaying on the props' wind), wheat tufts
//   (short and green in the green wheat), canola and sunflowers, their heads to the south-east. The pools are refilled when the
//   camera crosses into another FIELD_CELL cell, each plant at its own spot of its field's lattice (hashed, so nothing
//   swims between refills; none in the tramlines), the pool holding the ring round any point of the cell; the ring the
//   plants are drawn in, and the canopies and walls are not, is round the camera itself, so it moves with it and does
//   not jump at a refill, and across its edge the plants and the canopy dither into each other at the crop's height;
// - the crop circle (world/country/oddities.ts) is mown into Halfmoon's wheat: its plants are left out and its canopy
//   cut where it is flat, the wheat round it stands in walls, and a decal of flattened straw, swirled, lies on the ground.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import type { PlayerView } from '../../sim/viewState';
import { hashInts, insetRect } from '../../world/layout';
import { fieldBales, fieldFrame, fieldState, TRAMLINE, type FieldState } from '../../world/country/crops';
import { TALL_CROPS, type Crop, type Field } from '../../world/country/farms';
import { valueNoise } from '../../world/country/lakeland';
import { isMown, type CropCircle } from '../../world/country/oddities';
import { CORN_H, CORN_LEN, cornGeometry, cornTexture } from '../attractionModels';
import { GeoBuilder } from '../geo';
import { fadeNearCamera, type WindUniforms } from '../props';
import { CROP_RING, type CropRing, type QualityTier } from '../quality';
import { canvas, toTexture } from '../textures/misc';
import { fieldGroundTexture, fieldWallTexture, FIELD_TILE_U, FIELD_TILE_V, TUFT_TILE_U, floorLayer, groundLayer, standing, wallLayer, type GroundLayer, type WallLayer } from './fieldLooks';
import type { CountryView } from './index';
import { landScan, RELIEF_GLSL } from './land';
import { tuftCard } from './tufts';

/** The pools are refilled when the camera crosses into another cell of this side (m). */
export const FIELD_CELL = 8;
/** Width (m) of the band at the ring's edge where plants and canopies dither into each other. */
const RING_FADE = 6;
/** Above this height (m) the camera looks down on the fields from too high for plants seen side on: canopies alone. */
const RING_TOP = 30;
/** Each crop's lattice: metres between plants along a row and between rows. */
const LATTICE: Partial<Record<Crop, { along: number; across: number }>> = {
  corn: { along: CORN_LEN, across: 1 },
  canola: { along: 0.8, across: 0.8 },
  wheat: { along: 0.8, across: 0.8 },
  sunflower: { along: 0.9, across: 1 },
};
/** Height of a wheat tuft (m). Canola uses the same cards scaled 20% taller. */
const WHEAT_H = 0.95;
const TUFT_WIDTH = 0.75;
/** A sunflower's head: its height, and the head's radius. */
const SUN_HEAD_Y = 1.75;
const SUN_HEAD_R = 0.17;
const SLAB_Y = 0.02;
/**
 * A standing crop's canopy: its height (m: a little under its plants' own tops, which reach past it, where their ears
 * or tassels and leaves are thick), its top's layer, the wall's, how far the wall's ragged top stands over the canopy,
 * and how much of the wind's sheen it takes. The green wheat's plants are drawn GREEN_WHEAT of the ripe's height.
 */
interface Canopy {
  y: number;
  top: GroundLayer;
  wall: WallLayer;
  lift: number;
  sway: number;
}
const CANOPY: Partial<Record<FieldState, Canopy>> = {
  corn: { y: 2.45, top: 'corn-top', wall: 'corn', lift: 0.3, sway: 0 },
  sunflower: { y: 1.9, top: 'sunflower-top', wall: 'sunflower', lift: 0.3, sway: 0 },
  canola: { y: 0.93, top: 'canola-top', wall: 'canola', lift: 0.21, sway: 0.8 },
  ripe: { y: 0.78, top: 'ripe-top', wall: 'wheat', lift: 0.2, sway: 1 },
  green: { y: 0.42, top: 'green-top', wall: 'wheat', lift: 0.1, sway: 0.7 },
};
const GREEN_WHEAT = 0.5;
/** The tint of the green wheat's plants and walls over the ripe straw they share. */
const GREEN_TINT = new THREE.Color(0.5, 0.86, 0.36);
/** A small square bale of straw left on the stubble (m): its length, width and height. */
const BALE = { len: 0.92, w: 0.46, h: 0.36 } as const;
/** Where the pool of a ring of `ring` m must reach from its cell's middle to hold the ring round any point of the cell. */
export function poolRadius(ring: number): number {
  return ring > 0 ? ring + FIELD_CELL * Math.SQRT1_2 : 0;
}

/** A 4x4 ordered dither, the foliage's (props.ts fadeBayer4). */
const BAYER_GLSL = /* glsl */ `
float cropBayer4( vec2 frag ) {
  const float m[ 16 ] = float[ 16 ]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
  ivec2 p = ivec2( mod( floor( frag ), 4.0 ) );
  return ( m[ p.x + p.y * 4 ] + 0.5 ) / 16.0;
}`;

/** The share (0 inside, 1 outside) of the ring (x, z centre, radius, fade) at a world point, smoothed over its edge. */
const RING_GLSL = /* glsl */ `
float cropRing( vec2 p, vec4 ring ) {
  return clamp( ( distance( p, ring.xy ) - ( ring.z - ring.w ) ) / ring.w, 0.0, 1.0 );
}`;

/**
 * The wheat and canola's ripple: bright and dark bands rolling downwind across the field with the wind's strength. FIELD_DETAIL
 * (High) adds gusts, patches of the noise drifting downwind that lighten the ears they pass over, as a gust lays the
 * stalks over and shows their paler sides.
 */
const RIPPLE_GLSL = /* glsl */ `
float cropWave( vec2 p ) {
  float along = dot( p, uWindDir );
  return sin( along * 0.21 - uWindTime * 1.7 ) * 0.6 + sin( along * 0.47 + dot( p, vec2( - uWindDir.y, uWindDir.x ) ) * 0.13 - uWindTime * 2.6 ) * 0.4;
}`;

/** How far (m) a field's soil is torn out past its edge, and as far in. */
const FIELD_SPILL = 1.1;

/**
 * What the painted layers are too small for, in world metres: soil that crumbles (land.ts landScan) and is ridged by the
 * plough with the light on one side of each ridge, edges torn into the grass with weeds in the headland, and crops that
 * stand thin in some places and thick in others, their tops uneven.
 */
const FIELD_LAND = /* glsl */ `
#ifdef FIELD_SCAN
{
  float layer = floor( vField.x + 0.5 );
  float broad = texture2D( uGroundNoise, vFieldXZ * 0.0113 + 0.2 ).r;
  float mid = texture2D( uGroundNoise, vFieldXZ * 0.047 + 0.3 ).r;
  float fine = texture2D( uGroundNoise, vFieldXZ * 0.31 ).r;
  float px = length( fwidth( vFieldXZ ) );
  if ( vField.w < 0.5 ) {
    float torn = smoothstep( 0.3, 0.7, fine * 0.55 + mid * 0.45 );
    if ( vFieldEdge < ${FIELD_SPILL.toFixed(1)} * ( 1.0 - 2.0 * torn ) ) discard;
    vec3 grit = texture2D( uLandScan, vFieldXZ / 1.9 ).rgb;
    float crumb = grit.r * 2.0 * mix( 1.0, texture2D( uLandScan, vFieldXZ.yx / 7.3 ).r * 2.0, 0.5 );
    fieldRelief = 0.05 * crumb * ( 1.0 - smoothstep( 0.02, 0.1, px ) );
    if ( layer == ${groundLayer('ploughed').toFixed(1)} ) {
      // Slices 0.8 m apart: steep on one side and laid over on the other, damp in the trough, dried pale on the back.
      float across = vFieldUv.y * ${(FIELD_TILE_V / 0.8).toFixed(1)} + ( mid - 0.5 ) * 0.25 + ( fine - 0.5 ) * 0.16;
      float clod = smoothstep( 0.42, 0.72, texture2D( uGroundNoise, vFieldXZ * 1.17 ).r ) * ( 1.0 - smoothstep( 0.03, 0.12, px ) );
      float s = fract( across );
      float back = smoothstep( 0.0, 0.3, s ) * ( 1.0 - smoothstep( 0.42, 1.0, s ) );
      float seen = 1.0 - smoothstep( 0.18, 0.5, px / 0.8 );
      float ridge = mix( 0.45, clamp( back * 1.25 + ( crumb - 1.0 ) * 0.45 + ( clod - 0.4 ) * 0.5, 0.0, 1.2 ), seen );
      // Each pass of the plough lies a little differently.
      float pass = 0.9 + 0.2 * step( 0.5, fract( vFieldUv.y * 1.5 ) );
      diffuseColor.rgb = mix( vec3( 0.046, 0.034, 0.025 ), vec3( 0.168, 0.13, 0.093 ), ridge ) * pass * mix( 0.72, 1.22, broad ) * mix( 0.85, 1.12, mid ) * vColor.rgb * mix( 1.0, crumb, 0.5 );
      fieldRelief = 0.17 * back * seen + 0.06 * clod + 0.07 * crumb * ( 1.0 - smoothstep( 0.03, 0.14, px ) );
    } else diffuseColor.rgb *= mix( 1.0, crumb, 0.7 ) * mix( 0.72, 1.2, broad ) * mix( 0.82, 1.14, mid );
    float headland = 1.0 - smoothstep( 0.0, 2.2, vFieldEdge + ( fine - 0.5 ) * 4.0 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.105, 0.108, 0.047 ) * mix( 1.0, crumb, 0.6 ), headland * 0.75 );
  } else {
    float thin = smoothstep( 0.44, 0.66, broad * 0.45 + mid * 0.4 + fine * 0.15 );
    vec3 crop = diffuseColor.rgb;
    vec3 poor = layer == ${groundLayer('canola-top').toFixed(1)} ? vec3( 0.13, 0.15, 0.05 ) : layer == ${groundLayer('corn-top').toFixed(1)} ? crop * vec3( 1.7, 1.28, 0.85 ) : crop * vec3( 0.66, 0.68, 0.62 );
    crop = mix( crop, poor, thin * 0.62 );
    diffuseColor.rgb = crop * mix( 0.72, 1.2, fine ) * mix( 0.84, 1.12, broad );
    fieldRelief = 0.55 * fine * ( 1.0 - smoothstep( 0.4, 1.4, px ) );
  }
}
#endif`;

/**
 * The fields' ground and canopies (FieldsView.buildGround), on top of a MeshStandardMaterial: each fragment takes its
 * layer of the array, a canopy keeps out of the ring round the camera (its plants are there) and out of the crop circle,
 * and sways; a canopy's normal as the headlights see it (nonPerturbedNormal, which lights nothing else here) faces the
 * camera, as the stalks at the canopy's top would, so a canopy over the lamps' height still takes their light.
 */
function fieldGround(mat: THREE.MeshStandardMaterial, u: FieldUniforms, wind: WindUniforms): void {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wind, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aField;\nattribute vec2 aFieldUv;\nvarying vec4 vField;\nvarying vec2 vFieldUv;\nvarying vec2 vFieldXZ;\n#ifdef FIELD_SCAN\nattribute float aFieldEdge;\nvarying float vFieldEdge;\n#endif')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFieldXZ = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;\nvField = aField;\nvFieldUv = aFieldUv;\n#ifdef FIELD_SCAN\nvFieldEdge = aFieldEdge;\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec4 vField;
varying vec2 vFieldUv;
varying vec2 vFieldXZ;
uniform highp sampler2DArray uFieldTex;
uniform sampler2D uCircleTex;
uniform vec4 uCircleBox;
uniform vec4 uTallRing;
uniform vec4 uWheatRing;
uniform vec4 uCropBody;
uniform vec3 uCropFootprint;
uniform float uWindTime;
uniform float uWindAmp;
uniform vec2 uWindDir;
#ifdef FIELD_SCAN
uniform sampler2D uGroundNoise;
uniform sampler2D uLandScan;
varying float vFieldEdge;
float fieldRelief = 0.0;
${RELIEF_GLSL}
#endif
${BAYER_GLSL}
${RING_GLSL}
${RIPPLE_GLSL}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if ( vField.y > 0.5 && cropRing( vFieldXZ, vField.y > 1.5 ? uWheatRing : uTallRing ) < cropBayer4( gl_FragCoord.xy ) ) discard;
// Low and software can draw the flat canopy close enough to cut through a windscreen.
if ( vField.y > 1.5 && uCropFootprint.x > 0.0 ) {
  vec2 d = vFieldXZ - uCropBody.xy;
  vec2 fromCar = vec2( dot( d, vec2( uCropBody.w, -uCropBody.z ) ), dot( d, uCropBody.zw ) );
  // Only mask the cabin. The wider fold in the stalks must not cut a visible box in the field ahead.
  if ( all( lessThan( abs( fromCar ), uCropFootprint.xy - vec2( 0.38, 0.75 ) ) ) ) discard;
}
if ( vField.w > 1.5 ) {
  vec2 cuv = ( vFieldXZ - uCircleBox.xy ) * uCircleBox.z;
  if ( all( greaterThan( cuv, vec2( 0.0 ) ) ) && all( lessThan( cuv, vec2( 1.0 ) ) ) && texture2D( uCircleTex, cuv ).a > 0.5 ) discard;
}`,
      )
      .replace(
        '#include <map_fragment>',
        `diffuseColor *= texture( uFieldTex, vec3( vFieldUv, floor( vField.x + 0.5 ) ) );
${FIELD_LAND}
if ( vField.z > 0.0 ) {
  float wave = cropWave( vFieldXZ );
  float k = 0.05 + 0.9 * uWindAmp;
#ifdef FIELD_DETAIL
  // Gusts: the noise drifting downwind at the wind's pace, a patch of it laying the ears over and lightening them.
  vec2 drift = vFieldXZ * 0.018 - uWindDir * uWindTime * 0.09;
  float gust = smoothstep( 0.45, 0.8, texture2D( uGroundNoise, drift ).r * 0.65 + texture2D( uGroundNoise, drift * 2.3 + 0.37 ).r * 0.35 );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.22, 1.18, 1.08 ) + vec3( 0.03, 0.028, 0.015 ), gust * vField.z * ( 0.25 + 0.75 * uWindAmp ) );
#endif
  diffuseColor.rgb *= 1.0 + wave * k * vField.z;
}`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif ( vField.w > 0.5 ) nonPerturbedNormal = normalize( mix( nonPerturbedNormal, vec3( 0.0, 0.0, 1.0 ), 0.8 ) );\n#ifdef FIELD_SCAN\nnormal = landRelief( normal, - vViewPosition, fieldRelief, faceDirection );\n#endif');
  };
  mat.customProgramCacheKey = () => 'gta7-field-ground';
}

/**
 * The walls of stalks and the bales' straw (FieldsView.buildWalls): each fragment its layer, alpha-tested; a wall keeps
 * out of its ring as its canopy does.
 */
function fieldWalls(mat: THREE.MeshStandardMaterial, u: FieldUniforms): void {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aField;\nattribute vec2 aFieldUv;\nvarying vec4 vField;\nvarying vec2 vFieldUv;\nvarying vec2 vFieldXZ;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFieldXZ = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;\nvField = aField;\nvFieldUv = aFieldUv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vField;\nvarying vec2 vFieldUv;\nvarying vec2 vFieldXZ;\nuniform highp sampler2DArray uWallTex;\nuniform vec4 uTallRing;\nuniform vec4 uWheatRing;\n${BAYER_GLSL}\n${RING_GLSL}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif ( vField.y > 0.5 && cropRing( vFieldXZ, vField.y > 1.5 ? uWheatRing : uTallRing ) < cropBayer4( gl_FragCoord.xy ) ) discard;')
      .replace('#include <map_fragment>', 'diffuseColor *= texture( uWallTex, vec3( vFieldUv, floor( vField.x + 0.5 ) ) );');
  };
  mat.customProgramCacheKey = () => 'gta7-field-walls';
}

/**
 * A plant pool's material on top of the foliage's near-camera dissolve (props.ts fadeNearCamera, which gives the world
 * position vFadeWorld): drawn only inside its ring, the canopies' dither turned round. `vertex` patches the vertex shader
 * further (wheat's ripple, a sunflower's turn).
 */
function insideRing(mat: THREE.Material, ring: { value: THREE.Vector4 }, key: string, wind?: WindUniforms, vertex?: (s: THREE.WebGLProgramParametersWithUniforms) => void): void {
  fadeNearCamera(mat, wind && !vertex ? { shared: wind, pivot: new THREE.Vector4(0, 0, 0, CORN_H) } : undefined);
  const fade = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    fade.call(mat, shader, renderer);
    vertex?.(shader);
    shader.uniforms.uCropRing = ring;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec4 uCropRing;\n${BAYER_GLSL}\n${RING_GLSL}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif ( cropRing( vFadeWorld.xz, uCropRing ) >= cropBayer4( gl_FragCoord.xy ) ) discard;');
  };
  mat.customProgramCacheKey = () => key;
}

/** The fields' shared uniforms: their textures, the crop circle's box, the rings round the camera. */
interface FieldUniforms {
  uFieldTex: { value: THREE.Texture };
  uWallTex: { value: THREE.Texture };
  uCircleTex: { value: THREE.Texture | null };
  uCircleBox: { value: THREE.Vector4 };
  uTallRing: { value: THREE.Vector4 };
  uWheatRing: { value: THREE.Vector4 };
  // Ground-plane centre and forward axis of the nearest player vehicle, then its half-width, half-length and wake.
  uCropBody: { value: THREE.Vector4 };
  uCropFootprint: { value: THREE.Vector3 };
  uGroundNoise: { value: THREE.Texture };
  uLandScan: { value: THREE.Texture };
}

// A coarse grid inland, with closer samples on the outline and at each wheel mark.
// Colour and height are baked in even on hardware with no extra texture units.
const HARVEST_STEP = 6;
const BLOOM = new THREE.Color(0.84, 0.89, 0.78);

/** Vertices with the fields' attributes: a position, a normal, the layer's uv and aField (layer, ring, sway, flags). */
class FieldBuilder {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly uv: number[] = [];
  readonly field: number[] = [];
  readonly col: number[] = [];
  readonly indices: number[] = [];
  /** How far in from its field's own edge each vertex of the ground lies (m), past it less than nought. */
  readonly edge: number[] = [];

  /** Drier bands ripen earlier, growing a little shorter and paler. The
   * stalk wall and the ears over it meet at the same (x, z) samples. */
  harvest(x: number, y: number, z: number, tint: THREE.Color, rise = 1, light = 1): void {
    const dry = 1.12 * valueNoise(x, z, 30, 721) + 0.6 * valueNoise(x, z, 13, 722) + 0.28 * valueNoise(x, z, 7, 723) - 1;
    const lift = y > SLAB_Y ? 0.13 * (valueNoise(x, z, HARVEST_STEP, 724) - 0.5) - 0.075 * dry : 0;
    this.pos.push(x, (y + lift) * rise, z);
    this.col.push(light * tint.r * (0.91 + dry * 0.58), light * tint.g * (0.95 + dry * 0.34), light * tint.b * (0.9 + dry * 0.21));
  }

  /** Connect an irregular outline to the neighbouring row of the regular
   * grid, one triangle at a time. This keeps the track subdivisions local. */
  joinEdge({ points, len }: FieldEdge, first: number, start: number, step: number, count: number, under: boolean): void {
    // Each recess has two shoulders. Fill the small wedge on either side
    // so only the back of the recess joins the grid. Adjacent shoulders
    // between two tyres share a diagonal.
    const edge: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const point = points[i]!;
      if (!point.cut && points[i + 1]?.cut) this.indices.push(first + edge[edge.length - 1]!, first + i, first + i + 1);
      else if (!point.cut && points[i - 1]?.cut) this.indices.push(first + i - 1, first + i, first + i + 1);
      else edge.push(i);
    }
    // Advance whichever side has the nearer next midpoint. The grid starts
    // one cell in from each corner.
    let outer = 0, inner = 0;
    const cell = len / (count + 2);
    while (outer + 1 < edge.length || inner < count) {
      const left = edge[outer]!, right = edge[outer + 1];
      const a = first + left, c = start + inner * step;
      const advance = inner === count || (right !== undefined
        && (points[left]!.at + points[right]!.at) / 2 <= cell * (inner + 1.5));
      const d = advance ? first + right! : c + step;
      if (under) this.indices.push(a, c, d);
      else this.indices.push(a, d, c);
      if (advance) outer++;
      else inner++;
    }
  }

  /** One shared foot and tip per sample. The stems sit low in the shade
   * behind the wheels, where the canopy also shows a strip of bare soil. */
  stalks({ points, dx, dz }: FieldEdge, top: Canopy, ring: number, tint: THREE.Color, facing: 1 | -1): void {
    const layer = wallLayer(top.wall);
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      const a = this.pos.length / 3;
      this.harvest(p.x, top.y + (p.cut ? 0.03 : top.lift * p.tip), p.z, tint, p.rise, p.cut ? 0.51 : p.light);
      // The same patch of grain in the shade at the foot of the wall.
      this.pos.push(p.x, 0, p.z);
      const c = a * 3;
      this.col.push(this.col[c]! * 0.61, this.col[c + 1]! * 0.61, this.col[c + 2]! * 0.61);
      this.uv.push(p.u + (p.light - 0.88) * 0.17, p.cut ? 0.62 : 1, p.u, 0);
      // Soften the turns. Each side shares a diagonal normal with its
      // neighbours at the corners and follows the wavering line in between.
      const prev = points[i - 1], next = points[i + 1];
      const bend = !prev ? -1 : !next ? 1 : 0.26 * ((next.x - prev.x) * dz - (next.z - prev.z) * dx)
        / Math.hypot(next.x - prev.x, next.z - prev.z);
      const scale = facing / Math.hypot(1, bend);
      const nx = (dx * bend - dz) * scale, nz = (dz * bend + dx) * scale;
      this.nrm.push(nx, 0, nz, nx, 0, nz);
      this.field.push(layer, ring, 0, 0, layer, ring, 0, 0);
      if (i === 0) continue;
      if (facing > 0) this.indices.push(a - 1, a + 1, a, a - 1, a, a - 2);
      else this.indices.push(a - 1, a, a + 1, a - 1, a - 2, a);
    }
  }

  /** A quad a, b, c, d (counter-clockwise seen from the side it faces), its normal n, uvs per corner. */
  quad(p: ReadonlyArray<readonly [number, number, number]>, n: readonly [number, number, number], uv: ReadonlyArray<readonly [number, number]>, field: readonly [number, number, number, number], tint: THREE.Color = WHITE): void {
    const a = this.pos.length / 3;
    this.indices.push(a, a + 1, a + 2, a, a + 2, a + 3);
    for (let i = 0; i < 4; i++) {
      if (field[1] !== RING_NONE) this.harvest(...p[i]!, tint);
      else {
        this.pos.push(...p[i]!);
        this.col.push(tint.r, tint.g, tint.b);
      }
      this.nrm.push(...n);
      this.uv.push(...uv[i]!);
      this.field.push(...field);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (this.nrm.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setIndex(this.indices);
    g.setAttribute('aFieldUv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aField', new THREE.Float32BufferAttribute(this.field, 4));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.edge.length) g.setAttribute('aFieldEdge', new THREE.Float32BufferAttribute(this.edge, 1));
    return g;
  }
}

const WHITE = new THREE.Color(1, 1, 1);
/** aField.y: the ring a piece keeps out of. */
const RING_NONE = 0;
const RING_TALL = 1;
const RING_WHEAT = 2;
/** Canola and wheat have the same plant spacing, ring and wind, and sit below the tall crops' cover height. */
const tuft = (crop: Crop) => crop === 'wheat' || crop === 'canola';
/** aField.w: the ground (0), a canopy (1), a canopy the crop circle is cut out of (2). */
const FLAG_CANOPY = 1;
const FLAG_CIRCLE = 2;

interface EdgePoint {
  x: number;
  z: number;
  /** Distance from the nominal corner along this side of the field. */
  at: number;
  /** The short, shaded rear of a wheel opening. */
  cut: boolean;
  /** Standing height and the tips above the canopy, relative to the crop. */
  rise: number;
  tip: number;
  light: number;
  u: number;
}

interface FieldEdge {
  points: EdgePoint[];
  len: number;
  dx: number;
  dz: number;
}

/** Outer tufts grow between the first row and the full-height stand. */
const FIRST_ROW = 0.4;
const FULL_HEIGHT = 4;

/** Relative height of the outer row. Keep the same five-metre patches of
 * shorter stems as the distant edge dissolves into individual tufts. */
function rimHeight(x: number, z: number, seed: number, taper: number, short: boolean): number {
  const h = 0.44 * ((seed & 255) / 255) + 0.56 * valueNoise(x, z, 5, 727);
  return short ? 0.59 + h * 0.38 - 0.24 * taper : 0.86 + h * 0.15 - 0.12 * taper;
}

/** The same line of stems shapes both the canopy and its walls. Walk the
 * four sides counterclockwise, easing back from the corners where the tractor
 * turns. Only the ends of the rows need openings for the sprayer's wheels. */
function fieldEdge(f: Field, side: number): FieldEdge {
  const { minX, minZ, maxX, maxZ } = f.rect;
  const corners = [[minX, maxZ], [maxX, maxZ], [maxX, minZ], [minX, minZ]];
  const [ax, az] = corners[side]!;
  const [bx, bz] = corners[(side + 1) % 4]!;
  const len = Math.hypot(bx - ax, bz - az);
  const dx = (bx - ax) / len, dz = (bz - az) / len;
  const shortCrop = tuft(f.crop);
  const { vx, vz } = fieldFrame(f);
  const v = ax * vx + az * vz, across = dx * vx + dz * vz;
  const turn = 0.48;
  const shoulder = 0.68 * TRAMLINE.width;
  const tracks: number[] = [];
  if (shortCrop && Math.abs(across) > 0.5) {
    const { spacing, at, track } = TRAMLINE;
    const end = v + across * len;
    for (let tile = Math.floor(Math.min(v, end) / spacing); tile * spacing < Math.max(v, end); tile++) {
      for (const wheel of [-track, track]) {
        const t = (tile * spacing + at + wheel - v) / across;
        if (t > turn + shoulder && t < len - turn - shoulder) tracks.push(t);
      }
    }
    if (across < 0) tracks.reverse();
  }

  const points: EdgePoint[] = [];
  let u = (hashInts(ax, az, 728) & 255) / 255;
  const sample = (at: number, cut = false) => {
    const fromCorner = Math.min(at, len - at) - turn;
    const taper = Math.max(0, 1 - fromCorner / 2);
    const px = ax + dx * at, pz = az + dz * at;
    const run = cut ? Math.min(0.98, 0.69 * fromCorner) : 0;
    const inset = run + taper * turn + (1 - taper) * (0.09 + 0.45 * valueNoise(px, pz, 3, 725));
    const x = px + dz * inset, z = pz - dx * inset;
    const seed = hashInts(Math.round(x * 10), Math.round(z * 10), 726);
    const rise = cut ? 0.77 : rimHeight(x, z, seed, taper, shortCrop);
    // Vary the spacing and shade of the ears independently of their height.
    const light = cut ? 0.94 : 0.74 + ((seed >>> 8) & 255) * 0.0011;
    const prev = points[points.length - 1];
    if (prev) u += Math.hypot(x - prev.x, z - prev.z) * (0.74 + ((seed >>> 16) & 255) * 0.002) / (shortCrop ? TUFT_TILE_U : 4);
    const tip = shortCrop ? 1 + (seed >>> 24) * 0.0017 : 1;
    points.push({ x, z, at, rise, tip, light, u, cut });
  };
  // Walk to the shoulder of each track, then in and out around it. The
  // short open run exposes the same wheel mark painted on the soil.
  const reach = (to: number) => {
    const a = points[points.length - 1]!.at;
    const steps = Math.ceil((to - a) / (shortCrop ? 3.5 : HARVEST_STEP));
    for (let i = 1; i <= steps; i++) sample(a + (to - a) * i / steps);
  };
  sample(turn);
  if (!tracks.length || tracks[0]! - shoulder > 2.5) sample(1.42);
  for (const centre of tracks) {
    reach(centre - shoulder);
    sample(centre - 0.43 * TRAMLINE.width, true);
    sample(centre + 0.43 * TRAMLINE.width, true);
    sample(centre + shoulder);
  }
  if (len - points[points.length - 1]!.at > 2.5) reach(len - 1.42);
  reach(len - turn);
  return { points, len, dx, dz };
}

/** A tuft: three cards crossed, scaled to the crop's height per instance, drawn from both sides. */
function tuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) parts.push(new THREE.PlaneGeometry(TUFT_WIDTH, WHEAT_H).translate(0, WHEAT_H / 2, 0).rotateY((k * Math.PI) / 3));
  return mergeAll(parts, 'tuft');
}

type V3 = [number, number, number];

/** The sunflower's sheet: the head's face (left half), a leaf (upper right) and the head's green back (lower right). */
function sunflowerTexture(): THREE.Texture {
  const [c, ctx] = canvas(512, 256);
  ctx.clearRect(0, 0, 512, 256);
  const rng = new Rng(9127);
  const petals = (n: number, r0: number, r1: number, w: number, tones: readonly string[]) => {
    for (let k = 0; k < n; k++) {
      const a = ((k + rng.range(-0.3, 0.3)) / n) * Math.PI * 2;
      const len = r1 * rng.range(0.84, 1);
      ctx.save();
      ctx.translate(128, 128);
      ctx.rotate(a);
      const g = ctx.createLinearGradient(r0, 0, len, 0);
      g.addColorStop(0, tones[0]!);
      g.addColorStop(0.45, tones[1]!);
      g.addColorStop(1, tones[2]!);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(r0, 0);
      ctx.bezierCurveTo(r0 + 10, -w, len - 26, -w * 1.1, len, rng.range(-5, 5));
      ctx.bezierCurveTo(len - 26, w * 1.1, r0 + 10, w, r0, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,60,0,0.35)';
      ctx.lineWidth = 1;
      for (const q of [-0.4, 0, 0.4]) {
        ctx.beginPath();
        ctx.moveTo(r0 + 6, q * 3);
        ctx.quadraticCurveTo((r0 + len) / 2, q * w * 1.2, len - 10, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
  };
  petals(21, 52, 124, 12, ['#8a4a04', '#c98308', '#d99a12']);
  petals(19, 50, 112, 11, ['#a85f06', '#e3a311', '#f0b91f']);
  // The disc: florets on the golden angle, the ring in flower bright, the middle still green.
  ctx.fillStyle = '#2a1608';
  ctx.beginPath();
  ctx.arc(128, 128, 62, 0, Math.PI * 2);
  ctx.fill();
  for (let k = 0; k < 900; k++) {
    const r = 61 * Math.sqrt(k / 900);
    const a = k * 2.39996;
    const t = r / 61;
    ctx.fillStyle = t < 0.4 ? (k % 3 ? '#5c5a22' : '#3c3a16') : t < 0.78 ? (k % 3 ? '#4a2a10' : '#2c1708') : k % 2 ? '#a86a16' : '#6e3f0c';
    ctx.fillRect(128 + Math.cos(a) * r - 1.4, 128 + Math.sin(a) * r - 1.4, 2.8, 2.8);
  }
  // A heart-shaped leaf, its foot at the left.
  ctx.save();
  ctx.translate(256, 64);
  const lg = ctx.createLinearGradient(0, -60, 0, 60);
  lg.addColorStop(0, '#5d7a35');
  lg.addColorStop(0.5, '#41602a');
  lg.addColorStop(1, '#557231');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.moveTo(6, -3);
  ctx.lineTo(48, -3);
  ctx.bezierCurveTo(44, -70, 150, -66, 250, 0);
  ctx.bezierCurveTo(150, 66, 44, 70, 48, 3);
  ctx.lineTo(6, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(158,176,104,0.8)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(240, 0);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  for (let k = 0; k < 6; k++) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(56 + k * 26, 0);
      ctx.quadraticCurveTo(80 + k * 26, s * 16, 96 + k * 25, s * (44 - k * 6));
      ctx.stroke();
    }
  }
  ctx.restore();
  // The back: green bracts over a pale cup.
  ctx.save();
  ctx.translate(384, 192);
  for (let k = 0; k < 26; k++) {
    ctx.save();
    ctx.rotate(k * 2.39996);
    ctx.fillStyle = ['#4c6a2a', '#5f7d36', '#3f5a24'][k % 3]!;
    ctx.beginPath();
    ctx.ellipse(34, 0, 27, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#6f8a45';
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return toTexture(c, true, false);
}

/** A sunflower facing +z: its stem bent over at the neck, eight leaves folded along their ribs, and the head, a shallow dish of petals. */
function sunflowerGeometry(): THREE.BufferGeometry {
  const b = new GeoBuilder(true);
  const cy = SUN_HEAD_Y + SUN_HEAD_R;
  // The stem takes the middle of the leaf's rib for its picture.
  const green: [number, number, number] = [0.62, 0.66, 0.5];
  const suv = [0.62, 0.72, 0.64, 0.72, 0.64, 0.78, 0.62, 0.78];
  const s = 0.012;
  const rings: Array<[number, number, number]> = [[0, 0, 1], [cy - 0.18, 0, 0.8], [cy - 0.02, 0.0, 0.7], [cy + 0.01, 0.05, 0.6]];
  for (let k = 1; k < rings.length; k++) {
    const [y0, z0, f0] = rings[k - 1]!;
    const [y1, z1, f1] = rings[k]!;
    for (const [ax, az, bx, bz] of [[-s, s, s, s], [s, s, s, -s], [s, -s, -s, -s], [-s, -s, -s, s]] as const) b.quad(ax * f0, y0, z0 + az * f0, bx * f0, y0, z0 + bz * f0, bx * f1, y1, z1 + bz * f1, ax * f1, y1, z1 + az * f1, suv, green);
  }
  for (let k = 0; k < 8; k++) {
    const a = k * 2.39996 + 0.6;
    const y = 0.5 + k * 0.165;
    const len = 0.46 - Math.abs(k - 3) * 0.03;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const w = len * 0.46;
    const tone = 0.78 + 0.05 * k;
    const c: [number, number, number] = [tone, tone, tone];
    // Out and up to the leaf's shoulder, its blade hanging from there, each half dropping from the rib.
    const root: V3 = [0, y, 0];
    const tip: V3 = [dx * len, y - 0.06 - 0.02 * k, dz * len];
    for (const q of [-1, 1]) {
      const e0: V3 = [-dz * w * q, y - 0.05, dx * w * q];
      const e1: V3 = [dx * len - dz * w * q, y - 0.17, dz * len + dx * w * q];
      const v = q < 0 ? 0.985 : 0.515;
      b.quad(...root, ...tip, ...e1, ...e0, [0.505, 0.75, 0.995, 0.75, 0.995, v, 0.505, v], c);
    }
  }
  // The head, tipped down a little as a heavy one hangs, its rim standing forward of its middle; its back a second dish.
  const tilt = 0.28;
  const at = (r: number, a: number, z: number): V3 => {
    const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
    return [x, cy + y * Math.cos(tilt) - z * Math.sin(tilt), 0.06 + y * -Math.sin(tilt) + z * Math.cos(tilt)];
  };
  const n = 10;
  const uv = (r: number, a: number): [number, number] => [0.25 + Math.cos(a) * r * 0.245, 0.5 + Math.sin(a) * r * 0.49];
  const back = (r: number, a: number): [number, number] => [0.75 + Math.cos(a) * r * 0.118, 0.25 + Math.sin(a) * r * 0.236];
  const white: [number, number, number] = [1, 1, 1];
  const R = SUN_HEAD_R;
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2;
    const a1 = ((k + 1) / n) * Math.PI * 2;
    b.tri(...at(0, 0, 0), ...at(R * 0.52, a0, 0.015), ...at(R * 0.52, a1, 0.015), [...uv(0, 0), ...uv(0.52, a0), ...uv(0.52, a1)], white);
    b.quad(...at(R * 0.52, a0, 0.015), ...at(R, a0, 0.045), ...at(R, a1, 0.045), ...at(R * 0.52, a1, 0.015), [...uv(0.52, a0), ...uv(1, a0), ...uv(1, a1), ...uv(0.52, a1)], white);
    b.tri(...at(0, 0, -0.035), ...at(R * 0.7, a1, 0.01), ...at(R * 0.7, a0, 0.01), [...back(0, 0), ...back(1, a1), ...back(1, a0)], white);
  }
  return b.build();
}

function mergeAll(parts: THREE.BufferGeometry[], name: string): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p;
    pos.push(...(g.getAttribute('position').array as Float32Array));
    nrm.push(...(g.getAttribute('normal').array as Float32Array));
    uv.push(...(g.getAttribute('uv').array as Float32Array));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.name = name;
  return g;
}

/** A plant of a pool: where it stands, how far from the ring's centre, its turn, height and size, its tint, and whether it is green wheat. */
export interface Plant {
  x: number;
  z: number;
  d: number;
  yaw: number;
  h: number;
  s: number;
  tint: number;
  green: boolean;
}

/** Across the rows, distance from the nearest tractor pass and from its nearer wheel. */
const passOffset = (v: number) => ((v % FIELD_TILE_V) + FIELD_TILE_V) % FIELD_TILE_V - TRAMLINE.at;
const wheelDistance = (offset: number) => Math.abs(Math.abs(offset) - TRAMLINE.track);
const TRACK_BARE = TRAMLINE.width / 2 + 0.05;
const TRACK_SHOULDER = (TRAMLINE.width + TUFT_WIDTH) / 2;

/** Whether the point `v` m across a field's rows lies on one of its tramlines' wheel tracks, where nothing grows. */
export function inTramline(v: number): boolean {
  return wheelDistance(passOffset(v)) < TRACK_BARE;
}

/**
 * Every plant of `crop` within `radius` of (ox, oz), each at its own spot of its field's lattice (the field's index in
 * `fields` seeds the hash), however many: FieldsView.fill keeps the nearest its pool holds. None stands where `mown` is
 * flat, nor in a field whose state (`states`, by index; all standing if none given) has nothing standing, nor in the
 * wheat or canola tramlines; a green wheat field's plants are `green`.
 */
export function cropPlants(fields: readonly Field[], crop: Crop, radius: number, ox: number, oz: number, mown?: CropCircle, states?: readonly FieldState[]): Plant[] {
  const out: Plant[] = [];
  const lat = LATTICE[crop]!;
  const short = tuft(crop);
  fields.forEach((f, k) => {
    const r = f.rect;
    if (f.crop !== crop || radius <= 0 || ox + radius < r.minX || ox - radius > r.maxX || oz + radius < r.minZ || oz - radius > r.maxZ) return;
    const state = states?.[k];
    if (state && !standing(state)) return;
    const green = state === 'green';
    const { ux, uz, vx, vz } = fieldFrame(f);
    const uc = ox * ux + oz * uz;
    const vc = ox * vx + oz * vz;
    for (let j = Math.floor((vc - radius) / lat.across); j <= Math.ceil((vc + radius) / lat.across); j++) {
      const v = (j + 0.5) * lat.across;
      const half = Math.sqrt(Math.max(0, radius * radius - (v - vc) ** 2));
      // Each row's plants shifted along it by a hash of the row, so the rows do not line up across.
      const shift = (hashInts(k, j, 7) % 1000) / 1000;
      // A row's jitter is small compared with the 24 m between passes.
      const pass = short ? passOffset(v) : Infinity;
      for (let i = Math.floor((uc - half) / lat.along - shift); i <= Math.ceil((uc + half) / lat.along - shift); i++) {
        const h = hashInts(k, i, j);
        const ju = ((h & 0xff) / 255 - 0.5) * lat.along * 0.3;
        const jv = (((h >>> 8) & 0xff) / 255 - 0.5) * lat.across * (crop === 'corn' ? 0.3 : 0.5);
        const u = (i + shift + 0.5) * lat.along + ju;
        const vv = v + jv;
        const wheel = wheelDistance(pass + jv);
        if (wheel < TRACK_BARE) continue;
        const x = u * ux + vv * vx;
        const z = u * uz + vv * vz;
        const dx = Math.min(x - r.minX, r.maxX - x), dz = Math.min(z - r.minZ, r.maxZ - z);
        const edge = Math.min(dx, dz);
        if (edge < FIRST_ROW) continue;
        if (mown?.field === k && isMown(mown, x, z)) continue;
        const d = Math.hypot(x - ox, z - oz);
        if (d > radius) continue;
        const yaw = crop === 'corn' ? f.rowAngle - Math.PI / 2 + (((h >>> 16) & 0xff) / 255 - 0.5) * 0.12 : (((h >>> 16) & 0xff) / 255) * Math.PI * 2;
        let height = 0.92 + (((h >>> 24) & 0xff) / 255) * 0.14;
        if (short && edge < FULL_HEIGHT) {
          const taper = Math.max(0, 1 - (Math.max(dx, dz) - FIRST_ROW) / 2);
          const amount = (FULL_HEIGHT - edge) / (FULL_HEIGHT - FIRST_ROW);
          height *= 1 - (1 - rimHeight(x, z, h, taper, short)) * amount;
        }
        // Part of a tuft inside a wheel track is pressed down. Without
        // this, wind closes a track as soon as individual tufts take over.
        if (wheel < TRACK_SHOULDER) height *= 1 - 0.46 * (TRACK_SHOULDER - wheel) / (TRACK_SHOULDER - TRACK_BARE);
        out.push({ x, z, d, yaw, h: height, s: 0.9 + ((h % 97) / 97) * 0.2, tint: (h >>> 4) & 0xff, green });
      }
    }
  });
  return out;
}

/** One pool of plants: an instanced mesh of `capacity`, refilled from the fields of its crop within its pool's reach. */
interface Pool {
  crop: 'wheat' | 'canola' | 'corn' | 'sunflower';
  mesh: THREE.InstancedMesh;
  /** The ring (round the camera) it is drawn in. */
  ring: { value: THREE.Vector4 };
}

export class FieldsView {
  /** The ground's materials: the ground the headlights light (the renderer's lightGround), as it is neither wet nor detailed. */
  readonly ground: THREE.MeshStandardMaterial[] = [];
  /** The plants' materials, the walls' and the bales', which the headlights light as they do the ground, in the same shading (the renderer's lightGround). */
  readonly crops: THREE.MeshStandardMaterial[] = [];
  /** Each field's state, by its index in the farms' fields and then the valley's. */
  readonly states: readonly FieldState[];
  private readonly fields: readonly Field[];
  private readonly circle: CropCircle;
  private readonly pools: Pool[] = [];
  /** The box round every field, grown by the largest pool: no refill when the camera is far outside it. */
  private readonly near: { minX: number; minZ: number; maxX: number; maxZ: number };
  private ring: CropRing = CROP_RING.high;
  private cellX = NaN;
  private cellZ = NaN;
  private high = false;
  private far = true;
  private readonly u: FieldUniforms;
  private readonly groundMat: THREE.MeshStandardMaterial;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private circleTex: { value: THREE.Texture | null };
  private circleBox: { value: THREE.Vector4 };

  constructor(view: CountryView, wind: WindUniforms) {
    const country = view.world.layout.country;
    this.fields = [...country.farms.fields, ...country.valley.fields];
    this.circle = country.oddities.cropCircle;
    // Halfmoon's wheat (the first, the farms') stands: the combine's circuit and the crop circle are in it.
    this.states = this.fields.map((f, k) => fieldState(f, k === this.circle.field));
    const pad = poolRadius(Math.max(...Object.values(CROP_RING).map((r) => r.ring))) + FIELD_CELL;
    this.near = {
      minX: Math.min(...this.fields.map((f) => f.rect.minX)) - pad,
      minZ: Math.min(...this.fields.map((f) => f.rect.minZ)) - pad,
      maxX: Math.max(...this.fields.map((f) => f.rect.maxX)) + pad,
      maxZ: Math.max(...this.fields.map((f) => f.rect.maxZ)) + pad,
    };
    this.u = {
      uFieldTex: { value: fieldGroundTexture() },
      uWallTex: { value: fieldWallTexture(cornTexture().image as HTMLCanvasElement) },
      uCircleTex: { value: null },
      uCircleBox: { value: new THREE.Vector4() },
      uTallRing: { value: new THREE.Vector4(0, 0, 0, RING_FADE) },
      uWheatRing: { value: new THREE.Vector4(0, 0, 0, RING_FADE) },
      uCropBody: { value: new THREE.Vector4() },
      uCropFootprint: { value: new THREE.Vector3() },
      uGroundNoise: view.city.ground.uniforms.uGroundNoise,
      uLandScan: { value: landScan() },
    };
    this.circleTex = this.u.uCircleTex;
    this.circleBox = this.u.uCircleBox;
    this.buildCircle(view);
    const outlines = this.outlines();
    this.groundMat = this.buildGround(view, wind, outlines);
    this.buildWalls(view, outlines);
    this.buildBales(view);
    this.buildPools(view, wind);
  }

  /** Share each sampled edge between the ears and the stalks during construction only. */
  private outlines(): FieldEdge[][] {
    return this.fields.map((f, k) => CANOPY[this.states[k]!] ? [0, 1, 2, 3].map((side) => fieldEdge(f, side)) : []);
  }

  /**
   * An indexed grid over the field, with the tramlines locked to the same
   * world coordinates as the plants. Draw canopies first to cover the soil
   * underneath them. The corn and sunflowers also close over a walker.
   */
  private buildGround(view: CountryView, wind: WindUniforms, outlines: FieldEdge[][]): THREE.MeshStandardMaterial {
    const b = new FieldBuilder();
    const surface = (f: Field, y: number, field: [number, number, number, number], tint: THREE.Color, outline?: FieldEdge[], under = false) => {
      const { ux, uz, vx, vz } = fieldFrame(f);
      // The worked soil runs out past the field's edge, where the shader tears it.
      const { minX, minZ, maxX, maxZ } = y > SLAB_Y || view.software ? f.rect : insetRect(f.rect, -FIELD_SPILL);
      const vertex = (x: number, z: number, rise = 1, light = 1) => {
        b.harvest(x, y, z, tint, rise, light);
        b.uv.push((x * ux + z * uz) / FIELD_TILE_U, (x * vx + z * vz) / FIELD_TILE_V);
        b.field.push(...field);
        b.edge.push(y > SLAB_Y ? FIELD_SPILL : Math.min(x - f.rect.minX, f.rect.maxX - x, z - f.rect.minZ, f.rect.maxZ - z));
      };
      // Keep the soil rectangular. On a standing crop, leave the outside
      // course of cells for the more closely sampled edge.
      const base = b.pos.length / 3;
      const rim = outline ? 1 : 0;
      const nx = Math.ceil((maxX - minX) / HARVEST_STEP) - 2 * rim;
      const nz = Math.ceil((maxZ - minZ) / HARVEST_STEP) - 2 * rim;
      const stepX = (maxX - minX) / (nx + 2 * rim);
      const stepZ = (maxZ - minZ) / (nz + 2 * rim);
      for (let j = 0; j <= nz; j++) {
        const z = maxZ - stepZ * (j + rim);
        for (let i = 0; i <= nx; i++) {
          const x = minX + stepX * (i + rim);
          const a = b.pos.length / 3;
          vertex(x, z);
          if (i === nx || j === nz) continue;
          const d = a + nx + 1;
          if (under) b.indices.push(a, d, d + 1, a, d + 1, a + 1);
          else b.indices.push(a, a + 1, d + 1, a, d + 1, d);
        }
      }
      if (!outline) return;
      const stride = nx + 1;
      const start = [0, nx, nz * stride + nx, nz * stride];
      const step = [1, stride, -1, -stride];
      for (let side = 0; side < 4; side++) {
        const line = outline[side]!;
        const first = b.pos.length / 3;
        for (const p of line.points) vertex(p.x, p.z, p.rise, p.light);
        b.joinEdge(line, first, base + start[side]!, step[side]!, side % 2 ? nz : nx, under);
      }
    };
    this.fields.forEach((f, k) => {
      const state = this.states[k]!;
      const top = CANOPY[state];
      if (!top) return;
      const field: [number, number, number, number] = [
        groundLayer(top.top), tuft(f.crop) ? RING_WHEAT : RING_TALL, top.sway, this.circle.field === k ? FLAG_CIRCLE : FLAG_CANOPY,
      ];
      const tint = state === 'canola' ? BLOOM : WHITE;
      surface(f, top.y, field, tint, outlines[k]);
      if (TALL_CROPS.has(f.crop)) surface(f, top.y, field, tint, outlines[k], true);
    });
    this.fields.forEach((f, k) => {
      surface(f, SLAB_Y, [groundLayer(floorLayer(this.states[k]!)), RING_NONE, 0, 0], WHITE);
    });
    const geo = b.build();
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: view.software ? THREE.DoubleSide : THREE.FrontSide });
    mat.name = 'field-ground';
    if (!view.software) mat.defines = { FIELD_SCAN: '' };
    fieldGround(mat, this.u, wind);
    this.ground.push(mat);
    view.add(geo, mat, { name: 'field-ground', split: false });
    return mat;
  }

  /**
   * The walls of the standing crops' stalks round each field, from the ground to a ragged top over its canopy, facing
   * out (the corn's and the sunflowers' in too, seen from among them); and round the crop circle the wheat left standing, facing in to the mown ground: wherever a boundary of its
   * pattern has standing wheat on one side and none on the other. Each keeps out of its ring.
   */
  private buildWalls(view: CountryView, outlines: FieldEdge[][]): void {
    const b = new FieldBuilder();
    this.fields.forEach((f, k) => {
      const state = this.states[k]!;
      const top = CANOPY[state];
      if (!top) return;
      const ring = tuft(f.crop) ? RING_WHEAT : RING_TALL;
      const tint = state === 'green' ? GREEN_TINT : state === 'canola' ? BLOOM : WHITE;
      for (const line of outlines[k]!) {
        b.stalks(line, top, ring, tint, 1);
        if (TALL_CROPS.has(f.crop)) b.stalks(line, top, ring, tint, -1);
      }
    });
    const cc = this.circle;
    const f = this.fields[cc.field];
    if (f && CANOPY[this.states[cc.field]!]) {
      const h = CANOPY.ripe!.y + CANOPY.ripe!.lift;
      for (const m of cc.mown) {
        for (const [r, inward] of [[m.r1, true], [m.r0, false]] as const) {
          if (r <= 0) continue;
          const length = r * Math.PI * 2;
          const n = Math.max(12, Math.ceil(length / 2.5));
          // Run whole tiles around a ring. Reverse the texture coordinates
          // with the geometry on the inner bank so neighbouring stems meet.
          const step = Math.max(1, Math.round(length / TUFT_TILE_U)) / n;
          for (let i = 0; i < n; i++) {
            const a0 = (i / n) * Math.PI * 2;
            const a1 = ((i + 1) / n) * Math.PI * 2;
            const am = (a0 + a1) / 2;
            // Standing wheat just outside this edge and mown ground just inside it: a wall facing the mown side.
            const out = r + (inward ? 0.3 : -0.3);
            const inn = r + (inward ? -0.3 : 0.3);
            const sx = m.cx + Math.cos(am) * out;
            const sz = m.cz + Math.sin(am) * out;
            const ix = m.cx + Math.cos(am) * inn;
            const iz = m.cz + Math.sin(am) * inn;
            if (isMown(cc, sx, sz) || !isMown(cc, ix, iz)) continue;
            if (sx < f.rect.minX || sx > f.rect.maxX || sz < f.rect.minZ || sz > f.rect.maxZ) continue;
            const p0 = [m.cx + Math.cos(a0) * r, m.cz + Math.sin(a0) * r] as const;
            const p1 = [m.cx + Math.cos(a1) * r, m.cz + Math.sin(a1) * r] as const;
            // A wall faces to the right of its way: from a0 to a1 (the angle rising) it faces the circle's middle, the
            // mown side of its outer edge; turned round, out, the mown side of an inner one.
            if (inward) wall(b, p0[0], p0[1], p1[0], p1[1], h, i * step, (i + 1) * step, [wallLayer('wheat'), RING_WHEAT, 0, 0], WHITE);
            else wall(b, p1[0], p1[1], p0[0], p0[1], h, (i + 1) * step, i * step, [wallLayer('wheat'), RING_WHEAT, 0, 0], WHITE);
          }
        }
      }
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, alphaTest: 0.5, roughness: 0.9, side: view.software ? THREE.DoubleSide : THREE.FrontSide });
    mat.name = 'field-walls';
    fieldWalls(mat, this.u);
    this.crops.push(mat);
    view.add(b.build(), mat, { name: 'field-walls', split: false });
  }

  /** The small bales on every field of stubble (fieldBales): boxes of straw, one mesh casting shadows. */
  private buildBales(view: CountryView): void {
    const b = new FieldBuilder();
    let any = false;
    this.fields.forEach((f, k) => {
      if (this.states[k] !== 'stubble') return;
      for (const q of fieldBales(f, k)) {
        any = true;
        bale(b, q.x, q.z, q.yaw, 0.85 + ((hashInts(Math.round(q.x * 10), Math.round(q.z * 10)) & 0xff) / 255) * 0.2);
      }
    });
    if (!any) return;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    mat.name = 'field-bales';
    fieldWalls(mat, this.u);
    this.crops.push(mat);
    view.add(b.build(), mat, { name: 'field-bales', split: false, shadow: true });
  }


  /**
   * The crop circle's mown ground: its pattern painted as flattened straw, swirled the way the stalks were laid, on a square
   * of canvas that lies a hand over the wheat's slab. Only the pattern shows (alpha-tested), so the wheat round it ripples on.
   */
  private buildCircle(view: CountryView): void {
    const cc = this.circle;
    const side = (cc.radius + 2) * 2;
    const S = 1024;
    const scale = S / side;
    const [c, ctx] = canvas(S, S);
    const at = (x: number, z: number): [number, number] => [(x - cc.cx + side / 2) * scale, (z - cc.cz + side / 2) * scale];
    ctx.beginPath();
    for (const m of cc.mown) {
      const [px, pz] = at(m.cx, m.cz);
      ctx.moveTo(px + m.r1 * scale, pz);
      ctx.arc(px, pz, m.r1 * scale, 0, Math.PI * 2);
      if (m.r0 > 0) {
        ctx.moveTo(px + m.r0 * scale, pz);
        ctx.arc(px, pz, m.r0 * scale, 0, Math.PI * 2, true);
      }
    }
    ctx.fillStyle = '#c9ae6a';
    ctx.fill();
    // Stalks laid round in a swirl: strokes along each point's tangent about the pattern's centre, light and dark.
    ctx.save();
    ctx.clip();
    const [cx, cz] = at(cc.cx, cc.cz);
    for (let k = 0; k < 9000; k++) {
      const h = hashInts(k, 31);
      const a = ((h & 0xffff) / 0xffff) * Math.PI * 2;
      const r = ((h >>> 16) / 0xffff) * cc.radius * scale;
      const x = cx + Math.cos(a) * r;
      const y = cz + Math.sin(a) * r;
      const len = 7 + (hashInts(k, 32) % 9);
      // Along the tangent, with a little turn in it (clockwise on the ground).
      const t = a + Math.PI / 2 + 0.25;
      ctx.strokeStyle = k % 3 === 0 ? 'rgba(170,128,60,0.5)' : k % 3 === 1 ? 'rgba(255,248,214,0.7)' : 'rgba(214,184,110,0.5)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(t) * len, y + Math.sin(t) * len);
      ctx.stroke();
    }
    ctx.restore();
    const tex = toTexture(c, true, false);
    // The canopy over Halfmoon's wheat is cut away where this pattern is (fieldGround's circle).
    this.circleTex.value = tex;
    this.circleBox.value.set(cc.cx - side / 2, cc.cz - side / 2, 1 / side, 1);
    const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    mat.name = 'crop-circle';
    this.ground.push(mat);
    const geo = new THREE.PlaneGeometry(side, side).rotateX(-Math.PI / 2).translate(cc.cx, SLAB_Y + 0.012, cc.cz);
    view.add(geo, mat, { name: 'crop-circle', split: false });
  }

  private buildPools(view: CountryView, wind: WindUniforms): void {
    const corn = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: cornTexture(), alphaTest: 0.5, roughness: 0.86 });
    corn.name = 'county-corn';
    insideRing(corn, this.u.uTallRing, 'gta7-county-corn', wind);
    const ripple = (shader: THREE.WebGLProgramParametersWithUniforms) => {
      Object.assign(shader.uniforms, wind, { uCropBody: this.u.uCropBody, uCropFootprint: this.u.uCropFootprint });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
uniform float uWindTime;
uniform float uWindAmp;
uniform vec2 uWindDir;
uniform vec4 uCropBody;
uniform vec3 uCropFootprint;`).replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  // The ripple the canopy shows (fieldGround), the tops leaning downwind with it.
  vec2 at = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xz;
  float along = dot( at, uWindDir );
  float wave = sin( along * 0.21 - uWindTime * 1.7 ) * 0.6 + sin( along * 0.47 + dot( at, vec2( -uWindDir.y, uWindDir.x ) ) * 0.13 - uWindTime * 2.6 ) * 0.4;
  float k = position.y / ${WHEAT_H.toFixed(2)};
  vec3 lean = vec3( uWindDir.x, 0.0, uWindDir.y ) * ( 0.04 + 1.6 * uWindAmp ) * ( 0.5 + 0.5 * wave ) * k * k;
  // Bend from the base under the chassis. The crop springs up over a longer distance behind a faster car.
  if ( uCropFootprint.x > 0.0 ) {
    vec2 delta = at - uCropBody.xy;
    vec2 drive = uCropBody.zw;
    vec2 right = vec2( drive.y, -drive.x );
    float lateral = dot( delta, right );
    float alongCar = dot( delta, drive );
    float bend = 1.0 - smoothstep( uCropFootprint.x, uCropFootprint.x + 0.6, abs( lateral ) );
    bend *= 1.0 - smoothstep( uCropFootprint.y, uCropFootprint.y + 0.75, alongCar );
    bend *= 1.0 - smoothstep( uCropFootprint.y, uCropFootprint.y + uCropFootprint.z, -alongCar );
    transformed.y *= 1.0 - 0.87 * bend;
    lean.xz += ( drive * 0.48 + right * sign( lateral ) * 0.36 ) * bend * k;
  }
  transformed += inverse( mat3( modelMatrix * instanceMatrix ) ) * lean;
}`,
      );
      // A stalk is lit all the way round. Its tips see the sky like the canopy behind them, whichever card faced us.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize( mix( normal, viewMatrix[ 1 ].xyz, 0.62 * smoothstep( 0.25, 0.9, vMapUv.y ) ) );',
      );
    };
    const sun = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: sunflowerTexture(), alphaTest: 0.5, roughness: 0.85, side: THREE.DoubleSide });
    sun.name = 'county-sunflowers';
    insideRing(sun, this.u.uTallRing, 'gta7-county-sunflowers', undefined, (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
// A sunflower in seed no longer follows the sun: the heads hang to the south-east, where the morning warms them, which is
// towards the highway and Creek Road too; each a good way off its neighbours', and one in eight any way it likes.
vec3 sunTurn( vec3 v ) {
  float h = fract( sin( dot( instanceMatrix[ 3 ].xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
  float g = fract( h * 57.31 );
  float a = 0.7 + ( h - 0.5 ) * ( g < 0.125 ? 6.2 : 1.5 ) - atan( instanceMatrix[ 2 ].x, instanceMatrix[ 2 ].z );
  return vec3( v.x * cos( a ) + v.z * sin( a ), v.y, -v.x * sin( a ) + v.z * cos( a ) );
}`,
        )
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = sunTurn( objectNormal );')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = sunTurn( transformed );');
    });
    this.crops.push(corn, sun);
    const make = (crop: Pool['crop'], geo: THREE.BufferGeometry, mat: THREE.Material, ring: { value: THREE.Vector4 }, capacity: number, shadow: boolean) => {
      const mesh = new THREE.InstancedMesh(geo, mat, capacity);
      mesh.name = `crops-${crop}`;
      // Warm the tinted program the first refill uses. Software draws no individual stalks.
      if (!view.software) mesh.setColorAt(0, this.c);
      mesh.count = 0;
      mesh.visible = false;
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      view.moving.add(mesh);
      this.pools.push({ crop, mesh, ring });
    };
    const most = CROP_RING.high;
    make('corn', cornGeometry(), corn, this.u.uTallRing, most.corn, true);
    const geo = tuftGeometry();
    for (const crop of ['wheat', 'canola'] as const) {
      if (!this.fields.some((f) => f.crop === crop)) continue;
      const mat = new THREE.MeshStandardMaterial({ map: toTexture(tuftCard(crop), true, false), alphaTest: 0.4, roughness: 0.93, side: THREE.DoubleSide });
      mat.name = `county-${crop}`;
      insideRing(mat, this.u.uWheatRing, 'gta7-county-tuft', wind, ripple);
      this.crops.push(mat);
      make(crop, geo, mat, this.u.uWheatRing, most.wheat, false);
    }
    make('sunflower', sunflowerGeometry(), sun, this.u.uTallRing, most.sunflower, true);
  }

  /** The tier's rings and pools (CROP_RING), and on High the canopies' gusts; software draws the canopies alone. */
  setTier(ring: CropRing, tier: QualityTier | 'software'): void {
    this.ring = ring;
    this.cellX = NaN;
    const detail = tier === 'high';
    if ((this.groundMat.defines?.FIELD_DETAIL !== undefined) !== detail) {
      this.groundMat.defines = { ...(tier === 'software' ? {} : { FIELD_SCAN: '' }), ...(detail ? { FIELD_DETAIL: '' } : {}) };
      this.groundMat.needsUpdate = true;
    }
  }

  /**
   * Each frame, with the camera at (x, y, z): the rings round it, the pools refilled on a new cell or when the camera rises past RING_TOP or comes back down.
   */
  update(x: number, y: number, z: number, players?: readonly PlayerView[]): void {
    const cx = Math.floor(x / FIELD_CELL);
    const cz = Math.floor(z / FIELD_CELL);
    const high = y > RING_TOP;
    if (cx !== this.cellX || cz !== this.cellZ || high !== this.high) this.refill(x, z, cx, cz, high);
    this.u.uTallRing.value.set(x, z, this.far ? 0 : this.ring.ring, RING_FADE);
    this.u.uWheatRing.value.set(x, z, this.far ? 0 : this.ring.wheatRing, RING_FADE);
    this.u.uCropFootprint.value.x = 0;
    if (!this.far && players) {
      let closest = this.ring.wheatRing + 8;
      for (const p of players) {
        const v = p.character.vehicle;
        if (!v || v.pos.y > 1.2) continue;
        const d = Math.hypot(v.pos.x - x, v.pos.z - z);
        if (d >= closest) continue;
        closest = d;
        const h = v.heading + (v.forwardSpeed < 0 ? Math.PI : 0);
        // Keep the car inside the detailed plants on Low, where the chase camera is almost a full ring behind it.
        if (this.ring.wheatRing > 0) this.u.uWheatRing.value.w = Math.min(RING_FADE, this.ring.wheatRing * 0.25);
        this.u.uCropBody.value.set(v.pos.x, v.pos.z, Math.sin(h), Math.cos(h));
        this.u.uCropFootprint.value.set(v.halfW + 0.28, v.halfL + 0.28, 0.75 + Math.min(7, v.speed * 0.25));
      }
    }
  }

  private refill(x: number, z: number, cx: number, cz: number, high: boolean): void {
    this.cellX = cx;
    this.cellZ = cz;
    this.high = high;
    const n = this.near;
    this.far = high || x < n.minX || x > n.maxX || z < n.minZ || z > n.maxZ;
    // Far from every field (the city) with the pools emptied already, there is nothing to refill.
    if (this.far && this.pools.every((p) => p.mesh.count === 0)) return;
    const ox = (cx + 0.5) * FIELD_CELL;
    const oz = (cz + 0.5) * FIELD_CELL;
    for (const pool of this.pools) {
      const budget = pool.crop === 'canola' ? 'wheat' : pool.crop;
      const ring = budget === 'wheat' ? this.ring.wheatRing : this.ring.ring;
      this.fill(pool, this.far ? 0 : poolRadius(ring), ox, oz, this.far ? 0 : this.ring[budget]);
    }
  }

  /**
   * Refills `pool` with its plants within `radius` of (ox, oz), at most `cap`, the nearest kept; an empty pool is not
   * drawn, and only the instances it holds go up to the GPU.
   */
  private fill(pool: Pool, radius: number, ox: number, oz: number, cap: number): void {
    const out = cropPlants(this.fields, pool.crop, radius, ox, oz, this.circle, this.states);
    if (out.length > cap) out.sort((a, b) => a.d - b.d).length = cap;
    const mesh = pool.mesh;
    out.forEach((o, n) => {
      this.q.setFromAxisAngle(this.up, o.yaw);
      const tall = o.green ? GREEN_WHEAT : pool.crop === 'canola' ? 1.2 : 1;
      this.m.compose(this.p.set(o.x, 0, o.z), this.q, this.s.set(o.s, o.s * o.h * tall, o.s));
      mesh.setMatrixAt(n, this.m);
      const t = o.tint / 255;
      // Thin and yellow in places, thick and dark in others, as the canopies are (FIELD_LAND).
      const poor = valueNoise(o.x, o.z, 17, 731);
      if (pool.crop === 'corn') this.c.setRGB(0.7 + 0.32 * poor + t * 0.08, 0.76 + 0.13 * poor + t * 0.05, 0.62);
      else if (pool.crop === 'wheat') this.c.setRGB(0.79 + t * 0.24, 0.72 + t * 0.26, 0.62 + t * 0.24);
      else if (pool.crop === 'canola') this.c.setRGB(0.6 + t * 0.28 - 0.16 * poor, 0.68 + t * 0.2 - 0.1 * poor, 0.52 + t * 0.2);
      else this.c.setRGB(0.9 + t * 0.1, 0.9 + t * 0.1, 0.9);
      if (o.green) this.c.multiply(GREEN_TINT);
      mesh.setColorAt(n, this.c);
    });
    mesh.count = out.length;
    mesh.visible = out.length > 0;
    if (out.length === 0) return;
    for (const a of [mesh.instanceMatrix, mesh.instanceColor!]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, out.length * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

/** A wall of stalks from (ax, az) to (bx, bz), facing to the right of that way, `h` tall, u from u0 to u1. */
function wall(b: FieldBuilder, ax: number, az: number, bx: number, bz: number, h: number, u0: number, u1: number, field: readonly [number, number, number, number], tint: THREE.Color): void {
  const len = Math.hypot(bx - ax, bz - az);
  // Facing right of a to b, seen from above with x right and z down: (b - a) x up.
  const n: [number, number, number] = [-(bz - az) / len, 0, (bx - ax) / len];
  const p = [[ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az]] as const;
  const uv = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]] as const;
  b.quad(p, n, uv, field, tint);
}

/** A small bale at (x, z), its length along `yaw`, `k` of the usual size: five faces (none under it) in the straw layer. */
function bale(b: FieldBuilder, x: number, z: number, yaw: number, k: number): void {
  const l = (BALE.len * k) / 2;
  const w = (BALE.w * k) / 2;
  const h = BALE.h * k;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  // Local (along, across) to world: along is (sin yaw, cos yaw), across (cos yaw, -sin yaw).
  const P = (a: number, q: number, y: number): [number, number, number] => [x + a * s + q * c, y, z + a * c - q * s];
  const field: [number, number, number, number] = [wallLayer('bale'), RING_NONE, 0, 0];
  const ends = new THREE.Color(1.12, 1.08, 0.98);
  // Walked so that each faces out (a quad faces right of its foot's way).
  const sides: Array<[number, number, number, number, THREE.Color]> = [
    [l, w, -l, w, WHITE],
    [-l, w, -l, -w, ends],
    [-l, -w, l, -w, WHITE],
    [l, -w, l, w, ends],
  ];
  for (const [a0, q0, a1, q1, tint] of sides) {
    const p0 = P(a0, q0, 0);
    const p1 = P(a1, q1, 0);
    const dx = p1[0] - p0[0];
    const dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dz);
    b.quad([p0, p1, P(a1, q1, h), P(a0, q0, h)], [-dz / len, 0, dx / len], [[0, 0], [len / 4, 0], [len / 4, 0.36], [0, 0.36]], field, tint);
  }
  b.quad([P(l, -w, h), P(l, w, h), P(-l, w, h), P(-l, -w, h)], [0, 1, 0], [[0, 0.4], [0, 0.6], [l / 2, 0.6], [l / 2, 0.4]], field, new THREE.Color(1.05, 1.03, 0.96));
}
