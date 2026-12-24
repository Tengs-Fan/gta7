// Through the traffic rather than behind it: the line across the road that police cars in a chase, and civilians
// running for their lives, take (DriverAI.weave). It is picked across the whole carriageway, the oncoming side
// included, by the speed it lets the car hold over the next LOOK seconds: a slower car holds it to that car's speed,
// one that stands to a standstill, and one coming the other way rules a line out within ONCOMING seconds.

import { LANE_W } from '../world/constants';
import { type Lane, laneAlong, laneDX, laneDZ, laneRight } from '../world/roads';
import type { Character, Vehicle } from './entities';

const LOOK = 4.5;
const ONCOMING = 3.6;
/** A line must let him go this much faster (m/s) than the one he is on before he moves over. */
const GAIN = 3;
/** How fast (m/s) the car moves across the road, and how often (s) the line is picked afresh. */
const SHIFT = 6;
const PICK_EVERY = 0.12;

interface Obstacle { lat: number; side: number; gap: number; v: number }

const obs: Obstacle[] = [];

export class Weave {
  /** Metres to the left of the planned path (negative: to the right): now, and where he is moving to. */
  offset = 0;
  target = 0;
  private timer = 0;

  /**
   * Picks the line on `lane` for `car` doing at most `cruise`; `null` lane, or `turning` (a corner coming up), brings
   * it back to the planned path. `quarry` is no obstacle.
   */
  update(dt: number, car: Vehicle, lane: Lane | null, turning: boolean, cruise: number, vehicles: readonly Vehicle[], characters: readonly Character[], quarry: Vehicle | null): void {
    if (!lane || turning) this.target = 0;
    else {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = PICK_EVERY;
        this.pick(car, lane, cruise, vehicles, characters, quarry);
      }
    }
    const step = SHIFT * dt;
    this.offset = Math.abs(this.target - this.offset) <= step ? this.target : this.offset + Math.sign(this.target - this.offset) * step;
  }

  /** How long (m) before a corner the car must be making for its own line again. */
  back(speed: number): number {
    return 12 + speed * (0.35 + Math.abs(this.offset) / SHIFT);
  }

  private pick(car: Vehicle, lane: Lane, cruise: number, vehicles: readonly Vehicle[], characters: readonly Character[], quarry: Vehicle | null): void {
    const at = laneAlong(lane, car.pos.x, car.pos.z);
    const fx = laneDX(lane, at);
    const fz = laneDZ(lane, at);
    const lx = fz;
    const lz = -fx;
    const centre = (lane.index + 0.5) * LANE_W;
    const half = lane.line.width / 2;
    const maxLeft = centre + half - car.halfW - 0.4;
    const maxRight = half - centre - car.halfW - 0.4;
    const own = -laneRight(lane, car.pos.x, car.pos.z);
    // Down a lane that bends, by its own line.
    const ahead = (x: number, z: number) => (lane.pts ? laneAlong(lane, x, z) - at : (x - car.pos.x) * fx + (z - car.pos.z) * fz);
    const left = (x: number, z: number) => (lane.pts ? -laneRight(lane, x, z) : own + (x - car.pos.x) * lx + (z - car.pos.z) * lz);
    const speed = Math.max(car.speed, 8);
    const reach = 20 + speed * 5;
    obs.length = 0;
    for (const o of vehicles) {
      if (o === car || o === quarry || o.removed) continue;
      const a = ahead(o.pos.x, o.pos.z);
      if (a > reach || a < -12) continue;
      const lat = left(o.pos.x, o.pos.z);
      if (lat > maxLeft + 6 || lat < -maxRight - 6) continue;
      const ofx = Math.sin(o.heading);
      const ofz = Math.cos(o.heading);
      const dot = Math.abs(ofx * fx + ofz * fz);
      // Crossing the road: gone again by the time he gets there.
      if (dot < 0.5 && o.speed > 2) continue;
      const across = Math.abs(ofx * lx + ofz * lz);
      const gap = a - car.halfL - (dot * o.halfL + across * o.halfW);
      if (gap < -2 * car.halfL - 1) continue;
      obs.push({ lat, side: across * o.halfL + dot * o.halfW + 0.7, gap, v: o.vel.x * fx + o.vel.z * fz });
    }
    for (const c of characters) {
      if (c.removed || c.state === 'inVehicle' || c.state === 'dead') continue;
      const a = ahead(c.pos.x, c.pos.z);
      if (a > reach || a < 0) continue;
      const lat = left(c.pos.x, c.pos.z);
      if (lat > maxLeft + 3 || lat < -maxRight - 3) continue;
      obs.push({ lat, side: 1.5, gap: a - car.halfL - 0.4, v: 0 });
    }
    /** The speed he can hold on the line `o` m left of his lane's middle (negative: ruled out). */
    const value = (o: number): number => {
      let v = cruise;
      for (const b of obs) {
        if (Math.abs(b.lat - o) > car.halfW + b.side) continue;
        if (b.gap <= 0) return -2;
        if (b.v < -1) {
          if (b.gap / (speed - b.v) < ONCOMING) return -1;
        } else if (speed > b.v && b.gap / (speed - b.v) < LOOK) v = Math.min(v, Math.max(0, b.v));
      }
      return v;
    };
    // Leaving his lane costs a little, crossing over to the oncoming side more.
    const cost = (o: number) => Math.abs(o) * (o > centre - car.halfW ? 0.6 : 0.3) + Math.abs(o - this.offset) * 0.2;
    const now = value(this.target);
    let best = this.target;
    let bestV = now;
    const consider = (o: number) => {
      const v = value(o);
      if (v > bestV + 0.5 || (v >= bestV - 0.5 && cost(o) < cost(best))) {
        best = o;
        bestV = v;
      }
    };
    consider(0);
    for (let o = 1; o <= maxLeft; o++) consider(o);
    for (let o = -1; o >= -maxRight; o--) consider(o);
    if (best !== this.target && (bestV > now + GAIN || now < 0 || (bestV >= now - 0.5 && cost(best) < cost(this.target) - 1))) this.target = best;
  }
}
