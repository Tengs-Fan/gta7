import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CountryView } from '../../src/render/country';
import { buildOpalRock, OPAL_RAPIDS } from '../../src/render/country/opalRock';
import { WetGround } from '../../src/render/wetGround';
import { WATER_Y } from '../../src/world/constants';
import { crownGround, crownSlide } from '../../src/world/country/crown';
import { OPAL_FALLS as f, streamX, streamY } from '../../src/world/country/opalFalls';

const wet = new WetGround();
const meshes = new Map<string, THREE.Mesh>();
buildOpalRock({
  city: { wet, ground: { tile: () => 6, material: () => new THREE.MeshStandardMaterial() } } as unknown as CountryView['city'],
  add: (geo, mat, opts) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = !!opts?.shadow;
    meshes.set(opts!.name!, mesh);
  },
} as CountryView);

describe('Opal Falls rock and ice', () => {
  it('runs the Crown strata across both spurs and keeps the rock behind the airborne water', () => {
    const g = meshes.get('opal-headwall')!.geometry;
    const p = g.getAttribute('position');
    const sides = [new Set<number>(), new Set<number>()];
    const reach = f.impactZ - f.z;
    const drop = (streamY(f.z - 0.01) - f.y) * 100 * reach;
    let gap = Infinity;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y - crownGround(x, z) > 1 && y < f.y) sides[Number(x > f.x)]!.add(Math.floor(y / 10));
      const t = (z - f.z) / reach;
      if (t < 0 || Math.abs(x - f.x) > f.width / 2 + 1.75 * t) continue;
      gap = Math.min(gap, f.y - drop * t - (f.y - WATER_Y - drop) * t * t - y);
    }
    // Five ten-metre bands on both exposed spurs, plus the new lower
    // course which returns below water at both ends of the hidden arch.
    for (const side of sides) expect(side).toEqual(new Set([-1, 0, 1, 2, 3, 4]));
    expect(gap).toBeGreaterThan(0.8);
    expect(g.getAttribute('aShoulder').count).toBe(p.count);
    expect(g.getAttribute('aCourse').count).toBe(p.count);
  });

  it('keeps the source under the ice and every standing wave on its rock', () => {
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const top = (layer: string, x: number, z: number) => {
      ray.ray.origin.set(x, 100, z);
      return ray.intersectObject(meshes.get(layer)!)[0]!.point.y;
    };
    for (const z of [f.sourceZ - 1, f.sourceZ - 0.5]) for (let dx = -3; dx <= 3; dx += 0.5) {
      expect(top('opal-ice', streamX(z) + dx, z)).toBeGreaterThan(streamY(z));
    }
    for (const { z, dx, h } of OPAL_RAPIDS) {
      expect(top('opal-rock', streamX(z) + dx, z)).toBeCloseTo(streamY(z) + h, 3);
    }
  });

  it('limits relief on foot and batches the whole fall with the existing wet and shadow passes', () => {
    let triangles = 0, height = 0;
    for (const mesh of meshes.values()) {
      const g = mesh.geometry, p = g.getAttribute('position');
      triangles += g.index!.count / 3;
      expect(mesh.castShadow).toBe(true);
      expect(wet.materials).toContain(mesh.material);
      expect(g.groups).toHaveLength(0);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), y = crownGround(x, z);
        if (y > WATER_Y && !crownSlide(x, z)) height = Math.max(height, p.getY(i) - y);
      }
    }
    expect(height).toBeLessThan(0.45);
    expect(meshes.size).toBe(3);
    expect(triangles).toBeLessThan(13_000);
  });
});
