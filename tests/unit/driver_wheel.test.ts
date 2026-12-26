import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { DriverWheel } from '../../src/render/driverWheel';
import { cabinLayout } from '../../src/render/vehicleView';

await vi.hoisted(async () => {
  (await import('../support/canvasStub')).installCanvasStubs();
});

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (asset) => asset.kind === 'vehicle' });
});
afterAll(() => unloadAssets());

const cars = ['compact', 'sedan', 'taxi', 'police', 'sports', 'muscle', 'pickup'] as const;

describe('the steering wheel seen from the front seat', () => {
  it.each(cars)('keeps both hands on the %s rim and the instruments clear through full lock', (kind) => {
    const w = cabinLayout(kind)!.wheel;
    const wheel = new DriverWheel(kind, w);
    const ray = new THREE.Raycaster();
    const axis = new THREE.Vector3(0, -Math.sin(w.tilt), Math.cos(w.tilt));
    for (const steer of [-1, 0, 1]) {
      const turn = steer * 0.5;
      wheel.sync(turn, 0);
      wheel.group.updateMatrixWorld(true);
      for (const hand of [-1, 1]) {
        // CrowdView.seatHand solves the two wrist targets independently of this mesh.
        const across = hand * w.radius * Math.cos(turn), up = hand * w.radius * Math.sin(turn);
        const centre = new THREE.Vector3(w.x + across, w.y + up * Math.cos(w.tilt), w.z + up * Math.sin(w.tilt));
        const grip = new THREE.Vector3(hand * w.radius, 0, 0).applyMatrix4(wheel.group.matrixWorld);
        expect(grip.distanceTo(centre)).toBeLessThan(1e-7);
        ray.set(centre.addScaledVector(axis, -0.1), axis);
        const contact = ray.intersectObject(wheel.group)[0]!;
        expect(contact.distance).toBeGreaterThan(0.077);
        expect(contact.distance).toBeLessThan(0.086);
      }
      // In particular, a high muscle-car spoke used to mask an entire dial on a turn.
      const eye = new THREE.Vector3(w.x - 0.04 + steer * 0.018, w.y + (kind === 'pickup' ? 0.28 : 0.235), w.z - 0.4);
      for (const x of [-0.1, 0, 0.1]) {
        const dial = new THREE.Vector3(w.x + x, w.y + (kind === 'pickup' ? -0.008 : 0.007) - (x ? 0.014 : 0), w.z + 0.245);
        ray.set(eye, dial.sub(eye).normalize());
        expect(ray.intersectObject(wheel.group)).toHaveLength(0);
      }
    }
    wheel.dispose();
  });

  it.each(cars)('builds the %s as one indexed draw with consistently wound bevels', (kind) => {
    const wheel = new DriverWheel(kind, cabinLayout(kind)!.wheel);
    expect(wheel.group.children).toHaveLength(1);
    const mesh = wheel.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(mesh.material).toBeInstanceOf(THREE.ShaderMaterial);
    const g = mesh.geometry;
    const idx = g.index!, p = g.getAttribute('position'), n = g.getAttribute('normal');
    expect(idx.count / 3).toBeLessThan(10_000);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const normal = new THREE.Vector3(), tmp = new THREE.Vector3();
    let min = Infinity;
    for (let i = 0; i < idx.count; i += 3) {
      const ia = idx.getX(i), ib = idx.getX(i + 1), ic = idx.getX(i + 2);
      a.fromBufferAttribute(p, ia);
      b.fromBufferAttribute(p, ib).sub(a);
      c.fromBufferAttribute(p, ic).sub(a);
      normal.fromBufferAttribute(n, ia).add(tmp.fromBufferAttribute(n, ib)).add(tmp.fromBufferAttribute(n, ic));
      min = Math.min(min, b.cross(c).dot(normal));
    }
    expect(min).toBeGreaterThan(0);
    wheel.dispose();
  });

  it('dims and turns in place, releasing its atlas and geometry on exit', () => {
    const wheel = new DriverWheel('sedan', cabinLayout('sedan')!.wheel);
    const mesh = wheel.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const map = mesh.material.uniforms.details!.value as THREE.CanvasTexture;
    const releases = [mesh.geometry, mesh.material, map].map((object) => vi.spyOn(object, 'dispose'));
    for (const night of [0, 0.4, 1, 0]) {
      wheel.sync(-0.24, night);
      expect(mesh.material.uniforms.night!.value).toBe(night);
      expect(wheel.group.children[0]).toBe(mesh);
      expect(mesh.material.uniforms.details!.value).toBe(map);
    }
    for (const release of releases) expect(release).not.toHaveBeenCalled();
    wheel.dispose();
    for (const release of releases) expect(release).toHaveBeenCalledOnce();
  });
});
