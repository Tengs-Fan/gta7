// The Big Score, played through the bank's own rooms: hands up, the manager's key, the brave teller, the bags, and out by
// the back. (What the bank does by itself is bank.test.ts's.)

import { describe, expect, it } from 'vitest';
import { bankOf, LOADS } from '../../src/sim/bank';
import type { Character } from '../../src/sim/entities';
import { BAG_TAKES, TELLER_TAKES, TELLER_TRIES, VAULT_TAKES } from '../../src/sim/missions/bigScore';
import { missionSpots } from '../../src/sim/missions/spots';
import type { Sim } from '../../src/sim/sim';
import { getaway, handsUp, inBank, keyTurned, OUT, pointAt, toTheCar } from './bank_bot';
import { step, teleport } from './helpers';
import { active, objectiveIs, parkAt, startAtMarker, stepUntil, storySim } from './story2_helpers';

const place = (sim: Sim) => sim.world.places.bank!;

function atGunpoint(): { sim: Sim; said: string[] } {
  const sim = storySim('big_score');
  const said: string[] = [];
  sim.events.on('subtitle', (e) => e.text && said.push(`${e.speaker}: ${e.text}`));
  startAtMarker(sim, 'big_score');
  handsUp(sim);
  return { sim, said };
}

describe('The Big Score in the bank', () => {
  it('goes from the front door to the Marina', () => {
    const { sim, said } = atGunpoint();
    const b = bankOf(sim)!;
    const people = [b.guard!, b.manager!, ...b.tellers.filter((c): c is Character => !!c)];
    step(sim, 0.2);
    expect(people.every((c) => c.shopAct === 1 && c.alive)).toBe(true);
    expect(sim.wanted.level).toBe(0);
    keyTurned(sim);
    // He walked there, and the vault is shut yet.
    const { panel } = place(sim).plan.vault;
    const lock = place(sim).at(panel.x, panel.d);
    expect(Math.hypot(b.manager!.pos.x - lock.x, b.manager!.pos.z - lock.z)).toBeLessThan(1.2);
    expect(b.vault).toBe(0);
    inBank(sim, 12, 10.9);
    stepUntil(sim, objectiveIs(sim, /^Point your gun at the teller/), TELLER_TRIES + 1);
    const brave = people.find((c) => c.shopAct !== 1)!;
    stepUntil(sim, () => brave.shopAct === 1, 2, () => pointAt(sim, brave));
    expect(sim.wanted.level).toBe(0);
    stepUntil(sim, objectiveIs(sim, 'Fill the bags'), VAULT_TAKES);
    expect(sim.wanted.level).toBe(3);
    step(sim, 5);
    expect(b.vault).toBeGreaterThan(0.9);
    const m = active(sim);
    const bags = m.markers.find((o) => o.label === 'Money')!;
    teleport(sim, bags.x!, bags.z!);
    step(sim, 4 * BAG_TAKES + 0.1);
    expect(b.loads).toBe(LOADS - 4);
    stepUntil(sim, objectiveIs(sim, OUT), 8);
    expect(m.checkpointReached).toBe(1);
    // On his feet all the way: out of the vault, down the corridor, to the car in the bay.
    const car = m.vehicles[0]!;
    stepUntil(sim, () => sim.player.vehicle === car, 30, toTheCar(sim, car));
    const { marina } = missionSpots(sim.world);
    parkAt(sim, marina.x, marina.z);
    stepUntil(sim, () => !!sim.missions.scene, 4);
    expect(sim.missions.scene!.contact.contact).toBe('dex');
    expect(sim.wanted.level).toBe(0);
    stepUntil(sim, () => sim.missions.active === null, 20);
    expect(sim.progress.missionsDone).toContain('big_score');
    expect(b.hold).toBeNull();
    expect(said.filter((l) => l.startsWith('Dex Moreau')).length).toBeGreaterThanOrEqual(6);
  });

  it('a teller nobody minds rings the alarm before the vault is open', () => {
    const { sim } = atGunpoint();
    keyTurned(sim);
    inBank(sim, 20.65, 4);
    stepUntil(sim, () => sim.wanted.level === 3, TELLER_TRIES + TELLER_TAKES + 1);
    expect(active(sim).counter).toMatch(/^VAULT [67]\d%$/);
    stepUntil(sim, objectiveIs(sim, 'Fill the bags'), VAULT_TAKES);
  });

  it('with the manager dead he turns the key himself, and the bank is its own again however it ends', () => {
    const { sim } = atGunpoint();
    const b = bankOf(sim)!;
    sim.combat.damageCharacter(b.manager!, 999, sim.player, 'bullet', 1, 0, 0);
    stepUntil(sim, objectiveIs(sim, "Take the manager's key to the vault"), 2);
    const lock = active(sim).markers.find((o) => o.label === 'Vault')!;
    teleport(sim, lock.x!, lock.z!);
    stepUntil(sim, objectiveIs(sim, 'Keep your gun on the hall while the vault opens'), 2);
    sim.missions.abandon();
    step(sim, 0.2);
    expect(b.hold).toBeNull();
  });

  it('a retry starts by the back door with the bags full', () => {
    const sim = storySim('big_score');
    expect(sim.missions.start('big_score', { resume: 1 })).toBe(true);
    stepUntil(sim, objectiveIs(sim, OUT), 2);
    const b = bankOf(sim)!;
    expect([b.loads, b.vault, sim.wanted.level]).toEqual([0, 1, 3]);
    expect(place(sim).contains(sim.playerPos().x, sim.playerPos().z)).toBe(true);
  });

  it('the getaway can be driven: a bot on the roads, shot at like anybody, makes the Marina more often than not', () => {
    // (19 of seeds 1 to 24 on 2772b93a and 17 on ddc1d45e, before the drivers had tempers: three in four, and none of 12 when
    // the car stood at the front door with four stars on it. At that rate 14 of 24 fails by chance once in fifty, 4 of 6 did
    // once in nine; a getaway made in every other run fails it three times in four. It ends as soon as it is decided.)
    const [SEEDS, WANT] = [24, 14];
    const runs: ReturnType<typeof getaway>[] = [];
    const made = () => runs.filter((r) => r.outcome.startsWith('passed')).length;
    while (made() < WANT && runs.length - made() <= SEEDS - WANT) runs.push(getaway(runs.length + 1));
    expect(made(), runs.map((r) => `${r.seed} ${r.outcome} ${r.seconds.toFixed(0)} s ${r.where} ${r.cause}`).join('\n')).toBeGreaterThanOrEqual(WANT);
  }, 400_000);
});
