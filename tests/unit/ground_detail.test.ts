// The ground's detail (render/city/groundDetail.ts, surfaces.ts): High compiles it in and Medium and Low out, costing no
// more texture reads or derivatives than before; what belongs to a kerbed street stays on the city's roads, off Les Collines
// County's and off every junction pad; drains, oil and bays fall where the rules put them, and every client draws the
// same pattern from the same world.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CityView } from '../../src/render/city';
import { lotBays, LOT_ENGINE, lotOil, LOT_OIL_SHARE, lotSeed, groundHash, OIL_FRAY, PAINT_BAY, PAINT_STOP, PAINT_ZEBRA, ROAD_SEED_LIFT, roadW, segmentSeed, STOP_OIL_FIRST, stopOils , stripeSheen , WRACK , wrackWeed , lawnClump , beachTrail , PAINT_WEAR } from '../../src/render/city/groundDetail';
import { DRAIN_HALF_LONG, DRAIN_HALF_SHORT, drainsOf, gratedTrees, TREE_GRATE_HALF } from '../../src/render/city/roads';
import { decodeKerb, PIT_REACH, PIT_TEXEL, pitMapData } from '../../src/render/city/surfaces';
import { lawnPathCorners } from '../../src/render/city/ground';
import { LAWN_OVERHANG, VERGE_TO, vergesOf } from '../../src/render/city/verges';
import { parkOf } from '../../src/render/city/parkGround';
import { groundPlan } from '../../src/render/city/parkMap';
import { CLOUD_NOISE_SIZE, cloudNoiseData } from '../../src/render/textures';
import { CountryView } from '../../src/render/country';
import { CROSSWALK_W, LANE_W } from '../../src/world/constants';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const W = world();
const wind = { uWindTime: { value: 0 }, uWindAmp: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) } };
const city = new CityView(W);
const country = new CountryView(W, city, wind);

const meshes = (root: THREE.Object3D, name: string): THREE.Mesh[] => {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.name === name) out.push(o);
  });
  return out;
};
const mesh = (name: string): THREE.Mesh => meshes(city.group, name)[0] ?? meshes(country.group, name)[0]!;
const mat = (name: string) => mesh(name).material as THREE.MeshStandardMaterial;
function compiled(m: THREE.Material) {
  const shader = { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} as Record<string, THREE.IUniform> };
  m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  return shader;
}
const atTier = <T>(high: boolean, f: () => T): T => {
  const was = city.ground.detailHigh;
  city.ground.setDetail(high);
  try {
    return f();
  } finally {
    city.ground.setDetail(was);
  }
};
/** Texture reads (gN( and texture2D( call sites) and derivatives the ground's patches add to three's template. */
function cost(fs: string): { reads: number; derivs: number } {
  const count = (re: RegExp) => (fs.match(re) ?? []).length;
  const base = THREE.ShaderLib.physical.fragmentShader;
  const baseCount = (re: RegExp) => (base.match(re) ?? []).length;
  return {
    reads: count(/\bgN\s*\(/g) - count(/float gN\s*\(/g) + count(/\btexture2D\s*\(/g) - baseCount(/\btexture2D\s*\(/g),
    derivs: count(/\b(fwidth|dFdx|dFdy)\s*\(/g) - baseCount(/\b(fwidth|dFdx|dFdy)\s*\(/g),
  };
}

describe('tiers', () => {
  /**
   * main's per-pixel reads and derivatives (1345d62, before this pass), counted the same way: Medium and Low may not
   * exceed them. The road and car park shed the old contour cracks' two reads and a derivative.
   */
  const MAIN: Record<string, { reads: number; derivs: number }> = {
    roads: { reads: 12, derivs: 2 },
    'ground-asphalt': { reads: 12, derivs: 2 },
    'country-roads': { reads: 12, derivs: 2 },
    sidewalks: { reads: 9, derivs: 1 },
    curbs: { reads: 6, derivs: 3 },
    'road-gutters': { reads: 6, derivs: 3 },
    'ground-grass': { reads: 10, derivs: 3 },
    'ground-plaza': { reads: 6, derivs: 1 },
    'ground-dirt': { reads: 6, derivs: 1 },
    beach: { reads: 15, derivs: 1 },
    'markings-white': { reads: 3, derivs: 0 },
    'parking-lines': { reads: 3, derivs: 0 },
  };

  it('Medium and Low cost no more than main did; High adds its detail', () => {
    for (const [name, was] of Object.entries(MAIN)) {
      const low = atTier(false, () => cost(compiled(mat(name)).fragmentShader));
      const high = atTier(true, () => cost(compiled(mat(name)).fragmentShader));
      expect(low.reads, name).toBeLessThanOrEqual(was.reads);
      expect(low.derivs, name).toBeLessThanOrEqual(was.derivs);
      if (name !== 'curbs' && name !== 'road-gutters') expect(high.reads, name).toBeGreaterThan(low.reads);
    }
  });

  it('below High no detail chunk, attribute or program of its own is compiled; the paint is untouched', () => {
    for (const name of ['roads', 'ground-grass', 'sidewalks', 'beach', 'ground-asphalt', 'markings-white']) {
      const s = atTier(false, () => compiled(mat(name)));
      for (const k of ['gStreetWear', 'vRoadSide', 'vLawn', 'uGroundBeach', 'uGroundPits', 'gPrint', 'oilEdge', 'chipMean']) expect(s.fragmentShader, `${name} ${k}`).not.toContain(k);
      expect(atTier(false, () => mat(name).customProgramCacheKey()), name).not.toContain('-high');
      expect(atTier(true, () => mat(name).customProgramCacheKey()), name).toContain('-high');
    }
    expect(atTier(false, () => compiled(mat('markings-white')).fragmentShader)).not.toContain('vGround');
  });

  it('a tier change recompiles the patched materials once each way and rebuilds no mesh', () => {
    const geos = ['roads', 'sidewalks', 'ground-grass'].map((n) => mesh(n).geometry);
    const m = mat('roads');
    const v = m.version;
    city.ground.setDetail(!city.ground.detailHigh);
    city.ground.setDetail(!city.ground.detailHigh);
    expect(m.version).toBe(v + 2);
    city.ground.setDetail(city.ground.detailHigh);
    expect(m.version).toBe(v + 2);
    expect(['roads', 'sidewalks', 'ground-grass'].map((n) => mesh(n).geometry)).toEqual(geos);
  });
});

describe("the city's street detail stays off Les Collines County", () => {
  /** The oil at the stop lines, the trenches and the junction boxes' seams: the city variant's own. */
  const cityOnly = ['vRoadSide', 'oilEdge', 'trSeam', 'bseam'];

  it("the county's road and grass programs never take the city variant", () => {
    const county = atTier(true, () => compiled(mat('country-roads')).fragmentShader);
    for (const k of cityOnly) expect(county, k).not.toContain(k);
    const road = atTier(true, () => compiled(mat('roads')).fragmentShader);
    for (const k of cityOnly) expect(road, k).toContain(k);
    expect(atTier(true, () => mat('country-roads').customProgramCacheKey())).not.toContain('-city');
    expect(atTier(true, () => mat('roads').customProgramCacheKey())).toContain('-high-city');
    const grass = new Set<THREE.Material>();
    country.group.traverse((o) => {
      if (o instanceof THREE.Mesh && (o.material as THREE.Material).name === 'ground-grass') grass.add(o.material as THREE.Material);
    });
    expect(grass.size).toBeGreaterThan(0);
    for (const g of grass) expect(atTier(true, () => compiled(g).fragmentShader)).not.toContain('vLawn');
  });

  it("only the city's roads carry aRoadSide; segments +-1 by their direction, junction boxes 0 and marked by a negative w", () => {
    for (const m of meshes(country.group, 'country-roads')) expect(m.geometry.getAttribute('aRoadSide')).toBeUndefined();
    const geo = mesh('roads').geometry;
    const side = geo.getAttribute('aRoadSide');
    const g = geo.getAttribute('aGround');
    let boxes = 0;
    for (let i = 0; i < side.count; i++) {
      if (g.getW(i) < 0) {
        boxes++;
        expect(side.getX(i)).toBe(0);
      } else expect(Math.abs(side.getX(i))).toBe(1);
    }
    expect(boxes).toBe(W.roads.live.length * 4);
    // The county's pads and ribbons: w 0 (a pad, no lanes and no box) or a half width (a ribbon); never a box's mark.
    for (const m of meshes(country.group, 'country-roads')) {
      const a = m.geometry.getAttribute('aGround');
      for (let i = 0; i < a.count; i++) expect(a.getW(i)).toBeGreaterThanOrEqual(0);
    }
  });

  it("every street of the city carries a number, and no road of the county's does", () => {
    const g = mesh('roads').geometry.getAttribute('aGround');
    const want = new Set(W.layout.streets.map(roadW));
    const got = new Set<number>();
    for (let i = 0; i < g.count; i++) if (g.getW(i) > 0) got.add(g.getW(i));
    expect(got).toEqual(want);
    for (const w of want) expect(w).toBeGreaterThan(32);
    for (const m of meshes(country.group, 'country-roads')) {
      const a = m.geometry.getAttribute('aGround');
      for (let i = 0; i < a.count; i++) expect(a.getW(i)).toBeLessThan(32);
    }
    // Grit gathers by the gutters, which only they have.
    expect(atTier(false, () => compiled(mat('roads')).fragmentShader)).toContain('float grit = step( 0.5, roadId ) * ');
  });
});

describe('placement', () => {
  const roads = W.roads;

  it('a drain lies against the kerb and never under a crosswalk or a stop line', () => {
    let n = 0;
    roads.segments.forEach((s, si) => {
      const lo = s.vertical ? s.minZ : s.minX;
      const hi = s.vertical ? s.maxZ : s.maxX;
      for (const d of drainsOf(W.layout.streets[si]!)) {
        n++;
        const along = s.vertical ? d.z : d.x;
        const across = (s.vertical ? d.x : d.z) - s.line.pos;
        // Inside the road, its long side 3 cm from the kerb.
        expect(Math.abs(across) + DRAIN_HALF_SHORT).toBeLessThanOrEqual(s.line.width / 2);
        expect(s.line.width / 2 - (Math.abs(across) + DRAIN_HALF_SHORT)).toBeLessThan(0.1);
        // Clear of the zebra band and the stop line (CROSSWALK_W + 0.3, 0.45 wide) at both ends.
        const fromEnd = Math.min(along - lo, hi - along) - DRAIN_HALF_LONG;
        expect(fromEnd).toBeGreaterThan(CROSSWALK_W + 0.3 + 0.225);
      }
    });
    expect(n).toBe(roads.segments.length * 4);
  });

  it('oil gathers in the lanes coming in to a stop line (the half its paint spans), behind it, inside the lane', () => {
    // aRoadSide as the shader reads it: each segment vertex's, -1 on the vertical segments and 1 on the others.
    const geo = mesh('roads').geometry;
    const pos = geo.getAttribute('position');
    const g = geo.getAttribute('aGround');
    const side = geo.getAttribute('aRoadSide');
    // Votes of the vertices that fit the segment's own coordinates (a corner can coincide with another segment's).
    const sideAt = (s: (typeof roads.segments)[number]): number => {
      let votes = 0;
      for (let i = 0; i < pos.count; i++) {
        if (g.getW(i) <= 0) continue;
        const x = pos.getX(i);
        const z = pos.getZ(i);
        if (x >= s.minX - 1e-3 && x <= s.maxX + 1e-3 && z >= s.minZ - 1e-3 && z <= s.maxZ + 1e-3 && Math.abs((g.getW(i) % 32) - s.line.width / 2) < 1e-4 && Math.abs(g.getX(i) - ((s.vertical ? x : z) - s.line.pos)) < 1e-3 && Math.abs(g.getY(i) - ((s.vertical ? z : x) - (s.vertical ? s.minZ : s.minX))) < 1e-3) votes += side.getX(i);
      }
      return Math.sign(votes);
    };
    // The stop lines' paint (PAINT_STOP quads in the white markings): which half each covers at each end of a segment.
    const paint = mesh('markings-white').geometry;
    const pp = paint.getAttribute('position');
    const pa = paint.getAttribute('aGround');
    const stopHalf = (s: (typeof roads.segments)[number], atStart: boolean): number => {
      const at = atStart ? (s.vertical ? s.minZ : s.minX) + CROSSWALK_W + 0.3 : (s.vertical ? s.maxZ : s.maxX) - CROSSWALK_W - 0.3;
      let sum = 0;
      for (let i = 0; i < pp.count; i++) {
        if (pa.getW(i) !== PAINT_STOP) continue;
        const along = s.vertical ? pp.getZ(i) : pp.getX(i);
        const across = (s.vertical ? pp.getX(i) : pp.getZ(i)) - s.line.pos;
        if (Math.abs(along - at) < 0.3 && Math.abs(across) <= s.line.width / 2) sum += across;
      }
      return Math.sign(sum);
    };
    let blots = 0;
    for (const [k, s] of roads.segments.entries()) {
      const sd = sideAt(s);
      expect(sd).toBe(s.vertical ? -1 : 1);
      const len = s.vertical ? s.maxZ - s.minZ : s.maxX - s.minX;
      const half = { start: stopHalf(s, true), end: stopHalf(s, false) };
      for (const o of stopOils(segmentSeed(W.layout.streets[k]!), s.line.width / 2, sd)) {
        blots++;
        expect(Math.sign(o.across)).toBe(o.atStart ? half.start : half.end);
        const ext = 1 + OIL_FRAY;
        expect(o.e - o.re * ext).toBeGreaterThan(CROSSWALK_W + 0.3 + 0.225);
        expect(o.e + o.re * ext).toBeLessThan(len / 2 + 6.6);
        const laneC = LANE_W * (o.lane + 0.5);
        expect(Math.abs(Math.abs(o.across) - laneC) + o.ra * ext).toBeLessThan(LANE_W / 2);
      }
    }
    expect(blots).toBeGreaterThan(roads.segments.length * 4);
    expect(STOP_OIL_FIRST).toBeGreaterThan(CROSSWALK_W + 0.3 + 1.5);
  });

  it("a car park's bays mirror the layout's spots, the oil under each engine", () => {
    const lots = W.layout.ground.filter((g) => g.kind === 'parking');
    let bays = 0;
    let oiled = 0;
    for (const g of lots) {
      for (const b of lotBays(g.rect)) {
        bays++;
        if (lotOil(lotSeed(g.frame, g.rect), b.row, b.index).drawn) oiled++;
        // A layout spot LOT_ENGINE m behind the engine, facing it.
        const spot = W.layout.parking.find((p) => Math.hypot(p.x + Math.sin(p.heading) * LOT_ENGINE - b.x, p.z + Math.cos(p.heading) * LOT_ENGINE - b.z) < 1e-6);
        expect(spot, `${b.x},${b.z}`).toBeDefined();
      }
    }
    const inLots = W.layout.parking.filter((p) => lots.some((g) => p.x >= g.rect.minX && p.x <= g.rect.maxX && p.z >= g.rect.minZ && p.z <= g.rect.maxZ)).length;
    expect(bays).toBe(inLots);
    expect(oiled / bays).toBeGreaterThan(LOT_OIL_SHARE - 0.1);
    expect(oiled / bays).toBeLessThan(LOT_OIL_SHARE + 0.1);
    // Each lot's quad carries how far in from its sides it is.
    const a = mesh('ground-asphalt').geometry.getAttribute('aGround');
const p = mesh('ground-asphalt').geometry.getAttribute('position');
    for (let i = 0; i < a.count; i++) {
      const [x, z] = [p.getX(i), p.getZ(i)];
      expect(lots.some((g) => [x - g.rect.minX, g.rect.maxX - x, z - g.rect.minZ, g.rect.maxZ - z].every((d, k) => Math.abs(d - a.getComponent(i, k)) < 1e-3))).toBe(true);
    }
  });

  it("the paint carries where it lies on the road: a zebra bar's across, a stop line's across its lanes, a bay line's kind", () => {
    const a = mesh('markings-white').geometry.getAttribute('aGround');
    const kinds = new Set<number>();
    for (let i = 0; i < a.count; i++) {
      kinds.add(a.getW(i));
      expect(Math.abs(a.getZ(i))).toBeCloseTo(1, 3);
      expect(Math.abs(a.getX(i))).toBeLessThanOrEqual(a.getY(i) + 1e-4);
    }
    expect([...kinds].sort()).toEqual([0, PAINT_ZEBRA, PAINT_STOP]);
    const bay = mesh('parking-lines').geometry.getAttribute('aGround');
    for (let i = 0; i < bay.count; i++) expect(bay.getW(i)).toBe(PAINT_BAY);
  });

  it('the pit map is 1 at a grate, nothing PIT_REACH m past it, and under a megabyte for the city', () => {
    const grated = gratedTrees(W.layout, roads);
    const t = city.ground.uniforms.uGroundPits.value as THREE.DataTexture;
    const r = city.ground.uniforms.uGroundPitRect.value;
    expect(t.image.width * t.image.height).toBeLessThan(1.1e6);
    const data = t.image.data as Uint8Array;
    const at = (x: number, z: number) => data[Math.floor((z - r.y) / PIT_TEXEL) * t.image.width + Math.floor((x - r.x) / PIT_TEXEL)]!;
    for (const g of grated.slice(0, 50)) {
      expect(at(g.x, g.z)).toBe(255);
      expect(at(g.x + TREE_GRATE_HALF + PIT_REACH + 1.01, g.z)).toBeLessThan(255 * 0.5);
    }
  });
});

describe('the same pattern on every client', () => {
  it('the integer hash is exact and spread evenly', () => {
    expect(groundHash(0, 0, 0)).toBe(groundHash(0, 0, 0));
    expect(groundHash(-3, 7, 11)).not.toBe(groundHash(3, 7, 11));
    let sum = 0;
    const buckets = new Array(10).fill(0);
    for (let i = 0; i < 20000; i++) {
      const h = groundHash(i % 137 - 60, Math.floor(i / 137) - 70, 5);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
      sum += h;
      buckets[Math.floor(h * 10)]++;
    }
    expect(sum / 20000).toBeCloseTo(0.5, 1);
    for (const b of buckets) expect(Math.abs(b - 2000)).toBeLessThan(200);
  });

  it('two builds of the city carry the same detail attributes, and the detail reads no clock', () => {
    const again = new CityView(W);
    for (const [name, attr] of [['roads', 'aGround'], ['roads', 'aRoadSide'], ['ground-grass', 'aLawn'], ['ground-asphalt', 'aLot'], ['ground-asphalt', 'aGround'], ['markings-white', 'aGround'], ['sidewalks', 'aGround']] as const) {
      const a = mesh(name).geometry.getAttribute(attr).array;
      const b = meshes(again.group, name)[0]!.geometry.getAttribute(attr).array;
      expect(Array.from(b), `${name} ${attr}`).toEqual(Array.from(a));
    }
    expect(Array.from((again.ground.uniforms.uGroundPits.value as THREE.DataTexture).image.data as Uint8Array)).toEqual(Array.from((city.ground.uniforms.uGroundPits.value as THREE.DataTexture).image.data as Uint8Array));
    for (const name of ['roads', 'sidewalks', 'ground-grass', 'ground-plaza', 'ground-asphalt', 'markings-white']) {
      const fs = atTier(true, () => compiled(mat(name)).fragmentShader);
      const detail = fs.slice(fs.indexOf('float gpx'));
      for (const k of ['uWetTime', 'uTime', 'random']) expect(detail.slice(0, detail.indexOf('float wetK')), `${name} ${k}`).not.toContain(k);
    }
    expect(pitMapData([{ x: 1.5, z: 1.5 }], 0.6, 0, 0, 4, 4)).toEqual(pitMapData([{ x: 1.5, z: 1.5 }], 0.6, 0, 0, 4, 4));
  });
});

describe('mown stripes', () => {
  it('turn over with the view without a step where the camera stands level with them', () => {
    for (let v = -1; v < 1; v += 0.001) expect(Math.abs(stripeSheen(v + 0.001) - stripeSheen(v))).toBeLessThan(0.002);
    // And still hold their contrast seen at a slant.
    expect(Math.abs(stripeSheen(0.3))).toBeGreaterThan(0.07);
    expect(Math.abs(stripeSheen(1))).toBeLessThan(0.2);
    expect(atTier(true, () => compiled(mat('ground-grass')).fragmentShader)).toContain('vec3 toEye = cameraPosition - vGroundPos');
    expect(atTier(true, () => compiled(mat('ground-grass')).fragmentShader)).not.toContain('sign( view )');
  });
});

describe('the dark strip along a wall', () => {
  it("lies on the blocks' pavements, not down the quays nor along the city's outer ring", () => {
    const geo = mesh('sidewalks').geometry;
    const pos = geo.getAttribute('position');
    const a = geo.getAttribute('aGround');
    const ix = geo.index!;
    const b = W.layout.bounds;
    let blocks = 0;
    let quays = 0;
    let ring = 0;
    for (let i = 0; i < ix.count; i += 3) {
      const v = [0, 1, 2].map((k) => ix.getX(i + k));
      const { pad, walled } = decodeKerb(a.getW(v[0]!));
      if (pad) continue;
      const x = v.reduce((n, k) => n + pos.getX(k) / 3, 0);
      const z = v.reduce((n, k) => n + pos.getZ(k) / 3, 0);
      const inBlock = W.layout.blocks.some((k) => x > k.rect.minX && x < k.rect.maxX && z > k.rect.minZ && z < k.rect.maxZ);
      expect(walled, `${x},${z}`).toBe(inBlock);
      if (inBlock) blocks++;
      else if (x < b.cityMinX || x > b.cityMaxX || z < b.cityMinZ || z > b.cityMaxZ) ring++;
      else quays++;
    }
    expect(blocks).toBeGreaterThan(100);
    expect(quays).toBeGreaterThan(4);
    expect(ring).toBeGreaterThan(4);
    expect(atTier(true, () => compiled(mat('sidewalks')).fragmentShader)).toContain('pad ? 0.0 : walled');
  });
});

describe('verges', () => {
  it('fray only on the footpath side, by at most LAWN_OVERHANG', () => {
    const geo = mesh('ground-grass').geometry;
    const [pos, edge, lawn] = ['position', 'aGround', 'aLawn'].map((k) => geo.getAttribute(k)!);
    const verges = vergesOf(W.layout);
    let near = 0;
    let far = 0;
    for (let i = 0; i < pos!.count; i++) {
      if (Math.max(lawn!.getX(i), lawn!.getY(i), lawn!.getZ(i), lawn!.getW(i)) >= 0) continue;
      const v = verges.find((q) => q.contains(pos!.getX(i), pos!.getZ(i), LAWN_OVERHANG + 1e-3))!;
      const f = Math.min(edge!.getX(i), edge!.getY(i), edge!.getZ(i), edge!.getW(i));
      if (v.line.near(pos!.getX(i), pos!.getZ(i)).right > VERGE_TO - 0.01) {
        expect(f).toBeCloseTo(-LAWN_OVERHANG, 4);
        far++;
      } else {
        expect(f).toBeGreaterThan(0.99);
        near++;
      }
    }
    expect(near).toBe(verges.length * 2);
    expect(far).toBe(verges.length * 2);
  });
});

describe('worn corners', () => {
  it('are a park lawn\'s corners that a path meets, never a yard\'s', () => {
    const geo = mesh('ground-grass').geometry;
    const a = geo.getAttribute('aLawnPaths');
    const lawn = geo.getAttribute('aLawn');
    const pos = geo.getAttribute('position');
    let worn = 0;
    let bare = 0;
    for (const g of W.layout.ground.filter((q) => (q.kind === 'grass' || q.kind === 'yard') && !parkOf(groundPlan(W.layout), q))) {
      const corners = lawnPathCorners(g.rect, W.layout.ground);
      const [w, d] = [g.rect.maxX - g.rect.minX, g.rect.maxZ - g.rect.minZ];
      let i = 0;
      while (i < lawn.count && !(Math.abs(pos.getX(i) - lawn.getX(i) - g.rect.minX) < 1e-3 && Math.abs(pos.getZ(i) - lawn.getZ(i) - g.rect.minZ) < 1e-3 && Math.abs(lawn.getX(i) + lawn.getY(i) - w) < 1e-3 && Math.abs(lawn.getZ(i) + lawn.getW(i) - d) < 1e-3)) i++;
      expect(i).toBeLessThan(lawn.count);
      const got = [0, 1, 2, 3].map((k) => Math.floor(a.getX(i) / 2 ** k) % 2);
      expect(got).toEqual(g.kind === 'grass' ? corners : [0, 0, 0, 0]);
      // Which way the plan's x runs in the world.
      expect([a.getY(i), a.getZ(i)]).toEqual([1, -0]);
      if (g.kind === 'grass') for (const c of corners) c ? worn++ : bare++;
    }
    expect(worn).toBeGreaterThan(0);
    expect(bare).toBeGreaterThan(0);
    expect(lawnPathCorners({ minX: 0, minZ: 0, maxX: 20, maxZ: 20 }, [{ kind: 'plaza', rect: { minX: 20.5, minZ: -5, maxX: 25, maxZ: 3 } }])).toEqual([0, 1, 0, 0]);
    expect(atTier(true, () => compiled(mat('ground-grass')).fragmentShader)).toContain('path * worn');
  });
});

describe('patterns that must not repeat along a line', () => {
  const data = cloudNoiseData();
  const noise = (u: number, v: number): number => {
    const S = CLOUD_NOISE_SIZE;
    const tx = u * S - 0.5;
    const ty = v * S - 0.5;
    const x0 = Math.floor(tx);
    const y0 = Math.floor(ty);
    const fx = tx - x0;
    const fy = ty - y0;
    const at = (i: number, j: number) => data[(((j % S) + S) % S) * S + (((i % S) + S) % S)]! / 255;
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  };
  /** The mean difference between a pattern and itself \`lag\` m along z, over lines 200 m long. */
  const differs = (f: (x: number, z: number) => number, lag: number): number => {
    let sum = 0;
    let n = 0;
    for (let x = 0; x < 8; x++) {
      for (let z = 0; z < 200; z += 0.13) {
        sum += Math.abs(f(400 + x * 0.3, z) - f(400 + x * 0.3, z + lag));
        n++;
      }
    }
    return sum / n;
  };

  it('the wrack along the shore', () => {
    const f = (x: number, z: number) => wrackWeed(noise, x, z);
    expect(differs(f, 1 / WRACK.scale)).toBeGreaterThan(0.6 * differs(f, 0.9));
    // No echo further along either (turned 3-4-5, it came back every 8.3 m).
    for (const lag of [8.34, 9.52, 15.86, 16.68, 25.4]) expect(differs(f, lag), `${lag} m`).toBeGreaterThan(0.75 * differs(f, 100.37));
    expect(atTier(true, () => compiled(mat('beach')).fragmentShader)).not.toContain('gN( gp * 0.6 + 0.47 )');
  });

describe('the two halves of a road', () => {
  it('carry different streaks: no noise is read at a distance folded across the centre line', () => {
    for (const name of ['roads', 'country-roads']) {
      const fs = atTier(true, () => compiled(mat(name)).fragmentShader);
      const reads = fs.match(/gN\([^;]*;/g)!;
      expect(reads.length).toBeGreaterThan(5);
      for (const r of reads) expect(r, r).not.toMatch(/\b(ca|sa|ra|ba)\b/);
    }
  });
});

  it('the lawn\'s clumps, 2.44 m apart', () => {
    const f = (x: number, z: number) => lawnClump(noise, x, z);
    expect(differs(f, 1 / 0.41)).toBeGreaterThan(0.6 * differs(f, 0.9));
    expect(atTier(true, () => compiled(mat('ground-grass')).fragmentShader)).toContain('vec2( m1, m2 )');
  });
});

describe('the streets\' seeds', () => {
  it('differ between the streets along x and along z', () => {
    const along = new Set(W.layout.streets.filter((s) => !s.line.vertical).map(segmentSeed));
    const across = W.layout.streets.filter((s) => s.line.vertical).map(segmentSeed);
    for (const s of across) expect(along.has(s)).toBe(false);
    expect(atTier(true, () => compiled(mat('roads')).fragmentShader)).toContain('40009.0 * step( vRoadSide');
    // Every street's place leaves its number above 0.
    for (const s of W.layout.streets) expect(roadW(s)).toBeGreaterThan(32 * (ROAD_SEED_LIFT / 2));
  });
});

describe('footprint trails', () => {
  it('each step to their own beat and end where their walker stopped', () => {
    const drawn = Array.from({ length: 80 }, (_, i) => beachTrail(i - 40)).filter((t) => t.drawn);
    expect(new Set(drawn.map((t) => Math.round(t.reach))).size).toBeGreaterThan(8);
    expect(new Set(drawn.map((t) => Math.round((t.shift % 0.68) * 20))).size).toBeGreaterThan(5);
    const fs = atTier(true, () => compiled(mat('beach')).fragmentShader);
    expect(fs).toContain('gp.x + z0 * 3.1');
    expect(fs).toContain('vec3( zc, 123.0, 0.0 )');
  });
});

describe("the alligator cracking's net", () => {
  it('is not worked out where its mask is too faint to see', () => {
    expect(atTier(true, () => compiled(mat('roads')).fragmentShader)).toContain('allig > 0.01');
  });
});

describe('worn paint', () => {
  it('keeps most of a zebra bar under the wheels: chips, not speckle all over', () => {
    // The shader's chipMean, the share gone once the chips are smaller than a pixel.
    const gone = (wear: number) => {
      const t = Math.max(0, Math.min(1, (wear - 0.24) / 0.52));
      return t * t * (3 - 2 * t);
    };
    expect(gone(PAINT_WEAR.base + PAINT_WEAR.wheel)).toBeLessThan(0.25);
    expect(gone(PAINT_WEAR.base + PAINT_WEAR.wheel)).toBeGreaterThan(0.08);
    expect(gone(PAINT_WEAR.base + PAINT_WEAR.edge + PAINT_WEAR.wheel)).toBeLessThan(0.55);
  });
});
