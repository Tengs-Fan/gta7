import { formatMoney } from '../../core/math';
import type { Character } from '../entities';
import type { StreetRunMedal } from '../streetRuns';
import type { ActivityHost } from './types';

/** Tick after physics, with the racer already held on the line. */
export function advanceCountdown(host: ActivityHost, job: { countdown: number }, dt: number): boolean {
  const before = job.countdown;
  job.countdown = Math.max(0, before - dt);

  // Input can start a race after the sim has already ticked the control lock.
  // Match the lock to the clock even when the starting frame was slow. Leave
  // a longer lock (e.g. a respawn) to its owner.
  const slot = host.slot;
  if (slot.controlLock <= before + 0.101) {
    slot.controlLock = job.countdown > 0 ? job.countdown + 0.1 : 0;
  }
  const count = Math.ceil(job.countdown) as 0 | 1 | 2 | 3;
  if (count !== Math.ceil(before)) host.sim.events.emit('streetRunCountdown', { count });
  return job.countdown === 0;
}

/** Hands a mission-tagged character back to the ambient systems. */
export function releaseCharacter(c: Character): void {
  c.persistent = false;
  c.missionTag = '';
  c.owner = 'ped';
  if (c.state === 'inVehicle') return;
  if (c.brain) {
    c.brain.hostile = false;
    // Someone running from danger (a fare out of a burning cab) keeps running.
    if (c.brain.mode !== 'flee') {
      c.brain.mode = 'wander';
      c.brain.toNode = -1;
    }
  }
}

/** Each medal's share of a course's gold prize. */
export const MEDAL_SHARE: Readonly<Record<StreetRunMedal, number>> = { bronze: 0.45, silver: 0.7, gold: 1 };

/**
 * A timed course pays each medal once: a finish pays its medal's prize less the prize of the best medal already paid
 * for that course (`paid`, null before the first finish), so a repeat or a slower medal pays nothing and a silver after
 * a bronze pays the difference. A repeated 16 s gold on the hill climb paid $1,000 every run, $3,000 a minute.
 */
export function medalPay(prize: number, medal: StreetRunMedal, paid: StreetRunMedal | null): number {
  const owed = (m: StreetRunMedal | null) => (m ? Math.round(prize * MEDAL_SHARE[m]) : 0);
  return Math.max(0, owed(medal) - owed(paid));
}

/** The finish's line on screen: "Gold: $1,000" when it pays, "Gold again" for a repeat, "Bronze · gold already won" below. */
export function medalLine(medal: StreetRunMedal, pay: number, paid: StreetRunMedal | null): string {
  const name = medal[0]!.toUpperCase() + medal.slice(1);
  if (pay > 0) return `${name}: ${formatMoney(pay)}`;
  return paid === medal || !paid ? `${name} again` : `${name} · ${paid} already won`;
}

/** The prize a course's start shows: all of gold's before any medal, what gold still pays after a lesser one, else none. */
export function prizeLeft(prize: number, paid: StreetRunMedal | null): string {
  const left = medalPay(prize, 'gold', paid);
  return left <= 0 ? 'gold won' : paid ? `${formatMoney(left)} more for gold` : formatMoney(left);
}

/** The medal paid for a course whose saved best is `bestMs` (0 before the first finish): the best time's medal. */
export function paidMedal(bestMs: number, medalOf: (seconds: number) => StreetRunMedal | null): StreetRunMedal | null {
  return bestMs > 0 ? medalOf(bestMs / 1000) : null;
}
