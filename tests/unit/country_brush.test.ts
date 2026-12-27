// The brush along the county's field edges (world/country/brush.ts) and its maples: drawn only, so nothing here may stand
// where somebody drives, walks into a job or looks for a thing by the road, and the leaves keep inside what the camera is told of them.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { broadleafClusters, broadleafGeometry } from '../../src/render/foliage';
import { foliagePoints, foliageSpheres } from '../../src/render/props';
import { chapter2Spots } from '../../src/sim/missions/spots';
import { onWestCity } from '../../src/world/country/westCity';
import { countyBrush } from '../../src/world/country/brush';
import { inLake, onCountyGrass } from '../../src/world/country';
import { ShoreField } from '../../src/world/country/coast';
import { rectContains } from '../../src/world/layout';
import { nearestOnLine } from '../../src/world/outline';
import { StaticWorld } from '../../src/world/staticWorld';

const W = new StaticWorld();
const c = W.layout.country;
const brush = countyBrush(W.layout);

describe('the county\'s brush', () => {
  it('keeps the same grass boundary as the ragged sand, banks and lake on the mainland and islands', () => {
    const shore = c.shore!;
    const errors: [number, number][] = [];
    // Sample between grid points, including the inland side of the widest beaches.
    for (const b of [c.bounds, c.isles!]) {
      for (let x = b.minX + 0.31; x < b.maxX; x += 5) {
        for (let z = b.minZ + 0.57; z < b.maxZ; z += 5) {
          const grass = shore.sand(x, z) <= 0 && !inLake(x, z) && shore.at(x, z) < ShoreField.waterline(shore.sandy(x, z)) - 1.5;
          if (onCountyGrass(c, x, z) !== grass) errors.push([x, z]);
        }
      }
    }
    expect(errors).toEqual([]);
  });

  it('is there, on the ground, clear of the roads, the lanes, the drives, the farms, the water and the jobs\' spots', () => {
    expect(brush.length).toBeGreaterThan(3000);
    const spots = chapter2Spots(W);
    const kept = [spots.crate, spots.lake, spots.lakeside, spots.causeway, spots.passResume, spots.highwayResume, spots.overResume];
    for (const b of brush) {
      const at = `${b.x.toFixed(1)}, ${b.z.toFixed(1)}`;
      expect(Math.abs(b.y - W.baseGround(b.x, b.z)), at).toBeLessThan(0.02);
      expect(b.y, at).toBeGreaterThan(-0.01);
      for (const r of c.roads) expect(nearestOnLine(r.pts, b.x, b.z).d, at).toBeGreaterThan(20);
      for (const l of c.lakeland.lanes) expect(nearestOnLine(l.pts, b.x, b.z).d, at).toBeGreaterThan(l.width / 2 + 2);
      for (const a of c.approaches) expect(rectContains(a.rect, b.x, b.z, a.pad), at).toBe(false);
      expect(inLake(b.x, b.z), at).toBe(false);
      expect(c.plots.some((p) => p.kind !== 'wild' && rectContains(p.rect, b.x, b.z)), at).toBe(false);
      for (const s of kept) expect(Math.hypot(s.x - b.x, s.z - b.z), at).toBeGreaterThan(12);
    }
  });
});

describe('the county\'s maples', () => {
  it('are its trees and no street\'s, and keep every leaf inside the envelopes the camera keeps clear of', () => {
    const trees = W.layout.props.filter((p) => p.kind === 'tree');
    const maples = trees.filter((p) => p.maple);
    expect(maples.length).toBeGreaterThan(400);
    expect(maples.every((p) => p.x < -700 && !onWestCity(p.x, p.z))).toBe(true);
    expect(trees.filter((p) => !p.maple).every((p) => p.x >= -700 || onWestCity(p.x, p.z))).toBe(true);
    const clusters = broadleafClusters('maple');
    const pos = broadleafGeometry('maple').getAttribute('position');
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      expect(clusters.some((s) => Math.hypot(v.x - s.at[0], v.y - s.at[1], v.z - s.at[2]) <= Math.max(...s.scale) + 1e-6), `vertex ${i}`).toBe(true);
    }
    expect(foliageSpheres(maples[0]!).length).toBe(clusters.length);
    expect(foliagePoints(maples[0]!).length).toBeGreaterThan(pos.count * 3);
  });
});
