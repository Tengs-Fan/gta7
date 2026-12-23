// The ground of the parks and Civic Plaza (High, Medium and Low): the lawn's own material with the park map over it
// (parkMap.ts): setts laid on the paths and in courses round the fountain, gravel that the grass creeps into, dark bark in the beds
// and pits, earth where feet have worn the grass away, and on the plaza sawn granite in slabs with dark bands. Three
// samples of scans and one of the map more than a lawn takes.

import * as THREE from 'three';
import { assets } from '../assets';
import type { Rect } from '../../world/layout';
import { landScan } from '../country/land';
import { GeoBuilder } from '../geo';
import type { CityView } from './index';
import { PARK_MAP, PARK_MAP_H, PARK_MARGIN, PARK_STEP, parkMapData, type ParkArea } from './parkMap';
import type { Rect4 } from './verges';
import { NO_RECT, rectRange, setGroundAttribute, type GroundRange } from './surfaces';

/** The park a patch of ground belongs to, or null. */
export const parkOf = (plan: readonly ParkArea[], r: Rect): ParkArea | null => plan.find((a) => r.minX >= a.box.minX - 0.01 && r.maxX <= a.box.maxX + 0.01 && r.minZ >= a.box.minZ - 0.01 && r.maxZ <= a.box.maxZ + 0.01) ?? null;

const PARS = /* glsl */ `
uniform sampler2D uParkMap;
uniform sampler2D uParkSett;
uniform sampler2D uParkSettN;
uniform sampler2D uParkScan;
uniform float uWet;
varying vec4 vPark;
varying float vSquare;
float pkHard = 0.0;
float pkSett = 0.0;
float pkLoose = 0.0;
vec2 pkUv = vec2( 0.0 );
/** 1 on the line at whole numbers of p, w half its width in the same units, no thinner than a pixel. */
float pkLine( float p, float w ) {
  float f = max( fwidth( p ), 1e-5 );
  return ( 1.0 - smoothstep( w, w + f, abs( fract( p + 0.5 ) - 0.5 ) ) ) * min( 1.0, 2.0 * w / f + 0.15 );
}`;

const ALBEDO = /* glsl */ `
{
  vec4 pk = texture2D( uParkMap, vPark.xy );
  vec2 from = vPark.zw;
  float r = length( from );
  float n1 = gN( gp * 0.47 + 0.59 );
  float n2 = gN( gp * 0.11 + 0.37 );
  vec3 fine = texture2D( uParkScan, gp / 2.3 ).rgb;
  vec3 pebble = texture2D( uParkScan, gp.yx / 0.7 ).rgb;
  // Trodden: the blades thin out, then earth.
  float worn = smoothstep( 0.34, 0.66, pk.a + ( n1 - 0.5 ) * 0.75 );
  vec3 col = mix( diffuseColor.rgb, vec3( 0.2, 0.152, 0.1 ) * fine.r * 2.0 * mix( 0.85, 1.15, n2 ), worn * 0.88 );
  // Bark and turned soil.
  float bed = smoothstep( 0.46, 0.54, pk.b + ( n1 - 0.5 ) * 0.1 );
  col = mix( col, mix( vec3( 0.075, 0.045, 0.028 ), vec3( 0.15, 0.088, 0.05 ), pebble.b ) * ( 0.35 + 1.3 * fine.b ), bed );
  // Gravel, rolled pale in the middle and loose at the sides.
  float gravel = smoothstep( 0.42, 0.58, pk.g + ( n1 - 0.5 ) * 0.4 );
  vec3 stones = mix( vec3( 0.3, 0.25, 0.19 ), vec3( 0.42, 0.37, 0.29 ), smoothstep( 0.6, 1.0, pk.g ) * 0.7 + 0.3 * n2 ) * ( 0.5 + 0.35 * pebble.g + 0.65 * texture2D( uParkScan, mat2( 0.8, -0.6, 0.6, 0.8 ) * gp / 0.19 ).g );
  // Raked and trodden: long pale and dark drifts, no pattern.
  stones *= mix( 0.86, 1.1, gN( gp * 0.23 + 0.13 ) );
  col = mix( col, stones, gravel );
  pkLoose = max( bed, gravel );
  float paved = smoothstep( 0.48, 0.52, pk.r );
  float inside = ( pk.r - 0.5 );
  if ( paved > 0.0 ) {
    vec3 stone;
    if ( vSquare < 0.5 ) {
      // Setts in the path's bond, a course of larger stones at its edge and rings of darker ones round the fountain.
      pkUv = abs( from.x ) < abs( from.y ) ? gp.yx / 2.4 : gp / 2.4;
      vec3 sett = texture2D( uParkSett, pkUv ).rgb;
      stone = sett * mix( vec3( 3.1, 2.75, 2.45 ), vec3( 3.5, 2.6, 2.1 ), n2 ) * mix( 0.88, 1.1, n1 );
      float ring = r < 9.4 ? max( pkLine( r / 2.05 - 0.09, 0.055 ), 0.0 ) : 0.0;
      stone = mix( stone, sett * vec3( 1.35, 1.32, 1.3 ), ring );
      float edge = 1.0 - smoothstep( 0.2, 0.22, inside );
      stone = mix( stone, vec3( 0.3, 0.285, 0.26 ) * mix( 0.8, 1.15, n1 ) * ( 0.7 + 0.6 * pebble.g ), edge );
      float along = abs( from.x ) < abs( from.y ) ? from.y : from.x;
      stone *= 1.0 - 0.6 * edge * pkLine( r < 9.4 ? atan( from.y, from.x ) * 12.0 : along / 0.8, 0.012 );
      stone *= 1.0 - 0.55 * ( 1.0 - smoothstep( 0.0, 0.03, abs( inside - 0.21 ) - 0.004 ) );
      // Moss and earth in the joints by the grass, clean where people walk.
      float dirty = ( 1.0 - smoothstep( 0.2, 0.5, inside ) ) * smoothstep( 0.35, 0.7, n1 );
      stone = mix( stone, vec3( 0.085, 0.09, 0.04 ), dirty * 0.45 );
      pkSett = paved * ( 1.0 - edge );
    } else {
      // Sawn granite, 1.2 by 0.6 m in a running bond; round the fountain in rings, and dark bands that divide it.
      vec2 p = r < 12.5 ? vec2( ( atan( from.y, from.x ) / 6.2831853 + 0.5 ) * floor( max( r, 3.0 ) / 0.6 ) * 4.0, r / 0.6 ) : vec2( gp.x / 1.2, gp.y / 0.6 );
      if ( r >= 12.5 ) p.x += 0.5 * mod( floor( p.y ), 2.0 );
      float tone = gHash( floor( p ) );
      float joint = max( pkLine( p.y, 0.008 ), r < 12.5 ? 0.0 : pkLine( p.x, 0.004 ) );
      stone = mix( vec3( 0.3, 0.29, 0.275 ), vec3( 0.41, 0.395, 0.37 ), tone ) * ( 0.8 + 0.4 * pebble.g ) * mix( 0.84, 1.08, n2 ) * mix( 0.92, 1.06, n1 );
      vec2 b = abs( from );
      float band = r < 12.5 ? step( 11.9, r ) + step( 7.2, r ) * step( r, 7.8 ) : step( fract( b.x / 9.6 + 0.03 ), 0.0625 ) + step( fract( b.y / 9.6 + 0.03 ), 0.0625 );
      stone = mix( stone, vec3( 0.1, 0.1, 0.105 ) * ( 0.7 + 0.6 * pebble.g ), min( band, 1.0 ) );
      stone *= 1.0 - 0.55 * joint;
      // Gum, drips and the way through, darker.
      float gum = smoothstep( 0.8, 0.84, gN( gp * 1.9 + 0.3 ) );
      stone *= 1.0 - 0.3 * gum;
    }
    col = mix( col, stone * ( 1.0 - 0.4 * uWet ), paved );
    pkHard = paved;
  }
  diffuseColor.rgb = col;
}`;

const ROUGH = /* glsl */ `
roughnessFactor = mix( roughnessFactor, mix( vSquare < 0.5 ? 0.85 : 0.62, 0.2, uWet ), pkHard );
roughnessFactor = mix( roughnessFactor, 0.95, pkLoose * ( 1.0 - pkHard ) );`;

/** The grass's material made the parks'. */
function parkPatch(mat: THREE.MeshStandardMaterial, view: CityView, map: THREE.Texture): THREE.MeshStandardMaterial {
  const sett = assets.texture('tex.brick_pavement_02.albedo');
  const settN = assets.texture('tex.brick_pavement_02.normal');
  const grey = new THREE.DataTexture(new Uint8Array([60, 56, 50, 255]), 1, 1);
  const flat = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  grey.needsUpdate = flat.needsUpdate = true;
  for (const t of [sett, settN]) {
    if (!t) continue;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    view.ground.textures.add(t);
  }
  const uniforms = { uParkMap: { value: map }, uParkSett: { value: sett ?? grey }, uParkSettN: { value: settN ?? flat }, uParkScan: { value: landScan() }, uWet: view.wet.uniforms.uWet };
  const prior = mat.onBeforeCompile;
  const priorKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prior.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aPark;\nattribute float aSquare;\nvarying vec4 vPark;\nvarying float vSquare;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPark = aPark;\nvSquare = aSquare;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${ALBEDO}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${ROUGH}`)
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', `mapN.xy *= normalScale * ( 1.0 - max( pkHard, 0.6 * pkLoose ) );
	if ( pkSett > 0.0 ) mapN.xy += pkSett * 1.2 * ( texture2D( uParkSettN, pkUv ).xy * 2.0 - 1.0 );`));
  };
  mat.customProgramCacheKey = () => `${priorKey()}|gta7-park`;
  return mat;
}

/** The parks' patches (ground.ts gives each its geometry) in one mesh. */
export function addParkGround(view: CityView, g: GeoBuilder, spans: ReadonlyArray<{ start: number; end: number; area: ParkArea; inner: Rect4; lawn: boolean }>): void {
  const map = new THREE.DataTexture(parkMapData(view.world.layout), PARK_MAP, PARK_MAP_H, THREE.RGBAFormat, THREE.UnsignedByteType);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  const geo = setGroundAttribute(g.build(), spans.map((s) => rectRange(s.start, s.end, s.inner)), NO_RECT);
  const range = (s: (typeof spans)[number], fill: GroundRange['fill']): GroundRange => ({ start: s.start, end: s.end, fill });
  setGroundAttribute(geo, spans.map((s) => range(s, (x, _y, z, out) => {
    out[0] = (s.area.u + (x - s.area.box.minX + PARK_MARGIN) / PARK_STEP) / PARK_MAP;
    out[1] = (s.area.v + (z - s.area.box.minZ + PARK_MARGIN) / PARK_STEP) / PARK_MAP_H;
    out[2] = x - s.area.cx;
    out[3] = z - s.area.cz;
  })), [0, 0, 0, 0], 'aPark');
  setGroundAttribute(geo, spans.map((s) => range(s, (_x, _y, _z, out) => void (out[0] = s.area.square ? 1 : 0))), [0], 'aSquare');
  setGroundAttribute(geo, spans.filter((s) => s.lawn).map((s) => rectRange(s.start, s.end, [s.area.box.minX, s.area.box.minZ, s.area.box.maxX, s.area.box.maxZ])), [0, 0, 0, 0], 'aLawn');
  setGroundAttribute(geo, [], [0, 0, 0, 0], 'aLawnPaths');
  const mat = parkPatch(view.ground.patch(view.ground.material('grass'), 'grass', true), view, map);
  mat.name = 'ground-park';
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -1;
  view.add(geo, mat, { name: 'ground-park' });
}
