// What a pane of a shop says of what lies behind it (city/shopWindows.ts), and that the atlas holds it all.

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { SHOP_ATLAS, SHOP_WINDOWS, WINDOW_VERTEX_PARS, packPane, unpackPane, windowKind } from '../../src/render/city/shopWindows';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});
const { SHOPS } = await import('../../src/render/textures/storefront');
const THREE = await import('three');
const { assets } = await import('../../src/render/assets');
const { shopGlassMaterial } = await import('../../src/render/city/shopKit');

describe('shop windows', () => {
  it('dress every kind of shop by its own name', () => {
    for (const s of SHOPS) expect(Object.keys(SHOP_WINDOWS), s.name).toContain(s.name);
    expect(new Set(SHOPS.map((s) => windowKind(s.name))).size).toBe(SHOPS.length);
  });

  it('are packed in a colour that a float holds exactly', () => {
    for (const len of [4.1, 7.25, 18, 44.9])
      for (const run of [null, { a0: 0.16, a1: 5.9, bays: 5 }, { a0: 12.3, a1: 17.8, bays: 4 }, { a0: 0.05, a1: 6.95, bays: 3 }])
        for (const seed of [1, 987654321]) {
          const c = packPane(len, 22, true, 1, seed, run);
          expect([...new Float32Array(c)]).toEqual(c);
          const got = unpackPane(c);
          expect(got).toMatchObject({ kind: 22, flip: true, shut: 1, bays: run?.bays ?? 0 });
          expect(Math.abs(got.len - len)).toBeLessThan(0.01);
          // A paper keeps clear of the bars by more than this.
          if (run) for (let i = 0; i <= run.bays; i++) expect(Math.abs(got.a0 + got.bay * i - (run.a0 + ((run.a1 - run.a0) * i) / run.bays))).toBeLessThan(0.064);
        }
  });

  it('give two shops of a kind next to each other another number', () => {
    const seeds = Array.from({ length: 60 }, (_, i) => unpackPane(packPane(7, 0, false, 0, 1000 + i, null)).seed);
    expect(new Set(seeds).size).toBeGreaterThan(40);
  });

  it('show no picture of a room where the room itself stands behind the glass', () => {
    const got = vi.spyOn(assets, 'texture').mockReturnValue(new THREE.Texture());
    const compile = (mirror?: object): string => {
      const mat = shopGlassMaterial({ parallax: { value: 1 }, skyline: { value: 1 }, blotch: { value: 3 } }, {} as never, mirror as never);
      const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
      mat.onBeforeCompile(shader as never, null as never);
      return shader.fragmentShader;
    };
    expect(compile()).toMatch(/stock = windowThings\(/);
    expect(compile({})).not.toMatch(/stock = windowThings\(/);
    got.mockRestore();
  });

  it('find their pictures on the atlas', () => {
    const { w, h, room, wall, thing } = SHOP_ATLAS;
    expect((room.n / 2) * room.h).toBe(wall.y);
    expect(wall.y + (wall.n / (w / wall.w)) * wall.h).toBe(thing.y);
    expect(thing.y + (thing.n / (w / thing.w)) * thing.h).toBe(h);
    const { entries } = JSON.parse(readFileSync('src/assets/manifest.json', 'utf8')) as { entries: Array<{ id: string; bounds: unknown }> };
    expect(entries.find((e) => e.id === 'tex.shop_atlas.albedo')!.bounds).toEqual({ width: w, height: h });
    // Only the bank, the lobbies and the flat go without walls or papers of their own.
    for (const [k, d] of Object.entries(SHOP_WINDOWS)) expect(d.walls === null, k).toBe(['home', 'bank', 'lobby', 'hallway'].includes(k));
    expect(WINDOW_VERTEX_PARS).not.toMatch(/undefined|NaN/);
  });
});

describe('shop sign cabinets', () => {
  it('faces both approaches with upright lettering and the same hours as the fascia', async () => {
    const { ShopKit } = await import('../../src/render/city/shopKit');
    const shop = SHOPS.findIndex(s => s.name === 'LAUNDROMAT');
    const kit = new ShopKit();
    for (let seed = 0; seed < 24; seed++) {
      kit.shop({ ax: 0, az: 0, bx: 6, bz: 0, y0: 0, y1: 4.5, gap: 1, seed },
        { shop, awning: 'striped', color: 0, building: 42, index: seed, side: 'S', seed });
    }
    const geometry = kit.signs.build();
    const pos = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    const hours = geometry.getAttribute('aSeed');
    const sides = new Set<number>();
    let fascia = -1;
    for (let i = 0; i < pos.count; i += 4) {
      if (normal.getZ(i) > 0.99) {
        fascia = hours.getX(i);
        continue;
      }
      sides.add(normal.getX(i));
      expect(hours.getX(i)).toBe(fascia);
      expect(pos.getY(i)).toBeGreaterThan(2.8);
      expect(pos.getY(i + 2)).toBeGreaterThan(pos.getY(i));
      expect(uv.getY(i + 2)).toBeGreaterThan(uv.getY(i));
      expect(uv.getX(i + 1)).toBeGreaterThan(uv.getX(i));
      expect(uv.getY(i + 2)).toBeLessThan(0.15);
    }
    expect(sides).toEqual(new Set([-1, 1]));
  });
});
