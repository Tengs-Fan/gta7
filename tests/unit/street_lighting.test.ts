import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { nightSources, StreetLighting } from '../../src/render/streetLighting';
import { garageLights } from '../../src/render/garageLights';
import { contactSpot } from '../../src/sim/missions/people';
import { wallLamps } from '../../src/world/wallLamps';
import { world } from './helpers';

describe('local street lighting', () => {
  it('illuminates nearby lamps at night, follows break/restore state, and fades on leaving', () => {
    const w = world();
    const index = w.layout.props.findIndex((p) => p.kind === 'lamp');
    const p = w.layout.props[index]!;
    const lights = new StreetLighting(w);
    const camera = new THREE.Vector3(p.x, p.y + 2, p.z);
    const spots = lights.group.children.filter((c): c is THREE.SpotLight => c instanceof THREE.SpotLight);
    const tick = (night: number) => { for (let i = 0; i < 8; i++) lights.update(camera, night, 0.1); };
    tick(1);
    const x = p.x + Math.sin(p.rot) * 1.55 * p.scale;
    const z = p.z + Math.cos(p.rot) * 1.55 * p.scale;
    const atLamp = () => spots.find((l) => Math.abs(l.position.x - x) < 1e-6 && Math.abs(l.position.z - z) < 1e-6);
    expect(atLamp()?.intensity).toBeGreaterThan(0);
    const collider = w.grid.colliders[w.propColliders[index]!]!;
    collider.broken = true;
    try {
      lights.update(camera, 1, 0.1);
      expect(atLamp()?.intensity ?? 0).toBe(0);
    } finally {
      collider.broken = false;
    }
    tick(1);
    expect(atLamp()?.intensity).toBeGreaterThan(0);
    tick(0);
    expect(spots.every((l) => l.intensity === 0)).toBe(true);
    tick(1);
    camera.set(10000, 0, 10000);
    tick(1);
    expect(spots.every((l) => l.intensity === 0)).toBe(true);
  });

  it('keeps the six standing lamps and lanterns nearest the camera, as the sorted list did, without walking a list it builds each frame', () => {
    const w = world();
    const lights = new StreetLighting(w);
    const spots = lights.group.children.filter((c): c is THREE.SpotLight => c instanceof THREE.SpotLight);
    const lamps = w.layout.props.flatMap((p, i) => (p.kind === 'lamp' ? [i] : []));
    let checked = 0;
    for (const p of lamps.filter((_, k) => k % 97 === 0).map((i) => w.layout.props[i]!)) {
      const camera = new THREE.Vector3(p.x + 7, 2, p.z - 5);
      for (let i = 0; i < 30; i++) lights.update(camera, 1, 0.1);
      // The old rule: every lamp within 44 m, by distance (the earlier of two as near), the first six.
      const heads = [
        ...lamps.map((i) => w.layout.props[i]!).map((q) => ({ x: q.x, z: q.z, hx: q.x + Math.sin(q.rot) * 1.55 * q.scale, hz: q.z + Math.cos(q.rot) * 1.55 * q.scale })),
        ...[...garageLights(w), ...wallLamps(w.layout), ...w.parkLamps].map((q) => ({ x: q.x, z: q.z, hx: q.x, hz: q.z })),
      ];
      const want = heads
        .map((q) => ({ q, d: (q.x - camera.x) ** 2 + (q.z - camera.z) ** 2 }))
        .filter(({ d }) => d < 44 * 44)
        .sort((a, b) => a.d - b.d)
        .slice(0, 6)
        .map(({ q }) => `${q.hx.toFixed(3)},${q.hz.toFixed(3)}`)
        .sort();
      const lit = spots.filter((l) => l.intensity > 0).map((l) => `${l.position.x.toFixed(3)},${l.position.z.toFixed(3)}`).sort();
      expect(lit).toEqual(want);
      checked++;
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('lights a car at Azur Customs and gives the spot back to a warm street lamp as it leaves', () => {
    const w = world();
    const pool = new StreetLighting(w);
    const lamps = pool.group.children.filter((o): o is THREE.SpotLight => o instanceof THREE.SpotLight);
    const sources = nightSources(w);
    const tick = (p: { x: number; z: number }) => {
      for (let i = 0; i < 10; i++) pool.update(new THREE.Vector3(p.x, 2, p.z), 1, 0.1);
    };
    for (const p of garageLights(w)) {
      tick(p);
      const light = lamps.find((s) => s.position.x === p.x && s.position.z === p.z);
      expect(light?.intensity).toBeGreaterThan(0);
      expect(light!.color.b).toBeGreaterThan(light!.color.r);
      expect(sources.some((s) => s.x === p.x && s.z === p.z && s.dy < 0 && s.b > s.r)).toBe(true);
    }
    tick(w.layout.props.find((p) => p.kind === 'lamp' && Math.abs(p.x) > 180)!);
    const on = lamps.filter((l) => l.intensity > 0);
    expect(on.length).toBeGreaterThan(0);
    for (const l of on) expect(l.color.r).toBeGreaterThan(l.color.b);
  });

  it("a work lamp on Lou's garage lights the place where she talks to people, on every tier and as a spot on High", () => {
    const w = world();
    const [lamp] = wallLamps(w.layout);
    const lou = contactSpot(w, w.layout.pois.find((p) => p.id === 'lou')!);
    expect(Math.hypot(lamp!.x - lou.x, lamp!.z - lou.z)).toBeLessThan(8);
    expect(w.lineOfSight(lamp!.x, lamp!.y, lamp!.z, lou.x, 1.6, lou.z)).toBe(true);
    expect(nightSources(w).some((s) => s.x === lamp!.x && s.z === lamp!.z && s.dx > 0 && s.dy < 0)).toBe(true);
    const lights = new StreetLighting(w);
    for (let i = 0; i < 8; i++) lights.update(new THREE.Vector3(lou.x, 2, lou.z), 1, 0.1);
    const spot = lights.group.children.find((c): c is THREE.SpotLight => c instanceof THREE.SpotLight && c.position.x === lamp!.x && c.position.z === lamp!.z);
    expect(spot?.intensity).toBeGreaterThan(0);
  });
});
