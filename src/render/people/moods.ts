// The faces of the story's people as they say their lines: how each of them looks at the player as a rule, the lines that
// change it, and the brows that go up with a question. Each number is a share (0..1) of Mien's shift in the face.

import type { Mien } from './body';

export type Mood = Pick<Mien, 'smile' | 'anger' | 'fear' | 'brow'>;

const mood = (smile: number, anger = 0, fear = 0, brow = 0): Mood => ({ smile, anger, fear, brow });

/** As they are: Mama Lou warm, Dex amused, Vera cool, the owner put out, the buyer nervous, the sergeant caught, Walt at his ease. */
const NATURE: Readonly<Record<string, Mood>> = {
  'Mama Lou': mood(0.5),
  'Dex Moreau': mood(0.35, 0.1),
  'Vera Salgado': mood(0.08, 0.28),
  'The Owner': mood(0, 0.4, 0, 0.2),
  Buyer: mood(0, 0, 0.45, 0.2),
  'The Sergeant': mood(0, 0, 0.75, 0.3),
  Walt: mood(0.3, 0, 0.1, 0.25),
};

const PLEASED = mood(0.8, 0, 0, 0.15);
const STERN = mood(0, 0.55);
const FURIOUS = mood(0, 0.95);
const GRAVE = mood(0, 0.2, 0.3);
const HURT = mood(0, 0.25, 0.6, 0.2);
const WRY = mood(0.45, 0.15, 0, 0.45);

/** Lines (by how they begin) said in another mood than their speaker's. */
export const LINES: ReadonlyArray<readonly [begins: string, mood: Mood]> = [
  ['Kai Navarro!', PLEASED],
  ['Look at you.', PLEASED],
  ['Not bad, baby.', PLEASED],
  ['Look at that paint.', PLEASED],
  ['Put that away, baby.', WRY],
  ['In front of my own garage?', FURIOUS],
  ['You call this a delivery?', STERN],
  ['The Tiburones owe me', STERN],
  ['Benny Two-Tone is driving', STERN],
  ['The Tiburones keep three vans', STERN],
  ['Benny will be very quiet', PLEASED],
  ['I can smell it', PLEASED],
  ['Twenty-five grand', PLEASED],
  ['This is a very expensive suit', FURIOUS],
  ['My crate is gone', HURT],
  ['So you are the one', WRY],
  ['The sergeant told', STERN],
  ['Take this and hold', STERN],
  ['Not one of them got through', PLEASED],
  ['Not a scratch.', PLEASED],
  ['With time to spare.', PLEASED],
  ['He looked at the dents', FURIOUS],
  ['At my own hotel?', FURIOUS],
  ['Kai. There is a man', WRY],
  ['Page forty-one.', GRAVE],
  ['Benny Two-Tone. And you', GRAVE],
  ['Benny Two-Tone. There is', GRAVE],
  ['Look at her!', FURIOUS],
  ['Her car, she says.', WRY],
  ['Stop. Stop helping.', FURIOUS],
  ['That panel was perfect!', HURT],
  ['That is my pension!', HURT],
  ['You hit a man', FURIOUS],
  ['Hey! That is my car!', FURIOUS],
  ['Oh, my knees.', HURT],
  ["'Happy sixtieth, Walt.'", PLEASED],
];

/** The mood of `speaker`, `u` (0..1) of the way through `text`, into `out`; false for someone the story does not know. */
export function moodOf(speaker: string, text: string, u: number, out: Mood): boolean {
  const own = NATURE[speaker];
  if (!own) return false;
  Object.assign(out, LINES.find(([begins]) => text.startsWith(begins))?.[1] ?? own);
  // The sentence he is at: the brows go up over a question, and come down hard or up with a shout by the mood he is in.
  const said = Math.floor(u * text.length);
  const end = /[.!?]/.exec(text.slice(said))?.[0];
  if (end === '?') out.brow = Math.max(out.brow, 0.8);
  else if (end === '!') {
    out.brow = Math.max(out.brow, 0.3);
    if (out.anger > out.smile) out.anger = Math.min(1, out.anger * 1.25);
    else out.smile = Math.min(1, out.smile * 1.2);
  }
  return true;
}

/** Which sentence of `text` is being said `u` (0..1) of the way through it. */
export const sentenceAt = (text: string, u: number): number => text.slice(0, Math.floor(u * text.length)).match(/[.!?]+(?=\s)/g)?.length ?? 0;

/** Someone's look while others talk: half of what he is. */
export function quietMood(speaker: string, out: Mood): boolean {
  const own = NATURE[speaker];
  if (!own) return false;
  for (const k of ['smile', 'anger', 'fear', 'brow'] as const) out[k] = own[k] * 0.55;
  return true;
}
