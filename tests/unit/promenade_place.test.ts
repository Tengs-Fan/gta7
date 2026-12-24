// The promenade's railings, kerbs and racks share a batch with the garden plots, which are laid out in their yards' own
// frames: turning a plot into its yard must not carry off what the batch held before.

import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CityView } from '../../src/render/city';
import { promenadePlan } from '../../src/render/city/promenade';
import { lakePlan } from '../../src/world/lakePlan';
import { StaticWorld } from '../../src/world/staticWorld';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

it('draws the Lakefront\'s railings on its quays', () => {
  const world = new StaticWorld(undefined, lakePlan());
  const drawn = new Set<string>();
  const p = new THREE.Vector3();
  new CityView(world).group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.name !== 'promenade-things') return;
    const at = o.geometry.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
      drawn.add(`${Math.round(p.x)},${Math.round(p.z)}`);
    }
  });
  const near = (x: number, z: number) => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => drawn.has(`${Math.round(x) + i},${Math.round(z) + j}`)));
  const { rails } = promenadePlan(world);
  expect(rails.length).toBeGreaterThan(300);
  expect(rails.filter(([a]) => !near(a.x, a.z))).toEqual([]);
}, 60000);
