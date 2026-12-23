// The mouth worked out from a voice clip (src/audio/lips.ts), on made-up vowels, and the face it moves.
import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../src/audio/audio';
import { mouthTrack, type Mouth } from '../../src/audio/lips';
import { Character, type Vehicle } from '../../src/sim/entities';

const RATE = 24000;
/** `parts`: [seconds, the voice's partials as [Hz, level], how much hiss]. */
function voice(parts: Array<[number, Array<[number, number]>, number]>): Float32Array {
  const out: number[] = [];
  let r = 1;
  for (const [sec, tones, hiss] of parts) {
    for (let i = 0; i < sec * RATE; i++) {
      r = (r * 16807) % 2147483647;
      // (White noise with its low end taken out is a hiss.)
      const noise = i % 2 ? hiss * (r / 1073741824 - 1) : -(out[out.length - 1] ?? 0) * (tones.length ? 0 : 1);
      out.push(tones.reduce((s, [hz, a]) => s + a * Math.sin((2 * Math.PI * hz * i) / RATE), 0) + noise);
    }
  }
  return Float32Array.from(out);
}

const AH: Array<[number, number]> = [[150, 0.2], [750, 0.3], [1150, 0.12], [2500, 0.03]];
const EE: Array<[number, number]> = [[150, 0.25], [300, 0.2], [2300, 0.16], [3000, 0.08]];
const OO: Array<[number, number]> = [[150, 0.25], [320, 0.3], [800, 0.06]];

describe('lips', () => {
  const m: Mouth = { open: 0, wide: 0 };
  const track = mouthTrack(voice([[0.3, [], 0], [0.3, AH, 0], [0.3, EE, 0], [0.3, OO, 0], [0.3, [], 0.2], [0.3, [], 0]]), RATE);
  const at = (t: number) => ({ ...track.at(t, m) });

  it('is shut in silence, open for a vowel, and most for an open one', () => {
    expect(at(0.1).open).toBe(0);
    expect(at(1.7).open).toBe(0);
    expect(at(0.45).open).toBeGreaterThan(0.6);
    expect(at(0.45).open).toBeGreaterThan(at(0.75).open * 1.3);
    expect(at(0.45).open).toBeGreaterThan(at(1.05).open * 1.3);
  });

  it('spreads for an ee, rounds for an oo, and hardly opens for a hiss', () => {
    expect(at(0.75).wide).toBeGreaterThan(0.3);
    expect(at(1.05).wide).toBeLessThan(-0.3);
    expect(at(1.35).open).toBeLessThan(0.2);
  });

  it('outlasts the clip shut', () => {
    expect(at(99).open).toBe(0);
  });
});

describe('whose mouth a line moves', () => {
  const LOOK = { skin: 0, shirt: 0, pants: 0, hair: 0, hat: 0, height: 1, build: 1 };
  const person = (id: number, role: 'player' | 'mission' = 'mission') => new Character(id, role, 0, 0, 0, LOOK);
  const me = person(1, 'player');
  const moves = (speaker: string, c: Character, rides: Vehicle | null = null): boolean =>
    AudioEngine.prototype.mouthOf.call(Object.assign(Object.create(AudioEngine.prototype), { ready: () => true, barks: { mouth: () => false }, dialogue: { mouth: () => speaker } }), c, rides, { open: 0, wide: 0 });

  it('is that of who says it to the player: a contact, a passenger, or someone met on foot while he talks', () => {
    const lou = person(2);
    lou.contact = 'lou';
    expect(moves('Mama Lou', lou)).toBe(true);
    expect(moves('Dex Moreau', lou)).toBe(false);
    const buyer = person(3);
    expect(moves('Buyer', buyer)).toBe(false);
    buyer.talk = { speaks: true, to: me, gives: null };
    expect(moves('Buyer', buyer)).toBe(true);
    buyer.talk = { speaks: true, to: lou, gives: null };
    expect(moves('Buyer', buyer)).toBe(false);
  });

  it('is that of the sergeant and of the car’s owner by their names, in a car or out of it', () => {
    for (const [contact, name] of [['sergeant', 'The Sergeant'], ['owner', 'The Owner']] as const) {
      const c = person(4);
      c.contact = contact;
      expect(moves(name, c)).toBe(true);
      expect(moves('Vera Salgado', c)).toBe(false);
      c.vehicle = {} as Vehicle;
      expect(moves(name, c, c.vehicle)).toBe(true);
    }
  });
});
