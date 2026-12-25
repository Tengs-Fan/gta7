// The close detail on the paper map of Les Collines. Rows are grouped at small
// scales so that, even through a phone screen, different crops read differently.
import type { Crop } from '../world/country/farms';
import { LOOKOUT } from '../world/country/hills';
import type { PatchKind } from '../world/country/patches';
import { VINE_ROWS } from '../world/country/valley';
import type { CityLayout, Rect } from '../world/layout';
import { traceField } from '../world/outline';
import { riseAt } from '../world/terrain';
import type { Ctx } from './cityMap';

const FIELD: Record<Crop, [string, string]> = {
  canola: ['#dfc451', '#f2dd74'],
  corn: ['#b4bf72', '#909f58'],
  lettuce: ['#98b880', '#73985f'],
  wheat: ['#dabb70', '#ebcf85'],
  sunflower: ['#e2ae5a', '#f3cd74'],
  furrow: ['#c6a675', '#b28f64'],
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

/** Clip diagonal furrows to the combined path of the strips of one crop. */
export function hatchPatches(ctx: Ctx, bounds: Rect, kind: PatchKind, k: number): void {
  ctx.strokeStyle = '#77734855';
  ctx.lineWidth = Math.min(2, 0.75 / k);
  ctx.stroke();
  if (k < 0.21) return;
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  const slope = kind === 'mown' ? -0.4 : kind === 'stubble' ? 0.2 : 0.68;
  const run = (bounds.maxZ - bounds.minZ) * slope;
  for (let x = bounds.minX - Math.max(0, run); x < bounds.maxX - Math.min(0, run); x += k > 0.65 ? 9 : 16) {
    ctx.moveTo(x, bounds.minZ);
    ctx.lineTo(x + run, bounds.maxZ);
  }
  ctx.lineWidth = k > 0.65 ? 2.8 : 5;
  ctx.strokeStyle = kind === 'ploughed' ? '#775a3430' : '#fff6b83e';
  ctx.stroke();
  ctx.restore();
}

/** Broken groups of evergreens, with occasional pointed crowns above the understorey. */
export function woodland(ctx: Ctx, layout: CityLayout, k: number): void {
  const { props, country } = layout;
  for (const pine of [false, true]) {
    ctx.beginPath();
    for (let i = country.firstProp; i < props.length; i++) {
      const p = props[i]!;
      if (p.kind !== (pine ? 'pine' : 'tree')) continue;
      dot(ctx, p.x, p.z, p.scale * (pine ? 7 : 8.5));
    }
    ctx.fillStyle = pine ? '#669572' : '#85a962';
    ctx.fill();
  }
  if (k < 0.22) return;
  // A few tree symbols per grove at wide zoom. Their positions stay fixed as the map zooms in.
  ctx.beginPath();
  for (let i = country.firstProp; i < props.length; i += k < 0.9 ? 16 : 6) {
    const p = props[i]!;
    if (p.kind === 'tree') dot(ctx, p.x - 1.5, p.z - 2, 4.2 * p.scale);
    if (p.kind !== 'pine') continue;
    const r = 3.7 * p.scale;
    ctx.moveTo(p.x, p.z - 1.9 * r);
    ctx.lineTo(p.x + r, p.z + 0.45 * r);
    ctx.lineTo(p.x - r, p.z + 0.45 * r);
    ctx.closePath();
  }
  ctx.fillStyle = '#e7efac4c';
  ctx.fill();
}

function fields(ctx: Ctx, layout: CityLayout, k: number): void {
  const { farms, valley } = layout.country;
  const { ranch, vineyard } = valley;
  const { rise, winery } = vineyard;
  for (const { rect: r, crop, rowAngle } of [...farms.fields, ...valley.fields]) {
    const [field, stripe] = FIELD[crop];
    ground(ctx, r, field);
    const pitch = k > 0.65 ? 6 : 12;
    ctx.beginPath();
    if (rowAngle === 0) for (let x = r.minX + pitch / 2; x < r.maxX - 1; x += pitch) {
      ctx.moveTo(x, r.minZ);
      ctx.lineTo(x, r.maxZ);
    }
    else for (let z = r.minZ + pitch / 2; z < r.maxZ - 1; z += pitch) {
      ctx.moveTo(r.minX, z);
      ctx.lineTo(r.maxX, z);
    }
    ctx.lineWidth = pitch * 0.34;
    ctx.strokeStyle = stripe;
    ctx.stroke();
  }

  // The trellises follow the winery hill. Keep the gap where the drive cuts through them.
  ctx.beginPath();
  const group = k < 0.55 ? 4 : k < 1.25 ? 2 : 1;
  for (let s = VINE_ROWS.from; s <= VINE_ROWS.to; s += VINE_ROWS.step * group) {
    const gap = Math.asin(5 / (rise.rz * s));
    ctx.moveTo(rise.cx + s * rise.rx * Math.cos(gap), rise.cz + 5);
    ctx.ellipse(rise.cx, rise.cz, s * rise.rx, s * rise.rz, 0, gap, Math.PI * 2 - gap);
  }
  ctx.lineWidth = 1.4 * group;
  ctx.strokeStyle = '#7a9850';
  ctx.stroke();

  for (const r of [ranch.pasture, ...ranch.paddocks]) ground(ctx, r, '#a9bc79');
  for (const { yard, drive } of [...farms.farmsteads, winery, ranch]) {
    ground(ctx, yard, PAD);
    ctx.beginPath();
    ctx.moveTo(drive[0], drive[1]);
    ctx.lineTo(drive[2], drive[3]);
    ctx.strokeStyle = '#f6e6b9';
    ctx.lineWidth = 5.2;
    ctx.stroke();
  }
  for (const { barn } of [...farms.farmsteads, ranch]) {
    ground(ctx, barn, '#9d5541');
    ground(ctx, { ...barn, maxZ: (barn.minZ + barn.maxZ) / 2 }, '#bd7354');
  }
  ground(ctx, winery.porch, ROOF);
  ground(ctx, valley.ruin.rect, '#988f73');
  for (const s of ranch.shelters) ground(ctx, s.roof, ROOF);
  for (const hedge of [...farms.hedges, ...valley.hedges]) ground(ctx, hedge, '#67884f');

  ctx.beginPath();
  for (let i = layout.country.firstProp; i < layout.props.length; i++) {
    const p = layout.props[i]!;
    if (p.kind === 'orchardTree') dot(ctx, p.x, p.z, 2.35 * p.scale);
    if (p.kind === 'grainbin' || p.kind === 'silo') dot(ctx, p.x, p.z, p.w * 0.5);
  }
  ctx.fillStyle = '#688942';
  ctx.fill();
  ctx.beginPath();
  for (let i = layout.country.firstProp; i < layout.props.length; i++) {
    const p = layout.props[i]!;
    if (p.kind !== 'fence') continue;
    const x = Math.cos(p.rot) * p.w / 2, z = Math.sin(p.rot) * p.w / 2;
    ctx.moveTo(p.x - x, p.z + z);
    ctx.lineTo(p.x + x, p.z - z);
  }
  ctx.strokeStyle = '#777440';
  ctx.lineWidth = Math.min(2.8, 0.95 / k);
  ctx.stroke();
}

// Terrain contours in metres, reused when panning or changing the paper scale.
// The trellises already pick out the contours of the vineyard.
const contours = new WeakMap<CityLayout, Float64Array[]>();

function relief(ctx: Ctx, layout: CityLayout, k: number): void {
  let loops = contours.get(layout);
  if (!loops) {
    loops = [];
    for (const rise of layout.country.rises) {
      if (rise.name === 'Vineyard Rise') continue;
      const { minX, minZ, maxX, maxZ } = rise.bounds;
      const single = [rise];
      for (let h = 2; h < rise.height; h += 4) {
        loops.push(...traceField((x, z) => riseAt(single, x, z) - h, minX - 8, minZ - 8, maxX + 8, maxZ + 8, 8));
      }
    }
    contours.set(layout, loops);
  }
  ctx.beginPath();
  for (const p of loops) {
    ctx.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
    ctx.closePath();
  }
  ctx.strokeStyle = '#52663a5c';
  ctx.lineWidth = Math.min(2.1, 0.9 / k);
  ctx.stroke();
}

export function countryDetails(ctx: Ctx, layout: CityLayout, k: number): void {
  const { places, lakeland } = layout.country;
  const { driveIn, town, track } = places;
  relief(ctx, layout, k);
  fields(ctx, layout, k);

  for (const r of [...town.lots, ...town.boardwalks]) ground(ctx, r, '#bdb1a0');
  ground(ctx, town.canopy, ROOF);
  ctx.beginPath();
  for (const p of town.elevator.silos) dot(ctx, p.x, p.z, town.elevator.r);
  dot(ctx, town.tower.x, town.tower.z, town.tower.r);
  ctx.fillStyle = ROOF;
  ctx.fill();

  // Moonbeam's curved rows of parking bays facing the screen.
  ground(ctx, driveIn.drive, PAD);
  ground(ctx, driveIn.lot, '#b8a57e');
  for (const r of [driveIn.frame, driveIn.stand, driveIn.booth]) ground(ctx, r, ROOF);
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
  ctx.moveTo(track.line[0]!.x, track.line[0]!.z);
  for (const p of track.line) ctx.lineTo(p.x, p.z);
  ctx.closePath();
  ctx.lineWidth = track.width + 4;
  ctx.strokeStyle = '#946246';
  ctx.stroke();
  ctx.lineWidth = track.width;
  ctx.strokeStyle = '#e6be85';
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
  for (const t of [lakeland.tower, LOOKOUT.tower]) ctx.rect(t.x - t.half, t.z - t.half, t.half * 2, t.half * 2);
  ctx.fillStyle = ROOF;
  ctx.fill();
}
