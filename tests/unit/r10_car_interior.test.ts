// Round 10 cars, High's near detail: an interior through the glass (seats with headrests, dashboard and cowl, steering
// wheel on its column, door cards, shelf) in the fittings' draw, side repeaters, the windscreen's shade band, road dust;
// Medium and Low keep the plain interior in the body.

import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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
import { LAMP_ID } from '../../src/render/vehicleGeometry';
import { lampOf } from '../../src/render/vehicleLamps';
import { carModel } from '../../src/render/vehicleModels';
import { cabinLayout, dustOf, riderSeat, setVehicleDetail, VehicleView } from '../../src/render/vehicleView';
import { Vehicle } from '../../src/sim/entities';
import { SKELETON } from '../../src/sim/pose';
import { VEHICLE_SPECS, type VehicleKind } from '../../src/sim/specs';

const COMMON: VehicleKind[] = ['sedan', 'taxi', 'police', 'compact', 'muscle', 'sports', 'pickup', 'van'];
/** The interior's triangles a kind (cabinInterior). */
const INTERIOR_TRIS = 300;

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (e) => e.kind === 'vehicle' });
});
afterAll(() => {
  setVehicleDetail(false);
  unloadAssets();
});

const mesh = (v: VehicleView, name: string): THREE.Mesh => v.group.getObjectByName(name) as THREE.Mesh;
const tris = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

/** A view of `kind` drawn in High's detail (`high`) or the others', synced once. */
function view(kind: VehicleKind, high: boolean, id = 7): { v: VehicleView; car: Vehicle } {
  setVehicleDetail(high);
  const v = new VehicleView(kind);
  const car = new Vehicle(id, kind, 0, 0, 0, 0, 0x2e86c1);
  v.bind(car);
  v.sync(car, 1 / 60, 0, 0);
  v.group.updateMatrixWorld(true);
  return { v, car };
}

describe('High\'s near detail', () => {
  it('an interior of at most 600 triangles a car in its fittings on High; Medium and Low keep the plain one in the body', () => {
    const rows: string[] = [];
    for (const kind of COMMON) {
      const lo = view(kind, false).v;
      const hi = view(kind, true).v;
      const ext = mesh(hi, 'exterior').geometry;
      const start = ext.userData.linerStart as number | undefined;
      const lamp = ext.getAttribute('lamp');
      let repeaters = 0;
      for (let i = 0; i < lamp.count; i += 3) if (lamp.getX(i) >= 6) repeaters++;
      const interior = start === undefined ? 0 : (ext.getAttribute('position').count - start) / 3;
      const added = tris(ext) - tris(mesh(lo, 'exterior').geometry);
      rows.push(`${kind}: interior ${interior} tris, repeaters ${repeaters}, fittings +${added}, body ${tris(mesh(lo, 'body').geometry)} -> ${tris(mesh(hi, 'body').geometry)}`);
      if (cabinLayout(kind)) {
        // INTERIOR_TRIS a kind (the brief allows 600 with the repeaters).
        expect(interior, kind).toBe(INTERIOR_TRIS);
        expect(interior + repeaters, kind).toBeLessThanOrEqual(600);
        // Its lowest point inside the body, over its floor pan.
        const p = ext.getAttribute('position');
        let low = Infinity;
        for (let i = start!; i < p.count; i++) low = Math.min(low, p.getY(i));
        const bottom = new THREE.Box3().setFromBufferAttribute(mesh(hi, 'body').geometry.getAttribute('position') as THREE.BufferAttribute).min.y;
        expect(low, `${kind} interior's bottom ${low.toFixed(3)} over the body's ${bottom.toFixed(3)}`).toBeGreaterThan(bottom + 0.05);
        // The plain interior leaves the body on High.
        expect(tris(mesh(hi, 'body').geometry), kind).toBeLessThan(tris(mesh(lo, 'body').geometry));
      } else expect(interior, kind).toBe(0);
      expect(repeaters, `${kind} repeaters`).toBeGreaterThan(0);
      expect(added, kind).toBe(interior + repeaters);
      // Every new normal unit length.
      const n = ext.getAttribute('normal');
      for (let i = 0; i < n.count; i++) expect(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1), kind).toBeLessThan(1e-3);
    }
    console.log(rows.join('\n'));
  });

  it('High\'s side repeaters flash with their side\'s signal, and only then', () => {
    const { v, car } = view('sedan', true);
    car.driver = { isPlayer: true } as never;
    car.forwardSpeed = 4;
    car.steer = 0.8;
    const fit = (): THREE.Material => mesh(v, 'exterior').material as THREE.Material;
    let right = 0;
    let left = 0;
    let head = 0;
    let t = 0;
    for (let k = 0; k < 200; k++) {
      v.sync(car, 1 / 60, (t += 1 / 60), 0);
      if (lampOf(fit(), LAMP_ID.sideRight)[2] > 0) right++;
      if (lampOf(fit(), LAMP_ID.sideLeft)[2] > 0) left++;
      if (lampOf(fit(), LAMP_ID.headRight)[2] > 0) head++;
    }
    expect(head).toBeGreaterThan(60);
    expect(right).toBe(head);
    expect(left).toBe(0);
  });

  it('the interior stays inside the body, under the glass, and clear of every seated rider\'s head', () => {
    for (const kind of COMMON) {
      const c = cabinLayout(kind);
      if (!c) continue;
      const s = VEHICLE_SPECS[kind];
      const hi = view(kind, true).v;
      const ext = mesh(hi, 'exterior').geometry;
      const start = ext.userData.linerStart as number;
      const p = ext.getAttribute('position');
      const heads: THREE.Vector3[] = [];
      for (const rear of c.rearZ === null ? [false] : [false, true]) {
        for (const height of [0.94, 1.02, 1.1]) {
          for (const hat of [false, true]) {
            const seat = riderSeat(c, rear, height, hat, { y: 0, z: 0, recline: 0 });
            const neckY = seat.y + SKELETON.neckY * height * Math.cos(seat.recline);
            const neckZ = seat.z - SKELETON.neckY * height * Math.sin(seat.recline);
            for (const x of [s.width / 2 * 0.45, -s.width / 2 * 0.45]) heads.push(new THREE.Vector3(x, neckY + 0.15 * height, neckZ));
          }
        }
      }
      const v = new THREE.Vector3();
      for (let i = start; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        expect(Math.abs(v.x), `${kind} interior inside the width`).toBeLessThan(s.width / 2);
        expect(v.y, `${kind} interior under the roof`).toBeLessThan(c.roof.y);
        for (const h of heads) expect(v.distanceTo(h), `${kind} interior clear of a head`).toBeGreaterThan(0.09);
      }
    }
  });

  it('High\'s glass darkens a band along the windscreen\'s top and the far version keeps the plain glass', () => {
    for (const kind of COMMON) {
      if (!cabinLayout(kind)) continue;
      const hi = view(kind, true).v;
      const glass = mesh(hi, 'glass');
      expect((glass.material as THREE.Material).name, kind).toBe('vehicle-glass-high');
      const top = glass.geometry.getAttribute('glassTop');
      const p = glass.geometry.getAttribute('position');
      // The band's top is the screen's: the glass's highest point over the middle of the car's front half.
      let screenTop = -Infinity;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.3 && p.getZ(i) > 0) screenTop = Math.max(screenTop, p.getY(i));
      const tops = new Set<number>();
      for (let i = 0; i < top.count; i++) if (top.getX(i) < 100) tops.add(top.getX(i));
      expect(tops.size, kind).toBe(1);
      const y = [...tops][0]!;
      expect(Math.abs(y - screenTop), `${kind} band top ${y.toFixed(3)} against the screen's ${screenTop.toFixed(3)}`).toBeLessThan(0.03);
      // And every forward-facing triangle of the front glass within the band carries it.
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      let missing = 0;
      for (let t = 0; t + 2 < p.count; t += 3) {
        a.fromBufferAttribute(p, t);
        b.fromBufferAttribute(p, t + 1);
        c.fromBufferAttribute(p, t + 2);
        const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
        const cy = (a.y + b.y + c.y) / 3;
        if (n.z > 0.2 && Math.abs(n.x) < 0.4 && (a.z + b.z + c.z) / 3 > 0.1 && cy > y - 0.15 && top.getX(t) > 100) missing++;
      }
      expect(missing, `${kind} band triangles left out`).toBe(0);
      const lo = view(kind, false).v;
      expect((mesh(lo, 'glass').material as THREE.Material).name, kind).toBe('vehicle-glass');
    }
  });

  it('a view follows the tier: High to Medium and back, its dents kept', () => {
    const { v, car } = view('sedan', true);
    car.dents.push({ lx: 0, ly: 0.5, lz: car.spec.length / 2, nx: 0, nz: -1, depth: 0.15 });
    car.dentVersion++;
    v.sync(car, 1 / 60, 0, 0);
    const moved = (): boolean => mesh(v, 'body').geometry !== (v as unknown as { kindAssets: { body: THREE.BufferGeometry } }).kindAssets.body;
    expect(moved()).toBe(true);
    const hiExt = mesh(v, 'exterior').geometry.getAttribute('position').count;
    setVehicleDetail(false);
    v.sync(car, 1 / 60, 0, 0);
    expect(moved()).toBe(true);
    expect(mesh(v, 'exterior').geometry.getAttribute('position').count).toBeLessThan(hiExt);
    setVehicleDetail(true);
    v.sync(car, 1 / 60, 0, 0);
    expect(mesh(v, 'exterior').geometry.getAttribute('position').count).toBe(hiExt);
  });

  it('road dust on some cars on High, from a hash of the id; none on Medium and Low', () => {
    const levels = new Map<number, number>();
    for (let id = 1; id <= 600; id++) levels.set(dustOf(id), (levels.get(dustOf(id)) ?? 0) + 1);
    expect(levels.get(0)!).toBeGreaterThan(250);
    expect([...levels.keys()].filter((k) => k > 0).length).toBe(2);
    let dusty = 0;
    for (let id = 1; id <= 40; id++) {
      const hi = view('sedan', true, id).v;
      if (((mesh(hi, 'body').material as THREE.Material).userData.dust as number) > 0) dusty++;
      const lo = view('sedan', false, id).v;
      expect((mesh(lo, 'body').material as THREE.Material).userData.dust).toBeUndefined();
    }
    expect(dusty).toBeGreaterThan(5);
    expect(dusty).toBeLessThan(35);
  });

  it('the models keep their own shapes on High: the same paint, the same glass', () => {
    for (const kind of ['sedan', 'compact', 'sports'] as const) {
      const hi = view(kind, true).v;
      expect(mesh(hi, 'glass').geometry.getAttribute('position'), kind).toBe(carModel(kind)!.glass.getAttribute('position'));
    }
  });
});
