import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { driverSeats } from '../../src/render/driverSeats';
import { STEEL, Trim } from '../../src/render/driverTrim';
import { carModel } from '../../src/render/vehicleModels';
import { cabinCeiling, cabinLayout, riderSeat } from '../../src/render/vehicleView';

await vi.hoisted(async () => {
  (await import('../support/canvasStub')).installCanvasStubs();
});

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: e => e.kind === 'vehicle' });
});
afterAll(() => unloadAssets());

const cars = ['compact', 'sedan', 'taxi', 'sports', 'muscle', 'police', 'pickup'] as const;

describe('Driver cabin upholstery', () => {
  it.each(cars)('%s supports the occupants and stays below the roof and glass', kind => {
    const trim = new Trim();
    const a = cabinLayout(kind)!;
    const car = carModel(kind)!;
    driverSeats(trim, kind, a, car.cabinHalf, car.beltY, 0x332211);
    const geo = trim.build();
    const p = geo.getAttribute('position'), n = geo.getAttribute('normal');
    const point = new THREE.Vector3();
    let clearance = Infinity, shortest = Infinity;
    for (let i = 0; i < p.count; i++) {
      shortest = Math.min(shortest, point.fromBufferAttribute(n, i).lengthSq());
      point.fromBufferAttribute(p, i);
      clearance = Math.min(clearance, cabinCeiling(a, point.z) - point.y);
    }
    expect(clearance).toBeGreaterThan(0.015);
    expect(shortest).toBeGreaterThan(0.99);
    expect(geo.index!.count / 3).toBeLessThan(14_000);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    const ray = new THREE.Raycaster();
    for (const rear of a.rearZ === null ? [false] : [false, true]) {
      const hip = riderSeat(a, rear, 1, false, { y: 0, z: 0, recline: 0 }, 'man');
      const cs = Math.cos(hip.recline), sn = Math.sin(hip.recline);
      for (const side of [-1, 1]) {
        const x = side * a.seatX;
        ray.set(point.set(x, hip.y, hip.z), new THREE.Vector3(0, -1, 0));
        const cushion = ray.intersectObject(mesh)[0]!.distance;
        expect(cushion).toBeGreaterThan(0.02);
        expect(cushion).toBeLessThan(0.1);
        // The near camera is just in front of the driver's own upper back.
        if (side === 1 && !rear) continue;
        for (const height of [0.19, 0.35, 0.56]) {
          ray.set(point.set(x, hip.y + height * cs, hip.z - height * sn), new THREE.Vector3(0, -sn, -cs));
          const gap = ray.intersectObject(mesh)[0]!.distance;
          expect(gap).toBeGreaterThan(0.1);
          expect(gap).toBeLessThan(0.16);
        }
        // Look through the gap under the headrest to each steel support.
        for (const post of [-0.064, 0.064]) {
          ray.set(point.set(x + post, hip.y + 0.666 * cs, hip.z), new THREE.Vector3(0, 0, -1));
          const hit = ray.intersectObject(mesh)[0]!;
          expect(geo.getAttribute('finish').getX(hit.face!.a)).toBe(STEEL);
        }
      }
    }
    mesh.material.dispose();
    geo.dispose();
  });
});
