// Southbank on the harbour chart. Inset roofs and print shadows on paper, simple silhouettes
// for the rotating radar. The streets and crowns are printed by the common road and tree layers.
import { ALDER_LOGS, ALDER_STANDS, ALDER_TIDE, BEACH_MATS, BEACH_NAME, BEACH_SECTIONS, beachSection } from '../world/country/alderBeach';
import { RIVET_GANTRIES, RIVET_POST_X, RIVET_RUNS, RIVET_X } from '../world/country/rivetYard';
import { INLET_ROADS } from '../world/country/inlet';
import { ALDER_POOL, POOL_LANE, POOL_LANES } from '../world/country/westCoast';
import { ALDER_BATHS, BATH_HOUSE, BREAKER_POINT, CRANE, EAST_WHARF, FREIGHT, LOADING_YARDS, WHARF_HALLS } from '../world/country/southPlaces';
import { WEST_ALLEYS, WEST_BUILDINGS, type WestBuilding, type WestStyle } from '../world/country/westBlocks';
import { SOUTHBANK, WEST_BANK, WEST_KERBS, YARD_STREETS, WEST_EDGE, WEST_PARKING, WEST_PASSAGES, WEST_RIM, WEST_ROADS, RIVET_AVE } from '../world/country/westCity';
import { MARKET, MARKET_PARK, MARKET_ROOFS, MARKET_WALKS, PARK_PATHS } from '../world/country/westPlaza';
import { BASIN_WALK, MILL_WALK, FORGE_WALK, COAST_GARDENS, SEAWALL_ACCESS, SEAWALL_CYCLE, SEAWALL_WALK, SOUTH_LOOKOUTS } from '../world/country/westSeawall';
import { IDENTITY, type Frame } from '../world/frame';
import { insetRect, rectCX, rectCZ, type Rect } from '../world/layout';
import type { Ctx, NamedRun, PlaceName } from './cityMap';
import { strokeCyclePath } from './westCycleMap';
import { roof } from './westernRoofs';

// Letter each route continuously across the three surveys. At medium zoom the yard streets
// and the crosstown route stand out. The smaller streets wait until neighbourhood scale.
const routes: NamedRun[] = YARD_STREETS.map(({ road }) => {
  const north = INLET_ROADS.find(r => r.name === road.name)!;
  return { name: road.name, width: road.width, avenue: true, from: 0.49,
    pts: [...north.pts, ...road.pts.slice(2)] };
});
routes.push({ name: RIVET_AVE.name, width: RIVET_AVE.width, avenue: false, from: 1.04, pts: RIVET_AVE.pts });
for (const road of WEST_ROADS) {
  if (road.name !== 'Cordage Ave' && road.name !== 'Main St' && road.name !== 'Kingsway') continue;
  routes.push({ name: road.name, width: road.width, avenue: true, from: road.name === 'Main St' ? 0.78 : 0.57, pts: road.pts });
}
export const southbankAvenues = new Map(routes.map(r => [r.name, r]));
export const seawallRun: NamedRun = { name: 'Southbank Seawall', width: 5.9, avenue: false, from: 0.94, pts: Array.from(SEAWALL_WALK) };

export function southbankNames(): PlaceName[] {
  return [
    { text: SOUTHBANK, x: -3390, z: 897, size: 15, kind: 'district', from: 0.38 },
    { text: 'Rivet Yard', x: RIVET_X, z: 670, size: 13, kind: 'place', from: 0.78 },
    { text: BEACH_NAME, x: -3740, z: 923, size: 12, kind: 'place', from: 0.92 },
    { text: ALDER_BATHS, x: rectCX(ALDER_POOL), z: rectCZ(ALDER_POOL), size: 12, kind: 'place', from: 1.08 },
    { text: BREAKER_POINT, x: -2900, z: 785, size: 13, kind: 'place', from: 0.72 },
    { text: EAST_WHARF.name, x: EAST_WHARF.x, z: EAST_WHARF.z, size: 12, kind: 'place', from: 1.02 },
    { text: 'Southbank Market', x: MARKET.clock.x, z: MARKET.clock.z, size: 13, kind: 'place', from: 0.93 },
  ];
}

function trace(c: Ctx, p: ArrayLike<number>, closed = true): void {
  c.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
  if (closed) c.closePath();
}

function orient(c: Ctx, f: Frame): void {
  c.save();
  c.transform(f.cos, -f.sin, f.sin, f.cos, f.x, f.z);
}

function fill(c: Ctx, r: Rect, col: string): void {
  c.fillStyle = col;
  c.fillRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
}

const roofs: Record<WestStyle, string> = {
  masonry: '#ad8e76', cedar: '#bd9c74', apartment: '#b8a38a', loft: '#a89787', office: '#938678', condo: '#a6927d',
};

function building(c: Ctx, r: WestBuilding, k: number, radar: boolean): void {
  if (radar) {
    fill(c, r, '#405365');
    if (r.tiers.length) fill(c, r.tiers[0]!, '#536779');
    return;
  }
  roof(c, r, k, r.h, roofs[r.style], r.style === 'cedar');
  // A stepped setback and a little skylight on the taller roofs. The projection is
  // relative to the preceding storey so the shadows don't swallow the narrow lanes.
  let y = r.h;
  for (const t of r.tiers) {
    roof(c, t, k, t.h - y, t.h > 75 ? '#75675c' : '#8a7666');
    y = t.h;
  }
  const last = r.tiers.at(-1);
  if (last && k > 0.69 && Math.min(last.maxX - last.minX, last.maxZ - last.minZ) > 8) {
    fill(c, insetRect(last, 1.38), '#e2d8bf55');
    const cx = rectCX(last), cz = rectCZ(last);
    c.fillStyle = '#75695a';
    c.fillRect(cx - 2.1, cz - 1.75, 5.1, 4.7);
    c.fillStyle = '#d3c5ae';
    c.fillRect(cx - 2.6, cz - 2.1, 4.9, 4.4);
  }
}

function plaza(c: Ctx, k: number, radar: boolean): void {
  fill(c, MARKET_PARK, radar ? '#21413f' : '#a4bf83');
  c.beginPath();
  for (const path of PARK_PATHS) {
    c.moveTo(path[0]!.x, path[0]!.z);
    for (const p of path) c.lineTo(p.x, p.z);
  }
  c.lineWidth = radar ? 3 : 2.84;
  c.strokeStyle = radar ? '#4f645b' : '#e8d3a6';
  c.stroke();
  fill(c, MARKET.rect, radar ? '#344950' : '#ddc6a9');
  c.beginPath();
  for (const w of MARKET_WALKS) {
    c.moveTo(w.ax, w.az);
    c.lineTo(w.bx, w.bz);
  }
  c.lineWidth = 3.8;
  c.strokeStyle = radar ? '#5b7071' : '#f0dfc3';
  c.stroke();
  // A green copper roof over each side aisle. Leave the through walks legible on radar.
  for (const r of [...MARKET_ROOFS].reverse()) {
    if (radar) {
      fill(c, r, '#437175');
      continue;
    }
    roof(c, r, k, r.ridge, '#608c81');
    c.fillStyle = '#a8ba98';
    c.fillRect(r.minX + 0.56, r.minZ + 0.56, r.x - r.minX, r.maxZ - r.minZ - 1.12);
    c.fillStyle = '#e1dcb9';
    c.fillRect(r.x - 0.9, r.minZ + 0.56, 1.8, r.maxZ - r.minZ - 1.12);
  }
  if (!radar) {
    const { x, z } = MARKET.clock;
    c.fillStyle = '#956135';
    c.beginPath();
    c.arc(x, z, 4.2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#fce3a8';
    c.beginPath();
    c.arc(x, z, 2.88, 0, Math.PI * 2);
    c.fill();
  }
}

function beach(c: Ctx, k: number, radar: boolean): void {
  c.beginPath();
  trace(c, ALDER_TIDE, false);
  for (let i = BEACH_SECTIONS.length - 1; i >= 0; i--) c.lineTo(BEACH_SECTIONS[i]!.x, BEACH_SECTIONS[i]!.z);
  c.fillStyle = radar ? '#806f57' : '#eed399';
  c.fill();
  c.beginPath();
  trace(c, ALDER_TIDE, false);
  c.strokeStyle = radar ? '#61a4a5' : '#fff3c8';
  c.lineWidth = radar ? 1.4 : 2;
  c.stroke();
  if (radar || k < 0.92) return;
  c.beginPath();
  for (const z of BEACH_MATS) {
    const s = beachSection(z);
    c.moveTo(s.x, z);
    c.lineTo(s.tide + 2, z);
  }
  c.strokeStyle = '#b88c59';
  c.lineWidth = 1.9;
  c.stroke();
  c.fillStyle = '#c8593b';
  for (const { x, z } of ALDER_STANDS) c.fillRect(x - 1.5, z - 1.5, 3, 3);
  if (k < 1.55) return;
  c.beginPath();
  for (const { f, half } of ALDER_LOGS) {
    c.moveTo(f.x - half * f.sin, f.z - half * f.cos);
    c.lineTo(f.x + half * f.sin, f.z + half * f.cos);
  }
  c.lineWidth = 0.77;
  c.strokeStyle = '#997344';
  c.stroke();
}

function waterfront(c: Ctx, k: number, radar: boolean): void {
  c.beginPath();
  for (const g of COAST_GARDENS) trace(c, g.outline);
  c.fillStyle = radar ? '#254643' : '#a3bc82';
  c.fill();
  for (const { f, half, depth } of SOUTH_LOOKOUTS) {
    c.save();
    c.translate(f.x, f.z);
    c.rotate(-f.rot);
    c.fillStyle = radar ? '#7e6853' : '#b18c62';
    c.fillRect(-half, -depth, 2 * half, depth);
    if (!radar && k > 0.94) {
      c.fillStyle = '#745a40';
      c.fillRect(-half, -0.78, 2 * half, 0.78);
      c.fillStyle = '#876745';
      for (let i = 2; i < depth; i += 1.37) c.fillRect(-half, -i, 2 * half, 0.22);
    }
    c.restore();
  }
  c.beginPath();
  trace(c, BASIN_WALK, false);
  trace(c, MILL_WALK, false);
  trace(c, FORGE_WALK, false);
  for (const p of WEST_PASSAGES) trace(c, p, false);
  trace(c, SEAWALL_WALK, false);
  for (const { ax, az, bx, bz } of SEAWALL_ACCESS) {
    c.moveTo(ax, az);
    c.lineTo(bx, bz);
  }
  c.lineWidth = 2.62;
  c.strokeStyle = radar ? '#5c707a' : '#f5e7cc';
  c.stroke();
  c.beginPath();
  trace(c, SEAWALL_CYCLE, false);
  strokeCyclePath(c, k, radar);
}

function wharves(c: Ctx, k: number, radar: boolean): void {
  fill(c, insetRect(ALDER_POOL, -1.7), radar ? '#79b5b9' : '#f2efe2');
  fill(c, ALDER_POOL, radar ? '#397f91' : '#57a7b6');
  if (!radar) {
    fill(c, insetRect(ALDER_POOL, 1.2), '#76c6cc');
    if (k > 0.72) {
      c.fillStyle = '#ffffddad';
      for (const z of POOL_LANES) c.fillRect(ALDER_POOL.minX, z + POOL_LANE / 2, ALDER_POOL.maxX - ALDER_POOL.minX, 0.6);
    }
    roof(c, BATH_HOUSE, k, BATH_HOUSE.h, '#638ea0');
  } else fill(c, BATH_HOUSE, '#536779');
  for (const r of LOADING_YARDS) fill(c, r, radar ? '#384e58' : '#b6a797');
  for (const r of WHARF_HALLS) {
    orient(c, r.frame);
    if (radar) fill(c, r, '#536779');
    else {
      roof(c, r, k, r.h, '#7b8583');
      const step = (r.maxX - r.minX) / r.bays;
      for (let i = 0; i < r.bays; i++) {
        const x = r.minX + i * step;
        c.fillStyle = '#b6b6a9';
        c.fillRect(x + 0.48, r.minZ + 0.48, step / 2, r.maxZ - r.minZ - 0.96);
        c.fillStyle = '#ddd8bb';
        c.fillRect(x + step / 2, r.minZ + 0.48, 0.66, r.maxZ - r.minZ - 0.96);
      }
    }
    c.restore();
  }
  for (const r of FREIGHT) fill(c, r, radar ? '#42515a' : r.count > 1 ? '#a35a44' : '#488785');
  c.fillStyle = radar ? '#805149' : '#b05a3f';
  c.fillRect(CRANE.x - 5, CRANE.z - 5, 10, 10);
  c.save();
  c.translate(CRANE.x, CRANE.z);
  c.rotate(-CRANE.boomAngle);
  c.fillRect(0, -1.21, 26, 2.42);
  c.restore();
  c.fillRect(EAST_WHARF.x - 1.2, EAST_WHARF.z - 9, 2.4, 18);
}

function edges(c: Ctx, k: number): void {
  for (const rock of [false, true]) {
    c.beginPath();
    for (let i = 0; i < WEST_BANK.length; i++) if ((WEST_BANK[i] === 'rock') === rock) {
      c.moveTo(WEST_EDGE[i * 2]!, WEST_EDGE[i * 2 + 1]!);
      c.lineTo(WEST_EDGE[i * 2 + 2]!, WEST_EDGE[i * 2 + 3]!);
    }
    c.strokeStyle = rock ? '#9a927c' : '#7e8178';
    c.lineWidth = rock ? 3.8 : 1.54;
    c.stroke();
  }
  if (k < 0.7) return;
  c.lineWidth = Math.min(1.35, 0.8 / k);
  c.strokeStyle = '#afa08e';
  c.beginPath();
  for (const { x, z } of WEST_PARKING) c.rect(x - 3.6, z - 1.38, 7.2, 2.76);
  c.stroke();
}

export function paintSouthbank(c: Ctx, k: number, radar: boolean): void {
  c.save();
  c.beginPath();
  trace(c, WEST_EDGE, false);
  c.fillStyle = radar ? '#283d47' : '#dcd2c1';
  c.fill();
  c.strokeStyle = radar ? '#428998' : '#5f7b85';
  c.lineWidth = Math.min(1.2 / k, 2.2);
  c.stroke();
  if (!radar) edges(c, k);
  beach(c, k, radar);
  c.beginPath();
  for (const kerb of WEST_KERBS) trace(c, kerb);
  c.fillStyle = radar ? '#283843' : '#cfc3b0';
  c.fill();
  if (!radar) {
    c.beginPath();
    trace(c, WEST_RIM, false);
    c.strokeStyle = '#ece2cf';
    c.lineWidth = 4;
    c.stroke();
  }
  waterfront(c, k, radar);
  for (const a of WEST_ALLEYS) {
    if (a.frame !== IDENTITY) orient(c, a.frame);
    fill(c, a, radar ? '#384e58' : '#bcb3a6');
    if (a.frame !== IDENTITY) c.restore();
  }
  plaza(c, k, radar);
  wharves(c, k, radar);
  for (const b of WEST_BUILDINGS) {
    if (b.frame !== IDENTITY) orient(c, b.frame);
    building(c, b, k, radar);
    if (b.frame !== IDENTITY) c.restore();
  }
  for (const { minZ, maxZ } of RIVET_RUNS) {
    c.fillStyle = radar ? '#42515a' : '#c4ada0';
    c.fillRect(RIVET_X - 6.4, minZ, 12.8, maxZ - minZ);
    if (!radar) {
      c.fillStyle = '#887261';
      for (const off of [-RIVET_POST_X, RIVET_POST_X]) c.fillRect(RIVET_X + off - 0.6, minZ, 1.2, maxZ - minZ);
    }
  }
  for (const { z } of RIVET_GANTRIES) {
    c.fillStyle = radar ? '#805149' : '#ae493a';
    c.fillRect(RIVET_X - RIVET_POST_X, z - 1.65, RIVET_POST_X * 2, 3.3);
  }
  c.restore();
}
