// Round 10, the working vehicles: the bus, fire engine, ambulance, riot van and tractor drawn with their own detail near
// on High (main's version on Medium, Low and far), the cruisers' low light bars, and the kinds of wheel rim.

import * as THREE from 'three';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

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
import { VehiclePartBatches } from '../../src/render/vehicleBatches';
import { alloyGeometry, TYRE_CAP } from '../../src/render/vehicleDetails';
import { BUS_ROUTES, DUAL_REAR, hasDetail, rimGeometry, rimKindOf, routeOf } from '../../src/render/vehicleService';
import { cabinLayout, LAMP_LENS, setVehicleDetail, VehicleView } from '../../src/render/vehicleView';
import { Vehicle } from '../../src/sim/entities';
import { likeOf, VEHICLE_SPECS, type VehicleKind } from '../../src/sim/specs';

const KINDS = (Object.keys(VEHICLE_SPECS) as VehicleKind[]).filter((k) => VEHICLE_SPECS[k].class === 'car');
const DETAILED: VehicleKind[] = ['bus', 'firetruck', 'ambulance', 'swat', 'tractor'];

// (Since the cars have models of their own, m3_cars_models tests those; the first two suites here test the procedural bodies
// drawn when a model did not load, the third the gear on the models.)
beforeAll(() => setVehicleDetail(true));
afterEach(() => setVehicleDetail(true));

const tris = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
const mesh = (v: VehicleView, name: string): THREE.Mesh => v.group.getObjectByName(name) as THREE.Mesh;

/** A view of `kind`, bound to a fresh vehicle and synced once (it takes the version the detail switch asks for). */
function view(kind: VehicleKind, id = 1): { v: Vehicle; view: VehicleView } {
  const view = new VehicleView(kind);
  const v = new Vehicle(id, kind, 0, 0, 0, 0, 0xb03a2e);
  view.bind(v);
  view.sync(v, 1 / 60, 0, 0);
  view.group.updateMatrixWorld(true);
  return { v, view };
}

/** The triangles a view draws, by part (what is visible: the version shown, its gear, a dual's inner tyres; a near car's lamp lenses are faces of its fittings). */
function drawn(view: VehicleView): Record<'body' | 'glass' | 'exterior' | 'wheels' | 'parts' | 'boxes', number> {
  const out = { body: 0, glass: 0, exterior: 0, wheels: 0, parts: 0, boxes: 0 };
  view.group.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh) || o.name === 'shadow' || o.name === 'distant-vehicle' || o.name === 'lamp') return;
    if (o.name === 'body' || o.name === 'glass' || o.name === 'exterior') out[o.name] += tris(o.geometry);
    else if (o.name.startsWith('tire') || o.name === 'rim') out.wheels += tris(o.geometry);
    else if (o.geometry instanceof THREE.BoxGeometry) out.boxes += 12;
    else out.parts += tris(o.geometry);
  });
  return out;
}
const total = (d: Record<string, number>): number => Object.entries(d).reduce((a, [k, n]) => a + (k === 'dented' ? 0 : n), 0);
/** Vertices a dent bends and uploads: the body, glass and fittings. */
const dentedVertices = (view: VehicleView): number => ['body', 'glass', 'exterior'].reduce((n, name) => n + mesh(view, name).geometry.getAttribute('position').count, 0);

/**
 * main (1345d62) per kind: body, glass and fittings triangles, the four wheels' and the other parts' (lenses, roof gear)
 * that a near view draws, and the vertices a dent bends.
 */
const MAIN: Readonly<Record<string, { body: number; glass: number; exterior: number; wheels: number; parts: number; boxes: number; dented: number }>> = {
  compact: { body: 4903, glass: 354, exterior: 4510, wheels: 9792, parts: 1260, boxes: 0, dented: 29301 },
  sedan: { body: 6430, glass: 460, exterior: 3478, wheels: 9792, parts: 1260, boxes: 0, dented: 31104 },
  taxi: { body: 6430, glass: 460, exterior: 3478, wheels: 9792, parts: 1260, boxes: 12, dented: 31104 },
  sports: { body: 6434, glass: 398, exterior: 3836, wheels: 9504, parts: 1260, boxes: 0, dented: 32004 },
  muscle: { body: 5379, glass: 412, exterior: 3486, wheels: 9504, parts: 1260, boxes: 0, dented: 27831 },
  pickup: { body: 6184, glass: 296, exterior: 6382, wheels: 9648, parts: 1260, boxes: 0, dented: 38586 },
  tractor: { body: 2606, glass: 730, exterior: 1358, wheels: 10848, parts: 1262, boxes: 12, dented: 14082 },
  van: { body: 4218, glass: 390, exterior: 3542, wheels: 9792, parts: 1260, boxes: 0, dented: 24450 },
  bus: { body: 4644, glass: 1368, exterior: 8640, wheels: 9792, parts: 1260, boxes: 0, dented: 43956 },
  police: { body: 6499, glass: 414, exterior: 4018, wheels: 9792, parts: 2528, boxes: 72, dented: 32793 },
  swat: { body: 3950, glass: 532, exterior: 2696, wheels: 9648, parts: 1260, boxes: 72, dented: 21534 },
  ambulance: { body: 3336, glass: 338, exterior: 2902, wheels: 9792, parts: 1260, boxes: 48, dented: 19728 },
  firetruck: { body: 3360, glass: 294, exterior: 9484, wheels: 9792, parts: 1260, boxes: 156, dented: 39414 },
};

describe('Medium and Low cost no more than main', () => {
  it('every working vehicle draws main\'s glass and no more triangles', () => {
    setVehicleDetail(false);
    const rows: string[] = [];
    for (const kind of [...DETAILED, 'van'] as VehicleKind[]) {
      const d = drawn(view(kind).view);
      const m = MAIN[kind]!;
      // (main drew its lamp lenses through the batches, 252 triangles each: now in the fittings.)
      rows.push(`${kind}: ${total(m)} -> ${total(d)}`);
      expect(d.glass, kind).toBe(m.glass);
      expect(total(d), kind).toBeLessThanOrEqual(total(m));
      expect(d.wheels, kind).toBeLessThanOrEqual(m.wheels);
    }
    console.log(`[r10 medium] ${rows.join('; ')}`);
  });

  it('the part batches draw one instanced draw fewer for them than for main\'s', () => {
    setVehicleDetail(false);
    for (const kind of [...DETAILED, 'police'] as VehicleKind[]) {
      const batches = new VehiclePartBatches();
      const list = [view(kind, 1), view(kind, 2)];
      batches.begin();
      for (const { view: w } of list) w.drawParts(batches);
      batches.end();
      // Tyres, rims, the shade under the cars and (with spec gear or a light bar) the box parts; the
      // tractor's big rear tyre and rim and its slow-moving-vehicle emblem's two shapes.
      expect(batches.counts.meshes, kind).toBe({ bus: 3, firetruck: 4, ambulance: 4, swat: 4, police: 4, tractor: 8 }[kind as string]);
      batches.dispose();
    }
  });
});

describe('High: the working vehicles\' near detail', () => {
  it('costs at most 60 % more triangles near, the same draws however many there are, and the far version is main\'s', () => {
    const rows: string[] = [];
    for (const kind of [...DETAILED, 'police'] as VehicleKind[]) {
      const near = view(kind);
      const d = total(drawn(near.view));
      const m = total(MAIN[kind]!);
      rows.push(`${kind} ${m} -> ${d} (${(((d - m) / m) * 100).toFixed(0)} %)`);
      expect(d / m, kind).toBeLessThanOrEqual(1.6);
      if (hasDetail(kind)) expect(d, kind).toBeGreaterThan(m * 0.95);
      // One more of a kind draws nothing more: its parts join the same instanced draws.
      const meshes = (n: number): number => {
        const batches = new VehiclePartBatches();
        const list = Array.from({ length: n }, (_, i) => view(kind, i + 1));
        batches.begin();
        for (const { view: w } of list) w.drawParts(batches);
        batches.end();
        const c = batches.counts.meshes;
        batches.dispose();
        return c;
      };
      // (The buses' destination signs are a draw per route shown: at most BUS_ROUTES.length, however many buses.)
      expect(meshes(12) - meshes(1), kind).toBeLessThanOrEqual(kind === 'bus' ? BUS_ROUTES.length - 1 : 0);
      // Far: the base body, glass and fittings, which Medium draws near.
      near.view.setDistant(true);
      setVehicleDetail(false);
      const base = view(kind).view;
      setVehicleDetail(true);
      // (The cruiser's body is a car's: rich at any distance.)
      if (hasDetail(kind)) for (const name of ['body', 'glass', 'exterior']) expect(mesh(near.view, name).geometry, `${kind} far ${name}`).toBe(mesh(base, name).geometry);
    }
    console.log(`[r10 high near triangles] ${rows.join('; ')}`);
  });

  it('a dent bends no more vertices on any of them than on the version Medium draws', () => {
    const rows: string[] = [];
    for (const kind of DETAILED) {
      setVehicleDetail(false);
      const base = dentedVertices(view(kind).view);
      setVehicleDetail(true);
      const n = dentedVertices(view(kind).view);
      rows.push(`${kind} ${base} -> ${n}`);
      expect(n, kind).toBeLessThanOrEqual(base);
    }
    console.log(`[r10 dented vertices] ${rows.join('; ')}`);
  });

  it('a dented vehicle shows its dents at once across a switch of version (far and back, and the tier)', () => {
    for (const kind of ['bus', 'police', 'sedan'] as VehicleKind[]) {
      const { v, view: w } = view(kind);
      v.dents.push({ lx: v.spec.width / 2, ly: v.spec.height * 0.35, lz: 0, nx: -1, nz: 0, depth: 0.2 } as never);
      v.dentVersion++;
      w.sync(v, 1 / 60, 0, 0);
      /** How far the body drawn is from the shared, unbent one of its version. */
      const bent = (): boolean => w.group.getObjectByName('body') !== undefined && mesh(w, 'body').geometry !== mesh(view(kind).view, 'body').geometry;
      expect(bent(), kind).toBe(true);
      // No sync between the switch and the next draw: the geometry worn is already bent.
      w.setDistant(true);
      w.setDistant(false);
      expect(bent(), `${kind} back near`).toBe(true);
      setVehicleDetail(false);
      w.drawParts(new VehiclePartBatches());
      expect(bent(), `${kind} on Medium`).toBe(true);
      setVehicleDetail(true);
    }
  });

  it('shows every rim\'s face past the tyre\'s disc (behind it the tyre hid it: a black disc in a ring)', () => {
    const ray = new THREE.Raycaster();
    // (The closed faces; the alloys are openwork, dark between their spokes.)
    for (const kind of KINDS.filter((k) => ['steel', 'hubcap', 'mag', 'tractor'].includes(rimKindOf(k)))) {
      const rim = new THREE.Mesh(rimGeometry(0.4, kind), new THREE.MeshBasicMaterial());
      let hidden = 0;
      for (let k = 0; k < 24; k++) {
        for (const r of [0.04, 0.1, 0.16, 0.22]) {
          const a = (k / 24) * Math.PI * 2 + 0.03;
          ray.set(new THREE.Vector3(1, r * Math.cos(a), r * Math.sin(a)), new THREE.Vector3(-1, 0, 0));
          const hit = ray.intersectObject(rim)[0];
          if (!hit || hit.point.x <= TYRE_CAP) hidden++;
        }
      }
      expect(hidden, `${kind} (${rimKindOf(kind)})`).toBe(0);
    }
  });

  it('gives every new face a finite normal of unit length (a zero or NaN one shades NaN, which the bloom spreads)', () => {
    const check = (g: THREE.BufferGeometry, label: string): void => {
      const n = g.getAttribute('normal');
      let bad = 0;
      for (let i = 0; i < n.count; i++) if (!(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-3)) bad++;
      expect(bad, label).toBe(0);
    };
    for (const kind of [...DETAILED, 'police'] as VehicleKind[]) {
      const { view: w } = view(kind);
      w.group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.visible && o.name !== 'shadow') check(o.geometry, `${kind} ${o.name}`);
      });
    }
    for (const kind of KINDS) check(rimGeometry(0.4, kind), `${kind} rim`);
  });

  it('stays inside the sim\'s box within VAL-CAR-002\'s 3 % (4 cm past the ends), bars and gear included', () => {
    const outline = (w: VehicleView): THREE.Box3 => {
      const b = new THREE.Box3();
      w.group.traverseVisible((o) => {
        if (!(o instanceof THREE.Mesh) || o.name === 'shadow' || o.name.startsWith('tire') || o.name === 'rim') return;
        b.union(new THREE.Box3().setFromObject(o));
      });
      return b;
    };
    for (const kind of [...DETAILED, 'police'] as VehicleKind[]) {
      const s = VEHICLE_SPECS[kind];
      const b = outline(view(kind).view);
      // (main's mirrors on the trucks and the riot van stand out past it, as they did: nothing new does.)
      setVehicleDetail(false);
      const main = outline(view(kind).view);
      setVehicleDetail(true);
      const half = Math.max((s.width / 2) * 1.03, main.max.x, -main.min.x) + 1e-6;
      expect(b.max.x, `${kind} width`).toBeLessThanOrEqual(half);
      expect(-b.min.x, `${kind} width`).toBeLessThanOrEqual(half);
      expect(b.max.z - s.length / 2, `${kind} nose`).toBeLessThanOrEqual(0.04);
      expect(-s.length / 2 - b.min.z, `${kind} tail`).toBeLessThanOrEqual(0.04);
      // (The cruiser's bar stands on its roof over the spec height, as main's did: the new one is lower.)
      if (kind === 'police') continue;
      let top = s.height * 1.03;
      for (const gear of s.gear ?? []) top = Math.max(top, gear.at[1] + gear.size[1] / 2);
      expect(b.max.y, `${kind} height`).toBeLessThanOrEqual(top + 1e-6);
    }
    // The cruiser's new bar is lower than main's (0.21 m over its roof).
    const cruiser = view('police').view;
    const bars: number[] = [];
    cruiser.group.traverseVisible((o) => {
      if (o.name === 'gear') bars.push(new THREE.Box3().setFromObject(o).max.y);
    });
    setVehicleDetail(false);
    const old: number[] = [];
    view('police').view.group.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && o.geometry instanceof THREE.BoxGeometry) old.push(new THREE.Box3().setFromObject(o).max.y);
    });
    setVehicleDetail(true);
    expect(Math.max(...bars)).toBeLessThan(Math.max(...old) - 0.08);
  });

  it('opens the bus\'s windows on its saloon: the window\'s head, sill and back wall all face the glass', () => {
    const { view: w } = view('bus');
    const g = mesh(w, 'body').geometry;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const faces = { head: [] as number[], sill: [] as number[], back: [] as number[] };
    for (let i = 0; i < p.count; i += 3) {
      const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
      const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      if (Math.abs(cz) > 5) continue;
      if (Math.abs(cx) > 0.75 && Math.abs(cx) < 1.25 && Math.abs(cy - 2.752) < 0.005) faces.head.push(n.getY(i));
      if (Math.abs(cx) > 0.75 && Math.abs(cx) < 1.25 && Math.abs(cy - 1.344) < 0.005) faces.sill.push(n.getY(i));
      if (Math.abs(Math.abs(cx) - 0.68) < 0.002 && cy > 1.4 && cy < 2.7) faces.back.push(n.getX(i) * Math.sign(cx));
    }
    for (const [k, a] of Object.entries(faces)) expect(a.length, k).toBeGreaterThan(10);
    expect(Math.max(...faces.head)).toBeLessThan(-0.99);
    expect(Math.min(...faces.sill)).toBeGreaterThan(0.99);
    expect(Math.min(...faces.back)).toBeGreaterThan(0.99);
  });

  it('keeps the seat frame and the bus\'s middle door where the sim seats riders and lets them in', () => {
    for (const kind of ['firetruck', 'ambulance'] as const) {
      const layout = cabinLayout(kind)!;
      const { view: w } = view(kind);
      // The detailed roof covers the front seats at the layout's height.
      const ray = new THREE.Raycaster(new THREE.Vector3(VEHICLE_SPECS[kind].width * 0.22, layout.floor + 0.3, layout.frontZ), new THREE.Vector3(0, 1, 0), 0, 3);
      const hit = ray.intersectObject(mesh(w, 'body'))[0];
      expect(hit, kind).toBeDefined();
      expect(Math.abs(hit!.point.y - layout.roof.y), kind).toBeLessThan(0.08);
    }
    // The sim's door point (sim/entry.ts: 0.35 m ahead of the middle) is in the bus's middle door, on the kerb side.
    const { view: bus } = view('bus');
    const ray = new THREE.Raycaster(new THREE.Vector3(-3, 1.0, 0.35), new THREE.Vector3(1, 0, 0), 0, 3);
    const hits = ray.intersectObject(bus.group, true).map((h) => h.object.name);
    expect(hits[0]).toBe('glass');
  });
});

describe('High: gear that follows the vehicle', () => {
  beforeAll(async () => {
    await loadAssetsFromDisk({ filter: (e) => e.kind === 'vehicle' });
  });
  afterAll(() => unloadAssets());

  it('dents carry the detail and smash the lenses near them; a wreck chars it all; a respray keeps the livery', () => {
    for (const kind of ['ambulance', 'firetruck', 'swat', 'bus'] as const) {
      const { v, view: w } = view(kind);
      const s = VEHICLE_SPECS[kind];
      const gear: THREE.Mesh[] = [];
      w.group.traverse((o) => o.name === 'gear' && gear.push(o as THREE.Mesh));
      expect(gear.length, kind).toBeGreaterThan(2);
      const ext = mesh(w, 'exterior').geometry.getAttribute('position').array.slice();
      // A deep dent in the left flank behind the middle, and one in the tail's top corner (by the beacons there).
      const hits = [new THREE.Vector3(s.width / 2, s.height * 0.6, -0.2 * s.length), new THREE.Vector3(s.width / 2 - 0.2, s.height * 0.9, -s.length / 2)];
      v.dents.push({ lx: hits[0]!.x, ly: hits[0]!.y, lz: hits[0]!.z, nx: -1, nz: 0, depth: 0.25 }, { lx: hits[1]!.x, ly: hits[1]!.y, lz: hits[1]!.z, nx: 0, nz: 1, depth: 0.25 });
      v.dentVersion++;
      w.sync(v, 1 / 60, 0, 0);
      const after = mesh(w, 'exterior').geometry.getAttribute('position').array;
      let moved = 0;
      for (let i = 0; i < ext.length; i++) moved = Math.max(moved, Math.abs(after[i]! - ext[i]!));
      expect(moved, `${kind} fittings bent`).toBeGreaterThan(0.05);
      const lenses = gear.filter((g) => g.geometry === LAMP_LENS && (g.material as THREE.MeshStandardMaterial).emissive.getHex() !== 0x000000 || (g.material as THREE.MeshStandardMaterial).color.getHex() === 0x161616);
      const near = lenses.filter((g) => hits.some((h) => g.userData.base?.distanceTo(h) < 0.3));
      for (const g of near) expect((g.material as THREE.MeshStandardMaterial).color.getHex(), `${kind} lens smashed`).toBe(0x161616);
      // Resprayed: the paint changes, the livery keeps its colours.
      const colours = gear.map((g) => (g.material as THREE.MeshStandardMaterial).color.getHex());
      v.color = 0x225522;
      w.sync(v, 1 / 60, 0, 0);
      expect(gear.map((g) => (g.material as THREE.MeshStandardMaterial).color.getHex()), kind).toEqual(colours);
      // Burnt out: everything charred.
      v.destroyed = true;
      w.sync(v, 1 / 60, 0, 0);
      for (const g of gear) expect((g.material as THREE.MeshStandardMaterial).color.getHex(), `${kind} charred`).toBe(0x1d1b19);
    }
  });

  it('the cruiser\'s bar lights the lenses along it in the siren\'s pattern; the fire engine and ambulance flash while driven', () => {
    const { v, view: w } = view('police');
    v.siren = true;
    const lit = (role: 'red' | 'blue'): number => {
      let n = 0;
      w.group.traverseVisible((o) => {
        if (o.name !== 'gear') return;
        const e = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (role === 'red' ? e.emissive.r > 1 : e.emissive.b > 1) n++;
      });
      return n;
    };
    w.sync(v, 1 / 60, 0, 1);
    expect([lit('red'), lit('blue')]).toEqual([3, 0]);
    w.sync(v, 1 / 60, 1 / 6, 1);
    expect([lit('red'), lit('blue')]).toEqual([0, 3]);
    for (const kind of ['ambulance', 'firetruck'] as const) {
      const { v: car, view: c } = view(kind);
      const glowing = (): number => {
        let n = 0;
        c.group.traverseVisible((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (o.name === 'gear' && m && m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > 3) n++;
        });
        return n;
      };
      c.sync(car, 1 / 60, 0, 1);
      expect(glowing(), `${kind} parked`).toBe(0);
      car.driver = {} as never;
      c.sync(car, 1 / 60, 0, 1);
      const a = glowing();
      c.sync(car, 1 / 60, 1 / 6, 1);
      expect(a, kind).toBeGreaterThan(1);
      expect(glowing(), kind).toBeGreaterThan(1);
      const glows: LampGlow[] = [];
      c.sync(car, 1 / 60, 0, 1);
      const n = c.lampWorldPositions(glows);
      expect(glows.slice(0, n).some((g) => g.kind === 'sirenRed'), `${kind} glow`).toBe(true);
    }
  });

  it('the bus shows its route over the windscreen, on its kerb side and at the back, by its id', () => {
    expect(new Set(Array.from({ length: 30 }, (_, i) => routeOf(i + 1))).size).toBe(BUS_ROUTES.length);
    const signs = (w: VehicleView): THREE.Material[] => {
      const out: THREE.Material[] = [];
      w.group.traverseVisible((o) => o.name === 'gear' && (o as THREE.Mesh).material instanceof THREE.MeshStandardMaterial && ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).map && out.push((o as THREE.Mesh).material as THREE.Material));
      return out;
    };
    const ids = [1, 2, 3, 4, 5, 6].filter((id, i, a) => a.findIndex((j) => routeOf(j) === routeOf(id)) === i);
    const mats = ids.map((id) => signs(view('bus', id).view));
    for (const m of mats) {
      expect(m.length).toBe(3);
      expect(new Set(m).size).toBe(1);
    }
    expect(new Set(mats.map((m) => m[0])).size).toBe(ids.length);
  });
});

describe('wheel rims', () => {
  it('each vehicle wears its kind of rim, no more triangles than the alloy it replaces', () => {
    const want: Partial<Record<VehicleKind, string>> = { sedan: 'alloy', compact: 'alloy', sports: 'twin', muscle: 'mag', taxi: 'hubcap', police: 'hubcap', pickup: 'steel', van: 'steel', bus: 'steel', swat: 'steel', ambulance: 'steel', firetruck: 'steel', tractor: 'tractor', streetcar: 'steel', streetcarmid: 'steel', streetcarrear: 'steel' };
    for (const kind of KINDS) {
      expect(rimKindOf(kind), kind).toBe(want[likeOf(kind)]);
      expect(tris(rimGeometry(0.4, kind)), kind).toBeLessThanOrEqual(tris(alloyGeometry(0.4, kind)));
    }
    // Two sporty cars side by side differ.
    const a = rimGeometry(0.4, 'sports').getAttribute('position').count;
    const b = rimGeometry(0.4, 'muscle').getAttribute('position').count;
    expect(a).not.toBe(b);
  });

  it('the heavy vehicles\' rear wheels are twinned near on High only, inside the body', () => {
    for (const kind of KINDS) {
      const { view: w } = view(kind);
      const inner: THREE.Mesh[] = [];
      w.group.traverse((o) => o.name === 'tire-inner' && inner.push(o as THREE.Mesh));
      expect(inner.length, kind).toBe(DUAL_REAR.has(kind) ? 2 : 0);
      for (const t of inner) {
        expect(t.visible, kind).toBe(true);
        const b = new THREE.Box3().setFromObject(t);
        expect(Math.max(b.max.x, -b.min.x), kind).toBeLessThan(VEHICLE_SPECS[kind].width / 2);
      }
      if (inner.length === 0) continue;
      w.setDistant(true);
      for (const t of inner) expect(t.visible, `${kind} far`).toBe(false);
    }
  });
});
