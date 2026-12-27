import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CoastalRange } from '../../src/render/coastalRange';
import { farRange } from '../../src/render/farRange';
import { assets } from '../../src/render/assets';

const deg = Math.PI / 180;
const cols = 1152, rows = 44;
const lattice = new CoastalRange(cols, rows, 32 * deg, 296 * deg, 3000, 9000);
const height = (bearing: number, s: number) => lattice.at((bearing - 32) / 296, s);

describe('The coastal divide', () => {
  it('leaves the sea and the foot of the range clear and separates the horns from the northern icefield', () => {
    for (const a of [55, 149, 165, 180, 186, 192, 205, 209.5, 325]) for (let j = 0; j <= rows; j++) expect(height(a, j / rows)).toBe(0);
    for (const a of [239, 262, 285]) {
      expect(height(a, 0)).toBe(0);
      expect(height(a, 0.225)).toBeLessThan(height(a, 0.52));
      expect(height(a, 0.8)).toBeGreaterThan(1000);
    }
    expect(height(251, 0.85)).toBeLessThan(400);
  });

  it('cuts inlets through the low ridge while keeping the neighbouring towns above the water', () => {
    for (const a of [226, 246, 264]) expect(height(a, 0.225)).toBeLessThan(0);
    for (const [a, s] of [[236.8, 0.17], [272.2, 0.18]]) expect(height(a, s)).toBeGreaterThan(0);
  });

  it('places lamps on either side of the diagonal of the two actual terrain triangles', () => {
    const i = 896, j = 36;
    const v = new Float32Array(12);
    lattice.write(v, 0, i, j);
    lattice.write(v, 3, i + 1, j);
    lattice.write(v, 6, i, j + 1);
    lattice.write(v, 9, i + 1, j + 1);
    const at = (x: number, y: number) => lattice.at((i + x) / cols, (j + y) / rows);
    expect(at(0.25, 0.5)).toBeCloseTo((v[0] + v[3] + 2 * v[6]) / 4, 6);
    expect(at(0.75, 0.5)).toBeCloseTo((v[9] + 2 * v[3] + v[6]) / 4, 6);
  });

  it('shares heights and gradients across the visible sector boundaries without adding a render pass', () => {
    const spy = vi.spyOn(assets, 'texture').mockImplementation(() => new THREE.Texture());
    try {
      const sky = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial());
      const range = farRange(sky)!;
      const sectors = range.group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh);
      expect(sectors).toHaveLength(9);
      range.open(150 * deg);
      expect(sectors.filter((m) => m.visible)).toHaveLength(6);
      const stride = cols / sectors.length + 1;
      for (let k = 4; k < sectors.length; k++) {
        const left = sectors[k - 1].geometry.getAttribute('relief');
        const right = sectors[k].geometry.getAttribute('relief');
        for (let j = 0; j <= rows; j++) {
          const a = new THREE.Vector3().fromBufferAttribute(left, (j + 1) * stride - 1);
          const b = new THREE.Vector3().fromBufferAttribute(right, j * stride);
          expect(a.equals(b)).toBe(true);
        }
      }
      range.open(null);
      expect(sectors.every((m) => m.visible)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});
