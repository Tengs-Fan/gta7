import { describe, expect, it } from 'vitest';
import { LANE_W } from '../../src/world/constants';
import { BOARD, wayfinding, type Destination } from '../../src/world/country/wayfinding';
import { worldX, worldZ } from '../../src/world/frame';
import { nearestOnLine, pointAt } from '../../src/world/outline';
import { laneRight } from '../../src/world/roads';
import { world } from './helpers';

describe('Wayfinding across Les Collines', () => {
  const w = world();
  const roads = w.roads;
  const signs = wayfinding(w.layout.country.roads);

  it('signs both legal exits on all three approaches to each junction, following the GPS route', () => {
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
      expect(new Set(rows.map(([, turn]) => turn))).toEqual(new Set(turns.map((t) => t.kind)));
      for (const [to, turn] of rows) {
        const target = roads.nearestNode(...destinations[to]);
        const next = roads.findRoute(lane.to, target.id, lane.from)![1];
        expect(turns.find((t) => t.to.to === next)?.kind, to).toBe(turn);
      }
    }
    expect(approaches.size).toBe(9);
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

  it('leaves the lanes, shoulders and space between the posts open, with solid posts and panels', () => {
    for (const { frame: f } of signs) {
      const { lane } = roads.nearestLane(f.x, f.z);
      for (const edge of [-BOARD.width / 2, BOARD.width / 2]) {
        expect(laneRight(lane, worldX(f, edge, 0), worldZ(f, edge, 0))).toBeGreaterThan(LANE_W / 2 + 1.2);
      }
      // No existing lamp, rock, tree or utility pole shares the panel's footprint.
      const radius = BOARD.width / 2 + 0.5;
      const solids: string[] = [];
      w.grid.query(f.x - radius, f.z - radius, f.x + radius, f.z + radius, (c) => solids.push(c.tag));
      expect(solids.sort()).toEqual(['pillar', 'pillar', 'wall', 'wall']);
      for (const u of BOARD.posts) {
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
