// Fist fights (CombatSystem.strike, melee, shove; PedSystem.struckBy): the player steps in to who is within a lunge, a blow
// leaves a man reeling before he does anything about it, blows chain, and people are not all of one nature.
import { describe, expect, it } from 'vitest';
import type { Character } from '../../src/sim/entities';
import type { PlayerInput } from '../../src/sim/input';
import { STAGGER_TIME } from '../../src/sim/combat';
import type { Sim } from '../../src/sim/sim';
import { hashInts } from '../../src/world/layout';
import { input, makeSim, teleport } from './helpers';

const DT = 1 / 60;

function openRoad(sim: Sim) {
  for (const lane of sim.roads.lanes) {
    if (lane.length < 60) continue;
    const x = lane.sx + lane.dx * 15;
    const z = lane.sz + lane.dz * 15;
    const rx = -Math.cos(lane.heading);
    const rz = Math.sin(lane.heading);
    let open = true;
    for (let a = -10; a <= 20 && open; a += 2) for (let l = -6; l <= 6 && open; l++) open = sim.world.isFree(x + lane.dx * a + rx * l, z + lane.dz * a + rz * l, 0.5);
    if (!open) continue;
    teleport(sim, x, z);
    return { h: lane.heading, fx: Math.sin(lane.heading), fz: Math.cos(lane.heading), rx, rz };
  }
  throw new Error('no open road');
}

function ring(ahead: number, side = 0) {
  const sim = makeSim({ ambient: false, police: false });
  const f = openRoad(sim);
  const p = sim.player;
  p.heading = f.h;
  const over: Partial<PlayerInput> = { cameraYaw: f.h, aimDir: { x: f.fx, y: 0, z: f.fz } };
  const step = (o: Partial<PlayerInput> = {}, n = 1) => {
    for (let i = 0; i < n; i++) sim.update(DT, input({ ...over, ...o }));
  };
  const man = (d = ahead, s = side): Character => {
    const c = sim.spawnCharacter('civilian', p.pos.x + f.fx * d + f.rx * s, p.pos.z + f.fz * d + f.rz * s);
    c.heading = f.h + Math.PI;
    c.owner = 'ped';
    c.persistent = true;
    c.brain = sim.peds.makeGangBrain(c.pos.x, c.pos.z);
    c.brain.brave = false;
    c.brain.mode = 'idle';
    c.brain.modeTimer = 1e6;
    return c;
  };
  const press = { fire: true, firePressed: true };
  return { sim, p, f, step, man, press };
}

const gap = (a: Character, b: Character) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);

/** Someone whose id gives him a nature in [lo, hi) (PedSystem.struckBy). */
function natured(make: () => Character, lo: number, hi: number): Character {
  for (let i = 0; i < 200; i++) {
    const c = make();
    const n = (hashInts(c.id, 77) >>> 0) / 4294967296;
    if (n >= lo && n < hi && !c.brain?.brave) return c;
    c.removed = true;
  }
  throw new Error('nobody of that nature');
}

describe('a blow of the player’s', () => {
  it('steps in to a man 2.6 m ahead and lands within 0.35 s; one 5 m off is out of it', () => {
    const { p, step, man, press } = ring(2.6);
    const c = man();
    step(press);
    let n = 0;
    while (c.health === c.maxHealth && n++ < 60) step();
    expect(n * DT).toBeLessThan(0.35);
    expect(gap(p, c)).toBeLessThan(1.8);
    const far = ring(5);
    const o = far.man();
    const at = { ...far.p.pos };
    far.step(far.press);
    far.step({}, 30);
    expect(o.health).toBe(o.maxHealth);
    expect(Math.hypot(far.p.pos.x - at.x, far.p.pos.z - at.z)).toBeLessThan(0.2);
  });

  it('leaves him reeling: he goes no further than the blow sends him for STAGGER_TIME, then runs or stands up to it', () => {
    const { step, man, press } = ring(1.05);
    const c = natured(() => man(), 0.45, 1);
    step(press);
    expect(c.staggerTimer).toBeGreaterThan(STAGGER_TIME - 0.05);
    const from = { ...c.pos };
    step({}, Math.floor((STAGGER_TIME - 0.05) / DT));
    expect(Math.hypot(c.pos.x - from.x, c.pos.z - from.z)).toBeLessThan(0.7);
    expect(c.brain!.mode).toBe('flee');
    step({}, 60);
    expect(Math.hypot(c.pos.x - from.x, c.pos.z - from.z)).toBeGreaterThan(1.5);
  });

  it('chains: two or three presses floor him within 1.6 s, and he never gets away between them', () => {
    const { p, step, man, press } = ring(2);
    const c = natured(() => man(), 0.45, 1);
    let n = 0;
    while (c.state === 'normal' && n < 120) step(n++ % 12 === 0 ? press : {});
    expect(c.state).toBe('knocked');
    expect(n * DT).toBeLessThan(1.6);
    expect(gap(p, c)).toBeLessThan(2.5);
  });

  it('is taken on the arms by a player with his fists up, from ahead only', () => {
    for (const [behind, share] of [[false, 0.25], [true, 1]] as const) {
      const { p, f, sim, step } = ring(0);
      const g = sim.spawnCharacter('gang', p.pos.x + f.fx * (behind ? -1.1 : 1.1), p.pos.z + f.fz * (behind ? -1.1 : 1.1));
      g.brain = null;
      g.heading = behind ? f.h : f.h + Math.PI;
      step({ aim: true }, 5);
      const before = p.health + p.armor;
      sim.combat.melee(g);
      expect(before - p.health - p.armor).toBeCloseTo(13 * 0.7 * share, 5);
    }
  });
});

describe('people who are hit', () => {
  it('some hit back, a shove first; some crouch down; all of it by who they are and not by a draw', () => {
    const a = ring(1.05);
    const fighter = natured(() => a.man(), 0, 0.25);
    a.step(a.press);
    expect(fighter.brain!.mode).toBe('fight');
    const blows: number[] = [];
    const health = a.p.health + a.p.armor;
    a.sim.events.on('melee', () => blows.push(a.sim.time));
    a.step({}, 50);
    expect(blows.length).toBeGreaterThan(0);
    expect(a.p.health + a.p.armor).toBe(health);
    a.step({}, 150);
    expect(a.p.health + a.p.armor).toBeLessThan(health);

    const b = ring(1.05);
    const meek = natured(() => b.man(), 0.25, 0.45);
    b.step(b.press);
    b.step({}, 60);
    expect(meek.brain!.mode).toBe('cower');
    b.step({}, 6 * 60);
    expect(meek.brain!.mode).toBe('flee');
  });
});

describe('two on one', () => {
  it('stand either side of him, not in the same place', () => {
    const { sim, p, man, step } = ring(3);
    const two = [man(3, -0.1), man(3.4, 0.1)];
    p.maxHealth = p.health = 1e6;
    for (const c of two) {
      c.brain!.brave = true;
      sim.peds.fight(c, p);
    }
    step({}, 60 * 4);
    expect(gap(two[0]!, two[1]!)).toBeGreaterThan(0.8);
    for (const c of two) expect(gap(c, p)).toBeLessThan(2.2);
  });
});
