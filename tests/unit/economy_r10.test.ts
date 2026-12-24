// Round 10's economy: a getaway from three stars or more pays (and nothing for stars a mission or a cheat gave), the side jobs' level-5 perks, the properties' prices, and completion counting the jobs and
// properties.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { activityRecords, hasPerk, PERK_LEVEL, PERK_MAX_HEALTH, perkEarned } from '../../src/sim/activities/records';
import { rewardFor as ambulanceReward } from '../../src/sim/activities/ambulance';
import { rewardFor as fireReward } from '../../src/sim/activities/firefighter';
import { REGATTA_START } from '../../src/sim/activities/regatta';
import { medalLine, medalPay, prizeLeft } from '../../src/sim/activities/shared';
import { rewardFor as vigilanteReward } from '../../src/sim/activities/vigilante';
import { applySimCheat } from '../../src/sim/cheats';
import { completionPercent, completionRows } from '../../src/sim/completion';
import { PACKAGE_COUNT } from '../../src/sim/pickups';
import { BUSINESS_CAP_DAYS, BUSINESS_DAILY, BUSINESS_PRICE, GARAGE_PRICE, gameHours, propertyState } from '../../src/sim/properties';
import { applySave, parseSave, type Progress, serialize } from '../../src/sim/progress';
import { applyExt, serializeExt } from '../../src/sim/saveExt';
import type { Sim } from '../../src/sim/sim';
import { statRows } from '../../src/sim/statRows';
import { GETAWAY_PER_STAR } from '../../src/sim/wanted';
import { input, makeSim, placeInCar, step, teleport } from './helpers';

/** Saves the sim (core and ext) as JSON and loads it into a fresh sim, as CONTINUE does. */
function reload(a: Sim): Sim {
  const save = parseSave(JSON.parse(JSON.stringify(serialize(a.progress, [], 0, a.clock.hours, a.clock.day, serializeExt(a)))))!;
  const b = makeSim({ ambient: false, startHour: save.hours });
  applySave(b.progress, save);
  b.clock.day = save.day;
  applyExt(b, save.ext);
  return b;
}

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
function getAway(sim: Sim): void {
  // The units called in know where he is for the response phase.
  for (let i = 0; i < 60 * 20 && sim.wanted.inResponse; i++) sim.update(1 / 60, input());
  // On dry land beyond the search area (east of the hospital lies the beach).
  const c = sim.wanted.searchCenter;
  const r = sim.wanted.searchRadius() + 200;
  const a = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * Math.PI) / 4).find((t) => sim.world.waterDepth(c.x + Math.sin(t) * r, c.z + Math.cos(t) * r) < -0.5)!;
  teleport(sim, c.x + Math.sin(a) * r, c.z + Math.cos(a) * r);
  expect(sim.player.state).toBe('normal');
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

  it('pays nothing for a chase that took to the sea, where no unit follows', () => {
    const { sim } = quiet();
    sim.cheats.godMode = true;
    sim.missions.noBust = true;
    earn(sim, 3);
    // Out in a Muskie off the Marina for a moment, then ashore and away.
    const boat = sim.spawnVehicle('speedboat', REGATTA_START.x, REGATTA_START.z, REGATTA_START.heading);
    placeInCar(sim, boat);
    sim.update(1 / 60, input());
    expect(sim.player.vehicle).toBe(boat);
    sim.unseat(sim.player);
    const poi = sim.world.layout.pois.find((q) => q.id === 'hospital')!;
    teleport(sim, poi.x, poi.z);
    sim.player.state = 'normal';
    const money = sim.progress.money;
    getAway(sim);
    expect(sim.wanted.level).toBe(0);
    expect(sim.progress.money).toBe(money);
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
});

describe('side-job perks', () => {
  it('paramedic level 5 raises maximum health to 150, filled at once, kept through a respawn and a save; level 4 does not', () => {
    const four = makeSim({ ambient: false });
    activityRecords(four.progress).ambulanceLevel = 4;
    step(four, 0.1);
    expect(four.player.maxHealth).toBe(100);
    const sim = makeSim({ ambient: false });
    activityRecords(sim.progress).ambulanceLevel = PERK_LEVEL;
    step(sim, 0.1);
    expect(sim.player.maxHealth).toBe(PERK_MAX_HEALTH);
    expect(sim.player.health).toBe(PERK_MAX_HEALTH);
    sim.playerDied();
    step(sim, 8);
    expect(sim.playerDown).toBe(false);
    expect(sim.player.health).toBe(PERK_MAX_HEALTH);
    const back = reload(sim);
    step(back, 0.1);
    expect(back.player.maxHealth).toBe(PERK_MAX_HEALTH);
    expect(statRows().find((r) => r.id === 'perks')!.value({ sim: back, player: back.players[0]! })).toBe('150 health');
  });

  it('firefighter level 5 makes the player fireproof (burning and standing in flames); level 4 does not', () => {
    for (const level of [4, PERK_LEVEL]) {
      const sim = makeSim({ ambient: false, police: false });
      activityRecords(sim.progress).fireLevel = level;
      const p = sim.player;
      expect(sim.combat.damageCharacter(p, 10, null, 'fire', 0, 0, 0)).toBe(level < PERK_LEVEL);
      p.burnTimer = 3;
      step(sim, 1);
      if (level < PERK_LEVEL) expect(p.health, `level ${level}`).toBeLessThan(90);
      else expect(p.health, `level ${level}`).toBe(100);
      expect(p.burnTimer > 0).toBe(level < PERK_LEVEL);
      // Other harm still hurts.
      expect(sim.combat.damageCharacter(p, 10, null, 'bullet', 0, 0, 0)).toBe(true);
    }
  });

  it('vigilante level 5 keeps the guns through a bust at two stars or more; level 4 loses them', () => {
    for (const level of [4, PERK_LEVEL]) {
      const sim = makeSim({ ambient: false, police: false });
      sim.progress.stats.vigilanteLevel = level;
      sim.player.inventory.give('pistol', 48);
      sim.wanted.setLevel(2);
      const said: string[] = [];
      sim.events.on('message', (e) => said.push(e.text));
      sim.bustPlayer();
      step(sim, 8);
      expect(sim.playerDown).toBe(false);
      expect(sim.player.inventory.owned().includes('pistol'), `level ${level}`).toBe(level >= PERK_LEVEL);
      expect(said.some((t) => t.includes(level >= PERK_LEVEL ? 'You kept your weapons.' : 'Your weapons were confiscated.'))).toBe(true);
    }
  });

  it('is announced once, as level 5 is first completed', () => {
    expect(perkEarned('health', 4, 5)).toMatchObject({ sub: 'PERK: 150 HEALTH' });
    expect(perkEarned('fireproof', 0, 5)?.text).toBe('Firefighter level 5: Fire no longer hurts you.');
    expect(perkEarned('keepGuns', 4, 4)).toBeNull();
    expect(perkEarned('keepGuns', 5, 6)).toBeNull();
    expect(perkEarned('keepGuns', 7, 5)).toBeNull();
  });

  it('a save from before the perks loads without them, and one at level 5 loads with them', () => {
    const legacy = parseSave(JSON.parse(readFileSync(join(__dirname, 'fixtures', 'legacy_v1.save.json'), 'utf8')))!;
    expect(legacy).not.toBeNull();
    const sim = makeSim({ ambient: false });
    applySave(sim.progress, legacy);
    applyExt(sim, legacy.ext);
    step(sim, 0.1);
    // The fixture's player reached vigilante level 4 and never took the other jobs.
    expect(legacy.stats.vigilanteLevel).toBe(4);
    for (const perk of ['health', 'fireproof', 'keepGuns'] as const) expect(hasPerk(sim.progress, perk)).toBe(false);
    expect(sim.player.maxHealth).toBe(100);
    // The levels saved since wave 1 carry the perks: one saved at level 5 loads with them.
    activityRecords(sim.progress).ambulanceLevel = PERK_LEVEL;
    sim.progress.stats.vigilanteLevel = PERK_LEVEL;
    const back = reload(sim);
    step(back, 0.1);
    expect(hasPerk(back.progress, 'health') && hasPerk(back.progress, 'keepGuns')).toBe(true);
    expect(hasPerk(back.progress, 'fireproof')).toBe(false);
    expect(back.player.maxHealth).toBe(PERK_MAX_HEALTH);
  });

  it('are per player in a multiplayer sim', () => {
    const sim = makeSim({ ambient: false, multiplayer: true });
    const other = sim.addPlayer(sim.player.pos.x + 4, sim.player.pos.z);
    activityRecords(other.progress).ambulanceLevel = PERK_LEVEL;
    activityRecords(other.progress).fireLevel = PERK_LEVEL;
    step(sim, 0.1);
    expect(other.character.maxHealth).toBe(PERK_MAX_HEALTH);
    expect(sim.player.maxHealth).toBe(100);
    expect(sim.combat.damageCharacter(other.character, 10, null, 'fire', 0, 0, 0)).toBe(false);
    expect(sim.combat.damageCharacter(sim.player, 10, null, 'fire', 0, 0, 0)).toBe(true);
  });
});

describe('property prices', () => {
  it('the Pier Arcade pays back its price in under three hours of play and holds five days of takings', () => {
    // A game day is 24 real minutes: the clock runs a game minute a second.
    const sim = makeSim({ ambient: false });
    const minutesPerGameDay = 24 / sim.clock.rate / 60;
    expect(minutesPerGameDay).toBe(24);
    const payback = (BUSINESS_PRICE / BUSINESS_DAILY) * minutesPerGameDay;
    expect(payback).toBeLessThan(180);
    expect(BUSINESS_CAP_DAYS * minutesPerGameDay).toBe(120);
    expect(GARAGE_PRICE).toBeLessThan(31000);
  });

  it("the hours a respawn skips earn no takings: a death a day's quarter later adds nothing", () => {
    const sim = makeSim({ ambient: false, police: false, startHour: 10 });
    const s = propertyState(sim.progress);
    s.business = true;
    s.accrueFrom = gameHours(sim);
    step(sim, 0.1);
    // A new game's reset drops the properties' runtime and builds another: still one shift per respawn.
    sim.resetSystems();
    step(sim, 0.1);
    // Twenty deaths are 120 skipped hours, five days of takings at the old rule.
    for (let k = 0; k < 20; k++) {
      sim.playerDied();
      for (let i = 0; i < 60 * 8 && sim.playerDown; i++) sim.update(1 / 60, input());
      expect(sim.playerDown).toBe(false);
    }
    expect(gameHours(sim) - s.accrueFrom).toBeLessThan(24);
    expect(s.accrueFrom).toBeLessThanOrEqual(gameHours(sim));
    expect(s.uncollected).toBe(0);
    // Played time still counts.
    sim.clock.advance(24);
    step(sim, 0.1);
    expect(s.uncollected).toBe(BUSINESS_DAILY);
  });
});

describe('side-job pay', () => {
  it('grows with the level up to level 5 and holds there', () => {
    expect([1, 2, 3, 4, 5, 6, 10].map(vigilanteReward)).toEqual([250, 500, 750, 1000, 1250, 1250, 1250]);
    expect([1, 2, 3, 4, 5, 6, 10].map(ambulanceReward)).toEqual([200, 400, 600, 700, 800, 800, 800]);
    expect([1, 2, 3, 4, 5, 6, 10].map(fireReward)).toEqual([300, 600, 900, 1200, 1500, 1500, 1500]);
  });
});

describe('medal pay', () => {
  it('pays a medal once: the prize less the best medal already paid', () => {
    expect(medalPay(1000, 'gold', null)).toBe(1000);
    expect(medalPay(1000, 'gold', 'gold')).toBe(0);
    expect(medalPay(1000, 'silver', 'bronze')).toBe(250);
    expect(medalPay(1000, 'bronze', 'silver')).toBe(0);
    expect(medalLine('gold', 1000, null)).toBe('Gold: $1,000');
    expect(medalLine('gold', 0, 'gold')).toBe('Gold again');
    expect(medalLine('bronze', 0, 'gold')).toBe('Bronze · gold already won');
    expect(prizeLeft(1500, 'silver')).toBe('$450 more for gold');
  });
});

describe('stunt jumps', () => {
  it('a ramp pays its first jump double and a repeat nothing, which says so', () => {
    const sim = makeSim({ ambient: false, police: false });
    const r = sim.world.layout.ramps.find((x) => x.stunt)!;
    const fx = Math.sin(r.heading);
    const fz = Math.cos(r.heading);
    const bonuses: number[] = [];
    const subs: string[] = [];
    sim.events.on('stunt', (e) => bonuses.push(e.bonus));
    sim.events.on('big', (e) => subs.push(`${e.text}|${e.sub}`));
    for (let k = 0; k < 2; k++) {
      const v = sim.spawnVehicle('sports', r.x - fx * (90 + r.length / 2), r.z - fz * (90 + r.length / 2), r.heading);
      placeInCar(sim, v);
      const n = bonuses.length;
      for (let i = 0; i < 60 * 20 && bonuses.length === n; i++) sim.update(1 / 60, input({ throttle: 1 }));
      sim.removeVehicle(v);
    }
    expect(bonuses).toHaveLength(2);
    expect(bonuses[0]).toBeGreaterThan(1000);
    expect(bonuses[1]).toBe(0);
    expect(sim.progress.stats.stuntBonuses).toBe(1);
    expect(subs.at(-1)).toMatch(/^STUNT\|.* · {2}bonus already won$/);
  });
});

describe('completion in multiplayer', () => {
  /** Everything a player can do, done, in `p`. */
  function doAll(sim: Sim, slot: { progress: Progress }): void {
    const p = slot.progress;
    for (const d of sim.missions.defs) p.markDone(d.id);
    p.packages.splice(0, p.packages.length, ...Array.from({ length: PACKAGE_COUNT }, (_v, i) => i));
    p.stunts.splice(0, p.stunts.length, ...sim.world.layout.ramps.filter((r) => r.stunt).map((r) => r.id));
    p.rampages.splice(0, p.rampages.length, 'rampage:0', 'rampage:1', 'rampage:2');
    p.stats.taxiFares = 10;
    p.stats.vigilanteLevel = 5;
    for (const c of sim.activities.streetRunCourses()) p.streetRuns[c.id] = { bestTime: c.gold, medal: 'gold', finishes: 1 };
    Object.assign(activityRecords(p), { ambulanceLevel: 5, fireLevel: 5, courierRuns: 1, exportLists: 1, regattaBest: 125_000, hillClimbBest: 15_200, scrambleBest: 130_000 });
  }

  it('the properties are slot 0 alone: another player has no rows for them and still reaches 100%', () => {
    const sim = makeSim({ ambient: false, multiplayer: true });
    const other = sim.addPlayer(sim.player.pos.x + 4, sim.player.pos.z);
    const host = sim.players[0]!;
    doAll(sim, host);
    doAll(sim, other);
    expect(completionRows(sim, other).some((r) => r.group === 'properties')).toBe(false);
    expect(completionPercent(sim, other)).toBe(100);
    // Slot 0 still has them to do: 90% without, 100% with.
    expect(completionPercent(sim, host)).toBe(90);
    propertyState(host.progress).garage = true;
    propertyState(host.progress).business = true;
    expect(completionPercent(sim, host)).toBe(100);
    // Half of the rest for the other player: half of everything he can do.
    other.progress.stats.taxiFares = 5;
    expect(completionPercent(sim, other)).toBe(Math.round((1 - 0.05 / 3 / 2 / 0.9) * 100));
  });
});
