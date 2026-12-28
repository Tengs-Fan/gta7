// The map of Saint-Azur and Les Collines County as a printed city map: quiet paper colours, a soft shore, avenues heavier than
// side streets, every building as a fine footprint, and names that follow the streets. All of it is drawn from the layout
// (streets, outlines, frames, the coast) in world metres, at any scale: the radar's picture and the map screen are the
// same drawing.

import { fieldState, type FieldState } from '../world/country/crops';
import { KESTREL_BOX, kestrelContours } from '../world/country/kestrel';
import { PAVILION, RAVEN, ravenContours, seawallPoint, SUMMIT_TRAILS, TRAILHEAD } from '../world/country/raven';
import {
  GLASS_GAP, GLASS_INLET, INLET_BOX, INLET_SHORES,
  KILN_POINT, SILOS, TIDEGLASS, YARD_LANES,
} from '../world/country/inlet';
import { HARBOUR, harbourBuildings, NARROWS, QUAY, SPAN } from '../world/country/harbour';
import { CAPSTAN, INLET_LAWNS, MARINER } from '../world/country/inletRow';
import { CANOPY, WINDWARD, WINGS } from '../world/country/windward';
import { ALDER_TIDE } from '../world/country/alderBeach';
import { COURT } from '../world/country/pender';
import { SOUNDING, STRAND_CYCLE, STRAND_TURF } from '../world/country/sunset';
import { strokeCyclePath } from './westCycleMap';
import { STRAIT } from '../world/country/straitPark';
import { STEAM_CLOCK } from '../world/country/steamClock';
import { WEST_BOX, WEST_EDGE } from '../world/country/westCity';
import { LANE, lanternWalk } from '../world/country/lanternLane';
import { FERRY_SLIP } from '../world/country/southCove';
import { countryDetails, paperPatches, plots, woodland } from './countryMap';
import { countyBanks, countyRelief, paintBanks, ravenBanks, ravenRelief, shorelineDetails, windFarm } from './countryRelief';
import { crownCoast, crownLinks, crownNames, crownRelief, crownVisible, inCrownForest, lookoutRail, opalLake, reachName } from './crownMap';
import { PILOT_BOX, pilotContours } from '../world/country/pilotRock';
import { pilotNames, pilotPaths, pilotRelief } from './pilotMap';
import { kestrelLinks, kestrelNames, kestrelRelief, kestrelRuns, kestrelVisible } from './kestrelMap';
import { paintGlassInlet, paintCreekSpans } from './glassInletMap';
import { stationsWithDecks } from '../world/serviceBays';
import { CANOPY as FUEL_CANOPY } from '../world/energy';
import { DOWNTOWN_RIM, MOTOR_COURTS } from '../world/country/downtown';
import { cedarHarbour, pavilion, penderCourt, straitPark, windward } from './westernRoofs';
import { paintAnchorage } from './anchorage';
import { paintSouthbank, seawallRun, southbankAvenues, southbankNames } from './southbankMap';
import { EAST_ELM } from '../world/eastElm';
import { GANGS } from '../sim/gangs';
import { BEACH_W, WATER_Y } from '../world/constants';
import { COUNTY_NAME, LAKE_CENTRE, LAKE_RECTS, VALLEY_NAME } from '../world/country';
import { hasSoundline } from '../world/coastalFerry';
import { VALLEY_APPROACH } from '../world/ferryTerminals';
import { FIRE_ROAD_W, LOOKOUT, fireRoadLine } from '../world/country/hills';
import { countyPatches, type PatchKind } from '../world/country/patches';
import { worldX, worldZ, type Frame } from '../world/frame';
import { beachOffsetAt, GANG_TURFS, rectsMinus, type Block, type GangId, type CityLayout, type District, type GroundKind, type Rect } from '../world/layout';
import { lineLength, pointsOn, traceField } from '../world/outline';
import { SIGHTS } from '../world/sights';
import type { StaticWorld } from '../world/staticWorld';
import { bluffsOf } from '../world/bluffs';
import { riseAt, riseBounds, type Rise } from '../world/terrain';

export type Ctx = CanvasRenderingContext2D;

/** The paper's colours: dark enough that the markers' bright fills stand out on them. */
export const PAPER = {
  sea: '#6d9bad',
  shoal: '#a9cdd2',
  lake: '#6d9bad',
  sand: '#dfc88f',
  quay: '#c6bfae',
  rock: '#a39c8f',
  shoreLine: '#5f7b85',
  street: '#f1eee6',
  streetEdge: '#978f80',
  avenue: '#efc56f',
  avenueEdge: '#a5823f',
  highway: '#ecb35c',
  gravel: '#c7b48c',
  wood: '#94724c',
  rail: '#0b7f88',
  ink: '#423c37',
  water: '#1f4f62',
  halo: 'rgba(250, 245, 232, 0.85)',
} as const;

/** A block's ground, and the houses on it, by district. */
const BLOCK: Record<District, readonly [ground: string, house: string, tall: string]> = {
  downtown: ['#cfc6ba', '#a3927f', '#85735f'],
  midtown: ['#d5cdbf', '#b3a48f', '#94836c'],
  hillcrest: ['#c5cfae', '#a6ab88', '#8b9070'],
  westside: ['#d3cab3', '#b0a183', '#93835f'],
  docks: ['#c3c1be', '#96969a', '#7c7c82'],
  southgate: ['#d8cbb6', '#b59f80', '#98805f'],
  beachfront: ['#dccfb6', '#bea37b', '#a0845a'],
  park: ['#9cc083', '#a6ab88', '#8b9070'],
  country: ['#b9c79a', '#a08f74', '#85735f'],
};
const GROUND: Partial<Record<GroundKind, string>> = { grass: '#a9c790', yard: '#bccf9f', plaza: '#dcd3c2', parking: '#bdb7ab', dirt: '#c9b88f' };
/** Les Collines County: its beaches, its land and its plots by kind, and the crop circle in a field. */
export const COUNTY = { beach: '#dfc88f', bank: '#a39c83', land: '#b4c596', town: '#d2c9b8', farm: '#c9cf94', venue: '#cfc0a0', wild: '#97b581', circle: '#e6d79a' } as const;

/** The strips of farmland between the county's plots. */
const PATCH: Record<PatchKind, string> = { ploughed: '#bd9876', mown: '#a4be7e', stubble: '#d3b879' };
// The small instrument needs luminance separation between streets and parcels even at speed.
export const RADAR = {
  sea: '#0a243c', shoal: '#146a82', lake: '#0a243c', sand: '#786952', quay: '#344552', rock: '#506270',
  shoreLine: '#428998', street: '#758c97', streetEdge: '#1b2b38', avenue: '#a6b7b9', avenueEdge: '#1b2b38',
  highway: '#c0c7c2', gravel: '#8c826e', wood: '#856b55', rail: '#179caa',
};
const RADAR_BLOCK: typeof BLOCK = {
  downtown: ['#253745', '#405364', '#4d6376'],
  midtown: ['#243848', '#3b5060', '#475f70'],
  hillcrest: ['#224043', '#3d575a', '#52656b'],
  westside: ['#283b46', '#405259', '#4e626a'],
  docks: ['#2c3544', '#434c5b', '#526172'],
  southgate: ['#303846', '#45505d', '#535e70'],
  beachfront: ['#303c46', '#485458', '#586469'],
  park: ['#1c4944', '#3b5757', '#516c6c'],
  country: ['#21433e', '#435555', '#586567'],
};
const RADAR_GROUND: typeof GROUND = { grass: '#205048', yard: '#21443f', plaza: '#3c4751', parking: '#29303b', dirt: '#4b4640' };
export const RADAR_COUNTY = { beach: RADAR.sand, bank: '#59574c', land: '#244742', town: '#37444e', farm: '#414f3d', venue: '#524f46', wild: '#163933', circle: '#777252' };
const RADAR_PATCH: typeof PATCH = { ploughed: '#464638', mown: '#2e5041', stubble: '#444f38' };

const RADAR_FIELD: Record<FieldState, string> = {
  canola: '#646034', sunflower: '#675437', ripe: '#675c3c', green: '#405c35', corn: '#37573a', lettuce: '#365b46',
  stubble: '#584f36', ploughed: RADAR_PATCH.ploughed, tilled: '#564836', fallow: RADAR_PATCH.mown,
};

/** A pine's or a tree's share of the woods, as a round of green (m). */
const CROWN = 11;

const TALL = 40;

function trace(ctx: Ctx, p: ArrayLike<number>, closed: boolean): void {
  ctx.moveTo(p[0]!, p[1]!);
  for (let k = 2; k < p.length; k += 2) ctx.lineTo(p[k]!, p[k + 1]!);
  if (closed) ctx.closePath();
}

function traceRect(ctx: Ctx, f: Frame, r: Rect): void {
  ctx.moveTo(worldX(f, r.minX, r.minZ), worldZ(f, r.minX, r.minZ));
  ctx.lineTo(worldX(f, r.maxX, r.minZ), worldZ(f, r.maxX, r.minZ));
  ctx.lineTo(worldX(f, r.maxX, r.maxZ), worldZ(f, r.maxX, r.maxZ));
  ctx.lineTo(worldX(f, r.minX, r.maxZ), worldZ(f, r.minX, r.maxZ));
  ctx.closePath();
}

const fillRect = (ctx: Ctx, r: Rect, color: string) => {
  ctx.fillStyle = color;
  ctx.fillRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
};

/** How far down the beach's slope the water stands. */
const WET = beachOffsetAt(WATER_Y) / BEACH_W;

/** The waterline on the beach, from north to south, as x, z pairs. */
function waterline(layout: CityLayout): number[] {
  const { top, foot } = layout.beach;
  return Array.from(top, (v, k) => v + (foot[k]! - v) * WET);
}

/** The land as the map shows it: the layout's coast, which runs along the foot of the beach under the sea, drawn in to the waterline. */
function dryCoast(layout: CityLayout): number[][] {
  const wet = waterline(layout);
  return layout.coast.map((c) => {
    const n = c.pts.length / 2;
    const out: number[] = [];
    for (let k = 0; k < n; k++) {
      const sand = c.edge[k] === 'beach';
      const before = c.edge[(k + n - 1) % n] === 'beach';
      // Between two of the beach's edges the coast follows the slope's foot; its first corner is on the boardwalk's edge.
      if (!sand || !before) out.push(c.pts[2 * k]!, c.pts[2 * k + 1]!);
      if (sand && !before) out.push(...wet);
    }
    return out;
  });
}

/** The canal's middle line and width where the city's shape bends (on the straight grid the coast is cut out for it already). */
export function canalOf(layout: CityLayout): { pts: Float64Array; width: number } | null {
  const { shape } = layout;
  return shape ? { pts: shape.canal, width: shape.canalHalf * 2 } : null;
}

/** Lake Collines's waterline, its corners rounded off: the ground's own is stepped, and only the reeds and the slope hide it. */
const lakes = new WeakMap<StaticWorld, { paper: number[][]; radar: number[][] }>();

function lakeShore(world: StaticWorld, radar: boolean): number[][] {
  let out = lakes.get(world);
  if (!out) {
    const b = world.layout.country.lake;
    const curves = traceField((x, z) => WATER_Y - world.baseGround(x, z), b.minX - 8, b.minZ - 8, b.maxX + 8, b.maxZ + 8, 4);
    // Evenly spaced samples keep the reed beds close to the paper waterline.
    // The original radar skips vertices instead, irrespective of distance.
    const round = (small: boolean) => curves.map(l => {
      let p = [...l];
      if (small) p = p.filter((_, k) => Math.floor(k / 2) % 4 === 0);
      else {
        p.push(l[0]!, l[1]!);
        const length = lineLength(p), at = pointsOn(p);
        const count = Math.max(4, Math.round(length / 19));
        p = [];
        for (let i = 0; i < count; i++) {
          const { x, z } = at(length * i / count);
          p.push(x, z);
        }
      }
      for (let n = 0; n < 4; n++) {
        const q: number[] = [];
        for (let k = 0; k < p.length; k += 2) {
          const [ax, az, bx, bz] = [p[k]!, p[k + 1]!, p[(k + 2) % p.length]!, p[(k + 3) % p.length]!];
          q.push(ax + (bx - ax) / 4, az + (bz - az) / 4, bx + (ax - bx) / 4, bz + (az - bz) / 4);
        }
        p = q;
      }
      return p;
    });
    out = { paper: round(false), radar: round(true) };
    lakes.set(world, out);
  }
  return radar ? out.radar : out.paper;
}

/** Hillshade over the rises, drawn once: darker where the ground faces away from a light in the north-west, lighter towards it. */
const SHADE_CELL = 2;
const shades = new WeakMap<StaticWorld, Array<{ canvas: HTMLCanvasElement; x: number; z: number; w: number; h: number }>>();

function hillshade(world: StaticWorld): Array<{ canvas: HTMLCanvasElement; x: number; z: number; w: number; h: number }> {
  let out = shades.get(world);
  if (!out) {
    const { rises, shape, country } = world.layout;
    out = [...rises.map((r) => shadeOf(rises, r, shape ? (x, z) => shape.isLand(x, z) : undefined)), ...country.rises.map((r) => shadeOf(country.rises, r))];
    shades.set(world, out);
  }
  return out;
}

function shadeOf(rises: readonly Rise[], r: Rise, dry: (x: number, z: number) => boolean = () => true): { canvas: HTMLCanvasElement; x: number; z: number; w: number; h: number } {
  const b = riseBounds(r);
  const w = Math.max(1, Math.ceil((b.maxX - b.minX) / SHADE_CELL));
  const h = Math.max(1, Math.ceil((b.maxZ - b.minZ) / SHADE_CELL));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const y = (x: number, z: number) => riseAt(rises, x, z);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = b.minX + (i + 0.5) * SHADE_CELL;
      const z = b.minZ + (j + 0.5) * SHADE_CELL;
      if (y(x, z) <= 0 || !dry(x, z)) continue;
      const gx = (y(x + 1, z) - y(x - 1, z)) / 2;
      const gz = (y(x, z + 1) - y(x, z - 1)) / 2;
      // Facing away from the light (> 0) or towards it (< 0).
      const away = -(gx + gz) / Math.SQRT2;
      const dark = Math.min(0.42, 0.22 * Math.hypot(gx, gz) + 1.1 * Math.max(0, away));
      const lit = Math.min(0.35, 1.2 * Math.max(0, -away));
      ctx.fillStyle = lit > dark ? `rgba(255, 252, 235, ${lit.toFixed(3)})` : `rgba(58, 62, 44, ${dark.toFixed(3)})`;
      ctx.fillRect(i, j, 1, 1);
    }
  }
  return { canvas, x: b.minX, z: b.minZ, w: w * SHADE_CELL, h: h * SHADE_CELL };
}

// The same walk a bike follows on the ground, with the entrance left open between the two city lawns.
const SEAWALL = Float64Array.from(Array.from({ length: 180 }, (_, i) => {
  const p = seawallPoint(i / 180);
  return [p.x, p.z];
}).flat());

function paintHarbour(ctx: Ctx, layout: CityLayout, k: number, radar: boolean, crownOnSheet: boolean): void {
  const ink = radar ? RADAR : PAPER;
  const block = radar ? RADAR_BLOCK : BLOCK;
  const contours = ravenContours();
  ctx.save();
  if (crownOnSheet) {
    // Cathedral Reach joins Raven Head along a short neck above the waterline.
    const b = layout.bounds;
    ctx.beginPath();
    ctx.rect(b.worldMinX, b.worldMinZ, b.worldMaxX - b.worldMinX, b.worldMaxZ - b.worldMinZ);
    for (const p of crownCoast()) trace(ctx, p, true);
    ctx.clip('evenodd');
  }
  if (radar) {
    ctx.beginPath();
    for (const p of contours[0]!) trace(ctx, p, true);
    ctx.fillStyle = block.park[0];
    ctx.fill();
    ctx.strokeStyle = ink.shoreLine;
    ctx.lineWidth = Math.min(1.2 / k, 2);
    ctx.stroke();

    ctx.save();
    ctx.clip();
    ctx.strokeStyle = ink.sand;
    ctx.lineWidth = 12;
    ctx.stroke();
    for (const level of contours.slice(1)) {
      ctx.beginPath();
      for (const p of level) if (p.length > 30) trace(ctx, p, true);
      ctx.fillStyle = '#527f7326';
      ctx.strokeStyle = '#529590';
      ctx.lineWidth = Math.min(0.8 / k, 1.4);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  } else {
    paintBanks(ctx, ravenBanks(), block.park[0], k);
    ravenRelief(ctx, k);
  }
  ctx.restore();
  ctx.save();
  if (!radar) shorelineDetails(ctx, layout, k, true);
  paintGlassInlet(ctx, k, radar);
  paintAnchorage(ctx, k, radar);
  paintSouthbank(ctx, k, radar);
  ctx.beginPath();
  trace(ctx, DOWNTOWN_RIM, true);
  ctx.fillStyle = block.downtown[0];
  ctx.fill();
  fillRect(ctx, { minX: -3838, maxX: -3820, minZ: -76, maxZ: 78 }, ink.wood);
  fillRect(ctx, { ...QUAY, minZ: 132, maxX: -3639 }, ink.wood);
  fillRect(ctx, { ...QUAY, minZ: 132, minX: -3639, maxX: -3620 }, block.park[0]);
  fillRect(ctx, { minX: -3636, maxX: -3271, minZ: 225, maxZ: 252 }, block.park[0]);
  for (const [minX, maxX, maxZ] of INLET_LAWNS) {
    fillRect(ctx, { minX, maxX, minZ: -24, maxZ }, block.park[0]);
  }
  ctx.fillStyle = block.park[0];
  for (const rows of STRAND_TURF) {
    ctx.beginPath();
    for (const [x, z] of rows) ctx.lineTo(x, z);
    for (let i = rows.length - 1; i >= 0; i--) ctx.lineTo(rows[i]![0], rows[i]![2]);
    ctx.fill();
  }
  ctx.beginPath();
  trace(ctx, STRAND_CYCLE, false);
  strokeCyclePath(ctx, k, radar);
  ctx.beginPath();
  ctx.arc(SOUNDING.x, SOUNDING.z, 9, 0, Math.PI * 2);
  ctx.fillStyle = radar ? '#507582' : '#83afb1';
  ctx.fill();
  for (const r of MOTOR_COURTS) fillRect(ctx, r, radar ? '#566879' : '#b4ac9f');
  for (const lane of YARD_LANES) fillRect(ctx, lane, radar ? '#566879' : '#e4dbcd');
  const { x, z, width, length } = GLASS_GAP;
  fillRect(ctx, { minX: x - width / 2, minZ: z - length / 2, maxX: x + width / 2, maxZ: z + length / 2 }, radar ? '#eea15a' : '#ae6b3b');
  if (radar) {
    for (const b of harbourBuildings) {
      ctx.fillStyle = block.downtown[b.h > TALL ? 2 : 1];
      if (b.frame) {
        ctx.beginPath();
        traceRect(ctx, b.frame, b);
        ctx.fill();
      } else fillRect(ctx, b, ctx.fillStyle);
    }
    for (const b of [CAPSTAN, MARINER]) fillRect(ctx, b, block.downtown[1]);
    ctx.fillStyle = '#295957';
    ctx.beginPath();
    for (let i = layout.country.firstProp; i < layout.props.length; i++) {
      const p = layout.props[i]!;
      if (p.x > WEST_BOX.maxX || (p.kind !== 'pine' && p.kind !== 'tree') || inCrownForest(p.x, p.z)) continue;
      const r = p.scale * (p.z < KESTREL_BOX.maxZ ? 2.65 : p.kind === 'pine' ? 4.1 : 3.5);
      ctx.moveTo(p.x + r, p.z);
      ctx.arc(p.x, p.z, r, 0, Math.PI * 2);
    }
    ctx.fill();
  } else {
    cedarHarbour(ctx, layout, k);
    woodland(ctx, layout, k, true);
  }
  straitPark(ctx, k, radar);
  penderCourt(ctx, k, radar);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const trail of SUMMIT_TRAILS) trace(ctx, trail, false);
  if (!radar) {
    ctx.lineWidth = 5 + Math.min(2.4, 1.4 / k);
    ctx.strokeStyle = '#6d664496';
    ctx.stroke();
  }
  ctx.lineWidth = 5;
  ctx.strokeStyle = ink.street;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PAVILION.x, PAVILION.z, 16, 0, Math.PI * 2);
  ctx.fillStyle = ink.gravel;
  ctx.fill();
  if (radar) {
    ctx.fillStyle = ink.wood;
    ctx.fillRect(PAVILION.x - 11.5, PAVILION.z - 7, 23, 14);
  } else pavilion(ctx, k);
  fillRect(ctx, TRAILHEAD, ink.quay);
  ctx.beginPath();
  trace(ctx, SEAWALL, true);
  ctx.moveTo(-3508, -65);
  ctx.lineTo(-3508, 16);
  ctx.strokeStyle = radar ? '#54c8b5' : '#348f86';
  ctx.lineWidth = Math.max(11, 2.3 / k);
  ctx.stroke();
  ctx.strokeStyle = ink.street;
  ctx.lineWidth = Math.max(8, 1.3 / k);
  ctx.stroke();
  ctx.restore();
}

/** Draws the whole map in world metres; the context's transform is the caller's, `k` its pixels to the metre. */
export function paintMap(ctx: Ctx, world: StaticWorld, k: number, mode: 'paper' | 'radar' = 'paper'): void {
  const radar = mode === 'radar';
  const paper = radar ? RADAR : PAPER;
  const terrain = radar ? RADAR_COUNTY : COUNTY;
  const patch = radar ? RADAR_PATCH : PATCH;
  const block = radar ? RADAR_BLOCK : BLOCK;
  const ground = radar ? RADAR_GROUND : GROUND;
  const { layout } = world;
  const { country, bounds: b } = layout;
  // Avoid preparing western details when the entire paper sheet lies east of them.
  const transform = !radar && layout.shape ? ctx.getTransform() : undefined;
  const left = transform ? -transform.e / transform.a : -Infinity;
  const countyOnSheet = left <= country.bounds.maxX;
  const harbourOnSheet = left < WEST_BOX.maxX && layout.plan.name === 'lakefront';
  const crownOnSheet = layout.plan.name === 'lakefront' && (!transform || crownVisible(ctx.canvas, transform));
  const pilotOnSheet = harbourOnSheet && left < PILOT_BOX.maxX + 30;
  const kestrelOnSheet = harbourOnSheet && (!transform || kestrelVisible(ctx.canvas, transform));
  // A line `px` pixels wide, but no wider than `m` metres of ground.
  const hair = (px: number, m = Infinity) => Math.min(px / k, m);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  fillRect(ctx, { minX: b.worldMinX - 4000, maxX: b.worldMaxX + 4000, minZ: b.worldMinZ - 4000, maxZ: b.worldMaxZ + 4000 }, paper.sea);

  // The shoals: the water pales towards every shore in three soft steps.
  const canal = canalOf(layout);
  // On a plan that bends the coast runs round the Point and the Isle itself; the causeway, west of it, never is in it.
  const headlands = layout.headlands.flatMap((h) => h.rects).filter((r) => !layout.shape || r.maxX <= b.landMinX);
  const coast = dryCoast(layout);
  const banks = !radar && country.shore && countyOnSheet ? countyBanks(layout) : undefined;
  // The southern islands share the county's coast array. Keep their original
  // outlines when substituting the surveyed shore of the western mainland.
  const coasts = radar ? country.coast : country.coast.filter(c => c.pts[0]! > country.bounds.maxX);
  const shoreline = () => {
    ctx.beginPath();
    for (const c of coast) trace(ctx, c, true);
  };
  ctx.strokeStyle = paper.shoal;
  for (const [w, a] of [[56, 0.16], [32, 0.24], [14, 0.4]] as const) {
    ctx.globalAlpha = a;
    ctx.lineWidth = w;
    shoreline();
    if (crownOnSheet) for (const p of crownCoast()) trace(ctx, p, true);
    if (harbourOnSheet) {
      if (pilotOnSheet) for (const p of pilotContours()[0]!) trace(ctx, p, true);
      if (kestrelOnSheet) for (const p of kestrelContours()[0]!) trace(ctx, p, true);
      for (const p of ravenContours()[0]!) trace(ctx, p, true);
      trace(ctx, DOWNTOWN_RIM, true);
      for (const shore of INLET_SHORES) trace(ctx, shore, false);
      trace(ctx, WEST_EDGE, false);
      trace(ctx, ALDER_TIDE, false);
    }
    for (const r of headlands) ctx.rect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
    ctx.stroke();
    ctx.beginPath();
    if (banks) for (const p of banks.edge) trace(ctx, p, true);
    if (country.coast.length) for (const c of coasts) trace(ctx, c.pts, true);
    else for (const r of country.land) ctx.rect(r.minX - 8, r.minZ - 8, r.maxX - r.minX + 16, r.maxZ - r.minZ + 16);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Les Collines County: Lake Collines first, so the beach laid round the land's rectangles covers its edge, then the land and its plots.
  if (!country.coast.length) for (const r of LAKE_RECTS) fillRect(ctx, r, paper.lake);
  ctx.fillStyle = terrain.beach;
  if (country.coast.length) {
    ctx.beginPath();
    for (const c of coasts) trace(ctx, c.pts, true);
    ctx.fillStyle = terrain.land;
    ctx.fill();
    // The sand as wide as it lies in the bays, a thin line of bank or rock round the headlands.
    ctx.lineCap = 'round';
    for (const { pts, edge } of coasts) {
      for (let k = 0; k < pts.length; k += 2) {
        const s = country.shore!.sandy(pts[k]!, pts[k + 1]!);
        ctx.strokeStyle = edge[k / 2] === 'beach' ? terrain.beach : terrain.bank;
        ctx.lineWidth = edge[k / 2] === 'beach' ? 8 + 18 * s : 5;
        ctx.beginPath();
        ctx.moveTo(pts[k]!, pts[k + 1]!);
        ctx.lineTo(pts[(k + 2) % pts.length]!, pts[(k + 3) % pts.length]!);
        ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';
    if (banks) paintBanks(ctx, banks, terrain.land, k);
    if (crownOnSheet && !radar) opalLake(ctx);
    if (crownOnSheet) crownRelief(ctx, k, radar, {
      edge: [...(banks?.edge ?? coasts.map(c => c.pts)), ...ravenContours()[0]!],
      land: terrain.land,
    });
    if (countyOnSheet && !radar) paperPatches(ctx, layout, patch, k);
    if (radar) for (const kind of Object.keys(patch) as PatchKind[]) {
      ctx.beginPath();
      for (const p of countyPatches(layout)) if (p.kind === kind) {
        for (const edge of p.outline.loops) trace(ctx, edge, true);
      }
      ctx.fillStyle = patch[kind];
      ctx.fill('evenodd');
    }
  } else {
    for (const r of country.land) {
      ctx.beginPath();
      ctx.roundRect(r.minX - 8, r.minZ - 8, r.maxX - r.minX + 16, r.maxZ - r.minZ + 16, 8);
      ctx.fill();
    }
    for (const r of country.land) fillRect(ctx, r, terrain.land);
  }
  if (layout.shape) {
    // The radar uses solid marks for trees and plots, the paper shows individual crowns and crops.
    if (radar) {
      ctx.beginPath();
      for (let i = country.firstProp; i < layout.props.length; i++) {
        const p = layout.props[i]!;
        if (p.kind !== 'pine' && p.kind !== 'tree') continue;
        if (p.x < INLET_BOX.maxX && p.z < KESTREL_BOX.maxZ) continue; // Individual trees on the mountain.
        const r = inCrownForest(p.x, p.z) ? p.scale * 3.4 : CROWN;
        ctx.moveTo(p.x + r, p.z);
        ctx.arc(p.x, p.z, r, 0, Math.PI * 2);
      }
      ctx.fillStyle = terrain.wild;
      ctx.fill();
      for (const p of country.plots) {
        if (p.kind === 'wild') continue;
        ctx.beginPath();
        ctx.roundRect(p.rect.minX, p.rect.minZ, p.rect.maxX - p.rect.minX, p.rect.maxZ - p.rect.minZ, 12);
        ctx.fillStyle = terrain[p.kind];
        ctx.fill();
      }
      // Three planted fields stand outside a farm plot. Give the radar the
      // same footprints as the paper map without drawing individual rows.
      for (const [i, field] of [...country.farms.fields, ...country.valley.fields].entries()) {
        fillRect(ctx, field.rect, RADAR_FIELD[fieldState(field, i === country.oddities.cropCircle.field)]);
      }
    } else {
      if (countyOnSheet) plots(ctx, layout);
      woodland(ctx, layout, k, false);
      if (countyOnSheet) {
        countyRelief(ctx, layout, k);
        windFarm(ctx, layout, k);
      }
    }
    ctx.beginPath();
    for (const l of lakeShore(world, radar)) trace(ctx, l, true);
    if (!radar) {
      ctx.strokeStyle = '#a7885270';
      ctx.lineWidth = 18;
      ctx.stroke();
    }
    ctx.strokeStyle = terrain.beach;
    ctx.lineWidth = 14;
    ctx.stroke();
    ctx.fillStyle = paper.lake;
    ctx.fill();
    if (!radar && countyOnSheet) {
      ctx.save();
      ctx.clip();
      for (const [width, alpha] of [[30, 0.32], [12, 0.48]] as const) {
        ctx.globalAlpha = alpha;
        ctx.lineWidth = width;
        ctx.strokeStyle = paper.shoal;
        ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = paper.shoreLine;
      ctx.lineWidth = hair(1, 2);
      ctx.stroke();
      shorelineDetails(ctx, layout, k, false);
      countryDetails(ctx, layout, k);
    }
  } else for (const p of country.plots) for (const r of rectsMinus([p.rect], LAKE_RECTS)) fillRect(ctx, r, terrain[p.kind]);
  // The crop circle mown into Halfmoon Acres' wheat (world/country/oddities.ts): the pattern in flattened straw.
  ctx.beginPath();
  for (const m of country.oddities.cropCircle.mown) {
    ctx.moveTo(m.cx + m.r1, m.cz);
    ctx.arc(m.cx, m.cz, m.r1, 0, Math.PI * 2);
    if (m.r0 > 0) {
      ctx.moveTo(m.cx + m.r0, m.cz);
      ctx.arc(m.cx, m.cz, m.r0, 0, Math.PI * 2, true);
    }
  }
  ctx.fillStyle = terrain.circle;
  ctx.fill();

  // The city's land, its beach down to the waterline, and the rocks along its open shore.
  for (const r of headlands) fillRect(ctx, r, r.maxX <= b.landMinX ? terrain.land : paper.quay);
  shoreline();
  ctx.fillStyle = paper.quay;
  ctx.fill();
  const wet = waterline(layout);
  if (wet.length) {
    ctx.beginPath();
    trace(ctx, layout.beach.top, false);
    for (let q = wet.length - 2; q >= 0; q -= 2) ctx.lineTo(wet[q]!, wet[q + 1]!);
    ctx.closePath();
    ctx.fillStyle = paper.sand;
    ctx.fill();
  }
  for (const kind of ['quay', 'rock'] as const) {
    ctx.beginPath();
    for (const c of layout.coast) {
      const n = c.pts.length / 2;
      for (let e = 0; e < n; e++) {
        if (c.edge[e] === 'beach' || (c.edge[e] === 'quay') !== (kind === 'quay')) continue;
        if (e === 0 || c.edge[e - 1] !== c.edge[e]) ctx.moveTo(c.pts[2 * e]!, c.pts[2 * e + 1]!);
        ctx.lineTo(c.pts[2 * ((e + 1) % n)]!, c.pts[2 * ((e + 1) % n) + 1]!);
      }
    }
    ctx.strokeStyle = kind === 'quay' ? paper.shoreLine : paper.rock;
    ctx.lineWidth = kind === 'quay' ? hair(1.3, 2.5) : Math.max(5, 1.6 / k);
    ctx.stroke();
  }
  const bluffs = bluffsOf(layout);
  if (bluffs) {
    // The beach under Azur Point's bluffs, as wide as it lies.
    ctx.beginPath();
    for (let s = 0; s < bluffs.to - bluffs.from; s += 2) {
      const p = bluffs.at(s);
      const { foot, brink } = bluffs.face(p.x, p.z, bluffs.from + s);
      if (brink > foot) ctx.rect(p.x + (p.ix * foot) / 2 - 1.8, p.z + (p.iz * foot) / 2 - 1.8, 3.6, 3.6);
    }
    ctx.fillStyle = paper.sand;
    ctx.fill();
  }
  if (canal) {
    // Only where it cuts the land: past its mouths the line runs on into the open sea.
    ctx.save();
    shoreline();
    ctx.clip();
    ctx.beginPath();
    for (const bank of layout.shape?.banks ?? []) trace(ctx, bank, true);
    ctx.fillStyle = block.park[0];
    ctx.fill();
    for (const [w, color] of [[canal.width + 2 * hair(1, 2), paper.shoreLine], [canal.width, paper.sea], [canal.width * 0.6, paper.shoal]] as const) {
      ctx.globalAlpha = color === paper.shoal ? 0.25 : 1;
      ctx.beginPath();
      trace(ctx, canal.pts, false);
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.stroke();
    }
    ctx.restore();
  } else for (const w of layout.water) for (const r of w.rects) fillRect(ctx, r, paper.sea);

  // Blocks: each district its own paper, then the lawns, squares and car parks on them.
  for (const d of Object.keys(block) as District[]) {
    ctx.beginPath();
    for (const blk of layout.blocks) if (blk.district === d) trace(ctx, blk.outline, true);
    ctx.fillStyle = block[d][0];
    ctx.fill();
  }
  // Where the coast bends, Azur Point is lawn from the promenade to its rocks.
  ctx.save();
  if (layout.shape) {
    shoreline();
    ctx.rect(b.worldMinX, b.worldMinZ, b.landMinX - b.worldMinX, b.worldMaxZ - b.worldMinZ);
    ctx.clip();
    for (const h of layout.headlands) if (h.box) fillRect(ctx, h.box, ground.grass!);
  }
  for (const kind of Object.keys(ground) as GroundKind[]) {
    ctx.beginPath();
    for (const g of layout.ground) if (g.kind === kind) traceRect(ctx, g.frame, g.rect);
    ctx.fillStyle = ground[kind]!;
    ctx.fill();
  }
  ctx.restore();
  ctx.imageSmoothingEnabled = true;
  for (const [i, s] of hillshade(world).entries()) {
    if (!radar && layout.shape && i >= layout.rises.length) break;
    ctx.drawImage(s.canvas, s.x, s.z, s.w, s.h);
  }

  // The forest is part of the western tree layer. Pave the bridge over the Seawall path at its south end.
  if (kestrelOnSheet) {
    kestrelRelief(ctx, k, radar);
    // Clip crowns on the steep north cliffs at the shoreline, leaving Raven Head and the port below.
    ctx.save();
    ctx.beginPath();
    for (const p of kestrelContours()[0]!) trace(ctx, p, true);
    ctx.rect(b.worldMinX, KESTREL_BOX.maxZ, b.worldMaxX - b.worldMinX, b.worldMaxZ - KESTREL_BOX.maxZ);
    ctx.clip();
  }
  if (pilotOnSheet) pilotRelief(ctx, k, radar);
  if (harbourOnSheet) paintHarbour(ctx, layout, k, radar, crownOnSheet);
  if (pilotOnSheet) pilotPaths(ctx, k, radar);
  if (kestrelOnSheet) {
    ctx.restore();
    kestrelLinks(ctx, k, radar);
  }

  if (crownOnSheet) crownLinks(ctx, k, radar);

  // Buildings, the tall ones darker, each with a fine edge once there is room for one.
  // (The dome over the bowl is drawn with the landmarks.)
  const domed = layout.sights.some((q) => q.id === 'dome');
  for (const d of Object.keys(block) as District[]) {
    if (!radar && layout.shape && d === 'country') continue; // Individual gables in countryDetails.
    for (const tall of [false, true]) {
      ctx.beginPath();
      for (const bd of layout.buildings) if (bd.district === d && bd.height > TALL === tall && !(domed && bd.special === 'stadium')) traceRect(ctx, bd.frame, bd.rect);
      ctx.fillStyle = block[d][tall ? 2 : 1];
      ctx.fill();
      if (k < 1.2) continue;
      ctx.strokeStyle = 'rgba(66, 56, 44, 0.45)';
      ctx.lineWidth = hair(0.8);
      ctx.stroke();
    }
  }

  // The landmarks, as dark as the towers.
  ctx.beginPath();
  for (const s of layout.sights) {
    for (const { frame, rect, round, y0, y1 } of s.solids) {
      if (y0 > s.y + 10 || y1 < s.y + 6) continue;
      if (round) {
        ctx.moveTo(frame.x + rect.maxX, frame.z);
        ctx.arc(frame.x, frame.z, rect.maxX, 0, 2 * Math.PI);
      } else traceRect(ctx, frame, rect);
    }
  }
  ctx.fillStyle = block.downtown[2];
  ctx.fill();

  // Streets: an edge under all of them, then the side streets, then the avenues and the county's highway over them.
  const outer = world.roads.outerRoads.filter(({ road }) => !southbankAvenues.has(road.name)).map(({ road, nodes }) => ({
    width: road.width, avenue: road.kind === 'highway' || road.name === 'Orca Bridge' || road.name === 'Expo Blvd', pts: nodes.flatMap((id) => [world.roads.nodes[id]!.x, world.roads.nodes[id]!.z]),
  }));
  const streets: Array<{ width: number; avenue: boolean; pts: ArrayLike<number> }> =
    layout.streets.map(s => ({ width: s.width, avenue: s.line.avenue, pts: s.pts }));
  if (harbourOnSheet) streets.push(...southbankAvenues.values());
  const edge = hair(1, 1.6);
  ctx.lineCap = 'round';
  for (const over of [false, true]) {
    for (const avenue of [false, true]) {
      for (const [list, fill] of [[outer, avenue ? paper.highway : paper.street], [streets, avenue ? paper.avenue : paper.street]] as const) {
        ctx.strokeStyle = over ? fill : avenue ? paper.avenueEdge : paper.streetEdge;
        for (const s of list) {
          if (s.avenue !== avenue) continue;
          ctx.lineWidth = Math.max(s.width, (avenue ? 3.4 : 1.8) / k) + (over ? 0 : 2 * edge);
          ctx.beginPath();
          trace(ctx, s.pts, false);
          ctx.stroke();
        }
      }
    }
  }
  ctx.lineCap = 'butt';
  // Coyote Ridge's fire road, a gravel track up to Lookout Point.
  ctx.strokeStyle = paper.gravel;
  ctx.lineWidth = Math.max(FIRE_ROAD_W, 1.2 / k);
  ctx.beginPath();
  trace(ctx, fireRoadLine(4).flatMap((p) => [p.x, p.z]), false);
  ctx.stroke();

  // A walk through the fields to the valley's passenger pier.
  if (hasSoundline(layout)) {
    ctx.lineWidth = Math.max(4.2, 1.2 / k);
    ctx.beginPath();
    trace(ctx, VALLEY_APPROACH, false);
    ctx.stroke();
  }

  // Piers, the marina and the jetties; bridges are streets and need nothing more.
  ctx.beginPath();
  for (const d of layout.decks) if (!d.bridge) traceRect(ctx, d.frame, d.rect);
  ctx.fillStyle = paper.wood;
  ctx.fill();
  if (harbourOnSheet) {
    if (radar) for (const wing of WINGS) fillRect(ctx, wing, block.downtown[1]);
    else windward(ctx, k);
  }
  if (crownOnSheet) lookoutRail(ctx, k, radar);
  // The turbines' towers: Turbine Row's out at sea, and Coyote Ridge's.
  ctx.beginPath();
  for (const p of layout.props) {
    if (p.kind !== 'turbine') continue;
    ctx.moveTo(p.x + 4, p.z);
    ctx.arc(p.x, p.z, 4, 0, Math.PI * 2);
  }
  ctx.fillStyle = '#f4f3ee';
  ctx.fill();
  ctx.strokeStyle = paper.shoreLine;
  ctx.lineWidth = hair(1);
  ctx.stroke();
  for (const { frame } of stationsWithDecks(layout.plan.name)) {
    ctx.beginPath();
    traceRect(ctx, frame, FUEL_CANOPY);
    ctx.fillStyle = radar ? '#355857' : '#9cbdb4';
    ctx.fill();
    ctx.strokeStyle = radar ? '#53858a' : '#49695e';
    ctx.lineWidth = hair(1.1, 1.6);
    ctx.stroke();
  }
  if (harbourOnSheet) paintCreekSpans(ctx, k, radar);
  paintRail(ctx, layout, canal, k, paper.rail);
}

/** AzurLink: a railway's line, dark with pale sleepers, down the canal between its stations' platforms. */
function paintRail(ctx: Ctx, layout: CityLayout, canal: { pts: Float64Array } | null, k: number, rail: string): void {
  const m = layout.monorail;
  if (!m.stations.length) return;
  const line = canal ? between(canal.pts, m.stations[0]!.z, m.stations[1]!.z) : [m.x, m.s0, m.x, m.s1];
  const w = Math.max(2.4, 1.6 / k);
  ctx.beginPath();
  trace(ctx, line, false);
  ctx.strokeStyle = rail;
  ctx.lineWidth = w;
  ctx.stroke();
  ctx.strokeStyle = '#e9f2ef';
  ctx.lineWidth = w * 0.45;
  ctx.setLineDash([w * 2.4, w * 2.4]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  for (const s of m.stations) for (const r of [...s.platform, s.tower]) traceRect(ctx, s.frame, r);
  ctx.fillStyle = rail;
  ctx.fill();
}

/** The part of a line that runs from north to south between two heights. */
function between(p: Float64Array, z0: number, z1: number): number[] {
  const out: number[] = [];
  for (let k = 0; k + 3 < p.length; k += 2) {
    const [ax, az, bx, bz] = [p[k]!, p[k + 1]!, p[k + 2]!, p[k + 3]!];
    const at = (z: number) => ax + ((bx - ax) * (z - az)) / (bz - az);
    if (bz <= z0 || az >= z1) continue;
    if (!out.length) out.push(az < z0 ? at(z0) : ax, Math.max(az, z0));
    out.push(bz > z1 ? at(z1) : bx, Math.min(bz, z1));
  }
  return out;
}

/** The blocks of each gang's turf: a turf is a range of cells, and shows as its blocks tinted and edged in the gang's colour. */
export function turfBlocks(layout: CityLayout): Array<{ gang: GangId; block: Block }> {
  return GANG_TURFS.flatMap((t) => layout.blocks.filter((b) => b.bi >= t.minBi && b.bi <= t.maxBi && b.bj >= t.minBj && b.bj <= t.maxBj).map((block) => ({ gang: t.gang, block })));
}

export function paintTurf(ctx: Ctx, layout: CityLayout, k: number): void {
  const blocks = turfBlocks(layout);
  ctx.lineJoin = 'round';
  for (const gang of new Set(blocks.map((t) => t.gang))) {
    ctx.beginPath();
    for (const t of blocks) if (t.gang === gang) trace(ctx, t.block.outline, true);
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = GANGS[gang].mapColor;
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = GANGS[gang].mapColor;
    ctx.lineWidth = Math.max(2, 1.4 / k);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Each gang's name, in its colour, over the middle of its turf. */
export function turfNames(layout: CityLayout): PlaceName[] {
  const blocks = turfBlocks(layout);
  return [...new Set(blocks.map((t) => t.gang))].map((gang) => {
    const c = blocks.filter((t) => t.gang === gang).map((t) => centroid(t.block.outline));
    const area = c.reduce((s, q) => s + q.area, 0);
    return { text: GANGS[gang].name, color: GANGS[gang].mapColor, size: 13, kind: 'turf', from: 0, x: c.reduce((s, q) => s + q.x * q.area, 0) / area, z: c.reduce((s, q) => s + q.z * q.area, 0) / area };
  });
}

// ---------------------------------------------------------------------------
// Names, in screen pixels

/** A place's name on the map: large spaced capitals over the land, italics over the water, a gang's in its own colour. */
export interface PlaceName {
  text: string;
  x: number;
  z: number;
  size: number;
  kind: 'district' | 'water' | 'place' | 'region' | 'turf';
  color?: string;
  /** Shown from this many pixels to the metre on. */
  from: number;
  /** Regional labels give way to the names of the farms and trails. */
  until?: number;
}

function centroid(p: ArrayLike<number>): { x: number; z: number; area: number } {
  let x = 0;
  let z = 0;
  let s = 0;
  for (let k = 0; k < p.length; k += 2) {
    const [ax, az, bx, bz] = [p[k]!, p[k + 1]!, p[(k + 2) % p.length]!, p[(k + 3) % p.length]!];
    const c = ax * bz - bx * az;
    s += c;
    x += (ax + bx) * c;
    z += (az + bz) * c;
  }
  return { x: x / (3 * s), z: z / (3 * s), area: Math.abs(s / 2) };
}

/** The middle of each zone's blocks; where that lies in another zone (Midtown's, bent round Downtown), its own block nearest to it. */
export function districtNames(world: StaticWorld): PlaceName[] {
  const zones = new Map<string, Block[]>();
  for (const b of world.layout.blocks) zones.set(b.zone, [...(zones.get(b.zone) ?? []), b]);
  return [...zones].map(([zone, blocks]) => {
    const c = blocks.map((b) => centroid(b.outline));
    const area = c.reduce((s, q) => s + q.area, 0);
    let x = c.reduce((s, q) => s + q.x * q.area, 0) / area;
    let z = c.reduce((s, q) => s + q.z * q.area, 0) / area;
    if (world.zoneName(x, z) !== zone) {
      const near = c.reduce((a, q) => (Math.hypot(q.x - x, q.z - z) < Math.hypot(a.x - x, a.z - z) ? q : a));
      x = near.x;
      z = near.z;
    }
    const single = blocks.length === 1;
    return { text: zone, x, z, size: single ? 12 : 17, kind: single ? 'place' : 'district', from: single ? 1.1 : 0 };
  });
}

/** Every name the map can letter: the regions, the districts, the waters and, close up, the parks and the county's plots. */
export function mapPlaces(world: StaticWorld): PlaceName[] {
  const { layout } = world;
  const { country } = layout;
  const rect = (r: Rect) => ({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 });
  // Keep the labels off the pass road, town junction, trellises and parking bays.
  const plotOffsets: Record<string, number> = { pass: -35, drycreek: -70, vineyard: -72, drivein: 46, track: 24 };
  return [
    { text: COUNTY_NAME, x: -1060, z: 69, size: 14, kind: 'region', from: 0, until: 0.5, color: '#544934' },
    { text: VALLEY_NAME, x: -2000, z: -25, size: 14, kind: 'region', from: 0, until: 0.5, color: '#544934' },
    ...districtNames(world),
    // East of Sunset, clear of the hospital, shops and the reader at the book stand.
    ...(world.eastElm.size ? [{ text: EAST_ELM, x: 285, z: -145, size: 14, kind: 'place' as const, from: 0.75 }] : []),
    ...layout.water.map((w): PlaceName => ({ text: w.name, ...rect(w.bounds), size: 13, kind: 'water', from: 0.9 })),
    ...(layout.plan.name === 'lakefront' ? [
      ...pilotNames(), ...kestrelNames(), ...crownNames(),
      ...country.places.town.stores.flatMap((s): PlaceName[] => {
        if (s.kind === 'gas') return [{ text: 'Gas & Grits', ...rect(s.body), size: 13, kind: 'place', color: '#8b3326', from: 1.8 }];
        if (s.kind === 'diner') return [{ text: "Moo-Moo's", ...rect(s.body), size: 12, kind: 'place', from: 3.5 }];
        return [];
      }),
      { text: 'South Cove', x: FERRY_SLIP.x, z: FERRY_SLIP.z + 49, size: 13, kind: 'water' as const, from: 0.69 },
      { text: HARBOUR, x: -3478, z: 166, size: 17, kind: 'region' as const, from: 0 },
      { text: 'Kiln Point Market', x: -3664, z: 406, size: 12, kind: 'place' as const, from: 1.6 },
      { text: KILN_POINT, x: -3575, z: 451, size: 15, kind: 'district' as const, from: 0.42 },
      ...southbankNames(),
      { text: GLASS_INLET, x: -3558, z: 319, size: 13, kind: 'water' as const, from: 0.48 },
      { text: COURT.name, x: COURT.x, z: COURT.z, size: 12, kind: 'place' as const, from: 1.32 },
      { text: SOUNDING.name, x: SOUNDING.x, z: SOUNDING.z, size: 12, kind: 'place' as const, from: 1.6 },
      { text: STRAIT.name, x: STRAIT.x, z: STRAIT.z + 38.5, size: 12, kind: 'place' as const, from: 1.15 },
      { text: 'Tideglass', x: TIDEGLASS.x, z: TIDEGLASS.z + 39, size: 12, kind: 'place' as const, from: 0.53 },
      { text: GLASS_GAP.gap.name, x: GLASS_GAP.x, z: GLASS_GAP.z - 13, size: 12, kind: 'place' as const, from: 1.13 },
      { text: 'Mural Silos', x: SILOS.x, z: SILOS.z + 13, size: 12, kind: 'place' as const, from: 1.1 },
      { text: RAVEN, x: -3540, z: -202, size: 15, kind: 'district' as const, from: 0.45 },
      { text: NARROWS, ...rect(SPAN), z: 96, size: 12, kind: 'place' as const, from: 0.53 },
      { text: 'Lookout', x: PAVILION.x, z: PAVILION.z - 24, size: 12, kind: 'place' as const, from: 0.9 },
      { text: 'Driftwood Cove', x: -3719, z: -146, size: 12, kind: 'water' as const, from: 0.9 },
      { text: 'Public Market', ...rect(harbourBuildings[2]!), size: 13, kind: 'place' as const, from: 0.85 },
      { text: STEAM_CLOCK.name, x: STEAM_CLOCK.x, z: STEAM_CLOCK.z + 6, size: 12, kind: 'place' as const, from: 1.3 },
      { text: WINDWARD, ...rect(CANOPY), size: 12, kind: 'place' as const, from: 0.76 },
    ] : []),
    ...layout.headlands.filter((h) => h.rects.length && h.rects[0] !== QUAY && !h.name.includes('Causeway')).map((h): PlaceName => ({ text: h.name, ...rect(h.rects[0]!), size: 12, kind: 'place', from: 0.5 })),
    ...(layout.plan.islands ?? []).map((i): PlaceName => ({ text: i.name, ...centroid(i.pts), size: 12, kind: 'place', from: 0.5 })),
    ...layout.sights.map((s): PlaceName => ({ text: SIGHTS[s.id].name, x: s.frame.x, z: s.frame.z, size: 12, kind: 'place', from: 0.9 })),
    ...country.plots.map((p): PlaceName => {
      if (p.id === 'lake') return { text: p.name, ...LAKE_CENTRE, size: 13, kind: 'water', from: 0.29 };
      const { x, z } = rect(p.rect);
      const from = p.id === 'drivein' ? 0.56 : p.kind === 'farm' ? 0.42 : 0.31;
      return { text: p.name, x, z: z + (plotOffsets[p.id] ?? 0), size: 12, kind: 'place', from };
    }),
    { text: 'Lookout Point', ...rect(LOOKOUT.pad), size: 12, kind: 'place', from: 0.52 },
    ...country.lakeland.labels.map((l): PlaceName => ({ text: l.name, x: l.x, z: l.z, size: 12, kind: 'place', from: 0.65 })),
  ];
}

/** The city's lines as runs of joined streets, each with its name, for the lettering along them. */
export interface NamedRun {
  name: string;
  avenue: boolean;
  width: number;
  pts: number[];
  /** Lettered as a water's name, at any scale. */
  water?: boolean;
  /** A scenic road can be legible earlier than a city street. */
  from?: number;
}

export function streetRuns(world: StaticWorld): NamedRun[] {
  // The Sound's name runs up the strait, between the causeway and the bridge.
  const out: NamedRun[] = [{ name: 'Collines Sound', avenue: true, width: 0, pts: [-594, 236, -578, 60, -590, -60, -604, -236], water: true }];
  if (world.layout.plan.name === 'lakefront') {
    out.push(...kestrelRuns(), reachName(), { name: LANE.name, avenue: false, width: 6.5, pts: lanternWalk, from: 1.85 });
  }
  const last = new Map<string, { run: NamedRun; b: number }>();
  for (const s of [...world.layout.streets].sort((p, q) => p.a - q.a)) {
    const at = last.get(s.line.name);
    if (at && at.b === s.a) {
      at.run.pts.push(...s.pts.subarray(2));
      at.b = s.b;
      continue;
    }
    const run = { name: s.line.name, avenue: s.line.avenue, width: s.width, pts: [...s.pts] };
    out.push(run);
    last.set(s.line.name, { run, b: s.b });
  }
  if (world.layout.plan.name === 'lakefront') out.push(...southbankAvenues.values(), seawallRun);
  for (const { road, nodes } of world.roads.outerRoads) if (!southbankAvenues.has(road.name)) out.push({
    name: road.name, avenue: road.kind === 'highway', width: road.width,
    from: road.name === 'Pacific Way' ? 0.57 : undefined,
    pts: nodes.flatMap((id) => [world.roads.nodes[id]!.x, world.roads.nodes[id]!.z]),
  });
  return out;
}

export interface MapView {
  /** The world point in the middle of the screen, the pixels to the metre and the screen's size (px). */
  cx: number;
  cz: number;
  k: number;
  w: number;
  h: number;
  /** On the paused map a name can be wider than the strip of discovered land. */
  charted?: (x: number, z: number) => boolean;
}

type Box = readonly [x0: number, y0: number, x1: number, y1: number];
const hits = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** Letters `text` along a line of screen points from `s` px on it, upright; false when it bends too sharply there for letters. */
function letterAlong(ctx: Ctx, text: string, p: readonly number[], s: number, gap: number, draw: boolean, taken: Box[], size: number, legible?: (x: number, y: number) => boolean): boolean {
  const widths = [...text].map((c) => ctx.measureText(c).width + gap);
  const total = widths.reduce((a, w) => a + w, 0);
  const at = (d: number): { x: number; y: number; a: number } | null => {
    for (let k = 2; k < p.length; k += 2) {
      const l = Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!);
      if (d <= l && l > 0) return { x: p[k - 2]! + ((p[k]! - p[k - 2]!) * d) / l, y: p[k - 1]! + ((p[k + 1]! - p[k - 1]!) * d) / l, a: Math.atan2(p[k + 1]! - p[k - 1]!, p[k]! - p[k - 2]!) };
      d -= l;
    }
    return null;
  };
  const a = at(s);
  const b = at(s + total);
  if (!a || !b) return false;
  // Read from left to right, or from below upwards on a street that runs north and south.
  const back = b.x < a.x - 0.5 || (Math.abs(b.x - a.x) <= 0.5 && b.y > a.y);
  const spots: Array<{ c: string; x: number; y: number; a: number }> = [];
  let d = 0;
  let before: number | null = null;
  for (const [i, c] of [...text].entries()) {
    const m = d + widths[i]! / 2;
    d += widths[i]!;
    // The tangent over a letter's width either side, so that letters lean into a curve instead of jumping round its points.
    const q0 = at(back ? s + total - m - 5 : s + m - 5);
    const q1 = at(back ? s + total - m + 5 : s + m + 5);
    if (!q0 || !q1) return false;
    if (legible && !legible(q0.x, q0.y)) return false;
    let turn = Math.atan2(q1.y - q0.y, q1.x - q0.x);
    if (back) turn += Math.PI;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (before !== null && Math.abs(Math.atan2(Math.sin(turn - before), Math.cos(turn - before))) > 0.3) return false;
    before = turn;
    spots.push({ c, x: (q0.x + q1.x) / 2, y: (q0.y + q1.y) / 2, a: turn });
  }
  const box: Box = [Math.min(...spots.map((q) => q.x)) - size, Math.min(...spots.map((q) => q.y)) - size, Math.max(...spots.map((q) => q.x)) + size, Math.max(...spots.map((q) => q.y)) + size];
  if (spots.some((q) => taken.some((t) => hits([q.x - size / 2, q.y - size / 2, q.x + size / 2, q.y + size / 2], t)))) return false;
  if (!draw) return true;
  taken.push(box);
  for (const pass of ['strokeText', 'fillText'] as const) {
    for (const q of spots) {
      ctx.save();
      ctx.translate(q.x, q.y);
      ctx.rotate(q.a);
      ctx[pass](q.c, 0, 0);
      ctx.restore();
    }
  }
  return true;
}

const FONT = 'Rajdhani, sans-serif';
/** The halo round a water's name. */
const SHALLOW = 'rgba(200, 226, 230, 0.55)';

/**
 * Every name in view: the places' first, then the streets' wherever there is room along them. `marks` are the icons that
 * will be drawn over the names (px): a district's name moves up or down off them, a street's along the street.
 */
export function paintNames(ctx: Ctx, view: MapView, places: readonly PlaceName[], runs: readonly NamedRun[], marks: ReadonlyArray<{ x: number; y: number; r: number }> = []): void {
  const { cx, cz, k, w, h, charted } = view;
  const legible = charted && ((x: number, y: number) => charted(cx + (x - w / 2) / k, cz + (y - h / 2) / k));
  const fits = ([l, t, r, b]: Box) => !legible || (legible(l, t) && legible(l, b) && legible(r, t) && legible(r, b));
  const X = (x: number) => w / 2 + (x - cx) * k;
  const Y = (z: number) => h / 2 + (z - cz) * k;
  const icons = marks.map(({ x, y, r }): Box => [x - r, y - r, x + r, y + r]);
  const taken: Box[] = [];
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const spacing = (px: number) => {
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
  };
  const drawPlace = (p: PlaceName) => {
    if (charted && !charted(p.x, p.z)) return;
    const x = X(p.x);
    let y = Y(p.z);
    const water = p.kind === 'water';
    // Two short lines keep region names between the main roads at overview scale.
    const cut = p.kind === 'region' ? p.text.lastIndexOf(' ') : -1;
    const lines = (cut > 0 ? [p.text.slice(0, cut), p.text.slice(cut + 1)] : [p.text]).map((t) => (water || p.kind === 'place' ? t : t.toUpperCase()));
    ctx.font = `${water ? 'italic 600' : p.kind === 'place' ? '600' : '700'} ${p.size}px ${FONT}`;
    const space = p.kind === 'region' ? 1.5 : p.kind === 'district' ? 3 : 0.4;
    spacing(space);
    const half = Math.max(...lines.map((t) => ctx.measureText(t).width)) / 2;
    const tall = p.size * (0.6 + (lines.length - 1) * 0.55);
    const boxAt = (at: number): Box => [x - half - 4, at - tall, x + half + 4, at + tall];
    if (p.kind !== 'water') {
      const free = [0, 1, -1, 1.5, -1.5, 2, -2, 2.6, -2.6, 3.2, -3.2].find(d => {
        const box = boxAt(y + d * p.size);
        return fits(box) && !icons.some(t => hits(t, box)) && !taken.some(t => hits(t, box));
      });
      // Keep the neighbourhood even on a crowded chart. Smaller labels can wait until the next zoom.
      if (free === undefined && p.kind === 'place') return;
      y += (free ?? 0) * p.size;
    }
    const box = boxAt(y);
    if (box[2] < 0 || box[0] > w || box[3] < 0 || box[1] > h) return;
    if (!fits(box)) return;
    taken.push(box);
    ctx.lineWidth = p.size * (water ? 0.18 : 0.26);
    ctx.strokeStyle = water ? SHALLOW : PAPER.halo;
    ctx.fillStyle = p.color ?? (water ? PAPER.water : PAPER.ink);
    // The spacing after the last letter is not part of the word: half of it back.
    for (const pass of ['strokeText', 'fillText'] as const) for (const [n, t] of lines.entries()) ctx[pass](t, x + space / 2, y + (n - (lines.length - 1) / 2) * p.size * 1.1);
  };
  for (const kind of ['region', 'district', 'turf', 'water', 'place'] as const) for (const p of places) if (p.kind === kind && k >= p.from && k < (p.until ?? Infinity)) drawPlace(p);
  spacing(0);
  taken.push(...icons);
  for (const avenue of [true, false]) {
    for (const r of runs) {
      if (r.avenue !== avenue || k < (r.from ?? (avenue ? 0 : 1.25))) continue;
      const size = r.water ? 15 : Math.min(15, Math.max(avenue ? 10 : 9.5, r.width * k * 0.72));
      ctx.font = `${r.water ? 'italic ' : ''}600 ${size}px ${FONT}`;
      const pts = r.pts.map((v, i) => (i % 2 ? Y(v) : X(v)));
      let total = 0;
      for (let q = 2; q < pts.length; q += 2) total += Math.hypot(pts[q]! - pts[q - 2]!, pts[q + 1]! - pts[q - 1]!);
      const text = r.name;
      const long = [...text].reduce((s, c) => s + ctx.measureText(c).width + 0.6, 0);
      if (total < long + 24) continue;
      ctx.lineWidth = size * (r.water ? 0.18 : 0.3);
      ctx.strokeStyle = r.water ? SHALLOW : avenue ? 'rgba(244, 214, 146, 0.95)' : 'rgba(248, 246, 240, 0.95)';
      ctx.fillStyle = r.water ? PAPER.water : avenue ? '#5b4519' : '#58524a';
      // One name to about every 520 px of street, each tried at a few places round the middle of its share.
      const n = Math.max(1, Math.round(total / 520));
      for (let q = 0; q < n; q++) {
        const share = total / n;
        for (const f of [0.5, 0.38, 0.62, 0.26, 0.74, 0.14, 0.86]) {
          const s = q * share + share * f - long / 2;
          if (s < 8 || s + long > total - 8) continue;
          const mid = pointOn(pts, s + long / 2);
          if (mid.x < -60 || mid.x > w + 60 || mid.y < -60 || mid.y > h + 60) break;
          if (legible && !legible(mid.x, mid.y)) continue;
          if (letterAlong(ctx, text, pts, s, 0.6, true, taken, size, legible)) break;
        }
      }
    }
  }
  ctx.restore();
}

function pointOn(p: readonly number[], d: number): { x: number; y: number } {
  for (let k = 2; k < p.length; k += 2) {
    const l = Math.hypot(p[k]! - p[k - 2]!, p[k + 1]! - p[k - 1]!);
    if (d <= l) return { x: p[k - 2]! + ((p[k]! - p[k - 2]!) * d) / (l || 1), y: p[k - 1]! + ((p[k + 1]! - p[k - 1]!) * d) / (l || 1) };
    d -= l;
  }
  return { x: p[p.length - 2]!, y: p[p.length - 1]! };
}
