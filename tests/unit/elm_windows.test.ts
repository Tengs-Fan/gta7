import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildEastElm } from '../../src/render/city/eastElm';
import { shutterOpening } from '../../src/render/city/elmWindows';
import type { CityView } from '../../src/render/city';
import { ELM_POT } from '../../src/world/eastElm';
import { CURB_H } from '../../src/world/constants';
import { localZ, toWorld } from '../../src/world/frame';
import { installCanvasStubs } from '../support/canvasStub';
import { world } from './helpers';

installCanvasStubs();

describe('East Elm shops', () => {
  it('rolls up for work, closes the repair shop at supper and keeps serving until late', () => {
    for (const [hour, cook, tv] of [[5, 0, 0], [6, 1, 0], [8, 1, 1], [17.95, 1, 1], [18.1, 1, 0], [23.4, 0, 0]] as const) {
      expect(shutterOpening(hour, true)).toBe(cook);
      expect(shutterOpening(hour, false)).toBe(tv);
    }
    expect(shutterOpening(18.0375, false)).toBeCloseTo(0.5);
    expect(shutterOpening(5.9625, true)).toBeCloseTo(0.5);
  });

  it('opens both windows inside their original atlas and updates only moving shutters and the set', () => {
    const objects = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
    const city = {
      world: world(), group: new THREE.Group(), kitTextures: [], materials: { signs: [] },
      overhangs: { addOnWall: () => {} },
      add: (g: THREE.BufferGeometry, m: THREE.MeshStandardMaterial, opts: { name: string }) => objects.set(opts.name, new THREE.Mesh(g, m)),
    } as unknown as CityView;
    buildEastElm(city);
    expect(objects.size).toBe(4);
    // Soup stays available after Jo leaves, but a camera across the street shouldn't emit steam.
    const pot = toWorld(city.world.eastElm.get('358:N:1')!.frame, ELM_POT.x, ELM_POT.z);
    const steam: THREE.Vector3[] = [];
    const fx = { vapour: (x: number, y: number, z: number) => { steam.push(new THREE.Vector3(x, y, z)); } };
    const eye = new THREE.Vector3(pot.x, 1.7, pot.z + 20);
    city.elmWindows!.simmer(fx, 1 / 60, eye);
    expect(steam).toHaveLength(0);
    eye.z = pot.z + 2;
    city.elmWindows!.simmer(fx, 1 / 60, eye);
    expect(steam).toHaveLength(2);
    for (const p of steam) {
      expect(p.y).toBeCloseTo(CURB_H + ELM_POT.y);
      expect(Math.hypot(p.x - pot.x, p.z - pot.z)).toBeLessThan(0.2);
    }
    const room = objects.get('elm-windows')!;
    const doors = objects.get('elm-shutters')!;
    expect(doors.material.map).toBe(room.material.map);
    expect(room.material.emissiveMap).toBe(room.material.map);
    const pos = doors.geometry.getAttribute('position') as THREE.BufferAttribute;
    const uv = doors.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const crt = room.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const show = (hours: number, time: number) => city.elmWindows!.update(hours, hours >= 19 ? 1 : 0, time);
    show(3, 0);
    const closed = new Float32Array(pos.array);
    const off = new Float32Array(crt.array);
    show(12, 0);
    const changed = [];
    for (let i = 1; i < closed.length; i += 3) if (pos.array[i]! - closed[i]! > 3) changed.push((i - 1) / 3);
    expect(changed.length).toBe(12);
    expect(crt.array).not.toEqual(off);
    const version = pos.version;
    const test = crt.version;
    show(15, 2);
    expect(pos.version).toBe(version);
    expect(crt.version).toBeGreaterThan(test);
    show(19, 3);
    const tram = new Float32Array(crt.array);
    expect(tram).not.toEqual(off);
    const laid = new Float32Array(pos.array);
    show(19, 3.58);
    expect(crt.array).not.toEqual(tram);
    expect(pos.array).toEqual(laid);
    show(21, 4);
    expect(crt.array).toEqual(off);
    expect(pos.array).not.toEqual(laid);
    for (const k of changed) {
      const onKitchen = localZ(city.world.eastElm.get('358:N:1')!.frame, pos.getX(k), pos.getZ(k));
      expect(onKitchen).toBeGreaterThan(0.14);
      expect(onKitchen).toBeLessThan(0.18);
      expect(uv.getY(k)).toBeGreaterThan(0);
      expect(uv.getY(k)).toBeLessThan(1);
    }
    expect(changed.filter(i => pos.getY(i) > CURB_H + 3)).toHaveLength(6);
    show(23.5, 3.5);
    expect(pos.array).toEqual(closed);
  });

  it('reuses the space beside the cart, with a free strip in front of both counters', () => {
    const w = world();
    for (const id of ['358:N:1', '358:N:0']) {
      const f = w.eastElm.get(id)!;
      for (let x = -f.width / 2; x < f.width / 2; x += 0.1) {
        const p = toWorld(f.frame, x, 2.1);
        expect(w.isFree(p.x, p.z, 0.38)).toBe(true);
        expect(w.isOnRoad(p.x, p.z)).toBe(false);
      }
    }
    const tv = w.eastElm.get('358:N:0')!;
    expect(tv.stands[0]).toEqual(['repair', -1.6]);
    const bench = toWorld(tv.frame, -1.6, 0.55);
    expect(w.isFree(bench.x, bench.z, 0.36)).toBe(false);
  });
});
