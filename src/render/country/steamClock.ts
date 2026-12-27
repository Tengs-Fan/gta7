// A four-dial corner clock, the cylinder and running gear in its glazed cabinet,
// and the globe standards along the two shopfronts. All heights are above the kerb.
import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { CURB_H } from '../../world/constants';
import { INLET_LAMPS, jetPressure, quarterAge, STEAM_CLOCK } from '../../world/country/steamClock';
import { frame, tube } from '../city/parks';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { bakeStall, stallMaterial } from './cedarStalls';
import type { CountryView } from './index';
import { boxC, type V } from './parts';
import { PLATE, saltworksPavers, saltworksSheet } from './steamClockArt';

const { x: X, z: Z, dial, whistle } = STEAM_CLOCK;
const TAU = Math.PI * 2;
const sides = [0, 1, 2, 3].map(i => frame(0, 0, 0, i * TAU / 4));
const signs = [-1, 1];
const iron: RGB = [0.026, 0.052, 0.053], enamel: RGB = [0.029, 0.119, 0.109];
const brass: RGB = [0.85, 0.458, 0.114], glint: RGB = [1.01, 0.736, 0.311];
const bronze: RGB = [0.35, 0.166, 0.058], copper: RGB = [0.59, 0.203, 0.084];
const slate: RGB = [0.149, 0.166, 0.166], white: RGB = [1, 1, 1], black: RGB = [0.005, 0.009, 0.013];
const glow: RGB = [0.99, 0.87, 0.64];
type At = ReturnType<typeof frame>;

function panel(g: GeoBuilder, at: At, u: number, y: number, d: number, w: number, h: number, uv: number[], paint = white): void {
  g.quad(...at(u - w / 2, y - h / 2, d), ...at(u + w / 2, y - h / 2, d),
    ...at(u + w / 2, y + h / 2, d), ...at(u - w / 2, y + h / 2, d), uv, paint);
}

/** A turned piece, with a colour for each course and no internal caps. */
function lathe(g: GeoBuilder, x: number, z: number, n: number, y: number, r: number, courses: [number, number, RGB][]): void {
  for (const [top, radius, paint] of courses) {
    tube(g, [x, y, z], [x, top, z], r, radius, n, paint);
    r = radius;
    y = top;
  }
}

function globe(g: GeoBuilder, x: number, y: number, z: number, r: number, paint: RGB, n = 10): void {
  for (let i = -3; i < 3; i++) {
    const a = i * TAU / 12, b = (i + 1) * TAU / 12;
    tube(g, [x, y + r * Math.sin(a), z], [x, y + r * Math.sin(b), z],
      r * Math.cos(a), r * Math.cos(b), n, scaleRgb(paint, 0.94 + 0.16 * Math.sin(a)));
  }
}

// The four corner columns continue up through the cornice. A flared cap on each one
// carries a little relief pipe beside the tall whistle.
function casework(g: GeoBuilder): void {
  const square = (r: number, bottom: number, top: number, color: RGB) =>
    boxC(g, -r, bottom, -r, r, top, r, color, true);
  square(STEAM_CLOCK.plinth, 0.004, 0.125, slate);
  square(0.627, 0.125, 0.218, scaleRgb(slate, 1.36));
  square(0.562, 0.218, 0.319, iron);
  square(0.53, 0.319, 0.36, brass);
  square(0.463, 0.36, 0.974, iron);
  square(0.52, 0.966, 1.025, enamel);
  square(0.538, 1.025, 1.059, brass);
  square(0.48, 1.059, 1.137, iron);
  square(0.45, 2.52, 2.615, iron);
  square(0.511, 2.615, 2.68, brass);
  square(0.572, 2.68, 2.757, enamel);
  square(0.657, 2.757, 2.86, iron);
  square(STEAM_CLOCK.head, 2.86, 2.912, brass);
  square(0.645, 2.912, 4.258, iron);
  square(0.68, 4.24, 4.306, brass);
  square(0.717, 4.306, 4.38, iron);
  square(0.672, 4.38, 4.409, glint);

  // Concave sheet-copper roof between the hip rolls.
  for (const at of sides) {
    for (const [r, y, s, top] of [[0.684, 4.409, 0.36, 4.52], [0.36, 4.52, 0.201, 4.66]] as const) {
      g.quad(...at(-r, y, r), ...at(r, y, r), ...at(s, top, s), ...at(-s, top, s), PLATE.plain, enamel);
      tube(g, at(r, y, r), at(s, top, s), 0.022, 0.018, 6, brass);
    }
    const [x, , z] = at(0.395, 0, 0.395);
    lathe(g, x, z, 10, 0.343, 0.079, [
      [0.952, 0.077, enamel], [1.123, 0.103, iron], [1.178, 0.103, bronze], [1.21, 0.087, brass],
      [1.288, 0.067, iron], [2.411, 0.067, enamel], [2.475, 0.097, brass], [2.522, 0.097, bronze], [2.67, 0.08, iron],
    ]);
    for (const u of [-0.031, 0.031]) tube(g, at(0.395 + u, 1.281, 0.452), at(0.395 + u, 2.42, 0.452), 0.009, 0.009, 5, brass);

    const [a, , b] = at(0.59, 0, 0.59);
    lathe(g, a, b, 10, 2.906, 0.088, [
      [3.049, 0.076, brass], [4.09, 0.068, enamel], [4.176, 0.086, brass], [4.26, 0.08, bronze],
      [4.421, 0.072, iron], [4.506, 0.058, bronze], [4.548, 0.038, glint],
    ]);
    globe(g, a, 4.591, b, 0.067, brass, 8);
    lathe(g, x, z, 10, 4.46, 0.066, [
      [4.57, 0.074, bronze], [4.598, 0.052, glint], [4.936, 0.052, brass], [4.962, 0.066, glint], [4.975, 0, iron],
    ]);
    tube(g, at(0.395, 4.755, 0.395), at(0, 4.669, 0), 0.024, 0.024, 7, bronze);

    // A raised bezel and a bright narrow bevel around the enamel.
    tube(g, at(0, dial, 0.642), at(0, dial, 0.692), 0.618, 0.602, 48, bronze);
    tube(g, at(0, dial, 0.692), at(0, dial, 0.704), 0.602, 0.567, 48, glint);
    tube(g, at(0, dial, 0.704), at(0, dial, 0.707), 0.567, 0.533, 48, brass);
    tube(g, at(0, dial, 0.707), at(0, dial, 0.709), 0.533, 0, 48, iron);
    for (const i of signs) for (const j of signs) {
      const relief = (d: number) => at(0.452 * i, dial + 0.46 * j, d);
      tube(g, relief(0.64), relief(0.665), 0.051, 0.053, 8, bronze);
      tube(g, relief(0.665), relief(0.702), 0.053, 0, 8, glint);
    }
    // A brass bead at each corner of the square casting and shallow grooves at the cornice.
    for (const y of [2.964, 4.19]) {
      tube(g, at(-0.552, y, 0.649), at(0.552, y, 0.649), 0.009, 0.009, 4, brass);
    }
    for (let j = -5; j <= 5; j++) {
      tube(g, at(0.107 * j, 2.787, 0.66), at(0.107 * j, 2.859, 0.66), 0.029, 0.032, 4, bronze);
    }
    const centre = at(0, dial, 0.748);
    globe(g, ...centre, 0.039, brass, 8);
  }
  lathe(g, 0, 0, 18, 4.64, 0.283, [
    [4.707, 0.283, bronze], [4.741, 0.237, glint], [4.829, 0.167, iron], [4.872, 0.159, brass],
    [4.935, 0.131, bronze], [4.974, 0.127, black], [5.036, 0.154, glint], [5.347, 0.151, brass],
    [5.396, 0.177, bronze], [whistle, 0.177, glint], [whistle + 0.002, 0, black],
  ]);
}

function works(g: GeoBuilder): void {
  g.seed = 0.34;
  lathe(g, 0, 0, 14, 1.134, 0.19, [
    [1.21, 0.19, bronze], [1.266, 0.155, glint], [1.83, 0.155, copper],
    [1.89, 0.167, brass], [1.97, 0.111, bronze], [2.56, 0.105, iron],
  ]);
  for (const y of [1.363, 1.578]) {
    lathe(g, 0, 0, 14, y, 0.156, [[y + 0.013, 0.173, bronze], [y + 0.036, 0.173, glint], [y + 0.043, 0.158, brass]]);
  }
  for (const at of sides) {
    const bar = (x: number, y: number) => at(x, y, 0.23);
    for (const i of signs) {
      tube(g, bar(i * 0.281, 1.128), bar(i * 0.281, 2.55), 0.024, 0.024, 7, brass);
      for (const y of [1.26, 1.54, 2.34]) tube(g, bar(i * 0.281, y), bar(i * 0.281, y + 0.064), 0.038, 0.038, 7, bronze);
      const arch = (a: number) => at(i * 0.326 * Math.cos(a), 2.183 + 0.344 * Math.sin(a), 0.405);
      for (let k = 0; k < 6; k++) tube(g, arch(k * TAU / 24), arch((k + 1) * TAU / 24), 0.014, 0.014, 6, glint);
      tube(g, at(i * 0.27, 2.388, 0.405), at(i * 0.27, 2.523, 0.405), 0.011, 0.011, 5, brass);
      tube(g, at(i * 0.325, 1.319, 0.405), at(i * 0.22, 1.135, 0.405), 0.012, 0.012, 6, brass);
      tube(g, at(i * 0.15, 2.16, 0), at(i * 0.15, 2.16, 0.281), 0.031, 0.031, 7, glint);
    }
    tube(g, at(0, 1.793, 0.126), at(0, 1.793, 0.283), 0.102, 0.107, 16, bronze);
    tube(g, at(0, 1.793, 0.283), at(0, 1.793, 0.299), 0.107, 0.093, 16, brass);
  }
  g.seed = 0;
}

type Light = [x: number, y: number, z: number, power: number];
function standard(g: GeoBuilder, x: number, z: number, lights: Light[]): void {
  lathe(g, x, z, 9, 0, 0.163, [
    [0.09, 0.163, iron], [0.15, 0.128, enamel], [0.19, 0.131, bronze], [0.68, 0.112, iron],
    [0.741, 0.126, brass], [0.87, 0.067, iron], [2.817, 0.048, iron], [2.897, 0.09, brass],
    [2.992, 0.062, iron], [3.544, 0.046, iron],
  ]);
  const arm = frame(x, 0, z, Math.PI / 4);
  for (const sign of signs) {
    const point = (u: number, y: number) => arm(u * sign, y, 0);
    const bracket = [point(0, 2.879), point(0.282, 2.886), point(0.49, 2.996), point(0.559, 3.17)];
    for (let i = 1; i < bracket.length; i++) tube(g, bracket[i - 1]!, bracket[i]!, 0.039, 0.034, 6, iron);
    tube(g, point(0, 3.15), point(0.51, 3.15), 0.022, 0.022, 6, iron);
    tube(g, point(0, 2.203), point(0.33, 2.838), 0.019, 0.019, 5, iron);
    for (const k of signs) tube(g, point(0.43, 2.96), point(0.45 + k * 0.136, 2.55), 0.008, 0.008, 4, bronze);
    const [u, , v] = point(0.45, 0);
    lathe(g, u, v, 8, 2.315, 0.074, [[2.345, 0.122, iron], [2.508, 0.211, bronze], [2.533, 0.222, brass], [2.559, 0.223, iron]]);
  }
  for (const sign of [-1, 0, 1]) {
    const [u, y, v] = arm(0.559 * sign, sign ? 3.385 : 3.814, 0);
    lathe(g, u, v, 8, y - 0.306, 0.042, [[y - 0.253, 0.067, brass], [y - 0.152, 0.123, iron], [y - 0.126, 0.135, bronze]]);
    g.seed = 3.3;
    globe(g, u, y, v, sign ? 0.206 : 0.238, glow, 12);
    g.seed = 0;
  }
  lights.push([x, 3.44, z, 1.5]);
}

function metalwork() {
  const g = new GeoBuilder(true, true);
  const lights: Light[] = [[0, 1.93, 0, 0.97], [0, dial, 0, 0.49]];
  casework(g);
  works(g);
  for (const { x, z } of INLET_LAMPS) standard(g, x - X, z - Z, lights);
  const plain = g.vertexCount;
  for (const at of sides) {
    g.seed = 1.57;
    panel(g, at, 0, dial, 0.713, 1.089, 1.089, PLATE.dial);
    g.seed = 0.84;
    panel(g, at, 0, 1.793, 0.298, 0.19, 0.19, PLATE.gauge);
    g.seed = 0.37;
    panel(g, at, 0, 0.667, 0.472, 0.706, 0.365, PLATE.brass);
  }
  g.seed = 0.16;
  for (const { x, z } of INLET_LAMPS) for (const i of signs) for (let j = 0; j < 6; j++) {
    const at = frame(x + Math.SQRT1_2 * 0.45 * i - X, 0, z - Math.SQRT1_2 * 0.45 * i - Z, TAU * j / 6);
    panel(g, at, 0, 2.552, 0.075, 0.677, 0.427, PLATE.flowers);
  }
  const geo = bakeStall(g.build(), lights);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < plain; i++) uv.setXY(i, PLATE.plain[0]!, PLATE.plain[1]!);
  return geo;
}

/** Eight hands, two counter-rotating wheels per face and a pendulum just behind each pane.
 * Only this small position buffer changes. Clockwise goes towards local +x on all four faces. */
function movement() {
  const g = new GeoBuilder(true, true);
  const bearings: Array<{ start: number; end: number; u: number; y: number; axis: V; part: number }> = [];
  for (const at of sides) {
    const axis = at(1, 0, 0);
    let start = g.vertexCount;
    const turn = (u: number, y: number, part: number) => {
      bearings.push({ start, end: g.vertexCount, u, y, axis, part });
      start = g.vertexCount;
    };
    for (const part of [0, 1]) {
      const d = part ? 0.736 : 0.726, w = part ? 0.017 : 0.027, length = part ? 0.47 : 0.299;
      panel(g, at, 0, dial + 0.27 * length, d, 1.6 * w, 0.91 * length, PLATE.plain, black);
      const tip = (r: number, a: number) => at(w * r, dial + length * a, d);
      g.quad(...tip(0, 0.46), ...tip(1.64, 0.65), ...tip(0, 1), ...tip(-1.64, 0.65), PLATE.plain, black);
      turn(0, dial, part);
    }
    g.seed = 0.72;
    for (const i of signs) {
      panel(g, at, i * 0.15, 2.16, 0.28, 0.33, 0.33, PLATE.wheel);
      turn(i * 0.15, 2.16, i < 0 ? 2 : 3);
    }
    panel(g, at, 0, 1.623, 0.26, 0.022, 0.503, PLATE.plain, glint);
    globe(g, ...at(0, 1.377, 0.273), 0.091, brass, 8);
    turn(0, 1.844, 4);
    g.seed = 0;
  }
  const geo = bakeStall(g.build(), []);
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) if (uv.getX(i) === 0 || uv.getX(i) === 1) uv.setXY(i, PLATE.plain[0]!, PLATE.plain[1]!);
  const rest = p.clone();
  p.setUsage(THREE.DynamicDrawUsage);
  function update(hour: number, time: number): void {
    const drive = time * TAU / 6;
    const angles = [hour * TAU / 12, hour * TAU, drive, Math.PI / 24 - drive, 0.348 * Math.sin(time * Math.PI)];
    for (const { start, end, u, y, axis, part } of bearings) {
      const a = angles[part]!, sin = Math.sin(a), cos = Math.cos(a);
      for (let i = start; i < end; i++) {
        const x = rest.getX(i), z = rest.getZ(i);
        const dx = x * axis[0] + z * axis[2] - u, dy = rest.getY(i) - y;
        const du = (cos - 1) * dx + sin * dy;
        p.setXYZ(i, x + axis[0] * du, y + dy * cos - dx * sin, z + axis[2] * du);
      }
    }
    p.needsUpdate = true;
  }
  return { geo, update };
}

/** A brick carpet following both shopfronts, as far as the little bridge of lanterns.
 * Dark soldier courses follow the kerb, with a ring of brass minute marks at the clock. */
function pavement(view: CountryView) {
  const g = new GeoBuilder(true);
  const tile = { kind: 'world', scale: 3.13 } as const;
  const y = 0.003;
  const west = -3558.32 - X, south = 54 - Z, front = 28 - Z, end = -3520 - X;
  g.flat(west, -4.37, 4.37, front, y, tile, white);
  g.flat(end, front, 4.37, south, y, tile, white);
  const edging: RGB = [0.38, 0.52, 0.58];
  for (const [u, d] of [[4.348, 0.327], [3.862, 0.095]] as const) {
    g.flat(west, -u, u, -u + d, y + 0.002, tile, edging);
    g.flat(u - d, -u + d, u, south, y + 0.002, tile, edging);
  }
  g.flat(west, -4.37, west + 0.22, front, y + 0.003, tile, edging);
  g.flat(end, south - 0.22, 4.37, south, y + 0.003, tile, edging);
  const arc = (i: number, radius: number): V => [radius * Math.sin(i * TAU / 60), y + 0.002, radius * Math.cos(i * TAU / 60)];
  for (let i = 0; i < 60; i++) {
    const band = (before: number, after: number, inside: number, outside: number, paint: RGB) => {
      const a = arc(before, outside), b = arc(after, outside), c = arc(after, inside), d = arc(before, inside);
      g.quad(...a, ...b, ...c, ...d, [0, 0, 0.1, 0, 0.1, 0.077, 0, 0.077], paint);
    };
    band(i, i + 1, 1.27, 1.36, [2.1, 2.68, 2.3]);
    band(i, i + 1, 1.7, 1.76, [1.8, 2.14, 1.4]);
    const h = i % 5 ? 0.11 : 0.32;
    band(i - h, i + h, 1.36, 1.7, i % 5 ? [2.25, 2.65, 1.36] : [2.8, 3.11, 1.83]);
    band(i + h, i + 1 - ((i + 1) % 5 ? 0.11 : 0.32), 1.36, 1.7, edging);
  }
  const map = saltworksPavers();
  view.city.kitTextures.push(map);
  const mat = view.city.wet.patch(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.92 }), false, 'high');
  return new THREE.Mesh(g.build(), mat);
}

/** A few wisps vent between quarters. When the valve opens, each parcel
 * inherits that moment's pressure and keeps drifting after the jet stops. */
function mist(map: THREE.Texture) {
  const g = new GeoBuilder(true, true);
  const soft = (x: number, z: number, r: number, y: number, color: RGB, opacity: number) => {
    g.seed = opacity;
    g.quad(x - r, y, z + r, x + r, y, z + r, x + r, y, z - r, x - r, y, z - r, PLATE.light, color);
  };
  soft(0, 0, 1.74, 0.009, black, 0.874);
  for (const { x, z } of INLET_LAMPS) soft(x - X, z - Z, 0.68, 0.009, black, 0.68);
  for (const at of sides) {
    g.seed = 0.106;
    panel(g, at, 0, 1.828, 0.397, 0.7, 1.392, PLATE.plain, [0.304, 0.611, 0.699]);
    g.seed = 0.146;
    g.quad(...at(-0.324, 1.554, 0.399), ...at(-0.324, 1.342, 0.399),
      ...at(0.288, 2.501, 0.399), ...at(0.175, 2.501, 0.399), PLATE.plain, white);
  }
  const pools = g.vertexCount;
  soft(0, 0, 2.56, 0.011, [1, 0.446, 0.107], 0.126);
  for (const { x, z } of INLET_LAMPS) soft(x - X, z - Z, 3.88, 0.038, [1, 0.537, 0.206], 0.099);

  const lamps = g.vertexCount;
  g.seed = 0.26;
  for (const { x, z } of INLET_LAMPS) panel(g, frame(x - X, 0, z - Z, 0), 0, 3.54, 0, 2.513, 2.513, PLATE.light, glow);
  const steam = g.vertexCount, count = 24;
  for (let i = 0; i < count; i++) panel(g, sides[0]!, 0, whistle + i / 6, 0, 1, 1, PLATE.steam);
  const geo = g.build(), p = geo.getAttribute('position'), seed = geo.getAttribute('aSeed'), c = geo.getAttribute('color');
  const rgba = new THREE.BufferAttribute(new Float32Array(p.count * 4), 4).setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < p.count; i++) rgba.setXYZW(i, c.getX(i), c.getY(i), c.getZ(i), seed.getX(i));
  geo.setAttribute('color', rgba);
  geo.deleteAttribute('aSeed');
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, map, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);

  function update(x: number, z: number, time: number, hour: number, night: number): void {
    const dx = x - X, dz = z - Z;
    const billboard = (first: number, x: number, y: number, z: number, r: number, rot: number) => {
      const distance = Math.hypot(dx - x, dz - z) || 1;
      const nx = (dx - x) / distance, nz = (dz - z) / distance;
      const cos = Math.cos(rot) * r, sin = Math.sin(rot) * r;
      for (let k = 0; k < 4; k++) {
        const u = k === 0 || k === 3 ? -1 : 1, v = k < 2 ? -1 : 1;
        const w = u * cos + v * sin;
        p.setXYZ(first + k, x + w * nz, y - u * sin + v * cos, z - w * nx);
      }
    };
    for (let i = pools; i < steam; i++) rgba.setW(i, night * night * seed.getX(i));
    for (let i = 0; i < INLET_LAMPS.length; i++) {
      const { x, z } = INLET_LAMPS[i]!;
      billboard(lamps + 4 * i, x - X, 3.54, z - Z, 1.321, 0);
    }
    const age = quarterAge(hour);
    for (let i = 0; i < count; i++) {
      const first = steam + 4 * i;
      const t = (time / 2.4 + i / count) % 1;
      const pressure = jetPressure((age + 15 - t * 2.4) % 15);
      const lift = t * (0.764 + 3.348 * pressure);
      const swirl = time * 1.54 + 3.417 * i;
      const r = (0.102 + 0.62 * t) * (0.65 + 1.09 * pressure);
      const drift = t * t * (0.639 + pressure * 0.75);
      const fade = (1 - smoothstep(0.16, 0.99, t)) * (0.146 + pressure * 0.721);
      const light = 0.974 - night * 0.41 - t * 0.176;
      for (let k = first; k < first + 4; k++) rgba.setXYZW(k, light, light, light * 1.046, fade);
      billboard(first, drift + r * 0.38 * Math.sin(swirl), whistle + lift, 0.32 * r * Math.cos(swirl), r, swirl);
    }
    p.needsUpdate = rgba.needsUpdate = true;
  }
  return { mesh, update };
}

export function buildSteamClock(view: CountryView): void {
  const { nightU } = view.city;
  const group = new THREE.Group();
  group.name = 'saltworks';
  group.position.set(X, CURB_H, Z);
  const map = saltworksSheet();
  const metal = stallMaterial(view, 'saltworks', map);
  metal.roughness = 0.43;
  const body = new THREE.Mesh(metalwork(), metal);
  body.castShadow = body.receiveShadow = true;
  body.name = 'saltworks-iron';
  const drive = movement();
  const wheels = new THREE.Mesh(drive.geo, metal);
  wheels.name = 'saltworks-movement';
  const glass = mist(map);
  glass.mesh.name = 'saltworks-steam';
  const walk = pavement(view);
  walk.name = 'saltworks-brick';
  walk.receiveShadow = true;
  group.add(body, wheels, glass.mesh, walk);
  view.moving.add(group);
  view.city.detailed({
    update(x, z, reach) {
      const d2 = (x - X) ** 2 + (z - Z) ** 2;
      group.visible = d2 < Math.max(184, reach * 1.6) ** 2;
      if (!group.visible) return;
      const hour = nightU.hour.value, time = nightU.time.value;
      drive.update(hour, time);
      glass.mesh.visible = d2 < Math.max(92, reach) ** 2;
      if (glass.mesh.visible) glass.update(x, z, time, hour, nightU.night.value);
    },
  });
}
