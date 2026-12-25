import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CityView } from '../../src/render/city';
import { CountryView } from '../../src/render/country';
import { smoothstep } from '../../src/core/math';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const w = world();
const city = new CityView(w);
const view = new CountryView(w, city, city.wind);
const beds = view.group.children.filter((m): m is THREE.Mesh => m instanceof THREE.Mesh && ['cedar-bark', 'cedar-plants', 'cedar-stones'].includes(m.name));

describe('Cedar Harbour planting', () => {
  it('keeps the approaches to the pier, Raven Head and the inlet open, including the edges of each fern', () => {
    expect(new Set(beds.map((m) => m.name))).toEqual(new Set(['cedar-bark', 'cedar-plants', 'cedar-stones']));
    const stray = [];
    for (const mesh of beds) {
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const pier = 116 + 5 * smoothstep(0, 16, -2852 - x);
        if (x < -2868 || x > -2503 || z < -24 || z > 252 ||
            (z <= 3 && Math.abs(x + 2740) < 5) || (z >= 225 && Math.abs(x + 2540) < 11) ||
            (z > 3 && z < 225 && (x > -2852 || Math.abs(z - pier) < 2.5))) {
          stray.push({ name: mesh.name, x, z });
        }
      }
    }
    expect(stray.slice(0, 5)).toEqual([]);
  });

  it('leaves a continuous paved walk from Seawall Drive to the fishing pier', () => {
    const lawn = view.group.getObjectByName('cedar-lawn')!;
    const ray = new THREE.Raycaster();
    ray.ray.direction.set(0, -1, 0);
    for (let x = -2849; x >= -2888; x--) {
      const z = 116 + 5 * smoothstep(0, 16, -2852 - x);
      expect(w.isFree(x, z, 1)).toBe(true);
      ray.ray.origin.set(x, 2, z);
      expect(ray.intersectObject(lawn)).toHaveLength(0);
    }
  });
});
