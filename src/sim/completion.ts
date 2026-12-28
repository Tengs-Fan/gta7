// The completion checklist (map screen, STATS) and the game completion share, built from registries: the story
// missions of each contact (contact and mission registries), each activity that says what completes it
// (ActivityDef.completion), and the entries here. A system adds its own with registerCompletion (properties, turf...).
// The shares: story 40%, hidden packages 15%, stunt jumps 10%, rampages 10%, the taxi, vigilante and Street Run rows 5%,
// the other activities' rows (the side jobs' level 5 perks, the medals, the courier run, the export list) 10% and the
// properties 10%. Entries without a weight (the farms, the cemetery) are on the checklist only. The STATS screen's rows
// beyond its core ones come from statRows.ts.

import { activityKinds, getActivity } from './activities';
import { CONTACTS, contactUnlocked } from './missions/contacts';
import { PACKAGE_COUNT } from './pickups';
import type { PlayerView, ViewState } from './viewState';

/** The checklist's groups, in the order it shows them. Entries may add others (they come after these). */
export const COMPLETION_GROUPS = ['story', 'collectibles', 'activities', 'properties'] as const;
export type CompletionGroup = (typeof COMPLETION_GROUPS)[number] | (string & {});

export const COMPLETION_GROUP_NAMES: Record<string, string> = { story: 'Story', collectibles: 'Collectibles', activities: 'Activities', properties: 'Properties' };

export interface CompletionRow {
  id: string;
  group: CompletionGroup;
  label: string;
  done: number;
  total: number;
  /** Counts towards the completion percentage but is not listed (a locked contact's story must not give them away). */
  hidden?: boolean;
}

export interface CompletionEntry {
  id: string;
  group: CompletionGroup;
  /**
   * Its share of the game completion percentage (all its rows together, done over total). Absent: it does not count
   * towards it. The built-in shares add up to 1.
   */
  weight?: number;
  /**
   * Each row counts equally towards the weight, whatever its total: a job's five levels are worth no more than one
   * medal. Absent: the rows' done over their totals together (the story's missions, each worth the same).
   */
  equalRows?: boolean;
  rows(view: ViewState, me: PlayerView): CompletionRow[];
}

import { registerStatRow } from './statRows';

export { registerStatRow, statRows, type CompletionView, type StatRow } from './statRows';

/** Rampages in Saint-Azur (the rampage pickups). */
export const RAMPAGE_COUNT = 3;

const entries: CompletionEntry[] = [];

export function registerCompletion(e: CompletionEntry): void {
  if (entries.some((x) => x.id === e.id)) throw new Error(`Completion entry "${e.id}" is already registered`);
  entries.push(e);
}

export function unregisterCompletion(id: string): boolean {
  const i = entries.findIndex((x) => x.id === id);
  if (i < 0) return false;
  entries.splice(i, 1);
  return true;
}

export function completionEntries(): readonly CompletionEntry[] {
  return entries;
}

/** Every checklist row, grouped in COMPLETION_GROUPS order (registration order within a group). */
export function completionRows(view: ViewState, me: PlayerView): CompletionRow[] {
  const rows: CompletionRow[] = [];
  for (const e of entries) rows.push(...e.rows(view, me).filter((r) => !r.hidden));
  const order = (g: string) => {
    const i = (COMPLETION_GROUPS as readonly string[]).indexOf(g);
    return i < 0 ? COMPLETION_GROUPS.length : i;
  };
  return rows.map((r, i) => ({ r, i })).sort((a, b) => order(a.r.group) - order(b.r.group) || a.i - b.i).map((x) => x.r);
}

/** The checklist's rows beyond the story not done yet: what is left to find and do once no contact has work. */
export function remainingRows(view: ViewState, me: PlayerView): CompletionRow[] {
  return completionRows(view, me).filter((r) => r.group !== 'story' && r.done < r.total);
}

/** How many of what is left STATS' row names; the checklist below it lists them all. */
export const REMAINING_SHOWN = 5;

/** STATS' list of what is left (the hint at the story's end points there), with how far along each is. */
export function remainingText(view: ViewState, me: PlayerView): string {
  const rows = remainingRows(view, me);
  if (rows.length === 0) return 'Nothing: all done';
  const more = rows.length - REMAINING_SHOWN;
  return rows.slice(0, REMAINING_SHOWN).map((r) => `${r.label} ${r.done}/${r.total}`).join(' · ') + (more > 0 ? ` + ${more} more` : '');
}

registerStatRow({ id: 'stillToDo', label: 'Still to do', value: ({ sim, player }) => remainingText(sim, player) });

/**
 * Game completion (whole percent): each weighted entry's done over total, times its weight, out of the weights of the
 * entries this player has rows in (all of them in single player; the properties are slot 0's alone in multiplayer).
 */
export function completionPercent(view: ViewState, me: PlayerView): number {
  let sum = 0;
  let weights = 0;
  for (const e of entries) {
    if (!e.weight) continue;
    const rows = e.rows(view, me);
    if (e.equalRows) {
      const counted = rows.filter((r) => r.total > 0);
      if (counted.length === 0) continue;
      sum += (counted.reduce((a, r) => a + Math.min(1, r.done / r.total), 0) / counted.length) * e.weight;
      weights += e.weight;
      continue;
    }
    const total = rows.reduce((a, r) => a + r.total, 0);
    if (total === 0) continue;
    sum += (rows.reduce((a, r) => a + r.done, 0) / total) * e.weight;
    weights += e.weight;
  }
  return weights > 0 ? Math.round((sum / weights) * 100) : 0;
}

registerCompletion({
  id: 'story',
  group: 'story',
  weight: 0.4,
  rows: (view, me) =>
    CONTACTS.flatMap((c) => {
      const defs = view.missions.defs.filter((d) => d.giver === c.id);
      if (defs.length === 0) return [];
      const hidden = !contactUnlocked(view.missions.defs, me.progress, c.id);
      return [{ id: `story:${c.id}`, group: 'story', label: c.name, done: defs.filter((d) => me.progress.hasDone(d.id)).length, total: defs.length, ...(hidden ? { hidden } : {}) }];
    }),
});

registerCompletion({
  id: 'packages',
  group: 'collectibles',
  weight: 0.15,
  rows: (_view, me) => [{ id: 'packages', group: 'collectibles', label: 'Hidden packages', done: me.progress.packages.length, total: PACKAGE_COUNT }],
});

registerCompletion({
  id: 'stunts',
  group: 'collectibles',
  weight: 0.1,
  rows: (view, me) => {
    // Any six jumps still earn the whole 10% on a save from before Glass Inlet.
    const available = view.world.layout.ramps.filter((r) => r.stunt).length;
    const total = Math.min(6, available);
    const label = total < available ? `Stunt jumps (any ${total})` : 'Unique stunt jumps';
    return [{ id: 'stunts', group: 'collectibles', label, done: Math.min(me.progress.stunts.length, total), total }];
  },
});

registerCompletion({
  id: 'rampages',
  group: 'collectibles',
  weight: 0.1,
  rows: (_view, me) => [{ id: 'rampages', group: 'collectibles', label: 'Rampages', done: me.progress.rampages.length, total: RAMPAGE_COUNT }],
});

/** A taxi career counts as done at this many fares (the milestones' pace), a vigilante's at the level of its perk. */
export const TAXI_FARES_GOAL = 10;
export const VIGILANTE_GOAL = 5;

registerCompletion({
  id: 'jobs',
  group: 'activities',
  weight: 0.05,
  equalRows: true,
  rows: (view, me) => {
    const s = me.progress.stats;
    const courses = view.activities.streetRunCourses().filter(c => !c.bonus);
    return [
      { id: 'taxi', group: 'activities', label: `Taxi fares (to ${TAXI_FARES_GOAL})`, done: Math.min(s.taxiFares, TAXI_FARES_GOAL), total: TAXI_FARES_GOAL },
      { id: 'vigilante', group: 'activities', label: `Vigilante level ${VIGILANTE_GOAL} (keep guns)`, done: Math.min(s.vigilanteLevel, VIGILANTE_GOAL), total: VIGILANTE_GOAL },
      { id: 'streetRuns', group: 'activities', label: 'Street Run medals', done: courses.filter((c) => me.progress.streetRuns[c.id]).length, total: courses.length },
    ];
  },
});

registerCompletion({
  id: 'activities',
  group: 'activities',
  weight: 0.1,
  equalRows: true,
  rows: (view, me) =>
    activityKinds().flatMap((kind) => {
      const r = getActivity(kind)?.completion?.(view, me);
      return r ? [{ id: `activity:${kind}`, group: 'activities', ...r }] : [];
    }),
});
