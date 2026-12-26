// Still water between walls (the canal, the harbour basin, the coves) mirrors its far bank, and a wet street its houses.
// A second drawing of the city for it would cost as much as the first, so both read the frame before this one: a
// third-size copy of the picture, and the matrix it was drawn with. Where a mirrored ray meets the bank is looked for in the shore map (the
// quay, then the fronts that stand back from it), and the copy is read there (sea.ts, seaBank).
// High also stores view depth in the same copy's alpha for reflections across the open bay and on the street.

import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import type { Rect } from '../world/layout';
import { WATER_Y } from '../world/constants';
import { FINITE } from './finite';

/** No water farther than this (m) from the camera is worth the copy. */
const MIRROR_REACH = 90;
/** The copy's size, a share of the frame's: the ripples blur what they mirror by more than this loses. */
export const MIRROR_SHARE = 1 / 3;

// The HDR frame keeps alpha through the air pass. Mark opaque cabin pixels well above
// additive lighting, even at the edge of a seat after MSAA and the three-by-three filter.
// The canvas clamps them to opaque. Rain, glass and the dial overlay blend as usual.
const CABIN_ALPHA = 8192;
export function omitCabinFromHistory(cabin: THREE.Group): void {
  cabin.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || part.material.transparent) return;
    part.material.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `gl_FragColor.a = ${CABIN_ALPHA}.0;\n#include <tonemapping_fragment>`);
    };
  });
}

/**
 * GLSL bankRead(at): the last frame's colour where the world point `at` stood in it, and in .a how far to trust it. Past
 * the picture's edge it is read back inwards, a street's fronts being much alike, until it is half a picture out.
 */
export const BANK_READ_GLSL = /* glsl */ `
vec4 bankRead( vec3 at ) {
  vec4 c = uBankView * vec4( at, 1.0 );
  if ( c.w <= 0.1 ) return vec4( 0.0 );
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  vec2 past = max( abs( uv - 0.5 ) - 0.5, 0.0 );
  float w = 1.0 - smoothstep( 0.35, 0.7, max( past.x, past.y ) );
  vec4 bank = textureLod( uBankTex, 1.0 - abs( 1.0 - abs( uv ) ), 0.0 );
  // Valid inverse depths stop at 10 m^-1. Leave the sky where the cabin blocked every sample.
  return bank.a < -10.0 ? vec4( 0.0 ) : vec4( bank.rgb * w, w );
}
`;

/** The sea's and the wet ground's uniforms for it. */
export interface WaterMirrorUniforms {
  /** The last frame, small. */
  uBankTex: { value: THREE.Texture | null };
  /** World to that frame's clip space. */
  uBankView: { value: THREE.Matrix4 };
  /** 1 while there is a picture to mirror, else 0 (the wet street reads it too: wetGround.ts). */
  uBankOn: { value: number };
  /** That frame carries street depth as well as colour (wet High). */
  uWetDepth: { value: number };
}

export function waterMirrorUniforms(): WaterMirrorUniforms {
  return { uBankTex: { value: null }, uBankView: { value: new THREE.Matrix4() }, uBankOn: { value: 0 }, uWetDepth: { value: 0 } };
}

/** The rectangle of `waters` nearest (x, z), if it is within `reach` m of it. */
export function nearestWater(waters: readonly Rect[], x: number, z: number, reach = MIRROR_REACH): Rect | null {
  let best: Rect | null = null;
  let least = reach;
  for (const r of waters) {
    const d = Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));
    if (d < least || (d === least && !best)) {
      best = r;
      least = d;
    }
  }
  return best;
}

// High already resolves forward depth for aerial perspective. Zero marks sky and water.
// The coast needs metres beyond 9 m. Streets can also use negative inverse depth, which
// interpolates on planes and leaves foreground objects outside the coast's depth range.
const COPY = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform mat4 invViewProjection;
uniform vec2 horizon;
uniform bool acrossBay;
uniform bool wetStreet;
const float cabin = ${(CABIN_ALPHA / 256).toFixed(1)};
vec4 outsideAt( vec2 uv ) {
  vec4 s = textureLod( tDiffuse, uv, 0.0 );
  return s.a > cabin ? vec4( 0.0 ) : vec4( min( s.rgb, vec3( 4.0 ) ), 1.0 );
}
vec4 mirrorFootprint( sampler2D source, vec2 d ) {
  return 0.25 * ( textureLod( source, vUv + d, 0.0 ) + textureLod( source, vUv - d, 0.0 )
    + textureLod( source, vUv + vec2( d.x, -d.y ), 0.0 ) + textureLod( source, vUv + vec2( -d.x, d.y ), 0.0 ) );
}
void main() {
  vec4 c;
  float storedDepth = 0.0;
  if ( acrossBay || wetStreet ) {
    // Filter the three-by-three source footprint with four bilinear reads. A single central
    // texel blinks in and out of lit windows as the camera pans.
    vec2 d = vec2( 0.78 ) / vec2( textureSize( tDiffuse, 0 ) );
    c = mirrorFootprint( tDiffuse, d );
    // Inland, match depth to the filtered colour. Perspective depth is affine in 1/z.
    // At the coast retain the original centre sample that the water traces against.
    float depth = acrossBay ? textureLod( tDepth, vUv, 0.0 ).r : mirrorFootprint( tDepth, d ).r;
    vec4 p = invViewProjection * vec4( vec3( vUv, depth ) * 2.0 - 1.0, 1.0 );
    float z = 1.0 / p.w;
    if ( depth < 1.0 && z > 0.1 && z < 850.0 && p.y * z > ${WATER_Y + 0.35} ) {
      if ( acrossBay && z > 9.0 ) storedDepth = z;
      else if ( wetStreet ) storedDepth = -p.w;
    }
  } else c = textureLod( tDiffuse, vUv, 0.0 );
  if ( c.a > cabin ) {
    // A seat or pillar covered the bank. Borrow nearby colour through the windows
    // along the horizon. No depth here, so neither the street nor the sea can hit it.
    float y = clamp( horizon.x + horizon.y * ( vUv.x - 0.5 ), 0.05, 0.95 );
    vec4 light = outsideAt( mix( vUv, vec2( 0.5, y ), vec2( 0.13, 0.67 ) ) )
               + outsideAt( vec2( mix( vUv.x, 0.5, 0.65 ), y ) );
    if ( light.a == 0.0 ) light = outsideAt( vec2( 0.5 + ( 0.5 - vUv.x ) * 0.25, y ) );
    c.rgb = light.rgb / max( light.a, 1.0 );
    storedDepth = light.a > 0.0 ? 0.0 : -256.0;
  }
  ${FINITE('c')}
  // A lamp brighter than this would leave one white texel hopping about in the ripples.
  gl_FragColor = vec4( min( c.rgb, vec3( 4.0 ) ), storedDepth );
}`;

// Named canals and basins have rectangles. For the open coast, check the camera
// and a ring just beyond the foreground water. Dry inland frames skip the copy.
const rim = Array.from({ length: 8 }, (_, i) => [MIRROR_REACH * Math.cos(i * Math.PI / 4), MIRROR_REACH * Math.sin(i * Math.PI / 4)] as const);

/** Keeps the copy, from the lit frame before its bloom and grade; it changes nothing on the screen. */
export class WaterMirrorPass extends Pass {
  /** How wet the streets are (0..1): they mirror the last frame too, wherever the camera is. */
  wet = 0;
  depth: THREE.DepthTexture | null = null;
  private readonly inverse = new THREE.Matrix4();
  private readonly horizon = new THREE.Vector2();
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly quad: FullScreenQuad;
  private readonly copy: THREE.ShaderMaterial;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly waters: readonly Rect[],
    private readonly u: WaterMirrorUniforms,
    private readonly openWater?: (x: number, z: number) => boolean,
  ) {
    super();
    this.needsSwap = false;
    this.copy = new THREE.ShaderMaterial({
      name: 'water-mirror', depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        tDiffuse: { value: null }, tDepth: { value: null }, invViewProjection: { value: this.inverse },
        acrossBay: { value: false }, wetStreet: { value: false }, horizon: { value: this.horizon },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 1.0, 1.0 ); }',
      fragmentShader: COPY,
    });
    this.quad = new FullScreenQuad(this.copy);
  }

  override setSize(width: number, height: number): void {
    this.target.setSize(Math.max(1, Math.round(width * MIRROR_SHARE)), Math.max(1, Math.round(height * MIRROR_SHARE)));
    this.invalidate();
  }

  /** The stored projection belongs to the camera and weather before a cut. */
  invalidate(): void {
    this.u.uBankOn.value = 0;
    this.u.uWetDepth.value = 0;
  }

  private byCoast(x: number, z: number): boolean {
    if (!this.openWater) return false;
    if (this.openWater(x, z)) return true;
    for (const [dx, dz] of rim) if (this.openWater(x + dx, z + dz)) return true;
    return false;
  }

  override render(renderer: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const at = this.camera.matrixWorld.elements;
    const water = nearestWater(this.waters, at[12]!, at[14]!);
    const coast = this.depth !== null && at[13]! < 32 && (water !== null || this.byCoast(at[12]!, at[14]!));
    const street = this.depth !== null && this.wet > 0.01;
    this.u.uWetDepth.value = street ? 1 : 0;
    if (!water && !coast && this.wet <= 0.01) {
      this.u.uBankOn.value = 0;
      return;
    }
    // Reflections on High use filtered colour. Keep the allocation across
    // shore crossings, and rebuild the mip chain only when switching quality tiers.
    const mip = this.depth !== null;
    const texture = this.target.texture;
    if (texture.generateMipmaps !== mip) {
      this.target.dispose();
      texture.generateMipmaps = mip;
      texture.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    }
    const uniforms = this.copy.uniforms;
    uniforms.tDiffuse!.value = readBuffer.texture;
    uniforms.acrossBay!.value = coast;
    uniforms.wetStreet!.value = street;
    uniforms.tDepth!.value = coast || street ? this.depth : null;
    if (coast || street) this.inverse.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    // Project a horizontal ray, keeping the slope of the horizon on a banked road.
    const p = this.camera.projectionMatrix.elements;
    const scale = Math.abs(at[5]!) > 1e-5 ? p[5]! / at[5]! : 0;
    this.horizon.set(0.5 + 0.5 * scale * at[9]!, -scale * at[1]! / p[0]!);
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
    this.u.uBankTex.value = this.target.texture;
    this.u.uBankView.value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.u.uBankOn.value = 1;
  }

  override dispose(): void {
    this.invalidate();
    this.u.uBankTex.value = null;
    this.target.dispose();
    this.copy.dispose();
    this.quad.dispose();
  }
}
