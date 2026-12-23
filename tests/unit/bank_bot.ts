// The Big Score by hand: what a player does from the bank's front door to the getaway car (big_score.test.ts, and the
// tests that only need the job behind them).

import { bankOf } from '../../src/sim/bank';
import type { Character, Vehicle } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { aimAt, input, teleport } from './helpers';

type Each = () => ReturnType<typeof input> | void;
const TICK = 1 / 60;

function until(sim: Sim, pred: () => boolean, max: number, each?: Each, dt = TICK): void {
  for (let t = 0; t < max && !pred(); t += dt) sim.update(dt, (each?.() as ReturnType<typeof input>) ?? input());
  if (!pred()) throw new Error(`The Big Score stands at "${sim.missions.active?.objectiveText}" (${sim.missions.active?.counter ?? '-'})`);
}
const says = (sim: Sim, text: string | RegExp) => () => {
  const now = sim.missions.active?.objectiveText ?? '';
  return typeof text === 'string' ? now === text : text.test(now);
};

/** Puts him on the bank's floor at the plan's (x, d). */
export function inBank(sim: Sim, x: number, d: number): void {
  const s = sim.world.places.bank!.at(x, d);
  teleport(sim, s.x, s.z);
}

export const pointAt = (sim: Sim, c: Character) => aimAt(sim, { x: c.pos.x, y: c.pos.y + 1.2, z: c.pos.z }, { aim: true });

export const OUT = 'Out by the back door, and into the getaway car';

/** In by the door, a gun on the guard: everybody has his hands up. */
export function handsUp(sim: Sim): void {
  until(sim, says(sim, 'Go to the First Azura Bank'), 40);
  // (Whatever he was at before, he walks in with his gun down.)
  sim.update(TICK, input());
  inBank(sim, 20.65, 4);
  until(sim, says(sim, 'Draw a gun and point it at somebody'), 2);
  sim.player.inventory.current = 'rifle';
  const { guard } = bankOf(sim)!;
  until(sim, says(sim, 'Get the manager to open the vault'), 3, () => pointAt(sim, guard!));
}

/** The manager sent to the vault, and his key turned. */
export function keyTurned(sim: Sim): void {
  const { manager } = bankOf(sim)!;
  teleport(sim, manager!.pos.x + 1.5, manager!.pos.z);
  until(sim, says(sim, 'Follow the manager to the vault'), 2);
  until(sim, says(sim, 'Keep your gun on the hall while the vault opens'), 26);
}

/** From the key to the bags full, his gun on the brave teller in time or not. */
export function vaultAndBags(sim: Sim, heeds = true, dt = TICK): void {
  inBank(sim, 12, 10.9);
  const b = bankOf(sim)!;
  const held = new Set(b.tellers.filter((c) => c?.shopAct === 1));
  until(
    sim,
    says(sim, 'Fill the bags'),
    40,
    () => {
      const brave = b.tellers.find((c) => c && c.alive && held.has(c) && c.shopAct !== 1);
      return heeds && brave ? pointAt(sim, brave) : undefined;
    },
    dt,
  );
  until(sim, () => b.vault > 0.9, 8, undefined, dt);
  const { x, z } = sim.missions.active!.markers.find((o) => o.label === 'Money')!;
  teleport(sim, x!, z!);
  until(sim, says(sim, OUT), 20, undefined, dt);
}

/** All of it up to the back door. */
export function robTheBank(sim: Sim, dt = TICK): void {
  handsUp(sim);
  keyTurned(sim);
  vaultAndBags(sim, true, dt);
}

/** On his own feet from wherever in the bank he is to `car`'s door in the bay, and in. One frame of it. */
export function toTheCar(sim: Sim, car: Vehicle): () => ReturnType<typeof input> {
  let f = 0;
  return () => {
    const p = sim.playerPos();
    const way = sim.world.places.way(p.x, p.z, car.pos.x, car.pos.z) ?? car.pos;
    const near = Math.hypot(car.pos.x - p.x, car.pos.z - p.z) < 3.6;
    return input({ moveZ: 1, sprint: !near, cameraYaw: Math.atan2(way.x - p.x, way.z - p.z), enterExit: near && f++ % 30 === 0 });
  };
}
