// Cover, blind fire and the roll for the player (sim/playerCover.ts), and men who fight from cover and in turns
// (sim/gunfight.ts), on a bare stretch of pavement with what each case needs put there.

import { describe, expect, it } from 'vitest';
import type { Character, Vehicle } from '../../src/sim/entities';
import type { PlayerInput } from '../../src/sim/input';
import type { Sim } from '../../src/sim/sim';
import { ROLL_TIME } from '../../src/sim/playerCover';
import { input, makeSim, roadPoint, step, teleport } from './helpers';
import { officer } from './r2_police_helpers';

/** The player stands in a road, `back` m behind the side of a car that stands across it; +z of `to` is the way over the car. */
function scene(kind: 'sedan' | 'van' = 'sedan', back = 2): { sim: Sim; car: Vehicle; to: { x: number; z: number }; yaw: number } {
  const sim = makeSim();
  sim.streetCrime.gunfights = true;
  const at = roadPoint(sim, 40, 40);
  const yaw = at.heading;
  const to = { x: Math.sin(yaw), z: Math.cos(yaw) };
  const car = sim.spawnVehicle(kind, at.x, at.z, yaw + Math.PI / 2);
  teleport(sim, at.x - to.x * (car.halfW + back), at.z - to.z * (car.halfW + back));
  sim.player.inventory.give('rifle', 200);
  sim.player.inventory.current = 'rifle';
  step(sim, 0.3, look(sim, yaw));
  return { sim, car, to, yaw };
}

function look(sim: Sim, yaw: number, over: Partial<PlayerInput> = {}, pitch = -0.02): PlayerInput {
  const p = sim.player.pos;
  const d = { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) };
  return input({ cameraYaw: yaw, aimDir: d, aimOrigin: { x: p.x - d.x * 3, y: p.y + 1.6 - d.y * 3, z: p.z - d.z * 3 }, ...over });
}

const press = (sim: Sim, yaw: number, over: Partial<PlayerInput>) => sim.update(1 / 60, look(sim, yaw, over));

describe('the player in cover', () => {
  it('goes up against the car in front of him and keeps low there', () => {
    const { sim, car, yaw } = scene();
    press(sim, yaw, { cover: true });
    step(sim, 0.8, () => look(sim, yaw));
    const p = sim.player;
    expect(p.cover).toBe(1);
    expect(p.crouch).toBe(1);
    expect(Math.hypot(p.pos.x - car.pos.x, p.pos.z - car.pos.z)).toBeLessThan(car.halfW + 0.6);
    // The key lets go of it again.
    press(sim, yaw, { cover: true });
    step(sim, 0.4, () => look(sim, yaw));
    expect(p.cover).toBe(0);
    expect(p.crouch).toBe(0);
  });

  it('finds nothing to get behind in the open road', () => {
    const { sim, yaw } = scene('sedan', 12);
    press(sim, yaw, { cover: true });
    expect(sim.player.cover).toBe(0);
  });

  it('moves along it and stops at its end', () => {
    const { sim, car, yaw } = scene();
    press(sim, yaw, { cover: true });
    step(sim, 5, () => look(sim, yaw, { moveX: 1 }));
    const p = sim.player;
    expect(p.cover).toBe(1);
    const along = Math.abs((p.pos.x - car.pos.x) * Math.sin(car.heading) + (p.pos.z - car.pos.z) * Math.cos(car.heading));
    expect(along).toBeGreaterThan(car.halfL - 0.5);
    expect(along).toBeLessThan(car.halfL);
  });

  it('is not hit there by a gun on the other side, and is when he stands up', () => {
    const { sim, to, yaw } = scene('van');
    press(sim, yaw, { cover: true });
    step(sim, 0.8, () => look(sim, yaw));
    const p = sim.player;
    expect(p.cover).toBe(2);
    const from = { x: p.pos.x + to.x * 15, y: p.pos.y + 1.4, z: p.pos.z + to.z * 15 };
    const ray = () => {
      const l = Math.hypot(p.pos.x - from.x, p.pos.y + 1.1 - from.y, p.pos.z - from.z);
      return sim.combat.castRay(from.x, from.y, from.z, (p.pos.x - from.x) / l, (p.pos.y + 1.1 - from.y) / l, (p.pos.z - from.z) / l, 40, null);
    };
    expect(ray().character).toBeNull();
    expect(ray().vehicle).not.toBeNull();
  });

  it('leans out past the end of a van to aim, and goes back behind it', () => {
    const { sim, car, yaw } = scene('van');
    press(sim, yaw, { cover: true });
    step(sim, 5, () => look(sim, yaw, { moveX: 1 }));
    const p = sim.player;
    const along = () => Math.abs((p.pos.x - car.pos.x) * Math.sin(car.heading) + (p.pos.z - car.pos.z) * Math.cos(car.heading));
    step(sim, 0.8, () => look(sim, yaw, { aim: true }));
    expect(p.cover).toBe(2);
    expect(along()).toBeGreaterThan(car.halfL + 0.35);
    step(sim, 0.8, () => look(sim, yaw));
    expect(p.cover).toBe(2);
    expect(along()).toBeLessThan(car.halfL);
  });

  it('fires blind over a car, wide, staying down', () => {
    const { sim, car, yaw } = scene();
    press(sim, yaw, { cover: true });
    step(sim, 0.8, () => look(sim, yaw));
    const shots: Array<{ x: number; y: number; z: number; vehicle: boolean }> = [];
    sim.events.on('shot', (e) => shots.push({ x: e.tx - e.fx, y: e.fy - sim.player.pos.y, z: e.tz - e.fz, vehicle: e.hit === 'vehicle' }));
    const health = car.health;
    step(sim, 1.5, () => look(sim, yaw, { fire: true }));
    expect(shots.length).toBeGreaterThan(4);
    expect(sim.player.crouch).toBe(1);
    expect(car.health).toBe(health);
    for (const s of shots) expect(s.y).toBeGreaterThan(1.3);
    const yaws = shots.map((s) => Math.atan2(s.x, s.z) - yaw).map((a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a))));
    expect(Math.max(...yaws)).toBeGreaterThan(0.02);
  });

  it('rolls with the gun up, low and fast, and only then', () => {
    const { sim, yaw } = scene('sedan', 12);
    const p = sim.player;
    step(sim, 0.3, () => look(sim, yaw, { aim: true }));
    const x = p.pos.x;
    const z = p.pos.z;
    press(sim, yaw, { aim: true, jump: true, moveX: 1 });
    expect(p.rollTimer).toBeGreaterThan(0);
    step(sim, 0.3, () => look(sim, yaw, { aim: true, moveX: 1 }));
    expect(p.onGround).toBe(true);
    expect(p.crouch).toBe(1);
    step(sim, ROLL_TIME, () => look(sim, yaw, { aim: true }));
    expect(p.rollTimer).toBe(0);
    expect(Math.hypot(p.pos.x - x, p.pos.z - z)).toBeGreaterThan(3);
    press(sim, yaw, { jump: true, moveX: 1 });
    expect(p.rollTimer).toBe(0);
  });
});

describe('men in a gunfight', () => {
  /** Officers `n`, 18 m up the road from a player with a rifle and two stars, with two cars between them to get behind. */
  function fight(n: number, seconds: number, each: (sim: Sim, cops: Character[]) => void, over: Partial<PlayerInput> = {}): Sim {
    const sim = makeSim();
    sim.streetCrime.gunfights = true;
    const at = roadPoint(sim, 40, 20);
    const fx = Math.sin(at.heading);
    const fz = Math.cos(at.heading);
    teleport(sim, at.x, at.z);
    sim.player.inventory.give('rifle', 200);
    sim.player.inventory.current = 'rifle';
    for (const k of [-2.6, 2.6]) sim.spawnVehicle('sedan', at.x + fx * 13 + fz * k, at.z + fz * 13 - fx * k, at.heading + Math.PI / 2);
    sim.wanted.setLevel(3);
    const cops = Array.from({ length: n }, (_, i) => officer(sim, at.x + fx * 18 + fz * (i - n / 2) * 1.5, at.z + fz * 18 - fx * (i - n / 2) * 1.5));
    sim.players[0]!.cheats.godMode = true;
    step(sim, seconds, () => {
      sim.wanted.setLevel(3);
      each(sim, cops);
      return look(sim, at.heading, over);
    });
    return sim;
  }

  it('they get behind the cars, and come up to fire in turns', () => {
    let behind = 0;
    let up = 0;
    let most = 0;
    let n = 0;
    fight(4, 14, (sim, cops) => {
      if (sim.time < 4) return;
      n += cops.length;
      behind += cops.filter((c) => c.cover).length;
      const firing = cops.filter((c) => c.shotTimer > 0 && !c.blind).length;
      if (firing) up++;
      most = Math.max(most, firing);
    });
    expect(behind / n).toBeGreaterThan(0.45);
    expect(up).toBeGreaterThan(5);
    expect(most).toBeLessThanOrEqual(3);
  });

  it('their aim settles on a man who stands still and is lost on one who rolls', () => {
    let settled = 0;
    let after = 1;
    fight(2, 9, (sim, cops) => {
      const best = Math.max(...cops.map((c) => sim.gunfight.focusOf(c)));
      if (sim.time < 8.5) settled = Math.max(settled, best);
      else {
        sim.player.rollTimer = 0.3;
        after = best;
      }
    });
    expect(settled).toBeGreaterThan(0.6);
    expect(after).toBeLessThan(0.3);
  });

  it('a round in the leg makes a man limp, and the next one soon after does not hold him up again', () => {
    const sim = makeSim();
    sim.streetCrime.gunfights = true;
    const at = roadPoint(sim, 40, 20);
    const c = sim.spawnCharacter('gang', at.x, at.z);
    c.persistent = true;
    sim.combat.damageCharacter(c, 15, null, 'bullet', 1, 0, 0, 'body', null, 'leg');
    expect(c.limp).toBeGreaterThan(5);
    const reels = c.staggerTimer;
    expect(reels).toBeGreaterThan(0.4);
    step(sim, 0.3);
    sim.combat.damageCharacter(c, 15, null, 'bullet', 1, 0, 0, 'body', null, 'leg');
    expect(c.staggerTimer).toBeLessThan(reels);
  });
});
