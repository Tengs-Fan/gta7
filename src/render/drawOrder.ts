// The order the opaque things of a frame are drawn in: nearest first, by steps of distance.

/** What three's render list gives its sort (z: metres ahead of the camera to the middle of the thing). */
export interface DrawItem {
  id: number;
  groupOrder: number;
  renderOrder: number;
  z: number;
  material: { id: number };
}

/** One bucket per doubling keeps materials together across a block, while walls still hide the next block. */
function step(z: number): number {
  return z <= 0 ? 0 : Math.floor(Math.log2(1 + z));
}

/**
 * three draws everything of one material, then the next material: a wall behind the houses in front was shaded in full and
 * then painted over, once for every kind of wall the city has. Nearest first, the depth test drops it before it is shaded.
 * Within a step of distance things keep together by material, which saves the CPU changing it. The picture is the same.
 */
export function nearestFirst(a: DrawItem, b: DrawItem): number {
  return a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || step(a.z) - step(b.z) || a.material.id - b.material.id || a.z - b.z || a.id - b.id;
}
