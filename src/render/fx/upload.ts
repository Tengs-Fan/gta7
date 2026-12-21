// Uploads of the effects' per-instance buffers: only the live part of a pool, and nothing at all from an idle one.
// Flagging a whole pool every frame sent 301 KB a frame to the GPU in a quiet street (the particle layers' 2,500 and
// 3,000 slots), for nothing.

import type * as THREE from 'three';

/**
 * Marks the first `n` items of `attr` for upload this frame; with none, nothing.
 */
export function uploadLive(attr: THREE.BufferAttribute, n: number): void {
  // (None now: nothing is drawn from it, so nothing need go up; three would send the whole buffer for an empty range.)
  if (n === 0) return;
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, n * attr.itemSize);
  attr.needsUpdate = true;
}

/** Marks item `i` of `attr` for upload (a pool that writes one slot at a time). */
export function uploadItem(attr: THREE.BufferAttribute, i: number): void {
  attr.addUpdateRange(i * attr.itemSize, attr.itemSize);
  attr.needsUpdate = true;
}
