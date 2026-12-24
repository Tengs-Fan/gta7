// The doors the people go in and out by (world/shopDoors.ts) are the ones the renderer draws, on the straight grid and on
// the bent city; and what the front plan knows of the shops (world/shopFronts.ts) is what the atlas holds.

import { describe, expect, it, vi } from 'vitest';
import { CityView, frontageSplit } from '../../src/render/city';
import { DOOR_U, SHOPS } from '../../src/render/textures';
import { toWorld } from '../../src/world/frame';
import type { Side } from '../../src/world/layout';
import { shopDoors, wallOf } from '../../src/world/shopDoors';
import { frontKey, SHOP_KINDS, shopDoorU } from '../../src/world/shopFronts';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { GRID_PLAN } from '../../src/world/streets';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

it('the front plan knows the shops of the atlas', () => {
  expect(SHOP_KINDS.map(({ name, awning, beach, street }) => ({ name, awning, beach, street }))).toEqual(SHOPS.map(({ name, awning, beach, street }) => ({ name, awning, beach, street })));
  SHOPS.forEach((_, i) => expect(shopDoorU(i)).toBeCloseTo(DOOR_U[i]!, 9));
});

describe.each([['grid', () => GRID_PLAN], ['bend', () => streetPlan()]] as const)('on the %s', (name, plan) => {
  const W = new StaticWorld(undefined, plan());
  const doors = shopDoors(W);

  it('the doors are the drawn ones', () => {
    const view = new CityView(W);
    const drawn: Array<{ building: number; x: number; z: number; lobby: boolean }> = [];
    for (const b of W.layout.buildings) {
      if (!b.tiers[0] || b.special) continue;
      const put = (side: Side, s: number, lobby: boolean) => {
        const w = wallOf(b, side);
        const inside = toWorld(b.frame, w.x + w.ux * s - w.nx, w.z + w.uz * s - w.nz);
        if (W.places.containing(inside.x, inside.z, 0.5)) return;
        drawn.push({ building: b.id, ...toWorld(b.frame, w.x + w.ux * s, w.z + w.uz * s), lobby });
      };
      if (b.ground === 'shops') {
        for (const side of b.groundSides) {
          const { edges } = frontageSplit(wallOf(b, side).len, null);
          for (let i = 0; i + 1 < edges.length; i++) {
            const key = frontKey(b.id, side, i);
            const f = view.storefronts.get(key);
            if (f && !W.places.behind(key)) put(side, edges[i]! + (edges[i + 1]! - edges[i]!) * DOOR_U[f.shop]!, false);
          }
        }
      } else if (b.ground === 'lobby') {
        const e = view.entrances.get(b.id);
        if (e) drawn.push({ building: b.id, ...toWorld(b.frame, e.x, e.z), lobby: true });
      }
    }
    const list = (ds: typeof drawn) => ds.map((d) => `${d.building} ${d.lobby ? 'lobby' : 'shop'} ${(d.x + 0.001).toFixed(1)} ${(d.z + 0.001).toFixed(1)}`).sort();
    console.log(`[doors] ${name}: ${doors.length}, ${doors.filter((d) => d.lobby).length} of them lobbies`);
    expect(doors.length).toBeGreaterThan(800);
    expect(list(doors)).toEqual(list(drawn));
  }, 120000);

  it('they open outwards, onto ground one can stand on', () => {
    let shut = 0;
    for (const d of doors) {
      expect(Math.hypot(d.nx, d.nz)).toBeCloseTo(1, 6);
      if (!W.isFree(d.x + d.nx * 0.9, d.z + d.nz * 0.9, 0.3) || W.isOnRoad(d.x + d.nx * 0.9, d.z + d.nz * 0.9)) shut++;
      expect(W.isFree(d.x - d.nx * 1.2, d.z - d.nz * 1.2, 0.3)).toBe(false);
    }
    console.log(`[doors] ${name}: ${shut} with something before them`);
    expect(shut).toBeLessThan(doors.length * 0.05);
  });
});
