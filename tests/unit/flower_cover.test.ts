// A street's small bed is never bare earth (render/city/flowerBeds.ts): where its plants stop being drawn their cover takes over, and never both.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { FlowerBeds, PLANTS, STREET_SIGHT } from '../../src/render/city/flowerBeds';

describe('the cover of a small bed', () => {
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
