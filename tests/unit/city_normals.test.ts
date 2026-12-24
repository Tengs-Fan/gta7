// A vertex whose normal has no length is lit with a value that is no number, and one such pixel blackens the picture through
// the bloom: none of the city's meshes has one, on the old grid or on Saint-Azur's plan.

import { expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import { CityView } from '../../src/render/city';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

it.each([['the grid', () => new StaticWorld()], ['the plan', () => new StaticWorld(undefined, streetPlan())]] as const)('every normal of the city on %s has a length', (_, world) => {
  const bad = new Map<string, number>();
  new CityView(world()).group.traverse((o) => {
    const n = (o as THREE.Mesh).geometry?.getAttribute('normal');
    if (!n) return;
    for (let i = 0; i < n.count; i++) if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5)) bad.set(o.name, (bad.get(o.name) ?? 0) + 1);
  });
  expect([...bad]).toEqual([]);
});
