// The game's own city is laid out once and shared by every world on it (staticWorld.ts cityOf): each world must stand
// as the first one did, keep its locks to itself, and leave the layout as it found it.

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Sim } from '../../src/sim/sim';
import { StaticWorld } from '../../src/world/staticWorld';
import { step } from './helpers';

/** A hash over every value a layout holds, whichever way it hangs together. */
function print(root: unknown): string {
  const h = createHash('sha1');
  const seen = new Map<object, number>();
  const walk = (v: unknown): void => {
    if (typeof v !== 'object' || v === null) return void h.update(typeof v === 'function' ? 'f' : `${typeof v}:${String(v)};`);
    const at = seen.get(v);
    if (at !== undefined) return void h.update(`#${at};`);
    seen.set(v, seen.size);
    if (ArrayBuffer.isView(v)) return void h.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    if (v instanceof Map || v instanceof Set) return walk([...v]);
    for (const k of Object.keys(v)) {
      h.update(k);
      walk((v as Record<string, unknown>)[k]);
    }
  };
  walk(root);
  return h.digest('hex');
}

describe('one city for every world', () => {
  const a = new StaticWorld();
  const first = { layout: print(a.layout), colliders: print(a.grid.colliders), rooms: print(a.places.rooms), roads: print(a.roads) };
  const b = new StaticWorld();

  it('shares the layout, and a second world stands exactly as the first', () => {
    expect(b.layout).toBe(a.layout);
    expect(print(b.layout)).toBe(first.layout);
    expect(print(b.grid.colliders)).toBe(first.colliders);
    expect(print(b.places.rooms)).toBe(first.rooms);
    expect(print(b.roads)).toBe(first.roads);
  });

  it("keeps a shop's lock in its own world", () => {
    const [p, q] = [a.places.list[0]!, b.places.list[0]!];
    const before = q.lock?.broken;
    a.places.setShut(p, before === true);
    expect(p.lock?.broken).toBe(!before);
    expect(q.lock?.broken).toBe(before);
    a.places.setShut(p, before !== true);
  });

  it('leaves the layout alone in a minute of play with the police out', () => {
    const sim = new Sim({ ambient: true, police: true, weather: 'dynamic', streetCrime: true, seed: 5, world: b });
    sim.wanted.setLevel(4);
    step(sim, 60);
    expect(sim.time).toBeGreaterThan(50);
    expect(print(b.layout)).toBe(first.layout);
  });
});
