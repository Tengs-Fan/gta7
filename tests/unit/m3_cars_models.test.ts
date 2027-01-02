// The cars' own models (scripts/assets/cars, carBodies) loaded from disk and drawn by VehicleView with its materials.
// VAL-CAR-001, 002, 004, 005 and 007 on the model bodies.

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
import type { LampGlow } from '../../src/render/lightSprites';
import { PART_LAYER, SHADOW_LAYER, VehiclePartBatches } from '../../src/render/vehicleBatches';
import { LAMP_ID } from '../../src/render/vehicleGeometry';
import { lampOf } from '../../src/render/vehicleLamps';
import { carModel, modelIdFor, type CarParts } from '../../src/render/vehicleModels';
import { AXLE, cabinCeiling, cabinLayout, riderSeat, setLampExposure, setVehicleDetail, VehicleView } from '../../src/render/vehicleView';
import { Vehicle } from '../../src/sim/entities';
import { SKELETON } from '../../src/sim/pose';
import { STREETCAR_DOORS, VEHICLE_SPECS, type VehicleKind } from '../../src/sim/specs';

const KINDS = (Object.keys(VEHICLE_SPECS) as VehicleKind[]).filter((k) => VEHICLE_SPECS[k].class === 'car');
const MODEL_KINDS = KINDS.filter((k) => modelIdFor(k) !== null);
/** All but the streetcar's sections, which are open to each other and at their doors and have no arches, plates or mirrors (tests/unit/streetcar_model.test.ts). */
const CARS = MODEL_KINDS.filter((k) => STREETCAR_DOORS[k] === undefined);
beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (e) => e.kind === 'vehicle' });
});
afterAll(() => unloadAssets());

const mesh = (v: VehicleView, name: string): THREE.Mesh => v.group.getObjectByName(name) as THREE.Mesh;
const box = (g: THREE.BufferGeometry): THREE.Box3 => new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);

function view(kind: VehicleKind): VehicleView {
  const v = new VehicleView(kind);
  v.group.updateMatrixWorld(true);
  return v;
}

describe('car models', () => {
  it('every kind of car has a model of its own, at three levels of detail', () => {
    expect(MODEL_KINDS).toEqual(KINDS);
    const n = (g: THREE.BufferGeometry): number => g.getAttribute('position').count / 3;
    const rows: string[] = [];
    for (const kind of MODEL_KINDS) {
      const m = carModel(kind)!;
      const level = (p: Pick<CarParts, 'paint' | 'livery' | 'trim' | 'glass' | 'lens' | 'interior'>): number => n(p.paint) + (p.livery ? n(p.livery) : 0) + n(p.trim) + n(p.glass) + n(p.lens) + n(p.interior);
      const [fine, near, far] = [level(m.fine), level(m), n(m.farPaint) + n(m.farTrim) + n(m.farGlass)];
      rows.push(`${kind}: ${fine} / ${near} / ${far}`);
      // (Cut for dents; the triangles as modelled are fewer.)
      expect(fine, `${kind} beside the camera`).toBeLessThan(38000);
      expect(near, `${kind} near`).toBeLessThan(STREETCAR_DOORS[kind] !== undefined ? 26000 : kind === 'bus' || kind === 'firetruck' ? 21000 : 17000);
      expect(far, `${kind} far`).toBeLessThan(3700);
      expect(mesh(view(kind), 'body').geometry.getAttribute('position').count, kind).toBeGreaterThan(m.paint.getAttribute('position').count - 1);
    }
    console.log(rows.join('\n'));
  });

  it('VAL-CAR-002: body and glass within 3 % and 0.08 m of the spec; wheels on the axles and track; the far version within 3 %', () => {
    const rows: string[] = [];
    for (const kind of CARS) {
      const s = VEHICLE_SPECS[kind];
      const v = view(kind);
      // The model's own bumpers and trim are part of its body (drawn as the fittings).
      const b = box(mesh(v, 'body').geometry).union(box(mesh(v, 'glass').geometry)).union(box(mesh(v, 'exterior').geometry));
      // (Length and width under the windows: beside them the mirrors stand out, as a real car's do.)
      const low = new THREE.Box3();
      for (const name of ['body', 'exterior']) {
        const p = mesh(v, name).geometry.getAttribute('position');
        for (let i = 0; i < p.count; i++) if (p.getY(i) < carModel(kind)!.beltY - 0.3) low.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, i));
      }
      // (The fire engine's and the riot van's heights are to the top of their ladder, bars and beacons.)
      const gear = kind === 'firetruck' ? 0.24 : kind === 'swat' ? 0.05 : 0;
      const err = { length: low.max.z - low.min.z - s.length, width: low.max.x - low.min.x - s.width, height: b.max.y - s.height + gear };
      rows.push(`${kind}: length ${err.length.toFixed(3)} width ${err.width.toFixed(3)} height ${err.height.toFixed(3)}`);
      for (const [k, e] of Object.entries(err)) {
        // (A tractor's width is its wheels'.)
        if (kind === 'tractor' && k === 'width') continue;
        const spec = k === 'length' ? s.length : k === 'width' ? s.width : s.height;
        expect(Math.abs(e), `${kind} ${k}`).toBeLessThanOrEqual(Math.min(0.08, 0.03 * spec) + (kind === 'swat' ? 0.02 : kind === 'firetruck' ? 0.06 : 0) + 1e-3); // (the riot van's grab rails, the fire engine's hose caps; a millimetre for the file's rounded positions)
      }
      const pivots = v.group.children.filter((o) => o instanceof THREE.Group && o.children.some((c) => c.name === 'tire'));
      expect(pivots.length, kind).toBe(4);
      for (const p of pivots) {
        expect(Math.abs(Math.abs(p.position.z) - AXLE * s.length), `${kind} axle`).toBeLessThanOrEqual(0.03);
        // (A tractor's body stands between its wheels.)
        expect(Math.abs(Math.abs(p.position.x) - 0.85 * (s.width / 2)), `${kind} track`).toBeLessThanOrEqual(0.05);
        const tire = p.children.find((c) => c.name === 'tire') as THREE.Mesh;
        const r = box(tire.geometry).max.y;
        expect(Math.abs(r - p.position.y), `${kind} rests on its tyre`).toBeLessThan(1e-6);
        const car = new Vehicle(1, kind, 0, 0, 0, 0, 0xffffff);
        car.forwardSpeed = 10;
        v.bind(car);
        v.sync(car, 0.1, 0, 0);
        // The tyre spins by its own radius: the tread moves at the ground speed.
        expect(Math.abs(tire.rotation.x) * r, kind).toBeCloseTo(1, 3);
      }
      const m = carModel(kind)!;
      const far = box(m.farPaint).union(box(m.farGlass)).union(box(m.farTrim)).getSize(new THREE.Vector3());
      const near = b.getSize(new THREE.Vector3());
      for (const axis of ['x', 'z'] as const) expect(Math.abs(far[axis] - near[axis]) / near[axis], `${kind} far ${axis}`).toBeLessThanOrEqual(0.03);
      const top = Math.max(m.farPaint.boundingBox!.max.y, m.farTrim.boundingBox!.max.y);
      expect(Math.abs(top - b.max.y) / b.max.y, `${kind} far height`).toBeLessThanOrEqual(0.03);
    }
    console.log(rows.join('\n'));
  });

  it('VAL-CAR-002: seats come from cabinLayout, and seated riders\' heads stay under the model roof and inside its glass', () => {
    const rows: string[] = [];
    for (const kind of CARS) {
      const c = cabinLayout(kind)!;
      expect(c, kind).not.toBeNull();
      const m = carModel(kind)!;
      const v = view(kind);
      const roof = new THREE.Raycaster();
      for (const [rear, z] of [[false, c.frontZ], [true, c.rearZ]] as const) {
        if (z === null) continue;
        for (const height of [0.94, 1.02]) {
          const seat = riderSeat(c, rear, height, false, { y: 0, z: 0, recline: 0 });
          const neckY = seat.y + SKELETON.neckY * height * Math.cos(seat.recline);
          const neckZ = seat.z - SKELETON.neckY * height * Math.sin(seat.recline);
          const headTop = neckY + 0.34 * height * Math.cos(0.2 * seat.recline);
          expect(headTop, `${kind} ${rear ? 'rear' : 'front'} ${height}`).toBeLessThan(cabinCeiling(c, neckZ));
          expect(headTop, kind).toBeLessThan(m.roofY);
          // His head shows in the window: its top a hand and more over the waistline.
          expect(headTop, `${kind} head over the waistline`).toBeGreaterThan(m.beltY + 0.1);
          // Straight up from the top of his head: the roof (or glass) of the model, not open sky.
          const x = (VEHICLE_SPECS[kind].width / 2) * 0.45;
          roof.set(new THREE.Vector3(x, headTop, neckZ), new THREE.Vector3(0, 1, 0));
          // (Both faces: the roof is seen from under it.)
          const both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
          const shell = ['body', 'glass', 'livery'].map((n) => mesh(v, n)).filter((o) => o).map((o) => new THREE.Mesh(o.geometry, both));
          const hits = roof.intersectObjects(shell, false);
          expect(hits.length, `${kind} roof over the head`).toBeGreaterThan(0);
          // (The tall vehicles have standing room.)
          expect(hits[0]!.distance, kind).toBeLessThan(VEHICLE_SPECS[kind].height > 2.3 ? VEHICLE_SPECS[kind].height / 2.2 : 0.5);
          if (!rear && height === 1.02) rows.push(`${kind}: driver head top ${headTop.toFixed(3)} under the roof at ${(headTop + hits[0]!.distance).toFixed(3)}`);
        }
      }
      // The head is inside the glass across the car: the rider sits within the window line.
      expect(VEHICLE_SPECS[kind].width / 2 * 0.45 + 0.12, kind).toBeLessThan(m.cabinHalf + 0.05);
    }
    console.log(rows.join('\n'));
  });

  it('VAL-CAR-001: the windows are the model\'s own panes, drawn as the tinted glass, and no glass casts a shadow', () => {
    for (const kind of MODEL_KINDS) {
      const v = view(kind);
      const glass = mesh(v, 'glass');
      expect(glass.geometry, kind).toBe(carModel(kind)!.glass);
      expect((glass.material as THREE.Material).name, kind).toBe('vehicle-glass');
      expect(glass.castShadow, kind).toBe(false);
      const casters: string[] = [];
      v.group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.castShadow && (o.layers.test(new THREE.Layers()) || o.layers.isEnabled(SHADOW_LAYER))) casters.push(o.name);
      });
      expect(casters, kind).toEqual(['shadow']);
    }
  });

  it('VAL-CAR-001: no look through a model\'s windows passes out of the cabin through one pane (no open aperture)', () => {
    // From 16 views round the car, rays into its glass: each leaves through a second pane or meets the body (its
    // front faces only, as drawn: the panels' insides are the dark lining, the boot and bonnet closed by bulkheads).
    for (const kind of CARS) {
      const v = view(kind);
      const glass = mesh(v, 'glass');
      const front = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
      const both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      const G = new THREE.Mesh(glass.geometry, both);
      const solid = ['body', 'exterior', 'livery'].map((n) => mesh(v, n)).filter((o) => o).map((o) => new THREE.Mesh(o.geometry, front));
      glass.geometry.computeBoundingBox();
      const c = glass.geometry.boundingBox!.getCenter(new THREE.Vector3());
      let rays = 0;
      let leaks = 0;
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const cam = new THREE.Vector3(Math.sin(ang) * 5, 1.6, Math.cos(ang) * Math.max(5, VEHICLE_SPECS[kind].length / 2 + 3));
        for (let dx = -0.6; dx <= 0.6001; dx += 0.1) {
          for (let dy = -0.2; dy <= 0.2001; dy += 0.1) {
            const dir = c.clone().add(new THREE.Vector3(dx * Math.cos(ang), dy, -dx * Math.sin(ang))).sub(cam).normalize();
            const hits = new THREE.Raycaster(cam, dir, 0, 20).intersectObjects([G, ...solid], false);
            const firstSolid = hits.findIndex((h) => h.object !== G);
            const panes = (firstSolid < 0 ? hits : hits.slice(0, firstSolid)).length;
            if (panes === 0) continue;
            rays++;
            if (firstSolid < 0 && panes < 2) leaks++;
          }
        }
      }
      // (Under one ray in a hundred slips by a door card's end or over the foot of the rear window, at a grazing angle.)
      expect(rays, kind).toBeGreaterThan(kind === 'bus' || kind === 'firetruck' || kind === 'swat' || kind === 'tractor' ? 100 : 400);
      expect(leaks / rays, kind).toBeLessThan(0.01);
    }
  });

  it('no triangle of a model has normals that cancel out between its corners (one NaN pixel blackens the frame through bloom)', () => {
    // (A lathe's pole left fourteen zero-length normals in the cruiser's spotlight: every view of its tail went black.)
    const [a, b, c, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const [p0, face, e2] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const kind of MODEL_KINDS) {
      const m = carModel(kind)!;
      const parts: Array<[string, THREE.BufferGeometry | null]> = [['far paint', m.farPaint], ['far glass', m.farGlass], ['far trim', m.farTrim]];
      for (const [level, p] of [['fine', m.fine], ['near', m]] as const) for (const k of ['paint', 'livery', 'trim', 'glass', 'liner', 'lens', 'interior'] as const) parts.push([`${level} ${k}`, p[k]]);
      for (const [name, g] of parts) {
        if (!g) continue;
        const nor = g.getAttribute('normal');
        const pos = g.getAttribute('position');
        let bad = 0;
        for (let i = 0; i < nor.count; i += 3) {
          // All three on one side of a plane (their own middle's, or the face's): no point between them has none.
          a.fromBufferAttribute(nor, i);
          b.fromBufferAttribute(nor, i + 1);
          c.fromBufferAttribute(nor, i + 2);
          n.copy(a).add(b).add(c);
          p0.fromBufferAttribute(pos, i);
          face.fromBufferAttribute(pos, i + 1).sub(p0).cross(e2.fromBufferAttribute(pos, i + 2).sub(p0)).normalize();
          const all = [a, b, c];
          if (all.some((q) => !(Math.abs(q.length() - 1) < 0.02)) || !(all.every((q) => q.dot(n) > 0.01) || all.every((q) => q.dot(face) > 0.01))) bad++;
        }
        expect(bad, `${kind} ${name}`).toBe(0);
      }
    }
  });

  it('its plates, lamps and grille stay in front of the paint in dents of 8 and 15 cm', () => {
    // Rays straight at each end, over the plates and the lamps: what met the fittings first before the dent does after it.
    const rows: string[] = [];
    for (const kind of CARS) {
      const s = VEHICLE_SPECS[kind];
      const m = carModel(kind)!;
      const plateY = (end: number): number => {
        const p = m.trim.getAttribute('position');
        const uv = m.trim.getAttribute('uv');
        let [y, k] = [0, 0];
        for (let i = 0; i < p.count; i++) if (uv.getY(i) > 0.5 && uv.getX(i) < 0.5 && p.getZ(i) * end > 0) [y, k] = [y + p.getY(i), k + 1];
        return y / k;
      };
      for (const end of [1, -1]) {
        const lamps = end > 0 ? m.head : m.tail;
        const rays: Array<[THREE.Vector3, THREE.Vector3]> = [];
        for (const [x, y] of [[0, plateY(end)], [0.12, plateY(end)], [-0.12, plateY(end)], ...lamps.map((l) => [l.at.x, l.at.y])] as Array<[number, number]>) rays.push([new THREE.Vector3(x, y, end * (s.length / 2 + 2)), new THREE.Vector3(0, 0, -end)]);
        const seen = (v: VehicleView): boolean[] => rays.map(([o, d]) => new THREE.Raycaster(o, d).intersectObjects([mesh(v, 'body'), mesh(v, 'exterior')], false)[0]?.object === mesh(v, 'exterior'));
        const before = seen(view(kind));
        expect(before.every(Boolean), `${kind} ${end > 0 ? 'nose' : 'tail'}: plate and lamps seen`).toBe(true);
        for (const depth of [0.08, 0.15]) {
          const v = view(kind);
          const car = new Vehicle(1, kind, 0, 0, 0, 0, 0xb03a2e);
          v.bind(car);
          v.sync(car, 1 / 60, 0, 0);
          car.dents.push({ lx: 0.2, ly: plateY(end), lz: end * (s.length / 2 - 0.05), nx: 0, nz: -end, depth });
          car.dentVersion++;
          v.sync(car, 1 / 60, 0, 0);
          v.group.updateMatrixWorld(true);
          const after = seen(v).filter(Boolean).length;
          rows.push(`${kind} ${end > 0 ? 'nose' : 'tail'} ${depth}: ${after} of ${rays.length}`);
          expect(after, `${kind} ${end > 0 ? 'nose' : 'tail'} dented ${depth}`).toBeGreaterThanOrEqual(rays.length - (kind === 'bus' || kind === 'boxtruck' ? 1 : 0));
        }
      }
    }
    console.log(rows.join('\n'));
  });

  it('a dent shades as smoothly as the paint round it: its normals turn a few degrees and meet the untouched ones at its edge', () => {
    const angle = (g: THREE.BufferGeometry, h: THREE.BufferGeometry, i: number): number => new THREE.Vector3().fromBufferAttribute(g.getAttribute('normal'), i).angleTo(new THREE.Vector3().fromBufferAttribute(h.getAttribute('normal'), i));
    for (const kind of ['sedan', 'van'] as const) {
      const s = VEHICLE_SPECS[kind];
      for (const depth of [0.03, 0.15]) {
        const v = view(kind);
        const car = new Vehicle(1, kind, 0, 0, 0, 0, 0xb03a2e);
        v.bind(car);
        v.sync(car, 1 / 60, 0, 0);
        const before = mesh(v, 'body').geometry;
        const dent = { lx: s.width / 2, ly: s.height * 0.4, lz: 0.2, nx: -1, nz: 0, depth };
        car.dents.push(dent);
        car.dentVersion++;
        v.sync(car, 1 / 60, 0, 0);
        const after = mesh(v, 'body').geometry;
        const p = before.getAttribute('position');
        const r = 0.6 + depth;
        let worst = 0;
        let edge = 0;
        for (let i = 0; i < p.count; i++) {
          const d = Math.hypot(p.getX(i) - dent.lx, p.getY(i) - dent.ly, p.getZ(i) - dent.lz);
          if (d >= r) continue;
          const a = THREE.MathUtils.radToDeg(angle(before, after, i));
          worst = Math.max(worst, a);
          if (d > 0.95 * r) edge = Math.max(edge, a);
        }
        // A 3 cm dent turns the paint by a few degrees; any dent's last 5 % blends into the untouched paint.
        if (depth === 0.03) expect(worst, `${kind} 3 cm dent`).toBeLessThan(6);
        expect(edge, `${kind} ${depth} m dent's edge`).toBeLessThan(2);
        // Corners that shared a smooth normal still share it (no hard facet edges inside the dent): the angle between
        // them grows by under half a degree.
        const shared = new Map<string, number[]>();
        for (let i = 0; i < p.count; i++) {
          const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
          const list = shared.get(k);
          if (list) list.push(i);
          else shared.set(k, [i]);
        }
        let split = 0;
        const n = (g: THREE.BufferGeometry, i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(g.getAttribute('normal'), i);
        for (const list of shared.values()) {
          for (let k = 1; k < list.length; k++) {
            if (n(before, list[0]!).angleTo(n(before, list[k]!)) > 0.02) continue;
            const a = THREE.MathUtils.radToDeg(n(after, list[0]!).angleTo(n(after, list[k]!)) - n(before, list[0]!).angleTo(n(before, list[k]!)));
            split = Math.max(split, a);
          }
        }
        expect(split, `${kind} ${depth} m dent splits no smooth corner`).toBeLessThan(0.5);
      }
    }
  });

  it('every car has door mirrors at its windscreen\'s foot, glass on their backs', () => {
    // (The bus's hang on arms by its screen's top, the tractor's on its cab's posts.)
    for (const kind of CARS.filter((k) => k !== 'bus' && k !== 'tractor')) {
      const s = VEHICLE_SPECS[kind];
      const m = carModel(kind)!;
      const [fb, belt] = m.cabin[0]!;
      const p = m.trim.getAttribute('position');
      const uv = m.trim.getAttribute('uv');
      const n = m.trim.getAttribute('normal');
      for (const side of [-1, 1]) {
        const glass = new THREE.Box3();
        // The atlas's mirror cell, facing back.
        for (let i = 0; i < p.count; i++) if (uv.getX(i) > 0.5 && uv.getY(i) > 0.5 && p.getX(i) * side > 0 && n.getZ(i) < -0.8) glass.expandByPoint(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)));
        expect(glass.isEmpty(), `${kind} ${side} mirror glass`).toBe(false);
        const c = glass.getCenter(new THREE.Vector3());
        expect(c.x * side, `${kind} outside the door`).toBeGreaterThan(m.cabinHalf);
        expect(c.x * side, `${kind} close by it`).toBeLessThan(s.width / 2 + 0.3);
        expect(Math.abs(c.y - belt), `${kind} at the waistline`).toBeLessThan(0.4);
        expect(c.z, `${kind} by the windscreen`).toBeLessThan(fb + 0.05);
        expect(c.z, `${kind} by the windscreen`).toBeGreaterThan(fb - 0.8);
      }
    }
  });

  it('every lens is the model\'s own lamp shape, in its fittings\' draw, and seen straight on nothing stands over it', () => {
    // (A rectangular lens over a slanted lamp, under a housing patched round it on the kit's grid, read as a torn white
    // shape on the cruiser's nose.) Rays straight at each lens face, a little in from its edge, meet the lens first.
    const rows: string[] = [];
    for (const kind of CARS) {
      const m = carModel(kind)!;
      const v = view(kind);
      const ext = mesh(v, 'exterior');
      const lamp = ext.geometry.getAttribute('lamp');
      const pos = ext.geometry.getAttribute('position');
      const parts = [mesh(v, 'body'), ext];
      const ids = new Map<number, { rays: number; seen: number }>();
      const lens = m.lens.getAttribute('position');
      const lensLamp = m.lens.getAttribute('lamp');
      const nor = m.lens.getAttribute('normal');
      for (let t = 0; t < lens.count; t += 3) {
        const id = lensLamp.getX(t);
        // (Head and tail lamps: a model's own white rear lamps are a few centimetres across, mostly under their bezel.)
        if (id > 4) continue;
        const l = [...m.head, ...m.tail].reduce((best, q) => (q.at.distanceTo(new THREE.Vector3().fromBufferAttribute(lens, t)) < best.at.distanceTo(new THREE.Vector3().fromBufferAttribute(lens, t)) ? q : best));
        const n = new THREE.Vector3().fromBufferAttribute(nor, t);
        if (n.dot(l.normal) < 0.7) continue;
        const c = new THREE.Vector3();
        for (let k = 0; k < 3; k++) c.add(new THREE.Vector3().fromBufferAttribute(lens, t + k));
        c.multiplyScalar(1 / 3).lerp(l.at, 0.15);
        const hit = new THREE.Raycaster(c.clone().addScaledVector(l.normal, 0.3), l.normal.clone().negate()).intersectObjects(parts, false)[0];
        const r = ids.get(id) ?? { rays: 0, seen: 0 };
        r.rays++;
        if (hit?.object === ext && hit.face && lamp.getX(hit.face.a) > 0) r.seen++;
        ids.set(id, r);
      }
      expect(pos.count, kind).toBeGreaterThan(0);
      for (const [id, r] of ids) {
        rows.push(`${kind} lamp ${id}: ${r.seen} of ${r.rays}`);
        // (The sports car's tail lamps are split by painted slats of its own, each with its bezel along it: 0.78 of
        // the rays at its faces' middles meet the lens; every other lamp 0.9 and more.)
        expect(r.seen / r.rays, `${kind} lamp ${id} seen`).toBeGreaterThanOrEqual(kind === 'sports' && id >= 3 ? 0.75 : 0.9);
      }
      expect([...ids.keys()].filter((id) => id <= 4).length, kind).toBe(4);
    }
    console.log(rows.join('\n'));
  });

  it('the sedan and taxi have a whole roof under the taxi\'s sign', () => {
    for (const kind of ['sedan', 'taxi'] as const) {
      const m = carModel(kind)!;
      const v = view(kind);
      for (let x = -0.42; x <= 0.42 + 1e-9; x += 0.03) {
        for (let z = -0.26; z <= 0.15 + 1e-9; z += 0.03) {
          const hit = new THREE.Raycaster(new THREE.Vector3(x, VEHICLE_SPECS[kind].height + 1, z), new THREE.Vector3(0, -1, 0)).intersectObjects([mesh(v, 'body'), mesh(v, 'exterior'), mesh(v, 'glass')], false)[0]!;
          expect(hit.point.y, `${kind} roof at ${x.toFixed(2)}, ${z.toFixed(2)}`).toBeGreaterThan(m.roofTopY - 0.08);
        }
      }
    }
  });

  it('no dent leaves a normal of no length or NaN on any kind (one NaN pixel blackens a rectangle through the bloom)', () => {
    const rows: string[] = [];
    for (const kind of KINDS) {
      const s = VEHICLE_SPECS[kind];
      for (const depth of [0.08, 0.15, 0.4]) {
        const v = view(kind);
        const car = new Vehicle(1, kind, 0, 0, 0, 0, 0xb03a2e);
        v.bind(car);
        v.sync(car, 1 / 60, 0, 0);
        // Front, rear, both flanks and the roof, each straight at the body (the dent's centre on its surface).
        car.dents.push(
          { lx: 0, ly: s.height * 0.45, lz: s.length / 2 - 0.05, nx: 0, nz: -1, depth },
          { lx: 0.2, ly: s.height * 0.45, lz: -s.length / 2 + 0.05, nx: 0, nz: 1, depth },
          { lx: s.width / 2 - 0.02, ly: s.height * 0.4, lz: 0.3, nx: -1, nz: 0, depth },
          { lx: -s.width / 2 + 0.02, ly: s.height * 0.4, lz: -0.6, nx: 1, nz: 0, depth },
          { lx: 0, ly: s.height, lz: 0, nx: 0, nz: 0, depth },
        );
        car.dentVersion++;
        let bad = 0;
        let checked = 0;
        const check = (): void => {
          v.group.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            const n = o.geometry.getAttribute('normal');
            if (!n) return;
            for (let i = 0; i < n.count; i++) {
              const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
              checked++;
              if (!Number.isFinite(l) || Math.abs(l - 1) > 1e-3) bad++;
            }
          });
        };
        // All five at once; then one at a time as a crash goes on: one deepened in place, two repaired (removed),
        // one more; then the same as the far version.
        v.sync(car, 1 / 60, 0, 0);
        check();
        car.dents[1] = { ...car.dents[1]!, depth: depth * 1.5 };
        car.dentVersion++;
        v.sync(car, 1 / 60, 0, 0);
        check();
        car.dents.splice(2, 2);
        car.dentVersion++;
        v.sync(car, 1 / 60, 0, 0);
        check();
        car.dents.push({ lx: s.width / 2 - 0.05, ly: s.height * 0.3, lz: s.length / 2 - 0.3, nx: -0.7, nz: -0.7, depth });
        car.dentVersion++;
        v.sync(car, 1 / 60, 0, 0);
        check();
        v.setDistant(true);
        car.dents[0] = { ...car.dents[0]!, lx: 0.3 };
        car.dentVersion++;
        v.sync(car, 1 / 60, 0, 0);
        check();
        expect(bad, `${kind} dented ${depth} m`).toBe(0);
        if (depth === 0.4) rows.push(`${kind}: ${checked} normals unit length under five 40 cm dents`);
      }
    }
    console.log(rows.join('\n'));
  });

  it('a camera inside a model body draws it without its dark lining (pressed against a wall), outside with it', () => {
    for (const kind of MODEL_KINDS) {
      const v = view(kind);
      const body = mesh(v, 'body');
      const g = body.geometry;
      const start = g.userData.linerStart as number;
      expect(start, kind).toBeGreaterThan(0);
      expect(start, kind).toBeLessThan(g.getAttribute('position').count);
      const cam = new THREE.PerspectiveCamera();
      const r = undefined as unknown as THREE.WebGLRenderer;
      const scene = new THREE.Scene();
      for (const [at, inside] of [[new THREE.Vector3(0, 1, 0), true], [new THREE.Vector3(6, 2, 6), false]] as const) {
        cam.position.copy(at);
        cam.updateMatrixWorld(true);
        body.onBeforeRender(r, scene, cam, g, body.material as THREE.Material, null as unknown as THREE.Group);
        expect(g.drawRange.count, `${kind} ${inside ? 'inside' : 'outside'}`).toBe(inside ? start : Infinity);
        body.onAfterRender(r, scene, cam, g, body.material as THREE.Material, null as unknown as THREE.Group);
        expect(g.drawRange.count, kind).toBe(Infinity);
      }
    }
  });

  it('VAL-CAR-004: a front-corner impact dents the model body by 5 cm or more, nothing a metre away, and its shadow follows', () => {
    const rows: string[] = [];
    for (const kind of CARS) {
      const s = VEHICLE_SPECS[kind];
      const v = view(kind);
      const car = new Vehicle(1, kind, 0, 0, 0, 0, 0xb03a2e);
      v.bind(car);
      v.sync(car, 1 / 60, 0, 0);
      const src = mesh(v, 'body').geometry.getAttribute('position');
      const shadowSrc = mesh(v, 'shadow').geometry.getAttribute('position');
      // The front corner at bumper height (the model's own nose there).
      const hit = kind === 'tractor' ? new THREE.Vector3(0.25, 1.1, s.length / 2 - 0.12) : new THREE.Vector3(s.width / 2 - 0.1, Math.min(s.height, 2.4) * 0.35, s.length / 2 - 0.05); // (the camper's roof stands on the van)
      car.dents.push({ lx: hit.x, ly: hit.y, lz: hit.z, nx: -0.6, nz: -0.8, depth: 0.2 });
      car.dentVersion++;
      v.sync(car, 1 / 60, 0, 0);
      const moved = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, b: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): { near: number; far: number } => {
        let near = 0;
        let far = 0;
        const p = new THREE.Vector3();
        const q = new THREE.Vector3();
        for (let i = 0; i < a.count; i++) {
          p.fromBufferAttribute(a, i);
          q.fromBufferAttribute(b, i);
          const d = p.distanceTo(q);
          const r = p.distanceTo(hit);
          if (r < 0.3) near = Math.max(near, d);
          if (r > 1) far = Math.max(far, d);
        }
        return { near, far };
      };
      const body = moved(src, mesh(v, 'body').geometry.getAttribute('position'));
      const shadow = moved(shadowSrc, mesh(v, 'shadow').geometry.getAttribute('position'));
      rows.push(`${kind}: body near ${body.near.toFixed(3)} far ${body.far.toFixed(4)}; shadow near ${shadow.near.toFixed(3)} far ${shadow.far.toFixed(4)}`);
      expect(body.near, `${kind} near`).toBeGreaterThanOrEqual(0.05);
      expect(body.far, `${kind} far`).toBeLessThanOrEqual(0.01);
      expect(Math.abs(shadow.near - body.near), `${kind} shadow`).toBeLessThanOrEqual(0.05);
      expect(shadow.far, `${kind} shadow far`).toBeLessThanOrEqual(0.01);
    }
    console.log(rows.join('\n'));
  });

  it('number plates on both ends of every model body (near and far), in its fittings draw, seen from outside', () => {
    const rows: string[] = [];
    const ray = new THREE.Raycaster();
    for (const kind of CARS) {
      const s = VEHICLE_SPECS[kind];
      const m = carModel(kind)!;
      const v = view(kind);
      const parts = [mesh(v, 'body'), mesh(v, 'exterior')];
      for (const [name, g] of [['near', m.trim], ['far', m.farTrim]] as const) {
        const pos = g.getAttribute('position');
        const uv = g.getAttribute('uv');
        const nor = g.getAttribute('normal');
        const ends = [new THREE.Box3(), new THREE.Box3()];
        for (let i = 0; i < pos.count; i++) {
          // The fittings atlas's plate cell.
          // (The atlas's plate cell: the mirror cell beside it is the mirrors' glass.)
          if (uv.getY(i) < 0.5 || uv.getX(i) > 0.5) continue;
          const p = new THREE.Vector3().fromBufferAttribute(pos, i);
          ends[p.z > 0 ? 0 : 1]!.expandByPoint(p);
          expect(nor.getZ(i) * Math.sign(p.z), `${kind} ${name}: the plate faces out of its end`).toBeGreaterThan(0.75);
        }
        ends.forEach((b, e) => {
          const label = `${kind} ${name} ${e ? 'rear' : 'front'} plate`;
          expect(b.isEmpty(), label).toBe(false);
          const w = b.max.x - b.min.x;
          // About the procedural plate's 0.40 m, centred across, within the end's last 30 cm and at most 4 cm proud of it.
          expect(w, label).toBeGreaterThanOrEqual(0.3);
          expect(w, label).toBeLessThanOrEqual(0.45);
          expect(Math.abs(b.min.x + b.max.x) / 2, label).toBeLessThan(0.02);
          const proud = e ? -s.length / 2 - b.min.z : b.max.z - s.length / 2;
          const depth = e ? b.max.z + s.length / 2 : s.length / 2 - b.min.z;
          expect(proud, label).toBeLessThanOrEqual(0.04);
          expect(depth, label).toBeLessThanOrEqual(0.31);
          if (name === 'near') {
            rows.push(`${label}: ${w.toFixed(2)} x ${(b.max.y - b.min.y).toFixed(2)} m at y ${((b.min.y + b.max.y) / 2).toFixed(2)}, ${(-proud).toFixed(3)} m inside the end`);
            // Seen straight on from outside, its middle and corners are the plate, not the body in front of it.
            for (const [fx, fy] of [[0, 0], [-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]] as const) {
              const x = (fx * w) / 2;
              const y = (b.min.y + b.max.y) / 2 + (fy * (b.max.y - b.min.y)) / 2;
              const sign = e ? -1 : 1;
              ray.set(new THREE.Vector3(x, y, sign * (s.length / 2 + 2)), new THREE.Vector3(0, 0, -sign));
              const hit = ray.intersectObjects(parts, false)[0];
              expect(hit?.object.name, `${label} seen at ${fx}, ${fy}`).toBe('exterior');
              expect(hit!.uv!.y, `${label} seen at ${fx}, ${fy}`).toBeGreaterThan(0.5);
            }
          }
        });
      }
    }
    console.log(`model number plates:\n${rows.join('\n')}`);
  });

  it('a dented car: High beats the metal, Medium folds it in a program without that code; a change of quality bends it again', () => {
    const shaderOf = (v: VehicleView): string => {
      const m = mesh(v, 'body').material as THREE.Material;
      const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
      m.onBeforeCompile(shader as never, undefined as never);
      return shader.fragmentShader;
    };
    const car = new Vehicle(1, 'sedan', 0, 0, 0, 0, 0x2e86c1);
    car.dents.push({ lx: 0.2, ly: 0.6, lz: VEHICLE_SPECS.sedan.length / 2, nx: 0, nz: -1, depth: 0.25 });
    car.dentVersion++;
    const shown = (v: VehicleView, high: boolean): { shader: string; key: string; at: number[] } => {
      setVehicleDetail(high);
      v.sync(car, 1 / 60, 0, 0);
      return { shader: shaderOf(v), key: (mesh(v, 'body').material as THREE.Material).customProgramCacheKey(), at: [...mesh(v, 'body').geometry.getAttribute('position').array] };
    };
    try {
      setVehicleDetail(false);
      const v = view('sedan');
      v.bind(car);
      const medium = shown(v, false);
      const high = shown(v, true);
      const again = shown(v, false);
      expect(medium.shader).toContain('dentSides');
      expect(medium.shader).not.toMatch(/dentNoise|dentSeed/);
      expect(high.shader).toContain('dentNoise');
      expect(high.shader).not.toContain('dentSides');
      expect(high.key).not.toBe(medium.key);
      expect(again.key).toBe(medium.key);
      expect(again.at).toEqual(medium.at);
      // (What a view made on High shows, and one that was first drawn on Medium.)
      const fresh = view('sedan');
      fresh.bind(car);
      expect(shown(fresh, true).at).toEqual(high.at);
    } finally {
      setVehicleDetail(false);
    }
  });

  it('the dark walls round the cabin stay inside the skin, seen from the side', () => {
    // (The van's front one stood out of its wings, a black line with a wedge at the windscreen's foot.)
    const ray = new THREE.Raycaster();
    let checked = 0;
    for (const kind of CARS) {
      const m = carModel(kind)!;
      // (The box truck's box stands straight across it too, wider than the fairing on its cab.)
      if (kind === 'bus' || kind === 'tractor' || kind === 'boxtruck') continue;
      const p = m.liner.getAttribute('position');
      const skin = new THREE.Mesh(m.paint, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      const facing = m.liner.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
        // (The walls stand straight across the car; the rest of the lining is the skin itself, turned round.)
        const t = i - (i % 3);
        if (x < 0 || Math.abs(facing.getZ(i)) !== 1 || p.getZ(t) !== p.getZ(t + 1) || p.getZ(t) !== p.getZ(t + 2)) continue;
        ray.set(new THREE.Vector3(3, y, z), new THREE.Vector3(-1, 0, 0));
        const hit = ray.intersectObject(skin, false).find((h) => h.point.x > 0.3);
        if (!hit) continue;
        expect(x, `${kind} at y ${y.toFixed(2)}, z ${z.toFixed(2)}`).toBeLessThan(hit.point.x + 1e-4);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(30);
  });

  it('a far car draws its fittings with a polygon offset, not lifted off the paint; near the eye (the drive-in) the near ones on High', () => {
    const batches = new VehiclePartBatches();
    setVehicleDetail(true);
    for (const kind of MODEL_KINDS) {
      const m = carModel(kind)!;
      const v = view(kind);
      const car = new Vehicle(1, kind, 0, 0, 0, 0, 0x2e86c1);
      v.bind(car);
      v.sync(car, 1 / 60, 0, 0);
      const nearTrim = mesh(v, 'exterior').geometry;
      v.setDistant(true);
      for (const [eye, geometry] of [[new THREE.Vector3(6, 1.6, 0), nearTrim], [new THREE.Vector3(90, 1.6, 0), m.farTrim], [null, m.farTrim]] as const) {
        batches.begin(eye);
        v.drawParts(batches);
        batches.end();
        expect(batches.instancesOf(geometry), `${kind} fittings seen from ${eye?.x ?? 'nowhere'}`).toBe(1);
        const mesh = batches.group.children.find((o) => batches.partOf(o)?.geometry === geometry) as THREE.Mesh;
        expect((mesh.material as THREE.Material).polygonOffset, kind).toBe(true);
        expect((mesh.material as THREE.Material).polygonOffsetUnits, kind).toBeLessThan(0);
      }
      // A dented far car draws its own (dented) fittings, with the same offset.
      car.dents.push({ lx: 0, ly: 0.5, lz: VEHICLE_SPECS[kind].length / 2, nx: 0, nz: -1, depth: 0.1 });
      car.dentVersion++;
      v.sync(car, 1 / 60, 0, 0);
      const own = mesh(v, 'exterior');
      expect(own.visible, kind).toBe(true);
      expect((own.material as THREE.Material).polygonOffset, kind).toBe(true);
      v.setDistant(false);
      expect((mesh(v, 'exterior').material as THREE.Material).polygonOffset, `${kind} near`).toBe(false);
    }
    setVehicleDetail(false);
    batches.dispose();
  });

  it('VAL-CAR-005/007: lenses on the model\'s lamps, batched; the car draws body, glass and fittings (police: and its livery)', () => {
    const batches = new VehiclePartBatches();
    for (const kind of CARS) {
      const s = VEHICLE_SPECS[kind];
      const v = view(kind);
      const lamps = v.group.children.filter((o) => o.name === 'lamp');
      expect(lamps.length, kind).toBe(6);
      for (const l of lamps) {
        expect(l.layers.isEnabled(PART_LAYER), kind).toBe(true);
        // At an end of the car, facing out of it.
        expect(Math.abs(l.position.z), `${kind} lamp at an end`).toBeGreaterThan(s.length * 0.3);
        const out = new THREE.Vector3(0, 0, 1).applyQuaternion(l.quaternion);
        expect(Math.sign(out.z), kind).toBe(Math.sign(l.position.z));
      }
      let own = 0;
      v.group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.layers.test(new THREE.Layers())) own++;
      });
      expect(own, kind).toBe(kind === 'police' ? 4 : 3);
      // The far version: its parts in the shared buckets.
      const car = new Vehicle(1, kind, 0, 0, 0, 0, 0x2e86c1);
      v.bind(car);
      v.sync(car, 1 / 60, 0, 0);
      v.setDistant(true);
      batches.begin();
      v.drawParts(batches);
      batches.end();
      expect(batches.instancesOf(carModel(kind)!.farGlass), kind).toBe(1);
      expect(batches.instancesOf(carModel(kind)!.farPaint), kind).toBe(1);
    }
    batches.dispose();
  });

  it('reversing lights the clear segment of each tail lamp, its glow no larger than the segment; a signal stays amber in any exposure', () => {
    for (const kind of CARS) {
      const car = new Vehicle(1, kind, 0, 0, 0, 0, 0x2e86c1);
      car.driver = {} as never;
      car.reversing = true;
      const v = view(kind);
      v.bind(car);
      v.sync(car, 1 / 60, 0, 0);
      const out: LampGlow[] = [];
      const n = v.lampWorldPositions(out);
      const glows = out.slice(0, n).filter((g) => g.kind === 'reverse');
      expect(glows.length, kind).toBe(2);
      expect(glows[0]!.x, kind).toBeCloseTo(-glows[1]!.x, 1);
      const tail = carModel(kind)!.tail;
      for (const g of glows) {
        expect(g.halfW! * 2, kind).toBeLessThan(tail[0]!.size[0] / 2);
        expect(Math.abs(g.x), kind).toBeLessThan(Math.abs(tail[0]!.at.x) + 0.02);
      }
      car.reversing = false;
      v.sync(car, 1 / 60, 0, 0);
      expect(out.slice(0, v.lampWorldPositions(out)).some((g) => g.kind === 'reverse'), kind).toBe(false);
      // The right indicator, at noon's exposure and at a shaded street's at dusk: the same to the camera.
      const shown = [1, 3].map((e) => {
        setLampExposure(e);
        v.signals.update = () => {};
        v.signals.lit = (side) => side === 1;
        v.sync(car, 1 / 60, 0, 0);
        return lampOf(mesh(v, 'exterior').material as THREE.Material, LAMP_ID.tailRight)[2] * e;
      });
      setLampExposure(1);
      expect(shown[1], kind).toBeCloseTo(shown[0]!, 4);
      expect(shown[0]!, kind).toBeLessThan(1.6);
    }
  });
});
