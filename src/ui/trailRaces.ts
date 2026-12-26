// The radar line, gate rings and navigation card all follow the same surveyed course.
import type { Job, JobKinds } from '../sim/activities';
import { DOWNHILL_GATE_R, DOWNHILL_PATH, DOWNHILL_STEPS, DOWNHILL_TIMES, highlineSection } from '../sim/activities/highline';
import { PLUNGE_GATES, PLUNGE_PATH, PLUNGE_STEPS } from '../sim/activities/opalPlunge';
import { PLUNGE_TIMES } from '../world/country/opalTrail';
import { SEAWALL_GATE_R, SEAWALL_PATH, SEAWALL_STEPS, SEAWALL_TIMES, seawallSection } from '../sim/activities/seawall';
import { TRAM_GATE_R, TRAM_PATH, TRAM_STEPS, TRAM_TIMES, climbSection } from '../sim/activities/tramRun';

export const TRAIL_RACES = {
  opalPlunge: { path: PLUNGE_PATH, steps: PLUNGE_STEPS, times: PLUNGE_TIMES, section: (i: number) => PLUNGE_GATES[i]!.label },
  seawall: { path: SEAWALL_PATH, steps: SEAWALL_STEPS, radius: SEAWALL_GATE_R, times: SEAWALL_TIMES, section: seawallSection },
  tramRun: { path: TRAM_PATH, steps: TRAM_STEPS, radius: TRAM_GATE_R, times: TRAM_TIMES, section: climbSection },
  highline: { path: DOWNHILL_PATH, steps: DOWNHILL_STEPS, radius: DOWNHILL_GATE_R, times: DOWNHILL_TIMES, section: highlineSection },
};

type TrailRace = JobKinds[keyof typeof TRAIL_RACES];

export function trailGateRadius(job: TrailRace, gate = job.gate): number {
  return job.kind === 'opalPlunge' ? job.gates[gate]!.radius : TRAIL_RACES[job.kind].radius;
}

export function isTrailRace(job: Job | null): job is TrailRace {
  return !!job && Object.hasOwn(TRAIL_RACES, job.kind);
}
