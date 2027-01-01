// A swimmer pulls up on the grab rail and folds one knee over, then the other. From a pier he steps
// down and across. The pose is in the heaving hull's frame, and ends exactly at its published helm.
import { Matrix4, Vector3 } from 'three';
import { clamp, lerp, smoothstep, wrapAngle } from '../../core/math';
import type { Character, Vehicle } from '../../sim/entities';
import { boatBoardProgress, boardsFromWater } from '../../sim/entry';
import { SKELETON, SWIM_TREAD_LEAN } from '../../sim/pose';
import { WATER_Y } from '../../world/constants';
import { boatModel, type BoatModel } from '../boatModels';
import { hullSection } from '../hullGeometry';
import type { RiderSeatLayout } from '../riders';

export interface BoatExit {
  readonly v: Vehicle;
  readonly seat: number;
  readonly wet: boolean;
  readonly yaw: number;
  readonly duration: number;
  t: number;
}

/** The gunwale he climbs over, `z` along the boat. */
function railAt(boat: BoatModel, z: number): { sheerX: number; sheerY: number } {
  return boat.board ? { sheerX: boat.board.x, sheerY: boat.board.y } : hullSection(boat.hull, 0.5 + z / boat.length);
}

export class BoatBoarding {
  readonly hip = new Vector3();
  readonly hands = [new Vector3(), new Vector3()] as const;
  readonly feet = [new Vector3(), new Vector3()] as const;
  readonly yawFeet = [0, 0];
  yaw = 0;
  pitch = 0;
  head = 0;
  wheel = false;
  stroke = 0;

  private readonly inverse = new Matrix4();
  private readonly start = new Vector3();
  private readonly edge = new Vector3();

  /** Leave the wheel, brace on the side, then either hop onto the pier or drop feet first and tread water. */
  leave(c: Character, exit: BoatExit, frame: Matrix4, seat: RiderSeatLayout, swell: number): void {
    const { v, wet, yaw, t } = exit;
    const s = c.appearance.height;
    const y = wet ? WATER_Y + swell - 0.47 * s : c.pos.y + SKELETON.hipY * s;
    const end = this.start.set(c.pos.x, y, c.pos.z).applyMatrix4(this.inverse.copy(frame).invert());
    const boat = boatModel(v.kind);
    const tube = boat.style === 'dinghy';
    const side = yaw < 0 ? -1 : 1;
    const z = boat.board?.z ?? (tube ? -0.28 : -0.51);
    const rail = railAt(boat, z);
    const rim = this.edge.set(side * rail.sheerX, tube ? 0.51 : rail.sheerY + 0.09, z);
    const rise = smoothstep(0, wet ? 0.32 : 0.47, t);
    const over = smoothstep(0.04, wet ? 0.82 : 0.94, t);
    const land = smoothstep(wet ? 0.31 : 0.44, wet ? 0.94 : 1, t);
    const peak = rim.y + (wet ? 0.49 : 0.62) * s;
    const leap = wet ? 0 : (0.43 + 0.18 * Math.max(0, end.y - peak)) * Math.sin(Math.PI * land) - 0.12 * Math.sin(Math.PI * smoothstep(0.78, 1, t));
    this.hip.set(
      lerp(seat.hip.x, end.x, over),
      lerp(lerp(seat.hip.y, peak, rise), end.y, land) + leap,
      lerp(seat.hip.z, end.z, over) - (tube ? 0.09 : 0.19) * Math.sin(Math.PI * over),
    );
    const face = side * (seat.yaw ?? 0);
    const out = face + (yaw - face) * smoothstep(0.04, 0.5, t);
    this.yaw = out + wrapAngle(c.heading - v.heading - out) * smoothstep(0.54, 1, t);
    this.pitch = lerp(lerp(-seat.recline, 0.51, smoothstep(0, 0.24, t)), wet ? SWIM_TREAD_LEAN : 0, smoothstep(0.31, 0.95, t));
    this.head = -0.85 * this.pitch;
    this.stroke = wet ? smoothstep(0.62, 1, t) : 0;
    this.wheel = t < 0.055;
    const release = smoothstep(0.02, 0.35, t);
    const spread = Math.sin(Math.PI * t);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    for (const i of [0, 1] as const) {
      const sd = i ? -1 : 1;
      const lead = side === sd;
      const hand = seat.hands[i];
      const arm = sd * (0.31 + 0.33 * spread) * s;
      const brace = lead ? 1 - smoothstep(0.24, 0.55, t) : 0;
      this.hands[i].set(
        lerp(hand.x, lerp(this.hip.x + cos * arm, rim.x, brace), release),
        lerp(hand.y, lerp(this.hip.y + (0.42 * spread - 0.06) * s, rim.y, brace), release),
        lerp(hand.z, lerp(this.hip.z - sin * arm, rim.z, brace), release),
      );
      const sole = seat.feet[i];
      const delay = lead ? 0 : 0.12;
      const up = smoothstep(0.045 + delay, 0.37 + delay, t);
      const down = smoothstep((wet ? 0.33 : 0.55) + delay, 0.88 + delay, t);
      const stride = (lead ? 0.27 : -0.2) * spread * s;
      const tuck = wet ? 0 : (lead ? 0.26 : 0.13) * Math.sin(Math.PI * smoothstep(0.36 + delay, 0.77 + delay, t));
      this.feet[i].set(
        lerp(sole.x, this.hip.x + cos * sd * 0.12 + sin * stride, up),
        lerp(lerp(sole.y, rim.y + 0.1, up), this.hip.y - SKELETON.hipY * s, down) + tuck,
        lerp(sole.z, this.hip.z - sin * sd * 0.12 + cos * stride, up),
      );
      this.yawFeet[i] = this.yaw * up;
    }
  }

  /** Water and pier heights are world coordinates. Once his weight is on the rail he moves with the boat. */
  sample(c: Character, v: Vehicle, frame: Matrix4, seat: RiderSeatLayout, swell: number, crawl: number): void {
    const s = c.appearance.height;
    const wet = boardsFromWater(c.pos.y);
    const t = boatBoardProgress(c, v);
    const boat = boatModel(v.kind);
    const tube = boat.style === 'dinghy';
    const hipY = wet ? WATER_Y + swell - lerp(0.47, 0.135, crawl) * s : c.pos.y + SKELETON.hipY * s;
    const p = this.start.set(c.pos.x, hipY, c.pos.z).applyMatrix4(this.inverse.copy(frame).invert());
    // From either end pass the outboard or the bow on the way to the open cockpit.
    const x = (c.pos.x - v.pos.x) * Math.cos(v.heading) - (c.pos.z - v.pos.z) * Math.sin(v.heading);
    const side = x < -0.035 ? -1 : 1;
    // Step behind the console. The windscreen and wheel occupy the forward half of the cockpit.
    const z = boat.board ? clamp(p.z, boat.board.z - 0.35, boat.board.z + 0.35) : clamp(p.z, seat.hip.z - (tube ? 0.35 : 0.65), tube ? -0.28 : -0.48);
    const rail = railAt(boat, z);
    // The grab rail stands 9 cm high. On the Puffin the tube itself takes the weight.
    const rim = this.edge.set(side * (rail.sheerX + (tube ? 0.02 : -0.035)), tube ? 0.51 : rail.sheerY + 0.09, z);
    const turn = -side * Math.PI / 2;
    const yaw = wrapAngle(c.heading - v.heading);
    const approach = smoothstep(0, wet ? 0.32 : 0.38, t);
    const brace = smoothstep(wet ? 0.29 : 0, 0.51, t);
    const lift = smoothstep(wet ? 0.18 : 0.06, wet ? 0.62 : 0.56, t);
    const swing = smoothstep(wet ? 0.44 : 0.27, 0.91, t);
    const sit = smoothstep(wet ? 0.7 : 0.55, 1, t);
    const aboard = smoothstep(wet ? 0.51 : 0.31, 0.91, t);
    this.stroke = wet ? 1 - smoothstep(0.04, 0.3, t) : 0;
    const hold = (tube ? 0.48 : 0.39) * s;
    const near = rim.x + side * hold;
    const outside = lerp(p.x, near, approach);
    const pastEnd = smoothstep(0.6, 1.2, Math.abs(p.z) / v.halfL);
    const around = lerp(outside, lerp(p.x, near, smoothstep(0, 0.16, t)), pastEnd);
    const along = smoothstep(0.07 * pastEnd, wet ? 0.36 : 0.44, t);
    this.hip.set(
      lerp(around, seat.hip.x, swing),
      lerp(lerp(p.y, rim.y + (wet ? 0.41 : 0.58) * s, lift), seat.hip.y, sit),
      lerp(lerp(p.z, z, along), seat.hip.z, swing),
    );
    // Unwind the shoulders from a side-on pull to facing forward at the wheel.
    this.yaw = lerp(turn + wrapAngle(yaw - turn) * (1 - smoothstep(0, 0.28, t)), side * Math.abs(seat.yaw ?? 0) * -1, aboard);
    const lean = wet ? lerp(0.35, 1.34, crawl * this.stroke) : 0.16;
    this.pitch = lerp(lerp(lean, wet ? 1.04 : 0.58, brace), -seat.recline, smoothstep(0.49, 0.95, t));
    this.head = -this.pitch * 0.85 + 0.31 * this.stroke * crawl;
    const release = smoothstep(wet ? 0.47 : 0.3, 0.93, t);
    this.wheel = release === 1;
    for (const i of [0, 1] as const) {
      const sd = i ? -1 : 1;
      const lead = sd === side;
      const f = seat.feet[i];
      const h = seat.hands[i];
      const hand = this.hands[i];
      const foot = this.feet[i];
      const reach = smoothstep(0.02, wet ? 0.33 : 0.38, t);
      const arm = sd * side * 0.245 * s;
      const palm = lerp(around - side * 0.22, rim.x, reach);
      hand.set(
        lerp(palm, h.x, release),
        lerp(lerp(p.y + (wet ? 0.52 : 0.08) * s, rim.y, reach), h.y, release),
        lerp(lerp(p.z, z, reach) + arm, h.z, release),
      );
      // Stand up on the rail before reaching forward. His wrists follow him across the cockpit.
      hand.y += 0.43 * Math.sin(Math.PI * release);
      hand.x = clamp(hand.x, this.hip.x - 0.57, this.hip.x + 0.57);
      // Feet trail the hips. The forward knee tucks first, then both shoes clear the gunwale before
      // lowering into the footwell. In the water the heel trails a bent knee.
      const delay = lead ? 0 : 0.1;
      const up = smoothstep((wet ? 0.38 : 0.12) + delay, (wet ? 0.6 : 0.5) + delay, t);
      const over = smoothstep((wet ? 0.52 : 0.25) + delay, 0.82 + delay, t);
      const down = smoothstep((wet ? 0.68 : 0.56) + delay, 1, t);
      const sole = lerp(p.y - (wet ? 0.54 : SKELETON.hipY) * s, rim.y + 0.1, up);
      const ahead = lerp(wet ? 0.25 : 0.05, lead ? -0.19 : 0.18, up);
      foot.set(
        lerp(this.hip.x + side * ahead, f.x, down),
        lerp(Math.max(sole, this.hip.y - 0.83 * s), f.y, down),
        lerp(lerp(p.z, z, along) + arm * (0.5 + 0.52 * up), f.z, down),
      );
      this.yawFeet[i] = turn * (1 - over);
    }
  }
}
