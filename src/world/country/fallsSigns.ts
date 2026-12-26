// Station and side are measured walking from the lookout to the falls.
import type { StaticGrid } from '../colliders';
import { frameAt } from '../frame';
import { mkRect } from '../layout';
import { crownGround } from './crown';
import { FALLS_SPAN, FALLS_START, FALLS_TRAIL } from './fallsWalk';
import { OPAL_TRAIL, PLUNGE_START } from './opalTrail';

const trailhead = 5;
const fork = FALLS_START + FALLS_SPAN + 10;
const back = FALLS_TRAIL.length - 7;
const metres = (n: number) => Math.round(n / 5) * 5 + ' m';
export const SIGN_DISTANCE = {
  bridge: metres(FALLS_START - trailhead), falls: metres(FALLS_TRAIL.length - trailhead),
  bend: metres(FALLS_TRAIL.length - fork), lookout: metres(back),
};
// Clockwise from straight ahead, as seen by a walker facing each panel.
export const SIGN_ARROW = { board: -Math.PI / 5, falls: Math.PI / 2, lookout: Math.PI / 3 };

function panel(half: number, bottom: number, top: number, timber: number, feet: number[]) {
  // The folded cap shelters both faces. At the bend its uphill corner is at shoulder height.
  const cap = mkRect(-half - 0.054, -timber - 0.086, half + 0.054, timber - 0.014);
  return { half, bottom, top, timber, feet, cap };
}
export const TRAIL_BOARD = panel(1.52, 0.84, 2.06, 0.24, [-1.17, 1.17]);
export const POINTER = panel(0.91, 1.21, 1.79, 0.19, [0]);
export const BLAZE_HEIGHT = 1.28;

type TrailSign = 'board' | 'falls' | 'lookout' | 'blaze' | 'up' | 'down' | 'rescue' | 'clock';

function post<K extends TrailSign>(kind: K, s: number, side: number, from: number | { x: number; z: number }, path = FALLS_TRAIL) {
  const p = path.point(s);
  const x = p.x - p.dz * side, z = p.z + p.dx * side;
  const eye = typeof from === 'number' ? path.point(from) : from;
  const frame = frameAt(0, 0, x, z, Math.atan2(eye.x - x, eye.z - z));
  return { frame, kind, s, y: crownGround(x, z) };
}

export function fallsSigns() {
  return [
    post('board', trailhead, 3.84, -14),
    post('blaze', 20, -2.56, 8),
    post('blaze', 33, 2.56, 21),
    post('blaze', 46, -2.56, 34),
    post('blaze', 57, 2.56, 45),
    post('falls', fork, -3.36, fork - 13),
    post('lookout', back, 3.30, FALLS_TRAIL.length),
  ];
}

const water = 6, bay = OPAL_TRAIL.length - 6;
export const LAKE_ARROWS = { up: -Math.PI / 2, down: Math.PI / 3 };
export const LAKE_DISTANCE = { up: metres(OPAL_TRAIL.length - water), down: metres(bay - 4.5) };

// Daymark on the southern lip of the inlet. Face it between the falls
// and the centre of the lake so either approach sees the orange triangle.
export const RESCUE_POST = { frame: frameAt(0, 0, -2531.8, 37.75, 2.03), height: 4.8, lens: 0.22 };

export function lakeSigns() {
  const { frame } = RESCUE_POST;
  // Angle the time board off the line to leave the walk from the road
  // through the centre gap in the parking bumpers clear.
  const clock = frameAt(0, 0, PLUNGE_START.x - 2.75, PLUNGE_START.z - 3.25, Math.atan2(2.75, 3.25));
  const signs = [
    { frame: clock, kind: 'clock' as const, s: 0, y: crownGround(clock.x, clock.z) },
    post('up', water, 3.2, -7, OPAL_TRAIL),
    post('down', bay, 3.2, { x: -2593, z: 28 }, OPAL_TRAIL),
    { kind: 'rescue' as const, s: 11, frame, y: crownGround(frame.x, frame.z) },
  ];
  const blazes = [19, 32, 45, 60, 76, 91, 104, 118, 133, 148, 163, 176, 190, 203];
  return [...signs, ...blazes.map((s, i) => post('blaze', s, (i % 2 ? 1 : -1) * 2.38, s - 8, OPAL_TRAIL))];
}

export type TrailPost = ReturnType<typeof post>;

export function addFallsSigns(grid: StaticGrid, signs: TrailPost[] = fallsSigns()): void {
  for (const { frame, y, kind } of signs) {
    if (kind === 'rescue') {
      grid.addPlanBox(frame, mkRect(-0.16, -0.16, 0.16, 0.16), y - 0.72, y + RESCUE_POST.height, 'pillar');
      grid.addPlanBox(frame, mkRect(-0.48, 0.16, 0.48, 0.38), y + 0.86, y + 1.81, 'wall');
      grid.addPlanBox(frame, mkRect(-0.93, 0.16, 0.93, 0.24), y + 2.36, y + 4.0, 'wall');
      continue;
    }
    if (kind === 'blaze') {
      grid.addPlanBox(frame, mkRect(-0.09, -0.09, 0.09, 0.09), y - 0.4, y + BLAZE_HEIGHT, 'pillar');
      continue;
    }
    const main = kind === 'board' || kind === 'clock';
    const { feet, half, bottom, top, timber, cap } = main ? TRAIL_BOARD : POINTER;
    const r = timber / 2;
    for (const x of feet) {
      grid.addPlanBox(frame, mkRect(x - r, -timber, x + r, 0), y - 0.55, y + top, 'pillar');
    }
    grid.addPlanBox(frame, mkRect(-half, 0, half, main ? 0.21 : 0.13), y + bottom, y + top, 'wall');
    grid.addPlanBox(frame, cap, y + top, y + top + 0.1, 'wall');
  }
}
