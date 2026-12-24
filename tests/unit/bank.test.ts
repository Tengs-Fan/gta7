// The bank one walks into and robs (sim/bank.ts, world/shops.ts Places.bank): its hall and the way through it, the robbery stage
// by stage, what a save keeps, the police at its two doors, and a mission's hold on it.

import { describe, expect, it } from 'vitest';
import { BANK_LINES, bankOf, bankPrompt, bankStatus, GUARD_DRAWS, HAILER, HOT, KEY_LOCK, LOAD, LOAD_TIME, LOADS, MP_NO_BANK, NERVE, REACH, SHUT, takeBank, TILL, TILL_TIME, TIME_LOCK, VAULT_HINT, zoneAt, type Bank } from '../../src/sim/bank';
import type { Character } from '../../src/sim/entities';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import type { Sim } from '../../src/sim/sim';
import { WATER_Y } from '../../src/world/constants';
import type { Place } from '../../src/world/shops';
import { input, makeSim, step, teleport } from './helpers';

function atBank(opts: { police?: boolean; ambient?: boolean; seed?: number } = {}): { sim: Sim; b: Bank; p: Place<'bank'> } {
  const sim = makeSim({ police: false, shopPeople: true, ...opts });
  sim.clock.hours = 12;
  const p = sim.world.places.bank!;
  teleport(sim, p.outside.x, p.outside.z);
  step(sim, 1 / 60);
  return { sim, b: bankOf(sim)!, p };
}

const armed = (sim: Sim): void => {
  sim.player.inventory.give('pistol', 60);
  sim.player.inventory.current = 'pistol';
  sim.player.health = sim.player.maxHealth = 5000;
};

/** The player put down at the plan's (x, d), on the floor there. */
function at(sim: Sim, p: Place<'bank'>, x: number, d: number): void {
  const s = p.at(x, d);
  teleport(sim, s.x, s.z);
  sim.player.pos.y = sim.world.groundHeight(s.x, s.z);
}

/** Aims at `c`, wherever he goes, for `seconds`. */
function aimAt(sim: Sim, c: Character, seconds: number): void {
  for (let t = 0; t < seconds; t += 1 / 60) {
    const m = sim.player.pos;
    const yaw = Math.atan2(c.pos.x - m.x, c.pos.z - m.z);
    const dir = { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) };
    step(sim, 1 / 60, input({ aim: true, cameraYaw: yaw, aimDir: dir, aimOrigin: { x: m.x - dir.x * 2, y: m.y + 1.5, z: m.z - dir.z * 2 } }));
  }
}

/** Walks the player by the room's own way to the plan's (x, d); how near he came. */
function walk(sim: Sim, p: Place<'bank'>, x: number, d: number, seconds = 25): number {
  const to = p.at(x, d);
  let near = Infinity;
  for (let t = 0; t < seconds && near > 0.35; t += 1 / 60) {
    const m = sim.player.pos;
    const via = sim.world.places.way(m.x, m.z, to.x, to.z) ?? to;
    step(sim, 1 / 60, input({ moveZ: 1, cameraYaw: Math.atan2(via.x - m.x, via.z - m.z) }));
    near = Math.hypot(sim.player.pos.x - to.x, sim.player.pos.z - to.z);
  }
  return near;
}

/** What stands in for a mission that runs. */
const MISSION = { away: new Set<never>(), markers: [], timer: null, counter: null, failedReason: null, done: false, tick: () => {}, lentGun: () => false };

const press = (sim: Sim): void => {
  step(sim, 1 / 60, input({ interact: true }));
  step(sim, 1 / 60);
};

const prompt = (sim: Sim): string | null => sim.interactions.prompt();

/** The gun out in the hall, on the guard, who gives in. */
function heldUp(opts: { police?: boolean; ambient?: boolean; seed?: number } = {}): { sim: Sim; b: Bank; p: Place<'bank'> } {
  const s = atBank(opts);
  armed(s.sim);
  at(s.sim, s.p, 20.65, 4);
  step(s.sim, 0.1);
  aimAt(s.sim, s.b.guard!, 0.5);
  return s;
}

/** The vault open and the player before its money. */
function inVault(opts: { police?: boolean; ambient?: boolean; seed?: number } = {}): { sim: Sim; b: Bank; p: Place<'bank'> } {
  const s = heldUp(opts);
  s.b.heist!.nerve = 1e9;
  at(s.sim, s.p, 22.35, 14.2);
  press(s.sim);
  step(s.sim, TIME_LOCK + 5);
  at(s.sim, s.p, 23, 21.4);
  step(s.sim, 0.1);
  return s;
}

describe('the bank', () => {
  it('is walked through: the street, the hall, behind the counter, and once the gate is open the vault, the corridor and the alley', () => {
    const { sim, b, p } = atBank();
    expect(walk(sim, p, 20.65, 5)).toBeLessThan(0.4);
    expect(sim.player.pos.y).toBeCloseTo(p.floor, 2);
    expect(walk(sim, p, 2.4, 5)).toBeLessThan(0.4);
    expect(walk(sim, p, 7.7, 13.2)).toBeLessThan(0.4);
    // (Round the tellers at their windows.)
    expect(walk(sim, p, 9, 14.7)).toBeLessThan(0.4);
    expect(walk(sim, p, 17, 14.5)).toBeLessThan(0.4);
    // The corridor lies behind the gate, and its door to the alley is locked till that opens.
    expect(walk(sim, p, 14.3, 21.5, 6)).toBeGreaterThan(4);
    b.open = true;
    b.heist = null;
    step(sim, 5);
    expect(walk(sim, p, 14.3, 21.5)).toBeLessThan(0.4);
    expect(walk(sim, p, 14.3, 24.6)).toBeLessThan(0.5);
    expect(sim.player.pos.y).toBeLessThan(0.2);
    expect(walk(sim, p, 20.65, 20)).toBeLessThan(0.4);
  });

  it('raises no ground but its own: the city, its beaches and the sea lie as they do without it', () => {
    const world = makeSim().world;
    const b = world.places.bank!;
    const [x0, x1, z0, z1] = [b.rect.minX - 2, b.rect.maxX + 2, b.rect.minZ - 2, b.rect.maxZ + 2];
    const heights = (): Map<string, number> => {
      const out = new Map<string, number>();
      for (let x = -900; x < 1000; x += 9) for (let z = -900; z < 900; z += 9) if (x < x0 || x > x1 || z < z0 || z > z1) out.set(`${x},${z}`, world.groundHeight(x, z));
      return out;
    };
    const withBank = heights();
    world.places.floorAt = () => -Infinity;
    const without = heights();
    expect([...withBank].filter(([k, h]) => without.get(k) !== h).slice(0, 5)).toEqual([]);
    expect([...withBank.values()].filter((h) => h < WATER_Y - 1).length).toBeGreaterThan(100);
  });

  it('has a guard, a manager, four tellers and customers who come and go, in its hours only', () => {
    const { sim, b, p } = atBank();
    expect([b.guard, b.manager, ...b.tellers].every((c) => c?.alive)).toBe(true);
    expect(b.tellers).toHaveLength(4);
    expect(b.customers.length).toBeGreaterThanOrEqual(3);
    step(sim, 60);
    expect(b.customers.some((o) => o.state === 'leave') || b.served.length > 0).toBe(true);
    for (const c of [b.guard!, b.manager!, ...b.tellers]) expect(p.contains(c!.pos.x, c!.pos.z)).toBe(true);
    // At night it is dark, empty and locked.
    teleport(sim, p.door.x - 200, p.door.z);
    sim.clock.hours = 22;
    step(sim, 1);
    expect(b.staffed).toBe(false);
    teleport(sim, p.outside.x, p.outside.z);
    step(sim, 1);
    expect(b.staffed).toBe(false);
    expect(walk(sim, p, 20.65, 5, 4)).toBeGreaterThan(4);
  });
});

describe('the robbery', () => {
  it('begins with the gun: everybody gets down, and the guard gives in if it is on him, or draws', () => {
    const { sim, b } = heldUp();
    expect(b.heist).not.toBeNull();
    expect(b.heist!.guard).toBe('yield');
    expect(b.guard!.shopAct).toBe(1);
    expect(b.tellers.every((c) => c!.shopAct === 1)).toBe(true);
    for (const o of b.customers) expect(['down', 'run']).toContain(o.state);
    step(sim, 3);
    expect(b.guard!.inventory.current).toBe('fists');

    const s = atBank();
    armed(s.sim);
    at(s.sim, s.p, 12, 6);
    aimAt(s.sim, s.b.tellers[0]!, GUARD_DRAWS + 3);
    expect(s.b.guard!.inventory.current).toBe('pistol');
    expect(s.b.guard!.brain!.mode).toBe('fight');
    // His shot is as good as the button.
    aimAt(s.sim, s.b.tellers[0]!, 6);
    expect(s.b.alarm).toBeGreaterThan(0);
  });

  it('a teller reaches for the alarm after a while, which a gun on her stops and nobody else does', () => {
    const { sim, b, p } = heldUp({ police: true });
    at(sim, p, 12, 8);
    const h = b.heist!;
    for (let t = 0; t < NERVE[1] + 1 && !h.reach; t += 1 / 60) step(sim, 1 / 60);
    const i = h.reach!.teller;
    step(sim, 1 / 60);
    expect(b.tellers[i]!.shopAct).toBe(2);
    aimAt(sim, b.tellers[i]!, REACH + 1);
    expect(b.alarm).toBe(0);
    expect(sim.wanted.level).toBe(0);
    step(sim, NERVE[1] + REACH + 4);
    expect(b.alarm).toBeGreaterThan(0);
    expect(sim.wanted.level).toBe(2);
  });

  it('the tills give little and fast, each once', () => {
    const { sim, b, p } = heldUp();
    b.heist!.nerve = 1e9;
    const had = sim.progress.money;
    b.tellers.forEach((c) => (c!.removed = true));
    at(sim, p, 7.7, 13.2);
    expect(prompt(sim)).toBe('Press E to empty the till');
    press(sim);
    step(sim, TILL_TIME);
    const got = sim.progress.money - had;
    expect(got).toBeGreaterThanOrEqual(TILL[0]);
    expect(got).toBeLessThanOrEqual(TILL[1]);
    press(sim);
    step(sim, TILL_TIME);
    expect(sim.progress.money - had).toBe(got);
    // He who walks off with the till half empty gets nothing.
    at(sim, p, 10.1, 13.2);
    press(sim);
    step(sim, 1);
    at(sim, p, 20, 8);
    step(sim, 3);
    expect(sim.progress.money - had).toBe(got);
  });

  it('the vault opens by its time lock, or sooner by the manager, and pays by the load for as long as one stays', () => {
    const s = inVault({ police: true });
    const { sim, b } = s;
    expect(b.vault).toBe(1);
    expect(sim.wanted.level).toBeGreaterThanOrEqual(2);
    const had = sim.progress.money;
    expect(prompt(sim)).toContain('fill the bag');
    expect(bankStatus(sim)).toBe(`Vault: ${LOADS} loads left`);
    press(sim);
    step(sim, LOAD_TIME * 3 + 0.5);
    expect(sim.progress.money - had).toBe(3 * LOAD);
    expect(sim.wanted.level).toBeLessThan(4);
    step(sim, LOAD_TIME * (HOT - 3) + 9);
    expect(sim.wanted.level).toBeGreaterThanOrEqual(4);
    step(sim, LOAD_TIME * LOADS);
    expect(sim.progress.money - had).toBe(LOADS * LOAD);
    expect(prompt(sim)).toBeNull();

    const m = heldUp();
    m.b.heist!.nerve = 1e9;
    at(m.sim, m.p, 7, 5);
    aimAt(m.sim, m.b.manager!, 1);
    expect(m.b.heist!.manager).toBe('walks');
    let t = 0;
    for (; t < 40 && m.b.heist!.manager !== 'opens'; t += 0.1) step(m.sim, 0.1);
    expect(t).toBeLessThan(20);
    expect(m.b.heist!.lock).toBeLessThanOrEqual(KEY_LOCK);
    step(m.sim, KEY_LOCK + 5);
    expect(m.b.vault).toBe(1);
  });

  it('says once what the vault is about, the first time it stands open', () => {
    const s = heldUp();
    const said: string[] = [];
    s.sim.events.on('message', (e) => said.push(e.text));
    s.b.heist!.nerve = 1e9;
    at(s.sim, s.p, 22.35, 14.2);
    press(s.sim);
    step(s.sim, TIME_LOCK + 5);
    expect(said.filter((t) => t === VAULT_HINT)).toHaveLength(1);
    expect(serializeExt(s.sim)).toHaveProperty('bank');
  });

  it('leaves the bank taped shut for three days, in a save too', () => {
    const { sim, b, p } = heldUp();
    teleport(sim, p.door.x - 300, p.door.z);
    step(sim, 1);
    expect(b.heist).toBeNull();
    step(sim, 95);
    expect(b.shut).toBeGreaterThan(SHUT - 100);
    expect(b.staffed).toBe(false);
    const again = makeSim({ police: false, shopPeople: true });
    applyExt(again, parseExt(JSON.parse(JSON.stringify(serializeExt(sim)))));
    again.clock.hours = 12;
    const q = again.world.places.bank!;
    teleport(again, q.outside.x, q.outside.z);
    step(again, 0.5);
    expect(bankOf(again)!.shut).toBeGreaterThan(SHUT - 110);
    expect(walk(again, q, 20.65, 5, 4)).toBeGreaterThan(4);
    bankOf(again)!.shut = 0.1;
    again.clock.hours = 12;
    step(again, 0.5);
    expect(walk(again, q, 20.65, 5, 8)).toBeLessThan(0.4);
    expect(bankOf(again)!.staffed).toBe(true);
  });

  it('is no robbery during a mission, and none in a multiplayer room, which says so', () => {
    const { sim, b, p } = atBank();
    (sim.missions as { active: unknown }).active = MISSION;
    armed(sim);
    at(sim, p, 20.65, 4);
    aimAt(sim, b.guard!, 0.3);
    expect(b.heist).toBeNull();
    const mp = makeSim({ police: false, shopPeople: true, multiplayer: true });
    const m = mp.interactions.markers.find((o) => o.id === 'bank:lock')!;
    expect(bankPrompt(mp, m)).toBe(MP_NO_BANK);
  });
});

describe('the police at the bank', () => {
  /** In the vault with the alarm on and the street alive. */
  function wanted(): { sim: Sim; b: Bank; p: Place<'bank'> } {
    const s = inVault({ police: true, ambient: true });
    Object.assign(s.sim.streetCrime, { roadblocks: true, pursuit: true });
    return s;
  }
  const officers = (sim: Sim): Character[] => sim.characters.filter((c) => !c.removed && c.isLaw && c.alive && !c.vehicle);

  it('stand round its front and wait up to three stars, and come in from the fourth', () => {
    const s = heldUp({ police: true, ambient: true });
    s.b.heist!.nerve = 0;
    at(s.sim, s.p, 22.35, 14.2);
    press(s.sim);
    let most = 0;
    for (let t = 0; t < TIME_LOCK + 10; t += 1) {
      step(s.sim, 1);
      expect(officers(s.sim).some((c) => s.p.contains(c.pos.x, c.pos.z))).toBe(false);
      most = Math.max(most, officers(s.sim).filter((c) => Math.hypot(c.pos.x - s.p.door.x, c.pos.z - s.p.door.z) < 16).length);
    }
    expect(s.sim.playerDown).toBe(false);
    expect(s.sim.wanted.level).toBe(3);
    expect(most).toBeGreaterThanOrEqual(2);
    // (Where they have him in sight they fire from where they are.)
    at(s.sim, s.p, 14.3, 19);
    s.sim.wanted.atLeast(4);
    let inside = false;
    for (let t = 0; t < 25 && !inside; t += 0.5) {
      step(s.sim, 0.5);
      inside = officers(s.sim).some((c) => s.p.contains(c.pos.x, c.pos.z));
    }
    expect(inside).toBe(true);
  });

  it('pull up before it and stand behind their cars, talk to him by loudhailer, and one tries the door now and then', () => {
    for (const seed of [7, 11, 31]) {
      const { sim, b, p } = heldUp({ police: true, ambient: true, seed });
      Object.assign(sim.streetCrime, { roadblocks: true, pursuit: true });
      const said: string[] = [];
      sim.events.on('subtitle', (e) => void (e.speaker === HAILER && said.push(e.text)));
      b.heist!.nerve = 0;
      at(sim, p, 22.35, 14.2);
      press(sim);
      let tried = 0;
      let was = false;
      for (let t = 0; t < TIME_LOCK + 30; t += 0.25) {
        step(sim, 0.25);
        const door = p.at(p.plan.door.x, -0.3);
        const now = officers(sim).some((c) => Math.hypot(c.pos.x - door.x, c.pos.z - door.z) < 1);
        if (now && !was) tried++;
        was = now;
        expect(officers(sim).some((c) => p.contains(c.pos.x, c.pos.z))).toBe(false);
      }
      const front = (o: { pos: { x: number; z: number } }, by: number) => Math.hypot(o.pos.x - p.door.x, o.pos.z - p.door.z) < by;
      const cars = sim.vehicles.filter((v) => !v.removed && v.owner === 'police' && front(v, 24));
      // (Three units at two stars, four at three: no more than their level sends.)
      expect(cars.length, `seed ${seed}`).toBeGreaterThanOrEqual(1);
      expect(sim.vehicles.filter((v) => !v.removed && v.owner === 'police').length).toBeLessThanOrEqual(5);
      expect(cars.some((v) => v.doorOpen && v.siren)).toBe(true);
      expect(officers(sim).filter((c) => front(c, 20)).length).toBeGreaterThanOrEqual(4);
      expect(said.length).toBeGreaterThanOrEqual(2);
      expect(said[0]).toBe(BANK_LINES[HAILER]!.hail![0]);
      expect(tried).toBeGreaterThanOrEqual(1);
      expect(sim.wanted.level).toBe(3);
    }
  });

  it('come to the front round the block, not through the alley, which he can leave by on foot at four stars', () => {
    for (const seed of [3, 7, 11, 19, 31]) {
      const s = heldUp({ police: true, ambient: true, seed });
      const { sim, b, p } = s;
      Object.assign(sim.streetCrime, { pursuit: true });
      sim.player.health = sim.player.maxHealth = 100;
      const inAlley = () => sim.characters.some((c) => c.isLaw && c.alive && !c.removed && !c.vehicle && c.pos.x > 34.9 && c.pos.x < 37.4 && c.pos.z > -160.5 && c.pos.z < -121);
      const wait = (seconds: number) => {
        for (let t = 0; t < seconds; t += 0.1) {
          step(sim, 0.1);
          expect(inAlley(), `seed ${seed}, ${b.heist?.time.toFixed(1)} s into it, ${sim.wanted.level} stars`).toBe(false);
        }
      };
      at(sim, p, 22.35, 14.2);
      press(sim);
      wait(TIME_LOCK + 4);
      at(sim, p, 23, 21.4);
      step(sim, 0.1);
      press(sim);
      for (let k = 0; k < 20 && sim.wanted.level < 4; k++) {
        wait(1);
        if (!b.heist?.grab) press(sim);
      }
      expect(sim.wanted.level).toBe(4);
      expect(walk(sim, p, 14.3, 24.4)).toBeLessThan(0.5);
      // South down the alley, along the passage and out between the next houses, at a run.
      for (const [x, z] of [[36.2, -120], [40.8, -119.6], [40.8, -92], [40.8, -50]] as const) {
        for (let t = 0; t < 12 && Math.hypot(sim.player.pos.x - x, sim.player.pos.z - z) > 1.2; t += 1 / 60) step(sim, 1 / 60, input({ moveZ: 1, sprint: true, cameraYaw: Math.atan2(x - sim.player.pos.x, z - sim.player.pos.z) }));
      }
      expect(sim.playerDown, `seed ${seed}`).toBe(false);
      expect(sim.player.pos.z).toBeGreaterThan(-55);
    }
  });

  it('leave the alley open to who goes with five loads, and close its north end on who stays', () => {
    const { sim, b, p } = wanted();
    const bay = p.bay!;
    const car = sim.spawnVehicle('sedan', bay.maxX - 0.55, p.at(14.3, 0).z + 0.3, Math.PI);
    car.usedByPlayer = true;
    const north = () => sim.vehicles.some((v) => !v.removed && v.owner === 'police' && v.pos.x > 33 && v.pos.x < 40 && v.pos.z < -158 && v.pos.z > -168);
    press(sim);
    step(sim, LOAD_TIME * HOT + 0.2);
    expect(b.loads).toBe(LOADS - HOT);
    expect(car.removed).toBe(false);
    for (let t = 0; t < 10; t += 0.5) {
      step(sim, 0.5);
      expect(north()).toBe(false);
    }
    step(sim, 20);
    expect(north()).toBe(true);
    // One end, not both.
    expect(sim.roadblocks.log.filter((r) => Math.hypot(r.x - p.door.x, r.z - p.door.z) < 60)).toHaveLength(1);
  });
});

describe('a mission\'s bank', () => {
  it('is handed over with its people and given back by itself', () => {
    const { sim, b, p } = atBank();
    (sim.missions as { active: unknown }).active = MISSION;
    sim.clock.hours = 23;
    const hold = takeBank(sim, { guard: false, tellers: 2, customers: 3, vaultOpen: true })!;
    expect([hold.guard, hold.tellers.length, hold.customers.length]).toEqual([null, 2, 3]);
    armed(sim);
    at(sim, p, 20.65, 4);
    aimAt(sim, hold.tellers[0]!, 2);
    expect([b.heist, b.alarm, sim.wanted.level]).toEqual([null, 0, 0]);
    expect(walk(sim, p, 22.9, 21.2)).toBeLessThan(0.4);
    expect(hold.zone(sim.player.pos.x, sim.player.pos.z)).toBe('vault');
    expect(Math.hypot(hold.bags.x - sim.player.pos.x, hold.bags.z - sim.player.pos.z)).toBeLessThan(1.5);
    expect(zoneAt(p, p.at(8, 13.2).x, p.at(8, 13.2).z)).toBe('counter');
    expect(zoneAt(p, hold.backDoor.x, hold.backDoor.z)).toBe('back');
    expect(zoneAt(p, p.at(20, 6).x, p.at(20, 6).z)).toBe('hall');
    hold.setVault(0);
    step(sim, 4);
    expect(b.vault).toBe(0);
    (sim.missions as { active: unknown }).active = null;
    step(sim, 0.1);
    expect(b.hold).toBeNull();
    teleport(sim, p.door.x - 300, p.door.z);
    step(sim, 1);
    expect([b.shut, b.staffed]).toEqual([0, false]);
  });
});
