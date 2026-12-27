// Pilot Rock shares the mountain survey's ink wash. Red roof ridges, the
// lighthouse's daymark and both foot trails still read at neighbourhood zoom.
import { PILOT_BLUFF, PILOT_BOX, PILOT_ROCK, PILOT_STEP, PILOT_TRAILS, pilotContours, pilotGround } from '../world/country/pilotRock';
import { PILOT_COTTAGE, PILOT_LIGHT } from '../world/country/pilotStation';
import type { Ctx, PlaceName } from './cityMap';
import { mountainRelief } from './mountainMap';

export const pilotRelief = mountainRelief(PILOT_BOX, PILOT_STEP, pilotGround, pilotContours, () => 0);

export function pilotNames(): PlaceName[] {
  return [
    { text: PILOT_ROCK, x: -4054, z: 319, size: 14, kind: 'district', from: 0.42 },
    { text: 'Pilot Rock Light', x: PILOT_LIGHT.x, z: PILOT_LIGHT.z + 14, size: 12, kind: 'place', from: 0.86 },
    { text: 'North Bluff', x: PILOT_BLUFF.x, z: PILOT_BLUFF.z - 8, size: 12, kind: 'place', from: 1.37 },
  ];
}

export function pilotPaths(c: Ctx, k: number, radar: boolean): void {
  c.save();
  c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  for (const p of PILOT_TRAILS) {
    c.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
  }
  if (!radar) {
    c.strokeStyle = '#7b6a4c99';
    c.lineWidth = 4.6;
    c.stroke();
  }
  c.lineWidth = 3.1;
  c.strokeStyle = radar ? '#758782' : '#f7e6be';
  c.stroke();
  const { x, z, half, depth } = PILOT_COTTAGE;
  c.fillStyle = radar ? '#525e66' : '#822e21';
  c.fillRect(x - depth - 0.7, z - half - 0.5, depth * 2 + 1.4, half * 2 + 1);
  c.fillStyle = radar ? '#6c818d' : '#ca6347';
  c.fillRect(x + 0.25, z - half, depth, half * 2);
  const light = PILOT_LIGHT;
  for (const [radius, color] of [[6.1, '#5a483b'], [5.2, '#fff6dd'], [3.3, '#bf3922']] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(light.x, light.z, radius, 0, 2 * Math.PI);
    c.fill();
  }
  if (!radar && k > 1) {
    c.strokeStyle = '#993e26';
    c.lineWidth = 1.42;
    c.beginPath();
    c.moveTo(PILOT_BLUFF.x - 4, PILOT_BLUFF.z);
    c.lineTo(PILOT_BLUFF.x + 4, PILOT_BLUFF.z);
    c.stroke();
  }
  c.restore();
}
