// Temperate stands between the switchbacks, thinning to scrub and granite on the ridge.
import { PACIFIC_OFFSET } from './coastalSurvey';
import { smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import { addProp, mkRect, rectContains, type CityLayout } from '../layout';
import { LineIndex } from '../outline';
import { valueNoise } from './lakeland';
import { TRAM_STOPS } from './kestrelLift';
import { BRIDGE_BOX } from './kestrelBridge';
import {
  KESTREL_BOX, KESTREL_TRAIL, kestrelGround, kestrelRoadEdge, kestrelTrailEdge, LODGE, LODGE_PAD,
  SUMMIT, TRAM_PADS, TURNOUTS,
} from './kestrel';

const [lower, upper] = TRAM_STOPS;
const lift = new LineIndex([Float64Array.of(lower.x, lower.z, upper.x, upper.z)], 16);
const jumps = new LineIndex([Float64Array.of(-3463, -719, -3412, -699), Float64Array.of(-3568, -873, -3624, -812)], 6);
const turn = Math.PI * 2;
const rootRing = Array.from({ length: 20 }, (_, i) => [Math.cos(i * turn / 20), Math.sin(i * turn / 20)] as const);

function reserved(x: number, z: number, clear: number): boolean {
  return rectContains(BRIDGE_BOX, x, z, clear) || lift.dist(x, z) < 7 + clear || jumps.dist(x, z) < 5
    || rectContains(LODGE_PAD, x, z, 6 + clear)
    || TRAM_PADS.some((pad) => rectContains(pad, x, z, 3 + clear))
    || Math.hypot(x - SUMMIT.x, z - SUMMIT.z) < 9 + clear
    || kestrelRoadEdge(x, z) < clear || kestrelTrailEdge(x, z) < clear;
}

function view(x: number, z: number): boolean {
  // Both hairpins overlook the water. The terrace frames Cedar Harbour to the south.
  if (x < TURNOUTS[0].x && Math.abs(z - TURNOUTS[0].z) < 16 || x > TURNOUTS[1].x && Math.abs(z - TURNOUTS[1].z) < 16) return true;
  const away = z - LODGE.z;
  return away > 0 && away < 82 && Math.abs(x - LODGE.x) < 14 + away * 0.45;
}

function slope(x: number, z: number): number {
  return Math.hypot(kestrelGround(x + 1, z) - kestrelGround(x - 1, z), kestrelGround(x, z + 1) - kestrelGround(x, z - 1)) / 2;
}

/** Independent seed. Append only, leaving the established park trees, shore boulders and walkers in place. */
export function plantKestrel(layout: CityLayout): void {
  const rng = new Rng(240681);
  const { minX, minZ, maxX, maxZ } = KESTREL_BOX;
  // The walking graph stops short of the road at the bottom and the observation platform at the top.
  const path = KESTREL_TRAIL;
  for (let i = 6; i < path.length - 2; i += 2) {
    layout.country.walks.push({ ax: path[i - 2]!, az: path[i - 1]!, bx: path[i]!, bz: path[i + 1]!, spawn: i < path.length - 4 });
  }
  for (let x0 = minX; x0 < maxX; x0 += 6) for (let z0 = minZ; z0 < maxZ; z0 += 6) {
    const x = x0 + rng.range(0.9, 5.1), z = z0 + rng.range(0.9, 5.1);
    const y = kestrelGround(x, z);
    if (y < 1.5 || y > 151 || view(x, z) || reserved(x, z, 4.5)) continue;
    const m = slope(x, z);
    if (m > 1.08) continue;
    const alpine = smoothstep(92, 153, y);
    if (!rng.chance((0.35 + valueNoise(x + PACIFIC_OFFSET, z, 31, 676)) * (1 - alpine))) continue;
    const size = rng.range(0.82, 1.97) * (1 - alpine * 0.37);
    const kind = y < 60 && rng.chance(0.08) ? 'tree' : 'pine';
    // The trunks are open at the foot. Set the downhill edge of the root flare
    // into the actual triangulated cut, including trees straddling a crease.
    const radius = size * (kind === 'pine' ? 0.26 : 0.32);
    let foot = y - 0.09 - 0.13 * m;
    for (const [dx, dz] of rootRing) foot = Math.min(foot, kestrelGround(x + radius * dx, z + radius * dz) - 0.03);
    addProp(layout, kind, x, z, rng.range(0, turn), size, foot);
  }

  const { rocks, stones, solids } = layout.country.shoreThings;
  for (let i = 0; i < 2100; i++) {
    const x = rng.range(minX, maxX), z = rng.range(minZ, maxZ);
    const y = kestrelGround(x, z);
    if (y < -1.4 || reserved(x, z, 2)) continue;
    const m = slope(x, z);
    if (y > 0 && y < 142 && m < 0.83) {
      addProp(layout, 'bush', x, z, rng.range(0, turn), rng.range(0.56, 1.43), y - 0.12);
      continue;
    }
    if (m > 2.4 || !rng.chance(0.58)) continue;
    const size = rng.chance(0.45) ? rng.range(0.95, 3.25) : rng.range(0.28, 0.86);
    if (size > 1.6 && reserved(x, z, size + 1)) continue;
    const rock = { x, y, z, size, yaw: rng.range(0, turn), variant: rng.int(0, 2), tint: rng.next() };
    if (size < 0.9) stones.push(rock);
    else {
      rocks.push(rock);
      const r = size * 0.68;
      solids.push({ rect: mkRect(x - r, z - r, x + r, z + r), y0: y - r, y1: y + size * 0.75, tag: 'rock', round: true });
    }
  }
}
