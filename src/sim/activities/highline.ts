// Highline Trail is surveyed uphill. Race back over the crest towards Raven Head,
// stopping the clock while there is still room to brake before the Seawall.
import { HIGHLINE_FINISH, HIGHLINE_START, highlinePoint } from '../../world/country/highline';
import { timedRide, type RideJob } from './timedRide';

declare module './types' {
  interface JobKinds {
    highline: RideJob<'highline'>;
  }
}

// The next gate's cue goes up as the rider clears the previous one.
const SECTIONS = [
  'Opening right', 'Shelf climb', 'Left over the rise', 'Long right',
  'Upper shelf', 'Rock traverse', 'Left on the ledge', 'Right to the crest',
  'Cathedral Reach', 'Start the drop', 'Right into the S', 'Sharp left',
  'Double right', 'Steep descent', 'Brake for the left', 'Seawall finish',
];
export const highlineSection = (gate: number) => SECTIONS[gate]!;

const length = HIGHLINE_START - HIGHLINE_FINISH;
export const DOWNHILL_STEPS = 12;
export const DOWNHILL_GATE_R = 3.6;
export const DOWNHILL_TIMES = { gold: 43, silver: 56, bronze: 80 };
export const DOWNHILL_PATH = Array.from({ length: SECTIONS.length * DOWNHILL_STEPS + 1 }, (_, i) => {
  const { x, z, dx, dz } = highlinePoint(HIGHLINE_START - length * (i / (SECTIONS.length * DOWNHILL_STEPS)));
  return { x, z, heading: Math.atan2(-dx, -dz) };
});
export const DOWNHILL_GATES = SECTIONS.map((_, i) => DOWNHILL_PATH[(i + 1) * DOWNHILL_STEPS]!);
export const DOWNHILL_START = DOWNHILL_PATH[0]!;

export const highlineActivity = timedRide({
  kind: 'highline', name: 'Highline Downhill', title: 'Highline Downhill',
  plan: 'lakefront', icon: 'flag', start: () => DOWNHILL_START, gates: () => DOWNHILL_GATES,
  reach: 28, startRadius: DOWNHILL_GATE_R, gateRadius: DOWNHILL_GATE_R, laps: 1, bikesOnly: true,
  courseLength: `${Math.round(length)} m to Raven Head`,
  launchHint: 'Climb to the crest, then brake early on the descent.',
  times: DOWNHILL_TIMES, reward: 1100, record: 'highlineBest',
});
