// The seeds' runs of Last Call's finale and Off the Road's interception (story2_bots.ts drives them), as tables.

import { chapter2Spots } from '../../src/sim/missions/spots';
import type { Vehicle } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { input, teleport } from './helpers';
import { gameSim, person, routeBot } from './story2_bots';

export interface FinaleRun {
  seed: number;
  /** passed, busted, wasted, wrecked (the bot's car out of action), or timeout. */
  outcome: string;
  /** Seconds from the alarm to the stars clearing (or to the end of the run). */
  seconds: number;
  /** Where it ended. */
  where: string;
  /** The last hit the player took (busted or wasted: what did it). */
  cause: string;
  /** Seconds from the alarm to the pass (the pin lifting), -1 if never. */
  pass: number;
  roadblocks: number;
  helicopter: boolean;
}

function skipIntro(sim: Sim, until: () => boolean, max = 40): void {
  for (let f = 0; f < max * 60 && !until(); f++) sim.update(1 / 60, input({ interact: f % 20 === 0 }));
}

/** The finale as the code on main has it: the box, a car on the lane by the lot, and the flee bot losing the stars. */
export function finaleRunMain(seed: number, max = 420): FinaleRun {
  const sim = gameSim('last_call', seed);
  const mk = sim.interactions.markers.find((m) => m.kind === 'mission' && m.ref === 'last_call')!;
  teleport(sim, mk.x, mk.z);
  sim.update(1 / 60, input());
  sim.update(1 / 60, input({ interact: true }));
  skipIntro(sim, () => /^Steal the evidence/.test(sim.missions.active?.objectiveText ?? ''));
  const ev = chapter2Spots(sim.world).evidence;
  teleport(sim, ev.x, ev.z);
  const t0 = sim.time;
  // On foot from the box to the nearest car, then straight on (the way on main has no goal: lose them anywhere).
  return drive(sim, seed, t0, max, (v) => routeBot(sim, v, () => null), () => -1);
}

export function drive(sim: Sim, seed: number, t0: number, max: number, bot: (car: Vehicle) => () => ReturnType<typeof input>, pass: () => number): FinaleRun {
  let outcome = 'timeout';
  let heli = false;
  const rb0 = sim.roadblocks.log.length;
  let ended = '';
  sim.events.on('missionEnded', (e) => {
    ended = e.passed ? 'passed' : 'failed';
  });
  let kind = '';
  let cause = '';
  sim.events.on('damage', (e) => {
    if (e.victim.isPlayer && e.healthLoss + e.armourLoss > 0) cause = `${e.kind}${e.attacker ? ` (${e.attacker.role}${e.attacker.vehicle ? ' in a car' : ''})` : ''}${sim.player.vehicle ? ' in the car' : ' on foot'}`;
  });
  sim.events.on('wasted', () => (kind ||= 'wasted'));
  sim.events.on('busted', () => (kind ||= 'busted'));
  let drove = !!sim.player.vehicle;
  let bailed = false;
  const play = person(sim, bot);
  while (sim.time - t0 < max) {
    if (sim.missions.active?.won || ended) break;
    bailed ||= drove && !sim.player.vehicle;
    drove ||= !!sim.player.vehicle;
    heli ||= sim.helis.length > 0;
    sim.update(1 / 60, play());
  }
  if (bailed && !kind && !(sim.missions.active?.won || ended === 'passed')) kind = 'on foot';
  if (sim.missions.active?.won || ended === 'passed') outcome = 'passed';
  else if (kind) outcome = kind;
  const p = sim.playerPos();
  return { seed, outcome: bailed && outcome !== 'on foot' ? `${outcome} (on foot)` : outcome, seconds: sim.time - t0, where: sim.world.zoneName(p.x, p.z), cause, pass: pass(), roadblocks: sim.roadblocks.log.length - rb0, helicopter: heli };
}

export function table(runs: FinaleRun[]): string {
  const rows = runs.map((r) => `| ${r.seed} | ${r.outcome} | ${r.seconds.toFixed(0)} | ${r.pass < 0 ? '-' : r.pass.toFixed(0)} | ${r.where} | ${r.outcome.startsWith('passed') ? '' : r.cause} | ${r.roadblocks} | ${r.helicopter ? 'yes' : 'no'} |`);
  const passed = runs.filter((r) => r.outcome.startsWith('passed'));
  const secs = passed.map((r) => r.seconds).sort((a, b) => a - b);
  const med = secs.length ? secs[Math.floor(secs.length / 2)]!.toFixed(0) : '-';
  return ['| seed | outcome | s from the alarm | s to the pass | where | last hit | roadblocks | helicopter |', '| --- | --- | --- | --- | --- | --- | --- | --- |', ...rows, '', `passed ${passed.length}/${runs.length}, median ${med} s, range ${secs.length ? `${secs[0]!.toFixed(0)}-${secs[secs.length - 1]!.toFixed(0)}` : '-'} s`].join('\n');
}

/**
 * Last Call's finale: the box, a car on the lane by the lot, and the route bot out to Coyote Pass while the alarm holds
 * the stars, then losing them in the valley as the flee bot does (`max` s from the alarm at most).
 */
export function finaleRun(seed: number, max = 480): FinaleRun {
  const sim = gameSim('last_call', seed);
  const mk = sim.interactions.markers.find((m) => m.kind === 'mission' && m.ref === 'last_call')!;
  teleport(sim, mk.x, mk.z);
  sim.update(1 / 60, input());
  sim.update(1 / 60, input({ interact: true }));
  skipIntro(sim, () => /^Steal the evidence/.test(sim.missions.active?.objectiveText ?? ''));
  const s = chapter2Spots(sim.world);
  const ev = s.evidence;
  teleport(sim, ev.x, ev.z);
  const t0 = sim.time;
  skipIntro(sim, () => /^Get to Vera's Thunderhoof/.test(sim.missions.active?.objectiveText ?? ''), 5);
  // On foot from the box: he runs for Vera's car (or whatever car is nearer), as person() does after a bail-out.
  let pass = -1;
  const pinned = () => (sim.missions.active?.checkpointReached ?? 0) < 2;
  return drive(sim, seed, t0, max, (v) => {
    const bot = routeBot(sim, v, () => (pinned() ? s.passMouth : null));
    return () => {
      if (pass < 0 && !pinned()) pass = sim.time - t0;
      return bot();
    };
  }, () => pass);
}
