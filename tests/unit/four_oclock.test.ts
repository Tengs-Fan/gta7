import { describe, expect, it } from 'vitest';
import { DROP, FOUR_OCLOCK as job, LAYBY, PASS_EXIT, rescueOf, VAN } from '../../src/sim/missions/fourOClock';
import { NIGHT_TIDE_RED } from '../../src/sim/specs';
import { applySave, parseSave, serialize } from '../../src/sim/progress';
import type { Sim } from '../../src/sim/sim';
import { CUTOFF, MAST } from '../../src/world/country/passWatch';
import { input, makeSim, step, teleport, world } from './helpers';

const w = world();
const notice = job.at!(w);
const dt = 1 / 30;
const use = (s: Sim) => s.update(dt, input({ interact: true }));
const enter = (s: Sim) => {
  s.update(dt, input({ enterExit: true }));
  step(s, 1.1, input(), dt);
};

function visitor(hour = 14) {
  const sim = makeSim({ world: w, startHour: hour });
  teleport(sim, notice.x, notice.z);
  step(sim, 0.4, input(), dt);
  return sim;
}

function arrive() {
  const sim = visitor();
  use(sim);
  step(sim, 23, input(), dt);
  teleport(sim, LAYBY.x, LAYBY.z);
  step(sim, 0.2, input(), dt);
  const m = sim.missions.active!;
  const attempt = rescueOf(m)!;
  expect(m.lamp?.x).toBe(MAST.x);
  expect(m.lamp?.atY).toBeGreaterThan(0);
  expect(m.markers[0]?.vehicle).toBe(attempt.van);
  expect(m.markers[1]?.x).toBe(CUTOFF.x);
  return { sim, m, attempt };
}

function atDoor(sim: Sim) {
  teleport(sim, VAN.x + 0.8, VAN.z + 1.7);
  enter(sim);
  expect(sim.player.vehicle?.driver).toBe(sim.player);
  expect(sim.player.vehicle?.color).toBe(NIGHT_TIDE_RED);
}

function wreckAndRetry(sim: Sim) {
  const old = sim.missions.active!;
  const { van } = rescueOf(old)!;
  van.burning = true;
  van.burnTimer = 4;
  step(sim, 0.35, input(), dt);
  expect(sim.missions.retryOffer()?.id).toBe(job.id);
  expect(sim.missions.retryNow(true)).toBe(true);
  step(sim, 1.8, input(), dt);
  expect(van.removed).toBe(true);
  const resumed = sim.missions.active!;
  expect(resumed.resume).toBe(old.checkpointReached);
  expect(sim.characters.filter((c) => c.contact === 'kit' && !c.removed)).toHaveLength(1);
  return rescueOf(resumed)!;
}

describe("The Four O'Clock Van", () => {
  it('offers a local job beside the kitchen even with a parked car, without a story contact or a permanent pin', () => {
    const s = visitor();
    const before = s.missions.available().map(d => d.id);
    s.spawnVehicle('sedan', notice.x, notice.z - 1.88, Math.PI / 2);
    expect(s.interactions.prompt()).toContain(job.title);
    expect(s.missions.offers().some(d => d.id === job.id)).toBe(false);
    expect(s.interactions.markers.some(d => d.ref === job.id)).toBe(false);
    use(s);
    step(s, 1.6, input(), dt);
    expect(s.missions.active?.def.id).toBe(job.id);
    expect(s.clock.hours).toBeCloseTo(19.5, 0);
    expect(s.missions.available().map(d => d.id)).toEqual(before);
  });

  it('does not offer the rescue to another player or skip time once the kitchen has closed', () => {
    const mp = makeSim({ world: w, multiplayer: true });
    teleport(mp, notice.x, notice.z);
    expect(mp.interactions.prompt() ?? '').not.toContain(job.title);
    expect(mp.missions.start(job.id)).toBe(false);
    const s = visitor(1);
    use(s);
    step(s, 2);
    expect(s.clock.hours).toBeLessThan(1.2);
  });

  it('restores the approach after a wreck, supports bailing out during a sweep and keeps E distinct from a parked car’s F', () => {
    const { sim } = arrive();
    const a = wreckAndRetry(sim);
    const m = sim.missions.active!;
    expect(sim.distToPlayer(LAYBY.x, LAYBY.z)).toBeLessThan(1);
    expect(a.state).toBe('sweeping');
    expect(a.lookout?.driver?.role).toBe('gang');
    atDoor(sim);
    expect(a.state).toBe('sweeping');
    expect(m.markers[0]?.x).toBeLessThan(VAN.x);
    enter(sim);
    expect(sim.player.vehicle).toBeNull();
    expect(m.markers[0]?.vehicle).toBe(a.van);
    expect(m.markers[1]?.x).toBe(CUTOFF.x);
    teleport(sim, CUTOFF.x, CUTOFF.z);
    sim.spawnVehicle('sedan', CUTOFF.x, CUTOFF.z - 1.9, -Math.PI / 2);
    step(sim, 0.1);
    expect(sim.interactions.prompt()).toContain('cut the power');
    use(sim);
    step(sim, 0.1);
    expect(m.lamp).toBeNull();
    expect(a.state).toBe('dark');
    expect(m.markers).toHaveLength(1);
    expect(m.markers[0]?.vehicle).toBe(a.van);
  });

  it('uses the same circle for detection and rendering, and lets a timed departure slip through', () => {
    const { sim, m, attempt } = arrive();
    step(sim, 1.1, input(), dt);
    atDoor(sim);
    step(sim, 4, input({ throttle: 1 }), dt);
    expect(attempt.state).toBe('slipped');
    expect(m.lamp).toBeNull();
    expect(m.markers[0]?.x).toBe(DROP.x);
    expect(attempt.lookout!.ai?.policy).toBe('route');
  });

  it('sends the parked lookout after the van, restores the chase on retry, and lets it pass a stopped van', () => {
    const { sim, attempt } = arrive();
    teleport(sim, VAN.x + 3, VAN.z + 1.7);
    step(sim, 8);
    expect(attempt.state).toBe('alert');
    atDoor(sim);
    expect(attempt.lookout?.ai?.policy).toBe('chase');
    expect(sim.missions.active?.markers[0]?.x).toBe(DROP.x);
    step(sim, 11, input({ throttle: 1 }), dt);
    expect(attempt.van.pos.x).toBeLessThan(PASS_EXIT.x);
    const retry = wreckAndRetry(sim);
    expect(retry.state).toBe('alert');
    expect(sim.player.vehicle).toBe(retry.van);
    expect(retry.lookout?.ai?.policy).toBe('chase');
    expect(sim.missions.active?.objectiveText).toContain('Requins');
    step(sim, 6);
    expect(sim.missions.active?.objectiveText).toContain('Lantern Lane');
    teleport(sim, DROP.x, DROP.z);
    const before = sim.progress.money;
    retry.van.health *= 0.6;
    step(sim, 20, input(), dt);
    expect(sim.progress.money).toBe(before + job.reward);
  });

  it('keeps a quiet escape, the passenger and a single payout through a later crash, save and reload', () => {
    const { sim, attempt } = arrive();
    teleport(sim, CUTOFF.x, CUTOFF.z);
    use(sim);
    step(sim, 0.2);
    atDoor(sim);
    teleport(sim, PASS_EXIT.x - 3, PASS_EXIT.z);
    step(sim, 0.5);
    expect(attempt.state).toBe('dark');
    const retry = wreckAndRetry(sim);
    expect(retry.state).toBe('dark');
    expect(sim.player.vehicle).toBe(retry.van);
    expect(sim.distToPlayer(PASS_EXIT.x, PASS_EXIT.z)).toBeLessThan(1);
    expect(retry.van.passengers[0]?.contact).toBe('kit');
    const paid: number[] = [];
    const saves: string[] = [];
    sim.events.on('money', e => paid.push(e.amount));
    sim.events.on('saveRequested', e => saves.push(e.poi));
    teleport(sim, DROP.x, DROP.z);
    step(sim, 20, input(), dt);
    expect(paid).toEqual([2000]);
    expect(saves).toEqual(['auto']);
    expect(sim.missions.active).toBeNull();
    const recovered = parseSave(JSON.parse(JSON.stringify(serialize(sim.progress, [], 0, 22, 1))));
    const second = visitor();
    applySave(second.progress, recovered!);
    expect(second.progress.hasDone(job.id)).toBe(true);
    expect(second.interactions.prompt() ?? '').not.toContain(job.title);
    expect(second.missions.start(job.id)).toBe(false);
  });
});
