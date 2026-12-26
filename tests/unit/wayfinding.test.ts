import { describe, expect, it } from 'vitest';
import { makeRayHit } from '../../src/world/colliders';
import { LANE_W } from '../../src/world/constants';
import { BRIDGE, CAUSEWAY, CAUSEWAY_NAME, COUNTY_JUNCTIONS } from '../../src/world/country';
import { BOARD, wayfinding, type Destination } from '../../src/world/country/wayfinding';
import { worldX, worldZ } from '../../src/world/frame';
import { nearestOnLine, pointAt } from '../../src/world/outline';
import { laneRight } from '../../src/world/roads';
import { world } from './helpers';

describe('Wayfinding across Les Collines', () => {
  const w = world();
  const roads = w.roads;
  const signs = wayfinding(w.layout.country.roads);

  it('follows the GPS route from both city crossings and all nine western junction approaches', () => {
    const destinations: Record<Destination, [number, number]> = {
      'Cedar Harbour': [-2540, 116],
      'Lake Collines': [-2020, -450],
      'Saint-Azur': [-470, 268],
      Southgate: [-470, 268],
      'Dry Creek': [-840, -268],
    };
    const approaches = new Set<number>();
    for (const { frame, rows, metres } of signs) {
      let { lane } = roads.nearestLane(frame.x, frame.z);
      // Follow each bend (Southgate and the lake) to the next actual turn.
      while (roads.isBend(roads.nodes[lane.to]!)) lane = lane.turns.find((t) => t.legal)!.to;
      approaches.add(lane.id);
      const junction = roads.nodes[lane.to]!;
      expect(Math.abs(Math.hypot(frame.x - junction.x, frame.z - junction.z) - metres)).toBeLessThan(2);
      const turns = roads.lanesBetween(lane.from, lane.to).flatMap((l) => l.turns.filter((t) => t.legal));
      // Dry Creek is a crossroads. Its board names the two through destinations,
      // leaving the local farm turn-offs to the town. Each T shows both exits.
      if (junction.x === COUNTY_JUNCTIONS.drycreek[0] && junction.z === COUNTY_JUNCTIONS.drycreek[1]) {
        expect(rows).toEqual([['Cedar Harbour', 'straight'], ['Lake Collines', 'straight']]);
      } else expect(new Set(rows.map(([, turn]) => turn))).toEqual(new Set(turns.map((t) => t.kind)));
      for (const [to, turn] of rows) {
        const target = roads.nearestNode(...destinations[to]);
        const next = roads.findRoute(lane.to, target.id, lane.from)![1];
        expect(turns.find((t) => t.to.to === next)?.kind, to).toBe(turn);
      }
    }
    expect(approaches.size).toBe(11);
  });

  it('puts a westbound guide on the causeway and one beyond the south bridge', () => {
    const north = signs.find(s => s.crossing === 'Dry Creek')!;
    const south = signs.find(s => s.crossing === 'Creek Road')!;
    expect(roads.nearestLane(north.frame.x, north.frame.z).lane.line.name).toBe(CAUSEWAY_NAME);
    expect(north.frame.x).toBeGreaterThan(CAUSEWAY.minX);
    expect(north.frame.x).toBeLessThan(CAUSEWAY.maxX);
    for (const x of north.posts) {
      expect(worldZ(north.frame, x, BOARD.postZ) - 0.13).toBeGreaterThan(CAUSEWAY.minZ);
    }
    expect(south.frame.x).toBeLessThan(BRIDGE.minX);
    expect(south.frame.x - COUNTY_JUNCTIONS.creek[0]).toBeGreaterThanOrEqual(70);
    expect(south.rows).toEqual([['Cedar Harbour', 'straight'], ['Dry Creek', 'right']]);
  });

  it('faces the right lane with both rows visible on the approach, including around the bends', () => {
    for (const { frame: f } of signs) {
      const { lane } = roads.nearestLane(f.x, f.z);
      const line = w.layout.country.roads.find((r) => r.name === lane.line.name)!.pts;
      const { s } = nearestOnLine(line, f.x, f.z);
      const p = pointAt(line, s);
      const dir = Math.sign(p.dx * lane.dx + p.dz * lane.dz);
      for (const distance of [20, 40, 70]) {
        const a = pointAt(line, s - distance * dir);
        const offset = dir * LANE_W * (lane.index + 0.5);
        const x = a.x - a.dz * offset;
        const z = a.z + a.dx * offset;
        expect(((x - f.x) * f.sin + (z - f.z) * f.cos) / Math.hypot(x - f.x, z - f.z)).toBeGreaterThan(0.94);
        for (const u of [-3, 0, 3]) {
          for (const y of [BOARD.bottom + 0.1, BOARD.bottom + BOARD.height - 0.1]) {
            expect(w.lineOfSight(x, w.groundHeight(x, z) + 2, z, worldX(f, u, 0.1), y, worldZ(f, u, 0.1))).toBe(true);
          }
        }
      }
    }
  });

  it('keeps the causeway lamp shafts out of the lettering at driving distance', () => {
    // Ordinary lineOfSight ignores lamps. From the two westbound lanes, check
    // the width occupied by the names, including the middle of each word.
    const { frame } = signs.find(s => s.crossing === 'Dry Creek')!;
    const hit = makeRayHit();
    for (const lane of [0, 1]) for (const d of [16, 25, 35, 45, 55, 65, 70]) {
      const x = frame.x + d;
      const z = COUNTY_JUNCTIONS.drycreek[1] - LANE_W * (lane + 0.5);
      for (let u = -2; u <= 2; u += 0.25) {
        const dx = worldX(frame, u, 0.05) - x, dz = worldZ(frame, u, 0.05) - z;
        const len = Math.hypot(dx, dz);
        expect(w.grid.raycast(x, 3, z, dx / len, 0, dz / len, len, hit, c => c.tag === 'lamp')).toBe(false);
      }
    }
  });

  it('leaves the lanes, shoulders and space between the posts open, with solid posts and panels', () => {
    for (const { frame: f, posts } of signs) {
      const { lane } = roads.nearestLane(f.x, f.z);
      for (const edge of [-BOARD.width / 2, BOARD.width / 2]) {
        expect(laneRight(lane, worldX(f, edge, 0), worldZ(f, edge, 0))).toBeGreaterThan(LANE_W / 2 + 1.2);
      }
      // No existing lamp, rock, tree or utility pole shares the panel's footprint.
      const radius = BOARD.width / 2 + 0.5;
      const solids: string[] = [];
      w.grid.query(f.x - radius, f.z - radius, f.x + radius, f.z + radius, (c) => solids.push(c.tag));
      expect(solids.sort()).toEqual(['pillar', 'pillar', 'wall', 'wall']);
      for (const u of posts) {
        const x = worldX(f, u, BOARD.postZ);
        const z = worldZ(f, u, BOARD.postZ);
        expect(w.groundHeight(x, z)).toBe(0);
        expect(w.isFree(x, z, 0.3)).toBe(false);
      }
      expect(w.isFree(f.x, f.z, 0.4)).toBe(true);
      const y = BOARD.bottom + 1;
      expect(w.lineOfSight(f.x - f.sin, y, f.z - f.cos, f.x + f.sin, y, f.z + f.cos)).toBe(false);
    }
  });
});
