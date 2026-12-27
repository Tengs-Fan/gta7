// The harbour chart and radar carry the ships at their true size. No additional markers.
import { ANCHORAGE } from '../world/country/anchorage';

export function paintAnchorage(ctx: CanvasRenderingContext2D, k: number, radar: boolean): void {
  for (const { frame, stations, house, bays } of ANCHORAGE) {
    ctx.save();
    ctx.translate(frame.x, frame.z);
    ctx.rotate(-frame.rot);
    ctx.beginPath();
    ctx.moveTo(stations[0]!.top, stations[0]!.width);
    for (const a of stations) ctx.lineTo(a.top, a.width);
    for (let i = stations.length - 1; i >= 0; i--) ctx.lineTo(stations[i]!.top, -stations[i]!.width);
    ctx.closePath();
    ctx.fillStyle = radar ? '#57758a' : '#aab9ba';
    ctx.fill();
    ctx.lineWidth = Math.min(2.2, 1.1 / k);
    ctx.strokeStyle = radar ? '#88a7b7' : '#47697b';
    ctx.stroke();
    if (k > 0.16) {
      ctx.fillStyle = radar ? '#abc3ca' : '#e8e1d2';
      ctx.fillRect(house - 6, -7, 12, 14);
      ctx.fillStyle = radar ? '#324e64' : '#718998';
      for (const b of bays) ctx.fillRect(b.x - b.length / 2 + 1, 1 - b.side, b.length - 2, 2 * b.side - 2);
    }
    ctx.restore();
  }
}
