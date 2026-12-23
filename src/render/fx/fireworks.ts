// Fireworks (sim/missions/fireworks.ts): a rocket climbs on a trail of white smoke and bursts into a ball of coloured
// stars that fall, with a last crackle. By night the stars glow; by day, when a glow drowns in the bright sky, the same
// stars are drawn solid as well and leave coloured smoke where they flew. All of it goes into the particle pools the
// other effects use (nothing is allocated for a burst), its numbers scaled with the tier.

import type { SimEvents } from '../../sim/events';
import { hash01 } from './noise';

export interface FireworkSinks {
  /** A star or a spark: glowing, and with `solid` drawn against the sky as well. */
  star(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: number, drag: number, solid: boolean): void;
  smoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, color: number, alpha: number): void;
}

type Firework = SimEvents['firework'];

interface Rocket {
  e: Firework;
  age: number;
  /** Metres of trail laid so far. */
  laid: number;
  burst: boolean;
  serial: number;
}

/** At most this many in the air; one more takes the place of the oldest. */
const MAX_ROCKETS = 12;
const STARS = 64;
const PUFFS = 20;
const CRACKLES = 26;
const CRACKLE_AFTER = 0.75;
const TRAIL_STEP = 1.5;
/** How fast stars fly out (m/s) and are slowed (1/s): a ball some 16 m in radius. */
const OUT = 31;
const DRAG = 1.9;

/** The colour towards white by `k`. */
const pale = (c: number, k: number) => {
  const ch = (s: number) => Math.round(((c >> s) & 255) + (255 - ((c >> s) & 255)) * k) << s;
  return ch(16) | ch(8) | ch(0);
};

export class Fireworks {
  private readonly live: Rocket[] = [];
  private serial = 0;
  /** Share of the particles drawn (1 = High). */
  scale = 1;

  constructor(private readonly to: FireworkSinks) {}

  get count(): number {
    return this.live.length;
  }

  launch(e: Firework): void {
    if (this.live.length >= MAX_ROCKETS) this.live.shift();
    this.live.push({ e: { ...e }, age: 0, laid: 0, burst: false, serial: this.serial++ });
  }

  clear(): void {
    this.live.length = 0;
  }

  update(dt: number): void {
    if (!(dt > 0)) return;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const r = this.live[i]!;
      r.age += dt;
      if (!r.burst) this.climb(r);
      if (!r.burst && r.age >= r.e.flight) {
        r.burst = true;
        this.burst(r);
      }
      if (r.age >= r.e.flight + CRACKLE_AFTER) {
        this.crackle(r);
        this.live.splice(i, 1);
      }
    }
  }

  /** The trail between where it was and where it is by now. */
  private climb(r: Rocket): void {
    const { e } = r;
    const [dx, dy, dz] = [e.tx - e.x, e.ty - e.y, e.tz - e.z];
    const len = Math.hypot(dx, dy, dz) || 1;
    const t = Math.min(1, r.age / e.flight);
    const now = len * (1 - (1 - t) ** 1.7);
    const step = TRAIL_STEP / Math.max(0.4, this.scale);
    for (; r.laid < now; r.laid += step) {
      const k = r.laid / len;
      const w = Math.sin(r.laid * 0.7 + r.serial) * 0.25;
      this.to.smoke(e.x + dx * k + w, e.y + dy * k, e.z + dz * k - w, 0, 0.2, 0, 2.6, 0.7, 2.6, 0xf2efe8, 0.7);
    }
    const k = now / len;
    this.to.star(e.x + dx * k, e.y + dy * k, e.z + dz * k, dx / e.flight, dy / e.flight, dz / e.flight, 0.12, 2.2, 0xffdf9a, 0, true);
  }

  private burst({ e, serial }: Rocket): void {
    const s = e.size;
    // The flash.
    this.to.star(e.tx, e.ty, e.tz, 0, 0.01, 0, 0.18, 16 * s, pale(e.color, 0.6), 0, false);
    const stars = Math.round(STARS * this.scale);
    for (let i = 0; i < stars; i++) {
      // Even over the ball, each a little faster or slower than the next.
      const y = 1 - (2 * (i + 0.5)) / stars;
      const h = Math.sqrt(1 - y * y);
      const a = i * 2.39996 + serial;
      const v = OUT * s * (0.86 + 0.2 * hash01(serial * 97 + i));
      this.to.star(e.tx, e.ty, e.tz, Math.cos(a) * h * v, y * v + 2, Math.sin(a) * h * v, 1.15 + 0.5 * hash01(serial * 31 + i), 2.6 * (0.5 + 0.5 * s), i % 6 === 0 ? pale(e.color, 0.7) : e.color, DRAG, true);
    }
    const puffs = Math.round(PUFFS * this.scale);
    const tint = pale(e.color, 0.35);
    for (let i = 0; i < puffs; i++) {
      const y = 1 - (2 * (i + 0.5)) / puffs;
      const h = Math.sqrt(1 - y * y);
      const a = i * 2.39996 + serial * 2;
      const v = OUT * s * 0.8;
      this.to.smoke(e.tx, e.ty, e.tz, Math.cos(a) * h * v, y * v, Math.sin(a) * h * v, 2.6 + hash01(serial * 13 + i), 2 * s, 8.5 * s, tint, 0.6);
    }
  }

  private crackle({ e, serial }: Rocket): void {
    const n = Math.round(CRACKLES * this.scale);
    for (let i = 0; i < n; i++) {
      const a = hash01(serial * 7 + i * 3) * Math.PI * 2;
      const y = hash01(serial * 11 + i * 5) * 2 - 1.2;
      const d = (OUT / DRAG) * e.size * (0.4 + 0.5 * hash01(serial * 17 + i * 7));
      const h = Math.sqrt(Math.max(0, 1 - y * y));
      this.to.star(e.tx + Math.cos(a) * h * d, e.ty + y * d - 1.5, e.tz + Math.sin(a) * h * d, 0, -1, 0, 0.12 + 0.5 * hash01(serial * 19 + i), 1.3, 0xfff6dc, 0, false);
    }
  }
}
