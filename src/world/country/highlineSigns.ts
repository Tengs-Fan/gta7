// Trailhead maps, a pair of starters, finish stakes and the ochre waymarks.
import type { StaticGrid } from '../colliders';
import { frameAt, type Frame } from '../frame';
import { mkRect } from '../layout';
import type { StaticWorld } from '../staticWorld';
import { HIGHLINE_FINISH, HIGHLINE_LENGTH, HIGHLINE_START, highlinePoint, highlineSpot } from './highline';

export type HighlineMark = 'park' | 'pass' | 'start' | 'finish' | 'blaze' | 'coast' | 'road';
export interface HighlinePost {
  frame: Frame;
  y: number;
  mark: HighlineMark;
}

const MAP_HALF = 1.29;
export const MAP_SUPPORT = 0.91;
export const HIGHLINE_BOARD = mkRect(-MAP_HALF, -0.14, MAP_HALF, 0.14);

export function highlinePosts(world: StaticWorld): HighlinePost[] {
  const out: HighlinePost[] = [];
  const post = (at: number, side: number, mark: HighlineMark, lookFrom: number) => {
    const { x, z } = highlineSpot(at, side);
    const eye = highlinePoint(lookFrom);
    const angle = Math.atan2(eye.x - x, eye.z - z);
    out.push({ mark, frame: frameAt(0, 0, x, z, angle), y: world.groundHeight(x, z) });
  };

  post(11, -4.48, 'park', -2);
  post(HIGHLINE_LENGTH - 13, -4.62, 'pass', HIGHLINE_LENGTH + 1);
  for (const side of [-1, 1]) {
    post(HIGHLINE_START, side * 2.91, 'start', HIGHLINE_START + 18);
    post(HIGHLINE_FINISH, side * 2.87, 'finish', HIGHLINE_FINISH + 21);
  }
  post(43, 3.22, 'coast', 60);
  post(HIGHLINE_LENGTH - 54, -3.31, 'road', HIGHLINE_LENGTH - 72);
  for (const [s, side] of [[66, 1], [94, 1], [133, 1], [170, -1], [202, 1], [248, -1],
    [282, -1], [314, 1], [353, -1], [389, 1], [432, 1], [466, -1], [505, -1], [548, 1]] as const) {
    post(s, side * 3.35, 'blaze', s + 16);
  }
  return out;
}

export function highlineColliders(world: StaticWorld, grid: StaticGrid): void {
  for (const { frame, mark, y } of highlinePosts(world)) {
    if (mark === 'park' || mark === 'pass') {
      for (const x of [-MAP_SUPPORT, MAP_SUPPORT]) grid.addPlanBox(frame, mkRect(x - 0.1, -0.1, x + 0.1, 0.1), y - 0.35, y + 2.25, 'pillar');
      grid.addPlanBox(frame, HIGHLINE_BOARD, y + 0.76, y + 2.33, 'wall');
    } else {
      const h = mark === 'blaze' ? 1.18 : mark === 'start' || mark === 'finish' ? 1.45 : 1.93;
      grid.addCircle(frame.x, frame.z, 0.094, y - 0.16, y + h, 'pillar');
    }
  }
}
