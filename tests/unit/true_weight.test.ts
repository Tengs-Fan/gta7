// The third chapter, True Weight: each mission played to its end by a scripted player (true_weight_bots.ts), each way it
// can go wrong, every checkpoint, and what a saved game remembers of it.

import { describe, expect, it } from 'vitest';
import { scales, weigh } from '../../src/sim/missions/cedar';
import { cedarSpots } from '../../src/sim/missions/cedarSpots';
import { KESTREL_LENGTH } from '../../src/world/country/kestrelRoute';
import { upTheRoad } from '../../src/sim/missions/hunt';
import { STORY } from '../../src/sim/missions';
import type { MissionCtx } from '../../src/sim/missions/runner';
import { WHITLOCK_MISSIONS } from '../../src/sim/missions/whitlock';
import { applySave, parseSave, serialize } from '../../src/sim/progress';
import { applyExt, serializeExt } from '../../src/sim/saveExt';
import type { Sim } from '../../src/sim/sim';
import { input, step, teleport, world } from './helpers';
import { begin, CHAPTER3, play, westSim, type Way } from './true_weight_bots';

const w = world();
const spots = cedarSpots(w);

/** Plays `id` from `resume` on to its end and gives the seconds it took. */
function passes(id: string, how: Way = {}, resume = 0): { sim: Sim; m: MissionCtx; seconds: number } {
  const sim = westSim(w, id);
  let m = begin(sim, id);
  if (resume > 0) m = from(sim, m, resume);
  const t = sim.time;
  expect(play(sim, m, how, 600), `${id} from ${resume}`).toBe(true);
  expect(sim.progress.hasDone(id)).toBe(true);
  expect(sim.controlLock).toBeLessThan(2);
  return { sim, m, seconds: sim.time - t };
}

/** Failed with checkpoint `resume` behind him, and tried again from there. */
function from(sim: Sim, m: MissionCtx, resume: number): MissionCtx {
  m.checkpoint(resume);
  m.fail('test');
  return again(sim, m);
}
function again(sim: Sim, old: MissionCtx): MissionCtx {
  step(sim, 0.4);
  expect(sim.missions.active).toBeNull();
  expect(sim.missions.retryOffer()?.id).toBe(old.def.id);
  expect(sim.missions.retryNow(true)).toBe(true);
  step(sim, 2);
  const m = sim.missions.active!;
  expect(m.def.id).toBe(old.def.id);
  expect(m.resume).toBe(old.checkpointReached);
  // Nothing of the attempt before is left about.
  expect(sim.vehicles.filter((v) => !v.removed && old.vehicles.includes(v))).toHaveLength(0);
  expect(sim.characters.filter((c) => !c.removed && old.characters.includes(c))).toHaveLength(0);
  return m;
}

/** What the screen says when it fails. */
function failure(sim: Sim, act: () => void, max = 60): string {
  let why = '';
  const off = sim.events.on('big', (e) => {
    if (e.style === 'failed') why = e.sub ?? '';
  });
  for (let t = 0; t < max && !why; t += 1 / 60) {
    act();
    sim.update(1 / 60, input());
  }
  off();
  return why;
}
const until = (sim: Sim, done: () => boolean, max = 60) => {
  for (let t = 0; t < max && !done(); t += 1 / 60) sim.update(1 / 60, input());
  expect(done()).toBe(true);
};

describe('True Weight, the third chapter', () => {
  it('begins once Last Call is done, each mission after the one before, with its contact hidden until then', () => {
    expect(STORY.slice(-6)).toEqual(WHITLOCK_MISSIONS);
    expect(WHITLOCK_MISSIONS.map((d) => d.id)).toEqual([...CHAPTER3]);
    expect(WHITLOCK_MISSIONS.map((d) => d.requires)).toEqual([['last_call'], ...CHAPTER3.slice(0, 5).map((id) => [id])]);
    for (const id of CHAPTER3) expect(westSim(w, id).missions.offers().filter((d) => d.giver === 'whitlock').map((d) => d.id)).toEqual([id]);
    const sim = westSim(w, 'light_goods');
    expect(sim.missions.people.person('whitlock')).toBeTruthy();
    // He is gone from under his clock when Finch has him.
    expect(westSim(w, 'pound_for_pound').missions.people.person('whitlock')).toBeFalsy();
  });

  it('keeps what was decided in a saved game, and takes a save from before the chapter as it is', () => {
    const saves = (sim: Sim) => JSON.parse(JSON.stringify(serialize(sim.progress, [], 0, 12, 1, serializeExt(sim))));
    const loaded = (raw: unknown) => {
      const sim = westSim(w, 'light_goods');
      const save = parseSave(raw)!;
      applySave(sim.progress, save);
      applyExt(sim, save.ext);
      sim.update(1 / 60, input());
      return sim;
    };
    const sim = westSim(w, 'thin_air');
    const old = saves(sim);
    expect(old.ext?.scales).toBeUndefined();
    expect(scales(loaded(old))).toEqual({});
    weigh(sim, { down: 'with', finch: 'vera' });
    const next = loaded(saves(sim));
    expect(scales(next)).toEqual({ down: 'with', finch: 'vera' });
    expect(next.missions.available().map((d) => d.id)).toContain('thin_air');
    expect(scales(loaded({ ...old, ext: { ...old.ext, scales: { down: 7, finch: 'dex' } } }))).toEqual({});
  });
});

describe('Light Goods', () => {
  it('follows her, takes the case and has it weighed; and the same from the checkpoint', () => {
    const { m, seconds } = passes('light_goods');
    expect(m.reward).toBe(10000);
    expect(seconds).toBeGreaterThan(120);
    passes('light_goods', {}, 1);
  });

  it('is over when she sees him, loses him or is knocked down, and when the rider is gone', () => {
    const start = () => {
      const sim = westSim(w, 'light_goods');
      const m = begin(sim, 'light_goods');
      until(sim, () => /Follow/.test(m.objectiveText));
      return { sim, m, her: sim.characters.find((c) => c.contact === 'courier' && !c.removed)! };
    };
    let g = start();
    expect(failure(g.sim, () => teleport(g.sim, g.her.pos.x + 1, g.her.pos.z + 1))).toContain('The courier saw you.');
    g = start();
    expect(failure(g.sim, () => {}, 90)).toContain('You lost the courier.');
    const sim = westSim(w, 'light_goods');
    from(sim, begin(sim, 'light_goods'), 1);
    expect(failure(sim, () => {}, 90)).toContain('The rider got away with the case.');
  });
});

describe('Gross Weight', () => {
  it('goes in by the gate, and every pallet more is paid for', () => {
    expect(passes('gross_weight', { by: 'gate', pallets: 4 }).m.reward).toBeGreaterThanOrEqual(12600);
  });
  it('goes in by the water', () => void passes('gross_weight', { by: 'water' }));
  it('goes on from inside the gate and from outside it', () => {
    passes('gross_weight', { by: 'gate', pallets: 3 }, 1);
    passes('gross_weight', {}, 2);
  });
  it('is over with the van wrecked', () => {
    const sim = westSim(w, 'gross_weight');
    const m = from(sim, begin(sim, 'gross_weight'), 1);
    const van = m.vehicles.find((v) => v.kind === 'van')!;
    sim.seat(sim.player, van, 0);
    step(sim, 0.5);
    expect(failure(sim, () => void (van.health = -2000), 20)).toContain('wrecked');
  });
});

describe('Counterweight', () => {
  for (const down of ['with', 'without'] as const) {
    it(`goes up by the tram and comes down ${down} him, which is remembered`, () => {
      const { sim } = passes('counterweight', { down });
      expect(scales(sim).down).toBe(down);
    });
  }
  it('goes on from the lodge, and from the road with nobody left there', () => {
    passes('counterweight', { down: 'with' }, 1);
    passes('counterweight', { down: 'without' }, 2);
  });
  it('starts again at the lodge when he is shot there', () => {
    const sim = westSim(w, 'counterweight');
    const m = from(sim, begin(sim, 'counterweight'), 1);
    expect(upTheRoad(sim.player.pos.x, sim.player.pos.z)).toBeGreaterThan(KESTREL_LENGTH - 80);
    sim.cheats.godMode = false;
    sim.player.armor = 0;
    sim.player.health = 1;
    until(sim, () => sim.missions.active !== m, 60);
    until(sim, () => !!sim.missions.retryOffer(), 30);
    expect(again(sim, m).resume).toBe(1);
  });
});

describe('Dead Weight', () => {
  it('gets the slip off the ship; and from her deck, and from beside the van', () => {
    passes('dead_weight');
    passes('dead_weight', {}, 1);
    passes('dead_weight', {}, 2);
  });
  it('is over when the patrol has called it in, and when he goes overboard without the slip', () => {
    const sim = westSim(w, 'dead_weight');
    const m = begin(sim, 'dead_weight');
    until(sim, () => /Take a boat/.test(m.objectiveText));
    const boat = m.vehicles.find((v) => v.kind === 'dinghy')!;
    sim.seat(sim.player, boat, 0);
    const patrol = m.vehicles.find((v) => v.driver && !v.driver.isPlayer && v.spec.class === 'boat')!;
    const why = failure(sim, () => {
      boat.pos.x = patrol.pos.x + Math.sin(patrol.heading) * 24;
      boat.pos.z = patrol.pos.z + Math.cos(patrol.heading) * 24;
    }, 90);
    expect(why).toContain('The patrol has told the ship');
    const on = westSim(w, 'dead_weight');
    from(on, begin(on, 'dead_weight'), 1);
    teleport(on, spots.ship.below.x, spots.ship.below.z);
    on.player.pos.y = -0.3;
    expect(failure(on, () => {}, 10)).toContain('overboard');
  });
});

describe('Pound for Pound', () => {
  it('has him out of the yard and under his clock again; and from each checkpoint', () => {
    passes('pound_for_pound');
    passes('pound_for_pound', {}, 2);
    passes('pound_for_pound', {}, 3);
  });
  it('is over when the van has left with him', () => {
    const sim = westSim(w, 'pound_for_pound');
    from(sim, begin(sim, 'pound_for_pound'), 2);
    expect(failure(sim, () => {}, 100)).toContain('They drove off with Whitlock.');
  });
});

describe('Thin Air', () => {
  for (const to of ['whitlock', 'vera'] as const) {
    it(`follows her to the lake and gives her to ${to}`, () => {
      const { sim, m } = passes('thin_air', { to });
      expect(m.reward).toBe(to === 'vera' ? 30000 : 15000);
      expect(m.news).toBe(to === 'vera' ? 'thin_air_vera' : null);
      expect(scales(sim).finch).toBe(to);
    });
  }
  it('goes on over the bridge, in the valley and on the shore', () => {
    for (const k of [1, 2, 3]) passes('thin_air', { to: 'whitlock' }, k);
  });
  it('is over when she is out of reach', () => {
    const sim = westSim(w, 'thin_air');
    from(sim, begin(sim, 'thin_air'), 1);
    expect(failure(sim, () => {}, 90)).toContain('Isolde Finch got away.');
  });
});
