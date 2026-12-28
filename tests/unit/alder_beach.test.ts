import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { alderSand } from '../../src/render/country/alderBeach';
import { STONE_SEATS } from '../../src/sim/entities';
import { Sim } from '../../src/sim/sim';
import { CURB_H, WATER_Y } from '../../src/world/constants';
import {
  ALDER_LOGS, ALDER_STANDS, BEACH_MATS, BEACH_SECTIONS, beachSection, onAlderSand,
} from '../../src/world/country/alderBeach';
import { ALDER_POOL } from '../../src/world/country/westCoast';
import { SOUTHBANK } from '../../src/world/country/westCity';
import { input, step, teleport, world } from './helpers';

const w = world();

describe('Alder Beach', () => {
  it('renders a continuous dry bank down to the high water mark, then a navigable channel', () => {
    const sand = new THREE.Mesh(alderSand(3), new THREE.MeshBasicMaterial());
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    for (const s of BEACH_SECTIONS.slice(1, -1)) {
      expect(w.groundHeight(s.x + 0.07, s.z)).toBeCloseTo(CURB_H);
      expect(w.groundHeight(s.tide, s.z)).toBeCloseTo(WATER_Y);
      expect(w.waterDepth(s.tide - 11, s.z)).toBeGreaterThan(4);
      if (s.x - s.tide < 3) continue;
      const z = s.z + 0.36;
      const { x: curb, tide } = beachSection(z);
      for (const k of [0.03, 0.36, 0.81, 1.12]) {
        const x = curb + k * (tide - curb);
        ray.ray.origin.set(x, 4, z);
        const hit = ray.intersectObject(sand, false)[0];
        expect(hit, x + ', ' + z).toBeDefined();
        expect(Math.abs(hit!.point.y - w.groundHeight(x, z))).toBeLessThan(0.018);
      }
    }
    sand.geometry.dispose();
    sand.material.dispose();
  });

  it('keeps a clear path from every mat out to the water between the towers and cedar logs', () => {
    for (const { f } of ALDER_LOGS) expect(w.isFree(f.x, f.z, 0.2)).toBe(false);
    for (const { x, z } of ALDER_STANDS) expect(w.isFree(x, z, 0.2)).toBe(false);
    for (const z of BEACH_MATS) {
      const s = beachSection(z);
      let y = CURB_H;
      for (let x = s.x + 2; x >= s.tide; x -= 0.25) {
        expect(w.isFree(x, z, 0.48), x + ', ' + z).toBe(true);
        const here = w.groundHeight(x, z);
        expect(here).toBeLessThanOrEqual(y);
        expect(y - here).toBeLessThan(0.08);
        y = here;
      }
    }
  });

  it('moves from the seawall to swimming and back without a jump or a teleport', () => {
    const sim = new Sim({ world: w, seed: 2, ambient: false, police: false });
    const z = 908, s = beachSection(z);
    teleport(sim, s.x + 3, z);
    const go = (dir: number, stop: () => boolean) => {
      const action = input({ moveZ: 1, sprint: true, cameraYaw: dir * Math.PI / 2 });
      for (let k = 0; k < 850 && !stop(); k++) sim.update(1 / 60, action);
      expect(stop()).toBe(true);
    };
    go(-1, () => sim.player.state === 'swimming');
    expect(sim.player.pos.x).toBeLessThan(s.tide);
    go(1, () => sim.player.pos.x >= s.x + 0.4);
    expect(sim.player.state).toBe('normal');
    expect(sim.player.pos.y).toBeCloseTo(CURB_H);
    expect(w.zoneName(sim.player.pos.x, sim.player.pos.z)).toBe(SOUTHBANK);
  });

  it('lets the player swim the full length of Alder Baths and climb onto the far deck', () => {
    const sim = new Sim({ world: w, seed: 2, ambient: false, police: false });
    const { minX, maxX, minZ } = ALDER_POOL;
    const lane = minZ + 2.9 * 2.5;
    teleport(sim, minX - 1.2, lane);
    const go = input({ moveZ: 1, cameraYaw: Math.PI / 2 });
    let first = Infinity, last = -Infinity;
    for (let k = 0; k < 2400 && sim.player.pos.x < maxX + 0.4; k++) {
      sim.update(1 / 60, go);
      if (sim.player.state !== 'swimming') continue;
      first = Math.min(first, sim.player.pos.x);
      last = sim.player.pos.x;
    }
    expect(first).toBeLessThan(minX + 2);
    expect(last).toBeGreaterThan(maxX - 0.3);
    expect(sim.player.state).toBe('normal');
    expect(sim.player.pos.y).toBeCloseTo(CURB_H);
    expect(sim.player.pos.z).toBeCloseTo(lane);
  });

  it('seats visitors on the outer logs and lets them walk away along the dry sand', () => {
    const sim = new Sim({ world: w, seed: 11, startHour: 15, ambient: false, police: false });
    teleport(sim, -3745, 842);
    for (let i = 0; i < 5; i++) sim.peds.life.spawnSeated(3, true);
    const c = sim.characters.find(p => p.sit === 1 && p.seatProp >= STONE_SEATS && onAlderSand(p.pos.x, p.pos.z));
    expect(c).toBeDefined();
    expect(Math.sin(c!.heading)).toBeLessThan(-0.75);
    c!.brain!.modeTimer = 0.1;
    step(sim, 3);
    expect(c!.seatProp).toBe(-1);
    expect(c!.sit).toBe(0);
    expect(c!.state).toBe('normal');
    expect(w.isFree(c!.pos.x, c!.pos.z, 0.24)).toBe(true);
  });
});
