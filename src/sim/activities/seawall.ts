// An optional lap of Raven Head. Gates and the radar trace share the pavement's centre line.
import { seawallPoint } from '../../world/country/raven';
import { timedRide, type RideJob } from './timedRide';

declare module './types' {
  interface JobKinds {
    seawall: SeawallJob;
  }
}

export type SeawallJob = RideJob<'seawall'>;

export const SEAWALL_START = { ...seawallPoint(0), heading: -Math.PI / 2 };
export const SEAWALL_GATE_R = 5.5;
/** A clean Viper lap at up to 120 km/h takes about 35 s. A scooter can earn silver. */
export const SEAWALL_TIMES = { gold: 36, silver: 46, bronze: 65 } as const;
export const SEAWALL_REWARD = 900;
const COUNT = 20;
export const SEAWALL_STEPS = 12;
export const SEAWALL_PATH = Array.from({ length: COUNT * SEAWALL_STEPS + 1 }, (_, i) => seawallPoint(i / (COUNT * SEAWALL_STEPS)));
export const SEAWALL_GATES = Array.from({ length: COUNT }, (_, i) => SEAWALL_PATH[(i + 1) * SEAWALL_STEPS]);

// A rider gets the name and turn warning before entering a bend, while there's time to brake.
export function seawallSection(gate: number): string {
  if (gate < 2) return 'Pacific shore';
  if (gate < 5) return 'Cove bend';
  if (gate < 7) return 'Bluff climb';
  if (gate < 9) return 'West ridge';
  if (gate < 12) return 'North Point';
  if (gate < 14) return 'East ridge';
  if (gate < 17) return 'Downhill bend';
  return gate < COUNT - 1 ? 'Harbour run' : 'Finish line';
}

export const seawallActivity = timedRide({
  kind: 'seawall', name: 'Seawall Sprint', title: 'Seawall Sprint',
  plan: 'lakefront', icon: 'flag', start: () => SEAWALL_START, gates: () => SEAWALL_GATES,
  reach: 45, startRadius: 5.5, gateRadius: SEAWALL_GATE_R, laps: 1, bikesOnly: true,
  launchHint: 'Hold the throttle for GO. Ease off for the sharp bend at the cove.',
  times: SEAWALL_TIMES, reward: SEAWALL_REWARD, record: 'seawallBest',
});
