// Cedar Harbour, a paved waterfront west of the valley. It shares the outer lane graph and
// has city blocks with footpaths on both sides of each road.
import { CURB_H, WATER_Y } from '../constants';
import { IDENTITY } from '../frame';
import { addProp, mkRect, rectContains, rectCZ, type CityLayout, type Rect } from '../layout';
import { GLASS_INLET, INLET_ROADS, KILN_POINT, layInlet, onInlet } from './inlet';
import { NARROWS, SPAN } from './narrows';
import { isRavenHead, plantRavenHead, RAVEN } from './raven';
import { isKestrel, KESTREL, KESTREL_BOX } from './kestrel';
import { layKestrelBridge } from './kestrelBridge';
import { plantKestrel } from './kestrelForest';
import type { CountryRoad } from './index';

export const HARBOUR = 'Cedar Harbour';
export { NARROWS, SPAN };
export const QUAY = mkRect(-2890, -26, -2500, 256);
// The east-coast Marina's railing run starts at the first of its own finger piers.
export const CEDAR_PIER = 'Cedar Pier';
export const CEDAR_PIER_HEAD = mkRect(-3008, 109, -2992, 136);
/** A dry spot to board from and to route to, opposite the speedboat on the west face. */
export const CEDAR_LANDING = { x: CEDAR_PIER_HEAD.minX + 1, z: rectCZ(CEDAR_PIER_HEAD) };
export const COLUMNS = [-2840, -2740, -2640, -2540];
export const ROWS = [16, 116, 216];

export function harbourZone(layout: CityLayout, x: number, z: number): string | null {
  if (x > SPAN.maxX || layout.plan.name !== 'lakefront') return null;
  if (isKestrel(x, z)) return KESTREL;
  if (isRavenHead(x, z)) return RAVEN;
  if (onInlet(x, z)) return z > 340 ? KILN_POINT : HARBOUR;
  if (x >= -2890 && x < -2590 && z > QUAY.maxZ && z < 357) return GLASS_INLET;
  return rectContains(QUAY, x, z) ? HARBOUR : rectContains(SPAN, x, z) ? NARROWS : null;
}

/** The channel, the floatplane berth and the sailing circuit belong to the western waterfront.
 * Only used over open water. Dry land still decides where an autosave should resume. */
export function harbourWater(x: number, z: number): string | null {
  if (rectContains(KESTREL_BOX, x, z, 18)) return KESTREL;
  if (x > -2330 || x < -3200 || z < -590 || z > 760) return null;
  if (z < -120) return RAVEN;
  if (x < QUAY.minX && Math.abs(z - CEDAR_LANDING.z) < 72 && x > CEDAR_PIER_HEAD.minX - 65) return CEDAR_PIER;
  if (z > 380) return KILN_POINT;
  if (z > QUAY.maxZ && x < -2590) return GLASS_INLET;
  return HARBOUR;
}

export interface HarbourBuilding extends Rect {
  h: number;
  kind: 'glass' | 'brick' | 'market';
  name: string;
}

export const harbourBuildings: HarbourBuilding[] = [];
export const harbourBlocks: Rect[] = [];
const shops = [
  'SALT & PINE',
  'WEST COAST BIKES',
  'PAPER MOON',
  'NORI',
  'COVE RECORDS',
  'WEST END HOTEL',
  'DRIFT COFFEE',
  'GLASSHOUSE',
  'PACIFIC PRINT',
  'GRANITE BANK',
  'NORTH SHORE',
];
const skyline = [52, 73, 114, 86, 74, 61, 62, 93, 128, 78, 56, 87];
for (const z of ROWS.slice(0, -1))
  for (const x of COLUMNS.slice(0, -1)) {
    const n = harbourBlocks.length;
    harbourBlocks.push(mkRect(x + 5, z + 5, x + 95, z + 95));
    const lot = (u: number, v: number, w: number, d: number, h: number, kind: HarbourBuilding['kind'], name = '') => {
      harbourBuildings.push({ ...mkRect(x + u, z + v, x + u + w, z + v + d), h, kind, name });
    };
    const flip = n % 2 === 1;
    lot(12, flip ? 58 : 12, 29, 30, skyline[2 * n]!, 'glass');
    lot(57, flip ? 12 : 56, 31, 32, skyline[2 * n + 1]!, 'glass');
    if (!n) lot(12, 50, 36, 38, 13, 'market', 'CEDAR PUBLIC MARKET');
    else lot(12, flip ? 12 : 59, 34, 29, 10 + 3 * (n % 4), 'brick', shops[n * 2 - 1]);
    lot(55, flip ? 62 : 12, 33, 26, 13 + 3 * (n % 3), 'brick', shops[n * 2]);
  }

// Lower glass apartments near the working waterfront preserve the view of the
// higher towers from the channel. The former factory yards are still open.
for (const [x, z, w, d, h, name] of [
  [-2586, 363, 34, 31, 45, 'THE SHIPYARD'],
  [-2585, 418, 33, 29, 59, 'KEEL HOUSE'],
  [-2531, 418, 32, 32, 43, 'OLYMPIC'],
  [-2648, 466, 28, 31, 46, 'THE ANCHOR'],
  [-2595, 464, 33, 33, 74, 'FOUNDRY'],
  [-2528, 468, 29, 29, 52, 'STILLWATER'],
] as const) harbourBuildings.push({ ...mkRect(x, z, x + w, z + d), h, name, kind: 'glass' });

// The six island blocks, outside sidewalks and the break between them at the bridge mouth.
export const pavements = [
  ...harbourBlocks,
  mkRect(QUAY.minX, QUAY.minZ, -2845, QUAY.maxZ),
  mkRect(-2845, QUAY.minZ, QUAY.maxX, 11),
  mkRect(-2845, 221, -2545, QUAY.maxZ),
  mkRect(-2535, 221, QUAY.maxX, QUAY.maxZ),
  mkRect(-2535, 11, QUAY.maxX, 111),
  mkRect(-2535, 121, QUAY.maxX, 221),
];

export function harbourRoads(roads: readonly CountryRoad[]): CountryRoad[] {
  const out = roads.slice();
  const index = roads.findIndex((r) => r.name === 'Valley Loop');
  const loop = roads[index]!;
  const pts = loop.pts.slice(),
    radii = loop.radii.slice();
  // Insert the T on the long straight after the west cove, keeping its two curves intact.
  const z = ROWS[1]!;
  const j = pts.findIndex((x, i) => i % 2 === 0 && x < -2100 && pts[i + 1]! > z && pts[i + 3]! < z);
  const x = pts[j]! + ((pts[j + 2]! - pts[j]!) * (z - pts[j + 1]!)) / (pts[j + 3]! - pts[j + 1]!);
  pts.splice(j + 2, 0, x, z);
  radii.splice(j / 2, 0, Infinity);
  out[index] = { ...loop, pts, radii };
  const street = (name: string, pts: number[]) =>
    out.push({ name, pts, radii: new Array(pts.length / 2 - 1).fill(Infinity), lanes: 1, kind: 'country', width: 10, priority: 1 });
  ROWS.forEach((a, i) => street(['Inlet St', 'Pacific Way', 'Granite St'][i]!, [...COLUMNS.flatMap((b) => [b, a]), ...(a === z ? [x, z] : [])]));
  COLUMNS.forEach((a, i) =>
    street(
      ['Seawall Dr', 'Cedar St', 'Orca St', 'Fir St'][i]!,
      ROWS.flatMap((b) => [a, b]),
    ),
  );
  out.push(...INLET_ROADS);
  return out;
}

export function layHarbour(layout: CityLayout, region: string): void {
  layout.headlands.push({ name: region, y: 0, rects: [QUAY] });
  const deck = (a: number, b: number, y: number) =>
    layout.decks.push({ name: NARROWS, y, rect: mkRect(SPAN.minX, a, SPAN.maxX, b), frame: IDENTITY, bridge: true });
  deck(111, 121, 0);
  deck(SPAN.minZ, 111, CURB_H);
  deck(121, SPAN.maxZ, CURB_H);
  // The timber fishing pier with fingers off its north face, just beyond the market.
  const pier = (rect: Rect) => layout.decks.push({ name: CEDAR_PIER, rect, frame: IDENTITY, y: 0.38, bridge: false });
  pier(mkRect(CEDAR_PIER_HEAD.maxX, 116, QUAY.minX, 126));
  pier(CEDAR_PIER_HEAD);
  for (let i = 0; i < 5; i++) {
    const x = -2904 - 18 * i;
    pier(mkRect(x - 1.5, 90, x + 1.5, 116));
    const boat = addProp(layout, 'boat', x - 5, 101 + (i % 3), 0, 1, WATER_Y);
    boat.color = [0xe5dcca, 0x136274, 0xb64329, 0xdddddf, 0x264377][i]!;
    addProp(layout, 'lamp', x, 125, Math.PI, 1, 0.38);
  }
  // Leave a straight walk from the pier head onto the flight gangway.
  addProp(layout, 'bench', -2996.5, 112, 0, 1, 0.38);
  addProp(layout, 'bench', -3000, 133, Math.PI, 1, 0.38);
  // Walk the kerbs round each block. The sidewalk graph marks the shorter links as crossings.
  const walk = (ax: number, az: number, bx: number, bz: number) => layout.country.walks.push({ ax, az, bx, bz, spawn: true });
  const xs = COLUMNS.flatMap((x) => [x - 7.5, x + 7.5]),
    zs = ROWS.flatMap((z) => [z - 7.5, z + 7.5]);
  for (const x of xs) for (let i = 1; i < zs.length; i++) walk(x, zs[i - 1]!, x, zs[i]!);
  for (const z of zs) for (let i = 1; i < xs.length; i++) walk(xs[i - 1]!, z, xs[i]!, z);
  for (const x of COLUMNS)
    for (const z of ROWS.slice(0, -1)) {
      for (const s of [-1, 1]) {
        addProp(layout, 'lamp', x + s * 5.9, z + 50, (-s * Math.PI) / 2, 1);
        for (const off of [22, 78]) addProp(layout, 'tree', x + s * 6, z + off, off, 0.78);
      }
    }
  for (const z of ROWS)
    for (const x of COLUMNS.slice(0, -1)) {
      for (const s of [-1, 1]) {
        for (const off of [23, 77]) addProp(layout, 'lamp', x + off, z + s * 5.9, s < 0 ? 0 : Math.PI, 1);
        addProp(layout, 'tree', x + 50, z + s * 6, 0, 0.85);
      }
    }
  // Keep the openings to the boardwalk and pier clear.
  for (let z = -12; z < 250; z += 19) {
    addProp(layout, 'pine', -2860, z === 121 ? 129 : z, 0, 1.05 + 0.15 * Math.sin(z));
    if (Math.abs(z - 121) > 7) addProp(layout, 'bench', -2878, z, -Math.PI / 2, 1);
    addProp(layout, 'lamp', -2887, z + 5, Math.PI / 2, 1);
  }
  for (let x = -2870; x < -2510; x += 17) {
    for (const z of [-9, 237]) if (Math.abs(x + 2740) > 9 && (z < 0 || Math.abs(x + 2540) > 10)) addProp(layout, 'pine', x, z + 3 * Math.sin(x), x, 0.95 + 0.22 * Math.sin(x));
  }
  plantRavenHead(layout);
  layInlet(layout);
  layKestrelBridge(layout);
  plantKestrel(layout);
}

// The white truck sign by the market, and the loading bay on Pacific Way.
export const PRODUCE_STANDS = [-2824, -2819, -2801, -2796];
export const MARKET = { x: -2810, z: 108 };
export const MARKET_BAY = { x: MARKET.x, z: 114, radius: 9 };
