// Marine Works hires the Cedar Pier launch for the evening rounds. The contract pays for
// lights checked, plus the fast and clean bonuses, only when the boat ties up in Glass Inlet.
import { formatMoney, formatTime, pointSegDist } from '../../core/math';
import { boardingTime } from '../../world/coastalFerry';
import { CAVERN } from '../../world/country/cavern';
import { CEDAR_LANDING, CEDAR_PIER_HEAD } from '../../world/country/harbour';
import { INLET_SLIPS, SLIPWAY } from '../../world/country/inlet';
import { rectContains } from '../../world/layout';
import type { Vehicle } from '../entities';
import { formatRunTime } from '../streetRuns';
import type { ActivityDef, ActivityHost } from './types';

declare module './types' {
  interface JobKinds {
    beaconRun: BeaconJob;
  }
}

export interface BeaconJob {
  kind: 'beaconRun';
  boat: Vehicle;
  stage: 'dispatch' | 'racing';
  gate: number;
  elapsed: number;
  previousX: number;
  previousZ: number;
  hull: number;
  dockHint?: boolean;
}

const DISPATCH_TIME = 1.6;
const DUSK = 19 + 40 / 60;
const shiftsTime = (hour: number) => hour > 3 && hour < DUSK;
// The longer run around Breaker Point adds about 25 seconds at cruising speed.
export const BEACON_LIMIT = 300;
export const BEACON_FAST = 210;
const PER_LIGHT = 30;
export const FAST_BONUS = 200;
const CLEAN_BONUS = 240;
const slip = INLET_SLIPS[0]!;

const station = (x: number, z: number, radius: number, label: string, bend = false) => ({ x, z, radius, label, bend });

/** Clockwise from Cedar Pier. The run sweeps around Southbank outside its seawall,
 * then narrows at Glass Gap for a straight approach to the slip. */
export const BEACONS = [
  station(-3976, -73, 17, 'Windward Hall'),
  station(-3792, -307, 18, 'Raven Head'),
  station(-3720, -426, 18, 'Northwest turn'),
  station(-3586, -493, 18, 'North Point'),
  station(-3413, -455, 17, 'North ridge'),
  station(-3248, -397, 18, 'East bluff'),
  station(-3190, -242, 17, CAVERN),
  station(-3196, -96, 17, 'South portal'),
  station(-3158, 50, 19, 'Bridge approach', true),
  station(-3152, 153, 18, 'The Narrows'),
  station(-3120, 289, 18, 'Tideglass'),
  station(-3153, 394, 19, 'South cove'),
  station(-3127, 519, 18, 'Kiln Point'),
  station(-3010, 620, 18, 'Outer shoal'),
  station(-2754, 630, 18, 'Breaker Point', true),
  station(-2728, 870, 17, 'Basin Drive'),
  station(-2794, 1086, 19, 'South spit', true),
  station(-3056, 1111, 18, 'Aster Quay'),
  station(-3331, 1106, 18, 'Spindrift'),
  station(-3508, 1116, 17, 'Southbank'),
  // Round the beach beyond its underwater shelf, inside the two moorings.
  station(-3715, 1114, 19, 'Park Point', true),
  station(-3809, 1024, 19, 'West bend'),
  station(-3807, 877, 17, 'Alder Beach'),
  station(-3794, 728, 18, 'Market shore'),
  station(-3752, 579, 18, 'West bluff'),
  station(-3775, 455, 19, 'Foundry bend', true),
  station(-3771, 357, 19, 'Inlet mouth'),
  station(-3700, 302, 18, 'Glass Inlet'),
  station(-3594, 319, 15, 'Sail Loft'),
  station(-3508, 322, 12, 'Glass Gap'),
  station(slip.minX - 3.5, slip.minZ + 10, 2.8, SLIPWAY),
] as const;
export const BERTH = BEACONS.length - 1;
const DOCK_SPEED = 1.6;
export const BEACON_AMBER = 0xffbc42;

function finish(host: ActivityHost, job: BeaconJob): void {
  const fast = job.elapsed <= BEACON_FAST;
  const clean = job.boat.health >= job.hull;
  const reward = BERTH * PER_LIGHT + (fast ? FAST_BONUS : 0) + (clean ? CLEAN_BONUS : 0);
  const sim = host.sim;
  host.end('Moored at Marine Works. The slip is clear.');
  sim.progress.addMoney(reward);
  sim.events.emit('money', { amount: reward });
  sim.events.emit('big', {
    text: 'LIGHTS CHECKED',
    sub: [formatRunTime(job.elapsed), fast && 'Express', clean && 'Clean hull', formatMoney(reward)].filter(Boolean).join(' · '),
    style: 'passed', duration: 5,
  });
  sim.events.emit('activityMilestone', { kind: job.kind, reward });
}

function update(host: ActivityHost, job: BeaconJob, dt: number): void {
  const sim = host.sim;
  // Hold the launch at Cedar while the course crosses its western approach.
  sim.activities.hopEpoch = sim.time;
  const boat = job.boat;
  if (sim.player.vehicle !== boat || boat.driver !== sim.player || !boat.drivable || boat.removed || !sim.player.alive) {
    host.end('Beacon Run ended. Take the Muskie at Cedar Pier to try again.');
    return;
  }
  job.elapsed += dt;
  if (job.stage === 'dispatch') {
    if (job.elapsed >= 0.6 && job.elapsed - dt < 0.6 && shiftsTime(sim.clock.hours)) sim.clock.set(DUSK);
    if (job.elapsed < DISPATCH_TIME) return;
    job.stage = 'racing';
    job.elapsed = 0;
    host.say('Check the amber lights in order. Blue marks the next turn. Press T to cancel.', 6);
  }
  if (job.elapsed > BEACON_LIMIT) {
    host.end('You missed the shift. Return to Cedar Pier to try again.');
    sim.events.emit('big', { text: 'OUT OF TIME', sub: `Beacon Run · ${job.gate}/${BERTH} lights`, style: 'failed', duration: 4 });
    return;
  }
  const { x, z } = boat.pos;
  if (Math.hypot(x - job.previousX, z - job.previousZ) > Math.max(12, boat.spec.maxSpeed * dt * 2 + 4)) {
    host.end('Beacon Run interrupted. Return to Cedar Pier.');
    return;
  }

  const target = BEACONS[job.gate]!;
  const distance = pointSegDist(target.x, target.z, job.previousX, job.previousZ, x, z);
  job.previousX = x;
  job.previousZ = z;
  if (job.gate === BERTH) {
    if (boat.speed > DOCK_SPEED || Math.hypot(x - target.x, z - target.z) > target.radius) return;
    // At the outside edge of the ring a broadside boat may still be out of reach of the slip.
    const dry = sim.playerCtl.boatExitSpot(boat);
    if (dry && rectContains(slip, dry.x, dry.z)) finish(host, job);
    else if (!job.dockHint) {
      job.dockHint = true;
      host.say('Pull a little closer to the slip so you can step ashore.', 5);
    }
    return;
  }
  if (distance > target.radius) return;
  job.gate++;
  sim.events.emit('streetRunCheckpoint', { index: job.gate, total: BEACONS.length, elapsed: job.elapsed });
  if (job.gate === 9) host.say('Straight under the bridge. Keep to the middle.', 3);
  if (job.gate === BERTH - 4) host.say('Turn right into Glass Inlet after the next pair.', 4);
  if (job.gate === BERTH) host.say('Brake now. Stop at the amber lights on the first slip.', 6);
}

export const beaconActivity: ActivityDef<BeaconJob> = {
  kind: 'beaconRun',
  toggleEndText: 'Beacon Run cancelled. Return to Cedar Pier for another shift.',
  canStart: (host, driver, v) => v?.kind === 'speedboat' && v.driver === driver && host.sim.world.layout.plan.name === 'lakefront'
    && v.pos.x < CEDAR_PIER_HEAD.minX && Math.hypot(v.pos.x - CEDAR_LANDING.x, v.pos.z - CEDAR_LANDING.z) < 24,
  prompt({ sim }, _slot, boat) {
    if (sim.multiplayer || sim.wanted.level || !boat?.drivable || boat.speed > 1) return null;
    return shiftsTime(sim.clock.hours) ? 'Press T to start Beacon Run at dusk' : 'Press T to start Beacon Run';
  },
  start(host, _slot, boat) {
    const sim = host.sim;
    if (!boat?.drivable) return false;
    if (sim.multiplayer || sim.wanted.level || boat.speed > 1) {
      host.say(sim.multiplayer ? 'Beacon Run is single-player only.' : sim.wanted.level ? 'Lose the cops to start Beacon Run.' : 'Stop at Cedar Pier to start Beacon Run.');
      return false;
    }
    const job: BeaconJob = {
      kind: 'beaconRun', boat, stage: 'dispatch', gate: 0, elapsed: 0,
      previousX: boat.pos.x, previousZ: boat.pos.z, hull: boat.health,
    };
    host.job = job;
    // Dispatch Kittiwake east from Les Collines. She must go to Seaview and back
    // before heading west again, leaving the channel clear for the whole shift.
    sim.activities.ferryEpoch = sim.time - boardingTime(3);
    // The same fade and forward clock change as The Angel's Share. Night starters keep their time.
    if (shiftsTime(sim.clock.hours)) sim.events.emit('fade', { duration: 1.2 });
    sim.controlLock = DISPATCH_TIME;
    sim.events.emit('big', {
      text: 'BEACON RUN', sub: `Marine Works · ${formatMoney(PER_LIGHT)} per light · ${formatMoney(CLEAN_BONUS)} for a clean hull`,
      style: 'title', duration: 3.5,
    });
    return true;
  },
  update,
  end(host, job) {
    if (job.stage === 'dispatch' && host.sim.controlLock <= DISPATCH_TIME - job.elapsed + 0.05) host.sim.controlLock = 0;
  },
  objectives(job) {
    return [{ ...BEACONS[job.gate]!, color: BEACON_AMBER, worldMarker: job.gate === BERTH ? undefined : false }];
  },
  status(job) {
    if (job.stage === 'dispatch') return 'BEACON RUN · GET READY';
    return `${formatMoney(job.gate * PER_LIGHT)} AT DOCK · ${formatTime(BEACON_LIMIT - job.elapsed)} LEFT`;
  },
};
