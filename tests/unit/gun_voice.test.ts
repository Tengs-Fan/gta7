// How guns sound (src/audio/gunVoice.ts) and what a shot rings in (src/audio/surroundings.ts).

import { describe, expect, it } from 'vitest';
import { burstRing, GUN_VOICES, gunVoice, shotAt } from '../../src/audio/gunVoice';
import { echoImpulse, decayTime, gunEcho } from '../../src/audio/echo';
import { measureSpace } from '../../src/audio/surroundings';
import { isGun, WEAPONS, type WeaponId } from '../../src/sim/specs';
import { toWorld } from '../../src/world/frame';
import { StaticWorld } from '../../src/world/staticWorld';

const world = new StaticWorld();

describe('each gun is its own', () => {
  const guns = (Object.keys(WEAPONS) as WeaponId[]).filter(isGun);

  it('every gun has a voice, and no two share their blast, their thump or how they ring', () => {
    for (const w of guns) expect(GUN_VOICES[w], w).toBeDefined();
    for (const a of guns) for (const b of guns) {
      if (a >= b) continue;
      const [va, vb] = [gunVoice(a), gunVoice(b)];
      // A fifth apart at the least in how long it lasts, how deep it goes or how bright it is.
      const apart = (x: number, y: number) => Math.max(x, y) / Math.min(x, y);
      const most = Math.max(apart(va.blast[0]!.dur, vb.blast[0]!.dur), apart(va.blast[0]!.freq, vb.blast[0]!.freq), apart(va.thump[0]!.from, vb.thump[0]!.from));
      expect(most, `${a} and ${b}`).toBeGreaterThan(1.3);
    }
  });

  it('comes later, duller and without its edge from further off', () => {
    const near = shotAt(5);
    const far = shotAt(200);
    expect(near).toEqual({ delay: 0, air: 20000, edge: 1, weight: 1 });
    expect(far.delay).toBeCloseTo(200 / 343, 2);
    expect(far.air).toBeLessThan(3000);
    expect(far.edge).toBeLessThan(0.15);
    expect(far.weight).toBeGreaterThan(1.3);
  });

  it('holds the echo down through a burst and lets it ring after a single shot', () => {
    expect(burstRing(0.07)).toBeLessThan(0.5);
    expect(burstRing(0.5)).toBe(1);
    expect(burstRing(Infinity)).toBe(1);
  });
});

describe('what stands round a shot decides how it rings', () => {
  it('a shop, the bank, a garage, a street downtown, the beach and the hills each have their own', () => {
    const shop = world.places.list[0]!;
    expect(measureSpace(world, shop.inside.x, shop.floor + 1.4, shop.inside.z)).toBe('room');
    const bank = world.places.bank!;
    expect(measureSpace(world, bank.inside.x, bank.floor + 1.4, bank.inside.z)).toBe('hall');
    const g = world.layout.garages[0]!;
    const mid = toWorld(g.frame, (g.rect.minX + g.rect.maxX) / 2, (g.rect.minZ + g.rect.maxZ) / 2);
    expect(measureSpace(world, mid.x, world.groundHeight(mid.x, mid.z) + 1.4, mid.z)).toBe('garage');
    const tally = new Map<string, Map<string, number>>();
    for (const lane of world.roads.lanes) {
      const x = lane.sx + lane.dx * lane.length * 0.5;
      const z = lane.sz + lane.dz * lane.length * 0.5;
      const at = world.districtAt(x, z);
      const seen = tally.get(at) ?? new Map<string, number>();
      tally.set(at, seen);
      const space = measureSpace(world, x, world.groundHeight(x, z) + 1.4, z);
      seen.set(space, (seen.get(space) ?? 0) + 1);
    }
    for (const [at, seen] of tally) console.log(`[space] ${at}: ${[...seen].map(([k, n]) => `${k} ${n}`).join(', ')}`);
    const share = (at: string, ...spaces: string[]) => {
      const seen = tally.get(at)!;
      const all = [...seen.values()].reduce((a, b) => a + b, 0);
      return spaces.reduce((a, k) => a + (seen.get(k) ?? 0), 0) / all;
    };
    expect(share('downtown', 'canyon', 'city')).toBeGreaterThan(0.6);
    expect(share('country', 'open', 'valley', 'suburb')).toBeGreaterThan(0.6);
  });

  it('a room rings short, a garage booms longer, and hills answer late', () => {
    const fall = (k: string) => decayTime(echoImpulse(gunEcho(k), 8000, 3)[0], 8000);
    expect(fall('room')).toBeLessThan(fall('garage'));
    expect(fall('garage')).toBeLessThan(fall('canyon'));
    expect(gunEcho('valley').preDelay).toBeGreaterThan(0.2);
    expect(gunEcho('room').level).toBeGreaterThan(gunEcho('street').level);
  });
});
