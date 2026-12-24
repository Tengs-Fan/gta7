// What the yards behind the rows are for (StreetPlan.courts): a ball court in a fence, a row of garages before the residents'
// bays, drying lines and garden plots on the lawns, bins with a loading place. Each is a module on ground that is free for all
// of it; the beds and trees (yards.ts) take what is left. render/city/courts.ts draws them, wedges.ts lays them.

import { CURB_H } from './constants';
import { frameAt, planRect, toWorld, type Frame, type PlanRect } from './frame';
import { hashInts, type CityLayout, type Rect } from './layout';
import type { Free } from './yards';

export type CourtUse = 'ball' | 'garages' | 'lines' | 'plots' | 'bins';

export interface Court {
  use: CourtUse;
  /** Its plan: x along it, its middle at (0, 0); garages open towards +z, bins and their loading place too. */
  frame: Frame;
  /** Its size along x and z (m). */
  w: number;
  d: number;
  seed: number;
}

/** A ball court's fence, its gate and its height; a garage; the drying posts; a plot; the bins' pen and how many stand in it (m). */
export const BALL = { w: 16.4, d: 10, high: 3.2, gate: 1.5, pole: 6.75 } as const;
export const UNIT = { w: 3, d: 5.6, high: 2.55 } as const;
export const LINES = { w: 8.4, d: 3.4, high: 2.05 } as const;
export const PLOTS = { w: 8.4, d: 4.2, n: 5, long: 3.4, wide: 1.15, high: 0.3 } as const;
export const BINS = { w: 8.6, d: 5.4, pen: 4.6, deep: 1.7, high: 1.35 } as const;
/** The narrowest yard (m) anything is laid in; a car park's bays reach this far in from their edge, and a lane is this wide. */
const LEAST = 11;
const BAYS = 5.9;
const LANE = 6;

/** The modules on one patch of ground. */
export function courtsOn(frame: Frame, r: Rect, kind: CityLayout['ground'][number]['kind'], free: Free): Court[] {
  const [w, d] = [r.maxX - r.minX, r.maxZ - r.minZ];
  const [long, short] = [Math.max(w, d), Math.min(w, d)];
  if (short < LEAST || (kind !== 'grass' && kind !== 'plaza' && kind !== 'parking')) return [];
  const mid = toWorld(frame, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2);
  // x along the patch, z across it.
  const lie = frameAt(0, 0, mid.x, mid.z, w >= d ? frame.rot : frame.rot - Math.PI / 2);
  const seed = hashInts(Math.round(mid.x * 4), Math.round(mid.z * 4), 0xc0a7);
  const out: Court[] = [];
  const clear = (a: number, b: number, cw: number, cd: number, off: number): boolean => {
    if (Math.abs(a) + cw / 2 > long / 2 - 0.3 || Math.abs(b) + cd / 2 > short / 2 - 0.3) return false;
    for (const q of out) {
      const p = { x: lie.cos * (q.frame.x - mid.x) - lie.sin * (q.frame.z - mid.z), z: lie.sin * (q.frame.x - mid.x) + lie.cos * (q.frame.z - mid.z) };
      if (Math.abs(p.x - a) < (q.w + cw) / 2 + 1.2 && Math.abs(p.z - b) < (q.d + cd) / 2 + 1.2) return false;
    }
    for (let x = -cw / 2; x <= cw / 2 + 0.01; x += cw / Math.ceil(cw)) {
      for (let z = -cd / 2; z <= cd / 2 + 0.01; z += cd / Math.ceil(cd)) {
        const p = toWorld(lie, a + x, b + z);
        if (!free(p.x, p.z, 0.4, off)) return false;
      }
    }
    return true;
  };
  /** Puts a module at the first place along the patch it fits, from its middle outwards. */
  const put = (use: CourtUse, cw: number, cd: number, off: number, across: readonly number[], back = false): boolean => {
    for (let k = 0; k * 0.5 < long / 2; k++) {
      for (const a of k ? [-k * 0.5, k * 0.5] : [0]) {
        for (const b of across) {
          if (!clear(a, b, cw, cd, off)) continue;
          const p = toWorld(lie, a, b);
          out.push({ use, frame: frameAt(0, 0, p.x, p.z, lie.rot + (back || (use === 'bins' && b > 0) ? Math.PI : 0)), w: cw, d: cd, seed: hashInts(seed, out.length, 0x77) });
          return true;
        }
      }
    }
    return false;
  };
  const edge = (cd: number, by: number) => short / 2 - cd / 2 - by;
  const roll = seed % 100;
  if (kind === 'grass') {
    for (let k = 0; k < Math.min(4, Math.floor(long / 9)); k++) {
      const lines = (k + seed) % 2 === 0;
      const m = lines ? LINES : PLOTS;
      put(lines ? 'lines' : 'plots', m.w, m.d, 1.4, [edge(m.d, 0.8) * (k % 4 < 2 ? 1 : -1), 0]);
    }
  } else if (kind === 'plaza') {
    if (roll >= 45 || !put('ball', BALL.w, BALL.d, 0.8, [0, edge(BALL.d, 0.5), -edge(BALL.d, 0.5)])) {
      if (roll < 80) put('bins', BINS.w, BINS.d, 1.6, [-edge(BINS.d, 0.5), edge(BINS.d, 0.5)]);
    }
  } else if (roll < 70 && short >= BAYS + LANE + UNIT.d + 0.4 && short <= 22) {
    // The residents' bays lie along one side (layout.ts makeParkingLot), garages along the other.
    const side = w >= d ? 1 : -1;
    for (let n = Math.min(8, Math.floor((long - 1) / UNIT.w)); n >= 3; n--) {
      if (put('garages', n * UNIT.w, UNIT.d, 0.6, [side * edge(UNIT.d, 0.35)], side > 0)) break;
    }
  } else put('bins', BINS.w, BINS.d, 1.6, [0]);
  return out;
}

export interface CourtSolid {
  rect: PlanRect;
  y1: number;
  tag: 'rock' | 'building';
}

/** What of a court stops bodies. */
export function courtSolids(c: Court): CourtSolid[] {
  const { use, frame, w, d } = c;
  const box = (x0: number, z0: number, x1: number, z1: number, high: number, tag: CourtSolid['tag'] = 'rock'): CourtSolid => ({ rect: planRect(frame, { minX: x0, minZ: z0, maxX: x1, maxZ: z1 }), y1: CURB_H + high, tag });
  const t = 0.06;
  const l = courtLamp(c);
  const post = box(l.x - t, l.z - t, l.x + t, l.z + t, 3.5);
  switch (use) {
    case 'ball': {
      const g = -w / 2 + 0.6 + BALL.gate;
      return [
        box(-w / 2, -d / 2 - t, w / 2, -d / 2 + t, BALL.high), box(-w / 2 - t, -d / 2, -w / 2 + t, d / 2, BALL.high), box(w / 2 - t, -d / 2, w / 2 + t, d / 2, BALL.high),
        box(-w / 2, d / 2 - t, -w / 2 + 0.6, d / 2 + t, BALL.high), box(g, d / 2 - t, w / 2, d / 2 + t, BALL.high),
        ...[-1, 1].map((k) => box(k * BALL.pole - 0.12, -0.12, k * BALL.pole + 0.12, 0.12, 3.2)),
      ];
    }
    case 'garages': return [box(-w / 2, -d / 2, w / 2, d / 2, UNIT.high, 'building')];
    case 'lines': return [post, ...[-1, 1].map((k) => box(k * (w / 2 - 0.1) - 0.07, -0.07, k * (w / 2 - 0.1) + 0.07, 0.07, LINES.high))];
    case 'plots': return [post, ...plotRects(w).map((r) => box(r.minX, r.minZ, r.maxX, r.maxZ, PLOTS.high))];
    case 'bins': return [post, box(-w / 2, -d / 2, -w / 2 + BINS.pen, -d / 2 + 0.2, BINS.high + 0.25), box(-w / 2 + 0.25, -d / 2 + 0.3, -w / 2 + BINS.pen - 0.25, -d / 2 + BINS.deep, BINS.high), box(w / 2 - 1.5, -d / 2 + 0.2, w / 2 - 0.2, -d / 2 + 1.3, 1)];
  }
}

/** Each court's lamp: on the ball court's fence, over the garages' doors, and on a post of its own behind the lines, the plots and by the bins. Where its post stands in the court's plan and from what height (m); it hangs out towards +z. */
export function courtLamp({ use, w, d }: Court): { x: number; z: number; foot: number } {
  switch (use) {
    case 'ball': return { x: 0, z: -d / 2, foot: 0 };
    case 'garages': return { x: 0, z: d / 2 - 0.05, foot: UNIT.high };
    case 'bins': return { x: -w / 2 + BINS.pen + 0.2, z: -d / 2 + 0.1, foot: 0 };
    default: return { x: 0, z: -d / 2 + 0.05, foot: 0 };
  }
}

/** The garden plots side by side, across the module. */
export function plotRects(w: number): Rect[] {
  const { n, long, wide } = PLOTS;
  return Array.from({ length: n }, (_, i) => {
    const x = -w / 2 + ((i + 0.5) * w) / n;
    return { minX: x - wide / 2, minZ: -long / 2, maxX: x + wide / 2, maxZ: long / 2 };
  });
}
