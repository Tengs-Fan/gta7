// A standing start beside the lower station. Follow the road through three hairpins while
// the other contender takes the cable straight up the face. The mountain road has no lane graph.
import { KESTREL_LENGTH, kestrelPoint } from '../../world/country/kestrelRoute';
import { TRAM_TIME } from './skyTram';
import { timedRide, type RideJob } from './timedRide';

declare module './types' {
  interface JobKinds {
    tramRun: RideJob<'tramRun'>;
  }
}

const GATES = 29;
const START = 9;
// Leave the length of the lodge forecourt for reaction and braking after a flat-out finish.
const FINISH = KESTREL_LENGTH - 48;
export const TRAM_STEPS = 12;
export const TRAM_GATE_R = 5.9;
export const TRAM_TIMES = { gold: TRAM_TIME, silver: 71, bronze: 100 };
export const TRAM_PATH = Array.from({ length: GATES * TRAM_STEPS + 1 }, (_, i) =>
  kestrelPoint(START + (FINISH - START) * (i / (GATES * TRAM_STEPS))));
export const TRAM_GATES = Array.from({ length: GATES }, (_, i) => TRAM_PATH[(i + 1) * TRAM_STEPS]!);
export const TRAM_START = TRAM_PATH[0]!;

export function climbSection(gate: number): string {
  if (gate < 2) return 'Base climb';
  if (gate < 6) return 'Orca Bluff';
  if (gate < 9) return 'Forest road';
  if (gate < 12) return 'Under the cables';
  if (gate < 16) return 'Sunrise Point';
  if (gate < 19) return 'High traverse';
  if (gate < 22) return 'West ridge';
  if (gate < 25) return 'Last hairpin';
  return gate < GATES - 1 ? 'Lodge straight' : 'Kestrel Lodge';
}

const race = timedRide({
  kind: 'tramRun', name: 'Beat the Tram', title: 'Beat the Tram',
  plan: 'lakefront', icon: 'flag', start: () => TRAM_START, gates: () => TRAM_GATES,
  reach: 44, startRadius: 5.4, gateRadius: TRAM_GATE_R, laps: 1, courseLength: '1.41 km uphill',
  launchHint: 'Beat the cabin to Kestrel Lodge. Brake early for the three hairpins.',
  times: TRAM_TIMES, reward: 1450, record: 'tramBest',
});

export const tramRunActivity: typeof race = {
  ...race,
  end(host, j, reason) {
    race.end(host, j, reason);
    if (j.stage !== 'racing') return;
    // A winning rider can watch the slower cabin pull in after the race ends.
    if (j.gate === j.gates.length || j.elapsed >= TRAM_TIME) {
      const { sim } = host;
      sim.activities.tram = { up: -(sim.activities.tram?.up ?? 1), arrival: sim.time + TRAM_TIME - j.elapsed };
    }
  },
};
