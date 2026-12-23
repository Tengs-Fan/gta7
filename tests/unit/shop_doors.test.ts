// The doors the people go in and out by (world/shopDoors.json) are the ones the renderer draws.
// UPDATE_DOORS=1 npx vitest run tests/unit/shop_doors.test.ts writes them anew when the city's fronts have changed.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it, vi } from 'vitest';
import { CityView, frontageSplit } from '../../src/render/city';
import { frontKey } from '../../src/render/city/storefronts';
import { DOOR_U } from '../../src/render/textures';
import type { Side } from '../../src/world/layout';
import { wallOf, type DoorTable } from '../../src/world/shopDoors';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

it('the doors in shopDoors.json are the drawn ones', () => {
  const W = world();
  const view = new CityView(W);
  const table: DoorTable = {};
  for (const b of W.layout.buildings) {
    const doors: DoorTable[string] = [];
    const t = b.tiers[0];
    if (!t || b.special) continue;
    if (b.ground === 'shops') {
      for (const side of ['S', 'E', 'N', 'W'] as Side[]) {
        if (!b.groundSides.includes(side)) continue;
        const { edges } = frontageSplit(side === 'S' || side === 'N' ? t.maxX - t.minX : t.maxZ - t.minZ, null);
        for (let i = 0; i + 1 < edges.length; i++) {
          const key = frontKey(b.id, side, i);
          const f = view.storefronts.get(key);
          // (A shop one can walk into has a door of its own, world/shops.ts.)
          if (!f || W.places.behind(key)) continue;
          doors.push([side, edges[i]! + (edges[i + 1]! - edges[i]!) * DOOR_U[f.shop]!, 0]);
        }
      }
    } else if (b.ground === 'lobby') {
      const e = view.entrances.get(b.id);
      if (!e) continue;
      const w = wallOf(b, e.side);
      doors.push([e.side, (e.x - w.x) * w.ux + (e.z - w.z) * w.uz, 1]);
    }
    if (doors.length) table[b.id] = doors.map(([s, at, l]) => [s, Math.round(at * 100) / 100, l]);
  }
  const file = resolve(__dirname, '../../src/world/shopDoors.json');
  if (process.env.UPDATE_DOORS) writeFileSync(file, `{\n${Object.entries(table).map(([id, d]) => `"${id}": ${JSON.stringify(d)}`).join(',\n')}\n}\n`);
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(table);
  console.log(`[doors] ${Object.values(table).flat().length}, ${Object.values(table).flat().filter((d) => d[2]).length} of them lobbies`);
}, 120000);
