// The authored motorbikes (render/bikeBodies.ts, built by scripts/assets/bikes): they stand where the simulation, the
// riders and the procedural models they replace say (wheels, seats, grips, pegs), clear of the riders' legs and of their
// own steering, and BikeView draws them near, close and far with their lamps, plate and wreck.

import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { assets } from '../../src/render/assets';
import { loadAssetsFromDisk } from '../../src/render/assets/testing';
import { bikeBody, type BikeBody, type BikeLevel } from '../../src/render/bikeBodies';
import { bikeModel, headFrame } from '../../src/render/bikeModels';
import { BikeView, bikeKinds } from '../../src/render/bikeView';
import { makeTwoBone, solveTwoBone } from '../../src/render/gait';
import { LAMP_ID } from '../../src/render/vehicleGeometry';
import { lampOf } from '../../src/render/vehicleLamps';
import { PART_LAYER, SHADOW_LAYER, VehiclePartBatches } from '../../src/render/vehicleBatches';
import { BRAKE_LENS } from '../../src/render/vehicleView';
import type { Vehicle } from '../../src/sim/entities';
import { VEHICLE_SPECS, type VehicleKind } from '../../src/sim/specs';
import { steerLimit } from '../../src/sim/vehiclePhysics';
import { makeSim, world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const log = (s: string) => console.log(`[bike-bodies] ${s}`);
const KINDS = bikeKinds();
const body = (kind: VehicleKind): BikeBody => bikeBody(kind)!;
const count = (g: THREE.BufferGeometry | null): number => (g ? g.getIndex()!.count / 3 : 0);
const total = (l: BikeLevel): number => count(l.paint) + count(l.fittings) + count(l.glass) + count(l.steerPaint) + count(l.steer) + count(l.wheels[0]) + count(l.wheels[1]);

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (e) => e.kind === 'bike' });
});

/** The bike-frame triangles of a level's meshes, its bars turned by `turn`. */
function trianglesOf(geos: Array<[THREE.BufferGeometry | null, THREE.Matrix4]>): THREE.Triangle[] {
  const out: THREE.Triangle[] = [];
  for (const [g, m] of geos) {
    if (!g) continue;
    const p = g.getAttribute('position');
    const idx = g.getIndex()!;
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, idx.getX(i)).applyMatrix4(m);
    for (let i = 0; i < idx.count; i += 3) out.push(new THREE.Triangle(at(i), at(i + 1), at(i + 2)));
  }
  return out;
}

const HERE = new THREE.Matrix4();
function steerFrame(kind: VehicleKind, turn = 0): THREE.Matrix4 {
  const m = bikeModel(kind);
  return headFrame(m.headY, m.headZ, m.rake).multiply(new THREE.Matrix4().makeRotationY(turn));
}
const closest = new THREE.Vector3();
const gap = (tris: readonly THREE.Triangle[], p: THREE.Vector3): number => {
  let d = Infinity;
  for (const t of tris) {
    const e = t.closestPointToPoint(p, closest).distanceTo(p);
    // (Not a number from a triangle the file's 16-bit steps flattened to a line.)
    if (e < d) d = e;
  }
  return d;
};

describe.each(KINDS)('the authored %s', (kind) => {
  it('has three levels of detail in budget, sound normals, both lamps and its plate', () => {
    const b = body(kind);
    log(`${kind}: triangles ${total(b.fine)} / ${total(b.near)} / ${count(b.farPaint) + count(b.farFittings)}`);
    expect(total(b.fine)).toBeLessThan(85000);
    expect(total(b.near)).toBeLessThan(22500);
    expect(count(b.farPaint) + count(b.farFittings)).toBeLessThan(3000);
    const all = [b.fine, b.near].flatMap((l) => [l.paint, l.fittings, l.glass, l.steerPaint, l.steer, ...l.wheels]).concat(b.farPaint, b.farFittings);
    const v = [0, 1, 2].map(() => new THREE.Vector3());
    let bad = 0;
    for (const g of all) {
      if (!g) continue;
      const n = g.getAttribute('normal');
      const idx = g.getIndex()!;
      for (let i = 0; i < idx.count; i += 3) {
        v.forEach((q, k) => q.fromBufferAttribute(n, idx.getX(i + k)));
        // (Opposed corner normals cancel somewhere between them, where the shading is not a number.)
        if (v.some((q) => !(q.length() > 0.9)) || v[0]!.dot(v[1]!) < -0.99 || v[1]!.dot(v[2]!) < -0.99 || v[2]!.dot(v[0]!) < -0.99) bad++;
      }
    }
    expect(bad).toBe(0);
    for (const l of [b.fine, b.near]) {
      const ids = new Set<number>();
      for (const g of [l.fittings, l.steer]) {
        const a = g.getAttribute('lamp');
        for (let i = 0; i < a.count; i++) ids.add(a.getX(i));
      }
      for (const id of [LAMP_ID.headLeft, LAMP_ID.headRight, LAMP_ID.tailLeft, LAMP_ID.tailRight]) expect(ids.has(id), `lamp ${id}`).toBe(true);
    }
  });

  it('stands on the simulation\'s wheels, in its size', () => {
    const m = bikeModel(kind);
    const s = VEHICLE_SPECS[kind];
    for (const l of [body(kind).fine, body(kind).near]) {
      for (const w of l.wheels) {
        const p = w.getAttribute('position');
        let r = 0;
        for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getY(i), p.getZ(i)));
        expect(Math.abs(r - m.wheelR)).toBeLessThan(0.004);
      }
    }
    const box = body(kind).shadow.boundingBox!;
    expect(box.max.z - box.min.z).toBeGreaterThan(s.length * 0.85);
    expect(box.max.z - box.min.z).toBeLessThan(s.length + 0.2);
    expect(box.max.x - box.min.x).toBeLessThan(s.width + 0.1);
    expect(box.min.y).toBeGreaterThan(-0.02);
  });

  it('has its seats, grips and pegs where the riders sit, hold and stand', () => {
    const m = bikeModel(kind);
    for (const l of [body(kind).fine, body(kind).near]) {
      const still = trianglesOf([[l.fittings, HERE], [l.paint, HERE]]);
      const at = new THREE.Vector3();
      m.seats.forEach((seat, i) => {
        const ray = new THREE.Ray(new THREE.Vector3(0.04, m.seatTop[i]! + 0.12, seat.hip.z), new THREE.Vector3(0, -1, 0));
        let top = -Infinity;
        for (const t of still) if (ray.intersectTriangle(t.a, t.b, t.c, false, at)) top = Math.max(top, at.y);
        expect(Math.abs(top - m.seatTop[i]!), `${kind} seat ${i}: ${top}`).toBeLessThan(0.014);
      });
      const bars = trianglesOf([[l.steer, HERE]]);
      for (const g of m.grips) {
        const d = gap(bars, g);
        expect(d, `${kind} grip`).toBeGreaterThan(0.008);
        expect(d).toBeLessThan(0.024);
      }
      for (const p of m.pegs) expect(gap(still, p), `${kind} peg`).toBeLessThan(0.02);
    }
  });

  it('leaves the riders\' shins and soles clear, over their builds and heights', () => {
    const m = bikeModel(kind);
    const l = body(kind).near;
    const tris = trianglesOf([[l.fittings, HERE], [l.paint, HERE]]);
    const leg = makeTwoBone();
    let least = Infinity;
    m.seats.forEach((seat) => {
      for (const build of [0.88, 1.18]) {
        for (const h of [0.9, 1.08]) {
          for (const s of [0, 1]) {
            const side = s === 0 ? 1 : -1;
            const foot = seat.feet[s]!;
            const hip = new THREE.Vector3(0.11 * build * side, seat.hip.y, seat.hip.z);
            const ankle = new THREE.Vector3(foot.x, foot.y + 0.075 * h, foot.z);
            solveTwoBone(hip.x, hip.y, hip.z, ankle.x, ankle.y, ankle.z, 0.43 * h, 0.39 * h, 0.35 * side, 0, 1, leg);
            const knee = new THREE.Vector3(leg.mx, leg.my, leg.mz);
            for (let i = 0; i <= 10; i++) least = Math.min(least, gap(tris, ankle.clone().lerp(knee, i / 10)) - (0.053 + 0.0011 * i));
          }
        }
      }
    });
    log(`${kind}: ${(least * 1000).toFixed(1)} mm from a shin`);
    expect(least).toBeGreaterThan(0.005);
  });

  it('turns its bars from lock to lock with the wheel, mudguard and fork clear of the bodywork', () => {
    const m = bikeModel(kind);
    const l = body(kind).near;
    const lock = steerLimit(VEHICLE_SPECS[kind], 0);
    const still = trianglesOf([[l.paint, HERE], [l.fittings, HERE]]);
    for (const turn of [-lock, 0, lock]) {
      const head = steerFrame(kind, turn);
      const wheel = head.clone().multiply(new THREE.Matrix4().makeTranslation(0, -m.forkLen, 0));
      let least = Infinity;
      let where = new THREE.Vector3();
      for (const [g, at] of [[l.steerPaint, head], [l.wheels[0], wheel]] as const) {
        const p = g.getAttribute('position');
        const q = new THREE.Vector3();
        for (let i = 0; i < p.count; i += 2) {
          const d = gap(still, q.fromBufferAttribute(p, i).applyMatrix4(at));
          if (d < least) [least, where] = [d, q.clone()];
        }
      }
      log(`${kind} turned ${turn.toFixed(2)}: ${(least * 1000).toFixed(1)} mm at ${where.toArray().map((x) => x.toFixed(3))}`);
      expect(least).toBeGreaterThan(0.002);
    }
  });
});

describe('BikeView with the authored bikes', () => {
  function parked(kind: VehicleKind): Vehicle {
    const sim = makeSim({ world: world() });
    const b = sim.world.layout.bounds;
    const v = sim.spawnVehicle(kind, b.beachStartX + 30, (b.landMinZ + b.landMaxZ) / 2, 0.4);
    sim.seat(sim.spawnCharacter('civilian', v.pos.x, v.pos.z), v, 0);
    return v;
  }
  const own = (view: BikeView): THREE.Mesh[] => {
    const out: THREE.Mesh[] = [];
    view.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.visible && !o.layers.isEnabled(PART_LAYER) && !o.layers.isEnabled(SHADOW_LAYER)) out.push(o);
    });
    return out;
  };
  const drawn = (view: BikeView): { meshes: number; instances: number } => {
    const parts = new VehiclePartBatches();
    parts.begin();
    view.drawParts(parts);
    parts.end();
    return parts.counts;
  };

  it.each(KINDS)('the %s takes no more draws than the procedural one, near, close and far', (kind) => {
    const view = new BikeView(kind);
    const v = parked(kind);
    view.bind(v);
    view.sync(v, 1 / 60, 0, 0);
    // (The procedural bike: three meshes and five batches of parts.)
    expect(own(view).length).toBeLessThanOrEqual(5);
    expect(drawn(view).meshes).toBe(2);
    const near = own(view).map((m) => count(m.geometry)).reduce((a, b) => a + b);
    view.setClose(true);
    expect(own(view).map((m) => count(m.geometry)).reduce((a, b) => a + b)).toBeGreaterThan(near * 2);
    view.setClose(false);
    view.setDistant(true);
    expect(view.isDistant).toBe(true);
    expect(own(view).length).toBe(0);
    expect(drawn(view).meshes).toBe(2);
    view.setDistant(false);
    expect(own(view).length).toBeGreaterThan(0);
  });

  it.each(KINDS)('the %s\'s lamps follow the night and the brake, and a wreck keeps only its burnt frame and rims', (kind) => {
    const view = new BikeView(kind);
    const v = parked(kind);
    view.bind(v);
    const fittings = (view as unknown as { fittings: THREE.Material }).fittings;
    view.sync(v, 1 / 60, 0, 1);
    expect(lampOf(fittings, LAMP_ID.headLeft)[0]).toBeGreaterThan(1);
    const running = lampOf(fittings, LAMP_ID.tailLeft)[0];
    expect(running).toBeGreaterThan(0);
    v.braking = true;
    view.sync(v, 1 / 60, 0, 1);
    expect(lampOf(fittings, LAMP_ID.tailRight)[0]).toBeCloseTo(BRAKE_LENS, 5);
    expect(running).toBeLessThan(BRAKE_LENS);
    v.destroyed = true;
    view.sync(v, 1 / 60, 0, 1);
    for (const m of own(view)) expect((m.material as THREE.Material).name).toBe('wreck-burnt');
    expect(own(view).some((m) => m.name === 'glass')).toBe(false);
    // Bound to another bike it is whole again, on its own fittings.
    v.destroyed = false;
    view.bind(v);
    view.sync(v, 1 / 60, 0, 0);
    expect(own(view).filter((m) => m.material === fittings).length).toBe(2);
  });

  it('falls back on the procedural bikes until the files are there', () => {
    assets.clear();
    for (const kind of KINDS) {
      expect(bikeBody(kind)).toBeNull();
      const view = new BikeView(kind);
      view.setDistant(true);
      expect(view.isDistant).toBe(false);
    }
  });
});
