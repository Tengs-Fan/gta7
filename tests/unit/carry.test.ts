// What people carry: how many have something, one draw call for all of it, and straps that lie on whoever wears them.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { carriedGeometry, KIND, loadOf, onlyItsKind } from '../../src/render/people/carry';

describe('what people carry', () => {
  it('four in ten have something, nobody at work does', () => {
    let [some, both] = [0, 0];
    const kinds = new Set<number>();
    for (let id = 1; id <= 1000; id++) {
      const l = loadOf(id, id % 2 === 0, undefined);
      if (l.worn !== null || l.held !== null) some++;
      if (l.worn === KIND.handbag && l.held === KIND.shopping) both++;
      for (const k of [l.worn, l.held]) if (k !== null) kinds.add(k);
      const at = loadOf(id, id % 2 === 0, 'guard');
      expect([at.worn, at.held]).toEqual([null, null]);
    }
    expect(some).toBeGreaterThan(330);
    expect(some).toBeLessThan(470);
    // (Her left hand is on the strap.)
    expect(both).toBe(0);
    expect(kinds.size).toBe(4);
  });

  it('is one small mesh, each vertex of one kind, every kind the size of the thing', () => {
    const g = carriedGeometry();
    const [p, k] = [g.getAttribute('position'), g.getAttribute('aKind')];
    expect(p.count / 3).toBeLessThan(4500);
    const boxes = Object.values(KIND).map(() => new THREE.Box3());
    for (let i = 0; i < p.count; i++) boxes[k.getX(i)]!.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, i));
    const size = boxes.map((b) => b.getSize(new THREE.Vector3()));
    expect(size[KIND.backpack]!.y).toBeGreaterThan(0.4);
    expect(size[KIND.shopping]!.y).toBeCloseTo(0.45, 1);
    expect(size[KIND.cup]!.y).toBeCloseTo(0.12, 1);
    expect(size[KIND.handbag]!.z).toBeGreaterThan(0.25);
    for (let i = 0; i < p.count * 3; i++) expect(Number.isFinite(g.getAttribute('normal').array[i])).toBe(true);
  });

  it('finds the places in the shader where the others are folded away', () => {
    const shader = { vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}' };
    onlyItsKind(shader);
    expect(shader.vertexShader).toContain('abs( aKind - instanceKind )');
  });
});
