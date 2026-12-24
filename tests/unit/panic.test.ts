// Traffic and danger (sim/panic.ts): what drivers do about a shootout, a gun pointed at them and a body in the road.

import { describe, expect, it } from 'vitest';
import { makeBrain } from '../../src/sim/brains';
import type { Vehicle } from '../../src/sim/entities';
import { GUN_REACH, leaveCar } from '../../src/sim/panic';
import { Manoeuvre } from '../../src/sim/panicDriving';
import type { Sim } from '../../src/sim/sim';
import { input, makeSim, step, teleport } from './helpers';

/** A quiet street 1 lane each way, long enough to stop, turn and drive off in: its lane and a point `s` m along it. */
function street(sim: Sim) {
  return sim.roads.gridLanes.find((l) => l.lanesInDir === 1 && l.length > 60 && Math.abs(l.sx) < 250 && Math.abs(l.sz) < 250)!;
}

function car(sim: Sim, s: number, speed = 0, kind: 'sedan' | 'compact' | 'bus' = 'sedan', lane = street(sim)): Vehicle {
  const v = sim.spawnVehicle(kind, lane.sx + lane.dx * s, lane.sz + lane.dz * s, lane.heading);
  v.owner = 'traffic';
  sim.addDriver(v, 'civilian', 'traffic').owner = 'traffic';
  v.ai!.setLane(lane, s);
  v.vel.x = lane.dx * speed;
  v.vel.z = lane.dz * speed;
  return v;
}

const quiet = (seed: number) => {
  const sim = makeSim({ ambient: false, police: false, seed });
  sim.streetCrime.panic = true;
  return sim;
};

describe('traffic in danger', () => {
  it('drivers beside a shootout get away from it, not all in the same way, and nobody goes through a wall', () => {
    const moves = new Set<string>();
    let away = 0;
    let n = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const sim = quiet(seed);
      const lane = street(sim);
      const at = { x: lane.sx + lane.dx * 45, z: lane.sz + lane.dz * 45 };
      const cars = [14, 26].map((s) => car(sim, s, 8));
      for (let i = 0; i < 60 * 40; i++) {
        if (i < 60 * 20 && i % 30 === 0) sim.panic.danger(at.x, at.z, GUN_REACH);
        step(sim, 1 / 60);
        for (const v of cars) if (v.speed > 0.5) expect(sim.world.isFree(v.pos.x, v.pos.z, 0.3)).toBe(true);
        for (const s of sim.panic.scares.values()) if (s.move !== 'notice') moves.add(s.move);
      }
      for (const v of cars) {
        n++;
        if (Math.hypot(v.pos.x - at.x, v.pos.z - at.z) > GUN_REACH || (!v.driver && v.doorOpen)) away++;
      }
    }
    expect(moves.size).toBeGreaterThanOrEqual(4);
    expect(away / n).toBeGreaterThan(0.75);
  });

  it('a driver coming up on one from further off does not drive into it', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const sim = quiet(seed);
      const lane = street(sim);
      const next = lane.turns.find((t) => t.kind === 'straight')?.to ?? lane.turns[0]!.to;
      const at = { x: next.sx + next.dx * 40, z: next.sz + next.dz * 40 };
      const v = car(sim, 4, 10);
      let nearest = Infinity;
      for (let i = 0; i < 60 * 15; i++) {
        if (i % 30 === 0) sim.panic.danger(at.x, at.z, GUN_REACH);
        step(sim, 1 / 60);
        nearest = Math.min(nearest, Math.hypot(v.pos.x - at.x, v.pos.z - at.z));
      }
      expect(nearest).toBeGreaterThan(GUN_REACH - 2);
    }
  });

  it('once it is over nobody keeps out of it any more', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const sim = quiet(seed);
      const lane = street(sim);
      const next = lane.turns.find((t) => t.kind === 'straight')?.to ?? lane.turns[0]!.to;
      const v = car(sim, 4, 10);
      for (let i = 0; i < 60 * 8; i++) {
        if (i % 30 === 0) sim.panic.danger(next.sx + next.dx * 40, next.sz + next.dz * 40, GUN_REACH);
        step(sim, 1 / 60);
      }
      step(sim, 45);
      expect(sim.panic.zones).toHaveLength(0);
      expect(v.ai!.keepOut).toBeNull();
      expect(v.stuckTime).toBeLessThan(20);
    }
  });

  it('no traffic starts in it or on its way into it, and it comes back afterwards', () => {
    const sim = quiet(3);
    const k = sim.panic.danger(0, 0, GUN_REACH);
    expect(sim.panic.closed(20, 0, 1, 0)).toBe(true);
    expect(sim.panic.closed(-90, 0, 1, 0)).toBe(true);
    expect(sim.panic.closed(-90, 0, -1, 0)).toBe(false);
    step(sim, 18);
    expect(k.r).toBeLessThan(GUN_REACH);
    expect(k.r).toBeGreaterThan(0);
    expect(sim.panic.closed(-90, 0, 1, 0)).toBe(false);
    step(sim, 20);
    expect(sim.panic.zones).toHaveLength(0);
    expect(sim.panic.closed(5, 0, 1, 0)).toBe(false);
  });

  it('turns round in a street without leaving it, and drives off the other way', () => {
    for (const kind of ['sedan', 'compact'] as const) {
      const sim = quiet(5);
      const lane = street(sim);
      const v = car(sim, 30, 0, kind);
      const m = new Manoeuvre(sim, v, 'turn', true);
      v.ai!.manoeuvre = m;
      for (let i = 0; i < 60 * 14 && m.result === 'running'; i++) {
        step(sim, 1 / 60);
        expect(sim.world.isOnRoad(v.pos.x, v.pos.z)).toBe(true);
      }
      expect(m.result).toBe('done');
      step(sim, 2.5);
      expect(v.vel.x * lane.dx + v.vel.z * lane.dz).toBeLessThan(-3);
      expect(v.ai!.currentLane()!.heading).not.toBeCloseTo(lane.heading);
    }
  });

  it('a gun held on a driver frightens him; pointed past him it does not', () => {
    for (const hit of [true, false]) {
      const sim = quiet(4);
      const v = car(sim, 30);
      v.ai!.hold = true;
      const p = sim.player;
      const lane = street(sim);
      teleport(sim, v.pos.x + lane.dx * 9, v.pos.z + lane.dz * 9);
      p.inventory.give('pistol', 50);
      p.inventory.current = 'pistol';
      const yaw = Math.atan2(-lane.dx, -lane.dz) + (hit ? 0 : 0.9);
      const cmd = () => input({ aim: true, cameraYaw: yaw, aimOrigin: { x: p.pos.x, y: p.pos.y + 1.6, z: p.pos.z }, aimDir: { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) } });
      step(sim, 1, cmd);
      expect(sim.panic.frightened(v.driver ?? v.lastDriver!) || v.doorOpen).toBe(hit);
    }
  });

  it('stops for a body in the road, and does not wait at it for ever', () => {
    const sim = quiet(6);
    const lane = street(sim);
    const c = sim.spawnCharacter('civilian', lane.sx + lane.dx * 40, lane.sz + lane.dz * 40);
    sim.combat.damageCharacter(c, 1000, null, 'fall', 0, 0, 0);
    const v = car(sim, 8, 9);
    let stood = false;
    let past = false;
    for (let i = 0; i < 60 * 45 && !past; i++) {
      step(sim, 1 / 60);
      const s = (v.pos.x - lane.sx) * lane.dx + (v.pos.z - lane.sz) * lane.dz;
      if (v.speed < 0.5 && s > 20 && s < 40) stood = true;
      if (s > 48) past = true;
    }
    expect(stood).toBe(true);
    expect(past).toBe(true);
  });

  it('a car a fight left in the road is gone within 90 s once out of sight; one looked at, stood beside or driven by the player stays', () => {
    for (const how of ['unseen', 'looked at', 'beside', 'his'] as const) {
      const sim = quiet(7);
      const lane = street(sim);
      const v = car(sim, 30);
      const d = v.driver!;
      sim.unseat(d);
      sim.removeCharacter(d);
      v.doorOpen = true;
      if (how === 'his') v.usedByPlayer = true;
      // 45 m up the street from it (or beside it), looking at it or away.
      const off = how === 'beside' ? 8 : 45;
      teleport(sim, v.pos.x + lane.dx * off, v.pos.z + lane.dz * off);
      const p = sim.player;
      const yaw = Math.atan2(lane.dx, lane.dz) + (how === 'looked at' ? Math.PI : 0);
      const cmd = () => input({ cameraYaw: yaw, aimOrigin: { x: p.pos.x, y: p.pos.y + 2, z: p.pos.z }, aimDir: { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) } });
      sim.panic.danger(v.pos.x, v.pos.z, GUN_REACH);
      step(sim, 20, cmd);
      // Not while the street is still in fear.
      expect(v.removed, how).toBe(false);
      step(sim, 70, cmd);
      expect(v.removed, how).toBe(how === 'unseen');
    }
  });

  it('a police car whose crew is gone is cleared away too; one whose officer is about is not', () => {
    for (const crew of [false, true]) {
      const sim = quiet(7);
      const lane = street(sim);
      const v = sim.spawnVehicle('police', lane.sx + lane.dx * 30, lane.sz + lane.dz * 30, lane.heading);
      v.owner = 'police';
      if (crew) {
        const c = sim.spawnCharacter('cop', v.pos.x + lane.dz * 5, v.pos.z - lane.dx * 5);
        c.brain = makeBrain('stand');
        c.brain.car = v;
      }
      teleport(sim, v.pos.x + lane.dx * 45, v.pos.z + lane.dz * 45);
      const p = sim.player;
      const yaw = Math.atan2(lane.dx, lane.dz);
      sim.panic.danger(v.pos.x, v.pos.z, GUN_REACH);
      step(sim, 90, () => input({ cameraYaw: yaw, aimOrigin: { x: p.pos.x, y: p.pos.y + 2, z: p.pos.z }, aimDir: { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) } }));
      expect(v.removed).toBe(!crew);
    }
  });

  it('a driver who ran comes back for his car', () => {
    const sim = quiet(8);
    const v = car(sim, 30);
    const d = v.driver!;
    teleport(sim, v.pos.x + 200, v.pos.z);
    leaveCar(sim, d, v);
    v.doorOpen = true;
    const zone = sim.panic.danger(v.pos.x, v.pos.z, GUN_REACH);
    sim.panic.bailed.push({ driver: d, car: v, zone, at: sim.time, back: false });
    d.brain!.mode = 'idle';
    d.brain!.modeTimer = 60;
    step(sim, 60);
    expect(v.removed).toBe(false);
    expect(v.driver).toBe(d);
    expect(v.doorOpen).toBe(false);
  });

  it('runs the same twice', () => {
    const run = () => {
      // (Whether a driver comes near in these 25 s is luck. Panics by seed, 1 to 12, counted in the game's own set-up: 0 1 0 0 1 0 0 0 3 0
      // 2 0 with the pavements' plan, 0 2 0 2 1 1 0 1 0 2 0 0 without. Seed 9 has some.)
      const sim = makeSim({ ambient: true, police: true, seed: 9, streetCrime: true });
      sim.cheats.godMode = true;
      const p = sim.player;
      p.inventory.give('rifle', 900);
      p.inventory.current = 'rifle';
      const out: number[] = [];
      for (let i = 0; i < 60 * 25; i++) {
        const yaw = i / 300;
        sim.update(1 / 60, input({ aim: true, fire: i % 90 < 40, firePressed: i % 90 === 0, cameraYaw: yaw, aimOrigin: { x: p.pos.x, y: p.pos.y + 1.7, z: p.pos.z }, aimDir: { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) } }));
        if (i % 60 === 0) for (const v of sim.vehicles) out.push(v.id, v.pos.x, v.pos.z);
      }
      expect(Object.values(sim.panic.counts).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
      return out;
    };
    expect(run()).toEqual(run());
  });
});
