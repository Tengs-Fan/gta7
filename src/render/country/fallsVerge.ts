// Low forest cover along the approaches. Ferns colonise the shaded side
// of the trail. The little drifts of flowers sit on the sunlit lip.
import { TAU } from '../../core/math';
import { Rng } from '../../core/rng';
import { crownGround } from '../../world/country/crown';
import { FALLS_SPAN, FALLS_START, FALLS_TRAIL, fallsEdge } from '../../world/country/fallsWalk';
import { OPAL_TRAIL, opalTrailEdge } from '../../world/country/opalTrail';
import type { FlowerPatch } from '../../world/country/lakeland';
import { GeoBuilder, scaleRgb, type RGB } from '../geo';
import type { V } from './parts';

const greens: RGB[] = [[0.062, 0.142, 0.026], [0.079, 0.164, 0.044], [0.104, 0.167, 0.033], [0.12, 0.18, 0.046]];

// Sweeping fronds with pointed leaflets. Wind weight is zero at the
// crown, reaching a maximum at the flexible tips.
function fern(g: GeoBuilder, rng: Rng, x: number, z: number): void {
  const y = crownGround(x, z) - 0.025, size = rng.range(0.46, 0.88);
  const colour = rng.pick(greens);
  const offset = rng.range(0, TAU);
  for (let i = 0; i < 8; i++) {
    const angle = offset + 2.4 * i;
    const a = Math.sin(angle), b = Math.cos(angle);
    const length = size * rng.range(0.74, 1.04);
    const height = length * (0.86 + 0.07 * i);
    const frond = (t: number, side: number): V => {
      const d = length * (1.1 - 0.05 * i) * t ** 1.32;
      return [x + d * a - side * b, y + height * t * (1 - 0.71 * t * t) - Math.abs(side) * 0.35, z + d * b + side * a];
    };
    const green = scaleRgb(colour, rng.range(0.81, 1.39));
    for (let j = 0; j < 7; j++) {
      const t = j / 7, next = t + 1 / 7, w = length * (0.006 - 0.004 * t);
      const tone = scaleRgb(green, 0.42 + 0.81 * t);
      const left = frond(t, -w), right = frond(t, w);
      const now = t * 0.57, then = next * 0.57;
      g.quad(...left, ...right, ...frond(next, w), ...frond(next, -w), [0,now, 1,now, 1,then, 0,then], tone);
      if (j === 0) continue;
      for (const sign of [-1, 1]) {
        const span = sign * length * 0.122 * (1 - t ** 2.5);
        const tip = frond(t + 0.14, span);
        g.tri(...frond(t, 0), ...tip, ...frond(next, 0), [0,now, 1,then, 0,then], scaleRgb(tone, sign > 0 ? 1.22 : 0.92));
      }
    }
  }
}

export function fallsVerge() {
  const flowers: FlowerPatch[] = [];
  const rng = new Rng(16973), fronds = new GeoBuilder(true);
  const far = FALLS_START + FALLS_SPAN;
  for (const path of [FALLS_TRAIL, OPAL_TRAIL]) {
    const climb = path === OPAL_TRAIL;
    const edge = climb ? opalTrailEdge : fallsEdge;
    const end = path.length - (climb ? 26 : 3);
    for (const side of [-1, 1]) {
      for (let s = (climb ? 12 : 21) + rng.range(0, 4); s < end; s += rng.range(1.2, 3.4)) {
        if (!climb && s > FALLS_START - 8 && s < far + 8) continue;
        const p = path.point(s), r = rng.range(0.6, 1.52);
        const depth = side * (1.99 + r + rng.range(0, 1.24));
        const x = p.x - p.dz * depth, z = p.z + p.dx * depth;
        if (edge(x, z) < r + 0.27) continue;
        if (climb) {
          // Alpine meadow grows on the benches, not the bare cliff faces.
          const rise = Math.hypot(crownGround(x + 1, z) - crownGround(x - 1, z), crownGround(x, z + 1) - crownGround(x, z - 1));
          if (rise > 1.95 || crownGround(x, z) < 0.8) continue;
        }
        const grass = rng.chance(0.63);
        const hue = grass ? 'grass' : side < 0 ? rng.pick(['lupine', 'daisy'] as const) : rng.pick(['buttercup', 'clover', 'lupine'] as const);
        flowers.push({ x, z, r, hue, count: Math.ceil(r * (grass ? 11 : 16)), seed: rng.int(1, 100000) });
        if (!grass || s > far) continue;
        for (let j = 0; j < (climb ? 1 : 3); j++) {
          const u = x + rng.range(-r, r), v = z + rng.range(-r, r);
          if (edge(u, v) > 0.76) fern(fronds, rng, u, v);
        }
      }
    }
  }
  return { flowers, fronds: fronds.build() };
}
