// What Rush Hour's three runners need of the player (missions/runners.ts), done on foot and at the wheel by a bot.

import type { Vehicle } from '../../src/sim/entities';
import type { PlayerInput } from '../../src/sim/input';
import { chapter2Spots } from '../../src/sim/missions/spots';
import type { Sim } from '../../src/sim/sim';
import { aimAt, input, teleport } from './helpers';
import { active, enterVehicle, parkAt, stepUntil } from './story2_helpers';

export const runner = (sim: Sim, who: string) => sim.characters.find((c) => !c.removed && c.contact === who);
export const envelopes = (sim: Sim) => Number(/^ENVELOPES (\d)/.exec(active(sim).counter ?? 'ENVELOPES 3')![1]);
export const diner = (sim: Sim) => sim.world.places.list.find((p) => p.spec.id === 'diner_mid')!;

/** Gets out by the brawl and floors one of the two with his fists. Seconds it took to the envelope. */
export function helpTeo(sim: Sim): number {
  const car = sim.player.vehicle!;
  stepUntil(sim, () => !!runner(sim, 'teo'), 2);
  const teo = runner(sim, 'teo')!;
  const from = sim.time;
  stepUntil(sim, () => !sim.player.vehicle, 4, () => input({ enterExit: Math.round((sim.time - from) * 60) % 60 === 0 }));
  // (The pavement's side of the car.)
  teleport(sim, car.pos.x + (teo.pos.x - car.pos.x) * 0.4, car.pos.z + (teo.pos.z - car.pos.z) * 0.4);
  let f = 0;
  stepUntil(sim, () => envelopes(sim) === 1, 40, (): PlayerInput => {
    f++;
    const foes = active(sim).characters.filter((c) => c.role === 'gang' && c.alive && c.brain?.mode === 'fight');
    const p = sim.playerPos();
    const d = (c: { pos: { x: number; z: number } }) => Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
    const foe = foes.sort((a, b) => d(a) - d(b))[0];
    if (!foe) return input();
    const at = { x: foe.pos.x, y: foe.pos.y + 1.2, z: foe.pos.z };
    return aimAt(sim, at, d(foe) > 1.4 ? { moveZ: 1 } : { fire: f % 12 === 0, firePressed: f % 12 === 0 });
  });
  const took = sim.time - from;
  // (He is seen taking the envelope first.)
  stepUntil(sim, () => !sim.missions.scene, 3);
  enterVehicle(sim, car);
  return took;
}

/** Leaves the car at the kerb by the diner, walks in and pays at the till. */
export function payForThePie(sim: Sim): number {
  const car = sim.player.vehicle!;
  const place = diner(sim);
  const from = sim.time;
  sim.playerCtl.ejectPlayer(true);
  teleport(sim, place.outside.x, place.outside.z);
  stepUntil(sim, () => envelopes(sim) === 2 || active(sim).checkpointReached > 0, 40, () => {
    const p = sim.playerPos();
    if (!runner(sim, 'marisol')) return input();
    const to = place.contains(p.x, p.z) ? place.walk(p.x, p.z, place.pay.x, place.pay.z) : place.inside;
    if (/^Wait/.test(active(sim).objectiveText)) return input();
    return aimAt(sim, { x: to.x, y: p.y + 1.5, z: to.z }, { moveZ: 1 });
  });
  const took = sim.time - from;
  // (He is seen taking the envelope first.)
  stepUntil(sim, () => !sim.missions.scene, 3);
  enterVehicle(sim, car);
  return took;
}

/** Has the player's car beside Pepe's bus, its horn going. */
export function stopTheBus(sim: Sim): number {
  const m = active(sim);
  stepUntil(sim, () => m.vehicles.some((v) => v.kind === 'bus'), 2);
  const bus: Vehicle = m.vehicles.find((v) => v.kind === 'bus')!;
  const from = sim.time;
  const beside = () => parkAt(sim, bus.pos.x + Math.cos(bus.heading) * 3.4, bus.pos.z - Math.sin(bus.heading) * 3.4, bus.heading);
  let f = 0;
  stepUntil(sim, () => !runner(sim, 'pepe')?.vehicle, 12, () => {
    // (Traffic shoves him off his place, and he comes back to it.)
    if (f++ % 60 === 0) beside();
    return input({ horn: f % 60 === 30, hornPressed: f % 60 === 30 });
  });
  const car = sim.player.vehicle!;
  let stuck = 0;
  stepUntil(sim, () => m.counter === null || sim.missions.active !== m, 30, () => {
    const pepe = runner(sim, 'pepe');
    f++;
    // (Held up between his bus and a parked car, he has to be fetched on foot.)
    if (!pepe || (sim.player.vehicle && !/^Go to/.test(m.objectiveText))) return input();
    if (sim.player.vehicle) return input({ enterExit: f % 60 === 0 });
    const p = sim.player;
    if (p.state !== 'normal') return input();
    stuck = p.moveSpeed > 0.5 && Math.hypot(p.vel.x, p.vel.z) > 0.5 ? Math.max(0, stuck - 1) : stuck + 2;
    return aimAt(sim, { x: pepe.pos.x, y: pepe.pos.y + 1.2, z: pepe.pos.z }, { moveZ: 1, moveX: stuck > 40 ? 1 : 0 });
  });
  if (sim.missions.active === m) {
    stepUntil(sim, () => !sim.missions.scene, 3);
    enterVehicle(sim, car);
  }
  return sim.time - from;
}

export const rushStops = (sim: Sim) => {
  const s = chapter2Spots(sim.world);
  return { teo: s.pickupStops[0]!, bus: s.pickupStops[1]!, busEnd: s.pickupStops[2]!, home: s.curb };
};
