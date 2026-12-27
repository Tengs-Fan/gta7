// Corrugated rails, reflector posts, signs and benches used on both mountain roads.
// Positions are shared by the static collision grid, the mesh and the headlights.
import type { V3 } from '../../core/math';
import type { StaticGrid } from '../colliders';
import { frameAt, worldX, worldZ, type Frame } from '../frame';
import { mkRect } from '../layout';

export type Side = 1 | -1;
export type RoadPost = V3 & { heading: number; prop?: number };
export interface Guardrail {
  side: Side;
  posts: RoadPost[];
}

export const RAIL_TOP = 0.82;
const POST_SPACING = 3.1;

export type RoadSpans = readonly [side: Side, from: number, to: number][];
export interface Roadside {
  rails: Guardrail[];
  delineators: RoadPost[];
  signs: RoadSign[];
  benches: { frame: Frame; y: number }[];
  bumpers: { frame: Frame; y: number }[];
  foot: (face: SignFace, x: number, z: number) => number;
}

export function guardrails(spans: RoadSpans, offset: number, shoulder: (s: number, offset: number) => RoadPost): Guardrail[] {
  return spans.map(([side, a, b]) => {
    const count = Math.ceil((b - a) / POST_SPACING);
    const posts = Array.from({ length: count + 1 }, (_, i) => {
      // Turn both blunt ends away from traffic.
      const flare = i === 0 || i === count ? 0.46 : 0;
      return shoulder(a + (b - a) * i / count, side * (offset + flare));
    });
    return { side, posts };
  });
}

const gateway = { width: 4.1, height: 1.65, bottom: 0.96 };
const guide = { width: 3.5, height: 1.42, bottom: 1.44 };
const lookout = { width: 2.75, height: 1.05, bottom: 1.36 };
const panorama = { width: 3, height: 0.69, bottom: 0.66 };
const chevron = { width: 0.66, height: 0.84, bottom: 1.13 };
const warning = { width: 1.26, height: 1.85, bottom: 1.25 };
const jump = { width: 1.18, height: 1.04, bottom: 1.22 };
export const SIGN_SIZES = {
  ravenLeft: guide, ravenRight: guide, uphill: guide, downhill: guide, lodge: guide,
  welcome: gateway, crown: gateway, opal: panorama, opalLeft: lookout, opalRight: lookout, grade13: warning,
  bluffLeft: lookout, bluffRight: lookout, pointLeft: lookout, pointRight: lookout,
  orca: panorama, sunrise: panorama,
  turnLeft: warning, turnRight: warning, grade: warning,
  left: chevron, right: chevron, jumpLeft: jump, jumpRight: jump,
  limit: { width: 0.81, height: 1.08, bottom: 1.37 },
  distance: { width: 2.65, height: 0.9, bottom: 1.42 },
} as const;
export type SignFace = keyof typeof SIGN_SIZES;
export interface RoadSign {
  prop?: number;
  face: SignFace;
  back?: SignFace;
  frame: Frame;
  y: number;
}

export function signPosts(face: SignFace): number[] {
  const { width } = SIGN_SIZES[face];
  return width > 2 ? [-0.31 * width, 0.31 * width] : [0];
}

export function addRoadsideColliders(grid: StaticGrid, road: Roadside): void {
  for (const { posts } of road.rails) for (let i = 1; i < posts.length; i++) {
    const a = posts[i - 1]!, b = posts[i]!;
    const dx = b.x - a.x, dz = b.z - a.z;
    const f = frameAt(0, 0, (a.x + b.x) / 2, (a.z + b.z) / 2, Math.atan2(dx, dz));
    const half = Math.hypot(dx, dz) / 2 + 0.03;
    grid.addPlanBox(f, mkRect(-0.17, -half, 0.17, half), Math.min(a.y, b.y) - 0.02, Math.max(a.y, b.y) + RAIL_TOP, 'wall');
  }
  for (const { face, frame, y, prop = -1 } of road.signs) {
    const { width, bottom, height } = SIGN_SIZES[face];
    const top = y + bottom + height;
    for (const x of signPosts(face)) {
      const px = worldX(frame, x, 0), pz = worldZ(frame, x, 0);
      const ground = road.foot(face, px, pz);
      grid.addCircle(px, pz, width > 2 ? 0.11 : 0.062, ground - 0.1, top, 'pillar', prop, prop >= 0);
    }
    grid.addPlanBox(frame, mkRect(-width / 2, -0.06, width / 2, 0.12), y + bottom, top, 'wall', prop, prop >= 0);
  }
  for (const { frame, y } of road.bumpers) {
    grid.addPlanBox(frame, mkRect(-1.12, -0.13, 1.12, 0.13), y - 0.08, y + 0.34, 'wall');
  }
  for (const { frame, y } of road.benches) {
    grid.addPlanBox(frame, mkRect(-1.18, -0.35, 1.18, 0.34), y - 0.1, y + 0.92, 'wall');
  }
}
