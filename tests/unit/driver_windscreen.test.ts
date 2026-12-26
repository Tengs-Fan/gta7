import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { assets } from '../../src/render/assets';
import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { breakPanes, PANES, panesOf } from '../../src/render/carGlass';
import { DriverWindscreen, windscreenPillar } from '../../src/render/driverWindscreen';
import { carModel } from '../../src/render/vehicleModels';
import { cabinLayout } from '../../src/render/vehicleView';
import { Vehicle } from '../../src/sim/entities';
import type { VehicleKind } from '../../src/sim/specs';

await vi.hoisted(async () => {
  (await import('../support/canvasStub')).installCanvasStubs();
});

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: e => e.kind === 'vehicle' });
});
afterAll(() => unloadAssets());

const kinds = ['compact', 'sedan', 'taxi', 'police', 'sports', 'muscle', 'pickup'] as const;

function rig(kind: VehicleKind) {
  const layout = cabinLayout(kind)!;
  const v = new Vehicle(9, kind, 0, 0, 0, 0, 0x202c58);
  const view = new DriverWindscreen(kind, layout);
  const mesh = view.group.getObjectByName('driver-windscreen') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  const wipers = view.group.getObjectByName('driver-wipers') as typeof mesh;
  const u = mesh.material.uniforms;
  const vector = (name: string): THREE.Vector4 => u[name]!.value;
  const array = (name: string): THREE.Vector4[] => u[name]!.value;
  return {
    view, v, mesh, wipers, wheel: layout.wheel, motor: vector('uMotor'), axis: vector('uAxis'), flow: vector('uFlow'),
    blades: array('uBlade'), arcs: array('uArc'), hit: array('paneHit')[u.uPane!.value]!,
  };
}

/** Are the triangles actually drawn under the rubber at this point in the sweep? */
function onStrip(g: THREE.BufferGeometry) {
  const uv = g.getAttribute('uv');
  const at = (i: number) => new THREE.Vector3(uv.getX(i), uv.getY(i), 0);
  const triangles = Array.from({ length: uv.count / 3 }, (_, i) => new THREE.Triangle(at(3 * i), at(3 * i + 1), at(3 * i + 2)));
  const p = new THREE.Vector3();
  return (x: number, y: number) => {
    p.set(x, y, 0);
    const { start, count } = g.drawRange;
    for (let i = start; i < start + count; i += 3) {
      if (triangles[g.index!.getX(i) / 3]!.containsPoint(p)) return true;
    }
    return false;
  };
}

describe('rain in the driving seat', () => {
  it.each(kinds)('%s fits the bowed screen to its pillars, keeps the blades inside them and wipes the road ahead', kind => {
    const { view, v, mesh, wipers, wheel, motor, axis, blades, arcs } = rig(kind);
    const model = carModel(kind)!;
    const { lower, upper } = windscreenPillar(cabinLayout(kind)!, model.cabinHalf, model.beltY);
    const pos = mesh.geometry.getAttribute('position');
    const ids = mesh.geometry.getAttribute('aPane');
    const count = Array.from({ length: ids.count }, (_, i) => ids.getX(i))
      .filter(id => id === mesh.material.uniforms.uPane!.value).length;
    // The original bodywork hides up to 24 cm of glass near the driver's
    // pillar. All four corners must meet the seals of the slimmer trim.
    const corners = Array.from({ length: count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i));
    for (const side of [-1, 1]) {
      for (const [x, y, z] of [lower, upper]) {
        const p = new THREE.Vector3(x * side, y, z);
        expect(corners.some(q => q.distanceTo(p) < 0.001)).toBe(true);
      }
    }
    expect(view.group.children).toEqual([wipers, mesh]);
    expect(count).toBeLessThan(600);
    expect(wipers.geometry.getAttribute('position')).toBe(mesh.geometry.getAttribute('position'));
    expect(mesh.material.fragmentShader).not.toContain('sampler');
    expect(wipers.material.fragmentShader).not.toContain('sampler');
    expect(mesh.material.depthWrite).toBe(false);
    expect(wipers.material.depthWrite).toBe(true);
    view.sync(v, 0, 0, 0, 0);
    expect(mesh.visible).toBe(false);
    expect(wipers.visible).toBe(true);
    expect(wipers.geometry.drawRange.count).toBeLessThan(count);
    const glass = onStrip(wipers.geometry);
    const d = blades[0]!, arc = arcs[0]!;
    const ray = new THREE.Raycaster();
    view.sync(v, 0, 1, 0, 0);
    const height = wheel.y + (kind === 'pickup' ? 0.28 : 0.235);
    for (const shift of [-0.018, 0, 0.018]) {
      ray.ray.origin.set(wheel.x - 0.04 + shift, height, wheel.z - 0.4);
      for (const slope of [-0.15, -0.09, 0]) {
        ray.ray.direction.set(0, slope, 1).normalize();
        const uv = ray.intersectObject(mesh)[0]!.uv!;
        const x = uv.x - d.x, y = uv.y - d.y;
        expect(Math.hypot(x, y)).toBeGreaterThan(d.z);
        expect(Math.hypot(x, y)).toBeLessThan(d.w);
        expect(x * arc.y - y * arc.x).toBeGreaterThan(0);
        expect(y * arc.z - x * arc.w).toBeGreaterThan(0);
      }
    }
    // At each of 41 positions from park to the end stop, sample both blades along their full length.
    for (let i = 0; i <= 40; i++) {
      if (i) view.sync(v, motor.z / 40, 1, 0, i * motor.z / 40);
      for (const [k, b] of blades.entries()) {
        const dx = k ? axis.z : axis.x, dy = k ? axis.w : axis.y;
        for (let j = 0; j <= 10; j++) {
          const r = b.z + (b.w - b.z) * j / 10;
          expect(glass(b.x + dx * r, b.y + dy * r), `blade ${k} at ${i}/40, ${j}/10`).toBe(true);
        }
      }
    }
    expect(mesh.visible).toBe(true);
    expect(axis.x).toBeCloseTo(arc.z);
    expect(axis.y).toBeCloseTo(arc.w);
    view.dispose();
  });

  it.each(kinds)('%s uses the exterior pane ids on both doors and the back glass', kind => {
    const { view, v, mesh, wheel } = rig(kind);
    const panes = panesOf(carModel(kind)!.fine.glass);
    const ids = mesh.geometry.getAttribute('aPane');
    const actual = new Set(Array.from({ length: ids.count }, (_, i) => ids.getX(i)));
    expect(actual).toEqual(new Set(panes.map((_, i) => i + 1)));
    view.sync(v, 0, 1, 0, 0);
    const ray = new THREE.Raycaster();
    ray.ray.origin.set(wheel.x - 0.04, wheel.y + (kind === 'pickup' ? 0.28 : 0.235), wheel.z - 0.4);
    const hitAlong = (direction: THREE.Vector3) => {
      ray.ray.direction.copy(direction).normalize();
      const through = ray.intersectObject(mesh).map(hit => ids.getX(hit.face!.a));
      // Overlapping door and rear panes can show two impacts at once.
      expect(new Set(through).size).toBe(1);
      return through[0];
    };
    for (const side of [-1, 1]) {
      const door = panes.filter(p => p.at.x * side > 0.2).sort((a, b) => b.at.z - a.at.z)[0]!;
      const id = panes.indexOf(door) + 1;
      for (const z of [-0.19, -0.1, 0, 0.15]) {
        expect(hitAlong(new THREE.Vector3(side, 0, z))).toBe(id);
      }
    }
    const rear = panes.find(p => !p.front && Math.abs(p.at.x) < 0.2)!;
    expect(hitAlong(rear.at.clone().sub(ray.ray.origin))).toBe(panes.indexOf(rear) + 1);
    view.dispose();
  });

  it('keeps the side and rear glass active when dry and cracked, then hides it after repairs', () => {
    const { view, v, mesh, hit } = rig('sedan');
    const panes = panesOf(carModel(v.kind)!.fine.glass);
    const hits: THREE.Vector4[] = mesh.material.uniforms.paneHit!.value;
    v.dents.push({ lx: 0.71, ly: 1.1, lz: -1.32, nx: -1, nz: 0, depth: 0.12 });
    v.dentVersion++;
    view.sync(v, 1 / 60, 0, 0, 0);
    expect(Math.abs(hit.w)).toBe(0);
    expect(view.sound.open).toBe(false);
    expect(mesh.visible).toBe(true);
    expect(panes.some((p, i) => p.at.x > 0.2 && hits[i + 1]!.w > 0)).toBe(true);
    expect(panes.some((p, i) => Math.abs(p.at.x) < 0.2 && hits[i + 1]!.w > 0)).toBe(true);
    expect(panes.every((p, i) => p.at.x >= -0.2 || hits[i + 1]!.w === 0)).toBe(true);
    v.repair();
    view.sync(v, 1 / 60, 0, 0, 0.02);
    expect(mesh.visible).toBe(false);
    view.dispose();
  });

  it('feeds the actual motor phase to audio, finishing the sweep after rain stops hitting the roof', () => {
    const { view, v, motor } = rig('sedan');
    for (let i = 0; i < 94; i++) {
      const rain = i < 20 ? 1 : 0;
      view.sync(v, 1 / 60, rain, 0, i / 60);
      expect(view.sound).toEqual({ stroke: motor.x, wet: motor.w, rain, open: false });
      if (i === 25) {
        expect(view.sound.stroke).toBeLessThan(1);
        expect(view.sound.wet).toBeGreaterThan(0);
      }
    }
    expect(view.sound.stroke).toBeGreaterThan(2);
    view.dispose();
  });

  it('holds the same speed across repeated sweeps at 30, 60 and 120 frames per second', () => {
    const phase = (fps: number) => {
      const { view, v, motor } = rig('compact');
      v.forwardSpeed = 25;
      for (let i = 1; i <= 5 * fps; i++) view.sync(v, 1 / fps, 1, 0, i / fps);
      view.dispose();
      return motor.x;
    };
    const expected = phase(120);
    expect(phase(30)).toBeCloseTo(expected, 8);
    expect(phase(60)).toBeCloseTo(expected, 8);
  });

  it('builds up light rain on dry windows even at 120 Hz', () => {
    const { view, v, mesh, motor } = rig('pickup');
    view.sync(v, 0, 0, 0, 0);
    v.forwardSpeed = 18;
    for (let i = 1; i <= 120; i++) view.sync(v, 1 / 120, 0.12, 0, i / 120);
    const side = mesh.material.uniforms.uSide!.value as THREE.Vector2;
    expect(side.y).toBeGreaterThan(0.05);
    expect(side.x).toBeLessThan(0);
    expect(motor.w).toBeGreaterThan(0.1);
    expect(mesh.visible).toBe(true);
    view.dispose();
  });

  it('sweeps faster at speed, drains downhill at rest and parks after leaving rain mid-stroke', () => {
    const { view, v, motor, axis, flow, arcs, mesh } = rig('sedan');
    view.sync(v, 0, 0.48, 0, 0);
    const slow = motor.z;
    expect(flow.y).toBeLessThan(0);
    view.sync(v, slow, 0.48, 0, slow);
    expect(axis.y).toBeCloseTo(arcs[0]!.w);
    view.sync(v, slow + 0.5, 0.48, 0, slow * 2 + 0.5);
    expect(motor.x).toBeGreaterThan(2);
    expect(axis.x).toBeCloseTo(arcs[0]!.x);
    v.vel.x = 5;
    v.vel.z = v.forwardSpeed = 32;
    view.sync(v, 0.1, 1, 1, 2);
    expect(motor.z).toBeLessThan(slow);
    view.sync(v, 0.3, 1, 1, 2.3);
    expect(flow.y).toBeGreaterThan(0);
    expect(flow.x).toBeLessThan(0);
    expect(axis.y).toBeGreaterThan(0.5);
    view.sync(v, 0.1, 0, 1, 2.4);
    expect(axis.y).toBeGreaterThan(0.5);
    for (let i = 0; i < 180; i++) view.sync(v, 1 / 60, 0, 1, 2.4 + i / 60);
    expect(axis.x).toBeCloseTo(arcs[0]!.x);
    expect(axis.y).toBeCloseTo(arcs[0]!.y);
    expect(motor.w).toBe(0);
    expect(mesh.visible).toBe(false);
    view.dispose();
  });

  it('matches the real front impact, stops on torn glass and clears the damage on repair', () => {
    const { view, v, mesh, wipers, motor, hit } = rig('sedan');
    const glass = carModel(v.kind)!.fine.glass;
    const panes = panesOf(glass);
    const hits = Array.from({ length: PANES + 1 }, () => new THREE.Vector4());
    const strike = (lz: number, depth: number) => {
      v.dents.push({ lx: 0.3, ly: 1, lz, nx: 0, nz: -1, depth });
      v.dentVersion++;
      view.sync(v, 0.1, 1, 0, 0);
      breakPanes(v, panes, hits);
      expect(hit).toEqual(hits[panes.findIndex(p => p.front) + 1]);
    };
    strike(-v.halfL, 0.35);
    expect(Math.abs(hit.w)).toBe(0);
    strike(0.8, 0.19);
    expect(hit.w).toBeLessThan(0);
    expect(motor.w).toBeGreaterThan(0);
    strike(0.8, 0.32);
    expect(hit.w).toBeLessThan(-0.8);
    expect(view.sound).toMatchObject({ open: true, rain: 1, wet: 0 });
    expect(motor.w).toBe(0);
    expect(mesh.material.uniforms.uSide!.value.y).toBeGreaterThan(0);
    expect(mesh.visible).toBe(true);
    v.repair();
    view.sync(v, 0.2, 1, 0, 1);
    expect(view.sound.open).toBe(false);
    expect(Math.abs(hit.w)).toBe(0);
    expect(motor.w).toBeGreaterThan(0);
    v.destroyed = true;
    view.sync(v, 0.1, 1, 0, 2);
    expect(mesh.visible).toBe(false);
    expect(wipers.visible).toBe(false);
    const shared = vi.fn(), own = vi.fn();
    glass.addEventListener('dispose', shared);
    mesh.geometry.addEventListener('dispose', own);
    mesh.material.addEventListener('dispose', own);
    wipers.geometry.addEventListener('dispose', own);
    wipers.material.addEventListener('dispose', own);
    view.dispose();
    expect(own).toHaveBeenCalledTimes(4);
    expect(shared).not.toHaveBeenCalled();
    glass.removeEventListener('dispose', shared);
  });

  it('keeps the procedural cabin clear without a loaded vehicle model', () => {
    const missing = vi.spyOn(assets, 'model').mockReturnValue(undefined);
    try {
      for (const kind of kinds) {
        const { view, mesh, axis, v, hit } = rig(kind);
        view.sync(v, 0.2, 1, 0, 0);
        expect(axis.toArray().every(Number.isFinite)).toBe(true);
        expect(hit.w).toBe(0);
        expect(mesh.visible).toBe(true);
        v.health = v.spec.health * 0.23;
        view.sync(v, 0.2, 1, 0, 0.2);
        expect(mesh.visible).toBe(false);
        view.dispose();
      }
    } finally {
      missing.mockRestore();
    }
  });
});
