// Cedar Harbour, a paved waterfront west of the valley. It shares the outer lane graph and
// has city blocks with footpaths on both sides of each road.
import { layPender } from './pender';
import { laySunset } from './sunset';
import { layStraitPark } from './straitPark';
import { layPilotRock, onPilotRock, PILOT_ROCK } from './pilotRock';
import { layBeachWalks } from './alderBeach';
import { PACIFIC_OFFSET } from './coastalSurvey';
import { CURB_H, WATER_Y } from '../constants';
import { DOWNTOWN_JUNCTIONS, DOWNTOWN_PACIFIC, DOWNTOWN_ROADS, DOWNTOWN_SECTIONS, DOWNTOWN_WALKS, QUAY, CEDAR_PIER_HEAD, HARBOUR_FRONT, PIER_WAY, onDowntown } from './downtown';
import { lineLength, offsetLine, pointAt } from '../outline';
import { frameAt, IDENTITY, type Frame } from '../frame';
import { addProp, mkRect, rectContains, rectCZ, type CityLayout, type Rect } from '../layout';
import { GLASS_INLET, INLET_ROADS, KILN_POINT, layInlet, onInlet } from './inlet';
import { INLET_TOWERS, INLET_BRICKS } from './inletLots';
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
export { NARROWS, SPAN, QUAY, CEDAR_PIER_HEAD };
// The east-coast Marina's railing run starts at the first of its own finger piers.
export const CEDAR_PIER = 'Cedar Pier';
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
  return onDowntown(x, z) ? HARBOUR : rectContains(SPAN, x, z) ? NARROWS : null;
}

/** The channel, the floatplane berth and the sailing circuit belong to the western waterfront.
 * Only used over open water. Dry land still decides where an autosave should resume. */
export function harbourWater(x: number, z: number): string | null {
  if (z >= WEST_BOX.minZ && rectContains(WEST_BOX, x, z, 65)) return SOUTHBANK;
  if (rectContains(KESTREL_BOX, x, z, 18)) return KESTREL;
  if (x < HARBOUR_FRONT && Math.abs(z - CEDAR_LANDING.z) < 72 && x > CEDAR_PIER_HEAD.minX - 65) return CEDAR_PIER;
  if (x < -3850 && z > -590) return z > 555 ? SOUTHBANK : HARBOUR;
  if (x > -3098 || z < -590 || z > 760) return null;
  if (z < -120) return RAVEN;
  if (z > 380) return KILN_POINT;
  if (z > QUAY.maxZ && x < -3358) return GLASS_INLET;
  return HARBOUR;
}

export interface HarbourBuilding extends Rect {
  h: number;
  kind: 'glass' | 'brick' | 'market';
  trade?: InletTrade;
  frame?: Frame;
  name: string;
}

// Finer parcels on the old wharves, two high-rise clusters either side of the
// lookout and lower apartments following the bay. Clockwise angles follow the
// street frontage. The tower order identifies the architectural treatments.
export const harbourBuildings: HarbourBuilding[] = [];
function lot(x: number, z: number, w: number, d: number, h: number, kind: HarbourBuilding['kind'], name = '', angle = 0) {
  const cx = x + w / 2, cz = z + d / 2;
  const frame = angle ? frameAt(cx, cz, cx, cz, -angle * Math.PI / 180) : undefined;
  const b = { ...mkRect(x, z, x + w, z + d), h, kind, name, frame };
  harbourBuildings.push(b);
  return b;
}

// Lantern Lane and the public market. The Meridian's lift comes up through Orca House.
lot(-3596, 28, 29, 30, 52, 'glass');
lot(-3551, 72, 31, 32, 73, 'glass');
lot(-3596, 66, 36, 38, 13, 'market', 'CEDAR PUBLIC MARKET');
lot(-3553, 28, 33, 26, 13, 'brick', 'SALT & PINE');
lot(-3496, 74, 29, 30, 114, 'glass');
lot(-3459, 28, 28, 33, 86, 'glass');
lot(-3496, 28, 31, 19, 13, 'brick', 'WEST COAST BIKES');
lot(-3496, 48, 31, 15, 10, 'brick', 'PAPER MOON');
lot(-3458, 76, 20, 28, 16, 'brick', 'NORI');

// The old tram sheds and the bend into Fir Street.
lot(-3397, 36, 27, 28, 74, 'glass', '', 14);
lot(-3354, 73, 29, 31, 61, 'glass');
lot(-3404, 83, 21, 21, 14, 'brick', 'COVE RECORDS');
lot(-3382, 83, 20, 21, 10, 'brick', 'WEST END RADIO');
lot(-3358, 47, 29, 19, 16, 'brick', 'RINK SUPPLY');
lot(-3396, -15, 32, 19, 11, 'brick', 'CEDAR CARTAGE');
lot(-3338, -10, 29, 30, 22, 'brick', 'GRANITE BANK');

// Warehouse conversions down toward the two road bridges.
lot(-3596, 174, 29, 30, 62, 'glass');
lot(-3551, 128, 31, 32, 93, 'glass');
lot(-3596, 128, 19, 36, 19, 'brick', 'DRIFT COFFEE');
lot(-3576, 128, 18, 31, 10, 'brick', 'BRASS MONKEY');
lot(-3552, 178, 33, 26, 13, 'brick', 'GLASSHOUSE');
lot(-3496, 128, 29, 30, 128, 'glass');
lot(-3456, 172, 29, 32, 78, 'glass');
lot(-3496, 175, 25, 29, 12, 'brick', 'PACIFIC PRINT');
lot(-3460, 128, 22, 23, 18, 'brick', 'THE PUBLISHER');

// The West End. Some open space at each corner of the crescent lets the
// wind through to the point. Shopfronts follow Inlet and the tramway bend.
// Preserve the view of the sails over this roof from Meridian's west gallery.
lot(-3786, -21, 25, 29, 38, 'glass', 'DRIFTWOOD');
lot(-3671, 55, 28, 29, 87, 'glass', 'SALAL COURT', 22);
lot(-3757, -9, 23, 26, 49, 'glass', 'BAYVIEW', 13);
lot(-3748, 29, 22, 27, 66, 'glass', 'TERRACES');
export const WEST_HOTEL = lot(-3786, 17, 26, 28, 15, 'brick', 'WEST END HOTEL');
lot(-3698, 6, 22, 29, 42, 'glass', 'CYPRESS', 20);
lot(-3666, 21, 23, 26, 72, 'glass', 'AURORA', 25);
lot(-3636, 31, 16, 24, 20, 'brick', 'CARILLON');
lot(-3636, 66, 16, 37, 15, 'brick', 'SEAWALL BOOKS');
lot(-3693, 49, 15, 25, 10, 'brick', 'NIGHT BUS', 11);
lot(-3785, -85, 22, 30, 32, 'glass', 'SUNSET HOUSE');
lot(-3755, -79, 22, 34, 44, 'glass', 'BLUE HERON', 6);

harbourBuildings.push(...INLET_TOWERS, ...INLET_BRICKS, ...INLET_SHOPS);

/** Roads of the western city whose kerbs take no cars: the two bridges over the inlet. */
const OPEN_ROADS = ['Gull Bridge', 'Orca Bridge'];

/** Whether cars park along a road of Cedar Harbour, Kiln Point or Southbank between `a` and `b`: Pacific Way goes on out of town as a country road. */
export function parksAtKerb(road: CountryRoad, a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  if (road.name === DOWNTOWN_PACIFIC.name) return Math.max(a.x, b.x) <= DOWNTOWN_PACIFIC.pts.at(-2)!;
  return (DOWNTOWN_ROADS.includes(road) || INLET_ROADS.includes(road) || WEST_ROADS.includes(road)) && !OPEN_ROADS.includes(road.name);
}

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
  for (const road of DOWNTOWN_ROADS) {
    if (road !== DOWNTOWN_PACIFIC) out.push(road);
    else out.push({
      ...road, pts: [...road.pts, ...CROWN_BENDS.pts.slice(2, -2), x, z],
      radii: [...road.radii, ...CROWN_BENDS.radii],
    });
  }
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
  pier(PIER_WAY);
  pier(CEDAR_PIER_HEAD);
  for (let i = 0; i < 5; i++) {
    const x = HARBOUR_FRONT - 14 - 18 * i;
    pier(mkRect(x - 1.5, 30, x + 1.5, 56));
    const boat = addProp(layout, 'boat', x - 5, 41 + (i % 3), 0, 1, WATER_Y);
    boat.color = [0xe5dcca, 0x136274, 0xb64329, 0xdddddf, 0x264377][i]!;
    addProp(layout, 'lamp', x, 65, Math.PI, 1, 0.38);
  }
  // Leave a straight walk from the pier head onto the flight gangway.
  addProp(layout, 'bench', -3944.5, 52, 0, 1, 0.38);
  addProp(layout, 'bench', -3948, 73, Math.PI, 1, 0.38);
  // Walk the kerbs round each block. The sidewalk graph marks the shorter links as crossings.
  const walk = (ax: number, az: number, bx: number, bz: number) => layout.country.walks.push({ ax, az, bx, bz, spawn: true });
  for (const path of DOWNTOWN_WALKS) {
    for (let i = 2; i < path.length; i += 2) walk(path[i - 2]!, path[i - 1]!, path[i]!, path[i + 1]!);
  }
  for (const [x, z] of DOWNTOWN_JUNCTIONS) for (const d of [-7.5, 7.5]) {
    walk(x - 7.5, z + d, x + 7.5, z + d);
    walk(x + d, z - 7.5, x + d, z + 7.5);
  }
  // Plant between crossings. Use the outer kerb for the trees so the pavement stays open.
  for (const span of DOWNTOWN_SECTIONS) {
    if (lineLength(span) < 50) continue;
    for (const side of [-1, 1]) {
      const path = offsetLine(span, side * 5.95);
      const length = lineLength(path);
      const cross = span[0] === -3508 && span[1] === 16 && span[2] === -3408 && side < 0;
      const along = span[0] === span[2];
      const count = Math.max(1, Math.round((length - 40) / 29));
      for (let i = 0; i <= count; i++) {
        const d = cross && !i ? 32.4 : 22 + (length - 44) * i / count;
        const { x, z, dx, dz } = pointAt(path, d);
        if ((i + Number(along)) % 2 === 0) addProp(layout, 'lamp', x, z, Math.atan2(side * dz, -side * dx), 1);
        else addProp(layout, 'tree', x, z, d, 0.79);
      }
    }
  }
  for (let z = 142; z < 221; z += 19) {
    addProp(layout, 'pine', -3628, z, 0, 1.05 + 0.15 * Math.sin(z));
    addProp(layout, 'bench', -3646, z, -Math.PI / 2, 1);
    addProp(layout, 'lamp', z === 161 ? -3657 : -3655, z + 5, Math.PI / 2, 1);
  }
  for (let x = -3638; x < -3278; x += 17) {
    const u = x + PACIFIC_OFFSET;
    for (const z of [-9, 237]) {
      if (Math.abs(x + 3508) <= 9 || (z > 0 && [-3608, -3408, -3308].some(a => Math.abs(x - a) < 11))) continue;
      if (z < 0 && (x <= -3612 || x >= -3422)) continue;
      const bank = z < 0 && x >= -3601 && x <= -3300 ? -19.4 + 0.35 * Math.sin(u) : z + 3 * Math.sin(u);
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
  layStraitPark(layout);
  laySunset(layout);
  layPender(layout);
}

// The white truck sign by the market, and the loading bay on Pacific Way.
export const PRODUCE_STANDS = [-3592, -3587, -3569, -3564];
export const MARKET = { x: -3578, z: 108 };
export const MARKET_BAY = { x: MARKET.x, z: 114, radius: 9 };
