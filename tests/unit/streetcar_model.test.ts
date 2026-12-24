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
import { cabinLayout, shadowBody, VehicleView } from '../../src/render/vehicleView';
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

it('its panes face out, near, far and on the doors: they are drawn from that side alone', () => {
  const [a, b, c, n, m] = Array.from({ length: 5 }, () => new THREE.Vector3());
  for (const kind of STREETCAR_KINDS) {
    const v = new VehicleView(kind);
    const mesh = v.group.getObjectByName('glass') as THREE.Mesh;
    expect((mesh.material as THREE.Material).side, kind).toBe(THREE.FrontSide);
    const p = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const index = mesh.geometry.index;
    const corner = (i: number): number => (index ? index.getX(i) : i);
    let [out, all] = [0, 0];
    for (let i = 0; i < (index?.count ?? p.count); i += 3) {
      a.fromBufferAttribute(p, corner(i));
      b.fromBufferAttribute(p, corner(i + 1));
      c.fromBufferAttribute(p, corner(i + 2));
      m.copy(a).add(b).add(c).divideScalar(3);
      n.crossVectors(b.sub(a), c.sub(a));
      // (The long sides: their panes stand out at 1.2 m.)
      if (Math.abs(m.x) < 1.1) continue;
      all += n.length();
      if (n.x * m.x > 0) out += n.length();
    }
    expect(all, kind).toBeGreaterThan(3);
    expect(out / all, kind).toBeGreaterThan(0.99);
  }
});

it('casts its shadow in its far shape: the same outline for a thirtieth of the triangles', () => {
  for (const kind of STREETCAR_KINDS) {
    const near = boxOf(new VehicleView(kind).group.getObjectByName('body')!);
    const shadow = shadowBody(kind, false);
    const box = new THREE.Box3().setFromBufferAttribute(shadow.getAttribute('position') as THREE.BufferAttribute);
    expect(shadow.index!.count / 3, kind).toBeLessThan(2000);
    expect(box.max.z - box.min.z, kind).toBeCloseTo(near.max.z - near.min.z, 1);
    expect(Math.abs(box.max.x - near.max.x), kind).toBeLessThan(0.25);
  }
});
