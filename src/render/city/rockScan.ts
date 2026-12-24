// Scanned rock for anything rocky: the riprap, the cliffs, the county's boulders. The material keeps its vertex and
// instance colours; the scan gives the light and dark of the stone, laid on from the three axes in world metres so it needs
// no uv, and a relief off the same picture. Without the scan the material is left as it was.

import * as THREE from 'three';
import { assets } from '../assets';

export const ROCK_ID = 'tex.rock_face_03.albedo';
/** Metres a tile of the scan spans. */
const TILE = 2.7;
/** The scan's mean luminance (linear). */
const LUMA = 0.161;

const ROCK = /* glsl */ `
float rkL = 1.0;
{
  // A sheet of rock seen on its edge, less than a pixel wide: the neighbour pixel may lie past its horizon, where nothing is
  // finite. (Comparisons with a NaN are false, here and in the relief: one such pixel would blacken the screen through the bloom.)
  vec3 rkF = cross( dFdx( vRock ), dFdy( vRock ) );
  float rkM = dot( rkF, rkF );
  vec3 rkN = rkM > 0.0 && rkM < 1e12 ? normalize( rkF ) : vec3( 0.0, 1.0, 0.0 );
  vec3 rkW = pow( abs( rkN ), vec3( 6.0 ) );
  rkW /= rkW.x + rkW.y + rkW.z;
  vec3 rkP = vRock / ${TILE.toFixed(1)};
  vec3 rkC = texture2D( uRock, rkP.zy ).rgb * rkW.x + texture2D( uRock, rkP.xz ).rgb * rkW.y + texture2D( uRock, rkP.xy ).rgb * rkW.z;
  rkL = dot( rkC, vec3( 0.2126, 0.7152, 0.0722 ) ) / ${LUMA.toFixed(3)};
  // Broad stains, and lichen and dust where the stone looks up.
  float rkB = dot( texture2D( uRock, rkP.xz * 0.19 + rkP.y * 0.11 ).rgb, vec3( 0.333 ) ) / 0.155;
  diffuseColor.rgb *= mix( vec3( 1.0 ), rkC / ${LUMA.toFixed(3)} * vec3( 0.72, 1.06, 1.7 ), 0.45 ) * pow( rkL, 0.7 ) * clamp( mix( 1.0, rkB, 0.6 ), 0.6, 1.4 );
}`;

/**
 * Chains the scan onto a rock's material, after its own patches. `sheet`: an open face, not a closed stone; seen on its edge
 * some of its samples have no light that is a number (finite.ts), and those are left out.
 */
export function withRockScan<T extends THREE.MeshStandardMaterial>(mat: T, sheet = false): T {
  const scan = assets.texture(ROCK_ID);
  if (!scan) return mat;
  scan.wrapS = scan.wrapT = THREE.RepeatWrapping;
  mat.flatShading = false;
  const prior = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prior(shader, renderer);
    shader.uniforms.uRock = { value: scan };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRock;')
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  vec4 rkAt = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
  rkAt = instanceMatrix * rkAt;
  #endif
  vRock = ( modelMatrix * rkAt ).xyz;
}`);
    if (sheet) shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif ( ! ( dot( abs( gl_FragColor.rgb ), vec3( 1.0 ) ) < 1e9 ) ) discard;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uRock;\nvarying vec3 vRock;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${ROCK}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  // The relief: the scan's lights stand out, its cracks lie deep.
  vec3 rkX = dFdx( - vViewPosition ), rkY = dFdy( - vViewPosition );
  vec3 rkR1 = cross( rkY, normal ), rkR2 = cross( normal, rkX );
  float rkD = dot( rkX, rkR1 );
  float rkH = min( rkL, 2.0 ) * 0.045;
  vec3 rkG = sign( rkD ) * ( clamp( dFdx( rkH ), - 0.03, 0.03 ) * rkR1 + clamp( dFdy( rkH ), - 0.03, 0.03 ) * rkR2 );
  if ( abs( rkD ) > 0.0 && abs( rkD ) < 1e6 && dot( rkG, rkG ) < 1e12 ) normal = normalize( abs( rkD ) * normal - rkG );
}`);
  };
  mat.customProgramCacheKey = () => `${key()}|gta7-rock-scan${sheet ? '-sheet' : ''}`;
  return mat;
}
