// Open parkland on the drier east face, tall firs in the western gullies and
// broken stands at the tree line. Leave views open where the road crests.
import { clamp, smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import { WATER_Y } from '../constants';
import type { PassRock } from './hills';
import type { ShoreThings } from './shoreThings';
import { addProp, mkRect, type CityLayout } from '../layout';
import { CROWN_BOX, crownGround, OPAL_LAKE } from './crown';
import { CROWN_WEST } from './crownSeam';
import { fallsEdge, FALLS_SPAN, FALLS_START, FALLS_TRAIL } from './fallsWalk';
import { bareChannel } from './opalFalls';
import { highlineEdge } from './highline';
import { crownPoint, crownProjection } from './crownRoute';
import { valueNoise } from './lakeland';

export const CROWN_FOREST_EAST = -2310;

const fullTurn = 2 * Math.PI;
const roots = Array.from({ length: 12 }, (_, i) => [Math.cos(i * fullTurn / 12), Math.sin(i * fullTurn / 12)] as const);

function slope(x: number, z: number): number {
  const dx = crownGround(x + 1, z) - crownGround(x - 1, z);
  const dz = crownGround(x, z + 1) - crownGround(x, z - 1);
  return Math.hypot(dx, dz) * 0.5;
}

function openView(x: number, z: number): boolean {
  // The grade looks down over the tarn. Only low brush fits below the sight line.
  if (x > -2614 && x < OPAL_LAKE.x && Math.abs(z - 25) < 37 + 0.54 * (x + 2614)) return true;
  if (x < -2976 && Math.abs(z - 116) < 14 + 0.15 * (-2976 - x)) return true;
  return false;
}

function density(x: number, z: number, y: number): number {
  const grove = valueNoise(x, z, 64, 527) + 0.55 * (valueNoise(x, z, 23, 53) - 0.5);
  const wet = 1 - smoothstep(-2760, -2250, x);
  const treeline = 108 + 17 * wet + 28 * (grove - 0.5);
  return clamp((grove - 0.25 + 0.16 * wet) * 1.58, 0, 1) * (1 - smoothstep(treeline - 36, treeline, y));
}

// The former west shore is now on the foothills. Keep the Valley's placement
// order and prop IDs, setting roots and rock colliders on the higher surface.
function raiseValleyEdge(layout: CityLayout): void {
  for (const p of layout.props) {
    if (p.x > CROWN_BOX.maxX || p.x < layout.country.bounds.minX) continue;
    if (p.kind !== 'tree' && p.kind !== 'pine' && p.kind !== 'bush') continue;
    p.y = Math.max(p.y, crownGround(p.x, p.z) - 0.13 * p.scale);
  }
  const { rocks, stones, solids } = layout.country.shoreThings;
  for (const bank of [rocks, stones]) bank.forEach((rock, i) => {
    if (rock.x > CROWN_BOX.maxX) return;
    const { d, side, s } = crownProjection(rock.x, rock.z);
    if (d < 8) {
      const p = crownPoint(s, Math.sign(side) * (9 + rock.size));
      rock.x = p.x;
      rock.z = p.z;
    }
    rock.y = Math.max(rock.y, crownGround(rock.x, rock.z));
    if (bank === stones) return;
    const { x, y, z, size } = rock, r = size * 0.68;
    const solid = solids[i]!;
    solid.rect = mkRect(x - r, z - r, x + r, z + r);
    solid.y0 = y - r;
    solid.y1 = y + size * 0.75;
  });
}

function settle(shore: ShoreThings, boulder: PassRock): void {
  const { x, y, z, size } = boulder;
  if (size < 0.9) {
    shore.stones.push(boulder);
    return;
  }
  shore.rocks.push(boulder);
  const r = 0.68 * size;
  shore.solids.push({ rect: mkRect(x - r, z - r, x + r, z + r), y0: y - r, y1: y + size * 0.75, tag: 'rock', round: true });
}

// Loose fans at the feet of the rock chutes, with the largest blocks
// breaking the water. Leave the two shallow beaches and the plunge pool open.
function opalScree(shore: ShoreThings): void {
  const rng = new Rng(812039);
  // x, z, size of the largest block, spread along the bank
  for (const [cx, cz, size, width] of [
    [-2487, -45, 2.7, 7], [-2509, -18, 3.6, 13], [-2516, 6, 2.5, 9],
    [-2528, 18, 4.5, 11], [-2525, 61, 3.8, 16], [-2518, 84, 2.3, 7],
    [-2494, 113, 2.9, 10], [-2462, 134, 1.7, 5],
    [-2428, -30, 3.4, 12], [-2401, -15, 2.3, 8], [-2384, 10, 2.1, 7],
    [-2393, 34, 4.4, 14], [-2392, 79, 2.7, 8], [-2385, 111, 2.1, 6],
    [-2381, 135, 1.6, 5],
  ] as const) {
    const angle = Math.atan2(crownGround(cx, cz + 2) - crownGround(cx, cz - 2),
      crownGround(cx + 2, cz) - crownGround(cx - 2, cz));
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const nearby = shore.rocks.filter(r => Math.abs(r.x - cx) < width + 6 && Math.abs(r.z - cz) < width + 6);
    const count = Math.round(width * 2.8);
    for (let k = 0; k < count; k++) {
      const t = k / count;
      const a = k ? rng.range(-width, width) : 0;
      const d = k ? rng.range(-1.5, 4.2) : 0;
      const x = cx + dx * d - dz * a, z = cz + dz * d + dx * a;
      const y = crownGround(x, z);
      const s = k ? 0.18 + size * rng.range(0.32, 0.87) * (1 - t) ** 3 : size;
      if (y < WATER_Y - 0.42 * s || y > 4.2 || slope(x, z) > 1.64) continue;
      const block = { x, y, z, size: s, yaw: angle + rng.range(-1.3, 1.3), variant: rng.int(0, 2), tint: rng.next() };
      if (nearby.some(r => Math.hypot(x - r.x, z - r.z) < 0.55 * Math.max(s, r.size))) continue;
      settle(shore, block);
      if (s >= 0.9) nearby.push(block);
    }
  }
}

export function plantCrown(layout: CityLayout): void {
  raiseValleyEdge(layout);
  const rng = new Rng(961243);
  for (let x0 = CROWN_WEST; x0 < CROWN_FOREST_EAST; x0 += 7.5) for (let z0 = -585; z0 < 637; z0 += 7.5) {
    const x = x0 + rng.range(1.5, 6);
    const z = z0 + rng.range(1.5, 6);
    const y = crownGround(x, z);
    if (y < 1 || y > 132 || openView(x, z) || bareChannel(x, z) || !rng.chance(density(x, z, y))) continue;
    const m = slope(x, z);
    if (m > 1.02 || crownProjection(x, z).d < 10.8 || highlineEdge(x, z) < 1.8 || fallsEdge(x, z) < 2.6) continue;
    const size = rng.range(0.92, 1.88) * (1 - 0.39 * smoothstep(72, 125, y));
    const kind = y < 55 && rng.chance(0.055) ? 'tree' : 'pine';
    const radius = size * (kind === 'tree' ? 0.32 : 0.26);
    let foot = y - 0.09;
    for (const [a, b] of roots) foot = Math.min(foot, crownGround(x + a * radius, z + b * radius) - 0.046);
    addProp(layout, kind, x, z, rng.range(0, fullTurn), size, foot);
  }
  const { stones } = layout.country.shoreThings;
  // Small scree fans beside the trail. Keep the flow of random numbers
  // for the rest of the range independent of the number of stones here.
  const talus = new Rng(81237);
  for (const s of [25, 31, 34, 40, 45, 53, 59, FALLS_START + FALLS_SPAN + 12, FALLS_TRAIL.length - 5]) {
    const p = FALLS_TRAIL.point(s);
    const side = talus.pick([-1, 1]);
    for (let i = 0; i < 10; i++) {
      const d = side * talus.range(2.22, 5.1), u = talus.range(-2.6, 2.6);
      const x = p.x - p.dz * d + p.dx * u, z = p.z + p.dx * d + p.dz * u;
      const size = i === 0 ? talus.range(0.56, 0.85) : talus.range(0.09, 0.36);
      if (fallsEdge(x, z) < size || bareChannel(x, z)) continue;
      stones.push({ x, y: crownGround(x, z) - 0.12 * size, z, size, yaw: 0.37 + talus.range(-0.6, 0.6), variant: talus.int(0, 2), tint: talus.next() });
    }
  }
  for (let i = 0; i < 3900; i++) {
    const x = rng.range(CROWN_WEST, -2320), z = rng.range(-568, 590);
    const y = crownGround(x, z);
    if (y < -1.6 || y > 132 || bareChannel(x, z)) continue;
    const m = slope(x, z);
    const p = crownProjection(x, z);
    if (highlineEdge(x, z) < 1.2 || fallsEdge(x, z) < 1.2 || p.d < 8 || (p.side < 0 && Math.abs(p.s - 613) < 63)) continue;
    if (y > 1 && y < 97 && m < 0.65 && rng.chance(0.74)) {
      addProp(layout, 'bush', x, z, rng.range(0, fullTurn), rng.range(0.52, 1.21), y - 0.13 - 0.14 * m);
      continue;
    }
    if (m > 1.45 || !rng.chance(y < 3 || p.d < 30 ? 0.96 : 0.6)) continue;
    const size = rng.chance(0.46) ? rng.range(0.95, 3.45) : rng.range(0.2, 0.88);
    if (p.d < 7 + size || highlineEdge(x, z) < 1.2 + size || fallsEdge(x, z) < 1.2 + size) continue;
    const boulder = { x, y, z, size, yaw: rng.range(0, fullTurn), variant: rng.int(0, 2), tint: rng.next() };
    // Exposed bedrock and snow carry the high faces. The warmer, loose
    // valley boulders only settle on shelves below the snow line.
    if (y > 94 || (y > 66 && m > 1.02)) continue;
    settle(layout.country.shoreThings, boulder);
  }
  opalScree(layout.country.shoreThings);
}
