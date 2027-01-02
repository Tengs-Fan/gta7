// Officers on foot who have lost their man (with sim.streetCrime.gunfights): they make for where he was last seen, then go
// on the way he was going, two and two, and look into what they cannot see from where they stand: round corners, into
// alleys, behind what stands about. At each place they stop and look round before the next. What one has looked at the
// others leave out for a while. Draws from its own generator.

import { moveAngleTowards } from '../core/math';
import { Rng } from '../core/rng';
import type { Character } from './entities';
import type { Sim } from './sim';

interface Beat {
  x: number;
  z: number;
  /** When he gives up getting there, and until when he looks round there (0: not there yet). */
  until: number;
  looks: number;
  /** Which sighting he searches after. */
  after: number;
}

/** How far (m) round where he may be they look, and how near (m) two places are the same one. */
const ROUND = 34;
const SAME = 7;
/** A place looked at is left out for so long (s). */
const STALE = 45;
/** How fast (m/s) they think he got on from there, and at most how far (m). */
const GETS_ON = 2.2;
const GOT_ON = 30;

export class SearchParty {
  private readonly beats = new WeakMap<Character, Beat>();
  private readonly checked: Array<{ x: number; z: number; at: number }> = [];
  private readonly rng: Rng;

  constructor(private readonly sim: Sim, salt: number) {
    this.rng = new Rng(((sim.seed * 2654435789) ^ (0x73656172 + salt)) >>> 0);
  }

  /** The officer's next step of the search. `last`: where and when his man was seen, and how he went; `others`: who searches with him. */
  step(c: Character, last: { x: number; z: number; at: number; vx: number; vz: number }, others: readonly Character[], dt: number, run: (c: Character, x: number, z: number, speed: number, dt: number) => void): void {
    const { time, cover } = this.sim;
    let b = this.beats.get(c);
    if (!b || b.after !== last.at) this.beats.set(c, (b = { x: last.x, z: last.z, until: time + 20, looks: 0, after: last.at }));
    const d = Math.hypot(b.x - c.pos.x, b.z - c.pos.z);
    if (b.looks > 0) {
      if (time < b.looks) {
        // A look to either side.
        c.moveSpeed = 0;
        const away = Math.atan2(b.x - last.x, b.z - last.z);
        c.heading = moveAngleTowards(c.heading, away + 1.5 * Math.sin((b.looks - time) * 2.6), 4.5 * dt);
        return;
      }
      this.next(c, b, last, others);
    } else if (d < 1.6 || time > b.until) {
      if (d < 4) this.checked.push({ x: b.x, z: b.z, at: time });
      b.looks = time + (time > b.until ? 0.1 : this.rng.range(1.3, 2.6));
    }
    const w = cover.way(c.pos.x, c.pos.z, b.x, b.z, c.pos.y);
    run(c, w.x, w.z, d > 14 ? 5.8 : 3.1, dt);
  }

  private next(c: Character, b: Beat, last: { x: number; z: number; at: number; vx: number; vz: number }, others: readonly Character[]): void {
    const { time, world } = this.sim;
    while (this.checked.length && time - this.checked[0]!.at > STALE) this.checked.shift();
    // Where he may be by now.
    const v = Math.hypot(last.vx, last.vz);
    const on = Math.min(GOT_ON, (time - last.at) * GETS_ON) * (v > 1 ? 1 : 0);
    const mx = last.x + (v > 1 ? (last.vx / v) * on : 0);
    const mz = last.z + (v > 1 ? (last.vz / v) * on : 0);
    // He keeps near the one he goes with: the two of them look into neighbouring corners.
    const mate = others.find((o) => o !== c && o.id >> 1 === c.id >> 1) ?? null;
    const to = mate && this.beats.get(mate);
    let best: { x: number; z: number } | null = null;
    let score = -Infinity;
    for (let k = 0; k < 14; k++) {
      const a = this.rng.range(0, Math.PI * 2);
      const r = ROUND * Math.sqrt(this.rng.next());
      const x = mx + Math.cos(a) * r;
      const z = mz + Math.sin(a) * r;
      const g = world.freeGround(x, z, 0.5);
      if (g === null || Math.abs(g - c.pos.y) > 3) continue;
      const d = Math.hypot(x - c.pos.x, z - c.pos.z);
      if (d < 5) continue;
      let s = this.rng.range(0, 3) - d * 0.12 - r * 0.05;
      // Somewhere out of sight is worth the walk, and a narrow place most.
      if (!world.lineOfSight(c.pos.x, c.pos.y + 1.6, c.pos.z, x, g + 1, z)) s += 6;
      if (this.narrow(x, g + 1, z)) s += 4;
      if (world.roads.isOnRoad(x, z)) s -= 5;
      if (this.checked.some((p) => Math.hypot(p.x - x, p.z - z) < SAME)) s -= 9;
      if (to) s -= Math.max(0, Math.hypot(to.x - x, to.z - z) - 9) * 0.3;
      if (others.some((o) => o !== c && o !== mate && Math.hypot((this.beats.get(o)?.x ?? Infinity) - x, (this.beats.get(o)?.z ?? Infinity) - z) < SAME)) s -= 6;
      if (s > score) {
        score = s;
        best = { x, z };
      }
    }
    b.looks = 0;
    b.until = time + 16;
    b.x = best?.x ?? last.x;
    b.z = best?.z ?? last.z;
  }

  /** Walls on two sides within a few metres: an alley, a passage, the gap behind a building. */
  private narrow(x: number, y: number, z: number): boolean {
    const shut = (dx: number, dz: number) => !this.sim.world.lineOfSight(x, y, z, x + dx, y, z + dz);
    return (shut(5, 0) && shut(-5, 0)) || (shut(0, 5) && shut(0, -5)) || (shut(3.6, 3.6) && shut(-3.6, -3.6)) || (shut(3.6, -3.6) && shut(-3.6, 3.6));
  }
}
