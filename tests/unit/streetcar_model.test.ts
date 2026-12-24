import * as THREE from 'three';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const ctx2d = (): unknown => {
    const store: Record<string | symbol, unknown> = {
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      measureText: () => ({ width: 100 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    return new Proxy(store, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => ((o[k] = v), true) });
  };
  const canvas = (): Record<string, unknown> => ({ width: 300, height: 150, clientWidth: 1280, clientHeight: 720, style: {}, getContext: (kind: string) => (kind === '2d' ? ctx2d() : null), addEventListener: () => {}, removeEventListener: () => {} });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { STREETCAR_SEATS } from '../../src/render/streetcarSeats';
import { carModel } from '../../src/render/vehicleModels';
import { cabinLayout, VehicleView } from '../../src/render/vehicleView';
import { STREETCAR_DOORS, STREETCAR_KINDS, VEHICLE_SPECS } from '../../src/sim/specs';

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (e) => e.kind === 'vehicle' });
});
afterAll(() => unloadAssets());

const boxOf = (o: THREE.Object3D): THREE.Box3 => new THREE.Box3().setFromBufferAttribute((o as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute);

it('every section fills its spec, under a pantograph that reaches the wire, for few triangles', () => {
  for (const kind of STREETCAR_KINDS) {
    const s = VEHICLE_SPECS[kind];
    const m = carModel(kind)!;
    const v = new VehicleView(kind);
    const body = boxOf(v.group.getObjectByName('body')!);
    expect(body.max.z - body.min.z, kind).toBeCloseTo(s.length, 1);
    expect(body.max.x - body.min.x, kind).toBeCloseTo(s.width, 1);
    const top = boxOf(v.group.getObjectByName('exterior')!).max.y;
    if (kind === 'streetcarmid') {
      expect(top, 'the pan at the wire (5.6 m)').toBeGreaterThan(5.55);
      expect(top, 'the pan at the wire (5.6 m)').toBeLessThan(5.65);
    } else expect(top - s.height, kind).toBeLessThan(0.2);
    // (Cut for dents.)
    const n = [m.paint, m.trim, m.glass, m.lens, m.interior].reduce((sum, g) => sum + g.getAttribute('position').count / 3, 0);
    expect(n, `${kind} near`).toBeLessThan(26000);
  }
});

it('a driver has a seat in the middle of the cab, behind the screen, and nobody sits in a doorway', () => {
  const c = cabinLayout('streetcar')!;
  expect(c).not.toBeNull();
  expect(c.seatX).toBe(0);
  expect(c.frontZ).toBeGreaterThan(2);
  expect(c.frontZ).toBeLessThan(2.8);
  for (const kind of STREETCAR_KINDS) {
    for (const seat of STREETCAR_SEATS[kind]!) expect(Math.abs(seat.z - STREETCAR_DOORS[kind]!), kind).toBeGreaterThan(0.9);
  }
});
