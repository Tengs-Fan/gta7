// Track D (wave 1) render performance: the vehicle draw structure (instanced parts, one shadow caster, the merged far
// version), High's pixel budget and the contact-shadow fade.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CONTACT_FADE_IN, CONTACT_INTENSITY, ContactShadows } from '../../src/render/contactShadows';
import { HIGH_PIXEL_BUDGET, pixelRatioFor, QUALITY, QUALITY_TIERS } from '../../src/render/quality';
import { PART_LAYER, SHADOW_LAYER, VehiclePartBatches } from '../../src/render/vehicleBatches';
import { lampOf } from '../../src/render/vehicleLamps';
import { VehicleView } from '../../src/render/vehicleView';
import { makeSim } from './helpers';
import type { Vehicle } from '../../src/sim/entities';
import { SHERIFF_COLOR, VEHICLE_SPECS, type VehicleKind } from '../../src/sim/specs';

// The procedural textures need a 2D canvas (stub as in vehicle_models.test.ts).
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
});

const CAMERA = new THREE.Layers();

function cars(kind: VehicleKind, n: number): Array<{ v: Vehicle; view: VehicleView }> {
  const sim = makeSim();
  const out: Array<{ v: Vehicle; view: VehicleView }> = [];
  for (let i = 0; i < n; i++) {
    const v = sim.spawnVehicle(kind, i * 8, 0, 0);
    const view = new VehicleView(kind);
    view.bind(v);
    view.sync(v, 1 / 60, 0, 0);
    out.push({ v, view });
  }
  return out;
}

function frame(batches: VehiclePartBatches, list: Array<{ view: VehicleView }>): void {
  batches.begin();
  for (const { view } of list) view.drawParts(batches);
  batches.end();
}

/** `n` frames drawn as the renderer draws them: the parts taken out of three's walk for the scene's draw, and put back. */
function frames(batches: VehiclePartBatches, list: Array<{ view: VehicleView }>, n: number): void {
  for (let f = 0; f < n; f++) {
    frame(batches, list);
    for (const { view } of list) view.hideParts(true);
    for (const { view } of list) view.hideParts(false);
  }
}

describe('vehicle part batches', () => {
  it('draw every car of a kind with the same few instanced meshes, one slot per live part', () => {
    const batches = new VehiclePartBatches();
    const ten = cars('sedan', 10);
    frame(batches, ten);
    const at10 = batches.counts;
    const thirty = cars('sedan', 30);
    frame(batches, thirty);
    const at30 = batches.counts;
    // Tyres, rims, and every head, tail and reverse lamp in one more draw. Revised (mission 3 cars, VAL-CAR-006):
    // plus the shade under every car, one more instanced draw for all of them (it does not grow with the cars either).
    // Revised (round 10): a near car's lenses are faces of its own fittings (vehicleLamps), drawn in the draw it had
    // anyway; the lens batch draws far cars' lenses.
    expect(at30.meshes).toBe(at10.meshes);
    expect(at30.meshes).toBe(3);
    const s = ten[0]!.view.group;
    const tire = s.getObjectByName('tire') as THREE.Mesh;
    const rim = s.getObjectByName('rim') as THREE.Mesh;
    expect(batches.instancesOf(tire.geometry)).toBe(4 * 30);
    expect(batches.instancesOf(rim.geometry)).toBe(4 * 30);
    // Cars removed from the frame hold no slots.
    frame(batches, thirty.slice(0, 3));
    expect(batches.instancesOf(tire.geometry)).toBe(12);
    expect(batches.counts.instances).toBe(3 * 9);
    frame(batches, []);
    expect(batches.counts).toMatchObject({ meshes: 0, instances: 0 });
    for (const m of batches.group.children) expect(m.visible).toBe(false);
    batches.dispose();
    expect(batches.group.children.length).toBe(0);
  });

  it('place each instance where the part itself is: steered and spinning wheels, lamps carried by dents', () => {
    const batches = new VehiclePartBatches();
    const [{ v, view }] = cars('police', 1) as [{ v: Vehicle; view: VehicleView }];
    v.steer = 1;
    v.forwardSpeed = 9;
    v.heading = 0.7;
    v.siren = true;
    v.dents.push({ lx: 0, ly: v.spec.height * 0.9, lz: 0, nx: 0, nz: 0, depth: 0.1 } as never);
    v.dentVersion++;
    view.sync(v, 0.1, 1, 0.8);
    frames(batches, [{ view }], 3);
    frame(batches, [{ view }]);
    view.group.updateMatrixWorld(true);
    const parts: THREE.Mesh[] = [];
    // (Those it draws, a few frames on: a black cruiser wears no sheriff's star.)
    view.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.layers.isEnabled(PART_LAYER) && o.visible) parts.push(o);
    });
    // Revised (round 9 cars): and the light bar's divider and two end caps.
    // Revised (round 10): its five lamps' lenses are drawn in its own fittings, not in the batches (see below).
    const lamps = parts.filter((p) => p.name === 'lamp');
    expect(lamps.length).toBe(5);
    parts.splice(0, parts.length, ...parts.filter((p) => p.name !== 'lamp'));
    expect(parts.length).toBe(14);
    const ids = new Set<number>();
    const lampAttr = (view.group.getObjectByName('exterior') as THREE.Mesh).geometry.getAttribute('lamp');
    for (let i = 0; i < lampAttr.count; i++) ids.add(lampAttr.getX(i));
    expect([...ids].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    const inst = new THREE.Matrix4();
    for (const p of parts) {
      const want = p.matrixWorld.clone();
      if (p.geometry instanceof THREE.BoxGeometry) {
        const g = p.geometry.parameters;
        want.multiply(new THREE.Matrix4().makeScale(g.width, g.height, g.depth));
      }
      // Find the instance with this transform among the meshes drawing the part's geometry.
      let found = false;
      for (const m of batches.group.children as THREE.InstancedMesh[]) {
        for (let i = 0; i < m.count && !found; i++) {
          m.getMatrixAt(i, inst);
          if (inst.elements.every((e, k) => Math.abs(e - want.elements[k]!) < 1e-4)) found = true;
        }
      }
      expect(found, `${p.name || 'roof gear'} instance`).toBe(true);
    }
    batches.dispose();
  });

  it("draw a sheriff's gold star on his tan cruiser and none on the city's black one, frame after frame", () => {
    const batches = new VehiclePartBatches();
    const [black, tan] = cars('police', 2) as [{ v: Vehicle; view: VehicleView }, { v: Vehicle; view: VehicleView }];
    tan.v.color = SHERIFF_COLOR;
    tan.view.sync(tan.v, 1 / 60, 0, 0);
    const star = (view: VehicleView) => (view as unknown as { star: THREE.Mesh }).star;
    expect(black.v.color).toBe(VEHICLE_SPECS.police.colors[0]);
    const drawn = (list: Array<{ view: VehicleView }>): number[] => {
      const out: number[] = [];
      for (let f = 0; f < 4; f++) {
        frames(batches, list, 1);
        frame(batches, list);
        out.push(batches.instancesOf(star(tan.view).geometry));
      }
      return out;
    };
    expect(drawn([black])).toEqual([0, 0, 0, 0]);
    expect(drawn([tan])).toEqual([1, 1, 1, 1]);
    expect(drawn([black, tan])).toEqual([1, 1, 1, 1]);
    batches.dispose();
  });

  it('draw burnt-out wrecks without tyres, with charred rims, and smashed lamps dark', () => {
    const batches = new VehiclePartBatches();
    const list = cars('sedan', 2);
    const [wreck, dented] = list as [{ v: Vehicle; view: VehicleView }, { v: Vehicle; view: VehicleView }];
    wreck.v.destroyed = true;
    wreck.view.sync(wreck.v, 1 / 60, 0, 0);
    dented.v.dents.push({ lx: 0.6, ly: 0.3, lz: dented.v.spec.length / 2, nx: 0, nz: -1, depth: 0.25 } as never);
    dented.v.dentVersion++;
    dented.view.sync(dented.v, 1 / 60, 0, 0);
    // Revised (round 10): near, a car's lenses are its fittings' own faces: the wreck's are charred with them, the
    // dented one's smashed lamp dark in its fittings; the lens batch draws a far car's.
    const fittings = (view: VehicleView): THREE.Material => (view.group.getObjectByName('exterior') as THREE.Mesh).material as THREE.Material;
    expect((fittings(wreck.view) as THREE.MeshStandardMaterial).color.getHex()).toBe(0x1d1b19);
    expect([1, 2, 3, 4, 5].filter((id) => lampOf(fittings(dented.view), id)[3] === 1).length).toBeGreaterThan(0);
    const smashed = dented.view.group.children.filter((o): o is THREE.Mesh => o.name === 'lamp' && o instanceof THREE.Mesh && (o.material as THREE.MeshStandardMaterial).color.getHex() === 0x161616);
    expect(smashed.length).toBeGreaterThan(0);
    for (const { view } of list) view.setDistant(true);
    frame(batches, list);
    const tire = wreck.view.group.getObjectByName('tire') as THREE.Mesh;
    expect(batches.instancesOf(tire.geometry)).toBe(4);
    const live = (batches.group.children as THREE.InstancedMesh[]).filter((m) => m.count > 0);
    // Charred rims are drawn with the wreck's burnt material.
    expect(live.some((m) => (m.material as THREE.MeshStandardMaterial).color.getHex() === 0x1d1b19 && batches.partOf(m)?.geometry === (wreck.view.group.getObjectByName('rim') as THREE.Mesh).geometry)).toBe(true);
    // The far wreck's lamps share one draw, charred and unlit (the dented one, bent, draws its lenses in its own
    // fittings). (Revised, mission 3 cars: the under-car shade is tinted per instance too; the lamps' draw carries
    // their glow.)
    const lamps = live.find((m) => m.geometry.getAttribute('partEmissive'))!;
    const colours = new Set<number>();
    const glows: number[] = [];
    const c = new THREE.Color();
    const em = lamps.geometry.getAttribute('partEmissive');
    for (let i = 0; i < lamps.count; i++) {
      lamps.getColorAt(i, c);
      colours.add(c.getHex());
      glows.push(em.getX(i) + em.getY(i) + em.getZ(i));
    }
    expect(lamps.count).toBe(5);
    expect([...colours]).toEqual([0x1d1b19]);
    expect(glows.every((g) => g === 0)).toBe(true);
    batches.dispose();
  });

  it('keep a fixed set of lamp draws as the lights come up through dusk', () => {
    const batches = new VehiclePartBatches();
    const list = cars('sedan', 8);
    const sim = makeSim();
    let most = 0;
    let buckets = 0;
    for (let f = 0; f < 200; f++) {
      const night = f / 200;
      list.forEach(({ v, view }, i) => {
        v.driver = i % 2 ? sim.player : null;
        v.braking = i % 3 === 0;
        view.sync(v, 1 / 60, f / 60, night);
      });
      frame(batches, list);
      most = Math.max(most, batches.counts.meshes);
      buckets = Math.max(buckets, batches.counts.buckets);
    }
    // Tyres, rims and one draw for every lamp, whatever state each is in. Revised (mission 3 cars): the lamps are lens
    // shapes in a batch of their own, so the box parts' bucket stays empty on a sedan, and the shade under the cars is
    // one more shared draw (5 buckets, 4 draws). Revised (round 10): near, the lenses are in each car's own fittings,
    // lit by its fittings' state, so the lamps add no draw at all (4 buckets, 3 draws).
    expect(most).toBe(3);
    expect(buckets).toBe(4);
    batches.dispose();
  });
});

describe('vehicle draw structure', () => {
  it('a detailed car casts its shadow with one merged body; the meshes the camera draws cast none', () => {
    const [{ view }] = cars('sedan', 1) as [{ v: Vehicle; view: VehicleView }];
    const casters: THREE.Mesh[] = [];
    view.group.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && o.castShadow && (o.layers.test(CAMERA) || o.layers.isEnabled(SHADOW_LAYER))) casters.push(o);
    });
    expect(casters.map((m) => m.name)).toEqual(['shadow']);
    // It covers the body, glass, fittings and tyres.
    const box = new THREE.Box3().setFromObject(casters[0]!);
    const body = new THREE.Box3().setFromObject(view.group.getObjectByName('body')!);
    expect(box.max.y).toBeGreaterThan(body.max.y - 0.01);
    expect(box.min.y).toBeLessThan(0.02);
  });

  it('far cars draw nothing of their own: bodies, glass and fittings join their kind batches with the paint per car', () => {
    const batches = new VehiclePartBatches();
    for (const kind of ['sedan', 'police', 'taxi', 'bus'] as const) {
      const list = cars(kind, 3);
      list.forEach(({ v, view }, i) => {
        v.color = [0xc0392b, 0x2e86c1, 0xf1c40f][i]!;
        view.setDistant(true);
        view.sync(v, 1 / 60, 0, 0);
      });
      const { v, view } = list[0]!;
      const own = (): THREE.Mesh[] => {
        const out: THREE.Mesh[] = [];
        view.group.traverseVisible((o) => {
          if (o instanceof THREE.Mesh && (o.layers.test(CAMERA) || o.layers.isEnabled(SHADOW_LAYER))) out.push(o);
        });
        return out;
      };
      expect(own(), kind).toEqual([]);
      frame(batches, list);
      const body = view.group.getObjectByName('body') as THREE.Mesh;
      const glass = view.group.getObjectByName('glass') as THREE.Mesh;
      // (Revised, round 10: the far fittings are the near ones without the lenses, which the lens batch draws far.)
      const exterior = { geometry: (view as unknown as { kindAssets: { farExterior: THREE.BufferGeometry } }).kindAssets.farExterior };
      expect(batches.instancesOf(body.geometry), kind).toBe(3);
      expect(batches.instancesOf(glass.geometry), kind).toBe(3);
      expect(batches.instancesOf(exterior.geometry), kind).toBe(3);
      expect(batches.instancesOf((view.group.getObjectByName('tire') as THREE.Mesh).geometry), kind).toBe(12);
      // One draw for the three bodies, casting their shadows, out of the contact pass, each in its own paint.
      const bodies = (batches.group.children as THREE.InstancedMesh[]).filter((m) => batches.partOf(m)?.geometry === body.geometry && m.count > 0);
      expect(bodies.length).toBe(1);
      expect(bodies[0]!.castShadow).toBe(true);
      expect(bodies[0]!.userData.contactShadow).toBe(false);
      const c = new THREE.Color();
      expect([0, 1, 2].map((i) => bodies[0]!.getColorAt(i, c).getHex())).toEqual(list.map(({ view: w }) => ((w.group.getObjectByName('body') as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHex()));
      // A dented one draws its own bent body (and its shadow).
      // Revised (round 9 cars): and its own bent fittings and livery, which the batches' undented ones left floating
      // in front of a crumpled nose.
      v.dents.push({ lx: 0, ly: 0.5, lz: v.spec.length / 2, nx: 0, nz: -1, depth: 0.2 } as never);
      v.dentVersion++;
      view.sync(v, 1 / 60, 0, 0);
      expect(own().map((m) => m.name).sort()).toEqual(['body', 'exterior', ...(kind === 'police' ? ['livery'] : [])].sort());
      expect(own().find((m) => m.name === 'body')!.castShadow).toBe(true);
      for (const m of own()) expect(m.userData.contactShadow, m.name).toBe(false);
      frame(batches, [{ view }]);
      expect(batches.instancesOf(exterior.geometry), kind).toBe(0);
      // A burnt-out wreck: charred, no glass.
      v.destroyed = true;
      view.sync(v, 1 / 60, 0, 0);
      expect((body.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0x1d1b19);
      frame(batches, [{ view }]);
      expect(batches.instancesOf(glass.geometry), kind).toBe(0);
      // Back near: the merged shadow body casts again.
      view.setDistant(false);
      expect(body.castShadow).toBe(false);
      expect(body.userData.contactShadow).toBeUndefined();
      // (Revised, mission 3 cars: the police livery mesh is named 'livery' now.)
      expect(own().map((m) => m.name).sort()).toEqual(['body', 'exterior', 'shadow', ...(kind === 'police' ? ['livery'] : [])].sort());
    }
    batches.dispose();
  });
});

describe('High pixel budget', () => {
  it('keeps High within the budget on every window size and display density, never above its cap', () => {
    for (const [w, h] of [[1280, 720], [1440, 900], [1920, 1080], [2560, 1440], [3840, 2160]] as const) {
      for (const dpr of [1, 1.5, 2, 3]) {
        const r = pixelRatioFor('high', dpr, w, h);
        expect(Math.floor(w * r) * Math.floor(h * r), `${w}x${h} @${dpr}`).toBeLessThanOrEqual(HIGH_PIXEL_BUDGET);
        expect(r).toBeLessThanOrEqual(QUALITY.high.dprCap);
      }
    }
    // A 1080p window on a dpr-1 display draws at full resolution as before; on Retina it is capped.
    expect(pixelRatioFor('high', 1, 1920, 1080)).toBe(1);
    const retina = pixelRatioFor('high', 2, 1920, 1080);
    expect(retina).toBeGreaterThan(1.25);
    expect(retina).toBeLessThan(1.5);
    // Medium and Low keep their own caps.
    for (const q of QUALITY_TIERS.filter((t) => t !== 'high')) expect(pixelRatioFor(q, 2, 1920, 1080)).toBe(pixelRatioFor(q, 2));
  });
});

describe('contact shadows in motion', () => {
  function cam(): THREE.PerspectiveCamera {
    const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 600);
    c.position.set(0, 2, 0);
    return c;
  }

  it('fade out while the camera moves fast, are skipped, and come back within half a second without a jump', () => {
    const camera = cam();
    const cs = new ContactShadows(new THREE.Scene(), camera);
    const dt = 1 / 60;
    for (let i = 0; i < 10; i++) cs.track(dt);
    expect(cs.enabled).toBe(true);
    expect(cs.blendIntensity).toBeCloseTo(CONTACT_INTENSITY);
    // Driving at 15 m/s.
    let frames = 0;
    while (cs.enabled && frames < 120) {
      camera.position.z += 15 * dt;
      cs.track(dt);
      frames++;
    }
    expect(cs.enabled).toBe(false);
    expect(frames * dt).toBeLessThan(0.35);
    // Slowing to a walk: back to full strength within 0.5 s, never by more than a frame's share at once.
    let last = cs.blendIntensity;
    let t = 0;
    while (cs.blendIntensity < CONTACT_INTENSITY - 1e-9 && t < 1) {
      camera.position.z += 1.5 * dt;
      cs.track(dt);
      expect(cs.blendIntensity - last).toBeLessThanOrEqual((CONTACT_INTENSITY * dt) / CONTACT_FADE_IN + 1e-9);
      last = cs.blendIntensity;
      t += dt;
    }
    expect(t).toBeLessThanOrEqual(0.5);
    expect(cs.enabled).toBe(true);
    cs.dispose();
  });

  it('draw depth and normals no further than their range, with the drawn camera otherwise unchanged', () => {
    const camera = cam();
    const cs = new ContactShadows(new THREE.Scene(), camera);
    cs.setSize(640, 360);
    const own = cs.camera as THREE.PerspectiveCamera;
    expect(own).not.toBe(camera);
    expect(own.far).toBeLessThan(camera.far);
    expect(own.fov).toBe(camera.fov);
    expect(camera.far).toBe(600);
    cs.dispose();
  });
});
