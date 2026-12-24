// What stands in the yards behind a bent block's rows where they are wide open: raised beds with trees and benches in the
// paved courts, more bays either side of such beds in the middle of the big car parks, and trees and bushes on the lawns.
// They are beds, trees and seats of the wedges (wedges.ts), so they are drawn, planted and solid with those.

import { toWorld, type Frame } from './frame';
import { hashInts, type CityLayout, type Rect } from './layout';
import type { WedgeBed } from './wedges';

/** Whether a spot has `by` m free all round it, and stands `off` m clear of any building. */
export type Free = (x: number, z: number, by: number, off: number) => boolean;

export interface Yard {
  beds: WedgeBed[];
  trees: Array<{ x: number; z: number; seed: number }>;
  bushes: Array<{ x: number; z: number; seed: number }>;
  seats: Array<{ kind: 'bench' | 'bin' | 'lamp'; x: number; z: number; rot: number }>;
  bays: Array<{ x: number; z: number; heading: number }>;
}

/** The narrowest court (m) that gets anything, and a lawn. */
const COURT = 11;
const LAWN = 11;
/** An island's depth (m), its lengths, the longest first, and the way between two. */
const DEEP = 2.4;
const RUNS = [8, 5];
const GAP = 4;
/** Paving (m) between a court's rows of islands, and from its edges to them. */
const APART = 10.5;
const EDGE = 3;
/** Clear of the buildings (m): their back doors open on the court. */
const OFF = 3;
/** A car park's bays along its edges reach this far in (m), a lane is this wide, a bay this long and wide. */
const EDGE_BAYS = 5.8;
const LANE = 6.2;
const BAY = 5;
const BAY_W = 3.2;

/** What comes on one patch of open ground. */
export function yardOn(frame: Frame, r: Rect, kind: CityLayout['ground'][number]['kind'], step: number, free: Free): Yard {
  const out: Yard = { beds: [], trees: [], bushes: [], seats: [], bays: [] };
  const [w, d] = [r.maxX - r.minX, r.maxZ - r.minZ];
  const [long, short] = [Math.max(w, d), Math.min(w, d)];
  const [cx, cz] = [(r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2];
  /** `a` m along the patch's long axis from its middle and `b` across it, in the world. */
  const at = (a: number, b: number) => (w >= d ? toWorld(frame, cx + a, cz + b) : toWorld(frame, cx - b, cz + a));
  const o = at(0, 0);
  /** The world's direction across the patch. */
  const across = { x: at(0, 1).x - o.x, z: at(0, 1).z - o.z };
  const seedAt = (a: number, b: number) => hashInts(Math.round((o.x + a) * 4), Math.round((o.z + b) * 4), 0x4a2d);

  if (kind === 'yard' || kind === 'dirt') return out; // (A house's own lot, planted with it; the docks' yards stay bare.)
  if (kind === 'grass') {
    if (short < LAWN) return out;
    for (let a = -long / 2 + 2.5; a < long / 2 - 2; a += 5) {
      for (let b = -short / 2 + 2.5; b < short / 2 - 2; b += 5) {
        const seed = seedAt(a, b);
        if (seed % 100 < 30) continue;
        const p = at(a + ((seed >>> 7) % 100) / 40 - 1.25, b + ((seed >>> 14) % 100) / 40 - 1.25);
        if (seed % 3 === 0) {
          if (free(p.x, p.z, 1, 1)) out.bushes.push({ ...p, seed });
        } else if (free(p.x, p.z, 1.2, 2.6)) out.trees.push({ ...p, seed });
      }
    }
    return out;
  }
  if (short < COURT) return out;

  const parking = kind === 'parking';
  // A car park's islands stand between two rows of bays, or alone down the middle where only one lane fits either side.
  const inner = short - 2 * EDGE_BAYS - LANE;
  const module = DEEP + 2 * BAY + 1 + LANE;
  const n = parking ? Math.floor(inner / module) : Math.floor((short - 2 * EDGE - DEEP) / APART) + 1;
  const rows = parking && n < 1 ? (inner > DEEP + LANE ? 1 : 0) : n;
  const apart = parking ? module : APART;
  for (let k = 0; k < rows; k++) {
    const b = (k - (rows - 1) / 2) * apart;
    for (const way of [-1, 1]) {
      let a = GAP / 2;
      let placed = 0;
      while (a < long / 2 - (parking ? EDGE_BAYS : EDGE)) {
        const run = RUNS.find((l) => {
          if (a + l > long / 2 - (parking ? EDGE_BAYS : EDGE)) return false;
          for (let s = 0; s <= l; s++) for (const t of [-DEEP / 2, 0, DEEP / 2]) if (!free(at(way * (a + s), b + t).x, at(way * (a + s), b + t).z, 0.6, OFF)) return false;
          return true;
        });
        if (run === undefined) {
          a += 1;
          continue;
        }
        const seed = seedAt(way * a, b);
        // Its front to the one side or the other; the line runs so that the bed lies to the right of it, as a block's kerb has it.
        const side = seed % 2 ? 1 : -1;
        const steps = Math.round(run / step);
        const from = way > 0 ? a : -a - run;
        const line = Array.from({ length: steps + 1 }, (_, i) => ({ ...at(from + (side > 0 ? i : steps - i) * step, b - (side * DEEP) / 2), nx: across.x * side, nz: across.z * side, deep: DEEP }));
        out.beds.push({ line, seed });
        out.trees.push({ ...at(from + run / 2, b), seed });
        if (parking && n >= 1) {
          for (const s of [-1, 1]) {
            for (let x = BAY_W / 2; x < run + BAY_W / 2; x += BAY_W) {
              const p = at(from + x, b + s * (DEEP / 2 + 0.5 + BAY / 2));
              if (free(p.x, p.z, 1.8, OFF)) out.bays.push({ ...p, heading: Math.atan2(-s * across.x, -s * across.z) });
            }
          }
        } else if (!parking && run === RUNS[0]) {
          // A bench before the flowers, looking away from them, and by some a bin.
          const s = -side;
          const p = at(from + run / 2, b + s * (DEEP / 2 + 0.6));
          if (free(p.x, p.z, 0.8, 1.5)) {
            out.seats.push({ kind: 'bench', ...p, rot: Math.atan2(s * across.x, s * across.z) });
            const q = at(from + run / 2 + 1.7, b + s * (DEEP / 2 + 0.6));
            if (seed % 5 < 3 && free(q.x, q.z, 0.2, 1.5)) out.seats.push({ kind: 'bin', ...q, rot: 0 });
          }
        }
        // A lamp in every other way between two, or the yard is black at night.
        const l = at(way * (a + run + GAP / 2), b);
        if (++placed % 2 === 1 && free(l.x, l.z, 0.4, OFF)) out.seats.push({ kind: 'lamp', ...l, rot: Math.atan2(across.x, across.z) });
        a += run + GAP;
      }
    }
  }
  return out;
}
