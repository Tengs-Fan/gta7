// What a crash, a wall and the road leave on a car as drawn: loose panels (carPanels), scrapes and dirt (carWear), broken
// panes (carGlass), and all of it gone after a respray or a repair. The simulation knows none of it.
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
import { PANEL, panelAt, PANELS } from '../../src/render/carPanels';
import { carWear, LOOSE, wearOf } from '../../src/render/carWear';
import { carModel } from '../../src/render/vehicleModels';
import { setVehicleDetail, VehicleView } from '../../src/render/vehicleView';
import { Vehicle } from '../../src/sim/entities';
import { dentDepth } from '../../src/sim/crash';
import type { VehicleKind } from '../../src/sim/specs';

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (e) => e.kind === 'vehicle' });
});
afterAll(() => unloadAssets());

const DT = 1 / 60;
let nextId = 1;
function car(kind: VehicleKind = 'sedan'): Vehicle {
  return new Vehicle(nextId++, kind, 0, 0, 0, 0, 0x2c5f94);
}
/** A blow on the front (or rear) at `lx`, as deep as the simulation makes one at `speed` m/s. */
function hit(v: Vehicle, end: 1 | -1, lx: number, speed: number): void {
  v.dents.push({ lx, ly: 0.7, lz: end * v.halfL, nx: 0, nz: -end, depth: dentDepth(speed, v.spec.durability) });
  v.dentVersion++;
  v.health -= v.spec.health * 0.08;
}
function view(v: Vehicle): VehicleView {
  const w = new VehicleView(v.kind);
  w.bind(v);
  w.sync(v, DT, 0, 0);
  return w;
}
const part = (w: VehicleView, name: string): THREE.Mesh | undefined => w.group.children.find((o) => o.name === name) as THREE.Mesh | undefined;

describe('loose panels', () => {
  it('a side hit springs that side\'s door and mirror, a hard one tears them off; the piece is the car\'s own', () => {
    const v = car();
    const w = view(v);
    const side = (depth: number): void => {
      v.dents.push({ lx: v.halfW, ly: 0.6, lz: 0.2, nx: -1, nz: 0, depth });
      v.dentVersion++;
      w.sync(v, DT, 0, 0);
    };
    side(0.24);
    const wear = carWear(v);
    expect(wear.panel[PANEL.doorL]).toBe(LOOSE.loose);
    expect([PANEL.doorR, PANEL.mirrorR].map((id) => wear.panel[id])).toEqual([LOOSE.fast, LOOSE.fast]);
    side(0.4);
    expect([PANEL.doorL, PANEL.mirrorL].map((id) => wear.panel[id])).toEqual([LOOSE.gone, LOOSE.gone]);
    expect(wear.takeShed()).toEqual(expect.arrayContaining([PANEL.doorL, PANEL.mirrorL]));
    const door = w.shedPiece(PANEL.doorL)!;
    const size = door.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(door.at.x).toBeGreaterThan(0.5);
    expect(size.z).toBeGreaterThan(0.8);
    expect(size.z).toBeLessThan(1.9);
    expect(size.y).toBeGreaterThan(0.5);
    const mirror = w.shedPiece(PANEL.mirrorL)!.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(Math.max(mirror.x, mirror.y, mirror.z)).toBeLessThan(0.5);
  });

  it('reads a tapered lid in either direction and keeps its seam and grille on the body', () => {
    const lines = {
      bonnet: { side: [[0.5, 2], [1, 1]], edge: [[0, 1], [1, 0.5]], hinge: [1, 1] },
      boot: { side: [[0.5, -2], [1, -1]], edge: [[1, 0.5], [0, 1]], hinge: [1, -1] },
      front: [[0, 0.7, 2], [1, 0.7, 1.8]],
      grille: [0.3, 0.4],
    } as const;
    for (const end of [1, -1]) {
      const lid = end === 1 ? PANEL.bonnet : PANEL.boot;
      expect(panelAt(lines, -0.74, 1, end * 1.5)).toBe(lid);
      expect(panelAt(lines, 0.75, 1, end * 1.5)).toBe(PANEL.body);
      expect(panelAt(lines, 0.25, 0.876, end * 2)).toBe(lid);
      expect(panelAt(lines, 0.25, 0.875, end * 2)).toBe(PANEL.body);
    }
    expect(panelAt(lines, 0.1, 0.6, 2)).toBe(PANEL.front);
    expect(panelAt(lines, 0.1, 0.6, 2, true)).toBe(PANEL.body);
  });

  it.each([false, true].flatMap(close => [false, true].map(electric => ({ close, electric }))))('shares exact undamaged meshes across tiers and releases only the crashed copy (close=$close, electric=$electric)', ({ close, electric }) => {
    setVehicleDetail(false);
    const base = car();
    base.isElectric = electric;
    const plain = view(base);
    plain.setClose(close);
    setVehicleDetail(true);
    try {
      const v = car();
      v.isElectric = electric;
      const high = view(v);
      high.setClose(close);
      expect(part(plain, 'glass')!.geometry.hasAttribute('glassTop')).toBe(false);
      expect(part(high, 'glass')!.geometry.hasAttribute('glassTop')).toBe(true);
      const parts = ['body', 'exterior'].map((name) => {
        const shared = part(plain, name)!.geometry;
        expect(part(high, name)!.geometry).toBe(shared);
        const position = shared.getAttribute('position');
        const ref = new THREE.BufferGeometry().setAttribute('position', position);
        ref.computeBoundingBox();
        ref.computeBoundingSphere();
        expect(shared.boundingBox).toEqual(ref.boundingBox);
        expect(shared.boundingSphere).toEqual(ref.boundingSphere);
        return { name, shared, before: position.array.slice() };
      });
      hit(v, 1, 0, 25);
      high.sync(v, DT, 0, 0);
      const disposed = vi.fn();
      const lostShared = vi.fn();
      for (const { name, shared } of parts) {
        const copy = part(high, name)!.geometry;
        expect(copy.uuid).not.toBe(shared.uuid);
        expect(copy.getAttribute('aPanel')).toBe(shared.getAttribute('aPanel'));
        copy.addEventListener('dispose', disposed);
        shared.addEventListener('dispose', lostShared);
      }
      high.release();
      expect(disposed).toHaveBeenCalledTimes(parts.length);
      expect(lostShared).not.toHaveBeenCalled();
      for (const { name, shared, before } of parts) {
        shared.removeEventListener('dispose', lostShared);
        expect(part(high, name)!.geometry).toBe(shared);
        expect(part(plain, name)!.geometry).toBe(shared);
        expect(shared.getAttribute('position').array.every((x, i) => x === before[i])).toBe(true);
      }
    } finally {
      setVehicleDetail(false);
    }
  });

  it('every car model has bumpers to lose, and every one with a bonnet or a boot lid has triangles on it', () => {
    for (const kind of ['sedan', 'compact', 'sports', 'muscle', 'pickup', 'police', 'van', 'ambulance', 'swat', 'bus', 'tractor', 'firetruck'] as const) {
      const lines = carModel(kind)!.panels;
      expect(lines, kind).not.toBeNull();
      // (Some bumpers are bare plastic or a steel step: the fittings'.)
      const shown = view(car(kind));
      const count = new Array<number>(PANELS).fill(0);
      for (const name of ['body', 'exterior']) {
        const ids = part(shown, name)!.geometry.getAttribute('aPanel');
        for (let i = 0; i < ids.count; i += 3) count[ids.getX(i)]!++;
      }
      if (lines!.bonnet) expect(count[PANEL.bonnet], `${kind} bonnet`).toBeGreaterThan(20);
      if (lines!.boot) expect(count[PANEL.boot], `${kind} boot`).toBeGreaterThan(20);
      if (lines!.front?.length) expect(count[PANEL.front], `${kind} front`).toBeGreaterThan(20);
      if (lines!.rear?.length) expect(count[PANEL.rear], `${kind} rear`).toBeGreaterThan(20);
      // The cabin and the flanks stay put.
      expect(count[0]!, kind).toBeGreaterThan(count.slice(1).reduce((a, b) => a + b, 0) * 0.6);
    }
  });

  it('a parking knock loosens nothing, a crash hangs the bumper by its other end, more tear it and the bonnet off', () => {
    for (let k = 0; k < 20; k++) {
      const v = car();
      const w = carWear(v);
      hit(v, 1, 0.5, 8);
      w.follow();
      expect(w.open, 'after a knock at 29 km/h').toBe(false);
    }
    const v = car();
    const w = carWear(v);
    hit(v, 1, 0.5, 25);
    w.follow();
    expect(w.panel[PANEL.front]).toBe(LOOSE.loose);
    expect(w.held[PANEL.front], 'hit on the left, held on the right').toBe(-1);
    expect(w.panel[PANEL.rear]).toBe(LOOSE.fast);
    expect(w.takeShed()).toEqual([]);
    for (const x of [0, -0.6, 0.7]) hit(v, 1, x, 36);
    w.follow();
    expect([...w.takeShed()].sort()).toEqual([PANEL.bonnet, PANEL.front]);
    expect(w.takeShed(), 'told once').toEqual([]);
    expect(w.panel[PANEL.boot]).toBe(LOOSE.fast);
  });

  it('what lies behind loose panels is one more mesh, there only while a panel is loose', () => {
    const v = car();
    const w = view(v);
    const meshes = (): number => {
      let n = 0;
      w.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) n++; });
      return n;
    };
    const whole = meshes();
    hit(v, 1, 0.5, 30);
    w.sync(v, DT, 0, 0);
    expect(part(w, 'inside')?.visible).toBe(true);
    expect(meshes()).toBeLessThanOrEqual(whole + 1);
    v.dents.length = 0;
    v.dentVersion++;
    v.health = v.spec.health;
    w.sync(v, DT, 0, 0);
    expect(part(w, 'inside')?.visible ?? false, 'repaired').toBe(false);
  });
});

describe('scrapes and dirt', () => {
  it('a wall along the left marks the left, behind the contact, and nothing else', () => {
    const v = car();
    const w = carWear(v);
    v.vel.z = 12;
    for (let i = 0; i < 15; i++) w.scrape(v.halfW, 0, 12);
    const face = (f: number): number[] => Array.from({ length: w.cells.length / 4 }, (_, i) => w.cells[i * 4 + f]!);
    const left = face(0);
    const half = left.length / 2;
    const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);
    expect(sum(left.slice(0, half))).toBeGreaterThan(2 * sum(left.slice(half)));
    for (const f of [1, 2, 3]) expect(sum(face(f))).toBe(0);
    expect(w.marked(0)).toBe(true);
  });

  it('tracks dust a car, wet ones muddy it, rain washes both off; paving does neither', () => {
    const w = carWear(car());
    const drive = (s: number, loose: boolean, wet: number, rain: number): void => {
      for (let t = 0; t < s; t += 0.1) w.soil(0.1, 20, loose, wet, rain, false);
    };
    drive(60, false, 0, 0);
    expect([w.dust, w.mud]).toEqual([0, 0]);
    drive(20, true, 0, 0);
    expect(w.dust).toBeGreaterThan(0.5);
    drive(10, true, 0.8, 0);
    expect(w.mud).toBeGreaterThan(0.5);
    drive(120, false, 1, 1);
    expect(w.dust).toBe(0);
    expect(w.mud).toBe(0);
  });
});

describe('as good as new', () => {
  it.each(['respray', 'repair'] as const)('a %s takes the scrapes and the dirt off and puts every panel and pane back', (how) => {
    const v = car();
    const w = view(v);
    const state = carWear(v);
    const fresh = part(w, 'body')!.material;
    const glass = part(w, 'glass')!.material;
    for (const x of [0.6, 0, -0.6]) hit(v, 1, x, 36);
    v.vel.z = 10;
    state.scrape(v.halfW, 0, 12);
    for (let i = 0; i < 100; i++) state.soil(0.1, 20, true, 0, 0, false);
    w.sync(v, DT, 0, 0);
    expect(state.open).toBe(true);
    expect(part(w, 'body')!.material).not.toBe(fresh);
    expect(part(w, 'glass')!.material).not.toBe(glass);
    const broken = part(w, 'glass')!;
    w.hideParts(true);
    expect(part(w, 'glass')).toBe(broken);
    expect(part(w, 'inside')?.visible).toBe(true);
    w.hideParts(false);
    // (Both leave full health and no dents; the spray shop always picks another colour.)
    v.dents.length = 0;
    v.dentVersion++;
    v.health = v.spec.health;
    if (how === 'respray') v.color = 0xb03a2e;
    w.sync(v, DT, 0, 0);
    expect(state.open).toBe(false);
    expect(state.hurt).toBe(false);
    expect([state.dust, state.mud]).toEqual([0, 0]);
    expect(part(w, 'glass')!.material).toBe(glass);
    w.hideParts(true);
    expect(part(w, 'glass')!.material).toBe(glass);
    expect(part(w, 'inside')?.visible ?? false).toBe(false);
    w.hideParts(false);
    if (how === 'repair') expect(part(w, 'body')!.material).toBe(fresh);
  });

  it.each([['High', true], ['Medium', false]] as const)('eight blows and a wall show on the drawn body on %s, also after it was far and came near, on a view used before', (_, high) => {
    setVehicleDetail(high);
    try {
      // (As in the game: a view from the pool, warmed up, that has drawn another wreck.)
      const w = new VehicleView('sedan');
      w.warmWear();
      const last = car();
      w.bind(last);
      hit(last, 1, 0, 30);
      w.sync(last, DT, 0, 0);
      w.release();
      const v = car();
      w.bind(v);
      w.sync(v, DT, 0, 0);
      const whole = part(w, 'body')!.geometry;
      for (const [end, lx] of [[1, -0.6], [-1, 0.55], [1, 0], [-1, 0.1], [1, 0.6], [-1, -0.6], [1, 0.3], [-1, 0.3]] as const) hit(v, end, lx * v.halfW, 17);
      for (let i = 0; i < 15; i++) carWear(v).scrape(v.halfW, 1, 12);
      const drawn = (when: string): void => {
        w.sync(v, DT, 0, 0);
        const body = part(w, 'body')!;
        expect((body.material as THREE.Material).name, when).toBe('vehicle-paint-worn');
        const u = wearOf(body.material as THREE.Material);
        expect(u.dentCount.value, when).toBe(8);
        expect(Math.max(...u.wearCells.value), when).toBeGreaterThan(0.3);
        const rest = body.geometry.getAttribute('aRest').array;
        const at = body.geometry.getAttribute('position').array;
        let most = 0;
        for (let i = 0; i < at.length; i++) most = Math.max(most, Math.abs(at[i]! - rest[i]!));
        expect(body.geometry, when).not.toBe(whole);
        expect(most, when).toBeGreaterThan(0.05);
      };
      drawn('at once');
      drawn('a frame later');
      w.setDistant(true);
      w.sync(v, DT, 0, 0);
      w.setDistant(false);
      drawn('near again');
    } finally {
      setVehicleDetail(false);
    }
  });

  it('a view passed on to another car shows none of the last one\'s wear', () => {
    const v = car();
    const w = view(v);
    for (const x of [0.6, 0, -0.6]) hit(v, 1, x, 36);
    w.sync(v, DT, 0, 0);
    w.release();
    const next = car();
    w.bind(next);
    w.sync(next, DT, 0, 0);
    expect((part(w, 'body')!.material as THREE.Material).name).not.toBe('vehicle-paint-worn');
    expect((part(w, 'glass')!.material as THREE.Material).name).not.toContain('broken');
    expect(part(w, 'inside')?.visible ?? false).toBe(false);
  });
});
