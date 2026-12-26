// Raven Head. A low isthmus links Cedar Harbour's street grid to a forested bluff.
// The rider, foot traffic, terrain meshes and the map all use the same two-metre lattice.
import { highlineEdge } from './highline';
import { PACIFIC_OFFSET } from './coastalSurvey';
import { clamp, lerp, smoothstep, type V2 } from '../../core/math';
import { Rng } from '../../core/rng';
import { CURB_H, SEABED_Y, WATER_Y } from '../constants';
import { addProp, mkRect, rectContains, type CityLayout } from '../layout';
import { LineIndex, traceField } from '../outline';

export const RAVEN = 'Raven Head';
export const RAVEN_BOX = mkRect(-3776, -454, -3248, -26);
export const PAVILION = { x: -3440, z: -218, y: 21.25 };
export const RAVEN_STEP = 2;
export const TRAILHEAD = mkRect(-3507, -58, -3484, -40);
const X = -3508;
const Z = -218;
const RX = 178;
const RZ = 153;
const TAU = 2 * Math.PI;

// Three bays, a long headland to the west, and two smaller dips. Keep a straight run across the neck.
function tide(a: number): number {
  return 6 * (1 - Math.cos(3 * a)) - 7 * (1 - Math.cos(5 * a)) + 10 * Math.sin(a) ** 2 * Math.sin(2 * a);
}

/** Start at the park entrance, clockwise towards the Pacific. */
export function seawallPoint(t: number): V2 {
  const a = TAU * t;
  const k = 1 + tide(a) / RZ;
  return { x: X - Math.sin(a) * RX * k, z: Z + Math.cos(a) * RZ * k };
}

/** Distance on the landward side of the cycle path. */
function inland(x: number, z: number): number {
  const u = (x - X) / RX;
  const v = (z - Z) / RZ;
  return (1 - Math.hypot(u, v)) * RZ + tide(Math.atan2(-u, v));
}

// The two gravel walks to the summit, with a longer switchback from the beach.
export const SUMMIT_TRAILS = [
  new Float64Array([X, -65, -3502, -88, -3478, -111, -3467, -135, -3471, -164, -3464, -182, -3440, -203, PAVILION.x, PAVILION.z]),
  new Float64Array([-3686, -218, -3662, -205, -3619, -199, -3592, -213, -3576, -259, -3546, -277, -3515, -275, -3477, -240, -3456, -218, PAVILION.x, PAVILION.z]),
];
const summits = new LineIndex(SUMMIT_TRAILS, 20);

function plaza(x: number, z: number): number {
  return Math.hypot(x - PAVILION.x, z - PAVILION.z);
}

/** Negative inside the paved trail, the bike turnout or a summit path. */
export function trailEdge(x: number, z: number): number {
  // Carry the asphalt across the north shoulder to Kestrel Bridge. Plant from the
  // original footprint so the pre-existing forest and boulders keep their locations.
  return Math.min(parkEdge(x, z), Math.max(x + 3300, highlineEdge(x, z)), Math.max(Math.abs(x + 3480) - 5.5, -375 - z, z + 369));
}

function parkEdge(x: number, z: number): number {
  const neck = Math.max(Math.abs(x - X) - 5, -66 - z);
  const t = TRAILHEAD;
  const parking = Math.max(x - t.maxX, t.minX - x, t.minZ - z, z - t.maxZ);
  return Math.min(Math.abs(inland(x, z)) - 4.5, neck, parking, plaza(x, z) - 16, summits.dist(x, z) - 2.5);
}

function cove(x: number, z: number): number {
  return 1 - smoothstep(38, 97, Math.hypot(x + 3683, z + 152));
}

function landscape(x: number, z: number): number {
  const d = inland(x, z);
  const beach = cove(x, z);
  const neck = 40 + 0.3 * Math.max(0, -z - 26) - Math.abs(x - X);
  const u = x + PACIFIC_OFFSET;
  const stone = 5 * Math.cos(u * 0.08 + z * 0.125) + 3 * Math.sin(u * 0.31 - z * 0.11) + 2 * Math.sin(u * 0.26 + z * 0.5);
  const edge = Math.max(d + 25 + 8 * Math.cos(u * 0.053 + z * 0.027) + stone * (1 - beach) * 0.74, Math.min(neck, z + 106));
  const rise = (1 - beach) * smoothstep(71, 294, -z);
  const shelf = CURB_H + rise * (6.4 + 1.4 * Math.sin(u * 0.033) + Math.cos((u - z) * 0.024));
  // A broad, level shoulder on the rolling bluff overlooks the harbour through the trees.
  const summit = smoothstep(9, 104, d);
  let ground = lerp(shelf, 18 + 2.7 * Math.sin(u / 36) + 3 * Math.cos((z + 210) / 29), summit);
  ground = lerp(PAVILION.y, ground, smoothstep(20, 78, plaza(x, z)));
  // Shallow sand at the cove, broken granite and deeper water off the point.
  return lerp(SEABED_Y, ground, smoothstep(-21 - beach * 16, 8 + beach * 7, edge));
}

const { minX, minZ, maxX, maxZ } = RAVEN_BOX;
const nx = (maxX - minX) / RAVEN_STEP + 1;
const nz = (maxZ - minZ) / RAVEN_STEP + 1;
let heights: Float32Array | undefined;
function bakeHeight(): Float32Array {
  const data = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    data[i + j * nx] = landscape(minX + i * RAVEN_STEP, minZ + j * RAVEN_STEP);
  }
  return data;
}

/** Same diagonal as GeoBuilder.heightGridWhere, including at the cuts between trail and grass. */
export function ravenGround(x: number, z: number): number {
  if (x < minX || x > maxX || z < minZ || z > maxZ) return SEABED_Y;
  const h = heights ??= bakeHeight();
  const u = (x - minX) / RAVEN_STEP;
  const v = (z - minZ) / RAVEN_STEP;
  const i = Math.min(Math.floor(u), nx - 2);
  const j = Math.min(Math.floor(v), nz - 2);
  const a = i + j * nx;
  const du = u - i;
  const dv = v - j;
  if (du + dv < 1) return h[a]! * (1 - du - dv) + h[a + 1]! * du + h[a + nx]! * dv;
  return h[a + nx + 1]! * (du + dv - 1) + h[a + 1]! * (1 - dv) + h[a + nx]! * (1 - du);
}

/** Negative where the forest floor gives way to sand and wet rock. */
export function bankEdge(x: number, z: number): number {
  const wet = 10 * (ravenGround(x, z) + 0.29);
  if (z > -64 && Math.abs(x - X) < 29) return wet;
  return Math.min(wet, inland(x, z) + 8 + 26 * (1 - cove(x, z)));
}

let outlines: Float64Array[][] | undefined;
export function ravenContours(): Float64Array[][] {
  return outlines ??= [WATER_Y, 4, 8, 12, 16, 20].map((level) =>
    traceField((x, z) => ravenGround(x, z) - level, minX, minZ, maxX, maxZ + 4, RAVEN_STEP));
}

// Dress the shore in the same breakwater rock as the valley. Leave a wide sandy channel for swimming.
function granite(layout: CityLayout, rng: Rng): void {
  const { rocks, stones, solids } = layout.country.shoreThings;
  for (const contour of ravenContours()[0]!) {
    if (contour.length < 40) continue;
    for (let i = 0; i < contour.length; i += 2) {
      const ax = contour[i]!;
      const az = contour[i + 1]!;
      if (az > -32 || cove(ax, az) > 0.55 || !rng.chance(0.64)) continue;
      for (let n = rng.int(1, 4); n > 0; n--) {
        const x = ax + rng.range(-5, 5);
        const z = az + rng.range(-5, 5);
        const y = ravenGround(x, z);
        if (y < -3 || y > 3.5 || parkEdge(x, z) < 3.5) continue;
        const size = rng.chance(0.38) ? rng.range(0.94, 3.25) : rng.range(0.22, 0.86);
        const rock = { x, y, z, size, yaw: rng.range(0, TAU), variant: rng.int(0, 2), tint: rng.next() };
        if (size < 0.9) stones.push(rock);
        else {
          rocks.push(rock);
          const r = size * 0.68;
          solids.push({ rect: mkRect(x - r, z - r, x + r, z + r), y0: y - 0.2, y1: y + size * 0.75, tag: 'rock', round: true });
        }
      }
    }
  }
}

export function plantRavenHead(layout: CityLayout): void {
  const rng = new Rng(77593);
  granite(layout, rng);
  for (const path of SUMMIT_TRAILS) {
    for (let i = 2; i < path.length; i += 2) {
      const ax = path[i - 2]!, az = path[i - 1]!, bx = path[i]!, bz = path[i + 1]!;
      // End the walking route on the shoulder so hikers turn around before stepping onto the circuit.
      const inset = i === 2 ? 8 / Math.hypot(bx - ax, bz - az) : 0;
      layout.country.walks.push({ ax: lerp(ax, bx, inset), az: lerp(az, bz, inset), bx, bz, spawn: i < path.length - 4 });
    }
  }
  const tree = (x: number, z: number, size: number) => {
    const y = ravenGround(x, z);
    if (y < 0 || parkEdge(x, z) < 3.3 || bankEdge(x, z) < 0.1 || plaza(x, z) < 22) return;
    // Frame the skyline to the south, the Narrows to the east and a view north over open water.
    const { x: px, z: pz } = PAVILION;
    if (Math.abs(x - px) < 8 + Math.abs(z - pz) * 0.23 || (x > px && Math.abs(z - pz) < 6 + (x - px) * 0.25)) return;
    addProp(layout, rng.chance(0.93) ? 'pine' : 'tree', x, z, rng.range(-Math.PI, Math.PI), size, y - 0.08);
  };
  // Patchy cedar groves with open meadow between, thinning out along the trail's shoulders.
  for (let x = minX; x < maxX; x += 10) {
    for (let z = minZ; z < maxZ - 8; z += 10) {
      const u = x + PACIFIC_OFFSET;
      const density = clamp(0.47 + 0.3 * Math.cos(u / 18) + 0.32 * Math.sin((u + 2 * z) / 43), 0, 1);
      if (rng.chance(density)) tree(x + rng.range(1, 9), z + rng.range(1, 9), rng.range(0.72, 1.67));
    }
  }
  for (let i = 0; i < 850; i++) {
    const x = rng.range(minX, maxX);
    const z = rng.range(minZ, maxZ);
    const y = ravenGround(x, z);
    if (y < 0 || parkEdge(x, z) < 1.75 || plaza(x, z) < 22) continue;
    addProp(layout, 'bush', x, z, rng.range(0, TAU), rng.range(0.66, 1.38), y - 0.05);
  }
  // Small seating groups just under the pavilion eaves, facing out over the city and the sound.
  for (const dx of [-5, 5]) for (const dz of [-7, 7]) {
    addProp(layout, 'bench', PAVILION.x + dx, PAVILION.z + dz, dz > 0 ? 0 : Math.PI, 1, PAVILION.y);
  }
  for (let i = 0; i < 32; i++) {
    const p = seawallPoint(i / 32);
    const yaw = Math.atan2(X - p.x, Z - p.z);
    const x = p.x - Math.sin(yaw) * 7.8;
    const z = p.z - Math.cos(yaw) * 7.8;
    if (parkEdge(x, z) <= 0.7) continue;
    const y = ravenGround(x, z);
    if (y >= 0) addProp(layout, 'lamp', x, z, yaw, 1, y);
  }
}

export function isRavenHead(x: number, z: number): boolean {
  return rectContains(RAVEN_BOX, x, z) && ravenGround(x, z) > WATER_Y;
}
