// Who looks like whom on the pavement: nobody beside his double, and doubles in other clothes.
import { describe, expect, it } from 'vitest';
import type { Character } from '../../src/sim/entities';
import { castFrom, doubleOf, SAME_WITHIN, type Cast } from '../../src/render/people/casting';
import { dye, DYES } from '../../src/render/people/cloth';
import { Rng } from '../../src/core/rng';

const at = (x: number, z: number, state = 'normal') => ({ pos: { x, z }, state, removed: false });
type Man = ReturnType<typeof at>;
const as = (person: string): Cast<string> => ({ person, seen: 0, dye: new Float32Array(DYES * 4) });

describe('casting', () => {
  it('takes the first body nobody near has, and else the one whose double is farthest away', () => {
    const cast = new Map<Man, Cast<string>>([[at(3, 0), as('a')], [at(40, 0), as('b')], [at(12, 0), as('c')]]);
    const c = at(0, 0);
    expect(castFrom(['a', 'b', 'c', 'd'], 0, cast, c)).toBe('d');
    expect(castFrom(['a', 'b', 'c'], 0, cast, c)).toBe('b');
    expect(castFrom(['a', 'b', 'c'], 2, cast, c)).toBe('b');
    expect(castFrom([], 0, cast, c)).toBeNull();
    // Somebody in a car is seen less, one who is gone not at all.
    cast.set(at(20, 0, 'inVehicle'), as('d'));
    expect(castFrom(['a', 'b', 'c', 'd'], 0, cast, c)).toBe('d');
    cast.set({ ...at(1, 0), removed: true }, as('b'));
    expect(doubleOf(cast, c, 'b').far).toBe(40);
    expect(doubleOf(cast, c, 'e')).toEqual({ by: null, far: SAME_WITHIN });
  });

  it('keeps doubles apart in a crowd twice as many as there are bodies', () => {
    const rng = new Rng(4);
    const bodies = Array.from({ length: 19 }, (_, i) => `m${i}`);
    const cast = new Map<Man, Cast<string>>();
    // Forty men over a street's crossing and what leads to it.
    for (let i = 0; i < 40; i++) {
      const along = rng.range(-90, 90);
      const c = rng.chance(0.5) ? at(along, rng.range(-8, 8)) : at(rng.range(-8, 8), along);
      cast.set(c, as(castFrom(bodies, Math.floor(rng.next() * 19), cast, c)!));
    }
    const near = [...cast].filter(([c, s]) => doubleOf(cast, c, s.person).far < 20).length;
    expect(near).toBeLessThanOrEqual(4);
  });

  it('keeps the repairer in his work shirt at the supper table and through a fresh visit', () => {
    const shirt = (id: number, elmJob: string) => {
      const p = { id, role: 'civilian', brain: { elmJob }, appearance: { shirt: 0x1d6c80, pants: 0x333344 } } as Character;
      const out = new Float32Array(DYES * 4);
      dye(p, false, 'male_adult_14', out);
      return out.slice(0, 4);
    };
    const blue = shirt(304, 'tech');
    expect(blue[2]).toBeGreaterThan(blue[0]!);
    expect(blue[3]).toBe(1);
    expect(shirt(304, 'diner')).toEqual(blue);
    expect(shirt(450, 'diner')).toEqual(blue);
  });

  it('gives neighbours of one face another shade of skin and hair, and a named man his own', () => {
    const of = (o: object) => {
      const out = new Float32Array(DYES * 4);
      dye({ role: 'civilian', appearance: {}, contact: '', ...o } as unknown as Character, false, 'male_adult_08', out);
      return out;
    };
    const tones = Array.from({ length: 200 }, (_, i) => of({ id: i + 1 })[8]!);
    expect(Math.min(...tones)).toBeLessThan(0.7);
    expect(Math.max(...tones)).toBeLessThanOrEqual(1.4);
    // (Darker skin keeps its red longest.)
    for (let i = 0; i < 200; i++) {
      const d = of({ id: i + 1 });
      if (d[8]! < 1) expect(d[10]!).toBeLessThan(d[8]!);
    }
    expect(new Set(tones.map((t) => t.toFixed(2))).size).toBeGreaterThan(20);
    const lou = of({ id: 3, contact: 'walt' });
    expect([lou[8], lou[15]]).toEqual([1, 0]);
  });

  it('dresses doubles in clothes told from each other, and a street mostly in dark, grey and beige', () => {
    const person = (id: number) => ({ id, role: 'civilian', appearance: {}, contact: '' }) as unknown as Character;
    const light = (d: Float32Array, i: number) => Math.cbrt(0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!);
    let strong = 0;
    for (let id = 1; id <= 300; id++) {
      const [a, b] = [new Float32Array(DYES * 4), new Float32Array(DYES * 4)];
      dye(person(id), false, 'male_adult_13', a);
      dye(person(id + 1000), false, 'male_adult_13', b, a);
      for (const i of [0, 1]) {
        expect(b[i * 4 + 3]).toBe(1);
        if (a[i * 4 + 3]) expect(Math.abs(light(a, i) - light(b, i)), `${id} ${i}`).toBeGreaterThan(0.1);
      }
      if (Math.max(b[0]!, b[1]!, b[2]!) > 2.6 * Math.min(b[0]!, b[1]!, b[2]!)) strong++;
    }
    expect(strong).toBeGreaterThan(3);
    expect(strong).toBeLessThan(45);
  });
});
