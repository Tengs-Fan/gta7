// The Big Score by hand: what a player does from the bank's front door to the getaway car (big_score.test.ts, and the
// tests that only need the job behind them).

import { wrapAngle } from '../../src/core/math';
import { bankOf } from '../../src/sim/bank';
import type { Character, Vehicle } from '../../src/sim/entities';
import { missionSpots } from '../../src/sim/missions/spots';
import type { Sim } from '../../src/sim/sim';
import { localX, localZ } from '../../src/world/frame';
import { aimAt, input, teleport } from './helpers';
import { gameSim, routeBot } from './story2_bots';
import { drive, type FinaleRun } from './story2_runs';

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
  // (Whatever he shot at before, he walks in with his gun down: a fired gun stays up for a moment.)
  for (let t = 0; t < 2 || sim.player.aiming; t += TICK) sim.update(TICK, input());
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

// The last of it is no road: off Ocean Drive and straight out along the pier.
const stuck = new WeakMap<Vehicle, { still: number; back: number }>();
function toPier(sim: Sim, v: Vehicle) {
  // Ocean Drive's middle at the pier (the straight city's is at 464).
  const drive = Array.from({ length: 160 }, (_, k) => 400 + k).filter((x) => sim.world.isOnRoad(x, 446));
  const by = (drive[0]! + drive[drive.length - 1]!) / 2 - 464;
  if (v.pos.x < 440 + by || Math.abs(v.pos.z - 446) > 45) return null;
  // Before its mouth first (the pier is as wide as z 441 to 451), and backwards off whatever holds it.
  const st = stuck.get(v) ?? { still: 0, back: 0 };
  stuck.set(v, st);
  const on = v.pos.x > 470 + by && Math.abs(v.pos.z - 446) < 3.5;
  if (st.back > 0) {
    st.back -= 1 / 60;
    return input({ brake: 1, steer: 0 });
  }
  st.still = v.speed < 0.8 ? st.still + 1 / 60 : 0;
  if (st.still > 1.5) [st.still, st.back] = [0, 1.6];
  const to = on || v.pos.x > 486 + by ? { x: v.pos.x + (Math.abs(v.pos.z - 446) < 4.5 ? 22 : -14), z: 446 } : { x: 474 + by, z: 446 };
  const off = wrapAngle(Math.atan2(to.x - v.pos.x, to.z - v.pos.z) - v.heading);
  const want = Math.abs(off) > 0.5 ? 6 : on ? 28 : 11;
  return input({ steer: Math.max(-1, Math.min(1, -off * 2.5)), throttle: v.forwardSpeed < want ? 1 : 0, brake: v.forwardSpeed > want + 3 ? 1 : 0 });
}

/** The getaway of `seed`'s city: the bank robbed, out by the back on foot, and the bot of Last Call to the Marina. */
export function getaway(seed: number, max = 300): FinaleRun {
  const sim = gameSim('big_score', seed);
  sim.missions.start('big_score');
  robTheBank(sim);
  const walk = toTheCar(sim, sim.missions.active!.vehicles[0]!);
  const t0 = sim.time;
  while (!sim.player.vehicle && sim.player.alive && sim.time - t0 < 25) sim.update(TICK, walk());
  const { marina } = missionSpots(sim.world);
  // The alley beside the bank, in its building's plan: out by its north mouth first.
  const { frame, tiers } = sim.world.layout.buildings.find((o) => o.id === sim.world.places.bank!.spec.building)!;
  const t = tiers[0]!;
  const alley = (v: Vehicle) => {
    const [x, z] = [localX(frame, v.pos.x, v.pos.z), localZ(frame, v.pos.x, v.pos.z)];
    return x > t.maxX - 3 && x < t.maxX + 3 && z > t.minZ && z < t.minZ + 30;
  };
  return drive(
    sim,
    seed,
    t0,
    max,
    (v) => {
      const bot = routeBot(sim, v, () => marina);
      return () => (alley(v) ? input({ throttle: 1 }) : toPier(sim, v) ?? bot());
    },
    () => -1,
  );
}
