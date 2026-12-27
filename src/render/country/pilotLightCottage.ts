// In plan the keeper's front door faces +Z. The verandah is open at its
// middle bay so you can walk up and read the barometer and the keeper's log.
import { Rng } from '../../core/rng';
import { PILOT_COTTAGE } from '../../world/country/pilotStation';
import { frame, tube } from '../city/parks';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import { face, tri, type V } from './parts';
import { PAINT } from './pilotLightArt';
import {
  bar, brass, chalk, coal, door, lamp, oak, origin, oxide, panel, pine, red, shade, sides, slab,
  Station, TAU, turned, white, type At,
} from './pilotLightParts';

const { half, depth, eaves, ridge, porch, gate, rail } = PILOT_COTTAGE;
const floor = 0.067;
const cedar: RGB = [0.364, 0.238, 0.145];
const spruce: RGB = [0.06, 0.238, 0.186];
const poppy: RGB = [0.925, 0.077, 0.028];

function window(station: Station, at: At, u: number, y: number, d: number, w: number, h: number, lit: boolean, shutters: boolean): void {
  const { shell: g, trim } = station;
  panel(g, at, u, y, d + 0.021, w + 0.32, h + 0.37, PAINT.white, shade);
  panel(g, at, u, y, d + 0.031, w + 0.15, h + 0.19, PAINT.white, pine);
  const reading = lit && u < 0;
  g.seed = reading ? 1.87 : lit ? 2.44 : 0.135;
  panel(g, at, u, y, d + 0.051, w, h, reading ? PAINT.parlour : PAINT.galley, lit && !reading ? [1.61, 0.93, 0.58] : white);
  g.seed = 0;
  const p = (a: number, b: number, depth: number) => at(u + a * w / 2, y + b * h / 2, d + depth);
  for (const s of sides) {
    bar(trim, p(-1, s * 0.5, 0.088), p(1, s * 0.5, 0.088), 0.032, chalk);
    bar(trim, p(s / 3, -1, 0.088), p(s / 3, 1, 0.088), 0.029, chalk);
    bar(trim, p(-1.16, s * 1.05, 0.093), p(1.16, s * 1.05, 0.093), 0.129, white);
    const x = u + s * (w / 2 + 0.079);
    bar(trim, at(x, y - h / 2, d + 0.099), at(x, y + h / 2, d + 0.099), 0.116, white);
    if (shutters) {
      const mid = x + s * 0.318;
      panel(g, at, mid, y, d + 0.059, 0.459, h + 0.12, PAINT.white, pine);
      for (let k = 0; k < 14; k++) {
        const v = y + h * (k - 6.5) / 14;
        panel(trim, at, mid, v, d + 0.072, 0.358, h / 16.5, PAINT.white, spruce);
      }
    }
  }
  bar(trim, p(-1, 0, 0.09), p(1, 0, 0.09), 0.065, chalk);
  bar(trim, p(-1.24, -1.16, 0.123), p(1.24, -1.16, 0.123), 0.125, pine);
}

function house(station: Station): void {
  const { shell: g, trim } = station;
  for (let i = 0; i < 4; i++) {
    const side = i % 2 === 1;
    const at = frame(0, 0, 0, i * TAU / 4);
    const w = side ? depth : half, d = side ? half : depth;
    for (let k = -1; k <= 1; k++) {
      const mid = k * w * 2 / 3;
      panel(g, at, mid, 0, d, w * 2 / 3, 0.812, PAINT.granite);
      panel(g, at, mid, (eaves + 0.4) / 2, d, w * 2 / 3, eaves - 0.4, PAINT.boards, i ? white : shade);
    }
    bar(g, at(-w, 0.406, d), at(w, 0.406, d), 0.153, pine);
    bar(g, at(-w, eaves - 0.326, d), at(w, eaves - 0.326, d), 0.262, pine);
    bar(g, at(w, 0.38, d), at(w, eaves - 0.13, d), 0.214, chalk);
    if (side) {
      for (const s of sides) {
        const uv = PAINT.boards;
        const left = s < 0 ? -w : 0, right = s < 0 ? 0 : w;
        g.tri(...at(left, eaves, d), ...at(right, eaves, d), ...at(0, ridge, d),
          [uv[0], uv[1], uv[2], uv[3], s < 0 ? uv[2] : uv[0], uv[5]], chalk);
        window(station, at, s * 2.48, 2.19, d, 1.44, 1.828, i === 3 || s < 0, true);
        window(station, at, s * 0.75, 5.458, d, 0.917, 1.432, i === 1, false);
      }
      for (let j = 0; j < 5; j++) {
        panel(trim, at, 0, 6.661 + j * 0.086, d + 0.024, 0.854 - 0.064 * j, 0.051, PAINT.white, pine);
      }
    } else {
      for (const s of sides) {
        window(station, at, s * 3.79, 1.796, d, 1.635, 1.483, !i || s < 0, true);
        const x = s * (half - 0.436);
        tube(trim, at(x, 0.31, d + 0.123), at(x, eaves - 0.28, d + 0.123), 0.073, 0.073, 7, pine);
        tube(trim, at(x, 0.31, d + 0.123), at(x, 0.2, d + 0.426), 0.073, 0.071, 7, pine);
      }
      if (i === 2) window(station, at, 0, 1.907, d, 1.4, 1.61, true, false);
    }
  }
  door(station, floor, depth, pine);
  lamp(station, -1.004, 2.153, depth);
  lamp(station, 1.004, 2.153, depth);
}

function roof(station: Station): void {
  const { shell: g, trim } = station;
  const w = half + 0.563, d = depth + 0.506;
  const low = eaves - (d - depth) * (ridge - eaves) / depth;
  for (const s of sides) {
    const pt = (x: number, t: number, dy = 0): V => [x, low + t * (ridge - low) + dy, s * d * (1 - t)];
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 4; i++) {
        const x = w * (i / 2 - 1), xx = x + w / 2, t = row / 2;
        face(g, pt(x, t), pt(xx, t), pt(xx, t + 0.5), pt(x, t + 0.5), [0, 1, s], white, PAINT.shingles);
      }
    }
    for (const a of sides) {
      const x = a * w;
      bar(g, pt(x, 0), pt(x, 1), 0.206, chalk);
      bar(trim, pt(x, 0, 0.116), pt(x, 1, 0.116), 0.064, red);
    }
    // The overhang has a painted underside and a bead of red gutter.
    face(g, pt(-w, 0, -0.081), pt(w, 0, -0.081), pt(w, 1, -0.081), pt(-w, 1, -0.081), [0, -1, -s], shade);
    slab(g, 0, low - 0.071, d * s, 2 * w, 0.275, 0.166, chalk);
    slab(trim, 0, low + 0.006, (d + 0.099) * s, w * 2, 0.091, 0.103, oxide);
    for (let i = -9; i <= 9; i++) bar(trim, pt(0.812 * i, 0, -0.189), pt(0.812 * i, 0.131, -0.189), 0.105, shade);
  }
  slab(g, 0, ridge + 0.005, 0, 2 * w, 0.147, 0.276, oxide);

  // A pair of sash windows in the east dormer, just above the name board.
  const front = 3.945, e = 6.675, peak = 7.737;
  panel(g, origin, 0, (e + 4.87) / 2, front, 4.061, e - 4.87, PAINT.boards);
  tri(g, [-2.03, e, front], [2.03, e, front], [0, peak, front], [0, 0, 1], chalk);
  for (const s of sides) {
    const edge = s * 2.314;
    tri(g, [s * 2.03, e, 1.57], [s * 2.03, e, front], [s * 2.03, 4.867, front], [s, 0, 0], chalk);
    face(g, [edge, e - 0.123, 4.339], [edge, e - 0.123, 0.27], [0, peak, 0.27], [0, peak, 4.339], [s, 1, 0], white, PAINT.shingles);
    face(g, [edge, e - 0.177, 4.339], [edge, e - 0.177, 0.27], [0, peak - 0.054, 0.27], [0, peak - 0.054, 4.339], [s, -1, 0], shade);
    bar(g, [edge, e - 0.123, 4.339], [0, peak, 4.339], 0.168, chalk);
    bar(trim, [edge, e - 0.123, 4.339], [edge, e - 0.123, 1.46], 0.161, pine);
    window(station, origin, s * 0.71, 5.917, front, 1.04, 1.129, s < 0, false);
  }
  slab(trim, 0, peak + 0.009, 2.298, 0.153, 0.111, 4.155, oxide);
  bar(trim, [-1.93, 6.693, 4.31], [1.93, 6.693, 4.31], 0.116, pine);
  bar(trim, [0, 6.689, 4.31], [0, peak, 4.31], 0.138, pine);
  slab(trim, 0, 7.406, 4.327, 0.316, 0.218, 0.182, red);

  for (let i = 0; i < 4; i++) {
    const panelAt = frame(-4.71, 0, -1.3, i * TAU / 4);
    panel(g, panelAt, 0, 7.716, 0.435, 0.87, 2.55, PAINT.granite, [0.86, 0.278, 0.151]);
  }
  for (const [y, width, col] of [[8.719, 1.015, oxide], [9.022, 1.106, shade], [9.183, 0.72, coal]] as const) {
    slab(g, -4.71, y, -1.3, width, 0.188, width, col);
  }
  turned(trim, -4.71, -1.3, 10, 9.214, 0.226, [[9.605, 0.224, oxide], [9.664, 0.249, coal], [9.667, 0, coal]]);
}

function verandah(station: Station): void {
  const { shell: g, trim } = station;
  const w = porch + 0.389, out = rail + 0.435;
  const pt = (x: number, t: number, dy = 0): V => [x, 3.638 - 0.631 * t + dy, depth + (out - depth) * t];
  slab(g, 0, floor - 0.109, rail - 1.243, 2 * porch + 0.4, 0.208, rail - depth + 0.309, cedar);
  for (let i = 0; i < 15; i++) {
    const z = depth + 0.184 * i;
    for (let j = -1; j < 2; j++) {
      const a = 4.02 * j - 2.006, b = a + 4.012;
      face(trim, [a, floor, z + 0.181], [b, floor, z + 0.181], [b, floor, z], [a, floor, z],
        [0, 1, 0], scaleRgb(cedar, 0.825 + (i * 5 + j) % 7 * 0.055), PAINT.wood);
    }
  }
  for (let i = 0; i < 4; i++) {
    const x0 = w * (i / 2 - 1), x1 = x0 + w / 2;
    face(g, pt(x0, 1), pt(x1, 1), pt(x1, 0), pt(x0, 0), [0, 1, 0], white, PAINT.shingles);
  }
  face(g, pt(-w, 1, -0.075), pt(w, 1, -0.075), pt(w, 0, -0.075), pt(-w, 0, -0.075), [0, -1, 0], shade);
  for (let i = -7; i <= 7; i++) bar(trim, pt(0.844 * i, 1, -0.128), pt(0.844 * i, 0, -0.128), 0.099, chalk);
  slab(g, 0, 2.973, out, w * 2, 0.233, 0.179, chalk);
  slab(trim, 0, 3.038, out + 0.112, w * 2 + 0.15, 0.082, 0.072, red);
  slab(g, 0, 2.796, rail, 2 * porch + 0.248, 0.288, 0.203, pine);
  // Three slabs worn smooth in front of the porch.
  for (let i = 0; i < 3; i++) {
    const d = rail + 0.21 + i * 0.971;
    face(g, [-1.107, 0.029, d], [1.107, 0.029, d], [1.107, 0.029, d + 0.951], [-1.107, 0.029, d + 0.951],
      [0, 1, 0], [0.76, 0.72, 0.663], PAINT.granite);
  }
  const fence = (a: number, b: number, c: number, d: number, n: number) => {
    const post = (i: number, y: number): V => [a + (c - a) * i / n, y, b + (d - b) * i / n];
    for (const h of [0.244, 0.962]) bar(g, post(0, h), post(n, h), 0.105, chalk);
    bar(trim, post(0, 1.052), post(n, 1.052), 0.094, pine);
    for (let i = 1; i < n; i++) bar(trim, post(i, 0.295), post(i, 0.937), 0.066, chalk);
  };
  for (const s of sides) {
    bar(g, pt(w * s, 1), pt(w * s, 0), 0.176, chalk);
    fence(gate * s, rail, porch * s, rail, 24);
    fence(porch * s, depth, porch * s, rail, 14);
    for (const u of [gate, (porch + gate) / 2, porch]) {
      const x = s * u;
      slab(g, x, 1.434, rail, 0.183, 2.831, 0.183, chalk);
      for (const h of [0.18, 0.881, 2.552]) {
        slab(trim, x, h, rail, 0.274, 0.202, 0.274, chalk);
        slab(trim, x, h + 0.112, rail, 0.31, 0.044, 0.31, red);
      }
      for (const a of sides) {
        if (u !== porch || a !== s) bar(trim, [x, 2.119, rail], [x + a * 0.537, 2.667, rail], 0.108, chalk);
      }
    }
  }
  slab(g, 0, 2.796, rail + 0.506, 3.874, 0.788, 0.166, cedar);
  panel(g, origin, 0, 2.796, rail + 0.595, 3.792, 0.713, PAINT.station);
  for (const s of sides) lamp(station, s * gate, 2.127, rail + 0.097);
}

// Cedar planter boxes on the rails, geraniums flowering in the shelter of the eaves.
function boxes(trim: GeoBuilder): void {
  const rng = new Rng(4771);
  for (const s of sides) {
    const x = (porch * 0.75 + gate * 0.25) * s, z = rail + 0.279;
    slab(trim, x, 0.852, z, 1.869, 0.291, 0.39, pine);
    slab(trim, x, 0.981, z, 1.974, 0.086, 0.432, spruce);
    slab(trim, x, 1.024, z, 1.856, 0.033, 0.345, coal);
    for (let i = -7; i <= 7; i++) {
      const cx = x + i * 0.118, cy = rng.range(1.123, 1.341), cz = z + rng.range(-0.095, 0.095);
      const stem: V = [cx, 1.02, cz];
      for (let k = 0; k < 5; k++) {
        const col: RGB = rng.pick([[0.067, 0.219, 0.048], [0.213, 0.362, 0.054], [0.033, 0.148, 0.033]]);
        const at = frame(...stem, TAU * k / 5);
        const tip = at(0, rng.range(0.065, 0.242), rng.range(0.104, 0.239));
        face(trim, stem, at(0.064, 0.126, 0.097), tip, at(-0.062, 0.106, 0.105), [0, 1, 0], col);
      }
      const petals = rng.pick([poppy, white, red]);
      const tilt = rng.range(0.34, 1.1), sin = Math.sin(tilt), cos = Math.cos(tilt);
      const bud: V = [cx, cy, cz], front: V = [0, sin, cos];
      const petal = (a: number, r: number, lift: number): V => [
        cx + r * Math.cos(a), cy + r * Math.sin(a) * cos + lift * sin, cz - r * Math.sin(a) * sin + lift * cos,
      ];
      tube(trim, stem, bud, 0.011, 0.007, 4, spruce);
      for (let k = 0; k < 5; k++) {
        const a = TAU * k / 5 + tilt;
        face(trim, bud, petal(a - 0.64, 0.048, 0.014), petal(a, 0.087, 0.027),
          petal(a + 0.64, 0.048, 0.014), front, petals);
      }
      tube(trim, bud, petal(0, 0, 0.027), 0.026, 0, 6, brass);
    }
    for (const a of sides) {
      slab(trim, x + a * 0.581, 0.811, z, 0.078, 0.332, 0.428, coal);
      slab(trim, x + a * 0.581, 0.77, rail, 0.075, 0.483, 0.133, coal);
    }
  }
}

function watch(station: Station): void {
  const { trim } = station;
  // The aneroid and paper log. The dial's pointer agrees with the afternoon entry.
  const board = (x: number, y: number, w: number, h: number, uv: number[], color = oak) => {
    slab(trim, x, y, depth + 0.073, w + 0.064, h + 0.064, 0.089, color);
    panel(trim, origin, x, y, depth + 0.121, w, h, uv);
  };
  board(-1.748, 1.24, 0.852, 0.766, PAINT.log);
  board(-1.748, 2.021, 0.607, 0.607, PAINT.dial);
  board(0, 2.773, 0.917, 0.459, PAINT.keeper, brass);
  // A life ring on a brass hook, with short grabs of hemp between the lashings.
  const centre = frame(1.736, 1.706, depth + 0.191, 0);
  const point = (i: number, r: number) => centre(Math.sin(i * TAU / 32) * r, Math.cos(i * TAU / 32) * r, 0);
  for (let i = 0; i < 32; i++) {
    const skin = (k: number, angle: number) => {
      const [x, y, z] = point(k, 0.403 + Math.cos(angle) * 0.091);
      return [x, y, z + Math.sin(angle) * 0.091] as const;
    };
    for (let j = 0; j < 5; j++) {
      const a = j * Math.PI / 5, b = a + Math.PI / 5;
      face(trim, skin(i, a), skin(i + 1, a), skin(i + 1, b), skin(i, b), [0, 0, 1], i % 8 < 2 ? white : poppy);
    }
    const rope = (j: number) => point(j, 0.451 + Math.abs(Math.sin((j - 1) * TAU / 16)) * 0.138);
    tube(trim, rope(i), rope(i + 1), 0.015, 0.015, 4, oak);
  }
  bar(trim, centre(0, 0.354, -0.202), centre(0, 0.354, 0.089), 0.048, brass);
  // Bench on the dry side, a barrel of rainwater below the other gutter.
  for (const x of [2.987, 4.592]) {
    for (const z of [5.236, 5.772]) slab(trim, x, 0.296, z, 0.088, 0.451, 0.086, pine);
    bar(trim, [x, 0.088, 5.232], [x, 1.112, 5.111], 0.076, pine);
  }
  for (let i = 0; i < 5; i++) {
    slab(trim, 3.78, 0.525, 5.23 + i * 0.137, 2.191, 0.073, 0.121, oak);
    slab(trim, 3.78, 0.61 + 0.117 * i, 5.219 - i * 0.014, 2.191, 0.105, 0.074, cedar);
  }
  turned(trim, -4.93, 5.52, 14, 0.069, 0.358, [
    [0.159, 0.377, coal], [0.456, 0.42, cedar], [0.514, 0.425, coal], [0.863, 0.414, oak],
    [0.92, 0.412, coal], [1.159, 0.359, cedar], [1.194, 0.36, coal], [1.195, 0, pine],
  ]);
  boxes(trim);
}

export function pilotCottage(): Station {
  const station = new Station();
  house(station);
  roof(station);
  verandah(station);
  watch(station);
  return station;
}
