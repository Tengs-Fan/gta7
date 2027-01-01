// The county's dirt as the land's own scan has it (land.ts landScan), for every pad, yard, lane, drive and shoulder laid over the
// grass: in world metres, packed pale where wheels run and loose and darker between, so a yard is one ground with its road.

import * as THREE from 'three';
import { assets } from '../assets';
import { landScan } from './land';
import type { GroundRange } from '../city/surfaces';

const DIRT = /* glsl */ `
{
  vec2 dp = vDirt.xz;
  vec3 d1 = texture2D( uLandScan, dp / 3.4 * uDirtTone.w ).rgb;
  vec3 d2 = texture2D( uLandScan, dp.yx / 13.7 ).rgb;
  float dBroad = texture2D( uLandScan, dp / 41.0 + 0.3 ).r * 2.0;
  float worn = smoothstep( 0.55, 1.35, dBroad * mix( 1.0, d2.b * 2.0, 0.4 ) );
  vec3 loose = vec3( 0.185, 0.138, 0.095 ) * d1.r * 2.0;
  vec3 packed = vec3( 0.29, 0.232, 0.168 ) * mix( 1.0, d1.b * 2.0, 0.55 );
  diffuseColor.rgb = mix( loose, packed, worn ) * mix( 1.0, d2.r * 2.0, 0.45 ) * uDirtTone.rgb;
}`;

/** How far (m) a pad's dirt is trodden out over the grass round it. */
export const SPILL = 1.3;
/** The spill's edge: tongues and crumbs past the pad's own edges (aGround), which stays whole. */
const FRAY = /* glsl */ `
if ( gRect() < - ${SPILL.toFixed(2)} * smoothstep( 0.28, 0.72, gN( vDirt.xz * 0.19 + 0.4 ) * 0.62 + gN( vDirt.xz * 0.83 + 0.1 ) * 0.38 ) ) discard;`;

/** The fray's reading of the vertices from `start` on: `inside` gives how far in from each of a piece's two long edges one lies. */
export function strayRange(start: number, end: number, inside: (x: number, z: number) => readonly [number, number]): GroundRange {
  return {
    start, end,
    fill: (x, _y, z, out) => {
      const [a, b] = inside(x, z);
      out[0] = a;
      out[1] = b;
      out[2] = out[3] = 99;
    },
  };
}

/** Boards out in the weather: silvered, worn along the middle, with the street's dust lying on them in drifts and in their joints. */
export function withDustyBoards<T extends THREE.MeshStandardMaterial>(mat: T): T {
  if (!assets.texture('tex.land.orm')) return mat;
  const prior = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prior(shader, renderer);
    shader.uniforms.uLandScan = { value: landScan() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDirt;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDirt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uLandScan;\nvarying vec3 vDirt;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  float grit = texture2D( uLandScan, vDirt.xz / 2.3 ).r * 2.0;
  float broad = texture2D( uLandScan, vDirt.xz / 11.0 + 0.3 ).r * 0.6 + texture2D( uLandScan, vDirt.zx / 4.7 ).b * 0.4;
  float board = dot( diffuseColor.rgb, vec3( 0.333 ) );
  vec3 grey = mix( diffuseColor.rgb, vec3( 1.12, 1.03, 0.92 ) * board, 0.62 );
  float dust = smoothstep( 0.36, 0.66, broad + 0.16 * ( grit - 1.0 ) );
  diffuseColor.rgb = mix( grey * mix( 0.78, 1.16, broad ), vec3( 0.235, 0.19, 0.138 ) * mix( 0.7, 1.2, grit * 0.5 ), dust * 0.62 );
}`);
  };
  mat.customProgramCacheKey = () => `${key()}|gta7-dusty-boards`;
  return mat;
}

/** Lays the scan over a dirt material's own picture; without the scan the material is left as it was. `spill`: it has pads trodden out past their edges (kit.ts pad: they need the ground's patch and its aGround). `tone`: what its colours are multiplied by, for a dirt that is stone, and how much finer its grain is. */
export function withDirtScan<T extends THREE.MeshStandardMaterial>(mat: T, spill = false, tone: readonly [number, number, number, number] = [1, 1, 1, 1]): T {
  if (!assets.texture('tex.land.orm')) return mat;
  const prior = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prior(shader, renderer);
    // Software skips the ground detail patch, but the shoulder geometry still
    // includes the spill. Wet ground already binds the same seeded cloud noise.
    if (spill && !shader.uniforms.uGroundNoise) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aGround;\nvarying vec4 vGround;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = aGround;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>
varying vec4 vGround;
float gN( vec2 p ) { return texture2D( uPuddleTex, p ).r; }
float gRect() { return min( min( vGround.x, vGround.y ), min( vGround.z, vGround.w ) ); }`);
    }
    shader.uniforms.uLandScan = { value: landScan() };
    shader.uniforms.uDirtTone = { value: new THREE.Vector4(...tone) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDirt;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDirt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uLandScan;\nuniform vec4 uDirtTone;\nvarying vec3 vDirt;')
      .replace('#include <map_fragment>', `#include <map_fragment>\n${DIRT}${spill ? FRAY : ''}`);
  };
  mat.customProgramCacheKey = () => `${key()}|gta7-dirt-scan${spill ? '-spill' : ''}`;
  return mat;
}
