// The county's dirt as the land's own scan has it (land.ts landScan), for every pad, yard, lane, drive and shoulder laid over the
// grass: in world metres, packed pale where wheels run and loose and darker between, so a yard is one ground with its road.

import * as THREE from 'three';
import { assets } from '../assets';
import { landScan } from './land';

const DIRT = /* glsl */ `
{
  vec2 dp = vDirt.xz;
  vec3 d1 = texture2D( uLandScan, dp / 3.4 ).rgb;
  vec3 d2 = texture2D( uLandScan, dp.yx / 13.7 ).rgb;
  float dBroad = texture2D( uLandScan, dp / 41.0 + 0.3 ).r * 2.0;
  float worn = smoothstep( 0.55, 1.35, dBroad * mix( 1.0, d2.b * 2.0, 0.4 ) );
  vec3 loose = vec3( 0.185, 0.138, 0.095 ) * d1.r * 2.0;
  vec3 packed = vec3( 0.29, 0.232, 0.168 ) * mix( 1.0, d1.b * 2.0, 0.55 );
  diffuseColor.rgb = mix( loose, packed, worn ) * mix( 1.0, d2.r * 2.0, 0.45 );
}`;

/** Lays the scan over a dirt material's own picture; without the scan the material is left as it was. */
export function withDirtScan<T extends THREE.MeshStandardMaterial>(mat: T): T {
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
      .replace('#include <map_fragment>', `#include <map_fragment>\n${DIRT}`);
  };
  mat.customProgramCacheKey = () => `${key()}|gta7-dirt-scan`;
  return mat;
}
