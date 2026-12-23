// The faces of the story's people by their lines (src/render/people/moods.ts).
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LINES, moodOf, quietMood, sentenceAt, type Mood } from '../../src/render/people/moods';
import { CONTACTS, speaksAs } from '../../src/sim/missions/contacts';

const NONE: Mood = { smile: 0, anger: 0, fear: 0, brow: 0 };
const at = (speaker: string, text: string, u = 0): Mood => {
  const m = { ...NONE };
  expect(moodOf(speaker, text, u, m), speaker).toBe(true);
  return m;
};

describe('the moods of the story', () => {
  it('has one for everyone who says something in person, and none for a voice on the phone', () => {
    for (const name of [...CONTACTS.map((c) => c.name), 'Buyer', speaksAs({ contact: 'owner' })!, speaksAs({ contact: 'sergeant' })!]) {
      expect(moodOf(name, 'So.', 0, { ...NONE }), name).toBe(true);
      expect(quietMood(name, { ...NONE }), name).toBe(true);
    }
    expect(moodOf('Mama Lou (phone)', 'So.', 0, { ...NONE })).toBe(false);
  });

  it('lists only lines that are said', () => {
    const dir = 'src/sim/missions/';
    const said = readdirSync(dir).map((f) => readFileSync(dir + f, 'utf8')).join('\n').replaceAll("\\'", "'");
    for (const [begins] of LINES) expect(said.includes(begins), begins).toBe(true);
  });

  it('knows the sentence he is at', () => {
    const text = 'Look at her! Look what he did... to her?! Half.';
    expect([0, 0.2, 0.3, 0.75, 1].map((u) => sentenceAt(text, u))).toEqual([0, 0, 1, 2, 3]);
  });

  it('is of the line: Lou smiles at who comes home and not at who hits her, a question lifts the brows as it is asked', () => {
    expect(at('Mama Lou', 'Kai Navarro! Six years inside.').smile).toBeGreaterThan(0.7);
    const hit = at('Mama Lou', 'In front of my own garage? I taught you better than that!', 0.8);
    expect(hit.smile).toBe(0);
    expect(hit.anger).toBeGreaterThan(0.9);
    const text = 'Look at you. Who are you? Go.';
    expect(at('Vera Salgado', text, 0.55).brow).toBeGreaterThan(at('Vera Salgado', text, 0.95).brow + 0.4);
  });
});
