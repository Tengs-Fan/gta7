import { describe, expect, it } from 'vitest';
import { cropPlants, inTramline, poolRadius } from '../../src/render/country/fields';
import { fieldState } from '../../src/world/country/crops';
import { standing } from '../../src/render/country/fieldLooks';
import { BALLOON_MEADOWS, BIPLANE_SPEED, dustPaths, newPose, PASS_ALT } from '../../src/render/country/life/flight';
import { CROP_RING } from '../../src/render/quality';
import { plotAt } from '../../src/world/country';
import { countyBrush } from '../../src/world/country/brush';
import { countyPatches } from '../../src/world/country/patches';
import { insetRect, rectContains, rectCX, rectCZ, type Rect } from '../../src/world/layout';
import { crossing, OutlineIndex } from '../../src/world/outline';
import { rectClearance } from './farm_helpers';
import { world } from './helpers';

const W = world();
const c = W.layout.country;
const fields = [...c.farms.fields, ...c.valley.fields];
const outlying = c.farms.fields.filter(({ rect }) => !plotAt(c, rectCX(rect), rectCZ(rect)));
const canola = outlying.filter((f) => f.crop === 'canola');

describe('The strips between the Lakefront farms', () => {
  it('leaves turning space between every worked strip and the planted fields on both sides of Coyote Pass', () => {
    const strips = countyPatches(W.layout).map(({ pts }) => ({
      outline: new OutlineIndex([pts]), line: [...pts, pts[0]!, pts[1]!],
    }));
    expect(strips.length).toBeGreaterThan(50);
    for (const { rect } of fields) {
      const margin = insetRect(rect, -2);
      const { minX: x, minZ: z, maxX: east, maxZ: south } = margin;
      const edge = [x, z, east, z, east, south, x, south, x, z];
      const touches = strips.some(({ outline, line }) => outline.contains(x, z)
        || rectContains(margin, line[0]!, line[1]!) || crossing(edge, line));
      expect(touches, `worked strip in field at ${x}, ${z}`).toBe(false);
    }
  });

  it('keeps the scrub off the Valley harvest as well as the county farms', () => {
    const brush = countyBrush(W.layout);
    for (const { rect } of fields) expect(brush.some(b => rectContains(rect, b.x, b.z, 1.5))).toBe(false);
  });

  it('keeps them clear of traffic, drives, structures, brush and the balloon meadows', () => {
    expect(outlying.map((f) => fieldState(f)).sort()).toEqual(['canola', 'canola', 'stubble']);
    const brush = countyBrush(W.layout);
    for (const { rect: r } of outlying) {
      const overlaps = (b: Rect) => b.maxX > r.minX && b.minX < r.maxX && b.maxZ > r.minZ && b.minZ < r.maxZ;
      expect(rectClearance(r)).toBeGreaterThanOrEqual(12);
      expect(c.approaches.some((a) => overlaps(a.rect))).toBe(false);
      expect(c.plots.some((p) => overlaps(p.rect))).toBe(false);
      expect(c.oddities.pads.some(overlaps)).toBe(false);
      expect(W.grid.colliders.some(overlaps)).toBe(false);
      expect(brush.some((b) => rectContains(r, b.x, b.z, 1.5))).toBe(false);
      for (const p of Object.values(BALLOON_MEADOWS)) expect(rectContains(r, p.x, p.z, 20)).toBe(false);
      // The slabs stand on the flat, and these waist-high plants give neither cover nor drag.
      for (let x = r.minX; x <= r.maxX; x += 4) for (let z = r.minZ; z <= r.maxZ; z += 4) {
        expect(W.groundHeight(x, z)).toBe(0);
        expect(W.coverAt(x, z) || W.cropAt(x, z)).toBe(false);
      }
    }
  });

  it('leaves the wheel tracks free at both row angles and fits every tier’s plant pool', () => {
    const states = fields.map((f, i) => fieldState(f, i === c.oddities.cropCircle.field));
    for (const f of canola) {
      expect(standing(fieldState(f))).toBe(true);
      for (const tier of Object.values(CROP_RING)) {
        const plants = cropPlants(fields, 'canola', poolRadius(tier.wheatRing), rectCX(f.rect), rectCZ(f.rect), c.oddities.cropCircle, states);
        expect(plants.length > 0).toBe(tier.wheatRing > 0);
        expect(plants.length).toBeLessThanOrEqual(tier.wheat);
        expect(plants.every(({ x, z }) => rectContains(f.rect, x, z) && !inTramline(x * Math.cos(f.rowAngle) - z * Math.sin(f.rowAngle)))).toBe(true);
      }
    }
  });

  it('keeps Halfmoon’s harvest field and the crop-duster’s low passes, including the turn over canola', () => {
    expect(fields[c.oddities.cropCircle.field]).toBe(c.farms.fields.find((f) => f.crop === 'wheat'));
    let overCanola = false;
    const p = newPose();
    for (const path of dustPaths(W)) {
      for (let s = 0; s <= path.length; s++) {
        path.sample(s, BIPLANE_SPEED, p);
        if (!canola.some((f) => rectContains(f.rect, p.x, p.z))) continue;
        expect(p.y - W.groundHeight(p.x, p.z)).toBeGreaterThanOrEqual(PASS_ALT - 0.001);
        if (p.y < 14) {
          expect(p.spray).toBe(true);
          overCanola = true;
        }
      }
    }
    expect(overCanola).toBe(true);
  });
});
