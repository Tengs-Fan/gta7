// Close upholstery in the moving cabin. Width runs across the seat,
// s up the back or aft along the cushion, and d out towards the rider.
import * as THREE from 'three';
import { likeOf, type VehicleKind } from '../sim/specs';
import { cabinCeiling, riderSeat, type CabinLayout } from './vehicleView';
import { GRAIN, SOFT, STEEL, Trim } from './driverTrim';

const INK = 0x191a1e;
type Frame = (x: number, s: number, d: number) => THREE.Vector3;
type Row = [s: number, width: number, face: number, bolster: number, round?: number];

function covers(kind: VehicleKind, base: number) {
  switch (likeOf(kind)) {
    case 'sports': return { leather: 0x92251e, face: 0x37383d, thread: 0xffac90 };
    case 'muscle': return { leather: base, face: 0x88452b, thread: 0xf3b47b };
    case 'pickup': return { leather: base, face: 0xaa714e, thread: 0xffdfa5 };
    case 'compact': return { leather: base, face: 0x717678, thread: 0x84ebda };
    case 'police': return { leather: base, face: 0x252932, thread: 0x9eabbc };
    case 'taxi': return { leather: 0x26262a, face: base, thread: 0xe9b749 };
    default: return { leather: base, face: 0x846450, thread: 0xf7d5a8 };
  }
}
type Covers = ReturnType<typeof covers>;

function surface(g: Trim, points: THREE.Vector3[], index: number[], paint: number): void {
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  geo.setIndex(index);
  geo.computeVertexNormals();
  g.include(geo, paint);
}

/** Trace one edge of the padding with short raised stitches in the cabin draw.
 * Across and along are the tangents of its cross-section and its seam. */
function stitch(g: Trim, rings: THREE.Vector3[][], column: number, thread: number): void {
  const points: THREE.Vector3[] = [], index: number[] = [];
  const seam = rings.map((ring, i) => {
    const across = ring[column + 1]!.clone().sub(ring[column - 1]!).normalize();
    const previous = rings[Math.max(0, i - 1)]![column]!;
    const along = rings[Math.min(rings.length - 1, i + 1)]![column]!.clone().sub(previous);
    const centre = ring[column]!.clone().add(across.clone().cross(along).setLength(0.001));
    return [centre.clone().addScaledVector(across, -0.0012), centre.addScaledVector(across, 0.0012)] as const;
  });
  for (let i = 1; i < seam.length; i++) {
    const a = seam[i - 1]!, b = seam[i]!;
    const n = Math.max(1, Math.round(b[0].distanceTo(a[0]) / 0.014));
    for (let j = 0; j < n; j++) {
      const k = points.length;
      for (const t of [(j + 0.1) / n, (j + 0.81) / n]) {
        points.push(a[0].clone().lerp(b[0], t), a[1].clone().lerp(b[1], t));
      }
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  surface(g, points, index, thread);
}

// Half a section from the middle of the insert, into the welt at 3,
// over the bolster and around the shell. Width, depth, share of the rise.
const profile = [
  [0, 0, 0], [0.36, -0.008, 0], [0.52, -0.035, 0], [0.56, -0.105, 0],
  [0.605, -0.04, 0.18], [0.715, 0.012, 0.72], [0.82, 0.01, 1], [0.91, -0.036, 0.92],
  [0.968, -0.14, 0.61], [0.991, -0.295, 0.32], [1, -0.451, 0.14],
  [0.996, -0.506, 0.082], [0.981, -0.54, 0.065], [0.994, -0.573, 0.05],
  [0.994, -0.684, 0.024], [0.973, -0.84, 0], [0.87, -0.957, 0], [0.58, -1, 0], [0, -1, 0],
] as const;

function padded(g: Trim, at: Frame, rows: Row[], w: number, depth: number, cloth: Covers, pleats: number): void {
  const head = pleats === 0;
  const count = (profile.length - 1) * 2;
  const rings = rows.map(([s, width, face, bolster, round = 1]) => {
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < count; j++) {
      const col = j > count / 2 ? j - count : j;
      const [x, d, h] = profile[Math.abs(col)]!;
      // Leave a crown on the headrest in place of the insert and side rolls.
      const offset = head && d > -0.295 ? -0.11 * x * x - 0.049 * x ** 16 : d;
      ring.push(at(Math.sign(col) * w * width * x, s, face + depth * ((offset + 0.5) * round - 0.5) + h * bolster));
    }
    return ring;
  });

  // Split at the welt so the insert and the rounded side can carry different
  // colours and meet at a crisp fold without an overlapping layer.
  function band(start: number, end: number, paint: number, close = false): void {
    const points: THREE.Vector3[] = [], index: number[] = [];
    const stride = end - start + 1;
    const indent = at(0, 0, -0.008).sub(at(0, 0, 0));
    for (let r = 0; r < rows.length; r++) {
      // Add a one-centimetre slope on either side of a horizontal tuck.
      const tuck = start === -3 && r >= 3 && r < 3 + pleats;
      for (const step of tuck ? [-1, 0, 1] : [0]) {
        const t = step ? 0.01 / Math.abs(rows[r + step]![0] - rows[r]![0]) : 0;
        for (let j = start; j <= end; ++j) {
          const i = points.length;
          if (i >= stride && j > start) index.push(i - stride - 1, i - stride, i, i - stride - 1, i, i - 1);
          const column = (j + count) % count;
          const a = rings[r]![column]!;
          if (step) points.push(a.clone().lerp(rings[r + step]![column]!, t));
          else if (tuck && Math.abs(j) < 3) points.push(a.clone().add(indent));
          else points.push(a);
        }
      }
    }
    if (close) {
      for (const end of [0, rings.length - 1]) {
        const [s, , face] = rows[end]!;
        const centre = points.length;
        points.push(at(0, s, face - depth / 2));
        const ring = rings[end]!;
        points.push(...ring);
        for (let j = 0; j < count; ++j) {
          const a = centre + j + 1, b = centre + 1 + (j + 1) % count;
          if (end) index.push(centre, a, b);
          else index.push(centre, b, a);
        }
      }
    }
    surface(g, points, index, paint);
  }
  if (head) band(-12, 12, cloth.leather);
  else {
    band(-3, 3, cloth.face);
    band(3, 12, cloth.leather);
    band(-12, -3, cloth.leather);
  }
  band(12, count - 12, head ? cloth.leather : INK, true);
  for (const column of head ? [10] : [6, 10]) {
    stitch(g, rings, column, cloth.thread);
    stitch(g, rings, count - column, cloth.thread);
  }
}

function headrest(g: Trim, x: number, y: number, z: number, height: number, width: number, cloth: Covers): void {
  const bottom = y + 0.063;
  for (const side of [-1, 1]) {
    const u = x + side * 0.064;
    g.dial(u, y + 0.032, z, 0.0076, 0.129, 0xc2c9cf, STEEL, Math.PI / 2, 10);
    g.dial(u, y - 0.011, z, 0.017, 0.034, INK, SOFT, Math.PI / 2, 12);
    g.dial(u, y + 0.007, z, 0.012, 0.004, 0x585963, STEEL, Math.PI / 2, 12);
  }
  padded(g, (u, s, d) => new THREE.Vector3(x + u, bottom + s * height, z + 0.064 + d - s * 0.021), [
    [0, 0.82, -0.006, 0, 0.38], [0.05, 0.918, -0.002, 0, 0.77],
    [0.17, 0.985, 0, 0], [0.38, 1, 0.001, 0], [0.61, 0.998, 0, 0], [0.753, 0.964, 0, 0],
    [0.88, 0.876, 0, 0, 0.93], [0.965, 0.76, 0, 0, 0.74], [1, 0.56, 0, 0, 0.34],
  ], width, 0.117, cloth, 0);
}

function receiver(g: Trim, x: number, y: number, z: number): void {
  // Slot, push-button and webbing emerging beside the inboard bolster.
  g.beam([x + Math.sign(x) * 0.055, y - 0.143, z - 0.055], [x, y + 0.01, z - 0.003], 0.023, 0.037, INK, 0.005);
  const c = Math.cos(0.25), s = Math.sin(0.25);
  function part(h: number, d: number, w: number, height: number, depth: number, paint: number, r = 0): void {
    g.box(x, y + h * c - d * s, z + h * s + d * c, w, height, depth, paint, r, SOFT, 0.25);
  }
  part(0.023, 0, 0.043, 0.07, 0.063, 0x28272c, 0.009);
  part(0.058, -0.012, 0.029, 0.001, 0.009, 0x060606);
  part(0.057, 0.01, 0.034, 0.012, 0.023, 0xe14531, 0.003);
}

/** Build the visible seats into the dashboard draw once, using the rider's
 * hip joints and torso rake. The driver's own upper back would intersect
 * the camera at full pan, and sits behind it at rest. */
export function driverSeats(g: Trim, kind: VehicleKind, layout: CabinLayout, half: number, belt: number, base: number): void {
  const cloth = covers(kind, base);
  const look = likeOf(kind);
  const sport = look === 'sports', pickup = look === 'pickup';
  const room = half - layout.seatX - 0.084;
  const tucks = look === 'muscle' ? 5 : pickup || sport ? 3 : 2;
  const rise = sport ? 0.104 : look === 'muscle' ? 0.067 : pickup ? 0.038 : 0.056;
  for (const rear of [false, true]) {
    if (rear && layout.rearZ === null) break;
    const hip = riderSeat(layout, rear, 1, false, { y: 0, z: 0, recline: 0 }, 'man');
    const y = hip.y + 0.031, z = hip.z;
    const cs = Math.cos(hip.recline), sn = Math.sin(hip.recline);
    const w = Math.min(pickup ? 0.275 : 0.258, room, layout.seatX - (rear ? 0.11 : 0.187));
    const lift = rear ? 0.026 : rise;
    // Seat the chrome posts in the top roll even under the muscle car's lower roof.
    const socketY = y + 0.675 * cs - 0.193 * sn;
    const socketZ = z - 0.675 * sn - 0.193 * cs;
    const ceiling = Math.min(layout.roof.y, cabinCeiling(layout, socketZ - 0.078));
    const height = Math.min(rear ? 0.142 : 0.182, ceiling - 0.033 - (socketY + 0.063));
    // seatLow already includes the clearance for the rider's thigh over the floor pan.
    const bottom = layout.seatLow - 0.11, top = y - 0.119;
    if (rear) {
      // The centre seat shares the rear cushion, with a folding back pad.
      const gap = layout.seatX - w + 0.053;
      g.box(0, y - 0.158, z + 0.032, 2 * gap, 0.216, 0.493, base, 0.047);
      g.box(0, y + 0.243, z - 0.306, 2 * gap, 0.678, 0.123, base, 0.044, GRAIN, -hip.recline);
      g.box(0, y + 0.24, z - 0.244, 0.274, Math.min(belt - y - 0.036, 0.55), 0.054, cloth.face, 0.026, GRAIN, -hip.recline);
    }
    for (const side of [-1, 1]) {
      const x = side * layout.seatX;
      // The cushion climbs towards the knees and rolls away at the front.
      const front = rear ? 0.285 : 0.34;
      g.box(x, (bottom + top) / 2, z - 0.016, w * 1.76, top - bottom, 0.426, INK, 0.027);
      padded(g, (u, s, d) => new THREE.Vector3(x + u, y + d, z - s), [
        [-front, 0.83, -0.069, 0, 0.36], [0.021 - front, 0.962, -0.047, 0.006, 0.85],
        [0.061 - front, 1, -0.037, 0.013], [-0.176, 1, -0.043, 0.021],
        [-0.08, 1, -0.059, lift * 0.47], [0.015, 0.99, -0.073, lift * 0.51],
        [0.128, 0.967, -0.077, 0.012], [0.182, 0.91, -0.078, 0, 0.86], [0.195, 0.82, -0.081, 0, 0.41],
      ], w, 0.118, cloth, 2);
      receiver(g, side * (layout.seatX - w - 0.02), y, z + 0.008);
      if (side > 0 && !rear) continue;
      // Pinch in above the hips, broaden through the shoulders, roll over at the top.
      padded(g, (u, s, d) => new THREE.Vector3(x + u, y + s * cs + d * sn, z - s * sn + d * cs), [
        [-0.071, 0.87, -0.142, 0, 0.47], [-0.044, 0.978, -0.133, 0.012],
        [0.04, 1, -0.134, lift * 0.5], [0.143, 0.965, -0.126, lift * 0.91],
        [0.218, 0.933, -0.129, lift], [0.338, 0.931, -0.143, lift],
        [0.424, 0.963, -0.147, lift * 0.95], [0.513, 1, -0.147, lift * 0.73],
        [0.565, 0.98, -0.148, lift * 0.53], [0.622, 0.914, -0.148, lift * 0.18],
        [0.656, 0.79, -0.151, 0.003, 0.83], [0.675, 0.593, -0.152, 0, 0.4],
      ], w, 0.104, cloth, tucks);
      headrest(g, x, socketY, socketZ, height, rear ? 0.122 : pickup ? 0.151 : 0.136, cloth);
    }
  }
}
