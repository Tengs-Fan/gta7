// The brush of the county's land that nobody mows: along the back and the sides of the strips of farmland between the
// plots (patches.ts), behind the farms, on the ridge and along the top of the shore. Dogwood, hawthorn and young maples in
// thickets as high as a van, in runs with gaps, and here and there out in the open, which is what divides one field from the next in farm country and what a
// driver sees where the ground was an open lawn as far as the haze. They are drawn only, as the wild scrub is (hills.ts:
// a bush has no collider): nothing the simulation knows of, so a car goes through them. Where the coast is drawn; none on the
// straight grid.

import { hasSoundline } from '../coastalFerry';
import { VALLEY_APPROACH } from '../ferryTerminals';
import { hashInts, rectContains, type CityLayout, type Rect } from '../layout';
import { nearness, nearestOnLine } from '../outline';
import { riseAt } from '../terrain';
import { CROWN_BOX, crownGround } from './crown';
import { FIRE_ROAD_W, fireRoadLine, LOOKOUT, ridgeRise } from './hills';
import { countryGround, inLake } from './index';
import { lakeGap, valueNoise } from './lakeland';
import { countyPatches } from './patches';
import { COVE_CLEAR } from './southCove';

export interface Brush {
  x: number;
  y: number;
  z: number;
  rot: number;
  /** How much wider and higher than the model it stands. */
  wide: number;
  high: number;
  /** 0 to 1: which of its kinds it is, one to a stretch. */
  kind: number;
}

/** Metres kept free from a road's middle line, and along a field's side towards the road, where it would stand before the view. */
const ROAD = 21;
const FRONT = 30;
/** From here on a field's edge is its back, and most of it is grown over; of the sides less. */
const BACK = 58;
/** The least distance between two thickets, and about how far apart they are set along an edge. */
const APART = 2.9;
const STEP = 3.7;
/** Nothing this near the lake: from the loop one looks over it to the camp and the cabins. */
const OPEN_LAKE = 75;
/** Free ground round the drives, signs, wrecks and other things to be seen from the road. */
const CLEAR = 18;

const known = new WeakMap<CityLayout, Brush[]>();

export function countyBrush(layout: CityLayout): readonly Brush[] {
  let out = known.get(layout);
  if (!out) known.set(layout, (out = layout.country.shore ? grow(layout) : []));
  return out;
}

function grow(layout: CityLayout): Brush[] {
  const { country } = layout;
  const planted = [...country.farms.fields, ...country.valley.fields];
  const shore = country.shore!;
  const out: Brush[] = [];
  const cells = new Map<string, Brush[]>();
  const unit = (a: number, b: number) => (hashInts(a, b, 0xb105) >>> 0) / 4294967296;
  // Beyond BACK the planting rules are identical. Don't measure along a road that far away.
  const roads = country.roads.map(({ pts }) => ({ pts, near: nearness(pts) }));
  const roadGap = (x: number, z: number) => {
    let best = BACK;
    for (const road of roads) if (road.near(x, z, best)) best = nearestOnLine(road.pts, x, z).d;
    return best;
  };
  const spots: Array<{ x: number; z: number; r: number }> = [
    ...country.oddities.statics.map((s) => ({ x: s.x, z: s.z, r: CLEAR })),
    ...country.oddities.poles.map((p) => ({ x: p.x, z: p.z, r: 4 })),
    ...country.lakeland.signs.map((s) => ({ x: s.x, z: s.z, r: CLEAR })),
    ...layout.pois.map((p) => ({ x: p.x, z: p.z, r: 12 })),
  ];
  const boxes: Array<{ rect: Rect; pad: number }> = [...country.approaches.map((a) => ({ rect: a.rect, pad: a.pad + 4 })), ...country.oddities.pads.map((rect) => ({ rect, pad: 6 })), ...country.lakeland.pads.map((rect) => ({ rect, pad: 5 }))];
  if (layout.plan.name === 'lakefront') for (const rect of COVE_CLEAR) boxes.push({ rect, pad: 2.5 });
  const lanes = [...country.lakeland.lanes.map((l) => ({ pts: l.pts, r: l.width / 2 + 3 })), { pts: fireRoadLine(4).flatMap((p) => [p.x, p.z]), r: FIRE_ROAD_W / 2 + 4 }];
  if (hasSoundline(layout)) lanes.push({ pts: [...VALLEY_APPROACH], r: 5.2 });
  const free = (x: number, z: number, road: number): boolean =>
    shore.at(x, z) < -9 && shore.sand(x, z) <= 0 && !inLake(x, z) && lakeGap(x, z) > OPEN_LAKE &&
    !country.plots.some((p) => p.kind !== 'wild' && rectContains(p.rect, x, z, 1.5)) &&
    !planted.some((f) => rectContains(f.rect, x, z, 1.5)) &&
    !country.plots.some((p) => (p.id === 'pass' || p.id === 'pinewood') && rectContains(p.rect, x, z, 2)) &&
    !spots.some((s) => Math.hypot(s.x - x, s.z - z) < s.r) &&
    !boxes.some(({ rect, pad }) => rectContains(rect, x, z, pad)) &&
    !lanes.some((l) => nearestOnLine(l.pts, x, z).d < l.r) &&
    road > ROAD;
  const put = (x: number, z: number, tall: number): void => {
    const [i, j] = [Math.floor(x / 4), Math.floor(z / 4)];
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const o of cells.get(`${a},${b}`) ?? []) if (Math.hypot(o.x - x, o.z - z) < APART) return;
    const [qx, qz] = [Math.round(x * 8), Math.round(z * 8)];
    const u = unit(qx, qz);
    const v = unit(qz, qx);
    // Mostly brush; one in seven a young tree that has got away from it.
    const tree = u > 0.86;
    // The eastern foot of the Crown overlaps the old shore below the fields.
    let y = countryGround(country, x, z);
    if (layout.plan.name === 'lakefront' && rectContains(CROWN_BOX, x, z)) y = Math.max(y, crownGround(x, z));
    const b: Brush = {
      x, z, y, rot: v * Math.PI * 2,
      wide: (1.05 + 0.55 * v) * (0.5 + 0.5 * tall) * (tree ? 1.2 : 1), high: (0.75 + 0.5 * u) * tall * (tree ? 1.4 : 1),
      kind: valueNoise(x, z, 46, 77),
    };
    out.push(b);
    const key = `${i},${j}`;
    const list = cells.get(key);
    if (list) list.push(b);
    else cells.set(key, [b]);
  };
  // Round a closed line, wherever `share` of the stretch is grown over.
  const along = (pts: ArrayLike<number>, salt: number, share: (road: number) => number): void => {
    const n = pts.length / 2;
    for (let k = 0; k < n; k++) {
      const [ax, az, bx, bz] = [pts[2 * k]!, pts[2 * k + 1]!, pts[(2 * k + 2) % (2 * n)]!, pts[(2 * k + 3) % (2 * n)]!];
      const len = Math.hypot(bx - ax, bz - az);
      const m = Math.floor(len / STEP);
      for (let q = 0; q < m; q++) {
        const t = (q + 0.25 + 0.5 * unit(q + salt, k)) / Math.max(m, 1);
        const wander = (unit(k + salt, q + 91) - 0.5) * 2;
        const x = ax + (bx - ax) * t - ((bz - az) / len) * wander;
        const z = az + (bz - az) * t + ((bx - ax) / len) * wander;
        const road = roadGap(x, z);
        // Two noises of different lengths: long runs, and gaps in them.
        const run = valueNoise(x, z, 64, 71) * 0.68 + valueNoise(x, z, 17, 72) * 0.32;
        if (run > 0.24 + 0.52 * share(road) || !free(x, z, road)) continue;
        put(x, z, 0.8 + 0.6 * valueNoise(x, z, 38, 73));
      }
    }
  };
  const share = (road: number) => (road < FRONT ? 0 : road < BACK ? 0.42 : 0.86);
  countyPatches(layout).forEach((p, k) => along(p.pts, 13 * k, share));
  // Behind the farms, where their land ends.
  country.plots.filter((p) => p.kind === 'farm' || p.kind === 'venue').forEach((p, k) => {
    const r = p.rect;
    along([r.minX - 4, r.minZ - 4, r.maxX + 4, r.minZ - 4, r.maxX + 4, r.maxZ + 4, r.minX - 4, r.maxZ + 4], 1000 + 17 * k, (road) => (road < FRONT ? 0 : 0.7));
  });
  // The ridge: copses on its flanks and its top, thick in the hollows of the noise, clear of the lookout, the fire road and the turbines.
  const ridge = ridgeRise(country.rises);
  const { bounds: b } = ridge;
  const pad = LOOKOUT.pad;
  const turbines = layout.props.filter((p) => p.kind === 'turbine' && p.x < b.maxX && p.x > b.minX);
  for (let i = Math.ceil(b.minX / 9); i * 9 < b.maxX; i++) {
    for (let j = Math.ceil(b.minZ / 9); j * 9 < b.maxZ; j++) {
      const x = i * 9 + (unit(i, j) - 0.5) * 7.5;
      const z = j * 9 + (unit(j, i) - 0.5) * 7.5;
      if (valueNoise(x, z, 52, 81) * 0.75 + valueNoise(x, z, 15, 82) * 0.25 < 0.6 || riseAt([ridge], x, z) < 1.5) continue;
      if (rectContains(pad, x, z, 9) || (x > pad.minX && z > pad.minZ - 14 && z < pad.maxZ + 14) || turbines.some((t) => Math.hypot(t.x - x, t.z - z) < 9)) continue;
      const slope = Math.hypot(countryGround(country, x + 1, z) - countryGround(country, x - 1, z), countryGround(country, x, z + 1) - countryGround(country, x, z - 1)) / 2;
      if (slope > 0.42 || !free(x, z, roadGap(x, z))) continue;
      put(x, z, 1.55 + 0.6 * valueNoise(x, z, 30, 83));
    }
  }
  // Out in the open, where nothing is sown: a thicket here and there.
  const sown = countyPatches(layout).map((p) => p.outline);
  const land = country.bounds;
  for (let i = Math.ceil(land.minX / 6); i * 6 < land.maxX; i++) {
    for (let j = Math.ceil(land.minZ / 6); j * 6 < land.maxZ; j++) {
      const x = i * 6 + (unit(i, j + 7) - 0.5) * 5;
      const z = j * 6 + (unit(j + 7, i) - 0.5) * 5;
      if (valueNoise(x, z, 44, 85) * 0.8 + valueNoise(x, z, 13, 86) * 0.2 < 0.74 || rectContains(b, x, z) || sown.some((s) => s.contains(x, z))) continue;
      const road = roadGap(x, z);
      if (road > FRONT && free(x, z, road)) put(x, z, 0.8 + 0.6 * valueNoise(x, z, 25, 87));
    }
  }
  // Along the top of the shore, behind the sand.
  for (const c of country.coast) {
    if (c.pts[0]! > -690) continue;
    const n = c.pts.length / 2;
    for (let k = 0; k < n; k++) {
      const [ax, az, bx, bz] = [c.pts[2 * k]!, c.pts[2 * k + 1]!, c.pts[(2 * k + 2) % (2 * n)]!, c.pts[(2 * k + 3) % (2 * n)]!];
      const len = Math.hypot(bx - ax, bz - az);
      const m = Math.floor(len / 5);
      for (let q = 0; q < m; q++) {
        const t = (q + unit(q, k + 300)) / m;
        const [px, pz] = [ax + (bx - ax) * t, az + (bz - az) * t];
        if (valueNoise(px, pz, 58, 91) < 0.52) continue;
        // In from the line, whichever way in is.
        const off = 12 + 9 * unit(k, q + 301);
        for (const s of [-1, 1]) {
          const x = px + ((bz - az) / len) * off * s;
          const z = pz - ((bx - ax) / len) * off * s;
          if (shore.at(x, z) < 0 && free(x, z, roadGap(x, z))) put(x, z, 0.75 + 0.35 * unit(q, k));
        }
      }
    }
  }
  return out;
}
