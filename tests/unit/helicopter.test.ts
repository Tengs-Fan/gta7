// The police helicopter's model (render/helicopter.ts, built by scripts/assets/heli): where it is drawn, in how many
// draws, how it leans and turns its rotors, and its lamps.

import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadAssetsFromDisk } from '../../src/render/assets/testing';
import { helicopterGlows, helicopterModel, poseHelicopter } from '../../src/render/helicopter';
import type { LampGlow } from '../../src/render/lightSprites';
import { MarkerView } from '../../src/render/markers';
import { Helicopter } from '../../src/sim/entities';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (e) => e.id === 'air.helicopter' });
});

const meshes = (o: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = [];
  o.traverse((m) => m instanceof THREE.Mesh && out.push(m));
  return out;
};

describe("the police helicopter's model", () => {
  it('stands on its skids 1.4 m under its middle, 5.4 m of rotor either side, in no more draws than the plain one it replaces', () => {
    const g = helicopterModel()!;
    const hull = new THREE.Box3().setFromObject(g.children[0]!);
    expect(hull.min.y).toBeCloseTo(-1.42, 1);
    expect(hull.max.z).toBeGreaterThan(2.7);
    expect(hull.min.z).toBeGreaterThan(-7.6);
    expect(Math.max(hull.max.x, -hull.min.x)).toBeLessThan(1.4);
    const rotor = g.getObjectByName('rotor')!;
    const disc = new THREE.Box3().setFromObject(rotor);
    expect(disc.max.x).toBeCloseTo(5.35, 1);
    // The blades clear the cabin's roof and the tail.
    expect(rotor.position.y).toBeGreaterThan(1.5);
    expect(g.getObjectByName('tailRotor')).toBeDefined();
    expect(meshes(g).length).toBeLessThanOrEqual(6);
    let triangles = 0;
    for (const m of meshes(g)) {
      triangles += m.geometry.getIndex()!.count / 3;
      const n = m.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
      if (n) for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 1);
    }
    expect(triangles).toBeLessThan(12000);
  });

  it('is what MarkerView draws, its rotors turning about their hubs', () => {
    const view = new MarkerView();
    const h = new Helicopter(1, 10, 40, 20);
    h.rotor = 1;
    view.syncHelis([h], 1, () => 0);
    const rotor = view.group.getObjectByName('rotor')!;
    expect(rotor.rotation.y).toBe(1);
    expect(view.group.getObjectByName('tailRotor')!.rotation.x).toBeCloseTo(1.6);
    expect(rotor.position.y).toBeGreaterThan(1.5);
  });

  it('leans nose down into its way and over to the side it slides to, no more than a quarter radian; it tumbles as it falls', () => {
    const g = new THREE.Object3D();
    g.rotation.order = 'YXZ';
    const h = new Helicopter(1, 0, 40, 0);
    h.heading = 0.7;
    const go = (ahead: number, left: number) => {
      h.vel.x = Math.sin(h.heading) * ahead + Math.cos(h.heading) * left;
      h.vel.z = Math.cos(h.heading) * ahead - Math.sin(h.heading) * left;
      poseHelicopter(g, h);
      return { nose: new THREE.Vector3(0, 0, 1).applyEuler(g.rotation).y, left: new THREE.Vector3(1, 0, 0).applyEuler(g.rotation).y };
    };
    expect(go(0, 0).nose).toBeCloseTo(0);
    expect(go(12, 0).nose).toBeLessThan(-0.1);
    expect(go(0, 12).left).toBeLessThan(-0.1);
    expect(go(0, -12).left).toBeGreaterThan(0.1);
    expect(go(400, 0).nose).toBeGreaterThan(-0.25);
    h.crashing = true;
    h.rotor = 5;
    expect(go(0, 0).nose).not.toBeCloseTo(0);
  });

  it('flashes red beacons at any hour, shows red to port and green to starboard after dark, and nothing once shot down', () => {
    const h = new Helicopter(1, 100, 40, 50);
    h.heading = Math.PI / 2;
    const at = (time: number, lights: boolean): LampGlow[] => {
      const out: LampGlow[] = [];
      helicopterGlows(h, time, lights, (g) => out.push({ ...g }));
      return out;
    };
    const night = at(0, true);
    // (Heading +x, its left is -z.)
    expect(night.find((g) => g.kind === 'navRed')!.z).toBeCloseTo(50 - 1.2, 1);
    expect(night.find((g) => g.kind === 'navGreen')!.z).toBeCloseTo(50 + 1.2, 1);
    const flashes = Array.from({ length: 240 }, (_, i) => at(i / 100, false));
    expect(flashes.every((f) => f.every((g) => g.kind === 'beacon'))).toBe(true);
    const lit = flashes.filter((f) => f.length > 0).length / 240;
    expect(lit).toBeGreaterThan(0.1);
    expect(lit).toBeLessThan(0.4);
    h.destroyed = true;
    expect(at(0, true)).toHaveLength(0);
  });
});
