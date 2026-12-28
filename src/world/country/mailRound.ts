// The market round. The first two boxes are bolted to buildings, the third
// to the handrail on the old basin. Positive depth is towards the customer.
import type { V2 } from '../../core/math';
import type { StaticGrid } from '../colliders';
import { CURB_H } from '../constants';
import { frameAt, toWorld } from '../frame';
import { westFrontage } from './westBlocks';
import { MARKET } from './westPlaza';
import { SOUTH_LOOKOUTS } from './westSeawall';

export const NELL = { x: MARKET.job.x, z: MARKET.job.z - 2.6 };
export const POST_ROOF = { half: 1.89, back: -1.6, front: 1.61, ceiling: 2.51 };
export const POST_BEAMS = [-1.46, 1.46].flatMap(x => [-1.23, 1.235].map(z => ({ x, z })));

/** A little timber substation, open on both ends for staff. The boxes on
 * the round are bolted to existing buildings or the existing pier rail. */
export function addMailColliders(grid: StaticGrid): void {
  const { x, z } = NELL;
  grid.addBox(x - 1.55, z + 0.55, x + 1.55, z + 1.35, CURB_H, 1.124, 'wall');
  grid.addBox(x - 1.55, z - 1.395, x + 1.55, z - 0.95, CURB_H, 2.51, 'wall');
  for (const p of POST_BEAMS) grid.addBox(x + p.x - 0.074, z + p.z - 0.074, x + p.x + 0.074, z + p.z + 0.074, CURB_H, POST_ROOF.ceiling, 'pillar');
  const { half, back, front, ceiling } = POST_ROOF;
  grid.addBox(x - half, z + back, x + half, z + front, ceiling, 3.22, 'wall');
}

const mural = westFrontage('mural', 'W')[1]!;
export const GROVE_HOUSE = westFrontage('grove', 'W').at(-1)!;
const pier = SOUTH_LOOKOUTS[0]!.f;
export const MAILBOXES = [
  { label: 'Mural Lane', face: frameAt(0, 0, mural.maxX, mural.maxZ - 1.57, Math.PI / 2) },
  { label: 'Grove House', face: frameAt(0, 0, GROVE_HOUSE.maxX - 3.334, GROVE_HOUSE.maxZ, 0) },
  { label: 'Kiln Landing', face: frameAt(0, 0, pier.x, pier.z + 0.55, 0) },
] as const;

/** Aim at clear pavement in front of the slot, within reach from a bike saddle. */
export const MAIL_ROUND: readonly (V2 & { label: string })[] = MAILBOXES.map(({ label, face }) =>
  ({ label, ...toWorld(face, 0, 1.75) }));

export function mailDrop(x: number, z: number): number {
  for (let i = 0; i < MAIL_ROUND.length; ++i) {
    const p = MAIL_ROUND[i]!;
    if (p.x === x && p.z === z) return i;
  }
  return -1;
}

// A diagonal to the nearest junction cuts straight through the painted
// building. Come down the service lane, continue through it on the way out,
// and join the regular street network at its actual mouth.
const muralX = -3529.5;
const grove = MAIL_ROUND[1]!;
// Turn in at a shallow angle through the opening between the two street
// trees. Continue west along the apron into the bends instead of doing a
// U-turn into the window and doubling back along the delivery route.
const groveGate = { x: grove.x + 10, z: 946 };
// Start turning north at Alder's east kerb. A turn at the centre line
// carries the scooter into oncoming traffic before it can straighten out.
const groveExit = { x: -3689.1, z: 937.25 };
const landing = { x: MAIL_ROUND[2]!.x, z: 752 };

export function mailDirections(a: V2, b: V2, connect: (p: V2, q: V2) => V2[]): V2[] | null {
  const i = mailDrop(b.x, b.z);
  const atPier = a.z >= MAILBOXES[2].face.z && a.z <= landing.z && Math.abs(a.x - pier.x) < 2;
  // One last exit through the gap between the benches when the next address
  // takes the player north over Kiln. Ordinary chart pins stay on their routes.
  if (i < 0 && !(atPier && a.z <= 722 && b.z < 500)) return null;
  const lane = a.x >= -3533.75 && a.x <= -3524.6 && a.z > 854 && a.z < 946;
  const house = a.x >= grove.x - 3 && a.x <= groveGate.x + 1 && a.z >= GROVE_HOUSE.maxZ && a.z < groveGate.z;
  if ((i === 0 && lane) || (i === 1 && house)) return [a, b];
  if (i === 2 && atPier) {
    // Once over the kerb, stay on the walk all the way to the letter box.
    // Rejoining the road here sends the rider back to the last junction.
    if (a.x > pier.x + 1.25 && a.z > 714) return [a, { x: pier.x, z: Math.min(a.z, 717) }, b];
    if (a.x < pier.x - 0.7 && a.z >= 746) return [a, { x: pier.x, z: a.z }, b];
    return [a, b];
  }
  const leaving = i === 2 && a.x > groveExit.x && a.x <= grove.x + 2 && a.z >= GROVE_HOUSE.maxZ && a.z < 938.95;
  const exit = lane ? { x: muralX, z: 946 } : leaving ? groveExit : atPier ? landing : a;
  const gate = i === 0 ? { x: muralX, z: a.z > 900 ? 946 : 854 } : i === 1 ? groveGate : i === 2 ? landing : b;
  // A straight start on the loan scooter avoids a sharp 90° turn through
  // shoppers at the clock. Exit along the open span between the timber posts.
  if (i === 0 && Math.abs(a.x - MARKET.x) < 9.5 && a.z >= MARKET.job.z - 1 && a.z < 848)
    return [a, { x: MARKET.x - 4.4, z: 848 }, gate, b];
  const path = connect(exit, gate);
  if (atPier && a.x > pier.x + 1.25 && a.z < 712) path.unshift({ x: pier.x, z: 712 });
  if (lane && a.x < mural.maxX + 0.6) path.unshift({ x: muralX, z: a.z });
  if (leaving && a.z < GROVE_HOUSE.maxZ + 0.6) path.unshift({ x: a.x, z: groveExit.z });
  if (exit !== a) path.unshift(a);
  if (gate !== b) path.push(b);
  return path;
}
