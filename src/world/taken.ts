// The spots of a piece of ground that are taken, each with the room it keeps, looked up by squares: laying out a city asks
// for thousands of places whether they are free.

import { within } from '../core/math';

/** The side (m) of a square. */
const SQUARE = 8;

export class Taken {
  private readonly squares = new Map<number, number[]>();

  constructor(spots: Iterable<readonly [x: number, z: number, room: number]> = []) {
    for (const [x, z, room] of spots) this.add(x, z, room);
  }

  add(x: number, z: number, room: number): void {
    // (A hair more than its room, against the rounding.)
    const r = room + 0.01;
    const [i1, k1] = [Math.floor((x + r) / SQUARE), Math.floor((z + r) / SQUARE)];
    for (let k = Math.floor((z - r) / SQUARE); k <= k1; k++) {
      for (let i = Math.floor((x - r) / SQUARE); i <= i1; i++) {
        const list = this.squares.get(k * 65536 + i);
        if (list) list.push(x, z, room);
        else this.squares.set(k * 65536 + i, [x, z, room]);
      }
    }
  }

  /** Whether (x, z) lies within a spot's room and `by` m more (less, when negative). */
  at(x: number, z: number, by = 0): boolean {
    const far = Math.max(0, by);
    const [i1, k1] = [Math.floor((x + far) / SQUARE), Math.floor((z + far) / SQUARE)];
    for (let k = Math.floor((z - far) / SQUARE); k <= k1; k++) {
      for (let i = Math.floor((x - far) / SQUARE); i <= i1; i++) {
        const list = this.squares.get(k * 65536 + i);
        if (!list) continue;
        for (let q = 0; q < list.length; q += 3) if (within(list[q]! - x, list[q + 1]! - z, list[q + 2]! + by)) return true;
      }
    }
    return false;
  }
}
