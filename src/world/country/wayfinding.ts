// One advance board per approach. Distances are along the centreline to the junction,
// including the bend coming up from Southgate. The signed route uses the short (south)
// side of Valley Loop between Coyote Pass and the Narrows.
import { LANE_W } from '../constants';
import { frameAt, worldX, worldZ, type Frame } from '../frame';
import { mkRect } from '../layout';
import { lineLength, nearestOnLine, pointAt } from '../outline';
import type { StaticWorld } from '../staticWorld';
import { HARBOUR } from './harbour';
import { CAUSEWAY_NAME, COUNTY_JUNCTIONS, LAKE_NAME, type CountryRoad } from './index';

export const BOARD = { width: 6.3, height: 2.4, bottom: 2.1, tabWidth: 4.5, tabHeight: 0.6, posts: [-1.9, 1.9], postZ: -0.19 };

export type Destination = typeof HARBOUR | typeof LAKE_NAME | 'Saint-Azur' | 'Southgate' | 'Dry Creek';
type Route = [to: Destination, turn: 'left' | 'right' | 'straight'];

export interface Guide {
  frame: Frame;
  posts: readonly number[];
  crossing: string;
  metres: number;
  rows: [Route, Route];
}

export function wayfinding(roads: readonly CountryRoad[]): Guide[] {
  const road = (name: string) => roads.find((r) => r.name === name)!;
  const causeway = road(CAUSEWAY_NAME);
  const highway = road('Collines Highway');
  const pass = road('Coyote Pass Road');
  const loop = road('Valley Loop');
  const pacific = road('Pacific Way');
  const coyote = nearestOnLine(highway.pts, ...COUNTY_JUNCTIONS.coyote).s;
  const creek = nearestOnLine(highway.pts, ...COUNTY_JUNCTIONS.creek).s;
  const narrows = nearestOnLine(loop.pts, pacific.pts.at(-2)!, pacific.pts.at(-1)!).s;
  const signs: Guide[] = [];

  function approach(r: CountryRoad, at: number, dir: 1 | -1, metres: number, crossing: string, first: Route, second: Route): void {
    const s = at - dir * metres;
    const p = pointAt(r.pts, s);
    // Right shoulder, clear of the bollards. Aim across the bend at the approaching lane.
    // Maple's six-metre verge ends at the water. Bring its posts closer together to
    // keep both footings in the grass and the near edge clear of the shoulder.
    const offset = dir * (r.width / 2 + (r === causeway ? 4.4 : 4.8));
    const x = p.x - p.dz * offset;
    const z = p.z + p.dx * offset;
    const eye = pointAt(r.pts, s - dir * 32);
    const lane = dir * LANE_W * (r.lanes - 0.5);
    const rot = Math.atan2(eye.x - eye.dz * lane - x, eye.z + eye.dx * lane - z);
    signs.push({ frame: frameAt(0, 0, x, z, rot), posts: r === causeway ? [-1.3, 1.3] : BOARD.posts, crossing, metres, rows: [first, second] });
  }

  approach(highway, coyote, 1, 90, 'Coyote Pass', [HARBOUR, 'right'], ['Southgate', 'straight']);
  approach(highway, coyote, -1, 70, 'Coyote Pass', [HARBOUR, 'left'], ['Dry Creek', 'straight']);
  approach(pass, 0, -1, 70, 'Collines Hwy', ['Dry Creek', 'left'], ['Saint-Azur', 'right']);

  approach(pass, lineLength(pass.pts), 1, 60, 'Valley Loop', [HARBOUR, 'left'], [LAKE_NAME, 'right']);
  approach(loop, 0, -1, 70, 'Coyote Pass', ['Saint-Azur', 'right'], [LAKE_NAME, 'straight']);
  approach(loop, lineLength(loop.pts), 1, 80, 'Coyote Pass', ['Saint-Azur', 'left'], [HARBOUR, 'straight']);

  approach(loop, narrows, 1, 70, 'Pacific Way', [HARBOUR, 'left'], [LAKE_NAME, 'straight']);
  approach(loop, narrows, -1, 70, 'Pacific Way', [HARBOUR, 'right'], ['Saint-Azur', 'straight']);
  approach(pacific, lineLength(pacific.pts), 1, 60, 'Valley Loop', ['Saint-Azur', 'right'], [LAKE_NAME, 'left']);

  // From the city, either crossing leads out west. Both long-distance routes on
  // Maple continue straight through Dry Creek. The south bridge has no verge,
  // so the first guide stands beyond the arch, on the approach to Creek Road.
  // Before Maple's first lamp so the sign is readable from Harbor Boulevard.
  approach(causeway, lineLength(causeway.pts), 1, 320, 'Dry Creek', [HARBOUR, 'straight'], [LAKE_NAME, 'straight']);
  approach(highway, creek, -1, 80, 'Creek Road', [HARBOUR, 'straight'], ['Dry Creek', 'right']);
  return signs;
}

export function addWayfindingColliders(world: StaticWorld): void {
  const { width, height, bottom, tabWidth, tabHeight, postZ } = BOARD;
  const top = bottom + height;
  for (const { frame, posts } of wayfinding(world.layout.country.roads)) {
    for (const x of posts) world.grid.addCircle(worldX(frame, x, postZ), worldZ(frame, x, postZ), 0.13, 0, top, 'pillar');
    world.grid.addPlanBox(frame, mkRect(-width / 2, -0.1, width / 2, 0.05), bottom, top, 'wall');
    world.grid.addPlanBox(frame, mkRect(-tabWidth / 2, -0.1, tabWidth / 2, 0.05), top, top + tabHeight, 'wall');
  }
}
