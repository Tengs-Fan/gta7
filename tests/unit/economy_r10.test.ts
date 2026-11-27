// Round 10's economy: a getaway from three stars or more pays (and nothing for stars a mission or a cheat gave, or for
// waiting them out hidden), the side jobs' level-5 perks, the properties' prices, and completion counting the jobs and
// properties.

import { describe, expect, it } from 'vitest';
import { applySimCheat } from '../../src/sim/cheats';
import type { Sim } from '../../src/sim/sim';
import { GETAWAY_PER_STAR } from '../../src/sim/wanted';
import { input, makeSim, step, teleport } from './helpers';

/** A sim with the police on and nobody about, the player on foot at the hospital, and what the money events paid. */
function quiet(seed = 3): { sim: Sim; paid: number[]; said: string[] } {
  const sim = makeSim({ ambient: false, police: true, seed });
  const poi = sim.world.layout.pois.find((q) => q.id === 'hospital')!;
  teleport(sim, poi.x, poi.z);
  const paid: number[] = [];
  const said: string[] = [];
  sim.events.on('money', (e) => paid.push(e.amount));
  sim.events.on('message', (e) => said.push(e.text));
  return { sim, paid, said };
}

/** Murders the police hear of (always reported) until the heat is worth `stars`, then the stars' rise. */
function earn(sim: Sim, stars: number): void {
  const p = sim.player.pos;
  for (let i = 0; i < 6 * (stars - 2) + 1; i++) sim.wanted.crime('murder', p.x, p.z);
  for (let i = 0; i < 60 * 30 && sim.wanted.level < stars; i++) sim.update(1 / 60, input());
  expect(sim.wanted.level).toBe(stars);
}

/** Out of the search area, unseen, until the stars clear (or 120 s). */
function getAway(sim: Sim, hide = false): void {
  // The units called in know where he is for the response phase.
  for (let i = 0; i < 60 * 20 && sim.wanted.inResponse; i++) sim.update(1 / 60, input());
  if (!hide) {
    const c = sim.wanted.searchCenter;
    teleport(sim, c.x + sim.wanted.searchRadius() + 200, c.z);
  }
  for (let i = 0; i < 60 * 120 && sim.wanted.level > 0; i++) sim.update(1 / 60, input());
}

describe('getaway pay', () => {
  it('pays $500 a star for losing three stars earned in free roam, and says so', () => {
    const { sim, paid, said } = quiet();
    sim.cheats.godMode = true;
    sim.missions.noBust = true;
    earn(sim, 3);
    const money = sim.progress.money;
    getAway(sim);
    expect(sim.wanted.level).toBe(0);
    expect(sim.progress.money - money).toBe(1500);
    expect(paid).toContain(1500);
    expect(said).toContain('You lost the cops. Getaway: $1,500.');
  });

  it('pays nothing for two stars', () => {
    const { sim } = quiet();
    sim.cheats.godMode = true;
    sim.missions.noBust = true;
    const p = sim.player.pos;
    for (let i = 0; i < 2; i++) sim.wanted.crime('murder', p.x, p.z);
    expect(sim.wanted.level).toBe(2);
    const money = sim.progress.money;
    getAway(sim);
    expect(sim.wanted.level).toBe(0);
    expect(sim.progress.money).toBe(money);
  });

  it('pays nothing for a chase COPMAGNET began, even once crimes add a star', () => {
    const { sim, said } = quiet();
    sim.cheats.godMode = true;
    sim.missions.noBust = true;
    applySimCheat(sim, 'COPMAGNET');
    expect(sim.wanted.level).toBe(2);
    earn(sim, 3);
    const money = sim.progress.money;
    getAway(sim);
    expect(sim.wanted.level).toBe(0);
    expect(sim.progress.money).toBe(money);
    expect(said).toContain('You lost the cops.');
    // The next chase, all crimes, pays again.
    earn(sim, 3);
    getAway(sim);
    expect(sim.progress.money - money).toBe(3 * GETAWAY_PER_STAR);
  });

  it('pays nothing for stars earned while a mission runs', () => {
    const { sim } = quiet();
    sim.cheats.godMode = true;
    sim.missions.noBust = true;
    expect(sim.missions.start('wheels')).toBe(true);
    earn(sim, 3);
    sim.missions.active!.fail('test');
    step(sim, 1);
    expect(sim.missions.active).toBeNull();
    expect(sim.wanted.level).toBe(3);
    const money = sim.progress.money;
    getAway(sim);
    expect(sim.wanted.level).toBe(0);
    expect(sim.progress.money).toBe(money);
  });

  it('pays nothing for waiting the stars out inside the search area', () => {
    const { sim } = quiet();
    sim.cheats.godMode = true;
    sim.missions.noBust = true;
    earn(sim, 3);
    // Out of every officer's sight where he stands: the police of this quiet sim are sent off.
    sim.police.dismiss(sim.players[0]!);
    const money = sim.progress.money;
    getAway(sim, true);
    expect(sim.wanted.level).toBe(0);
    expect(sim.progress.money).toBe(money);
  });
});
