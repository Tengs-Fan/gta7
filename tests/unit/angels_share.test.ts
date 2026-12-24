import { describe, expect, it } from 'vitest';
import type { PlayerInput } from '../../src/sim/input';
import { STORY, storyOn } from '../../src/sim/missions';
import { angelsShare, ANGELS_SHARE } from '../../src/sim/missions/angelsShare';
import { landBetween } from '../../src/sim/missions/patrol';
import type { MissionCtx } from '../../src/sim/missions/runner';
import { harbourSpots } from '../../src/sim/missions/spots';
import type { Sim } from '../../src/sim/sim';
import { wrapAngle } from '../../src/core/math';
import { planByName } from '../../src/world/plans';
import { angelsPlayer, type AngelsPlan } from './angels_bot';
import { input, makeSim, placeInCar, step, teleport, world } from './helpers';
import { gameSim } from './story2_bots';

const DT = 1 / 60;

/** The harbour and nobody else in the city, for the crossings: twelve of them in a full one take half an hour. */
function harbourSim(seed: number): Sim {
  const sim = makeSim({ seed, startHour: 21 });
  for (const id of ['wheels', 'delivery', 'repo', 'loose_lips']) sim.progress.markDone(id);
  return sim;
}

/** The job begun, or gone on with from a checkpoint as a retry does. */
function begin(seed: number, resume = 0, sim = gameSim('heatwave', seed)): { sim: Sim; m: MissionCtx; ended: () => boolean | null } {
  const spots = harbourSpots(sim.world);
  const from = resume ? ANGELS_SHARE.retryAt!(sim.world, resume)! : spots.tower;
  teleport(sim, from.x, from.z);
  step(sim, 0.3);
  let passed: boolean | null = null;
  sim.events.on('missionEnded', (e) => (passed = e.passed));
  expect(sim.missions.start('angels_share', resume ? { retrying: true, resume } : {})).toBe(true);
  return { sim, m: sim.missions.active!, ended: () => passed };
}

/** Played until `done`, or for `limit` s. */
function play({ sim, m, ended }: ReturnType<typeof begin>, plan: AngelsPlan, done: () => boolean, limit: number): number {
  const bot = angelsPlayer(sim, m, plan);
  const from = sim.time;
  while (!done() && ended() === null && !sim.playerDown && sim.time - from < limit) sim.update(DT, bot());
  return sim.time - from;
}

const SEEDS = 24;
const PLAN: AngelsPlan = { boat: 'dinghy', careful: true, way: 'east', waits: 2, to: 'lou', leaves: 'foot' };

describe("The Angel's Share", () => {
  it('is offered by Lou at the foot of the tower once Loose Lips is done, and only in the city that has the tower', () => {
    const sim = gameSim('heatwave', 1);
    expect(sim.missions.offers().map((d) => d.id)).toContain('angels_share');
    const { tower } = harbourSpots(sim.world);
    const marker = sim.interactions.markers.find((k) => k.kind === 'mission' && k.ref === 'angels_share')!;
    expect(Math.hypot(marker.x - tower.x, marker.z - tower.z)).toBeLessThan(1);
    teleport(sim, tower.x + 6, tower.z);
    step(sim, 1);
    const lou = sim.missions.people.person('lou')!;
    expect(Math.hypot(lou.pos.x - tower.x, lou.pos.z - tower.z)).toBeLessThan(4);

    expect(gameSim('loose_lips', 1).missions.offers().map((d) => d.id)).not.toContain('angels_share');
    expect(storyOn(planByName('lake'))).toEqual(STORY);
    expect(storyOn(planByName('bend')).map((d) => d.id)).toEqual(STORY.map((d) => d.id).filter((id) => id !== 'angels_share'));
  });

  it('stays out of a multiplayer room, as all of the story does', () => {
    const sim = makeSim({ seed: 1, multiplayer: true });
    for (const id of ['wheels', 'delivery', 'repo', 'loose_lips']) sim.progress.markDone(id);
    step(sim, 1);
    expect(sim.missions.offers()).toEqual([]);
    expect(sim.interactions.markers.filter((k) => k.kind === 'mission')).toEqual([]);
    expect(sim.missions.start('angels_share')).toBe(false);
    expect(sim.missions.active).toBeNull();
  });

  it('gives him his hands back within two seconds of the cask', () => {
    const run = begin(2, 1, harbourSim(2));
    const { sim, m } = run;
    const { cask } = harbourSpots(sim.world);
    teleport(sim, cask.x + 1, cask.z);
    step(sim, 1);
    step(sim, 0.1, input({ interact: true, interactPressed: true } as Partial<PlayerInput>));
    let t = 0;
    for (; t < 6 && m.checkpointReached < 2; t += DT) sim.update(DT, input());
    expect(m.checkpointReached).toBe(2);
    const from = { ...sim.player.pos };
    step(sim, 0.5, input({ moveZ: 1, cameraYaw: 0 }));
    expect(t).toBeLessThan(2);
    expect(Math.hypot(sim.player.pos.x - from.x, sim.player.pos.z - from.z)).toBeGreaterThan(0.5);
  });

  it('has the cask where the riddle says: Willow Island before the tower, and the lagoon between', () => {
    const w = world();
    const { cask, landing, boats, dock, course } = harbourSpots(w);
    const tower = w.layout.sights.find((s) => s.id === 'tower')!.frame;
    const willow = w.layout.plan.islands!.find((i) => i.name === 'Willow Island')!.pts;
    const bearing = (x: number, z: number) => Math.atan2(x - cask.x, z - cask.z);
    const sides = willow.filter((_, i) => i % 2 === 0).map((x, i) => wrapAngle(bearing(x, willow[2 * i + 1]!) - bearing(tower.x, tower.z)));
    // The island's two ends are to either side of the tower, neither much farther than the other.
    const [left, right] = [Math.min(...sides), Math.max(...sides)];
    expect(left).toBeLessThan(-0.2);
    expect(right).toBeGreaterThan(0.2);
    expect(Math.abs(left + right)).toBeLessThan(0.25);
    expect(w.waterDepth(cask.x, cask.z)).toBeLessThan(0);
    expect(landBetween(w, dock.x, dock.z + 40, landing.x, landing.z)).toBe(true);
    for (const b of [boats.fast, boats.quiet]) for (const dz of [-3, 0, 3]) expect(w.waterDepth(b.x, b.z + dz)).toBeGreaterThan(0.8);
    for (const [x, z] of course) expect(w.waterDepth(x, z)).toBeGreaterThan(1.2);
  });

  it('sends the patrol round and round without running aground', () => {
    const { sim, m } = begin(3, 1, harbourSim(3));
    step(sim, 0.2);
    const boat = m.vehicles.find((v) => v.spec.class === 'boat' && v.driver)!;
    const { course } = harbourSpots(sim.world);
    let rounds = 0;
    let still = 0;
    let next = 1;
    let least = Infinity;
    for (let t = 0; t < 230; t += DT) {
      sim.update(DT, input());
      still = boat.speed < 1 ? still + DT : 0;
      least = Math.min(least, sim.world.waterDepth(boat.pos.x, boat.pos.z));
      expect(still, `at ${boat.pos.x.toFixed(0)}, ${boat.pos.z.toFixed(0)}`).toBeLessThan(6);
      const [x, z] = course[next]!;
      if (Math.hypot(boat.pos.x - x, boat.pos.z - z) < 14) {
        next = (next + 1) % course.length;
        if (next === 1) rounds++;
      }
    }
    console.log(`[angels] ${rounds} rounds, least depth ${least.toFixed(1)}`);
    expect(rounds).toBeGreaterThanOrEqual(1);
    expect(m.lamp).not.toBeNull();
  }, 240_000);

  it('hears a Marlin a long way off and a Puffin not at all, and loses the Marlin over open water', () => {
    const beside = (kind: AngelsPlan['boat'], x: number, z: number, px: number, pz: number) => {
      const { sim, m } = begin(3, 1, harbourSim(3));
      step(sim, 0.2);
      const theirs = m.vehicles.find((v) => v.spec.class === 'boat' && v.driver)!;
      const his = m.vehicles.find((v) => v.kind === kind && !v.driver)!;
      Object.assign(theirs.pos, { x: px, z: pz });
      Object.assign(his.pos, { x, z });
      his.heading = Math.PI / 2;
      placeInCar(sim, his);
      const said: string[] = [];
      sim.events.on('subtitle', (e) => said.push(e.text));
      return { sim, m, said };
    };
    for (const [kind, heard] of [['speedboat', true], ['dinghy', false]] as const) {
      const { sim, m } = beside(kind, 280, 680, 131, 720);
      step(sim, 1.5, input({ throttle: 1 }));
      expect(!!m.counter?.startsWith('PATROL HEARS YOU'), kind).toBe(heard);
    }
    const { sim, m, said } = beside('speedboat', 250, 680, 250, 715);
    step(sim, 12, input({ throttle: 1 }));
    expect(said.some((t) => t.startsWith('They lost you')), m.counter ?? '').toBe(true);
    expect(sim.wanted.level).toBe(0);
  });

  /** There and back, by somebody who watches the patrol or by one who just goes: what became of it. */
  const cross = (boat: AngelsPlan['boat'], careful: boolean, seeds: number): { clean: number; reported: number; slipped: number; hailed: number; back: number; wrecked: number } => {
    const all = { clean: 0, reported: 0, slipped: 0, hailed: 0, back: 0, wrecked: 0 };
    const backs: number[] = [];
    for (let seed = 1; seed <= seeds; seed++) {
      const run = begin(seed, 1, harbourSim(seed));
      const { sim, m } = run;
      const plan: AngelsPlan = { ...PLAN, boat, careful, way: seed % 2 ? 'east' : 'west', waits: 2 + ((seed * 7) % 40) };
      const where: string[] = [];
      let [told, lost] = [false, 0];
      sim.events.on('subtitle', (e) => {
        if (e.speaker === 'Harbour patrol') where.push(`${sim.playerPos().x.toFixed(0)},${sim.playerPos().z.toFixed(0)}`);
        if (e.text.startsWith('They have called it in')) told = true;
        if (e.text.startsWith('They lost you')) lost++;
      });
      const over = play(run, plan, () => m.checkpointReached >= 2, 480);
      const back = m.checkpointReached >= 2 ? play(run, plan, () => m.checkpointReached >= 3, 480) : 0;
      // (At thirty knots a boat can be lost on the rocks, and he with it: he tries again, and it is counted.)
      if (m.failedReason === 'You got wasted.') {
        console.log(`${seed} ${plan.way}: wrecked at ${sim.playerPos().x.toFixed(0)}, ${sim.playerPos().z.toFixed(0)}, hailed ${where.length}${told ? ', reported' : ''}`);
        all.wrecked++;
        if (told) all.reported++;
        continue;
      }
      expect(m.checkpointReached, `seed ${seed} back: ${m.failedReason}, at ${sim.playerPos().x.toFixed(0)}, ${sim.playerPos().z.toFixed(0)}`).toBe(3);
      console.log(`${seed} ${plan.way}: over ${over.toFixed(0)} s, back ${back.toFixed(0)} s, hailed ${where.length} ${where.join(' ')}${lost ? ', slipped' : ''}${told ? ', reported' : ''}`);
      if (where.length === 0) all.clean++;
      if (told) all.reported++;
      if (lost) all.slipped++;
      all.hailed += where.length;
      backs.push(over + back);
      expect(sim.wanted.level > 0).toBe(told);
    }
    all.back = backs.sort((a, b) => a - b)[backs.length >> 1]!;
    console.log(`[angels] ${boat}, ${careful ? 'careful' : 'hasty'}: ${all.clean} of ${seeds} unseen, ${all.slipped} slipped them, ${all.reported} reported, ${all.wrecked} wrecked, ${all.back.toFixed(0)} s there and back`);
    return all;
  };

  it('is crossed unseen by a careful man in the Puffin, and sooner but hardly unheard in the Marlin, as Lou says', () => {
    const [quiet, fast] = [cross('dinghy', true, SEEDS), cross('speedboat', true, SEEDS)];
    expect(quiet.clean).toBeGreaterThanOrEqual((SEEDS * 2) / 3);
    expect(fast.clean).toBeLessThanOrEqual(SEEDS / 3);
    expect(fast.back).toBeLessThan(quiet.back - 20);
    expect(quiet.wrecked).toBe(0);
    expect(fast.wrecked).toBeLessThanOrEqual(SEEDS / 8);
  }, 3_000_000);

  it('is crossed by one who waits for nothing, too: he hides, or runs, once they have him', () => {
    for (const boat of ['speedboat', 'dinghy'] as const) {
      const { clean, slipped, reported, wrecked } = cross(boat, false, 8);
      // (Reported is a star and the police at the dock, no lost job; but one who watches the light does better.)
      expect(clean).toBeLessThanOrEqual(4);
      expect(clean + slipped).toBeGreaterThanOrEqual(3);
      expect(reported).toBeLessThanOrEqual(6);
      expect(wrecked).toBeLessThanOrEqual(1);
    }
  }, 1_200_000);

  it('ends in the lane of the distillery on foot, past the men at the dock, with a word said for him to know it by', () => {
    const run = begin(5, 3);
    const { sim, m } = run;
    const said: string[] = [];
    sim.events.on('subtitle', (e) => said.push(e.text));
    const money = sim.progress.money;
    const took = play(run, PLAN, () => m.won, 260);
    expect(m.won, `${m.failedReason} at ${sim.playerPos().x.toFixed(0)}, ${sim.playerPos().z.toFixed(0)}`).toBe(true);
    console.log(`[angels] to Lou on foot in ${took.toFixed(0)} s`);
    expect(said.some((t) => t.startsWith('Not him.'))).toBe(true);
    expect(said.some((t) => t.startsWith('That is Tiburones behind you'))).toBe(false);
    expect(sim.progress.money - money).toBe(4000);
    expect(angelsShare(sim)).toBe('lou');
    step(sim, 25);
    expect(run.ended()).toBe(true);
    expect(sim.player.pack).toBe(false);
  }, 240_000);

  it('has the Tiburones after whoever drives off beside them', () => {
    const { sim, m } = begin(6, 3);
    const { lookout } = harbourSpots(sim.world);
    step(sim, 1);
    const car = sim.spawnVehicle('sedan', lookout.x + Math.sin(lookout.heading) * 14, lookout.z + Math.cos(lookout.heading) * 14, lookout.heading);
    placeInCar(sim, car);
    step(sim, 3, input({ throttle: 1 }));
    expect(m.objectiveText).toBe('Lose the Tiburones');
  });

  it('pays double at the castle, once the Tiburones there are dealt with', () => {
    // (He stands in the open and shoots it out: a player has the trees.)
    let won = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const run = begin(seed, 3);
      const { sim, m } = run;
      step(sim, 0.5);
      const { gate } = harbourSpots(sim.world);
      // The GPS leads to the nearer of the two: to Lou off the quay, to the castle once he is on his way there.
      expect(m.markers[0]!.label).toMatch(/^Mama Lou/);
      teleport(sim, gate.x + Math.sin(gate.heading) * 110, gate.z + Math.cos(gate.heading) * 110);
      step(sim, 0.1);
      expect(m.markers[0]!.label).toMatch(/^The castle/);
      const money = sim.progress.money;
      const took = play(run, { ...PLAN, to: 'castle' }, () => m.won, 200);
      const men = m.characters.filter((c) => c.role === 'gang' && !c.vehicle && Math.hypot(c.pos.x - gate.x, c.pos.z - gate.z) < 90);
      console.log(`[angels] the castle ${seed}: ${m.won ? 'won' : (m.failedReason ?? m.objectiveText)} in ${took.toFixed(0)} s, ${men.filter((c) => !c.alive).length} of ${men.length} men, health ${sim.player.health.toFixed(0)}`);
      if (!m.won) continue;
      won++;
      expect(men.filter((c) => c.alive).length).toBe(0);
      expect(men.length).toBe(5);
      expect(sim.progress.money - money).toBeGreaterThanOrEqual(8000);
      expect(angelsShare(sim)).toBe('castle');
      expect(sim.player.health, `seed ${seed}`).toBeGreaterThanOrEqual(25);
      // Dex pays him to his face, though the last shot was a moment ago.
      step(sim, 1);
      expect(sim.missions.people.scene?.gift, `seed ${seed}`).toBe('cash');
    }
    expect(won).toBe(8);
  }, 240_000);

  it('goes on from the dock, from the island with the cask and a boat, and from the quay with the cask', () => {
    for (const resume of [1, 2, 3]) {
      const { sim, m } = begin(8, resume);
      step(sim, 2);
      const boats = m.vehicles.filter((v) => v.spec.class === 'boat' && !v.driver);
      expect(boats.length, `from ${resume}`).toBe(resume === 1 ? 2 : resume === 2 ? 1 : 0);
      if (resume < 3) expect(Math.min(...boats.map((b) => sim.distToPlayer(b.pos.x, b.pos.z)))).toBeLessThan(45);
      expect(sim.player.pack).toBe(resume > 1);
      expect(m.objectiveText).toMatch(resume === 1 ? /^Take a boat/ : resume === 2 ? /^Take the cask back/ : /^Take the cask to Lou/);
      expect(sim.player.inventory.has('pistol')).toBe(true);
      sim.missions.abandon();
      step(sim, 0.2);
      expect(sim.player.pack).toBe(false);
    }
  });

  it('tells him where the cask is after a minute, or three holes in the wrong place', () => {
    for (const digs of [true, false]) {
      const { sim, m } = begin(9, 1);
      step(sim, 0.5);
      const { cask } = harbourSpots(sim.world);
      teleport(sim, cask.x - 60, cask.z);
      const marked = () => m.markers.some((k) => k.label === 'The cask');
      const from = sim.time;
      let f = 0;
      while (!marked() && sim.time - from < 90) sim.update(DT, input({ interact: digs && f++ % 60 === 0 }));
      const took = sim.time - from;
      expect(marked()).toBe(true);
      if (digs) expect(took).toBeLessThan(20);
      else {
        expect(took).toBeGreaterThan(55);
        expect(took).toBeLessThan(75);
      }
    }
  });
});
