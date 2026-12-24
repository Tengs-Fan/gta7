// What a driving bot sees of the road ahead, measured along its lane: how far on something is and how far to the left of
// the lane's middle. On a straight lane that is a turned pair of axes; on one that bends it follows the bend.
import { type Lane, laneAlong, laneDX, laneDZ, laneRight, laneX, laneZ } from '../../src/world/roads';

interface At {
  x: number;
  z: number;
}

export interface RoadView {
  /** Metres to the left of the lane's middle the car is on. */
  own: number;
  /** `p`: `a` m on along the lane, `lat` m to the left of its middle, and which way the lane runs there; null farther off than `reach`. */
  of(p: At, reach: number): { a: number; lat: number; fx: number; fz: number } | null;
  /** The point `a` m on and `o` m to the left of the lane's middle. */
  point(a: number, o: number): At;
}

export function roadView(lane: Lane, car: At): RoadView {
  if (!lane.pts) {
    const { dx: fx, dz: fz } = lane;
    const [lx, lz] = [fz, -fx];
    const own = (car.x - lane.sx) * lx + (car.z - lane.sz) * lz;
    const s0 = (car.x - lane.sx) * fx + (car.z - lane.sz) * fz;
    return {
      own,
      of: (p) => {
        const dx = p.x - car.x;
        const dz = p.z - car.z;
        return { a: dx * fx + dz * fz, lat: own + dx * lx + dz * lz, fx, fz };
      },
      point: (a, o) => ({ x: lane.sx + lx * o + fx * (s0 + a), z: lane.sz + lz * o + fz * (s0 + a) }),
    };
  }
  const s0 = laneAlong(lane, car.x, car.z);
  return {
    own: -laneRight(lane, car.x, car.z),
    of: (p, reach) => {
      if (Math.hypot(p.x - car.x, p.z - car.z) > reach + 12) return null;
      const s = laneAlong(lane, p.x, p.z);
      return { a: s - s0, lat: -laneRight(lane, p.x, p.z), fx: laneDX(lane, s), fz: laneDZ(lane, s) };
    },
    point: (a, o) => {
      const s = s0 + a;
      return { x: laneX(lane, s) + laneDZ(lane, s) * o, z: laneZ(lane, s) - laneDX(lane, s) * o };
    },
  };
}
