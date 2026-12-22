// Heatwave saves the player's progress at each van: a death at the third van retries that van alone, with its
// crew and the two stars, beside a car on the road short of it, not the whole five-minute mission; and he is never
// left without the rounds the next van takes.

import { describe, expect, it } from 'vitest';
import type { Sim } from '../../src/sim/sim';
import type { Vehicle } from '../../src/sim/entities';
import { TIBURONES } from '../../src/sim/missions/helpers';
import { missionSpots } from '../../src/sim/missions/spots';
import { aimAt, input, makeSim, step } from './helpers';
import { active, startAtMarker, stepUntil } from './story2_helpers';

const BEFORE = ['wheels', 'delivery', 'repo', 'loose_lips'];

function heatwaveSim(opts: { police?: boolean } = {}): Sim {
  const sim = makeSim({ ambient: false, police: opts.police ?? true });
  for (const d of BEFORE) sim.progress.markDone(d);
  sim.cheats.godMode = true;
  step(sim, 0.1);
  return sim;
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const objective = (sim: Sim) => sim.missions.active?.objectiveText ?? '';
/** Vans standing in the world in the Tiburones' teal (the mission's own or a failed attempt's). */
const tealVans = (sim: Sim) => sim.vehicles.filter((v) => !v.removed && !v.destroyed && v.kind === 'van' && v.color === TIBURONES);
/** Gang members alive anywhere in the world. */
const gangAlive = (sim: Sim) => sim.characters.filter((c) => !c.removed && c.alive && c.role === 'gang');

function burn(sim: Sim, v: Vehicle): void {
  sim.combat.damageVehicle(v, 99999, sim.player, 'explosion');
  step(sim, 0.2);
}

/** The mission's van standing on bay `i` of missionSpots' vans. */
function vanAt(sim: Sim, i: number): Vehicle {
  const bay = missionSpots(sim.world).vans[i]!;
  const v = active(sim).vehicles.find((o) => o.kind === 'van' && dist(o.pos, bay) < 3);
  expect(v, `van on bay ${i}`).toBeDefined();
  return v!;
}

/** Killed: waits for the respawn, then takes the quick retry. */
function wastedAndRetry(sim: Sim): void {
  const m = active(sim);
  sim.cheats.godMode = false;
  sim.combat.damageCharacter(sim.player, 999, null, 'fall', 0, -1, 0);
  step(sim, 0.1);
  expect(m.failedReason).toBe('You got wasted.');
  stepUntil(sim, () => sim.player.alive && sim.missions.retryOffer()?.id === 'heatwave', 12);
  sim.wanted.clear();
  sim.cheats.godMode = true;
  sim.update(1 / 60, input({ interact: true }));
  stepUntil(sim, () => sim.missions.active?.retrying === true && sim.controlLock <= 0, 4);
}

describe('Heatwave: a checkpoint at every van', () => {
  it('wasted at the third van retries that van alone, its two guards, two stars, and a car on the road short of it', () => {
    const sim = heatwaveSim();
    const spots = missionSpots(sim.world);
    const messages: string[] = [];
    sim.events.on('message', (e) => messages.push(e.text));
    startAtMarker(sim, 'heatwave');
    stepUntil(sim, () => objective(sim).startsWith('Destroy the vans'), 20);
    const m = active(sim);
    burn(sim, vanAt(sim, 0));
    expect(m.checkpointReached).toBe(1);
    expect(objective(sim)).toBe('Destroy the vans (1/3)');
    burn(sim, vanAt(sim, 1));
    expect(m.checkpointReached).toBe(2);
    expect(messages.filter((t) => t === 'Checkpoint reached')).toHaveLength(2);
    wastedAndRetry(sim);
    const r = active(sim);
    expect(r).not.toBe(m);
    expect(r.resume).toBe(2);
    expect(objective(sim)).toBe('Destroy the vans (2/3)');
    // One van in the world, on the third bay (or just off it, making its run), with its two guards.
    const vans = tealVans(sim);
    expect(vans).toHaveLength(1);
    expect(r.vehicles).toContain(vans[0]);
    expect(dist(vans[0]!.pos, spots.vans[2]!)).toBeLessThan(15);
    const gang = gangAlive(sim);
    expect(gang).toHaveLength(2);
    for (const g of gang) expect(r.characters).toContain(g);
    expect(sim.wanted.level).toBe(2);
    expect(sim.player.inventory.total('smg')).toBeGreaterThanOrEqual(240);
    // Beside a car on the road, 70-160 m from the van (110 m short of it by road).
    const car = r.vehicles.find((v) => v.kind === 'sedan')!;
    expect(car).toBeDefined();
    expect(dist(sim.player.pos, car.pos)).toBeLessThan(8);
    const d = dist(sim.player.pos, spots.vans[2]!);
    console.log(`[heatwave] retry at van 3: ${d.toFixed(0)} m from it, ${dist(sim.player.pos, car.pos).toFixed(1)} m from the car`);
    expect(d).toBeGreaterThan(60);
    expect(d).toBeLessThan(160);
    // The last van is off as it was when the second one burnt; burning it ends on losing the cops.
    stepUntil(sim, () => !!vans[0]!.driver, 1);
    expect(vans[0]!.ai?.policy).toBe('flee');
    burn(sim, vans[0]!);
    stepUntil(sim, () => objective(sim) === 'Lose the cops', 2);
    expect(r.checkpointReached).toBe(3);
  });

  it('keeps which vans burnt, in any order: the third and then the first leave the second', () => {
    const sim = heatwaveSim();
    const spots = missionSpots(sim.world);
    startAtMarker(sim, 'heatwave');
    stepUntil(sim, () => objective(sim).startsWith('Destroy the vans'), 20);
    burn(sim, vanAt(sim, 2));
    burn(sim, vanAt(sim, 0));
    wastedAndRetry(sim);
    const vans = tealVans(sim);
    expect(vans).toHaveLength(1);
    expect(dist(vans[0]!.pos, spots.vans[1]!)).toBeLessThan(15);
  });

  it('wasted after the first van retries the other two with their crews, standing guard', () => {
    const sim = heatwaveSim();
    const spots = missionSpots(sim.world);
    startAtMarker(sim, 'heatwave');
    stepUntil(sim, () => objective(sim).startsWith('Destroy the vans'), 20);
    burn(sim, vanAt(sim, 1));
    wastedAndRetry(sim);
    const r = active(sim);
    expect(r.resume).toBe(1);
    expect(objective(sim)).toBe('Destroy the vans (1/3)');
    const vans = tealVans(sim);
    expect(vans).toHaveLength(2);
    for (const i of [0, 2]) expect(vans.some((v) => dist(v.pos, spots.vans[i]!) < 0.5)).toBe(true);
    for (const v of vans) expect(v.driver).toBeNull();
    const gang = gangAlive(sim);
    expect(gang).toHaveLength(4);
    for (const g of gang) expect(g.brain?.mode).toBe('guard');
    expect(sim.wanted.level).toBe(2);
    // Short of the nearer of the two to the van he burnt.
    const near = dist(spots.vans[0]!, spots.vans[1]!) < dist(spots.vans[2]!, spots.vans[1]!) ? 0 : 2;
    console.log(`[heatwave] retry after van 2: ${dist(sim.player.pos, spots.vans[near]!).toFixed(0)} m from van ${near + 1}`);
    expect(dist(sim.player.pos, spots.vans[near]!)).toBeLessThan(160);
  });

  it("tops the SMG up to 240 at each van, so one spent on the first still has the next van's rounds", () => {
    const sim = heatwaveSim({ police: false });
    const messages: string[] = [];
    sim.events.on('message', (e) => messages.push(e.text));
    startAtMarker(sim, 'heatwave');
    stepUntil(sim, () => objective(sim).startsWith('Destroy the vans'), 20);
    const inv = sim.player.inventory;
    expect(inv.total('smg')).toBe(240);
    // He emptied it at the first van.
    const slot = inv.slots.get('smg')!;
    slot.ammo = 0;
    slot.clip = 0;
    burn(sim, vanAt(sim, 0));
    expect(inv.total('smg')).toBe(240);
    expect(messages.at(-1)).toBe('Checkpoint reached. SMG topped up to 240 rounds.');
    // A full magazine after the second: nothing to top up, so nothing said about it.
    const n = messages.length;
    burn(sim, vanAt(sim, 1));
    expect(inv.total('smg')).toBe(240);
    expect(messages.slice(n).some((t) => t.includes('topped up'))).toBe(false);
  });

  it("a van and its crew take a player who misses a third of his shots fewer rounds than he has at it", () => {
    // The player's own SMG, aimed at the van's flank from 12 m, police off and the crew left out of it: how many
    // rounds put a van on fire.
    const sim = heatwaveSim({ police: false });
    startAtMarker(sim, 'heatwave');
    stepUntil(sim, () => objective(sim).startsWith('Destroy the vans'), 20);
    const m = active(sim);
    const v = vanAt(sim, 0);
    for (const c of m.characters) sim.removeCharacter(c);
    const sx = Math.cos(v.heading);
    const sz = -Math.sin(v.heading);
    const spot = sim.world.findFreeSpot(v.pos.x + sx * 12, v.pos.z + sz * 12, 0.5, 6)!;
    sim.player.pos.x = spot.x;
    sim.player.pos.z = spot.z;
    sim.player.pos.y = sim.world.groundHeight(spot.x, spot.z);
    const inv = sim.player.inventory;
    inv.current = 'smg';
    const start = inv.total('smg');
    stepUntil(sim, () => v.health <= 0, 60, () => aimAt(sim, { x: v.pos.x, y: v.pos.y + 1.2, z: v.pos.z }, { aim: true, fire: true }));
    const rounds = start - inv.total('smg');
    // A crew of two at 7 body hits each (100 HP, 15 a round).
    const crew = 2 * Math.ceil(100 / 15);
    const missingAThird = Math.ceil((rounds + crew) * 1.5);
    console.log(`[heatwave] a van took ${rounds} rounds; with its crew, missing a third of the shots: ${missingAThird} of the 240 he has at each van`);
    expect(rounds).toBeGreaterThanOrEqual(67);
    expect(missingAThird).toBeLessThan(240);
  });

  it('a retry from a van checkpoint hands out the 240 rounds on top of the loadout from before the mission', () => {
    const sim = heatwaveSim({ police: false });
    sim.player.inventory.give('smg', 60);
    startAtMarker(sim, 'heatwave');
    stepUntil(sim, () => objective(sim).startsWith('Destroy the vans'), 20);
    const inv = sim.player.inventory;
    expect(inv.total('smg')).toBe(240);
    burn(sim, vanAt(sim, 0));
    inv.slots.get('smg')!.ammo = 0;
    wastedAndRetry(sim);
    // The pre-mission 60 is topped up to 240, as at the checkpoint itself.
    expect(inv.total('smg')).toBe(240);
  });
});
