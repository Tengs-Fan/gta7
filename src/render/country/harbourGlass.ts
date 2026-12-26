// Cedar's curtain wall. The double glazing reflects the same sky the engine uses to light the scene. Across an
// occupied street, also catch the silhouette of the building opposite. The rooms sit behind the mullions and shift
// with the eye. The balustrades share the wall's material but have their own cap, tint and view of the sky.
import * as THREE from 'three';
import type { HarbourBuilding } from '../../world/country/harbour';
import type { BuildingUniforms } from '../city/facadeShader';
import type { NightUniforms } from '../city/shared';

export const GLASS = { cols: 16, rows: 16, panel: 1.6, rail: [0.1 / 16, 0.25 / 16] } as const;

/** Each flat elevation carries one opposing building, approximated by a square tower at its actual site. Choose the
 * dominant obstruction once, so the shader needs neither a second view nor the city's height texture (it ends before
 * Cedar). All four vertices of the elevation receive the same box, even when it spans two rendering cells. */
export function harbourFaces(geometry: THREE.BufferGeometry, buildings: readonly HarbourBuilding[]): THREE.BufferGeometry {
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const boxes = new THREE.Float32BufferAttribute(new Float32Array(4 * p.count), 4);
  for (let i = 0; i < p.count; i += 4) {
    if (uv.getY(i) < GLASS.rail[1] && uv.getY(i + 2) <= GLASS.rail[1] + 1e-6) {
      for (let j = i; j < i + 4; j++) boxes.setW(j, -1);
      continue;
    }
    const x = (p.getX(i) + p.getX(i + 2)) / 2;
    const z = (p.getZ(i) + p.getZ(i + 2)) / 2;
    const nx = n.getX(i);
    const nz = n.getZ(i);
    let best = 0;
    for (const b of buildings) {
      const cx = (b.minX + b.maxX) / 2;
      const cz = (b.minZ + b.maxZ) / 2;
      const ahead = nx * (cx - x) + nz * (cz - z);
      const half = (Math.min(b.maxX - b.minX, b.maxZ - b.minZ) - (b.kind === 'glass' ? 3 : 0)) / 2;
      if (ahead <= half || ahead > 170) continue;
      const across = nz * (cx - x) - nx * (cz - z);
      const score = b.h * half / (ahead * ahead + 2 * across * across);
      if (score <= best) continue;
      best = score;
      for (let j = i; j < i + 4; j++) boxes.setXYZW(j, cx, cz, half, b.h);
    }
  }
  geometry.setAttribute('aOpposite', boxes);
  return geometry;
}

const PARS = /* glsl */ `
varying vec4 vOpposite;
varying vec3 vHarbourN;
uniform float uHarbourDepth, uHarbourRain;
const vec2 hPanels = vec2( ${GLASS.cols.toFixed(1)}, ${GLASS.rows.toFixed(1)} );`;

/** UVs are whole panels, bottom to top. Keep the aluminium seal on the outside. Move just the interior, sampling
 * both maps with the undisturbed derivatives to keep the narrow reveals sharp without a seam at each light. */
const ROOM = /* glsl */ `
vec2 hGrid = vMapUv * hPanels;
vec2 hCell = fract( hGrid );
vec2 hDx = dFdx( vMapUv ), hDy = dFdy( vMapUv );
float hPixel = max( length( hDx ), length( hDy ) ) * hPanels.x;
float hDetail = 1.0 - smoothstep( 0.044, 0.165, hPixel );
vec3 hEye = vViewPosition * mat3( viewMatrix );
vec3 hPosition = cameraPosition - hEye;
float hAway = length( hEye );
vec3 hV = hEye / max( hAway, 0.001 );
float hCos = clamp( dot( hV, vHarbourN ), 0.0, 1.0 );
bool hRail = vOpposite.w < 0.0;
vec2 hUV = vMapUv;
float hOpen = 1.0;
float hReveal = 1.0;
if ( !hRail && hDetail * uHarbourDepth > 0.0 && hCell.x > 0.0625 && hCell.y > 0.297 && hCell.y < 0.977 ) {
  vec2 eye = vec2( dot( hV.xz, vec2( vHarbourN.z, -vHarbourN.x ) ), hV.y );
  vec2 inset = hCell - eye * vec2( 0.082, 0.042 ) / max( hCos, 0.24 );
  vec2 edge = min( inset - vec2( 0.064, 0.30 ), vec2( 0.993, 0.974 ) - inset );
  float aa = max( 0.012, 0.48 * hPixel );
  float reveal = smoothstep( -aa, aa, min( edge.x, edge.y ) );
  hReveal = mix( 1.0, reveal, hDetail );
  hOpen = mix( 1.0, ( 0.08 + 0.92 * reveal ) * ( 0.52 + 0.48 * smoothstep( 0.0, 0.17, edge.y + 0.05 ) ), hDetail );
  hUV = ( floor( hGrid ) + mix( hCell, clamp( inset, vec2( 0.08, 0.32 ), vec2( 0.97, 0.95 ) ), hDetail ) ) / hPanels;
}
vec4 hRoom = textureGrad( map, hUV, hDx, hDy );
diffuseColor.rgb *= mix( vec3( 0.048, 0.058, 0.06 ), hRoom.rgb, 0.17 + 0.83 * hReveal );
float hCap = 0.0;
if ( hRail ) {
  float y = ( hGrid.y - 0.1 ) / 0.15;
  // Aluminium strips are often narrower than a pixel, especially along the curving terraces.
  vec2 footprint = max( vec2( 0.005 ), ( abs( hDx ) + abs( hDy ) ) * hPanels / vec2( 1.0, 0.15 ) );
  hCap = clamp( ( 0.057 - min( y + 0.02, 1.0 - y ) ) / footprint.y + 0.5, 0.0, min( 1.0, 0.095 / footprint.y ) );
  float joint = clamp( ( 0.016 - min( hCell.x, 1.0 - hCell.x ) ) / footprint.x + 0.5, 0.0, min( 1.0, 0.032 / footprint.x ) );
  hCap = mix( 0.09, max( hCap, joint ), hDetail );
  diffuseColor.rgb = mix( vec3( 0.034, 0.064, 0.066 ) * ( 0.40 + y ), vec3( 0.34, 0.38, 0.37 ), hCap );
}`;

const GLOW = /* glsl */ `
vec3 hGlow = textureGrad( emissiveMap, hUV, hDx, hDy ).rgb;
totalEmissiveRadiance *= hRail ? vec3( 0.0 ) : hGlow * hOpen;`;

/** iblRadiance is the existing filtered sky lookup before Three attenuates it by the material's reflectance. The
 * bright sky at a glancing angle is cut by the tower across the road, with a softer edge in the rain. */
const REFLECT = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular ) && defined( STANDARD )
  float pane = hRail ? 1.0 - hCap : ( 1.0 - smoothstep( 0.22, 0.55, roughnessFactor ) ) * hReveal;
  if ( pane > 0.0 ) {
    vec3 r = reflect( -geometryViewDir, geometryNormal ) * mat3( viewMatrix );
    // The sky probe sees open water at the horizon. Behind Cedar's piers the low view is mostly forest
    // and shore, rising towards the mountains in the north. Its contrast softens in rain.
    float ridge = 0.07 + 0.09 * max( 0.0, -r.z ) - 0.0008 * hPosition.y;
    float skyView = smoothstep( ridge - 0.09, ridge + 0.07, r.y );
    vec3 sky = iblRadiance * mix( vec3( 0.18, 0.29, 0.32 ), vec3( 1.0 ), max( skyView, 0.32 * uHarbourRain ) );
    float across = uHarbourDepth * ( 1.0 - smoothstep( 96.0, 195.0, hAway ) );
    if ( vOpposite.w > 0.0 && across > 0.0 ) {
      vec2 inv = ( 2.0 * step( vec2( 0.0 ), r.xz ) - 1.0 ) / max( abs( r.xz ), vec2( 0.0001 ) );
      vec2 middle = ( vOpposite.xy - hPosition.xz ) * inv;
      vec2 radius = vOpposite.z * abs( inv );
      vec2 entry = middle - radius;
      vec2 exitAt = middle + radius;
      float t = max( entry.x, entry.y );
      vec3 hit = hPosition + r * t;
      float blur = 0.43 + 0.031 * abs( t ) + uHarbourRain * 1.3;
      float edge = min( min( exitAt.x, exitAt.y ) - t, vOpposite.w - hit.y );
      float silhouette = smoothstep( -blur, blur, edge ) * smoothstep( 0.0, 1.2, hit.y ) * step( 0.0, t );
      float shade = entry.x > entry.y ? 0.19 : 0.31;
      float band = smoothstep( 0.29, 0.48, abs( fract( hit.y / 3.15 ) - 0.5 ) );
      sky *= mix( vec3( 1.0 ), vec3( 0.84, 0.94, 1.0 ) * ( shade + 0.12 * band ), silhouette * across );
    }
    float fresnel = pow( 1.0 - hCos, 4.0 );
    float exposure = 0.52 + 0.48 * smoothstep( 4.0, 64.0, hPosition.y );
    vec3 silver = mix( vColor.rgb, vec3( 1.0 ), 0.08 + 0.8 * fresnel );
    vec3 reflection = sky * silver * ( 0.30 + 0.56 * fresnel ) * exposure;
    if ( hRail ) reflection *= 0.44 + 0.55 * ( hGrid.y - 0.1 ) / 0.15;
    reflectedLight.indirectSpecular = mix( reflectedLight.indirectSpecular, reflection, pane );
    reflectedLight.directSpecular *= 1.0 - 0.56 * pane;
    reflectedLight.directDiffuse *= 1.0 - 0.57 * pane;
    reflectedLight.indirectDiffuse *= 1.0 - 0.28 * pane;
  }
#endif`;

/** Keep the window occupancy patch already on the material and all of its existing maps. */
export function harbourGlass(mat: THREE.MeshStandardMaterial, night: NightUniforms, building: BuildingUniforms): THREE.MeshStandardMaterial {
  const prior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prior.call(mat, shader, renderer);
    shader.uniforms.uHarbourDepth = building.parallax;
    shader.uniforms.uHarbourRain = night.rain;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aOpposite; varying vec4 vOpposite; varying vec3 vHarbourN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvOpposite = aOpposite; vHarbourN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS)
      .replace('#include <map_fragment>', ROOM)
      .replace('#include <emissivemap_fragment>', GLOW)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + REFLECT);
  };
  mat.customProgramCacheKey = () => 'gta7-harbour-glass';
  return mat;
}
