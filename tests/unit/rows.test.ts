// The parcels of the blocks between bent streets (src/world/rows.ts), over every block of Saint-Azur's street plan and of the bent test plan.

import { describe, expect, it } from 'vitest';
import { makeContact, obbVsObb, type OBB } from '../../src/core/collision';
import { Rng } from '../../src/core/rng';
import { SIDEWALK_W } from '../../src/world/constants';
import { inPlanRect, planRect, rectCentre, toWorld } from '../../src/world/frame';
import { generateCity, hashInts, type Side } from '../../src/world/layout';
import { insetLoop, lineLength, nearestOnLine, offsetLine, OutlineIndex, pointAt } from '../../src/world/outline';
import { layRows, type Parcel } from '../../src/world/rows';
import { streetPlan } from '../../src/world/streetPlan';
import { BENT_PLAN } from '../support/bentPlan';

const box = (p: Parcel): OBB => ({ ...rectCentre(p.frame, p.rect), hw: (p.rect.maxX - p.rect.minX) / 2 - 0.02, hl: (p.rect.maxZ - p.rect.minZ) / 2 - 0.02, h: p.frame.rot });

/** Points along a side of a parcel. */
function along(p: Parcel, side: Side): Array<{ x: number; z: number }> {
  const { minX, maxX, minZ, maxZ } = p.rect;
  return [0, 0.25, 0.5, 0.75, 1].map((t) => (side === 'N' || side === 'S' ? toWorld(p.frame, minX + (maxX - minX) * t, side === 'N' ? minZ : maxZ) : toWorld(p.frame, side === 'W' ? minX : maxX, minZ + (maxZ - minZ) * t)));
}

describe.each([streetPlan(), BENT_PLAN])('the rows of a bent block on the plan $name', (plan) => {
  const L = generateCity(undefined, plan);
  const lay = (id: number, draw = 0) => {
    const block = L.blocks.find((b) => b.id === id)!;
    return layRows(block.outline, L.shape!.faceOfBlock(block).sides, block.district, new Rng(draw ? hashInts(L.seed, id, draw) : hashInts(L.seed, id)));
  };
  const all = L.blocks.filter((b) => b.district !== 'park').map((block) => ({ block, name: `${block.bi}, ${block.bj}`, sides: L.shape!.faceOfBlock(block).sides, parcels: lay(block.id) }));

  it('lays no parcel over another', () => {
    const c = makeContact();
    const bad = all.flatMap(({ name, parcels }) => parcels.flatMap((a, i) => parcels.slice(i + 1).filter((b) => obbVsObb(box(a), box(b), c)).map((b) => `${name}: ${a.kind} on ${b.kind}`)));
    expect(bad).toEqual([]);
  });

  it('keeps every parcel off the pavement', () => {
    const bad: string[] = [];
    for (const { block, name, parcels } of all) {
      const inner = insetLoop(block.outline, SIDEWALK_W);
      const index = new OutlineIndex([inner]);
      for (const p of parcels) for (const side of ['N', 'E', 'S', 'W'] as const) for (const q of along(p, side)) if (!index.contains(q.x, q.z) && nearestOnLine(inner, q.x, q.z, true).d > 0.05) bad.push(`${name}: ${p.kind} at ${q.x.toFixed(1)}, ${q.z.toFixed(1)}`);
    }
    expect(bad).toEqual([]);
  });

  it('stands the fronts on the building line, turned to their street', () => {
    const bad: string[] = [];
    for (const { name, sides, parcels } of all) {
      const lines = sides.map((s) => offsetLine(s.pts, SIDEWALK_W));
      for (const p of parcels) {
        if (p.kind !== 'row' && p.kind !== 'corner') continue;
        const off = Math.min(...lines.map((l) => Math.min(...along(p, p.fronts[0]!).map((q) => nearestOnLine(l, q.x, q.z).d))));
        if (off > 0.5) bad.push(`${name}: a ${p.kind} ${off.toFixed(2)} m behind`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("lines the streets: three quarters of a side, less for houses, at the docks and beside a corner too sharp or too blunt for a building", () => {
    const bad: string[] = [];
    for (const { block, name, sides, parcels } of all) {
      // The mean of four draws of the parcels' widths: one draw leaves a short side now two metres over, now two under.
      const draws = [parcels, ...[1, 2, 3].map((d) => lay(block.id, d))].map((l) => l.filter((p) => p.kind === 'row' || p.kind === 'corner'));
      const square = sides.map((s, i) => {
        const [u, v] = [pointAt(s.pts, lineLength(s.pts) - 0.01), pointAt(sides[(i + 1) % sides.length]!.pts, 0.01)];
        const turn = Math.abs(Math.atan2(u.dx * v.dz - u.dz * v.dx, u.dx * v.dx + u.dz * v.dz));
        return turn < 0.35 || Math.abs(turn - Math.PI / 2) <= Math.PI / 12;
      });
      sides.forEach((s, i) => {
        const l = lineLength(s.pts);
        let on = 0;
        let n = 0;
        for (let a = 0.5; a < l; a += 0.5, n++) {
          const c = pointAt(s.pts, a);
          // A front stands within 5 m of the building line there: a corner's second one draws back where the streets do not meet squarely.
          for (const fronts of draws) if (fronts.some((p) => [0.6, 2, 3.5, 5].some((d) => inPlanRect(p.frame, p.rect, c.x - c.dz * (SIDEWALK_W + d), c.z + c.dx * (SIDEWALK_W + d))))) on += 1 / draws.length;
        }
        const plain = square[i] && square[(i + sides.length - 1) % sides.length];
        const least = !plain ? 0.2 : block.district === 'docks' ? 0.4 : block.district === 'hillcrest' || block.district === 'westside' ? 0.55 : 0.75;
        if (on / n < least) bad.push(`${name}: ${((100 * on) / n).toFixed(0)} % of ${l.toFixed(0)} m`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('leads a way in of 4 m to the yards it says can be driven to', () => {
    for (const { name, parcels } of all) {
      const ways = parcels.filter((p) => p.kind === 'paved');
      expect(ways.length, name).toBe(parcels.some((p) => p.way) ? 1 : 0);
      for (const p of ways) {
        const lies = p.fronts[0] === 'N' || p.fronts[0] === 'S';
        expect(lies ? p.rect.maxX - p.rect.minX : p.rect.maxZ - p.rect.minZ, name).toBeCloseTo(4, 0);
      }
    }
    // Most blocks with a yard have one.
    expect(all.filter((b) => b.parcels.some((p) => p.way)).length).toBeGreaterThan(all.length * 0.4);
  });

  it('keeps every private drive and its circle clear', () => {
    for (const d of plan.drives ?? []) {
      const n = d.pts.length;
      const b = all.find((q) => new OutlineIndex([q.block.outline]).contains(d.pts[n - 2]!, d.pts[n - 1]!))!;
      const parcels = layRows(b.block.outline, b.sides, b.block.district, new Rng(1), [d]);
      expect(parcels.length, b.name).toBeGreaterThan(8);
      const on = (x: number, z: number) => parcels.some((p) => inPlanRect(p.frame, p.rect, x, z));
      const l = lineLength(d.pts);
      for (let s = 0; s <= l; s += 1) {
        const c = pointAt(d.pts, s);
        for (const e of [-1, 0, 1]) expect(on(c.x - (c.dz * e * d.width) / 2, c.z + (c.dx * e * d.width) / 2), `${b.name} at ${s} m`).toBe(false);
      }
      for (let a = 0; a < 24; a++) expect(on(d.pts[n - 2]! + Math.cos(a * 0.262) * d.circle, d.pts[n - 1]! + Math.sin(a * 0.262) * d.circle), b.name).toBe(false);
    }
  });

  it('goes round what stands there already', () => {
    const c = makeContact();
    for (const { block, name, sides, parcels } of all.slice(0, 20)) {
      // One of the parcels it would have, given away beforehand.
      const own = parcels.find((p) => p.kind === 'row')!;
      const taken = planRect(own.frame, own.rect);
      const rest = layRows(block.outline, sides, block.district, new Rng(2), [], [taken]);
      expect(rest.length, name).toBeGreaterThan(0);
      expect(rest.filter((p) => obbVsObb(box(p), box(own), c)).length, name).toBe(0);
    }
  });

  it('comes out the same every time', () => {
    for (const { block, parcels } of all.slice(0, 5)) expect(lay(block.id)).toEqual(parcels);
  });
});
