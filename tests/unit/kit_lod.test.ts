// The shop kit near and far (city/kitLod.ts): the same draws, whole fronts round the camera, only their larger faces beyond,
// nothing left out of either and no front in both.

import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { assets } from '../../src/render/assets';
import { cityCells } from '../../src/render/spatial';
import { CityView } from '../../src/render/city';
import { FAR_MIN, LOD_CELL, LOD_REACH, LodBatch, LodMesh, thinned } from '../../src/render/city/kitLod';
import { GeoBuilder } from '../../src/render/geo';
import { SHADOW_LAYER } from '../../src/render/vehicleBatches';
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
  it('can omit UVs without changing the coloured faces at either distance', () => {
    const build = (b: LodBatch) => {
      b.open(0, 0);
      b.near.box(0, 0, 0, 1, 2, 3, { uv: { kind: 'world', scale: 2 }, color: [0.2, 0.5, 0.7] });
      b.far.tri(0, 0, 0, 1, 0, 0, 1, 2, 0, [0, 0, 1, 0, 1, 1], [0.1, 0.5, 0.8]);
      return b.meshes(new THREE.MeshBasicMaterial())[0]!;
    };
    const mapped = build(new LodBatch());
    const painted = build(new LodBatch('no-uv'));
    expect(mapped.geometry.getAttribute('uv').count).toBe(mapped.geometry.getAttribute('position').count);
    expect(painted.geometry.hasAttribute('uv')).toBe(false);
    for (const attr of ['position', 'normal', 'color']) {
      expect(painted.geometry.getAttribute(attr).array).toEqual(mapped.geometry.getAttribute(attr).array);
    }
    for (const x of [1000, 0]) {
      for (const m of [mapped, painted]) m.update(x, 0, 50);
      expect(painted.geometry.drawRange).toEqual(mapped.geometry.drawRange);
      expect(painted.geometry.index!.array).toEqual(mapped.geometry.index!.array);
    }
  });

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

  it('preserves every near/far combination across 65535 and starts the next chunk at vertex zero', () => {
    const b = new LodBatch();
    b.open(0, 0);
    // The first cell and its far version together occupy vertices 0 through 65535.
    for (let k = 0; k < 16383; k++) quad(b, 'near', 0, 0);
    quad(b, 'far', 0, 1);
    for (const x of [LOD_CELL, 2 * LOD_CELL]) {
      b.open(x, 0);
      quad(b, 'near', x, 0);
      quad(b, 'far', x, 1);
    }
    const [wide, small] = b.meshes(new THREE.MeshBasicMaterial(), 2 * LOD_CELL);
    const indices = wide.geometry.index!.array;
    expect(indices).toBeInstanceOf(Uint32Array);
    expect(small.geometry.index!.array).toBeInstanceOf(Uint16Array);
    const face = (v: number) => [v, v + 1, v + 2, v, v + 2, v + 3];
    for (const [x, reach, first, last] of [[0, 10, 0, 65540], [LOD_CELL, 10, 65532, 65536], [200, 10, 65532, 65540], [0, 100, 0, 65536]]) {
      wide.update(x, 0, reach);
      const n = wide.geometry.drawRange.count;
      expect(n).toBe(first === 0 ? 16384 * 6 : 12);
      expect(Array.from(indices.slice(0, 6))).toEqual(face(first));
      expect(Array.from(indices.slice(n - 6, n))).toEqual(face(last));
    }
    small.update(0, 0, 10);
    expect(Array.from(small.geometry.index!.array)).toEqual(face(4));
    small.update(2 * LOD_CELL, 0, 10);
    expect(Array.from(small.geometry.index!.array)).toEqual(face(0));
  });

  it('leaves the thin faces of a finished batch out far off, but none that shines at night, and keeps its vertices', () => {
    const g = new GeoBuilder(true, true);
    const strip = (x: number, h: number): void => g.quad(x, 0, 0, x + 1, 0, 0, x + 1, h, 0, x, h, 0, [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]);
    strip(0, 1);
    strip(2, FAR_MIN / 2);
    g.seed = 60000;
    strip(4, FAR_MIN / 2);
    const source = g.build();
    const vertices = source.getAttribute('position').count;
    const [m, ...more] = thinned(source, new THREE.MeshBasicMaterial(), 128);
    expect(more).toEqual([]);
    expect(m!.geometry.getAttribute('position').count).toBe(vertices);
    expect(m!.geometry.drawRange.count).toBe(18);
    m!.update(1e4, 0, 100);
    expect(m!.geometry.drawRange.count).toBe(12);
    const { index } = m!.geometry;
    const left = new Set(Array.from({ length: 12 }, (_, i) => Math.floor(m!.geometry.getAttribute('position').getX(index!.getX(i)) / 2)));
    expect([...left].sort()).toEqual([0, 2]);
    m!.update(0, 0, 100);
    expect(m!.geometry.drawRange.count).toBe(18);
  });

  it('counts shared vertices in both cells when a face straddles their boundary', () => {
    const g = new GeoBuilder(true, true);
    const face = (x: number, width: number, h: number): void => g.quad(x, 0, 0, x + width, 0, 0, x + width, h, 0, x, h, 0, [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]);
    const left = LOD_CELL - 40;
    const right = LOD_CELL + 40;
    // The first triangle lies mostly on the right, the second on the left. Both use vertices 0 and 2.
    face(LOD_CELL - 6, 12, 2);
    face(left, 1, FAR_MIN / 2);
    face(right, 1, FAR_MIN / 2);
    const source = g.build();
    const [mesh] = thinned(source, new THREE.MeshBasicMaterial(), 2 * LOD_CELL);
    const geometry = mesh!.geometry;
    expect(geometry.boundingBox).toEqual(source.boundingBox);
    expect(geometry.boundingSphere).toEqual(source.boundingSphere);
    const visible = (x: number): number[] => {
      mesh!.update(x, 0, 1);
      return Array.from(geometry.index!.array.slice(0, geometry.drawRange.count));
    };
    const thinLeft = [4, 5, 6, 4, 6, 7];
    const thinRight = [8, 9, 10, 8, 10, 11];
    expect(visible(left)).toEqual([0, 1, 2, 0, 2, 3, ...thinLeft]);
    expect(visible(right)).toEqual([0, 1, 2, ...thinRight, 0, 2, 3]);
    expect(visible(LOD_CELL)).toEqual([0, 1, 2, ...thinRight, 0, 2, 3, ...thinLeft]);
    expect(visible(1e4)).toEqual([0, 1, 2, 0, 2, 3]);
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

  it('uses world-space paint for the joinery and keeps the panes and sign atlases mapped', () => {
    for (const name of ['shop-kit', 'shop-awnings', 'shop-fine', 'promenade-things', 'park-things']) {
      const mesh = view.group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      expect(mesh.geometry.hasAttribute('uv'), name).toBe(false);
      expect(mesh.material.map, name).toBeNull();
      expect(mesh.material.vertexColors, name).toBe(true);
    }
    for (const name of ['shop-glass', 'shop-signs', 'architectural-trim']) {
      const g = (view.group.getObjectByName(name) as THREE.Mesh).geometry;
      expect(g.getAttribute('uv').count, name).toBe(g.getAttribute('position').count);
    }
  });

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

  it('draws each facade material once and casts its walls once, with their original winding, in spatial batches', () => {
    const meshes = view.group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh);
    const walls = meshes.filter((m) => m.name.startsWith('facade-'));
    const shadows = meshes.filter((m) => m.name === 'walls-shadow');
    // Compare both passes to the old layout of one batch per material per occupied city cell.
    const split = walls.reduce((n, wall) => n + cityCells(wall.geometry, view.chunkSize).length, 0);
    expect(new Set(walls.map(m => m.material)).size).toBe(walls.length);
    expect(walls.length).toBeLessThan(split);
    expect(shadows.length).toBeGreaterThan(0);
    expect(shadows.length).toBeLessThan(split);
    expect(walls.every((m) => !m.castShadow && m.receiveShadow && m.layers.isEnabled(0))).toBe(true);
    expect(shadows.every((m) => m.castShadow && m.layers.mask === 1 << SHADOW_LAYER)).toBe(true);
    // Compare complete, oriented triangles. A matching count would miss a shop back replacing a wall.
    const faces = (batches: THREE.Mesh[]): string[] => {
      const out: string[] = [];
      for (const { geometry } of batches) {
        const p = geometry.getAttribute('position');
        const ix = geometry.index!.array;
        const corner = (i: number) => `${p.getX(i)},${p.getY(i)},${p.getZ(i)}`;
        for (let i = 0; i < ix.length; i += 3) out.push([corner(ix[i]), corner(ix[i + 1]), corner(ix[i + 2])].join('/'));
      }
      return out.sort();
    };
    const original = faces(walls);
    const cast = faces(shadows);
    expect(cast.length).toBe(original.length);
    expect(cast.findIndex((face, i) => face !== original[i])).toBe(-1);
  });
});
