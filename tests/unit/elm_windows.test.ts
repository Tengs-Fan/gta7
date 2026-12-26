import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Overhangs } from '../../src/render/overhangs';
import { buildCoverMap, coverAt, COVER_CELL, COVER_NONE } from '../../src/render/rainCover';
import { GeoBuilder } from '../../src/render/geo';
import { fireEscape } from '../../src/render/cityArchitecture';
import { plainStreetSides } from '../../src/render/city/buildings';
import { Rain } from '../../src/render/rain';
import { ElmRunoff } from '../../src/render/city/elmRunoff';
import { buildEastElm } from '../../src/render/city/eastElm';
import { shutterOpening } from '../../src/render/city/elmWindows';
import { FourPhotos } from '../../src/render/city/fourPhotos';
import type { CityView } from '../../src/render/city';
import { setCounterKey } from '../../src/render/people/counterLight';
import { applySave, parseSave, Progress, serialize } from '../../src/sim/progress';
import { FOUR_OCLOCK_ID, NOODLES, NOTICE_X } from '../../src/world/country/lanternLane';
import { ELM_COOK, ELM_POT, ELM_TECH } from '../../src/world/eastElm';
import { CURB_H } from '../../src/world/constants';
import { localX, localZ, toWorld } from '../../src/world/frame';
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

  function buildBlock() {
    const objects = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
    const city = {
      world: world(), group: new THREE.Group(), kitTextures: [], materials: { signs: [] },
      overhangs: new Overhangs(),
      add: (g: THREE.BufferGeometry, m: THREE.MeshStandardMaterial, opts: { name: string }) => objects.set(opts.name, new THREE.Mesh(g, m)),
    } as unknown as CityView;
    buildEastElm(city);
    return { city, objects };
  }

  it('keeps the cook, technician and club line dry without sheltering the whole pavement', () => {
    const { city } = buildBlock();
    const rain = buildCoverMap(city.world, COVER_CELL, city.overhangs);
    expect(city.overhangs.count).toBe(5);
    for (const [key, stand] of [['358:N:1', ELM_COOK], ['358:N:0', ELM_TECH]] as const) {
      const f = city.world.eastElm.get(key)!.frame;
      const p = toWorld(f, stand.x, stand.z);
      expect(coverAt(rain, p.x, p.z)).toBeCloseTo(CURB_H + 2.63);
    }
    for (const e of city.overhangs) {
      for (let x = e.minX + 0.25; x < e.maxX - 0.25; x += 0.25) {
        const a = toWorld(e.frame, x, e.maxZ - 0.25);
        const b = toWorld(e.frame, x, e.maxZ + 0.25);
        expect(coverAt(rain, a.x, a.z)).toBeGreaterThan(2.6);
        expect(coverAt(rain, b.x, b.z)).toBe(COVER_NONE);
      }
    }
  });

  it('starts runoff at the actual hems and draws it only on the block in a shower', () => {
    const { city } = buildBlock();
    const rain = new Rain(buildCoverMap(city.world, COVER_CELL, city.overhangs));
    const drips = new ElmRunoff(city.world.eastElm.values(), city.overhangs, rain);
    const { mesh } = drips;
    const lips = mesh.geometry.getAttribute('aLip');
    const roofs = [...city.overhangs];
    const hits = new Set();
    for (let i = 0; i < lips.count; i++) {
      const x = lips.getX(i), z = lips.getZ(i);
      const roof = roofs.find(o => {
        const a = localX(o.frame, x, z);
        return a > o.minX && a < o.maxX && Math.abs(localZ(o.frame, x, z) - o.maxZ) < 0.02;
      });
      expect(lips.getY(i)).toBeCloseTo(roof!.y0);
      hits.add(roof);
    }
    expect(hits.size).toBe(roofs.length);
    const eye = new THREE.Vector3(lips.getX(0), 1.65, lips.getZ(0));
    drips.update(0, eye, 0);
    expect(mesh.visible).toBe(false);
    drips.update(1.5, eye, 1);
    expect(mesh.visible).toBe(true);
    expect(mesh.material.uniforms.uRain).toBe(rain.uniforms.uRain);
    expect(mesh.material.uniforms.uTime!.value).toBe(1.5);
    expect(mesh.material.forceSinglePass).toBe(true);
    drips.update(2, eye.set(0, 2, 0), 1);
    expect(mesh.visible).toBe(false);
    drips.dispose();
    rain.dispose();
  });

  it('keeps the ROOMS sign clear of the iron stairs and chases only the small lamps at dusk', () => {
    const { objects, city } = buildBlock();
    const sign = objects.get('elm-signs')!;
    expect(objects.size).toBe(4);
    const atlas = sign.material.map!.image as HTMLCanvasElement;
    expect([atlas.width, atlas.height]).toEqual([1664, 2560]);
    const face = city.world.eastElm.get('365:N:2')!.frame;
    const house = city.world.layout.buildings.find(b => b.id === 365)!;
    const rail = new GeoBuilder();
    expect(fireEscape(rail, house, house.tiers[0]!, CURB_H + house.groundH, plainStreetSides(house))).toBeGreaterThan(1);
    rail.stand(house.frame);
    const stairs = rail.build().getAttribute('position');
    let left = Infinity;
    for (let i = 0; i < stairs.count; i++) left = Math.min(left, localX(face, stairs.getX(i), stairs.getZ(i)));
    const pos = sign.geometry.getAttribute('position');
    let right = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = localX(face, pos.getX(i), pos.getZ(i));
      if (Math.abs(x) < 3 && pos.getY(i) > 4.7) right = Math.max(right, x);
    }
    expect(right).toBeGreaterThan(-3);
    expect(right + 0.25).toBeLessThan(left);

    const uv = sign.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const plain = new Float32Array(uv.array);
    const updates = uv.version;
    city.elmWindows!.update(13, 0, 0);
    city.elmWindows!.update(13, 0, 3.2);
    expect(uv.version).toBe(updates);
    city.elmWindows!.update(22, 1, 4);
    const lit = new Float32Array(uv.array);
    city.elmWindows!.update(22, 1, 4.01);
    expect(uv.version).toBe(updates + 1);
    city.elmWindows!.update(22, 1, 4.5);
    expect(uv.array).not.toEqual(lit);
    // No changes to the readable letters or to the TV and the roller doors' shared atlas.
    for (let i = 0; i < uv.count; i++) if (uv.getY(i) !== plain[i * 2 + 1]) {
      expect(uv.getX(i) * atlas.width).toBeGreaterThan(1584);
      expect((1 - uv.getY(i)) * atlas.height).toBeGreaterThan(2240);
    }
    city.elmWindows!.update(13, 0, 7);
    expect(uv.array).toEqual(plain);
  });

  it('opens both windows inside their original atlas and updates only moving shutters and the set', () => {
    const { city, objects } = buildBlock();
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

describe('Jo and Kit’s photographs', () => {
  const frame = world().eastElm.get('358:N:1')!.frame;
  const door = toWorld(frame, NOTICE_X, 1.48);

  it('changes the notice after a saved rescue, keeps it up at night and restores it on starting over', () => {
    const pictures = new FourPhotos(frame);
    const { board, photo } = pictures;
    const uv = board.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const blank = new Progress();
    pictures.update(blank, 12, 0, door);
    expect(board.visible).toBe(true);
    expect(uv.getX(0)).toBeLessThan(0.5);
    const day = board.material.emissiveIntensity;
    pictures.update(blank, 21, 1, NOODLES.customer);
    expect(photo.visible).toBe(false);

    const progress = new Progress(), restored = new Progress();
    progress.markDone(FOUR_OCLOCK_ID);
    const save = parseSave(JSON.parse(JSON.stringify(serialize(progress, [], 0, 2, 3))))!;
    applySave(restored, save);
    pictures.update(restored, 2, 1, door);
    expect(board.visible).toBe(true);
    expect(board.material.emissiveIntensity).toBeGreaterThan(day);
    expect(uv.getX(0)).toBeGreaterThan(0.5);
    const version = uv.version;
    pictures.update(restored, 7, 0, door);
    expect(uv.version).toBe(version);
    for (const hours of [13, 19, 0.5, 3]) {
      pictures.update(restored, hours, 1, NOODLES.customer);
      expect(board.visible).toBe(false);
      expect(photo.visible).toBe(hours === 19 || hours === 0.5);
    }
    pictures.update(blank, 12, 0, door);
    expect(uv.getX(0)).toBeLessThan(0.5);
    expect(board.material).toBe(photo.material);
  });

  it('clears the kitchen counter and the roller door, and fits the reserved slot on the noodle stall', () => {
    const { board, photo } = new FourPhotos(frame);
    const pos = board.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = localX(frame, pos.getX(i), pos.getZ(i));
      const z = localZ(frame, pos.getX(i), pos.getZ(i));
      expect(x).toBeGreaterThan(1.8);
      expect(x).toBeLessThan(world().eastElm.get('358:N:1')!.width / 2);
      expect(z).toBeGreaterThan(0.167);
      expect(z).toBeLessThan(0.56);
    }
    const { x, y, z, width } = NOODLES.photo;
    photo.geometry.computeBoundingBox();
    const { min, max } = photo.geometry.boundingBox!;
    expect(min.x).toBeGreaterThan(x - 0.2);
    expect(max.x).toBeLessThan(x + 0.2);
    expect(min.y).toBeCloseTo(y, 4);
    expect(max.y).toBeLessThan(y + 0.42);
    expect(min.z).toBeGreaterThan(z - width / 2);
    expect(max.z).toBeLessThan(z + width / 2);
  });
});

describe('Lights under the kitchen awnings', () => {
  const w = world();
  const lamp = () => ({
    at: { value: new THREE.Vector3() }, light: { value: new THREE.Color() }, scale: { value: 1 },
  });

  it('casts over the cooks’ faces from the counter, falling off before the next shop', () => {
    const f = w.eastElm.get('358:N:1')!.frame;
    const jo = toWorld(f, ELM_COOK.x, ELM_COOK.z);
    for (const cook of [NOODLES.cook, jo]) {
      const key = lamp();
      const eye = new THREE.Vector3(cook.x, CURB_H + 1.6, cook.z);
      expect(setCounterKey(eye, w, key, 1, 1)).toBe(true);
      const { x, y, z } = key.at.value;
      expect(y).toBeGreaterThan(eye.y);
      if (cook === jo) {
        expect(localX(f, x, z)).toBeGreaterThan(ELM_COOK.x);
        expect(localZ(f, x, z)).toBeGreaterThan(ELM_COOK.z);
      } else {
        expect(x).toBeLessThan(NOODLES.counter.minX);
      }
      expect(eye.distanceTo(key.at.value) * key.scale.value).toBeLessThan(4.5);
      expect(4 * key.scale.value).toBeGreaterThan(7);
    }
  });

  it('balances the warm light with exposure and daylight, fading to zero in distant views', () => {
    const key = lamp();
    const eye = { ...NOODLES.customer, y: 1.65 };
    const light = key.light.value;
    setCounterKey(eye, w, key, 1, 1);
    const full = light.r;
    expect(full).toBeGreaterThan(light.g);
    expect(light.g).toBeGreaterThan(light.b);
    setCounterKey(eye, w, key, 2, 1);
    expect(light.r * 2).toBeCloseTo(full);
    setCounterKey(eye, w, key, 1, 0);
    expect(light.r).toBeGreaterThan(0);
    expect(light.r).toBeLessThan(full);
    eye.x -= 18;
    expect(setCounterKey(eye, w, key, 1, 1)).toBe(true);
    expect(light.r).toBeGreaterThan(0);
    expect(light.r).toBeLessThan(full);
    eye.x -= 8;
    expect(setCounterKey(eye, w, key, 1, 1)).toBe(false);
  });
});
