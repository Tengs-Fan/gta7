// The close detail on the paper map of Les Collines. Rows are grouped at small
// scales so that, even through a phone screen, different crops read differently.
import { Rng } from '../core/rng';
import { countyBrush } from '../world/country/brush';
import { fieldBales, fieldState, TRAMLINE, type FieldState } from '../world/country/crops';
import { SERVICE_PAD, SPANNER, SPANNER_EYE } from '../world/country/gasGrits';
import type { Store } from '../world/country/places';
import { KESTREL_BOX } from '../world/country/kestrel';
import { QUAY } from '../world/country/harbour';
import { INLET_BOX } from '../world/country/inlet';
import { WEST_BOX } from '../world/country/westCity';
import { LOOKOUT } from '../world/country/hills';
import { countyPatches, type PatchKind } from '../world/country/patches';
import { COVE_GRAVEL, FERRY_APRON, FERRY_BUMPERS, FERRY_EAVES, FERRY_PILES, FERRY_SLIP } from '../world/country/southCove';
import { VINE_ROWS } from '../world/country/valley';
import { insetRect, rectContains, rectCX, rectCZ, rectsOverlap, type CityLayout, type Rect } from '../world/layout';
import type { Ctx } from './cityMap';
import { inCrownForest } from './crownMap';
import { roof, tank } from './westernRoofs';

const FIELD: Record<FieldState, [string, string]> = {
  canola: ['#dfc451', '#f2dd74'],
  corn: ['#b4bf72', '#909f58'],
  lettuce: ['#98b880', '#73985f'],
  ripe: ['#dabb70', '#ebcf85'],
  green: ['#94b461', '#bad47c'],
  stubble: ['#d7bd82', '#ecd59b'],
  sunflower: ['#e2ae5a', '#f3cd74'],
  ploughed: ['#b18a69', '#906c51'],
  tilled: ['#c6a675', '#b28f64'],
  fallow: ['#b7b773', '#c3bf7d'],
};
const PAD = '#d9caaa';
const ROOF = '#886849';

function ground(ctx: Ctx, r: Rect, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
}

function dot(ctx: Ctx, x: number, z: number, r: number): void {
  ctx.moveTo(x + r, z);
  ctx.arc(x, z, r, 0, Math.PI * 2);
}

// The pause sheet is north-up, including the spare margins used while panning.
function sheetBounds(ctx: Ctx): Rect {
  const t = ctx.getTransform();
  return {
    minX: -t.e / t.a - 20, maxX: (ctx.canvas.width - t.e) / t.a + 20,
    minZ: -t.f / t.d - 20, maxZ: (ctx.canvas.height - t.f) / t.d + 20,
  };
}

function pitch(k: number): number {
  return k > 1.2 ? 4 : k > 0.52 ? 8 : 16;
}

/** Round the corners left by the sampling grid, keeping the long straight runs along the roads. */
function outline(ctx: Ctx, pts: Float64Array): void {
  const n = pts.length;
  for (let i = 0; i <= n; i += 2) {
    const x = pts[i % n]!, z = pts[(i + 1) % n]!;
    const ex = pts[(i + 2) % n]! - x, ez = pts[(i + 3) % n]! - z;
    const q = Math.min(0.5, 4 / Math.hypot(ex, ez));
    if (i === 0) ctx.moveTo(x + ex * q, z + ez * q);
    else ctx.quadraticCurveTo(x, z, x + ex * q, z + ez * q);
    if (i < n) ctx.lineTo(x + ex * (1 - q), z + ez * (1 - q));
  }
  ctx.closePath();
}

/** Clip the passes to their own parcel. The row direction comes straight from the terrain. */
export function paperPatches(ctx: Ctx, layout: CityLayout, colors: Record<PatchKind, string>, k: number): void {
  const view = sheetBounds(ctx);
  for (const { box, outline: border, kind, dx, dz } of countyPatches(layout)) {
    if (!rectsOverlap(view, box)) continue;
    ctx.beginPath();
    for (const edge of border.loops) outline(ctx, edge);
    ctx.fillStyle = colors[kind];
    ctx.fill('evenodd');
    ctx.strokeStyle = '#6c733881';
    ctx.lineWidth = Math.min(2.8, 0.9 / k);
    ctx.stroke();
    if (k < 0.21) continue;
    ctx.save();
    ctx.clip('evenodd');
    ctx.strokeStyle = '#f8eab56b';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.transform(dz, -dx, dx, dz, rectCX(box), rectCZ(box));
    const w = box.maxX - box.minX, d = box.maxZ - box.minZ;
    const a = (Math.abs(w * dz) + Math.abs(d * dx)) / 2;
    const b = (Math.abs(w * dx) + Math.abs(d * dz)) / 2;
    const step = pitch(k);
    ctx.beginPath();
    for (let x = -a; x < a; x += step) {
      ctx.moveTo(x, -b);
      ctx.lineTo(x, b);
    }
    ctx.lineWidth = step * 0.44;
    ctx.strokeStyle = kind === 'ploughed' ? '#6435183a' : kind === 'stubble' ? '#ffdda364' : '#e7f38c50';
    ctx.stroke();
    ctx.restore();
  }
}


export function plots(ctx: Ctx, layout: CityLayout): void {
  // A plot is the bounds of a collection of features. Avoid enclosing the
  // vineyard hill, gravel circuit and the drive-in in artificial rectangles.
  for (const { id, rect: r } of layout.country.plots) {
    if (id === 'orchard') ground(ctx, r, '#90a955b0');
    if (id === 'dairy') ground(ctx, r, '#9cac5075');
  }
}

// A sheet of small hand-shaped crowns. Their sunlit lobes face the same way as
// the hills. Using one image keeps the 5,000 trees cheap at the regional scale.
const SIZE = 64;
let crowns: HTMLCanvasElement | undefined;

function crownSheet(): HTMLCanvasElement {
  const sheet = document.createElement('canvas');
  sheet.width = SIZE * 8;
  sheet.height = SIZE;
  const c = sheet.getContext('2d')!;
  const rng = new Rng(820);
  const inks = ['#7ba35c', '#699650', '#769b51', '#8eaa5b', '#4c8065', '#608e69', '#508562', '#6a9869'];
  for (let i = 0; i < inks.length; i++) {
    const pine = i >= 4;
    c.save();
    c.setTransform(1, 0, 0, 1, (i + 0.5) * SIZE, SIZE / 2);
    c.beginPath();
    const n = rng.int(8, 13);
    for (let j = 0; j < n; j++) {
      const a = j * (Math.PI * 2 / n);
      const r = rng.range(18, 24);
      const x = r * Math.cos(a), z = r * Math.sin(a);
      if (pine) {
        const u = rng.range(12, 17);
        c.lineTo(x, z);
        c.lineTo(u * Math.cos(a + 3.5 / n), u * Math.sin(a + 3.5 / n));
      } else {
        c.moveTo(x * 0.68 + 9, z * 0.68);
        c.arc(x * 0.68, z * 0.68, 9, 0, Math.PI * 2);
      }
    }
    if (!pine) dot(c, 0, 0, 12);
    c.closePath();
    c.lineWidth = 8;
    c.lineJoin = 'round';
    c.strokeStyle = '#315e3929';
    c.stroke();
    c.fillStyle = inks[i]!;
    c.fill();
    c.clip();
    c.fillStyle = '#22483b48';
    c.beginPath();
    c.arc(-7, -7, 23, 0, Math.PI * 2);
    c.rect(-32, -32, 64, 64);
    c.fill('evenodd');
    c.fillStyle = '#f0f6be46';
    for (let a = 3; a < 5.2; a += 0.74) {
      const x = Math.cos(a), z = Math.sin(a);
      c.beginPath();
      if (pine) {
        c.moveTo(-1, -1);
        c.lineTo(x * 19 - z * 3, z * 19 + x * 3);
        c.lineTo(x * 9 + z * 3, z * 9 - x * 3);
      } else dot(c, x * 14, z * 14, rng.range(4, 8));
      c.fill();
    }
    c.restore();
  }
  return sheet;
}

// Pinewood packs thousands of evergreens into a narrow belt. Print that belt
// at two pixels per metre once, leaving a margin for crowns on its boundary.
// At higher zoom go back to the individual stamps for full detail.
const pinewood = new WeakMap<CityLayout, HTMLCanvasElement>();

export function woodland(ctx: Ctx, layout: CityLayout, k: number, west: boolean): void {
  const { props, country } = layout;
  const atlas = crowns ??= crownSheet();
  const plot = !west && k <= 2 ? country.plots.find(p => p.id === 'pinewood') : undefined;
  const grove = plot && insetRect(plot.rect, -60);
  const view = sheetBounds(ctx);
  if (!west && k >= 0.45 && rectsOverlap(view, country.bounds)) {
    // Scrub traces the back of each field. Leave the gaps at farm drives and gateways.
    for (const { x, z, wide, kind } of countyBrush(layout)) {
      if (!rectContains(view, x, z)) continue;
      const r = (kind < 0.14 ? 2.7 : 1.86) * wide;
      ctx.drawImage(atlas, (Math.floor(kind * 4) & 3) * SIZE, 0, SIZE, SIZE, x - r, z - r, r * 2, r * 2);
    }
  }
  function stamp(target: Ctx, belt: boolean): void {
    for (let i = country.firstProp; i < props.length; i++) {
      const p = props[i]!;
      const pine = p.kind === 'pine', shrub = p.kind === 'bush', orchard = p.kind === 'orchardTree';
      if (!pine && !orchard && !shrub && p.kind !== 'tree') continue;
      const { x, z } = p;
      if ((x < INLET_BOX.maxX || rectContains(WEST_BOX, x, z)) !== west || (!belt && !rectContains(view, x, z))) continue;
      const inBelt = !!grove && !shrub && rectContains(grove, x, z);
      if (inBelt !== belt) continue;
      if (shrub && k < 0.6) continue;
      // Mountain pines grow in dense stands. Keep the clearings and the contour lines readable.
      const mountain = (west && z < KESTREL_BOX.maxZ) || inCrownForest(x, z);
      const r = p.scale * (mountain ? (shrub ? 1.9 : 4.35)
        : orchard ? 3.6 : shrub ? 3 : west && z >= QUAY.minZ ? 6 : pine ? 10 : 12);
      const tile = (pine ? 4 : 0) + (i & 3);
      target.drawImage(atlas, tile * SIZE, 0, SIZE, SIZE, x - r, z - r, r * 2, r * 2);
    }
  }
  if (grove && rectsOverlap(grove, view)) {
    const { minX, minZ, maxX, maxZ } = insetRect(grove, -20);
    let canopy = pinewood.get(layout);
    if (!canopy) {
      canopy = document.createElement('canvas');
      canopy.width = (maxX - minX) * 2;
      canopy.height = (maxZ - minZ) * 2;
      const map = canopy.getContext('2d')!;
      map.setTransform(2, 0, 0, 2, -2 * minX, -2 * minZ);
      stamp(map, true);
      pinewood.set(layout, canopy);
    }
    ctx.drawImage(canopy, minX, minZ, maxX - minX, maxZ - minZ);
  }
  stamp(ctx, false);
}

function fields(ctx: Ctx, layout: CityLayout, k: number): void {
  const { farms, valley } = layout.country;
  const { ranch, vineyard } = valley;
  const { rise, winery } = vineyard;
  const view = sheetBounds(ctx);
  for (const [index, f] of [...farms.fields, ...valley.fields].entries()) {
    const { rect: r, crop, rowAngle } = f;
    if (!rectsOverlap(view, r)) continue;
    const state = fieldState(f, index === layout.country.oddities.cropCircle.field);
    const [field, stripe] = FIELD[state];
    const w = r.maxX - r.minX, d = r.maxZ - r.minZ;
    const step = pitch(k);
    ctx.save();
    ctx.translate(r.minX, r.minZ);
    // Local z runs along the planted rows, with a small turning strip at each end.
    if (rowAngle !== 0) ctx.transform(0, 1, 1, 0, 0, 0);
    const across = rowAngle === 0 ? w : d, along = rowAngle === 0 ? d : w;
    ctx.beginPath();
    ctx.roundRect(0, 0, across, along, 2.8);
    ctx.strokeStyle = '#c4cd94';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = '#68623299';
    ctx.lineWidth = Math.min(3.6, 1.8 / k);
    ctx.stroke();
    ctx.fillStyle = field;
    ctx.fill();
    const n = Math.max(2, Math.round((across - 4) / step));
    const inc = (across - 4) / n;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = 2 + (i + 0.5) * inc;
      ctx.moveTo(x, 3.5);
      ctx.lineTo(x, along - 3.5);
    }
    ctx.lineWidth = Math.min(3.6, inc * 0.42);
    ctx.strokeStyle = stripe;
    ctx.stroke();
    if (k > 1) {
      if (crop === 'sunflower' || crop === 'corn' || crop === 'lettuce') ctx.setLineDash([0.8, 2.2]);
      ctx.strokeStyle = '#fff7bf51';
      ctx.lineWidth = 0.72;
      ctx.stroke();
    }
    // Tramlines are in world space. Both row directions use the same pair
    // of tracks, repeated every 24 m either side of the centre of the pass.
    if (k >= 0.88 && (state === 'canola' || state === 'green' || state === 'ripe')) {
      const start = rowAngle === 0 ? r.minX : r.minZ;
      const first = Math.ceil((start - TRAMLINE.at) / TRAMLINE.spacing) * TRAMLINE.spacing + TRAMLINE.at;
      ctx.beginPath();
      for (let p = first - start; p < across - 2; p += TRAMLINE.spacing) {
        if (p < 2) continue;
        for (const d of [-TRAMLINE.track, TRAMLINE.track]) {
          ctx.moveTo(p + d, 2);
          ctx.lineTo(p + d, along - 2);
        }
      }
      ctx.lineWidth = Math.max(TRAMLINE.width, 0.78 / k);
      ctx.strokeStyle = '#846a2691';
      ctx.stroke();
    }
    // Sunlit headlands and darker windrows at the edge of the crop.
    const shade = ctx.createLinearGradient(0, 0, 0, along);
    shade.addColorStop(0, '#ffefaa68');
    shade.addColorStop(5 / along, '#fff3a500');
    shade.addColorStop(0.8, '#6e451100');
    shade.addColorStop(1, '#7142173d');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, across, along);
    ctx.restore();
    if (state === 'stubble' && k >= 0.9) {
      // Slightly exaggerate the size of a bale at neighbourhood scale.
      const size = Math.max(1.25, 3.9 / k);
      for (const { x, z, yaw } of fieldBales(f, index)) {
        ctx.save();
        ctx.translate(x, z);
        ctx.rotate(-yaw);
        ctx.scale(size, size);
        ctx.fillStyle = '#6c422f80';
        ctx.fillRect(-0.18, -0.36, 0.69, 1.2);
        ctx.fillStyle = '#b47932';
        ctx.fillRect(-0.34, -0.59, 0.68, 1.18);
        ctx.fillStyle = '#ffe4a1';
        ctx.fillRect(-0.28, -0.54, 0.52, 0.94);
        ctx.restore();
      }
    }
  }

  // The trellises follow the winery hill. Keep the gap where the drive cuts through them.
  ctx.beginPath();
  const group = k < 0.55 ? 4 : k < 1.25 ? 2 : 1;
  for (let s = VINE_ROWS.from; s <= VINE_ROWS.to; s += VINE_ROWS.step * group) {
    const gap = Math.asin(5 / (rise.rz * s));
    ctx.moveTo(rise.cx + s * rise.rx * Math.cos(gap), rise.cz + 5);
    ctx.ellipse(rise.cx, rise.cz, s * rise.rx, s * rise.rz, 0, gap, Math.PI * 2 - gap);
  }
  ctx.lineWidth = 2.45 * group;
  ctx.strokeStyle = '#d3bd72b8';
  ctx.stroke();
  ctx.lineWidth = 1.35 * group;
  ctx.strokeStyle = '#5c7d43';
  ctx.stroke();

  for (const r of [ranch.pasture, ...ranch.paddocks]) ground(ctx, r, '#8cab56a1');
  for (const { yard, drive } of [...farms.farmsteads, winery, ranch]) {
    ground(ctx, yard, PAD);
    ctx.beginPath();
    ctx.moveTo(drive[0], drive[1]);
    ctx.lineTo(drive[2], drive[3]);
    ctx.strokeStyle = '#95744180';
    ctx.lineWidth = 6.9;
    ctx.stroke();
    ctx.strokeStyle = '#f6e6b9';
    ctx.lineWidth = 5.2;
    ctx.stroke();
  }
  for (const { barn } of [...farms.farmsteads, ranch]) roof(ctx, barn, k, 8, '#9d5541', true);
  ground(ctx, winery.porch, ROOF);
  ground(ctx, valley.ruin.rect, '#988f73');
  for (const s of ranch.shelters) ground(ctx, s.roof, ROOF);
  for (const hedge of [...farms.hedges, ...valley.hedges]) ground(ctx, hedge, '#67884f');

  for (let i = layout.country.firstProp; i < layout.props.length; i++) {
    const p = layout.props[i]!;
    if (p.kind === 'grainbin' || p.kind === 'silo') tank(ctx, p.x, p.z, p.w * 0.5, p.h);
  }
  ctx.beginPath();
  for (let i = layout.country.firstProp; i < layout.props.length; i++) {
    const p = layout.props[i]!;
    if (p.kind !== 'fence') continue;
    const x = Math.cos(p.rot) * p.w / 2, z = Math.sin(p.rot) * p.w / 2;
    ctx.moveTo(p.x - x, p.z + z);
    ctx.lineTo(p.x + x, p.z - z);
  }
  ctx.strokeStyle = '#6c663b';
  ctx.lineWidth = Math.min(2.8, 1.15 / k);
  ctx.stroke();
  if (k > 0.8) {
    ctx.setLineDash([0.9, 3.1]);
    ctx.strokeStyle = '#826d40';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** Follow the two driveways into the queuing apron. Keep the old gate and
 * piles visible from above without disclosing what the bell does. */
function landing(ctx: Ctx, k: number): void {
  const { x, z, half, gateZ } = FERRY_SLIP;
  for (const r of COVE_GRAVEL) ground(ctx, r, PAD);
  ground(ctx, FERRY_APRON, '#b6a58c');
  ctx.fillStyle = '#9b866a';
  ctx.fillRect(-2049, 483, 16.5, 14);
  if (k > 1.4) {
    ctx.fillStyle = '#f9df9d';
    for (let i = 0; i < 5; i++) ctx.fillRect(-2049.6 + 4 * i, 488, 0.28, 9);
    for (const s of [-1, 1]) ctx.fillRect(x + s * 3, 490, 0.24, gateZ - 490);
    ctx.fillStyle = '#60574b';
    for (const u of FERRY_BUMPERS) ctx.fillRect(u - 1.4, 496.6, 2.8, 0.48);
    ctx.fillRect(x - half, gateZ - 0.32, half * 2, 0.64);
  }
  roof(ctx, FERRY_EAVES, k, 3.65, '#45716b', true);
  for (const s of [-1, 1]) {
    const u = x + s * half;
    // A shadow under each steel hoist, with the two cross-girders at its head.
    roof(ctx, { minX: u - 0.81, maxX: u + 0.81, minZ: z - 4.6, maxZ: z + 4.6 }, k, 12.5, '#b44b2d');
    ctx.fillStyle = '#a84727';
    ctx.fillRect(x - half, z + s * 4 - 0.49, 2 * half, 0.98);
    ctx.fillStyle = s === 1 ? '#99523a' : '#315c58';
    ctx.beginPath();
    for (const v of FERRY_PILES) dot(ctx, u, v, Math.max(0.76, 1.1 / k));
    ctx.fill();
  }
}

/** A false front hides a ridge that runs back from the boardwalk, unlike
 * the farm roofs. Keep each verandah on the same side as its door. */
function storeRoof(ctx: Ctx, s: Store, k: number): void {
  const r = s.body, w = r.maxX - r.minX, d = r.maxZ - r.minZ;
  const at = s.front === 'S' ? r.maxZ : r.minZ;
  const out = s.front === 'S' ? 1 : -1;
  const tint = s.kind === 'gas' || s.kind === 'diner' ? '#a24b39' : s.kind === 'sheriff' ? '#556567' : '#705a46';
  roof(ctx, r, k, s.eaves, tint);
  ctx.fillStyle = '#fff6d74d';
  ctx.fillRect(r.minX, r.minZ, w / 2, d);
  if (k < 1) return;
  ctx.fillStyle = '#f7e7c8c4';
  ctx.fillRect(rectCX(r) - 0.21, r.minZ, 0.42, d);
  if (k > 2.5) {
    ctx.fillStyle = '#51321e29';
    const pitch = d / Math.round(d / 1.75);
    for (let z = r.minZ + pitch; z < r.maxZ - 0.5; z += pitch) ctx.fillRect(r.minX, z, w, 0.2);
  }
  const awning = s.kind === 'diner';
  ctx.fillStyle = awning ? '#f7deb1' : '#c7b087';
  ctx.fillRect(r.minX, at, w, (awning ? 2 : 3) * out);
  if (awning && k >= 1.5) {
    ctx.fillStyle = '#bd563e';
    for (let x = r.minX + 0.4; x < r.maxX - 0.5; x += 1.8) ctx.fillRect(x, at, 0.9, 2 * out);
  }
  ctx.fillStyle = '#41251e92';
  ctx.fillRect(r.minX, at, w, 0.72 * out);
  ctx.fillRect(rectCX(r) - 0.98, at + 2.8 * out, 1.96, 0.56 * out);
}

/** On the local sheet, look through the canopy to the island tips and the
 * yellow service rectangle. Leave the driving radar and overview uncluttered. */
function forecourt(ctx: Ctx, layout: CityLayout, k: number): void {
  const town = layout.country.places.town;
  const r = town.canopy;
  roof(ctx, r, k, town.canopyY[1], '#aa503b');
  if (k < 1.2) return;
  ground(ctx, insetRect(r, 0.78), '#8c7b66');
  const p = SERVICE_PAD;
  ground(ctx, p, '#eab44060');
  ctx.strokeStyle = '#f6d878';
  ctx.lineWidth = Math.max(0.42, 1 / k);
  ctx.strokeRect(p.minX, p.minZ, p.maxX - p.minX, p.maxZ - p.minZ);
  if (k >= 2.5) {
    ctx.beginPath();
    for (const path of [SPANNER, SPANNER_EYE]) {
      const x = rectCX(p), z = rectCZ(p);
      ctx.moveTo(x + path[0]![0] * 2.6, z + path[0]![1] * 3);
      for (const [u, v] of path) ctx.lineTo(x + u * 2.6, z + v * 3);
      ctx.closePath();
    }
    ctx.fillStyle = '#ffe69a';
    ctx.fill('evenodd');
  }
  for (const i of town.pumps) {
    const q = layout.props[i]!;
    ctx.fillStyle = '#edd9b3';
    ctx.fillRect(q.x - 1.2, q.z - 3, 2.4, 6);
    ctx.fillStyle = '#ad3e25';
    ctx.fillRect(q.x - 0.74, q.z - 0.86, 1.48, 1.72);
  }
  if (k < 2) return;
  // South of the highway the row of bays faces the shops.
  ctx.fillStyle = '#f8ecc7ce';
  const parking = town.lots.slice(1);
  for (const bay of layout.parking) {
    if (!parking.some(lot => rectContains(lot, bay.x, bay.z))) continue;
    ctx.fillRect(bay.x - 1.5, bay.z - 2.1, 0.26, 4.3);
    ctx.fillRect(bay.x - 1.5, bay.z + 2.2, 3.1, 0.27);
  }
}

export function countryDetails(ctx: Ctx, layout: CityLayout, k: number): void {
  const { places, lakeland } = layout.country;
  const { driveIn, town, track } = places;
  fields(ctx, layout, k);
  if (layout.plan.name === 'lakefront' && k > 0.4) landing(ctx, k);

  for (const store of town.stores) {
    const b = store.body;
    ground(ctx, { minX: b.minX - 3, minZ: b.minZ - 3, maxX: b.maxX + 3, maxZ: b.maxZ + 3 }, '#d0bc98');
  }
  for (const r of town.lots) ground(ctx, r, '#bdb1a0');
  for (const r of town.boardwalks) ground(ctx, r, '#a58965');
  if (layout.plan.name === 'lakefront') forecourt(ctx, layout, k);
  else roof(ctx, town.canopy, k, 4, ROOF);
  const { elevator, tower } = town;
  for (const p of elevator.silos) tank(ctx, p.x, p.z, elevator.r, elevator.height);
  tank(ctx, tower.x, tower.z, tower.r, tower.y1);
  roof(ctx, elevator.head, k, elevator.headTop - elevator.height, '#9a4f36', true);
  roof(ctx, elevator.leg, k, elevator.top, '#7f4935');

  // Moonbeam's curved rows of parking bays facing the screen.
  ground(ctx, driveIn.drive, PAD);
  ground(ctx, driveIn.lot, '#b8a57e');
  for (const r of [driveIn.frame, driveIn.stand, driveIn.booth]) roof(ctx, r, k, r === driveIn.frame ? driveIn.screen.y1 : 4, ROOF);
  ctx.beginPath();
  for (let i = driveIn.bays.first; i < driveIn.bays.end; i++) {
    const p = layout.parking[i]!;
    const x = Math.sin(p.heading) * 2.4, z = Math.cos(p.heading) * 2.4;
    ctx.moveTo(p.x - x, p.z - z);
    ctx.lineTo(p.x + x, p.z + z);
  }
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#f9e6ae';
  ctx.stroke();

  // Gravel Gulch's loop with the turn-in and two tabletops.
  ground(ctx, track.drive, PAD);
  ctx.beginPath();
  for (const t of track.turns) {
    const r = t.r + track.width / 2 + 1.4;
    ctx.moveTo(t.cx + r * Math.cos(t.a0), t.cz + r * Math.sin(t.a0));
    ctx.arc(t.cx, t.cz, r, t.a0, t.a1, Math.sin(t.a1 - t.a0) < 0);
  }
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#94624688';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(track.line[0]!.x, track.line[0]!.z);
  for (const p of track.line) ctx.lineTo(p.x, p.z);
  ctx.closePath();
  ctx.lineWidth = track.width + 2;
  ctx.strokeStyle = '#946246';
  ctx.stroke();
  ctx.lineWidth = track.width;
  ctx.strokeStyle = '#d29c64';
  ctx.stroke();
  ctx.strokeStyle = '#eed49a';
  ctx.lineWidth = track.width * 0.65;
  ctx.stroke();
  for (const r of track.tables) ground(ctx, r, '#b17c52');

  // The gravel spurs to the dock, cabin row, campsite and lookout.
  for (const r of [...lakeland.pads, LOOKOUT.pad]) ground(ctx, r, PAD);
  for (const lane of lakeland.lanes) {
    ctx.beginPath();
    ctx.moveTo(lane.pts[0]!, lane.pts[1]!);
    for (let i = 2; i < lane.pts.length; i += 2) ctx.lineTo(lane.pts[i]!, lane.pts[i + 1]!);
    ctx.lineWidth = lane.width + 2;
    ctx.strokeStyle = '#958761';
    ctx.stroke();
    ctx.lineWidth = lane.width;
    ctx.strokeStyle = '#f6e6b9';
    ctx.stroke();
  }
  ctx.beginPath();
  for (const { x, z } of lakeland.camp.tents) {
    ctx.moveTo(x, z - 3);
    ctx.lineTo(x + 3, z + 2);
    ctx.lineTo(x - 3, z + 2);
    ctx.closePath();
  }
  ctx.fillStyle = ROOF;
  ctx.fill();
  for (const { x, z, half, top } of [lakeland.tower, LOOKOUT.tower]) {
    roof(ctx, { minX: x - half, minZ: z - half, maxX: x + half, maxZ: z + half }, k, top, '#7d4f3d', true);
  }
  for (const c of lakeland.cabins) ground(ctx, c.porch, '#9b784d');
  for (const b of layout.buildings) {
    if (b.district !== 'country') continue;
    const store = town.stores.find(s => s.building === b.id);
    if (store) {
      storeRoof(ctx, store, k);
      continue;
    }
    roof(ctx, b.rect, k, b.height, b.style === 'brick' ? '#7c4840' : '#786755', true);
  }
}
