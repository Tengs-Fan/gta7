// Opal Plunge starts at the trail clock. There is deliberately no global
// activity blip or checklist item. The course is visible during a run.
import { lerp, type V2 } from '../../core/math';
import { circleVsObb, makeContact } from '../../core/collision';
import { GRAVITY } from '../../world/constants';
import { FALLS_SPAN, FALLS_START, FALLS_TRAIL } from '../../world/country/fallsWalk';
import { OPAL_FALLS } from '../../world/country/opalFalls';
import { OPAL_TRAIL, PLUNGE_START, PLUNGE_TIMES } from '../../world/country/opalTrail';
import type { Character } from '../entities';
import { registerStatRow } from '../statRows';
import { formatFinishTime, formatRunTime } from '../streetRuns';
import { vehicleObb } from '../vehiclePhysics';
import { activityRecords } from './records';
import { medalLine, medalPay, paidMedal, prizeLeft } from './shared';
import { rideMedal } from './timedRide';
import type { ActivityDef, ActivityHost, Objective } from './types';

export const PLUNGE_NAME = 'Opal Plunge';
export const PLUNGE_PRIZE = 1500;
export const PLUNGE_STEPS = 12;
const retry = 'Press T at the trail clock to try again.';
const medalOf = (seconds: number) => rideMedal(PLUNGE_TIMES, seconds);

type Leg = 'run' | 'dive' | 'swim' | 'landing';
interface Gate extends Objective { leg: Leg }

// The gate centres, radar route and foot race all use the same survey. The
// bends get gates on their apex so the trails either side cannot substitute.
function survey() {
  const path: V2[] = [PLUNGE_START];
  const gates: Gate[] = [];
  function gate(label: string, point: (u: number) => V2, radius: number, leg: Leg = 'run') {
    for (let i = 1; i <= PLUNGE_STEPS; i++) path.push(point(i / PLUNGE_STEPS));
    const { x, z } = path[path.length - 1]!;
    const g: Gate = { x, z, label, radius, leg, color: 0x50f1d1 };
    // Let the spray and the pairs of buoys mark their own gates.
    if (leg === 'dive' || leg === 'swim') g.worldMarker = false;
    gates.push(g);
  }
  function line(label: string, x: number, z: number, radius: number, leg: Leg = 'run') {
    const a = path[path.length - 1]!;
    gate(label, t => ({ x: lerp(a.x, x, t), z: lerp(a.z, z, t) }), radius, leg);
  }
  let s = -7;
  function out(to: number, label: string, radius = 2.4) {
    gate(label, t => {
      const u = lerp(s, to, t);
      return u < 0 ? { x: PLUNGE_START.x, z: PLUNGE_START.z - 7 - u } : FALLS_TRAIL.point(u);
    }, radius);
    s = to;
  }
  out(20, 'North trail');
  out(54, 'Bend right');
  out(FALLS_START + 2, 'West tower', 1.25);
  out(FALLS_START + FALLS_SPAN / 2, 'Opal Crossing', 1.25);
  out(FALLS_START + FALLS_SPAN - 2, 'East tower', 1.25);
  out(FALLS_START + FALLS_SPAN + 11, 'Turn right');
  out(FALLS_TRAIL.length, 'To the lip');
  const f = OPAL_FALLS;
  line('Run off the lip', f.x, f.z - 2.3, 2.6);
  line('Into the spray', f.x, f.impactZ + 2, 11.5, 'dive');
  line('Swim between buoys', -2477, -14, 6, 'swim');
  line('Second pair', -2505, 10, 6, 'swim');
  const shore = OPAL_TRAIL.point(5);
  line('Orange triangle', shore.x, shore.z, 1.5, 'landing');
  s = 5;
  function climb(to: number, label: string, radius = 2.4) {
    gate(label, t => OPAL_TRAIL.point(lerp(s, to, t)), radius);
    s = to;
  }
  climb(10, 'Up the bank');
  climb(22, 'Run uphill');
  climb(37, 'Around the bend');
  climb(47, 'Right hairpin', 1.45);
  climb(60, 'Back north');
  climb(86, 'Follow the blazes');
  climb(98, 'Lower shelf');
  climb(107, 'Left hairpin', 1.45);
  climb(119, 'Back south');
  climb(147, 'Ridge climb');
  climb(165, 'Upper shelf');
  climb(174, 'Right hairpin', 1.45);
  climb(179, 'Last climb', 1.25);
  climb(211, 'Turn left');
  climb(OPAL_TRAIL.length, 'Parking bay');
  line('Trail clock', PLUNGE_START.x, PLUNGE_START.z, 2.4);
  gates[gates.length - 1]!.color = 0xffd23d;
  return { path, gates };
}

export const { path: PLUNGE_PATH, gates: PLUNGE_GATES } = survey();

interface PlungeJob {
  kind: 'opalPlunge';
  start: typeof PLUNGE_START;
  stage: 'countdown' | 'racing';
  countdown: number;
  elapsed: number;
  gates: readonly Gate[];
  gate: number;
  previous: { x: number; y: number; z: number; vy: number };
}

declare module './types' {
  interface JobKinds {
    opalPlunge: PlungeJob;
  }
}

registerStatRow({
  id: 'plungeBest', label: PLUNGE_NAME + ' best',
  visible: v => v.player.tag.playerId === undefined && v.sim.world.layout.plan.name === 'lakefront' && !!activityRecords(v.player.progress).plungeBest,
  value: v => {
    const ms = activityRecords(v.player.progress).plungeBest;
    return ms ? `${formatFinishTime(ms)} (${medalOf(ms / 1000)})` : '-';
  },
});

function atClock(host: ActivityHost, p: Character): boolean {
  if (p.state !== 'normal' || !p.onGround || !p.alive || host.slot.down || host.slot.controlLock > 0) return false;
  const { x, z } = PLUNGE_START;
  return Math.hypot(p.pos.x - x, p.pos.z - z) <= 4.8 && !host.sim.multiplayer && host.sim.world.layout.plan.name === 'lakefront';
}

// The player may have parked their own car across the line.
function refusal(host: ActivityHost): string | null {
  if (host.slot.wanted.level) return 'Lose the cops before starting Opal Plunge.';
  if (host.sim.player.hurtTimer > 0) return 'Get clear of danger before starting Opal Plunge.';
  const { x, z } = PLUNGE_START;
  for (const v of host.sim.vehicles) {
    if (v.removed || Math.abs(v.pos.x - x) > 8 || Math.abs(v.pos.z - z) > 8) continue;
    const box = { x: 0, z: 0, hw: 0, hl: 0, h: 0 };
    vehicleObb(v, box);
    if (circleVsObb(x, z, 0.45, box, makeContact())) return 'Move the vehicle off the start line.';
  }
  return null;
}

function finish(host: ActivityHost, j: PlungeJob): void {
  const { sim } = host;
  const rec = activityRecords(sim.progress);
  const ms = Math.round(j.elapsed * 1000);
  const medal = medalOf(ms / 1000)!;
  const previous = rec.plungeBest ?? 0;
  const paid = paidMedal(previous, medalOf);
  const best = !previous || ms < previous;
  if (best) rec.plungeBest = ms;
  const reward = medalPay(PLUNGE_PRIZE, medal, paid);
  sim.progress.addMoney(reward);
  host.end('Press T at the trail clock to run again.');
  if (reward > 0) sim.events.emit('money', { amount: reward });
  const sub = `${PLUNGE_NAME} · ${formatFinishTime(ms)} · ${medalLine(medal, reward, paid)}${best ? ' · NEW BEST' : ''}`;
  sim.events.emit('big', { text: `${medal.toUpperCase()} FINISH`, sub, style: 'passed', duration: 6 });
  sim.events.emit('activityMilestone', { kind: j.kind, reward });
}

function fail(host: ActivityHost, reason: string) {
  host.end(retry);
  host.sim.events.emit('big', { text: 'OPAL PLUNGE ENDED', sub: reason, style: 'failed', duration: 3 });
}

export const opalPlungeActivity: ActivityDef<PlungeJob> = {
  kind: 'opalPlunge',
  onFoot: true,
  toggleEndText: `Opal Plunge abandoned. ${retry}`,
  canStart: atClock,
  prompt: host => refusal(host) ?? 'Press T for Opal Plunge • Run, dive, swim and climb',
  start(host, p) {
    const { sim } = host;
    if (host.job || sim.missions.active || !atClock(host, p)) return false;
    const why = refusal(host);
    if (why) {
      host.say(why);
      return false;
    }
    const { x, z, heading } = PLUNGE_START;
    const y = sim.world.groundHeight(x, z);
    p.pos.x = x;
    p.pos.y = y;
    p.pos.z = z;
    p.heading = heading;
    p.vel.x = p.vel.y = p.vel.z = p.moveSpeed = 0;
    p.wantJump = false;
    host.slot.controlLock = 3.1;
    const j: PlungeJob = {
      kind: 'opalPlunge', stage: 'countdown', countdown: 3, elapsed: 0, start: PLUNGE_START,
      gate: 0, gates: PLUNGE_GATES, previous: { x, y, z, vy: 0 },
    };
    host.job = j;
    const paid = paidMedal(activityRecords(sim.progress).plungeBest ?? 0, medalOf);
    host.say(`Run north • Gold ${formatRunTime(PLUNGE_TIMES.gold)} • ${prizeLeft(PLUNGE_PRIZE, paid)} • Press T to cancel`, 4);
    sim.events.emit('streetRunCountdown', { count: 3 });
    return true;
  },
  update(host, j, dt) {
    const { sim, slot } = host;
    const p = slot.character;
    if (slot.wanted.level || p.hurtTimer > 0 || !p.alive || p.state === 'knocked') return fail(host, 'Get clear of danger and try again.');
    if (!p.onFoot) return fail(host, 'Stay on foot for the whole course.');
    if (j.stage === 'countdown') {
      // The controller is locked, so accept a fresh cancel here.
      if (j.countdown < 3 && slot.input.job) return sim.activities.toggleJob(slot);
      const before = Math.ceil(j.countdown);
      j.countdown = Math.max(0, j.countdown - dt);
      const count = Math.ceil(j.countdown) as 0 | 1 | 2 | 3;
      if (count !== before) sim.events.emit('streetRunCountdown', { count });
      if (j.countdown > 0) return;
      j.stage = 'racing';
      if (slot.controlLock <= 0.101) slot.controlLock = 0;
      return;
    }
    j.elapsed += dt;
    if (j.elapsed > PLUNGE_TIMES.bronze) return fail(host, 'Out of time.');
    const { x, y, z } = p.pos;
    const last = j.previous;
    const falling = last.vy < -Math.sqrt(2 * GRAVITY * 32);
    if (Math.hypot(x - last.x, z - last.z) > 8 * dt + 0.75 || Math.abs(y - last.y) > 49 * dt + 1.5) {
      return fail(host, 'Run interrupted.');
    }
    last.x = x;
    last.y = y;
    last.z = z;
    last.vy = p.vel.y;
    const g = j.gates[j.gate]!;
    const inside = Math.hypot(x - g.x, z - g.z) <= g.radius;
    if (g.leg === 'dive') {
      // A real water entry from the lip. Swimming into the spray later
      // or jumping down the rock shelves cannot satisfy the drop.
      if (p.state !== 'swimming') return;
      if (!inside || !falling) return fail(host, 'Dive from the lip into the spray.');
    } else {
      if (p.state === 'swimming' && g.leg === 'run') return fail(host, 'Missed the trail gate.');
      if (!inside || (g.leg === 'swim' && p.state !== 'swimming') || (g.leg === 'landing' && p.state !== 'normal')) return;
      if (g.leg === 'run' && Math.abs(y - sim.world.groundHeight(g.x, g.z)) > 2.8) return;
    }
    j.gate++;
    sim.events.emit('streetRunCheckpoint', { index: j.gate, total: j.gates.length, elapsed: j.elapsed });
    if (j.gate === j.gates.length) finish(host, j);
  },
  end(host, j) {
    if (j.stage === 'countdown' && host.slot.controlLock <= j.countdown + 0.101) host.slot.controlLock = 0;
  },
  objectives: j => j.stage === 'racing' ? [j.gates[j.gate]!] : [],
  status: j => j.stage === 'racing' ? `OPAL PLUNGE · ${formatRunTime(j.elapsed)}` : null,
};
