import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { LodBatch, LOD_CELL } from '../../src/render/city/kitLod';
import { hasPassRange, PropBatch, skipEmptyDraws } from '../../src/render/passRange';
import { VehiclePartBatches } from '../../src/render/vehicleBatches';
import { installCanvasStubs } from '../support/canvasStub';

function view(x: number): THREE.Camera {
  const camera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 10);
  camera.position.set(x, 0, 5);
  camera.updateMatrixWorld();
  return camera;
}

describe('draw ranges for individual cameras', () => {
  it('skips empty submissions and draws the same meshes normally as soon as their ranges fill', () => {
    const draw = vi.fn<THREE.WebGLRenderer['renderBufferDirect']>();
    const renderer = { renderBufferDirect: draw } as unknown as THREE.WebGLRenderer;
    skipEmptyDraws(renderer);
    const camera = view(0);
    const scene = new THREE.Scene();
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshBasicMaterial();
    const group = { start: 0, count: 6 };
    const mesh = new THREE.Mesh(geometry, material);
    const batch = new THREE.InstancedMesh(geometry, material, 2);
    const submit = (o: THREE.Mesh) => renderer.renderBufferDirect(camera, scene, geometry, material, o, group);

    geometry.setDrawRange(0, 0);
    submit(mesh);
    geometry.setDrawRange(0, 6);
    batch.count = 0;
    submit(batch);
    expect(draw).not.toHaveBeenCalled();

    submit(mesh);
    batch.count = 1;
    submit(batch);
    expect(draw).toHaveBeenCalledTimes(2);
    expect(draw).toHaveBeenNthCalledWith(1, camera, scene, geometry, material, mesh, group);
    expect(draw).toHaveBeenNthCalledWith(2, camera, scene, geometry, material, batch, group);
    expect(draw.mock.contexts[0]).toBe(renderer);
  });

  it('keeps held objects in the right views after a turn or a step, including the open canopy', async () => {
    installCanvasStubs();
    const { CrowdView } = await import('../../src/render/crowd');
    const crowd = new CrowdView();
    const at = (x: number) => new THREE.Matrix4().makeTranslation(x, 0, 0);
    for (const name of ['carried', 'held-umbrella', 'held-phone', 'held-reading']) {
      const mesh = crowd.group.getObjectByName(name);
      if (!(mesh instanceof PropBatch)) throw new Error(name);
      mesh.count = 2;
      mesh.setMatrixAt(0, at(0));
      mesh.setMatrixAt(1, at(40));
      for (const [x, visible] of [[0, 1], [40, 2], [90, 0]] as const) {
        expect(mesh.selectRange(view(x))).toBe(visible > 0);
        expect(mesh.count).toBe(visible);
        mesh.restoreRange();
        expect(mesh.count).toBe(2);
      }
      mesh.setMatrixAt(1, at(-1));
      expect(mesh.selectRange(view(0))).toBe(true);
      expect(mesh.count).toBe(2);
      mesh.restoreRange();
    }
    const canopy = crowd.canopies.geometry;
    const open = canopy.getAttribute('positionB'), point = new THREE.Vector3();
    for (let i = 0; i < open.count; i++) {
      expect(canopy.boundingSphere!.containsPoint(point.fromBufferAttribute(open, i))).toBe(true);
    }
    expect(hasPassRange(crowd.group.getObjectByName('character-hand')!)).toBe(false);
  });

  it('keeps one uniform set per part material until the last shape retires', () => {
    const parts = new VehiclePartBatches(), identity = new THREE.Matrix4();
    const source = new THREE.MeshStandardMaterial(), other = source.clone();
    const tyre = new THREE.BoxGeometry(), light = new THREE.BoxGeometry();
    const add = (g: THREE.BufferGeometry, m = source) => parts.add(g, m, identity, { tinted: true }, m.color);
    parts.begin();
    add(tyre);
    add(light);
    add(light, other);
    parts.add(light, other, identity, { receiveShadow: true });
    parts.end();
    const used = () => parts.group.children.filter(m => m.visible) as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
    const [a, b, c, d] = used();
    const shared = a!.material;
    expect(shared).toBe(b!.material);
    expect(shared).not.toBe(source);
    expect(shared).not.toBe(c!.material);
    expect(c!.material).not.toBe(d!.material);
    const disposed = vi.fn();
    shared.addEventListener('dispose', disposed);
    tyre.dispose();
    parts.begin();
    source.roughness = 0.28;
    for (let i = 0; i < 40; i++) add(light);
    parts.end();
    expect(used()[0]!.material).toBe(shared);
    expect(shared.roughness).toBe(0.28);
    expect(disposed).not.toHaveBeenCalled();
    expect(parts.takeRetired()).toHaveLength(0);
    source.dispose();
    parts.begin();
    expect(parts.takeRetired()).toEqual([shared]);
    parts.dispose();
    expect(disposed).toHaveBeenCalledTimes(1);
    light.dispose();
    other.dispose();
  });

  it('drops distant car parts from a short pass and follows moving parts through a resize', () => {
    const parts = new VehiclePartBatches();
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshBasicMaterial();
    const frame = (n: number, close: number) => {
      parts.begin();
      for (let i = 0; i < n; i++) {
        parts.add(geometry, material, new THREE.Matrix4().makeTranslation(i === close ? 0 : 100, 0, 0), { castShadow: true });
      }
      parts.end();
      const mesh = parts.group.children.find((o) => o.visible)!;
      if (!(mesh instanceof THREE.InstancedMesh && hasPassRange(mesh))) throw new Error('missing per-camera range');
      const test = (x: number, visible: number) => {
        expect(mesh.selectRange(view(x))).toBe(visible > 0);
        expect(mesh.count).toBe(visible);
        mesh.restoreRange();
        expect(mesh.count).toBe(n);
      };
      test(0, close + 1);
      test(100, n);
    };
    frame(8, 1);
    frame(90, 7);
    frame(90, 84);
    frame(90, -1);
    frame(6, 2);
    parts.dispose();
    geometry.dispose();
    material.dispose();
  });

  it('keeps complete cells in the current LOD, including the wind margin, without an index upload', () => {
    const b = new LodBatch();
    for (const x of [0, LOD_CELL, 2 * LOD_CELL]) {
      b.open(x, 0);
      for (const part of [b.near, b.near, b.far]) {
        part.quad(x, 0, 0, x + 1, 0, 0, x + 1, 1, 0, x, 1, 0, [0, 0, 1, 0, 1, 1, 0, 1], [1, 1, 1]);
      }
    }
    const [m] = b.meshes(new THREE.MeshBasicMaterial(), 4 * LOD_CELL);
    m.update(LOD_CELL, 0, 10);
    m.position.x = 12;
    m.updateMatrixWorld();
    const g = m.geometry;
    const version = g.index!.version;
    expect(hasPassRange(m)).toBe(true);
    expect(g.drawRange).toEqual({ start: 0, count: 24 });
    m.selectRange(view(12 + LOD_CELL - 5));
    expect(g.drawRange).toEqual({ start: 6, count: 12 });
    m.restoreRange();
    m.selectRange(view(12 + 2 * LOD_CELL));
    expect(g.drawRange).toEqual({ start: 18, count: 6 });
    m.restoreRange();
    expect(m.selectRange(view(-100))).toBe(false);
    expect(g.drawRange.count).toBe(0);
    m.restoreRange();
    expect(g.drawRange).toEqual({ start: 0, count: 24 });
    expect(g.index!.version).toBe(version);
    m.update(0, 0, 10);
    m.selectRange(view(12 + LOD_CELL));
    expect(g.drawRange).toEqual({ start: 12, count: 6 });
    m.restoreRange();
  });

  it('uses the shadow camera even for off-screen casters and sees moved instances in the next pass', () => {
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshBasicMaterial();
    const m = new PropBatch(geometry, material, 4);
    m.count = 3;
    for (let i = 0; i < m.count; i++) m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 30, 0, 0));
    const renderer = {} as THREE.WebGLRenderer;
    const scene = new THREE.Scene();
    const group = new THREE.Group();
    const main = view(0);
    const sun = view(30);
    expect(hasPassRange(m)).toBe(true);
    expect(hasPassRange(new THREE.Mesh())).toBe(false);
    m.onBeforeShadow(renderer, scene, main, sun, geometry, material, group);
    expect(m.count).toBe(2);
    m.onAfterShadow(renderer, scene, main, sun, geometry, material, group);
    expect(m.count).toBe(3);
    m.onBeforeRender(renderer, scene, main, geometry, material, group);
    expect(m.count).toBe(1);
    m.onAfterRender(renderer, scene, main, geometry, material, group);
    expect(m.count).toBe(3);
    expect(m.selectRange(view(90))).toBe(false);
    expect(m.count).toBe(0);
    m.restoreRange();
    m.geometry = new THREE.BoxGeometry(80, 1, 1);
    expect(m.selectRange(view(90))).toBe(true);
    expect(m.count).toBe(3);
    m.restoreRange();
    m.geometry = geometry;
    m.selectRange(main);
    expect(m.count).toBe(1);
    m.restoreRange();
    m.setMatrixAt(2, new THREE.Matrix4().makeTranslation(0, 1, 0));
    m.selectRange(main);
    expect(m.count).toBe(3);
    m.restoreRange();
    expect(m.instanceMatrix.version).toBe(0);
  });
});
