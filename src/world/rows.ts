// Fronts that follow their street, on a plan that bends: a block cut into parcels along its kerbs, each turned to the
// street it stands on. What comes on a parcel is the generator's business (layout.ts makeParcel).

import type { Rng } from '../core/rng';
import type { FaceSide } from './cityShape';
import type { Frame } from './frame';
import type { District, Rect, Side } from './layout';

/** A piece of a block in a plan of its own. */
export interface Parcel {
  frame: Frame;
  /** In the plan; its sides in `fronts` lie on the pavement's inner edge. */
  rect: Rect;
  fronts: Side[];
  /** In a row along one street, on the corner of two, within the block, or a corner too sharp for a house: paving. */
  kind: 'row' | 'corner' | 'inside' | 'paved';
}

/**
 * The parcels of a block whose kerb runs along `outline`, its `sides` the kerbs along each street between the rounded
 * corners. Empty: the block keeps its one lot.
 */
export function layRows(_outline: Float64Array, _sides: readonly FaceSide[], _district: District, _rng: Rng): Parcel[] {
  return [];
}
