// Vehicle model checks (P22): windshields on the box-shaped vehicles, the pickup's open bed, wheels inside the body
// outline and a bounded draw-call budget for detailed exterior fittings. The render modules run headless: a tiny canvas/document stub (copied from
// fix_render.test.ts) feeds the procedural textures.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PART_LAYER, SHADOW_LAYER } from '../../src/render/vehicleBatches';
import { VehicleView } from '../../src/render/vehicleView';
import { Vehicle } from '../../src/sim/entities';
import { VEHICLE_SPECS, type VehicleKind } from '../../src/sim/specs';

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
    // Every other 2D call is a no-op; property writes are kept.
    return new Proxy(store, {
      get: (o, k) => (k in o ? o[k] : () => {}),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
  };
  const canvas = (): Record<string, unknown> => ({
    width: 300,
    height: 150,
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    getContext: (kind: string) => (kind === '2d' ? ctx2d() : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

// The kinds VehicleView draws: bikes and boats have views of their own (w1_vehicle_views.test.ts).
const KINDS = (Object.keys(VEHICLE_SPECS) as VehicleKind[]).filter((k) => VEHICLE_SPECS[k].class === 'car');

/** What the main camera draws of an object itself: tyres, rims, lamps and roof gear go through the part batches. */
const CAMERA = new THREE.Layers();
const drawnByCamera = (o: THREE.Object3D): boolean => o instanceof THREE.Mesh && o.layers.test(CAMERA);

function view(kind: VehicleKind): VehicleView {
  const v = new VehicleView(kind);
  v.group.updateMatrixWorld(true);
  return v;
}

/** Name of the first 'glass' or 'body' mesh a ray hits (lamps, wheels and roof gear are looked through). */
function firstHit(v: VehicleView, origin: THREE.Vector3, dir: THREE.Vector3): { name: string; point: THREE.Vector3 } | null {
  const rc = new THREE.Raycaster(origin, dir.clone().normalize(), 0, 100);
  for (const h of rc.intersectObject(v.group, true)) {
    if (h.object.name === 'glass' || h.object.name === 'body') return { name: h.object.name, point: h.point };
  }
  return null;
}

/** Of the rays at 0.6, 0.7, 0.8 and 0.9 x height (x across), those whose first hit is glass. */
function glassHits(v: VehicleView, fromFront: boolean, x = 0): number[] {
  const s = VEHICLE_SPECS[v.kind];
  const out: number[] = [];
  for (const k of [0.6, 0.7, 0.8, 0.9]) {
    const z = (fromFront ? 1 : -1) * (s.length / 2 + 6);
    const hit = firstHit(v, new THREE.Vector3(x, k * s.height, z), new THREE.Vector3(0, 0, fromFront ? -1 : 1));
    if (hit?.name === 'glass') out.push(k);
  }
  return out;
}

describe('vehicle models', () => {
  it('distant traffic on software GPUs preserves vehicle dimensions in one draw and restores the articulated model', () => {
    // The coarse far version (software GPUs); w1_render_perf.test.ts covers the far version of the other tiers.
    for (const kind of KINDS) {
      const v = view(kind);
      const count = () => {
        let meshes = 0;
        let triangles = 0;
        v.group.traverseVisible((o) => {
          if (o instanceof THREE.Mesh && drawnByCamera(o)) {
            meshes++;
            triangles += (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3;
          }
        });
        return { meshes, triangles };
      };
      const full = count();
      v.setDistant(true, true);
      const far = count();
      expect(far.meshes, kind).toBe(1);
      expect(far.triangles, kind).toBeLessThan(full.triangles * 0.6);
      const mesh = v.group.getObjectByName('distant-vehicle') as THREE.Mesh;
      mesh.geometry.computeBoundingBox();
      const size = mesh.geometry.boundingBox!.getSize(new THREE.Vector3());
      expect(size.x, kind).toBeGreaterThanOrEqual(VEHICLE_SPECS[kind].width - 1e-5);
      expect(size.z, kind).toBeGreaterThanOrEqual(VEHICLE_SPECS[kind].length - 1e-5);
      expect(size.x, kind).toBeLessThan(VEHICLE_SPECS[kind].width + 0.3);
      expect(size.z, kind).toBeLessThan(VEHICLE_SPECS[kind].length + 0.3);
      v.setDistant(false);
      expect(count(), kind).toEqual(full);
    }
  });

  it('every vehicle shows its windshield to a ray from 6 m in front, box-shaped ones included', () => {
    for (const kind of KINDS) {
      const hits = glassHits(view(kind), true);
      // Low hoods hide the 0.6 ray on some cars; the windshield must show over most of the band and at 0.8.
      expect(hits.length, `${kind} front: ${hits.join(',')}`).toBeGreaterThanOrEqual(3);
      expect(hits, kind).toContain(0.8);
    }
  });

  it('the van and the bus have rear windows', () => {
    // The van's two rear door windows sit either side of the centre pillar.
    for (const [kind, x] of [['van', 0.35], ['van', -0.35], ['bus', 0]] as const) {
      const hits = glassHits(view(kind), false, x);
      expect(hits.length, `${kind} rear: ${hits.join(',')}`).toBeGreaterThanOrEqual(2);
      expect(hits, kind).toContain(0.7);
    }
  });

  it('the pickup has an open bed: a ray down at 30% of the length from the tail hits below 0.45 x height', () => {
    const v = view('pickup');
    const s = VEHICLE_SPECS.pickup;
    for (const x of [-0.4, 0, 0.4]) {
      const hit = firstHit(v, new THREE.Vector3(x, s.height + 2, -s.length / 2 + 0.3 * s.length), new THREE.Vector3(0, -1, 0));
      expect(hit?.name).toBe('body');
      expect(hit!.point.y).toBeLessThan(0.45 * s.height);
      expect(hit!.point.y).toBeGreaterThan(0.35 * s.height);
    }
    // The bed has walls: a ray across the bed from the side hits the body before reaching the middle.
    const wall = firstHit(v, new THREE.Vector3(5, 0.52 * s.height, -s.length / 2 + 0.3 * s.length), new THREE.Vector3(-1, 0, 0));
    expect(wall?.name).toBe('body');
    expect(wall!.point.x).toBeGreaterThan(s.width / 2 - 0.1);
  });

  it('wheels stay inside the body outline, and the arches show them from the side', () => {
    for (const kind of KINDS) {
      const v = view(kind);
      const s = VEHICLE_SPECS[kind];
      let wheels = 0;
      v.group.traverse((o) => {
        if (o.name !== 'tire' && o.name !== 'rim') return;
        wheels++;
        const box = new THREE.Box3().setFromObject(o);
        expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x)), `${kind} ${o.name}`).toBeLessThanOrEqual(s.width / 2 + 1e-6);
      });
      expect(wheels).toBe(8);
      // A ray from the side at the wheel centre's height reaches a tyre or rim before any body.
      v.group.traverse((o) => {
        if (o.name !== 'tire') return;
        const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
        const side = Math.sign(c.x);
        const rc = new THREE.Raycaster(new THREE.Vector3(side * 6, c.y + 0.05, c.z), new THREE.Vector3(-side, 0, 0), 0, 20);
        // Wheels are drawn by the part batches; their meshes sit on the parts layer.
        rc.layers.enable(PART_LAYER);
        const first = rc.intersectObject(v.group, true)[0];
        expect(first?.object.name, `${kind} wheel at z ${c.z.toFixed(2)}`).toMatch(/tire|rim/);
      });
    }
  });

  it('tracks the four real wheel hubs through a puncture, steering and a repair', () => {
    const car = new Vehicle(1, 'sedan', 12, 0, 30, 0, 0xb03a2e);
    const v = view('sedan');
    v.bind(car);
    const hub = new THREE.Vector3(), inward = new THREE.Vector3();
    v.sync(car, 1 / 60, 0, 0);
    for (let i = 0; i < 4; i++) {
      expect(v.wheelHub(i, hub, inward)).toBe(true);
      expect((hub.x - car.pos.x) * (i % 2 ? -1 : 1)).toBeGreaterThan(car.halfW - 0.12);
      expect((hub.z - car.pos.z) * (i < 2 ? 1 : -1)).toBeGreaterThan(car.halfL * 0.4);
      expect(inward.x).toBeCloseTo(i % 2 ? 1 : -1);
    }
    v.wheelHub(0, hub, inward);
    const inflated = hub.y;
    car.flat[0] = true;
    car.steer = 0.8;
    v.sync(car, 1 / 60, 0.1, 0);
    v.wheelHub(0, hub, inward);
    expect(Math.abs(inward.z)).toBeGreaterThan(0.1);
    expect(hub.y).toBeCloseTo(inflated * 0.62, 3);
    car.repair();
    v.sync(car, 1 / 60, 0.2, 0);
    v.wheelHub(0, hub, inward);
    expect(hub.y).toBeCloseTo(inflated, 3);
    v.release();
  });

  it('crumples exterior fittings per car, chars them with a wreck, and restores pooled geometry and finishes', () => {
    const car = new Vehicle(1, 'sedan', 0, 0, 0, 0, 0xb03a2e);
    const fresh = new Vehicle(2, 'sedan', 5, 0, 0, 0, 0x1f618d);
    // Both cars have the unbound pool's petrol trim for this vertex-by-vertex comparison.
    car.isElectric = fresh.isElectric = false;
    const v = view('sedan');
    const other = view('sedan');
    const fittings = v.group.getObjectByName('exterior') as THREE.Mesh;
    const shared = fittings.geometry;
    const finish = fittings.material;
    expect((other.group.getObjectByName('exterior') as THREE.Mesh).geometry).toBe(shared);
    v.bind(car);
    v.sync(car, 1 / 60, 0, 0);
    // The front grille and registration plate move inward after a front-end crash.
    car.dents.push({ lx: 0, ly: car.spec.height * 0.45, lz: car.halfL + 0.09, nx: 0, nz: -1, depth: 0.3 });
    car.dentVersion++;
    v.sync(car, 1 / 60, 0, 0);
    const bent = fittings.geometry;
    expect(bent).not.toBe(shared);
    const before = shared.getAttribute('position');
    const after = bent.getAttribute('position');
    let moved = 0;
    for (let i = 0; i < before.count; i++) {
      if (before.getZ(i) > car.halfL && Math.abs(before.getX(i)) < 0.2 && Math.abs(before.getY(i) - car.spec.height * 0.45) < 0.15) {
        expect(before.getZ(i) - after.getZ(i)).toBeGreaterThan(0.1);
        moved++;
      }
      if (before.getZ(i) < 0) expect(after.getZ(i)).toBe(before.getZ(i));
    }
    expect(moved).toBeGreaterThan(20);
    expect((other.group.getObjectByName('exterior') as THREE.Mesh).geometry).toBe(shared);
    car.destroyed = true;
    v.sync(car, 1 / 60, 0, 0);
    expect(fittings.material).toBe((v.group.getObjectByName('body') as THREE.Mesh).material);
    expect(fittings.material).not.toBe(finish);
    const disposal = vi.spyOn(bent, 'dispose');
    v.bind(fresh);
    v.sync(fresh, 1 / 60, 0, 0);
    expect(disposal).toHaveBeenCalledOnce();
    expect(fittings.geometry).toBe(shared);
    expect(fittings.material).toBe(finish);
  });

  it('a detailed vehicle draws body, glass and fittings itself, casts one shadow, and batches its small parts', () => {
    // Revised for the track-D draw-call cut: the 16-20 meshes per car (P22) are now 3 drawn by the camera (4 with the
    // police stripe), one shadow-only caster, and the tyres, rims, lamps and roof gear drawn instanced across cars.
    const count = (kind: VehicleKind): { camera: number; parts: number; casters: number } => {
      let camera = 0;
      let parts = 0;
      let casters = 0;
      view(kind).group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        if (drawnByCamera(o)) camera++;
        if (o.layers.isEnabled(PART_LAYER)) parts++;
        if (o.castShadow && (drawnByCamera(o) || o.layers.isEnabled(SHADOW_LAYER))) casters++;
      });
      return { camera, parts, casters };
    };
    expect(count('sedan')).toEqual({ camera: 3, parts: 13, casters: 1 });
    // (The cruiser's parts include the gold star it wears as the sheriff's, and, revised in round 9, its light bar's
    // divider and two end caps.)
    // Revised (round 10): a view keeps main's light bar and the detailed one High draws near (one shown at a time:
    // eight more parts), the heavy vehicles the inner tyres of their twinned rear wheels (two), and the bus its three
    // destination signs and two saloon lights.
    expect(count('police')).toEqual({ camera: 4, parts: 28, casters: 1 });
    expect(count('taxi')).toEqual({ camera: 3, parts: 14, casters: 1 });
    expect(count('swat')).toEqual({ camera: 3, parts: 29, casters: 1 });
    expect(count('bus')).toEqual({ camera: 3, parts: 20, casters: 1 });
    for (const kind of ['compact', 'sports', 'muscle', 'pickup', 'van'] as const) expect(count(kind), kind).toEqual({ camera: 3, parts: 13, casters: 1 });
    // Named for tests and tools.
    const names = new Set<string>();
    view('sedan').group.traverse((o) => {
      if (o instanceof THREE.Mesh) names.add(o.name);
    });
    expect([...names].sort()).toEqual(['body', 'exterior', 'glass', 'lamp', 'rim', 'shadow', 'tire']);
  });
});
