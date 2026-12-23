// How Loose Lips ends: Benny gives up once he is caught, and is shot or put on a bus out of town (missions/benny.ts).
import { describe, expect, it } from 'vitest';
import { SPEECH } from '../../src/sim/speech';
import { bennySpared } from '../../src/sim/missions/benny';
import type { Sim } from '../../src/sim/sim';
import { input, step, teleport } from './helpers';
import { active, enterVehicle, objectiveIs, parkAt, startAtMarker, stepUntil, storySim } from './story2_helpers';

/** Loose Lips up to where he has his hands up, the player on foot in front of him, his own car near by. */
function caught() {
  const sim = storySim('loose_lips');
  const said: string[] = [];
  sim.events.on('subtitle', (e) => e.text && said.push(`${e.speaker}: ${e.text}`));
  let news = '';
  sim.events.on('missionEnded', (e) => (news = `${e.news ?? e.id} ${e.passed}`));
  startAtMarker(sim, 'loose_lips');
  stepUntil(sim, objectiveIs(sim, 'Take out Benny'), 30);
  const m = active(sim);
  const benny = m.characters[0]!;
  const car = m.vehicles[0]!;
  teleport(sim, car.pos.x + 22, car.pos.z + 4);
  stepUntil(sim, () => car.ai?.policy === 'flee', 3);
  // Rammed and shot at until it will not go any more.
  car.health = car.spec.health * 0.2;
  stepUntil(sim, () => !benny.vehicle, 15);
  expect(benny.alive).toBe(true);
  car.health = car.spec.health * 0.5;
  const p = sim.world.findFreeSpot(benny.pos.x + 4, benny.pos.z, 0.5, 8)!;
  teleport(sim, p.x, p.z);
  stepUntil(sim, objectiveIs(sim, /^Benny has given up/), 20, () => {
    teleport(sim, benny.pos.x + 3, benny.pos.z);
    return input();
  });
  step(sim, 0.2);
  return { sim, m, benny, car, said, news: () => news };
}

const boards = (sim: Sim, m: ReturnType<typeof active>) => {
  const { benny } = { benny: m.characters[0]! };
  const v = sim.spawnVehicle('sedan', benny.pos.x + 4, benny.pos.z, 0);
  enterVehicle(sim, v);
  parkAt(sim, benny.pos.x + 4, benny.pos.z, 0);
  stepUntil(sim, () => benny.vehicle === v, 8);
  return v;
};

describe('Loose Lips: Benny gives up', () => {
  it('has his hands up and begs, and shot, he is killed', () => {
    const { sim, benny, said, news } = caught();
    expect(benny.surrendered).toBe(true);
    step(sim, 14);
    expect(said.some((l) => /^Benny Two-Tone: Put me on a bus/.test(l))).toBe(true);
    expect(sim.missions.active).not.toBeNull();
    sim.combat.damageCharacter(benny, 500, sim.player, 'bullet', 0, 0, 1);
    stepUntil(sim, () => !sim.missions.active, 30);
    expect(sim.progress.hasDone('loose_lips')).toBe(true);
    expect(bennySpared(sim)).toBe(false);
    expect(news()).toBe('loose_lips true');
    expect(said.at(-1)).toMatch(/very quiet from now on/);
  });

  it('gets into a car that stops for him, rides to a bus and is gone; the job is done either way', () => {
    const { sim, m, benny, said, news } = caught();
    const money = sim.progress.money;
    const v = boards(sim, m);
    expect(m.objectiveText).toBe('Put Benny on the bus out of town');
    step(sim, 30);
    expect(said.filter((l) => /four hundred dollars/.test(l)).length).toBe(1);
    const mk = m.markers.find((o) => o.label === 'Bus out of town')!;
    const { lane } = sim.roads.nearestLane(mk.x, mk.z);
    parkAt(sim, mk.x - lane.dx * 13, mk.z - lane.dz * 13, lane.heading);
    stepUntil(sim, () => !benny.vehicle, 3);
    const bus = m.vehicles.find((o) => o.kind === 'bus')!;
    expect(bus.atStop).toBeGreaterThanOrEqual(0);
    stepUntil(sim, () => benny.removed, 15);
    stepUntil(sim, () => !sim.missions.active, 30);
    expect(bennySpared(sim)).toBe(true);
    expect(sim.progress.money).toBe(money + 4000);
    expect(news()).toBe('loose_lips_spared true');
    expect(SPEECH.missionNews.loose_lips_spared).toBeDefined();
    expect(said.at(-1)).toMatch(/^Dex Moreau \(phone\): A bus/);
    expect(v.removed).toBe(false);
    const x = bus.pos.x + bus.pos.z;
    step(sim, 6);
    expect(Math.abs(bus.pos.x + bus.pos.z - x)).toBeGreaterThan(5);
  });
});
