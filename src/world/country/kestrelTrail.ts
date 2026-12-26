// The red posts start behind Kestrel Lodge. Stations are measured along the
// walking line, including the first crossing of Switchback Road.
import type { V3 } from '../../core/math';
import type { StaticGrid } from '../colliders';
import { frameAt, type Frame } from '../frame';
import { mkRect } from '../layout';
import { lineLength, pointsOn } from '../outline';
import { kestrelGround } from './kestrel';
import { KESTREL_TRAIL, SUMMIT } from './kestrelRoute';

export const TRAIL_METRES = lineLength(KESTREL_TRAIL);
const at = pointsOn(KESTREL_TRAIL);
const { x, y, z } = SUMMIT;

// Leave the centre clear for the survey disc, with room to stand on either
// side of it. The interpretation table and telescope face over the south rim.
export const KESTREL_CAIRN = frameAt(0, 0, x - 1.8, z - 5.35, 0.67);
export const KESTREL_BENCH = frameAt(0, 0, x - 6.28, z - 0.86, 1.13);
export const KESTREL_TABLE = frameAt(0, 0, x - 3.89, z + 4.86, Math.PI + 0.56);
const pivot = { x: x + 1.4, y: y + 1.47, z: z + 6.6 };

/** Both public instruments put the eye 18 cm ahead of the objective, along the moving head's local +Z. */
export function scopeLens(origin: V3, heading: number, pitch: number): V3 {
  const reach = 0.64 * Math.cos(pitch);
  return {
    x: origin.x + Math.sin(heading) * reach,
    y: origin.y + Math.sin(pitch) * 0.64,
    z: origin.z + Math.cos(heading) * reach,
  };
}

export function kestrelLens(heading: number, pitch: number): V3 {
  return scopeLens(pivot, heading, pitch);
}

// Initial view down the channel, framing Kestrel Bridge and the headland beyond.
const heading = 0.146, pitch = -0.214;
export const KESTREL_SCOPE = { x: pivot.x, y, z: pivot.z, pivot, heading, pitch, lens: kestrelLens(heading, pitch) };

const stake = { width: 0.17, bottom: 0, height: 1.44 };
const distance = { width: 0.66, bottom: 1.08, height: 0.39 };
export const TRAIL_BOARDS = {
  stake, finger: { width: 1.4, bottom: 1.12, height: 0.48 },
  map: { width: 2.04, bottom: 0.81, height: 1.19 },
  '150': distance, '100': distance, '50': distance,
} as const;

export interface TrailPost {
  s: number;
  frame: Frame;
  y: number;
  board: keyof typeof TRAIL_BOARDS;
}

export function kestrelTrailPosts(): TrailPost[] {
  function post(s: number, offset: number, board: TrailPost['board'] = 'stake'): TrailPost {
    const p = at(s);
    const a = at(Math.max(0, s - 6)), b = at(Math.min(TRAIL_METRES, s + 6));
    const yaw = board === 'finger' ? 0.93 : Math.atan2(a.x - b.x, a.z - b.z);
    const x = p.x + Math.cos(yaw) * offset, z = p.z - Math.sin(yaw) * offset;
    return { s, frame: frameAt(0, 0, x, z, yaw), y: kestrelGround(x, z), board };
  }
  // Positive offsets are on the right going uphill. Put the turn markers
  // on the outside of the two sharp reversals, clear of the inside shortcuts.
  return [
    post(0.3, -2.71, 'finger'), post(19.2, 3.18, 'map'), post(27.8, 2.16),
    post(TRAIL_METRES - 150, -2.22, '150'), post(54, 2.04), post(66, -2.04),
    post(78, 2.04), post(85, -2.04), post(TRAIL_METRES - 100, -2.22, '100'),
    post(99, 2.04), post(110, -2.04), post(120.47, 2.18), post(129, -2.04),
    post(TRAIL_METRES - 50, 2.22, '50'), post(153, -2.04), post(165, 2.04), post(177, -2.04),
  ];
}

export function addKestrelTrailColliders(grid: StaticGrid): void {
  for (const { frame, board, y } of kestrelTrailPosts()) {
    const { width, bottom, height } = TRAIL_BOARDS[board];
    const half = width / 2;
    if (board === 'map') {
      for (const x of [-0.75, 0.75]) grid.addPlanBox(frame, mkRect(x - 0.085, -0.085, x + 0.085, 0.085), y - 0.12, y + 2.16, 'wall');
    } else {
      grid.addCircle(frame.x, frame.z, 0.105, y - 0.12, y + height + bottom + (board === 'stake' ? 0 : 0.16), 'pillar');
    }
    if (board !== 'stake') grid.addPlanBox(frame, mkRect(-half, -0.13, half, 0.13), y + bottom, y + bottom + height, 'wall');
  }
  grid.addPlanBox(KESTREL_BENCH, mkRect(-1.42, -0.57, 1.42, 0.49), y, y + 1.05, 'wall');
  grid.addPlanBox(KESTREL_TABLE, mkRect(-1.68, -0.44, 1.68, 0.44), y, y + 1.19, 'wall');
  grid.addCircle(KESTREL_CAIRN.x, KESTREL_CAIRN.z, 0.84, y, y + 1.46, 'pillar');
  grid.addCircle(KESTREL_CAIRN.x, KESTREL_CAIRN.z, 0.27, y + 1.46, y + 2.58, 'pillar');
  grid.addPlanBox(KESTREL_CAIRN, mkRect(-1.73, -0.36, 1.73, 0.4), y + 2.47, y + 2.9, 'wall');
  addScopeColliders(grid, KESTREL_SCOPE);
}

export function addScopeColliders(grid: StaticGrid, { x, y, z, pivot }: typeof KESTREL_SCOPE): void {
  grid.addCircle(x, z, 0.19, y, pivot.y - 0.17, 'pillar');
  grid.addCircle(x, z, 0.36, pivot.y - 0.21, pivot.y + 0.31, 'pillar');
}
