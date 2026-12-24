// Still water between walls (the canal, the harbour basin, the coves) mirrors its far bank, and a wet street its houses.
// A second drawing of the city for it would cost as much as the first, so both read the frame before this one: a
// third-size copy of the picture, and the matrix it was drawn with. Where a mirrored ray meets the bank is worked out from the water's own rectangle (its
// quay, then the fronts that stand back from it), and the copy is read there (sea.ts, seaBank).

import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import type { Rect } from '../world/layout';
import { FINITE } from './finite';

/** No water farther than this (m) from the camera is worth the copy. */
const MIRROR_REACH = 90;
/** The copy's size, a share of the frame's: the ripples blur what they mirror by more than this loses. */
const MIRROR_SHARE = 1 / 3;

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
  return vec4( textureLod( uBankTex, 1.0 - abs( 1.0 - abs( uv ) ), 0.0 ).rgb * w, w );
}
`;

/** The sea's and the wet ground's uniforms for it. */
export interface WaterMirrorUniforms {
  /** The last frame, small. */
  uBankTex: { value: THREE.Texture | null };
  /** World to that frame's clip space. */
  uBankView: { value: THREE.Matrix4 };
  /** The water the camera is by: minX, minZ, maxX, maxZ. */
  uBankRect: { value: THREE.Vector4 };
  /** 1 while there is a picture to mirror, else 0 (the wet street reads it too: wetGround.ts). */
  uBankOn: { value: number };
}

export function waterMirrorUniforms(): WaterMirrorUniforms {
  return { uBankTex: { value: null }, uBankView: { value: new THREE.Matrix4() }, uBankRect: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) }, uBankOn: { value: 0 } };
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

/** Keeps the copy, from the lit frame before its bloom and grade; it changes nothing on the screen. */
export class WaterMirrorPass extends Pass {
  /** How wet the streets are (0..1): they mirror the last frame too, wherever the camera is. */
  wet = 0;
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly quad: FullScreenQuad;
  private readonly copy: THREE.ShaderMaterial;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly waters: readonly Rect[], private readonly u: WaterMirrorUniforms) {
    super();
    this.needsSwap = false;
    this.copy = new THREE.ShaderMaterial({
      name: 'water-mirror', depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 1.0, 1.0 ); }',
      // (A lamp brighter than this would leave one white texel hopping about in the ripples.)
      fragmentShader: 'varying vec2 vUv; uniform sampler2D tDiffuse; void main() { vec4 c = textureLod( tDiffuse, vUv, 0.0 ); ' + FINITE('c') + ' gl_FragColor = vec4( min( c.rgb, vec3( 4.0 ) ), 1.0 ); }',
    });
    this.quad = new FullScreenQuad(this.copy);
  }

  override setSize(width: number, height: number): void {
    this.target.setSize(Math.max(1, Math.round(width * MIRROR_SHARE)), Math.max(1, Math.round(height * MIRROR_SHARE)));
    this.u.uBankOn.value = 0;
  }

  override render(renderer: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const at = this.camera.matrixWorld.elements;
    const water = nearestWater(this.waters, at[12]!, at[14]!);
    if (!water && this.wet <= 0.01) {
      this.u.uBankOn.value = 0;
      return;
    }
    this.copy.uniforms.tDiffuse!.value = readBuffer.texture;
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
    this.u.uBankTex.value = this.target.texture;
    this.u.uBankView.value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    if (water) this.u.uBankRect.value.set(water.minX, water.minZ, water.maxX, water.maxZ);
    else this.u.uBankRect.value.set(1e6, 1e6, 1e6, 1e6);
    this.u.uBankOn.value = 1;
  }

  override dispose(): void {
    this.u.uBankOn.value = 0;
    this.u.uBankTex.value = null;
    this.target.dispose();
    this.copy.dispose();
    this.quad.dispose();
  }
}
