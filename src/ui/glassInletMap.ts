// Glass Inlet is printed in two passes. Water, walks and shore buildings
// go below the road ink. The two distinctive parapets frame it afterwards.
import {
  CREEK_CHANNEL, CREEK_HALF, CREEK_NORTH, CREEK_SOUTH, CREEK_X, GULL_PORTALS, GULL_X,
} from '../world/country/creekBridges';
import {
  INLET_BOX, INLET_CYCLE, INLET_LAND, INLET_PROMENADE, INLET_SHORES, INLET_LOTS, INLET_PARKING, inletLawn,
  KILN_STALLS, QUAY_WALKS, SILOS, TIDEGLASS, WORKBOATS, WORKSHOPS,
} from '../world/country/inlet';
import type { Rect } from '../world/layout';
import { traceField } from '../world/outline';
import type { Ctx } from './cityMap';
import { strokeCyclePath } from './westCycleMap';
import { kilnPoint } from './westernRoofs';

function trace(c: Ctx, p: ArrayLike<number>, closed = true): void {
  c.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
  if (closed) c.closePath();
}

function fill(c: Ctx, r: Rect, col: string): void {
  c.fillStyle = col;
  c.fillRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
}

let parks: Float64Array[][] | undefined;
export function paintGlassInlet(c: Ctx, k: number, radar: boolean): void {
  c.beginPath();
  trace(c, INLET_LAND);
  c.fillStyle = radar ? '#2c3b49' : '#d5cbbb';
  c.fill();
  c.beginPath();
  for (const shore of INLET_SHORES) trace(c, shore, false);
  c.lineWidth = Math.min(1.1 / k, 2.2);
  c.strokeStyle = radar ? '#428998' : '#5f7b85';
  c.stroke();

  const { minX, minZ, maxX, maxZ } = INLET_BOX;
  parks ??= [0, 8].map(d => traceField((x, z) => -inletLawn(x, z) - d, minX, minZ, maxX, maxZ, 4));
  for (const [i, lines] of parks.entries()) {
    c.beginPath();
    for (const line of lines) trace(c, line);
    c.fillStyle = i ? (radar ? '#163933' : '#97b581') : (radar ? '#1c4944' : '#9cc083');
    c.fill();
  }
  for (const r of INLET_PROMENADE) fill(c, r, radar ? '#856b55' : '#a5845f');

  c.beginPath();
  for (const p of INLET_CYCLE) trace(c, p, false);
  strokeCyclePath(c, k, radar);

  // A soft offset below the span, deliberately clear of its lane markings.
  const { minZ: north, maxZ: south } = CREEK_CHANNEL;
  for (const x of CREEK_X) {
    c.fillStyle = radar ? '#03172b' : '#29485561';
    c.fillRect(x - CREEK_HALF + 5, north + 4, CREEK_HALF * 2, south - north);
    c.fillStyle = radar ? '#475463' : '#c1b6a4';
    c.fillRect(x - CREEK_HALF, north, CREEK_HALF * 2, south - north);
  }
  for (const r of INLET_LOTS) fill(c, r, radar ? '#34495b' : '#acaaa2');
  for (const r of KILN_STALLS) fill(c, r, radar ? '#754f48' : r.colour);
  if (!radar) {
    kilnPoint(c, k);
    c.beginPath();
    for (const p of QUAY_WALKS) trace(c, p, false);
    c.strokeStyle = '#f0e7d4';
    c.lineWidth = 2.1;
    c.stroke();
    for (const { x, z } of WORKBOATS) {
      c.beginPath();
      trace(c, [x - 1.5, z + 5, x + 1.5, z + 5, x + 1.5, z - 3.5, x, z - 7, x - 1.5, z - 3.5]);
      c.fillStyle = '#ebe4d4';
      c.fill();
      c.fillStyle = '#416777';
      c.fillRect(x - 1, z - 0.7, 2, 2.9);
    }
    if (k > 0.83) {
      c.strokeStyle = '#ddd4c4';
      c.lineWidth = 0.44;
      c.beginPath();
      for (const { x, z } of INLET_PARKING) c.rect(x - 3.2, z - 2, 6.4, 4);
      c.stroke();
      for (const r of KILN_STALLS) {
        c.fillStyle = '#efcca7';
        c.fillRect(r.minX, r.minZ, r.maxX - r.minX, 1.46);
      }
    }
    return;
  }
  for (const b of WORKSHOPS) fill(c, b, '#434c5b');
  const disc = (x: number, z: number, r: number, ink: string) => {
    c.beginPath();
    c.arc(x, z, r, 0, 2 * Math.PI);
    c.fillStyle = ink;
    c.fill();
  };
  for (let j = 0; j < SILOS.count; j++) {
    const x = SILOS.x + (2 * j + 1 - SILOS.count) * SILOS.r;
    disc(x, SILOS.z, SILOS.r, '#526172');
    if (k > 0.7) disc(x, SILOS.z, SILOS.r - 1.7, '#434c5b');
  }
  disc(TIDEGLASS.x, TIDEGLASS.z, 40, '#264a50');
  disc(TIDEGLASS.x, TIDEGLASS.z, 37, '#243848');
  disc(TIDEGLASS.x, TIDEGLASS.z, TIDEGLASS.r, '#526172');
  disc(TIDEGLASS.x, TIDEGLASS.z, 20, '#47797a');
}

export function paintCreekSpans(c: Ctx, k: number, radar: boolean): void {
  const run = CREEK_SOUTH - CREEK_NORTH;
  for (const x of CREEK_X) for (const d of [-1, 1]) {
    const edge = x + d * CREEK_HALF;
    c.fillStyle = radar ? '#425f68' : '#dcd4c4';
    c.fillRect(edge, CREEK_NORTH, -d * 3.45, run);
    const tint = x === GULL_X ? '#356b62' : '#488396';
    c.fillStyle = radar ? '#6fb1b4' : tint;
    const w = Math.min(2.2, Math.max(0.75, 1.05 / k));
    c.fillRect(edge - w / 2, CREEK_NORTH, w, run);
    if (x !== GULL_X) continue;
    for (const z of GULL_PORTALS) {
      c.fillRect(edge - 2.3, z - 3, 4.6, 6);
      if (radar) continue;
      c.fillStyle = '#e6bd75';
      c.fillRect(edge - 1.3, z - 1.9, 2.6, 3.8);
      c.fillStyle = tint;
    }
  }
}
