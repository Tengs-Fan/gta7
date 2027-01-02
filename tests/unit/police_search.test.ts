// The search for a player the police have lost: whom they look for (sim/description.ts), where officers on foot look
// (sim/searchParty.ts), what is hidden from a helicopter, and the harbour police's launches (sim/harbourPolice.ts).

import { describe, expect, it } from 'vitest';
import type { Sim } from '../../src/sim/sim';
import { Helicopter } from '../../src/sim/entities';
import { harbourPolice } from '../../src/sim/harbourPolice';
import { SearchParty } from '../../src/sim/searchParty';
import { OUTFITS, wear } from '../../src/sim/outfits';
import { input, makeSim, placeInCar, roadPoint, step, teleport, world } from './helpers';
import { toWorld } from '../../src/world/frame';
import { officer } from './r2_police_helpers';

/** The player at a road point, seen at two stars and then lost, with an officer `off` m from him who stands still. */
function lost(off: number): { sim: Sim } {
  const sim = makeSim();
  sim.streetCrime.gunfights = true;
  const at = roadPoint(sim, 40, 40);
  teleport(sim, at.x, at.z);
  const w = sim.wanted;
  w.setLevel(2);
  w.responseUntil = -Infinity;
  step(sim, 0.5);
  w.lastSeen = sim.time - 4;
  w.searching = true;
  const c = officer(sim, at.x + Math.sin(at.heading) * off, at.z + Math.cos(at.heading) * off);
  c.brain = null;
  return { sim };
}

describe('whom they look for', () => {
  it('knows him at once in the clothes they saw him in', () => {
    const { sim } = lost(14);
    step(sim, 1);
    expect(sim.wanted.searching).toBe(false);
  });

  it('has to look twice at him in other clothes, and is sure in the end', () => {
    const { sim } = lost(6);
    const told: string[] = [];
    sim.events.on('message', (e) => told.push(e.text));
    wear(sim, OUTFITS[1]!);
    step(sim, 1);
    expect(sim.wanted.searching).toBe(true);
    expect(told.some((t) => t.includes('still looking for'))).toBe(true);
    step(sim, 9);
    // Seen in them, they are what he is looked for in.
    expect(sim.wanted.description.changed(sim.player)).toBe(false);
  });

  it('passes him by in other clothes from further off, and he need not leave the search area', () => {
    const { sim } = lost(30);
    wear(sim, OUTFITS[1]!);
    for (let t = 0; t < 25 && sim.wanted.level > 0; t += 1) step(sim, 1);
    expect(sim.wanted.level).toBe(0);
  });

  it('looks for the car they saw', () => {
    const { sim } = lost(30);
    const p = sim.player.pos;
    const a = sim.spawnVehicle('sedan', p.x, p.z, 0, 0xc0392b);
    placeInCar(sim, a);
    sim.wanted.description.seen(sim.player);
    expect(sim.wanted.description.changed(sim.player)).toBe(false);
    expect(sim.wanted.description.text).toContain('red');
    const b = sim.spawnVehicle('sedan', p.x + 8, p.z, 0, 0x1c1c1c);
    sim.unseat(sim.player);
    placeInCar(sim, b);
    expect(sim.wanted.description.changed(sim.player)).toBe(true);
  });
});

describe('what hides him from above', () => {
  it('sees him on a roof, and not under one', () => {
    const sim = makeSim();
    const b = world().layout.buildings.find((q) => q.height > 8 && q.height < 30 && q.tiers.length === 1)!;
    const at = toWorld(b.frame, (b.rect.minX + b.rect.maxX) / 2, (b.rect.minZ + b.rect.maxZ) / 2);
    const h = new Helicopter(sim.newId(), at.x + 6, b.height + 45, at.z + 4);
    expect(sim.wanted.heliSees(h, at.x, at.z, b.height + 0.5)).toBe(true);
    expect(sim.wanted.heliSees(h, at.x, at.z, 0)).toBe(false);
  });
});

describe('officers on foot who lost him', () => {
  it('goes from place to place round where he was, each a different one', () => {
    const { sim } = lost(5);
    teleport(sim, sim.player.pos.x + 400, sim.player.pos.z);
    const w = sim.wanted;
    const at = { x: w.lastSeenX, z: w.lastSeenZ };
    const c = sim.characters.find((o) => o.isLaw)!;
    const s = new SearchParty(sim, 1);
    const stops: Array<[number, number]> = [];
    let still = 0;
    const run = (o: typeof c, x: number, z: number, v: number, dt: number) => {
      const d = Math.hypot(x - o.pos.x, z - o.pos.z) || 1;
      o.pos.x += ((x - o.pos.x) / d) * Math.min(d, v * dt);
      o.pos.z += ((z - o.pos.z) / d) * Math.min(d, v * dt);
      o.moveSpeed = v;
    };
    for (let t = 0; t < 90; t += 1 / 60) {
      sim.time += 1 / 60;
      s.step(c, { ...at, at: 1, vx: 0, vz: 4 }, [c], 1 / 60, run);
      still = c.moveSpeed === 0 ? still + 1 : 0;
      if (still === 30) stops.push([c.pos.x, c.pos.z]);
    }
    expect(stops.length).toBeGreaterThan(4);
    for (const [x, z] of stops) expect(Math.hypot(x - at.x, z - at.z)).toBeLessThan(75);
    for (let i = 1; i < stops.length; i++) expect(Math.hypot(stops[i]![0] - stops[i - 1]![0], stops[i]![1] - stops[i - 1]![1])).toBeGreaterThan(3);
  });
});

describe('the harbour police', () => {
  /** Open water deep enough for a boat all round. */
  const sea = (): [number, number] => {
    const w = world();
    for (let x = 1500; x < 2400; x += 60) {
      for (let z = -300; z < 300; z += 60) {
        let wet = true;
        for (let a = 0; a < 12 && wet; a++) for (let d = 0; d <= 200 && wet; d += 50) wet = w.waterDepth(x + Math.sin(a * 0.52) * d, z + Math.cos(a * 0.52) * d) > 1.3;
        if (wet) return [x, z];
      }
    }
    throw new Error('no open water');
  };

  it('comes for a boat at three stars, and takes a man who lies still', () => {
    const sim = makeSim();
    sim.streetCrime.gunfights = true;
    sim.policeEnabled = true;
    const [x, z] = sea();
    const boat = sim.spawnVehicle('speedboat', x, z, 0);
    placeInCar(sim, boat);
    let busted = false;
    sim.events.on('busted', () => (busted = true));
    for (let t = 0; t < 80 && !busted; t += 1) {
      if (sim.wanted.level < 3) sim.wanted.setLevel(3);
      step(sim, 1);
    }
    expect(busted).toBe(true);
  });

  it('stays at home at two', () => {
    const sim = makeSim();
    sim.streetCrime.gunfights = true;
    sim.policeEnabled = true;
    const [x, z] = sea();
    placeInCar(sim, sim.spawnVehicle('speedboat', x, z, 0));
    for (let t = 0; t < 25; t += 1) {
      if (sim.wanted.level !== 2) sim.wanted.setLevel(2);
      step(sim, 1, input());
    }
    expect(harbourPolice(sim).launches.length).toBe(0);
  });
});
