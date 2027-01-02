import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { trimOf } from '../../src/render/carTrim';
import { VehiclePartBatches } from '../../src/render/vehicleBatches';
import { TYRE_CAP } from '../../src/render/vehicleDetails';
import { VehicleView } from '../../src/render/vehicleView';
import { Vehicle } from '../../src/sim/entities';

await vi.hoisted(async () => {
  (await import('../support/canvasStub')).installCanvasStubs();
});

const kinds = ['sedan', 'taxi', 'compact', 'sports', 'pickup', 'van'] as const;
const count = (g: THREE.BufferGeometry) => g.getAttribute('position').count;
const part = (view: VehicleView, name: string) => view.group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

describe('electric exteriors without models', () => {
  it('keeps the procedural fallback compact and removes only the open exhaust tubes', () => {
    for (const kind of kinds) {
      const v = new Vehicle(5, kind, 0, 0, 0, 0, 0x29343b);
      const view = new VehicleView(kind);
      const trim = part(view, 'exterior'), rim = part(view, 'rim');
      const petrol = count(trim.geometry), wheel = count(rim.geometry);
      v.isElectric = true;
      view.bind(v);
      view.sync(v, 1 / 60, 0, 0);
      const pipes = kind === 'van' ? 0 : kind === 'sports' ? 2 : 1;
      expect(petrol - count(trim.geometry), kind).toBe(pipes * 12 * 6);
      expect(count(rim.geometry), kind).toBeLessThanOrEqual(wheel);
      const lip = rim.geometry.boundingBox!.max.x;
      expect(lip).toBeGreaterThan(TYRE_CAP);
      expect(lip).toBeLessThanOrEqual(0.13);
      view.release();
    }
  });
});

describe('authored electric exteriors', () => {
  beforeAll(async () => { await loadAssetsFromDisk({ filter: e => e.kind === 'vehicle' }); });
  afterAll(() => unloadAssets());

  it('batches all electric rims together at both wheel distances', () => {
    const cars = [1, 2, 3].map(id => new Vehicle(id, 'sedan', id * 5, 0, 0, 0, 0x557788));
    // (On the kind's first wheels, which its electric version's discs replace.)
    const look = Array.from({ length: 50 }, (_, i) => i).find(i => trimOf('sedan', i).wheel === 0)!;
    for (const v of cars) v.look = look;
    const views = cars.map(v => new VehicleView(v.kind));
    const batches = new VehiclePartBatches();
    for (const far of [false, true]) {
      const groups = (electric: number) => {
        batches.begin(new THREE.Vector3(0, 1, far ? -120 : -2));
        views.forEach((view, i) => {
          const v = cars[i]!;
          v.isElectric = i < electric;
          view.setDistant(far);
          view.sync(v, 1 / 60, 0, 0);
          view.drawParts(batches);
        });
        batches.end();
        return (batches.group.children as THREE.InstancedMesh[]).filter(m => m.count > 0).length;
      };
      const petrol = groups(0);
      expect(groups(1)).toBe(petrol + 1);
      expect(groups(2)).toBe(petrol + 1);
      expect(groups(3)).toBe(petrol);
    }
    views.forEach(view => view.release());
    batches.dispose();
  });

  it('shares the authored body, preserves the lining, and switches rims and plates with the drivetrain', () => {
    for (const kind of kinds) {
      const v = new Vehicle(5, kind, 0, 0, 0, 0, 0x29343b);
      const view = new VehicleView(kind);
      const trim = part(view, 'exterior'), rim = part(view, 'rim');
      const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '', fragmentShader: '' };
      trim.material.onBeforeCompile(shader as never, undefined as never);
      const plate = shader.uniforms.electricPlate!;
      for (const close of [false, true]) {
        v.isElectric = false;
        view.bind(v);
        view.setClose(close);
        view.sync(v, 1 / 60, 0, 0);
        expect(plate.value).toBe(false);
        const body = part(view, 'body').geometry, glass = part(view, 'glass').geometry;
        const petrol = trim.geometry, wheel = rim.geometry, material = rim.material;
        v.isElectric = true;
        // The renderer can change detail before the next vehicle sync.
        view.setClose(!close);
        view.setClose(close);
        view.sync(v, 1 / 60, 0, 0);
        const ev = trim.geometry;
        // Two 14-sided, four-segment tubes plus the two dark discs.
        // Any more triangles would cut into the bumper or undertray.
        const removed = kind === 'pickup' || kind === 'van' ? 0 : 2 * (14 * 4 * 6 + (close ? 12 : 10) * 3);
        expect(count(petrol) - count(ev), kind).toBe(removed);
        expect(count(ev) - ev.userData.linerStart).toBe(count(petrol) - petrol.userData.linerStart);
        expect(part(view, 'body').geometry).toBe(body);
        expect(part(view, 'glass').geometry).toBe(glass);
        expect(plate.value).toBe(true);
        expect(rim.material).toBe(material);
        expect(rim.geometry).not.toBe(wheel);
        expect(count(rim.geometry)).toBeLessThanOrEqual(count(wheel));
        view.setDistant(true);
        view.setDistant(false);
        expect(trim.geometry).toBe(ev);
        view.release();
      }
    }
  });

  it('swings an EV door with its dents and restores the petrol parts when the view is reused', () => {
    const v = new Vehicle(5, 'sedan', 0, 0, 0, 0, 0x29343b);
    const view = new VehicleView(v.kind);
    const trim = part(view, 'exterior'), rim = part(view, 'rim');
    const petrol = trim.geometry, wheel = rim.geometry;
    v.isElectric = true;
    view.bind(v);
    view.sync(v, 1 / 60, 0, 0);
    const ev = trim.geometry;
    v.dents.push({ lx: v.halfW, ly: 0.6, lz: 0.4, nx: -1, nz: 0, depth: 0.22 });
    v.dentVersion++;
    view.sync(v, 1 / 60, 0, 0);
    const bent = trim.geometry;
    expect(bent).not.toBe(ev);
    expect(count(bent)).toBe(count(ev));
    view.setDoors([{ k: 0, side: 1, angle: 0.7 }]);
    expect(view.group.getObjectByName('door')).toBeDefined();
    view.setDoors([]);
    expect(trim.geometry).toBe(bent);
    view.release();
    const next = new Vehicle(6, 'sedan', 0, 0, 0, 0, 0x223355);
    next.isElectric = false;
    view.bind(next);
    view.sync(next, 1 / 60, 0, 0);
    expect(trim.geometry).toBe(petrol);
    expect(rim.geometry).toBe(wheel);
    view.release();
  });
});
