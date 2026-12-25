// Procedurally generated canvas textures: vehicle roof signs.

import * as THREE from 'three';
import { canvas, toTexture } from './misc';

export function taxiSignTexture(): THREE.Texture {
  const [c, ctx] = canvas(256, 64);
  ctx.fillStyle = '#151b23';
  ctx.fillRect(0, 0, 256, 64);
  const glow = ctx.createLinearGradient(0, 6, 0, 56);
  glow.addColorStop(0, '#ffb323');
  glow.addColorStop(0.42, '#ffeb99');
  glow.addColorStop(1, '#f6ad19');
  ctx.fillStyle = glow;
  ctx.fillRect(5, 6, 246, 50);
  ctx.fillStyle = '#10131b';
  for (const x of [12, 198]) {
    for (let i = 0; i < 5; i++) ctx.fillRect(x + 9 * i, 22 + 9 * (i % 2), 9, 9);
  }
  ctx.font = '900 43px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TAXI', 128, 33, 122);
  return toTexture(c, true, false);
}
