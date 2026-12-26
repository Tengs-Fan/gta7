// What the wave-1 activities remember for the player: highest levels, runs and cars delivered. Kept beside the v1
// Progress (one record per Progress, so per player slot) and saved in the save's `ext` under ACTIVITY_RECORDS_KEY.

import type { Progress } from '../progress';
import { registerStatRow, type CompletionView } from '../statRows';
import { registerSaveCodec } from '../saveExt';
import { registerSystem } from '../systems';

export interface ActivityRecords {
  ambulanceLevel: number;
  patientsSaved: number;
  fireLevel: number;
  firesOut: number;
  courierRuns: number;
  parcelsDelivered: number;
  exportCars: number;
  exportLists: number;
  /** The Gull Regatta's best lap in whole milliseconds, 0 before the first finish. */
  regattaBest: number;
  /** The Coyote Ridge Hill Climb's best run in whole milliseconds, 0 before the first finish. */
  hillClimbBest: number;
  /** The Gravel Gulch scramble's best two laps in whole milliseconds, 0 before the first finish. */
  scrambleBest: number;
  /** Optional time in ms, present only after the first Seawall Sprint finish. */
  seawallBest?: number;
  /** Best time to Kestrel Lodge, in milliseconds. */
  tramBest?: number;
  /** Best Highline descent to the Seawall, in milliseconds. */
  highlineBest?: number;
  /** First completed Opal Plunge and subsequent improvements, in milliseconds. */
  plungeBest?: number;
  /** Plates handed over on dinner runs, and full tills emptied on a gun seller's tip (placeJobs.ts). */
  dinnersServed: number;
  tipsTaken: number;
}

export const ACTIVITY_RECORDS_KEY = 'activityRecords';

export function emptyRecords(): ActivityRecords {
  return { ambulanceLevel: 0, patientsSaved: 0, fireLevel: 0, firesOut: 0, courierRuns: 0, parcelsDelivered: 0, exportCars: 0, exportLists: 0, regattaBest: 0, hillClimbBest: 0, scrambleBest: 0, dinnersServed: 0, tipsTaken: 0 };
}

const records = new WeakMap<Progress, ActivityRecords>();

export function activityRecords(p: Progress): ActivityRecords {
  let r = records.get(p);
  if (!r) {
    r = emptyRecords();
    records.set(p, r);
  }
  return r;
}

/** Whole numbers 0..1e9 per known field; anything else (a corrupt entry) is dropped, keeping the field at 0. */
export function parseRecords(raw: unknown): ActivityRecords | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out = emptyRecords();
  for (const k of [...Object.keys(out), 'seawallBest', 'tramBest', 'highlineBest', 'plungeBest'] as Array<keyof ActivityRecords>) {
    const v = o[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.floor(Math.max(0, Math.min(1e9, v)));
  }
  return out;
}

registerSaveCodec<ActivityRecords>({
  key: ACTIVITY_RECORDS_KEY,
  serialize: (sim) => {
    const r = activityRecords(sim.progress);
    return Object.values(r).some((v) => v > 0) ? { ...r } : undefined;
  },
  parse: parseRecords,
  apply: (sim, value) => {
    Object.assign(activityRecords(sim.progress), value);
  },
});

const rec = (v: CompletionView): ActivityRecords => activityRecords(v.player.progress);
registerStatRow({ id: 'ambulanceLevel', label: 'Highest paramedic level', value: (v) => String(rec(v).ambulanceLevel) });
registerStatRow({ id: 'patientsSaved', label: 'Patients saved', value: (v) => String(rec(v).patientsSaved) });
registerStatRow({ id: 'fireLevel', label: 'Highest firefighter level', value: (v) => String(rec(v).fireLevel) });
registerStatRow({ id: 'firesOut', label: 'Fires put out', value: (v) => String(rec(v).firesOut) });
registerStatRow({ id: 'courierRuns', label: 'Courier runs', value: (v) => String(rec(v).courierRuns) });
registerStatRow({ id: 'parcelsDelivered', label: 'Parcels delivered', value: (v) => String(rec(v).parcelsDelivered) });
registerStatRow({ id: 'dinnersServed', label: 'Dinners delivered', value: (v) => String(rec(v).dinnersServed) });
registerStatRow({ id: 'tipsTaken', label: 'Tips acted on', value: (v) => String(rec(v).tipsTaken) });
registerStatRow({ id: 'exportCars', label: 'Export cars delivered', value: (v) => String(rec(v).exportCars) });
registerStatRow({ id: 'exportLists', label: 'Export lists completed', value: (v) => String(rec(v).exportLists) });

// ---------------------------------------------------------------------------
// Perks: what a side job's level PERK_LEVEL earns for good, read off the highest level saved (an old save at that level
// has them as it loads, and nothing new is saved for them).

/** The side-job level that earns its perk. */
export const PERK_LEVEL = 5;
/** The paramedic perk's maximum health (a player's is 100 without it). */
export const PERK_MAX_HEALTH = 150;

export type Perk = 'health' | 'fireproof' | 'keepGuns';

/** Each perk's job, the level record it is read from, and how the STATS screen and its announcement name it. */
export const PERKS: Readonly<Record<Perk, { job: string; level(p: Progress): number; name: string; earned: string }>> = {
  health: { job: 'Paramedic', level: (p) => activityRecords(p).ambulanceLevel, name: `${PERK_MAX_HEALTH} health`, earned: `Your maximum health is ${PERK_MAX_HEALTH} from now on.` },
  fireproof: { job: 'Firefighter', level: (p) => activityRecords(p).fireLevel, name: 'Fireproof', earned: 'Fire no longer hurts you.' },
  keepGuns: { job: 'Vigilante', level: (p) => p.stats.vigilanteLevel, name: 'Keep guns when busted', earned: 'A bust no longer costs you your guns.' },
};

export function hasPerk(p: Progress, perk: Perk): boolean {
  return PERKS[perk].level(p) >= PERK_LEVEL;
}

/**
 * The announcement for a job level just completed: its perk's, when `level` is PERK_LEVEL and `before` (the highest
 * level saved until now) was under it; else null. The job shows it in place of the level's own banner.
 */
export function perkEarned(perk: Perk, before: number, level: number): { sub: string; text: string } | null {
  if (before >= PERK_LEVEL || level < PERK_LEVEL) return null;
  const d = PERKS[perk];
  return { sub: `PERK: ${d.name.toUpperCase()}`, text: `${d.job} level ${PERK_LEVEL}: ${d.earned}` };
}

registerStatRow({
  id: 'perks',
  label: 'Perks',
  value: (v) => (Object.keys(PERKS) as Perk[]).filter((k) => hasPerk(v.player.progress, k)).map((k) => PERKS[k].name).join(', ') || '-',
});

/**
 * The paramedic perk raises every player's maximum health who has it, and fills the extra health as it does (a new
 * character, a loaded save, the perk just earned); the respawn fills it like any other.
 */
registerSystem({
  id: 'perkHealth',
  slot: 'late',
  update(sim) {
    for (const slot of sim.players) {
      const c = slot.character;
      if (c.maxHealth >= PERK_MAX_HEALTH || !hasPerk(slot.progress, 'health')) continue;
      if (c.alive && !slot.down) c.health += PERK_MAX_HEALTH - c.maxHealth;
      c.maxHealth = PERK_MAX_HEALTH;
    }
  },
});
