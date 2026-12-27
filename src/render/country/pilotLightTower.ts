// The west door is +Z in the plan. Each corner of the poured hexagon carries
// a buttress which narrows, then fans back out to catch the lower gallery.
import { PILOT_LIGHT } from '../../world/country/pilotStation';
import { frame, tube } from '../city/parks';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import { face, tri } from './parts';
import { PAINT } from './pilotLightArt';
import {
  bar, brass, bulb, chalk, coal, door, glass, lamp, origin, oxide, panel, pine, red, shade, sides, slab,
  Station, TAU, turned, white,
} from './pilotLightParts';

const { radius, focal, height } = PILOT_LIGHT;
const apothem = Math.sqrt(3) / 2;
const around = (i: number, n: number) => frame(0, 0, 0, i * TAU / n);

function foot(g: GeoBuilder): void {
  // Two courses of battered granite, with a flagstone drainage apron.
  const n = 18;
  turned(g, 0, 0, n, -0.28, 5.46, [
    [0.047, 5.46, coal], [0.068, radius, shade], [0.63, radius, coal],
    [0.64, radius + 0.03, coal], [0.745, radius, shade], [0.798, 3.92, chalk], [0.8, 0, shade],
  ]);
  const edge = Math.tan(Math.PI / n);
  for (let i = 0; i < n; i++) {
    const at = around(i + 0.5, n);
    const x = (r: number) => r * Math.cos(Math.PI / n);
    const stone = scaleRgb(white, 0.83 + (i * 11 % 7) * 0.038);
    const rim = x(5.46), base = x(radius);
    face(g, at(-edge * rim + 0.008, 0.06, rim), at(edge * rim - 0.008, 0.06, rim),
      at(edge * base, 0.083, base), at(-edge * base, 0.083, base), [0, 1, 0], stone, PAINT.granite);
    g.quad(...at(-edge * base, 0.06, base + 0.012), ...at(edge * base, 0.06, base + 0.012),
      ...at(edge * base, 0.642, base + 0.012), ...at(-edge * base, 0.642, base + 0.012), PAINT.granite, stone);
  }
}

function spire(station: Station): void {
  const { shell: g, trim } = station;
  const bottom = 0.78, top = 18.92, r0 = 3.26, r1 = 2.09;
  const radiusAt = (y: number) => r0 + (r1 - r0) * (y - bottom) / (top - bottom);
  const profile = [[bottom, 0.272, 3.94], [16.99, 0.177, 2.56], [17.46, 0.186, 2.68], [18.57, 0.245, 3.49], [top, 0.274, 3.75]];
  for (let i = 0; i < 6; i++) {
    const at = around(i, 6), rib = around(i + 0.5, 6);
    g.quad(...at(-r0 / 2, bottom, r0 * apothem), ...at(r0 / 2, bottom, r0 * apothem),
      ...at(r1 / 2, top, r1 * apothem), ...at(-r1 / 2, top, r1 * apothem), PAINT.tower, white);
    const point = ([y, w, r]: number[], s: number, outer: boolean) =>
      rib(s * w * (outer ? 0.77 : 1), y, outer ? r : radiusAt(y) - w * 0.59 - 0.02);
    for (let k = 1; k < profile.length; k++) {
      const lo = profile[k - 1]!, hi = profile[k]!;
      g.quad(...point(lo, -1, true), ...point(lo, 1, true), ...point(hi, 1, true), ...point(hi, -1, true), PAINT.white, chalk);
      for (const s of sides) {
        const a = point(lo, s, false), b = point(lo, s, true), c = point(hi, s, true), d = point(hi, s, false);
        face(g, a, b, c, d, rib(s, 0, 0), k > 1 ? shade : [0.75, 0.75, 0.69]);
      }
    }
    // Staggered landing windows follow the spiral stair up the shaft.
    const y = 4.68 + (i * 5 + 2) % 6 * 2.16, d = radiusAt(y) * apothem + 0.13;
    panel(g, at, 0, y, d - 0.066, 0.81, 1.56, PAINT.white, pine);
    g.seed = i % 2 ? 0.04 : 1.8;
    panel(g, at, 0, y, d - 0.045, 0.596, 1.33, PAINT.white, i % 2 ? glass : [0.66, 0.45, 0.19]);
    g.seed = 0;
    for (const s of sides) {
      bar(trim, at(0.414 * s, y - 0.793, d), at(0.414 * s, y + 0.802, d), 0.135, chalk);
      bar(trim, at(-0.51, y + 0.793 * s, d), at(0.51, y + 0.793 * s, d), 0.15, chalk);
      bar(trim, at(-0.32, y + 0.228 * s, d - 0.017), at(0.32, y + 0.228 * s, d - 0.017), 0.044, pine);
    }
    bar(trim, at(0, y - 0.69, d - 0.018), at(0, y + 0.69, d - 0.018), 0.045, pine);
    bar(trim, at(-0.53, y - 0.865, d + 0.033), at(0.53, y - 0.865, d + 0.033), 0.114, oxide);
  }
}

function porch(station: Station): void {
  const { shell: g, trim } = station;
  slab(g, 0, 1.86, 3.26, 2.11, 3.12, 1.63, chalk);
  slab(g, 0, 0.133, 4.12, 2.26, 0.177, 1.44, shade);
  slab(g, 0, 0.285, 4.09, 2.17, 0.147, 0.91, chalk);
  slab(g, 0, 0.414, 4.035, 2.09, 0.137, 0.456, shade);
  door(station, 0.473, 4.064, [0.508, 0.027, 0.011]);
  tri(g, [-1.055, 3.413, 4.072], [1.055, 3.413, 4.072], [0, 4.33, 4.072], [0, 0, 1], chalk);
  for (const s of sides) {
    face(g, [0, 4.37, 2.48], [0, 4.37, 4.38], [s * 1.33, 3.33, 4.38], [s * 1.33, 3.33, 2.48], [s, 1, 0], pine);
    bar(trim, [0, 4.346, 4.35], [s * 1.34, 3.307, 4.35], 0.128, chalk);
    slab(trim, s * 0.974, 1.72, 4.062, 0.19, 2.82, 0.19, white);
  }
  lamp(station, -0.95, 2.33, 4.16);
  slab(trim, 0, 3.189, 4.42, 2.75, 0.538, 0.11, oakBand);
  panel(trim, origin, 0, 3.189, 4.479, 2.688, 0.502, PAINT.station);
  panel(trim, origin, 0, 3.769, 4.081, 0.647, 0.324, PAINT.plate);
}

const oakBand: RGB = [0.34, 0.172, 0.073];

function gallery(station: Station, r: number, y: number, n: number): void {
  const { shell, trim } = station;
  for (let i = 0; i < n; i++) {
    const at = around(i, n), next = around(i + 1, n);
    const post = (h: number) => at(0, y + h, r);
    tube(trim, post(0), post(1.11), 0.046, 0.037, 6, red);
    tube(trim, post(0), post(0.159), 0.082, 0.062, 6, oxide);
    for (const h of [0.35, 0.706, 1.085]) {
      const top = h > 1, size = top ? 0.055 : 0.027;
      tube(top ? shell : trim, post(h), next(0, y + h, r), size, size, 5, red);
    }
  }
}

function crown(station: Station): void {
  const { shell: g, trim } = station;
  turned(g, 0, 0, 24, 18.84, 1.71, [
    [18.93, 3.76, shade], [19.135, 3.797, chalk], [19.181, 3.861, shade], [19.3, 3.856, white],
    [19.32, 1.971, shade], [19.58, 1.95, oxide], [19.6, 1.87, red],
    [21.93, 1.87, red], [22.018, 2.35, oxide], [22.195, 2.36, red], [22.23, 1.756, oxide],
    [22.414, 1.755, red], [22.427, 0, coal],
  ]);
  gallery(station, 3.57, 19.3, 18);
  gallery(station, 2.28, 22.2, 12);
  for (let i = 0; i < 12; i++) {
    const at = around(i, 12), next = around(i + 1, 12);
    if (i !== 0) tube(trim, at(0, 19.51, 1.86), at(0, 21.95, 1.86), 0.027, 0.03, 5, oxide);
    tube(g, at(0, 22.359, 1.681), at(0, 24.982, 1.681), 0.048, 0.057, 5, coal);
    tube(trim, at(0, 23.61, 1.68), next(0, 23.61, 1.68), 0.023, 0.023, 5, coal);
    tube(trim, at(0, 25.201, 1.936), at(0, 25.872, 1.565), 0.038, 0.032, 5, red);
    tube(trim, at(0, 25.872, 1.565), at(0, 26.521, 0.655), 0.032, 0.022, 5, red);
  }
  // Gasketed access hatch in the red watch room.
  slab(trim, 0, 20.536, 1.814, 1, 2.17, 0.153, oxide);
  slab(trim, 0, 20.547, 1.904, 0.866, 1.997, 0.042, red);
  slab(trim, 0, 20.931, 1.938, 0.624, 0.701, 0.042, pine);
  slab(trim, 0.289, 20.41, 1.987, 0.175, 0.04, 0.091, brass);
  for (const s of sides) {
    const at = around(3 * s, 12);
    tube(trim, at(0, 20.846, 1.776), at(0, 20.846, 1.924), 0.334, 0.315, 16, oxide);
    tube(trim, at(0, 20.846, 1.924), at(0, 20.846, 1.958), 0.315, 0.241, 16, brass);
    trim.seed = 0.93;
    tube(trim, at(0, 20.846, 1.958), at(0, 20.846, 1.971), 0.241, 0, 16, bulb);
    trim.seed = 0;
  }
  g.seed = 0.29;
  turned(g, 0, 0, 24, 24.903, 0, [
    [24.922, 1.77, brass], [24.93, 2.01, oxide], [25.155, 2.019, red], [25.23, 1.915, red],
    [25.86, 1.552, red], [26.3, 1.089, red], [26.55, 0.585, red], [26.668, 0.57, oxide],
    [26.977, 0.551, red], [27.091, 0.68, red], [27.298, 0.111, oxide], [27.32, 0, red],
  ]);
  g.seed = 0;
  // A white brass spindle, lightning rod and a swallow-tail wind vane.
  turned(trim, 0, 0, 8, 27.273, 0.063, [[height, 0.027, coal], [height, 0, brass]]);
  turned(trim, 0, 0, 10, 27.34, 0.076, [[27.552, 0.159, brass], [27.681, 0, brass]]);
  bar(trim, [-0.905, 28.025, 0], [0.837, 28.025, 0], 0.041, coal);
  for (const s of sides) {
    tri(trim, [-0.505, 28.03, 0], [-0.986, 28.19, 0], [-0.986, 27.87, 0], [0, 0, s], red);
    tri(trim, [0.979, 28.03, 0], [0.633, 28.148, 0], [0.633, 27.926, 0], [0, 0, s], coal);
  }
  station.lamps.push([0, focal, 0, 5.3]);
}

// Annular prisms on the lens drum. The alternating slopes carry reflections
// of the sea below, and the orange copper and white mantle above.
function fresnel(station: Station): void {
  const { shell, trim } = station;
  const ice: RGB = [0.58, 0.929, 0.872];
  turned(trim, 0, 0, 12, 22.42, 0.673, [[22.604, 0.404, brass], [22.71, 0.542, coal]]);
  for (const s of sides) {
    for (let i = 0; i < 5; i++) {
      const y = focal + s * (0.275 + 0.143 * i);
      const r = 0.775 - 0.046 * i;
      trim.seed = 1.25;
      tube(trim, [0, y - 0.067, 0], [0, y, 0], r - 0.098, r, 16, ice);
      trim.seed = 0.4;
      tube(trim, [0, y, 0], [0, y + 0.07, 0], r, r - 0.121, 16, glass);
    }
    trim.seed = 0;
    const y = focal + s * 0.933;
    tube(trim, [0, y - 0.047, 0], [0, y + 0.046, 0], 0.628, 0.628, 16, brass);
  }
  shell.seed = 4.5;
  turned(shell, 0, 0, 16, focal - 0.917, 0.434, [
    [focal - 0.219, 0.69, ice], [focal, 0.778, bulb], [focal + 0.218, 0.69, white], [focal + 0.913, 0.434, ice],
  ]);
  shell.seed = 0;
}

export function pilotTower(): Station {
  const station = new Station();
  foot(station.shell);
  spire(station);
  porch(station);
  crown(station);
  fresnel(station);
  return station;
}
