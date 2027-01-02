// What stands round a shot decides how it rings: a shop rings short and hard, a garage booms, a street between walls slaps
// back and forth, and out in the open there is nothing but what the hills return. Measured from where the gun is, so that the
// same gun sounds different at the mouth of an alley, in a square and on the beach.

import type { StaticWorld } from '../world/staticWorld';
import type { EchoSpace } from './echo';

/** Looked for walls this far (m), in this many directions level with the gun, and again this steeply up (rise over run) for how tall they are. */
const REACH = 42;
const WAYS = 12;
const STEEP = 0.55;
/** A ceiling lower than this (m) over the gun is a room's or a garage's. */
const CEILING = 9;
/** Hills: ground at least this much (m) higher than here, so far (m) off. */
const HILL = 14;
const HILL_AT = [110, 190] as const;
/** What was measured holds for a cell of this size (m), for the last CELLS of them. */
const CELL = 5;
const CELLS = 64;

/** The share of directions with a wall near, nearer ones counting more, and of those in which it is tall. */
export interface Walls {
  round: number;
  tall: number;
}

export function wallsRound(world: StaticWorld, x: number, y: number, z: number): Walls {
  let round = 0;
  let tall = 0;
  for (let i = 0; i < WAYS; i++) {
    const a = (i / WAYS) * Math.PI * 2;
    const [dx, dz] = [Math.sin(a), Math.cos(a)];
    const d = [8, 16, 28, REACH].find((r) => !world.lineOfSight(x, y, z, x + dx * r, y, z + dz * r));
    if (d === undefined) continue;
    round += 1 - 0.5 * (d / REACH);
    if (!world.lineOfSight(x, y, z, x + dx * REACH, y + REACH * STEEP, z + dz * REACH)) tall += 1;
  }
  return { round: round / WAYS, tall: tall / WAYS };
}

/** The space a shot at (x, y, z) rings in. */
export function measureSpace(world: StaticWorld, x: number, y: number, z: number): EchoSpace {
  const room = world.places.containing(x, z);
  if (room) return (room.rect.maxX - room.rect.minX) * (room.rect.maxZ - room.rect.minZ) > 140 ? 'hall' : 'room';
  // (From over his head, clear of whatever he leans on.)
  if (!world.lineOfSight(x, y + 0.6, z, x + 0.3, y + CEILING, z + 0.3)) return 'garage';
  const at = world.districtAt(x, z, y);
  if (at === 'sea') return 'open';
  const { round, tall } = wallsRound(world, x, y, z);
  if (round > 0.42) return tall > 0.45 ? 'canyon' : tall > 0.2 ? 'city' : 'street';
  if (round > 0.2) return at === 'docks' ? 'yard' : tall > 0.25 ? 'city' : 'street';
  const here = world.groundHeight(x, z, y);
  let hills = 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    if (HILL_AT.some((r) => world.groundHeight(x + Math.sin(a) * r, z + Math.cos(a) * r) > here + HILL)) hills++;
  }
  if (hills >= 2) return 'valley';
  return round > 0.08 ? 'suburb' : at === 'beach' || at === 'beachfront' ? 'shore' : 'open';
}

/** The space at a place as last measured: shots come by the dozen from one spot. */
export class Surroundings {
  private readonly known = new Map<string, EchoSpace>();

  constructor(private readonly world: StaticWorld) {}

  at(x: number, y: number, z: number): EchoSpace {
    const key = `${Math.round(x / CELL)},${Math.round(y / 3)},${Math.round(z / CELL)}`;
    let s = this.known.get(key);
    if (!s) {
      s = measureSpace(this.world, x, y, z);
      if (this.known.size >= CELLS) this.known.delete(this.known.keys().next().value!);
      this.known.set(key, s);
    }
    return s;
  }
}
