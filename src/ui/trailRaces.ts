// The radar line, gate rings and navigation card all follow the same surveyed course.
import type { Job, JobKinds } from '../sim/activities';
import { DOWNHILL_GATE_R, DOWNHILL_PATH, DOWNHILL_STEPS, DOWNHILL_TIMES, highlineSection } from '../sim/activities/highline';
import { SEAWALL_GATE_R, SEAWALL_PATH, SEAWALL_STEPS, SEAWALL_TIMES, seawallSection } from '../sim/activities/seawall';
import { TRAM_GATE_R, TRAM_PATH, TRAM_STEPS, TRAM_TIMES, climbSection } from '../sim/activities/tramRun';

export const TRAIL_RACES = {
  seawall: { path: SEAWALL_PATH, steps: SEAWALL_STEPS, radius: SEAWALL_GATE_R, times: SEAWALL_TIMES, section: seawallSection },
  tramRun: { path: TRAM_PATH, steps: TRAM_STEPS, radius: TRAM_GATE_R, times: TRAM_TIMES, section: climbSection },
  highline: { path: DOWNHILL_PATH, steps: DOWNHILL_STEPS, radius: DOWNHILL_GATE_R, times: DOWNHILL_TIMES, section: highlineSection },
};

export function isTrailRace(job: Job | null): job is JobKinds[keyof typeof TRAIL_RACES] {
  return !!job && Object.hasOwn(TRAIL_RACES, job.kind);
}
