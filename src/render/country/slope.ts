import * as THREE from 'three';
import { localFrustum, usePassRange } from '../passRange';

// A slope is indexed in survey order, from its northern edge to its southern edge.
// A car close to a bend can see just a sliver of a 256 m tile. Each sun cascade
// also needs a different sliver. Keep the original triangles and one draw per tile.
const STRIP = 128 * 3;

export class Slope extends THREE.Mesh {
  private readonly strips: THREE.Box3[] = [];

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material) {
    super(geometry, material);
    const positions = geometry.getAttribute('position');
    const indices = geometry.index!.array;
    const v = new THREE.Vector3();
    for (let i = 0; i < indices.length; i += STRIP) {
      const box = new THREE.Box3();
      const end = Math.min(i + STRIP, indices.length);
      for (let j = i; j < end; j++) box.expandByPoint(v.fromBufferAttribute(positions, indices[j]!));
      this.strips.push(box);
    }
    usePassRange(this);
  }

  selectRange(camera: THREE.Camera): boolean {
    const view = localFrustum(this, camera);
    let first = 0, end = this.strips.length;
    while (first < end && !view.intersectsBox(this.strips[first]!)) first++;
    while (first < end && !view.intersectsBox(this.strips[end - 1]!)) end--;
    const count = this.geometry.index!.count;
    const start = Math.min(first * STRIP, count);
    this.geometry.setDrawRange(start, Math.min(end * STRIP, count) - start);
    return first < end;
  }

  restoreRange(): void {
    this.geometry.setDrawRange(0, Infinity);
  }
}
