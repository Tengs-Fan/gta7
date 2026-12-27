// Tops seen from Keel Street, across the inlet and from the aircraft.
// Everything wraps the roof plant room in the last survey setback.
// Each rib is a real shadow caster. The lights share the window-sign atlas.
import type { WestBuilding, WestRoof } from '../../world/country/westBlocks';
import { prism } from '../city/rooftops';
import { type GeoBuilder, type RGB, scaleRgb } from '../geo';
import { strut } from '../setPieceModels';
import { on, sides } from './burrardTowers';
import type { Region } from './harbourWindows';
import { boxC, face, type V } from './parts';

const bronze: RGB = [0.61, 0.34, 0.13];
const zinc: RGB = [0.34, 0.43, 0.46];
const cloud: RGB = [0.82, 0.83, 0.76];
const slate: RGB = [0.066, 0.113, 0.126];
const aqua: RGB = [0.26, 0.88, 0.87];
const ivory: RGB = [1, 0.75, 0.39];
const plain = [0, 0, 1, 0, 1, 1, 0, 1];

function light(g: GeoBuilder, a: V, b: V, thickness: number, uv: number[], c: RGB) {
  strut(g, a, b, thickness, c, uv, false);
}

// The truss at Sounder continues over the last floor to form two
// unequal, folded triangles. Dark perforated metal behind gold framing.
function folded(g: GeoBuilder, paint: GeoBuilder, foot: WestRoof, r: WestRoof, uv: number[]) {
  const x = (r.minX + r.maxX) / 2, z = (r.minZ + r.maxZ) / 2;
  for (const [k, side] of sides(foot).entries()) {
    const [ax, az] = side.at(0, -0.24), [bx, bz] = side.at(side.len, -0.24);
    const low = foot.h + 0.23, peak = k % 2 ? r.h - 3.2 : r.h - 0.31;
    const [tx, tz] = side.at(k % 2 ? side.len * 0.31 : side.len * 0.77, -2.67);
    const tip: V = [tx, peak, tz], left: V = [ax, low, az], right: V = [bx, low, bz];
    const normal: V = [(ax + bx) / 2 - x, 0.14, (az + bz) / 2 - z];
    const edge = (start: V, f: number): V => [start[0] + f * (tx - start[0]), low + f * (peak - low), start[2] + f * (tz - start[2])];
    for (let j = 0; j < 12; j++) {
      const a = j / 12, b = (j + 0.98) / 12;
      face(g, edge(left, a), edge(right, a), edge(right, b), edge(left, b), normal, j % 3 ? slate : scaleRgb(slate, 1.31));
      strut(g, edge(left, a), edge(right, a), 0.17, zinc, plain, false);
    }
    for (const start of [left, right]) {
      strut(g, start, tip, 0.57, bronze, plain);
      const push = (p: V): V => [p[0] + normal[0] * 0.05, p[1], p[2] + normal[2] * 0.05];
      light(paint, push(start), push(tip), 0.177, uv, ivory);
    }
  }
}

// White swept ribs beyond the vertical fins. The two faces form one
// undulating edge that rises towards the market, open between blades.
function feather(g: GeoBuilder, paint: GeoBuilder, foot: WestRoof, r: WestRoof, uv: number[]) {
  for (const edge of [foot.minZ + 0.27, foot.maxZ - 0.27]) {
    const front = edge < r.minZ;
    const count = 16;
    let last: V | null = null;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const x = foot.minX + 0.44 + t * (foot.maxX - foot.minX - 0.88);
      const y = foot.h + 3.48 + (r.h - foot.h - 3.81) * Math.pow(Math.sin(1.59 * t), 1.1);
      const z = edge + (front ? 1.15 : -1.15) * (1 - t);
      const a: V = [x, foot.h, edge], b: V = [x - 0.08 * (y - foot.h), y, z];
      const high: V = [b[0], b[1] + 0.13, b[2]];
      strut(g, a, b, 0.33, cloud, plain);
      if (last) light(paint, last, high, 0.205, uv, aqua);
      if (i % 4 === 0) strut(g, b, [b[0], b[1], front ? r.minZ + 0.26 : r.maxZ - 0.26], 0.21, zinc, plain);
      last = high;
    }
  }
}

// A circular observation room in an aluminium drum. Separate faces let
// the highlights move around it when the camera turns.
function drum(g: GeoBuilder, paint: GeoBuilder, foot: WestRoof, r: WestRoof, uv: number[]) {
  const cx = (r.minX + r.maxX) / 2, cz = (r.minZ + r.maxZ) / 2;
  const radius = Math.min(foot.maxX - foot.minX, foot.maxZ - foot.minZ) * 0.5;
  const point = (i: number, radius: number, y: number): V => [cx + radius * Math.sin(i * Math.PI / 12), y, cz + radius * Math.cos(i * Math.PI / 12)];
  const lo = r.h - 7.41, hi = r.h - 2.15;
  prism(g, cx, cz, radius * 0.78, radius, lo - 1.47, lo, 24, slate);
  prism(g, cx, cz, radius + 0.23, radius + 0.23, lo, lo + 0.34, 24, cloud);
  prism(g, cx, cz, radius + 0.38, radius + 0.21, hi, hi + 0.43, 24, cloud);
  prism(g, cx, cz, radius + 0.16, radius * 0.74, hi + 0.43, hi + 1.42, 24, zinc);
  for (let i = 0; i < 24; i++) {
    const a = point(i, radius - 0.38, lo + 0.33), b = point(i + 1, radius - 0.38, lo + 0.33);
    const c = point(i + 1, radius, hi), d = point(i, radius, hi);
    face(g, a, b, c, d, [a[0] - cx, 0, a[2] - cz], i % 6 ? slate : zinc);
    strut(g, a, d, 0.152, cloud, plain, false);
    light(paint, point(i, radius + 0.23, lo + 0.43), point(i + 1, radius + 0.23, lo + 0.43), 0.18, uv, ivory);
  }
}

export function westCrown(g: GeoBuilder, paint: GeoBuilder, b: WestBuilding, neon: Region) {
  const foot = b.tiers[1]!, top = b.tiers[2]!;
  const uv = on(neon);
  if (b.name === 'SOUNDER') return folded(g, paint, foot, top, uv);
  if (b.name === 'WREN') return feather(g, paint, foot, top, uv);
  if (b.name === 'SOUTH PACIFIC') return drum(g, paint, foot, top, uv);
  const long = top.maxX - top.minX > top.maxZ - top.minZ;
  const x = (top.minX + top.maxX) / 2, z = (top.minZ + top.maxZ) / 2;
  const y = top.h;
  if (b.style === 'office') {
    // Thin horizontal louvres encircle the rooftop mechanical shaft.
    for (const s of sides(top)) for (let j = 0; j < 6; j++) {
      const [ax, az] = s.at(-0.18, 0.16), [bx, bz] = s.at(s.len + 0.18, 0.16);
      const h = y - 1 - 0.6 * j;
      strut(g, [ax, h, az], [bx, h, bz], 0.226, j % 3 ? zinc : cloud, plain, false);
    }
  } else if (b.id % 3 !== 0) {
    // Cedar trellis and a line of roof lights over the penthouse.
    const count = Math.ceil((long ? top.maxX - top.minX : top.maxZ - top.minZ) / 1.82);
    const at = (i: number, d: number, h: number): V => {
      const t = i / count;
      return long ? [top.minX + t * (top.maxX - top.minX), h, z + d] : [x + d, h, top.minZ + t * (top.maxZ - top.minZ)];
    };
    const w = (long ? top.maxZ - top.minZ : top.maxX - top.minX) / 2 + 0.75;
    for (let i = 0; i <= count; i++) strut(g, at(i, -w, y - 0.19), at(i, w, y - 0.19), 0.32, bronze, plain);
    for (const edge of [-w, w]) light(paint, at(0, edge, y - 0.43), at(count, edge, y - 0.43), 0.14, uv, ivory);
  } else {
    const a = Math.min(top.maxX - top.minX, top.maxZ - top.minZ) * 0.36;
    boxC(g, x - a, y - 0.16, z - a, x + a, y, z + a, slate);
  }
}
