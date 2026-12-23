// The street's ground detail, render-only: grass verges in front of the house lots, tactile pads where the crossings land,
// cast-iron grates round the sidewalk trees, the kerbs of the quays and the county roads' mouths (render/city/verges.ts,
// ground.ts, roads.ts, surfaces.ts). They stay on the drawn sidewalks, clear of the walking lines, the crossings and one
// another, and the tyres roar on a verge as on any lawn.

import { describe, expect, it } from 'vitest';
import { quayKerbs, TACTILE_TO, tactilePads } from '../../src/render/city/ground';
import { gratedTrees, TREE_GRATE_HALF, treeGrate } from '../../src/render/city/roads';
import { blockRound, kerbOf, type Band } from '../../src/render/city/shapes';
import { decodeKerb, kerbCode, KERB_DECODE_GLSL } from '../../src/render/city/surfaces';
import { KERBSTONE_W, softGroundAt, VERGE_FROM, VERGE_TO, vergesOf } from '../../src/render/city/verges';
import { GeoBuilder } from '../../src/render/geo';
import { CROSSWALK_W, CURB_H, PED_INSET, SIDEWALK_W } from '../../src/world/constants';
import { inPlanRect } from '../../src/world/frame';
import { mkRect, rectContains, rectsMinus, rectsOverlap, waterAt, type Rect } from '../../src/world/layout';
import { world } from './helpers';

/** The middle of a band, and its corners. */
const middle = (b: Band) => b.at((b.to - b.from) / 2, (b.near + b.far) / 2);
const ends = (b: Band) => [0, b.to - b.from].flatMap((a) => [b.at(a, b.near), b.at(a, b.far)]);

describe('grass verges', () => {
  const layout = world().layout;
  const verges = vergesOf(layout);

  it('run in front of the house lots of Hillcrest and Westside, between the kerbstones and the footpath', () => {
    expect(verges.length).toBeGreaterThan(100);
    const districts = new Set<string>();
    for (const v of verges) {
      const m = middle(v);
      const b = blockRound(layout, m.x, m.z)!;
      expect(b, JSON.stringify(m)).toBeTruthy();
      expect(v.line).toBe(kerbOf(b));
      districts.add(b.district);
      // The strip's near face is VERGE_FROM from the kerb, its far face VERGE_TO: the kerbstones stay paved.
      expect([v.near, v.far]).toEqual([VERGE_FROM, VERGE_TO]);
      for (const p of ends(v)) expect(v.line.near(p.x, p.z).right).toBeGreaterThanOrEqual(VERGE_FROM - 1e-6);
      // A yard lies behind it, across the sidewalk, all along.
      for (const along of [0.5, (v.to - v.from) / 2, v.to - v.from - 0.5]) {
        const q = v.at(along, SIDEWALK_W + 0.5);
        expect(layout.ground.some((g) => g.kind === 'yard' && inPlanRect(g.frame, g.rect, q.x, q.z)), JSON.stringify(q)).toBe(true);
      }
    }
    expect([...districts].sort()).toEqual(['hillcrest', 'westside']);
  });

  it('leave the walking lines and the crossings paved', () => {
    // People walk PED_INSET in from the kerb; half a body's width stays on the footpath.
    expect(VERGE_TO).toBeLessThanOrEqual(PED_INSET - 0.3);
    for (const v of verges) {
      const leg = v.line.legs().find((l) => v.from >= l.from && v.to <= l.to)!;
      expect(Math.min(v.from - leg.from, leg.to - v.to)).toBeGreaterThanOrEqual(CROSSWALK_W);
    }
    // No two verges overlap (neighbouring lots' verges meet end to end).
    for (const a of verges) for (const c of verges) if (a !== c && a.line === c.line) expect(Math.min(a.to, c.to) - Math.max(a.from, c.from)).toBeLessThan(1e-6);
  });
});

describe('tree grates', () => {
  const w = world();
  const layout = w.layout;
  const grated = gratedTrees(layout, w.roads);
  const verges = vergesOf(layout);
  const pads = tactilePads(layout, w.roads);

  it('sit under every sidewalk tree whose grate fits behind the kerbstones, outside a verge and clear of the tactile pads', () => {
    expect(grated.length).toBeGreaterThan(150);
    for (const t of grated) {
      const d = kerbOf(blockRound(layout, t.x, t.z)!).near(t.x, t.z).right;
      expect(d - TREE_GRATE_HALF).toBeGreaterThanOrEqual(KERBSTONE_W);
      expect(d + TREE_GRATE_HALF).toBeLessThanOrEqual(SIDEWALK_W);
      expect(verges.some((v) => v.contains(t.x, t.z))).toBe(false);
      // A grate and a pad are both a centimetre over the paving: they must never share ground.
      expect(pads.some((p) => p.contains(t.x, t.z, TREE_GRATE_HALF - 1e-6))).toBe(false);
      expect(layout.props.some((p) => (p.kind === 'tree' || p.kind === 'palm') && p.x === t.x && p.z === t.z)).toBe(true);
    }
    // Every other sidewalk tree is left out for one of those reasons, none for another.
    for (const p of layout.props) {
      if (p.kind !== 'tree' && p.kind !== 'palm') continue;
      const b = blockRound(layout, p.x, p.z);
      if (!b || grated.some((t) => t.x === p.x && t.z === p.z)) continue;
      const d = kerbOf(b).near(p.x, p.z).right;
      const reason = d - TREE_GRATE_HALF < KERBSTONE_W || d + TREE_GRATE_HALF > SIDEWALK_W || verges.some((v) => v.contains(p.x, p.z)) || pads.some((t) => t.contains(p.x, p.z, TREE_GRATE_HALF));
      expect(reason, `${p.kind} at ${p.x},${p.z}`).toBe(true);
    }
    // Hillcrest's street trees stand in its verges.
    const hill = layout.props.filter((p) => p.kind === 'tree' && blockRound(layout, p.x, p.z)?.district === 'hillcrest' && kerbOf(blockRound(layout, p.x, p.z)!).near(p.x, p.z).right < 2);
    expect(hill.filter((p) => verges.some((v) => v.contains(p.x, p.z))).length).toBeGreaterThan(hill.length / 2);
  });

  it('keep clear of the lamps, hydrants, benches and bins beside them', () => {
    for (const t of grated) {
      for (const p of layout.props) {
        if (p.kind !== 'lamp' && p.kind !== 'hydrant' && p.kind !== 'bench' && p.kind !== 'bin') continue;
        expect(Math.max(Math.abs(p.x - t.x), Math.abs(p.z - t.z)), `${p.kind} at ${p.x},${p.z}`).toBeGreaterThan(TREE_GRATE_HALF + 0.2);
      }
    }
  });

  it('are 17 flush quads within the grate, above the paving', () => {
    const g = new GeoBuilder(true);
    treeGrate(g, { x: 10, z: -4, dir: { x: 1, z: 0 } }, CURB_H);
    const geo = g.build();
    expect(geo.index!.count / 6).toBe(17);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      expect(Math.abs(pos.getX(i) - 10)).toBeLessThanOrEqual(TREE_GRATE_HALF + 1e-6);
      expect(Math.abs(pos.getZ(i) + 4)).toBeLessThanOrEqual(TREE_GRATE_HALF + 1e-6);
      expect(pos.getY(i) - CURB_H).toBeGreaterThanOrEqual(0.009 - 1e-6);
      expect(pos.getY(i) - CURB_H).toBeLessThanOrEqual(0.0125);
    }
  });
});

describe('tactile pads', () => {
  const w = world();
  const layout = w.layout;
  const pads = tactilePads(layout, w.roads);
  const verges = vergesOf(layout);

  it('lie behind the kerbstones at both ends of the zebra crossings, on a sidewalk that is drawn', () => {
    // Drawn sidewalk: a block's ring, or the promenade's ring outside the city short of the water and the county roads' mouths.
    const b = layout.bounds;
    const ring = rectsMinus(
      [
        mkRect(b.cityMinX - SIDEWALK_W, b.cityMinZ - SIDEWALK_W, b.cityMaxX + SIDEWALK_W, b.cityMinZ),
        mkRect(b.cityMinX - SIDEWALK_W, b.cityMaxZ, b.cityMaxX + SIDEWALK_W, b.cityMaxZ + SIDEWALK_W),
        mkRect(b.cityMinX - SIDEWALK_W, b.cityMinZ, b.cityMinX, b.cityMaxZ),
        mkRect(b.cityMaxX, b.cityMinZ, b.cityMaxX + SIDEWALK_W, b.cityMaxZ),
      ],
      [...layout.water.flatMap((wt) => wt.rects), ...w.roads.mouths],
    );
    const drawn = (x: number, z: number) =>
      (blockRound(layout, x, z) !== null && kerbOf(blockRound(layout, x, z)!).near(x, z).right <= SIDEWALK_W) || (ring.some((r) => rectContains(r, x, z)) && !waterAt(layout, x, z));
    for (const p of pads) for (const { x, z } of ends(p)) expect(drawn(x, z), `${x},${z}`).toBe(true);
    let crossings = 0;
    for (const n of w.roads.gridNodes) crossings += n.neighbors.filter((k) => k >= 0 && k < w.roads.gridNodeCount).length;
    // Most crossings land on two sidewalks; a bridge's or the sea's side has none.
    expect(pads.length).toBeGreaterThan(crossings * 1.5);
    expect(pads.length).toBeLessThanOrEqual(crossings * 2);
    for (const p of pads) {
      // Across: from just behind the kerbstones to TACTILE_TO; along: the crossing's width, short of its ends.
      expect(p.near).toBeGreaterThan(KERBSTONE_W);
      expect(p.far).toBe(TACTILE_TO);
      expect(p.to - p.from).toBeCloseTo(CROSSWALK_W - 0.8, 6);
      // On a block's sidewalk or the promenade ring, never in a verge.
      const m = middle(p);
      expect(verges.some((v) => v.contains(m.x, m.z))).toBe(false);
    }
  });
});

describe('what the sidewalk shader reads of a piece of paving', () => {
  it('is packed into one number and decoded on the CPU as the shader decodes it', () => {
    for (const bit of ['mod( code, 2.0 )', 'floor( code / 2.0 )', 'floor( code / 4.0 )', 'floor( code / 8.0 )']) expect(KERB_DECODE_GLSL).toContain(bit);
    for (const seed of [0, 5, 687]) for (const into of [true, false]) for (const walled of [true, false]) for (const pad of [true, false]) {
      const c = { seed, into, walled, pad };
      expect(decodeKerb(kerbCode(c))).toEqual(c);
      // To a float32 varying's error.
      expect(decodeKerb(kerbCode(c) + 0.01)).toEqual(c);
      expect(decodeKerb(kerbCode(c) - 0.01)).toEqual(c);
    }
  });
});

describe('quays and mouths', () => {
  const w = world();
  const layout = w.layout;
  const roads = w.roads;
  const roadRects: Rect[] = [...roads.segments, ...roads.live.map((nd) => mkRect(nd.x - nd.halfX, nd.z - nd.halfZ, nd.x + nd.halfX, nd.z + nd.halfZ))];

  it("a quay's kerbs are its sides along a road, not those at the water or another strip", () => {
    const b = layout.bounds;
    const paved = [...roadRects, ...layout.blocks.map((bl) => bl.rect)];
    let kerbs = 0;
    let far = 0;
    for (const wt of layout.water) {
      const inside = wt.area.map((r) => mkRect(Math.max(r.minX, b.cityMinX), Math.max(r.minZ, b.cityMinZ), Math.min(r.maxX, b.cityMaxX), Math.min(r.maxZ, b.cityMaxZ)));
      for (const r of rectsMinus(inside, [...wt.rects, ...paved])) {
        const k = quayKerbs(r, roadRects);
        const beyond = [
          mkRect(r.minX - 0.05, r.minZ + 0.05, r.minX, r.maxZ - 0.05),
          mkRect(r.minX + 0.05, r.minZ - 0.05, r.maxX - 0.05, r.minZ),
          mkRect(r.maxX, r.minZ + 0.05, r.maxX + 0.05, r.maxZ - 0.05),
          mkRect(r.minX + 0.05, r.maxZ, r.maxX - 0.05, r.maxZ + 0.05),
        ];
        beyond.forEach((o, i) => {
          const road = roadRects.some((q) => rectsOverlap(q, o));
          expect(k[i], `${JSON.stringify(r)}`).toBe(road);
          if (road) kerbs++;
          else far++;
        });
      }
    }
    expect(kerbs).toBeGreaterThan(5);
    expect(far).toBeGreaterThan(kerbs);
  });

  it("a county road's mouth runs through the promenade: no tactile pad lands in one", () => {
    const pads = tactilePads(layout, roads);
    expect(roads.mouths.length).toBeGreaterThan(0);
    for (const m of roads.mouths) for (const p of pads) for (const e of ends(p)) expect(rectContains(m, e.x, e.z)).toBe(false);
  });
});

describe('tyres on the verges', () => {
  const layout = world().layout;

  it('roar as on a lawn on every verge, and as on paving on the footpath beside it', () => {
    for (const v of vergesOf(layout)) {
      const c = middle(v);
      expect(softGroundAt(layout, c.x, c.z)).toBe(true);
      // The footpath half a metre past the verge's outer face is paving.
      const f = v.at((v.to - v.from) / 2, VERGE_TO + 0.5);
      expect(softGroundAt(layout, f.x, f.z), `${f.x},${f.z}`).toBe(false);
    }
  });
});
