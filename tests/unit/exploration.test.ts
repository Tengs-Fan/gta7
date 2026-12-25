import { afterEach, describe, expect, it, vi } from 'vitest';
import { Exploration } from '../../src/ui/exploration';
import { makeSim } from './helpers';

afterEach(() => vi.unstubAllGlobals());

describe('full map exploration', () => {
  it('keeps separate revealed areas across sessions, including both sides of the county', () => {
    const { world } = makeSim({ ambient: false });
    const values = new Map<string, string>();
    const setItem = vi.fn((k: string, v: string) => values.set(k, v));
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => values.get(k), setItem } });
    const trip = new Exploration(world, 'trail');
    const city = { x: 28, z: 49 };
    const valley = { x: -1970, z: 117 };
    trip.visit(city);
    trip.visit(city);
    expect(setItem).toHaveBeenCalledOnce();
    trip.visit(valley);
    const next = new Exploration(world, 'trail');
    expect(next.size).toBe(2);
    expect(next.known(city)).toBe(true);
    expect(next.known(valley)).toBe(true);
    expect(next.known({ x: -1100, z: 0 })).toBe(false);
    expect(new Exploration(world).known(city)).toBe(false);
  });

  it('keeps tracking gameplay while browser storage is unavailable', () => {
    const { world } = makeSim({ ambient: false });
    vi.stubGlobal('window', { get localStorage() { throw new Error('blocked'); } });
    const trip = new Exploration(world, 'trail');
    trip.visit({ x: 0, z: 0 });
    expect(trip.known({ x: 145, z: 10 })).toBe(true);
    expect(trip.known({ x: 260, z: 10 })).toBe(false);
  });
});
