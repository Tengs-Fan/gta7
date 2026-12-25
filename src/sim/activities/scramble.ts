// The Gravel Gulch scramble (world/country/places.ts): two laps of Les Collines County's dirt track against the clock, its
// gates in order each lap (one at each turn's apex, so the infield cannot be cut, and one on the start line), over the
// whoops and the tabletops. In anything with wheels at the gate, T starts it: stop in the start box, a three-second
// countdown, then bronze, silver and gold, cash and a saved best as on the street runs. Single player only.

import { TRACK_GATE_R } from '../../world/country/places';
import type { StaticWorld } from '../../world/staticWorld';
import { activityRecords } from './records';
import { rideMedal, timedRide, type RideJob } from './timedRide';
import type { ActivityDef } from './types';

declare module './types' {
  interface JobKinds {
    scramble: ScrambleJob;
  }
}

export type ScrambleJob = RideJob<'scramble'>;
export type ScrambleMedal = 'gold' | 'silver' | 'bronze';

export const SCRAMBLE_LAPS = 2;
/** A vehicle within this distance (m) of the start can start the scramble; the start box's radius; every gate's. */
export const SCRAMBLE_REACH = 45;
export const SCRAMBLE_START_R = 6;
export const SCRAMBLE_GATE_R = TRACK_GATE_R;
/**
 * Medal times (s) for the two laps, from a scripted ride on a Viper 600 (scramble.test.ts, about 130 s): gold about 5%
 * over it, silver 25%, bronze 60%.
 */
export const SCRAMBLE_TIMES = { gold: 136, silver: 162, bronze: 208 } as const;
/** Gold's payout; silver pays 70% of it and bronze 45%, as on the street runs. */
export const SCRAMBLE_REWARD = 1500;

export const MP_NO_SCRAMBLE = 'The Gravel Gulch scramble is single-player only.';

export function scrambleMedal(seconds: number): ScrambleMedal | null {
  return rideMedal(SCRAMBLE_TIMES, seconds);
}

/** The gates of the whole ride, both laps', each lap's last on the start line. */
export function scrambleGates(world: StaticWorld): ReadonlyArray<{ x: number; z: number }> {
  const lap = world.layout.country.places.track.gates;
  return Array.from({ length: SCRAMBLE_LAPS * lap.length }, (_, k) => lap[k % lap.length]!);
}

export const scrambleActivity: ActivityDef<ScrambleJob> = {
  ...timedRide({
    kind: 'scramble', name: 'Gravel Gulch', title: 'Gravel Gulch scramble', icon: 'bike',
    start: (world) => world.layout.country.places.track.start, gates: scrambleGates,
    reach: SCRAMBLE_REACH, startRadius: SCRAMBLE_START_R, gateRadius: SCRAMBLE_GATE_R, laps: SCRAMBLE_LAPS,
    launchHint: 'Hold W to go at GO. Two laps, every gate in order.',
    times: SCRAMBLE_TIMES, reward: SCRAMBLE_REWARD, record: 'scrambleBest',
  }),
  completion: (_view, me) => ({ label: 'Gravel Gulch medal', done: activityRecords(me.progress).scrambleBest > 0 ? 1 : 0, total: 1 }),
};
