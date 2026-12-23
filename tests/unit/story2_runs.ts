// The seeds' runs of Last Call's finale and Off the Road's interception (story2_bots.ts drives them), as tables.

import { chapter2Spots } from '../../src/sim/missions/spots';
import { RAM_SEEN } from '../../src/sim/missions/vera';
import type { Vehicle } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { input, teleport } from './helpers';
import { boardCar, gameSim, person, ramDriver, routeBot } from './story2_bots';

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
 * the stars, then losing them in the valley as the flee bot does, and down to the lake (`max` s from the alarm at most).
 * `stops`: he pulls up by Dex's crate until the helicopter has had it, as the job asks; otherwise he drives by.
 */
export function finaleRun(seed: number, max = 480, stops = false, look?: (sim: Sim) => void): FinaleRun {
  const sim = gameSim('last_call', seed);
  look?.(sim);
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
  const at = () => sim.missions.active?.checkpointReached ?? 0;
  const pinned = () => at() < 3;
  return drive(sim, seed, t0, max, (v) => {
    const bot = routeBot(sim, v, () => (pinned() ? s.passMouth : at() < 4 ? null : s.lake));
    return () => {
      if (pass < 0 && !pinned()) pass = sim.time - t0;
      const crate = Math.hypot(v.pos.x - s.crate.x, v.pos.z - s.crate.z);
      if (stops && crate < 150 && sim.police.heliOrder === 'up') {
        const most = crate < 30 ? 1 : 12;
        return { ...bot(), throttle: v.forwardSpeed < most && most > 1 ? 0.5 : 0, brake: v.forwardSpeed > most ? 1 : 0 };
      }
      // (The bot keeps to the roads: the pull-out is beside one.)
      if (at() >= 4 && Math.hypot(v.pos.x - s.lake.x, v.pos.z - s.lake.z) < 32) {
        v.pos.x = s.lake.x;
        v.pos.z = s.lake.z;
        v.vel.x = v.vel.z = 0;
      }
      return bot();
    };
  }, () => pass);
}

export interface RamRun {
  seed: number;
  /** passed, escaped (a target got away), wasted, busted, wrecked (the truck out of action), or timeout. */
  outcome: string;
  /** Seconds from getting into the Dustrunner to the end. */
  seconds: number;
  /** Per target: seconds from its spawn to its first hit by the truck, and to off the road (-1: never), and the farthest it got (m) once it had seen him. */
  targets: Array<{ firstHit: number; down: number; peak: number; seen: boolean; truck0: number; truck1: number }>;
  /** Seconds of the drive out before the first target (0 on main, where it spawns at once). */
  driveOut: number;
  where: string;
}

/** Off the Road from Vera's marker: into the Dustrunner, then ramDriver after each Tiburones car in turn. */
export function ramRun(seed: number, max = 420): RamRun {
  const sim = gameSim('off_the_road', seed);
  const mk = sim.interactions.markers.find((m) => m.kind === 'mission' && m.ref === 'off_the_road')!;
  teleport(sim, mk.x, mk.z);
  sim.update(1 / 60, input());
  sim.update(1 / 60, input({ interact: true }));
  skipIntro(sim, () => sim.missions.active?.objectiveText === 'Get in the Dustrunner');
  const m = sim.missions.active!;
  const truck = m.vehicles[0]!;
  boardCar(sim, truck);
  const t0 = sim.time;
  // The marked target: a mission car with a red marker on it.
  const target = () => m.markers.find((o) => o.vehicle && o.vehicle !== truck && o.color === 0xff3b3b)?.vehicle ?? null;
  const ram = ramDriver(sim, truck, target);
  // With no target yet, the drive out: the GPS marker, as a player follows it.
  const marker = () => m.markers.find((o) => !o.vehicle && !o.character) ?? null;
  const out = routeBot(sim, truck, () => marker());
  let ended = '';
  sim.events.on('missionEnded', (e) => (ended = e.passed ? 'passed' : 'failed'));
  let reason = '';
  sim.events.on('big', (e) => {
    if (e.text === 'MISSION FAILED') reason = e.sub;
  });
  const targets: RamRun['targets'] = [];
  let cur: Vehicle | null = null;
  let born = 0;
  let driveOut = -1;
  sim.events.on('impact', (e) => {
    if (cur && e.vehicle === cur && targets.length && targets[targets.length - 1]!.firstHit < 0 && Math.hypot(truck.pos.x - cur.pos.x, truck.pos.z - cur.pos.z) < 8) targets[targets.length - 1]!.firstHit = sim.time - born;
  });
  while (sim.time - t0 < max && !m.won && !ended) {
    const t = target();
    if (t !== cur) {
      if (cur && targets.length) {
        targets[targets.length - 1]!.down = sim.time - born;
        targets[targets.length - 1]!.truck1 = truck.condition;
      }
      cur = t;
      if (t) {
        if (driveOut < 0) driveOut = sim.time - t0;
        born = sim.time;
        targets.push({ firstHit: -1, down: -1, peak: 0, seen: false, truck0: truck.condition, truck1: -1 });
      }
    }
    if (cur) {
      const r = targets[targets.length - 1]!;
      const d = Math.hypot(truck.pos.x - cur.pos.x, truck.pos.z - cur.pos.z);
      // The farthest it got once it had seen him (RAM_SEEN), as the escape counts it.
      if (d < RAM_SEEN) r.seen = true;
      if (r.seen) r.peak = Math.max(r.peak, d);
    }
    if (sim.player.vehicle !== truck) break;
    sim.update(1 / 60, cur ? ram() : out());
  }
  if (cur && targets.length) {
    if (m.won) targets[targets.length - 1]!.down = sim.time - born;
    targets[targets.length - 1]!.truck1 = truck.condition;
  }
  const p = sim.playerPos();
  const outcome = m.won || ended === 'passed' ? 'passed' : /escaped/.test(reason) ? 'escaped' : reason ? reason : sim.player.vehicle !== truck ? 'wrecked' : 'timeout';
  return { seed, outcome, seconds: sim.time - t0, targets, driveOut: Math.max(0, driveOut), where: sim.world.zoneName(p.x, p.z) };
}

export function ramTable(runs: RamRun[]): string {
  const f = (x: number) => (x < 0 ? '-' : x.toFixed(0));
  const rows = runs.map((r) => `| ${r.seed} | ${r.outcome} | ${r.seconds.toFixed(0)} | ${f(r.driveOut)} | ${r.targets.map((t) => `${f(t.firstHit)} / ${f(t.down)} / ${t.peak.toFixed(0)} m / truck ${Math.round(t.truck0 * 100)}-${Math.round(Math.max(0, t.truck1) * 100)}%`).join('; ')} | ${r.where} |`);
  const passed = runs.filter((r) => r.outcome === 'passed');
  const secs = passed.map((r) => r.seconds).sort((a, b) => a - b);
  const med = secs.length ? secs[Math.floor(secs.length / 2)]!.toFixed(0) : '-';
  return ['| seed | outcome | s in the truck | s driving out | per target: s to the first hit / s to off the road / farthest once seen / the truck condition | where |', '| --- | --- | --- | --- | --- | --- |', ...rows, '', `passed ${passed.length}/${runs.length}, median ${med} s, range ${secs.length ? `${secs[0]!.toFixed(0)}-${secs[secs.length - 1]!.toFixed(0)}` : '-'} s`].join('\n');
}
