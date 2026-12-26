// Timed circuits off the road graph. Snap the stopped rider onto the line, hold through the countdown,
// then require a continuous ride through every gate, including the gate back on the start line.
import type { V2 } from '../../core/math';
import type { StaticWorld } from '../../world/staticWorld';
import type { Vehicle } from '../entities';
import { registerStatRow } from '../statRows';
import { formatFinishTime, formatRunTime, type StreetRunMedal } from '../streetRuns';
import type { PlayerView } from '../viewState';
import type { Spot } from './places';
import { activityRecords } from './records';
import { medalLine, medalPay, paidMedal, prizeLeft } from './shared';
import type { ActivityDef, ActivityHost } from './types';

export interface RideJob<K extends string> {
  kind: K;
  vehicle: Vehicle;
  stage: 'approach' | 'countdown' | 'racing';
  countdown: number;
  elapsed: number;
  gates: readonly V2[];
  start: Spot;
  /** Index of the next gate to pass. */
  gate: number;
  previousX: number;
  previousZ: number;
}

type Times = Record<StreetRunMedal, number>;

interface Circuit<K extends string> {
  kind: K;
  name: string;
  title: string;
  icon: string;
  plan?: string;
  start(world: StaticWorld): Spot;
  gates(world: StaticWorld): readonly V2[];
  reach: number;
  startRadius: number;
  gateRadius: number;
  laps: number;
  courseLength?: string;
  bikesOnly?: boolean;
  launchHint: string;
  times: Times;
  reward: number;
  record: 'scrambleBest' | 'seawallBest' | 'tramBest';
}

export function rideMedal(times: Times, seconds: number): StreetRunMedal | null {
  if (seconds <= 0 || seconds > times.bronze) return null;
  return seconds <= times.gold ? 'gold' : seconds <= times.silver ? 'silver' : 'bronze';
}

/** Holds the vehicle in the start box, facing on round the track. */
function holdStart(host: ActivityHost, j: RideJob<string>): void {
  const v = j.vehicle;
  const s = j.start;
  v.pos.x = s.x;
  v.pos.z = s.z;
  v.pos.y = host.sim.world.groundHeight(s.x, s.z);
  v.heading = s.heading;
  v.vel.x = v.vel.z = v.vy = v.angVel = v.speed = v.forwardSpeed = v.steer = 0;
  v.controls.throttle = v.controls.brake = v.controls.steer = 0;
  v.controls.handbrake = true;
  host.sim.syncOccupant(host.sim.player);
  j.previousX = v.pos.x;
  j.previousZ = v.pos.z;
}

export function timedRide<K extends string>(course: Circuit<K>): ActivityDef<RideJob<K>> {
  const { kind, name, title, laps, times, record } = course;
  const medalOf = (seconds: number) => rideMedal(times, seconds);
  const lapCount = course.courseLength ?? (laps === 1 ? '1 lap' : `${laps} laps`);
  const bikesRequired = (v: Vehicle) => course.bikesOnly && v.spec.class !== 'bike';
  const bikeHint = `Bring a motorbike for the ${title}.`;
  const retry = `Press T at ${name} to try again.`;

  const available = (world: StaticWorld) => !course.plan || world.layout.plan.name === course.plan;

  function bestTime(me: PlayerView): string | undefined {
    const best = activityRecords(me.progress)[record] ?? 0;
    return best > 0 ? `${formatFinishTime(best)} (${medalOf(best / 1000)})` : undefined;
  }

  registerStatRow({
    id: record, label: `${name} best`,
    visible: (v) => available(v.sim.world),
    value: (v) => bestTime(v.player) ?? '-',
  });

  function atStart(j: RideJob<K>): boolean {
    return j.vehicle.speed <= 2.5 && Math.hypot(j.vehicle.pos.x - j.start.x, j.vehicle.pos.z - j.start.z) <= course.startRadius;
  }

  function beginCountdown(host: ActivityHost, j: RideJob<K>): void {
    const sim = host.sim;
    if (sim.wanted.level > 0) {
      host.end(`Lose the cops. ${retry}`);
      return;
    }
    j.stage = 'countdown';
    j.countdown = 3;
    sim.controlLock = Math.max(sim.controlLock, 3.1);
    holdStart(host, j);
    // The countdown card takes over from the start instructions.
    sim.events.emit('objective', { text: '' });
    host.say(course.launchHint, 4);
    sim.events.emit('streetRunCountdown', { count: 3 });
  }

  function gateLabel(j: RideJob<K>): string {
    if (j.gate === j.gates.length - 1) return 'Finish';
    const per = j.gates.length / laps;
    const lap = laps === 1 ? '' : `Lap ${Math.floor(j.gate / per) + 1}/${laps} · `;
    return `${lap}Gate ${(j.gate % per) + 1}/${per}`;
  }

  function announceGate(host: ActivityHost, j: RideJob<K>): void {
    host.sim.events.emit('objective', { text: `${name} · ${gateLabel(j)}` });
  }

  function finish(host: ActivityHost, j: RideJob<K>): void {
    const sim = host.sim;
    const rec = activityRecords(sim.progress);
    const ms = Math.round(j.elapsed * 1000);
    const medal = medalOf(ms / 1000)!;
    const previous = rec[record] ?? 0;
    const paid = paidMedal(previous, medalOf);
    const best = !previous || ms < previous;
    if (best) rec[record] = ms;
    const reward = medalPay(course.reward, medal, paid);
    sim.progress.addMoney(reward);
    // End before announcing the result: a listener cannot collect it twice.
    host.end('Press T at the start line to ride again.');
    if (reward > 0) sim.events.emit('money', { amount: reward });
    sim.events.emit('big', { text: `${medal.toUpperCase()} FINISH`, sub: `${name} · ${formatFinishTime(ms)} · ${medalLine(medal, reward, paid)}${best ? ' · NEW BEST' : ''}`, style: 'passed', duration: 6 });
    sim.events.emit('activityMilestone', { kind, reward });
  }

  return {
    kind,
    toggleEndText: `${name} abandoned. ${retry}`,
    site: { label: course.icon, name: title, plan: course.plan, best: bestTime, at: course.start },

    canStart(host, slot, v) {
      if (!v || v.driver !== slot || v.spec.class === 'boat' || !available(host.sim.world)) return false;
      const s = course.start(host.sim.world);
      return Math.hypot(v.pos.x - s.x, v.pos.z - s.z) <= course.reach;
    },

    prompt(host, _slot, v) {
      if (!v || v.speed >= 1 || host.sim.multiplayer || host.sim.wanted.level > 0) return null;
      if (course.kind === 'tramRun') return 'Press T to race the Sky Tram';
      return bikesRequired(v) ? bikeHint : `Press T to ride the ${title}`;
    },

    start(host, _slot, vehicle) {
      const sim = host.sim;
      if (!vehicle || !available(sim.world)) return false;
      const start = course.start(sim.world);
      if (sim.multiplayer) {
        host.say(`${kind === 'tramRun' ? title : `The ${title}`} is single-player only.`, 3);
        return false;
      }
      if (sim.wanted.level > 0 || bikesRequired(vehicle)) {
        host.say(sim.wanted.level ? `Lose the cops before starting the ${title}.` : bikeHint, 3);
        return false;
      }
      const j: RideJob<K> = {
        kind, vehicle, stage: 'approach', countdown: 0, elapsed: 0, gates: course.gates(sim.world), start,
        gate: 0, previousX: vehicle.pos.x, previousZ: vehicle.pos.z,
      };
      host.job = j;
      const paid = paidMedal(activityRecords(sim.progress)[record] ?? 0, medalOf);
      sim.events.emit('big', { text: title.toUpperCase(), sub: `${lapCount} · GOLD ${formatRunTime(times.gold)} · ${prizeLeft(course.reward, paid)}`, style: 'title', duration: 3 });
      if (atStart(j)) beginCountdown(host, j);
      else {
        sim.events.emit('objective', { text: 'Stop on the start line.' });
        host.say('Pass every gate in order. Press T to cancel.', 3);
      }
      return true;
    },

    update(host, j, dt) {
      const sim = host.sim;
      const v = j.vehicle;
      if (sim.player.vehicle !== v || v.driver !== sim.player || !v.drivable || v.removed || !sim.player.alive) {
        sim.events.emit('big', { text: `${name.toUpperCase()} ENDED`, sub: 'Ride back to the start line to try again.', style: 'failed', duration: 3 });
        host.end(retry);
        return;
      }
      if (j.stage === 'approach') {
        if (atStart(j)) beginCountdown(host, j);
        return;
      }
      if (j.stage === 'countdown') {
        // The countdown locks driving controls, including the normal T handler. Ignore the initial press.
        if (j.countdown < 3 && host.slot.input.job) {
          sim.activities.toggleJob(host.slot);
          return;
        }
        const before = Math.ceil(j.countdown);
        j.countdown = Math.max(0, j.countdown - dt);
        holdStart(host, j);
        const count = Math.ceil(j.countdown) as 0 | 1 | 2 | 3;
        if (count !== before) sim.events.emit('streetRunCountdown', { count });
        if (j.countdown > 0) return;
        j.stage = 'racing';
        if (sim.controlLock <= 0.101) sim.controlLock = 0;
        v.controls.handbrake = false;
        announceGate(host, j);
        return;
      }
      j.elapsed += dt;
      if (j.elapsed > times.bronze) {
        sim.events.emit('big', { text: 'OUT OF TIME', sub: `${name} · ${j.gate}/${j.gates.length} gates`, style: 'failed', duration: 4 });
        host.end(retry);
        return;
      }
      const gate = j.gates[j.gate]!;
      const dx = v.pos.x - j.previousX;
      const dz = v.pos.z - j.previousZ;
      const lengthSq = dx * dx + dz * dz;
      // Swept, as the street runs' gates are; a teleport skips no gate and buys no record.
      if (Math.sqrt(lengthSq) > Math.max(12, v.spec.maxSpeed * dt * 2 + 4)) {
        host.end(`Ride interrupted. ${retry}`);
        return;
      }
      const t = lengthSq > 0 ? Math.max(0, Math.min(1, ((gate.x - j.previousX) * dx + (gate.z - j.previousZ) * dz) / lengthSq)) : 1;
      const hit = Math.hypot(j.previousX + dx * t - gate.x, j.previousZ + dz * t - gate.z) <= course.gateRadius;
      j.previousX = v.pos.x;
      j.previousZ = v.pos.z;
      if (!hit) return;
      j.gate++;
      sim.events.emit('streetRunCheckpoint', { index: j.gate, total: j.gates.length, elapsed: j.elapsed });
      if (j.gate === j.gates.length) finish(host, j);
      else announceGate(host, j);
    },

    end(host, j) {
      if (j.stage === 'countdown') {
        if (host.sim.controlLock <= j.countdown + 0.101) host.sim.controlLock = 0;
        j.vehicle.controls.handbrake = false;
      }
    },

    objectives(j) {
      if (j.stage === 'countdown') return [];
      if (j.stage === 'approach') return [{ x: j.start.x, z: j.start.z, label: 'Start line', color: 0x50f1d1, radius: course.startRadius }];
      const g = j.gates[j.gate]!;
      const last = j.gate === j.gates.length - 1;
      return [{ x: g.x, z: g.z, label: gateLabel(j), color: last ? 0xffd23d : 0x50f1d1, radius: course.gateRadius }];
    },

    status(j) {
      if (j.stage !== 'racing') return null;
      if (laps === 1) return `${name.toUpperCase()} · ${formatRunTime(j.elapsed)}`;
      return `${name.toUpperCase()} · ${gateLabel(j).toUpperCase()} · ${formatRunTime(j.elapsed)}`;
    },
  };
}
