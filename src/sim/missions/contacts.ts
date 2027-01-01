// The people who hand out missions. Everything that tells contacts apart (the runner's offer markers and title
// cards, the HUD's cards and phone names, the map's blips) reads this table; a new contact is a row here, a
// missions file and one line in missions/index.ts.

import type { Poi } from '../../world/layout';
import type { StaticWorld } from '../../world/staticWorld';
import type { Progress } from '../progress';
import { weighmaster } from './cedarSpots';
import type { MissionDef } from './runner';

/** A row of CONTACTS (checked at registration, and by contactById). */
export type ContactId = string;

export interface ContactDef {
  id: ContactId;
  /** Name on the offer card, the title card and the next-step line. */
  name: string;
  /** Name on the subtitle of a call from this contact. */
  phoneName: string;
  /** CSS hex string: the HUD's route line and the map blip. */
  color: string;
  /** Class the HUD puts on the offer card (the stylesheet decides what it looks like). */
  cssClass: string;
  /** Id of the layout POI where this contact waits with the next mission (none for one who has a place of their own, `at`). */
  poiId: string;
  /** Where one without a POI waits. Only in a city that has the place. */
  at?(world: StaticWorld): GiverPlace | undefined;
  /** Letter on the map blip and in "on your radar". */
  mapLabel: string;
}

export const CONTACTS: ContactDef[] = [
  { id: 'lou', name: 'Mama Lou', phoneName: 'Mama Lou (phone)', color: '#ff4fa3', cssClass: 'lou', poiId: 'lou', mapLabel: 'L' },
  { id: 'dex', name: 'Dex Moreau', phoneName: 'Dex Moreau (phone)', color: '#38e1d2', cssClass: 'dex', poiId: 'dex', mapLabel: 'D' },
  { id: 'vera', name: 'Vera Salgado', phoneName: 'Vera Salgado (phone)', color: '#b8e62e', cssClass: 'vera', poiId: 'vera', mapLabel: 'V' },
  { id: 'whitlock', name: 'Ansel Whitlock', phoneName: 'Ansel Whitlock (phone)', color: '#9db4ff', cssClass: 'whitlock', poiId: '', mapLabel: 'W', at: weighmaster },
];

/** Others of a job's own who have a face and a voice (Character.contact), and the name on their lines. */
const COMPANY: Readonly<Record<string, string>> = { owner: 'The Owner', sergeant: 'The Sergeant', walt: 'Walt', kit: 'Kit', finch: 'Isolde Finch', courier: 'Courier', gate: 'Gatekeeper', pilot: 'Pilot' };

/** The name `c`'s lines go by when he says them in person, or null for someone without one. */
export function speaksAs(c: { readonly contact: string }): string | null {
  return findContact(c.contact)?.name ?? COMPANY[c.contact] ?? null;
}

/** What a contact says on the phone while the player is busy with a mission. */
export const BUSY_LINE = "You've got your hands full. Call me when you're done.";

/** What a contact says on the phone about work they have (or have not). */
export function offerLine(c: ContactDef, def: MissionDef | undefined): string {
  return def ? `I've got work for you: "${def.title}". Come see me, ${c.mapLabel} on your radar.` : "Nothing for you right now. I'll call you.";
}

export function findContact(id: ContactId): ContactDef | undefined {
  return CONTACTS.find((c) => c.id === id);
}

export function contactById(id: ContactId): ContactDef {
  const c = findContact(id);
  if (!c) throw new Error(`Unknown contact "${id}"`);
  return c;
}

/** Where a contact waits with a job. */
export type GiverPlace = Pick<Poi, 'x' | 'z' | 'heading'> & Partial<Pick<Poi, 'bay' | 'frame'>>;

/** Where a contact is to be found in this city, if they are in it at all. */
export function contactPlace(world: StaticWorld, id: ContactId): GiverPlace | undefined {
  const c = contactById(id);
  return c.at ? c.at(world) : world.layout.pois.find((p) => p.id === c.poiId);
}

/** Where the giver of `def` waits with it. */
export function giverPlace(world: StaticWorld, def: MissionDef): GiverPlace {
  return def.at?.(world) ?? contactPlace(world, def.giver)!;
}

/** A contact's CSS colour as the 0xRRGGBB number a marker takes. */
export function contactColorNumber(c: ContactDef): number {
  return parseInt(c.color.slice(1), 16);
}

export function registerContact(def: ContactDef): void {
  if (findContact(def.id)) throw new Error(`Contact "${def.id}" is already registered`);
  CONTACTS.push(def);
}

export function unregisterContact(id: ContactId): void {
  const i = CONTACTS.findIndex((c) => c.id === id);
  if (i >= 0) CONTACTS.splice(i, 1);
}

/**
 * Whether a contact is revealed to the player (phone, map legend, checklist). A contact is listed once nothing locks it: no story finale (a mission with an
 * outro title card, The Big Score's CHAPTER 1 COMPLETE) stands undone among what its first mission requires, directly or through
 * the missions before it. Lou and Dex are in a new game's phone; a chapter 2 contact comes in after The Big Score. A
 * contact with no missions at all is listed, unless their own place is in another city than this one.
 */
export function contactUnlocked(defs: readonly MissionDef[], progress: Pick<Progress, 'hasDone'>, id: string): boolean {
  const first = defs.find((d) => d.giver === id);
  if (!first) return !findContact(id)?.at;
  const seen = new Set<string>();
  const todo = [...first.requires];
  while (todo.length > 0) {
    const r = todo.pop()!;
    if (seen.has(r)) continue;
    seen.add(r);
    const d = defs.find((x) => x.id === r);
    if (!d) continue;
    if (d.outro && !progress.hasDone(d.id)) return false;
    todo.push(...d.requires);
  }
  return true;
}
