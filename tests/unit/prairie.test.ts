import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { assets } from '../../src/render/assets';
import type { CountryView } from '../../src/render/country';
import { LAND_STEP, landMap, ROW_KIND } from '../../src/render/country/land';
import { Meadow } from '../../src/render/country/meadow';
import { cropPlants, inTramline, poolRadius } from '../../src/render/country/fields';
import { fieldState } from '../../src/world/country/crops';
import { standing } from '../../src/render/country/fieldLooks';
import { BALLOON_MEADOWS, BIPLANE_SPEED, dustPaths, newPose, PASS_ALT } from '../../src/render/country/life/flight';
import { CROP_RING } from '../../src/render/quality';
import { paintMap, RADAR_COUNTY } from '../../src/ui/cityMap';
import { plotAt } from '../../src/world/country';
import { countyBrush } from '../../src/world/country/brush';
import { countyPatches } from '../../src/world/country/patches';
import { insetRect, rectContains, rectCX, rectCZ, type Rect } from '../../src/world/layout';
import { crossing } from '../../src/world/outline';
import { rectClearance } from './farm_helpers';
import { installCanvasStubs } from '../support/canvasStub';
import { world } from './helpers';

const W = world();
const c = W.layout.country;
const fields = [...c.farms.fields, ...c.valley.fields];
const outlying = c.farms.fields.filter(({ rect }) => !plotAt(c, rectCX(rect), rectCZ(rect)));
const canola = outlying.filter((f) => f.crop === 'canola');

describe('The strips between the Lakefront farms', () => {
  it('leaves turning space between every worked strip and the planted fields on both sides of Coyote Pass', () => {
    const strips = countyPatches(W.layout).map(({ outline, pts }) => ({
      outline, line: [...pts, pts[0]!, pts[1]!],
    }));
    expect(strips.length).toBeGreaterThan(50);
    const edges = [...fields.map((f) => f.rect), ...c.valley.drives, ...c.farms.hedges, ...c.valley.hedges];
    for (const rect of edges) {
      const margin = insetRect(rect, -2);
      const { minX: x, minZ: z, maxX: east, maxZ: south } = margin;
      const edge = [x, z, east, z, east, south, x, south, x, z];
      const touches = strips.some(({ outline, line }) => outline.contains(x, z)
        || rectContains(margin, line[0]!, line[1]!) || crossing(edge, line));
      expect(touches, `worked strip in field at ${x}, ${z}`).toBe(false);
    }
  });

  it('keeps planted plots on the radar even where the farm boundaries end', () => {
    installCanvasStubs();
    const ctx = document.createElement('canvas').getContext('2d')!;
    const painted = new Set<Rect>();
    ctx.fillRect = (x, z, w, h) => {
      if (ctx.fillStyle === RADAR_COUNTY.land) return;
      for (const { rect: r } of fields) {
        if (x === r.minX && z === r.minZ && w === r.maxX - r.minX && h === r.maxZ - r.minZ) painted.add(r);
      }
    };
    paintMap(ctx, W, 1, 'radar');
    expect(fields.filter((f) => !painted.has(f.rect))).toEqual([]);
  });

  it('turns around lone trees as well as groves on the map and on the ground', () => {
    const strips = countyPatches(W.layout);
    const map = landMap({ world: W } as CountryView);
    expect(strips.some((s) => s.outline.loops.length > 1)).toBe(true);
    const planted = W.layout.props.slice(c.firstProp).filter(({ kind, x, z }) => {
      if ((kind !== 'tree' && kind !== 'pine') || !rectContains(c.bounds, x, z)) return false;
      const i = Math.floor((x - map.box.minX) / LAND_STEP);
      const j = Math.floor((z - map.box.minZ) / LAND_STEP);
      return !!map.rows[4 * (j * map.w + i) + 3] || strips.some((s) => s.outline.contains(x, z));
    });
    expect(planted).toEqual([]);
  });

  it('keeps the scrub off the Valley harvest as well as the county farms', () => {
    const brush = countyBrush(W.layout);
    for (const { rect } of fields) expect(brush.some(b => rectContains(rect, b.x, b.z, 1.5))).toBe(false);
  });

  it('cuts verges back to straw and low grass across worked strips, with hay along the painted windrows', () => {
    installCanvasStubs();
    const view = { world: W } as CountryView;
    const map = landMap(view);
    const wind = { uWindTime: { value: 0 }, uWindAmp: { value: 0 }, uWindDir: { value: new THREE.Vector2() } };
    const scan = vi.spyOn(assets, 'texture').mockReturnValueOnce(new THREE.DataTexture(new Uint8Array(4), 1, 1));
    const meadow = new Meadow(view, map, wind);
    scan.mockRestore();
    meadow.setEnabled(true);
    let hay = 0, cut = 0, straw = 0;
    for (const [cx, cz] of [[-1268, -271], [-1320, 237], [-1373, 280]] as const) {
      for (let n = 0; n < 9; n++) meadow.update(cx, cz);
      for (const mesh of meadow.group.children as THREE.InstancedMesh[]) {
        if (!mesh.visible) continue;
        const m = mesh.instanceMatrix.array;
        for (let i = 0; i < mesh.count; i++) {
          const x = m[16 * i + 12]!, z = m[16 * i + 14]!, height = m[16 * i + 5]!;
          if (Math.hypot(x - cx, z - cz) > 11) continue;
          const ix = Math.floor((x - map.box.minX) / LAND_STEP), iz = Math.floor((z - map.box.minZ) / LAND_STEP);
          const k = (iz * map.w + ix) * 4;
          if (!map.rows[k + 3]) continue;
          const tile = mesh.geometry.getAttribute('aTuft').getY(i);
          const width = Math.hypot(m[16 * i]!, m[16 * i + 2]!);
          if (map.rows[k + 2] === ROW_KIND.ploughed) throw new Error(`Tuft in fallow soil at ${x}, ${z}`);
          if (map.rows[k + 2] === ROW_KIND.stubble) {
            if (tile === 1 && height < 0.25 && width <= 0.34) straw++;
            else throw new Error(`Uncut clump in stubble at ${x}, ${z}`);
          } else if (tile === 0 && height < 0.18 && width <= 0.3) cut++;
          else if (tile === 1 && height >= 0.24 && width <= 0.64) {
            const a = map.rows[k]! - 128, b = map.rows[k + 1]! - 128;
            const d = (a * x + b * z) / Math.hypot(a, b);
            expect(Math.abs(d - Math.round(d / 6) * 6)).toBeLessThan(0.38);
            hay++;
          } else throw new Error(`Uncut clump on mown strip at ${x}, ${z}`);
        }
      }
    }
    expect(hay).toBeGreaterThan(20);
    expect(cut).toBeGreaterThan(100);
    expect(straw).toBeGreaterThan(100);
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
