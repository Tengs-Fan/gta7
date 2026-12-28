// The public strip outside Southbank. Warm concrete for walkers, a worn two-way
// cycle lane, and cedar overlooks inset into the quay between the public slips.
import * as THREE from 'three';
import { STRAND } from '../../world/country/sunset';
import { INLET_CYCLE } from '../../world/country/inletRoads';
import { WEST_PASSAGES } from '../../world/country/westCity';
import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import {
  BASIN_WALK, MILL_WALK, FORGE_WALK, COAST_GARDENS, SEAWALL_ACCESS, SEAWALL_DECK_Y, SEAWALL_LENGTH, SEAWALL_LINE, SOUTH_LOOKOUTS,
} from '../../world/country/westSeawall';
import { lineCum, offsetLine } from '../../world/outline';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import { canvas, radialTexture, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { boxC, face, type V } from './parts';

const TAU = 2 * Math.PI;
const TILE = { kind: 'world', scale: 3 } as const;
const UP: V = [0, 1, 0];
const IRON: RGB = [0.051, 0.083, 0.089];
const OIL: RGB = [0.102, 0.161, 0.164];
const HOT: RGB = [0.95, 0.096, 0.021];
const OCHRE: RGB = [0.91, 0.55, 0.16];
const SHELL: RGB = [0.91, 0.85, 0.69];
const MAX_TILE = 32;
const LANE_U = 320 / 448;
const DECK = SEAWALL_DECK_Y;
const LAWN = CURB_H + 0.016;

/** A small stencil cut for the two directions. The raised hand, pedals and spokes
 * are a little oversized to stay recognizable on a long, foreshortened path. */
function stencils(c: CanvasRenderingContext2D): void {
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.fillStyle = c.strokeStyle = '#eeeacd';
  const line = (...pts: number[]) => {
    c.beginPath();
    c.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!);
    c.stroke();
  };
  for (const side of [-1, 1]) {
    c.save();
    c.translate(4.6 + 0.77 * side, 16.1);
    c.scale(0.86 * side, 1.28 * side);
    c.lineWidth = 0.084;
    for (const wheel of [-0.4, 0.4]) {
      c.beginPath();
      c.arc(wheel, 0, 0.232, 0, TAU);
      c.stroke();
    }
    line(-0.4, 0, -0.06, 0, 0.217, -0.31, -0.176, -0.31, -0.4, 0);
    line(-0.06, 0, -0.213, -0.43);
    line(-0.302, -0.43, -0.123, -0.43);
    line(0.4, 0, 0.155, -0.51, 0.33, -0.51);
    c.lineWidth = 0.14;
    line(0, -1, 0, -1.86);
    line(-0.34, -1.5, 0, -1.89, 0.34, -1.5);
    c.restore();
  }
  c.save();
  c.translate(1.38, 16);
  c.scale(1.13, 1.17);
  c.beginPath();
  c.arc(0.08, -0.72, 0.17, 0, TAU);
  c.fill();
  c.lineWidth = 0.154;
  line(-0.43, 0.03, -0.32, -0.31, 0.06, -0.47, 0.23, -0.17, 0.49, -0.07);
  c.lineWidth = 0.19;
  line(-0.42, 0.75, -0.12, 0.1, 0.037, -0.4);
  line(-0.1, 0.077, 0.21, 0.35, 0.29, 0.76);
  c.restore();
}

/** The two landing plaques share the narrow margin of the cycleway texture. */
function badge(c: CanvasRenderingContext2D): void {
  c.translate(384, 128);
  c.rotate(Math.PI / 2);
  c.fillStyle = '#235052';
  c.fillRect(-128, -61, 256, 122);
  c.strokeStyle = '#efbf62';
  c.lineWidth = 2.4;
  c.strokeRect(-114, -52, 228, 104);
  c.beginPath();
  c.arc(-76, -10, 19, Math.PI, 2 * Math.PI);
  c.fillStyle = '#f7bf5a';
  c.fill();
  c.strokeStyle = '#f4eccc';
  c.lineWidth = 4.7;
  for (let y = -3; y <= 20; y += 11) {
    c.beginPath();
    c.moveTo(-101, y);
    c.bezierCurveTo(-78, y + 10, -74, y - 10, -51, y);
    c.stroke();
  }
  c.textAlign = 'center';
  c.fillStyle = '#f4eccc';
  c.font = '21px Anton, sans-serif';
  c.fillText('SOUTHBANK', 28, -17, 142);
  c.font = '34px Anton, sans-serif';
  c.fillText('SEAWALL', 28, 18, 145);
  c.fillStyle = '#f7bf5a';
  c.font = 'bold 20px sans-serif';
  c.fillText((SEAWALL_LENGTH / 1000).toFixed(2) + ' km', 28, 42);
}

function paving(): THREE.Texture {
  const [sheet, c] = canvas(448, 1280);
  const rng = new Rng(1457);
  c.save();
  c.scale(320 / 6.2, sheet.height / MAX_TILE);
  c.fillStyle = '#857c6e';
  c.fillRect(0, 0, 6.2, MAX_TILE);
  for (let y = 0; y < MAX_TILE; y += 2) {
    c.fillStyle = rng.pick(['#c1b6a4', '#c4b9a5', '#beb29f', '#bbae9c']);
    c.fillRect(0.085, y + 0.02, 2.625, 1.965);
    c.fillStyle = '#d3c8b0';
    c.fillRect(0.13, y + 0.025, 2.55, 0.028);
    for (let k = 0; k < 4; k++) {
      c.fillStyle = rng.pick(['#d1a75b', '#dba655', '#c18d48']);
      c.fillRect(2.74, y + k * 0.5, 0.255, 0.465);
    }
  }
  c.fillStyle = '#46686b';
  c.fillRect(3.04, 0, 5.8, MAX_TILE);
  c.fillStyle = '#d8dfcf';
  for (const u of [3.105, 6.03]) c.fillRect(u, 0, 0.076, MAX_TILE);
  c.fillStyle = '#e9bd62';
  for (let i = 0; i < MAX_TILE; i += 4) c.fillRect(4.56, i + 1.17, 0.092, 1.66);
  stencils(c);
  c.restore();
  badge(c);
  // Aggregate and paint chips live in this texture, never additional geometry.
  const image = c.getImageData(0, 0, sheet.width, sheet.height);
  const pixels = image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const grain = rng.range(-14, 14) - (rng.chance(0.042) ? 27 : 0);
    for (let j = i; j < i + 3; j++) pixels[j] = pixels[j]! + grain;
  }
  c.putImageData(image, 0, 0);
  const map = toTexture(sheet);
  map.wrapS = THREE.ClampToEdgeWrapping;
  return map;
}

// The creek carries the seawall past both sides of the bridge underpasses.
function inletCycleway(): THREE.BufferGeometry {
  const g = new GeoBuilder();
  const u = LANE_U * 3.04 / 6.2;
  const y = CURB_H + 0.019;
  for (const p of INLET_CYCLE) {
    const left = offsetLine(p, -1.55), right = offsetLine(p, 1.55);
    const cum = lineCum(p);
    for (let i = 2; i < p.length; i += 2) {
      const a = cum[i / 2 - 1]! / MAX_TILE, b = cum[i / 2]! / MAX_TILE;
      g.quad(left[i - 2]!, y, left[i - 1]!, right[i - 2]!, y, right[i - 1]!,
        right[i]!, y, right[i + 1]!, left[i]!, y, left[i + 1]!, [u, a, LANE_U, a, LANE_U, b, u, b]);
    }
  }
  return g.build();
}

function pavingStrip(p: Float64Array, trim?: GeoBuilder): THREE.BufferGeometry {
  const g = new GeoBuilder();
  const left = offsetLine(p, -3), right = offsetLine(p, 3.2);
  const cum = lineCum(p);
  const y = CURB_H + 0.016;
  for (let i = 2; i < p.length; i += 2) {
    const a = cum[i / 2 - 1]! / MAX_TILE, b = cum[i / 2]! / MAX_TILE;
    g.quad(left[i - 2]!, y, left[i - 1]!, right[i - 2]!, y, right[i - 1]!,
      right[i]!, y, right[i + 1]!, left[i]!, y, left[i + 1]!, [0, a, LANE_U, a, LANE_U, b, 0, b]);
  }
  if (!trim) return g.build();
  for (const i of [0, p.length - 2]) {
    const sign = i ? -1 : 1;
    const a = p[i + 2 * sign]! - p[i]!, b = p[i + 2 * sign + 1]! - p[i + 1]!, n = Math.hypot(a, b);
    const q = (s: number, t: number): V => [
      p[i]! + (a * s - b * (t + 1.59 * sign)) / n, y + 0.005, p[i + 1]! + (b * s + a * (t + 1.59 * sign)) / n,
    ];
    // The crest is rotated a quarter turn on the atlas. Both copies face arrivals from the street.
    const u = 328 / 448, v = 440 / 448, l = 1 - 10 / 1280, r = 1 - 246 / 1280;
    g.quad(...q(0.22, -1.43), ...q(0.22, 1.43), ...q(2.18, 1.43), ...q(2.18, -1.43), [u, l, u, r, v, r, v, l]);
  }
  access(g, trim, left, y);
  return g.build();
}

function access(g: GeoBuilder, trim: GeoBuilder, outer: Float64Array, height: number): void {
  const y = CURB_H + 0.009;
  const u = LANE_U * 3.02 / 6.2;
  for (const path of [BASIN_WALK, MILL_WALK, FORGE_WALK, ...WEST_PASSAGES]) {
    const l = offsetLine(path, -1.25), r = offsetLine(path, 1.25);
    const cum = lineCum(path);
    for (let i = 2; i < path.length; i += 2) {
      const a = cum[i / 2 - 1]! / MAX_TILE, b = cum[i / 2]! / MAX_TILE;
      g.quad(l[i - 2]!, y, l[i - 1]!, r[i - 2]!, y, r[i - 1]!,
        r[i]!, y, r[i + 1]!, l[i]!, y, l[i + 1]!, [0, a, u, a, u, b, 0, b]);
    }
  }
  for (const { ax, az, bx, bz, crossing } of SEAWALL_ACCESS) {
    const d = Math.hypot(bx - ax, bz - az), ux = (bz - az) / d, uz = (ax - bx) / d;
    const q = (s: number, t: number, h: number): V => [ax + ux * t - uz * s, h, az + uz * t + ux * s];
    const v = 0.5 * d / MAX_TILE;
    const uv = [u, -v, u, v, 0, v, 0, -v];
    if (!crossing) {
      // Flare into the full width of the promenade at each landing, keeping the
      // ochre tactile strip on the cycle-lane side as the approach turns.
      const i = ax < bx ? 0 : outer.length - 2, side = i ? 1 : -1;
      face(g, q(0, side, y), [SEAWALL_LINE[i]!, height, SEAWALL_LINE[i + 1]!],
        [outer[i]!, height, outer[i + 1]!], q(0, -side, y), UP, SHELL, uv);
      continue;
    }
    g.quad(...q(0, -1, y), ...q(d, -1, y), ...q(d, 1, y), ...q(0, 1, y), uv);
    // Short transverse stripes announce pedestrian crossings of the cycle lane.
    const h = CURB_H + 0.022;
    for (let j = 0; j < 5; j++) {
      const a = d - 4.55 + 0.59 * j;
      face(trim, q(a, -0.88, h), q(a + 0.25, -0.88, h), q(a + 0.25, 0.88, h), q(a, 0.88, h), UP, SHELL);
    }
  }
}

/** Four reflective tapes on the cork float, with a captive rope and two mounting hooks. */
function lifeRing(g: GeoBuilder, x: number): void {
  const h = DECK + 0.684;
  for (const rope of [false, true]) {
    const sides = rope ? 4 : 8, tube = rope ? 0.014 : 0.085;
    // Each section ends on the next one's radial plane, including at the four knots.
    const at = (i: number, j: number): V => {
      const a = TAU * i / 24, b = TAU * j / sides;
      const r = tube * Math.cos(b) + (rope ? 0.397 + 0.065 * Math.abs(Math.sin(2 * a)) : 0.318);
      return [x + r * Math.sin(a), h + r * Math.cos(a), -0.7 + tube * Math.sin(b)];
    };
    for (let i = 0; i < 24; i++) for (let j = 0; j < sides; j++) {
      g.quad(...at(i, j), ...at(i, j + 1), ...at(i + 1, j + 1), ...at(i + 1, j), [0, 0, 0, 1, 1, 1, 1, 0],
        rope || i % 6 === 0 || i % 6 === 5 ? SHELL : HOT);
    }
  }
  for (const u of [x - 0.23, x + 0.23]) boxC(g, u - 0.024, h + 0.103, -0.83, u + 0.024, h + 0.15, -0.425, IRON, true);
}

// Render these four short railings and the non-reflective trim in one vertex-colour batch.
function timber(g: GeoBuilder, wood: GeoBuilder, shade: GeoBuilder): void {
  const rng = new Rng(5973);
  for (const { f, half, depth, seats } of SOUTH_LOOKOUTS) {
    const n = Math.round(depth / 0.23);
    g.flat(-half, -depth, half, 0, DECK - 0.004, TILE, IRON);
    for (let i = 0; i < n; i++) {
      const z = -depth + i * depth / n;
      const stock: RGB = [1.18, 0.99, 0.85];
      wood.flat(-half, z + 0.008, half, z + depth / n - 0.008, DECK, TILE, scaleRgb(stock, rng.range(0.81, 1.11)));
    }
    const count = Math.round(half);
    for (let i = 0; i <= count; i++) {
      const u = -half + 0.09 + (half - 0.09) * 2 * i / count;
      boxC(g, u - 0.113, DECK, -0.572, u + 0.113, DECK + 0.06, -0.34, IRON);
      boxC(g, u - 0.057, DECK + 0.06, -0.52, u + 0.057, DECK + 1.02, -0.39, OIL);
      boxC(g, u - 0.071, DECK + 0.877, -0.532, u + 0.071, DECK + 0.96, -0.376, OCHRE);
    }
    for (const y of [0.27, 0.51, 0.75, 0.99]) boxC(g, -half, DECK + y, -0.48, half, DECK + y + 0.038, -0.43, IRON, true);
    boxC(g, -half, DECK + 1.016, -0.55, half, DECK + 1.09, -0.36, [0.41, 0.184, 0.058], true);
    lifeRing(g, half - 2.1);
    if (half > 15) lifeRing(g, -half + 2.1);
    for (const u of seats) shade.flat(u - 1.55, 0.12 - depth, u + 1.55, 1.98 - depth, DECK + 0.002, { kind: 'unit' });
    g.stand(f);
    wood.stand(f);
    shade.stand(f);
  }
}

function gardens(view: CountryView, trim: GeoBuilder, shade: GeoBuilder): void {
  const { ground, wet } = view.city;
  const scale = ground.tile('grass');
  const lawn = new GeoBuilder();
  for (const { x, z, outline: p, plants } of COAST_GARDENS) {
    const edge = offsetLine(p, -0.24, true);
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length;
      lawn.tri(x, LAWN, z, p[j]!, LAWN, p[j + 1]!, p[i]!, LAWN, p[i + 1]!,
        [x / scale, -z / scale, p[j]! / scale, -p[j + 1]! / scale, p[i]! / scale, -p[i + 1]! / scale]);
      face(trim, [p[i]!, LAWN, p[i + 1]!], [p[j]!, LAWN, p[j + 1]!], [edge[j]!, CURB_H + 0.004, edge[j + 1]!],
        [edge[i]!, CURB_H + 0.004, edge[i + 1]!], UP, i % 6 ? [0.24, 0.193, 0.13] : [0.32, 0.267, 0.19]);
    }
    for (const { x, z, kind, size } of plants) {
      const r = size * (kind === 'bush' ? 1.36 : 2.28);
      shade.flat(x - r, z - r, x + r, z + r, LAWN + 0.002, { kind: 'unit' });
    }
  }
  const grass = ground.material('grass');
  grass.roughnessMap = null;
  grass.color.multiply(new THREE.Color(0.85, 0.93, 0.82));
  grass.normalScale.multiplyScalar(0.45);
  view.add(lawn.build(), ground.patch(wet.patch(grass, true), 'grass'), { name: 'southbank-gardens', split: false });
}

export function buildWestSeawall(view: CountryView): void {
  const map = paving(), shadow = radialTexture(u => (1 - u * u) ** 3, 64);
  view.city.kitTextures.push(map, shadow);
  const trim = new GeoBuilder(true), wood = new GeoBuilder(true), shade = new GeoBuilder();
  timber(trim, wood, shade);
  gardens(view, trim, shade);
  const asphalt = view.city.wet.patch(new THREE.MeshStandardMaterial({ map, roughness: 0.81 }));
  view.add(inletCycleway(), asphalt, { name: 'inlet-cycleway', split: false });
  view.add(pavingStrip(STRAND), asphalt, { name: 'sunset-cycleway', split: false });
  view.add(pavingStrip(SEAWALL_LINE, trim), asphalt, { name: 'southbank-seawall', split: false });
  const cedar = view.city.surface('wood');
  cedar.vertexColors = true;
  view.add(wood.build(), view.city.wet.patch(cedar), { name: 'southbank-cedar', split: false });
  view.add(trim.build(), view.city.wet.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })),
    { name: 'southbank-lookouts', split: false, shadow: true });
  view.add(shade.build(), new THREE.MeshBasicMaterial({ map: shadow, color: 0x201914, opacity: 0.5,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    { name: 'southbank-verge-shade', split: false, receive: false });
}
