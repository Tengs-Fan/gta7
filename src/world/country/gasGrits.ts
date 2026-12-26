import { mkRect } from '../layout';

/** The painted service lane between the two pump islands in Dry Creek.
 * A car stops with its centre in the box, facing either way. */
export const SERVICE_PAD = mkRect(-793, -294, -787, -286);

type Point = readonly [number, number];
// Unit-radius stamp, clockwise from the open jaw to the ring end. The hexagonal socket knocks out the middle.
function diagonal(shape: Point[]): Point[] {
  return shape.map(([x, y]) => [(x - y) * Math.SQRT1_2, (x + y) * Math.SQRT1_2]);
}
export const SPANNER = diagonal([
  [-0.16, -0.76], [-0.16, -0.51], [0, -0.41], [0.16, -0.51], [0.16, -0.76],
  [0.29, -0.65], [0.34, -0.48], [0.28, -0.32], [0.12, -0.21], [0.105, 0.39],
  [0.21, 0.47], [0.24, 0.61], [0.16, 0.76], [0, 0.81], [-0.16, 0.76], [-0.24, 0.61],
  [-0.21, 0.47], [-0.105, 0.39], [-0.12, -0.21], [-0.28, -0.32], [-0.34, -0.48], [-0.29, -0.65],
]);
export const SPANNER_EYE = diagonal([[0, 0.48], [0.1, 0.54], [0.1, 0.66], [0, 0.72], [-0.1, 0.66], [-0.1, 0.54]]);
