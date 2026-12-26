// Station and side are measured walking from the lookout to the falls.
import type { StaticGrid } from '../colliders';
import { frameAt } from '../frame';
import { mkRect } from '../layout';
import { crownGround } from './crown';
import { FALLS_SPAN, FALLS_START, FALLS_TRAIL } from './fallsWalk';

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

function post(kind: 'board' | 'falls' | 'lookout' | 'blaze', s: number, side: number, from: number) {
  const p = FALLS_TRAIL.point(s);
  const x = p.x - p.dz * side, z = p.z + p.dx * side;
  const eye = FALLS_TRAIL.point(from);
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

export function addFallsSigns(grid: StaticGrid): void {
  for (const { frame, y, kind } of fallsSigns()) {
    if (kind === 'blaze') {
      grid.addPlanBox(frame, mkRect(-0.09, -0.09, 0.09, 0.09), y - 0.4, y + BLAZE_HEIGHT, 'pillar');
      continue;
    }
    const main = kind === 'board';
    const { feet, half, bottom, top, timber, cap } = main ? TRAIL_BOARD : POINTER;
    const r = timber / 2;
    for (const x of feet) {
      grid.addPlanBox(frame, mkRect(x - r, -timber, x + r, 0), y - 0.55, y + top, 'pillar');
    }
    grid.addPlanBox(frame, mkRect(-half, 0, half, main ? 0.21 : 0.13), y + bottom, y + top, 'wall');
    grid.addPlanBox(frame, cap, y + top, y + top + 0.1, 'wall');
  }
}
