// A street's small bed is never bare earth (render/city/flowerBeds.ts): where its plants stop being drawn their cover takes over, and never both.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { FlowerBeds, PLANTS, STREET_SIGHT } from '../../src/render/city/flowerBeds';

describe('the cover of a small bed', () => {
  it('exposes both near shaders at warm-up and draws the same batches only at close range', () => {
    const group = new THREE.Group();
    const flowers = new THREE.MeshStandardMaterial(), hedge = new THREE.MeshStandardMaterial();
    const beds = new FlowerBeds(group, flowers, hedge);
    beds.open();
    beds.plant(0, 0, 0, PLANTS.white, new Rng(1));
    beds.hedge({ x: 0, z: 1 }, { x: 2, z: 1 }, 0);
    beds.finish();
    const near = (visible: boolean) => {
      const meshes: THREE.InstancedMesh[] = [];
      const collect = (o: THREE.Object3D) => {
        if (o instanceof THREE.InstancedMesh) meshes.push(o);
      };
      if (visible) group.traverseVisible(collect);
      else group.traverse(collect);
      return meshes;
    };
    const ready = new Set(near(false));
    expect(new Set([...ready].map((m) => m.material))).toEqual(new Set([flowers, hedge]));
    expect(near(true)).toHaveLength(0);
    for (const x of [0, 50, 0, 400]) {
      beds.update(x, 0, 110);
      const active = near(true);
      expect(active.length).toBe(x === 0 ? 2 : 0);
      expect(active.every((m) => ready.has(m) && m.count > 0)).toBe(true);
      expect(new Set(near(false))).toEqual(ready);
    }
  });

  it('stands in for the plants from the end of their sight to the end of the parks’', () => {
    const group = new THREE.Group();
    const beds = new FlowerBeds(group, new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial());
    const rng = new Rng(1);
    beds.open(STREET_SIGHT);
    for (let k = 0; k < 10; k++) beds.plant(k * 0.4, 0, 0, PLANTS.white, rng);
    beds.cover((g) => g.quad(0, 0.1, 0, 4, 0.1, 0, 4, 0.1, 1, 0, 0.1, 1, [0, 0, 1, 0, 1, 1, 0, 1], [1, 0, 0]));
    beds.open();
    beds.plant(0, 0, 2, PLANTS.white, rng);
    beds.finish();
    const { geometry } = group.children.find((o) => o.name === 'park-flowers') as THREE.Mesh;
    expect(geometry.hasAttribute('uv')).toBe(false);
    expect(geometry.getAttribute('color').count).toBe(geometry.getAttribute('position').count);
    const one = 3 * 9;
    const reach = 110;
    const drawn = (x: number) => (beds.update(x, 0, reach), geometry.drawRange.count);
    expect(drawn(-1000)).toBe(0);
    expect(drawn(-30)).toBe(11 * one);
    expect(drawn(-60)).toBe(one + 6);
    expect(drawn(-200)).toBe(one + 6);
    expect(drawn(-30)).toBe(11 * one);
    expect(drawn(-400)).toBe(0);
  });
});
