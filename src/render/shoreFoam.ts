// The threads of the foam at the water's edge, on the sea and on the sand alike.

import * as THREE from 'three';
import { assets } from './assets';

/**
 * Foam as threads: which of a pixel at world p is white where foam covers a share c of the water (tex.shore_foam, whose
 * values are ranked, at two scales turned from each other, or one for the lower tiers' sand); past a few centimetres a pixel
 * (px, m) a coarser net, drawn out into streaks across the shore (x) as the backwash draws it; past half a metre its mean, c.
 */
export const foamLaceGlsl = (scales: 1 | 2): string => /* glsl */ `
uniform sampler2D uFoamTex;
float foamLace(vec2 p, float c, float px) {
${scales === 2 ? `  float v = texture2D(uFoamTex, p * 0.19).r * 0.62 + texture2D(uFoamTex, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.47 + 0.3).r * 0.38;
  v = clamp((v - 0.5) * 1.35 + 0.5, 0.0, 1.0);` : '  float v = texture2D(uFoamTex, p * 0.27).r;'}
  float threads = smoothstep(0.93 - c, 1.13 - c, v) * smoothstep(0.0, 0.04, c);
  float net = texture2D(uFoamTex, p * vec2(0.031, 0.083) + 0.17).r;
  net = smoothstep(0.88 - c, 1.16 - c, net) * smoothstep(0.0, 0.04, c);
  return mix(threads, mix(net, c, smoothstep(0.35, 1.1, px)), smoothstep(0.05, 0.2, px));
}
`;

let foam: THREE.Texture | null = null;
/** The foam's tile, or a flat grey (foam only where it is thick) until the assets are in. */
export function foamTexture(): THREE.Texture {
  const t = assets.texture('tex.shore_foam.orm');
  if (t) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  if (!foam) {
    foam = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    foam.needsUpdate = true;
  }
  return foam;
}

let still: THREE.Texture | null = null;
/** The tide's ripples in the damp sand (normals), or a level normal without the asset. */
export function sandRipplesTexture(): { texture: THREE.Texture; loaded: boolean } {
  const t = assets.texture('tex.sand_ripples.normal');
  if (t) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return { texture: t, loaded: true };
  }
  if (!still) {
    still = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    still.needsUpdate = true;
  }
  return { texture: still, loaded: false };
}
