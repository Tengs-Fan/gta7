// The two hulls share one small sheet with the container ribs, stern lettering and the lamps' emissive swatches.
import { Rng } from '../../core/rng';
import type { Freighter } from '../../world/country/anchorage';
import { texel } from '../setPieceModels';
import { Atlas } from './parts';

type Ctx = CanvasRenderingContext2D;
type Band = [number, number];
const SHEET_H = 512;

export function strip(band: Band, u0 = 0, u1 = 1, pad = 2): number[] {
  const bottom = band[0] + pad / SHEET_H, top = band[1] - pad / SHEET_H;
  return [u0, bottom, u1, bottom, u1, top, u0, top];
}

function plates(ctx: Ctx, ship: Freighter, side: number): void {
  const bulk = ship.kind === 'bulk';
  ctx.scale(1, side ? 84 / 96 : 48 / 96);
  const rng = new Rng(ship.half * 8 + side);
  const paint = ctx.createLinearGradient(0, 0, 0, 96);
  paint.addColorStop(0, bulk ? '#344b5b' : '#994231');
  paint.addColorStop(0.45, bulk ? '#253540' : '#87382e');
  paint.addColorStop(1, bulk ? '#142431' : '#62281f');
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 1024, 96);
  const belt = bulk ? 63 : 77;
  ctx.fillStyle = bulk ? '#a43f29' : '#362f2c';
  ctx.fillRect(0, belt, 1024, 96 - belt);
  ctx.fillStyle = '#18171a88';
  ctx.fillRect(0, belt - 2, 1024, 2);

  // Slightly mismatched repair plates and seams under the streaks from the scuppers.
  for (let y = 4; y < 96; y += 21) {
    for (let x = (y % 2) * -22; x < 1024; x += 44) {
      ctx.fillStyle = rng.chance(0.5) ? '#ffdeae0a' : '#13131812';
      ctx.fillRect(x, y, 44, 21);
      ctx.fillStyle = '#0d121621';
      ctx.fillRect(x, y, 44, 0.85);
      ctx.fillRect(x, y, 0.7, 21);
    }
  }
  for (let i = 0; i < 106; i++) {
    const x = rng.range(0, 1024), y = rng.chance(0.6) ? 2 : rng.int(0, 3) * 21 + 4;
    const h = rng.range(4, 36), w = rng.range(0.5, 4);
    const rust = ctx.createLinearGradient(0, y, 0, y + h);
    rust.addColorStop(0, '#71321db5');
    rust.addColorStop(0.42, '#ce672844');
    rust.addColorStop(1, '#ae502000');
    ctx.fillStyle = rust;
    ctx.fillRect(x - w / 2, y, w, h);
    ctx.fillRect(x + w, y, w / 3, h / 2);
  }
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = i % 3 ? '#e4ceaf1b' : '#100c0d32';
    ctx.fillRect(rng.range(0, 1024), rng.range(i % 2 ? 80 : 0, 96), rng.range(0.5, 6), rng.range(0.3, 1.5));
  }
  ctx.fillStyle = '#151418';
  for (let i = 0; i < 16; i++) ctx.fillRect(39 + 62 * i, 4, 6, 3);

  // Lettering reads from either side. Two draft scales and the midships load line stay put in the plan.
  ctx.fillStyle = ctx.strokeStyle = '#f4e4c4';
  ctx.textAlign = 'center';
  if (!side) {
    ctx.scale(1024 / 156, 1);
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(ship.name, 78, 24);
    ctx.font = 'bold 6px sans-serif';
    ctx.fillText('SAINT-AZUR', 78, 34);
    return;
  }
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(ship.name, side > 0 ? 876 : 148, 30, 88);
  for (const x of [78, 946]) {
    for (let i = 0; i < 9; i++) ctx.fillRect(x, 89 - i * 5, i % 2 ? 2.5 : 5, 1.35);
  }
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(512, 71, 4.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillRect(503, 70.5, 18, 1);
  ctx.fillRect(527, 62, 1, 18);
  for (let y = 62; y <= 80; y += 4) ctx.fillRect(527, y, 6, 1);
  ctx.fillStyle = '#111518';
  ctx.beginPath();
  ctx.ellipse(side > 0 ? 981 : 43, 38, 7, 6, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function shipPaint() {
  const atlas = new Atlas(SHEET_H);
  const lamp = atlas.band(32, ctx => {
    for (const [i, c] of ['#fff', '#fff0cb', '#ffb45f', '#ceecff', '#ff4422', '#32ffab'].entries()) {
      ctx.fillStyle = i === 0 && ctx.canvas.width < 1024 ? '#000' : c;
      ctx.fillRect(i * 160, 0, 160, 32);
    }
  }, true);
  const light = (i: number) => texel((i * 160 + 80) / 1024, (lamp[0] + lamp[1]) / 2);
  const freight = atlas.band(48, ctx => {
    ctx.fillStyle = '#aeb0ab';
    ctx.fillRect(0, 0, 1024, 48);
    for (let i = 0; i < 2; i++) {
      const a = i ? 768 : 0, w = i ? 256 : 768, dx = i ? 24 : 18;
      ctx.fillStyle = '#ededeb';
      ctx.fillRect(a + dx, 5, w - 2 * dx, 35);
      for (let x = a + dx; x < a + w - dx; x += dx) {
        ctx.fillStyle = '#191b233c';
        ctx.fillRect(x, 6, dx / 2, 34);
        ctx.fillStyle = '#1e1e2750';
        ctx.fillRect(x, 6, 2, 34);
      }
      ctx.fillStyle = '#fffae7';
      for (let k = 0; k < 3; k++) ctx.fillRect(a + w - 4 * dx, 9 + k * 3, dx * 2, 2);
      ctx.fillStyle = '#313532b0';
      for (const x of [a, a + w - 8]) for (const y of [2, 42]) ctx.fillRect(x, y, 8, 4);
    }
  });
  function plating(ship: Freighter) {
    const port = atlas.band(84, ctx => plates(ctx, ship, -1));
    const starboard = atlas.band(84, ctx => plates(ctx, ship, 1));
    const stern = atlas.band(48, ctx => plates(ctx, ship, 0));
    return { port, starboard, stern };
  }
  return { atlas, light, freight, plating };
}

export type ShipPaint = ReturnType<typeof shipPaint>;
