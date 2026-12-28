import type { Ctx } from './cityMap';

/** Stroke a traced cycle path in the same ink on both seawalls. */
export function strokeCyclePath(c: Ctx, k: number, radar: boolean): void {
  c.lineWidth = 3.12;
  c.strokeStyle = radar ? '#3c6667' : '#74918b';
  c.stroke();
  if (radar || k <= 1.42) return;
  c.save();
  c.lineWidth = 0.68;
  c.setLineDash([1.66, 2.34]);
  c.strokeStyle = '#ead292';
  c.stroke();
  c.restore();
}
