// The cars' doors: cut out of the body while they stand open (render/carDoors.ts, VehicleView.setDoors), and the people who
// go through them (render/people/boarding.ts).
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
import { DOOR_OPEN, doorKit } from '../../src/render/carDoors';
import { CrowdView } from '../../src/render/crowd';
import { Boarding, busAisle, CLIMBS } from '../../src/render/people/boarding';
import { lampOf } from '../../src/render/vehicleLamps';
import { PART_LAYER } from '../../src/render/vehicleBatches';
import { carModel } from '../../src/render/vehicleModels';
import { VehicleView } from '../../src/render/vehicleView';
import { playerAppearance } from '../../src/sim/appearance';
import { Character, Vehicle } from '../../src/sim/entities';
import type { VehicleKind } from '../../src/sim/specs';

const KINDS = ['sedan', 'taxi', 'police', 'compact', 'sports', 'muscle', 'pickup', 'van', 'ambulance', 'swat', 'firetruck'] as const satisfies readonly VehicleKind[];
// (The fire engine's crew doors are drawn shut: it seats two, and only seats 2 and 3 use a second door.)
const FOUR: ReadonlySet<VehicleKind> = new Set(['sedan', 'taxi', 'police', 'compact']);
beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (e) => e.kind === 'vehicle' });
});
afterAll(() => unloadAssets());

const DT = 1 / 60;

function view(kind: VehicleKind): { v: Vehicle; view: VehicleView } {
  const v = new Vehicle(1, kind, 0, 0, 0, 0, 0xb03a2e);
  const view = new VehicleView(kind);
  view.bind(v);
  view.sync(v, DT, 0, 0);
  return { v, view };
}
const own = (view: VehicleView): THREE.Mesh[] => ['body', 'exterior', 'glass'].map((n) => view.group.children.find((o) => o.name === n) as THREE.Mesh);
const hung = (view: VehicleView): THREE.Group[] => view.group.children.filter((o): o is THREE.Group => o.name === 'door' && !(o instanceof THREE.Mesh));
const drawn = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

describe('doors', () => {
  it('omits batched parts for the draw and restores the model through doors, distant detail and reuse', () => {
    const { view: w } = view('police');
    const draw = (doors: number) => {
      const model = w.group.children;
      const state = model.map((o) => [o.id, o.visible]);
      const direct = model.filter((o) => !o.layers.isEnabled(PART_LAYER));
      expect(model.length - direct.length).toBeGreaterThan(8);
      w.hideParts(true);
      w.group.updateMatrixWorld(true);
      expect(w.group.children.map((o) => o.id)).toEqual(direct.map((o) => o.id));
      expect(hung(w)).toHaveLength(doors);
      expect(model.every((o) => o.parent === w.group)).toBe(true);
      w.hideParts(false);
      expect(w.group.children).toBe(model);
      expect(model.map((o) => [o.id, o.visible])).toEqual(state);
    };
    draw(0);
    w.setDoors([{ k: 0, side: 1, angle: 1 }]);
    draw(1);
    w.setDistant(true, true);
    draw(0);
    w.setDistant(false);
    w.setDoors([{ k: 0, side: -1, angle: 0.5 }]);
    draw(1);
    w.release();
    const replacement = new Vehicle(2, 'police', 2, 0, 5, Math.PI, 0x2c5f94);
    w.bind(replacement);
    w.sync(replacement, DT, 0, 0);
    draw(0);
  });

  it('every car with hinged doors has them on both sides, whole on the car while shut', () => {
    for (const kind of KINDS) {
      const { view: w } = view(kind);
      const before = own(w).map((m) => m.geometry);
      const whole = before.map(drawn);
      for (const k of FOUR.has(kind) ? [0, 1] : [0]) {
        for (const side of [1, -1] as const) {
          w.setDoors([{ k, side, angle: 1 }]);
          const [door] = hung(w);
          expect(door, `${kind} door ${k} ${side}`).toBeDefined();
          // Every triangle is on the car or on its door, and the door has its paint, its fittings and its pane.
          const left = own(w).map((m) => drawn(m.geometry));
          const mine = (door!.children as THREE.Mesh[]).slice(0, 3).map((m) => drawn(m.geometry));
          left.forEach((n, i) => {
            expect(n + mine[i]!, `${kind} part ${i}`).toBe(whole[i]);
            expect(mine[i], `${kind} door ${k} part ${i}`).toBeGreaterThan(0);
          });
          // The door is where doors are: over the sill, under the roof, on its own side, a metre or so long.
          const box = new THREE.Box3();
          const rim = door!.children.at(-1) as THREE.Mesh;
          box.setFromBufferAttribute(rim.geometry.getAttribute('position') as THREE.BufferAttribute);
          expect(Math.min(box.min.x * side, box.max.x * side), kind).toBeGreaterThan(0.5);
          expect(box.max.z - box.min.z, kind).toBeGreaterThan(0.6);
          expect(box.max.z - box.min.z, kind).toBeLessThan(1.8);
          // Open, its free edge stands out from the car.
          const place = doorKit(carModel(kind)!, k, side)!.place;
          const edge = new THREE.Vector3(side * place.outX, place.beltY, place.rearZ).applyMatrix4(door!.matrix);
          expect(edge.x * side, kind).toBeGreaterThan(place.outX + 0.4);
          w.setDoors([]);
          expect(own(w).map((m) => m.geometry)).toEqual(before);
          expect(hung(w)).toHaveLength(0);
        }
      }
    }
  });

  it('two doors open at once; a bus opens the two leaves of its front door, on the kerb side, and a tractor its cab', () => {
    const { view: w } = view('police');
    const whole = own(w).map((m) => drawn(m.geometry));
    w.setDoors([{ k: 0, side: 1, angle: 1 }, { k: 0, side: -1, angle: 0.5 }]);
    expect(hung(w)).toHaveLength(2);
    own(w).forEach((m, i) => expect(drawn(m.geometry) + hung(w).reduce((a, d) => a + drawn((d.children[i] as THREE.Mesh).geometry), 0)).toBe(whole[i]));
    const { view: b } = view('bus');
    b.setDoors([{ k: 0, side: -1, angle: 1.5 }, { k: 1, side: -1, angle: 1.5 }]);
    const ahead: number[] = [];
    for (const [i, leaf] of hung(b).entries()) {
      // Each stands out from the kerb side, at its own end of the doorway.
      const place = doorKit(carModel('bus')!, i, -1)!.place;
      const edge = new THREE.Vector3(-place.outX, 1, place.rearZ).applyMatrix4(leaf.matrix);
      expect(edge.x).toBeLessThan(-place.outX - 0.3);
      ahead.push(edge.z);
      expect(drawn((leaf.children[1] as THREE.Mesh).geometry)).toBeGreaterThan(20);
    }
    expect(ahead[0]! - ahead[1]!).toBeGreaterThan(0.7);
    // Cut clean: nothing of a leaf reaches past its hinge or out of its doorway.
    for (const [i, leaf] of hung(b).entries()) {
      const place = doorKit(carModel('bus')!, i, -1)!.place;
      const [z0, z1] = [Math.min(place.hingeZ, place.rearZ) - 0.07, Math.max(place.hingeZ, place.rearZ) + 0.07];
      for (const m of leaf.children as THREE.Mesh[]) {
        const at = m.geometry.getAttribute('position');
        for (const v of m.geometry.index?.array ?? []) expect(at.getZ(v) > z0 && at.getZ(v) < z1, `${i} ${at.getZ(v)}`).toBe(true);
      }
    }
    const { view: t } = view('tractor');
    t.setDoors([{ k: 0, side: 1, angle: 1.8 }]);
    expect(hung(t)).toHaveLength(1);
    expect(drawn((hung(t)[0]!.children[2] as THREE.Mesh).geometry)).toBeGreaterThan(0);
  });

  it('a dented door opens with its dents, and a new dent, a far view and the pool shut it', () => {
    const { v, view: w } = view('sedan');
    v.dents.push({ lx: 0.9, ly: 0.6, lz: 0.4, nx: -1, nz: 0, depth: 0.12 } as Vehicle['dents'][number]);
    v.dentVersion++;
    w.sync(v, DT, 0, 0);
    const bent = own(w)[0]!.geometry;
    w.setDoors([{ k: 0, side: 1, angle: 1 }]);
    const door = hung(w)[0]!.children[0] as THREE.Mesh;
    expect(door.geometry.getAttribute('position')).toBe(bent.getAttribute('position'));
    v.dentVersion++;
    w.sync(v, DT, 0, 0);
    expect(hung(w)).toHaveLength(0);
    w.setDoors([{ k: 0, side: 1, angle: 1 }]);
    w.setDistant(true);
    expect(hung(w)).toHaveLength(0);
    w.setDoors([{ k: 0, side: 1, angle: 1 }]);
    expect(hung(w)).toHaveLength(0);
    w.setDistant(false);
    w.setDoors([{ k: 0, side: 1, angle: 1 }]);
    w.release();
    expect(hung(w)).toHaveLength(0);
  });
});

describe('getting in and out', () => {
  const person = (over: Record<string, unknown>): Character => ({ id: 5, state: 'normal', pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0, seat: 0, vehicle: null, enterTarget: null, aiming: false, shotTimer: 0, removed: false, ...over }) as unknown as Character;

  /** The most the front left door stood open over the steps, how long someone was on his way, and the door at the end. */
  function play(steps: number, b: Boarding, c: Character, w: VehicleView, each: (i: number) => void) {
    let [most, busy, last] = [0, 0, 0];
    for (let i = 0; i < steps; i++) {
      each(i);
      b.begin(DT);
      const p = b.follow(c, 0, 0);
      b.end();
      if (p) {
        busy++;
        for (const n of [p.hips, p.inner, p.outer]) expect(n >= 0 && n <= 1).toBe(true);
      }
      const door = hung(w)[0];
      last = door ? Math.abs(Math.asin(door.matrix.elements[8]!)) : 0;
      most = Math.max(most, last);
    }
    return { most, busy, last };
  }

  it('left open by a driver who ran for it, it stands open with nobody by it, and shuts for the next one or at speed', () => {
    const { v, view: w } = view('sedan');
    const b = new Boarding();
    b.cars = [v];
    const c = person({ pos: { x: 30, y: 0, z: 0 } });
    v.doorOpen = true;
    const open = play(60, b, c, w, () => {});
    expect(open.busy).toBe(0);
    expect(open.last).toBeGreaterThan(0.8);
    v.speed = 9;
    expect(play(40, b, c, w, () => {}).last).toBe(0);
    v.speed = 0;
    expect(play(40, b, c, w, () => {}).last).toBeGreaterThan(0.8);
    v.doorOpen = false;
    expect(play(40, b, c, w, () => {}).last).toBe(0);
  });

  it('unloads through a clear bus entrance from frame one, with the step out and the courtesy lights on', () => {
    const { v, view: w } = view('bus');
    const b = new Boarding();
    b.cars = [v];
    v.driver = person({ state: 'inVehicle', vehicle: v });
    v.doorOpen = true;
    w.sync(v, DT, 0, 1);
    b.begin(DT);
    b.end();
    w.group.updateMatrixWorld(true);
    const leaves = hung(w);
    expect(leaves).toHaveLength(2);
    const frames = w.group.children.filter((o): o is THREE.Mesh => o.name === 'door' && o instanceof THREE.Mesh);
    const entry = [...own(w), ...leaves, ...frames];
    // A passenger fits between the open flaps. No fixed divider where the leaves meet when shut.
    for (const y of [0.55, 1.3, 2]) {
      const ray = new THREE.Raycaster(w.group.localToWorld(new THREE.Vector3(-1.2, y, 4.47)), new THREE.Vector3(0, 0, 1), 0, 0.62);
      expect(ray.intersectObjects(entry)).toHaveLength(0);
    }
    for (const [, x, y, z] of [CLIMBS.bus.ahead[1]!, CLIMBS.bus.behind[1]!]) {
      const ray = new THREE.Raycaster(w.group.localToWorld(new THREE.Vector3(-x, 1, z)), new THREE.Vector3(0, -1, 0));
      expect(1 - ray.intersectObjects(entry)[0]!.distance).toBeCloseTo(y, 2);
    }
    const fittings = own(w)[1]!.material as THREE.Material;
    expect(lampOf(fittings, 0)[0]).toBeGreaterThan(0);
    for (const m of frames) {
      expect(m.material).toBe(fittings);
      expect(m.geometry.getAttribute('lamp').array).toContain(-1);
    }
    // Do not pull out corners of the dashboard or the floor with either flap.
    for (const leaf of leaves) {
      const g = (leaf.children[1] as THREE.Mesh).geometry;
      const p = g.getAttribute('position');
      expect(Math.max(...Array.from(g.index!.array, (i) => p.getX(i)))).toBeLessThan(-1.23);
    }
    v.driver = null;
    w.sync(v, DT, 0, 1);
    expect(lampOf(fittings, 0)[0]).toBe(0);
    v.doorOpen = false;
    for (let i = 0; i < 25; i++) {
      b.begin(DT);
      b.end();
    }
    expect(w.group.children.some((c) => c.name === 'door')).toBe(false);
  });

  it('opens both leaves gradually at an ordinary stop and tests rear clearance on the pavement side', () => {
    const { v, view: w } = view('bus');
    const b = new Boarding();
    b.cars = [v];
    const cues: string[] = [];
    b.onBusDoor = (_bus, cue) => cues.push(cue);
    v.atStop = 0;
    const c = person({});
    const first = play(7, b, c, w, () => {}).last;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.7);
    expect(hung(w)).toHaveLength(2);
    expect(play(18, b, c, w, () => {}).last).toBeCloseTo(1.5);
    v.atStop = -1;
    play(25, b, c, w, () => {});
    expect(hung(w)).toHaveLength(0);
    expect(cues).toEqual(['open', 'close', 'latch']);
    v.atStop = 1;
    b.blocked = (x, _y, z) => x < -1.6 && z < 4.55;
    play(25, b, c, w, () => {});
    const [front, rear] = hung(w).map((d) => Math.abs(Math.asin(d.matrix.elements[8]!)));
    expect(front).toBeCloseTo(1.5);
    expect(rear).toBeLessThan(1.3);
  });

  it('turns passengers down the aisle after the climb and back towards the kerb on the way out', () => {
    const { v } = view('bus');
    v.atStop = 0;
    for (const boarding of [true, false]) {
      const b = new Boarding();
      b.cars = [v];
      const c = person({ pos: { x: -1.8, y: 0, z: 4.76 }, heading: boarding ? Math.PI / 2 : -Math.PI / 2 });
      // StreetLife.seatIn gives a passenger a temporary seat number, without a chair in the doorway.
      const seat = { vehicle: v, seat: 1, state: 'inVehicle' };
      if (!boarding) Object.assign(c, seat);
      b.begin(DT);
      b.follow(c, 0, 0);
      b.end();
      Object.assign(c, boarding ? seat : { vehicle: null, seat: 0, state: 'normal' });
      const walk = [];
      for (let i = 0; i < (boarding ? 136 : 90); i++) {
        b.begin(DT);
        const p = b.follow(c, 0, 0);
        b.end();
        const step = p && busAisle(v, p);
        if (step) walk.push(step);
      }
      expect(walk.length).toBeGreaterThan(30);
      const sill = walk[boarding ? 0 : walk.length - 1]!;
      const aisle = walk[boarding ? walk.length - 1 : 0]!;
      expect(sill.x).toBeLessThan(-0.49);
      expect(sill.z).toBeGreaterThan(4.6);
      expect(Math.sign(sill.vx)).toBe(boarding ? 1 : -1);
      expect(Math.abs(aisle.x)).toBeLessThan(0.1);
      expect(aisle.z).toBeLessThan(3.85);
      expect(Math.sign(aisle.vz)).toBe(boarding ? -1 : 1);
      expect(aisle.y).toBe(0.44);
    }
  });

  it('keeps the driver in view from the kerb when only the front of the bus is in shot', () => {
    const { v } = view('bus');
    const c = new Character(9, 'civilian', 0, 0, 0, playerAppearance(0, 'Lee'));
    v.driver = c;
    c.vehicle = v;
    c.state = 'inVehicle';
    const crowd = new CrowdView();
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 180);
    camera.position.set(-4.48, 1.18, 4.15);
    for (const [z, visible] of [[4.75, 1], [-4.75, 0]] as const) {
      camera.lookAt(-1.3, 1.18, z);
      camera.updateMatrixWorld();
      crowd.view(camera, 1080, 0);
      crowd.sync([c], camera.position.x, camera.position.z, DT);
      expect(crowd.drawnHeads()).toHaveLength(visible);
    }
  });

  it('in: up to the door, which opens and shuts again, within two seconds of the simulation seating him', () => {
    const { v, view: w } = view('sedan');
    const b = new Boarding();
    const c = person({ state: 'entering', enterTarget: v, pos: { x: 3.4, y: 0, z: 0.35 } });
    const at = v.halfW + 0.55;
    const r = play(170, b, c, w, (i) => {
      c.pos.x = Math.max(at, c.pos.x - 7 * DT);
      if (i === 40) Object.assign(c, { state: 'inVehicle', vehicle: v, enterTarget: null, pos: { ...v.pos } });
    });
    expect(r.most).toBeGreaterThan(DOOR_OPEN - 0.3);
    expect(r.last).toBe(0);
    expect(r.busy).toBeLessThan(40 + 110);
    expect(b.follow(c, 0, 0)).toBeNull();
  });

  it('out: the door opens and shuts behind him; one who walks off is on his feet at once', () => {
    for (const speed of [0, 4]) {
      const { v, view: w } = view('sedan');
      const b = new Boarding();
      const c = person({ state: 'inVehicle', vehicle: v });
      const r = play(150, b, c, w, (i) => {
        if (i === 5) Object.assign(c, { state: 'normal', vehicle: null, speed, pos: { x: v.halfW + 0.7, y: 0, z: 0.3 } });
        if (i > 5) c.pos.z -= speed * DT;
      });
      expect(r.most).toBeGreaterThan(0.6);
      expect(r.last).toBe(0);
      expect(r.busy).toBeLessThan(speed ? 30 : 85);
    }
  });

  it('up into a bus by its front door from either side of it, and into a tractor and down again', () => {
    for (const [kind, from] of [['bus', -2.4], ['bus', 2.4], ['tractor', 2.2]] as const) {
      const { v, view: w } = view(kind);
      const b = new Boarding();
      const c = person({ state: 'entering', enterTarget: v, pos: { x: from, y: 0, z: 0.35 } });
      let near = Infinity;
      const at = Math.sign(from) * (v.halfW + 0.55);
      const r = play(300, b, c, w, (i) => {
        c.pos.x = from > 0 ? Math.max(at, c.pos.x - 7 * DT) : Math.min(at, c.pos.x + 7 * DT);
        if (i === 30) Object.assign(c, { state: 'inVehicle', vehicle: v, enterTarget: null, pos: { ...v.pos } });
        const p = (b as unknown as { passages: Map<Character, { walking: boolean; x: number; z: number }> }).passages.get(c);
        // Never through the bus on his way round it.
        if (p?.walking) {
          expect(Math.abs(p.x) > v.halfW || Math.abs(p.z) > v.halfL, `${kind} ${p.x} ${p.z}`).toBe(true);
          near = Math.hypot(p.x - Math.sign(kind === 'bus' ? -1 : 1) * 1.75, p.z - (kind === 'bus' ? 4.76 : -0.2));
        }
      });
      expect(near).toBeLessThan(0.4);
      expect(r.most).toBeGreaterThan(0.9);
      expect(r.last).toBe(0);
      expect(r.busy).toBeLessThan(300);
    }
    const { v, view: w } = view('tractor');
    const c = person({ state: 'inVehicle', vehicle: v });
    const r = play(170, new Boarding(), c, w, (i) => {
      if (i === 5) Object.assign(c, { state: 'normal', vehicle: null, pos: { x: v.halfW + 0.7, y: 0, z: 0.3 } });
    });
    expect(r.most).toBeGreaterThan(0.9);
    expect(r.last).toBe(0);
  });

  it('a door opens only as far as the car beside it lets it', () => {
    const { v, view: w } = view('sedan');
    const next = new Vehicle(2, 'sedan', v.halfW * 2 + 0.75, 0, 0, 0, 0xb03a2e);
    const b = new Boarding();
    b.cars = [v, next];
    const c = person({ state: 'inVehicle', vehicle: v });
    const r = play(80, b, c, w, (i) => {
      if (i === 5) Object.assign(c, { state: 'normal', vehicle: null, pos: { x: v.halfW + 0.45, y: 0, z: 0.3 } });
    });
    expect(r.most).toBeGreaterThan(0.2);
    expect(r.most).toBeLessThan(0.75);
  });
});
