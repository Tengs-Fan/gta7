import { describe, expect, it } from 'vitest';
import { generateCity, type Side } from '../../src/world/layout';
import { GeoBuilder } from '../../src/render/geo';
import { blockLooks, blockPlan, drawBlockTier, drawBlockTop, drawRoofLife, itemsOver, roofSign, type BlockDraw } from '../../src/render/city/blocks';
import { rooftopItems } from '../../src/render/city/rooftops';
import { landmarkTowers } from '../../src/render/city/landmarks';
import { towerLooks } from '../../src/render/city/towers';
import { FACADE_CELL, FACADE_COLS, FACADE_ROWS } from '../../src/render/textures';

const L = generateCity();
const marks = new Set(landmarkTowers(L).map((l) => l.id));
const towers = towerLooks(L, marks);
const looks = blockLooks(L, new Set([...marks, ...L.buildings.filter((b) => b.roof === 'helipad').map((b) => b.id)]), towers);
const blocks = L.buildings.filter((b) => looks.has(b.id));
type B = (typeof blocks)[number];
const mid = (b: B) => [(b.rect.minX + b.rect.maxX) / 2, (b.rect.minZ + b.rect.maxZ) / 2] as const;
const sound = (g: GeoBuilder, what: string): number => {
  const geo = g.build();
  for (const v of [geo.getAttribute('position').array, geo.getAttribute('normal').array]) for (const x of v) if (!Number.isFinite(x)) throw new Error(`${what}: ${x}`);
  return geo.index!.count / 3;
};
const kit = (b: B) => {
  const cell = FACADE_CELL[b.style];
  const g = { facade: new GeoBuilder(true, true), trim: new GeoBuilder(true, true), roofs: new GeoBuilder(true), iron: new GeoBuilder(true, true), fine: new GeoBuilder(true) };
  const baseY = 0.15 + (b.groundSides.length ? b.groundH : 0);
  const d: BlockDraw = { ...g, cell, wall: [1, 1, 1], stone: [1, 1, 1], metal: [1, 1, 1], cap: [1, 1, 1], accent: [1, 1, 1], piers: { every: 0, offset: 0 }, roof: [1, 1, 1], night: 0.2, uv: { kind: 'facade', w: cell.w * FACADE_COLS, h: cell.h * FACADE_ROWS, offU: 0, offV: 0, baseY } };
  return { d, g };
};

describe('the mid-rise blocks', () => {
  it('gives a face and a roofline to nearly every one, and no two side by side the same', () => {
    expect(blocks.length).toBeGreaterThan(180);
    let [pairs, same] = [0, 0];
    for (const a of blocks) for (const b of blocks) {
      if (a.id >= b.id || Math.hypot(mid(a)[0] - mid(b)[0], mid(a)[1] - mid(b)[1]) > 30) continue;
      const [p, q] = [looks.get(a.id)!, looks.get(b.id)!];
      pairs++;
      if (p.paint === q.paint && p.face === q.face) same++;
      expect([p.paint.join(), p.face, p.top, p.corner].join(), `${a.id} ${b.id}`).not.toBe([q.paint.join(), q.face, q.top, q.corner].join());
    }
    expect(pairs).toBeGreaterThan(100);
    expect(same).toBeLessThan(pairs * 0.04);
  });

  it('keeps every plan inside its box, its walls in order round it', () => {
    const r = { minX: -10, minZ: 4, maxX: 14, maxZ: 26 };
    const all = new Set<Side>(['N', 'E', 'S', 'W']);
    for (const corner of ['square', 'round', 'cut', 'step'] as const) for (const at of all) {
      const walls = blockPlan(r, corner, 3, all, all, { at, wide: 4, deep: 3 });
      walls.forEach((w, i) => {
        const next = walls[(i + 1) % walls.length]!.run[0]!;
        const end = w.run[w.run.length - 1]!;
        expect(Math.hypot(next[0] - end[0], next[1] - end[1]), `${corner} ${at} ${i}`).toBeLessThan(1e-9);
        for (const [x, z] of w.run) expect(x >= r.minX - 1e-9 && x <= r.maxX + 1e-9 && z >= r.minZ - 1e-9 && z <= r.maxZ + 1e-9).toBe(true);
      });
    }
  });

  it('draws each in a few thousand triangles, its windows inside the box the sim collides with', () => {
    let [all, most] = [0, 0];
    for (const b of blocks) {
      const look = looks.get(b.id)!;
      const { d, g } = kit(b);
      let taken = null;
      for (const t of b.tiers) {
        const sides = new Set<Side>(b.groundSides);
        const p = drawBlockTier(d, b, t, look, sides, sides);
        taken = drawBlockTop(d, b, t, look, p, b.groundSides[0] ?? 'S') ?? taken;
      }
      const top = b.tiers[b.tiers.length - 1]!;
      drawRoofLife(d, b, top, itemsOver(rooftopItems(b), taken), taken);
      if (look.name) roofSign(d, top, 'E');
      const reach = look.face === 'bays' ? 0.81 : 0.01;
      const box = g.facade.build().boundingBox!;
      expect(box.min.x, `${b.id}`).toBeGreaterThan(b.rect.minX - reach);
      expect(box.max.x, `${b.id}`).toBeLessThan(b.rect.maxX + reach);
      expect(box.min.z, `${b.id}`).toBeGreaterThan(b.rect.minZ - reach);
      expect(box.max.z, `${b.id}`).toBeLessThan(b.rect.maxZ + reach);
      const n = Object.entries(g).reduce((s, [k, q]) => s + sound(q, `${b.id} ${k}`), 0);
      most = Math.max(most, n);
      all += n;
    }
    console.log(`blocks: ${blocks.length}, ${Math.round(all)} triangles, ${most} the most`);
    expect(most).toBeLessThan(14000);
  });
});
