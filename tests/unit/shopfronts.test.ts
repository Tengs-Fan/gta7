// The shop fronts' second pass: every kind of shop has a room behind its glass, no two neighbouring fronts are the same,
// the storefront atlas stays within its 2048 x 1360 cap, shops open and shut by their hours (bars and the diner late,
// shutters down on some shut fronts at night only), blade signs hang over the pavement on a share of the fronts, and
// lobbies carry their building's kind for the High tier's room.

import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CityView } from '../../src/render/city';
import {
  FRONT_REPEAT_DISTANCE, STEP_TOP, STOREFRONT_PROGRAM, boardTurn, frontRandom, frontSeed, frontWear, hasBlade, hasStep, lobbySeed, setStorefrontDetail, shopOpenAt, shutterDown, storefrontPlan, streetNumber,
} from '../../src/render/city/storefronts';
import {
  ATLAS_CELLS, ATLAS_SIZE, BANK_ROOM, CELLS, INTERIORS, LOBBY_GLASS, OPEN_SIGN, ROOM_LOOK, ROOM_PATTERN, SHOP_CELLS, SHOPS, bladeUv, storefrontAtlas, storefrontUv,
} from '../../src/render/textures';
import { CURB_H } from '../../src/world/constants';
import type { StaticWorld } from '../../src/world/staticWorld';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const name = (s: string) => SHOPS.findIndex((x) => x.name === s);

describe('the storefront atlas', () => {
  it('stays 2048 x 1360 on all three canvases, its 32 cells in four rows of eight, every cell in its own slot', () => {
    const a = storefrontAtlas();
    for (const t of [a.map, a.emissive, a.interior]) expect([(t.image as HTMLCanvasElement).width, (t.image as HTMLCanvasElement).height]).toEqual([2048, 1360]);
    expect(ATLAS_SIZE).toMatchObject({ w: 2048, h: 1360, cols: 8 });
    expect(ATLAS_CELLS).toBe(32);
    // Shops, the ten lobby, bank, loading-bay and house cells, two of blade faces and one of digits: every slot, none twice.
    const used = [...Array.from({ length: SHOP_CELLS }, (_, i) => i), ...Object.values(CELLS), CELLS.blades + 1];
    expect(new Set(used).size).toBe(used.length);
    expect(Math.max(...used)).toBeLessThan(ATLAS_CELLS);
    const rects = Array.from({ length: ATLAS_CELLS }, (_, c) => storefrontUv(c));
    for (const [i, r] of rects.entries()) {
      for (const [j, o] of rects.entries()) if (i !== j) expect(r[2] <= o[0] || o[2] <= r[0] || r[3] <= o[1] || o[3] <= r[1], `cells ${i}, ${j}`).toBe(true);
    }
  });

  it('gives every shop kind, the bank and every lobby a room behind its glass, and every shop a look the High tier draws', () => {
    storefrontAtlas();
    const withRoom = [...Array.from({ length: SHOP_CELLS }, (_, i) => i), CELLS.bank, CELLS.lobbyRevolving, CELLS.lobbyDoors, ...LOBBY_GLASS];
    for (const c of withRoom) {
      expect(INTERIORS[c], `cell ${c}`).toBeDefined();
      expect(INTERIORS[c]!.depth).toBeGreaterThanOrEqual(1.5);
    }
    // One look per shop, the bank's hall, four office lobbies, a hotel's, a hospital's and a police station's.
    expect(ROOM_LOOK.length).toBe(SHOP_CELLS + 8);
    expect(BANK_ROOM).toBe(SHOP_CELLS);
    const patterns = new Set(ROOM_LOOK.slice(0, SHOP_CELLS).map((r) => r.pattern));
    console.log(`[shopfronts] ${SHOP_CELLS} shop kinds over ${patterns.size} room patterns`);
    expect(patterns.size).toBeGreaterThanOrEqual(9);
    for (const r of ROOM_LOOK) expect(r.pattern).toBeLessThanOrEqual(ROOM_PATTERN.lobby);
    // The kinds the brief names are all there, each with its own look.
    for (const s of ['PAWN', 'PHARMACY', 'DELI', 'LAUNDROMAT', 'VINYL', 'TATTOO', 'CAFE', 'GUNS', 'BAR', 'DINER']) expect(name(s), s).toBeGreaterThanOrEqual(0);
  });

  it('hangs an OPEN sign in a share of the windows, and has a blade face for every kind that hangs a blade sign', () => {
    storefrontAtlas();
    expect(Object.keys(OPEN_SIGN).length).toBeGreaterThanOrEqual(6);
    for (const [i, s] of SHOPS.entries()) {
      const uv = bladeUv(i);
      expect(uv !== null, s.name).toBe(s.blade);
      if (uv) expect(uv[0] >= storefrontUv(CELLS.blades)[0] - 1e-9 || uv[0] >= storefrontUv(CELLS.blades + 1)[0] - 1e-9).toBe(true);
    }
  });
});

describe('opening hours', () => {
  const seeds = Array.from({ length: 1000 }, (_, k) => k);

  it('keeps the diner and the bail bondsman open round the clock, the bars open late and shut by day', () => {
    for (const k of seeds) {
      for (const h of [3.5, 10, 16, 23]) {
        expect(shopOpenAt(name('DINER'), k, h)).toBe(true);
        expect(shopOpenAt(name('BAIL BONDS'), k, h)).toBe(true);
      }
      expect(shopOpenAt(name('BAR'), k, 11)).toBe(false);
      expect(shopOpenAt(name('BAR'), k, 23)).toBe(true);
      expect(shopOpenAt(name('BAR'), k, 2.5)).toBe(true);
      expect(shopOpenAt(name('PHARMACY'), k, 12)).toBe(true);
      expect(shopOpenAt(name('PHARMACY'), k, 2.5)).toBe(false);
    }
  });

  it('pulls shutters down only on shut fronts and only at night, and on the pawn and gun shops more than the cafes', () => {
    const share = (s: string) => seeds.filter((k) => shutterDown(name(s), k, 1)).length / seeds.length;
    for (const k of seeds) {
      for (const s of SHOPS.keys()) {
        for (const h of [9, 12, 15, 19.5]) expect(shutterDown(s, k, h)).toBe(false);
        for (const h of [21, 1, 4]) if (shutterDown(s, k, h)) expect(shopOpenAt(s, k, h)).toBe(false);
      }
    }
    console.log(`[shopfronts] shutters down at 01:00: pawn ${share('PAWN')}, guns ${share('GUNS')}, cafe ${share('CAFE')}, diner ${share('DINER')}`);
    expect(share('PAWN')).toBeGreaterThan(0.8);
    expect(share('CAFE')).toBeLessThan(0.3);
    expect(share('DINER')).toBe(0);
  });

  it('draws the hours from the seeds the shader reads: a whole hour of spread in closing, half an hour in opening', () => {
    const closes = new Set(seeds.map((k) => [19, 20, 20.5, 21, 21.5, 22].filter((h) => shopOpenAt(name('VINYL'), k, h)).length));
    expect(closes.size).toBeGreaterThanOrEqual(4);
    // The hash is the shader's: values in [0, 1) spread evenly.
    const r = seeds.map((k) => frontRandom(k, 3));
    expect(Math.min(...r)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...r)).toBeLessThan(1);
    expect(r.filter((x) => x < 0.5).length).toBeGreaterThan(420);
    expect(r.filter((x) => x < 0.5).length).toBeLessThan(580);
  });
});

describe('the city\'s shop fronts', () => {
  let W: StaticWorld;
  let city: CityView;
  beforeAll(() => {
    W = world();
    city = new CityView(W);
  });

  it('lights 40-95% of the shops at 22:30, fewer after 02:00, and the late ones on until 03:30', () => {
    const plan = storefrontPlan(W.layout);
    const lit = (h: number) => plan.filter((f) => shopOpenAt(f.shop, f.seed, h)).length / plan.length;
    console.log(`[shopfronts] lit at 19:00 ${lit(19).toFixed(2)}, 22:30 ${lit(22.5).toFixed(2)}, 02:30 ${lit(2.5).toFixed(2)}, 03:30 ${lit(3.5).toFixed(2)}, 07:30 ${lit(7.5).toFixed(2)}`);
    expect(lit(22.5)).toBeGreaterThanOrEqual(0.4);
    expect(lit(22.5)).toBeLessThanOrEqual(0.95);
    expect(lit(2.5)).toBeLessThan(lit(22.5));
    expect(lit(3.5)).toBeGreaterThan(0);
    expect(lit(14)).toBeGreaterThan(0.8);
  });

  it('writes each front\'s plan seed on its quads, as the shader reads it back', () => {
    const plan = storefrontPlan(W.layout);
    const front = city.group.getObjectByName('storefronts') as THREE.Mesh;
    const seed = front.geometry.getAttribute('aSeed');
    const shopSeeds = new Set<number>();
    for (let i = 0; i < seed.count; i++) {
      const s = seed.getX(i);
      if (Math.floor(s) === 0) shopSeeds.add(Math.round((s - Math.floor(s)) * 1000) % 1000);
    }
    for (const f of plan) {
      expect(f.seed).toBe(frontSeed(f.building, f.side, f.index));
      expect(shopSeeds.has(f.seed)).toBe(true);
    }
  });

  it('never puts two identical fronts within 40 m, and varies fronts of a kind in colour, wear, number and signs', () => {
    const plan = storefrontPlan(W.layout);
    let same = 0;
    let alsoLook = 0;
    for (let i = 0; i < plan.length; i++) {
      for (let j = i + 1; j < plan.length; j++) {
        const a = plan[i]!;
        const b = plan[j]!;
        if (a.shop !== b.shop || Math.hypot(a.x - b.x, a.z - b.z) > FRONT_REPEAT_DISTANCE) continue;
        same++;
        expect(a.awning === b.awning && a.color === b.color, `${a.building}${a.side}${a.index} and ${b.building}${b.side}${b.index}`).toBe(false);
        if (boardTurn(a.seed) !== boardTurn(b.seed) || streetNumber(a.seed) !== streetNumber(b.seed)) alsoLook++;
      }
    }
    console.log(`[shopfronts] fronts ${plan.length}; same kind within 40 m ${same} pairs, ${alsoLook} of them also in fascia colour or number`);
    expect(alsoLook).toBe(same);
    for (const s of SHOPS.keys()) {
      const of = plan.filter((f) => f.shop === s);
      if (of.length < 8) continue;
      expect(new Set(of.map((f) => boardTurn(f.seed))).size, SHOPS[s]!.name).toBeGreaterThanOrEqual(3);
      expect(of.some((f) => frontWear(f.seed) > 0.5) && of.some((f) => frontWear(f.seed) === 0), SHOPS[s]!.name).toBe(true);
    }
  });

  it('hangs blade signs on a share of the fronts, standing out over the pavement with unit normals', () => {
    const plan = storefrontPlan(W.layout);
    const blades = plan.filter(hasBlade).length;
    console.log(`[shopfronts] blade signs ${blades} of ${plan.length} fronts`);
    expect(blades / plan.length).toBeGreaterThan(0.15);
    expect(blades / plan.length).toBeLessThan(0.5);
    const front = city.group.getObjectByName('storefronts') as THREE.Mesh;
    const uv = front.geometry.getAttribute('uv');
    const nr = front.geometry.getAttribute('normal');
    const cells = [storefrontUv(CELLS.blades), storefrontUv(CELLS.blades + 1)];
    let faces = 0;
    for (let i = 0; i < uv.count; i++) {
      const on = cells.some(([u0, v0, u1, v1]) => uv.getX(i) >= u0 && uv.getX(i) <= u1 && uv.getY(i) >= v0 && uv.getY(i) <= v1);
      if (!on) continue;
      faces++;
      const n = Math.hypot(nr.getX(i), nr.getY(i), nr.getZ(i));
      expect(Number.isFinite(n) && Math.abs(n - 1) < 1e-4).toBe(true);
      expect(Math.abs(nr.getY(i))).toBeLessThan(1e-4);
    }
    // Two faces of four vertices each.
    expect(faces).toBe(blades * 8);
  });

  it('lays the floor of a doorway behind a step at the step\'s height', () => {
    const front = city.group.getObjectByName('storefronts') as THREE.Mesh;
    const p = front.geometry.getAttribute('position');
    const nr = front.geometry.getAttribute('normal');
    // The floors' corners (quads facing up), hashed by the half metre.
    const floors = new Map<string, number>();
    for (let i = 0; i < p.count; i++) if (nr.getY(i) > 0.99) floors.set(`${Math.round(p.getX(i))},${Math.round(p.getZ(i))}`, p.getY(i));
    const heights = { step: new Set<number>(), flat: new Set<number>() };
    for (const f of storefrontPlan(W.layout)) {
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const y = floors.get(`${Math.round(f.x) + dx},${Math.round(f.z) + dz}`);
        if (y !== undefined) heights[hasStep(f) ? 'step' : 'flat'].add(Math.round((y - CURB_H) * 1000));
      }
    }
    expect([...heights.step]).toContain(STEP_TOP * 1000);
    expect([...heights.flat]).toContain(6);
  });

  it('marks the hospital, police and hotel lobbies for their rooms, and switches the High detail by uniform alone', () => {
    const kinds = new Set<number>();
    for (const b of W.layout.buildings) {
      if (b.ground !== 'lobby') continue;
      const s = lobbySeed(b);
      expect(Math.floor(s)).toBe(1);
      const k = Math.floor(Math.round((s - 1) * 1000) / 100);
      kinds.add(k);
      if (b.special === 'hospital') expect(k).toBe(2);
      if (b.special === 'police') expect(k).toBe(3);
    }
    expect(kinds.has(0)).toBe(true);
    const m = city.materials.storefront!;
    expect(m.customProgramCacheKey()).toBe(STOREFRONT_PROGRAM);
    setStorefrontDetail(m, false);
    expect(m.customProgramCacheKey()).toBe(STOREFRONT_PROGRAM);
    expect((m.userData.detail as { value: number }).value).toBe(0);
    setStorefrontDetail(m, true);
  });
});
