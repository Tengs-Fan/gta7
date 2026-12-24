import { describe, expect, it } from 'vitest';
import { rectCentre } from '../../src/world/frame';
import { generateCity } from '../../src/world/layout';
import { planByName } from '../../src/world/plans';
import { GeoBuilder } from '../../src/render/geo';
import { landmarkTowers } from '../../src/render/city/landmarks';
import { drawCrown, drawShaft, drawTop, outset, planOf, towerColors, towerLooks, type Shaft, type TowerDraw } from '../../src/render/city/towers';
import { FACADE_CELL, FACADE_COLS, FACADE_ROWS } from '../../src/render/textures';

const L = generateCity();
const marks = new Set(landmarkTowers(L).map((l) => l.id));
const looks = towerLooks(L, marks);
const towers = L.buildings.filter((b) => looks.has(b.id));
const mid = (b: (typeof towers)[number]) => [(b.rect.minX + b.rect.maxX) / 2, (b.rect.minZ + b.rect.maxZ) / 2] as const;

const drawn = (b: (typeof towers)[number]) => {
  const cell = FACADE_CELL[b.style];
  const [facade, trim, roofs] = [new GeoBuilder(true, true), new GeoBuilder(true, true), new GeoBuilder(true)];
  const d: TowerDraw = { facade, trim, roofs, cell, wall: [1, 1, 1], ...towerColors('office', 0), piers: { every: 2, offset: 0 }, roof: [1, 1, 1], night: 0.2, uv: { kind: 'facade', w: cell.w * FACADE_COLS, h: cell.h * FACADE_ROWS, offU: 0, offV: 0, baseY: 4 } };
  return { d, facade, trim, roofs };
};

describe('the towers\' looks', () => {
  it('gives no tower the crown of the one beside it, save landmarks and helipads', () => {
    let pairs = 0;
    for (const a of towers) {
      for (const b of towers) {
        if (a.id >= b.id || Math.hypot(mid(a)[0] - mid(b)[0], mid(a)[1] - mid(b)[1]) > 45) continue;
        const [p, q] = [looks.get(a.id)!, looks.get(b.id)!];
        if (p.crown === 'flat' || q.crown === 'flat') continue;
        pairs++;
        expect([p.crown, p.shaft, p.rhythm].join(), `${a.id} ${b.id}`).not.toBe([q.crown, q.shaft, q.rhythm].join());
        expect(p.crown, `${a.id} ${b.id}`).not.toBe(q.crown);
      }
    }
    expect(pairs).toBeGreaterThan(20);
    for (const b of towers) if (marks.has(b.id) || b.roof === 'helipad') expect(looks.get(b.id)!.crown).toBe('flat');
  });

  it.each(['grid', 'bend', 'lake'])('gives none the crown of the one beside it on the %s either', (name) => {
    const layout = generateCity(undefined, planByName(name));
    const own = towerLooks(layout, new Set(landmarkTowers(layout).map((l) => l.id)));
    const all = layout.buildings.filter((b) => own.has(b.id) && own.get(b.id)!.crown !== 'flat').map((b) => ({ id: b.id, crown: own.get(b.id)!.crown, at: rectCentre(b.frame, b.rect) }));
    for (const a of all) for (const b of all) if (a.id < b.id && Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z) <= 45) expect(a.crown, `${a.id} ${b.id}`).not.toBe(b.crown);
  });

  it('cuts every plan out of its rectangle, walls facing out', () => {
    const r = { minX: -10, minZ: 4, maxX: 14, maxZ: 22 };
    for (const s of ['plain', 'chamfer', 'cross', 'slot', 'round', 'steps', 'taper'] as Shaft[]) {
      const p = planOf(r, s, 3.4).flatMap((run) => run.slice(0, -1));
      for (const [x, z] of p) expect(x >= r.minX - 1e-9 && x <= r.maxX + 1e-9 && z >= r.minZ - 1e-9 && z <= r.maxZ + 1e-9, s).toBe(true);
      const area = (q: readonly (readonly [number, number])[]) => q.reduce((a, [x, z], i) => a + x * q[(i + 1) % q.length]![1] - z * q[(i + 1) % q.length]![0], 0) / 2;
      // South, east, north, west: clockwise in (x, z), and an outline moved out is the larger one.
      expect(area(p), s).toBeLessThan(0);
      expect(Math.abs(area(outset(p, 0.5))), s).toBeGreaterThan(Math.abs(area(p)));
    }
  });

  it('keeps the windows inside the boxes the sim collides with, and every ledge within a metre of them', () => {
    for (const b of towers.filter((t) => t.tiers.length >= 3)) {
      const look = looks.get(b.id)!;
      for (const t of b.tiers.slice(1)) {
        const { d, facade, trim, roofs } = drawn(b);
        if (t === b.tiers[1]) drawShaft(d, b, t, { ...look, spine: false }, b.tiers[2]!);
        else drawTop(d, b, t, look);
        for (const [g, slack] of [[facade, 0.01], [trim, 1], [roofs, 0.01]] as const) {
          const box = g.build().boundingBox!;
          expect(box.min.x, `${b.id}`).toBeGreaterThan(t.minX - slack);
          expect(box.max.x, `${b.id}`).toBeLessThan(t.maxX + slack);
          expect(box.min.z, `${b.id}`).toBeGreaterThan(t.minZ - slack);
          expect(box.max.z, `${b.id}`).toBeLessThan(t.maxZ + slack);
        }
        // The roof a player can stand on is drawn where he stands.
        expect(roofs.build().boundingBox!.max.y).toBeCloseTo(t.y1, 3);
      }
    }
  });

  it('draws a whole tower, crown and all, in a few thousand triangles of sound geometry', () => {
    let most = 0;
    let all = 0;
    for (const b of towers) {
      const look = looks.get(b.id)!;
      const { d, facade, trim, roofs } = drawn(b);
      const top = b.tiers[b.tiers.length - 1]!;
      if (b.tiers.length >= 3) {
        drawShaft(d, b, b.tiers[1]!, look, top);
        drawTop(d, b, top, look);
      }
      drawCrown(d, b, top, look);
      let n = 0;
      for (const g of [facade, trim, roofs]) {
        const geo = g.build();
        n += geo.index!.count / 3;
        for (const v of [geo.getAttribute('position').array, geo.getAttribute('normal').array]) for (const x of v) if (!Number.isFinite(x)) throw new Error(`${b.id} ${look.crown}: ${x}`);
        if (geo.getAttribute('position').count > 0) expect(geo.boundingBox!.max.y).toBeLessThan(top.y1 + 45);
      }
      most = Math.max(most, n);
      all += n;
    }
    console.log(`[towers] ${towers.length} drawn in ${all} triangles over their bases, ${most} at most`);
    expect(most).toBeLessThan(9000);
  });
});
