import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { frameAt } from '../../src/world/frame';
import { GeoBuilder } from '../../src/render/geo';
import { SoftwareMaterials } from '../../src/render/softwareMaterials';
import { Effects } from '../../src/render/effects';
import { softwarePixelRatioFor } from '../../src/render/quality';
import { CulledStaticMesh, spatialGeometry, spatialKey, StaticVisibility, useStaticBounds } from '../../src/render/spatial';

describe('spatial city batches', () => {
  it('preserves every indexed triangle and every attribute across negative and positive cells', () => {
    const source = new THREE.BufferGeometry();
    const positions: number[] = [];
    const seeds: number[] = [];
    const indices: number[] = [];
    for (const x of [-260, -10, 10, 270]) {
      const n = seeds.length;
      positions.push(x, 0, 0, x + 3, 0, 0, x, 4, 0, x + 3, 4, 0);
      seeds.push(n, n + 1, n + 2, n + 3);
      indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    }
    source.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    source.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    source.setIndex(indices);
    const parts = spatialGeometry(source);
    expect(parts.length).toBe(4);
    const triangleSeeds = parts.flatMap((p) => Array.from(p.index!.array).map((v) => p.getAttribute('aSeed').getX(v)));
    expect(triangleSeeds).toEqual(indices);
    for (const part of parts) {
      const p = part.getAttribute('position');
      const s = part.getAttribute('aSeed');
      for (let i = 0; i < p.count; i++) {
        const original = s.getX(i);
        expect([p.getX(i), p.getY(i), p.getZ(i)]).toEqual(positions.slice(original * 3, original * 3 + 3));
        expect(part.boundingBox!.containsPoint(new THREE.Vector3().fromBufferAttribute(p, i))).toBe(true);
      }
    }
    expect(source.index!.count).toBe(24);
    expect(spatialKey(-1, -129)).toBe('-1,-2');
  });

  it('remaps a shared seam vertex independently in each cell and preserves first use order', () => {
    const source = new THREE.BufferGeometry();
    const pos = [0, 0, 0, -4, 0, 0, -4, 1, 0, 4, 0, 0, 4, 1, 0];
    while (pos.length < 36) pos.push(0);
    source.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    source.setAttribute('aSeed', new THREE.Float32BufferAttribute(Array.from({ length: 12 }, (_, i) => i), 1));
    source.setIndex([0, 1, 2, 3, 0, 4, 2, 1, 0]);
    const cells = spatialGeometry(source);
    expect(cells.map(g => Array.from(g.getAttribute('aSeed').array))).toEqual([[0, 1, 2], [3, 0, 4]]);
    expect(cells.map(g => Array.from(g.index!.array))).toEqual([[0, 1, 2, 2, 1, 0], [0, 1, 2]]);
    expect(Array.from(source.index!.array)).toEqual([0, 1, 2, 3, 0, 4, 2, 1, 0]);
  });

  it('packs finished streets without moving a vertex twice or changing indices at the 16-bit boundary', () => {
    const parts = new GeoBuilder(true, true);
    const once = new GeoBuilder(true, true);
    const frame = frameAt(3102.9, 147, 0.125, -25.5, 0.78);
    for (let turn = 0; turn < 2; turn++) {
      for (let i = 0; i < 8192; i++) {
        const x = 3102.91 + i / 200;
        for (const g of [parts, once]) {
          g.seed = turn;
          g.wall(x, 147, x + 1, 148, turn, turn + 1, { kind: 'world', scale: 3 }, [0.7, 0.2, 0.1]);
        }
      }
      parts.stand(frame);
      expect(parts.indexCount).toBe(8192 * 6 * (turn + 1));
      if (!turn) expect(parts.build().index!.array).toBeInstanceOf(Uint16Array);
    }
    once.stand(frame);
    for (const g of [parts, once]) g.tri(0, 1, 0, 1, 2, 3, 2, 1, 0, [0, 0, 1, 0, 1, 1]);
    const a = parts.build(), b = once.build();
    expect(a.index!.array).toBeInstanceOf(Uint32Array);
    expect(a.index!.array.at(-1)).toBe(65538);
    expect(Buffer.from(a.index!.array.buffer).equals(Buffer.from(b.index!.array.buffer))).toBe(true);
    for (const name of ['position', 'normal', 'uv', 'color', 'aSeed']) {
      const left = a.getAttribute(name), right = b.getAttribute(name);
      expect(left.count).toBe(65539);
      expect(Buffer.from(left.array.buffer).equals(Buffer.from(right.array.buffer)), name).toBe(true);
    }
  });

  it('culls with real bounds so a long triangle remains visible across cell borders', () => {
    const visibility = new StaticVisibility();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(600, 10, 20), new THREE.MeshBasicMaterial());
    visibility.add(mesh);
    visibility.update(310, 0, 20);
    expect(mesh.visible).toBe(true);
    visibility.update(350, 0, 20);
    expect(mesh.visible).toBe(false);
    visibility.update(0, 0, Infinity);
    expect(mesh.visible).toBe(true);
  });

  it('rejects a strip outside the camera while keeping it in a shadow or reflection frustum', () => {
    const pier = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(600, 1, 8));
    pier.position.set(300, 0, -60);
    pier.add(deck);
    useStaticBounds(deck);
    const frustum = (x: number, far: number) => new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().makeOrthographic(x - 5, x + 5, 5, -5, 0.1, far),
    );
    const main = frustum(0, 40);
    expect(main.intersectsObject(deck)).toBe(true);
    expect(deck.intersectsFrustum(main)).toBe(false);
    expect(deck.intersectsFrustum(frustum(597, 90))).toBe(true);
    expect(deck.intersectsFrustum(frustum(0, 55))).toBe(true); // wind can bring it one metre closer
    expect(deck.intersectsFrustum(main)).toBe(false);
    expect(deck.visible).toBe(true);
    expect(deck.geometry.boundingBox!.max.z).toBe(4);
  });

  it('preserves sphere rejection when the padded box alone would add a draw', () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
    mesh.position.set(7, 0, -10);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().makeOrthographic(-5, 5, 5, -5, 0.1, 50),
    );
    useStaticBounds(mesh);
    expect(frustum.intersectsObject(mesh)).toBe(false);
    expect(frustum.intersectsBox(new THREE.Box3().setFromObject(mesh).expandByScalar(1.1))).toBe(true);
    expect(mesh.intersectsFrustum(frustum)).toBe(false);
  });

  it('compacts only visible cell indices into one draw and restores them when the camera returns', () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-200, 0, 0, -190, 0, 0, -200, 10, 0, 200, 0, 0, 210, 0, 0, 200, 10, 0], 3));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute([1, 1, 1, 2, 2, 2], 1));
    geometry.setIndex([0, 1, 2, 3, 4, 5]);
    const mesh = new CulledStaticMesh(geometry, new THREE.MeshBasicMaterial());
    const camera = new THREE.OrthographicCamera(-500, 500, 500, -500, 0.1, 1000);
    camera.position.set(0, 0, 100);
    camera.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    mesh.prepare(frustum, -195, 0, 40);
    expect(Array.from(geometry.index!.array).slice(0, geometry.drawRange.count)).toEqual([0, 1, 2]);
    mesh.prepare(frustum, 205, 0, 40);
    expect(Array.from(geometry.index!.array).slice(0, geometry.drawRange.count)).toEqual([3, 4, 5]);
    mesh.prepare(frustum, 0, 0, 40);
    expect(mesh.visible).toBe(false);
    expect(geometry.drawRange.count).toBe(0);
    mesh.prepare(frustum, -195, 0, 40);
    expect(mesh.visible).toBe(true);
    expect(geometry.drawRange.count).toBe(3);
    expect(Array.from(geometry.getAttribute('aSeed').array)).toEqual([1, 1, 1, 2, 2, 2]);
  });
});

describe('software GPU materials', () => {
  it('bounds software pixel cost on large and high-DPI displays while retaining quality choices', () => {
    expect(softwarePixelRatioFor('low', 960, 540, 2)).toBe(0.45);
    expect(softwarePixelRatioFor('medium', 960, 540, 2)).toBe(0.5);
    expect(softwarePixelRatioFor('high', 960, 540, 2)).toBe(0.67);
    const low = softwarePixelRatioFor('low', 3840, 2160, 2);
    expect(3840 * 2160 * low * low).toBeCloseTo(130_000);
    expect(softwarePixelRatioFor('high', 3840, 2160, 2)).toBeGreaterThan(low);
  });

  it('retains animated lamps, direct colour changes, shader hooks and damage material swaps', () => {
    const materials = new SoftwareMaterials();
    const lamp = new THREE.MeshStandardMaterial({ color: 0x112233, emissive: 0xff0000 });
    const hook: typeof lamp.onBeforeCompile = (shader) => { shader.fragmentShader += '\n// occupancy'; };
    lamp.onBeforeCompile = hook;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), lamp);
    materials.apply(mesh);
    const replacement = mesh.material as unknown as THREE.MeshLambertMaterial;
    expect(replacement).toBeInstanceOf(THREE.MeshLambertMaterial);
    const shader = { vertexShader: '', fragmentShader: '', uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
    replacement.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain('// occupancy');
    lamp.emissiveIntensity = 4;
    lamp.emissive.setHex(0x0000ff);
    replacement.color.setHex(0xffffff);
    materials.sync();
    expect(replacement.emissiveIntensity).toBe(4);
    expect(replacement.emissive.getHex()).toBe(0x0000ff);
    expect(lamp.color.getHex()).toBe(0xffffff);
    const burned = new THREE.MeshStandardMaterial({ color: 0x111111 });
    mesh.material = burned;
    materials.apply(mesh);
    expect(mesh.material).not.toBe(replacement);
    expect(mesh.material.color.getHex()).toBe(0x111111);
    materials.dispose();
  });
});

it('submits only written skid marks, then releases the draw range when they fade or reset', () => {
  const marks = new Effects().skids;
  expect(marks.mesh.visible).toBe(false);
  expect(marks.mesh.geometry.drawRange.count).toBe(0);
  marks.add('left', 0, 0, 0, 1);
  marks.add('left', 0.5, 0, 0, 1.1);
  expect(marks.mesh.visible).toBe(true);
  expect(marks.mesh.geometry.drawRange.count).toBe(6);
  marks.add('left', 1, 0, 0, 1.2);
  expect(marks.mesh.geometry.drawRange.count).toBe(12);
  // (Marks stay for two minutes: SKID_LIFE in effects.ts.)
  marks.update(122);
  expect(marks.mesh.visible).toBe(false);
  expect(marks.mesh.geometry.drawRange.count).toBe(0);
  marks.add('right', 0, 0, 0, 43);
  marks.add('right', 0.5, 0, 0, 43.1);
  expect(marks.mesh.geometry.drawRange.count).toBe(6);
  marks.clear();
  expect(marks.mesh.geometry.drawRange.count).toBe(0);
});
