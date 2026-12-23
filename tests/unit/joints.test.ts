// Between neighbours in a bent row: the strips of wall that close the slits (src/render/city/joints.ts), and the party walls
// (src/render/city/party.ts).

import { describe, expect, it } from 'vitest';
import { joints } from '../../src/render/city/joints';
import { partyWalls } from '../../src/render/city/party';
import { GeoBuilder } from '../../src/render/geo';
import { inPlanRect, toWorld } from '../../src/world/frame';
import { generateCity } from '../../src/world/layout';
import { streetPlan } from '../../src/world/streetPlan';

const L = generateCity(undefined, streetPlan());
const all = joints(L);

describe('the slits between neighbours in a bent row', () => {
  it('are only on a plan that bends', () => {
    expect(joints(generateCity())).toEqual([]);
    expect(all.length).toBeGreaterThan(100);
  });

  it('are narrow, and closed by a wall that faces the street', () => {
    for (const j of all) {
      expect(Math.hypot(j.bx - j.ax, j.bz - j.az)).toBeLessThanOrEqual(0.9 + 1e-6);
      const g = new GeoBuilder();
      g.wall(j.bx, j.bz, j.ax, j.az, 0, 3, { kind: 'world', scale: 1 }, [1, 1, 1]);
      const n = g.build().attributes.normal!;
      expect(n.getX(0) * j.nx + n.getZ(0) * j.nz).toBeGreaterThan(0.99);
    }
  });

  it('are open ground in front: no strip stands behind a third building', () => {
    const bad = all.filter((j) => L.buildings.some((b) => b !== j.building && b !== j.other && inPlanRect(b.frame, b.rect, (j.ax + j.bx) / 2 + j.nx * 1.5, (j.az + j.bz) / 2 + j.nz * 1.5)));
    expect(bad.map((j) => [Math.round(j.ax), Math.round(j.az)])).toEqual([]);
  });
});

describe('a look through the row', () => {
  it('goes through no slit under 0.9 m between two neighbours', () => {
    // Along both walls of each front's corners: open ground from the front to the back between two walls that close together.
    const rows = L.buildings.filter((b) => b.parcel && b.style !== 'house');
    const open: string[] = [];
    let slits = 0;
    for (const b of rows) {
      const { minX, maxX, minZ, maxZ } = b.rect;
      for (const side of b.parcel!.fronts) {
        const [nx, nz] = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[side] as [number, number];
        for (const hand of [1, -1]) {
          const [ux, uz] = [-nz * hand, nx * hand];
          const at = (out: number, back: number) => toWorld(b.frame, (ux ? (ux > 0 ? maxX : minX) : nx > 0 ? maxX : minX) + ux * out - nx * back, (uz ? (uz > 0 ? maxZ : minZ) : nz > 0 ? maxZ : minZ) + uz * out - nz * back);
          // The slit's width 3 m in, where it is one at all.
          const next = rows.find((o) => o !== b && o.parcel!.block === b.parcel!.block && [0.1, 0.3, 0.5, 0.7].some((d) => { const p = at(d, 3); return inPlanRect(o.frame, o.rect, p.x, p.z); }));
          const p = at(0.05, 3);
          const front = at(0.4, -1.5);
          if (!next || inPlanRect(next.frame, next.rect, p.x, p.z) || L.buildings.some((o) => inPlanRect(o.frame, o.rect, front.x, front.z))) continue;
          slits++;
          const c = at(0, 2);
          if (!all.some((j) => [j.building, j.other].includes(b) && [j.building, j.other].includes(next) && Math.hypot((j.ax + j.bx) / 2 - c.x, (j.az + j.bz) / 2 - c.z) < 4.5)) open.push(`${b.id} and ${next.id} at ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`);
        }
      }
    }
    expect(slits).toBeGreaterThan(200);
    expect(open).toEqual([]);
  });
});

describe('the party walls of a bent row', () => {
  const party = partyWalls(L);

  it('are only on a plan that bends, and never on a street side', () => {
    expect(partyWalls(generateCity()).size).toBe(0);
    expect(party.size).toBeGreaterThan(200);
    expect(L.buildings.filter((b) => b.groundSides.some((s) => party.get(b.id)?.has(s))).map((b) => b.id)).toEqual([]);
  });

  it('have a neighbour against the middle of each', () => {
    const bad = L.buildings.flatMap((b) => [...(party.get(b.id) ?? [])].filter((side) => {
      const { minX, maxX, minZ, maxZ } = b.rect;
      const [x, z] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
      const steps = [0.4, 1, 1.6, 2.2].map((d) => (side === 'N' ? toWorld(b.frame, x, minZ - d) : side === 'S' ? toWorld(b.frame, x, maxZ + d) : side === 'E' ? toWorld(b.frame, maxX + d, z) : toWorld(b.frame, minX - d, z)));
      return !steps.some((p) => L.buildings.some((o) => o !== b && inPlanRect(o.frame, o.rect, p.x, p.z)));
    }).map((side) => `${b.id} ${side}`));
    // The wall may face the joint of two neighbours just there.
    expect(bad.length).toBeLessThan(party.size / 20);
  });
});
