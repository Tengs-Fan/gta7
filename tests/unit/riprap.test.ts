// The boulders at the foot of the shore (render/city/coast.ts) are drawn only, nothing keeps a car off them: none may come
// up through a road or a bridge, or lie on the land.

import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CityView } from '../../src/render/city';
import { inPlanRect } from '../../src/world/frame';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

it.each([['the grid', () => new StaticWorld()], ['the plan', () => new StaticWorld(undefined, streetPlan())]] as const)('no boulder on %s comes up through a road or a bridge or lies on the land', (_, make) => {
  const world = make();
  const bad: string[] = [];
  let all = 0;
  const decks = world.layout.decks.filter((d) => d.bridge);
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  new CityView(world).group.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh) || o.name !== 'riprap') return;
    const at = o.geometry.getAttribute('position');
    for (let i = 0; i < o.count; i++) {
      all++;
      o.getMatrixAt(i, m);
      const [x, z] = [m.elements[12]!, m.elements[14]!];
      const spot = `${x.toFixed(0)},${z.toFixed(0)}`;
      // It may lean on the wall it lies before and look over its edge, no more.
      if (world.baseGround(x, z) > -0.5) bad.push(`${spot} on land`);
      for (let k = 0; k < at.count; k++) {
        p.fromBufferAttribute(at, k).applyMatrix4(m);
        const deck = decks.find((d) => inPlanRect(d.frame, d.rect, p.x, p.z));
        const y = deck ? deck.y : world.roads.isOnRoad(p.x, p.z) ? 0 : Infinity;
        if (p.y > y) { bad.push(`${spot} ${(p.y - y).toFixed(1)} over the ${deck ? 'deck' : 'road'}`); break; }
      }
    }
  });
  expect(all).toBeGreaterThan(500);
  expect(bad).toEqual([]);
});
