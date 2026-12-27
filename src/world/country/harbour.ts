// Cedar Harbour, a paved waterfront west of the valley. It shares the outer lane graph and
// has city blocks with footpaths on both sides of each road.
import { layPilotRock, onPilotRock, PILOT_ROCK } from './pilotRock';
import { layBeachWalks } from './alderBeach';
import { PACIFIC_OFFSET } from './coastalSurvey';
import { CURB_H, WATER_Y } from '../constants';
import { IDENTITY } from '../frame';
import { addProp, mkRect, rectContains, rectCZ, type CityLayout, type Rect } from '../layout';
import { GLASS_INLET, INLET_ROADS, KILN_POINT, layInlet, onInlet } from './inlet';
import { NARROWS, SPAN } from './narrows';
import { plantCavern } from './cavern';
import { CROWN } from './crown';
import { plantCrown } from './crownForest';
import { FALLS_BRIDGE, FALLS_FRAME, FALLS_HALF, FALLS_SPAN, bridgeLevel } from './fallsWalk';
import { CROWN_BENDS, OPAL_LOOKOUT } from './crownRoute';
import { isRavenHead, plantRavenHead, RAVEN } from './raven';
import { isKestrel, KESTREL, KESTREL_BOX } from './kestrel';
import { layKestrelBridge } from './kestrelBridge';
import { layWestCity, onWestCity, SOUTHBANK, WEST_BOX, WEST_ROADS } from './westCity';
import { layWindward } from './windward';
import { INLET_SHOPS, type InletTrade } from './inletRow';
import { plantKestrel } from './kestrelForest';
import type { CountryRoad } from './index';

export const HARBOUR = 'Cedar Harbour';
export { NARROWS, SPAN };
export const QUAY = mkRect(-3658, -26, -3268, 256);
// The east-coast Marina's railing run starts at the first of its own finger piers.
export const CEDAR_PIER = 'Cedar Pier';
export const CEDAR_PIER_HEAD = mkRect(-3776, 109, -3760, 136);
/** A dry spot to board from and to route to, opposite the speedboat on the west face. */
export const CEDAR_LANDING = { x: CEDAR_PIER_HEAD.minX + 1, z: rectCZ(CEDAR_PIER_HEAD) };
export const COLUMNS = [-3608, -3508, -3408, -3308];
export const ROWS = [16, 116, 216];

export function harbourZone(layout: CityLayout, x: number, z: number): string | null {
  if (x > WEST_BOX.maxX || layout.plan.name !== 'lakefront') return null;
  if (onPilotRock(x, z)) return PILOT_ROCK;
  if (isKestrel(x, z)) return KESTREL;
  if (isRavenHead(x, z)) return RAVEN;
  if (onWestCity(x, z)) return SOUTHBANK;
  if (onInlet(x, z)) return z > 340 ? KILN_POINT : HARBOUR;
  if (x >= -3658 && x < -3358 && z > QUAY.maxZ && z < 357) return GLASS_INLET;
  return rectContains(QUAY, x, z) ? HARBOUR : rectContains(SPAN, x, z) ? NARROWS : null;
}

/** The channel, the floatplane berth and the sailing circuit belong to the western waterfront.
 * Only used over open water. Dry land still decides where an autosave should resume. */
export function harbourWater(x: number, z: number): string | null {
  if (z >= WEST_BOX.minZ && rectContains(WEST_BOX, x, z, 65)) return SOUTHBANK;
  if (rectContains(KESTREL_BOX, x, z, 18)) return KESTREL;
  if (x < -3850 && z > -590) return z > 555 ? SOUTHBANK : HARBOUR;
  if (x > -3098 || z < -590 || z > 760) return null;
  if (z < -120) return RAVEN;
  if (x < QUAY.minX && Math.abs(z - CEDAR_LANDING.z) < 72 && x > CEDAR_PIER_HEAD.minX - 65) return CEDAR_PIER;
  if (z > 380) return KILN_POINT;
  if (z > QUAY.maxZ && x < -3358) return GLASS_INLET;
  return HARBOUR;
}

export interface HarbourBuilding extends Rect {
  h: number;
  kind: 'glass' | 'brick' | 'market';
  trade?: InletTrade;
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
  [-3354, 363, 34, 31, 45, 'THE SHIPYARD'],
  [-3353, 418, 33, 29, 59, 'KEEL HOUSE'],
  [-3299, 418, 32, 32, 43, 'OLYMPIC'],
  [-3416, 466, 28, 31, 46, 'THE ANCHOR'],
  [-3363, 464, 33, 33, 74, 'FOUNDRY'],
  [-3296, 468, 29, 29, 52, 'STILLWATER'],
] as const) harbourBuildings.push({ ...mkRect(x, z, x + w, z + d), h, name, kind: 'glass' });

harbourBuildings.push(...INLET_SHOPS);

// The six island blocks, outside sidewalks and the break between them at the bridge mouth.
export const pavements = [
  ...harbourBlocks,
  mkRect(QUAY.minX, QUAY.minZ, -3613, QUAY.maxZ),
  mkRect(-3613, QUAY.minZ, QUAY.maxX, 11),
  mkRect(-3613, 221, -3313, QUAY.maxZ),
  mkRect(-3303, 221, QUAY.maxX, QUAY.maxZ),
  mkRect(-3303, 11, QUAY.maxX, 111),
  mkRect(-3303, 121, QUAY.maxX, 221),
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
  ROWS.forEach((a, i) => {
    const row = COLUMNS.flatMap((b) => [b, a]);
    if (a !== z) {
      street(i === 0 ? 'Inlet St' : 'Granite St', row);
      return;
    }
    // The first and last tangents run on to the intersections on either side of the pass.
    const radii = new Array<number>(COLUMNS.length - 1).fill(Infinity);
    out.push({
      name: 'Pacific Way', kind: 'country', width: 10, lanes: 1, priority: 1,
      pts: [...row, ...CROWN_BENDS.pts.slice(2, -2), x, z], radii: [...radii, ...CROWN_BENDS.radii],
    });
  });
  COLUMNS.forEach((a, i) =>
    street(
      ['Seawall Dr', 'Cedar St', 'Orca St', 'Fir St'][i]!,
      ROWS.flatMap((b) => [a, b]),
    ),
  );
  out.push(...INLET_ROADS, ...WEST_ROADS);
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
    const x = -3672 - 18 * i;
    pier(mkRect(x - 1.5, 90, x + 1.5, 116));
    const boat = addProp(layout, 'boat', x - 5, 101 + (i % 3), 0, 1, WATER_Y);
    boat.color = [0xe5dcca, 0x136274, 0xb64329, 0xdddddf, 0x264377][i]!;
    addProp(layout, 'lamp', x, 125, Math.PI, 1, 0.38);
  }
  // Leave a straight walk from the pier head onto the flight gangway.
  addProp(layout, 'bench', -3764.5, 112, 0, 1, 0.38);
  addProp(layout, 'bench', -3768, 133, Math.PI, 1, 0.38);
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
        // Keep the centre of the theatre marquee clear from Cedar Street.
        const mariner = z === 16 && x === -3508 && s < 0;
        for (const off of [mariner ? 32.4 : 23, 77]) addProp(layout, 'lamp', x + off, z + s * 5.9, s < 0 ? 0 : Math.PI, 1);
        addProp(layout, 'tree', x + 50, z + s * 6, 0, 0.85);
      }
    }
  // Keep the openings to the boardwalk and pier clear.
  for (let z = -12; z < 250; z += 19) {
    addProp(layout, 'pine', -3628, z === 121 ? 129 : z, 0, 1.05 + 0.15 * Math.sin(z));
    if (Math.abs(z - 121) > 7) addProp(layout, 'bench', -3646, z, -Math.PI / 2, 1);
    addProp(layout, 'lamp', -3655, z + 5, Math.PI / 2, 1);
  }
  for (let x = -3638; x < -3278; x += 17) {
    const u = x + PACIFIC_OFFSET;
    // Keep the south pines and the street openings. On Inlet, the grass
    // now follows the backs of the old shops, beyond the service walk.
    for (const z of [-9, 237]) if (Math.abs(x + 3508) > 9 && (z < 0 || Math.abs(x + 3308) > 10)) {
      const bank = z < 0 && x >= -3601 && x <= -3412 ? -20 + 0.45 * Math.sin(u) : z + 3 * Math.sin(u);
      addProp(layout, 'pine', x, bank, u, 0.95 + 0.22 * Math.sin(u));
    }
  }
  plantRavenHead(layout);
  layInlet(layout);
  layKestrelBridge(layout);
  plantKestrel(layout);
  const { frame, rect, y } = OPAL_LOOKOUT;
  layout.decks.push({ frame, rect, y, name: CROWN, bridge: false, dirt: true });
  layout.decks.push({
    frame: FALLS_FRAME, rect: mkRect(0, -FALLS_HALF, FALLS_SPAN, FALLS_HALF),
    name: FALLS_BRIDGE, y: bridgeLevel(0), bridge: true, dirt: true,
  });
  plantCrown(layout);
  plantCavern(layout);
  layWestCity(layout);
  layBeachWalks(layout);
  layPilotRock(layout);
  layWindward(layout, HARBOUR);
}

// The white truck sign by the market, and the loading bay on Pacific Way.
export const PRODUCE_STANDS = [-3592, -3587, -3569, -3564];
export const MARKET = { x: -3578, z: 108 };
export const MARKET_BAY = { x: MARKET.x, z: 114, radius: 9 };
