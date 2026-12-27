// The parks board at the head of the dock. North is up. Paint from the
// survey so the coves and both forks match the walk and the pause map.
import { PILOT_BLUFF, PILOT_FORK, PILOT_TRAILS, pilotContours } from '../../world/country/pilotRock';
import { PILOT_LIGHT } from '../../world/country/pilotStation';
import { lineLength, nearestOnLine } from '../../world/outline';
import { canvas, toTexture } from '../textures/misc';

const INK = '#0b3137', SEA = '#146372', PARCHMENT = '#fbefcb', FOAM = '#9dd7ca', SUN = '#ffc35a', CORAL = '#dc4d31';
export const PARK_MAP = [6, 6, 1012, 620] as const;
export const COVE_BOARDS = [0, 1, 2].map(i => [5, 639 + i * 128, 742, 122] as const);
export const NORTH_PLATE = [757, 640, 261, 370] as const;
export type Area = readonly [number, number, number, number];

export function guideUv([x, y, w, h]: Area): number[] {
  const a = x / 1024, b = (x + w) / 1024, top = 1 - y / 1024, bottom = 1 - (y + h) / 1024;
  return [a, bottom, b, bottom, b, top, a, top];
}

export function pilotGuide() {
  const [sheet, c] = canvas(1024, 1024);
  const rect = (x: number, y: number, w: number, h: number, ink: string) => {
    c.fillStyle = ink;
    c.fillRect(x, y, w, h);
  };
  const text = (x: number, y: number, str: string, h: number, ink: string, w: number, align: CanvasTextAlign = 'left') => {
    c.fillStyle = ink;
    c.font = 'bold ' + h + 'px sans-serif';
    c.textAlign = align;
    c.fillText(str, x, y, w);
  };
  const circle = (x: number, y: number, r: number, ink: string) => {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = ink;
    c.fill();
  };
  const line = (xy: ArrayLike<number>, stroke: string, weight: number, fill?: string) => {
    c.beginPath();
    c.moveTo(xy[0]!, xy[1]!);
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
    if (fill) {
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    }
    c.strokeStyle = stroke;
    c.lineWidth = weight;
    c.stroke();
  };
  c.lineJoin = c.lineCap = 'round';
  rect(0, 0, 1024, 1024, INK);
  rect(18, 18, 988, 596, PARCHMENT);
  rect(22, 22, 980, 588, INK);
  rect(38, 38, 454, 554, SEA);
  c.save();
  c.translate(266, 315);
  c.scale(1.32, 1.32);
  c.translate(4046, -321);
  for (const [i, rings] of pilotContours().entries()) {
    for (const ring of rings) {
      if (!ring.length) continue;
      if (!i) line(ring, '#328a91', 19, SEA);
      line(ring, !i ? PARCHMENT : '#5a8b68', !i ? 3 : 0.8, i ? '#76a178' : '#96bb84');
    }
  }
  line([-3963, 282, -3915, 282, -3915, 274, -3915, 294], PARCHMENT, 3);
  for (const [i, path] of PILOT_TRAILS.entries()) {
    line(path, INK, 5);
    line(path, i === 3 ? PARCHMENT : SUN, 2.8);
  }
  for (const [p, name] of [[PILOT_BLUFF, 'NORTH BLUFF'], [PILOT_LIGHT, 'LIGHT STATION'], [PILOT_FORK, 'FORK']] as const) {
    const tx = p.x - 11, ty = p.z - 5;
    rect(tx - name.length * 6.6 - 8, ty - 12, name.length * 6.6 + 12, 16, INK);
    text(tx, ty, name, 11, PARCHMENT, name.length * 6.6, 'right');
    circle(p.x, p.z, 5.8, INK);
    circle(p.x, p.z, 3.7, p === PILOT_LIGHT ? CORAL : SUN);
  }
  circle(-3965, 282, 9, PARCHMENT);
  circle(-3965, 282, 6, CORAL);
  c.restore();
  rect(379, 274, 125, 29, CORAL);
  text(441, 295, 'YOU ARE HERE', 17, '#ffffff', 113, 'center');
  text(75, 80, 'N', 25, PARCHMENT, 30, 'center');
  line([75, 94, 65, 127, 75, 118, 85, 127], PARCHMENT, 2, PARCHMENT);
  text(529, 76, 'C E D A R   H A R B O U R   /   P A R K S', 20, FOAM, 418);
  text(524, 159, 'PILOT ROCK', 78, PARCHMENT, 440);
  rect(530, 183, 433, 4, SUN);
  const [walk, station, , loop] = PILOT_TRAILS;
  const d = lineLength(walk!);
  const marks = [d + lineLength(station!), d + nearestOnLine(loop!, PILOT_BLUFF.x, PILOT_BLUFF.z).s];
  for (const [i, name] of ['Light station', 'North Bluff'].entries()) {
    const y = 243 + i * 68;
    line([533, y - 12, 579, y - 12], i ? PARCHMENT : SUN, 8);
    text(608, y, name, 36, PARCHMENT, 222);
    text(962, y, Math.round(marks[i]! / 10) * 10 + ' m', 33, FOAM, 109, 'right');
  }
  rect(526, 352, 439, 148, '#16444c');
  text(548, 393, 'WATCH THE CHANNEL', 26, SUN, 394);
  text(548, 436, 'Look for a tall fin and a smaller one', 24, PARCHMENT, 392);
  text(548, 470, 'off the rocks below the lighthouse.', 24, PARCHMENT, 392);
  text(529, 543, 'BACK TO CEDAR PIER', 24, FOAM, 426);
  text(529, 578, 'Find the skiff on the east side of this dock.', 22, PARCHMENT, 438);
  for (const [i, name] of ['LIGHT STATION', 'NORTH BLUFF', 'EAST DOCK'].entries()) {
    const y = COVE_BOARDS[i]![1];
    rect(5, y, 742, 122, '#0a3932');
    rect(5, y, 10, 122, i === 0 ? SUN : i === 2 ? '#54b8bd' : PARCHMENT);
    text(38, y + 87, name, 77, PARCHMENT, 660);
  }
  rect(757, 640, 261, 370, SEA);
  circle(887, 766, 83, SUN);
  line([759, 846, 798, 796, 819, 810, 856, 754, 870, 781, 897, 715, 925, 775, 943, 757, 1016, 826, 1016, 912, 759, 912], INK, 1, INK);
  line([878, 754, 897, 715, 912, 747, 900, 741, 889, 758, 892, 742], PARCHMENT, 1, PARCHMENT);
  text(887, 893, 'NORTH BLUFF', 39, PARCHMENT, 224, 'center');
  text(887, 950, 'MOUNT KESTREL', 26, FOAM, 226, 'center');
  text(887, 982, 'BEYOND THE NARROWS', 19, PARCHMENT, 226, 'center');
  return toTexture(sheet, true, false);
}
