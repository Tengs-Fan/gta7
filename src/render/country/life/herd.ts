// Ram's Ledge is visible from the deck. The ram walks the outside lip while the
// ewe and her lamb feed on the inside. All positions here are on the same survey
// as the player. Like the crows and farm dog, the family belongs to the view.
import { clamp, damp, dampAngle, moveTowards, wrapAngle, type V3 } from '../../../core/math';
import { crownGround, RAM_LEDGE } from '../../../world/country/crown';
import { localX, worldX, worldZ } from '../../../world/frame';

type Stop = readonly [along: number, across: number, wait: number, feed: boolean];
const ram: Stop[] = [
  [0, 1.45, 5.6, false], [3.8, 2.1, 4.3, true], [8.6, 1.35, 6, false],
  [6.3, -1.5, 4.1, true], [2.6, -0.74, 3, true], [-0.45, 1.15, 4.7, false],
];
const ewe: Stop[] = [
  [-3.55, 0.1, 5.9, true], [-7.15, 1.1, 3.2, true], [-9.4, 2.3, 5.6, false],
  [-6.9, 2.65, 6.1, true], [-3.2, 1.15, 3.5, true],
];
const lamb: Stop[] = [
  [-2.2, -2.35, 3.2, false], [-5.4, -2.6, 3.6, true], [-8.65, -2.04, 1.7, false],
  [-6.63, -2.79, 1.6, true], [-3.82, -2.25, 6.7, true],
];

export interface Visitor extends V3 {
  shot: boolean;
  horn: boolean;
}

export class Sheep {
  readonly pos = { x: 0, y: 0, z: 0 };
  readonly scale: number;
  private u: number;
  private v: number;
  private wait: number;
  private stop = 0;
  private fleeing = 0;
  private clock = 0;
  speed = 0;
  yaw: number;
  graze = 0;
  alert = 0;
  look = 0;

  constructor(readonly path: Stop[], private readonly lane: number) {
    const [u, v, wait] = path[0]!;
    this.u = u;
    this.v = v;
    this.wait = wait;
    this.yaw = RAM_LEDGE.rot + (lane > 0 ? 1.33 : -1.39);
    this.scale = lane < 0 ? 0.72 : 1;
    this.site();
  }

  private site(): void {
    const p = this.pos;
    p.x = worldX(RAM_LEDGE, this.u, this.v);
    p.z = worldZ(RAM_LEDGE, this.u, this.v);
    p.y = crownGround(p.x, p.z);
  }

  step(dt: number, flee: number, watch: V3 | null): void {
    this.clock += dt;
    const lamb = this.scale < 1;
    const fast = !!flee;
    if (flee !== this.fleeing) {
      this.fleeing = flee;
      this.wait = 0;
      // Return to a feeding spot in the same lane. Resuming their
      // interrupted walks can put two animals on intersecting diagonals.
      if (!fast) this.stop = this.lane === 0 ? 0 : 1;
    }
    if (!fast && this.wait > 0) {
      this.wait = Math.max(0, this.wait - dt);
      if (!this.wait) this.stop = (this.stop + 1) % this.path.length;
    }
    const [u, v, wait, feed] = this.path[this.stop]!;
    // Run in separate lanes. The deep end of the shelf has more room than its nose.
    const du = (fast ? (flee < 0 ? -26.4 : 8.4) - this.lane * 0.5 : u) - this.u;
    const dv = (fast ? this.lane * 2.65 : v) - this.v;
    const distance = Math.hypot(du, dv);
    const moving = distance > 0.08 && !this.wait;
    if (!moving && !fast && !this.wait) this.wait = wait;
    const warning = watch !== null;
    this.alert = damp(this.alert, warning || fast ? 1 : 0, warning || fast ? 9 : 2.2, dt);
    const grazing = !fast && !warning && this.wait > 0.63 && feed && !moving;
    this.graze = damp(this.graze, grazing ? 1 : 0, grazing ? 2.7 : 5.3, dt);

    let steer = 0;
    if (moving) {
      const heading = Math.atan2(du, dv) + RAM_LEDGE.rot;
      this.yaw = dampAngle(this.yaw, heading, fast ? 9.2 : 5, dt);
      steer = wrapAngle(heading - this.yaw);
    }
    // Turn on the spot before committing to the new direction. Slow down over
    // the last stride instead of translating while the animal is at rest.
    const pace = fast ? 5.25 : lamb ? 1.52 : 0.88;
    const goal = moving ? Math.min(pace, Math.sqrt(distance * (fast ? 17 : 3.6))) * Math.max(0, Math.cos(steer)) : 0;
    this.speed = moveTowards(this.speed, goal, dt * (fast ? 10 : 2.7));
    if (moving) {
      const travel = Math.min(distance, dt * this.speed);
      this.u += travel * du / distance;
      this.v += travel * dv / distance;
      this.site();
    }

    let angle = 0.17 * Math.sin(1.4 * this.clock + this.lane) + 0.25 * Math.sin(0.57 * this.clock + this.lane * 1.81);
    if (watch && !fast) angle = clamp(wrapAngle(Math.atan2(watch.x - this.pos.x, watch.z - this.pos.z) - this.yaw), -0.86, 0.86);
    else if (moving) angle = clamp(steer * 0.58, -0.55, 0.55);
    this.look = damp(this.look, angle * (1 - this.graze * 0.72), 4, dt);
  }
}

export class Bighorns {
  readonly family = [new Sheep(ram, 1), new Sheep(ewe, 0), new Sheep(lamb, -1)];
  readonly target = { ...this.family[0]!.pos, y: this.family[0]!.pos.y + 0.83 };
  private flee = 0;
  private until = 0;
  private alert = 0;
  private readonly sound = { x: 0, y: 0, z: 0 };

  update(dt: number, visitors: readonly Visitor[]): void {
    if (dt <= 0) return;
    this.until = Math.max(0, this.until - dt);
    this.alert = Math.max(0, this.alert - dt);
    let nearest = Infinity;
    for (const p of visitors) {
      for (const sheep of this.family) {
        const q = sheep.pos;
        const distance = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
        if (distance > (p.shot ? 115 : p.horn ? 88 : 22) || distance >= nearest) continue;
        nearest = distance;
        this.sound.x = p.x;
        this.sound.y = p.y;
        this.sound.z = p.z;
        this.alert = 2.7;
        if (distance > 11 && !p.shot) continue;
        const along = localX(RAM_LEDGE, p.x, p.z);
        // Move away from the approach. Commit to the chosen end until the
        // visitor catches up, so the three never reverse on the same footfall.
        if (!this.until || distance < 6) this.flee = along < -9 ? 1 : -1;
        this.until = 6.2;
      }
    }
    for (const sheep of this.family) sheep.step(dt, this.until > 0 ? this.flee : 0, this.alert > 0 ? this.sound : null);
    const ram = this.family[0]!;
    this.target.x = ram.pos.x;
    this.target.y = ram.pos.y + 0.83 - 0.14 * ram.graze;
    this.target.z = ram.pos.z;
  }
}
