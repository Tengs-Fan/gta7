// The shop kit near and far (city/kitLod.ts): the same draws, whole fronts round the camera, only their larger faces beyond,
// nothing left out of either and no front in both.

import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { assets } from '../../src/render/assets';
import { CityView } from '../../src/render/city';
import { LOD_CELL, LOD_REACH, LodBatch, LodMesh } from '../../src/render/city/kitLod';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const quad = (b: LodBatch, where: 'near' | 'far', x: number, y: number): void => b[where].quad(x, y, 0, x + 1, y, 0, x + 1, y + 1, 0, x, y + 1, 0, [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]);
/** The x of every triangle's first corner in what a mesh draws. */
const drawn = (m: LodMesh): number[] => {
  const g = m.geometry;
  const out: number[] = [];
  for (let i = 0; i < g.drawRange.count; i += 3) out.push(g.getAttribute('position').getX(g.index!.getX(i)) + 1000 * g.getAttribute('position').getY(g.index!.getX(i)));
  return out;
};

describe('a batch of fronts', () => {
  it('draws the fronts near the camera whole and the others coarse, each once, and changes back', () => {
    const b = new LodBatch();
    for (const x of [10, 10 + 2 * LOD_CELL, 10 + 3 * LOD_CELL]) {
      b.open(x, 0);
      quad(b, 'near', x, 0);
      quad(b, 'near', x, 1);
      quad(b, 'far', x, 2);
    }
    const [m, ...rest] = b.meshes(new THREE.MeshBasicMaterial());
    expect(rest).toEqual([]);
    const whole = (x: number) => [x, x, 1000 + x, 1000 + x];
    const coarse = (x: number) => [2000 + x, 2000 + x];
    // Whole until a camera is known.
    expect(drawn(m!)).toEqual([...whole(10), ...whole(138), ...whole(202)]);
    m!.update(0, 0, 100);
    expect(drawn(m!)).toEqual([...whole(10), ...coarse(138), ...coarse(202)]);
    m!.update(210, 0, 100);
    expect(drawn(m!)).toEqual([...coarse(10), ...whole(138), ...whole(202)]);
    m!.update(1e4, 0, 100);
    expect(drawn(m!)).toEqual([...coarse(10), ...coarse(138), ...coarse(202)]);
  });

  it('does not flicker at the edge of its reach', () => {
    const b = new LodBatch();
    b.open(0, 0);
    quad(b, 'near', 0, 0);
    const m = b.meshes(new THREE.MeshBasicMaterial())[0]!;
    m.update(-99, 0, 100);
    m.update(-104, 0, 100);
    expect(m.geometry.drawRange.count).toBe(6);
    m.update(-110, 0, 100);
    expect(m.geometry.drawRange.count).toBe(0);
    m.update(-104, 0, 100);
    expect(m.geometry.drawRange.count).toBe(0);
  });
});

describe('the city\'s shop fronts', () => {
  let view: CityView;
  beforeAll(() => {
    const made = new Map<string, THREE.Texture>();
    const spy = vi.spyOn(assets, 'texture').mockImplementation(((id: string) => {
      if (!made.has(id)) made.set(id, new THREE.DataTexture(new Uint8Array(4), 1, 1));
      return made.get(id)!;
    }) as typeof assets.texture);
    view = new CityView(world(), 256, false);
    spy.mockRestore();
  }, 120000);

  const count = (name: string): number => {
    let n = 0;
    view.group.traverse((o) => {
      if (o instanceof LodMesh && o.name === name) n += o.geometry.drawRange.count / 3;
    });
    return n;
  };

  it('cost a third of their triangles or less from the bank, on every tier below High, and every shop still has a front', () => {
    const bank = world().layout.pois.find((p) => p.id === 'bank')!;
    const whole = count('shop-kit') + count('shop-awnings');
    for (const tier of ['medium', 'low'] as const) {
      view.setQuality(tier, 8, false);
      view.detail(bank.x, bank.z);
      const now = count('shop-kit') + count('shop-awnings');
      console.log(`[kit lod] ${tier}: ${now} of ${whole} triangles, whole to ${LOD_REACH[tier]} m`);
      expect(now).toBeLessThan(whole / 3);
      view.detail(1e5, 1e5);
      expect(count('shop-kit')).toBeGreaterThan(0);
      expect(count('shop-awnings')).toBeGreaterThan(0);
      expect(count('shop-fine')).toBe(0);
    }
  });

  it('stand on walls whose depth is laid down first, in one draw that colours nothing and casts nothing', () => {
    const found: THREE.Mesh[] = [];
    let facades = 0;
    let least = Infinity;
    view.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.name === 'walls-depth') found.push(o);
      else least = Math.min(least, o.renderOrder);
      if (o.name.startsWith('facade-')) facades += o.geometry.index!.count / 3;
    });
    expect(found).toHaveLength(1);
    const [m] = found;
    const mat = m!.material as THREE.MeshBasicMaterial;
    expect(m!.renderOrder).toBeLessThan(least);
    expect(m!.castShadow).toBe(false);
    expect([mat.colorWrite, mat.depthWrite, mat.transparent, mat.side]).toEqual([false, true, false, THREE.FrontSide]);
    // Behind what is drawn, never before it.
    expect(mat.polygonOffset && mat.polygonOffsetFactor > 0 && mat.polygonOffsetUnits > 0).toBe(true);
    // Every wall, and a back behind each shop front.
    const n = m!.geometry.index!.count / 3;
    console.log(`[walls depth] ${n} triangles, ${facades} of them walls`);
    expect(n).toBeGreaterThan(facades);
    expect(n).toBeLessThan(20000);
  });
});
