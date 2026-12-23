// The ring of light under a pickup, in its colour (markers.ts, and the bag on a robbed shop's counter: city/placeView.ts).

import * as THREE from 'three';
import { smoothstep as smooth } from '../core/math';

const PICKUP_RING_ALPHA = 0.85;

/** The ring texture: a soft band at the edge over a faint glow inside it. */
function pickupRingTexture(): THREE.DataTexture {
  const S = 64;
  const data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const r = Math.hypot(((i + 0.5) / S) * 2 - 1, ((j + 0.5) / S) * 2 - 1);
      const band = 1 - smooth(0, 0.12, Math.abs(r - 0.84));
      const inner = 0.18 * (1 - smooth(0.3, 0.84, r));
      const k = (j * S + i) * 4;
      data[k] = data[k + 1] = data[k + 2] = 255;
      data[k + 3] = Math.round(255 * Math.max(band, inner) * (r < 1 ? 1 : 0));
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}
const pickupRingTex = pickupRingTexture();

/** The additive ring under a pickup of `color`. */
export const pickupRingMaterial = (color: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ map: pickupRingTex, color, transparent: true, opacity: PICKUP_RING_ALPHA, blending: THREE.AdditiveBlending, depthWrite: false });
