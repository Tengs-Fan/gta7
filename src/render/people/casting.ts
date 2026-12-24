// Who looks like whom on a street: there are some twenty bodies a sex, and nobody should meet his double.

/** Beyond this (m) two of the same body are not seen as such. */
export const SAME_WITHIN = 70;
/** Nearer than this (m) one of two doubles who has not been seen close yet is given another body. */
export const TWINS_WITHIN = 30;

export interface Cast<P> {
  person: P;
  /** The tallest he has been drawn (pixels). */
  seen: number;
  /** The colours he wears (cloth.ts dye). */
  dye: Float32Array;
}

export interface Placed {
  pos: { x: number; z: number };
  state: string;
  removed: boolean;
}

/** The nearest other to `c` drawn as `person`, and how far off (m, up to SAME_WITHIN); who sits in a car counts as three times as far. */
export function doubleOf<P, C extends Placed>(cast: ReadonlyMap<C, Cast<P>>, c: C, person: P): { by: Cast<P> | null; far: number } {
  let by: Cast<P> | null = null;
  let far = SAME_WITHIN;
  for (const [o, as] of cast) {
    if (as.person !== person || o === c || o.removed) continue;
    const d = Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z) * (o.state === 'inVehicle' ? 3 : 1);
    if (d >= far) continue;
    by = as;
    far = d;
  }
  return { by, far };
}

/** Of `list`, begun `at`, whose nearest double is farthest from `c`: the first who has none within SAME_WITHIN, if any. */
export function castFrom<P, C extends Placed>(list: readonly P[], at: number, cast: ReadonlyMap<C, Cast<P>>, c: C): P | null {
  let best: P | null = null;
  let far = -1;
  for (let i = 0; i < list.length; i++) {
    const p = list[(at + i) % list.length]!;
    const d = doubleOf(cast, c, p).far;
    if (d <= far) continue;
    best = p;
    far = d;
    if (d >= SAME_WITHIN) break;
  }
  return best;
}
