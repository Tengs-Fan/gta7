// The Big Score, played through the bank's own rooms: hands up, the manager's key, the brave teller, the bags, and out by
// the back. (What the bank does by itself is bank.test.ts's.)

import { describe, expect, it } from 'vitest';
import { bankOf, LOADS } from '../../src/sim/bank';
import { BAG_TAKES, TELLER_TAKES, TELLER_TRIES, VAULT_TAKES } from '../../src/sim/missions/bigScore';
import type { Character } from '../../src/sim/entities';
import { missionSpots } from '../../src/sim/missions/spots';
import type { Sim } from '../../src/sim/sim';
import { aimAt, input, step, teleport } from './helpers';
import { active, objectiveIs, parkAt, startAtMarker, stepUntil, storySim } from './story2_helpers';

const place = (sim: Sim) => sim.world.places.bank!;
const at = (sim: Sim, x: number, d: number) => {
  const p = place(sim).at(x, d);
  teleport(sim, p.x, p.z);
};
const pointAt = (sim: Sim, c: Character) => aimAt(sim, { x: c.pos.x, y: c.pos.y + 1.2, z: c.pos.z }, { aim: true });

/** In the hall with everybody's hands up. */
function handsUp(): { sim: Sim; said: string[] } {
  const sim = storySim('big_score');
  const said: string[] = [];
  sim.events.on('subtitle', (e) => e.text && said.push(`${e.speaker}: ${e.text}`));
  startAtMarker(sim, 'big_score');
  stepUntil(sim, objectiveIs(sim, 'Go to the First Azura Bank'), 40);
  at(sim, 20.65, 4);
  stepUntil(sim, objectiveIs(sim, 'Draw a gun and point it at somebody'), 2);
  const { guard } = bankOf(sim)!;
  sim.player.inventory.current = 'rifle';
  stepUntil(sim, objectiveIs(sim, 'Get the manager to open the vault'), 3, () => pointAt(sim, guard!));
  return { sim, said };
}

/** The manager brought to the vault, and his key turned. */
function keyTurned(sim: Sim): void {
  const { manager } = bankOf(sim)!;
  teleport(sim, manager!.pos.x + 1.5, manager!.pos.z);
  stepUntil(sim, objectiveIs(sim, 'Follow the manager to the vault'), 2);
  stepUntil(sim, objectiveIs(sim, 'Keep your gun on the hall while the vault opens'), 26);
}

describe('The Big Score in the bank', () => {
  it('goes from the front door to the Marina', () => {
    const { sim, said } = handsUp();
    const b = bankOf(sim)!;
    const people = [b.guard!, b.manager!, ...b.tellers.filter((c): c is Character => !!c)];
    step(sim, 0.2);
    expect(people.every((c) => c.surrendered && c.alive)).toBe(true);
    expect(sim.wanted.level).toBe(0);
    keyTurned(sim);
    // Before the vault, whose door is shut yet; the gun on the brave one in time.
    expect(b.vault).toBe(0);
    at(sim, 12, 10.9);
    stepUntil(sim, objectiveIs(sim, /^Point your gun at the teller/), TELLER_TRIES + 1);
    const brave = people.find((c) => !c.surrendered)!;
    at(sim, place(sim).local(brave.pos.x, brave.pos.z).x, 10.9);
    stepUntil(sim, () => brave.surrendered, 2, () => pointAt(sim, brave));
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
    stepUntil(sim, objectiveIs(sim, 'Out by the back door, and into the getaway car'), 8);
    expect(m.checkpointReached).toBe(1);
    // On his feet all the way: out of the vault, down the corridor, to the car in the bay.
    const car = m.vehicles[0]!;
    const { back } = place(sim).plan as unknown as { back: { x: number } };
    let f = 0;
    const door = place(sim).at(back.x, 23.2);
    const bay = { x: car.pos.x - 1.6, z: door.z };
    let out = false;
    stepUntil(sim, () => sim.player.vehicle === car, 30, () => {
      const p = sim.playerPos();
      out ||= Math.hypot(p.x - bay.x, p.z - bay.z) < 1 || p.x > door.x + 0.4;
      const to = out ? car.pos : place(sim).walk(p.x, p.z, door.x, door.z);
      return aimAt(sim, { x: to.x, y: p.y + 1.5, z: to.z }, { moveZ: 1, enterExit: out && f++ % 30 === 0 });
    });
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
    const { sim } = handsUp();
    keyTurned(sim);
    at(sim, 20.65, 4);
    stepUntil(sim, () => sim.wanted.level === 3, TELLER_TRIES + TELLER_TAKES + 1);
    expect(active(sim).counter).toMatch(/^VAULT [67]\d%$/);
    stepUntil(sim, objectiveIs(sim, 'Fill the bags'), VAULT_TAKES);
  });

  it('with the manager dead he turns the key himself, and the bank is its own again however it ends', () => {
    const { sim } = handsUp();
    const b = bankOf(sim)!;
    sim.combat.damageCharacter(b.manager!, 999, sim.player, 'bullet', 1, 0, 0);
    stepUntil(sim, objectiveIs(sim, "Take the manager's key to the vault"), 2);
    const lock = active(sim).markers.find((o) => o.label === 'Vault')!;
    teleport(sim, lock.x!, lock.z!);
    stepUntil(sim, objectiveIs(sim, 'Keep your gun on the hall while the vault opens'), 2);
    sim.missions.abandon();
    step(sim, 0.2);
    expect(b.hold).toBeNull();
    expect(input).toBeDefined();
  });

  it('a retry starts by the back door with the bags full', () => {
    const sim = storySim('big_score');
    expect(sim.missions.start('big_score', { resume: 1 })).toBe(true);
    stepUntil(sim, objectiveIs(sim, 'Out by the back door, and into the getaway car'), 2);
    const b = bankOf(sim)!;
    expect([b.loads, b.vault, sim.wanted.level]).toEqual([0, 1, 3]);
    expect(place(sim).contains(sim.playerPos().x, sim.playerPos().z)).toBe(true);
  });
});
